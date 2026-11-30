/**
 * Testes da DRE consolidada do histórico (decisão 211): a soma das DREs das
 * empresas até o lucro líquido, as linhas abaixo dele sem total e a ordem das
 * linhas que só uma empresa tem. Os valores são fictícios.
 *
 * Rode com:  node --import tsx --test lib/historico-financeiro/consolidada.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { EMPRESAS_DA_CONSOLIDADA, montarConsolidada, valorNoPeriodo, type LinhaDaConsolidada } from "./consolidada";
import type { AgregadoPorGrupo, AgregadoPorJobs } from "./dre";

const g = (sigla: string, grupo: string, trimestre: number, credito: number, debito: number, aba = "Conta Exemplo"): AgregadoPorGrupo => ({
  sigla, grupo, trimestre, aba, credito, debito,
});
const j = (prefixo: string, trimestre: number, credito: number, debito: number, aba = "Conta Exemplo"): AgregadoPorJobs => ({
  prefixo, trimestre, aba, credito, debito,
});
const linha = (c: LinhaDaConsolidada[], chave: string, rotulo?: string) => {
  const l = c.find((x) => x.chave === chave && (rotulo === undefined || x.rotulo === rotulo));
  assert.ok(l, `linha ${chave} não encontrada`);
  return l;
};
const daEmpresa = (l: LinhaDaConsolidada, empresa: string) => l.empresas[EMPRESAS_DA_CONSOLIDADA.indexOf(empresa as never)];

const SOMAS = [
  g("", "REC", 3, 1000, 0),
  g("", "CO", 3, 0, 400),
  g("CMH", "REC", 3, 500, 0),
  g("CMH", "DOC", 3, 0, 50),
  g("HIT", "REC", 3, 300, 0),
  g("VT", "REC", 3, 20, 0),
  g("VT", "DP", 3, 0, 100),
];
const JOBS = [j("VT", 3, 20, 100), j("CMH", 3, 500, 50)];

test("as quatro empresas na ordem do Fechamento", () => {
  assert.deepEqual(EMPRESAS_DA_CONSOLIDADA, ["Agência California", "CCH", "Hitlab", "Ventura"]);
});

test("o total soma as empresas até o lucro líquido", () => {
  const c = montarConsolidada(SOMAS, JOBS);
  assert.deepEqual(linha(c, "REC").total, { trimestres: [0, 0, 1820, 0], ano: 1820 });
  const ll = linha(c, "LL");
  assert.equal(daEmpresa(ll, "Agência California")?.ano, 600);
  assert.equal(daEmpresa(ll, "CCH")?.ano, 450);
  assert.equal(daEmpresa(ll, "Hitlab")?.ano, 300);
  assert.equal(daEmpresa(ll, "Ventura")?.ano, -80);
  assert.equal(ll.total?.ano, 600 + 450 + 300 - 80);
  assert.equal(ll.abaixoDoLucro, false);
});

test("abaixo do lucro líquido, cada empresa e nenhum total", () => {
  const c = montarConsolidada(SOMAS, JOBS);
  const reinv = linha(c, "REINV");
  assert.equal(reinv.abaixoDoLucro, true);
  assert.equal(reinv.total, null);
  // A California empresta à Ventura o prejuízo dela: somar contaria duas vezes.
  assert.equal(daEmpresa(linha(c, "J-VT"), "Agência California")?.ano, -80);
  assert.equal(daEmpresa(reinv, "Ventura")?.ano, -80);
  assert.ok(c.filter((l) => l.abaixoDoLucro).every((l) => l.total === null));
});

test("a linha que só uma empresa tem fica vazia nas outras e no lugar dela", () => {
  const c = montarConsolidada(SOMAS, JOBS);
  const doc = linha(c, "DOC");
  assert.equal(daEmpresa(doc, "CCH")?.ano, -50);
  assert.equal(daEmpresa(doc, "Agência California"), null);
  assert.equal(doc.total?.ano, -50);
  const chaves = c.map((l) => l.chave);
  assert.ok(chaves.indexOf("PL") < chaves.indexOf("DOC"));
  assert.ok(chaves.indexOf("MK") < chaves.indexOf("LL"));
  // O J-FIT é a perda na California e o empréstimo na Hitlab: duas linhas, antes do empréstimo à CCH.
  const perda = linha(c, "J-FIT", "Perda (FitDance)");
  const emprestimo = linha(c, "J-FIT", "Empréstimo à FitDance");
  assert.notEqual(perda.id, emprestimo.id);
  assert.equal(daEmpresa(perda, "Hitlab"), null);
  assert.equal(daEmpresa(emprestimo, "Agência California"), null);
  assert.ok(c.indexOf(perda) < c.indexOf(emprestimo));
  assert.ok(c.indexOf(emprestimo) < c.indexOf(linha(c, "J-CMH")));
  assert.equal(new Set(c.map((l) => l.id)).size, c.length);
});

test("o valor no período: o trimestre ou o ano", () => {
  const v = { trimestres: [1, 2, 3, 4] as [number, number, number, number], ano: 10 };
  assert.equal(valorNoPeriodo(v, 3), 3);
  assert.equal(valorNoPeriodo(v, null), 10);
});
