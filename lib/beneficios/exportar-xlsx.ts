"use client";

import ExcelJS from "exceljs";

/**
 * Linha genérica que alimenta o XLSX de benefícios.
 * O mesmo shape serve pros dois pontos de entrada:
 * - Tab Quadro de /rh/beneficios (preview ao vivo via `fn_beneficios_calcular_fechamento`)
 * - Detalhe de um Fechamento (snapshot salvo em `beneficio_fechamento_linha`)
 *
 * Estrutura mínima pra garantir que o gerador não dependa do shape específico
 * de cada fonte — só dos campos que ele usa.
 */
export type LinhaExportBeneficio = {
  colaborador_nome: string;
  beneficio_operadora: string;
  beneficio_nome: string;
  modo_custeio: string;
  qtd_dependentes: number;
  valor_titular: number;
  valor_dependentes_total: number;
  valor_integral: number;
  valor_empresa: number;
  valor_colaborador: number;
};

const MODO_LABEL: Record<string, string> = {
  rateado: "Rateio 60/40",
  integral_empresa: "100% empresa",
  integral_empresa_com_upgrade: "Integral + upgrade",
};

function labelModo(modo: string): string {
  return MODO_LABEL[modo] ?? modo;
}

const BRL = '"R$" #,##0.00;[Red]-"R$" #,##0.00';

const COLUNAS = [
  { key: "colaborador", label: "Colaborador", width: 38 },
  { key: "plano", label: "Plano", width: 28 },
  { key: "modo", label: "Modo de custeio", width: 18 },
  { key: "qtd_deps", label: "Qtd. deps", width: 11 },
  { key: "val_titular", label: "Valor titular", width: 16 },
  { key: "val_deps", label: "Valor deps", width: 16 },
  { key: "custo_total", label: "Custo total", width: 16 },
  { key: "custo_empresa", label: "Custo empresa", width: 16 },
  { key: "desconto_colab", label: "Desconto colab", width: 16 },
] as const;

type ColKey = (typeof COLUNAS)[number]["key"];

function pertenceSulAmerica(operadora: string): boolean {
  return operadora.toLowerCase().startsWith("sulamerica") ||
    operadora.toLowerCase().startsWith("sul america");
}

function pertenceBradesco(operadora: string): boolean {
  return operadora.toLowerCase().startsWith("bradesco");
}

function colorHeaderPorOperadora(tipo: "sulamerica" | "bradesco"): string {
  // ExcelJS ARGB (FFRRGGBB). Tons claros bater com a identidade (sky-100 e rose-100).
  return tipo === "sulamerica" ? "FFE0F2FE" : "FFFFE4E6";
}

function montarAba(
  wb: ExcelJS.Workbook,
  nome: string,
  linhas: LinhaExportBeneficio[],
  corHeader: string,
) {
  const sheet = wb.addWorksheet(nome, {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  sheet.columns = COLUNAS.map((c) => ({
    header: c.label,
    key: c.key,
    width: c.width,
  }));

  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: "FF1F2937" } };
  header.alignment = { vertical: "middle", horizontal: "left" };
  header.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: corHeader },
  };
  header.border = {
    bottom: { style: "medium", color: { argb: "FF334155" } },
  };

  const linhasOrdenadas = [...linhas].sort((a, b) =>
    a.colaborador_nome.localeCompare(b.colaborador_nome, "pt-BR"),
  );

  for (const l of linhasOrdenadas) {
    const row = sheet.addRow({
      colaborador: l.colaborador_nome,
      plano: l.beneficio_nome,
      modo: labelModo(l.modo_custeio),
      qtd_deps: l.qtd_dependentes,
      val_titular: Number(l.valor_titular),
      val_deps: Number(l.valor_dependentes_total),
      custo_total: Number(l.valor_integral),
      custo_empresa: Number(l.valor_empresa),
      desconto_colab: Number(l.valor_colaborador),
    } satisfies Record<ColKey, string | number>);

    for (const key of [
      "val_titular",
      "val_deps",
      "custo_total",
      "custo_empresa",
      "desconto_colab",
    ] as const) {
      row.getCell(key).numFmt = BRL;
    }
    row.getCell("qtd_deps").alignment = { horizontal: "center" };
  }

  if (linhasOrdenadas.length > 0) {
    const totalRow = sheet.addRow({
      colaborador: "TOTAL",
      plano: "",
      modo: "",
      qtd_deps: linhasOrdenadas.reduce((s, l) => s + l.qtd_dependentes, 0),
      val_titular: linhasOrdenadas.reduce((s, l) => s + Number(l.valor_titular), 0),
      val_deps: linhasOrdenadas.reduce(
        (s, l) => s + Number(l.valor_dependentes_total),
        0,
      ),
      custo_total: linhasOrdenadas.reduce((s, l) => s + Number(l.valor_integral), 0),
      custo_empresa: linhasOrdenadas.reduce((s, l) => s + Number(l.valor_empresa), 0),
      desconto_colab: linhasOrdenadas.reduce(
        (s, l) => s + Number(l.valor_colaborador),
        0,
      ),
    });
    totalRow.font = { bold: true };
    totalRow.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFF1F5F9" },
    };
    totalRow.border = {
      top: { style: "medium", color: { argb: "FF334155" } },
    };
    for (const key of [
      "val_titular",
      "val_deps",
      "custo_total",
      "custo_empresa",
      "desconto_colab",
    ] as const) {
      totalRow.getCell(key).numFmt = BRL;
    }
    totalRow.getCell("qtd_deps").alignment = { horizontal: "center" };
  } else {
    const empty = sheet.addRow({
      colaborador: "Nenhum colaborador neste plano na competência.",
    });
    empty.font = { italic: true, color: { argb: "FF64748B" } };
    sheet.mergeCells(`A${empty.number}:I${empty.number}`);
  }

  return sheet;
}

/**
 * Gera e dispara download do XLSX com 2 abas (SulAmerica + Bradesco),
 * agrupando as linhas por operadora. Vínculos de outras operadoras (se
 * surgirem no futuro) são ignorados silenciosamente — o pedido é
 * explícito sobre as 2 operadoras.
 */
export async function exportarBeneficiosXlsx(
  linhas: LinhaExportBeneficio[],
  meta: { ano: number; mes: number },
) {
  const sulAmerica = linhas.filter((l) => pertenceSulAmerica(l.beneficio_operadora));
  const bradesco = linhas.filter((l) => pertenceBradesco(l.beneficio_operadora));

  const wb = new ExcelJS.Workbook();
  wb.creator = "Agência California";
  wb.created = new Date();

  montarAba(wb, "SulAmérica", sulAmerica, colorHeaderPorOperadora("sulamerica"));
  montarAba(wb, "Bradesco", bradesco, colorHeaderPorOperadora("bradesco"));

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const mesStr = String(meta.mes).padStart(2, "0");
  const filename = `beneficios-${meta.ano}-${mesStr}.xlsx`;

  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(link.href);
}
