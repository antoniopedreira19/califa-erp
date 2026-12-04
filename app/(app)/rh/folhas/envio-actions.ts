"use server";

/**
 * Server actions de envio de folha por origem.
 *
 * - enviarFolhaPJ  → origem "california" (PJ gerado internamente).
 *   Marca as linhas rascunho/pendente_correcao como enviadas. A partir de
 *   2026-12-03 NÃO gera mais avulsa de operadora automaticamente. Quando a
 *   fatura real da SulAmérica/Bradesco chegar, o Financeiro cria a avulsa
 *   manualmente em /financeiro/contas-a-pagar/avulsa com o valor real.
 * - enviarFolhaCLT → origem "contabilidade" (CLT importado via PDF).
 *   Só marca as linhas como enviadas.
 */

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import { checarPermissao } from "@/lib/permissoes-server";
import { createClient } from "@/lib/supabase/server";

type ActionResult<T = Record<string, unknown>> =
  | ({ ok: true } & T)
  | { ok: false; message: string };

// ---------------------------------------------------------------------------
// enviarFolhaPJ
// ---------------------------------------------------------------------------

/**
 * Envia todas as linhas PJ (origem "california") de uma competência.
 *
 * Pré-requisito: fechamento de benefícios vigente (foto do mês). O "Atualizar
 * folha" cria/atualiza o fechamento como parte da jornada normal.
 *
 * Fluxo:
 * 1. Verifica fechamento vigente. Se não existir → devolve mensagem clara.
 * 2. Atualiza o status das linhas rascunho/pendente_correcao → enviada.
 * 3. Registra auditoria e revalida paths.
 *
 * NÃO cria avulsa de operadora (removido 2026-12-03). O Financeiro cria à mão
 * quando a fatura real chegar.
 */
export async function enviarFolhaPJ(args: {
  ano: number;
  mes: number;
}): Promise<
  ActionResult<{
    linhas_enviadas: number;
    fechamento_id: string;
  }>
> {
  const { ano, mes } = args;

  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.folhas.editar_rh");
  if (!gate.ok) return gate;

  const supabase = createClient();
  const tenantId = session.activeTenant.id;
  const nowIso = new Date().toISOString();
  const mesPad2 = String(mes).padStart(2, "0");

  // -------------------------------------------------------------------------
  // Passo 1: Exigir fechamento de benefícios vigente (foto do mês)
  // -------------------------------------------------------------------------
  const { data: fechamentoVigente } = await supabase
    .from("beneficio_fechamento_mensal")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("ano", ano)
    .eq("mes", mes)
    .is("reaberto_em", null)
    .maybeSingle();

  if (!fechamentoVigente) {
    return {
      ok: false,
      message: "Aplique os benefícios antes de enviar a folha PJ ao financeiro.",
    };
  }

  const fechamentoId = fechamentoVigente.id;

  // -------------------------------------------------------------------------
  // Passo 2: UPDATE folhas_pagamento (rascunho | pendente_correcao → enviada)
  // -------------------------------------------------------------------------
  const { data: afetadas, error: errUpdate } = await supabase
    .from("folhas_pagamento")
    .update({
      status: "enviada",
      enviada_em: nowIso,
      enviada_por: session.profile.id,
      motivo_pendencia: null,
    })
    .eq("tenant_id", tenantId)
    .eq("competencia_ano", ano)
    .eq("competencia_mes", mes)
    .eq("tipo", "salario")
    .eq("origem", "california")
    .in("status", ["rascunho", "pendente_correcao"])
    .select("id");

  if (errUpdate) {
    return {
      ok: false,
      message: `Falha ao enviar linhas PJ: ${errUpdate.message}`,
    };
  }

  if (!afetadas || afetadas.length === 0) {
    return {
      ok: false,
      message:
        "Não há linha PJ para enviar (rascunho ou pendente de correção).",
    };
  }

  const linhasEnviadas = afetadas.length;

  // -------------------------------------------------------------------------
  // Passo 3: Auditoria
  // -------------------------------------------------------------------------
  await logAuditEvent({
    acao: "folha_competencia.enviada",
    tenantId,
    entidadeTipo: "folha_competencia",
    entidadeId: `${ano}-${mesPad2}`,
    metadata: {
      ano,
      mes,
      origem: "california",
      linhas_enviadas: linhasEnviadas,
      fechamento_id: fechamentoId,
    },
  });

  // -------------------------------------------------------------------------
  // Passo 4: Revalidar paths
  // -------------------------------------------------------------------------
  revalidatePath("/rh/folhas");
  revalidatePath(`/rh/folhas/${ano}-${mesPad2}`);
  revalidatePath("/rh/beneficios");
  revalidatePath("/financeiro/contas-a-pagar");

  return {
    ok: true,
    linhas_enviadas: linhasEnviadas,
    fechamento_id: fechamentoId,
  };
}

// ---------------------------------------------------------------------------
// enviarFolhaCLT
// ---------------------------------------------------------------------------

/**
 * Envia todas as linhas CLT (origem "contabilidade") de uma competência.
 *
 * Sem envolvimento de benefícios: apenas muda o status rascunho/pendente_correcao
 * → enviada das linhas importadas da contabilidade.
 */
export async function enviarFolhaCLT(args: {
  ano: number;
  mes: number;
}): Promise<ActionResult<{ linhas_enviadas: number }>> {
  const { ano, mes } = args;

  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.folhas.editar_rh");
  if (!gate.ok) return gate;

  const supabase = createClient();
  const tenantId = session.activeTenant.id;
  const nowIso = new Date().toISOString();
  const mesPad2 = String(mes).padStart(2, "0");

  // -------------------------------------------------------------------------
  // Passo 3: UPDATE folhas_pagamento (rascunho | pendente_correcao → enviada)
  // -------------------------------------------------------------------------
  const { data: afetadas, error: errUpdate } = await supabase
    .from("folhas_pagamento")
    .update({
      status: "enviada",
      enviada_em: nowIso,
      enviada_por: session.profile.id,
      motivo_pendencia: null,
    })
    .eq("tenant_id", tenantId)
    .eq("competencia_ano", ano)
    .eq("competencia_mes", mes)
    .eq("tipo", "salario")
    .eq("origem", "contabilidade")
    .in("status", ["rascunho", "pendente_correcao"])
    .select("id");

  if (errUpdate) {
    return {
      ok: false,
      message: `Falha ao enviar linhas CLT: ${errUpdate.message}`,
    };
  }

  if (!afetadas || afetadas.length === 0) {
    return {
      ok: false,
      message:
        "Não há linha CLT para enviar (rascunho ou pendente de correção).",
    };
  }

  const linhasEnviadas = afetadas.length;

  // -------------------------------------------------------------------------
  // Passo 5: Auditoria
  // -------------------------------------------------------------------------
  await logAuditEvent({
    acao: "folha_competencia.enviada",
    tenantId,
    entidadeTipo: "folha_competencia",
    entidadeId: `${ano}-${mesPad2}`,
    metadata: {
      ano,
      mes,
      origem: "contabilidade",
      linhas_enviadas: linhasEnviadas,
    },
  });

  // -------------------------------------------------------------------------
  // Passo 6: Revalidar paths (SEM /rh/beneficios e /financeiro/contas-a-pagar)
  // -------------------------------------------------------------------------
  revalidatePath("/rh/folhas");
  revalidatePath(`/rh/folhas/${ano}-${mesPad2}`);

  // -------------------------------------------------------------------------
  // Passo 7: Retorno
  // -------------------------------------------------------------------------
  return {
    ok: true,
    linhas_enviadas: linhasEnviadas,
  };
}
