/**
 * Testes do pacote de carga do histórico financeiro (decisão 211, A1): o
 * contrato entre o script que empacota e a tela que carrega, e a montagem das
 * linhas a partir do padronizado. Os valores são fictícios.
 *
 * Rode com:  node --import tsx --test lib/historico-financeiro/pacote.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { aliquotaDaPlanilha, jobDaCauda, linhaDeJob, linhaDeMovimento, linhasDeSaldo, linhasDoRateio, dentroDoCorte, movimentoDaCauda, pagamentoDeJobForaDoSistema, separarCaudaESoDre, temPPDoSistema, type FonteDoRateio, type LinhaLida } from "./empacotar";
import {
  COLUNAS_DO_PACOTE,
  FORMATO_DO_PACOTE,
  TABELAS_DO_PACOTE,
  colunasConferem,
  lerPacote,
  linhaComoObjeto,
  partesDaTabela,
  somaEmTexto,
  type Pacote,
  type TabelaDoPacote,
} from "./pacote";

const MOVIMENTO: LinhaLida = {
  conta: "Conta Exemplo",
  data: "2023-01-10",
  valor: "150.25",
  natureza: "saida",
  credito_planilha: "",
  debito_planilha: "150.25",
  classe: "dre",
  empresa: "Agência California",
  sigla_planilha: "",
  grupo: "CF",
  cod: "Alu",
  competencia_trimestre: "1",
  competencia_ano: "2023",
  plano_tipo: "04",
  plano_subtipo: "04.003",
  regional: "",
  regional_todas: "sim",
  regional_planilha: "TD",
  job_id: "",
  job_nome: "",
  job_achado_em: "",
  tipo_planilha: "CF 1T 2023",
  descricao: "Aluguel",
  fornecedor: "FORNECEDOR 001 EXEMPLO",
  parcela: "",
  documento: "",
  observacao: "",
  contrapartida: "",
  coluna_jobs: "",
  coluna_evento: "",
  coluna_reg: "TD",
  coluna_reg_cmh: "",
  dre_extra: "",
  ano_comp: "",
  aba: "Conta Exemplo",
  linha: "12",
  digital: "0123456789abcdef",
};

function pacoteCom(movimentos: unknown[][]): Pacote {
  const vazio = (t: TabelaDoPacote) => ({ colunas: COLUNAS_DO_PACOTE[t].map((c) => c.nome), linhas: [] as never[] });
  return {
    formato: FORMATO_DO_PACOTE,
    carga: { nome: "Teste", de: "2023-01-01", ate: "2023-01-31", tipo: "periodo" },
    planilha: { versao: "2026-10-25", arquivo: "origem.xlsx", sha256: "a".repeat(64), exportado_em: null },
    esperado: {
      movimentos: { linhas: movimentos.length, soma: "-150.25" },
      notas: { linhas: 0, soma: "0.00" },
      jobs: { linhas: 0 },
      rateio: { linhas: 0 },
      saldos: { linhas: 0 },
    },
    tabelas: {
      movimentos: { ...vazio("movimentos"), linhas: movimentos as Pacote["tabelas"]["movimentos"]["linhas"] },
      notas: vazio("notas"),
      jobs: vazio("jobs"),
      rateio: vazio("rateio"),
      saldos: vazio("saldos"),
    },
  };
}

test("movimento: sinal pela natureza, subtipo sem o tipo na frente e TD como todas", () => {
  const linha = linhaDeMovimento(MOVIMENTO);
  const r = linhaComoObjeto("movimentos", linha);
  assert.ok(r.ok);
  assert.equal(r.linha.valor, -150.25);
  assert.equal(r.linha.plano_subtipo, "003");
  assert.equal(r.linha.regional_todas, true);
  assert.equal(r.linha.regional, null);
  assert.equal(r.linha.linha, 12);
  assert.equal(linhaDeMovimento({ ...MOVIMENTO, natureza: "entrada" })[2], 150.25);
});

test("job: a regional TD vira todas, sem regional", () => {
  const job: LinhaLida = {
    id: "evento:JOB EXEMPLO 1T 2026",
    nome: "Job Exemplo 1T 2026",
    empresa: "CCH",
    aba: "Res. Jobs CMH 2026",
    linha: "5",
    ano: "2026",
    trimestre: "1T",
    projeto: "",
    cliente_sistema: "EXE",
    cliente: "Cliente Exemplo",
    marca_sistema: "",
    marca: "",
    servico_sistema: "Fee",
    servico: "FEE",
    gp: "",
    data_inicio: "2026-01-05",
    regional: "",
    regional_por: "todas (rateio)",
    regional_planilha: "TD",
    marcador: "",
    status: "FECHADO",
    codigo_antigo: "",
    job_sistema: "",
    fora_do_resultado: "",
    outras_abas: "",
  };
  const r = linhaComoObjeto("jobs", linhaDeJob(job));
  assert.ok(r.ok);
  assert.equal(r.linha.regional_todas, true);
  assert.equal(r.linha.chave, "evento:JOB EXEMPLO 1T 2026");
  assert.equal(r.linha.cliente_sigla, "EXE");
  // Sem as colunas da planilha, a alíquota da planilha fica nula.
  assert.equal(r.linha.imposto_planilha_percentual, null);
  const comImposto = linhaComoObjeto("jobs", linhaDeJob({ ...job, planilha_receita: "1000", planilha_imposto: "165.3" }));
  assert.ok(comImposto.ok);
  assert.equal(comImposto.linha.imposto_planilha_percentual, 0.1653);
});

test("a alíquota da planilha: IMPOSTO ÷ TOTAL RECEITA, nula sem receita", () => {
  assert.equal(aliquotaDaPlanilha("8575.73094", "192974.07"), 0.0444398097);
  assert.equal(aliquotaDaPlanilha("0", "0"), null);
  assert.equal(aliquotaDaPlanilha("", "1000"), null);
  assert.equal(aliquotaDaPlanilha(undefined, "1000"), null);
});

test("linha que não serve: campo a menos ou formato errado", () => {
  const linha = linhaDeMovimento(MOVIMENTO);
  const curta = linhaComoObjeto("movimentos", linha.slice(1));
  assert.equal(curta.ok, false);
  const dataErrada = [...linha];
  dataErrada[1] = "10/01/2023";
  const r = linhaComoObjeto("movimentos", dataErrada);
  assert.ok(!r.ok);
  assert.match(r.message, /"data"/);
});

test("o Ano Comp. aceita uma anotação digitada na coluna, até 120 caracteres", () => {
  // No 3T de 2026, duas linhas trazem um texto de 26 caracteres no lugar do ano.
  const anotacao = linhaComoObjeto("movimentos", linhaDeMovimento({ ...MOVIMENTO, ano_comp: "c.c. anotação de exemplo 1" }));
  assert.ok(anotacao.ok);
  assert.equal(anotacao.linha.ano_comp, "c.c. anotação de exemplo 1");
  const longa = linhaComoObjeto("movimentos", linhaDeMovimento({ ...MOVIMENTO, ano_comp: "x".repeat(121) }));
  assert.ok(!longa.ok);
  assert.match(longa.message, /"ano_comp"/);
});

test("colunas do pacote: os mesmos nomes, na mesma ordem", () => {
  const nomes = COLUNAS_DO_PACOTE.rateio.map((c) => c.nome);
  assert.equal(colunasConferem("rateio", nomes), true);
  assert.equal(colunasConferem("rateio", [...nomes].reverse()), false);
  assert.equal(colunasConferem("rateio", nomes.slice(1)), false);
});

test("lerPacote: confere o formato, as colunas e as linhas declaradas", () => {
  const pacote = pacoteCom([linhaDeMovimento(MOVIMENTO)]);
  const ok = lerPacote(JSON.stringify(pacote));
  assert.ok(ok.ok);
  assert.equal(ok.pacote.tabelas.movimentos.linhas.length, 1);

  assert.equal(lerPacote("{não é json").ok, false);
  assert.equal(lerPacote(JSON.stringify({ ...pacote, formato: "outro" })).ok, false);
  const aMais = lerPacote(JSON.stringify({ ...pacote, esperado: { ...pacote.esperado, movimentos: { linhas: 2, soma: "0.00" } } }));
  assert.ok(!aMais.ok);
  assert.match(aMais.message, /diz 2 linhas de movimentos e traz 1/);
  for (const t of TABELAS_DO_PACOTE) assert.ok(pacote.tabelas[t].colunas.length > 0);
});

test("partes: até o limite de linhas e de bytes, sem parte vazia", () => {
  const linhas = Array.from({ length: 10 }, (_, k) => ["x".repeat(98), k]);
  assert.deepEqual(partesDaTabela(linhas, 1_000_000, 4).map((p) => p.length), [4, 4, 2]);
  // Cada linha tem pouco mais de 100 bytes: cabem duas em 250.
  assert.deepEqual(partesDaTabela(linhas, 250, 100).map((p) => p.length), [2, 2, 2, 2, 2]);
  // Uma linha maior que o limite vai sozinha numa parte.
  assert.deepEqual(partesDaTabela([["y".repeat(500)]], 100, 10).map((p) => p.length), [1]);
  assert.deepEqual(partesDaTabela([], 100, 10), []);
});

test("soma em texto, em centavos", () => {
  assert.equal(somaEmTexto([0.1, 0.2]), "0.30");
  assert.equal(somaEmTexto([-150.25, 100, null]), "-50.25");
  assert.equal(somaEmTexto([]), "0.00");
  assert.equal(somaEmTexto([-0.05]), "-0.05");
});

test("rateio: fração vira percentual; regional da CMH pelo nome do cadastro; célula vazia fica de fora", () => {
  const aba = new Map<number, string[]>([
    [4, ["4", "", "", "", "", "AGE", "DOC", "URB", ""]],
    [143, ["143", "", "", "", "", "0.25", "0.5", "0.25", "1"]],
  ]);
  const fonte: FonteDoRateio = { ano: 2023, empresa: "CCH", aba: "Gerencial 23 CMH", linha: 143, cabecalho: 4, colunas: "EFGH" };
  const { linhas, soma } = linhasDoRateio(fonte, aba);
  assert.equal(soma, 100);
  assert.deepEqual(
    linhas.map((l) => [l[4], l[5]]),
    [
      ["Agency", 25],
      ["Doca", 50],
      ["Urbia", 25],
    ],
  );
  assert.equal(linhas[0][6], "Gerencial 23 CMH, linha 143");

  const california = new Map<number, string[]>([
    [4, ["4", "", "", "", "", "NE", "NO", "SP", "SS", "RJ"]],
    [147, ["147", "", "", "", "", "0.265", "0.2", "0.3", "", "0.235"]],
  ]);
  const linha147: FonteDoRateio = {
    ano: 2024,
    trimestre: 4,
    grupos: ["IMOB", "PL"],
    empresa: "Agência California",
    aba: "Gerencial 24",
    linha: 147,
    cabecalho: 4,
    colunas: "EFGHI",
  };
  const r = linhasDoRateio(linha147, california);
  // SS vazio fica de fora; cada regional sai uma vez por grupo, com o trimestre.
  assert.equal(r.linhas.length, 8);
  assert.deepEqual(r.linhas[0], [2024, 4, "Agência California", "IMOB", "NE", 26.5, "Gerencial 24, linha 147"]);
  assert.equal(r.soma, 100);
});

test("saldos: abertura com o último saldo antes do período e os meses do período", () => {
  const meses: LinhaLida[] = [
    { mes: "2022-10", saldo_planilha_fim_do_mes: "1000.00", saldo_encadeado: "1000.00", movimento_padronizado: "50.00" },
    { mes: "2023-01", saldo_planilha_fim_do_mes: "900.00", saldo_encadeado: "900.00", movimento_padronizado: "-100.00" },
    { mes: "2023-03", saldo_planilha_fim_do_mes: "", saldo_encadeado: "950.00", movimento_padronizado: "50.00" },
    { mes: "2023-05", saldo_planilha_fim_do_mes: "999.00", saldo_encadeado: "999.00", movimento_padronizado: "49.00" },
  ];
  const linhas = linhasDeSaldo("Conta Exemplo", meses, "2023-01-01", "2023-03-31");
  assert.deepEqual(linhas, [
    ["Conta Exemplo", "2022-12-01", 1000, null, true],
    ["Conta Exemplo", "2023-01-01", 900, -100, false],
    ["Conta Exemplo", "2023-03-01", null, 50, false],
  ]);
  // Conta que começa depois: sem linha de abertura.
  assert.deepEqual(linhasDeSaldo("Conta Nova", meses.slice(1), "2023-01-01", "2023-01-31"), [
    ["Conta Nova", "2023-01-01", 900, -100, false],
  ]);
});

test("cauda: só o job até o 3T de 2026, ou de ano anterior, que não existe no sistema", () => {
  const job = (ano: string, trimestre: string, job_sistema = ""): LinhaLida => ({ ano, trimestre, job_sistema });
  assert.equal(jobDaCauda(job("2026", "3T")), true);
  assert.equal(jobDaCauda(job("2026", "1T")), true);
  assert.equal(jobDaCauda(job("2025", "4T")), true);
  assert.equal(jobDaCauda(job("2025", "")), true);
  assert.equal(jobDaCauda(job("2026", "4T")), false);
  assert.equal(jobDaCauda(job("2027", "1T")), false);
  assert.equal(jobDaCauda(job("2026", "")), false);
  assert.equal(jobDaCauda(job("2026", "3T", "AAA-1001/26")), false);
  assert.equal(jobDaCauda(job("", "3T")), false);
});

test("cauda: sem job, o DRE até o 4T de 2026, fora o mútuo e o empréstimo que não está no extrato", () => {
  const jobs = new Set(["j3"]);
  const mov = (extra: LinhaLida): LinhaLida => ({ job_id: "", classe: "dre", grupo: "DP", competencia_ano: "2026", competencia_trimestre: "3", ...extra });
  assert.equal(movimentoDaCauda(mov({ job_id: "j3" }), jobs), true);
  assert.equal(movimentoDaCauda(mov({ job_id: "j4" }), jobs), false);
  assert.equal(movimentoDaCauda(mov({}), jobs), true);
  assert.equal(movimentoDaCauda(mov({ grupo: "CF", competencia_ano: "2025", competencia_trimestre: "4" }), jobs), true);
  assert.equal(movimentoDaCauda(mov({ competencia_trimestre: "4" }), jobs), true);
  assert.equal(movimentoDaCauda(mov({ competencia_ano: "2027", competencia_trimestre: "1" }), jobs), false);
  assert.equal(movimentoDaCauda(mov({ grupo: "EMP", data: "2026-10-21" }), jobs), true);
  assert.equal(movimentoDaCauda(mov({ grupo: "EMP", data: "2026-10-28" }), jobs), true);
  assert.equal(movimentoDaCauda(mov({ grupo: "EMP", data: "2026-10-29" }), jobs), false);
  assert.equal(movimentoDaCauda(mov({ grupo: "EMP" }), jobs), false);
  assert.equal(movimentoDaCauda(mov({ grupo: "MÚTUO INT", data: "2026-10-20" }), jobs), false);
  assert.equal(movimentoDaCauda(mov({ classe: "transferencia" }), jobs), false);
  assert.equal(movimentoDaCauda(mov({ competencia_trimestre: "" }), jobs), false);
});

test("só DRE: a linha da lista sai da cauda, mesmo de job da cauda; recusa a que falta na planilha", () => {
  const mov = (id: string, extra: Partial<LinhaLida> = {}): LinhaLida => ({
    id, classe: "dre", grupo: "CO", competencia_ano: "2026", competencia_trimestre: "4", job_id: "", ...extra,
  });
  const jobs = new Set(["j3"]);
  const linhas = [mov("a", { job_id: "j4" }), mov("b", { grupo: "CF" }), mov("c", { job_id: "j3" }), mov("d", { grupo: "DA" })];
  const { cauda, soDre } = separarCaudaESoDre(linhas, new Set(["a", "b"]), jobs);
  assert.deepEqual(soDre.map((m) => m.id), ["a", "b"]);
  assert.deepEqual(cauda.map((m) => m.id), ["c", "d"]);
  assert.throws(() => separarCaudaESoDre(linhas, new Set(["a", "z"]), jobs), /traz 2 linhas e a planilha tem 1/);
  assert.deepEqual(separarCaudaESoDre(linhas, new Set(["c"]), jobs).cauda.map((m) => m.id), ["b", "d"]);
});

test("cauda: linha decidida pela digital vai para a cauda mesmo na lista do só DRE (NFs 6222/6233, 30/11/2026)", () => {
  const mov = (id: string, extra: Partial<LinhaLida> = {}): LinhaLida => ({ id, classe: "dre", grupo: "REC", job_id: "j4", digital: `d-${id}`, ...extra });
  const linhas = [mov("nf"), mov("outra"), mov("solta", { digital: "d-solta" })];
  const { cauda, soDre } = separarCaudaESoDre(linhas, new Set(["nf", "outra"]), new Set(), undefined, new Set(["d-nf", "d-solta"]));
  assert.deepEqual(soDre.map((m) => m.id), ["outra"]);
  assert.deepEqual(cauda.map((m) => m.id), ["nf", "solta"]);
  assert.equal(separarCaudaESoDre(linhas, new Set(["nf"]), new Set(), undefined, new Set()).cauda.length, 0);
});

test("cauda: pagamento de job do 4T sem PP do sistema, ou de job só da planilha (30/11/2026)", () => {
  const jobs = new Map<string, LinhaLida>([
    ["sis", { id: "sis", ano: "2026", trimestre: "4T", job_sistema: "AAA-1001/26" }],
    ["pla", { id: "pla", ano: "2026", trimestre: "4T", job_sistema: "" }],
  ]);
  const mov = (id: string, extra: Partial<LinhaLida> = {}): LinhaLida => ({
    id, classe: "dre", grupo: "CO", competencia_ano: "2026", competencia_trimestre: "4", job_id: "sis", descricao: "", ...extra,
  });
  assert.equal(temPPDoSistema(mov("x", { descricao: "PP00340 - Verba" })), true);
  assert.equal(temPPDoSistema(mov("x", { documento: "PP 25846" })), false);
  assert.equal(pagamentoDeJobForaDoSistema(mov("x"), jobs.get("sis")), true);
  assert.equal(pagamentoDeJobForaDoSistema(mov("x", { descricao: "PP01110" }), jobs.get("sis")), false);
  assert.equal(pagamentoDeJobForaDoSistema(mov("x", { descricao: "PP22870" }), jobs.get("sis")), true);
  assert.equal(pagamentoDeJobForaDoSistema(mov("x", { job_id: "pla", descricao: "PP00340" }), jobs.get("pla")), true);
  assert.equal(pagamentoDeJobForaDoSistema(mov("x", { grupo: "REC" }), jobs.get("pla")), false);
  assert.equal(pagamentoDeJobForaDoSistema(mov("x", { competencia_trimestre: "3" }), jobs.get("pla")), false);
  assert.equal(pagamentoDeJobForaDoSistema(mov("x"), undefined), false);

  const linhas = [mov("pago"), mov("solto"), mov("codigo", { descricao: "PP00635" }), mov("planilha", { job_id: "pla" })];
  const { cauda, soDre } = separarCaudaESoDre(linhas, new Set(["pago"]), new Set(), jobs);
  assert.deepEqual(soDre.map((m) => m.id), ["pago"]);
  assert.deepEqual(cauda.map((m) => m.id), ["solto", "planilha"]);
  assert.deepEqual(separarCaudaESoDre(linhas, new Set(["pago"]), new Set()).cauda.map((m) => m.id), []);
});

test("corte: cada conta vai até o extrato dela, e a sem extrato usa o padrão", () => {
  const cortes = { padrao: "2026-10-26", contas: { "Santander GoCrazy": "2026-10-27" } };
  assert.equal(dentroDoCorte({ conta: "Santander GoCrazy", data: "2026-10-27" }, cortes), true);
  assert.equal(dentroDoCorte({ conta: "Santander GoCrazy", data: "2026-10-28" }, cortes), false);
  assert.equal(dentroDoCorte({ conta: "XP California", data: "2026-10-26" }, cortes), true);
  assert.equal(dentroDoCorte({ conta: "XP California", data: "2026-10-27" }, cortes), false);
});

test("cabeçalho: o pacote sem tipo é de período; a cauda declara o tipo", () => {
  const base = (carga: Record<string, string>) =>
    JSON.stringify({
      formato: FORMATO_DO_PACOTE,
      carga,
      planilha: { versao: "2026-10-25", arquivo: "planilha.xlsx", sha256: "a".repeat(64), exportado_em: null },
      esperado: {
        movimentos: { linhas: 0, soma: "0.00" },
        notas: { linhas: 0, soma: "0.00" },
        jobs: { linhas: 0 },
        rateio: { linhas: 0 },
        saldos: { linhas: 0 },
      },
      tabelas: Object.fromEntries(TABELAS_DO_PACOTE.map((t) => [t, { colunas: COLUNAS_DO_PACOTE[t].map((c) => c.nome), linhas: [] }])),
    });
  const antigo = lerPacote(base({ nome: "3T 2026", de: "2026-07-01", ate: "2026-09-30" }));
  assert.ok(antigo.ok && antigo.pacote.carga.tipo === "periodo");
  const cauda = lerPacote(base({ nome: "Outubro 2026 · jobs até o 3T", de: "2026-10-01", ate: "2026-10-25", tipo: "cauda" }));
  assert.ok(cauda.ok && cauda.pacote.carga.tipo === "cauda");
  const soDre = lerPacote(base({ nome: "Outubro 2026 · só DRE", de: "2026-10-01", ate: "2026-10-25", tipo: "so_dre" }));
  assert.ok(soDre.ok && soDre.pacote.carga.tipo === "so_dre");
  const previsoes = lerPacote(base({ nome: "Previsões da planilha", de: "2026-11-02", ate: "2027-12-31", tipo: "previsao" }));
  assert.ok(previsoes.ok && previsoes.pacote.carga.tipo === "previsao");
  assert.equal(lerPacote(base({ nome: "X", de: "2026-10-01", ate: "2026-10-25", tipo: "outro" })).ok, false);
});
