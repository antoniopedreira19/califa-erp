import assert from "node:assert/strict";
import { test } from "node:test";
import { destinoDaData } from "./data-em-lote-regras";

const ID = "11111111-2222-4333-8444-555555555555";

test("cada tipo em aberto vai para o lápis dele", () => {
  const de = (o: string) => {
    const d = destinoDaData(`${o}:${ID}`);
    return d.ok ? [d.lado, d.lado === "pagar" ? d.origem : null, d.tabela, d.id] : null;
  };
  assert.deepEqual(de("titulo"), ["receber", null, "titulos_receber", ID]);
  assert.deepEqual(de("pp"), ["pagar", "pp", "pedidos_compra_parcelas", ID]);
  assert.deepEqual(de("avulsa"), ["pagar", "avulso", "contas_avulsas", ID]);
  assert.deepEqual(de("recorrente"), ["pagar", "recorrencia", "contas_avulsas", ID]);
});

test("o que não tem lápis fica, com o motivo", () => {
  for (const o of ["desembolso", "pp_devolucao_verba", "fatura_cartao"]) {
    const d = destinoDaData(`${o}:${ID}`);
    assert.equal(d.ok, false);
    if (!d.ok) assert.match(d.motivo, /não muda por aqui/);
  }
});

test("lançamento realizado e chave quebrada são recusados", () => {
  assert.equal(destinoDaData(`lancamento:${ID}`).ok, false);
  assert.equal(destinoDaData("titulo:123").ok, false);
  assert.equal(destinoDaData(ID).ok, false);
});
