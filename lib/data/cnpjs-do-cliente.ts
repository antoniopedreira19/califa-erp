import type { createClient } from "@/lib/supabase/server";
import type { ClienteCnpj } from "@/lib/types";

/** Um dos outros CNPJs, com o que o cadastro precisa saber para oferecer a
 *  lixeira ou o inativar. */
export type OutroCnpj = Pick<ClienteCnpj, "id" | "cnpj" | "nome" | "ativo"> & {
  /** Já saiu nota para ele neste cliente. */
  tem_nota: boolean;
};

/**
 * Os outros CNPJs de um cliente, ativos e inativos (decisão 362).
 *
 * "Já tem nota" vem de uma função do banco: `faturamentos` só mostra as
 * empresas de quem está logado, e a conta precisa ser do cliente inteiro.
 */
export async function lerOutrosCnpjs(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
  clienteId: string,
): Promise<OutroCnpj[]> {
  const [cnpjsRes, comNotaRes] = await Promise.all([
    supabase
      .from("cliente_cnpjs")
      .select("id, cnpj, nome, ativo")
      .eq("tenant_id", tenantId)
      .eq("cliente_id", clienteId)
      .order("created_at")
      .order("nome")
      .returns<Pick<ClienteCnpj, "id" | "cnpj" | "nome" | "ativo">[]>(),
    supabase.rpc("cliente_cnpjs_com_nota", { p_cliente_id: clienteId }),
  ]);
  if (cnpjsRes.error) console.error("[cliente_cnpjs.list]", cnpjsRes.error.message);
  if (comNotaRes.error) console.error("[cliente_cnpjs.com_nota]", comNotaRes.error.message);

  const comNota = new Set((comNotaRes.data ?? []) as string[]);
  return (cnpjsRes.data ?? []).map((c) => ({
    ...c,
    // Sem a resposta, trata como usado: inativar nunca perde nada.
    tem_nota: comNotaRes.error ? true : comNota.has(c.cnpj),
  }));
}
