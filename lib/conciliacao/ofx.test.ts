/**
 * Testes da leitura do OFX e da impressão digital (decisão 198), com o
 * arquivo de exemplo do protótipo "Conciliação com o banco".
 *
 * Rode com:  node --import tsx --test lib/conciliacao/ofx.test.ts
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  arquivoEhDaConta,
  bancoDoArquivoConfere,
  contaTemNumero,
  diasParaReconhecer,
  digitais,
  fitidEstavel,
  formaNoBanco,
  lerOfx,
  mesmoFitid,
  normalizar,
  reescritasPeloBanco,
  rotuloDoBanco,
  valorOfx,
  type LinhaJaImportada,
} from "./ofx";

const PROTOTIPO = "../../docs/handoffs/2026-10-21-conciliacao-com-o-banco/prototipo/src/data.js";

async function exemplo(): Promise<string> {
  const dados = (await import(PROTOTIPO)) as { ofxDeExemplo: (horario: string) => string };
  return dados.ofxDeExemplo("091923").replace("__SALDO__", "1029764,73");
}

test("o exemplo do Santander: SGML, vírgula decimal, LEDGERBAL e DTSERVER", async () => {
  const ofx = lerOfx(await exemplo());
  assert.equal(ofx.movimentos.length, 58);
  assert.equal(ofx.bancoId, "033");
  assert.equal(ofx.conta, "0001130000013");
  assert.equal(ofx.geradoEm, "2026-10-20");
  assert.equal(ofx.geradoHora, "09:19");
  assert.equal(ofx.geradoInstante, "2026-10-20T09:19:23-03:00");
  assert.equal(ofx.saldoBanco, 1029764.73);
  assert.equal(ofx.fim, "2026-10-19");
  // Vírgula decimal e sinal.
  assert.ok(ofx.movimentos.every((m) => Number.isFinite(m.valor) && m.valor !== 0));
  assert.ok(ofx.movimentos.some((m) => m.valor < 0) && ofx.movimentos.some((m) => m.valor > 0));
  assert.ok(ofx.movimentos.every((m) => m.data === "2026-10-19"));
});

test("a segunda importação do mesmo dia não acrescenta linhas", async () => {
  const texto = await exemplo();
  const a = digitais(lerOfx(texto).movimentos, "conta-1");
  const b = digitais(lerOfx(texto.replace("091923", "114012")).movimentos, "conta-1");
  assert.equal(new Set(a).size, 58);
  assert.deepEqual(b.filter((d) => !a.includes(d)), []);
});

test("linhas iguais no mesmo dia: a posição entre os iguais as separa", () => {
  const m = { data: "2026-10-19", valor: -3000, historico: "PIX ENVIADO" };
  const d = digitais([m, { ...m }, { ...m, historico: "pix  enviado" }], "c");
  assert.deepEqual(d, ["c|2026-10-19|-300000|PIX ENVIADO|1", "c|2026-10-19|-300000|PIX ENVIADO|2", "c|2026-10-19|-300000|PIX ENVIADO|3"]);
});

test("a digital é da conta: a mesma linha em outra conta é outra", () => {
  const m = [{ data: "2026-10-19", valor: -10, historico: "TAR PACOTE" }];
  assert.notEqual(digitais(m, "a")[0], digitais(m, "b")[0]);
});

test("o valor com vírgula, com ponto e com os dois", () => {
  assert.equal(valorOfx("-1920,00"), -1920);
  assert.equal(valorOfx("-1920.00"), -1920);
  assert.equal(valorOfx("1.234,56"), 1234.56);
  assert.equal(valorOfx("1,234.56"), 1234.56);
  assert.equal(valorOfx(""), 0);
  assert.equal(valorOfx(null), 0);
});

test("OFX em XML 2.x, sem DTSERVER e sem fuso", () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?><?OFX OFXHEADER="200" VERSION="211"?>
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>BRL</CURDEF>
<BANKACCTFROM><BANKID>341</BANKID><ACCTID>1234567890</ACCTID></BANKACCTFROM>
<BANKTRANLIST><DTSTART>20261001</DTSTART><DTEND>20261002</DTEND>
<STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20261001120000</DTPOSTED><TRNAMT>-150.25</TRNAMT><FITID>1</FITID><MEMO>Pagamento de título</MEMO></STMTTRN>
<STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20261002</DTPOSTED><TRNAMT>300.00</TRNAMT><FITID>2</FITID><NAME>TED RECEBIDA</NAME></STMTTRN>
</BANKTRANLIST><LEDGERBAL><BALAMT>1149.75</BALAMT><DTASOF>20261002</DTASOF></LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
  const ofx = lerOfx(xml);
  assert.equal(ofx.movimentos.length, 2);
  assert.equal(ofx.movimentos[0].valor, -150.25);
  assert.equal(ofx.movimentos[0].historico, "Pagamento de título");
  assert.equal(ofx.movimentos[1].historico, "TED RECEBIDA");
  assert.equal(ofx.geradoEm, null);
  assert.equal(ofx.geradoHora, null);
  assert.equal(ofx.saldoBanco, 1149.75);
  assert.equal(ofx.saldoEm, "2026-10-02");
});

test("linha depois do DTEND: o fim do período vai até a última linha", () => {
  const sgml = `<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>BRL
<BANKACCTFROM><BANKID>033<ACCTID>0001130000013</BANKACCTFROM>
<BANKTRANLIST><DTSTART>20261001000000[-3:GMT]<DTEND>20261031000000[-3:GMT]
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261030000000[-3:GMT]<TRNAMT>-10,00<FITID>1<MEMO>TARIFA</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261103000000[-3:GMT]<TRNAMT>25000,00<FITID>2<MEMO>PIX RECEBIDO</STMTTRN>
</BANKTRANLIST><LEDGERBAL><BALAMT>24990,00<DTASOF>20261103121703[-3:GMT]</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
  const ofx = lerOfx(sgml);
  assert.equal(ofx.inicio, "2026-10-01");
  assert.equal(ofx.fim, "2026-11-03");
  assert.equal(ofx.saldoEm, "2026-11-03");
  // Sem linha depois do DTEND, o fim é o do arquivo.
  assert.equal(lerOfx(sgml.replace("20261103000000", "20261031000000")).fim, "2026-10-31");
});

test("o histórico normalizado: sem acento, maiúsculas, espaços juntados", () => {
  assert.equal(normalizar("  Pagamento  de título "), "PAGAMENTO DE TITULO");
});

test("o banco do arquivo confere com o do cadastro", () => {
  assert.equal(bancoDoArquivoConfere("033", "Santander"), true);
  assert.equal(bancoDoArquivoConfere("033", "Bradesco"), false);
  assert.equal(bancoDoArquivoConfere("999", "Banco Teste"), true);
  assert.equal(rotuloDoBanco("033"), "033 · Santander");
  assert.equal(rotuloDoBanco("1"), "001 · Banco do Brasil");
});

test("a conta do arquivo: agência + conta com o dígito, ou o final da conta", () => {
  const conta = { agencia: "0001", numero_conta: "13000001", numero_conta_dv: "3" };
  assert.equal(arquivoEhDaConta("0001130000013", conta), true);
  assert.equal(arquivoEhDaConta("130000013", conta), true);
  assert.equal(arquivoEhDaConta("0001-13000001-3", conta), true);
  assert.equal(arquivoEhDaConta("0001130000099", conta), false);
  assert.equal(arquivoEhDaConta("", conta), false);
  // Sem número no cadastro, nada se reconhece.
  assert.equal(arquivoEhDaConta("0001130000013", { agencia: "0001", numero_conta: null, numero_conta_dv: null }), false);
  assert.equal(contaTemNumero({ numero_conta: "123", numero_conta_dv: null }), false);
  assert.equal(contaTemNumero({ numero_conta: "123", numero_conta_dv: "4" }), true);
});

// ---------------------------------------------------------------------------
// A linha que o Santander reescreve entre o extrato do dia e o definitivo
// (05/12/2026). O caso de 16/11, com agência e convênio fictícios.
// ---------------------------------------------------------------------------

const CONTA = "conta-1";
const SUF = "0001.0000000001";

type Mov = { data: string; valor: number; historico: string; documento: string };

/** As linhas do sistema como a importação as gravou: digital do arquivo de onde vieram. */
function gravadas(movs: Mov[], prefixo: string): LinhaJaImportada[] {
  const d = digitais(movs, CONTA);
  return movs.map((m, i) => ({
    id: `${prefixo}-${i}`,
    digital: d[i],
    data: m.data,
    valor: m.valor,
    historico: m.historico,
    documento: m.documento,
    fitid: null,
  }));
}

/** O que entraria de novo: as linhas do arquivo cuja digital (depois do reconhecimento) não está no sistema. */
function novas(arquivo: Mov[], sistema: LinhaJaImportada[]): { novas: number[]; reconhecidas: Map<number, LinhaJaImportada> } {
  const marcas = digitais(arquivo, CONTA);
  const reconhecidas = reescritasPeloBanco(arquivo, marcas, sistema);
  const existe = new Set(sistema.map((l) => l.digital));
  const finais = marcas.map((m, i) => reconhecidas.get(i)?.digital ?? m);
  return { novas: finais.flatMap((d, i) => (existe.has(d) ? [] : [i])), reconhecidas };
}

const DIA_16: Mov[] = [
  { data: "2026-11-16", valor: -200000, historico: "PAGFOR PIX MESMA INST-DIFERENT TIT D - 000001", documento: "031116" },
  { data: "2026-11-16", valor: -5000, historico: "PAGFOR PIX OUTRA INST- DIFEREN TIT D - 000001", documento: "031116" },
  { data: "2026-11-16", valor: -4685.34, historico: "PAGAMENTO DE TITULO B - 000001", documento: "311116" },
];
const DEFINITIVO_16: Mov[] = [
  { data: "2026-11-16", valor: -200000, historico: `PAGFOR PIX MESMA INST-DIFERENT TIT ${SUF}`, documento: "031116" },
  { data: "2026-11-16", valor: -5000, historico: `PAGFOR PIX OUTRA INST- DIFEREN TIT ${SUF}`, documento: "031116" },
  { data: "2026-11-16", valor: -4685.34, historico: `PAGAMENTO DE TITULO ${SUF}`, documento: "311116" },
];

test("a provisória e a definitiva: o começo do histórico é o mesmo", () => {
  assert.deepEqual(formaNoBanco("PAGFOR PIX MESMA INST-DIFERENT TIT D - 000001"), { base: "PAGFOR PIX MESMA INST-DIFERENT TIT", forma: "provisoria" });
  assert.deepEqual(formaNoBanco(`Pagfor Pix Mesma Inst-Diferent Tit ${SUF}`), { base: "PAGFOR PIX MESMA INST-DIFERENT TIT", forma: "definitiva" });
  assert.deepEqual(formaNoBanco("PAGAMENTO DE TITULO B - 000001"), { base: "PAGAMENTO DE TITULO", forma: "provisoria" });
  // O lote de vários pagamentos é a soma deles: não é a provisória de uma linha.
  assert.equal(formaNoBanco("PAGFOR PIX OUTRA INST- DIFEREN TIT D - 000038"), null);
  assert.equal(formaNoBanco("PIX ENVIADO FORNECEDOR 001 EXEMPLO"), null);
  assert.equal(formaNoBanco("TAR PACOTE"), null);
});

test("16/11: o extrato definitivo não traz de novo as 3 linhas do extrato do dia", () => {
  const sistema = gravadas(DIA_16, "dia");
  const r = novas(DEFINITIVO_16, sistema);
  assert.deepEqual(r.novas, []);
  assert.deepEqual([...r.reconhecidas.entries()].map(([i, l]) => [i, l.id]).sort(), [[0, "dia-0"], [1, "dia-1"], [2, "dia-2"]]);
});

test("o caminho de volta: o extrato do dia importado depois do definitivo", () => {
  const r = novas(DIA_16, gravadas(DEFINITIVO_16, "def"));
  assert.deepEqual(r.novas, []);
  assert.equal(r.reconhecidas.size, 3);
});

test("importar o definitivo de novo não reconhece nada a mais", () => {
  // O sistema já tem as duas formas (como a produção de hoje): a definitiva
  // existe pela digital, e a provisória sobra sem par.
  const sistema = [...gravadas(DIA_16, "dia"), ...gravadas(DEFINITIVO_16, "def")];
  const r = novas(DEFINITIVO_16, sistema);
  assert.deepEqual(r.novas, []);
  assert.equal(r.reconhecidas.size, 0);
});

test("o extrato do dia de novo: a provisória é reconhecida pela digital, como sempre", () => {
  const r = novas(DIA_16, gravadas(DIA_16, "dia"));
  assert.deepEqual(r.novas, []);
  assert.equal(r.reconhecidas.size, 0);
});

test("PIX iguais no mesmo dia: cada linha do sistema reconhece uma só", () => {
  const pix = (forma: "dia" | "def"): Mov => ({
    data: "2026-11-16",
    valor: -350,
    historico: forma === "dia" ? "PAGFOR PIX OUTRA INST- DIFEREN TIT D - 000001" : `PAGFOR PIX OUTRA INST- DIFEREN TIT ${SUF}`,
    documento: "031116",
  });
  // O extrato do dia saiu às 18h50 com 2; o definitivo tem os 5 do dia.
  const sistema = gravadas([pix("dia"), pix("dia")], "dia");
  const r = novas([pix("def"), pix("def"), pix("def"), pix("def"), pix("def")], sistema);
  assert.equal(r.reconhecidas.size, 2);
  assert.equal(r.novas.length, 3);
  // A mesma conta, de novo: o que entrou é reconhecido pela digital, e as 2 do dia continuam valendo por 2.
  const depois = [...sistema, ...gravadas([pix("def"), pix("def"), pix("def"), pix("def"), pix("def")], "def").filter((_, i) => r.novas.includes(i))];
  assert.deepEqual(novas([pix("def"), pix("def"), pix("def"), pix("def"), pix("def")], depois).novas, []);
});

test("o que não é reescrita entra como sempre", () => {
  const sistema = gravadas(DIA_16, "dia");
  const outros: Mov[] = [
    // Outro dia.
    { ...DEFINITIVO_16[0], data: "2026-11-17" },
    // Outro valor.
    { ...DEFINITIVO_16[1], valor: -5000.01 },
    // Outro documento.
    { ...DEFINITIVO_16[2], documento: "311117" },
    // Outro começo: o PIX da MESMA instituição não é a provisória do da OUTRA.
    { ...DEFINITIVO_16[1], historico: `PAGFOR PIX MESMA INST-DIFERENT TIT ${SUF}` },
  ];
  const r = novas(outros, sistema);
  assert.equal(r.reconhecidas.size, 0);
  assert.equal(r.novas.length, 4);
});

test("o documento zerado do extrato-pj não impede o reconhecimento", () => {
  const sistema = gravadas([{ ...DIA_16[0], documento: "031116" }], "dia");
  const r = novas([{ ...DEFINITIVO_16[0], documento: "00000000" }], sistema);
  assert.equal(r.reconhecidas.size, 1);
  assert.deepEqual(r.novas, []);
});

test("a linha do sistema que o próprio arquivo traz não reconhece outra", () => {
  // O arquivo traz a provisória (já gravada) e uma definitiva do mesmo valor:
  // são dois pagamentos, e a definitiva entra.
  const sistema = gravadas([DIA_16[1]], "dia");
  const r = novas([DIA_16[1], DEFINITIVO_16[1]], sistema);
  assert.equal(r.reconhecidas.size, 0);
  assert.deepEqual(r.novas, [1]);
});

test("os dias a ler: provisória no arquivo, ou provisória no sistema num dia com definitiva no arquivo", () => {
  const arquivo = [
    { data: "2026-11-16", historico: `PAGFOR PIX MESMA INST-DIFERENT TIT ${SUF}` },
    { data: "2026-11-17", historico: "PAGFOR PIX MESMA INST-DIFERENT TIT D - 000001" },
    { data: "2026-11-18", historico: "TAR PACOTE" },
  ];
  assert.deepEqual(diasParaReconhecer(arquivo, []), ["2026-11-17"]);
  assert.deepEqual(diasParaReconhecer(arquivo, [{ data: "2026-11-16", historico: "PAGAMENTO DE TITULO B - 000001" }]), ["2026-11-16", "2026-11-17"]);
  // A provisória do sistema num dia sem definitiva no arquivo não pede leitura.
  assert.deepEqual(diasParaReconhecer(arquivo, [{ data: "2026-11-18", historico: "PAGAMENTO DE TITULO B - 000001" }]), ["2026-11-17"]);
});

// ---------------------------------------------------------------------------
// O BB, cujo FITID não muda entre um download e outro (16/12/2026): o resgate
// do Rende Fácil de 03/12 com outro histórico no extrato de 16/12.
// ---------------------------------------------------------------------------

type MovBB = { data: string; valor: number; historico: string; fitid: string };

function gravadasBB(movs: MovBB[], prefixo: string): LinhaJaImportada[] {
  const d = digitais(movs, CONTA);
  return movs.map((m, i) => ({ id: `${prefixo}-${i}`, digital: d[i], data: m.data, valor: m.valor, historico: m.historico, documento: null, fitid: m.fitid }));
}

function novasBB(arquivo: MovBB[], sistema: LinhaJaImportada[]): { novas: number[]; reconhecidas: Map<number, LinhaJaImportada> } {
  const marcas = digitais(arquivo, CONTA);
  const reconhecidas = mesmoFitid(arquivo, marcas, sistema);
  const existe = new Set(sistema.map((l) => l.digital));
  const finais = marcas.map((m, i) => reconhecidas.get(i)?.digital ?? m);
  return { novas: finais.flatMap((d, i) => (existe.has(d) ? [] : [i])), reconhecidas };
}

const BB_04_12: MovBB[] = [
  { data: "2026-12-03", valor: -100000, historico: "PIX - ENVIADO - 03/12 18:14 FORNECEDOR 001 EXEMPLO", fitid: "20261203110000000" },
  { data: "2026-12-03", valor: 100000, historico: "BB RENDE FÁCIL", fitid: "20261203010000000" },
];
const BB_16_12: MovBB[] = [
  { data: "2026-12-03", valor: -100000, historico: "PIX - ENVIADO - 03/12 18:14 FORNECEDOR 001 EXEMPLO", fitid: "20261203110000000" },
  { data: "2026-12-03", valor: 100000, historico: "BB RENDE FÁCIL - RENDE FACIL", fitid: "20261203010000000" },
  { data: "2026-12-04", valor: -180, historico: "PIX - ENVIADO - 04/12 19:31 FORNECEDOR 002 EXEMPLO", fitid: "20261204118000" },
];

test("o FITID estável é o do Banco do Brasil", () => {
  assert.equal(fitidEstavel("001"), true);
  assert.equal(fitidEstavel("1"), true);
  assert.equal(fitidEstavel("033"), false);
  assert.equal(fitidEstavel(""), false);
});

test("16/12: o resgate de 03/12 com outro histórico não entra de novo", () => {
  const r = novasBB(BB_16_12, gravadasBB(BB_04_12, "d04"));
  assert.deepEqual(r.novas, [2]);
  assert.deepEqual([...r.reconhecidas.entries()].map(([i, l]) => [i, l.id]), [[1, "d04-1"]]);
});

test("BB: importar o mesmo arquivo de novo não reconhece nada a mais", () => {
  const r = novasBB(BB_16_12, gravadasBB(BB_16_12, "d16"));
  assert.deepEqual(r.novas, []);
  assert.equal(r.reconhecidas.size, 0);
});

test("BB: PIX iguais no mesmo dia têm o mesmo FITID, e cada linha do sistema reconhece uma só", () => {
  const pix = (h: string): MovBB => ({ data: "2026-12-11", valor: -240, historico: h, fitid: "20261211124000" });
  // O sistema tem 1; o arquivo traz o mesmo com outro texto e mais um igual de verdade.
  const r = novasBB([pix("PIX ENVIADO B"), pix("PIX ENVIADO C")], gravadasBB([pix("PIX ENVIADO A")], "s"));
  assert.equal(r.reconhecidas.size, 1);
  assert.equal(r.novas.length, 1);
});

test("BB: a linha do sistema que o próprio arquivo traz não reconhece outra", () => {
  const pix = (h: string): MovBB => ({ data: "2026-12-11", valor: -240, historico: h, fitid: "20261211124000" });
  // O arquivo traz a linha já gravada (A) e outra do mesmo valor (B): são dois PIX.
  const r = novasBB([pix("PIX ENVIADO A"), pix("PIX ENVIADO B")], gravadasBB([pix("PIX ENVIADO A")], "s"));
  assert.equal(r.reconhecidas.size, 0);
  assert.deepEqual(r.novas, [1]);
});

test("BB: sem FITID, ou com outro dia ou valor, nada se reconhece", () => {
  const sistema = gravadasBB(BB_04_12, "d04");
  const outros: MovBB[] = [
    { ...BB_16_12[1], fitid: "" },
    { ...BB_16_12[1], data: "2026-12-04" },
    { ...BB_16_12[1], valor: 100000.01 },
  ];
  const r = novasBB(outros, sistema);
  assert.equal(r.reconhecidas.size, 0);
  assert.equal(r.novas.length, 3);
});

test("BB: a linha que outra regra já usou não é usada de novo", () => {
  const sistema = gravadasBB(BB_04_12, "d04");
  const marcas = digitais(BB_16_12, CONTA);
  assert.equal(mesmoFitid(BB_16_12, marcas, sistema, new Set(["d04-1"])).size, 0);
});
