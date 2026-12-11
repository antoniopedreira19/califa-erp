"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import { checarPermissao } from "@/lib/permissoes-server";
import { createClient } from "@/lib/supabase/server";
import {
  gerarFolhaSchema,
  linhaFolhaSchema,
} from "@/lib/validations/rh-folhas";

type ActionResult<T = Record<string, unknown>> =
  | ({ ok: true } & T)
  | { ok: false; message: string; fieldErrors?: Record<string, string[]> };

/**
 * Gera a folha de uma competência. Idempotente por colaborador.
 *
 * A regra mora no banco, em `gerar_folha_da_competencia` (decisão 218,
 * migration 20261027100003), para o botão e a rotina diária que faz a folha
 * do mês seguinte nascer sozinha usarem a mesma. A função roda com a RLS de
 * quem clicou e numa transação só: a soma 100 das alocações é conferida no
 * fim, e se falhar nada fica.
 *
 * Modelo de alocação (2026-09-23):
 *   • Camada 1 tem 1 alocação vigente por colaborador — ou regional
 *     específica (100% ali) ou "toda a empresa" (regional_id=null,
 *     usa_rateio_empresa=true).
 *   • Snapshot da folha (`folhas_pagamento_alocacoes`) continua sendo
 *     N linhas com % somando 100 — o motor EXPANDE aqui:
 *       - regional específica → 1 linha 100%
 *       - toda a empresa → N linhas conforme rateio da empresa+ano da
 *         competência (empresas_rateios_regionais), só as regionais com % > 0
 *   • Se toggle=ON e a empresa não tem rateio configurado pra o ano da
 *     competência, colaborador é pulado com aviso.
 *
 * Regra de inclusão: fluxo PJ (origem=california) — pj, mei e a parte Recibo
 * do híbrido clt_recibo — que esteve ativo em qualquer dia da competência
 * (data_admissao <= último dia AND (status=ativo OR data_encerramento >=
 * primeiro dia)). CLT puro, estágio e sócio vêm pela importação do PDF da
 * contabilidade.
 */
export type DescontoFerias = {
  nome: string;
  dias_ferias: number;
  salario_original: number;
  salario_ajustado: number;
};

/** Resultado da tentativa de aplicar benefícios logo depois da geração.
 *  - aplicou_junto: snapshot novo gravado e desconto aplicado nas linhas PJ
 *  - ja_vigente: competência já tinha fechamento vigente — nada a fazer, o
 *    botão "Aplicar" segue disponível pra reaplicar idempotente se precisar
 *  - sem_vinculos: nenhum colaborador tem vínculo de benefício ativo
 *  - catalogo_incompleto: algum benefício ativo sem fornecedor/empresa/etc.;
 *    RH precisa corrigir em /rh/beneficios antes
 *  - erro: qualquer outra falha do RPC (loggada, não quebra a geração)
 *  - pulado_nada_criado: a geração não resultou em nenhuma linha PJ — não
 *    faz sentido tentar aplicar */
export type BeneficiosAutoResultado = {
  aplicou: boolean;
  motivo:
    | "aplicou_junto"
    | "ja_vigente"
    | "sem_vinculos"
    | "catalogo_incompleto"
    | "erro"
    | "pulado_nada_criado";
  fechamento_id: string | null;
  folha_linhas_afetadas: number;
  qtd_vinculos: number;
  total_colaborador: number;
};

export async function gerarFolha(input: {
  ano: number;
  mes: number;
}): Promise<
  ActionResult<{
    criadas: number;
    ja_existiam: number;
    pulados_sem_salario: string[];
    pulados_sem_alocacao: string[];
    pulados_sem_rateio: string[];
    descontados: DescontoFerias[];
    beneficios_auto: BeneficiosAutoResultado;
  }>
> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.folhas.editar_rh");
  if (!gate.ok) return gate;

  const parsed = gerarFolhaSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Competência inválida.",
    };
  }
  const { ano, mes } = parsed.data;

  const supabase = createClient();
  const tenantId = session.activeTenant.id;

  const { data, error } = await supabase.rpc("gerar_folha_da_competencia", {
    p_tenant_id: tenantId,
    p_ano: ano,
    p_mes: mes,
  });
  if (error || !data) {
    console.error("[folha.gerar]", error?.message ?? "sem retorno");
    return { ok: false, message: "Falha ao gerar a folha." };
  }
  const resultado = data as {
    criadas: number;
    ja_existiam: number;
    pulados_sem_salario: string[];
    pulados_sem_alocacao: string[];
    pulados_sem_rateio: string[];
    descontados?: DescontoFerias[];
  };
  const descontados = resultado.descontados ?? [];

  if (resultado.criadas > 0) {
    await logAuditEvent({
      acao: "folha.gerada",
      tenantId,
      entidadeTipo: "folha",
      entidadeId: `${ano}-${String(mes).padStart(2, "0")}`,
      metadata: {
        ano,
        mes,
        origem: "california",
        tipos_incluidos: ["pj", "mei", "clt_recibo"],
        criadas: resultado.criadas,
        ja_existiam: resultado.ja_existiam,
        pulados_sem_salario: resultado.pulados_sem_salario,
        pulados_sem_alocacao: resultado.pulados_sem_alocacao,
        pulados_sem_rateio: resultado.pulados_sem_rateio,
        descontados_por_ferias: descontados.length,
      },
    });
  }

  // Tenta aplicar benefícios logo após gerar (jornada manual do RH).
  // Erros do RPC são capturados e não derrubam a geração — a folha JÁ foi
  // criada, o passo 2 da timeline continua disponível como fallback.
  // O cron noturno não passa aqui: chama o RPC `gerar_folha_da_competencia`
  // direto. Por design o cron NÃO aplica benefícios (o fechamento do mês
  // provavelmente ainda não aconteceu quando a folha do mês seguinte nasce).
  let beneficiosAuto: BeneficiosAutoResultado = {
    aplicou: false,
    motivo: "pulado_nada_criado",
    fechamento_id: null,
    folha_linhas_afetadas: 0,
    qtd_vinculos: 0,
    total_colaborador: 0,
  };

  const temLinhasPJ = resultado.criadas > 0 || resultado.ja_existiam > 0;
  if (temLinhasPJ) {
    const { data: aplicacao, error: errAplicar } = await supabase.rpc(
      "aplicar_fechamento_beneficios",
      { p_tenant_id: tenantId, p_ano: ano, p_mes: mes },
    );

    if (errAplicar) {
      const msg = errAplicar.message ?? "";
      if (msg.includes("competencia_ja_aplicada")) {
        beneficiosAuto = { ...beneficiosAuto, motivo: "ja_vigente" };
      } else if (msg.includes("nenhum_vinculo_ativo")) {
        beneficiosAuto = { ...beneficiosAuto, motivo: "sem_vinculos" };
      } else if (msg.includes("catalogo_incompleto")) {
        beneficiosAuto = { ...beneficiosAuto, motivo: "catalogo_incompleto" };
      } else {
        console.error("[folha.gerar.beneficios_auto]", msg);
        beneficiosAuto = { ...beneficiosAuto, motivo: "erro" };
      }
    } else {
      const row = Array.isArray(aplicacao) ? aplicacao[0] : aplicacao;
      beneficiosAuto = {
        aplicou: true,
        motivo: "aplicou_junto",
        fechamento_id: row?.fechamento_id ?? null,
        folha_linhas_afetadas: Number(row?.folha_linhas_afetadas ?? 0),
        qtd_vinculos: Number(row?.qtd_vinculos ?? 0),
        total_colaborador: Number(row?.total_colaborador ?? 0),
      };
      await logAuditEvent({
        acao: "beneficio.fechamento.aplicado",
        tenantId,
        entidadeTipo: "beneficio_fechamento_mensal",
        entidadeId:
          beneficiosAuto.fechamento_id ??
          `${ano}-${String(mes).padStart(2, "0")}`,
        metadata: {
          ano,
          mes,
          disparado_por: "gerar_folha_auto",
          qtd_vinculos: beneficiosAuto.qtd_vinculos,
          total_empresa: Number(row?.total_empresa ?? 0),
          total_colaborador: beneficiosAuto.total_colaborador,
          folha_linhas_afetadas: beneficiosAuto.folha_linhas_afetadas,
        },
      });
      revalidatePath("/rh/beneficios");
    }
  }

  revalidatePath("/rh/folhas");
  revalidatePath(`/rh/folhas/${ano}-${String(mes).padStart(2, "0")}`);
  return { ok: true, ...resultado, descontados, beneficios_auto: beneficiosAuto };
}

/**
 * Edita uma linha da folha pelo RH. Só permitido quando status é
 * rascunho ou pendente_correcao. Se estava pendente_correcao, o
 * motivo_pendencia é limpo (mas o motivo permanece no audit).
 *
 * Regra da soma=100 é enforçada pelo constraint trigger deferred no
 * banco. Aqui só orquestra o swap: deleta as alocações antigas, insere
 * as novas — o trigger valida no commit.
 */
export async function editarLinhaFolhaRh(
  folhaId: string,
  payload: {
    salario_base: string;
    alocacoes: {
      empresa_id: string;
      regional_id: string;
      percentual: string;
    }[];
    ajustes?: {
      tipo: "desconto" | "acrescimo";
      descricao: string;
      valor: string;
    }[];
  },
): Promise<ActionResult> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.folhas.editar_rh");
  if (!gate.ok) return gate;

  const parsed = linhaFolhaSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Verifique os campos destacados.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const supabase = createClient();
  const tenantId = session.activeTenant.id;

  // 1) Confirma que a linha existe, pertence ao tenant e está em estado editável pelo RH
  const { data: folha, error: folhaError } = await supabase
    .from("folhas_pagamento")
    .select(
      "id, salario_base, status, colaborador_id, competencia_ano, competencia_mes",
    )
    .eq("id", folhaId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (folhaError || !folha) {
    return { ok: false, message: "Linha da folha não encontrada." };
  }
  if (folha.status !== "rascunho" && folha.status !== "pendente_correcao") {
    return {
      ok: false,
      message: `Linha em status "${folha.status}" não é editável pelo RH.`,
    };
  }

  const valorAnterior = String(folha.salario_base);

  // Cálculo do líquido final que vai pro financeiro:
  //   salario_base = base - Σ descontos + Σ acréscimos
  // O usuário digita a "base" no campo "Valor da folha"; os ajustes entram
  // como linhas separadas em folhas_pagamento_ajustes pra manter o rastro
  // (empréstimo, bônus pontual etc.). salario_base continua sendo o valor
  // que o financeiro paga, invariante de todo o módulo de contas a pagar.
  const baseNumero = Number(parsed.data.salario_base);
  const somaDescontos = parsed.data.ajustes
    .filter((a) => a.tipo === "desconto")
    .reduce((acc, a) => acc + Number(a.valor), 0);
  const somaAcrescimos = parsed.data.ajustes
    .filter((a) => a.tipo === "acrescimo")
    .reduce((acc, a) => acc + Number(a.valor), 0);
  const liquido = baseNumero - somaDescontos + somaAcrescimos;

  if (!(liquido > 0)) {
    return {
      ok: false,
      message:
        "Líquido final ficou zero ou negativo. Revise a base e os ajustes.",
    };
  }

  const salarioBaseFinal = (Math.round(liquido * 100) / 100).toFixed(2);

  // 2) Atualiza o salario_base + limpa motivo_pendencia se estava pendente
  const patch: {
    salario_base: string;
    motivo_pendencia?: string | null;
  } = {
    salario_base: salarioBaseFinal,
  };
  if (folha.status === "pendente_correcao") {
    patch.motivo_pendencia = null;
  }

  const { error: upError } = await supabase
    .from("folhas_pagamento")
    .update(patch)
    .eq("id", folhaId);
  if (upError) {
    console.error("[folha.editar_rh.folha]", upError.message);
    return { ok: false, message: "Falha ao atualizar a linha." };
  }

  // 3) Swap das alocações (deleta antigas, insere novas — trigger deferred valida no commit)
  const { error: delError } = await supabase
    .from("folhas_pagamento_alocacoes")
    .delete()
    .eq("folha_id", folhaId);
  if (delError) {
    console.error("[folha.editar_rh.del_aloc]", delError.message);
    return { ok: false, message: "Falha ao substituir alocações." };
  }

  const linhasAloc = parsed.data.alocacoes.map((a) => ({
    tenant_id: tenantId,
    folha_id: folhaId,
    empresa_id: a.empresa_id,
    regional_id: a.regional_id,
    percentual: a.percentual,
  }));

  const { error: insError } = await supabase
    .from("folhas_pagamento_alocacoes")
    .insert(linhasAloc);
  if (insError) {
    console.error("[folha.editar_rh.ins_aloc]", insError.message);
    if (insError.message.includes("Rateio de alocacoes")) {
      return {
        ok: false,
        message: "A soma dos percentuais das alocações precisa dar 100.",
      };
    }
    return { ok: false, message: "Falha ao gravar alocações." };
  }

  // 4) Swap dos ajustes: deleta os antigos, insere os novos. Mesmo padrão
  //    das alocações. Sem transação explícita porque o supabase-js não
  //    expõe uma, mas um ajuste orfão (apagado sem reinserção) é só perda
  //    visual — o salario_base já foi atualizado no passo 2 com o líquido
  //    correto.
  const { error: delAjError } = await supabase
    .from("folhas_pagamento_ajustes")
    .delete()
    .eq("folha_pagamento_id", folhaId);
  if (delAjError) {
    console.error("[folha.editar_rh.del_ajustes]", delAjError.message);
    return { ok: false, message: "Falha ao substituir ajustes." };
  }

  if (parsed.data.ajustes.length > 0) {
    const linhasAjustes = parsed.data.ajustes.map((a) => ({
      tenant_id: tenantId,
      folha_pagamento_id: folhaId,
      tipo: a.tipo,
      descricao: a.descricao,
      valor: a.valor,
      created_by: session.profile.id,
    }));
    const { error: insAjError } = await supabase
      .from("folhas_pagamento_ajustes")
      .insert(linhasAjustes);
    if (insAjError) {
      console.error("[folha.editar_rh.ins_ajustes]", insAjError.message);
      return { ok: false, message: "Falha ao gravar ajustes." };
    }
  }

  await logAuditEvent({
    acao: "folha.linha.editada_rh",
    tenantId,
    entidadeTipo: "folha",
    entidadeId: folhaId,
    metadata: {
      colaborador_id: folha.colaborador_id,
      competencia: `${folha.competencia_ano}-${String(folha.competencia_mes).padStart(2, "0")}`,
      salario_anterior: valorAnterior,
      salario_novo: salarioBaseFinal,
      base_informada: parsed.data.salario_base,
      alocacoes_novas: parsed.data.alocacoes,
      ajustes_novos: parsed.data.ajustes,
      status_anterior: folha.status,
    },
  });

  const chaveCompetencia = `${folha.competencia_ano}-${String(folha.competencia_mes).padStart(2, "0")}`;
  revalidatePath("/rh");
  revalidatePath("/rh/folhas");
  revalidatePath(`/rh/folhas/${chaveCompetencia}`);
  return { ok: true, id: folhaId };
}

/**
 * Atualiza a folha PJ em rascunho desta competência. Faz dois passos:
 *
 *   1. Inclui colaboradores admitidos/cadastrados DEPOIS da geração inicial
 *      (gerar_folha_da_competencia — idempotente via NOT EXISTS por
 *      colaborador+competência). Devolve `novos_incluidos` e, por nome,
 *      os pulados por falta de salário vigente, alocação ou rateio.
 *   2. Re-sincroniza as linhas em rascunho (as antigas E as recém-criadas)
 *      com o estado atual do cadastro: salário vigente, pro-rata de férias
 *      e de admissão/encerramento, desconto de benefícios conforme vínculos
 *      vigentes, e cancelamento automático de linhas de colaborador
 *      rescindido. Preserva ajustes avulsos (apenas lê pra compor o
 *      cálculo, nunca altera).
 *
 * Caso de uso: colaborador foi admitido depois da geração mensal, ou o RH
 * reajustou um salário, ou um colaborador em rascunho adicionou/removeu
 * dependente. A folha congela o snapshot inicial; esse botão alinha tudo
 * sem precisar abrir drawer uma a uma nem apagar e regerar a folha.
 *
 * Respeita CLT+Recibo: a linha da folha PJ guarda só a parte do recibo
 * (= salario_vigente.valor_recibo quando preenchido, senão metade do valor).
 *
 * Só mexe em status 'rascunho' — linhas já enviadas/aprovadas/pagas são
 * imutáveis por desenho. Linhas em 'pendente_correcao' são editadas no
 * drawer da linha (o RH precisa decidir item a item como corrigir).
 *
 * Se a competência não tem NENHUMA linha rascunho PJ E nenhum novo
 * admitido elegível, devolve `sem_rascunho: true` e a UI mostra aviso
 * específico ("todas estão enviadas").
 *
 * NÃO mexe no snapshot `beneficio_fechamento_linha`. Para colaboradores
 * recém-incluídos, o desconto é calculado na linha mas o snapshot do mês
 * precisa ser regenerado em /rh/beneficios se o RH quiser incluir os
 * novos na foto consolidada.
 */
export async function ressincronizarSalariosPj(input: {
  ano: number;
  mes: number;
}): Promise<
  ActionResult<{
    atualizadas: number;
    inalteradas: number;
    puladas_sem_vigente: string[];
    recalculadas_ferias: number;
    recalculadas_beneficios: number;
    canceladas_rescisao: number;
    sem_rascunho: boolean;
    novos_incluidos: number;
    novos_pulados_sem_salario: string[];
    novos_pulados_sem_alocacao: string[];
    novos_pulados_sem_rateio: string[];
  }>
> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.folhas.editar_rh");
  if (!gate.ok) return gate;

  const parsed = gerarFolhaSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Competência inválida." };
  }
  const { ano, mes } = parsed.data;

  const supabase = createClient();
  const tenantId = session.activeTenant.id;

  // Passo 1: inclui admitidos depois da geração inicial. A RPC tem NOT EXISTS
  // por colaborador+competência, então é idempotente: só cria linha pra quem
  // ainda não tem. Ignora benefícios (o snapshot já foi aplicado uma vez na
  // geração original; linhas novas pegam o desconto no passo 2 via
  // ressincronizar_salarios_pj, mas NÃO entram no snapshot
  // `beneficio_fechamento_linha` — o RH precisa reaplicar manualmente em
  // /rh/beneficios se quiser snapshot incluindo os novos.
  const { data: dataGerar, error: errorGerar } = await supabase.rpc(
    "gerar_folha_da_competencia",
    { p_tenant_id: tenantId, p_ano: ano, p_mes: mes },
  );
  if (errorGerar) {
    console.error("[folha.ressync.gerar]", errorGerar.message);
    return {
      ok: false,
      message: `Falha ao incluir novos admitidos: ${errorGerar.message}`,
    };
  }
  const resGerar = (dataGerar ?? {}) as {
    criadas?: number;
    pulados_sem_salario?: string[];
    pulados_sem_alocacao?: string[];
    pulados_sem_rateio?: string[];
  };
  const novos_incluidos = resGerar.criadas ?? 0;
  const novos_pulados_sem_salario = resGerar.pulados_sem_salario ?? [];
  const novos_pulados_sem_alocacao = resGerar.pulados_sem_alocacao ?? [];
  const novos_pulados_sem_rateio = resGerar.pulados_sem_rateio ?? [];

  // Passo 2: resync dos valores das linhas em rascunho (as pré-existentes e
  // as recém-criadas no passo 1). Ver migration 20261203995001: sem_rascunho +
  // canceladas_rescisao.
  const { data, error } = await supabase.rpc("ressincronizar_salarios_pj", {
    p_tenant_id: tenantId,
    p_ano: ano,
    p_mes: mes,
  });

  if (error) {
    console.error("[folha.ressync]", error.message);
    return {
      ok: false,
      message: `Falha ao atualizar folha: ${error.message}`,
    };
  }

  const resultado = (data ?? {}) as {
    atualizadas?: number;
    inalteradas?: number;
    puladas_sem_vigente?: string[];
    recalculadas_ferias?: number;
    recalculadas_beneficios?: number;
    canceladas_rescisao?: number;
    sem_rascunho?: boolean;
  };
  const atualizadas = resultado.atualizadas ?? 0;
  const inalteradas = resultado.inalteradas ?? 0;
  const puladas_sem_vigente = resultado.puladas_sem_vigente ?? [];
  const recalculadas_ferias = resultado.recalculadas_ferias ?? 0;
  const recalculadas_beneficios = resultado.recalculadas_beneficios ?? 0;
  const canceladas_rescisao = resultado.canceladas_rescisao ?? 0;
  // `sem_rascunho` indica à UI "folha fechada — nada a fazer". Só vale quando
  // o passo 1 não incluiu nem pulou ninguém novo. Qualquer sinal do passo 1
  // (incluiu ou tem lista de pulados) significa que há algo a comunicar.
  const houveMovimentoPasso1 =
    novos_incluidos > 0 ||
    novos_pulados_sem_salario.length > 0 ||
    novos_pulados_sem_alocacao.length > 0 ||
    novos_pulados_sem_rateio.length > 0;
  const sem_rascunho = houveMovimentoPasso1
    ? false
    : (resultado.sem_rascunho ?? false);

  if (
    atualizadas > 0 ||
    canceladas_rescisao > 0 ||
    novos_incluidos > 0
  ) {
    await logAuditEvent({
      acao: "folha.pj.ressincronizada",
      tenantId,
      entidadeTipo: "folha",
      entidadeId: `${ano}-${String(mes).padStart(2, "0")}`,
      metadata: {
        ano,
        mes,
        atualizadas,
        inalteradas,
        puladas_sem_vigente,
        recalculadas_ferias,
        recalculadas_beneficios,
        canceladas_rescisao,
        novos_incluidos,
        novos_pulados_sem_salario,
        novos_pulados_sem_alocacao,
        novos_pulados_sem_rateio,
      },
    });
  }

  const chaveCompetencia = `${ano}-${String(mes).padStart(2, "0")}`;
  revalidatePath("/rh/folhas");
  revalidatePath(`/rh/folhas/${chaveCompetencia}`);
  return {
    ok: true,
    atualizadas,
    inalteradas,
    puladas_sem_vigente,
    recalculadas_ferias,
    recalculadas_beneficios,
    canceladas_rescisao,
    sem_rascunho,
    novos_incluidos,
    novos_pulados_sem_salario,
    novos_pulados_sem_alocacao,
    novos_pulados_sem_rateio,
  };
}

/**
 * Envia uma linha de folha do RH para o financeiro. Muda status de
 * rascunho|pendente_correcao → enviada. Limpa motivo_pendencia se
 * estava em pendente_correcao.
 */
export async function enviarLinhaFolha(
  folhaId: string,
): Promise<ActionResult> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.folhas.editar_rh");
  if (!gate.ok) return gate;

  const supabase = createClient();
  const tenantId = session.activeTenant.id;

  const { data: folha, error: folhaError } = await supabase
    .from("folhas_pagamento")
    .select("id, status, competencia_ano, competencia_mes, colaborador_id")
    .eq("id", folhaId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (folhaError || !folha) {
    return { ok: false, message: "Linha da folha não encontrada." };
  }
  if (folha.status !== "rascunho" && folha.status !== "pendente_correcao") {
    return {
      ok: false,
      message: `Linha em status "${folha.status}" não pode ser enviada.`,
    };
  }

  const { error: upError } = await supabase
    .from("folhas_pagamento")
    .update({
      status: "enviada",
      motivo_pendencia: null,
      enviada_em: new Date().toISOString(),
      enviada_por: session.profile.id,
    })
    .eq("id", folhaId);
  if (upError) {
    console.error("[folha.enviar]", upError.message);
    return { ok: false, message: "Não foi possível enviar." };
  }

  await logAuditEvent({
    acao: "folha.linha.enviada",
    tenantId,
    entidadeTipo: "folha",
    entidadeId: folhaId,
    metadata: {
      colaborador_id: folha.colaborador_id,
      competencia: `${folha.competencia_ano}-${String(folha.competencia_mes).padStart(2, "0")}`,
      status_anterior: folha.status,
    },
  });

  const chave = `${folha.competencia_ano}-${String(folha.competencia_mes).padStart(2, "0")}`;
  revalidatePath("/rh");
  revalidatePath("/rh/folhas");
  revalidatePath(`/rh/folhas/${chave}`);
  revalidatePath("/financeiro/contas-a-pagar");
  return { ok: true, id: folhaId };
}

/**
 * Envia todas as linhas em rascunho|pendente_correcao de uma competência.
 * Ação em lote. Retorna quantas foram enviadas.
 */
export async function enviarFolhaInteira(
  ano: number,
  mes: number,
): Promise<
  ActionResult<{ enviadas: number; falhas: number }>
> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.folhas.editar_rh");
  if (!gate.ok) return gate;

  const supabase = createClient();
  const tenantId = session.activeTenant.id;

  const { data: linhas, error } = await supabase
    .from("folhas_pagamento")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("competencia_ano", ano)
    .eq("competencia_mes", mes)
    .eq("tipo", "salario") // Folha Mensal: nunca mexer em férias/13 por lote
    .in("status", ["rascunho", "pendente_correcao"]);

  if (error) {
    console.error("[folha.enviar_tudo.list]", error.message);
    return { ok: false, message: "Falha ao listar linhas." };
  }

  const ids = ((linhas ?? []) as { id: string }[]).map((l) => l.id);
  if (ids.length === 0) {
    return { ok: true, enviadas: 0, falhas: 0 };
  }

  const { error: upError } = await supabase
    .from("folhas_pagamento")
    .update({
      status: "enviada",
      motivo_pendencia: null,
      enviada_em: new Date().toISOString(),
      enviada_por: session.profile.id,
    })
    .in("id", ids);

  if (upError) {
    console.error("[folha.enviar_tudo.up]", upError.message);
    return { ok: false, message: "Falha ao enviar em lote." };
  }

  await logAuditEvent({
    acao: "folha.linha.enviada",
    tenantId,
    entidadeTipo: "folha",
    entidadeId: `${ano}-${String(mes).padStart(2, "0")}`,
    metadata: { competencia: `${ano}-${mes}`, quantidade: ids.length, lote: true },
  });

  const chave = `${ano}-${String(mes).padStart(2, "0")}`;
  revalidatePath("/rh");
  revalidatePath("/rh/folhas");
  revalidatePath(`/rh/folhas/${chave}`);
  revalidatePath("/financeiro/contas-a-pagar");
  return { ok: true, enviadas: ids.length, falhas: 0 };
}
