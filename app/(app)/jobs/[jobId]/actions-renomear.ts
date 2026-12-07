"use server";

/**
 * O "Renomear job" do menu "⋯" do cabeçalho (decisão 296): muda o nome da
 * PRODUÇÃO (`jobs.nome`) e o do orçamento de origem. O nome do financeiro
 * (`jobs.nome_financeiro`, decisão 243) não muda.
 *
 * As regras moram no banco (`renomear_job`, SECURITY DEFINER): GP ou
 * administrador, job aberto, fora o job de pagamentos, nome de 2 a 200
 * caracteres. Aqui ficam o portão de permissão, a auditoria e o refresh.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import { checarPermissao } from "@/lib/permissoes-server";

export type ResultadoDoRenomear = { ok: true } | { ok: false; message: string };

const nomeSchema = z
  .string()
  .transform((v) => v.trim().replace(/\s+/g, " "))
  .pipe(
    z
      .string()
      .min(2, "Informe o nome do job (mín. 2 caracteres).")
      .max(200, "Máximo 200 caracteres."),
  );

export async function renomearJob(jobId: string, nome: string): Promise<ResultadoDoRenomear> {
  const session = await requireSession();
  const tenantId = session.activeTenant.id;

  const gate = await checarPermissao(session, "jobs.renomear", { job_id: jobId });
  if (!gate.ok) return { ok: false, message: "Só o GP ou o administrador renomeia o job." };

  const parsed = nomeSchema.safeParse(nome);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Nome inválido." };
  }
  const novo = parsed.data;

  const supabase = createClient();
  const { data: job } = await supabase
    .from("jobs")
    .select("id, codigo, nome, projeto_id, orcamento_id")
    .eq("id", jobId)
    .eq("tenant_id", tenantId)
    .maybeSingle<{
      id: string;
      codigo: string;
      nome: string;
      projeto_id: string | null;
      orcamento_id: string | null;
    }>();
  if (!job) return { ok: false, message: "Job não encontrado." };
  if (job.nome === novo) return { ok: true };

  const { error } = await supabase.rpc("renomear_job", { p_job_id: jobId, p_nome: novo });
  if (error) {
    console.error("[job.renomear]", error.message);
    return {
      ok: false,
      message: error.message.replace(/^.*?ERROR:\s*/, "").trim() || `Não foi possível renomear o ${job.codigo}.`,
    };
  }

  await logAuditEvent({
    acao: "job.renomeado",
    tenantId,
    entidadeTipo: "job",
    entidadeId: jobId,
    metadata: {
      decisao: "296",
      job_codigo: job.codigo,
      de: job.nome,
      para: novo,
      orcamento_id: job.orcamento_id,
    },
  });

  revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/jobs");
  if (job.projeto_id) {
    revalidatePath(`/jobs/projeto/${job.projeto_id}`);
    revalidatePath(`/orcamentos/${job.projeto_id}`);
    if (job.orcamento_id) revalidatePath(`/orcamentos/${job.projeto_id}/${job.orcamento_id}`);
  }
  revalidatePath("/orcamentos");
  return { ok: true };
}
