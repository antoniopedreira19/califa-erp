/**
 * Testes das combinações que somam o alvo (o passo 4b do motor): a conta
 * rápida (`combinacoesQueSomam`) tem de dar o mesmo que a busca simples, que
 * testa todas uma a uma — quantas são e qual é a primeira.
 *
 * Rode com:  node --import tsx --test lib/conciliacao/combinacoes.test.ts
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import { combinacoesQueSomam, combinacoesQueSomamSimples } from "./combinacoes";

/** Sorteio com semente, para o teste repetir sempre os mesmos casos. */
function sorteio(semente: number) {
  let s = semente >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test("a busca simples: de 2 a 6 valores, na ordem dos índices", () => {
  // 10 = 1+9 = 2+8 = 3+7 = 1+2+7 = 1+3+... (índices 0..5 = 1,2,3,7,8,9)
  const r = combinacoesQueSomamSimples([1, 2, 3, 7, 8, 9], 10);
  assert.deepEqual(r.primeira, [0, 1, 3], "1 + 2 + 7 vem antes de 1 + 9");
  assert.equal(r.quantas, 4, "1+2+7, 1+9, 2+8 e 3+7");
  // Um valor sozinho não é combinação; mais de 6 valores também não.
  assert.deepEqual(combinacoesQueSomamSimples([10, 4], 10), { quantas: 0, primeira: null });
  assert.equal(combinacoesQueSomamSimples([1, 1, 1, 1, 1, 1, 1], 7).quantas, 0);
  assert.equal(combinacoesQueSomamSimples([1, 1, 1, 1, 1, 1, 1], 6).quantas, 7);
});

test("com muitos valores, a conta rápida dá o mesmo que a busca simples (casos sorteados)", () => {
  const r = sorteio(20261210);
  let comCombinacao = 0;
  let comVarias = 0;
  for (let caso = 0; caso < 60; caso++) {
    const n = 21 + Math.floor(r() * 8); // 21 a 28: já usa a conta rápida, e a simples ainda roda
    // Poucos valores diferentes dão muitas combinações; muitos, poucas.
    const faixa = [6, 15, 60, 400, 5000][caso % 5];
    const valores = Array.from({ length: n }, () => 1 + Math.floor(r() * faixa));
    const quantos = 2 + Math.floor(r() * 5);
    const alvo =
      caso % 3 === 0
        ? Math.floor(r() * faixa * 4) + 2 // um alvo qualquer
        : [...valores].sort(() => r() - 0.5).slice(0, quantos).reduce((a, b) => a + b, 0); // um alvo que fecha
    const simples = combinacoesQueSomamSimples(valores, alvo);
    const rapida = combinacoesQueSomam(valores, alvo);
    assert.deepEqual(rapida, simples, `caso ${caso}: n=${n}, faixa=${faixa}, alvo=${alvo}`);
    if (simples.quantas) comCombinacao++;
    if (simples.quantas > 1) comVarias++;
  }
  // O sorteio cobre os três desfechos do motor: nenhuma, uma só e várias.
  assert.ok(comCombinacao >= 30 && comVarias >= 15 && comCombinacao < 60, `${comCombinacao} com combinação, ${comVarias} com várias`);
});

test("a primeira é a que a busca simples acha primeiro, mesmo quando há uma menor depois", () => {
  // 24 valores: 1..24. Alvo 30: a primeira pela ordem dos índices é 1+2+3+4+5+15.
  const valores = Array.from({ length: 24 }, (_, i) => i + 1);
  const rapida = combinacoesQueSomam(valores, 30);
  assert.deepEqual(rapida.primeira, [0, 1, 2, 3, 4, 14]);
  assert.deepEqual(rapida, combinacoesQueSomamSimples(valores, 30));
});

test("valores iguais contam como títulos diferentes", () => {
  const valores = Array.from({ length: 22 }, () => 100);
  // 2 de 22, 3 de 22 ... só o tamanho que fecha: 300 = 3 valores → C(22,3) = 1540.
  assert.deepEqual(combinacoesQueSomam(valores, 300), { quantas: 1540, primeira: [0, 1, 2] });
  assert.deepEqual(combinacoesQueSomam(valores, 700), { quantas: 0, primeira: null }, "7 valores passam do máximo de 6");
});

test("com valor zerado, vale a busca simples (a conta rápida supõe a soma crescendo)", () => {
  const valores = [...Array.from({ length: 21 }, (_, i) => (i + 1) * 3), 0, 0];
  for (const alvo of [9, 12, 30, 63]) assert.deepEqual(combinacoesQueSomam(valores, alvo), combinacoesQueSomamSimples(valores, alvo));
});

test("82 títulos da mesma contraparte (o caso da Santander GoCrazy) respondem na hora", () => {
  const r = sorteio(82);
  const valores = Array.from({ length: 82 }, () => 1500 + Math.floor(r() * 1_280_000));
  const t0 = performance.now();
  const achado = combinacoesQueSomam(valores, 1_311_000);
  assert.ok(performance.now() - t0 < 2000, "a busca simples levava dezenas de segundos");
  // Cada combinação contada existe: a primeira soma o alvo, com índices em ordem.
  if (achado.primeira) {
    assert.equal(achado.primeira.reduce((s, i) => s + valores[i], 0), 1_311_000);
    assert.deepEqual([...achado.primeira].sort((a, b) => a - b), achado.primeira);
  }
});
