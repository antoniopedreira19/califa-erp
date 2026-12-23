/**
 * As visões de Contas a Pagar (decisão 328).
 * Rodar: node --import tsx --test "app/(app)/financeiro/contas-a-pagar/visao/modelo.test.ts"
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Linha } from "../../conciliacao/linhas-da-aba";
import type { TituloRow } from "../titulos-pagar-list";
import {
  CAMPOS,
  COLUNAS_PADRAO,
  CONFIG_PADRAO,
  FILTROS_PADRAO,
  VISOES_DO_SISTEMA,
  arrumarConfig,
  comPeriodo,
  comStatus,
  lerConfig,
  lerNumero,
  mesmaConfig,
  passaNosFiltros,
  periodoValendo,
  testar,
  totaisDosTitulos,
  TELAS,
  TELA_BASE,
  TELA_TITULOS,
  casaNaBase,
  situacaoNaBase,
  totaisDaBase,
} from "./modelo";

const HOJE = "2026-12-17";

function linha(p: { vencimento?: string | null; prevista?: string | null; pagoEm?: string | null; valor?: number; documento?: string; nf?: string }): Linha {
  return {
    vencimento: p.vencimento ?? null,
    dataPrevista: p.prevista ?? null,
    pagoEm: p.pagoEm ?? null,
    entra: false,
    contraparte: "FORNECEDOR 001 EXEMPLO",
    valor: { conta: p.valor ?? 100, retencoes: [] },
    t: { origem_label: "AVULSO", nf_numero: p.nf ?? null, valor: p.valor ?? 100, visao: { documento: p.documento ?? null, cliente: null, projeto: null } },
  } as unknown as Linha;
}
const titulo = (p: Partial<TituloRow>) =>
  ({ origem: "pp", status: "a_pagar", valor: 0, baixado: 0, forma_pagamento: null, ...p }) as TituloRow;
const periodo = (chave: string) => comPeriodo(FILTROS_PADRAO, chave);

test("Atrasados conta pelo vencimento, não pela data prevista", () => {
  const f = periodo("atrasados");
  assert.equal(passaNosFiltros(linha({ vencimento: "2026-12-16", prevista: "2026-12-30" }), f, HOJE), true);
  assert.equal(passaNosFiltros(linha({ vencimento: "2026-12-17", prevista: "2026-12-01" }), f, HOJE), false);
});

test("sem vencimento, o período usa a data prevista; sem nenhuma, fica fora", () => {
  assert.equal(passaNosFiltros(linha({ prevista: "2026-12-16" }), periodo("atrasados"), HOJE), true);
  assert.equal(passaNosFiltros(linha({}), periodo("atrasados"), HOJE), false);
});

test("Vencendo em 7 dias: de hoje até hoje + 7, com as pontas", () => {
  const passa = (d: string) => passaNosFiltros(linha({ vencimento: d }), periodo("7"), HOJE);
  assert.deepEqual(["2026-12-16", "2026-12-17", "2026-12-24", "2026-12-25"].map(passa), [false, true, true, false]);
});

test("Vencendo este mês vai até o último dia, em dezembro e em fevereiro", () => {
  assert.equal(passaNosFiltros(linha({ vencimento: "2026-12-31" }), periodo("mes"), HOJE), true);
  assert.equal(passaNosFiltros(linha({ vencimento: "2027-01-01" }), periodo("mes"), HOJE), false);
  assert.equal(passaNosFiltros(linha({ vencimento: "2027-02-28" }), periodo("mes"), "2027-02-10"), true);
});

test("o período traz o status; o status que não combina só o suspende", () => {
  assert.equal(periodo("pagos7").status, "pago");
  assert.equal(comPeriodo(periodo("pagos7"), "atrasados").status, "a_pagar");
  const ida = comStatus(periodo("atrasados"), "pago");
  assert.equal(periodoValendo(ida), null);
  assert.equal(passaNosFiltros(linha({ vencimento: "2026-12-30", pagoEm: "2026-12-10" }), ida, HOJE), true);
  assert.equal(periodoValendo(comStatus(periodo("atrasados"), "parcial"))?.chave, "atrasados");
  // De volta a "A pagar", a visão é a mesma de antes: sem "*" e só atrasados.
  const volta = comStatus(ida, "a_pagar");
  assert.deepEqual(volta, periodo("atrasados"));
  assert.equal(passaNosFiltros(linha({ vencimento: "2026-12-30" }), volta, HOJE), false);
});

test("Documento acha o código e o número da NF", () => {
  const l = linha({ vencimento: "2026-12-20", documento: "PP-00841", nf: "602" });
  for (const documento of ["pp-008", "602"]) assert.equal(passaNosFiltros(l, { ...FILTROS_PADRAO, documento }, HOJE), true);
  assert.equal(passaNosFiltros(l, { ...FILTROS_PADRAO, documento: "999" }, HOJE), false);
});

test("a condição vazia não filtra; a preenchida filtra", () => {
  const com = (a: string) => ({ ...FILTROS_PADRAO, condicoes: [{ id: "c1", campo: "debito", op: "maior" as const, a, b: "" }] });
  assert.equal(passaNosFiltros(linha({ valor: 100 }), com(""), HOJE), true);
  assert.equal(passaNosFiltros(linha({ valor: 100 }), com("1.000,00"), HOJE), false);
  assert.equal(passaNosFiltros(linha({ valor: 1000.01 }), com("1.000,00"), HOJE), true);
});

test("o número digitado em português", () => {
  assert.deepEqual(["1.234,56", "1234,56", "1234.56", "1.234", "10"].map(lerNumero), [1234.56, 1234.56, 1234.56, 1234, 10]);
});

test("texto ignora acento e maiúscula; vazio e preenchido", () => {
  assert.equal(testar("Produção", "texto", "contem", "producao", ""), true);
  assert.equal(testar(null, "texto", "contem", "x", ""), false);
  assert.equal(testar(null, "texto", "vazio", "", ""), true);
  assert.equal(testar("x", "texto", "preenchido", "", ""), true);
});

test("pago e em aberto somam o total; estorno de verba abate; cartão fica fora", () => {
  const t = totaisDosTitulos([
    titulo({ valor: 1000, baixado: 300 }),
    // Pago com desconto: não sobra saldo.
    titulo({ valor: 500, baixado: 480, status: "pago" }),
    titulo({ valor: 200, origem: "pp_devolucao_verba" }),
    titulo({ valor: 999, status: "pago", forma_pagamento: "cartao_credito" }),
  ]);
  assert.deepEqual(t, { total: 1300, pago: 800, aberto: 500 });
});

test("a configuração arrumada: campo que não existe sai, o Débito fica, sem repetir", () => {
  const c = arrumarConfig({ ...CONFIG_PADRAO, colunas: ["nf", "nf", "nao_existe"] });
  assert.deepEqual(c.colunas, ["nf", "debito"]);
});

test("o filtro do título da coluna desligada sai junto", () => {
  const vazio = { busca: "", marcados: null, desmarcados: null, de: null, ate: null };
  const c = arrumarConfig({
    ...CONFIG_PADRAO,
    colunas: ["debito", "empresa"],
    funil: {
      filtros: { empresa: { ...vazio, marcados: ["CCH"] }, job: { ...vazio, marcados: ["X"] }, debito: vazio },
      ordenacao: { coluna: "job", direcao: "asc" },
    },
  });
  assert.deepEqual(Object.keys(c.funil.filtros), ["empresa"]);
  assert.equal(c.funil.ordenacao, null);
});

test("ler do banco: completa o que falta e recusa o que não é configuração", () => {
  const c = lerConfig({ colunas: ["debito"] });
  assert.equal(c?.porPagina, 50);
  assert.equal(c?.filtros.status, "a_pagar");
  assert.equal(lerConfig({ colunas: "x" }), null);
  assert.equal(lerConfig(null), null);
});

test("a ordem das chaves do jsonb não conta como mudança; a das colunas conta", () => {
  const invertida = Object.fromEntries(Object.entries(CONFIG_PADRAO).reverse()) as typeof CONFIG_PADRAO;
  assert.equal(mesmaConfig(CONFIG_PADRAO, invertida), true);
  assert.equal(mesmaConfig(CONFIG_PADRAO, { ...CONFIG_PADRAO, colunas: [...COLUNAS_PADRAO].reverse() }), false);
});

test("as visões do sistema passam pelo mesmo formato das salvas", () => {
  for (const v of VISOES_DO_SISTEMA) assert.ok(mesmaConfig(lerConfig(v.config)!, v.config), v.nome);
  assert.equal(new Set(CAMPOS.map((c) => c.chave)).size, CAMPOS.length);
});

// ---------------------------------------------------------------------------
// A Base Completa (decisão 355)
// ---------------------------------------------------------------------------

const naBase = (p: Partial<TituloRow> & { situacao?: "em_avaliacao" | "rejeitado" | "cancelado" | null }) =>
  titulo({ ...p, visao: { situacao: p.situacao ?? null } as TituloRow["visao"] });

test("a situação na Base: o pedido fora do título manda; o título diz pelo status", () => {
  assert.deepEqual(
    [
      naBase({ situacao: "em_avaliacao" }),
      naBase({ situacao: "rejeitado" }),
      naBase({ valor: 100 }),
      naBase({ valor: 100, baixado: 40 }),
      naBase({ valor: 100, status: "pago" }),
      naBase({ valor: 100, status: "pago", forma_pagamento: "cartao_credito" }),
    ].map(situacaoNaBase),
    ["em_avaliacao", "rejeitado", "a_pagar", "parcial", "pago", "no_cartao"],
  );
});

test("os botões de Situação da Base", () => {
  const t = [naBase({ situacao: "em_avaliacao" }), naBase({ situacao: "cancelado" }), naBase({ valor: 1, baixado: 0.5 }), naBase({ status: "pago" })];
  const conta = (s: Parameters<typeof casaNaBase>[1]) => t.filter((x) => casaNaBase(x, s)).length;
  assert.deepEqual(["todos", "em_avaliacao", "a_pagar", "pago", "recusados"].map((s) => conta(s as never)), [4, 1, 1, 1, 1]);
});

test("os totais da Base: cada lançamento numa caixa só, e as caixas somam o total", () => {
  const r = totaisDaBase([
    naBase({ valor: 1000, baixado: 300 }),
    naBase({ valor: 500, status: "pago" }),
    naBase({ valor: 200, situacao: "em_avaliacao" }),
    naBase({ valor: 50, situacao: "rejeitado" }),
    naBase({ valor: 999, status: "pago", forma_pagamento: "cartao_credito" }),
  ]);
  assert.deepEqual(r, { total: 1750, pago: 800, aPagar: 700, emAvaliacao: 200, recusado: 50 });
  assert.equal(r.pago + r.aPagar + r.emAvaliacao + r.recusado, r.total);
});

test("cada tela tem as suas visões, e os campos só da Base não aparecem em Títulos a Pagar", () => {
  assert.ok(TELA_TITULOS.campos.every((c) => !c.soNaBase));
  assert.ok(TELA_BASE.campos.some((c) => c.chave === "situacao") && !TELA_BASE.campos.some((c) => c.chave === "status"));
  assert.ok(TELA_BASE.visoes.some((v) => v.id === TELA_BASE.inicial));
  for (const tela of TELAS) for (const v of tela.visoes) assert.ok(mesmaConfig(lerConfig(v.config)!, v.config), v.nome);
});
