/** Busca no navegador os lançamentos da carga ativa (decisão 316). */

import {
  lerLinhaDaLista,
  type CartaoDoHistorico,
  type LancamentoDoHistorico,
  type LinhaDaLista,
} from "./lancamento";

export interface CargaDoHistorico {
  arquivo: string;
  /** `AAAA-MM`: a primeira e a última fatura, pelo vencimento. */
  de: string;
  ate: string;
  carregadaEm: string;
  quem: string | null;
}

export interface HistoricoDosCartoes {
  lancamentos: LancamentoDoHistorico[];
  cartoes: CartaoDoHistorico[];
  /** `null` quando não há carga ativa. */
  carga: CargaDoHistorico | null;
}

export async function buscarHistoricoDosCartoes(): Promise<
  ({ ok: true } & HistoricoDosCartoes) | { ok: false; message: string }
> {
  try {
    const r = await fetch("/api/financeiro/cartao/historico", { cache: "no-store" });
    const corpo = (await r.json()) as
      | { linhas: LinhaDaLista[]; cartoes: CartaoDoHistorico[]; carga: CargaDoHistorico | null }
      | { error: string };
    if (!r.ok || "error" in corpo) {
      return { ok: false, message: "error" in corpo ? corpo.error : "Não foi possível ler o histórico dos cartões." };
    }
    return { ok: true, lancamentos: corpo.linhas.map(lerLinhaDaLista), cartoes: corpo.cartoes, carga: corpo.carga };
  } catch (erro) {
    console.error("[historico-cartoes.buscar]", erro);
    return { ok: false, message: "Não foi possível ler o histórico dos cartões. Confira a conexão e tente de novo." };
  }
}
