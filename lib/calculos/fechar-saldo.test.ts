import { test } from "node:test";
import assert from "node:assert/strict";
import { partesDoTotal, totalQueFecha } from "./fechar-saldo";
import { calcularTotaisVersao } from "./versao-totais";

// Decisão 359: "Fechar saldo" pelo faturamento previsto.

const faturamento = (outras: number, tipo: string) => (total: number) =>
  calcularTotaisVersao(
    [
      { tipo_custo: "B", total_orcado: outras, em_save: false, save_consumido: 0 },
      { tipo_custo: tipo, total_orcado: total, em_save: false, save_consumido: 0 },
    ] as never,
    12,
    19.53,
    null,
  ).faturamentoPrevisto;

test("a linha chega ao faturamento informado, no centavo", () => {
  const f = faturamento(203_511.99, "B");
  const total = totalQueFecha(0, 285_000, f);
  assert.equal(total, 1255.42);
  assert.equal(Math.round(f(total!) * 100), 28_500_000);
});

test("também desce: a linha existente baixa para o faturamento cair", () => {
  const f = faturamento(100_000, "C");
  const total = totalQueFecha(50_000, 180_000, f)!;
  assert.ok(total < 50_000);
  assert.ok(Math.abs(f(total) - 180_000) < 0.011);
});

test("linha que não entra no faturamento não fecha", () => {
  assert.equal(totalQueFecha(1000, 200_000, () => 150_000), null);
});

test("o total fica com a QT e os D/M quando o unitário fecha no centavo", () => {
  assert.deepEqual(partesDoTotal(3600, 45, 1), { unitario: 80, quantidade: 45, diasMeses: 1 });
  assert.deepEqual(partesDoTotal(0, 45, 1), { unitario: 0, quantidade: 45, diasMeses: 1 });
});

test("quando não fecha, a linha passa a 1 × o total", () => {
  assert.deepEqual(partesDoTotal(13645, 45, 1), { unitario: 13645, quantidade: 1, diasMeses: 1 });
  assert.deepEqual(partesDoTotal(100.01, 0, 1), { unitario: 100.01, quantidade: 1, diasMeses: 1 });
});
