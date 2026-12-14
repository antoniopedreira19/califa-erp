/**
 * Testes da resolução dinâmica dos 5 badges de folha (decisão 14/12/2026):
 * SALÁRIO, 13°, FÉRIAS, ABONO e RESCISÃO, substituindo o único FOLHA rosa
 * que cobria todo folha_id. Ver docs/superpowers/plans/2026-12-14-titulos-folha-tipados.md.
 *
 * Rode com:  node --import tsx --test "app/(app)/financeiro/conciliacao/linhas-da-aba.test.ts"
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import { etiquetaDaFolha, type FolhaTipoBadge } from "./linhas-da-aba";

const casos: Array<[FolhaTipoBadge, string, string]> = [
  ["salario", "SALÁRIO", "rosa"],
  ["decimo_terceiro_adiantamento", "13°", "ceu"],
  ["decimo_terceiro_1a_parcela", "13°", "ceu"],
  ["decimo_terceiro_2a_parcela", "13°", "ceu"],
  ["ferias_usufruto", "FÉRIAS", "verde"],
  ["ferias_abono", "ABONO", "indigo"],
  ["rescisao", "RESCISÃO", "vermelho"],
];

for (const [tipo, texto, tom] of casos) {
  test(`etiquetaDaFolha mapeia ${tipo} → ${texto}/${tom}`, () => {
    assert.deepEqual(etiquetaDaFolha(tipo), { texto, tom });
  });
}
