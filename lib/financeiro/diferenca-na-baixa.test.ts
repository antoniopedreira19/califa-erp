import { test } from "node:test";
import assert from "node:assert/strict";
import { cabeNoArredondamento, pagoDaPP, rotuloCurtoDoPago, textoDoAjusteDaPP, type PagoDaPPLinha } from "./diferenca-na-baixa";

const linha = (x: Partial<PagoDaPPLinha>): PagoDaPPLinha => ({
  pedido_compra_id: "pp",
  valor: 1000,
  principal: 1000,
  juros: 0,
  desconto: 0,
  arredondamento: 0,
  baixas: 1,
  motivos: [],
  ...x,
});

test("o arredondamento vai até R$ 2,00, para mais ou para menos, e não é zero", () => {
  assert.equal(cabeNoArredondamento(0.31), true);
  assert.equal(cabeNoArredondamento(-0.8), true);
  assert.equal(cabeNoArredondamento(2), true);
  assert.equal(cabeNoArredondamento(-2), true);
  assert.equal(cabeNoArredondamento(2.01), false);
  assert.equal(cabeNoArredondamento(0), false);
  assert.equal(cabeNoArredondamento(0.004), false);
});

test("desconto: quitado com menos, o Realizado é a PP menos o desconto", () => {
  const x = pagoDaPP(linha({ valor: 8200, principal: 7800, desconto: 400, motivos: [{ tipo: "desconto", motivo: "Atraso na entrega.", data: "2026-10-28", ajuste: 400 }] }));
  assert.equal(x.falta, 0);
  assert.equal(x.pago, 7800);
  assert.equal(x.noRealizado, 7800);
  assert.equal(x.diferente, true);
  assert.deepEqual(rotuloCurtoDoPago(x, true), { texto: `− ${(400).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} desconto`, alerta: false });
});

test("arredondamento a menos e a mais: o Realizado vira o valor pago", () => {
  const menos = pagoDaPP(linha({ valor: 1330.56, principal: 1330.25, arredondamento: 0.31 }));
  assert.equal(menos.falta, 0);
  assert.equal(menos.noRealizado, 1330.25);
  assert.equal(menos.diferente, true);
  const mais = pagoDaPP(linha({ valor: 3628, principal: 3628.8, arredondamento: -0.8 }));
  assert.equal(mais.falta, 0);
  assert.equal(mais.noRealizado, 3628.8);
  // A produção vê só o pago.
  assert.match(textoDoAjusteDaPP(mais, true) ?? "", /^pago /);
  assert.match(textoDoAjusteDaPP(mais, false) ?? "", /\+ .* de arredondamento/);
});

test("juros entram no Realizado (14/12/2026); a produção também vê os juros", () => {
  const x = pagoDaPP(linha({ valor: 1400, principal: 1400, juros: 140.13 }));
  assert.equal(x.pago, 1540.13);
  assert.equal(x.noRealizado, 1540.13);
  assert.match(rotuloCurtoDoPago(x, false).texto, /juros/);
  assert.match(rotuloCurtoDoPago(x, true).texto, /juros/);
  assert.match(textoDoAjusteDaPP(x, true) ?? "", /^\+ .* de juros e multa$/);
  assert.doesNotMatch(textoDoAjusteDaPP(x, false) ?? "", /fora do Realizado/);
});

test("juros e desconto juntos: o Realizado é o que saiu do banco", () => {
  const x = pagoDaPP(linha({ valor: 1000, principal: 900, desconto: 100, juros: 12.5 }));
  assert.equal(x.pago, 912.5);
  assert.equal(x.noRealizado, 912.5);
  assert.match(textoDoAjusteDaPP(x, true) ?? "", /desconto · \+ .* de juros e multa/);
});

test("parcial: só é diferente com motivo; o que falta continua no Realizado", () => {
  const semMotivo = pagoDaPP(linha({ valor: 3000, principal: 2850 }));
  assert.equal(semMotivo.falta, 150);
  assert.equal(semMotivo.diferente, false);
  const comMotivo = pagoDaPP(linha({ valor: 3000, principal: 2850, motivos: [{ tipo: "combinado", motivo: "Em duas vezes.", data: "2026-11-06", ajuste: null }] }));
  assert.equal(comMotivo.diferente, true);
  assert.equal(comMotivo.noRealizado, 3000);
  assert.deepEqual(rotuloCurtoDoPago(comMotivo, false).alerta, true);
});

test("a produção recebe motivos nulos e não vê o porquê", () => {
  const x = pagoDaPP(linha({ valor: 8200, principal: 7800, desconto: 400, motivos: null }));
  assert.equal(x.motivos, null);
  assert.equal(x.diferente, true);
});
