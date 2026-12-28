/**
 * Testes da condição negociada da PP parcelada — decisão 364 (23/12/2026).
 *
 * Rode com:  node --import tsx --test lib/calculos/condicao-negociada.test.ts
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  diaNaoUtil,
  erroDasDatasNegociadas,
  limiteDeEnvioNegociado,
  primeiraDataNegociadaPossivel,
  primeiraNegociadaAceita,
  problemaDasDatasNegociadas,
} from "./condicao-negociada";

const FERIADOS = ["2026-12-25", "2027-01-01", "2027-04-21"];

test("dia não útil: sábado, domingo e feriado nacional", () => {
  assert.equal(diaNaoUtil("2027-02-13"), "sábado");
  assert.equal(diaNaoUtil("2027-02-14"), "domingo");
  assert.equal(diaNaoUtil("2027-04-21", FERIADOS), "feriado nacional");
  assert.equal(diaNaoUtil("2027-04-21"), null); // sem o cadastro, é quarta
  assert.equal(diaNaoUtil("2027-01-15"), null);
});

test("envio até 15 dias corridos antes da 1ª parcela", () => {
  assert.equal(limiteDeEnvioNegociado("2027-01-15"), "2026-12-31");
  // 15 dias antes de 16/01/2027 é 01/01, feriado: volta para 31/12.
  assert.equal(limiteDeEnvioNegociado("2027-01-16", FERIADOS), "2026-12-31");
  assert.equal(primeiraNegociadaAceita("2027-01-15", "2026-12-31"), true);
  assert.equal(primeiraNegociadaAceita("2027-01-15", "2027-01-01"), false);
  assert.equal(primeiraDataNegociadaPossivel("2026-12-23"), "2027-01-07");
});

test("datas em ordem crescente, todas preenchidas", () => {
  assert.equal(problemaDasDatasNegociadas(["2027-01-15", "2027-02-13", "2027-03-15"]), null);
  assert.match(problemaDasDatasNegociadas(["2027-01-15", "2027-01-15"])!, /2ª parcela/);
  assert.match(problemaDasDatasNegociadas(["2027-01-15", ""])!, /Escolha a data da 2ª parcela/);
});

test("trava do servidor: data gravada passa, data nova segue a regra", () => {
  const hoje = "2026-12-23";
  assert.equal(erroDasDatasNegociadas(["2027-01-15", "2027-02-13"], [], hoje), null);
  assert.match(erroDasDatasNegociadas(["2027-01-15"], [], hoje)!, /2 ou mais parcelas/);
  assert.match(erroDasDatasNegociadas(["2027-01-05", "2027-02-13"], [], hoje)!, /até 15 dias/);
  // Já gravada e sem mudança: passa, mesmo fora do prazo de envio.
  assert.equal(erroDasDatasNegociadas(["2027-01-05", "2027-02-13"], ["2027-01-05", "2027-02-13"], hoje), null);
  assert.match(erroDasDatasNegociadas(["2027-01-15", "2026-12-20"], [], hoje)!, /depois da 1ª/);
});
