import { test } from "node:test";
import assert from "node:assert/strict";
import { acimaDe, lideresAtivos, montarArvore, podar, type NoOrg, type PessoaOrg } from "./organograma";

const pessoa = (id: string, lideres: string[] = [], area: string | null = null): PessoaOrg => ({
  id, nome: `COLABORADOR ${id} EXEMPLO`, funcao: "Função", area, empresa: null, regional: null, fotoUrl: null, nivel: null, lideres,
});
const ids = (nos: NoOrg[]): string[] => nos.flatMap((n) => [n.pessoa.id, ...ids(n.filhos)]);

test("monta os níveis e põe a maior equipe primeiro", () => {
  const { raizes, soltos } = montarArvore([
    pessoa("1"), pessoa("2", ["1"]), pessoa("3", ["1"]), pessoa("4", ["3"]), pessoa("5"),
  ]);
  assert.deepEqual(ids(raizes), ["1", "3", "4", "2"]);
  assert.equal(raizes[0].total, 3);
  assert.deepEqual(ids(soltos), ["5"]);
});

test("quem tem dois líderes aparece uma vez, com o principal", () => {
  const { raizes } = montarArvore([pessoa("1"), pessoa("2"), pessoa("3", ["2", "1"]), pessoa("4", ["1"])]);
  assert.deepEqual(ids(raizes).filter((i) => i === "3"), ["3"]);
  assert.deepEqual(ids(raizes.filter((r) => r.pessoa.id === "2")), ["2", "3"]);
});

test("quem só é segundo líder fica na árvore, não entre os soltos", () => {
  const { raizes, soltos } = montarArvore([pessoa("1"), pessoa("2"), pessoa("3", ["1", "2"])]);
  assert.deepEqual(raizes.map((r) => r.pessoa.id), ["1", "2"]);
  assert.equal(soltos.length, 0);
});

test("círculo de liderança não trava nem some com ninguém", () => {
  const { raizes, soltos } = montarArvore([pessoa("1", ["2"]), pessoa("2", ["1"]), pessoa("3", ["2"])]);
  assert.deepEqual([...ids(raizes), ...ids(soltos)].sort(), ["1", "2", "3"]);
});

test("líder sem cadastro ativo fica de fora, e o outro assume", () => {
  const ativos = new Map([["login-a", "a"], ["login-b", "b"]]);
  assert.deepEqual(lideresAtivos("login-x", ["login-x", "login-b"], ativos), ["b"]);
  assert.deepEqual(lideresAtivos("login-a", ["login-b", "login-a"], ativos), ["a", "b"]);
  assert.deepEqual(lideresAtivos(null, [], ativos), []);
});

test("podar guarda a cadeia de líderes de quem atende", () => {
  const { raizes } = montarArvore([pessoa("1"), pessoa("2", ["1"]), pessoa("3", ["2"], "X"), pessoa("4", ["1"])]);
  assert.deepEqual(ids(podar(raizes, (p) => p.area === "X")), ["1", "2", "3"]);
});

test("acimaDe sobe até o topo e para no círculo", () => {
  const mapa = (ps: PessoaOrg[]) => new Map(ps.map((p) => [p.id, p]));
  assert.deepEqual([...acimaDe("3", mapa([pessoa("1"), pessoa("2", ["1"]), pessoa("3", ["2"])]))], ["2", "1"]);
  assert.deepEqual([...acimaDe("1", mapa([pessoa("1", ["2"]), pessoa("2", ["1"])]))], ["2", "1"]);
});
