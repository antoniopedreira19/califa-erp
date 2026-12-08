/**
 * Testes dos relatórios do Fechamento (decisão 211, 30/11/2026): as colunas
 * na ordem do Fechamento, a Hitlab e a Ventura numa coluna cada, com o imposto
 * como o Fechamento, e o total que fecha com a soma das DREs. Os valores são
 * fictícios.
 *
 * Rode com:  node --import tsx --test lib/historico-financeiro/fechamento.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { montarDre } from "./dre";
import { montarFechamento, montarSemRegional } from "./fechamento";
import type { AgregadoRegional, PercentualDoRateio } from "./regional";

const g = (sigla: string, grupo: string, trimestre: number, regional: string | null, credito: number, debito: number, extra: Partial<AgregadoRegional> = {}): AgregadoRegional => ({
  sigla, grupo, trimestre, aba: "Conta Exemplo", regional, todas: false, peloJob: false, regionalDoJob: null, credito, debito, teorico: 0,
  servico: null, job: null, teoricoPlanilha: 0, ...extra,
});
const pct = (empresa: string, r: Record<string, number>): PercentualDoRateio[] =>
  Object.entries(r).map(([regional, percentual]) => ({ ano: 2026, trimestre: null, empresa, grupo: null, regional, percentual, origem: "exemplo" }));
const RATEIO = [...pct("Agência California", { NE: 15, NO: 15, SP: 40, SS: 5, RJ: 25 }), ...pct("CCH", { Agency: 50, Doca: 50 })];

const SOMAS: AgregadoRegional[] = [
  g("", "REC", 3, "SP", 1000, 0, { peloJob: true, teorico: 195.3, servico: "Atv/Cont" }),
  g("", "REC", 3, "SS", 500, 0, { peloJob: true, teorico: 97.65, servico: "FEE" }),
  g("", "CO", 3, "SP", 0, 400, { peloJob: true, servico: "Atv/Cont" }),
  g("", "CT", 3, null, 0, 100),
  g("", "DA", 3, "SP", 0, 40),
  g("", "DJ", 3, null, 0, 20),
  g("CMH", "REC", 3, "DOC", 800, 0, { peloJob: true, teorico: 156.24, servico: "CONT" }),
  g("CMH", "CT", 3, null, 0, 60),
  g("CMH", "DA", 3, "Doca", 0, 10),
  g("HIT", "REC", 3, "Hitlab", 300, 0, { regionalDoJob: "HIT", job: "Job da Hitlab", servico: "CONT", teorico: 58.59, teoricoPlanilha: 49.59 }),
  g("HIT", "CO", 3, "Hitlab", 0, 100, { regionalDoJob: "HIT", job: "Job da Hitlab", servico: "CONT" }),
  g("HIT", "CT", 3, null, 0, 15),
  g("HIT", "DP", 3, null, 0, 30),
  g("VT", "REC", 3, null, 20, 0, { servico: "CONT", teorico: 3.91 }),
  g("VT", "CT", 3, null, 0, 1),
  g("VT", "DP", 3, null, 0, 50),
];

test("as colunas: as regionais na ordem do Fechamento, a Hitlab, a Ventura e o Total", () => {
  const r = montarFechamento(2026, 3, SOMAS, [], RATEIO);
  assert.deepEqual(r.colunas.map((c) => c.rotulo), ["NE", "NO", "SP", "SS", "RJ", "Agency", "Doca", "Hitlab", "Ventura", "Total"]);
});

test("o lucro após investimento de cada empresa é o lucro líquido da DRE dela, e o Total é a soma", () => {
  const r = montarFechamento(2026, 3, SOMAS, [], RATEIO);
  const lli = r.linhas.find((l) => l.chave === "LLI")!.valores;
  const dreLL = (e: "Agência California" | "CCH" | "Hitlab" | "Ventura") =>
    montarDre(e, SOMAS.map((a) => ({ sigla: a.sigla, grupo: a.grupo, trimestre: a.trimestre, aba: a.aba, credito: a.credito, debito: a.debito })), [])
      .find((l) => l.chave === "LL")!.trimestres[2];
  const daEmpresa = (e: string) => r.colunas.reduce((s, c, i) => s + (c.empresa === e ? Math.round(lli[i] * 100) : 0), 0) / 100;
  for (const e of ["Agência California", "CCH", "Hitlab", "Ventura"] as const) assert.equal(daEmpresa(e), dreLL(e), e);
  const soma = ["Agência California", "CCH", "Hitlab", "Ventura"].reduce((s, e) => s + Math.round(daEmpresa(e) * 100), 0) / 100;
  assert.equal(lli[lli.length - 1], soma);
});

test("a Hitlab: o imposto pela alíquota da planilha; a Ventura: o imposto pago, sem benefício", () => {
  const hit = montarSemRegional("Hitlab", 3, SOMAS);
  assert.equal(hit.linhas.IMP, -49.59);
  assert.equal(hit.linhas.BEN, 34.59);
  assert.equal(hit.linhas.CFR, 0);
  assert.equal(hit.linhas.DPR, -30);
  const vt = montarSemRegional("Ventura", 3, SOMAS);
  assert.equal(vt.linhas.IMP, -1);
  assert.equal(vt.linhas.BEN, 0);
  assert.deepEqual(vt.servicos.get("ATV"), { fat: 20, imp: -1, co: 0 });
});

test("os serviços somam o faturamento das linhas de cima, com o texto de cada empresa num serviço só", () => {
  const r = montarFechamento(2026, 3, SOMAS, [], RATEIO);
  assert.deepEqual(r.servicos.map((s) => s.chave), ["ATV", "FEE"]);
  const total = (v: number[]) => v[v.length - 1];
  const rec = total(r.linhas.find((l) => l.chave === "REC")!.valores);
  assert.equal(Math.round(r.servicos.reduce((s, sv) => s + total(sv.faturamento) * 100, 0)) / 100, rec);
  const imp = total(r.linhas.find((l) => l.chave === "IMP")!.valores);
  assert.equal(Math.round(r.servicos.reduce((s, sv) => s + total(sv.imposto) * 100, 0)) / 100, imp);
});

test("o SG&A: a administrativa da California toda rateada; a da CCH, própria", () => {
  const r = montarFechamento(2026, 3, SOMAS, [], RATEIO);
  const i = (rotulo: string) => r.colunas.findIndex((c) => c.rotulo === rotulo);
  const v = (chave: string) => r.linhas.find((l) => l.chave === chave)!.valores;
  assert.equal(v("DAP")[i("SP")], 0);
  assert.equal(v("DAG")[i("SP")], -16);
  assert.equal(v("DAP")[i("Doca")], -10);
  assert.equal(v("DPR")[i("Hitlab")], -30);
  // Os gastos fixos da regional somam o custo fixo, o pessoal e o marketing, a administrativa e a comercial próprios,
  // como a planilha (linhas 79 e 157); a consolidada por regional e o SG&A leem as mesmas linhas.
  const soma = (chaves: string[], col: string) => Math.round(chaves.reduce((s, c) => s + v(c)[i(col)] * 100, 0)) / 100;
  for (const col of ["SP", "Doca", "Hitlab"]) {
    assert.equal(v("GFR")[i(col)], soma(["CFR", "DPR", "DMP", "DAP", "DCP"], col), col);
    assert.equal(v("GFG")[i(col)], soma(["CFG", "DPG", "DMG", "DAG", "DCG", "DT"], col), col);
  }
});
