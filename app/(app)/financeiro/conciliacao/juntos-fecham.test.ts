import { test } from "node:test";
import assert from "node:assert/strict";
import { combinacoesQueFecham, nomeCurto, type ItemDaCombinacao } from "./juntos-fecham";

const DIA = "2026-12-09";
const item = (id: string, valor: number, extra: Partial<ItemDaCombinacao> = {}): ItemDaCombinacao => ({
  id,
  k: "titulo",
  data: DIA,
  valor,
  quem: "FORNECEDOR 001 EXEMPLO",
  descricao: `PP-0${id} · serviço`,
  ...extra,
});
const ids = (itens: ItemDaCombinacao[], falta: number) => combinacoesQueFecham(itens, falta, DIA).map((c) => c.ids.join("+"));

test("junta baixados e em aberto do mesmo fornecedor que fecham a linha", () => {
  const itens = [item("901", -3050, { k: "baixa" }), item("902", -2450, { k: "baixa" }), item("903", -2750), item("904", -1500, { data: "2026-12-11" })];
  const [c] = combinacoesQueFecham(itens, -9750, DIA);
  assert.deepEqual(c.ids, ["901", "902", "903", "904"]);
  assert.equal(c.soma, -9750);
  assert.equal(c.rotulos, "baixado + em aberto");
});

test("a soma que não fecha no centavo não é sugerida", () => {
  assert.deepEqual(ids([item("1", -49.93), item("2", -49.94)], -100), []);
  assert.deepEqual(ids([item("1", -116.38), item("2", -116.38)], -232.75), []);
});

test("a soma de centavos quebrados que fecha é sugerida", () => {
  assert.deepEqual(ids([item("1", -0.1), item("2", -0.2)], -0.3), ["1+2"]);
});

test("fornecedor diferente, sem fornecedor, planilha, sentido contrário e longe da data ficam de fora", () => {
  assert.deepEqual(ids([item("1", -50), item("2", -50, { quem: "FORNECEDOR 002 EXEMPLO" })], -100), []);
  assert.deepEqual(ids([item("1", -50, { quem: null }), item("2", -50, { quem: null })], -100), []);
  assert.deepEqual(ids([item("1", -50), item("2", -50, { k: "planilha" })], -100), []);
  assert.deepEqual(ids([item("1", 50), item("2", 50)], -100), []);
  assert.deepEqual(ids([item("1", -50, { data: "2026-12-01" }), item("2", -50, { data: "2026-12-02" })], -100), []);
});

test("a mais perto da data vem antes, e só as duas melhores", () => {
  const itens = [item("1", -60), item("2", -40), item("3", -40, { data: "2026-12-11" }), item("4", -40, { data: "2026-12-12" })];
  assert.deepEqual(ids(itens, -100), ["1+2", "1+3"]);
});

test("o nome curto é o código, ou a descrição cortada", () => {
  assert.equal(nomeCurto("PP PP-00901 1/1 — Banners"), "PP-00901");
  assert.equal(nomeCurto("Licença"), "Licença");
});
