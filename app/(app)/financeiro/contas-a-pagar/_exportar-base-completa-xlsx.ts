/**
 * Exportar a Base Completa (decisão 355): todos os campos do catálogo, das
 * linhas filtradas, como a base bruta que a aba é. Data vira data e valor vira
 * número no Excel, para a soma funcionar. Carregado só no clique.
 */

import type { Linha } from "../conciliacao/linhas-da-aba";
import { TELA_BASE } from "./visao/modelo";

export { baixarArquivo } from "@/lib/financeiro/exportar-xlsx";

const FORMATO_MOEDA = '"R$" #,##0.00;-"R$" #,##0.00';
const FORMATO_DATA = "dd/mm/yyyy";

export async function montarPlanilhaDaBase(e: {
  linhas: Linha[];
  hoje: string;
  filtros: Array<{ rotulo: string; valor: string }>;
}): Promise<{ arquivo: Blob; nome: string }> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Califa ERP";
  wb.created = new Date();

  const campos = TELA_BASE.campos;
  const base = wb.addWorksheet("Base Completa", { views: [{ state: "frozen", ySplit: 1 }] });
  base.columns = campos.map((c) => ({
    header: c.rotulo,
    key: c.chave,
    width: Math.max(12, Math.min(48, Math.round(c.largura / 7))),
    style: c.tipo === "valor" ? { numFmt: FORMATO_MOEDA } : c.tipo === "data" ? { numFmt: FORMATO_DATA } : {},
  }));
  base.getRow(1).font = { bold: true };
  for (const l of e.linhas) {
    base.addRow(
      Object.fromEntries(
        campos.map((c) => {
          const v = c.ler(l, e.hoje);
          if (v === null || v === "") return [c.chave, null];
          if (c.tipo === "data") {
            const [a, m, d] = String(v).slice(0, 10).split("-").map(Number);
            return [c.chave, new Date(Date.UTC(a, m - 1, d))];
          }
          return [c.chave, v];
        }),
      ),
    );
  }
  base.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: campos.length } };

  const sobre = wb.addWorksheet("Sobre a exportação");
  sobre.columns = [{ width: 28 }, { width: 80 }];
  sobre.addRow(["Exportado em", new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })]);
  sobre.addRow(["Lançamentos", e.linhas.length]);
  for (const f of e.filtros) sobre.addRow([f.rotulo, f.valor]);

  const buffer = await wb.xlsx.writeBuffer();
  const carimbo = new Date().toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" }).slice(0, 16).replace(/[-: ]/g, (x) => (x === " " ? "_" : x === ":" ? "" : "-"));
  return {
    arquivo: new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    nome: `Base_Completa_Contas_a_Pagar_${carimbo}.xlsx`,
  };
}
