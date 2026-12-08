import { test } from "node:test";
import assert from "node:assert/strict";
import { formatarBRLAbreviado, formatarBRLCompleto, formatarDelta } from "./dashboard-formatos";

test("formatarBRLAbreviado: milhões com 1 casa", () => {
  assert.equal(formatarBRLAbreviado(1_234_567), "R$ 1,2M");
});
test("formatarBRLAbreviado: dezenas de milhares sem decimal", () => {
  assert.equal(formatarBRLAbreviado(54_000), "R$ 54k");
});
test("formatarBRLAbreviado: milhares com 1 casa", () => {
  assert.equal(formatarBRLAbreviado(1_200), "R$ 1,2k");
});
test("formatarBRLAbreviado: inteiro abaixo de mil", () => {
  assert.equal(formatarBRLAbreviado(450), "R$ 450");
});
test("formatarBRLAbreviado: negativo preserva sinal", () => {
  assert.equal(formatarBRLAbreviado(-1_200_000), "−R$ 1,2M");
});
test("formatarBRLCompleto: formato pt-BR com centavos", () => {
  assert.match(formatarBRLCompleto(1234.5), /R\$\s?1\.234,50/);
});
test("formatarDelta: positivo", () => {
  const d = formatarDelta(120, 100);
  assert.equal(d.texto, "+20");
  assert.equal(d.sinal, "+");
});
test("formatarDelta: negativo", () => {
  const d = formatarDelta(80, 100);
  assert.equal(d.texto, "−20");
  assert.equal(d.sinal, "−");
});
test("formatarDelta: zero", () => {
  assert.equal(formatarDelta(100, 100).sinal, "=");
});
