import { test } from "node:test";
import assert from "node:assert/strict";
import { aplicacaoDa, montarLinhas, noChip, porUrgencia, rendimentoDa, type ContaDaEntrada } from "./entrada-regras";

const conta = (id: string, x: Partial<ContaDaEntrada> = {}): ContaDaEntrada => ({
  id, nome: id, banco: "Santander", tipo: "corrente", agenciaConta: null, empresaContabil: "California", ativa: true,
  saldoAtual: 0, creditosPeriodo: 0, debitosPeriodo: 0, lancamentosPeriodo: 0, ultimoMovimento: null,
  correnteId: null, aplicacaoId: null, saldos: null, fechadaAte: null, aplicacaoNoExtrato: null, informado: null,
  aConciliar: 0, principal: null, ponte: false, ...x,
});
const informado = (valor: number, sistema: number, data = "2026-12-28", aConciliar = 0) => ({ data, valor, sistema, aConciliar });
const par = (c: Partial<ContaDaEntrada>, a: Partial<ContaDaEntrada>) =>
  montarLinhas([conta("corrente", c), conta("max", { tipo: "investimento", correnteId: "corrente", ...a })]);

test("a corrente e a aplicação viram uma linha, com o saldo somado", () => {
  const [l, ...resto] = par({ saldoAtual: -300, aConciliar: 2 }, { saldoAtual: 1000, aConciliar: 1 });
  assert.equal(resto.length, 0);
  assert.equal(l.saldo, 700);
  assert.equal(l.pendencias, 3);
  assert.equal(l.situacao, "sem_banco");
});

test("a sobra de até 2% da aplicação é rendimento, não divergência", () => {
  const [l] = par({ informado: informado(0, -200) }, { informado: informado(1010, 1200) });
  assert.equal(l.leitura?.diferenca, 10);
  assert.equal(l.leitura?.rendimento, 10);
  assert.equal(l.situacao, "pendencias");
  assert.equal(rendimentoDa(21, 1000), 0);
  assert.equal(rendimentoDa(-1, 1000), 0);
});

test("a soma que não bate é divergência, e a que bate está em dia", () => {
  assert.equal(par({ informado: informado(0, 50) }, { informado: informado(1000, 1000) })[0].situacao, "divergencia");
  assert.equal(par({ informado: informado(0, -200) }, { informado: informado(1000, 1200) })[0].situacao, "em_dia");
});

test("saldos de dias diferentes não se somam", () => {
  const [l] = par({ informado: informado(0, 0) }, { informado: informado(10, 10, "2026-12-20") });
  assert.equal(l.leitura, null);
});

test("com duas aplicações na mesma corrente, cada conta segue sozinha", () => {
  const contas = [conta("c"), conta("a1", { tipo: "investimento", correnteId: "c" }), conta("a2", { tipo: "investimento", correnteId: "c" })];
  assert.equal(aplicacaoDa("c", contas), null);
  assert.equal(montarLinhas(contas).length, 3);
});

test("as mais usadas vêm primeiro, depois a urgência; inativa só no chip dela", () => {
  const linhas = montarLinhas([
    conta("em dia", { informado: informado(1, 1) }),
    conta("divergente", { informado: informado(5, 1) }),
    conta("principal", { principal: 1, informado: informado(1, 1) }),
    conta("inativa", { ativa: false }),
  ]);
  assert.deepEqual(linhas.filter((l) => noChip(l, "todas")).sort(porUrgencia).map((l) => l.chave), ["principal", "divergente", "em dia"]);
  assert.deepEqual(linhas.filter((l) => noChip(l, "inativas")).map((l) => l.chave), ["inativa"]);
});

test("saldos iguais no extrato não são divergência, ainda que as linhas se compensem", () => {
  const saldos = {
    ate: "2026-12-17", saldoBanco: 100, arquivo: null, saldoInformadoEm: null, conciliado: 90, diferenca: 10,
    pendentes: { n: 0, soma: 0 }, ignoradas: { n: 0, soma: 0 }, semLinha: { n: 1, soma: 10 }, outras: 10, aplicacao: null,
  };
  const [l] = montarLinhas([conta("c", { saldos })]);
  assert.equal(l.leitura?.diferenca, 0);
  assert.equal(l.situacao, "em_dia");
});
