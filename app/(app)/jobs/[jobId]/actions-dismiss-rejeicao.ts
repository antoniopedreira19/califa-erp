"use server";

/**
 * Decisão 295: o GP dispensa individualmente a faixa de envio rejeitado
 * na página do job. Grava em `jobs_envio_rejeicao_dismiss` e revalida.
 */

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { ok: false; message: string };

export async function dismissRejeicaoEnvio(
  input: { envioId: string; jobId: string },
): Promise<Result> {
  const session = await requireSession();
  const supabase = createClient();

  // Precisamos do job_id para saber qual path revalidar — vem do chamador.
  const { error } = await supabase
    .from("jobs_envio_rejeicao_dismiss")
    .insert({
      envio_id: input.envioId,
      user_id: session.profile.id,
      tenant_id: session.activeTenant.id,
    });

  if (error) {
    // 23505 = unique_violation (PK): já dispensado — trata como sucesso.
    if (error.code !== "23505") {
      return { ok: false, message: "Não foi possível dispensar o aviso." };
    }
  }

  revalidatePath(`/jobs/${input.jobId}`);

  return { ok: true };
}
