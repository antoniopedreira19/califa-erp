import assert from "node:assert/strict";
import { test } from "node:test";
import { areaDaLista, areaPodeSerGravada } from "./areas";

test("areaDaLista casa sem olhar acento nem caixa", () => {
  assert.equal(areaDaLista("Projetos"), "PROJETOS");
  assert.equal(areaDaLista(" CRIACAO "), "CRIAÇÃO");
  assert.equal(areaDaLista("CSC (ADM/RH/JUR)"), "CSC (adm/rh/jur)");
});

test("areaDaLista não adivinha o que não corresponde", () => {
  assert.equal(areaDaLista("CSC"), null);
  assert.equal(areaDaLista(""), null);
  assert.equal(areaDaLista(null), null);
});

test("areaPodeSerGravada aceita vazio, lista e o valor antigo já gravado", () => {
  assert.equal(areaPodeSerGravada(null, "CRIACAO"), true);
  assert.equal(areaPodeSerGravada("CRIAÇÃO", "CRIACAO"), true);
  assert.equal(areaPodeSerGravada("CRIACAO", "CRIACAO"), true);
  assert.equal(areaPodeSerGravada("CRIACAO", null), false);
  assert.equal(areaPodeSerGravada("TESTE", "PROJETOS"), false);
});
