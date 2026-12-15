"use server";

import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { Lado, TituloDoPainel } from "@/lib/relatorios/previsto-realizado";

export type PedidoDeTitulos = {
  ano: number;
  meses: string[];
  /** Sem subtipo e sem tipo, o painel traz o que está sem categoria. */
  lado: Lado;
  subtipos: string[];
  tipos: string[];
  situacao: "realizado" | "aberto" | "ambos";
  pular: number;
};

/** Os títulos por trás de um número da grade, de 200 em 200. */
export async function titulosDoNumero(p: PedidoDeTitulos): Promise<{ total: number; titulos: TituloDoPainel[] } | { erro: string }> {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") return { erro: "Sem permissão." };
  const { data, error } = await createClient().rpc("previsto_realizado_titulos", {
    p_tenant_id: session.activeTenant.id,
    p_ano: p.ano,
    p_meses: p.meses,
    p_lado: p.lado,
    p_subtipos: p.subtipos,
    p_tipos: p.tipos,
    p_situacao: p.situacao,
    p_limite: 200,
    p_pular: p.pular,
  });
  if (error || !data) {
    console.error("[relatorios.previsto_realizado.titulos]", error?.message ?? "sem dados");
    return { erro: "Não foi possível abrir os títulos. Tente de novo." };
  }
  return data as { total: number; titulos: TituloDoPainel[] };
}
