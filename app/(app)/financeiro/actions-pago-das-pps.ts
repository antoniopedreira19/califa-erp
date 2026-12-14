"use server";

/**
 * Decisão 307: o que foi pago por PP (pago, juros, desconto, arredondamento,
 * o que falta), lido das baixas, para a tela da PP, a aba de PPs do job e o
 * painel do item. O motivo só volta para admin e financeiro (o banco decide,
 * em `pago_das_pps`).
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
  const { data, error } = await createClient().rpc("pago_das_pps", { p_pp_ids: parsed.data });
  if (error) {
    console.error("[pago_das_pps]", error.message);
    return [];
  }
  return (data ?? []) as PagoDaPPLinha[];
}
