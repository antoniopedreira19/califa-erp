import { test } from "node:test";
import assert from "node:assert/strict";
import { contaInicialDaBaixa, contasDaBaixa } from "./contas-da-baixa";

const contas = [
  { id: "corrente", conta_corrente_id: null },
  { id: "contamax", conta_corrente_id: "corrente" },
  { id: "xp", conta_corrente_id: null },
];

test("a aplicação automática sai da lista; o investimento à parte fica", () => {
  assert.deepEqual(contasDaBaixa(contas).map((c) => c.id), ["corrente", "xp"]);
});

test("aberta pela aplicação, a baixa vem com a corrente", () => {
  assert.equal(contaInicialDaBaixa(contas, "contamax"), "corrente");
});

test("a conta comum continua escolhida, e sem conta fica em branco", () => {
  assert.equal(contaInicialDaBaixa(contas, "xp"), "xp");
  assert.equal(contaInicialDaBaixa(contas, "de-fora"), "de-fora");
  assert.equal(contaInicialDaBaixa(contas, null), null);
  assert.equal(contaInicialDaBaixa(contas, undefined), null);
});
