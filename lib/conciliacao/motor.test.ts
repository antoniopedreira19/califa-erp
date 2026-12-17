/**
 * Testes do motor de correspondência (decisão 199, com a regra do mesmo dia
 * da decisão 254): sobre os dados do protótipo aprovado na 199, o motor só
 * difere dele onde o protótipo casava com outro dia.
 *
 * Rode com:  node --import tsx --test lib/conciliacao/motor.test.ts
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import { lerOfx } from "./ofx";
import {
  casar,
  cnpjDoHistorico,
  cnpjValido,
  documentoLimpo,
  mesmaEmpresa,
  raizDoDocumento,
  correcaoDaBaixa,
  correcaoDaBaixaCabe,
  ehCerto,
  gruposDeIguais,
  type LancamentoDoMotor,
  type LoteDoMotor,
  type RegraDoMotor,
  type ResultadoDoMotor,
  type TituloDoMotor,
} from "./motor";

const PASTA = "../../docs/handoffs/2026-10-21-conciliacao-com-o-banco/prototipo/src";

type Prototipo = {
  TITULOS_INICIAIS: TituloDoMotor[];
  LANCAMENTOS_INICIAIS: Array<LancamentoDoMotor & { conciliado?: boolean }>;
  LOTES: LoteDoMotor[];
  REGRAS: RegraDoMotor[];
  ofxDeExemplo: (horario: string) => string;
};
type CasarDoPrototipo = (
  movimentos: unknown[],
  sistema: unknown,
  opcoes: { recomendada: boolean },
) => Array<{ estado: string; confianca?: string; titulo?: { id: string } | null; titulos?: Array<{ id: string }>; lote?: { id: string } }>;

async function cenario() {
  const dados = (await import(`${PASTA}/data.js`)) as Prototipo;
  const proto = (await import(`${PASTA}/ofx.js`)) as { casar: CasarDoPrototipo };
  const ofx = lerOfx(dados.ofxDeExemplo("091923").replace("__SALDO__", "0"));
  const sistema = {
    titulos: dados.TITULOS_INICIAIS,
    lancamentos: dados.LANCAMENTOS_INICIAIS.filter((l) => !l.conciliado),
    lotes: dados.LOTES,
    regras: dados.REGRAS,
    deslocamento: 0,
  };
  return { ofx, sistema, protoCasar: proto.casar };
}

const contagem = (res: Array<{ estado: string; confianca?: string }>) => {
  const c: Record<string, number> = {};
  res.forEach((r) => {
    const k = r.estado + (r.confianca ? `:${r.confianca}` : "");
    c[k] = (c[k] ?? 0) + 1;
  });
  return c;
};

test("a contagem com os dados do protótipo, pela regra do mesmo dia (decisão 254)", async () => {
  const { ofx, sistema } = await cenario();
  const res = casar(ofx.movimentos, sistema);
  // Antes da 254 eram 40 sugestões altas, 2 diferenças, 2 combinações e 1 sem
  // par: o que casava com título de outro dia agora fica sem par. Desde a 326,
  // a TED com o CNPJ do cliente e o valor exato da NF 1188 (da véspera) volta
  // como sugestão média, a conferir.
  assert.deepEqual(contagem(res), {
    "regra:alta": 5,
    "sugestao:alta": 36,
    "combinacao:alta": 1,
    "par:alta": 2,
    "divergencia:media": 1,
    sem_par: 7,
    "sugestao:media": 4,
    "ja_lancado:alta": 1,
    "soma:alta": 1,
  });
});

test("linha a linha: o mesmo resultado do protótipo onde ele casava no dia, e de outro dia só pelo CNPJ (326)", async () => {
  const { ofx, sistema, protoCasar } = await cenario();
  const nosso = casar(ofx.movimentos, sistema);
  const dele = protoCasar(ofx.movimentos, sistema, { recomendada: true }) as Array<
    ReturnType<CasarDoPrototipo>[number] & { titulo?: { id: string; vencimento?: string } | null; titulos?: Array<{ id: string; vencimento?: string }>; lancamento?: { data?: string } | null }
  >;
  assert.equal(nosso.length, dele.length);
  nosso.forEach((r, i) => {
    // Nada do que o motor sugere é de outro dia, salvo a sugestão média pelo
    // CNPJ do histórico com o valor exato (decisão 326).
    const peloCnpj = r.estado === "sugestao" && r.confianca === "media" && /CNPJ do histórico/.test(r.motivo ?? "");
    for (const t of [r.titulo, ...(r.titulos ?? [])]) if (t && !peloCnpj) assert.equal(t.vencimento, r.mov.data, `linha ${i}: título de outro dia`);
    if (r.lancamento) assert.equal(r.lancamento.data, r.mov.data, `linha ${i}: baixa de outro dia`);
    // E onde o protótipo casava só com o que é do dia, o resultado é o dele.
    const p = dele[i];
    const doDia = [p.titulo, ...(p.titulos ?? [])].every((t) => !t || t.vencimento === r.mov.data) && (!p.lancamento || p.lancamento.data === r.mov.data);
    if (!doDia || p.estado === "diferenca") return;
    assert.equal(r.estado, p.estado, `linha ${i}`);
    assert.equal(r.titulo?.id ?? null, p.titulo?.id ?? null, `linha ${i}`);
    assert.deepEqual((r.titulos ?? []).map((t) => t.id), (p.titulos ?? []).map((t) => t.id), `linha ${i}`);
    assert.equal(r.lote?.id ?? null, p.lote?.id ?? null, `linha ${i}`);
  });
});

test("as combinações: PP-00162 + PP-00163, do dia; NF 1196 (da véspera) + NF 1197 não se junta mais", async () => {
  const { ofx, sistema } = await cenario();
  const comb = casar(ofx.movimentos, sistema).filter((r) => r.estado === "combinacao");
  assert.deepEqual(
    comb.map((r) => (r.titulos ?? []).map((t) => t.ref).join("+")).sort(),
    ["PP-00162+PP-00163"],
  );
});

// --- Casos pequenos -----------------------------------------------------------

const titulo = (id: string, liquido: number, extra: Partial<TituloDoMotor> = {}): TituloDoMotor => ({
  id,
  lado: "pagar",
  origem: "pp",
  ref: id,
  contraparte: "FORNECEDOR 001 EXEMPLO",
  vencimento: "2026-10-19",
  valor: liquido,
  liquido,
  forma: "pix",
  centro: { tipo: "02", sub: "Produção" },
  ...extra,
});
const mov = (ordem: number, valor: number, historico = "PIX ENVIADO", data = "2026-10-19") => ({ ordem, data, valor, historico });
const vazio = { titulos: [], lancamentos: [], lotes: [], regras: [] };

test("linhas iguais em número igual ao de títulos: cada linha paga um, com confiança alta", () => {
  const res = casar([mov(0, -3000), mov(1, -3000)], { ...vazio, titulos: [titulo("a", 3000), titulo("b", 3000)] });
  assert.deepEqual(res.map((r) => [r.estado, r.confianca, r.iguais]), [
    ["sugestao", "alta", 2],
    ["sugestao", "alta", 2],
  ]);
  assert.equal(new Set(res.map((r) => r.titulo?.id)).size, 2);
});

test("mais títulos que linhas iguais: fica médio, e o grupo traz o que sobra para trocar", () => {
  const res = casar([mov(0, -3000), mov(1, -3000)], {
    ...vazio,
    titulos: [titulo("a", 3000), titulo("b", 3000), titulo("c", 3000)],
  });
  assert.ok(res.every((r) => r.estado === "sugestao" && r.confianca === "media"));
  const [g] = gruposDeIguais(res);
  assert.equal(g.linhas.length, 2);
  assert.equal(g.titulos.length, 3);
  assert.equal(g.marcados.length, 2);
});

test("a soma de 2 títulos da mesma contraparte: uma combinação é alta; duas, média", () => {
  const uma = casar([mov(0, -500)], { ...vazio, titulos: [titulo("a", 200), titulo("b", 300)] });
  assert.equal(uma[0].estado, "combinacao");
  assert.equal(uma[0].confianca, "alta");
  const duas = casar([mov(0, -500)], {
    ...vazio,
    titulos: [titulo("a", 200), titulo("b", 300), titulo("c", 100), titulo("d", 400)],
  });
  assert.equal(duas[0].estado, "combinacao");
  assert.equal(duas[0].confianca, "media");
});

test("a remessa só casa com uma saída do banco", () => {
  const lote: LoteDoMotor = { id: "l", nome: "remessa", total: 1000, titulos: [titulo("a", 1000, { loteId: "l" })] };
  assert.equal(casar([mov(0, -1000, "PAGAMENTO A FORNECEDORES")], { ...vazio, lotes: [lote] })[0].estado, "soma");
  assert.equal(casar([mov(0, 1000, "TED RECEBIDA")], { ...vazio, lotes: [lote] })[0].estado, "sem_par");
});

test("a regra vem antes do título de mesmo valor, e a baixa feita à mão vem antes da regra", () => {
  const tarifa: RegraDoMotor = { id: "g1", padrao: "TAR", centro: "04 · Tarifa bancária", criadaEm: "27/10/2026", usos: 44 };
  const res = casar([mov(0, -250, "TAR PIX PGTO FORNEC - MESMA INST"), mov(1, -250)], {
    ...vazio,
    titulos: [titulo("a", 250)],
    regras: [tarifa],
  });
  assert.equal(res[0].estado, "regra");
  assert.equal(res[1].titulo?.id, "a");
  const l: LancamentoDoMotor = { id: "l1", data: "2026-10-19", valor: -250, descricao: "Tarifa lançada à mão" };
  const manual = casar([mov(0, -250, "TAR PIX PGTO FORNEC - MESMA INST")], { ...vazio, lancamentos: [l], regras: [tarifa] });
  assert.equal(manual[0].estado, "ja_lancado");
});

test("\"PIX DEVOLVIDO\" também é devolução: a saída do mesmo dia vira o par", () => {
  const res = casar([mov(0, -4200, "PIX ENVIADO", "2026-10-02"), mov(1, 4200, "PIX DEVOLVIDO", "2026-10-02")], vazio);
  assert.deepEqual(res.map((r) => r.estado), ["par", "par"]);
});

test("a baixa feita à mão com juros conta pelo total que saiu da conta", () => {
  const l: LancamentoDoMotor = { id: "l1", data: "2026-10-19", valor: -1050, juros: 50, descricao: "PP 1/1" };
  const res = casar([mov(0, -1050, "PAGAMENTO DE TITULO")], { ...vazio, lancamentos: [l] });
  assert.equal(res[0].estado, "ja_lancado");
});

test("o que conta como certo: alta com centro de custo", () => {
  const com = casar([mov(0, -700)], { ...vazio, titulos: [titulo("a", 700)] })[0];
  const sem = casar([mov(0, -700)], { ...vazio, titulos: [titulo("a", 700, { centro: null })] })[0];
  assert.equal(com.confianca, "alta");
  assert.equal(ehCerto(com), true);
  assert.equal(ehCerto(sem), false);
});

test("a correção da baixa: os juros saem e o valor fica o do banco", () => {
  // O exemplo do protótipo: −516,95 com 0,36 de juros, e o banco 516,59.
  const c = correcaoDaBaixa(
    { valor: -516.95, juros: 0.36, data: "2026-10-18" },
    { valor: -516.59, data: "2026-10-19" },
    { liquido: 516.59, forma: "boleto", origem: "pp" },
  );
  assert.deepEqual(c.depois, { data: "2026-10-19", principal: 516.59, juros: 0, total: 516.59 });
  assert.deepEqual(c.antes, { data: "2026-10-18", principal: 516.59, juros: 0.36, total: 516.95 });
  // Fora do boleto e da guia, a diferença muda o valor pago.
  const pix = correcaoDaBaixa({ valor: -1000, data: "2026-10-19" }, { valor: -990, data: "2026-10-19" }, { liquido: 1000, forma: "pix", origem: "pp" });
  assert.deepEqual(pix.depois, { data: "2026-10-19", principal: 990, juros: 0, total: 990 });
});

test("sem nada no sistema, a linha fica sem correspondência, com o motivo", () => {
  const [r] = casar([mov(0, -12.34)], vazio) as ResultadoDoMotor[];
  assert.equal(r.estado, "sem_par");
  assert.equal(r.motivo, "Nenhum título ou lançamento do sistema tem esse valor neste dia.");
});

// --- A regra do mesmo dia (decisão 254) ---------------------------------------

test("o título de outro dia não casa com a linha, nem pelo valor exato", () => {
  const vespera = casar([mov(0, -3000)], { ...vazio, titulos: [titulo("a", 3000, { vencimento: "2026-10-18" })] });
  assert.equal(vespera[0].estado, "sem_par");
  const semana = casar([mov(0, -3000)], { ...vazio, titulos: [titulo("a", 3000, { vencimento: "2026-10-26" })] });
  assert.equal(semana[0].estado, "sem_par");
  // Com um do dia e outro de fora, o do dia casa sozinho, com confiança alta.
  const [r] = casar([mov(0, -3000)], { ...vazio, titulos: [titulo("fora", 3000, { vencimento: "2026-10-18" }), titulo("dia", 3000)] });
  assert.equal(r.titulo?.id, "dia");
  assert.equal(r.confianca, "alta");
});

test("a baixa feita à mão só casa no dia dela: a de dois dias antes fica de fora", () => {
  const l: LancamentoDoMotor = { id: "l1", data: "2026-10-17", valor: -250, descricao: "PP 1/1" };
  assert.equal(casar([mov(0, -250)], { ...vazio, lancamentos: [l] })[0].estado, "sem_par");
  assert.equal(casar([mov(0, -250)], { ...vazio, lancamentos: [{ ...l, data: "2026-10-19" }] })[0].estado, "ja_lancado");
  // A que diverge por centavos também só no dia.
  assert.equal(casar([mov(0, -250.5)], { ...vazio, lancamentos: [l] })[0].estado, "sem_par");
  assert.equal(casar([mov(0, -250.5)], { ...vazio, lancamentos: [{ ...l, data: "2026-10-19" }] })[0].estado, "divergencia");
});

test("a soma da mesma contraparte vai até 6 títulos do dia, e ignora o de outro dia", () => {
  const seis = [100, 200, 300, 400, 500, 600].map((v, i) => titulo(`t${i}`, v));
  const [r] = casar([mov(0, -2100)], { ...vazio, titulos: seis });
  assert.equal(r.estado, "combinacao");
  assert.equal(r.titulos?.length, 6);
  const sete = [...seis, titulo("t6", 700)];
  assert.equal(casar([mov(0, -2800)], { ...vazio, titulos: sete })[0].estado, "sem_par");
  // Dois do dia somam; o terceiro, de outro dia, não entra na conta.
  const [m] = casar([mov(0, -500)], { ...vazio, titulos: [titulo("a", 200), titulo("b", 300, { vencimento: "2026-10-20" })] });
  assert.equal(m.estado, "sem_par");
});

test("a correção da baixa só cabe com o banco igual ou menor, ou no boleto de PP e de avulsa", () => {
  const pix = { valor: -800, forma: "pix", origem: "pp_baixa" };
  assert.equal(correcaoDaBaixaCabe(pix, { valor: -799.4 }), true);
  assert.equal(correcaoDaBaixaCabe(pix, { valor: -800 }), true);
  // O banco debitou a mais fora do boleto: é outro pagamento, não correção.
  assert.equal(correcaoDaBaixaCabe(pix, { valor: -800.6 }), false);
  // No boleto, a diferença a mais vira juros.
  assert.equal(correcaoDaBaixaCabe({ valor: -800, forma: "boleto", origem: "pp_baixa" }, { valor: -800.6 }), true);
  assert.equal(correcaoDaBaixaCabe({ valor: -800, forma: "boleto", origem: "titulo_baixa" }, { valor: -800.6 }), false);
  // Os juros já lançados não contam no principal.
  assert.equal(correcaoDaBaixaCabe({ valor: -850, juros: 50, forma: "pix", origem: "pp_baixa" }, { valor: -810 }), false);
});

// --- Passo 5b: o arredondamento (decisão 307, 14/12/2026) -----------------------

test("arredondamento: sem nada exato, o título a até R$ 2,00 vira sugestão média, nos dois sentidos", () => {
  const res = casar(
    [mov(0, -2449.85), mov(1, 4200.35, "TED RECEBIDA")],
    { ...vazio, titulos: [titulo("pp", 2450), titulo("nf", 4200, { lado: "receber", origem: "nf" })] },
  );
  assert.deepEqual(
    res.map((r) => [r.estado, r.confianca, r.arredondamento, r.titulo?.id, r.diferenca]),
    [
      ["diferenca", "media", true, "pp", -0.15],
      ["diferenca", "media", true, "nf", 0.35],
    ],
  );
});

test("arredondamento: passa de R$ 2,00 ou é de outro dia, não sugere", () => {
  const res = casar(
    [mov(0, -2447.5), mov(1, -1000.5)],
    { ...vazio, titulos: [titulo("a", 2450), titulo("b", 1000, { vencimento: "2026-10-20" })] },
  );
  assert.deepEqual(res.map((r) => r.estado), ["sem_par", "sem_par"]);
});

test("arredondamento: o valor exato vem antes, e entre dois perto fica o mais perto", () => {
  const exato = casar([mov(0, -1000)], { ...vazio, titulos: [titulo("perto", 1000.4), titulo("exato", 1000)] });
  assert.equal(exato[0].estado, "sugestao");
  assert.equal(exato[0].titulo?.id, "exato");
  const dois = casar([mov(0, -1000)], { ...vazio, titulos: [titulo("longe", 1001.5), titulo("perto", 1000.3)] });
  assert.equal(dois[0].titulo?.id, "perto");
  assert.match(dois[0].motivo ?? "", /Há 2 títulos perto/);
});

test("arredondamento: origem que não arredonda (imposto, desembolso) fica de fora", () => {
  const res = casar([mov(0, -500.2)], { ...vazio, titulos: [titulo("d", 500, { origem: "desembolso" })] });
  assert.equal(res[0].estado, "sem_par");
});

// Decisão 311: a diferença do banco na folha só é retenção com a NF anexada.
test("retencaoQueExplica: folha com NF explica o ISS de 2%; sem NF, não", async () => {
  const { retencaoQueExplica } = await import("./motor");
  const base = { retencao: 0, baixado: 0, origem: "folha", valor: 5000 };
  const comNf = retencaoQueExplica({ ...base, comNf: true }, 4900);
  assert.ok(comNf);
  assert.equal(comNf?.retidos.ISS, 100);
  assert.equal(retencaoQueExplica({ ...base, comNf: false }, 4900), null);
  assert.equal(retencaoQueExplica(base, 4900), null);
});

// --- Decisão 326: o CNPJ pela raiz e o título de outra data -------------------

test("326: a TED da matriz paga a nota da filial em outra data: sugestão média, nunca alta", () => {
  // 11.222.333/0001-81 (matriz) e a filial 0002: a mesma raiz.
  const t = titulo("nf", 70000.46, { lado: "receber", origem: "nf", vencimento: "2026-12-21", cnpj: "11222333000262" });
  const [r] = casar([mov(0, 70000.46, "TED-CONC 11222333000181 CLIENTE", "2026-12-11")], { ...vazio, titulos: [t] });
  assert.equal(r.estado, "sugestao");
  assert.equal(r.titulo?.id, "nf");
  assert.equal(r.confianca, "media");
  assert.match(r.motivo ?? "", /outro estabelecimento da mesma empresa/);
  assert.match(r.motivo ?? "", /previsão 10 dias depois do banco/);
});

test("326: sem CNPJ no histórico, ou de outra empresa, o título de outra data continua de fora", () => {
  const t = titulo("nf", 5000, { lado: "receber", origem: "nf", vencimento: "2026-12-21", cnpj: "11.222.333/0001-81" });
  const semCnpj = casar([mov(0, 5000, "TED RECEBIDA CLIENTE", "2026-12-11")], { ...vazio, titulos: [t] });
  assert.equal(semCnpj[0].estado, "sem_par");
  const outra = casar([mov(0, 5000, "TED RECEBIDA 00000000000191 OUTRO", "2026-12-11")], { ...vazio, titulos: [t] });
  assert.equal(outra[0].estado, "sem_par");
});

test("326: entre dois títulos da mesma empresa e do mesmo valor, o de data mais perto, e o empate pede conferência", () => {
  const a = titulo("longe", 900, { lado: "receber", origem: "nf", vencimento: "2026-12-30", cnpj: "11222333000181" });
  const b = titulo("perto", 900, { lado: "receber", origem: "nf", vencimento: "2026-12-14", cnpj: "11222333000181" });
  const [r] = casar([mov(0, 900, "TED RECEBIDA 11222333000181", "2026-12-11")], { ...vazio, titulos: [a, b] });
  assert.equal(r.titulo?.id, "perto");
  assert.equal(r.empate, 1);
  assert.equal(r.confianca, "media");
});

test("326: no dia, a filial conta como o CNPJ do cliente (mesmos pontos da matriz)", () => {
  const t = titulo("pp", 1200, { vencimento: "2026-10-19", cnpj: "11222333000262" });
  const [r] = casar([mov(0, -1200, "PIX ENVIADO 11222333000181", "2026-10-19")], { ...vazio, titulos: [t] });
  assert.equal(r.estado, "sugestao");
  assert.equal(r.confianca, "alta");
  assert.match(r.motivo ?? "", /mesma empresa/);
});

test("326: o CNPJ alfanumérico do histórico vale só com o dígito verificador certo", () => {
  assert.equal(cnpjValido("11222333000181"), true);
  assert.equal(cnpjValido("12ABC34501DE35"), true);
  assert.equal(cnpjValido("12ABC34501DE36"), false);
  assert.equal(cnpjDoHistorico("PIX RECEBIDO 12ABC34501DE35 CLIENTE"), "12ABC34501DE35");
  assert.equal(cnpjDoHistorico("PIX RECEBIDO 12ABC34501DE36 CLIENTE"), null);
  assert.equal(cnpjDoHistorico("TED 11222333000181"), "11222333000181");
  assert.equal(raizDoDocumento(documentoLimpo("12.ABC.345/01DE-35")), "12ABC345");
  assert.equal(mesmaEmpresa("12ABC34501DE35", documentoLimpo("12.abc.345/0002-00")), true);
});
