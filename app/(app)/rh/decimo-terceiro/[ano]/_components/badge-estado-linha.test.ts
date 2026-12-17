/**
 * Testes do helper puro `estadoDaParcela`.
 *
 * Zero PII: nenhum dado pessoal real.
 * Rodar:
 *   node --import tsx --test "app/(app)/rh/decimo-terceiro/[ano]/_components/badge-estado-linha.test.ts"
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { estadoDaParcela, parcelaAceitaEnvio } from "./estado-da-linha";

// Linhas auxiliares com diferentes perfis de valor
const linhaAmbas = { avos: 12, primeira_parcela: 5000, segunda_parcela: 5000 };
const linhaSoSegunda = { avos: 12, primeira_parcela: 0, segunda_parcela: 5000 };
const linhaZeroAvos = { avos: 0, primeira_parcela: 0, segunda_parcela: 0 };

// --- Estado base (sem folha_pagamento) ---

test("1ª parcela sem folha_pagamento, com valor > 0 → pendente", () => {
  assert.equal(estadoDaParcela(linhaAmbas, 1, []), "pendente");
});

test("2ª parcela sem folha_pagamento, com valor > 0 → pendente", () => {
  assert.equal(estadoDaParcela(linhaAmbas, 2, []), "pendente");
});

// --- Caso crítico: valor zero (adiantou tudo) ---

test("1ª parcela com valor zero → sem_valor (não é pendente)", () => {
  assert.equal(estadoDaParcela(linhaSoSegunda, 1, []), "sem_valor");
});

test("2ª parcela da mesma linha com valor > 0 → pendente", () => {
  assert.equal(estadoDaParcela(linhaSoSegunda, 2, []), "pendente");
});

// --- Avos zero ---

test("avos=0 → sem_direito (qualquer parcela)", () => {
  assert.equal(estadoDaParcela(linhaZeroAvos, 1, []), "sem_direito");
  assert.equal(estadoDaParcela(linhaZeroAvos, 2, []), "sem_direito");
});

// --- Estados a partir do folhas_pagamento ---

test("1ª parcela status='enviada' → enviada", () => {
  assert.equal(
    estadoDaParcela(linhaAmbas, 1, [
      { tipo: "decimo_terceiro_1a_parcela", status: "enviada" },
    ]),
    "enviada",
  );
});

test("1ª parcela status='aprovada' → aprovada", () => {
  assert.equal(
    estadoDaParcela(linhaAmbas, 1, [
      { tipo: "decimo_terceiro_1a_parcela", status: "aprovada" },
    ]),
    "aprovada",
  );
});

test("1ª parcela status='paga' → paga", () => {
  assert.equal(
    estadoDaParcela(linhaAmbas, 1, [
      { tipo: "decimo_terceiro_1a_parcela", status: "paga" },
    ]),
    "paga",
  );
});

test("1ª parcela status='pendente_correcao' → devolvida", () => {
  assert.equal(
    estadoDaParcela(linhaAmbas, 1, [
      { tipo: "decimo_terceiro_1a_parcela", status: "pendente_correcao" },
    ]),
    "devolvida",
  );
});

// --- Independência das parcelas ---

test("1ª enviada NÃO trava avaliação da 2ª — 2ª continua pendente", () => {
  const folhas = [
    { tipo: "decimo_terceiro_1a_parcela" as const, status: "enviada" },
  ];
  assert.equal(estadoDaParcela(linhaAmbas, 1, folhas), "enviada");
  assert.equal(estadoDaParcela(linhaAmbas, 2, folhas), "pendente");
});

test("1ª paga + 2ª aprovada → estados independentes", () => {
  const folhas = [
    { tipo: "decimo_terceiro_1a_parcela" as const, status: "paga" },
    { tipo: "decimo_terceiro_2a_parcela" as const, status: "aprovada" },
  ];
  assert.equal(estadoDaParcela(linhaAmbas, 1, folhas), "paga");
  assert.equal(estadoDaParcela(linhaAmbas, 2, folhas), "aprovada");
});

// --- Helper parcelaAceitaEnvio ---

test("parcelaAceitaEnvio aceita só pendente e devolvida", () => {
  assert.equal(parcelaAceitaEnvio("pendente"), true);
  assert.equal(parcelaAceitaEnvio("devolvida"), true);
  assert.equal(parcelaAceitaEnvio("enviada"), false);
  assert.equal(parcelaAceitaEnvio("aprovada"), false);
  assert.equal(parcelaAceitaEnvio("paga"), false);
  assert.equal(parcelaAceitaEnvio("sem_valor"), false);
  assert.equal(parcelaAceitaEnvio("sem_direito"), false);
});
