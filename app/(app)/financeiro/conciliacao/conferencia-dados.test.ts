import { test } from "node:test";
import assert from "node:assert/strict";
import { motivoParaNaoFechar, type ConferenciaDaConta } from "./conferencia-dados";

const base: ConferenciaDaConta = {
  hoje: "2026-12-23",
  aplicacao: null,
  fechadoAte: null,
  aConciliarHoje: { n: 0, soma: 0 },
  fechavel: null,
  ultimo: {
    data: "2026-12-22",
    valor: 1000,
    sistema: 1000,
    diferenca: 0,
    aConciliar: { n: 0, soma: 0 },
    comprovantePath: "t/saldos-informados/c/x.png",
    comprovanteNome: "x.png",
    informadoEm: "2026-12-23T10:00:00Z",
    informadoPor: "Admin",
    partes: null,
  },
};

test("com um dia que fecha, nada impede", () => {
  assert.equal(motivoParaNaoFechar({ ...base, fechavel: { data: "2026-12-22", valor: 1000 } }), null);
});

test("sem saldo informado, pede o saldo", () => {
  assert.match(motivoParaNaoFechar({ ...base, ultimo: null }) ?? "", /Informe o saldo/);
});

test("lançamento a conciliar impede, no singular e no plural", () => {
  const um = { ...base, ultimo: { ...base.ultimo!, aConciliar: { n: 1, soma: -10 } } };
  const tres = { ...base, ultimo: { ...base.ultimo!, aConciliar: { n: 3, soma: -10 } } };
  assert.match(motivoParaNaoFechar(um) ?? "", /^1 lançamento a conciliar/);
  assert.match(motivoParaNaoFechar(tres) ?? "", /^3 lançamentos a conciliar/);
});

test("diferença de um centavo impede", () => {
  assert.match(motivoParaNaoFechar({ ...base, ultimo: { ...base.ultimo!, diferenca: -0.01 } }) ?? "", /não bate/);
});

test("saldo de um dia já fechado pede um dia depois", () => {
  assert.match(motivoParaNaoFechar({ ...base, fechadoAte: "2026-12-22" }) ?? "", /já está fechada/);
});
