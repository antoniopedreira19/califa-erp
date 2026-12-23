import { test } from "node:test";
import assert from "node:assert/strict";
import { cabeNoArredondamento, repartirArredondamento, nomeDaDiferenca, pagoDaPP, rotuloCurtoDoPago, textoDoAjusteDaPP, verbaPaga, type PagoDaPPLinha } from "./diferenca-na-baixa";

const linha = (x: Partial<PagoDaPPLinha>): PagoDaPPLinha => ({
  pedido_compra_id: "pp",
  valor: 1000,
  principal: 1000,
  juros: 0,
  desconto: 0,
  arredondamento: 0,
  baixas: 1,
  motivos: [],
  eh_verba: false,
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

test("decisão 308: a verba paga a menos mostra o pago, não um desconto", () => {
  const x = pagoDaPP(linha({ valor: 2000, principal: 1460, desconto: 540, eh_verba: true, motivos: [{ tipo: "desconto", motivo: "Combinado com a produção.", data: "2026-10-30", ajuste: 540 }] }));
  assert.equal(x.ehVerba, true);
  assert.equal(rotuloCurtoDoPago(x, true).texto, "paga R$\u00a01.460,00");
  assert.equal(rotuloCurtoDoPago(x, false).texto, "paga R$\u00a01.460,00");
  assert.equal(textoDoAjusteDaPP(x, true), "verba paga R$\u00a01.460,00");
  assert.equal(nomeDaDiferenca("desconto", true), "Verba paga a menos");
  assert.equal(nomeDaDiferenca("desconto", false), "Desconto do fornecedor");
});

test("decisão 308: a verba da prestação é a PP menos o pago a menos e o arredondamento", () => {
  assert.equal(verbaPaga(2000, null), 2000);
  assert.equal(verbaPaga(2000, pagoDaPP(linha({ valor: 2000, principal: 1460, desconto: 540, eh_verba: true }))), 1460);
  assert.equal(verbaPaga(650, pagoDaPP(linha({ valor: 650, principal: 649.69, arredondamento: 0.31, eh_verba: true }))), 649.69);
  // O arredondamento a mais (negativo) sobe a verba.
  assert.equal(verbaPaga(650, pagoDaPP(linha({ valor: 650, principal: 650.8, arredondamento: -0.8, eh_verba: true }))), 650.8);
});

test("decisão 308: os juros somam no Realizado, mas não na verba da prestação", () => {
  const x = pagoDaPP(linha({ valor: 1000, principal: 1000, juros: 30, eh_verba: true }));
  assert.equal(x.noRealizado, 1030);
  assert.equal(verbaPaga(1000, x), 1000);
});

test("arredondamento em vários títulos: a diferença inteira entra no de maior valor, e no empate, no último", () => {
  // Dois títulos iguais (soma 6.117,94) contra o banco de 6.117,93: R$ 0,01 a menos, no último.
  assert.deepEqual(repartirArredondamento([3058.97, 3058.97], -6117.93), { indice: 1, diferenca: -0.01, aBaixar: [3058.97, 3058.96] });
  // Dois avulsos de 8.625,28 contra 17.250,50: R$ 0,06 a menos.
  assert.deepEqual(repartirArredondamento([8625.28, 8625.28], 17250.5), { indice: 1, diferenca: -0.06, aBaixar: [8625.28, 8625.22] });
  // A mais: todos baixam cheios; o banco soma a diferença na baixa do escolhido.
  assert.deepEqual(repartirArredondamento([100, 250.5, 30], 381.3), { indice: 1, diferenca: 0.8, aBaixar: [100, 250.5, 30] });
  // Um título só: igual ao de sempre.
  assert.deepEqual(repartirArredondamento([800], 799.69), { indice: 0, diferenca: -0.31, aBaixar: [799.69] });
  assert.deepEqual(repartirArredondamento([1800], 1800.8), { indice: 0, diferenca: 0.8, aBaixar: [1800] });
});

test("arredondamento em vários títulos: o limite de R$ 2,00 é do total da linha, e a soma fecha com o banco", () => {
  assert.equal(repartirArredondamento([500, 500], 1002.01), null);
  assert.equal(repartirArredondamento([500, 500], 997.99), null);
  assert.equal(repartirArredondamento([500, 500], 1000), null);
  assert.equal(repartirArredondamento([], 10), null);
  const r = repartirArredondamento([500, 500, 0.1], 998.1);
  assert.equal(r?.indice, 1);
  assert.equal(Math.round(r!.aBaixar.reduce((t, v) => t + v, 0) * 100), 99810);
  // O título não pode sumir no arredondamento.
  assert.equal(repartirArredondamento([1.5], 0), null);
  assert.equal(repartirArredondamento([1.5, 1.5], 1.5), null);
});
