import test from "node:test";
import assert from "node:assert/strict";
import {
  gruposDaVista,
  linhasQueMudaram,
  posicaoNaPlanilhaInteira,
  type MudancaNaLinha,
} from "./visoes-da-errata";

const l = (id: string, grupo_id: string, valor = 100, cancelada_em: string | null = null) => ({
  id,
  grupo_id,
  valor,
  cancelada_em,
});

test("uma marca por linha: valor antes de nome, nome antes de lugar", () => {
  const salvos = [l("a", "g1"), l("b", "g1"), l("c", "g1"), l("d", "g1"), l("e", "g1", 0, "antes")];
  const itens = [l("a", "g2"), l("b", "g2"), l("c", "g2"), l("d", "g1"), l("e", "g1", 0, "antes"), l("nova:1", "g1")];
  const m = linhasQueMudaram(
    [
      { chave: "a", acao: "alterada" },
      { chave: "nova:1", acao: "nova" },
    ],
    itens,
    salvos,
    (id) => id === "a" || id === "b",
  );
  assert.deepEqual([...m].sort(), [["a", "alterada"], ["b", "renomeada"], ["c", "movida"], ["nova:1", "nova"]]);
});

const grupos = [
  { id: "g1", itens: [l("a", "g1"), l("b", "g1", 0, "agora")] },
  { id: "g2", itens: [l("c", "g2", 0, "agora")] },
  { id: "vazio", itens: [] },
  { id: "novo", itens: [] },
  { id: "sai", itens: [] },
];
const opcoes = {
  mudaram: new Map<string, MudancaNaLinha>([["b", "cancelada"], ["c", "cancelada"]]),
  salvos: [l("a", "g1"), l("b", "g1", 70), l("c", "g2", 30)],
  gruposNovos: new Set(["novo"]),
  gruposQueSaem: ["sai"],
  comCanceladas: false,
};
const resumo = (gs: typeof grupos) => gs.map((g) => [g.id, g.itens.map((i) => `${i.id}:${i.valor}`).join(",")]);

test("planilha final: sem as canceladas, com os agrupamentos vazios que ficam", () => {
  assert.deepEqual(resumo(gruposDaVista(grupos, "final", opcoes)), [["g1", "a:100"], ["vazio", ""], ["novo", ""]]);
});

test("planilha final com 'Linhas canceladas' ligado", () => {
  const r = gruposDaVista(grupos, "final", { ...opcoes, comCanceladas: true });
  assert.deepEqual(resumo(r).slice(0, 2), [["g1", "a:100,b:0"], ["g2", "c:0"]]);
});

test("só o que mudou: a cancelada com o valor de antes, e só o agrupamento novo vazio", () => {
  const r = gruposDaVista(grupos, "mudou", opcoes);
  assert.deepEqual(resumo(r), [["g1", "b:70"], ["g2", "c:30"], ["novo", ""]]);
  assert.equal(r[0].itens[0].cancelada_em, "agora");
});

test("arrasto: a posição do recorte vira a da planilha inteira", () => {
  const inteira = [{ id: "g", itens: ["a", "x", "b", "y", "c"].map((id) => ({ id })) }];
  const recorte = [{ id: "g", itens: ["a", "b", "c"].map((id) => ({ id })) }];
  const pos = (chave: string, k: number) => posicaoNaPlanilhaInteira(chave, "g", k, inteira, recorte);
  assert.equal(pos("c", 1), 2); // antes de b: depois da x, que está escondida
  assert.equal(pos("c", 0), 0);
  assert.equal(pos("a", 2), 4); // depois da última à vista
  assert.equal(pos("de-fora", 3), 5);
  assert.equal(posicaoNaPlanilhaInteira("a", "outro", 0, inteira, recorte), 0);
});
