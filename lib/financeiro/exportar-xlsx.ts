// O "Exportar XLSX" das listas do financeiro: o motor comum.
//
// Nasceu do de Contas a Pagar (decisão 298) e serve a Contas a Receber.
// Cada tela diz as colunas (grupo, título, tipo e de onde sai o valor) e o
// resumo; o formato é um só:
//   - dinheiro como número puro com formato R$ (a SOMA funciona);
//   - datas como data real, gravadas à meia-noite UTC (o fuso não muda o dia);
//   - cabeçalho em negrito, congelado, com filtro e cor por bloco;
//   - largura das colunas pelo conteúdo (teto de 60);
//   - aba "Sobre a exportação" com os filtros e os totais já somados.
// O ExcelJS só carrega no clique (import dinâmico).

export const FORMATO_MOEDA = '"R$" #,##0.00;-"R$" #,##0.00';
export const FORMATO_DATA = "dd/mm/yyyy";

export type TipoDaColuna = "texto" | "moeda" | "data" | "inteiro";

export interface ColunaDoXlsx<C> {
  grupo: string;
  titulo: string;
  tipo: TipoDaColuna;
  valor: (c: C) => string | number | Date | null;
}

export interface FiltroDaExportacao {
  rotulo: string;
  valor: string;
}

export const r2 = (n: number) => Math.round(n * 100) / 100;

/** Data ISO → Date em UTC: o Excel lê o dia certo, sem o fuso deslocar. */
export function dataDoXlsx(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d));
}

export function simNao(v: boolean | null | undefined): string {
  return v == null ? "" : v ? "Sim" : "Não";
}

/** "AAAA-MM" → "MM/AAAA". */
export function competenciaDoXlsx(iso: string | null | undefined): string {
  if (!iso) return "";
  const [y, m] = iso.split("-");
  return `${m}/${y}`;
}

/** <prefixo>_2026-12-04_1530.xlsx, na hora de Brasília. */
export function nomeDoArquivo(prefixo: string, agora = new Date()): string {
  const p = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(agora);
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return `${prefixo}_${v("year")}-${v("month")}-${v("day")}_${v("hour")}${v("minute")}.xlsx`;
}

/** Tons claros por grupo, só no cabeçalho: ajudam a achar o bloco. */
export const COR_DO_GRUPO: Record<string, string> = {
  Identificação: "FFF3F3F2",
  Datas: "FFEFF4FB",
  Valores: "FFEEF6F1",
  Vínculos: "FFFBF3EA",
  Fornecedor: "FFF4F0FA",
  Cliente: "FFF4F0FA",
  Pagamento: "FFF4F0FA",
  Recebimento: "FFF4F0FA",
  Auditoria: "FFF1F1F1",
};

export async function montarXlsx<C>(e: {
  aba: string;
  colunas: Array<ColunaDoXlsx<C>>;
  linhas: C[];
  /** Linhas da aba "Sobre a exportação". `{ total: titulo }` soma a coluna. */
  sobre: Array<[string, string | number | { total: string }]>;
  prefixo: string;
}): Promise<{ arquivo: Blob; nome: string }> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Califa ERP";
  wb.created = new Date();
  const ws = wb.addWorksheet(e.aba, { views: [{ state: "frozen", ySplit: 1 }] });
  const cols = e.colunas;

  ws.columns = cols.map((c) => ({ header: c.titulo, width: 12 }));
  const cab = ws.getRow(1);
  cab.font = { bold: true, color: { argb: "FF282828" } };
  cab.alignment = { vertical: "middle", wrapText: true };
  cab.height = 30;
  cols.forEach((c, i) => {
    const cell = cab.getCell(i + 1);
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COR_DO_GRUPO[c.grupo] ?? "FFF3F3F2" } };
    cell.border = { bottom: { style: "thin", color: { argb: "FFBDBDBD" } } };
  });

  const somas = new Map<string, number>();
  for (const ctx of e.linhas) {
    const valores = cols.map((c) => {
      const v = c.valor(ctx);
      return v === "" ? null : v;
    });
    const row = ws.addRow(valores);
    cols.forEach((c, i) => {
      const cell = row.getCell(i + 1);
      if (c.tipo === "moeda") {
        cell.numFmt = FORMATO_MOEDA;
        const v = valores[i];
        if (typeof v === "number") somas.set(c.titulo, (somas.get(c.titulo) ?? 0) + v);
      } else if (c.tipo === "data") cell.numFmt = FORMATO_DATA;
      else if (c.tipo === "inteiro") cell.numFmt = "0";
    });
  }
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: e.linhas.length + 1, column: cols.length } };

  cols.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    let maior = 0;
    col.eachCell({ includeEmpty: false }, (cell, linha) => {
      if (linha === 1) return;
      const v = cell.value;
      const n = v instanceof Date
        ? 10
        : typeof v === "number"
          ? c.tipo === "moeda"
            ? 4 + v.toFixed(2).length + Math.floor(Math.abs(Math.trunc(v)).toString().length / 3)
            : String(v).length
          : String(v ?? "").length;
      if (n > maior) maior = n;
    });
    const cabecalho = Math.min(c.titulo.length, 18); // o cabeçalho quebra linha
    col.width = Math.max(8, Math.min(60, Math.max(maior, cabecalho) + 2));
  });

  // Os totais vão como número já somado, nunca como fórmula (decisão 298,
  // item 8): leitor que não recalcula mostrava a célula vazia.
  const info = wb.addWorksheet("Sobre a exportação");
  info.columns = [{ width: 30 }, { width: 70 }];
  for (const [k, v] of e.sobre) {
    const total = typeof v === "object";
    const r = info.addRow([k, total ? r2(somas.get(v.total) ?? 0) : v]);
    r.getCell(1).font = { bold: true };
    if (total) r.getCell(2).numFmt = FORMATO_MOEDA;
    r.getCell(2).alignment = { horizontal: "left", wrapText: true };
  }

  const buffer = await wb.xlsx.writeBuffer();
  return {
    arquivo: new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    nome: nomeDoArquivo(e.prefixo),
  };
}

/** "04/12/2026 15:30", na hora de Brasília. */
export function agoraEmBrasilia(): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date());
}

/** Baixa o arquivo no navegador. */
export function baixarArquivo(arquivo: Blob, nome: string): void {
  const url = URL.createObjectURL(arquivo);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
