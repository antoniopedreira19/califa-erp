import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MOTIVO_DIVIDIDA_MUDOU,
  MOTIVO_NAO_JUNTA,
  linhasSemOsSaves,
  type LinhaComSave,
  type NumerosDaLinha,
  type PedidoQueVolta,
} from "./desfazer-errata-com-saves";

const numeros = (vu: number, planejado = vu): NumerosDaLinha => ({
  valor_unitario_orcado: vu,
  quantidade_orcada: 1,
  dias_meses_orcado: 1,
  valor_unitario_planejado: planejado,
  quantidade_planejada: planejado === 0 ? 0 : 1,
  dias_meses_planejado: planejado === 0 ? 0 : 1,
});
const linha = (id: string, vu: number, o: Partial<LinhaComSave> = {}): LinhaComSave => ({
  id,
  ...numeros(vu),
  total_orcado: vu,
  em_save: false,
  save_consumido: 0,
  cancelada_errata_id: null,
  planejado_antes_save: null,
  save_divisao: null,
  ...o,
});
const emSave = (id: string, vu: number, planejado: number, o: Partial<LinhaComSave> = {}) =>
  linha(id, vu, {
    ...numeros(vu, 0),
    em_save: true,
    planejado_antes_save: { valor_unitario: planejado, quantidade: 1, dias_meses: 1 },
    ...o,
  });
const pedido = (jobItemOrcadoId: string, o: Partial<PedidoQueVolta> = {}): PedidoQueVolta => ({
  id: `p-${jobItemOrcadoId}`,
  jobItemOrcadoId,
  tipo: "gera",
  consumidoAntes: 0,
  errataEm: "2026-12-20T12:00:00+00:00",
  ...o,
});
const base = { erratas: [], comPP: new Set<string>() };
const certo = (r: ReturnType<typeof linhasSemOsSaves<LinhaComSave>>) => {
  assert.ok(r.ok);
  return new Map(r.linhas.map((l) => [l.id, l]));
};

test("sem pedido, as linhas ficam como estão", () => {
  const linhas = [linha("a", 100), emSave("b", 50, 40)];
  assert.deepEqual(certo(linhasSemOsSaves({ ...base, linhas, pedidos: [] })).get("b"), linhas[1]);
});

test("a linha que gera deixa de ser save e recebe o planejado de antes", () => {
  const r = certo(linhasSemOsSaves({ ...base, linhas: [emSave("a", 100, 70)], pedidos: [pedido("a")] }));
  assert.equal(r.get("a")!.em_save, false);
  assert.equal(r.get("a")!.valor_unitario_planejado, 70);
  assert.equal(r.get("a")!.quantidade_planejada, 1);
});

test("a linha que consome volta ao consumo de antes", () => {
  const r = certo(
    linhasSemOsSaves({
      ...base,
      linhas: [linha("a", 100, { save_consumido: 80 })],
      pedidos: [pedido("a", { tipo: "consome", consumidoAntes: 30 })],
    }),
  );
  assert.equal(r.get("a")!.save_consumido, 30);
});

const divisao = { de: "a", antes: numeros(100, 90), depois: numeros(60, 60) };

test("a linha dividida volta a ser uma só, com os números de antes", () => {
  const r = certo(
    linhasSemOsSaves({
      ...base,
      linhas: [linha("a", 60), emSave("n", 40, 30, { save_divisao: divisao })],
      pedidos: [pedido("n")],
    }),
  );
  assert.equal(r.size, 1);
  assert.equal(r.get("a")!.valor_unitario_orcado, 100);
  assert.equal(r.get("a")!.valor_unitario_planejado, 90);
  assert.equal(r.get("a")!.total_orcado, 100);
});

test("a original mudou de valor: soma os totais em 1 × 1 e mantém o planejado", () => {
  const r = certo(
    linhasSemOsSaves({
      ...base,
      linhas: [
        linha("a", 35, { quantidade_orcada: 2, total_orcado: 70, valor_unitario_planejado: 55 }),
        emSave("n", 40, 30, { save_divisao: divisao }),
      ],
      pedidos: [pedido("n")],
    }),
  );
  assert.equal(r.get("a")!.valor_unitario_orcado, 110);
  assert.equal(r.get("a")!.quantidade_orcada, 1);
  assert.equal(r.get("a")!.valor_unitario_planejado, 55);
});

test("errata depois da divisão, na linha original: não desfaz", () => {
  const input = {
    ...base,
    linhas: [linha("a", 60), emSave("n", 40, 30, { save_divisao: divisao })],
    pedidos: [pedido("n")],
  };
  const depois = linhasSemOsSaves({ ...input, erratas: [{ created_at: "2026-12-21T09:00:00+00:00", linhas: ["a"] }] });
  assert.deepEqual(depois, { ok: false, message: MOTIVO_DIVIDIDA_MUDOU });
  const antes = linhasSemOsSaves({ ...input, erratas: [{ created_at: "2026-12-19T09:00:00+00:00", linhas: ["a"] }] });
  assert.ok(antes.ok);
});

test("a dividida com PP, ou a original cancelada, não se junta", () => {
  const nova = emSave("n", 40, 30, { save_divisao: divisao });
  const comPP = linhasSemOsSaves({ ...base, linhas: [linha("a", 60), nova], pedidos: [pedido("n")], comPP: new Set(["n"]) });
  assert.deepEqual(comPP, { ok: false, message: MOTIVO_NAO_JUNTA });
  const cancelada = linhasSemOsSaves({
    ...base,
    linhas: [linha("a", 60, { cancelada_errata_id: "e1" }), nova],
    pedidos: [pedido("n")],
  });
  assert.deepEqual(cancelada, { ok: false, message: MOTIVO_NAO_JUNTA });
});
