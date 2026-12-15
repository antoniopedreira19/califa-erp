import assert from "node:assert/strict";
import { test } from "node:test";
import { dataNoLote, motivoForaDoLote, notasParaAprovarEmLote, temBaixa, type PPNoLote } from "./aprovacao-em-lote";
import { notasDaPPSchema } from "@/lib/validations/nf-da-pp";
import type { NotaDaLinhaPP } from "@/lib/fiscal/nf-da-pp";

const ID = "00000000-0000-4000-8000-000000000001";
const EST = "00000000-0000-4000-8000-000000000002";
const pp = (p: Partial<PPNoLote> = {}): PPNoLote => ({
  codigo: "PP-00001", valor: 1000, cartao_corporativo: false, pagamento_fora_do_cadastro: null,
  estabelecimento_id: EST, notas_fiscais: null, ...p,
});
const nota = (n: Partial<NotaDaLinhaPP> = {}): NotaDaLinhaPP => ({
  anexo_id: ID, arquivo_nome: "n.pdf", nota_id: null, numero: " 602 ", emissao: "2026-12-01", valor: 1000,
  tomador: null, valor_na_pp: null, registrada: null, leitura_divergente: false, outras_pps: [], ...n,
});
const com = (...notas: NotaDaLinhaPP[]) => pp({ notas_fiscais: { notas, conferidas_em: null } });
const registrada = (iss: number | null, na_pp = "PP-00002") => ({
  em: "2026-12-01", na_pp, iss_aliquota: iss, credito_retirado: true, credito_motivo: "Outro",
});

test("entra: sem nota, ou com a nota completa", () => {
  assert.equal(motivoForaDoLote(pp()), null);
  assert.equal(motivoForaDoLote(com(nota())), null);
});

test("fica de fora o que pede decisão da PP", () => {
  assert.match(motivoForaDoLote(pp({ cartao_corporativo: true }))!, /Cartão corporativo/);
  assert.match(motivoForaDoLote(pp({ pagamento_fora_do_cadastro: {} }))!, /fora do cadastro/);
  assert.match(motivoForaDoLote(com(nota({ leitura_divergente: true })))!, /leitura da nota/);
  assert.match(motivoForaDoLote(com(nota({ numero: "" })))!, /dados faltando/);
  assert.match(motivoForaDoLote(com(nota({ emissao: null })))!, /dados faltando/);
  assert.match(motivoForaDoLote(com(nota({ valor: 1500 })))!, /acima da PP/);
});

test("ISS retido por outra PP fica de fora; pela própria PP, ou sem ISS, entra", () => {
  assert.match(motivoForaDoLote(com(nota({ registrada: registrada(5) })))!, /ISS retido/);
  assert.equal(motivoForaDoLote(com(nota({ registrada: registrada(null) }))), null);
  assert.equal(motivoForaDoLote(com(nota({ registrada: registrada(5, "PP-00001") }))), null);
});

test("as notas passam na validação da aprovação, sem retenção e com o CNPJ da PP", () => {
  const nf = notasParaAprovarEmLote(com(nota()))!;
  assert.equal(notasDaPPSchema.safeParse(nf).success, true);
  assert.deepEqual(nf.retencoes, []);
  assert.equal(nf.notas[0].numero, "602");
  assert.equal(nf.notas[0].tomador_estabelecimento_id, EST);
  assert.equal(nf.notas[0].credito_retirado, false);
  assert.equal(notasParaAprovarEmLote(pp()), null);
});

test("a nota de outra PP leva o crédito de lá e só a parte desta", () => {
  const nf = notasParaAprovarEmLote(com(nota({ valor: 3000, registrada: registrada(null), outras_pps: [{ codigo: "PP-00002", valor_na_pp: 2000 }] })))!;
  assert.equal(nf.notas[0].valor_na_pp, 1000);
  assert.equal(nf.notas[0].credito_retirado, true);
  assert.equal(nf.notas[0].credito_motivo, "Outro");
});

test("a data: o prazo, a nova das vencidas ou a única", () => {
  const e = { modo: "prazo" as const, dataUnica: "2026-12-30", dataVencidas: "2026-12-22" };
  assert.equal(dataNoLote("2026-12-21", "2026-12-15", e), "2026-12-21");
  assert.equal(dataNoLote("2026-12-15", "2026-12-15", e), "2026-12-15");
  assert.equal(dataNoLote("2026-12-14", "2026-12-15", e), "2026-12-22");
  assert.equal(dataNoLote("2026-12-14", "2026-12-15", { ...e, modo: "uma" }), "2026-12-30");
});

test("parcela paga trava a reversão", () => {
  assert.equal(temBaixa({ parcelas: [{ pago_em: null }] }), false);
  assert.equal(temBaixa({ parcelas: [{ pago_em: null }, { pago_em: "2026-12-01" }] }), true);
});
