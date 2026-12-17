/**
 * Testes do helper puro `estadoDaLinha`.
 *
 * Zero PII: nenhum dado pessoal real.
 * Rodar:
 *   node --import tsx --test "app/(app)/rh/decimo-terceiro/[ano]/_components/badge-estado-linha.test.ts"
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { estadoDaLinha } from "./estado-da-linha";

// Linha auxiliar com avos > 0 (caso base elegível)
const linhaElegivel = { avos: 12 };
const linhaZeroAvos = { avos: 0 };

test("linha sem folha_pagamento, avos > 0 → 1a_pendente", () => {
  const estado = estadoDaLinha(linhaElegivel, []);
  assert.equal(estado, "1a_pendente");
});

test("linha com folha 1a status='enviada' → 1a_enviada", () => {
  const estado = estadoDaLinha(linhaElegivel, [
    { tipo: "decimo_terceiro_1a_parcela", status: "enviada" },
  ]);
  assert.equal(estado, "1a_enviada");
});

test("linha com folha 1a status='paga', sem 2a → 2a_pendente", () => {
  const estado = estadoDaLinha(linhaElegivel, [
    { tipo: "decimo_terceiro_1a_parcela", status: "paga" },
  ]);
  assert.equal(estado, "2a_pendente");
});

test("linha com folha 2a status='paga' → concluido", () => {
  const estado = estadoDaLinha(linhaElegivel, [
    { tipo: "decimo_terceiro_1a_parcela", status: "paga" },
    { tipo: "decimo_terceiro_2a_parcela", status: "paga" },
  ]);
  assert.equal(estado, "concluido");
});

test("linha com folha 1a status='pendente_correcao' → 1a_devolvida", () => {
  const estado = estadoDaLinha(linhaElegivel, [
    { tipo: "decimo_terceiro_1a_parcela", status: "pendente_correcao" },
  ]);
  assert.equal(estado, "1a_devolvida");
});

test("linha avos=0 → sem_direito", () => {
  const estado = estadoDaLinha(linhaZeroAvos, []);
  assert.equal(estado, "sem_direito");
});

// Casos extras para robustez

test("linha com folha 1a status='aprovada', sem 2a → 1a_aprovada", () => {
  const estado = estadoDaLinha(linhaElegivel, [
    { tipo: "decimo_terceiro_1a_parcela", status: "aprovada" },
  ]);
  assert.equal(estado, "1a_aprovada");
});

test("linha com folha 2a status='enviada' → 2a_enviada", () => {
  const estado = estadoDaLinha(linhaElegivel, [
    { tipo: "decimo_terceiro_1a_parcela", status: "paga" },
    { tipo: "decimo_terceiro_2a_parcela", status: "enviada" },
  ]);
  assert.equal(estado, "2a_enviada");
});

test("linha com folha 2a status='aprovada' → 2a_aprovada", () => {
  const estado = estadoDaLinha(linhaElegivel, [
    { tipo: "decimo_terceiro_1a_parcela", status: "paga" },
    { tipo: "decimo_terceiro_2a_parcela", status: "aprovada" },
  ]);
  assert.equal(estado, "2a_aprovada");
});

test("linha com folha 2a status='pendente_correcao' → 2a_devolvida", () => {
  const estado = estadoDaLinha(linhaElegivel, [
    { tipo: "decimo_terceiro_1a_parcela", status: "paga" },
    { tipo: "decimo_terceiro_2a_parcela", status: "pendente_correcao" },
  ]);
  assert.equal(estado, "2a_devolvida");
});
