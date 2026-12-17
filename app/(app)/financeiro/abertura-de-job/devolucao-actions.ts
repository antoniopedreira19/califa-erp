"use server";

/**
 * Devolver a errata à produção, com motivo (decisão 333). Quem confere o
 * papel, a errata pendente e a devolução repetida é a função do banco
 * (`devolver_errata_do_job`), numa transação, e é ela que audita. As
 * mensagens dela já vêm em pt-BR e vão direto para a tela.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { checarPermissao } from "@/lib/permissoes-server";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({
  jobId: z.string().uuid("Job inválido."),
  motivo: z
    .string()
    .trim()
    .min(10, "Escreva o motivo com pelo menos 10 caracteres.")
    .max(500, "O motivo passa de 500 caracteres."),
});

export async function devolverErrata(
  jobId: string,
  motivo: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "jobs.devolver_errata");
  if (!gate.ok) return gate;

  const parsed = schema.safeParse({ jobId, motivo });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { error } = await createClient().rpc("devolver_errata_do_job", {
    p_job_id: parsed.data.jobId,
    p_motivo: parsed.data.motivo,
  });
  if (error) {
    console.error("[abertura-job.devolver-errata]", error.message);
    // P0001: as recusas da própria função, escritas para o usuário.
    return {
      ok: false,
      message: error.code === "P0001" ? error.message : "Não foi possível devolver a errata. Tente de novo.",
    };
  }

  revalidatePath("/financeiro/abertura-de-job");
  revalidatePath(`/financeiro/jobs/${parsed.data.jobId}`);
  revalidatePath(`/jobs/${parsed.data.jobId}`);
  return { ok: true };
}
