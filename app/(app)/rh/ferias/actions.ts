"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import {
  buscarSalarioParaFolha,
  calcularValoresLancamento,
  calcularValoresLancamentoAuto,
  calcularValoresLancamentoPJ,
} from "@/lib/ferias/calcular-valores";
import { criarFolhasDePagamentoDeFerias } from "@/lib/ferias/criar-folhas-pagamento";
import {
  calcularValoresParaAprovar,
  dispararFolhasPagamento,
  type LancamentoParaAprovar,
} from "@/lib/ferias/aprovar-ferias-fluxo-financeiro";
import { overrideLiderRhSchema } from "@/lib/ferias/override-lider-rh-schema";
import {
  lancamentoEnviavel,
  type FolhaMin,
  type NfMin,
} from "@/lib/ferias/lancamento-enviavel";
import {
  decidirCancelamento,
  type StatusLancamento,
} from "@/lib/ferias/decidir-cancelamento";
import {
  gerarReciboFeriasPdf,
  type FormatoRecibo,
} from "@/lib/pdf/recibo-ferias";
import type { FeriasLancamentoTipo, TipoContratacao } from "@/lib/types";

type ActionResult =
  | { ok: true; id: string; aviso?: string }
  | { ok: false; message: string };

function assertRh(role: string): ActionResult | null {
  if (role !== "administrador" && role !== "rh") {
    return { ok: false, message: "Sem permissão para esta ação." };
  }
  return null;
}

import { dataPagamentoSchema } from "@/lib/ferias/enviar-pro-financeiro-schema";

async function carregarLancamento(id: string, tenantId: string) {
  const supabase = createClient();
  const { data } = await supabase
    .from("colaboradores_ferias_lancamentos")
    .select(
      "id, tenant_id, colaborador_id, periodo_id, tipo, dias, dias_abono, data_inicio, data_fim, status, solicitado_por, lancado_direto_por_rh",
    )
    .eq("id", id)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  return data;
}

// ---------- Preview de valores (pra confirmar antes de aprovar) ----------

type ValoresPreview = {
  valor_base_remuneracao: number;
  valor_ferias: number;
  valor_um_terco: number;
  valor_abono: number;
  valor_total: number;
};

type PreviewResult =
  | {
      ok: true;
      tipo: FeriasLancamentoTipo;
      tipo_contratacao: TipoContratacao;
      dias: number;
      dias_abono: number;
      // valores: parte PJ (RPA) para clt_recibo; valores cheios para os outros.
      valores: ValoresPreview | null;
      // valores_clt: só preenchido para clt_recibo. Estimativa bruta sobre
      // a parte CLT do salário (valor − valor_recibo). Serve como preview
      // informativo; o valor real virá no recibo da contabilidade.
      valores_clt: ValoresPreview | null;
    }
  | { ok: false; message: string };

export async function previewValoresFerias(
  lancamentoId: string,
): Promise<PreviewResult> {
  const session = await requireSession();
  const bloqueio = assertRh(session.activeRole);
  if (bloqueio && !bloqueio.ok) {
    return { ok: false, message: bloqueio.message };
  }

  const tenantId = session.activeTenant.id;
  const lanc = await carregarLancamento(lancamentoId, tenantId);
  if (!lanc) return { ok: false, message: "Lançamento não encontrado." };

  const supabase = createClient();
  const { data: colab } = await supabase
    .from("colaboradores")
    .select("tipo_contratacao")
    .eq("id", lanc.colaborador_id)
    .maybeSingle();
  if (!colab) return { ok: false, message: "Colaborador não encontrado." };

  const tipoContratacao = (colab as { tipo_contratacao: TipoContratacao })
    .tipo_contratacao;
  const diasAbono = (lanc as { dias_abono?: number }).dias_abono ?? 0;

  const valores = await calcularValoresLancamentoAuto(
    lanc.colaborador_id,
    lanc.data_inicio,
    tipoContratacao,
    lanc.tipo as FeriasLancamentoTipo,
    lanc.dias,
    diasAbono,
  );

  // Pra clt_recibo, calcula também a parte CLT (bruto estimado) pra mostrar
  // no dialog de aprovação. O valor real sai do recibo da contabilidade.
  let valoresClt: ValoresPreview | null = null;
  if (tipoContratacao === "clt_recibo") {
    const salario = await buscarSalarioParaFolha(
      lanc.colaborador_id,
      lanc.data_inicio,
      tipoContratacao,
    );
    if (salario && salario.parteClt > 0) {
      valoresClt = await calcularValoresLancamento(
        lanc.colaborador_id,
        lanc.data_inicio,
        lanc.tipo as FeriasLancamentoTipo,
        lanc.dias,
        diasAbono,
        salario.parteClt,
        tipoContratacao,
      );
    }
  }

  return {
    ok: true,
    tipo: lanc.tipo as FeriasLancamentoTipo,
    tipo_contratacao: tipoContratacao,
    dias: lanc.dias,
    dias_abono: diasAbono,
    valores,
    valores_clt: valoresClt,
  };
}

// ---------- Aprovar ----------

export async function aprovarLancamento(
  lancamentoId: string,
): Promise<ActionResult> {
  const session = await requireSession();
  const bloqueio = assertRh(session.activeRole);
  if (bloqueio) return bloqueio;

  const tenantId = session.activeTenant.id;
  const lanc = await carregarLancamento(lancamentoId, tenantId);
  if (!lanc) return { ok: false, message: "Lançamento não encontrado." };
  if (lanc.status !== "pendente_aprovacao") {
    return {
      ok: false,
      message:
        "Só é possível aprovar solicitações pendentes ou em análise.",
    };
  }

  const supabase = createClient();

  // Precisa do tipo_contratacao pra calcular corretamente: clt_recibo usa
  // só a parteRpa (parte PJ), não o salário total. Fazemos o lookup antes
  // do UPDATE pra guardar valores corretos no lançamento.
  const { data: colabParaValores } = await supabase
    .from("colaboradores")
    .select("tipo_contratacao")
    .eq("id", lanc.colaborador_id)
    .maybeSingle();
  if (!colabParaValores) {
    return { ok: false, message: "Colaborador não encontrado." };
  }

  const tipoContratacao = (colabParaValores as {
    tipo_contratacao: TipoContratacao;
  }).tipo_contratacao;

  const valores = await calcularValoresParaAprovar({
    colaboradorId: lanc.colaborador_id,
    dataInicio: lanc.data_inicio,
    tipoContratacao,
    tipo: lanc.tipo as FeriasLancamentoTipo,
    dias: lanc.dias,
    diasAbono: (lanc as { dias_abono?: number }).dias_abono ?? 0,
  });

  const updatePayload: Record<string, unknown> = {
    status: "aprovado",
    aprovado_por: session.profile.id,
    aprovado_em: new Date().toISOString(),
    motivo_reprovacao: null,
  };
  if (valores) {
    updatePayload.valor_base_remuneracao = valores.valor_base_remuneracao;
    updatePayload.valor_ferias = valores.valor_ferias;
    updatePayload.valor_um_terco = valores.valor_um_terco;
    updatePayload.valor_abono = valores.valor_abono;
    updatePayload.valor_total = valores.valor_total;
  }

  const { error: updErr } = await supabase
    .from("colaboradores_ferias_lancamentos")
    .update(updatePayload)
    .eq("id", lancamentoId);

  if (updErr) {
    console.error("[rh.ferias.aprovar]", updErr.message);
    return { ok: false, message: "Falha ao aprovar: " + updErr.message };
  }

  const { aviso } = await dispararFolhasPagamento({
    lancamento: lanc as LancamentoParaAprovar,
    colaborador: { id: lanc.colaborador_id, tipo_contratacao: tipoContratacao },
    actorUserId: session.profile.id,
  });
  if (aviso) {
    console.error("[rh.ferias.aprovar.folhas]", aviso);
  }

  await logAuditEvent({
    acao: "ferias.lancamento.aprovado",
    tenantId,
    entidadeTipo: "ferias_lancamento",
    entidadeId: lanc.id,
    metadata: {
      colaborador_id: lanc.colaborador_id,
      tipo: lanc.tipo,
      dias: lanc.dias,
    },
  });

  revalidatePath("/rh/ferias");
  revalidatePath("/perfil");
  revalidatePath("/financeiro/contas-a-pagar");
  return { ok: true, id: lanc.id, aviso };
}

// ---------- Aprovar no lugar do líder (override do RH) ----------

/** RH destrava uma solicitação em `aguardando_gestor` quando o líder
 *  não aprova em tempo útil. Pula a etapa 1 (líder), marca
 *  `aprovacao_lider_override = true` + `motivo_override_lider` (opcional)
 *  e segue direto pro mesmo cálculo de valores + criação de folhas que
 *  `aprovarLancamento` faz. Audit separa com acao
 *  `ferias.lancamento.override_lider_rh`. */
export async function aprovarLancamentoOverrideRh(
  input: unknown,
): Promise<ActionResult> {
  const session = await requireSession();
  const bloqueio = assertRh(session.activeRole);
  if (bloqueio) return bloqueio;

  const parsed = overrideLiderRhSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.flatten().fieldErrors.motivo?.[0] ??
        parsed.error.flatten().fieldErrors.lancamentoId?.[0] ??
        "Dados inválidos.",
    };
  }
  const { lancamentoId, motivo } = parsed.data;

  const tenantId = session.activeTenant.id;
  const lanc = await carregarLancamento(lancamentoId, tenantId);
  if (!lanc) return { ok: false, message: "Lançamento não encontrado." };
  if (lanc.status !== "aguardando_gestor") {
    return {
      ok: false,
      message:
        "Essa solicitação não está mais aguardando o líder — recarregue a lista.",
    };
  }

  const supabase = createClient();

  // Guardar o líder esperado pro audit, mesmo que vazio
  const { data: colab } = await supabase
    .from("colaboradores")
    .select("tipo_contratacao, lider_id")
    .eq("id", lanc.colaborador_id)
    .maybeSingle();
  if (!colab) {
    return { ok: false, message: "Colaborador não encontrado." };
  }
  const tipoContratacao = (colab as { tipo_contratacao: TipoContratacao })
    .tipo_contratacao;
  const liderEsperadoId = (colab as { lider_id: string | null }).lider_id;

  const valores = await calcularValoresParaAprovar({
    colaboradorId: lanc.colaborador_id,
    dataInicio: lanc.data_inicio,
    tipoContratacao,
    tipo: lanc.tipo as FeriasLancamentoTipo,
    dias: lanc.dias,
    diasAbono: (lanc as { dias_abono?: number }).dias_abono ?? 0,
  });

  const updatePayload: Record<string, unknown> = {
    status: "aprovado",
    aprovado_por: session.profile.id,
    aprovado_em: new Date().toISOString(),
    aprovacao_lider_override: true,
    motivo_override_lider: motivo,
    motivo_reprovacao: null,
  };
  if (valores) {
    updatePayload.valor_base_remuneracao = valores.valor_base_remuneracao;
    updatePayload.valor_ferias = valores.valor_ferias;
    updatePayload.valor_um_terco = valores.valor_um_terco;
    updatePayload.valor_abono = valores.valor_abono;
    updatePayload.valor_total = valores.valor_total;
  }

  const { error: updErr } = await supabase
    .from("colaboradores_ferias_lancamentos")
    .update(updatePayload)
    .eq("id", lancamentoId);

  if (updErr) {
    console.error("[rh.ferias.override]", updErr.message);
    return { ok: false, message: "Falha ao aprovar: " + updErr.message };
  }

  const { aviso } = await dispararFolhasPagamento({
    lancamento: lanc as LancamentoParaAprovar,
    colaborador: { id: lanc.colaborador_id, tipo_contratacao: tipoContratacao },
    actorUserId: session.profile.id,
  });
  if (aviso) {
    console.error("[rh.ferias.override.folhas]", aviso);
  }

  await logAuditEvent({
    acao: "ferias.lancamento.override_lider_rh",
    tenantId,
    entidadeTipo: "ferias_lancamento",
    entidadeId: lanc.id,
    metadata: {
      colaborador_id: lanc.colaborador_id,
      lider_esperado_id: liderEsperadoId,
      motivo,
    },
  });

  revalidatePath("/rh/ferias");
  revalidatePath("/perfil");
  revalidatePath("/perfil/equipe");
  revalidatePath("/financeiro/contas-a-pagar");
  return { ok: true, id: lanc.id, aviso };
}

// ---------- Cancelar ----------

/**
 * Cancela uma solicitação de férias. Funciona em qualquer status antes de
 * `enviado_financeiro`. Pra `aprovado`/`nf_anexada`, apaga as folhas em
 * rascunho vinculadas pra não deixar título órfão no financeiro.
 *
 * `motivo_reprovacao` é reusada como coluna de "observação do cancelamento":
 * nessa versão reprovar e cancelar são operacionalmente a mesma coisa, e
 * criar uma coluna nova pra texto opcional não compensa.
 */
export async function cancelarLancamento(
  lancamentoId: string,
  opts?: { observacao?: string },
): Promise<ActionResult> {
  const session = await requireSession();
  const bloqueio = assertRh(session.activeRole);
  if (bloqueio) return bloqueio;

  const tenantId = session.activeTenant.id;
  const lanc = await carregarLancamento(lancamentoId, tenantId);
  if (!lanc) return { ok: false, message: "Lançamento não encontrado." };

  const decisao = decidirCancelamento(lanc.status as StatusLancamento);
  if (!decisao.ok) {
    return { ok: false, message: decisao.message };
  }
  if (decisao.idempotente) {
    return { ok: true, id: lanc.id };
  }

  const observacao = opts?.observacao?.trim() || null;
  const supabase = createClient();

  let folhasApagadas = 0;
  if (decisao.deve_apagar_folhas_rascunho) {
    const { data: deletadas, error: delErr } = await supabase
      .from("folhas_pagamento")
      .delete()
      .eq("tenant_id", tenantId)
      .eq("lancamento_ferias_id", lancamentoId)
      .eq("status", "rascunho")
      .select("id");
    if (delErr) {
      console.error("[rh.ferias.cancelar.folhas]", delErr.message);
      return {
        ok: false,
        message: "Falha ao apagar folhas em rascunho: " + delErr.message,
      };
    }
    folhasApagadas = deletadas?.length ?? 0;
  }

  const { error: updErr } = await supabase
    .from("colaboradores_ferias_lancamentos")
    .update({
      status: "cancelado",
      motivo_reprovacao: observacao,
      aprovado_por: null,
      aprovado_em: null,
    })
    .eq("id", lancamentoId)
    .eq("tenant_id", tenantId);

  if (updErr) {
    console.error("[rh.ferias.cancelar.lanc]", updErr.message);
    return { ok: false, message: "Falha ao cancelar: " + updErr.message };
  }

  await logAuditEvent({
    acao: "ferias.lancamento.cancelado_pelo_rh",
    tenantId,
    entidadeTipo: "ferias_lancamento",
    entidadeId: lanc.id,
    metadata: {
      status_anterior: lanc.status,
      colaborador_id: lanc.colaborador_id,
      folhas_apagadas: folhasApagadas,
      observacao: observacao ?? undefined,
    },
  });

  revalidatePath("/rh/ferias");
  revalidatePath("/perfil");
  revalidatePath("/financeiro/contas-a-pagar");
  return { ok: true, id: lanc.id };
}

// ---------- Editar período (RH) ----------

import { editarPeriodoSchema } from "@/lib/ferias/editar-periodo-schema";
import {
  validarPeriodoEditado,
  type AquisitivoParaValidar,
} from "@/lib/ferias/validar-periodo-editado";

/**
 * Permite ao RH ajustar data_inicio/data_fim/periodo_id de um lançamento
 * ainda não aprovado pelo RH. Útil quando o colaborador digitou errado.
 *
 * Fora de `aguardando_gestor`/`pendente_aprovacao`: erro — o caminho é
 * cancelar e refazer (recalcular valores + deletar folhas é escopo maior).
 */
export async function editarPeriodoLancamento(
  input: unknown,
): Promise<ActionResult> {
  const session = await requireSession();
  const bloqueio = assertRh(session.activeRole);
  if (bloqueio) return bloqueio;

  const parsed = editarPeriodoSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Dados inválidos." };
  }
  const dados = parsed.data;

  const tenantId = session.activeTenant.id;
  const lanc = await carregarLancamento(dados.lancamento_id, tenantId);
  if (!lanc) return { ok: false, message: "Lançamento não encontrado." };

  if (
    lanc.status !== "aguardando_gestor" &&
    lanc.status !== "pendente_aprovacao"
  ) {
    return {
      ok: false,
      message: "Só é possível editar o período antes da aprovação do RH.",
    };
  }

  const supabase = createClient();

  let aquisitivo: AquisitivoParaValidar | null = null;
  if (dados.periodo_id) {
    const { data: periodoRow, error: pErr } = await supabase
      .from("colaboradores_ferias_periodos")
      .select("id, aquisitivo_inicio, data_limite_gozo, dias_direito")
      .eq("id", dados.periodo_id)
      .eq("tenant_id", tenantId)
      .maybeSingle();
    if (pErr || !periodoRow) {
      return { ok: false, message: "Aquisitivo não encontrado." };
    }
    const { data: outrosLancs } = await supabase
      .from("colaboradores_ferias_lancamentos")
      .select("id, dias, status")
      .eq("tenant_id", tenantId)
      .eq("periodo_id", dados.periodo_id)
      .neq("id", dados.lancamento_id);
    const diasOcupadosOutros = (outrosLancs ?? [])
      .filter((l) =>
        [
          "aguardando_gestor",
          "pendente_aprovacao",
          "aprovado",
          "nf_anexada",
          "enviado_financeiro",
          "concluido",
        ].includes(l.status as string),
      )
      .reduce((acc, l) => acc + (l.dias ?? 0), 0);

    aquisitivo = {
      id: periodoRow.id,
      aquisitivo_inicio: periodoRow.aquisitivo_inicio,
      data_limite_gozo: periodoRow.data_limite_gozo,
      dias_direito: periodoRow.dias_direito,
      dias_ocupados_outros: diasOcupadosOutros,
    };
  }

  const resultado = validarPeriodoEditado({
    data_inicio: dados.data_inicio,
    data_fim: dados.data_fim,
    aquisitivo,
  });
  if (!resultado.ok) {
    return { ok: false, message: resultado.message };
  }

  const dadosAntigos = {
    data_inicio: lanc.data_inicio,
    data_fim: lanc.data_fim,
    dias: lanc.dias,
    periodo_id: lanc.periodo_id,
  };

  const { error: updErr } = await supabase
    .from("colaboradores_ferias_lancamentos")
    .update({
      data_inicio: dados.data_inicio,
      data_fim: dados.data_fim,
      dias: resultado.dias,
      periodo_id: dados.periodo_id,
    })
    .eq("id", dados.lancamento_id)
    .eq("tenant_id", tenantId);

  if (updErr) {
    console.error("[rh.ferias.editarPeriodo]", updErr.message);
    return { ok: false, message: "Falha ao editar período: " + updErr.message };
  }

  await logAuditEvent({
    acao: "ferias.lancamento.periodo_editado",
    tenantId,
    entidadeTipo: "ferias_lancamento",
    entidadeId: lanc.id,
    metadata: {
      colaborador_id: lanc.colaborador_id,
      de: dadosAntigos,
      para: {
        data_inicio: dados.data_inicio,
        data_fim: dados.data_fim,
        dias: resultado.dias,
        periodo_id: dados.periodo_id,
      },
    },
  });

  revalidatePath("/rh/ferias");
  revalidatePath("/perfil");
  return { ok: true, id: lanc.id };
}

// ---------- Lançamento direto pelo RH ----------

// Schema movido pra lib/ferias/lancar-direto-schema.ts (pure module,
// testável isolado via node --test).
import { lancarDiretoSchema } from "@/lib/ferias/lancar-direto-schema";

export async function lancarDiretoPeloRh(
  input: unknown,
): Promise<ActionResult> {
  const session = await requireSession();
  const bloqueio = assertRh(session.activeRole);
  if (bloqueio) return bloqueio;

  const parsed = lancarDiretoSchema.safeParse(input);
  if (!parsed.success) {
    const flat = parsed.error.flatten().fieldErrors;
    const primeiro = Object.values(flat).flat()[0];
    return {
      ok: false,
      message: primeiro ?? "Dados inválidos.",
    };
  }
  const dados = parsed.data;

  const ini = new Date(dados.data_inicio + "T00:00:00");
  const fim = new Date(dados.data_fim + "T00:00:00");
  if (fim < ini) {
    return { ok: false, message: "Data de fim antes do início." };
  }
  const diasFolga =
    Math.floor((fim.getTime() - ini.getTime()) / 86_400_000) + 1;
  // Pra abono_combinado, `dias` é TOTAL consumido (folga + vendidos).
  const dias = diasFolga + dados.dias_abono;
  if (diasFolga <= 0 || dias > 30) {
    return { ok: false, message: "Período deve ter entre 1 e 30 dias." };
  }

  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  // Valores PJ (CLT fica null)
  const valores = await calcularValoresLancamentoPJ(
    dados.colaborador_id,
    dados.data_inicio,
    dados.tipo,
    dias,
    dados.dias_abono,
  );

  const { data: lanc, error: insErr } = await supabase
    .from("colaboradores_ferias_lancamentos")
    .insert({
      tenant_id: tenantId,
      colaborador_id: dados.colaborador_id,
      periodo_id: dados.periodo_id,
      tipo: dados.tipo,
      data_inicio: dados.data_inicio,
      data_fim: dados.data_fim,
      dias,
      dias_abono: dados.dias_abono,
      status: "aprovado",
      solicitado_por: session.profile.id,
      aprovado_por: session.profile.id,
      aprovado_em: new Date().toISOString(),
      observacao: dados.observacao || null,
      lancado_direto_por_rh: true,
      saldo_override_rh: dados.saldo_override,
      valor_base_remuneracao: valores?.valor_base_remuneracao ?? null,
      valor_ferias: valores?.valor_ferias ?? null,
      valor_um_terco: valores?.valor_um_terco ?? null,
      valor_abono: valores?.valor_abono ?? null,
      valor_total: valores?.valor_total ?? null,
    })
    .select("id")
    .single();

  if (insErr || !lanc) {
    console.error("[rh.ferias.lancamento_direto]", insErr?.message);
    return {
      ok: false,
      message: "Falha ao lançar: " + (insErr?.message ?? ""),
    };
  }

  // Cria folha(s) de pagamento. Lançamento retroativo (data_inicio < hoje)
  // é pulado dentro da função — não cria folha pra pagamento histórico.
  const colabInfo = await supabase
    .from("colaboradores")
    .select("id, tipo_contratacao")
    .eq("id", dados.colaborador_id)
    .maybeSingle();
  if (colabInfo.data) {
    const resFolhas = await criarFolhasDePagamentoDeFerias({
      lancamento: {
        id: lanc.id as string,
        tenant_id: tenantId,
        colaborador_id: dados.colaborador_id,
        tipo: dados.tipo,
        data_inicio: dados.data_inicio,
        data_fim: dados.data_fim,
        dias,
        dias_abono: dados.tipo === "abono_combinado" ? dados.dias_abono ?? 0 : 0,
        lancado_direto_por_rh: true,
      },
      colaborador: colabInfo.data as {
        id: string;
        tipo_contratacao: import("@/lib/types").TipoContratacao;
      },
      actorUserId: session.profile.id,
    });
    if (resFolhas.erro) {
      console.warn("[rh.ferias.lancamento_direto.folhas]", resFolhas.erro);
    }
  }

  await logAuditEvent({
    acao: "ferias.lancamento.lancado_direto_pelo_rh",
    tenantId,
    entidadeTipo: "ferias_lancamento",
    entidadeId: lanc.id,
    metadata: {
      colaborador_id: dados.colaborador_id,
      tipo: dados.tipo,
      dias,
      ...(dados.saldo_override ? { saldo_override: true } : {}),
    },
  });

  revalidatePath("/rh/ferias");
  revalidatePath("/perfil");
  revalidatePath("/financeiro/contas-a-pagar");
  return { ok: true, id: lanc.id };
}

// ---------- Fetch do modal de detalhe (Onda 3 — modal via state local) ----------

type DetalheColaboradorResult =
  | {
      ok: true;
      colaborador: {
        id: string;
        nome: string;
        tipo_contratacao: string;
        funcao: string;
        data_admissao: string;
      };
      periodos: unknown[];
      lancamentos: unknown[];
    }
  | { ok: false; message: string };

/**
 * Puxa os dados detalhados de UM colaborador pro modal do Quadro.
 *
 * Antes, essa query rodava DENTRO do AbaQuadro (server component) toda vez
 * que `?colab=xxx` estava presente — o que re-renderizava TODO o Quadro
 * (colaboradores + períodos + lançamentos) ao abrir/fechar o modal.
 *
 * Agora: modal é client-side, chama essa action quando abre. Fechar o modal
 * NÃO dispara request RSC — vira instantâneo. Impacto: fechar modal de 2,4s
 * pra <100ms, abrir modal de 2,2s pra ~500ms.
 */
export async function obterDetalheColaboradorFerias(
  colaboradorId: string,
): Promise<DetalheColaboradorResult> {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "rh") {
    return { ok: false, message: "Sem permissão." };
  }

  if (!colaboradorId || typeof colaboradorId !== "string") {
    return { ok: false, message: "ID inválido." };
  }

  const supabase = createClient();
  const tenantId = session.activeTenant.id;

  // 3 queries em paralelo pros dados do modal
  const [colabRes, periodosRes, lancamentosRes] = await Promise.all([
    supabase
      .from("colaboradores")
      .select("id, nome, tipo_contratacao, funcao, data_admissao")
      .eq("id", colaboradorId)
      .eq("tenant_id", tenantId)
      .neq("tipo_contratacao", "socio")
      .maybeSingle(),
    supabase
      .from("colaboradores_ferias_periodos")
      .select("*")
      .eq("colaborador_id", colaboradorId)
      .order("numero", { ascending: true }),
    supabase
      .from("colaboradores_ferias_lancamentos")
      .select("*")
      .eq("colaborador_id", colaboradorId)
      .order("data_inicio", { ascending: false }),
  ]);

  if (!colabRes.data) {
    return { ok: false, message: "Colaborador não encontrado." };
  }

  return {
    ok: true,
    colaborador: colabRes.data as {
      id: string;
      nome: string;
      tipo_contratacao: string;
      funcao: string;
      data_admissao: string;
    },
    periodos: periodosRes.data ?? [],
    lancamentos: lancamentosRes.data ?? [],
  };
}

// ---------- Gerar recibo PDF (só PJ) ----------

const gerarReciboSchema = z.object({
  lancamento_id: z.string().uuid(),
  formato: z.enum(["ferias", "abono", "combinado"]),
});

export async function gerarRecibo(input: unknown): Promise<ActionResult> {
  const session = await requireSession();

  const parsed = gerarReciboSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Formato de recibo inválido." };
  }
  const { lancamento_id: lancId, formato } = parsed.data;

  const supabase = createClient();
  const service = createServiceClient();

  // Busca lançamento + colaborador
  const { data: lanc } = await supabase
    .from("colaboradores_ferias_lancamentos")
    .select(
      "id, tenant_id, colaborador_id, periodo_id, tipo, dias, data_inicio, data_fim, status, valor_base_remuneracao, valor_ferias, valor_um_terco, valor_abono, valor_total",
    )
    .eq("id", lancId)
    .maybeSingle();
  if (!lanc) return { ok: false, message: "Lançamento não encontrado." };
  if (lanc.status !== "aprovado" && lanc.status !== "concluido") {
    return {
      ok: false,
      message: "Só é possível gerar recibo de lançamentos aprovados.",
    };
  }

  // Permissão: RH/admin lê qualquer; colaborador só o próprio
  const isRh =
    session.activeRole === "administrador" || session.activeRole === "rh";
  if (!isRh) {
    const { data: colab } = await supabase
      .from("colaboradores")
      .select("id")
      .eq("user_id", session.profile.id)
      .maybeSingle();
    if (!colab || colab.id !== lanc.colaborador_id) {
      return { ok: false, message: "Sem permissão." };
    }
  }

  // Precisa dos valores calculados (CLT não tem)
  if (
    lanc.valor_total === null ||
    lanc.valor_total === undefined ||
    Number(lanc.valor_total) <= 0
  ) {
    return {
      ok: false,
      message:
        "Este lançamento não tem valor calculado — CLT recebe recibo da contabilidade.",
    };
  }

  // Busca nome do colaborador + período aquisitivo
  const [{ data: colab }, { data: periodo }] = await Promise.all([
    supabase
      .from("colaboradores")
      .select("nome, tipo_contratacao")
      .eq("id", lanc.colaborador_id)
      .maybeSingle(),
    lanc.periodo_id
      ? supabase
          .from("colaboradores_ferias_periodos")
          .select("aquisitivo_inicio, aquisitivo_fim")
          .eq("id", lanc.periodo_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  if (!colab) {
    return { ok: false, message: "Colaborador não encontrado." };
  }
  if (colab.tipo_contratacao === "clt") {
    return {
      ok: false,
      message:
        "CLT não gera recibo pelo sistema — a contabilidade cuida.",
    };
  }

  const periodoAquisitivo = periodo
    ? `${(periodo as { aquisitivo_inicio: string }).aquisitivo_inicio.slice(0, 4)}/${(periodo as { aquisitivo_fim: string }).aquisitivo_fim.slice(0, 4)}`
    : "";

  // Gera PDF
  const pdfBuffer = await gerarReciboFeriasPdf(formato as FormatoRecibo, {
    prestadorNome: colab.nome,
    periodoAquisitivo,
    dataInicio: lanc.data_inicio,
    dataFim: lanc.data_fim,
    dias: lanc.dias,
    valorBase: Number(lanc.valor_base_remuneracao ?? 0),
    valorFerias: Number(lanc.valor_ferias ?? 0),
    valorAbono: Number(lanc.valor_abono ?? 0),
    valorUmTerco: Number(lanc.valor_um_terco ?? 0),
    valorTotal: Number(lanc.valor_total ?? 0),
  });

  // Upload no Storage via service role (bypassa RLS pra garantir sucesso).
  const path = `${lanc.colaborador_id}/${lanc.id}-${formato}.pdf`;
  const { error: upErr } = await service.storage
    .from("recibos-ferias")
    .upload(path, pdfBuffer, {
      contentType: "application/pdf",
      upsert: true,
    });

  if (upErr) {
    console.error("[rh.ferias.recibo.upload]", upErr.message);
    return { ok: false, message: "Falha no upload: " + upErr.message };
  }

  // Grava URL (caminho relativo) e timestamp no lançamento
  const { error: updErr } = await service
    .from("colaboradores_ferias_lancamentos")
    .update({
      recibo_url: path,
      recibo_gerado_em: new Date().toISOString(),
    })
    .eq("id", lanc.id);

  if (updErr) {
    console.error("[rh.ferias.recibo.update]", updErr.message);
    return { ok: false, message: "Falha ao gravar: " + updErr.message };
  }

  await logAuditEvent({
    acao: "ferias.recibo.gerado",
    tenantId: lanc.tenant_id,
    entidadeTipo: "ferias_lancamento",
    entidadeId: lanc.id,
    metadata: { formato, colaborador_id: lanc.colaborador_id },
  });

  revalidatePath("/rh/ferias");
  revalidatePath("/perfil");
  return { ok: true, id: lanc.id };
}

// Gera signed URL temporária pra baixar o recibo (10 min).
export async function obterUrlRecibo(
  lancamentoId: string,
): Promise<
  { ok: true; url: string } | { ok: false; message: string }
> {
  const session = await requireSession();
  const supabase = createClient();
  const service = createServiceClient();

  const { data: lanc } = await supabase
    .from("colaboradores_ferias_lancamentos")
    .select("id, colaborador_id, recibo_url")
    .eq("id", lancamentoId)
    .maybeSingle();

  if (!lanc || !lanc.recibo_url) {
    return { ok: false, message: "Recibo ainda não foi gerado." };
  }

  const isRh =
    session.activeRole === "administrador" || session.activeRole === "rh";
  if (!isRh) {
    const { data: colab } = await supabase
      .from("colaboradores")
      .select("id")
      .eq("user_id", session.profile.id)
      .maybeSingle();
    if (!colab || colab.id !== lanc.colaborador_id) {
      return { ok: false, message: "Sem permissão." };
    }
  }

  const { data, error } = await service.storage
    .from("recibos-ferias")
    .createSignedUrl(lanc.recibo_url, 600);

  if (error || !data?.signedUrl) {
    return {
      ok: false,
      message: "Falha ao gerar URL: " + (error?.message ?? ""),
    };
  }
  return { ok: true, url: data.signedUrl };
}

// ---------- Enviar pro Financeiro ----------

/**
 * Transição manual do RH: lançamento em `nf_anexada` vira
 * `enviado_financeiro`, e as folhas de pagamento em rascunho desse
 * lançamento viram `enviada` — é só com status `enviada` que a view
 * vw_people_aprovar_financeiro expõe elas pra aba People do Contas
 * a Pagar. Até esse momento, o financeiro não vê nada.
 *
 * Idempotente: se já está em `enviado_financeiro`, retorna ok sem
 * mexer no banco (evita double-click gerar erro visual).
 */
export async function enviarProFinanceiro(
  lancamentoId: string,
  opts?: { dataPagamento?: string },
): Promise<ActionResult> {
  const session = await requireSession();
  const bloqueio = assertRh(session.activeRole);
  if (bloqueio) return bloqueio;

  const tenantId = session.activeTenant.id;
  const lanc = await carregarLancamento(lancamentoId, tenantId);
  if (!lanc) return { ok: false, message: "Lançamento não encontrado." };

  if (lanc.status === "enviado_financeiro") {
    return { ok: true, id: lanc.id };
  }
  // CLT puro nunca vira nf_anexada (não existe NF); o gate agora é
  // completude dos anexos por folha, não só o status do lançamento.
  if (lanc.status !== "aprovado" && lanc.status !== "nf_anexada") {
    return {
      ok: false,
      message:
        "Só é possível enviar pro financeiro quando o lançamento está aprovado.",
    };
  }

  const dataParse = dataPagamentoSchema.safeParse(opts?.dataPagamento);
  if (!dataParse.success) {
    return { ok: false, message: "Data de pagamento inválida." };
  }
  const dataPagamento = dataParse.data;

  const supabase = createClient();

  // Checa completude dos anexos por folha (NF pra california, anexo_url pra contabilidade).
  const [folhasRes, nfsRes] = await Promise.all([
    supabase
      .from("folhas_pagamento")
      .select("id, origem, tipo_folha_ferias, status, anexo_url")
      .eq("tenant_id", tenantId)
      .eq("lancamento_ferias_id", lancamentoId)
      .eq("tipo", "ferias"),
    supabase
      .from("colaboradores_nf_anexos")
      .select("escopo_tipo, escopo_id")
      .eq("tenant_id", tenantId)
      .eq("escopo_id", lancamentoId)
      .in("escopo_tipo", ["ferias_usufruto", "ferias_abono"]),
  ]);
  if (folhasRes.error || nfsRes.error) {
    console.error(
      "[rh.ferias.enviarFinanceiro.read]",
      folhasRes.error?.message ?? nfsRes.error?.message,
    );
    return { ok: false, message: "Falha ao verificar anexos do lançamento." };
  }
  const resultado = lancamentoEnviavel(
    lancamentoId,
    folhasRes.data as FolhaMin[],
    nfsRes.data as NfMin[],
  );
  if (!resultado.ok) {
    return {
      ok: false,
      message: "Faltam documentos: " + resultado.falta.join(", ") + ".",
    };
  }

  // Se RH trocou a data, propaga pras folhas em rascunho antes do UPDATE de status.
  if (dataPagamento) {
    const { error: dtErr } = await supabase
      .from("folhas_pagamento")
      .update({ data_pagamento_prevista: dataPagamento })
      .eq("tenant_id", tenantId)
      .eq("lancamento_ferias_id", lancamentoId)
      .eq("status", "rascunho");
    if (dtErr) {
      console.error("[rh.ferias.enviarFinanceiro.data]", dtErr.message);
      return { ok: false, message: "Falha ao definir data de pagamento." };
    }
  }

  const { error: lancErr } = await supabase
    .from("colaboradores_ferias_lancamentos")
    .update({ status: "enviado_financeiro" })
    .eq("id", lancamentoId)
    .in("status", ["aprovado", "nf_anexada"]);
  if (lancErr) {
    console.error("[rh.ferias.enviarFinanceiro.lanc]", lancErr.message);
    return { ok: false, message: "Falha ao mudar status: " + lancErr.message };
  }

  // Empurra as folhas rascunho pra enviada — sem isso a view People
  // não enxerga. Já em rascunho são as folhas que foram criadas em
  // criarFolhasDePagamentoDeFerias no momento da aprovação.
  const { error: folhasErr } = await supabase
    .from("folhas_pagamento")
    .update({ status: "enviada" })
    .eq("lancamento_ferias_id", lancamentoId)
    .eq("status", "rascunho");
  if (folhasErr) {
    console.error("[rh.ferias.enviarFinanceiro.folhas]", folhasErr.message);
    // Não dá rollback manual — RLS é a garantia. Avisa pro RH acompanhar.
    return {
      ok: true,
      id: lanc.id,
      aviso:
        "Status atualizado, mas falhou ao enviar folha(s) pro financeiro: " +
        folhasErr.message +
        ". Avise o administrador.",
    };
  }

  await logAuditEvent({
    acao: "ferias.lancamento.enviado_financeiro",
    tenantId,
    entidadeTipo: "ferias_lancamento",
    entidadeId: lanc.id,
    metadata: {
      colaborador_id: lanc.colaborador_id,
      tipo: lanc.tipo,
      dias: lanc.dias,
      ...(dataPagamento ? { data_pagamento: dataPagamento } : {}),
    },
  });

  revalidatePath("/rh/ferias");
  revalidatePath("/perfil");
  revalidatePath("/financeiro/contas-a-pagar");
  return { ok: true, id: lanc.id };
}

