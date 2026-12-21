import { test } from "node:test";
import assert from "node:assert/strict";
import { devolucaoDesfeitaPendente, devolucaoPendente, numerarDevolucoes, ultimaErrataDevolvivel } from "./devolucao-da-errata";

const dia = (d: number) => `2026-12-${String(d).padStart(2, "0")}T12:00:00+00:00`;
const errata = (errataId: string, d: number, deSave = false) => ({ errataId, em: dia(d), deSave });
const gravada = (id: string, errata_id: string, d: number) => ({
  id, errata_id, motivo: "Corrigir o valor da diária", devolvida_em: dia(d), por: { nome: "COLABORADOR 001 EXEMPLO" },
  desfez: false, pronta_id: null, tirada_do_destaque_em: null,
});

test("devolvida enquanto a errata devolvida for a última", () => {
  const d = numerarDevolucoes([gravada("d1", "e2", 3)], []);
  assert.equal(devolucaoPendente([errata("e1", 1), errata("e2", 2)], d)?.id, "d1");
});

test("a errata nova tira a devolução; devolver de novo é a 2ª vez", () => {
  const erratas = [errata("e1", 1), errata("e2", 3)];
  assert.equal(devolucaoPendente(erratas, numerarDevolucoes([gravada("d1", "e1", 2)], [])), null);
  const duas = numerarDevolucoes([gravada("d2", "e2", 4), gravada("d1", "e1", 2)], []);
  assert.deepEqual(duas.map((d) => [d.id, d.vez]), [["d1", 1], ["d2", 2]]);
  assert.equal(devolucaoPendente(erratas, duas)?.vez, 2);
});

test("a errata de save não é devolvida nem conta como correção", () => {
  const erratas = [errata("e1", 1), errata("save", 3, true)];
  assert.equal(ultimaErrataDevolvivel(erratas), "e1");
  assert.equal(devolucaoPendente(erratas, numerarDevolucoes([gravada("d1", "e1", 2)], []))?.id, "d1");
  assert.equal(ultimaErrataDevolvivel([errata("save", 3, true)]), null);
});

test("registrar a revisão encerra a devolução e recomeça a contagem", () => {
  // A revisão foi registrada no dia 3: a errata devolvida saiu da janela.
  const d = numerarDevolucoes([gravada("d1", "e1", 2), gravada("d2", "e2", 5)], [dia(3)]);
  assert.equal(devolucaoPendente([], d), null);
  assert.deepEqual(d.map((x) => x.vez), [1, 1]);
});

test("decisão 338: a devolução que desfez fica pendente até chegar uma errata depois dela", () => {
  const d = numerarDevolucoes([{ ...gravada("d1", "e2", 3), desfez: true }], []);
  assert.equal(devolucaoDesfeitaPendente(d, [{ em: dia(1) }])?.id, "d1");
  assert.equal(devolucaoDesfeitaPendente(d, [{ em: dia(1) }, { em: dia(4) }]), null);
  assert.equal(devolucaoDesfeitaPendente(numerarDevolucoes([gravada("d1", "e2", 3)], []), []), null);
});
