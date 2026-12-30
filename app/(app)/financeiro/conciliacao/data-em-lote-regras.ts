/** Por onde muda a data prevista de cada lançamento da Movimentação (decisão
 *  372). A chave da linha é "<origem>:<id>". */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type DestinoDaData =
  | { ok: true; lado: "receber"; id: string; tabela: "titulos_receber"; coluna: "data_vencimento" }
  | { ok: true; lado: "pagar"; origem: "pp"; id: string; tabela: "pedidos_compra_parcelas"; coluna: "data_vencimento" }
  | { ok: true; lado: "pagar"; origem: "avulso" | "recorrencia"; id: string; tabela: "contas_avulsas"; coluna: "data_prevista_pagamento" }
  | { ok: false; motivo: string };

/** O lápis da data prevista não existe nestes. */
const SEM_LAPIS: Record<string, string> = {
  desembolso: "A data do desembolso não muda por aqui.",
  pp_devolucao_verba: "A data da devolução de verba não muda por aqui.",
  fatura_cartao: "A data da fatura do cartão não muda por aqui.",
};

export function destinoDaData(documento: string): DestinoDaData {
  const i = documento.indexOf(":");
  const origem = documento.slice(0, i);
  const id = documento.slice(i + 1);
  if (i < 0 || !UUID.test(id)) return { ok: false, motivo: "Lançamento inválido. Recarregue a página." };
  if (SEM_LAPIS[origem]) return { ok: false, motivo: SEM_LAPIS[origem] };
  switch (origem) {
    case "titulo":
      return { ok: true, lado: "receber", id, tabela: "titulos_receber", coluna: "data_vencimento" };
    case "pp":
      return { ok: true, lado: "pagar", origem: "pp", id, tabela: "pedidos_compra_parcelas", coluna: "data_vencimento" };
    // O avulso a receber também mora em contas_avulsas, com o mesmo lápis.
    case "avulsa":
    case "recorrente":
      return { ok: true, lado: "pagar", origem: origem === "avulsa" ? "avulso" : "recorrencia", id, tabela: "contas_avulsas", coluna: "data_prevista_pagamento" };
    default:
      return { ok: false, motivo: "Só o lançamento em aberto muda de data." };
  }
}
