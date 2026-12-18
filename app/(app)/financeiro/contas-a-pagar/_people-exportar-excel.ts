// Exporta em Excel as linhas selecionadas na aba People do Contas a Pagar.
// Dinamicamente importado no clique pra ExcelJS não entrar no bundle da página.

import type { PeopleAprovarItem, TipoContratacao, FolhaOrigem } from "@/lib/types";
import { tipoContratacaoLabel } from "@/lib/types";

type AlocacaoItem = {
  id: string;
  empresa_id: string;
  regional_id: string;
  percentual: string;
  empresa_nome: string;
  regional_nome: string;
  usa_rateio_empresa: boolean;
};

const NOMES_MES = [
  "Jan", "Fev", "Mar", "Abr", "Mai", "Jun",
  "Jul", "Ago", "Set", "Out", "Nov", "Dez",
];

function competenciaLabel(ano: number | null, mes: number | null): string {
  if (!ano || !mes) return "";
  return `${NOMES_MES[mes - 1]}/${ano}`;
}

function labelEscopoTipo(item: PeopleAprovarItem): string {
  switch (item.escopo_tipo) {
    case "folha_mensal":       return "Folha";
    case "ferias_usufruto":    return "Férias";
    case "ferias_abono":       return "Abono";
    case "decimo_terceiro_p1": return item.label || "13º 1ª parcela";
    case "decimo_terceiro_p2": return item.label || "13º 2ª parcela";
    case "decimo_terceiro_adiantamento": return item.label || "13º adiantamento";
    case "rescisao":           return "Rescisão";
    case "bonus":              return item.label || "Bônus";
  }
}

function labelContratacao(tipo: TipoContratacao, origem?: FolhaOrigem | null): string {
  if (tipo !== "clt_recibo") return tipoContratacaoLabel(tipo);
  if (origem === "contabilidade") return "Híbrido · CLT";
  if (origem === "california") return "Híbrido · PJ";
  return "Híbrido";
}

function alocacaoString(alocacoes: AlocacaoItem[]): string {
  if (alocacoes.length === 0) return "";
  const porEmpresa = new Map<
    string,
    { nome: string; usaHub: boolean; linhas: Array<{ regional: string; pct: number }>; total: number }
  >();
  for (const a of alocacoes) {
    const g = porEmpresa.get(a.empresa_id) ?? {
      nome: a.empresa_nome,
      usaHub: a.usa_rateio_empresa,
      linhas: [],
      total: 0,
    };
    g.linhas.push({ regional: a.regional_nome, pct: Number(a.percentual) || 0 });
    g.total += Number(a.percentual) || 0;
    porEmpresa.set(a.empresa_id, g);
  }
  const partes: string[] = [];
  for (const g of porEmpresa.values()) {
    if (g.usaHub) {
      partes.push(`${g.nome} · Hub (${g.total.toFixed(0)}%)`);
    } else {
      for (const l of g.linhas) {
        partes.push(`${g.nome} · ${l.regional} (${l.pct.toFixed(0)}%)`);
      }
    }
  }
  return partes.join("; ");
}

const FORMATO_MOEDA = '"R$" #,##0.00;-"R$" #,##0.00';

function hojeNoArquivo(): string {
  return new Date()
    .toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })
    .replace(/\//g, "-");
}

export async function exportarPeopleEmExcel(
  itens: PeopleAprovarItem[],
  colaboradores: Record<string, { nome: string }>,
  alocacoesPorFolha: Record<string, AlocacaoItem[]>,
): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Califa ERP";
  const ws = wb.addWorksheet("People", { views: [{ state: "frozen", ySplit: 1 }] });

  ws.columns = [
    { header: "Nome", width: 32 },
    { header: "Competência", width: 14 },
    { header: "Tipo", width: 22 },
    { header: "Contratação", width: 16 },
    { header: "Valor", width: 16 },
    { header: "Alocação", width: 60 },
  ];
  const cabecalho = ws.getRow(1);
  cabecalho.font = { bold: true };
  cabecalho.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3F3F2" } };
  });

  for (const item of itens) {
    const nome = colaboradores[item.colaborador_id]?.nome ?? "—";
    const valor = item.valor != null ? Number(item.valor) : 0;
    const row = ws.addRow([
      nome,
      competenciaLabel(item.competencia_ano, item.competencia_mes),
      labelEscopoTipo(item),
      labelContratacao(item.tipo_contratacao, item.origem),
      valor,
      alocacaoString(alocacoesPorFolha[item.linha_id] ?? []),
    ]);
    row.getCell(5).numFmt = FORMATO_MOEDA;
  }

  const ultima = itens.length + 1;
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: ultima, column: 6 } };

  const total = ws.addRow([]);
  total.getCell(1).value =
    itens.length === 1 ? "Total (1 linha)" : `Total (${itens.length} linhas)`;
  const cellValor = total.getCell(5);
  cellValor.value = {
    formula: `SUBTOTAL(109,E2:E${ultima})`,
    result: itens.reduce((s, i) => s + (i.valor != null ? Number(i.valor) : 0), 0),
  };
  cellValor.numFmt = FORMATO_MOEDA;
  total.font = { bold: true };

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `People ${hojeNoArquivo()}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
