"use server";

/**
 * Data prevista em lote na Movimentação (decisão 372), a pagar e a receber
 * juntos. Cada um passa pela mesma action do lápis dele
 * (`repactuarDataPagamento` e `repactuarPrevisaoRecebimento`): a permissão,
 * as travas, a 1ª data congelada e a auditoria são as de sempre. Uma falha
 * não interrompe as outras.
 *
 * Nada aqui revalida: a tela manda o lote em partes e relê a página uma vez,
 * no fim (`semRevalidar`, docs/PERFORMANCE.md).
 */

import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { semRevalidar } from "@/lib/releitura";
import { createClient } from "@/lib/supabase/server";
import { repactuarDataPagamento } from "../contas-a-pagar/actions-titulos";
import { repactuarPrevisaoRecebimento } from "../contas-a-receber/actions";
import { destinoDaData } from "./data-em-lote-regras";

type Falha = { documento: string; motivo: string };

const documentosSchema = z.array(z.string().max(80)).min(1, "Selecione ao menos um lançamento.");

const loteSchema = z.object({
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Escolha a nova data prevista."),
  documentos: documentosSchema.max(50, "Lançamentos demais numa chamada só."),
});

export async function alterarDataEmLote(entrada: {
  documentos: string[];
  data: string;
}): Promise<{ ok: true; feitas: string[]; falhas: Falha[] } | { ok: false; erro: string }> {
  const lido = loteSchema.safeParse(entrada);
  if (!lido.success) return { ok: false, erro: lido.error.issues[0]?.message ?? "Entrada inválida." };
  const { data, documentos } = lido.data;

  return semRevalidar(async () => {
    const respostas = await Promise.all(
      documentos.map(async (documento): Promise<{ documento: string; motivo: string | null }> => {
        const d = destinoDaData(documento);
        if (!d.ok) return { documento, motivo: d.motivo };
        try {
          const r =
            d.lado === "receber"
              ? await repactuarPrevisaoRecebimento({ titulo_id: d.id, data_previsao_recebimento: data })
              : await repactuarDataPagamento({ origem: d.origem, id: d.id, data_pagamento: data });
          return { documento, motivo: r.ok ? null : r.message };
        } catch (e) {
          console.error("[conciliacao.data_em_lote]", documento, e);
          return { documento, motivo: "Não foi possível confirmar. Confira na lista antes de tentar de novo." };
        }
      }),
    );
    return {
      ok: true as const,
      feitas: respostas.flatMap((r) => (r.motivo === null ? [r.documento] : [])),
      falhas: respostas.flatMap((r) => (r.motivo === null ? [] : [{ documento: r.documento, motivo: r.motivo }])),
    };
  });
}

/** O vencimento de cada marcado, para a lista do pop-up. No avulso, é a data
 *  que o formulário chama de vencimento (decisão 331). */
export async function lerVencimentosDasLinhas(entrada: {
  documentos: string[];
}): Promise<{ ok: true; vencimentos: Record<string, string | null> } | { ok: false; erro: string }> {
  const lido = documentosSchema.max(500).safeParse(entrada.documentos);
  if (!lido.success) return { ok: false, erro: "Seleção inválida." };
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    return { ok: false, erro: "Só admin ou financeiro mexe na movimentação da conta." };
  }
  const supabase = createClient();
  const docs = lido.data.flatMap((documento) => {
    const d = destinoDaData(documento);
    return d.ok ? [{ documento, id: d.id, tabela: d.tabela, coluna: d.coluna }] : [];
  });
  const vencimentos: Record<string, string | null> = {};
  const buscas: Array<PromiseLike<void>> = [];
  for (const tabela of ["pedidos_compra_parcelas", "contas_avulsas", "titulos_receber"] as const) {
    const dela = docs.filter((d) => d.tabela === tabela);
    // Em partes: a lista de ids vai no endereço da consulta.
    for (let i = 0; i < dela.length; i += 100) {
      const parte = dela.slice(i, i + 100);
      const coluna = parte[0].coluna;
      buscas.push(
        supabase
          .from(tabela)
          .select(`id, vencimento:${coluna}`)
          .eq("tenant_id", session.activeTenant.id)
          .in("id", parte.map((d) => d.id))
          .returns<Array<{ id: string; vencimento: string | null }>>()
          .then(({ data, error }) => {
            if (error) console.error("[conciliacao.vencimentos_do_lote]", tabela, error.message);
            const porId = new Map((data ?? []).map((l) => [l.id, l.vencimento]));
            for (const d of parte) vencimentos[d.documento] = porId.get(d.id) ?? null;
          }),
      );
    }
  }
  await Promise.all(buscas);
  return { ok: true, vencimentos };
}
