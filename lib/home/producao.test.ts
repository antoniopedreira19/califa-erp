import assert from "node:assert/strict";
import test from "node:test";
import {
  abaDoJob,
  caminhoDasPPs,
  ha,
  jobsNaLista,
  mensagensNovas,
  pendenciasDasPPs,
  pendenciasDosJobs,
  type JobDaPessoa,
  type PPDoJob,
} from "./producao";

const HOJE = "2026-12-17";
const EU = "eu";
const job = (id: string, p: Partial<JobDaPessoa> = {}): JobDaPessoa => ({
  id, codigo: id.toUpperCase(), nome: "Job", cliente: "CLIENTE", status: "aberto", responsavelId: "outro", produtorId: null,
  inicio: "2026-12-01", fim: "2026-12-20", valorTotal: 1000, faturamentoPrevisto: 1000, faturamentoEnviado: false,
  motivoRejeicao: null, devolvidoEm: null, temChaveDePP: false, ...p,
});
const pp = (id: string, jobId: string, p: Partial<PPDoJob> = {}): PPDoJob => ({
  id, codigo: id, jobId, status: "gerada", valor: 100, favorecido: "FORNECEDOR", emitidaPor: "outro", enviadaPor: null,
  responsavelDaVerba: null, criadaEm: "2026-12-10T12:00:00Z", prontaEm: null, prontaPor: null, motivoRejeicao: null,
  rejeitadaEm: null, pagoEm: null, ehVerba: false, tipoVerba: null, prestacao: null, ...p,
});
const mapa = (...js: JobDaPessoa[]) => new Map(js.map((j) => [j.id, j]));
const doPapel = (papel: "gp" | "produtor", jobs: JobDaPessoa[], pps: PPDoJob[]) =>
  pendenciasDasPPs({ pps, jobs: mapa(...jobs), eu: EU, papel, hoje: HOJE }).map((i) => `${i.tipo}:${i.id.split("-").slice(1).join("-")}`);

test("quem só comentou no job não herda as PPs dos outros", () => {
  const pps = [pp("a", "j", { status: "rejeitada" }), pp("b", "j", { status: "rejeitada", emitidaPor: EU })];
  assert.deepEqual(doPapel("produtor", [job("j")], pps), ["pp_rejeitada:b"]);
  assert.deepEqual(doPapel("produtor", [job("j", { produtorId: EU })], pps), ["pp_rejeitada:a", "pp_rejeitada:b"]);
});

test("a PP gerada é de quem emitiu; pronta, passa a quem envia", () => {
  const gerada = pp("a", "j", { emitidaPor: EU });
  const pronta = pp("b", "j", { emitidaPor: EU, prontaEm: "2026-12-16T12:00:00Z" });
  assert.deepEqual(doPapel("produtor", [job("j", { produtorId: EU })], [gerada, pronta]), ["pp_enviar:a"]);
  assert.deepEqual(doPapel("produtor", [job("j", { temChaveDePP: true })], [gerada, pronta]), ["pp_enviar:a", "pp_enviar:b"]);
  const dosOutros = [pp("c", "j"), pp("d", "j", { prontaEm: "2026-12-16T12:00:00Z" })];
  assert.deepEqual(doPapel("gp", [job("j", { responsavelId: EU })], dosOutros), ["pp_enviar:d"]);
  assert.deepEqual(doPapel("gp", [job("j")], dosOutros), []);
});

test("a verba paga pede prestação ao GP e ao produtor; o reembolso e a já enviada, não", () => {
  const verba = { status: "pago" as const, ehVerba: true, pagoEm: "2026-11-01" };
  const enviada = { status: "em_avaliacao", valor_devolvido: 0 } as PPDoJob["prestacao"];
  const reprovada = { status: "reprovada", valor_devolvido: 0, motivo_reprovacao: "falta nota" } as PPDoJob["prestacao"];
  const pps = [
    pp("a", "j", verba),
    pp("b", "j", { ...verba, tipoVerba: "reembolso" }),
    pp("c", "j", { ...verba, prestacao: enviada }),
    pp("d", "j", { ...verba, prestacao: reprovada }),
  ];
  assert.deepEqual(doPapel("gp", [job("j", { responsavelId: EU })], pps), ["verba:a", "verba:d"]);
  assert.deepEqual(doPapel("produtor", [job("j", { produtorId: EU })], pps), ["verba:a", "verba:d"]);
  const [a, d] = pendenciasDasPPs({ pps, jobs: mapa(job("j", { produtorId: EU })), eu: EU, papel: "produtor", hoje: HOJE });
  assert.equal(a.dias, 46);
  assert.equal(a.detalhe, "Paga em 01/11, há 46 dias");
  assert.equal(d.detalhe, "Prestação reprovada: falta nota");
});

test("faturamento, devolução e encerramento são só do GP do job", () => {
  const jobs = [
    job("a", { responsavelId: EU, fim: "2026-12-07" }),
    job("b", { responsavelId: EU, status: "rejeitado_financeiro", motivoRejeicao: "falta CNPJ" }),
    job("c", { responsavelId: EU, faturamentoEnviado: true }),
    job("d", { produtorId: EU }),
    job("e", { responsavelId: EU, status: "aguardando_abertura" }),
  ];
  const itens = pendenciasDosJobs({ jobs, prontosParaEncerrar: new Set(["c", "d"]), eu: EU, hoje: HOJE });
  assert.deepEqual(itens.map((i) => i.id), ["fat-a", "dev-b", "enc-c"]);
  assert.equal(itens[0].detalhe, "Terminou há 10 dias");
  assert.equal(itens[1].detalhe, "Motivo: falta CNPJ");
});

test("só a mensagem depois da última leitura daquele chat é nova", () => {
  const m = (id: string, escopo: "geral" | "pps", criadaEm: string) => ({ id, jobId: "j", escopo, texto: "oi\n  tudo bem", autor: "Alex", criadaEm });
  const itens = mensagensNovas({
    mensagens: [m("1", "geral", "2026-12-16T10:00:00+00:00"), m("2", "geral", "2026-12-16T15:00:00+00:00"), m("3", "pps", "2026-12-15T10:00:00+00:00")],
    leituras: [{ jobId: "j", escopo: "geral", lidaAte: "2026-12-16T12:00:00.5+00:00" }],
    jobs: mapa(job("j")),
    hoje: HOJE,
  });
  assert.deepEqual(itens.map((i) => i.id), ["msg-2", "msg-3"]);
  assert.equal(itens[0].titulo, "Alex: oi tudo bem");
  assert.equal(itens[0].detalhe, "Ontem, 12:00");
  assert.equal(itens[1].href, "/jobs/j?aba=pps");
});

test("o caminho soma as PPs, e a próxima data não é uma atrasada", () => {
  const c = caminhoDasPPs({
    pps: [pp("a", "j"), pp("b", "j", { status: "em_avaliacao" }), pp("c", "j", { status: "pago", pagoEm: "2026-12-02" }), pp("d", "j", { status: "pago", pagoEm: "2026-11-30" })],
    parcelasAPagar: [{ ppId: "x", valor: 10.1, data: "2026-12-01" }, { ppId: "x", valor: 10.2, data: "2026-12-20" }, { ppId: "y", valor: 5, data: null }],
    hoje: HOJE,
  });
  assert.equal(c.semEnviar.quantidade, 1);
  assert.equal(c.noFinanceiro.quantidade, 1);
  assert.equal(c.pagasNoMes.quantidade, 1);
  assert.deepEqual(c.aPagar, { quantidade: 2, valor: 25.3, proximo: "2026-12-20" });
});

test("o encerrado fica fora da lista de jobs, e cada job cai na aba da data dele", () => {
  const lista = jobsNaLista([job("a"), job("b", { status: "encerrado" })], [pp("p", "a"), pp("q", "a", { status: "aprovada" })]);
  assert.deepEqual(lista.map((j) => [j.id, j.pps]), [["a", { semEnviar: 1, noFinanceiro: 0, aPagar: 1 }]]);
  assert.equal(abaDoJob({ inicio: "2026-12-17", fim: "2026-12-17" }, HOJE), "agora");
  assert.equal(abaDoJob({ inicio: "2026-12-18", fim: null }, HOJE), "proximos");
  assert.equal(abaDoJob({ inicio: "2026-12-01", fim: "2026-12-16" }, HOJE), "passados");
  assert.equal(abaDoJob({ inicio: null, fim: null }, HOJE), "agora");
});

test("o dia é o de Brasília", () => {
  assert.equal(ha("2026-12-17T01:00:00+00:00", HOJE), "ontem");
  assert.equal(ha("2026-12-17T12:00:00+00:00", HOJE), "hoje");
});
