import test from "node:test";
import assert from "node:assert/strict";
import type { ItemPlanilhaJob } from "@/lib/types";
import { aplicarPlano, PREFIXO_IMPORTADA, somaDasLinhas } from "./linhas-da-planilha";

const n = (unitario: number, quantidade = 1, diasMeses = 1) => ({ unitario, quantidade, diasMeses });
const item = (id: string, grupo_id: string, valor: number) =>
  ({ id, grupo_id, item: id, valor_unitario_orcado: valor, total_orcado: valor, total_planejado: 5, cancelada_em: null }) as ItemPlanilhaJob;
const nova = (nome: string, grupoNome: string, unitario: number) => ({
  item: nome,
  grupoNome,
  tipo: "B" as const,
  orcado: n(unitario, 2, 3),
  planejado: n(unitario / 2),
});

test("tira zerando, e a linha igual entra mesmo assim como nova", () => {
  const hoje = [item("a", "g1", 100), item("b", "g1", 50)];
  const r = aplicarPlano([{ id: "g1", nome: "STAFF" }], hoje, { tirar: ["a"], adicionar: [nova("b", "staff ", 10)] });
  assert.equal(r.grupos.length, 1);
  assert.deepEqual(r.itens.map((i) => [i.id, i.grupo_id, i.total_orcado, i.cancelada_em !== null]), [
    ["a", "g1", 0, true],
    ["b", "g1", 50, false],
    [`${PREFIXO_IMPORTADA}0`, "g1", 60, false],
  ]);
  assert.equal(r.itens[0].total_planejado, 0);
  assert.equal(hoje[0].total_orcado, 100); // não mexe no que recebeu
});

test("agrupamento que o job não tem nasce uma vez só", () => {
  const r = aplicarPlano([{ id: "g1", nome: "STAFF" }], [], {
    tirar: [],
    adicionar: [nova("x", "Cenografia", 1), nova("y", "CENOGRAFIA", 1), nova("z", "Staff", 1)],
  });
  assert.deepEqual(r.grupos.map((g) => g.nome), ["STAFF", "Cenografia"]);
  assert.equal(r.itens[0].grupo_id, r.itens[1].grupo_id);
  assert.equal(r.itens[2].grupo_id, "g1");
});

test("soma com quantidade e dias/meses", () => {
  assert.equal(somaDasLinhas([n(10, 2, 3), n(5)]), 65);
});
