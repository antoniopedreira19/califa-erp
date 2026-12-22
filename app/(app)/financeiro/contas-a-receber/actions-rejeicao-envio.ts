"use server";

/**
 * Rejeição de envio para faturamento (ADR 295).
 *
 * O financeiro devolve envios que ainda não foram faturados em NF. O RPC
 * `rejeitar_envio_faturamento` valida o estado de cada envio, registra o
 * motivo e grava a auditoria; o `devolver_envios_faturamento` (decisão 346)
 * chama aquele para todos os marcados, numa transação só. Aqui ficam o
 * schema Zod, o gate de papel e a tradução do erro.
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

const devolucaoSchema = z.object({
  envioIds: z
    .array(z.string().uuid("Informe o envio a devolver."))
    .min(1, "Marque ao menos um job para devolver.")
    .max(100, "Devolva no máximo 100 envios de cada vez."),
  motivo: z
    .string()
    .trim()
    .min(10, "O motivo é obrigatório (mínimo 10 letras)."),
});

/** Devolve os envios ao GP: todos os marcados, ou nenhum (decisão 346). */
export async function devolverEnvios(
  input: { envioIds: string[]; motivo: string },
): Promise<Result> {
  const parsed = devolucaoSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Entrada inválida." };
  }

  const gate = await gateFinanceiro("envio_faturamento.rejeitar");
  if (!gate.ok) return gate;

  const envioIds = [...new Set(parsed.data.envioIds)];

  // Os jobs, para revalidar a página de cada um.
  const { data: envios, error: selectError } = await gate.supabase
    .from("jobs_envio_faturamento")
    .select("job_id")
    .eq("tenant_id", gate.session.activeTenant.id)
    .in("id", envioIds);

  if (selectError || (envios ?? []).length !== envioIds.length) {
    return { ok: false, message: "Envio não encontrado. Atualize a página e tente de novo." };
  }

  const { error } = await gate.supabase.rpc("devolver_envios_faturamento", {
    p_envio_ids: envioIds,
    p_motivo: parsed.data.motivo,
  });

  if (error) {
    return {
      ok: false,
      // Decisão 345: na tela é "devolver"; as mensagens da RPC de cada envio
      // (ADR 295) ainda dizem "rejeitar".
      message: mensagemDoBanco(error.message, "Não foi possível devolver o envio.")
        .replace(/rejeitad([oa])/g, "devolvid$1")
        .replace(/rejeitar/g, "devolver"),
    };
  }

  revalidatePath("/financeiro/contas-a-receber");
  revalidatePath("/financeiro");
  for (const jobId of new Set((envios ?? []).map((e) => e.job_id as string))) revalidatePath(`/jobs/${jobId}`);

  return { ok: true };
}
