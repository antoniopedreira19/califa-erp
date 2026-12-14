import { test } from "node:test";
import assert from "node:assert/strict";
import { avaliarPeriodoExperiencia } from "./periodo-experiencia";

test("retorna null para PJ", () => {
  const r = avaliarPeriodoExperiencia("pj", "2026-12-01", "2026-12-10");
  assert.equal(r, null);
});

test("retorna null para híbrido (clt_recibo)", () => {
  const r = avaliarPeriodoExperiencia("clt_recibo", "2026-11-03", "2026-12-14");
  assert.equal(r, null);
});

test("retorna null para sócio", () => {
  const r = avaliarPeriodoExperiencia("socio", "2026-12-01", "2026-12-10");
  assert.equal(r, null);
});

test("CLT fora da janela: 30 dias desde admissão, 45° em 15 dias — nada", () => {
  const r = avaliarPeriodoExperiencia("clt", "2026-11-14", "2026-12-14");
  assert.equal(r, null);
});

test("CLT no limite inferior: 45° daqui a 5 dias — entra", () => {
  const r = avaliarPeriodoExperiencia("clt", "2026-11-04", "2026-12-14");
  assert.ok(r);
  assert.equal(r.marcos.length, 1);
  assert.equal(r.marcos[0].marco, 45);
  assert.equal(r.marcos[0].diasAteVencimento, 5);
  assert.equal(r.marcos[0].fim, "2026-12-19");
});

test("CLT na borda externa: 45° daqui a 6 dias — NÃO entra", () => {
  // admissão 2026-11-05 + 45 = 2026-12-20; hoje 2026-12-14 → diasAte = 6
  const r = avaliarPeriodoExperiencia("clt", "2026-11-05", "2026-12-14");
  assert.equal(r, null);
});

test("CLT no dia do vencimento: 45° hoje (dia 0) — entra", () => {
  const r = avaliarPeriodoExperiencia("clt", "2026-10-30", "2026-12-14");
  assert.ok(r);
  assert.equal(r.marcos[0].diasAteVencimento, 0);
});

test("CLT 45° venceu há 1 dia — some, não aparece mais", () => {
  const r = avaliarPeriodoExperiencia("clt", "2026-10-29", "2026-12-14");
  assert.equal(r, null);
});

test("CLT com os dois marcos próximos simultâneos", () => {
  // Admissão hoje - 85: 45° venceu há 40 (fora), 90° em 5 dias (dentro)
  const r = avaliarPeriodoExperiencia("clt", "2026-09-20", "2026-12-14");
  assert.ok(r);
  assert.equal(r.marcos.length, 1);
  assert.equal(r.marcos[0].marco, 90);
  assert.equal(r.marcos[0].diasAteVencimento, 5);
});

test("CLT no 90° dia exato (dia 0) — entra marco 90", () => {
  const r = avaliarPeriodoExperiencia("clt", "2026-09-15", "2026-12-14");
  assert.ok(r);
  assert.equal(r.marcos.length, 1);
  assert.equal(r.marcos[0].marco, 90);
  assert.equal(r.marcos[0].diasAteVencimento, 0);
});

test("CLT passou do 90° dia — nada", () => {
  const r = avaliarPeriodoExperiencia("clt", "2026-09-14", "2026-12-14");
  assert.equal(r, null);
});

test("estagio também entra no alerta", () => {
  const r = avaliarPeriodoExperiencia("estagio", "2026-11-04", "2026-12-14");
  assert.ok(r);
  assert.equal(r.marcos[0].marco, 45);
});

test("caso real hoje (14/12/2026): CLT admissão 03/11 — 45° em 4 dias", () => {
  const r = avaliarPeriodoExperiencia("clt", "2026-11-03", "2026-12-14");
  assert.ok(r);
  assert.equal(r.marcos.length, 1);
  assert.equal(r.marcos[0].marco, 45);
  assert.equal(r.marcos[0].diasAteVencimento, 4);
  assert.equal(r.marcos[0].fim, "2026-12-18");
});
