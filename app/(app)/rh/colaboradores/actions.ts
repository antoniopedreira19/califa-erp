"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import { checarPermissao } from "@/lib/permissoes-server";
import { ERRO_AREA_FORA_DA_LISTA, areaPodeSerGravada } from "@/lib/rh/areas";
import { normalizarChavePix } from "@/lib/pix";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import {
  colaboradorSchema,
  alocacaoInicialSchema,
  salarioSchema,
  dadosBancariosColaboradorSchema,
  informacoesPessoaisColaboradorSchema,
} from "@/lib/validations/rh-colaboradores";
import { alterarAlocacao } from "@/app/(app)/rh/colaboradores/[id]/actions-alocacao";
import {
  calcularSnapshotRescisao,
  calcularTotalLiquido,
} from "@/lib/rh/calculo-rescisao";
import type { TipoContratacao } from "@/lib/types";

type ActionResult<T = { id: string }> =
  | ({ ok: true } & T)
  | { ok: false; message: string; fieldErrors?: Record<string, string[]> };

function mapColaboradorDbError(msg: string): string {
  if (msg.includes("uniq_colaboradores_cpf_por_tenant")) {
    return "Já existe um colaborador com esse CPF.";
  }
  if (msg.includes("uniq_colaboradores_cnpj_por_tenant")) {
    return "Já existe um colaborador com esse CNPJ.";
  }
  if (msg.includes("chk_colaboradores_cpf_formato")) {
    return "CPF precisa ter 11 dígitos.";
  }
  if (msg.includes("chk_colaboradores_cnpj_formato")) {
    return "CNPJ precisa ter 14 dígitos.";
  }
  if (msg.includes("chk_colaboradores_telefone_formato")) {
    return "Telefone precisa ter 10 (fixo) ou 11 dígitos (celular).";
  }
  if (msg.includes("chk_colaboradores_encerramento_coerente")) {
    return "Data de encerramento só pode existir em colaborador inativo.";
  }
  if (msg.includes("chk_colaboradores_nome_nao_vazio")) {
    return "Nome não pode ficar vazio.";
  }
  return "Não foi possível salvar o colaborador.";
}

/**
 * Cadastra colaborador com alocação inicial (100%) e salário inicial em
 * transação lógica: se qualquer inserção falhar, faz rollback manual.
 *
 * Supabase-js REST não faz transação SQL de fato, mas usamos o cliente
 * service_role para conseguir deletar em caso de falha parcial (o cliente
 * normal pode não ter privilégio de DELETE em colaboradores). Estratégia:
 *   1. Insere colaborador (retorna id)
 *   2. Insere alocação inicial 100%
 *   3. Insere salário inicial
 *   Se 2 ou 3 falhar → deleta colaborador (cascade limpa alocação/salário
 *   já criados; trigger de soma=100 é deferrable, então não bloqueia).
 */
export async function criarColaborador(
  formData: FormData,
): Promise<ActionResult> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.colaboradores.editar");
  if (!gate.ok) return gate;

  const liderIdsRaw = formData
    .getAll("lider_ids[]")
    .map((v) => v.toString())
    .filter((v) => v.length > 0);
  const colaboradorParsed = colaboradorSchema.safeParse({
    nome: formData.get("nome")?.toString() ?? "",
    email: formData.get("email")?.toString() ?? "",
    telefone: formData.get("telefone")?.toString() ?? "",
    tipo_contratacao: formData.get("tipo_contratacao")?.toString() ?? "",
    cpf: formData.get("cpf")?.toString() ?? "",
    cnpj: formData.get("cnpj")?.toString() ?? "",
    funcao: formData.get("funcao")?.toString() ?? "",
    nivel_id: formData.get("nivel_id")?.toString() ?? "",
    area: formData.get("area")?.toString() ?? "",
    lider_id: formData.get("lider_id")?.toString() ?? "",
    lider_ids: liderIdsRaw,
    data_admissao: formData.get("data_admissao")?.toString() ?? "",
    email_pessoal: formData.get("email_pessoal")?.toString() ?? "",
    localizacao:
      (formData.get("localizacao")?.toString() as
        | "SP"
        | "NE"
        | "NO"
        | "RJ"
        | "SC"
        | "BH"
        | "SSB"
        | "") || null,
    possui_filhos: (formData.get("possui_filhos")?.toString() ?? "") as
      | "sim"
      | "nao"
      | "",
    quantidade_filhos: formData.get("quantidade_filhos")?.toString() ?? "",
  });
  if (!colaboradorParsed.success) {
    return {
      ok: false,
      message: "Verifique os campos destacados.",
      fieldErrors: colaboradorParsed.error.flatten().fieldErrors,
    };
  }

  if (!areaPodeSerGravada(colaboradorParsed.data.area, null)) {
    return {
      ok: false,
      message: "Verifique os campos destacados.",
      fieldErrors: { area: [ERRO_AREA_FORA_DA_LISTA] },
    };
  }

  // Compatibilidade: se vier só `lider_id` legado (sem `lider_ids[]`),
  // trata como lista de 1 elemento.
  const liderIdsEfetivos =
    colaboradorParsed.data.lider_ids.length > 0
      ? colaboradorParsed.data.lider_ids
      : colaboradorParsed.data.lider_id
        ? [colaboradorParsed.data.lider_id]
        : [];

  const alocacaoParsed = alocacaoInicialSchema.safeParse({
    empresa_id: formData.get("empresa_id")?.toString() ?? "",
    regional_id: formData.get("regional_id")?.toString() ?? "",
    usa_rateio_empresa:
      formData.get("usa_rateio_empresa")?.toString() === "true",
    data_inicio: colaboradorParsed.data.data_admissao,
  });
  if (!alocacaoParsed.success) {
    return {
      ok: false,
      message: "Verifique a alocação inicial.",
      fieldErrors: alocacaoParsed.error.flatten().fieldErrors,
    };
  }

  const salarioParsed = salarioSchema.safeParse({
    valor: formData.get("salario_valor")?.toString() ?? "",
    data_inicio: colaboradorParsed.data.data_admissao,
    motivo: "",
  });
  if (!salarioParsed.success) {
    return {
      ok: false,
      message: "Verifique o salário inicial.",
      fieldErrors: salarioParsed.error.flatten().fieldErrors,
    };
  }

  const supabase = createClient();

  // 1) Insere colaborador (sem lider_id — a trigger sincroniza a partir
  //    da tabela N:N `colaboradores_lideres` que escrevemos em seguida).
  const { data: colabData, error: colabError } = await supabase
    .from("colaboradores")
    .insert({
      tenant_id: session.activeTenant.id,
      nome: colaboradorParsed.data.nome,
      email: colaboradorParsed.data.email,
      telefone: colaboradorParsed.data.telefone,
      tipo_contratacao: colaboradorParsed.data.tipo_contratacao,
      cpf: colaboradorParsed.data.cpf,
      cnpj: colaboradorParsed.data.cnpj,
      funcao: colaboradorParsed.data.funcao,
      nivel_id: colaboradorParsed.data.nivel_id,
      area: colaboradorParsed.data.area,
      data_admissao: colaboradorParsed.data.data_admissao,
      status: "ativo",
      created_by: session.profile.id,
      email_pessoal: colaboradorParsed.data.email_pessoal,
      localizacao: colaboradorParsed.data.localizacao,
      possui_filhos: colaboradorParsed.data.possui_filhos,
      // Quantidade só faz sentido quando a flag é "sim" — a CHECK no banco
      // rejeita caso contrário.
      quantidade_filhos:
        colaboradorParsed.data.possui_filhos === true
          ? colaboradorParsed.data.quantidade_filhos
          : null,
    })
    .select("id")
    .single();

  if (colabError) {
    console.error("[rh.colaborador.criar]", colabError.message);
    return { ok: false, message: mapColaboradorDbError(colabError.message) };
  }

  const colaboradorId = colabData.id;

  // 1a) Líderes (N:N). Dedup e insert. Trigger sincroniza `colaboradores.lider_id`.
  if (liderIdsEfetivos.length > 0) {
    const dedup = Array.from(new Set(liderIdsEfetivos));
    const { error: liderErr } = await supabase
      .from("colaboradores_lideres")
      .insert(
        dedup.map((lider_id) => ({ colaborador_id: colaboradorId, lider_id })),
      );
    if (liderErr) {
      console.error("[rh.colaborador.criar.lideres]", liderErr.message);
      // Não derruba a criação; o cadastro pode seguir sem líder e ser
      // completado depois no drawer.
    }
  }
  const service = createServiceClient();

  // 2) Alocação inicial vigente — usa hierarquia nova (itens) via alterarAlocacao.
  // Se Hub: item 100% com usa_rateio_empresa=true e sem regionais.
  // Caso contrário: item 100% com regional específica em 100%.
  const alocResult = await alterarAlocacao(colaboradorId, {
    data_mudanca: alocacaoParsed.data.data_inicio,
    motivo: "Alocação inicial (cadastro de colaborador)",
    itens: [
      {
        empresa_id: alocacaoParsed.data.empresa_id,
        percentual_empresa: 100,
        usa_rateio_empresa: alocacaoParsed.data.usa_rateio_empresa,
        regionais: alocacaoParsed.data.usa_rateio_empresa
          ? []
          : [
              {
                regional_id: alocacaoParsed.data.regional_id,
                percentual_regional: 100,
              },
            ],
      },
    ],
  });

  if (!alocResult.ok) {
    console.error("[rh.colaborador.criar.alocacao]", alocResult.message);
    await service.from("colaboradores").delete().eq("id", colaboradorId);
    return { ok: false, message: mapColaboradorDbError(alocResult.message) };
  }

  // 3) Salário inicial
  const { error: salError } = await supabase
    .from("colaboradores_salarios")
    .insert({
      tenant_id: session.activeTenant.id,
      colaborador_id: colaboradorId,
      valor: salarioParsed.data.valor,
      data_inicio: salarioParsed.data.data_inicio,
      motivo: "Cadastro inicial",
      created_by: session.profile.id,
    });

  if (salError) {
    console.error("[rh.colaborador.criar.salario]", salError.message);
    await service.from("colaboradores").delete().eq("id", colaboradorId);
    return { ok: false, message: "Não foi possível gravar o salário inicial." };
  }

  await logAuditEvent({
    acao: "colaborador.criado",
    tenantId: session.activeTenant.id,
    entidadeTipo: "colaborador",
    entidadeId: colaboradorId,
    metadata: {
      nome: colaboradorParsed.data.nome,
      tipo_contratacao: colaboradorParsed.data.tipo_contratacao,
      funcao: colaboradorParsed.data.funcao,
      empresa_id: alocacaoParsed.data.empresa_id,
      regional_id: alocacaoParsed.data.usa_rateio_empresa
        ? null
        : alocacaoParsed.data.regional_id,
      usa_rateio_empresa: alocacaoParsed.data.usa_rateio_empresa,
      salario_inicial: salarioParsed.data.valor,
    },
  });

  // 4) Se veio de "Efetivar como colaborador", encerra o contrato de
  //    freelancer e linka de volta. A RPC é SECURITY INVOKER e respeita
  //    RLS do caller; só precisa ser authenticated+rh/admin, o que já é
  //    garantido pelo gate acima.
  const freelancerContratoId = formData.get("from_freelancer_contrato_id")
    ?.toString()
    ?.trim();
  if (freelancerContratoId) {
    const { error: rpcErr } = await supabase.rpc(
      "efetivar_contrato_freelancer",
      {
        p_contrato_id: freelancerContratoId,
        p_data_efetivacao: colaboradorParsed.data.data_admissao,
        p_colaborador_id: colaboradorId,
      },
    );
    if (rpcErr) {
      // Falha aqui NÃO desfaz o colaborador — ele é um dado válido por si só.
      // Deixa trilha de auditoria pro RH resolver manualmente.
      console.error("[rh.colaborador.criar.efetivar_freela]", rpcErr.message);
      await logAuditEvent({
        acao: "colaborador.efetivacao_freelancer_falhou",
        tenantId: session.activeTenant.id,
        entidadeTipo: "colaborador",
        entidadeId: colaboradorId,
        metadata: {
          freelancer_contrato_id: freelancerContratoId,
          erro: rpcErr.message,
        },
      });
    } else {
      await logAuditEvent({
        acao: "freelancer_contrato.efetivado",
        tenantId: session.activeTenant.id,
        entidadeTipo: "freelancer_contrato",
        entidadeId: freelancerContratoId,
        metadata: {
          colaborador_id: colaboradorId,
          data_efetivacao: colaboradorParsed.data.data_admissao,
        },
      });
      revalidatePath("/freelancers");
    }
  }

  revalidatePath("/rh");
  revalidatePath("/rh/colaboradores");
  return { ok: true, id: colaboradorId };
}

/**
 * Edita dados fixos do colaborador (não mexe em alocação nem salário).
 * Alocação e salário têm actions próprias.
 */
export async function editarColaborador(
  id: string,
  formData: FormData,
): Promise<ActionResult> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.colaboradores.editar");
  if (!gate.ok) return gate;

  const liderIdsRaw = formData
    .getAll("lider_ids[]")
    .map((v) => v.toString())
    .filter((v) => v.length > 0);
  const parsed = colaboradorSchema.safeParse({
    nome: formData.get("nome")?.toString() ?? "",
    email: formData.get("email")?.toString() ?? "",
    telefone: formData.get("telefone")?.toString() ?? "",
    tipo_contratacao: formData.get("tipo_contratacao")?.toString() ?? "",
    cpf: formData.get("cpf")?.toString() ?? "",
    cnpj: formData.get("cnpj")?.toString() ?? "",
    funcao: formData.get("funcao")?.toString() ?? "",
    nivel_id: formData.get("nivel_id")?.toString() ?? "",
    area: formData.get("area")?.toString() ?? "",
    lider_id: formData.get("lider_id")?.toString() ?? "",
    lider_ids: liderIdsRaw,
    data_admissao: formData.get("data_admissao")?.toString() ?? "",
    email_pessoal: formData.get("email_pessoal")?.toString() ?? "",
    localizacao:
      (formData.get("localizacao")?.toString() as
        | "SP"
        | "NE"
        | "NO"
        | "RJ"
        | "SC"
        | "BH"
        | "SSB"
        | "") || null,
    possui_filhos: (formData.get("possui_filhos")?.toString() ?? "") as
      | "sim"
      | "nao"
      | "",
    quantidade_filhos: formData.get("quantidade_filhos")?.toString() ?? "",
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: "Verifique os campos destacados.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  // Lista efetiva: priorize `lider_ids[]`; se vazio, cai pro `lider_id` legado.
  const liderIdsEfetivos =
    parsed.data.lider_ids.length > 0
      ? parsed.data.lider_ids
      : parsed.data.lider_id
        ? [parsed.data.lider_id]
        : [];

  const supabase = createClient();

  // Tela aberta antes desta versão não manda o campo: a área fica como está.
  const areaEnviada = formData.has("area");
  if (areaEnviada && !areaPodeSerGravada(parsed.data.area, null)) {
    // Fora da lista só passa se for a grafia antiga que já está gravada.
    const { data: atual } = await supabase
      .from("colaboradores")
      .select("area")
      .eq("id", id)
      .eq("tenant_id", session.activeTenant.id)
      .maybeSingle();
    if (!areaPodeSerGravada(parsed.data.area, atual?.area?.trim() ?? null)) {
      return {
        ok: false,
        message: "Verifique os campos destacados.",
        fieldErrors: { area: [ERRO_AREA_FORA_DA_LISTA] },
      };
    }
  }

  // UPDATE do colaborador — não tocamos mais em `lider_id` direto; a
  // trigger de sync cuida disso quando mexemos na tabela N:N abaixo.
  const { error } = await supabase
    .from("colaboradores")
    .update({
      nome: parsed.data.nome,
      email: parsed.data.email,
      telefone: parsed.data.telefone,
      tipo_contratacao: parsed.data.tipo_contratacao,
      cpf: parsed.data.cpf,
      cnpj: parsed.data.cnpj,
      funcao: parsed.data.funcao,
      nivel_id: parsed.data.nivel_id,
      ...(areaEnviada ? { area: parsed.data.area } : {}),
      data_admissao: parsed.data.data_admissao,
      email_pessoal: parsed.data.email_pessoal,
      localizacao: parsed.data.localizacao,
      possui_filhos: parsed.data.possui_filhos,
      quantidade_filhos:
        parsed.data.possui_filhos === true
          ? parsed.data.quantidade_filhos
          : null,
    })
    .eq("id", id)
    .eq("tenant_id", session.activeTenant.id);

  if (error) {
    console.error("[rh.colaborador.editar]", error.message);
    return { ok: false, message: mapColaboradorDbError(error.message) };
  }

  // Sincroniza líderes (N:N): diff entre atual e desejado.
  const { data: atuaisRes } = await supabase
    .from("colaboradores_lideres")
    .select("lider_id")
    .eq("colaborador_id", id);
  const idsAtuais = new Set(
    (atuaisRes ?? []).map((r) => (r as { lider_id: string }).lider_id),
  );
  const idsNovos = new Set(liderIdsEfetivos);

  const paraRemover = [...idsAtuais].filter((x) => !idsNovos.has(x));
  if (paraRemover.length > 0) {
    const { error: delErr } = await supabase
      .from("colaboradores_lideres")
      .delete()
      .eq("colaborador_id", id)
      .in("lider_id", paraRemover);
    if (delErr) {
      console.error("[rh.colaborador.editar.lideres.remover]", delErr.message);
    }
  }

  const paraInserir = [...idsNovos].filter((x) => !idsAtuais.has(x));
  if (paraInserir.length > 0) {
    const { error: insErr } = await supabase
      .from("colaboradores_lideres")
      .insert(paraInserir.map((lider_id) => ({ colaborador_id: id, lider_id })));
    if (insErr) {
      console.error("[rh.colaborador.editar.lideres.inserir]", insErr.message);
    }
  }

  await logAuditEvent({
    acao: "colaborador.editado",
    tenantId: session.activeTenant.id,
    entidadeTipo: "colaborador",
    entidadeId: id,
    metadata: {
      nome: parsed.data.nome,
      tipo_contratacao: parsed.data.tipo_contratacao,
      funcao: parsed.data.funcao,
      ...(areaEnviada ? { area: parsed.data.area } : {}),
    },
  });

  revalidatePath("/rh");
  revalidatePath("/rh/colaboradores");
  revalidatePath(`/rh/colaboradores/${id}`);
  return { ok: true, id };
}

type EncerrarPendenciasPayload = {
  folhas_canceladas: number;
  decimo_terceiro_linhas_deletadas: number;
  decimo_terceiro_linhas_preservadas: number;
  ferias_periodos_encerrados: number;
  ferias_lancamentos_cancelados: number;
};

export type InativarColaboradorResult =
  | {
      ok: true;
      id: string;
      resumo: EncerrarPendenciasPayload & {
        auth_banido: boolean;
        liderados_que_perderam_lider: number;
        rescisao_criada: boolean;
      };
    }
  | { ok: false; message: string; fieldErrors?: Record<string, string[]> };

// Banimento efetivamente permanente (~100 anos). Supabase Auth exige um
// `ban_duration` relativo — não há sentinela "forever". Reativação limpa
// com 'none'.
const BAN_DURATION_FOREVER = "876000h";

export async function inativarColaborador(
  id: string,
  dataEncerramento: string,
): Promise<InativarColaboradorResult> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.colaboradores.editar");
  if (!gate.ok) return gate;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataEncerramento)) {
    return { ok: false, message: "Data de encerramento inválida." };
  }

  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  // Carrega user_id e data_admissao antes do UPDATE: user_id pra banir
  // no Auth, data_admissao pra snapshot do cálculo de rescisão.
  const { data: colab, error: selErr } = await supabase
    .from("colaboradores")
    .select("id, user_id, data_admissao, tipo_contratacao")
    .eq("id", id)
    .eq("tenant_id", tenantId)
    .maybeSingle();

  if (selErr || !colab) {
    return { ok: false, message: "Colaborador não encontrado." };
  }

  const { error: updErr } = await supabase
    .from("colaboradores")
    .update({
      status: "inativo",
      data_encerramento: dataEncerramento,
    })
    .eq("id", id)
    .eq("tenant_id", tenantId);

  if (updErr) {
    console.error("[rh.colaborador.inativar]", updErr.message);
    return { ok: false, message: "Não foi possível inativar o colaborador." };
  }

  const { data: resumoRaw, error: rpcErr } = await supabase.rpc(
    "encerrar_pendencias_rescisao",
    {
      p_tenant_id: tenantId,
      p_colaborador_id: id,
      p_data_encerramento: dataEncerramento,
    },
  );

  if (rpcErr) {
    // UPDATE já persistiu — o lado "em andamento" fica para retomada
    // manual. Logamos pro RH saber. Não revertemos a inativação porque
    // o estado "inativo sem limpeza" ainda é mais seguro que "ativo".
    console.error("[rh.colaborador.inativar.rpc]", rpcErr.message);
  }

  const resumo = (resumoRaw as EncerrarPendenciasPayload | null) ?? {
    folhas_canceladas: 0,
    decimo_terceiro_linhas_deletadas: 0,
    decimo_terceiro_linhas_preservadas: 0,
    ferias_periodos_encerrados: 0,
    ferias_lancamentos_cancelados: 0,
  };

  // Bane o usuário de Auth se houver vínculo. Mantém o registro em
  // auth.users pra preservar histórico de login — só impedimos novas
  // sessões e derrubamos as ativas.
  let authBanido = false;
  if (colab.user_id) {
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      console.error(
        "[rh.colaborador.inativar.auth] SUPABASE_SERVICE_ROLE_KEY ausente — login do colaborador NÃO foi bloqueado.",
      );
    } else {
      const service = createServiceClient();
      const { error: banErr } = await service.auth.admin.updateUserById(
        colab.user_id as string,
        { ban_duration: BAN_DURATION_FOREVER },
      );
      if (banErr) {
        console.error("[rh.colaborador.inativar.auth.ban]", banErr.message);
      } else {
        authBanido = true;
        const { error: signOutErr } = await service.auth.admin.signOut(
          colab.user_id as string,
          "global",
        );
        if (signOutErr) {
          console.error(
            "[rh.colaborador.inativar.auth.signout]",
            signOutErr.message,
          );
        }
      }
    }
  }

  // Remove o ex-colaborador como líder de todos os liderados dele. Ele
  // foi banido do Auth, não consegue mais logar — manter como líder só
  // trava pedidos de férias no fluxo lider->RH. A trigger de sync
  // recalcula o cache `colaboradores.lider_id` de cada liderado (aponta
  // pro próximo líder, ou NULL se era o único). Se o liderado vira "sem
  // líder", novas solicitações caem direto no RH.
  let liderados_que_perderam_lider = 0;
  if (colab.user_id) {
    const { count, error: delLiderErr } = await supabase
      .from("colaboradores_lideres")
      .delete({ count: "exact" })
      .eq("lider_id", colab.user_id);
    if (delLiderErr) {
      console.error(
        "[rh.colaborador.inativar.lideres]",
        delLiderErr.message,
      );
    } else {
      liderados_que_perderam_lider = count ?? 0;
    }
  }

  // Cria a rescisão em rascunho. Snapshot do cálculo entra junto, mas a
  // ausência dele (sem salário vigente, por ex) não bloqueia — RH pode
  // recalcular na tela. A rescisão só vira "enviada" depois que o RH
  // revisar os descontos/ajustes manualmente.
  let rescisaoCriada = false;
  // Rescisão nasce sem causa/aviso preenchidos — o RH escolhe na tela
  // antes do envio. Snapshot aqui é só o "legado" (4 verbas originais)
  // pra o Financeiro ver algum valor inicial; recalcula no primeiro
  // save de causa/aviso.
  const snapshot = await calcularSnapshotRescisao(
    supabase,
    id,
    colab.data_admissao as string,
    dataEncerramento,
    colab.tipo_contratacao as TipoContratacao,
  );
  const totalLiquido = snapshot
    ? calcularTotalLiquido(snapshot.total_bruto, snapshot.total_descontos, 0)
    : null;
  const { error: rescErr } = await supabase.from("rescisoes").insert({
    tenant_id: tenantId,
    colaborador_id: id,
    data_rescisao: dataEncerramento,
    status: "rascunho",
    created_by: session.profile.id,
    ...(snapshot ?? {}),
    total_liquido: totalLiquido,
  });
  if (rescErr) {
    // Pode já existir uma rescisão não-cancelada (reativou + inativou de
    // novo sem fechar a anterior). Loga mas não derruba o fluxo — RH vê
    // a rescisão existente na tela.
    if (!rescErr.message.includes("uniq_rescisao_ativa_por_colaborador")) {
      console.error("[rh.colaborador.inativar.rescisao]", rescErr.message);
    }
  } else {
    rescisaoCriada = true;
  }

  await logAuditEvent({
    acao: "colaborador.inativado",
    tenantId,
    entidadeTipo: "colaborador",
    entidadeId: id,
    metadata: {
      data_encerramento: dataEncerramento,
      ...resumo,
      auth_banido: authBanido,
      user_id: colab.user_id,
      liderados_que_perderam_lider,
      rescisao_criada: rescisaoCriada,
    },
  });

  revalidatePath("/rh");
  revalidatePath("/rh/colaboradores");
  revalidatePath(`/rh/colaboradores/${id}`);
  revalidatePath("/rh/rescisoes");
  // `/perfil/equipe` dos ex-liderados: se tinham só esse líder, o card
  // "Minha equipe" some do /perfil do liderado — não dá pra revalidar
  // pra cada um, mas o /perfil já roda `temLiderados` no próximo request.
  revalidatePath("/perfil/equipe");
  revalidatePath("/perfil");
  return {
    ok: true,
    id,
    resumo: {
      ...resumo,
      auth_banido: authBanido,
      liderados_que_perderam_lider,
      rescisao_criada: rescisaoCriada,
    },
  };
}

/**
 * Salva dados bancários (banco/agência/conta/PIX) do colaborador. Usados
 * pelo gerador de remessa CNAB — módulo pgto-remessa. Todos os campos
 * são opcionais; o gate de completude é a hora de gerar remessa.
 */
export async function salvarDadosBancariosColaborador(
  id: string,
  formData: FormData,
): Promise<ActionResult> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.colaboradores.editar");
  if (!gate.ok) return gate;

  const parsed = dadosBancariosColaboradorSchema.safeParse({
    banco_codigo: formData.get("banco_codigo")?.toString() ?? "",
    banco_nome: formData.get("banco_nome")?.toString() ?? "",
    agencia: formData.get("agencia")?.toString() ?? "",
    agencia_dv: formData.get("agencia_dv")?.toString() ?? "",
    conta: formData.get("conta")?.toString() ?? "",
    conta_dv: formData.get("conta_dv")?.toString() ?? "",
    tipo_conta: formData.get("tipo_conta")?.toString() || undefined,
    pix_tipo: formData.get("pix_tipo")?.toString() || undefined,
    pix_chave: formData.get("pix_chave")?.toString() ?? "",
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: "Verifique os campos destacados.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const supabase = createClient();
  const { error } = await supabase
    .from("colaboradores")
    .update({
      banco_codigo: parsed.data.banco_codigo,
      banco_nome: parsed.data.banco_nome,
      agencia: parsed.data.agencia,
      agencia_dv: parsed.data.agencia_dv,
      conta: parsed.data.conta,
      conta_dv: parsed.data.conta_dv,
      tipo_conta: parsed.data.tipo_conta,
      pix_tipo: parsed.data.pix_tipo,
      // A chave grava no formato do banco (decisão 090), como no
      // fornecedor: é assim que ela sai no arquivo de remessa.
      pix_chave:
        normalizarChavePix(parsed.data.pix_tipo, parsed.data.pix_chave) ??
        null,
    })
    .eq("id", id)
    .eq("tenant_id", session.activeTenant.id);

  if (error) {
    console.error("[rh.colaborador.dados_bancarios]", error.message);
    return { ok: false, message: "Não foi possível salvar os dados bancários." };
  }

  await logAuditEvent({
    acao: "colaborador.dados_bancarios_editados",
    tenantId: session.activeTenant.id,
    entidadeTipo: "colaborador",
    entidadeId: id,
    metadata: {
      tem_banco: parsed.data.banco_codigo !== null,
      tem_pix: parsed.data.pix_chave !== null,
      banco_codigo: parsed.data.banco_codigo,
      pix_tipo: parsed.data.pix_tipo,
    },
  });

  revalidatePath("/rh");
  revalidatePath("/rh/colaboradores");
  revalidatePath(`/rh/colaboradores/${id}`);
  return { ok: true, id };
}

/**
 * Edita as "informações pessoais" do colaborador — tudo que o wizard de
 * boas-vindas coleta nos passos 1, 2, 3 (endereço+RG), 6 e 7, para o RH
 * poder manter atualizado sem depender do próprio colaborador abrir o
 * modal. Não mexe em dados fixos do cadastro (nome, CPF, tipo, função,
 * líder, etc.) — esses continuam no `editarColaborador`.
 *
 * RH e administrador têm UPDATE direto em `colaboradores` via RLS
 * (colab_update_admin_rh), então não precisa passar por RPC.
 */
export async function salvarInformacoesPessoaisColaborador(
  id: string,
  formData: FormData,
): Promise<ActionResult> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.colaboradores.editar");
  if (!gate.ok) return gate;

  const parsed = informacoesPessoaisColaboradorSchema.safeParse({
    nome_preferido: formData.get("nome_preferido")?.toString() ?? "",
    data_nascimento: formData.get("data_nascimento")?.toString() ?? "",
    cidade_origem: formData.get("cidade_origem")?.toString() ?? "",
    estado_civil:
      formData.get("estado_civil")?.toString() || undefined,
    tamanho_camiseta:
      formData.get("tamanho_camiseta")?.toString() || undefined,
    rg: formData.get("rg")?.toString() ?? "",
    cep: formData.get("cep")?.toString() ?? "",
    logradouro: formData.get("logradouro")?.toString() ?? "",
    numero: formData.get("numero")?.toString() ?? "",
    complemento: formData.get("complemento")?.toString() ?? "",
    bairro: formData.get("bairro")?.toString() ?? "",
    cidade: formData.get("cidade")?.toString() ?? "",
    uf: formData.get("uf")?.toString() ?? "",
    etnia: formData.get("etnia")?.toString() || undefined,
    genero_identidade:
      formData.get("genero_identidade")?.toString() || undefined,
    orientacao_sexual:
      formData.get("orientacao_sexual")?.toString() || undefined,
    pcd: formData.get("pcd")?.toString() || undefined,
    pcd_descricao: formData.get("pcd_descricao")?.toString() ?? "",
    vegetariano: (formData.get("vegetariano")?.toString() ?? "") as
      | "sim"
      | "nao"
      | "",
    restricao_alimentar:
      formData.get("restricao_alimentar")?.toString() ?? "",
    observacao_saude: formData.get("observacao_saude")?.toString() ?? "",
    emergencia_nome: formData.get("emergencia_nome")?.toString() ?? "",
    emergencia_parentesco:
      formData.get("emergencia_parentesco")?.toString() ?? "",
    emergencia_telefone:
      formData.get("emergencia_telefone")?.toString() ?? "",
    hobbies: formData.get("hobbies")?.toString() ?? "",
    curiosidade: formData.get("curiosidade")?.toString() ?? "",
  });

  if (!parsed.success) {
    return {
      ok: false,
      message: "Verifique os campos destacados.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  // Se PCD não é "sim", descrição vira null — não guarda texto órfão.
  const pcdDescricao =
    parsed.data.pcd === "sim" ? parsed.data.pcd_descricao : null;

  const supabase = createClient();
  const { error } = await supabase
    .from("colaboradores")
    .update({
      nome_preferido: parsed.data.nome_preferido,
      data_nascimento: parsed.data.data_nascimento,
      cidade_origem: parsed.data.cidade_origem,
      estado_civil: parsed.data.estado_civil,
      tamanho_camiseta: parsed.data.tamanho_camiseta,
      rg: parsed.data.rg,
      cep: parsed.data.cep,
      logradouro: parsed.data.logradouro,
      numero: parsed.data.numero,
      complemento: parsed.data.complemento,
      bairro: parsed.data.bairro,
      cidade: parsed.data.cidade,
      uf: parsed.data.uf,
      etnia: parsed.data.etnia,
      genero_identidade: parsed.data.genero_identidade,
      orientacao_sexual: parsed.data.orientacao_sexual,
      pcd: parsed.data.pcd,
      pcd_descricao: pcdDescricao,
      vegetariano: parsed.data.vegetariano,
      restricao_alimentar: parsed.data.restricao_alimentar,
      observacao_saude: parsed.data.observacao_saude,
      emergencia_nome: parsed.data.emergencia_nome,
      emergencia_parentesco: parsed.data.emergencia_parentesco,
      emergencia_telefone: parsed.data.emergencia_telefone,
      hobbies: parsed.data.hobbies,
      curiosidade: parsed.data.curiosidade,
    })
    .eq("id", id)
    .eq("tenant_id", session.activeTenant.id);

  if (error) {
    console.error("[rh.colaborador.info_pessoais]", error.message);
    return {
      ok: false,
      message: "Não foi possível salvar as informações pessoais.",
    };
  }

  await logAuditEvent({
    acao: "colaborador.info_pessoais_editadas",
    tenantId: session.activeTenant.id,
    entidadeTipo: "colaborador",
    entidadeId: id,
  });

  revalidatePath("/rh");
  revalidatePath("/rh/colaboradores");
  revalidatePath(`/rh/colaboradores/${id}`);
  return { ok: true, id };
}

export async function reativarColaborador(
  id: string,
): Promise<ActionResult> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.colaboradores.editar");
  if (!gate.ok) return gate;

  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  const { data: colab, error: selErr } = await supabase
    .from("colaboradores")
    .select("id, user_id")
    .eq("id", id)
    .eq("tenant_id", tenantId)
    .maybeSingle();

  if (selErr || !colab) {
    return { ok: false, message: "Colaborador não encontrado." };
  }

  const { error } = await supabase
    .from("colaboradores")
    .update({
      status: "ativo",
      data_encerramento: null,
    })
    .eq("id", id)
    .eq("tenant_id", tenantId);

  if (error) {
    console.error("[rh.colaborador.reativar]", error.message);
    return { ok: false, message: "Não foi possível reativar o colaborador." };
  }

  // Desbane o usuário de Auth se tinha ficado banido pela rescisão. O
  // Auth usa 'none' pra remover o banimento. Lançamentos cancelados
  // ficam como estão — reversão é manual caso-a-caso.
  let authDesbanido = false;
  if (colab.user_id && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const service = createServiceClient();
    const { error: unbanErr } = await service.auth.admin.updateUserById(
      colab.user_id as string,
      { ban_duration: "none" },
    );
    if (unbanErr) {
      console.error("[rh.colaborador.reativar.auth]", unbanErr.message);
    } else {
      authDesbanido = true;
    }
  }

  // Cancela a rescisão em rascunho pra liberar o slot. Rescisões já
  // enviadas ou pagas ficam intactas — o evento fiscal aconteceu.
  const { count: rescCanceladas } = await supabase
    .from("rescisoes")
    .update(
      {
        status: "cancelada",
        cancelada_em: new Date().toISOString(),
        cancelada_por: session.profile.id,
        updated_by: session.profile.id,
      },
      { count: "exact" },
    )
    .eq("tenant_id", tenantId)
    .eq("colaborador_id", id)
    .eq("status", "rascunho");

  await logAuditEvent({
    acao: "colaborador.reativado",
    tenantId,
    entidadeTipo: "colaborador",
    entidadeId: id,
    metadata: {
      auth_desbanido: authDesbanido,
      user_id: colab.user_id,
      rescisoes_canceladas: rescCanceladas ?? 0,
    },
  });

  revalidatePath("/rh");
  revalidatePath("/rh/colaboradores");
  revalidatePath(`/rh/colaboradores/${id}`);
  revalidatePath("/rh/rescisoes");
  return { ok: true, id };
}
