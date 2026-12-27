/**
 * Testes da DRE do histórico pelo plano de contas novo (decisão 304, entrega
 * 3): o destino de cada par pelo de-para, a receita pelo serviço do job, o
 * que fica só no total do tipo, o par sem de-para e a conferência com a DRE
 * de hoje. O plano e os valores são fictícios.
 *
 * Rode com:  node --import tsx --test lib/historico-financeiro/dre-plano-novo.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { montarDre, type AgregadoPorGrupo, type AgregadoPorJobs, type EmpresaDaDre } from "./dre";
import { montarDrePlanoNovo, type AgregadoPorSubcodigo, type NoDaDreNova, type PlanoParaADre } from "./dre-plano-novo";

const tipo = (codigo: string, nome: string, linha_dre: PlanoParaADre["tipos"][number]["linha_dre"]) => ({ id: `t${codigo}`, codigo, nome, linha_dre, nota: null });
const sub = (t: string, codigo: string, nome: string, novo = false) => ({ id: `s${t}.${codigo}`, tipo_id: `t${t}`, codigo, nome, novo, nota: null });
const par = (grupo: string, cod: string, destino: string | null, tipoCodigo: string, como: PlanoParaADre["depara"][number]["como"] = "direto") => ({
  grupo, cod, subtipo_novo_id: destino ? `s${destino}` : null, tipo_novo_id: `t${tipoCodigo}`, como,
});

const PLANO: PlanoParaADre = {
  tipos: [
    tipo("01", "Faturamento", "faturamento"),
    tipo("02", "Impostos sobre o faturamento", "impostos_faturamento"),
    tipo("03", "Benefícios fiscais", "beneficios_fiscais"),
    tipo("04", "Custo operacional", "custo_operacional"),
    tipo("05", "Despesa com pessoal", "sga_pessoal"),
    tipo("06", "Despesas gerais e administrativas", "sga_gerais"),
    tipo("07", "Despesas comerciais e marketing", "sga_comercial"),
    tipo("08", "Depreciação e amortização", "depreciacao_amortizacao"),
    tipo("09", "Resultado financeiro", "resultado_financeiro"),
    tipo("10", "IR e CSLL", "ir_csll"),
    tipo("11", "Distribuição de lucros", "abaixo_da_dre"),
    tipo("12", "Imobilizado", "abaixo_da_dre"),
    tipo("13", "Empréstimos e mútuos", "abaixo_da_dre"),
  ],
  subtipos: [
    sub("01", "001", "Receita de job · Ativação", true),
    sub("01", "003", "Receita de job · Mídia", true),
    sub("01", "007", "Outras receitas", true),
    sub("02", "001", "ISS"),
    sub("04", "001", "Custo de produção do job", true),
    sub("05", "001", "Salário"),
    sub("05", "003", "Bonificação"),
    sub("06", "001", "Aluguel / Condomínio / IPTU"),
    sub("06", "030", "Outros"),
    sub("09", "001", "Rendimento de aplicação"),
    sub("09", "005", "Tarifa bancária"),
    sub("11", "001", "Distribuição aos sócios", true),
    sub("12", "003", "Obra / Manutenção"),
    sub("13", "998", "Mútuo interno"),
  ],
  depara: [
    par("REC", "job", null, "01", "servico"),
    par("REC", "", "01.007", "01"),
    par("CO", "job", "04.001", "04"),
    par("CT", "", null, "02", "sem_destino"),
    par("CT", "sal", "05.001", "05", "outro_tipo"),
    par("DP", "sal", "05.001", "05"),
    par("PL", "bon", "05.003", "05"),
    par("CF", "alu", "06.001", "06"),
    par("CF", "tar", "09.005", "09"),
    par("DA", "out", "06.030", "06", "outros"),
    par("DA", "obr", "12.003", "12", "outro_tipo"),
    par("RF", "", "09.001", "09"),
    par("EMP", "", null, "13", "sem_destino"),
    par("IMOB", "obr", "12.003", "12"),
    par("DL", "", "11.001", "11"),
    par("MÚTUO INT", "", "13.998", "13"),
  ],
};

const a = (grupo: string, cod: string, trimestre: number, credito: number, debito: number, extra: Partial<AgregadoPorSubcodigo> = {}): AgregadoPorSubcodigo => ({
  sigla: "", grupo, cod, servico: null, trimestre, aba: "Conta Exemplo", credito, debito, ...extra,
});

/** As somas por grupo que a DRE de hoje recebe, tiradas das mesmas linhas. */
function porGrupo(linhas: AgregadoPorSubcodigo[]): AgregadoPorGrupo[] {
  return linhas.map((l) => ({ sigla: l.sigla, grupo: l.grupo, trimestre: l.trimestre, aba: l.aba, credito: l.credito, debito: l.debito }));
}
function montar(empresa: EmpresaDaDre, linhas: AgregadoPorSubcodigo[], jobs: AgregadoPorJobs[] = []) {
  const hoje = montarDre(empresa, porGrupo(linhas), jobs);
  return { hoje, nova: montarDrePlanoNovo(empresa, linhas, PLANO, hoje) };
}
function achar(nos: NoDaDreNova[], chave: string): NoDaDreNova {
  for (const n of nos) {
    if (n.chave === chave) return n;
    const f = n.filhos.length ? acharOuNulo(n.filhos, chave) : null;
    if (f) return f;
  }
  throw new Error(`nó ${chave} não encontrado`);
}
function acharOuNulo(nos: NoDaDreNova[], chave: string): NoDaDreNova | null {
  try {
    return achar(nos, chave);
  } catch {
    return null;
  }
}

const EXEMPLO: AgregadoPorSubcodigo[] = [
  a("REC", "job", 1, 1000, 0, { servico: "Ativação" }),
  a("REC", "job", 1, 300, 0, { servico: "Mídia" }),
  a("REC", "job", 2, 50, 0), // job sem serviço
  a("REC", "", 1, 20, 0),
  a("CO", "job", 1, 10, 410),
  a("CT", "", 1, 0, 130),
  a("CT", "sal", 1, 0, 7),
  a("DP", "sal", 1, 0, 200),
  a("PL", "bon", 1, 0, 40),
  a("CF", "alu", 1, 0, 60),
  a("CF", "tar", 1, 0, 5),
  a("DA", "out", 1, 0, 15),
  a("DA", "obr", 1, 0, 25),
  a("RF", "", 1, 12, 0),
  a("EMP", "", 3, 500, 200),
  a("IMOB", "obr", 1, 0, 30),
  a("DL", "", 4, 0, 90),
  a("MÚTUO INT", "", 3, 70, 90),
];

test("a receita de job abre pelo serviço do job; sem serviço, fica só no total", () => {
  const { nova } = montar("Agência California", EXEMPLO);
  assert.deepEqual(achar(nova.nos, "T01").trimestres, [1320, 50, 0, 0]);
  assert.equal(achar(nova.nos, "01.001").trimestres[0], 1000);
  assert.equal(achar(nova.nos, "01.003").trimestres[0], 300);
  assert.equal(achar(nova.nos, "01.007").trimestres[0], 20);
  const sem = achar(nova.nos, "01.sem");
  assert.equal(sem.semAbertura, true);
  assert.deepEqual(sem.trimestres, [0, 50, 0, 0]);
});

test("o custo tributário do histórico fica só no total de impostos; IR e CSLL fica vazio", () => {
  const { nova } = montar("Agência California", EXEMPLO);
  assert.equal(achar(nova.nos, "T02").trimestres[0], 130);
  assert.equal(achar(nova.nos, "02.001").ano, 0);
  assert.equal(achar(nova.nos, "02.sem").trimestres[0], 130);
  assert.equal(achar(nova.nos, "T10").ano, 0);
});

test("a despesa aparece positiva e subtrai; o SG&A é o total dos três tipos", () => {
  const { nova } = montar("Agência California", EXEMPLO);
  assert.equal(achar(nova.nos, "T04").trimestres[0], 400);
  // Pessoal: salário (200) + o salário lançado como tributo (7) + a bonificação (40).
  assert.equal(achar(nova.nos, "05.001").trimestres[0], 207);
  assert.equal(achar(nova.nos, "T05").trimestres[0], 247);
  assert.equal(achar(nova.nos, "T06").trimestres[0], 75);
  assert.equal(achar(nova.nos, "SGA").trimestres[0], 247 + 75);
  assert.equal(achar(nova.nos, "FL").trimestres[0], 1320 - 130);
  assert.equal(achar(nova.nos, "LB").trimestres[0], 1320 - 130 - 400);
  assert.equal(achar(nova.nos, "EBITDA").trimestres[0], 1320 - 130 - 400 - 322);
});

test("a tarifa bancária entra negativa no resultado financeiro", () => {
  const { nova } = montar("Agência California", EXEMPLO);
  assert.equal(achar(nova.nos, "09.001").trimestres[0], 12);
  assert.equal(achar(nova.nos, "09.005").trimestres[0], -5);
  assert.equal(achar(nova.nos, "T09").trimestres[0], 7);
});

test("abaixo da DRE: distribuição, imobilizado (com a obra lançada como despesa) e empréstimos", () => {
  const { nova } = montar("Agência California", EXEMPLO);
  assert.equal(achar(nova.nos, "T11").trimestres[3], -90);
  assert.equal(achar(nova.nos, "12.003").trimestres[0], -55);
  assert.deepEqual(achar(nova.nos, "T13").trimestres, [0, 0, 280, 0]);
  assert.equal(achar(nova.nos, "13.998").trimestres[2], -20);
  assert.equal(achar(nova.nos, "13.sem").trimestres[2], 300);
});

test("o reinvestimento no caixa é o mesmo nos dois planos, e a conferência fecha", () => {
  const jobs: AgregadoPorJobs[] = [{ prefixo: "CMH", trimestre: 2, aba: "Conta Exemplo", credito: 0, debito: 33 }];
  const { hoje, nova } = montar("Agência California", EXEMPLO, jobs);
  const reinv = hoje.find((l) => l.chave === "REINV")!;
  assert.deepEqual(achar(nova.nos, "CAIXA").trimestres, reinv.trimestres);
  assert.equal(nova.fecha, true);
  assert.equal(achar(nova.nos, "J-CMH").trimestres[1], -33);

  // Do lucro líquido de hoje ao novo: saem o imobilizado (com a obra da despesa administrativa) e os empréstimos.
  const c = new Map(nova.conferencia.map((l) => [l.rotulo, l]));
  const llHoje = hoje.find((l) => l.chave === "LL")!;
  assert.deepEqual(c.get("Lucro líquido na DRE de hoje")!.trimestres, llHoje.trimestres);
  assert.equal(c.get("Imobilizado: sai do resultado e fica abaixo da DRE")!.trimestres[0], 55);
  assert.equal(c.get("Empréstimos e mútuos: sai do resultado e fica abaixo da DRE")!.trimestres[2], -300);
  const soma = [0, 1, 2, 3].map(
    (i) =>
      llHoje.trimestres[i] +
      c.get("Imobilizado: sai do resultado e fica abaixo da DRE")!.trimestres[i] +
      c.get("Empréstimos e mútuos: sai do resultado e fica abaixo da DRE")!.trimestres[i],
  );
  assert.deepEqual(c.get("Lucro líquido na DRE nova")!.trimestres, soma);
  assert.deepEqual(achar(nova.nos, "LL").trimestres, soma);
});

test("o par sem de-para entra no total do tipo do grupo e é avisado", () => {
  const linhas = [...EXEMPLO, a("CF", "novo", 2, 0, 44)];
  const { hoje, nova } = montar("Agência California", linhas);
  assert.deepEqual(nova.semDePara, [{ grupo: "CF", cod: "novo", valor: -44 }]);
  assert.equal(achar(nova.nos, "06.sem").trimestres[1], 44);
  assert.deepEqual(achar(nova.nos, "CAIXA").trimestres, hoje.find((l) => l.chave === "REINV")!.trimestres);
});

test("só entram a sigla da empresa, os grupos da DRE dela e as contas que não são de outra", () => {
  const linhas = [
    a("REC", "", 1, 100, 0),
    a("REC", "", 1, 900, 0, { sigla: "CMH" }),
    a("REC", "", 1, 70, 0, { sigla: "HIT", aba: "Santander Hitlab" }),
    a("REC", "", 1, 5, 0, { aba: "Santander Hitlab" }), // conta própria da Hitlab: fora da DRE da California
    a("MK", "job", 1, 0, 8), // a California não tem a linha Makkna
    a("MÚTUO INT", "", 1, 0, 9, { sigla: "CMH" }), // a CCH não tem a linha de mútuo
  ];
  const california = montar("Agência California", linhas);
  assert.equal(achar(california.nova.nos, "T01").ano, 100);
  assert.equal(achar(california.nova.nos, "T07").ano, 0);
  assert.equal(california.nova.fecha, true);
  const cch = montar("CCH", linhas);
  assert.equal(achar(cch.nova.nos, "T01").ano, 900);
  assert.equal(achar(cch.nova.nos, "T13").ano, 0);
  assert.equal(cch.nova.fecha, true);
  assert.equal(achar(montar("Hitlab", linhas).nova.nos, "T01").ano, 70);
});

test("na CCH, a Doca vai para o imobilizado e a Makkna para comercial e marketing", () => {
  const plano: PlanoParaADre = {
    ...PLANO,
    subtipos: [...PLANO.subtipos, sub("07", "012", "Outros")],
    depara: [...PLANO.depara, par("DOC", "obr", "12.003", "12"), par("MK", "job", "07.012", "07", "a_revisar")],
  };
  const linhas = [a("REC", "", 1, 500, 0, { sigla: "CMH" }), a("DOC", "obr", 1, 0, 120, { sigla: "CMH" }), a("MK", "job", 1, 0, 30, { sigla: "CMH" })];
  const hoje = montarDre("CCH", porGrupo(linhas), []);
  const nova = montarDrePlanoNovo("CCH", linhas, plano, hoje);
  assert.equal(achar(nova.nos, "07.012").trimestres[0], 30);
  assert.equal(achar(nova.nos, "12.003").trimestres[0], -120);
  assert.equal(achar(nova.nos, "LL").trimestres[0], 470);
  assert.equal(nova.fecha, true);
});
