import assert from "node:assert/strict";
import { test } from "node:test";
import { contaEmTexto, lerLinhaDaLista, limitesDaData, planoDoHistorico, somarLancamentos, type LancamentoDoHistorico } from "./lancamento";
import { compararComAtiva, lerPlanilhaDosCartoes, type Celula } from "./planilha";

const tipo = (id: string, codigo: string, nome: string, natureza: "entrada" | "saida" = "saida") => ({
  id,
  codigo,
  nome,
  natureza_padrao: natureza,
  ativo: true,
});
const sub = (id: string, tipo_id: string, codigo: string, nome: string, uso_especifico: string | null = null) => ({
  id,
  tipo_id,
  codigo,
  nome,
  ativo: true,
  uso_especifico,
});
const PLANO = planoDoHistorico(
  [tipo("r", "01", "Receita", "entrada"), tipo("dc", "08", "Despesa Comercial"), tipo("co", "02", "Custo Operacional")],
  [
    sub("s1", "dc", "007", "Passagem"),
    sub("s2", "dc", "001", "Alimentação"),
    sub("s3", "co", "998", "Pagamento a maior", "pagamento_a_maior"),
    sub("s4", "co", "999", "Geral (provisório)"),
  ],
);

const CABECALHO = [
  "ID_LANCAMENTO", "CARTAO_FINAL", "TITULAR", "STATUS_CARTAO", "FATURA_MES_FECHAMENTO", "FATURA_MES_VENCIMENTO",
  "DATA_COMPRA", "ESTABELECIMENTO", "PARCELA_ATUAL", "PARCELA_TOTAL", "VALOR_RS", "TIPO_LANCAMENTO", "CENTRO_CUSTO_JOB",
  "CLASSIFICACAO_OBS", "TIPO", "SUBTIPO", "SITUACAO",
];
const PADRAO: Record<string, Celula> = {
  ID_LANCAMENTO: "CC000001",
  CARTAO_FINAL: "1001",
  TITULAR: "TITULAR 001 EXEMPLO",
  STATUS_CARTAO: "Ativo",
  FATURA_MES_FECHAMENTO: "2022-12-01",
  FATURA_MES_VENCIMENTO: "2023-01-01",
  DATA_COMPRA: "2022-12-10",
  ESTABELECIMENTO: "GOL LINHAS AEREAS",
  PARCELA_ATUAL: null,
  PARCELA_TOTAL: null,
  VALOR_RS: 10.1,
  TIPO_LANCAMENTO: "Compra à vista",
  CENTRO_CUSTO_JOB: "DC",
  CLASSIFICACAO_OBS: "passagem",
  TIPO: "DC",
  SUBTIPO: "Passagem",
  SITUACAO: "Definido",
};
const linha = (t: Record<string, Celula> = {}) => CABECALHO.map((c) => ({ ...PADRAO, ...t })[c]);
const ler = (...linhas: Celula[][]) => {
  const r = lerPlanilhaDosCartoes([{ nome: "Leia-me", celulas: [["nada"]] }, { nome: "Base", celulas: [CABECALHO, ...linhas] }], PLANO);
  assert.ok(r.ok, r.ok ? "" : r.message);
  return r.leitura;
};

test("o plano tira as receitas e os subtipos de uso do sistema das escolhas", () => {
  assert.deepEqual(PLANO.map((t) => t.sigla), ["CO", "DC"]);
  assert.deepEqual(PLANO[0].escolhas.map((s) => s.nome), ["Geral (provisório)"]);
  assert.equal(PLANO[0].subtipos.length, 2);
});

test("lê o lançamento e acha a aba pelas colunas", () => {
  const l = ler(linha());
  assert.equal(l.aba, "Base");
  assert.equal(l.erros.length + l.avisos.length, 0);
  assert.equal(l.linhas[0].tipo_codigo, "08");
  assert.equal(l.linhas[0].subtipo_nome, "Passagem");
  assert.equal(l.linhas[0].tipo_sugerido, false);
});

test("a fatura que venceu antes de jan/2023 fica de fora, sem erro", () => {
  const l = ler(linha(), linha({ ID_LANCAMENTO: "CC000002", FATURA_MES_FECHAMENTO: "2022-11-01", FATURA_MES_VENCIMENTO: "2022-12-01", VALOR_RS: "x" }));
  assert.equal(l.linhas.length, 1);
  assert.equal(l.ignorados, 1);
  assert.equal(l.erros.length, 0);
});

test("sem tipo, 'Verificar' ou tipo fora do plano: entra do mesmo jeito", () => {
  const l = ler(
    linha({ TIPO: null, SUBTIPO: null }),
    linha({ ID_LANCAMENTO: "CC000002", TIPO: "Verificar", SUBTIPO: "Verificar" }),
    linha({ ID_LANCAMENTO: "CC000003", TIPO: "Estorno" }),
    linha({ ID_LANCAMENTO: "CC000004", SUBTIPO: "Sistema" }),
  );
  assert.deepEqual(l.linhas.map((x) => [x.tipo_codigo, x.subtipo_nome]), [[null, null], [null, null], [null, null], ["08", null]]);
  assert.deepEqual(l.avisos.map((a) => a.coluna), ["TIPO", "SUBTIPO"]);
  assert.equal(l.erros.length, 0);
});

test("sigla e subtipo casam sem acento nem caixa, e 'Sugerido' só vale com tipo", () => {
  const l = ler(
    linha({ TIPO: "dc", SUBTIPO: "alimentacao", SITUACAO: "Sugerido" }),
    linha({ ID_LANCAMENTO: "CC000002", TIPO: null, SUBTIPO: null, SITUACAO: "Sugerido" }),
  );
  assert.equal(l.linhas[0].subtipo_nome, "Alimentação");
  assert.deepEqual(l.linhas.map((x) => x.tipo_sugerido), [true, false]);
});

test("ID repetido, valor em texto e fatura vazia impedem a carga, com a linha do Excel", () => {
  const l = ler(
    linha(),
    linha(),
    linha({ ID_LANCAMENTO: "CC000002", VALOR_RS: "1.250,00 (ver)" }),
    linha({ ID_LANCAMENTO: "CC000003", FATURA_MES_VENCIMENTO: null }),
  );
  assert.deepEqual(l.erros.map((e) => [e.linha, e.coluna]), [[3, "ID_LANCAMENTO"], [4, "VALOR_RS"], [5, "FATURA_MES_VENCIMENTO"]]);
});

test("data impossível e erro de fórmula são avisos", () => {
  const l = ler(linha({ DATA_COMPRA: "27/05/0205", CLASSIFICACAO_OBS: { erro: "#VALUE!" } }));
  assert.equal(l.erros.length, 0);
  assert.equal(l.linhas[0].data_compra, null);
  assert.equal(l.linhas[0].observacao, null);
  assert.match(l.linhas[0].alerta ?? "", /27\/05\/0205/);
  assert.equal(l.avisos.length, 2);
});

test("a soma é em centavos", () => {
  const l = ler(...Array.from({ length: 30 }, (_, k) => linha({ ID_LANCAMENTO: `CC${k}`, VALOR_RS: 0.1 })));
  assert.equal(l.total, 3);
  assert.equal(somarLancamentos([{ valor: 0.1, tipo: "a_vista" }, { valor: 0.2, tipo: "iof" }, { valor: -0.3, tipo: "estorno" }]).total, 0);
});

test("outra planilha e coluna que falta dão mensagens diferentes", () => {
  const outra = lerPlanilhaDosCartoes([{ nome: "A", celulas: [["Nome", "Idade"]] }], PLANO);
  assert.ok(!outra.ok && outra.message.startsWith("Esta planilha não é a base"));
  const falta = lerPlanilhaDosCartoes([{ nome: "A", celulas: [CABECALHO.filter((c) => c !== "SUBTIPO")] }], PLANO);
  assert.ok(!falta.ok && falta.message.includes("SUBTIPO"));
});

const naAtiva = (t: Partial<LancamentoDoHistorico> = {}): LancamentoDoHistorico => ({
  ...lerLinhaDaLista([
    "CC000001", "1001", "TITULAR 001 EXEMPLO", "2022-12-01", "2023-01-01", "2022-12-10", "GOL LINHAS AEREAS", null, null, null,
    10.1, "a_vista", "DC", "passagem", "08", "007", false, false, "Base", 2, null, null, "2022-12-10", false,
  ]),
  ...t,
});

test("a comparação conta novos, alterados, iguais e os que saem", () => {
  const l = ler(linha(), linha({ ID_LANCAMENTO: "CC000002", VALOR_RS: 99 }), linha({ ID_LANCAMENTO: "CC000009" }));
  const m = compararComAtiva(l.linhas, [naAtiva(), naAtiva({ codigo: "CC000002" }), naAtiva({ codigo: "CC000003" })], PLANO);
  assert.deepEqual([m.novos, m.alterados, m.saem, m.iguais, m.naTela], [1, 1, 1, 1, 0]);
});

test("o que foi classificado na tela prevalece, e a divergência aparece", () => {
  const l = ler(linha(), linha({ ID_LANCAMENTO: "CC000002", ESTABELECIMENTO: "OUTRA LOJA" }));
  const m = compararComAtiva(
    l.linhas,
    [naAtiva({ naTela: true, subtipoCodigo: "001" }), naAtiva({ codigo: "CC000002", naTela: true })],
    PLANO,
  );
  assert.equal(m.naTela, 2);
  assert.deepEqual(m.conflitos.map((c) => [c.naTela, c.naPlanilha]), [["DC › Alimentação", "DC › Passagem"]]);
  assert.deepEqual(m.trocados.map((c) => c.codigo), ["CC000002"]);
  assert.equal(m.iguais, 1);
  assert.equal(contaEmTexto(PLANO, { tipoCodigo: "08", subtipoCodigo: null }), "DC › Verificar");
});

test("planilha em branco não diverge do que foi classificado na tela", () => {
  const l = ler(linha({ TIPO: null, SUBTIPO: null }), linha({ ID_LANCAMENTO: "CC000002", SUBTIPO: null }));
  const m = compararComAtiva(l.linhas, [naAtiva({ naTela: true }), naAtiva({ codigo: "CC000002", naTela: true })], PLANO);
  assert.deepEqual([m.naTela, m.conflitos.length, m.iguais], [2, 0, 2]);
});

test("a data corrigida na tela não conta como mudança da planilha", () => {
  const l = ler(linha());
  const m = compararComAtiva(l.linhas, [naAtiva({ data: "2022-12-05", dataNaTela: true })], PLANO);
  assert.deepEqual([m.alterados, m.iguais], [0, 1]);
});

test("a data da compra vai até o último dia do mês do vencimento", () => {
  assert.equal(limitesDaData("2024-02").ate, "2024-02-29");
  assert.equal(limitesDaData("2023-12").ate, "2023-12-31");
});
