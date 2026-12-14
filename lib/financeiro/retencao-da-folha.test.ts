// node --import tsx --test lib/financeiro/retencao-da-folha.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  dataDePagamentoDaFolha,
  linhaComNfDePj,
  oQueEstaSendoPago,
  retencoesParaGravar,
  totalRetido,
  type EscolhaDaRetencao,
} from "./retencao-da-folha";

const escolha = (x: Partial<EscolhaDaRetencao>): EscolhaDaRetencao => ({
  modo: "destrinchada",
  aliquotas: {},
  valoresEditados: {},
  ajusteValor: null,
  motivo: "",
  ...x,
});

test("sem escolha, sem retenção", () => {
  assert.deepEqual(retencoesParaGravar(null, 4100), { ok: true, retencoes: [] });
});

test("ISS 2% destrinchado pela NF", () => {
  const e = escolha({ aliquotas: { ISS: 2 } });
  assert.deepEqual(retencoesParaGravar(e, 4100), { ok: true, retencoes: [{ imposto: "ISS", aliquota: 2 }] });
  assert.equal(totalRetido(e, 4100), 82);
});

test("o valor digitado vira alíquota sobre o valor da linha", () => {
  const e = escolha({ aliquotas: { ISS: 2 }, valoresEditados: { ISS: 100 } });
  const r = retencoesParaGravar(e, 5000);
  assert.deepEqual(r, { ok: true, retencoes: [{ imposto: "ISS", aliquota: 2 }] });
  const e2 = escolha({ aliquotas: { ISS: 2 }, valoresEditados: { ISS: 81.5 } });
  assert.deepEqual(retencoesParaGravar(e2, 4100), { ok: true, retencoes: [{ imposto: "ISS", aliquota: 1.9878 }] });
});

test("destrinchada sem imposto pede alíquota", () => {
  const r = retencoesParaGravar(escolha({}), 4100);
  assert.equal(r.ok, false);
});

test("sem destrinchar: alíquota equivalente e motivo obrigatório", () => {
  const curto = retencoesParaGravar(escolha({ modo: "ajuste", ajusteValor: 120, motivo: "curto" }), 6000);
  assert.equal(curto.ok, false);
  const ok = retencoesParaGravar(escolha({ modo: "ajuste", ajusteValor: 120, motivo: "13º pago com 2% a menos pela planilha" }), 6000);
  assert.deepEqual(ok, {
    ok: true,
    retencoes: [{ imposto: "NAO_DESTRINCHADO", aliquota: 2, motivo: "13º pago com 2% a menos pela planilha" }],
  });
  assert.equal(totalRetido(escolha({ modo: "ajuste", ajusteValor: 120 }), 6000), 120);
});

test("a retenção não passa do valor", () => {
  assert.equal(retencoesParaGravar(escolha({ modo: "ajuste", ajusteValor: 6000, motivo: "motivo comprido o bastante" }), 6000).ok, false);
  assert.equal(retencoesParaGravar(escolha({ aliquotas: { ISS: 2 } }), 0).ok, false);
});

test("só a linha California de PJ, MEI e Híbrido", () => {
  assert.equal(linhaComNfDePj("california", "pj"), true);
  assert.equal(linhaComNfDePj("california", "clt_recibo"), true);
  assert.equal(linhaComNfDePj("contabilidade", "clt_recibo"), false);
  assert.equal(linhaComNfDePj("contabilidade", "clt"), false);
});

test("data e rótulo da linha", () => {
  assert.equal(dataDePagamentoDaFolha(2026, 12, null), "2027-01-03");
  assert.equal(dataDePagamentoDaFolha(2026, 11, "2026-11-30"), "2026-11-30");
  assert.equal(oQueEstaSendoPago("decimo_terceiro_1a_parcela", 2026, 11), "13° salário · 1ª parcela de 2026");
  assert.equal(oQueEstaSendoPago("salario", 2026, 11), "Folha mensal · novembro/2026");
});
