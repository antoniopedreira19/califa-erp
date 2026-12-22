import test from "node:test";
import assert from "node:assert/strict";
import type { FaturamentoPendenteRow } from "./faturamento-list";
import { enviosParaDevolver } from "./envios-para-devolver";

/** Uma parcela da fila: o job, a nota (e a posição dela) e o saldo. */
function parcela(job: string, nota: number, saldo: number, extra: Partial<FaturamentoPendenteRow> = {}) {
  return {
    origem_tipo: "job",
    origem_id: job,
    job_id: job,
    codigo: `${job}/26`,
    descricao: `Job ${job}`,
    mes_referencia: null,
    envio_nota_id: `${job}-n${nota}`,
    envio_parcela_id: `${job}-n${nota}-${saldo}`,
    nota_ordem: nota,
    nota_total: 2,
    lote: { lote_nota_id: `lote-n${nota}`, ordem: nota, total: 2 },
    saldo,
    autor_nome: "COLABORADOR 001 EXEMPLO",
    autor_em: "2026-12-01T12:00:00Z",
    ...extra,
  } as unknown as FaturamentoPendenteRow;
}

const A1 = parcela("A", 1, 100);
const B1 = parcela("B", 1, 60);
const B1b = parcela("B", 1, 0.1);
const B2 = parcela("B", 2, 40);
const fila = [B2, A1, B1, B1b];
const ids = { A: "envio-a", B: "envio-b" };

test("um envio por job da nota, com as outras notas dele e o total do envio", () => {
  const r = enviosParaDevolver([A1, B1, B1b], fila, ids);
  assert.deepEqual(r.map((e) => [e.codigo, e.envioId, e.total]), [["A/26", "envio-a", 100], ["B/26", "envio-b", 100.1]]);
  assert.deepEqual(r[1].notas.map((n) => [n.rotulo, n.valor, n.daLinha]), [["nota 1/2", 60.1, true], ["nota 2/2", 40, false]]);
});

test("o envio que o banco recusa fica na lista, sem id", () => {
  const r = enviosParaDevolver([A1, B1], fila, { A: "envio-a" });
  assert.deepEqual(r.map((e) => e.envioId), ["envio-a", null]);
});

test("no mensal, cada mês é um envio", () => {
  const out = parcela("M", 1, 10, { mes_referencia: "2026-10-01" });
  const nov = parcela("M", 2, 20, { mes_referencia: "2026-11-01" });
  const [r] = enviosParaDevolver([nov], [out, nov], { "M|2026-10-01": "o", "M|2026-11-01": "n" });
  assert.deepEqual([r.envioId, r.total, r.notas.length], ["n", 20, 1]);
});

test("BV e saldo do Novo faturamento não são envio do GP", () => {
  const bv = parcela("V", 1, 5, { origem_tipo: "bv" });
  const saldo = parcela("S", 1, 5, { envio_parcela_id: null, saldo_do_novo_faturamento: true });
  assert.equal(enviosParaDevolver([bv, saldo], [bv, saldo], { V: "x", S: "y" }).length, 0);
});
