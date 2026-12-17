"use server";

/**
 * Data prevista em lote (decisão 329). Cada título passa pela mesma action do
 * lápis (`repactuarDataPagamento`): a permissão, as travas e a auditoria são
 * as de sempre. Uma falha não interrompe as outras.
 *
 * Nada aqui revalida: a tela manda o lote em partes e relê a página uma vez,
 * no fim (`semRevalidar`, docs/PERFORMANCE.md).
 */

import { z } from "zod";
import { semRevalidar } from "@/lib/releitura";
import { ORIGENS_PAGAR_NO_LOTE, type OrigemPagarNoLote } from "@/lib/financeiro/baixa-em-lote";
import { repactuarDataPagamento } from "./actions-titulos";

type Resultado =
  | { ok: true; feitas: string[]; falhas: Array<{ id: string; message: string }> }
  | { ok: false; message: string };

const loteSchema = z.object({
  data_pagamento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Escolha a nova data prevista."),
  titulos: z
    .array(
      z.object({
        origem: z.enum(ORIGENS_PAGAR_NO_LOTE, {
          errorMap: () => ({ message: "Há um título na seleção que não muda de data em lote." }),
        }),
        id: z.string().uuid("Não foi possível identificar um dos títulos. Recarregue a página."),
      }),
    )
    .min(1, "Nenhum título selecionado.")
    .max(50, "Títulos demais numa chamada só."),
});

export async function repactuarDatasEmLote(input: {
  data_pagamento: string;
  titulos: Array<{ origem: OrigemPagarNoLote; id: string }>;
}): Promise<Resultado> {
  const parsed = loteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Entrada inválida." };
  const { data_pagamento, titulos } = parsed.data;

  return semRevalidar(async () => {
    const respostas = await Promise.all(
      titulos.map(async ({ origem, id }) => {
        try {
          return { id, res: await repactuarDataPagamento({ origem, id, data_pagamento }) };
        } catch (e) {
          console.error("[data_em_lote]", origem, id, e);
          return { id, res: { ok: false as const, message: "Não foi possível confirmar. Confira na lista antes de tentar de novo." } };
        }
      }),
    );
    return {
      ok: true as const,
      feitas: respostas.flatMap(({ id, res }) => (res.ok ? [id] : [])),
      falhas: respostas.flatMap(({ id, res }) => (res.ok ? [] : [{ id, message: res.message }])),
    };
  });
}
