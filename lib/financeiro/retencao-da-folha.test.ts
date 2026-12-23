// node --import tsx --test lib/financeiro/retencao-da-folha.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  dataDePagamentoDaFolha,
  linhaComNfDePj,
  oQueEstaSendoPago,
  retencoesDaNota,
  retencoesParaGravar,
  subtipoCodigoParaContratacao,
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
  assert.equal(oQueEstaSendoPago("bonus", 2026, 12), "Bônus · dezembro/2026");
});

test("subtipoCodigoParaContratacao: bônus força 003 (Bonificação) acima de origem/tipo", () => {
  assert.equal(subtipoCodigoParaContratacao("pj", "california", "bonus"), "003");
  assert.equal(subtipoCodigoParaContratacao("clt", "contabilidade", "bonus"), "003");
  assert.equal(subtipoCodigoParaContratacao("socio", "contabilidade", "bonus"), "003");
});

test("subtipoCodigoParaContratacao: 13º continua vencendo bônus (mesma prioridade, mas 13º vem antes se ambos aparecessem)", () => {
  assert.equal(subtipoCodigoParaContratacao("pj", "california", "decimo_terceiro_1a_parcela"), "004");
  assert.equal(subtipoCodigoParaContratacao("pj", "california", "salario"), "015");
});

// ---------------------------------------------------------------------------
// descricaoDoTituloDeFolha — texto gravado em contas_avulsas.descricao
// e usado no backfill plpgsql (Task 2 de 2026-12-14-titulos-folha-tipados).
// ---------------------------------------------------------------------------
import { descricaoDoTituloDeFolha, type DadosDaDescricaoDaFolha } from "./retencao-da-folha";

const base: Omit<DadosDaDescricaoDaFolha, "tipo" | "colaborador_tipo_contratacao" | "origem"> = {
  competencia_ano: 2026,
  competencia_mes: 11,
  colaborador_nome: "Luis Felipe",
  tipo_folha_ferias: null,
  dias_ferias: null,
  periodo_aquisitivo: null,
  data_adiantamento: null,
  data_rescisao: null,
  rateio_tem_multiplas_empresas: false,
  nome_fantasia_empresa: null,
};

test("descricaoDoTituloDeFolha salário PJ", () => {
  assert.equal(
    descricaoDoTituloDeFolha({ ...base, tipo: "salario", colaborador_tipo_contratacao: "pj", origem: "california" }),
    "Salário 11/2026 · PJ · Luis Felipe",
  );
});

test("descricaoDoTituloDeFolha salário MEI colapsa em PJ", () => {
  assert.equal(
    descricaoDoTituloDeFolha({ ...base, tipo: "salario", colaborador_tipo_contratacao: "mei", origem: "california" }),
    "Salário 11/2026 · PJ · Luis Felipe",
  );
});

test("descricaoDoTituloDeFolha salário CLT", () => {
  assert.equal(
    descricaoDoTituloDeFolha({ ...base, tipo: "salario", colaborador_tipo_contratacao: "clt", origem: "contabilidade" }),
    "Salário 11/2026 · CLT · Luis Felipe",
  );
});

test("descricaoDoTituloDeFolha salário ESTÁGIO", () => {
  assert.equal(
    descricaoDoTituloDeFolha({ ...base, tipo: "salario", colaborador_tipo_contratacao: "estagio", origem: "contabilidade" }),
    "Salário 11/2026 · ESTÁGIO · Luis Felipe",
  );
});

test("descricaoDoTituloDeFolha salário SÓCIO", () => {
  assert.equal(
    descricaoDoTituloDeFolha({ ...base, tipo: "salario", colaborador_tipo_contratacao: "socio", origem: "contabilidade" }),
    "Salário 11/2026 · SÓCIO · Luis Felipe",
  );
});

test("descricaoDoTituloDeFolha 13° 1ª parcela", () => {
  assert.equal(
    descricaoDoTituloDeFolha({ ...base, tipo: "decimo_terceiro_1a_parcela", colaborador_tipo_contratacao: "pj", origem: "california" }),
    "1ª parcela 13° · PJ · Luis Felipe",
  );
});

test("descricaoDoTituloDeFolha 13° 2ª parcela", () => {
  assert.equal(
    descricaoDoTituloDeFolha({ ...base, tipo: "decimo_terceiro_2a_parcela", colaborador_tipo_contratacao: "pj", origem: "california" }),
    "2ª parcela 13° · PJ · Luis Felipe",
  );
});

test("descricaoDoTituloDeFolha 13° Adiantamento com data", () => {
  assert.equal(
    descricaoDoTituloDeFolha({
      ...base, tipo: "decimo_terceiro_adiantamento",
      colaborador_tipo_contratacao: "pj", origem: "california",
      data_adiantamento: "2026-06-15",
    }),
    "Adiantamento 13° · PJ · Luis Felipe · 15/06/2026",
  );
});

test("descricaoDoTituloDeFolha 13° Adiantamento SEM data cai pra competência", () => {
  assert.equal(
    descricaoDoTituloDeFolha({
      ...base, tipo: "decimo_terceiro_adiantamento",
      colaborador_tipo_contratacao: "pj", origem: "california",
    }),
    "Adiantamento 13° 11/2026 · PJ · Luis Felipe",
  );
});

test("descricaoDoTituloDeFolha Férias usufruto com dias e período", () => {
  assert.equal(
    descricaoDoTituloDeFolha({
      ...base, tipo: "ferias", tipo_folha_ferias: "usufruto",
      colaborador_tipo_contratacao: "pj", origem: "california",
      dias_ferias: 30, periodo_aquisitivo: "2025/2026",
    }),
    "Férias 30d 2025/2026 · PJ · Luis Felipe",
  );
});

test("descricaoDoTituloDeFolha Férias sem dias omite o Nd", () => {
  assert.equal(
    descricaoDoTituloDeFolha({
      ...base, tipo: "ferias", tipo_folha_ferias: "usufruto",
      colaborador_tipo_contratacao: "pj", origem: "california",
      dias_ferias: null, periodo_aquisitivo: "2025/2026",
    }),
    "Férias 2025/2026 · PJ · Luis Felipe",
  );
});

test("descricaoDoTituloDeFolha Abono com dias e período", () => {
  assert.equal(
    descricaoDoTituloDeFolha({
      ...base, tipo: "ferias", tipo_folha_ferias: "abono",
      colaborador_tipo_contratacao: "pj", origem: "california",
      dias_ferias: 10, periodo_aquisitivo: "2025/2026",
    }),
    "Abono 10d 2025/2026 · PJ · Luis Felipe",
  );
});

test("descricaoDoTituloDeFolha Rescisão com data_rescisao", () => {
  assert.equal(
    descricaoDoTituloDeFolha({
      ...base, tipo: "rescisao",
      colaborador_tipo_contratacao: "pj", origem: "california",
      data_rescisao: "2026-12-05",
    }),
    "Rescisão · 05/12/2026 · PJ · Luis Felipe",
  );
});

test("descricaoDoTituloDeFolha Rescisão sem data_rescisao cai pra competência", () => {
  assert.equal(
    descricaoDoTituloDeFolha({
      ...base, tipo: "rescisao",
      colaborador_tipo_contratacao: "pj", origem: "california",
    }),
    "Rescisão · 11/2026 · PJ · Luis Felipe",
  );
});

test("descricaoDoTituloDeFolha rateio multi-empresa sufixa nome fantasia", () => {
  assert.equal(
    descricaoDoTituloDeFolha({
      ...base, tipo: "salario",
      colaborador_tipo_contratacao: "pj", origem: "california",
      rateio_tem_multiplas_empresas: true, nome_fantasia_empresa: "California",
    }),
    "Salário 11/2026 · PJ · Luis Felipe · California",
  );
});

test("descricaoDoTituloDeFolha multi-empresa com nome_fantasia null omite sufixo", () => {
  assert.equal(
    descricaoDoTituloDeFolha({
      ...base, tipo: "salario",
      colaborador_tipo_contratacao: "pj", origem: "california",
      rateio_tem_multiplas_empresas: true, nome_fantasia_empresa: null,
    }),
    "Salário 11/2026 · PJ · Luis Felipe",
  );
});

test("descricaoDoTituloDeFolha Bônus PJ (regressão: antes caía em switch sem case e retornava undefined, quebrando a aprovação com descricao NOT NULL)", () => {
  assert.equal(
    descricaoDoTituloDeFolha({
      ...base, tipo: "bonus",
      colaborador_tipo_contratacao: "pj", origem: "california",
    }),
    "Bônus 11/2026 · PJ · Luis Felipe",
  );
});

test("descricaoDoTituloDeFolha Bônus CLT", () => {
  assert.equal(
    descricaoDoTituloDeFolha({
      ...base, tipo: "bonus",
      colaborador_tipo_contratacao: "clt", origem: "contabilidade",
    }),
    "Bônus 11/2026 · CLT · Luis Felipe",
  );
});

test("descricaoDoTituloDeFolha Bônus com rateio multi-empresa sufixa nome fantasia", () => {
  assert.equal(
    descricaoDoTituloDeFolha({
      ...base, tipo: "bonus",
      colaborador_tipo_contratacao: "pj", origem: "california",
      rateio_tem_multiplas_empresas: true, nome_fantasia_empresa: "California",
    }),
    "Bônus 11/2026 · PJ · Luis Felipe · California",
  );
});

test("descricaoDoTituloDeFolha nome com acento preservado", () => {
  assert.equal(
    descricaoDoTituloDeFolha({
      ...base, tipo: "salario",
      colaborador_nome: "José da Conceição",
      colaborador_tipo_contratacao: "pj", origem: "california",
    }),
    "Salário 11/2026 · PJ · José da Conceição",
  );
});

test("322: a retenção da nota leva a alíquota e os reais", () => {
  const e = escolha({ aliquotas: { ISS: 5 } });
  assert.deepEqual(retencoesDaNota(e, 12488.89), { ok: true, retencoes: [{ imposto: "ISS", aliquota: 5, valor: 624.44 }] });
  assert.deepEqual(retencoesDaNota(null, 4000), { ok: true, retencoes: [] });
  assert.equal(retencoesDaNota(escolha({}), 4000).ok, false);
});

test("322: a soma das notas, como alíquota de 8 casas, volta aos mesmos reais", () => {
  const titulo = 22488.89;
  const soma = 624.44 + 450;
  const aliquota = Number(((soma / titulo) * 100).toFixed(8));
  assert.equal(Math.round((titulo * aliquota) / 100 * 100) / 100, 1074.44);
});
