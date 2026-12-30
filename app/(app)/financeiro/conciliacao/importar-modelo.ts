/** O Excel da importação (decisão 374): gera o modelo com as listas do
 *  cadastro e abre o arquivo preenchido. O ExcelJS só carrega no clique. */

import { ABA_DOS_LANCAMENTOS, COLUNAS, NOMES_DAS_FORMAS, TD, TETO_DA_PLANILHA, type ListasDaPlanilha } from "./importar-regras";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
/** As seis primeiras levam a cor da California: obrigatórias. */
const OBRIGATORIAS = 6;

export async function gerarModelo(l: ListasDaPlanilha): Promise<Blob> {
  const ExcelJS = (await import("exceljs")).default;
  const pasta = new ExcelJS.Workbook();
  const aba = pasta.addWorksheet(ABA_DOS_LANCAMENTOS, { views: [{ state: "frozen", ySplit: 1 }] });
  aba.columns = COLUNAS.map((c) => ({ width: c.largura }));
  const topo = aba.addRow(COLUNAS.map((c) => c.nome));
  topo.height = 24;
  topo.eachCell((c, i) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.alignment = { vertical: "middle" };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: i <= OBRIGATORIAS ? "FFE74B56" : "FF6B6B6B" } };
  });

  const regionais = [...new Set(l.empresas.flatMap((e) => e.regionais.map((r) => r.nome)))];
  const listas: Array<{ titulo: string; coluna: string; opcoes: string[] }> = [
    { titulo: "Centro de custo", coluna: "D", opcoes: l.centros.map((c) => c.rotulo) },
    { titulo: "Empresa", coluna: "E", opcoes: l.empresas.map((e) => e.nome) },
    { titulo: "Regional", coluna: "F", opcoes: [TD, ...regionais] },
    { titulo: "Conta (mesmo CNPJ)", coluna: "G", opcoes: l.contas.filter((c) => c.mesmoCnpj).map((c) => c.nome) },
    { titulo: "Forma de pagamento", coluna: "H", opcoes: NOMES_DAS_FORMAS },
  ];
  const abaListas = pasta.addWorksheet("Listas");
  abaListas.addRow(listas.map((x) => x.titulo)).font = { bold: true };
  listas.forEach((x, k) => {
    abaListas.getColumn(k + 1).width = k ? 30 : 58;
    x.opcoes.forEach((v, r) => {
      abaListas.getCell(r + 2, k + 1).value = v;
    });
  });
  for (let r = 2; r <= TETO_DA_PLANILHA + 1; r++) {
    aba.getCell(`A${r}`).numFmt = "dd/mm/yyyy";
    aba.getCell(`C${r}`).numFmt = "#,##0.00;[Red]-#,##0.00";
    listas.forEach((x, k) => {
      if (!x.opcoes.length) return;
      const col = "ABCDE"[k];
      aba.getCell(`${x.coluna}${r}`).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: [`Listas!$${col}$2:$${col}$${x.opcoes.length + 1}`],
        showErrorMessage: true,
        errorTitle: "Fora da lista",
        error: "Escolha uma opção da lista.",
      };
    });
  }

  const ajuda = pasta.addWorksheet("Como preencher");
  ajuda.columns = [{ width: 24 }, { width: 22 }, { width: 80 }, { width: 32 }];
  ajuda.addRow(["Coluna", "Obrigatória", "Como preencher", "Exemplo"]).font = { bold: true };
  COLUNAS.forEach((c) => ajuda.addRow([c.nome, c.obrigatoria, c.como, c.exemplo]));
  ajuda.addRow([]);
  ajuda.addRow(["* Pode deixar em branco e preencher na tela, várias linhas de uma vez."]);
  ajuda.addRow(["Uma planilha por conta. Preencha só a aba Lançamentos e não mude o nome das colunas."]);
  ajuda.addRow(["Ao colar do extrato, use Colar valores, para não apagar as listas."]);
  return new Blob([await pasta.xlsx.writeBuffer()], { type: XLSX });
}

/** A matriz da aba Lançamentos (ou da primeira): `[0]` é a linha 1. */
export async function abrirPlanilha(dados: ArrayBuffer): Promise<unknown[][]> {
  const ExcelJS = (await import("exceljs")).default;
  const pasta = new ExcelJS.Workbook();
  await pasta.xlsx.load(dados);
  const aba = pasta.getWorksheet(ABA_DOS_LANCAMENTOS) ?? pasta.worksheets[0];
  const celulas: unknown[][] = [];
  aba?.eachRow({ includeEmpty: true }, (linha) => {
    // `values` começa em 1 e pula as vazias.
    celulas.push(Array.from({ length: Math.max(0, linha.cellCount) }, (_, i) => linha.getCell(i + 1).value));
  });
  return celulas;
}
