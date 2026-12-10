/**
 * Testes da Conciliação automática um dia por vez (10/12/2026): a junção do
 * que veio com a página com os dias pedidos depois, e onde o "Trocar pela
 * baixa" procura.
 *
 * Rode com:  node --import tsx --test "app/(app)/financeiro/conciliacao/linhas-por-dia.test.ts"
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import type { DadosDaAbaBanco, LinhaDoBanco, LinhasDosDias } from "./banco-dados";
import { conciliarConta } from "./motor-da-conta";
import { bancoComOsDias, comMaisDias, conciliacaoComOsDias, diaEstaCarregado, doDiaAberto, linhasDaTroca, semDias } from "./linhas-por-dia";

function linha(id: string, data: string, ordem: number, valor: number, extra: Partial<LinhaDoBanco> = {}): LinhaDoBanco {
  return {
    id,
    digital: id,
    data,
    valor,
    historico: "PIX ENVIADO",
    tipo: null,
    documento: null,
    ordem,
    conciliada: false,
    ignorada: null,
    resolvidaSozinha: null,
    semAuto: false,
    avaliada: true,
    ligados: [],
    conciliadaComo: null,
    grupo: null,
    datasTrocadas: [],
    correcao: null,
    regraId: null,
    transferenciaId: null,
    historicos: [],
    ...extra,
  };
}
const conciliada = (id: string, data: string, ordem: number, valor: number, extra: Partial<LinhaDoBanco> = {}) =>
  linha(id, data, ordem, valor, { conciliada: true, conciliadaComo: "ligacao", ligados: [{ id: `l-${id}`, descricao: `Baixa ${id}`, valor, origem: "pp_baixa" }], ...extra });

/** A leitura da página: as pendentes de qualquer dia, o dia 03/11 inteiro e o resumo dos três dias. */
function pagina(extra: Partial<DadosDaAbaBanco> = {}): DadosDaAbaBanco {
  return {
    conta: { id: "conta", nome: "Conta", banco: "Banco", agencia: null, numero: null, temNumero: true, empresaId: null, inicio: "2026-11-03" },
    ultima: null,
    periodos: [],
    linhas: [conciliada("a", "2026-11-03", 0, -100), linha("b", "2026-11-03", 1, -50), linha("d", "2026-11-04", 1, -70)],
    resumoDosDias: [
      { data: "2026-11-03", linhas: 2, resolvidas: 1, soma: -150 },
      { data: "2026-11-04", linhas: 2, resolvidas: 1, soma: -100 },
      { data: "2026-11-05", linhas: 1, resolvidas: 0, soma: 30 },
      { data: "2026-11-06", linhas: 1, resolvidas: 1, soma: -9 },
    ],
    diaCarregado: "2026-11-03",
    linhasParaTroca: [],
    lancamentos: [],
    remessasBaixadas: [],
    remessas: [],
    regras: [],
    mutuo: { partes: [] } as unknown as DadosDaAbaBanco["mutuo"],
    saldoSistemaNoFim: null,
    aRecuperar: [],
    historico: [],
    previsoes: [],
    previsoesDesde: null,
    regionais: [],
    quemPorDocumento: { "00000000000100": { nome: "FORNECEDOR 001 EXEMPLO", papel: "Fornecedor" } },
    extratoPorLancamento: { "l-a": { fornecedor: "FORNECEDOR 001 EXEMPLO", job: null, jobs: 0, reg: null, tipo: null, tri: null, subtipo: null } },
    acertos: {},
    centros: {},
    regionaisEscolhidas: {},
    rateiosTd: [],
    empresaDoLancamento: {},
    empresaDaPlanilha: {},
    ...extra,
  };
}
const doDia4: LinhasDosDias = {
  // O dia inteiro, como o servidor o devolve: a resolvida e a pendente que a página já tinha.
  linhas: [conciliada("c", "2026-11-04", 0, -30), linha("d", "2026-11-04", 1, -70, { historico: "VERSÃO DO SERVIDOR" })],
  extratoPorLancamento: { "l-c": { fornecedor: "FORNECEDOR 002 EXEMPLO", job: null, jobs: 0, reg: null, tipo: null, tri: null, subtipo: null } },
  quemPorDocumento: { "00000000000200": { nome: "FORNECEDOR 002 EXEMPLO", papel: "Fornecedor" } },
};

test("o dia sem linha resolvida já está na tela; o que tem, só depois de pedido", () => {
  const banco = pagina();
  const nada = semDias(banco);
  assert.equal(diaEstaCarregado(banco, nada, "2026-11-03"), true, "veio com a página");
  assert.equal(diaEstaCarregado(banco, nada, "2026-11-04"), false);
  assert.equal(diaEstaCarregado(banco, nada, "2026-11-05"), true, "só pendentes: vieram com a página");
  assert.equal(diaEstaCarregado(banco, nada, "2026-11-07"), true, "dia sem linha do banco (só baixa do sistema)");
  assert.equal(diaEstaCarregado(banco, nada, null), false, "todos os dias: faltam 04 e 06");
  const com4 = comMaisDias(nada, ["2026-11-04"], doDia4);
  assert.equal(diaEstaCarregado(banco, com4, "2026-11-04"), true);
  assert.equal(diaEstaCarregado(banco, com4, null), false, "ainda falta o 06");
  assert.equal(diaEstaCarregado(banco, comMaisDias(com4, ["2026-11-06"], { linhas: [], extratoPorLancamento: {}, quemPorDocumento: {} }), null), true, "um a um, vieram todos");
  assert.equal(diaEstaCarregado(banco, comMaisDias(nada, "todos", doDia4), "2026-11-06"), true, "o Todos os dias traz qualquer dia");
});

test("fora do modo um dia por vez (sem o resumo), ou com todos os dias na página, nada falta", () => {
  for (const banco of [pagina({ resumoDosDias: null, diaCarregado: null }), pagina({ diaCarregado: "todos" })]) {
    assert.equal(diaEstaCarregado(banco, semDias(banco), "2026-11-04"), true);
    assert.equal(diaEstaCarregado(banco, semDias(banco), null), true);
  }
});

test("o dia pedido entra na ordem do extrato, e o que veio com a página ganha", () => {
  const banco = pagina();
  const com4 = comMaisDias(semDias(banco), ["2026-11-04"], doDia4);
  const junto = bancoComOsDias(banco, com4);
  assert.deepEqual(junto.linhas.map((l) => l.id), ["a", "b", "c", "d"]);
  assert.equal(junto.linhas[3].historico, "PIX ENVIADO", "a pendente da página não é trocada pela do servidor");
  assert.deepEqual(Object.keys(junto.extratoPorLancamento).sort(), ["l-a", "l-c"]);
  assert.deepEqual(Object.keys(junto.quemPorDocumento).sort(), ["00000000000100", "00000000000200"]);
  // O mesmo dia pedido duas vezes não repete linha.
  assert.equal(bancoComOsDias(banco, comMaisDias(com4, ["2026-11-04"], doDia4)).linhas.length, 4);
  // Sem dia pedido, é a própria leitura (nada é refeito na tela).
  assert.equal(bancoComOsDias(banco, semDias(banco)), banco);
});

test("os dias de uma leitura velha da página não entram na nova", () => {
  const velha = pagina();
  const nova = pagina();
  const com4 = comMaisDias(semDias(velha), ["2026-11-04"], doDia4);
  assert.equal(bancoComOsDias(nova, com4), nova);
  const motor = conciliarConta(nova, [], "conta", {}, "2026-11-10");
  assert.equal(conciliacaoComOsDias(motor, nova, com4), motor);
});

test("a linha do dia pedido sai resolvida sem o motor rodar de novo, igual a quando vem com a página", () => {
  const banco = pagina();
  const motor = conciliarConta(banco, [], "conta", {}, "2026-11-10");
  const com4 = comMaisDias(semDias(banco), ["2026-11-04"], doDia4);
  const junto = conciliacaoComOsDias(motor, banco, com4);
  assert.deepEqual(junto.resultados.map((r) => r.mov.id), ["a", "b", "c", "d"]);
  // As pendentes são os mesmos objetos do motor (nada recalculado).
  assert.equal(junto.resultados[1], motor.resultados[1]);
  assert.equal(junto.titulos, motor.titulos);
  // A resolvida que chegou sai como sairia com todas as linhas na página.
  const tudo = pagina({ linhas: [...banco.linhas, doDia4.linhas[0]].sort((x, y) => x.data.localeCompare(y.data) || x.ordem - y.ordem), diaCarregado: "todos" });
  const doMotor = conciliarConta(tudo, [], "conta", {}, "2026-11-10").resultados.find((r) => r.mov.id === "c");
  assert.deepEqual(junto.resultados[2], doMotor);
  assert.equal(junto.resultados[2].resolvido?.estado, "conciliado");
});

test("o Trocar pela baixa procura nas linhas da tela e nas que o servidor separou, sem repetir, na ordem do extrato", () => {
  const paraTroca = [
    { id: "z", data: "2026-11-06", ordem: 0, valor: -9, historico: "PIX", conciliada: true, conciliadaComo: "historico" as const, grupo: null, historicos: [] },
    // A que também veio com a página não entra duas vezes.
    { id: "a", data: "2026-11-03", ordem: 0, valor: -100, historico: "PIX", conciliada: true, conciliadaComo: "ligacao" as const, grupo: null, historicos: [] },
  ];
  const banco = pagina({ linhasParaTroca: paraTroca });
  assert.deepEqual(linhasDaTroca(banco).map((l) => l.id), ["a", "b", "d", "z"]);
  assert.equal(linhasDaTroca(banco), linhasDaTroca(banco), "guardada por leitura");
});

test("o vizinho adiantado fica guardado, mas só as linhas do dia aberto vão para a tela", () => {
  const banco = pagina();
  const doDia6: LinhasDosDias = { linhas: [conciliada("e", "2026-11-06", 0, -9)], extratoPorLancamento: {}, quemPorDocumento: {} };
  const guardados = comMaisDias(comMaisDias(semDias(banco), ["2026-11-04"], doDia4), ["2026-11-06"], doDia6);
  // No dia 04, a tela junta só o 04; o 06 continua guardado, e conta como já pedido.
  const no4 = doDiaAberto(guardados, "2026-11-04");
  assert.deepEqual(bancoComOsDias(banco, no4).linhas.map((l) => l.id), ["a", "b", "c", "d"]);
  assert.equal(diaEstaCarregado(banco, no4, "2026-11-06"), true);
  // No dia 05 (só pendentes), nada entra: a leitura da página serve como está.
  assert.equal(bancoComOsDias(banco, doDiaAberto(guardados, "2026-11-05")), banco);
  // Em "Todos os dias", entra tudo o que chegou.
  assert.deepEqual(bancoComOsDias(banco, doDiaAberto(guardados, null)).linhas.map((l) => l.id), ["a", "b", "c", "d", "e"]);
});
