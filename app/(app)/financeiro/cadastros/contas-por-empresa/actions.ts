"use server";

/** A conta de pagamentos e a de recebimentos da empresa, de hoje em diante
 *  (decisão 369). O papel e a auditoria são da função do banco. */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({
  empresaId: z.string().uuid(),
  pagamentos: z.string().uuid().nullable(),
  recebimentos: z.string().uuid().nullable(),
});

export async function salvarContasDaEmpresa(input: unknown): Promise<{ ok: true } | { ok: false; message: string }> {
  const p = schema.safeParse(input);
  if (!p.success) return { ok: false, message: "Escolha uma conta da lista." };
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    return { ok: false, message: "Só o financeiro ou o administrador muda as contas por empresa." };
  }
  const { error } = await createClient().rpc("definir_contas_da_empresa", {
    p_empresa_id: p.data.empresaId,
    p_conta_saida_id: p.data.pagamentos,
    p_conta_entrada_id: p.data.recebimentos,
  });
  if (error) {
    console.error("[cadastros.contas-por-empresa.salvar]", error.message);
    return { ok: false, message: "Não foi possível salvar. Recarregue a página e tente de novo." };
  }
  revalidatePath("/financeiro/cadastros/contas-por-empresa");
  revalidatePath("/financeiro/conciliacao");
  return { ok: true };
}
