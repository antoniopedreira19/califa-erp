"use server";

/**
 * A Base Completa (decisão 355): todos os lançamentos a pagar, de todos os
 * status, lidos só quando a aba abre. Contas a Pagar já é a página mais pesada
 * do sistema; trazer a base inteira junto, a cada visita, pesaria em quem só
 * usa Títulos a Pagar.
 *
 * Uma parte por chamada (`dados-da-base.ts`): a base inteira passa do limite
 * de 4,5 MB de resposta da Vercel. Só leitura.
 */

import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { ExtrasDaPlanilha } from "@/lib/data/planilha-de-titulos";
import type { TituloRow } from "./titulos-pagar-list";
import { lerParteDaBase, type ParteDaBase } from "./dados-da-base";

type Resultado =
  | { ok: true; titulos: TituloRow[]; extras: ExtrasDaPlanilha; partes: ParteDaBase[]; previsto: number | null }
  | { ok: false; message: string };

const FALHOU = { ok: false as const, message: "Não foi possível carregar a Base Completa. Tente de novo em instantes." };

const parteSchema = z.object({
  fonte: z.enum(["outros", "avulsas", "pps"]),
  pagina: z.number().int().min(0).max(1000),
});

export async function carregarParteDaBase(empresaIdsBrutos: string[], parteBruta: ParteDaBase): Promise<Resultado> {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    return { ok: false, message: "Você não tem permissão para ver o Contas a Pagar." };
  }
  const ids = z.array(z.string().uuid()).max(200).safeParse(empresaIdsBrutos);
  const parte = parteSchema.safeParse(parteBruta);
  if (!ids.success || !parte.success) return FALHOU;
  // Só as empresas que a pessoa enxerga; vazio = todas, como na página.
  const visiveis = new Set(session.empresasVisiveis.map((e) => e.id));
  const empresas = ids.data.filter((id) => visiveis.has(id));
  const r = await lerParteDaBase(createClient(), session.activeTenant.id, empresas, parte.data);
  if ("erro" in r) {
    console.error("[contas-a-pagar.base-completa]", parte.data, r.erro);
    return FALHOU;
  }
  return { ok: true, ...r };
}
