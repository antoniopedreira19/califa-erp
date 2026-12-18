import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularValorBonus } from './calc';

test('multiplicador preenchido: valor = salario * multiplicador', () => {
  const r = calcularValorBonus({ salario: 5000, multiplicador: 0.5, valorManual: null });
  assert.equal(r.valor, 2500);
  assert.equal(r.origem, 'multiplicador');
});

test('multiplicador 1,5 em salario 12000: 18000', () => {
  const r = calcularValorBonus({ salario: 12000, multiplicador: 1.5, valorManual: null });
  assert.equal(r.valor, 18000);
});

test('sem multiplicador: usa valor manual', () => {
  const r = calcularValorBonus({ salario: 5000, multiplicador: null, valorManual: 1234.56 });
  assert.equal(r.valor, 1234.56);
  assert.equal(r.origem, 'manual');
});

test('round de 2 casas: 3333.333 vira 3333.33', () => {
  const r = calcularValorBonus({ salario: 6666.666, multiplicador: 0.5, valorManual: null });
  assert.equal(r.valor, 3333.33);
});

test('ambos vazios: lança erro', () => {
  assert.throws(() => calcularValorBonus({ salario: 5000, multiplicador: null, valorManual: null }));
});

test('multiplicador = 0: trata como ausente, usa valorManual se existir', () => {
  const r = calcularValorBonus({ salario: 5000, multiplicador: 0, valorManual: 100 });
  assert.equal(r.valor, 100);
  assert.equal(r.origem, 'manual');
});
