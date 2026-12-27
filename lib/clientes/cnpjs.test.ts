// npm run test:cnpjs-do-cliente
import assert from "node:assert/strict";
import test from "node:test";
import { cnpjDigitado, cnpjsDoCliente, cnpjsParaANota, oQueTemODono, podeTrazer, rotuloDoCnpj } from "./cnpjs";
import { cnpjsSchema } from "../validations/clientes";

const PRINCIPAL = "11222333000181";
const FILIAL = "11222333000262";
const OUTRA = "11222333000343";
const cliente = { nome: "Cliente Exemplo", cnpj: PRINCIPAL };
const filial = { cnpj: FILIAL, nome: "Filial", ativo: true };

test("o principal vem primeiro, e não se repete quando também está na lista", () => {
  assert.deepEqual(cnpjsDoCliente(cliente, [filial]).map((c) => [c.nome, c.principal]), [["Cliente Exemplo", true], ["Filial", false]]);
  assert.equal(cnpjsDoCliente(cliente, [{ ...filial, cnpj: PRINCIPAL }]).length, 1);
  assert.equal(cnpjsDoCliente({ ...cliente, cnpj: "11.222.333/0001-81" }, [])[0].cnpj, PRINCIPAL);
});

test("cliente de um CNPJ só não tem o que escolher na nota", () => {
  assert.deepEqual(cnpjsParaANota(cnpjsDoCliente(cliente, []), PRINCIPAL), []);
  assert.deepEqual(cnpjsParaANota(cnpjsDoCliente(cliente, [{ ...filial, ativo: false }]), PRINCIPAL), []);
  assert.deepEqual(cnpjsParaANota([], ""), []);
});

test("cliente sem CNPJ no cadastro escolhe entre os outros", () => {
  assert.equal(cnpjsParaANota(cnpjsDoCliente({ nome: "X", cnpj: null }, [filial]), "").length, 1);
});

test("o inativo só aparece na nota que já nasceu com ele", () => {
  const todos = cnpjsDoCliente(cliente, [{ ...filial, ativo: false }, { cnpj: OUTRA, nome: "Outra", ativo: true }]);
  assert.deepEqual(cnpjsParaANota(todos, PRINCIPAL).map((c) => c.nome), ["Cliente Exemplo", "Outra"]);
  assert.deepEqual(cnpjsParaANota(todos, FILIAL).map(rotuloDoCnpj), ["Cliente Exemplo (principal)", "Filial (inativo)", "Outra"]);
});

test("na busca da lista só vale CNPJ completo e válido", () => {
  assert.equal(cnpjDigitado("11.222.333/0001-81"), PRINCIPAL);
  assert.equal(cnpjDigitado("11222333000344"), null);
  assert.equal(cnpjDigitado("filial"), null);
});

test("o outro cadastro só vem para cá se não tiver nada preso a ele", () => {
  const dono = { id: "a", nome: "Outro", principal: true, jobs: 0, notas: 0, orcamentos: 0 };
  assert.equal(podeTrazer(dono), true);
  for (const extra of [{ jobs: 1 }, { notas: 1 }, { orcamentos: 1 }, { principal: false }]) assert.equal(podeTrazer({ ...dono, ...extra }), false);
  assert.equal(oQueTemODono(dono), "sem jobs nem notas");
  assert.equal(oQueTemODono({ ...dono, jobs: 3, notas: 1, orcamentos: 4 }), "com 3 jobs e 1 nota");
  assert.equal(oQueTemODono({ ...dono, orcamentos: 1 }), "com 1 orçamento");
});

test("a lista que chega do formulário", () => {
  const linha = { cnpj: "", nome: "", ativo: true, excluir: false };
  const ler = (l: unknown[]) => cnpjsSchema.safeParse(l);
  // Linha em branco é descarte, como nas marcas e nos portais.
  assert.deepEqual(ler([linha]).data, []);
  const ok = ler([{ ...linha, cnpj: "11.222.333/0001-81", nome: " Filial " }]);
  assert.equal(ok.data?.[0].cnpj, PRINCIPAL);
  assert.equal(ok.data?.[0].nome, "Filial");
  const erro = (l: unknown[]) => ler(l).error?.issues[0].message;
  assert.match(erro([{ ...linha, cnpj: "11", nome: "Filial" }]) ?? "", /14 números/);
  assert.match(erro([{ ...linha, cnpj: "11222333000344", nome: "Filial" }]) ?? "", /inválido/);
  assert.match(erro([{ ...linha, cnpj: OUTRA }]) ?? "", /nome/);
  assert.match(erro([{ ...linha, cnpj: OUTRA, nome: "A" }, { ...linha, cnpj: OUTRA, nome: "B" }]) ?? "", /repetido/);
  // Quem sai do cadastro não conta como repetido.
  const id = "3f2b1c1e-6d0a-4b6a-9d53-0c8f0a1b2c3d";
  assert.equal(ler([{ ...linha, id, cnpj: OUTRA, nome: "A", excluir: true }, { ...linha, cnpj: OUTRA, nome: "B" }]).success, true);
});
