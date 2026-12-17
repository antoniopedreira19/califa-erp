/**
 * Testes do destrinche do imposto previsto por tributo (decisão 318).
 * Rodar: node --import tsx --test lib/calculos/impostos-por-tributo.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  composicaoDaAliquota,
  destrincharImpostos,
  emTresCotas,
  legendaDoTributo,
  mesesDasCotas,
  mesPelaData,
  regraDaData,
  type CalendarioFiscal,
} from "./impostos-por-tributo";

const CAL: CalendarioFiscal = {
  iss: { dia: 5, regra: "prorroga", municipio: "Salvador" },
  issPossiveis: [
    { dia: 5, regra: "prorroga", municipio: "Salvador" },
    { dia: 10, regra: "prorroga", municipio: "São Paulo" },
    { dia: 10, regra: "prorroga", municipio: "Fortaleza" },
    { dia: 20, regra: "prorroga", municipio: "Santo André" },
  ],
  pisCofins: { dia: 25, municipio: "Salvador" },
  feriados: [
    { data: "2027-04-21", nome: "Tiradentes", municipio: null },
    { data: "2027-05-01", nome: "Dia do Trabalho", municipio: null },
  ],
};

const soma = (xs: { valor: number }[]) => Math.round(xs.reduce((s, x) => s + x.valor, 0) * 100) / 100;

test("19,53% de R$ 150.000: ISS 7.500, PIS 975, COFINS 4.500, IRPJ 12.000 e CSLL 4.320 em 3 cotas", () => {
  const l = destrincharImpostos({
    notas: [{ nota: 1, origem: "R01", valor: 150_000, mes: "2027-01-01" }],
    impostoBR: 29_295,
    intTaxes: 0,
    aliquotaBR: 19.53,
    calendario: CAL,
  });
  const de = (t: string) => l.filter((x) => x.tributo === t);
  assert.equal(de("ISS")[0].valor, 7_500);
  assert.equal(de("PIS")[0].valor, 975);
  assert.equal(de("COFINS")[0].valor, 4_500);
  assert.deepEqual(de("IRPJ").map((x) => x.valor), [4_000, 4_000, 4_000]);
  assert.deepEqual(de("CSLL").map((x) => x.valor), [1_440, 1_440, 1_440]);
  assert.equal(l.length, 9);
  assert.equal(soma(l), 29_295);
});

test("vencimentos de jan/2027: ISS 05/02, PIS/COFINS 25/02, cotas no último dia útil de abr, mai e jun", () => {
  const l = destrincharImpostos({
    notas: [{ nota: 1, origem: "R01", valor: 150_000, mes: "2027-01-01" }],
    impostoBR: 29_295,
    intTaxes: 0,
    aliquotaBR: 19.53,
    calendario: CAL,
  });
  assert.equal(l.find((x) => x.tributo === "ISS")!.data, "2027-02-05");
  assert.equal(l.find((x) => x.tributo === "COFINS")!.data, "2027-02-25");
  assert.deepEqual(
    l.filter((x) => x.tributo === "IRPJ").map((x) => x.data),
    ["2027-04-30", "2027-05-31", "2027-06-30"],
  );
});

test("dia não útil: ISS de 10/04/2027 (sábado) prorroga; PIS de 25/04 (domingo) antecipa", () => {
  const l = destrincharImpostos({
    notas: [{ nota: 1, origem: "R01", valor: 100_000, mes: "2027-03-01" }],
    impostoBR: 19_530,
    intTaxes: 0,
    aliquotaBR: 19.53,
    calendario: { ...CAL, iss: { ...CAL.iss, dia: 10, municipio: "São Paulo" } },
  });
  const iss = l.find((x) => x.tributo === "ISS")!;
  assert.equal(iss.data, "2027-04-12");
  assert.match(iss.motivo ?? "", /sábado · prorroga/);
  assert.equal(l.find((x) => x.tributo === "PIS")!.data, "2027-04-23");
});

test("nota sem mês: as linhas nascem sem data", () => {
  const l = destrincharImpostos({
    notas: [
      { nota: 1, origem: "R01", valor: 60_000, mes: "2027-01-01" },
      { nota: 2, origem: "R02", valor: 40_000, mes: null },
    ],
    impostoBR: 19_530,
    intTaxes: 0,
    aliquotaBR: 19.53,
    calendario: CAL,
  });
  assert.ok(l.filter((x) => x.nota === 1).every((x) => x.data !== ""));
  assert.ok(l.filter((x) => x.nota === 2).every((x) => x.data === ""));
  assert.equal(soma(l), 19_530);
  assert.equal(soma(l.filter((x) => x.nota === 1)), 11_718);
});

test("alíquota de 17,03%: a diferença sai do ISS (2,5%)", () => {
  const c = composicaoDaAliquota(17.03);
  assert.ok(Math.abs(c.ISS - 2.5) < 1e-9);
  assert.equal(c.PIS, 0.65);
  assert.equal(c.IRPJ, 8);
});

test("internacional: int. taxes em IR e IOF, sem data, e o total fecha no centavo", () => {
  const l = destrincharImpostos({
    notas: [{ nota: 1, origem: "R01", valor: 100_000, mes: "2027-01-01" }],
    impostoBR: 19_530,
    intTaxes: 18_020,
    aliquotaBR: 19.53,
    calendario: CAL,
  });
  const ir = l.find((x) => x.tributo === "IR_INT")!;
  const iof = l.find((x) => x.tributo === "IOF")!;
  assert.equal(ir.data, "");
  assert.equal(r2(ir.valor + iof.valor), 18_020);
  assert.ok(iof.valor < 400 && iof.valor > 300);
  assert.equal(soma(l), 37_550);
});

test("centavos: R$ 1.000,01 em 3 cotas fecha na última", () => {
  assert.deepEqual(emTresCotas(1000.01), [333.34, 333.34, 333.33]);
  assert.deepEqual(mesesDasCotas("2026-12"), ["2027-01", "2027-02", "2027-03"]);
});

function r2(n: number) {
  return Math.round(n * 100) / 100;
}

test("a data diz o mês de faturamento: o anterior ao do vencimento", () => {
  assert.equal(mesPelaData("2027-01-11"), "2026-12-01");
  assert.equal(mesPelaData("2027-03-25"), "2027-02-01");
});

test("ISS só nos dias dos CNPJs do cadastro, ajustados pelo fim de semana", () => {
  assert.match(regraDaData("ISS", "2027-01-05", CAL)!, /dia 5 .*Salvador/);
  // 10/01/2027 é domingo: São Paulo e Fortaleza prorrogam para segunda, 11.
  assert.equal(regraDaData("ISS", "2027-01-10", CAL), null);
  assert.match(regraDaData("ISS", "2027-01-11", CAL)!, /dia 10 .*São Paulo, Fortaleza/);
  assert.match(regraDaData("ISS", "2027-01-20", CAL)!, /Santo André/);
  assert.equal(regraDaData("ISS", "2027-01-06", CAL), null);
  assert.match(legendaDoTributo("ISS", CAL)!, /dia 10 \(São Paulo, Fortaleza\)/);
});

test("PIS/COFINS só no dia 25, IRPJ/CSLL só no último dia útil; int. taxes em qualquer dia", () => {
  assert.ok(regraDaData("PIS", "2027-01-25", CAL));
  assert.equal(regraDaData("COFINS", "2027-01-26", CAL), null);
  assert.ok(regraDaData("IRPJ", "2027-01-29", CAL));
  assert.equal(regraDaData("CSLL", "2027-01-31", CAL), null);
  assert.ok(regraDaData("IR_INT", "2027-01-31", CAL));
});
