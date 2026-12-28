import { test } from "node:test";
import assert from "node:assert/strict";
import {
  escolhaDoLink,
  linkDaEscolha,
  nomeDaErrata,
  nomeDosSaves,
  numerosDaRevisao,
  pedidosDaFila,
  revisaoSemOsSaves,
  savesDaRevisao,
  sobreOJobDeHoje,
  voltamComAErrata,
} from "../../app/(app)/financeiro/abertura-de-job/liberacao-unica";
import type { ErrataDaRevisao, RevisaoDeErrata } from "../../app/(app)/financeiro/abertura-de-job/dados";
import type { SavesDaAbertura } from "../../app/(app)/financeiro/abertura-de-job/saves-da-abertura";

const errata = (errataId: string, o: Partial<ErrataDaRevisao> = {}): ErrataDaRevisao => ({
  errataId,
  descricao: errataId,
  autorNome: null,
  em: "2026-12-20T12:00:00+00:00",
  faturamentoAntes: 100,
  faturamentoDepois: 200,
  valorJobAntes: 100,
  valorJobDepois: 200,
  linhasAlteradas: 1,
  linhasNovas: 0,
  linhasRemovidas: 0,
  linhasCanceladas: 0,
  deSave: false,
  comImportacao: false,
  pedidoQueNaoVale: null,
  organizacao: [],
  soOrganizacao: false,
  parametros: [],
  ...o,
});
const revisao = (erratas: ErrataDaRevisao[]): RevisaoDeErrata => ({
  erratas,
  soDeSave: false,
  faturamentoAntes: 100,
  faturamentoDepois: 300,
  valorJobAntes: 100,
  valorJobDepois: 300,
  linhasAlteradas: 9,
  linhasNovas: 0,
  linhasRemovidas: 0,
  linhasCanceladas: 0,
  organizacao: [],
  soOrganizacao: false,
  parametros: [],
  devolucoes: [],
  devolucaoPendente: null,
  podeDevolver: true,
});

test("o link: sem parâmetro são todos; desmarcar deixa o tipo de fora", () => {
  assert.equal(linkDaEscolha(["gera"], ["gera"]), null);
  assert.equal(linkDaEscolha(["gera"], []), "nao");
  assert.equal(linkDaEscolha(["gera", "consome"], ["consome", "gera"]), null);
  assert.equal(linkDaEscolha(["gera", "consome"], ["consome"]), "consome");
  assert.equal(escolhaDoLink("gera"), "gera");
  assert.equal(escolhaDoLink("7f0c"), null);
  assert.equal(escolhaDoLink(undefined), null);
});

test("os nomes seguem o tipo e a quantidade", () => {
  assert.equal(nomeDosSaves([{ tipo: "gera" }]).comArtigo, "o save");
  assert.equal(nomeDosSaves([{ tipo: "consome" }, { tipo: "consome" }]).comArtigo, "os consumos");
  assert.equal(nomeDosSaves([{ tipo: "gera" }, { tipo: "consome" }]).nome, "saves");
  // A errata do save não conta como mais uma errata.
  assert.equal(nomeDaErrata(revisao([errata("a"), errata("s", { deSave: true })])).nome, "errata");
  assert.equal(nomeDaErrata(revisao([errata("a"), errata("b")])).nome, "erratas");
});

test("a errata do save que ainda vale sai da lista; a do recusado fica", () => {
  const r = revisaoSemOsSaves(
    revisao([
      errata("a"),
      errata("s", { deSave: true, faturamentoDepois: 300 }),
      errata("x", { deSave: true, pedidoQueNaoVale: "recusado", faturamentoDepois: 200 }),
    ]),
  );
  assert.deepEqual(r.erratas.map((e) => e.errataId), ["a", "x"]);
  assert.equal(r.faturamentoDepois, 200);
  assert.equal(r.linhasAlteradas, 2);
  assert.equal(r.podeDevolver, true);
});

test("o envio em lote vira um pedido por linha, e só os do job aberto voltam", () => {
  const p = pedidosDaFila([
    { id: "p1", tipo: "gera", momento: "job_aberto", lote: { linhas: [{ pedidoId: "p1" }, { pedidoId: "p2" }] } },
    { id: "p3", tipo: "consome", momento: "abertura", lote: null },
  ]);
  assert.deepEqual(p.map((x) => x.pedidoId), ["p1", "p2", "p3"]);
  assert.deepEqual(voltamComAErrata(p).map((x) => x.pedidoId), ["p1", "p2"]);
});

test("o bloco da revisão: só o que aguarda, com o saldo de hoje", () => {
  const linha = (id: string, o: object) => ({
    id, tipo: "gera", grupo: null, item: id, tipoCusto: null, valor: 10, origens: [],
    faturamentoDaLinha: null, situacao: null, aguardando: null, ...o,
  });
  const origem = (valor: number) => [{ jobId: "o1", codigo: "O-1", nome: "", valor, avulso: false }];
  const b = savesDaRevisao({
    linhas: [
      linha("velha", { situacao: "aprovado", origens: origem(30) }),
      linha("nova", { aguardando: { pedidoId: "p", momento: "job_aberto" }, origens: origem(20) }),
    ],
    clienteNome: "CLIENTE EXEMPLO",
    saldoDoClienteAntes: 100,
    saldoDasOrigens: { o1: 80 },
    modoInteiro: null,
    aprovados: null,
    credito: { consumido: 0, reservado: 0, livre: 40 },
    consumidores: [],
  } as unknown as SavesDaAbertura);
  assert.deepEqual(b.linhas.map((l) => l.id), ["nova"]);
  assert.equal(b.saldoDoClienteAntes, 140);
  assert.equal(b.saldoDasOrigens.o1, 50);
});

test("os números da revisão: o save não encadeia, os efeitos se somam", () => {
  const e = (id: string, fat: [number, number], valor: [number, number], o: Partial<ErrataDaRevisao> = {}) =>
    errata(id, { faturamentoAntes: fat[0], faturamentoDepois: fat[1], valorJobAntes: valor[0], valorJobDepois: valor[1], ...o });
  // Uma errata e dois saves, cada um a partir dos números da errata.
  const doisSaves = [
    e("valores", [3000, 3479.56], [3000, 3479.56]),
    e("gera", [3479.56, 3479.56], [3479.56, 2644.46], { deSave: true }),
    e("consome", [3479.56, 2783.65], [3479.56, 3479.56], { deSave: true }),
  ];
  assert.deepEqual(numerosDaRevisao(doisSaves), {
    faturamentoAntes: 3000,
    faturamentoDepois: 2783.65,
    valorJobAntes: 3000,
    valorJobDepois: 2644.46,
  });
  // O save cancelado não conta, mesmo sendo o último.
  const cancelado = [doisSaves[0], { ...doisSaves[1], pedidoQueNaoVale: "cancelado" as const }];
  assert.equal(numerosDaRevisao(cancelado).valorJobDepois, 3479.56);
  // Errata depois do save: parte dos números sem ele.
  const depoisDoSave = [doisSaves[1], e("outra", [3479.56, 3579.56], [3479.56, 3579.56])];
  assert.equal(numerosDaRevisao(depoisDoSave).valorJobDepois, 2744.46);
  // Só erratas: a última manda.
  assert.equal(numerosDaRevisao([doisSaves[0], e("b", [3500, 3600], [3500, 3600])]).valorJobDepois, 3600);
  assert.equal(numerosDaRevisao([]).valorJobAntes, null);
});

test("o save que aguarda mostra o número do job de hoje, com o próprio efeito", () => {
  assert.deepEqual(sobreOJobDeHoje(181667.7, 178188.14, 181946.07), { antes: 181946.07, depois: 178466.51 });
  assert.deepEqual(sobreOJobDeHoje(100, 80, 100), { antes: 100, depois: 80 });
  assert.deepEqual(sobreOJobDeHoje(null, null, 100), { antes: null, depois: null });
});
