import { test } from "node:test";
import assert from "node:assert/strict";
import {
  motivoParaNaoDesfazer,
  planoDoDesfazer,
  prontaTemConteudo,
  type ErrataParaDesfazer,
  type GrupoParaDesfazer,
  type ItemParaDesfazer,
  type LinhaParaDesfazer,
} from "./desfazer-errata";

const linha = (id: string, o: Partial<LinhaParaDesfazer> = {}): LinhaParaDesfazer => ({
  id,
  item: `Item ${id}`,
  job_grupo_id: "g1",
  tipo_custo: "B",
  valor_unitario_orcado: 100,
  quantidade_orcada: 1,
  dias_meses_orcado: 1,
  valor_unitario_planejado: 90,
  quantidade_planejada: 1,
  dias_meses_planejado: 1,
  linha_vermelha: false,
  errata_origem_id: null,
  cancelada_errata_id: null,
  temPP: false,
  temPPNoFinanceiro: false,
  realizado: 0,
  ...o,
});

const item = (errata_id: string, id: string, acao: ItemParaDesfazer["acao"], de: number, para = 0): ItemParaDesfazer => ({
  errata_id,
  job_item_orcado_id: id,
  acao,
  linha_vermelha: false,
  item_nome: `Item ${id}`,
  grupo_nome: "Produção",
  tipo_custo_de: acao === "nova" ? null : "B",
  valor_unitario_de: de,
  quantidade_de: 1,
  dias_meses_de: 1,
  valor_unitario_planejado_de: de,
  quantidade_planejada_de: 1,
  dias_meses_planejado_de: 1,
  total_de: de,
  total_para: para,
});

const errata = (id: string, dia: number, itens: ItemParaDesfazer[], o: Partial<ErrataParaDesfazer> = {}): ErrataParaDesfazer => ({
  id,
  created_at: `2026-12-${String(dia).padStart(2, "0")}T12:00:00+00:00`,
  estrutura: null,
  parametros: null,
  com_importacao: false,
  itens,
  ...o,
});

const grupo = (id: string, o: Partial<GrupoParaDesfazer> = {}): GrupoParaDesfazer => ({
  id,
  nome: `Grupo ${id}`,
  mes_id: null,
  criado_na_errata_id: null,
  removido_em: null,
  removido_na_errata_id: null,
  ...o,
});

test("linha alterada volta aos números de antes da PRIMEIRA errata", () => {
  const p = planoDoDesfazer({
    erratas: [errata("e2", 3, [item("e2", "a", "alterada", 150, 180)]), errata("e1", 2, [item("e1", "a", "alterada", 100, 150)])],
    linhas: [linha("a", { valor_unitario_orcado: 180 })],
    grupos: [grupo("g1")],
    meses: [],
  });
  assert.equal(p.restaurar.length, 1);
  assert.equal(p.restaurar[0].valor_unitario_orcado, 100);
  assert.equal(p.linhasDepois[0].valor_unitario_orcado, 100);
  // A pronta leva o efeito líquido: a linha em 180.
  assert.equal(p.pronta.alteracoes[0].valor_unitario, 180);
});

test("linha alterada com PP acima do orçado de antes volta assim mesmo e avisa", () => {
  const p = planoDoDesfazer({
    erratas: [errata("e1", 2, [item("e1", "a", "alterada", 36000, 42000)])],
    linhas: [linha("a", { valor_unitario_orcado: 42000, temPP: true, realizado: 42000 })],
    grupos: [grupo("g1")],
    meses: [],
  });
  assert.equal(p.linhasDepois[0].valor_unitario_orcado, 36000);
  assert.deepEqual(p.conflitos.map((c) => [c.item, c.orcadoDepois, c.linhaNova]), [["Item a", 36000, false]]);
});

test("linha nova sem PP sai e volta na pronta; com PP vira vermelha e fica fora dela", () => {
  const p = planoDoDesfazer({
    erratas: [errata("e1", 2, [item("e1", "n1", "nova", 0, 500), item("e1", "n2", "nova", 0, 2850)])],
    linhas: [
      linha("n1", { errata_origem_id: "e1", valor_unitario_orcado: 500 }),
      linha("n2", { errata_origem_id: "e1", valor_unitario_orcado: 2850, temPP: true, realizado: 2850 }),
    ],
    grupos: [grupo("g1")],
    meses: [],
  });
  assert.deepEqual(p.apagar, ["n1"]);
  assert.deepEqual(p.vermelhas, ["n2"]);
  assert.equal(p.linhasDepois.length, 1);
  assert.equal(p.linhasDepois[0].linha_vermelha, true);
  assert.equal(p.linhasDepois[0].valor_unitario_orcado, 0);
  assert.deepEqual(p.pronta.novas.map((n) => [n.item, n.valor_unitario]), [["Item n1", 500]]);
  // O "depois" da pronta não conta a linha que virou vermelha.
  assert.deepEqual(p.linhasDaPronta.map((l) => [l.id, l.valor_unitario_orcado]), [["n1", 500], ["n2", 0]]);
});

test("linha cancelada volta a valer e a pronta a cancela de novo", () => {
  const p = planoDoDesfazer({
    erratas: [errata("e1", 2, [item("e1", "c", "cancelada", 300, 0)])],
    linhas: [linha("c", { valor_unitario_orcado: 0, cancelada_errata_id: "e1" })],
    grupos: [grupo("g1")],
    meses: [],
  });
  assert.equal(p.restaurar[0].descancelar, true);
  assert.equal(p.linhasDepois[0].cancelada_errata_id, null);
  assert.deepEqual(p.pronta.cancelamentos, ["c"]);
});

test("organização: nome de agrupamento e de item voltam; item com PP no financeiro fica com o nome novo", () => {
  const p = planoDoDesfazer({
    erratas: [
      errata("e1", 2, [], {
        estrutura: [
          { tipo: "grupo_renomeado", chave: "g1", de: "Produção", para: "Produção e logística" },
          { tipo: "item_renomeado", chave: "a", de: "Toldo 5x5", para: "Toldo 6x6" },
          { tipo: "item_renomeado", chave: "b", de: "DJ", para: "Som" },
        ],
      }),
    ],
    linhas: [linha("a", { item: "Toldo 6x6" }), linha("b", { item: "Som", temPPNoFinanceiro: true })],
    grupos: [grupo("g1", { nome: "Produção e logística" })],
    meses: [],
  });
  assert.deepEqual(p.gruposRenomear, [{ id: "g1", nome: "Produção" }]);
  assert.deepEqual(p.itensRenomear, [{ id: "a", nome: "Toldo 5x5" }]);
  assert.deepEqual(p.nomesMantidos, ["Som"]);
  assert.deepEqual(p.pronta.estrutura?.itens_renomeados, [{ item_id: "a", nome: "Toldo 6x6" }]);
});

test("item movido volta ao agrupamento de antes; agrupamento novo vazio sai; removido volta", () => {
  const p = planoDoDesfazer({
    erratas: [
      errata("e1", 2, [item("e1", "n", "nova", 0, 50)], {
        estrutura: [{ tipo: "item_movido", chave: "a", de: "Equipe", para: "Infra", item: "Limpeza" }],
      }),
    ],
    linhas: [
      linha("a", { job_grupo_id: "g2" }),
      linha("n", { errata_origem_id: "e1", job_grupo_id: "g3", valor_unitario_orcado: 50 }),
    ],
    grupos: [
      grupo("g1", { nome: "Equipe", removido_em: "2026-12-02T12:00:00Z", removido_na_errata_id: "e1" }),
      grupo("g2", { nome: "Infra" }),
      grupo("g3", { nome: "Produtos", criado_na_errata_id: "e1" }),
    ],
    meses: [],
  });
  assert.deepEqual(p.gruposRestaurar, ["g1"]);
  assert.deepEqual(p.itensMover, [{ id: "a", job_grupo_id: "g1" }]);
  assert.deepEqual(p.gruposRemover, ["g3"]);
  assert.deepEqual(p.pronta.estrutura?.grupos_novos, [{ chave: "grupo-novo:1", nome: "Produtos", mes_id: null }]);
  assert.equal(p.pronta.novas[0].grupo_id, "grupo-novo:1");
});

test("mês incluído sai sem linha; com linha vermelha (PP) fica", () => {
  const base = {
    erratas: [errata("e1", 2, [item("e1", "n", "nova", 0, 900)])],
    grupos: [grupo("g1", { mes_id: "m10" }), grupo("g9", { nome: "Novembro", mes_id: "m11", criado_na_errata_id: "e1" })],
    meses: [{ id: "m11", mes: "2026-11-01", incluido_na_errata_id: "e1" }],
  };
  const sem = planoDoDesfazer({
    ...base,
    linhas: [linha("x"), linha("n", { errata_origem_id: "e1", job_grupo_id: "g9", valor_unitario_orcado: 900 })],
  });
  assert.deepEqual(sem.mesesRemover, ["m11"]);
  assert.deepEqual(sem.gruposRemover, ["g9"]);
  assert.deepEqual(sem.pronta.meses_novos, [{ chave: "mes-novo:2026-11", mes: "2026-11-01" }]);
  assert.deepEqual(sem.pronta.estrutura?.grupos_novos, [{ chave: "grupo-novo:1", nome: "Novembro", mes_id: "mes-novo:2026-11" }]);

  const com = planoDoDesfazer({
    ...base,
    linhas: [linha("x"), linha("n", { errata_origem_id: "e1", job_grupo_id: "g9", valor_unitario_orcado: 900, temPP: true, realizado: 900 })],
  });
  assert.deepEqual(com.mesesRemover, []);
  assert.deepEqual(com.gruposRemover, []);
  assert.deepEqual(com.vermelhas, ["n"]);
});

test("parâmetros voltam ao 'de' da primeira errata; a pronta leva o 'para' da última", () => {
  const p = planoDoDesfazer({
    erratas: [
      errata("e1", 2, [], { parametros: { de: { percentual_honorarios: 12 }, para: { percentual_honorarios: 13 } } }),
      errata("e2", 3, [], { parametros: { de: { percentual_honorarios: 13 }, para: { percentual_honorarios: 15 } } }),
    ],
    linhas: [linha("a")],
    grupos: [grupo("g1")],
    meses: [],
  });
  assert.deepEqual(p.parametros, { percentual_honorarios: 12 });
  assert.deepEqual(p.pronta.parametros, { percentual_honorarios: 15 });
  assert.equal(prontaTemConteudo(p.pronta), true);
});

test("errata antiga que apagou linha não se desfaz", () => {
  assert.match(motivoParaNaoDesfazer([errata("e1", 2, [item("e1", "a", "removida", 100)])]) ?? "", /decisão 150/);
  assert.equal(motivoParaNaoDesfazer([errata("e1", 2, [item("e1", "a", "alterada", 100)])]), null);
});

test("a pronta que volta leva a marca da importação de qualquer das erratas (363)", () => {
  const plano = (com: boolean) =>
    planoDoDesfazer({
      erratas: [
        errata("e1", 2, [item("e1", "a", "alterada", 100, 150)], { com_importacao: com }),
        errata("e2", 3, [item("e2", "a", "alterada", 150, 180)]),
      ],
      linhas: [linha("a", { valor_unitario_orcado: 180 })],
      grupos: [grupo("g1")],
      meses: [],
    });
  assert.equal(plano(true).pronta.com_importacao, true);
  assert.equal(plano(false).pronta.com_importacao, false);
});
