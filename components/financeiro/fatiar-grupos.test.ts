import { test } from "node:test";
import assert from "node:assert/strict";
import { fatiarGrupos } from "./fatiar-grupos";

const grupos = [
  { nome: "A", linhas: [1, 2, 3] },
  { nome: "B", linhas: [4, 5] },
  { nome: "C", linhas: [6, 7, 8, 9] },
];
const linhasDe = (g: (typeof grupos)[number]) => g.linhas;
const resumo = (r: ReturnType<typeof fatiarGrupos<(typeof grupos)[number], number>>) =>
  r.map((x) => ({ nome: x.grupo.nome, linhas: x.linhas, desde: x.desde }));

test("fatiarGrupos: página que cabe num grupo só", () => {
  assert.deepEqual(resumo(fatiarGrupos(grupos, linhasDe, 0, 2)), [{ nome: "A", linhas: [1, 2], desde: 0 }]);
});

test("fatiarGrupos: grupo dividido entre páginas repete o grupo, com a posição dentro dele", () => {
  assert.deepEqual(resumo(fatiarGrupos(grupos, linhasDe, 2, 6)), [
    { nome: "A", linhas: [3], desde: 2 },
    { nome: "B", linhas: [4, 5], desde: 0 },
    { nome: "C", linhas: [6], desde: 0 },
  ]);
});

test("fatiarGrupos: o grupo devolvido é o inteiro (para a contagem da faixa)", () => {
  const [primeiro] = fatiarGrupos(grupos, linhasDe, 7, 9);
  assert.equal(primeiro.grupo.nome, "C");
  assert.deepEqual(primeiro.linhas, [8, 9]);
  assert.equal(primeiro.desde, 2);
  assert.equal(primeiro.grupo.linhas.length, 4);
});

test("fatiarGrupos: as páginas juntas cobrem todas as linhas, sem repetir", () => {
  for (const porPagina of [1, 2, 4, 25]) {
    const vistas: number[] = [];
    for (let inicio = 0; inicio < 9; inicio += porPagina) {
      for (const { linhas } of fatiarGrupos(grupos, linhasDe, inicio, Math.min(9, inicio + porPagina))) {
        vistas.push(...linhas);
      }
    }
    assert.deepEqual(vistas, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  }
});

test("fatiarGrupos: lista vazia ou página além do fim", () => {
  assert.deepEqual(fatiarGrupos([], linhasDe, 0, 50), []);
  assert.deepEqual(fatiarGrupos(grupos, linhasDe, 50, 100), []);
});
