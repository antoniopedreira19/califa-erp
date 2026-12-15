/**
 * Abre o .xlsx da base dos cartões no navegador e devolve só as células
 * (decisão 316). O ExcelJS é pesado: entra por `import()`, quando a pessoa
 * escolhe o arquivo.
 */

import type { CellValue } from "exceljs";
import type { AbaLida, Celula } from "./planilha";

export const TAMANHO_MAXIMO = 10 * 1024 * 1024;

export function celulaDoExcel(v: CellValue | undefined): Celula {
  if (v === null || v === undefined) return null;
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return v;
  // O ExcelJS lê a data do Excel como UTC à meia-noite.
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  if ("error" in v) return { erro: String(v.error) };
  if ("formula" in v || "sharedFormula" in v) return celulaDoExcel(v.result as CellValue | undefined);
  if ("richText" in v) return v.richText.map((t) => t.text).join("");
  if ("text" in v) return celulaDoExcel(v.text as CellValue);
  return null;
}

export async function lerAbasDoXlsx(buffer: ArrayBuffer): Promise<AbaLida[]> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  return wb.worksheets.map((ws) => {
    const celulas: Celula[][] = [];
    ws.eachRow({ includeEmpty: false }, (row, n) => {
      const valores = row.values as CellValue[];
      const linha: Celula[] = [];
      // `row.values` começa no índice 1.
      for (let c = 1; c < valores.length; c++) linha[c - 1] = celulaDoExcel(valores[c]);
      celulas[n - 1] = linha;
    });
    return { nome: ws.name, celulas };
  });
}
