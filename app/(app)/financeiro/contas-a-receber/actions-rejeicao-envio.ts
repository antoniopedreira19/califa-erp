"use server";

/**
 * Rejeição de envio para faturamento (ADR 295).
 *
 * O financeiro rejeita um envio que ainda não foi faturado em NF. O RPC
 * `rejeitar_envio_faturamento` valida o estado do envio, registra o motivo,
 * devolve o job ao status anterior e grava a auditoria — tudo na mesma
 * transação. Aqui ficam o schema Zod, o gate de papel e a tradução do erro.
 */

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/auth/audit";

type Result = { ok: true } | { ok: false; message: string };

async function gateFinanceiro(acaoTentada: string) {
  const session = await requireSession();
  if (
    session.activeRole !== "administrador" &&
    session.activeRole !== "financeiro"
  ) {
    await logAuditEvent({
      acao: "acao_negada",
      tenantId: session.activeTenant.id,
      entidadeTipo: "envio_faturamento",
      entidadeId: null,
      metadata: { acao_tentada: acaoTentada, motivo: "sem_permissao_financeira" },
    });
    return {
      ok: false as const,
      message: "Apenas admin ou financeiro pode devolver envios para faturamento.",
    };
  }
  return { ok: true as const, session, supabase: createClient() };
}

/** O texto da exceção do banco já vem pronto para a tela; o técnico não. */
function mensagemDoBanco(msg: string, generica: string): string {
  const limpa = msg.replace(/^.*?(?:ERROR|erro):\s*/i, "").trim();
  if (limpa && !/["]|\b[a-z]+_[a-z_]+\b/.test(limpa)) return limpa;
  return generica;
}

const rejeicaoSchema = z.object({
  envioId: z.string().uuid("Informe o envio a devolver."),
  motivo: z
    .string()
    .trim()
    .min(10, "O motivo é obrigatório (mínimo 10 letras)."),
});

export async function rejeitarEnvio(
  input: { envioId: string; motivo: string },
): Promise<Result> {
  const parsed = rejeicaoSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Entrada inválida." };
  }

  const gate = await gateFinanceiro("envio_faturamento.rejeitar");
  if (!gate.ok) return gate;

  const { envioId, motivo } = parsed.data;

  // Buscar job_id antes do RPC — se o RPC falhar ainda precisamos do caminho
  // para revalidar (e o envio pode ter sido soft-deleted pelo RPC em rollback).
  const { data: envioRow, error: selectError } = await gate.supabase
    .from("jobs_envio_faturamento")
    .select("job_id")
    .eq("id", envioId)
    .single();

  if (selectError || !envioRow) {
    return { ok: false, message: "Envio não encontrado." };
  }

  const jobId = envioRow.job_id as string;

  const { error } = await gate.supabase.rpc("rejeitar_envio_faturamento", {
    p_envio_id: envioId,
    p_motivo: motivo,
  });

  if (error) {
    return {
      ok: false,
      // Decisão 345: na tela é "devolver"; as mensagens da RPC (ADR 295)
      // ainda dizem "rejeitar".
      message: mensagemDoBanco(error.message, "Não foi possível devolver o envio.")
        .replace(/rejeitad([oa])/g, "devolvid$1")
        .replace(/rejeitar/g, "devolver"),
    };
  }

  revalidatePath("/financeiro/contas-a-receber");
  revalidatePath("/financeiro");
  revalidatePath(`/jobs/${jobId}`);

  return { ok: true };
}
