/**
 * Qual cancelamento de baixa cada lançamento da Movimentação usa, pela
 * origem dele (proposta B8, cancelar a baixa na própria linha). Só as baixas
 * que as outras telas já cancelam (`cancelarBaixa`); o resto (imposto, juros,
 * estorno, recebimento antes da NF, lançamento manual, câmbio) se desfaz pela
 * tela do documento.
 *
 * Fora do arquivo de ações: o servidor da aba (`movimentacao-dados.ts`) usa a
 * mesma regra para mostrar o botão só onde ele funciona.
 */

import type { TipoDeBaixa } from "../actions-baixa-registrada";

export const SELECT_DO_CANCELAMENTO =
  "id, origem, pedido_compra_parcela_id, desembolso_parcela_id, pp_verba_devolucao_id, fatura_cartao_id, transferencia_id, extrato_linha_id";

export interface LancamentoParaCancelar {
  id: string;
  origem: string;
  pedido_compra_parcela_id: string | null;
  desembolso_parcela_id: string | null;
  pp_verba_devolucao_id: string | null;
  fatura_cartao_id: string | null;
  transferencia_id: string | null;
}

export function cancelamentoDoLancamento(l: LancamentoParaCancelar): { tipo: TipoDeBaixa; id: string } | null {
  switch (l.origem) {
    // Título a receber, PP e avulsa aceitam várias baixas: cancela-se esta,
    // pelo lançamento (decisão 125).
    case "titulo_baixa":
    case "avulsa_baixa":
      return { tipo: "baixa", id: l.id };
    case "pp_baixa":
      return l.pedido_compra_parcela_id ? { tipo: "baixa", id: l.id } : null;
    case "desembolso_baixa":
      return l.desembolso_parcela_id ? { tipo: "desembolso", id: l.desembolso_parcela_id } : null;
    case "pp_devolucao_verba":
      return l.pp_verba_devolucao_id ? { tipo: "pp_devolucao_verba", id: l.pp_verba_devolucao_id } : null;
    case "fatura_cartao_baixa":
      return l.fatura_cartao_id ? { tipo: "fatura_cartao", id: l.fatura_cartao_id } : null;
    // A transferência e o mútuo saem com as duas pernas (decisão 124).
    case "transferencia_saida":
    case "transferencia_entrada":
    case "mutuo_saida":
    case "mutuo_entrada":
      return l.transferencia_id ? { tipo: "transferencia", id: l.transferencia_id } : null;
    default:
      return null;
  }
}
