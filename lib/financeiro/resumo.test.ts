import assert from "node:assert/strict";
import test from "node:test";
import {
  casaRecorte,
  descreverRecorte,
  lerRecorte,
  linkDoRecorte,
  montarResumo,
  somarTitulos,
  type RecorteDoResumo,
  type TituloDoResumo,
} from "./resumo";

const HOJE = "2026-12-15";
let n = 0;
const titulo = (grupoId: string, vencimento: string, valor: number, previsao = vencimento): TituloDoResumo => ({
  id: `t${++n}`, grupoId, grupo: grupoId.toUpperCase(), referencia: "", vencimento, previsao, valor,
});

const pagar = [
  titulo("a", "2026-12-10", 100.1), titulo("a", HOJE, 50.2), titulo("b", HOJE, 30), titulo("c", "2026-12-01", 20),
  titulo("d", HOJE, 10), titulo("a", "2026-12-18", 400), titulo("a", "2027-02-01", 999),
];
const receber = [
  // Vencido: a previsão rolou para dentro dos 10 dias.
  titulo("x", "2026-11-20", 5000, "2026-12-18"),
  titulo("y", HOJE, 70), titulo("x", "2026-12-18", 300),
  // Repactuado antes de vencer: conta no dia da previsão.
  titulo("y", "2026-12-17", 200, "2026-12-20"),
];
const resumo = montarResumo({ hoje: HOJE, saldoCorrente: -100, saldoAplicado: 1100, pagar, receber });
const dia = (d: string) => resumo.dias.find((x) => x.data === d)!;

test("hoje junta o do dia com o atrasado", () => {
  assert.equal(dia(HOJE).pagar.quantidade, 5);
  assert.equal(dia(HOJE).pagar.total, 210.3);
  assert.equal(dia(HOJE).pagar.emAtraso, 120.1);
  assert.equal(dia("2026-12-18").pagar.emAtraso, 0);
});

test("o recebimento em atraso aparece no quadro e não entra no saldo previsto", () => {
  assert.equal(dia(HOJE).receber.total, 5070);
  assert.equal(dia(HOJE).entradas, 70);
  assert.equal(dia(HOJE).saldo, 859.7);
  assert.equal(dia("2026-12-18").entradas, 300);
  assert.equal(dia("2026-12-18").saldo, 759.7);
  assert.equal(dia("2026-12-20").entradas, 200);
});

test("os atrasados são contados, e o mês soma pela previsão", () => {
  assert.equal(dia(HOJE).pagar.quantidadeEmAtraso, 2);
  assert.equal(dia(HOJE).receber.quantidadeEmAtraso, 1);
  assert.equal(dia("2026-12-18").receber.quantidadeEmAtraso, 0);
  // O de fevereiro fica fora; o recebimento vencido rolou para dezembro.
  assert.deepEqual(resumo.mes.pagar, { total: 610.3, emAtraso: 120.1 });
  assert.deepEqual(resumo.mes.receber, { total: 5570, emAtraso: 5000 });
});

test("os três maiores grupos, e o resto somado", () => {
  const q = dia(HOJE).pagar;
  assert.deepEqual(q.grupos.map((g) => g.id), ["a", "b", "c"]);
  assert.deepEqual(q.outros, { quantidade: 1, valor: 10 });
  assert.equal(somarTitulos([...q.grupos, q.outros]), q.total);
});

test("a lista aberta pelo link soma o número clicado, em todo dia e grupo", () => {
  for (const [lado, titulos] of [["pagar", pagar], ["receber", receber]] as const) {
    const noLink = (r: Partial<RecorteDoResumo>) => {
      const q = Object.fromEntries(new URL(linkDoRecorte(lado, r), "http://x").searchParams);
      const lido = lerRecorte(q)!;
      return somarTitulos(titulos.filter((t) => casaRecorte(t, lido, HOJE)));
    };
    for (const d of resumo.dias) {
      const vence = d.data === HOJE ? "hoje" : d.data;
      assert.equal(noLink({ vence }), d[lado].total);
      for (const g of d[lado].grupos) assert.equal(noLink({ vence, grupo: g.id }), g.valor);
    }
    assert.equal(noLink({ vence: "atrasados" }), dia(HOJE)[lado].emAtraso);
  }
});

test("o link de um título mostra só ele", () => {
  const alvo = resumo.atrasos.maiores[0];
  assert.equal(alvo.dias, 25);
  const r = lerRecorte({ titulo: alvo.id })!;
  assert.deepEqual(receber.filter((t) => casaRecorte(t, r, HOJE)).map((t) => t.id), [alvo.id]);
});

test("parâmetro inválido não recorta", () => {
  assert.equal(lerRecorte(undefined), null);
  assert.equal(lerRecorte({ vence: "ontem" }), null);
  assert.equal(lerRecorte({ grupo: "a" }), null);
});

test("o seletor de empresas só entra no link do a pagar", () => {
  assert.match(linkDoRecorte("pagar", { vence: "hoje" }, ["e1", "e2"]), /empresa=e1%2Ce2/);
  assert.doesNotMatch(linkDoRecorte("receber", { vence: "hoje" }, ["e1"]), /empresa/);
});

test("o texto do recorte", () => {
  assert.equal(descreverRecorte({ vence: "hoje", grupo: "a", titulo: null }, "04 · Custo Fixo", HOJE), "De hoje e em atraso · 04 · Custo Fixo");
  assert.equal(descreverRecorte({ vence: "2026-12-18", grupo: null, titulo: null }, null, HOJE), "Previstos para 18/12/2026");
});
