import { test } from "node:test";
import assert from "node:assert/strict";
import { cancelamentoDoLancamento, type LancamentoParaCancelar } from "./cancelamento-da-linha";

const base: LancamentoParaCancelar = {
  id: "00000000-0000-0000-0000-000000000001",
  origem: "titulo_baixa",
  pedido_compra_parcela_id: null,
  desembolso_parcela_id: null,
  pp_verba_devolucao_id: null,
  fatura_cartao_id: null,
  transferencia_id: null,
};
const OUTRO = "00000000-0000-0000-0000-000000000002";

test("título a receber e avulsa cancelam pelo lançamento", () => {
  assert.deepEqual(cancelamentoDoLancamento(base), { tipo: "baixa", id: base.id });
  assert.deepEqual(cancelamentoDoLancamento({ ...base, origem: "avulsa_baixa" }), { tipo: "baixa", id: base.id });
});

test("PP cancela pelo lançamento só com a parcela", () => {
  assert.equal(cancelamentoDoLancamento({ ...base, origem: "pp_baixa" }), null);
  assert.deepEqual(cancelamentoDoLancamento({ ...base, origem: "pp_baixa", pedido_compra_parcela_id: OUTRO }), {
    tipo: "baixa",
    id: base.id,
  });
});

test("desembolso, devolução, fatura e transferência cancelam pelo documento", () => {
  assert.deepEqual(cancelamentoDoLancamento({ ...base, origem: "desembolso_baixa", desembolso_parcela_id: OUTRO }), {
    tipo: "desembolso",
    id: OUTRO,
  });
  assert.deepEqual(cancelamentoDoLancamento({ ...base, origem: "pp_devolucao_verba", pp_verba_devolucao_id: OUTRO }), {
    tipo: "pp_devolucao_verba",
    id: OUTRO,
  });
  assert.deepEqual(cancelamentoDoLancamento({ ...base, origem: "fatura_cartao_baixa", fatura_cartao_id: OUTRO }), {
    tipo: "fatura_cartao",
    id: OUTRO,
  });
  for (const origem of ["transferencia_saida", "transferencia_entrada", "mutuo_saida", "mutuo_entrada"]) {
    assert.deepEqual(cancelamentoDoLancamento({ ...base, origem, transferencia_id: OUTRO }), { tipo: "transferencia", id: OUTRO });
  }
});

test("o resto se desfaz pela tela do documento", () => {
  for (const origem of ["imposto_baixa", "juros_baixa", "manual", "recebimento_antes_nf", "pp_estorno", "titulo_baixa_estornada", "cambio_custo"]) {
    assert.equal(cancelamentoDoLancamento({ ...base, origem }), null, origem);
  }
});
