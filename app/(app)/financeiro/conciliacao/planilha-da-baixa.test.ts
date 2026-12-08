import { test } from "node:test";
import assert from "node:assert/strict";
import type { LinhaDoBanco } from "./banco-dados";
import { linhasDaPlanilhaDaBaixa, nomesDoTexto, numeroDaPP } from "./planilha-da-baixa";

function linha(id: string, data: string, valor: number, historicos: Array<{ valor: number; descricao: string; fornecedor?: string }>, extra: Partial<LinhaDoBanco> = {}): LinhaDoBanco {
  return {
    id,
    digital: id,
    data,
    valor,
    historico: "PAGFOR PIX OUTRA INST",
    tipo: null,
    documento: null,
    ordem: 1,
    conciliada: true,
    ignorada: null,
    resolvidaSozinha: null,
    semAuto: false,
    avaliada: true,
    ligados: [],
    conciliadaComo: "historico",
    grupo: null,
    datasTrocadas: [],
    correcao: null,
    regraId: null,
    transferenciaId: null,
    historicos: historicos.map((h, i) => ({ id: `${id}-h${i}`, job: null, ...h })),
    ...extra,
  } as LinhaDoBanco;
}

test("o número da PP em qualquer forma", () => {
  assert.equal(numeroDaPP("PP PP-01641 1/1 — Verba de produção"), "1641");
  assert.equal(numeroDaPP("PP01641 - Verba"), "1641");
  assert.equal(numeroDaPP("PP 1641"), "1641");
  assert.equal(numeroDaPP("Avulsa · Folha 11/2026 · 13º Salário"), null);
});

test("a folha: só a linha do mesmo favorecido, até 3 dias, ligada só à planilha", () => {
  const baixa = { data: "2026-11-30", valor: -11000, descricao: "Avulsa · Folha 11/2026 · Colaborador Alfa Exemplo · 13° Salário" };
  const linhas = [
    linha("certa", "2026-11-30", -11000, [{ valor: -11000, descricao: "Décimo Terceiro", fornecedor: "Colaborador Alfa Exemplo" }]),
    // 30/11/2026: o mesmo valor, o mesmo dia e a mesma descrição, para outra pessoa.
    linha("outra-pessoa", "2026-11-30", -11000, [{ valor: -11000, descricao: "Décimo Terceiro", fornecedor: "Colaboradora Beta Modelo" }]),
    // Um nome só em comum não basta.
    linha("so-o-primeiro-nome", "2026-11-30", -11000, [{ valor: -11000, descricao: "Décimo Terceiro", fornecedor: "Colaborador Gama" }]),
    linha("longe", "2026-12-08", -11000, [{ valor: -11000, descricao: "Décimo Terceiro", fornecedor: "Colaborador Alfa Exemplo" }]),
    linha("com-baixa", "2026-11-30", -11000, [], { conciliadaComo: "ligacao" }),
    linha("em-grupo", "2026-11-30", -11000, [{ valor: -11000, descricao: "x", fornecedor: "Colaborador Alfa Exemplo" }], { grupo: "g1" }),
    linha("mista", "2026-12-01", -11000, [{ valor: -5000, descricao: "x", fornecedor: "Colaborador Alfa Exemplo" }]),
  ];
  assert.deepEqual(linhasDaPlanilhaDaBaixa(baixa, linhas).map((l) => l.id), ["certa"]);
});

test("os nomes do texto: sem acento e sem as palavras da folha", () => {
  assert.deepEqual([...nomesDoTexto("Avulsa · Folha 11/2026 · Colaborador Alfa Exemplo · 13° Salário")], ["colaborador", "alfa", "exemplo"]);
  assert.deepEqual([...nomesDoTexto("Décimo Terceiro")], []);
});

test("a verba baixada com a data errada: a planilha cita a PP, a linha é de 10 dias antes", () => {
  const baixa = { data: "2026-12-04", valor: -600, descricao: "PP PP-01641 1/1 — Verba Operacional" };
  const linhas = [
    linha("da-pp", "2026-11-24", -600, [{ valor: -600, descricao: "PP-01641 - Verba de produção" }]),
    linha("outra-pp", "2026-11-24", -600, [{ valor: -600, descricao: "PP-01639 - Verba" }]),
  ];
  assert.deepEqual(linhasDaPlanilhaDaBaixa(baixa, linhas).map((l) => l.id), ["da-pp"]);
});

test("o PIX que voltou não é do pagamento da baixa", () => {
  const baixa = { data: "2026-12-03", valor: -8000, descricao: "Avulsa · Folha 11/2026 · Colaborador Alfa Exemplo · Serviços de Terceiros (PJ)" };
  const linhas = [
    linha("saiu", "2026-12-03", -8000, [{ valor: -8000, descricao: "Salário", fornecedor: "Colaborador Alfa Exemplo" }]),
    linha("voltou", "2026-12-03", 8000, [{ valor: 8000, descricao: "Devolução", fornecedor: "Colaborador Alfa Exemplo" }], { historico: "DEVOLUCAO DE PIX NAO EFETUADA" }),
  ];
  assert.deepEqual(linhasDaPlanilhaDaBaixa(baixa, linhas), []);
});

test("a devolução de outra pessoa, de mesmo valor, não tira a linha", () => {
  const baixa = { data: "2026-12-03", valor: -14000, descricao: "Avulsa · Folha 11/2026 · Colaborador Alfa Exemplo · Serviços de Terceiros (PJ)" };
  const linhas = [
    linha("da-pessoa", "2026-12-03", -14000, [
      { valor: -7000, descricao: "Salário", fornecedor: "Colaborador Alfa Exemplo" },
      { valor: -7000, descricao: "Salário", fornecedor: "Colaborador Alfa Exemplo" },
    ]),
    linha("devolucao-de-outro", "2026-12-03", 14000, [{ valor: 14000, descricao: "Devolução", fornecedor: "Colaboradora Beta Modelo" }], { historico: "DEVOLUCAO DE PIX NAO EFETUADA" }),
  ];
  assert.deepEqual(linhasDaPlanilhaDaBaixa(baixa, linhas).map((l) => l.id), ["da-pessoa"]);
});
