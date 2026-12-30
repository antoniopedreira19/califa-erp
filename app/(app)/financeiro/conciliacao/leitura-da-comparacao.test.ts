import { test } from "node:test";
import assert from "node:assert/strict";
import { contaDoSistema, lerComparacao, semCifrao, motivoDaSugestao } from "./leitura-da-comparacao";
import type { ConferenciaDaConta } from "./conferencia-dados";

const base = (u: Partial<NonNullable<ConferenciaDaConta["ultimo"]>> | null, x: Partial<ConferenciaDaConta> = {}): ConferenciaDaConta => ({
  hoje: "2026-12-29",
  aplicacao: null,
  fechadoAte: null,
  aConciliarHoje: { n: 0, soma: 0 },
  fechavel: null,
  ultimo: u && { data: "2026-12-26", valor: 100, sistema: 100, diferenca: 0, aConciliar: { n: 0, soma: 0 }, comprovantePath: "", comprovanteNome: "", informadoEm: "", informadoPor: null, partes: null, ...u },
  ...x,
});

test("o número sai sem o cifrão, e o quase zero não vira -0,00", () => {
  assert.equal(semCifrao(-7658.71), "-7.658,71");
  assert.equal(semCifrao(-0.001), "0,00");
});

test("do saldo anterior ao previsto", () => {
  const r = contaDoSistema({ saldoAnterior: 100, entradasRealizadas: 50, saidasRealizadas: 30, entradasPrevistas: 10, saidasPrevistas: 20, atrasadosAntes: -5, previstosAntes: 0 } as never);
  assert.deepEqual(r, { realizado: 120, abertoAntes: -5, previsto: 105 });
});

test("a diferença diz para que lado e o que procurar", () => {
  assert.match(lerComparacao(base({ diferenca: 3315 })).texto, /a mais que o sistema.*faltar lançar uma entrada/);
  assert.match(lerComparacao(base({ diferenca: -62.75 })).texto, /62,75 a menos que o sistema.*tarifa/);
});

test("igual mas com pendência não diz que pode fechar", () => {
  const l = lerComparacao(base({ aConciliar: { n: 2, soma: 10 } }));
  assert.equal(l.tom, "alerta");
  assert.match(l.texto, /faltam conciliar 2 lançamentos até 26\/12/);
});

test("igual e conciliado pode fechar; fechada diz que está; sem saldo pede um", () => {
  assert.match(lerComparacao(base({}, { fechavel: { data: "2026-12-26", valor: 100 } })).texto, /já pode fechar até 26\/12/);
  assert.match(lerComparacao(base({}, { fechadoAte: "2026-12-26" })).texto, /fechada até 26\/12/);
  assert.match(lerComparacao(base(null)).texto, /Informar saldo/);
});

test("a sugestão diz de onde a conta vem", () => {
  assert.match(motivoDaSugestao({ credito: 0, empresa: "CCH", sugestaoDe: "empresa" }), /CCH paga por esta conta/);
  assert.match(motivoDaSugestao({ credito: 5, empresa: "CCH", sugestaoDe: "empresa" }), /CCH recebe nesta conta/);
  assert.match(motivoDaSugestao({ credito: 0, empresa: "CCH", sugestaoDe: "grupo" }), /padrão de pagamentos do grupo/);
  assert.match(motivoDaSugestao({ credito: 5, empresa: null, sugestaoDe: "lancamento" }), /próprio lançamento/);
});

test("a soma bate, mas a corrente e a aplicação não: pede para informar de novo", () => {
  const partes = { corrente: { sistema: -100, banco: 0 }, aplicacao: { sistema: 200, banco: 100 } };
  const l = lerComparacao(base({ partes }));
  assert.equal(l.tom, "alerta");
  assert.match(l.texto, /informe os dois saldos de novo/);
});
