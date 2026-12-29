import { test } from "node:test";
import assert from "node:assert/strict";
import { listaDeNomes, negociadaCobertaPeloComite, parcelasNegociadasIguais } from "./comite-negociada";

const tres = [
  { data_vencimento: "2027-01-15", valor: 12000 },
  { data_vencimento: "2027-02-13", valor: 9000 },
  { data_vencimento: "2027-03-15", valor: 9000 },
];

test("as mesmas parcelas são a mesma condição, mesmo com o valor em texto ou com hora", () => {
  const doBanco = tres.map((p) => ({ data_vencimento: `${p.data_vencimento}T00:00:00`, valor: Number(p.valor.toFixed(2)) }));
  assert.equal(parcelasNegociadasIguais(tres, doBanco), true);
});

test("mudou uma data, um valor ou o número de parcelas: pede Aprovações de novo", () => {
  assert.equal(parcelasNegociadasIguais(tres, [tres[0], { ...tres[1], data_vencimento: "2027-02-28" }, tres[2]]), false);
  assert.equal(parcelasNegociadasIguais(tres, [tres[0], { ...tres[1], valor: 9000.01 }, tres[2]]), false);
  assert.equal(parcelasNegociadasIguais(tres, tres.slice(0, 2)), false);
  assert.equal(parcelasNegociadasIguais([], []), false);
});

test("a condição aprovada cobre a PP só se for igual a uma das aprovadas", () => {
  assert.equal(negociadaCobertaPeloComite(undefined, tres), false);
  assert.equal(negociadaCobertaPeloComite([tres.slice(0, 2), tres], tres), true);
  assert.equal(negociadaCobertaPeloComite([tres.slice(0, 2)], tres), false);
});

test("a lista de nomes para a barra", () => {
  assert.equal(listaDeNomes(["A", "B", "C"], "e"), "A, B e C");
  assert.equal(listaDeNomes(["A", "B"], "ou"), "A ou B");
  assert.equal(listaDeNomes(["A"], "ou"), "A");
});
