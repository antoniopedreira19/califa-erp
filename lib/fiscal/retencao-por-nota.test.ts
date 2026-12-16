// node --import tsx --test lib/fiscal/retencao-por-nota.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { dividirBaixaEntreNotas, type NotaDoTitulo } from "./retencao-por-nota";

const notas: NotaDoTitulo[] = [
  { id: "a", valor: 6000, retido: { ISS: 120, IRRF: 90 } },
  { id: "b", valor: 4000, retido: {} },
];

test("cada imposto vai para a nota que o reteve", () => {
  const r = dividirBaixaEntreNotas({ bruto: 10000, retido: { ISS: 120, IRRF: 90 } }, notas);
  assert.deepEqual(r.get("a"), { bruto: 6000, retido: { ISS: 120, IRRF: 90 } });
  assert.deepEqual(r.get("b"), { bruto: 4000, retido: {} });
});

test("a baixa parcial mantém a proporção, e os centavos fecham", () => {
  const duas: NotaDoTitulo[] = [
    { id: "a", valor: 12488.89, retido: { ISS: 624.44 } },
    { id: "b", valor: 10000, retido: { ISS: 500 } },
  ];
  const r = dividirBaixaEntreNotas({ bruto: 7000.01, retido: { ISS: 333.33 } }, duas);
  assert.equal(Math.round((r.get("a")!.bruto + r.get("b")!.bruto) * 100), 700001);
  assert.equal(Math.round((r.get("a")!.retido.ISS! + r.get("b")!.retido.ISS!) * 100), 33333);
});

test("imposto que nenhuma nota tinha se divide pelo valor das notas", () => {
  const r = dividirBaixaEntreNotas({ bruto: 10000, retido: { CSLL: 100 } }, notas);
  assert.equal(r.get("a")!.retido.CSLL, 60);
  assert.equal(r.get("b")!.retido.CSLL, 40);
});
