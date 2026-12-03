// Exporta em Excel os títulos selecionados na aba "Títulos a Pagar".
// Importado dinamicamente no clique pra ExcelJS não entrar no bundle da página.

import type { TituloRow } from "./titulos-pagar-list";

const FORMATO_MOEDA = '"R$" #,##0.00;-"R$" #,##0.00';
const FORMATO_DATA = "dd/mm/yyyy";

function hojeNoArquivo(): string {
  return new Date()
    .toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })
    .replace(/\//g, "-");
}

function origemLabel(r: TituloRow): string {
  return r.origem_label ?? r.origem;
}

function statusLabel(r: TituloRow): string {
  switch (r.status) {
    case "a_pagar":
      return r.baixas.length > 0 ? "Parcial" : "A pagar";
    case "pago":
      return "Pago";
    default:
      return r.status;
  }
}

function dataISOparaCelula(iso: string | null): Date | string {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d);
}

export async function exportarTitulosEmExcel(
  itens: TituloRow[],
  nomesDasEmpresas: Record<string, string>,
): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Califa ERP";
  const ws = wb.addWorksheet("Títulos a pagar", {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  ws.columns = [
    { header: "Data prevista", width: 14 },
    { header: "Origem", width: 18 },
    { header: "Descrição", width: 48 },
    { header: "Fornecedor", width: 32 },
    { header: "Job", width: 22 },
    { header: "Empresa", width: 20 },
    { header: "NF", width: 14 },
    { header: "Valor", width: 16 },
    { header: "Em aberto", width: 16 },
    { header: "Status", width: 14 },
  ];
  const cabecalho = ws.getRow(1);
  cabecalho.font = { bold: true };
  cabecalho.eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFF3F3F2" },
    };
  });

  for (const r of itens) {
    const valor = Number(r.valor) || 0;
    const baixado = Number(r.baixado) || 0;
    const aberto = Math.max(0, Math.round((valor - baixado) * 100) / 100);
    const jobTxt =
      r.job_codigo && r.job_codigo !== "—"
        ? r.job_nome
          ? `${r.job_codigo} · ${r.job_nome}`
          : r.job_codigo
        : "";
    const row = ws.addRow([
      dataISOparaCelula(r.data_pagamento),
      origemLabel(r),
      r.descricao,
      r.fornecedor_nome,
      jobTxt,
      nomesDasEmpresas[r.empresa_id] ?? "",
      r.nf_numero ?? "",
      valor,
      aberto,
      statusLabel(r),
    ]);
    row.getCell(1).numFmt = FORMATO_DATA;
    row.getCell(8).numFmt = FORMATO_MOEDA;
    row.getCell(9).numFmt = FORMATO_MOEDA;
  }

  const ultima = itens.length + 1;
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: ultima, column: 10 } };

  const totalLinha = ws.addRow([]);
  totalLinha.getCell(1).value =
    itens.length === 1 ? "Total (1 título)" : `Total (${itens.length} títulos)`;
  const cellValor = totalLinha.getCell(8);
  cellValor.value = {
    formula: `SUBTOTAL(109,H2:H${ultima})`,
    result: itens.reduce((s, i) => s + (Number(i.valor) || 0), 0),
  };
  cellValor.numFmt = FORMATO_MOEDA;
  const cellAberto = totalLinha.getCell(9);
  cellAberto.value = {
    formula: `SUBTOTAL(109,I2:I${ultima})`,
    result: itens.reduce((s, i) => {
      const v = Number(i.valor) || 0;
      const b = Number(i.baixado) || 0;
      return s + Math.max(0, Math.round((v - b) * 100) / 100);
    }, 0),
  };
  cellAberto.numFmt = FORMATO_MOEDA;
  totalLinha.font = { bold: true };

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Titulos a pagar ${hojeNoArquivo()}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
