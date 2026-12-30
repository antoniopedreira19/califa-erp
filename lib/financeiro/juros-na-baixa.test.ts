import assert from "node:assert/strict";
import { test } from "node:test";
import { formaAceitaJuros } from "./juros-na-baixa";

test("juros e multa valem no PIX, na transferência e no boleto (decisão 373)", () => {
  for (const forma of ["pix", "transferencia", "boleto"] as const) assert.equal(formaAceitaJuros(forma), true, forma);
});

test("no cartão e sem forma, a baixa não leva juros", () => {
  assert.equal(formaAceitaJuros("cartao_credito"), false);
  assert.equal(formaAceitaJuros(null), false);
});
