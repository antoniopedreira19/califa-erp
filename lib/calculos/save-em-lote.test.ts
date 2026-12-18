import { test } from "node:test";
import assert from "node:assert/strict";
import {
  distribuirConsumo,
  faixaDaSelecao,
  itensComMudancas,
  lerValorEmReais,
  motivoForaDoLote,
  separarDoLote,
  sugestaoParaOSaldo,
  type LinhaDoLote,
} from "./save-em-lote";

// Decisão 325: a seleção de linhas no save (orçamento e job aberto).

const linha = (o: Partial<LinhaDoLote> = {}): LinhaDoLote => ({
  id: "l1",
  grupoId: "g1",
  grupoNome: "Cenografia",
  nome: "Estrutura",
  orcado: 1000,
  emSave: false,
  origens: [],
  situacaoGera: "sem_save",
  situacaoConsumo: "sem_save",
  cancelada: false,
  travaGera: null,
  travaConsumo: null,
  destinos: [],
  ...o,
});
const origem = (codigo: string, valor: number) => ({ id: codigo, codigo, valor, avulso: false });

test("gerar: linha comum entra; as que já têm save ou consumo ficam de fora", () => {
  assert.equal(motivoForaDoLote(linha(), "gera", "job"), null);
  assert.equal(motivoForaDoLote(linha({ emSave: true, situacaoGera: "aprovado" }), "gera", "job"), "já gera save");
  assert.match(
    motivoForaDoLote(linha({ origens: [origem("TES-1006/26", 500)], situacaoConsumo: "aprovado" }), "gera", "job")!,
    /TES-1006\/26: desfaça o consumo antes/,
  );
});

test("gerar: a trava que a tela manda (PP, BV) deixa a linha de fora", () => {
  const l = linha({ travaGera: "tem PP (PP-00095): o save só é gerado depois de cancelar" });
  assert.match(motivoForaDoLote(l, "gera", "job")!, /PP-00095/);
  const bv = linha({ travaGera: "tem BV: linha em save não aceita BV" });
  assert.match(motivoForaDoLote(bv, "gera", "orcamento")!, /BV/);
  // A trava de gerar não impede consumir.
  assert.equal(motivoForaDoLote(bv, "consome", "orcamento"), null);
});

test("gerar e consumir: cancelada, aguardando e recusada ficam de fora", () => {
  assert.match(motivoForaDoLote(linha({ cancelada: true }), "gera", "job")!, /cancelada/);
  assert.match(motivoForaDoLote(linha({ situacaoGera: "aguardando", emSave: true }), "consome", "job")!, /aguardando/);
  assert.match(motivoForaDoLote(linha({ situacaoConsumo: "recusado" }), "gera", "job")!, /recusado/);
  assert.match(motivoForaDoLote(linha({ orcado: 0 }), "consome", "job")!, /valor orçado/);
});

test("consumir: gera save fica de fora; porta do consumo fechada só no job", () => {
  assert.match(motivoForaDoLote(linha({ emSave: true }), "consome", "orcamento")!, /retire o save/);
  const l = linha({ travaConsumo: "o job já foi enviado para faturamento" });
  assert.match(motivoForaDoLote(l, "consome", "job")!, /faturamento/);
  assert.equal(motivoForaDoLote(linha(), "consome", "orcamento"), null);
});

test("retirar: só entra quem tem save, pedido ou recusa; crédito usado não sai", () => {
  assert.equal(motivoForaDoLote(linha(), "retira", "job"), "não tem save");
  assert.equal(motivoForaDoLote(linha({ emSave: true, situacaoGera: "aprovado" }), "retira", "job"), null);
  assert.equal(motivoForaDoLote(linha({ situacaoGera: "recusado" }), "retira", "job"), null);
  assert.equal(motivoForaDoLote(linha({ emSave: true, situacaoGera: "aguardando" }), "retira", "job"), null);
  assert.match(
    motivoForaDoLote(linha({ emSave: true, situacaoGera: "aprovado", destinos: ["TES-1004/26"] }), "retira", "job")!,
    /TES-1004\/26/,
  );
});

test("separarDoLote mantém a ordem e o motivo", () => {
  const r = separarDoLote(
    [linha({ id: "a" }), linha({ id: "b", emSave: true }), linha({ id: "c" })],
    "gera",
    "orcamento",
  );
  assert.deepEqual(r.entram.map((l) => l.id), ["a", "c"]);
  assert.deepEqual(r.fora.map((f) => [f.linha.id, f.motivo]), [["b", "já gera save"]]);
});

test("distribuir: as linhas são pagas na ordem, e uma linha pode dividir entre dois saldos", () => {
  const d = distribuirConsumo(
    [
      { id: "a", orcado: 8000 },
      { id: "b", orcado: 12000 },
      { id: "c", orcado: 15000 },
    ],
    [
      { id: "s1", codigo: "TES-1015/26", avulso: false, valor: 10000 },
      { id: "s2", codigo: "TES-1006/26", avulso: false, valor: 21500 },
      { id: "s3", codigo: "Bonificação", avulso: true, valor: 3500 },
    ],
  );
  assert.deepEqual(d.porLinha.a.map((o) => [o.id, o.valor]), [["s1", 8000]]);
  assert.deepEqual(d.porLinha.b.map((o) => [o.id, o.valor]), [["s1", 2000], ["s2", 10000]]);
  assert.deepEqual(d.porLinha.c.map((o) => [o.id, o.valor]), [["s2", 11500], ["s3", 3500]]);
  assert.equal(d.falta, 0);
  assert.equal(d.sobra, 0);
  assert.deepEqual(d.usado, { s1: 10000, s2: 21500, s3: 3500 });
});

test("distribuir: falta e sobra fecham no centavo", () => {
  const falta = distribuirConsumo([{ id: "a", orcado: 100.1 }], [{ id: "s", codigo: "X", avulso: false, valor: 100 }]);
  assert.equal(falta.falta, 0.1);
  assert.equal(falta.sobra, 0);
  const sobra = distribuirConsumo([{ id: "a", orcado: 0.3 }], [{ id: "s", codigo: "X", avulso: false, valor: 0.5 }]);
  assert.equal(sobra.falta, 0);
  assert.equal(sobra.sobra, 0.2);
  assert.deepEqual(sobra.porLinha.a, [{ id: "s", codigo: "X", avulso: false, valor: 0.3 }]);
});

test("distribuir: sem saldo escolhido, tudo falta e nenhuma linha tem origem", () => {
  const d = distribuirConsumo([{ id: "a", orcado: 50 }], []);
  assert.deepEqual(d.porLinha.a, []);
  assert.equal(d.falta, 50);
});

test("sugestão do saldo: o que falta, limitado ao livre", () => {
  assert.equal(sugestaoParaOSaldo(35000, 0, 12000), 12000);
  assert.equal(sugestaoParaOSaldo(35000, 33500, 10000), 1500);
  assert.equal(sugestaoParaOSaldo(1000, 1000, 500), 0);
  assert.equal(sugestaoParaOSaldo(1000, 0, -5), 0);
});

test("ler valor em reais nos formatos que se digitam", () => {
  assert.equal(lerValorEmReais("10.000,00"), 10000);
  assert.equal(lerValorEmReais("3500"), 3500);
  assert.equal(lerValorEmReais("1234,5"), 1234.5);
  assert.equal(lerValorEmReais("R$ 2.000"), 2000);
  assert.equal(lerValorEmReais("10.5"), 10.5);
  assert.equal(lerValorEmReais(""), 0);
  assert.equal(lerValorEmReais("abc"), 0);
  assert.equal(lerValorEmReais("-50"), 0);
});

test("Shift + clique marca da âncora até a clicada, nos dois sentidos", () => {
  const ordem = ["a", "b", "c", "d"];
  assert.deepEqual(faixaDaSelecao(ordem, "b", "d"), ["b", "c", "d"]);
  assert.deepEqual(faixaDaSelecao(ordem, "d", "a"), ["a", "b", "c", "d"]);
  assert.deepEqual(faixaDaSelecao(ordem, null, "c"), ["c"]);
  assert.deepEqual(faixaDaSelecao(ordem, "x", "c"), ["c"]);
});

test("save parcial divide a linha na conta: o resto fica, a cópia leva o crédito", () => {
  const itens = [
    { id: "a", total_orcado: 18000, em_save: false, save_consumido: 0 },
    { id: "b", total_orcado: 6000, em_save: false, save_consumido: 0 },
  ];
  const r = itensComMudancas(itens, { a: { emSave: true, consumido: 0, gerado: 10000 } });
  assert.equal(r.length, 3);
  assert.deepEqual(r[0], { id: "a", total_orcado: 8000, em_save: false, save_consumido: 0 });
  assert.deepEqual(r[1], { id: "a:em-save", total_orcado: 10000, em_save: true, save_consumido: 0 });
  assert.deepEqual(r[2], itens[1]);
});

test("save parcial com o valor inteiro (ou sem valor) não divide", () => {
  const itens = [{ id: "a", total_orcado: 3220, em_save: false, save_consumido: 0 }];
  for (const gerado of [undefined, 3220, 3220.004]) {
    const r = itensComMudancas(itens, { a: { emSave: true, consumido: 0, gerado } });
    assert.equal(r.length, 1);
    assert.equal(r[0].em_save, true);
    assert.equal(r[0].total_orcado, 3220);
  }
});

test("save parcial fecha no centavo", () => {
  const r = itensComMudancas([{ id: "a", total_orcado: 0.3, em_save: false, save_consumido: 0 }], {
    a: { emSave: true, consumido: 0, gerado: 0.1 },
  });
  assert.equal(r[0].total_orcado, 0.2);
  assert.equal(r[1].total_orcado, 0.1);
});
