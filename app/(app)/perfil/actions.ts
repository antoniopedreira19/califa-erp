"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import { createClient } from "@/lib/supabase/server";
import type {
  ColaboradorFeriasPeriodo,
  TipoContratacao,
} from "@/lib/types";
import { solicitarFeriasSchema } from "@/lib/ferias/solicitar-ferias-schema";
import { decidirStatusInicialSolicitacao } from "@/lib/ferias/decidir-status-inicial-solicitacao";
import { normalizarChavePix, type PixTipo } from "@/lib/perfil/pix";

type ActionResult =
  | { ok: true; id: string }
  | { ok: false; message: string; fieldErrors?: Record<string, string[]> };

function diasEntre(iniStr: string, fimStr: string): number {
  const ini = new Date(iniStr + "T00:00:00");
  const fim = new Date(fimStr + "T00:00:00");
  return Math.floor((fim.getTime() - ini.getTime()) / 86_400_000) + 1;
}

// ---------- Server action: solicitar ----------

export async function solicitarFerias(input: unknown): Promise<ActionResult> {
  const session = await requireSession();
  const parsed = solicitarFeriasSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Dados inválidos.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  const dados = parsed.data;

  const supabase = createClient();

  // Busca colaborador vinculado ao user atual
  const { data: colab } = await supabase
    .from("colaboradores")
    .select("id, tenant_id, tipo_contratacao, lider_id")
    .eq("user_id", session.profile.id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();

  if (!colab) {
    return {
      ok: false,
      message:
        "Seu login não está vinculado a um colaborador. Procure o RH para fazer o vínculo.",
    };
  }

  // Regra de negócio: abono_avulso é só para PJ (modelo California, F3).
  // CLT clássico tem abono_combinado (= abono dentro do bloco de férias),
  // modelado em UI futura. Hoje bloqueamos abono_avulso para CLT.
  const tipoColab = colab.tipo_contratacao as TipoContratacao;
  if (dados.tipo === "abono_avulso" && tipoColab === "clt") {
    return {
      ok: false,
      message:
        "Abono avulso só é disponível para PJ. Como CLT, você vende abono junto do gozo de férias.",
      fieldErrors: { tipo: ["Abono avulso indisponível para CLT."] },
    };
  }

  const diasFolga = diasEntre(dados.data_inicio, dados.data_fim);
  // Pra abono_combinado, `dias` é o TOTAL consumido do saldo (folga + vendidos).
  // Pros outros tipos, `dias = diasFolga` (dias_abono é sempre 0).
  const dias = diasFolga + dados.dias_abono;
  if (diasFolga <= 0 || dias > 30) {
    return {
      ok: false,
      message: "A solicitação precisa ter entre 1 e 30 dias.",
      fieldErrors: { data_fim: ["Período inválido."] },
    };
  }

  // Se é usufruto/abono_combinado, confere saldo do período informado
  let periodo: ColaboradorFeriasPeriodo | null = null;
  if (dados.periodo_id) {
    const { data: p } = await supabase
      .from("colaboradores_ferias_periodos")
      .select("*")
      .eq("id", dados.periodo_id)
      .eq("colaborador_id", colab.id)
      .maybeSingle();

    if (!p) {
      return {
        ok: false,
        message: "Período aquisitivo não encontrado.",
      };
    }

    periodo = p as ColaboradorFeriasPeriodo;

    if (
      periodo.status !== "apto" &&
      periodo.status !== "em_alerta" &&
      periodo.status !== "vencido" &&
      periodo.status !== "incompleto"
    ) {
      return {
        ok: false,
        message:
          "Este período aquisitivo não está disponível para solicitação (status: " +
          periodo.status +
          ").",
        fieldErrors: { periodo_id: ["Período indisponível."] },
      };
    }

    // Período ainda em curso (12 meses não completos): aceita a solicitação
    // antecipada DESDE QUE (a) o colaborador NÃO tenha nenhum período
    // apto/em_alerta/vencido com saldo pra gastar (usa primeiro o direito
    // já adquirido), (b) seja o PRÓXIMO período incompleto (não um futuro
    // distante) e (c) o gozo comece pelo menos 1 dia após o fim do
    // aquisitivo. A regra (c) vale pra usufruto/combinado — abono_avulso
    // usa hoje só pra marcar competência da folha e não implica gozo.
    if (periodo.status === "incompleto") {
      const { data: ativos } = await supabase
        .from("colaboradores_ferias_periodos")
        .select("id, dias_direito, status")
        .eq("colaborador_id", colab.id)
        .in("status", ["apto", "em_alerta", "vencido"]);

      if (ativos && ativos.length > 0) {
        const idsAtivos = ativos.map(
          (a) => (a as { id: string }).id,
        );
        const { data: ocupacoes } = await supabase
          .from("colaboradores_ferias_lancamentos")
          .select("periodo_id, dias")
          .in("periodo_id", idsAtivos)
          .in("status", [
            "pendente_aprovacao",
            "aguardando_gestor",
            "aprovado",
            "concluido",
          ]);

        const ocupadoPorPeriodo = new Map<string, number>();
        for (const o of ocupacoes ?? []) {
          const row = o as { periodo_id: string; dias: number };
          ocupadoPorPeriodo.set(
            row.periodo_id,
            (ocupadoPorPeriodo.get(row.periodo_id) ?? 0) + (row.dias ?? 0),
          );
        }

        const temAtivoComSaldo = ativos.some((a) => {
          const row = a as { id: string; dias_direito: number };
          return (
            row.dias_direito - (ocupadoPorPeriodo.get(row.id) ?? 0) > 0
          );
        });

        if (temAtivoComSaldo) {
          return {
            ok: false,
            message:
              "Você ainda tem período aquisitivo com saldo pra usar. Solicite primeiro desse — a antecipação do próximo período só libera quando o atual acabar.",
            fieldErrors: {
              periodo_id: ["Use o período atual primeiro."],
            },
          };
        }
      }

      const { data: outrosIncompletos } = await supabase
        .from("colaboradores_ferias_periodos")
        .select("id, numero")
        .eq("colaborador_id", colab.id)
        .eq("status", "incompleto")
        .order("numero", { ascending: true })
        .limit(1);
      const primeiroIncompletoId = outrosIncompletos?.[0]?.id ?? null;
      if (primeiroIncompletoId && primeiroIncompletoId !== periodo.id) {
        return {
          ok: false,
          message:
            "Só é possível solicitar antecipado do próximo período aquisitivo. Períodos futuros mais distantes abrem conforme o anterior encerra.",
          fieldErrors: { periodo_id: ["Período muito distante."] },
        };
      }

      if (dados.tipo !== "abono_avulso") {
        const inicioGozo = new Date(dados.data_inicio + "T00:00:00");
        const fimAquisitivo = new Date(periodo.aquisitivo_fim + "T00:00:00");
        const primeiroDiaValido = new Date(fimAquisitivo);
        primeiroDiaValido.setDate(fimAquisitivo.getDate() + 1);
        if (inicioGozo < primeiroDiaValido) {
          const dataMin = primeiroDiaValido.toLocaleDateString("pt-BR");
          return {
            ok: false,
            message: `Período aquisitivo em curso: as férias só podem começar a partir de ${dataMin} (um dia após completar os 12 meses do período).`,
            fieldErrors: {
              data_inicio: [`Início deve ser igual ou posterior a ${dataMin}.`],
            },
          };
        }
      }
    }

    // Soma dias de lançamentos aprovados + pendentes/em análise do período
    const { data: outrosLancs } = await supabase
      .from("colaboradores_ferias_lancamentos")
      .select("dias, status")
      .eq("periodo_id", periodo.id)
      .in("status", [
        "pendente_aprovacao",
        "em_analise",
        "aprovado",
        "concluido",
      ]);

    const diasOcupados = (outrosLancs ?? []).reduce(
      (acc, l) => acc + ((l as { dias: number }).dias ?? 0),
      0,
    );
    if (diasOcupados + dias > periodo.dias_direito) {
      return {
        ok: false,
        message: `Saldo do período insuficiente: ${diasOcupados} dias já em uso + ${dias} solicitados > ${periodo.dias_direito} de direito.`,
        fieldErrors: { data_fim: ["Dias excedem o saldo do período."] },
      };
    }
  }

  // Insere o lançamento com status pendente_aprovacao
  const { data: lanc, error: insErr } = await supabase
    .from("colaboradores_ferias_lancamentos")
    .insert({
      tenant_id: colab.tenant_id,
      colaborador_id: colab.id,
      periodo_id: dados.periodo_id,
      tipo: dados.tipo,
      data_inicio: dados.data_inicio,
      data_fim: dados.data_fim,
      dias,
      dias_abono: dados.dias_abono,
      // Com líder: nasce em `aguardando_gestor` (etapa 1 — líder aprova).
      // Sem líder: pula direto pra `pendente_aprovacao` (RH aprova).
      status: decidirStatusInicialSolicitacao({ liderId: colab.lider_id }),
      solicitado_por: session.profile.id,
      observacao: dados.observacao || null,
      lancado_direto_por_rh: false,
    })
    .select("id")
    .single();

  if (insErr || !lanc) {
    console.error("[perfil.solicitar.insert]", insErr?.message);
    return {
      ok: false,
      message:
        "Não foi possível registrar sua solicitação. " +
        (insErr?.message ?? ""),
    };
  }

  // Notificação ao RH removida com a limpeza das notificações de férias
  // em 2026-10-03 (migration 20261003000001). Vai renascer no hub central
  // de notificações multi-módulo — ver docs/pendencias/hub-central-notificacoes.md.

  await logAuditEvent({
    acao: "ferias.solicitacao.criada",
    tenantId: colab.tenant_id,
    entidadeTipo: "ferias_lancamento",
    entidadeId: lanc.id,
    metadata: {
      colaborador_id: colab.id,
      tipo: dados.tipo,
      dias,
      data_inicio: dados.data_inicio,
      data_fim: dados.data_fim,
    },
  });

  revalidatePath("/perfil");
  return { ok: true, id: lanc.id };
}

// ---------- Server action: editar meus próprios dados ----------

/**
 * Permite que qualquer usuário logado edite os campos "do perfil" do
 * COLABORADOR vinculado ao próprio login. Admin/RH que precisam editar
 * dados estruturais (CPF, admissão, cargo, alocação) usam a tela
 * `/rh/colaboradores/[id]` — essa action não cobre esses campos.
 *
 * Campos permitidos (alinhado com o PO em 2026-10-03):
 *  - Contato: telefone, email_pessoal
 *  - Endereço: cep, logradouro, numero, complemento, bairro, cidade, uf
 *  - Banco: banco_codigo, banco_nome, agencia, agencia_dv, conta,
 *    conta_dv, tipo_conta
 *  - PIX: pix_tipo, pix_chave
 *
 * Qualquer outro campo passado é ignorado.
 */

const UF_SCHEMA = z
  .string()
  .trim()
  .regex(/^[A-Z]{2}$/, "UF inválida (use 2 letras maiúsculas).");

const editarMeuPerfilSchema = z.object({
  // Contato
  telefone: z.string().trim().max(20).optional().nullable(),
  email_pessoal: z
    .string()
    .trim()
    .toLowerCase()
    .email("Email pessoal inválido.")
    .optional()
    .nullable()
    .or(z.literal("")),

  // Endereço
  cep: z.string().trim().max(10).optional().nullable(),
  logradouro: z.string().trim().max(200).optional().nullable(),
  numero: z.string().trim().max(20).optional().nullable(),
  complemento: z.string().trim().max(100).optional().nullable(),
  bairro: z.string().trim().max(100).optional().nullable(),
  cidade: z.string().trim().max(100).optional().nullable(),
  uf: UF_SCHEMA.optional().nullable().or(z.literal("")),

  // Banco
  banco_codigo: z.string().trim().max(10).optional().nullable(),
  banco_nome: z.string().trim().max(100).optional().nullable(),
  agencia: z.string().trim().max(10).optional().nullable(),
  agencia_dv: z.string().trim().max(2).optional().nullable(),
  conta: z.string().trim().max(20).optional().nullable(),
  conta_dv: z.string().trim().max(2).optional().nullable(),
  tipo_conta: z
    .enum(["corrente", "poupanca", "pagamento"])
    .optional()
    .nullable()
    .or(z.literal("")),

  // PIX
  pix_tipo: z
    .enum(["cpf", "cnpj", "email", "telefone", "aleatoria"])
    .optional()
    .nullable()
    .or(z.literal("")),
  pix_chave: z.string().trim().max(200).optional().nullable(),
});

function normalizarVazios<T extends Record<string, unknown>>(obj: T): T {
  // Converte strings vazias em null — simplifica o update no banco.
  const out = {} as Record<string, unknown>;
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    out[k] = v === "" ? null : v;
  }
  return out as T;
}

export async function editarMeuPerfil(
  input: unknown,
): Promise<ActionResult> {
  const session = await requireSession();

  const parsed = editarMeuPerfilSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Verifique os campos destacados.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  const dados = normalizarVazios(parsed.data);

  // CHECK colaboradores_pix_formato exige E.164 pra telefone e só dígitos
  // pra CPF/CNPJ. Normaliza antes do UPDATE pra aceitar o que o usuário
  // digita com máscara.
  if ("pix_chave" in dados) {
    const tipo = (dados.pix_tipo ?? null) as PixTipo | null;
    (dados as Record<string, unknown>).pix_chave = normalizarChavePix(
      tipo,
      (dados as Record<string, unknown>).pix_chave as string | null,
    );
  }

  const supabase = createClient();

  // Carrega o colaborador vinculado ao próprio profile. Essa é a única
  // garantia de autorização: user só edita o próprio.
  const { data: colab } = await supabase
    .from("colaboradores")
    .select("id, tenant_id")
    .eq("user_id", session.profile.id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();

  if (!colab) {
    return {
      ok: false,
      message:
        "Seu login não está vinculado a um colaborador. Procure o RH para fazer o vínculo.",
    };
  }

  const { error: updErr } = await supabase
    .from("colaboradores")
    .update(dados)
    .eq("id", colab.id)
    .eq("tenant_id", colab.tenant_id);

  if (updErr) {
    console.error("[perfil.editar.update]", updErr.message);
    return {
      ok: false,
      message: "Não foi possível salvar: " + updErr.message,
    };
  }

  await logAuditEvent({
    acao: "colaborador.editado_pelo_proprio",
    tenantId: colab.tenant_id,
    entidadeTipo: "colaborador",
    entidadeId: colab.id,
    metadata: {
      campos_alterados: Object.keys(dados),
    },
  });

  revalidatePath("/perfil");
  return { ok: true, id: colab.id };
}

// ---------- Server action: cancelar o próprio lançamento ----------

export async function cancelarMinhaSolicitacao(
  lancamentoId: string,
): Promise<ActionResult> {
  const session = await requireSession();

  if (!lancamentoId || typeof lancamentoId !== "string") {
    return { ok: false, message: "ID do lançamento inválido." };
  }

  const supabase = createClient();

  // Confirma propriedade e estado cancelável
  const { data: lanc } = await supabase
    .from("colaboradores_ferias_lancamentos")
    .select("id, tenant_id, colaborador_id, status, data_inicio")
    .eq("id", lancamentoId)
    .maybeSingle();

  if (!lanc) {
    return { ok: false, message: "Lançamento não encontrado." };
  }

  // Só pode cancelar o próprio
  const { data: colab } = await supabase
    .from("colaboradores")
    .select("id")
    .eq("user_id", session.profile.id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();

  if (!colab || colab.id !== lanc.colaborador_id) {
    return {
      ok: false,
      message: "Você não pode cancelar este lançamento.",
    };
  }

  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const dataInicio = new Date(lanc.data_inicio + "T00:00:00");
  const cancelavel =
    lanc.status === "pendente_aprovacao" ||
    (lanc.status === "aprovado" && dataInicio > hoje);

  if (!cancelavel) {
    return {
      ok: false,
      message:
        "Esse lançamento não pode mais ser cancelado por você. Fale com o RH.",
    };
  }

  const { error: updErr } = await supabase
    .from("colaboradores_ferias_lancamentos")
    .update({ status: "cancelado" })
    .eq("id", lanc.id);

  if (updErr) {
    console.error("[perfil.cancelar]", updErr.message);
    return {
      ok: false,
      message: "Não foi possível cancelar: " + updErr.message,
    };
  }

  await logAuditEvent({
    acao: "ferias.solicitacao.cancelada_pelo_colaborador",
    tenantId: lanc.tenant_id,
    entidadeTipo: "ferias_lancamento",
    entidadeId: lanc.id,
    metadata: { status_anterior: lanc.status },
  });

  revalidatePath("/perfil");
  return { ok: true, id: lanc.id };
}

// ---------- Server action: foto de perfil ----------

const BUCKET_DOCUMENTOS = "colaboradores-documentos";

/**
 * Define (ou remove) a foto de perfil da própria pessoa.
 *
 * A foto é a mesma do cadastro de boas-vindas: o documento tipo "foto" em
 * `colaboradores_documentos`, com o atalho em `colaboradores.foto_path`.
 * O Editar sobe o JPEG recortado com `uploadDocumentoDoMeuPerfil` (que já
 * registra o documento) e chama esta action com o id do documento novo.
 *
 * - `documentoId` preenchido: vira a foto atual; as fotos anteriores da
 *   pessoa (arquivo e linha) são apagadas, para ficar uma só.
 * - `documentoId` null: remove a foto (volta às iniciais) e apaga as fotos.
 *
 * Só a própria pessoa: o colaborador vem do login da sessão.
 */
export async function definirMinhaFotoDePerfil(input: {
  documentoId: string | null;
}): Promise<ActionResult> {
  const session = await requireSession();
  const supabase = createClient();

  const { data: colab } = await supabase
    .from("colaboradores")
    .select("id, tenant_id, foto_path")
    .eq("user_id", session.profile.id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();

  if (!colab) {
    return {
      ok: false,
      message:
        "Seu login não está vinculado a um colaborador. Procure o RH para fazer o vínculo.",
    };
  }

  const { data: fotos } = await supabase
    .from("colaboradores_documentos")
    .select("id, arquivo_path")
    .eq("tenant_id", colab.tenant_id)
    .eq("colaborador_id", colab.id)
    .eq("tipo", "foto");
  const todas = (fotos ?? []) as Array<{ id: string; arquivo_path: string }>;

  let novoPath: string | null = null;
  if (input.documentoId) {
    const nova = todas.find((f) => f.id === input.documentoId);
    if (!nova) {
      return { ok: false, message: "Foto não encontrada. Envie de novo." };
    }
    novoPath = nova.arquivo_path;
  }

  // Pela mesma RPC do cadastro de boas-vindas: o RLS de `colaboradores` só
  // deixa admin/RH atualizarem a linha, e a RPC (security definer, filtrada
  // por auth.uid()) grava só as chaves enviadas. '' vira null.
  const { error: updErr } = await supabase.rpc(
    "atualizar_meu_perfil_colaborador",
    { p_dados: { foto_path: novoPath ?? "" } },
  );

  if (updErr) {
    console.error("[perfil.foto.update]", updErr.message);
    return {
      ok: false,
      message: "Não foi possível salvar a foto: " + updErr.message,
    };
  }

  // Fica uma foto só: as anteriores saem (arquivo e linha).
  const antigas = todas.filter((f) => f.id !== input.documentoId);
  if (antigas.length > 0) {
    await supabase.storage
      .from(BUCKET_DOCUMENTOS)
      .remove(antigas.map((f) => f.arquivo_path));
    const { error: delErr } = await supabase
      .from("colaboradores_documentos")
      .delete()
      .in(
        "id",
        antigas.map((f) => f.id),
      );
    if (delErr) {
      console.error("[perfil.foto.limpar-antigas]", delErr.message);
    }
  }

  await logAuditEvent({
    acao: novoPath ? "perfil.foto_alterada" : "perfil.foto_removida",
    tenantId: colab.tenant_id,
    entidadeTipo: "colaborador",
    entidadeId: colab.id,
    metadata: {
      documento_id: input.documentoId,
      fotos_apagadas: antigas.length,
    },
  });

  // O avatar da barra lateral fica no layout: revalida tudo.
  revalidatePath("/", "layout");
  return { ok: true, id: colab.id };
}
