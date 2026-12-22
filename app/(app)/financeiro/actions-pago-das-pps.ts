"use server";

/**
 * Decisão 307: o que foi pago por PP (pago, juros, desconto, arredondamento,
 * o que falta), lido das baixas, para a tela da PP, a aba de PPs do job e o
 * painel do item. O motivo só volta para admin e financeiro (o banco decide,
 * em `pago_das_pps`). Decisão 308: junta se a PP é de verba.
 */

import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { PagoDaPPLinha } from "@/lib/financeiro/diferenca-na-baixa";

const IDS = z.array(z.string().uuid()).max(500);

export async function carregarPagoDasPPs(ids: string[]): Promise<PagoDaPPLinha[]> {
  const parsed = IDS.safeParse(ids);
  if (!parsed.success || parsed.data.length === 0) return [];
  await requireSession();
  const supabase = createClient();
  // Decisão 308: se a PP é de verba muda o nome do desconto ("verba paga a menos").
  const [{ data, error }, { data: verbas }] = await Promise.all([
    supabase.rpc("pago_das_pps", { p_pp_ids: parsed.data }),
    supabase.from("pedidos_compra").select("id, verba_producao").in("id", parsed.data),
  ]);
  if (error) {
    console.error("[pago_das_pps]", error.message);
    return [];
  }
  const ehVerba = new Set(((verbas ?? []) as Array<{ id: string; verba_producao: boolean | null }>).filter((p) => p.verba_producao).map((p) => p.id));
  return ((data ?? []) as Array<Omit<PagoDaPPLinha, "eh_verba">>).map((l) => ({ ...l, eh_verba: ehVerba.has(l.pedido_compra_id) }));
}
