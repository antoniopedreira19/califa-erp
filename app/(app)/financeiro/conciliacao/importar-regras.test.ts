import assert from "node:assert/strict";
import { test } from "node:test";
import { COLUNAS, TD, TETO_DA_PLANILHA, casar, faltaNaLinha, lerPlanilha, type Achado, type LinhaDaPlanilha, type ListasDaPlanilha } from "./importar-regras";

const LISTAS: ListasDaPlanilha = {
  centros: [
    { rotulo: "Custo Fixo › Tarifa bancária", tipoId: "t4", subtipoId: "s12", natureza: "saida" },
    { rotulo: "Receita › Geral (provisório)", tipoId: "t1", subtipoId: "s999", natureza: "entrada" },
  ],
  empresas: [
    { id: "e1", nome: "CCH", comTd: true, regionais: [{ id: "r1", nome: "Doca" }] },
    { id: "e2", nome: "Hitlab", comTd: false, regionais: [{ id: "r2", nome: "Hitlab" }] },
  ],
  contas: [
    { id: "c1", nome: "Conta Um", mesmoCnpj: true },
    { id: "c2", nome: "Conta Dois", mesmoCnpj: false },
  ],
};
const LIMITES = { hoje: "2026-12-30", desde: "2026-11-03", motivoDoDesde: "Antes do saldo inicial" };
const TOPO = COLUNAS.map((c) => c.nome);
const ler = (...linhas: unknown[][]) => {
  const r = lerPlanilha([TOPO, ...linhas], LISTAS, LIMITES);
  assert.ok(r.ok);
  return r.linhas;
};
const BOA: unknown[] = ["10/12/2026", "Tarifa", -12.5, "custo fixo › tarifa bancaria", "cch", "td", null, "pix", " Fulano "];

test("lê a linha completa, sem depender de acento nem de maiúscula", () => {
  const [l] = ler(BOA);
  assert.deepEqual(l, {
    n: 2, data: "2026-12-10", descricao: "Tarifa", valor: -12.5, erros: [], centro: "Custo Fixo › Tarifa bancária",
    empresa: "CCH", regional: TD, conta: "", forma: "PIX", parte: "Fulano",
  });
  assert.deepEqual(faltaNaLinha(l, LISTAS, null), []);
});

test("datas e valores nos formatos do Excel", () => {
  const ls = ler(
    [new Date("2026-12-01T00:00:00Z"), "aaa", "1.234,56"],
    [{ formula: "A1", result: new Date("2026-12-02T00:00:00Z") }, { richText: [{ text: "b" }, { text: "bb" }] }, { formula: "1", result: -3 }],
    ["2/12/26", "ccc", "R$ −5,00"],
  );
  assert.deepEqual(ls.map((l) => [l.data, l.descricao, l.valor, l.erros.length]), [
    ["2026-12-01", "aaa", 1234.56, 0], ["2026-12-02", "bbb", -3, 0], ["2026-12-02", "ccc", -5, 0],
  ]);
});

test("o que não se lê volta com o motivo, e a linha vazia é pulada", () => {
  const ls = ler(["31/02/2026", "aaa", -1], [], ["31/12/2026", "aaa", -1], ["01/11/2026", "aaa", -1], ["10/12/2026", "", "1.234"], ["10/12/2026", "aaa", -1, null, null, null, "Conta Zero"]);
  assert.deepEqual(ls.map((l) => l.n), [2, 4, 5, 6, 7]);
  assert.match(ls[0].erros[0], /31\/02\/2026/);
  assert.equal(ls[1].erros[0], "Data no futuro");
  assert.equal(ls[2].erros[0], "Antes do saldo inicial");
  assert.equal(ls[3].erros.length, 2);
  assert.match(ls[4].erros[0], /Conta Zero/);
});

test("arquivo sem as colunas ou sem linhas é recusado", () => {
  assert.equal(lerPlanilha([["a", "b"]], LISTAS, LIMITES).ok, false);
  assert.equal(lerPlanilha([["Data", "Valor"], ["10/12/2026", 1]], LISTAS, LIMITES).ok, false);
  assert.equal(lerPlanilha([[...TOPO]], LISTAS, LIMITES).ok, false);
  assert.equal(lerPlanilha([[...TOPO], ...Array.from({ length: TETO_DA_PLANILHA + 1 }, () => BOA)], LISTAS, LIMITES).ok, false);
});

test("o que falta em cada tipo de linha", () => {
  const com = (p: Partial<LinhaDaPlanilha>) => ({ ...ler(BOA)[0], ...p });
  const falta = (p: Partial<LinhaDaPlanilha>, a: Extract<Achado, { tipo: "titulo" }> | null = null) => faltaNaLinha(com(p), LISTAS, a)[0] ?? null;
  assert.equal(falta({ centro: "", empresa: "", regional: "" }), "Falta centro de custo, empresa e regional");
  assert.match(falta({ centro: "Receita › Geral (provisório)" })!, /de entrada/);
  assert.equal(falta({ valor: 10 }), null, "a devolução entra no centro do custo");
  assert.match(falta({ empresa: "Hitlab" })!, /tabela de rateio/);
  assert.match(falta({ regional: "Hitlab" })!, /não é da CCH/);
  assert.equal(falta({ conta: "Conta Um", centro: "", empresa: "" }), null);
  assert.match(falta({ conta: "Conta Dois" })!, /mútuo/);
  const titulo = { tipo: "titulo", chave: "pp:1", descricao: "", data: "2026-12-10", centro: "", bloqueio: null } as const;
  assert.equal(falta({ centro: "", empresa: "", regional: "" }, titulo), "Falta centro de custo");
  assert.equal(falta({ centro: "", empresa: "" }, { ...titulo, centro: "Custo Fixo › Tarifa bancária" }), null);
  assert.equal(falta({}, { ...titulo, bloqueio: "Pela tela" }), "Pela tela");
});

test("casa o lançado antes do título, a data exata antes da próxima, e um por linha", () => {
  const l = (n: number, data: string, valor: number) => ({ n, data, valor });
  const m = (chave: string, data: string, valor: number, realizado = true) => ({ chave, data, valor, realizado });
  const r = casar(
    [l(2, "2026-12-10", -12), l(3, "2026-12-12", -12), l(4, "2026-12-12", -12), l(5, "2026-12-20", 100), l(6, "2026-12-20", -100)],
    [m("a", "2026-12-12", -12), m("b", "2026-12-08", 100, false), m("c", "2026-12-01", -12, false)],
  );
  assert.equal(r.get(3)?.chave, "a", "a de mesma data fica com a linha 3");
  assert.equal(r.get(2)?.chave, "c");
  assert.equal(r.has(4), false, "a segunda igual fica para criar");
  assert.equal(r.get(5)?.chave, "b");
  assert.equal(r.has(6), false, "entrada não casa com saída");
});
