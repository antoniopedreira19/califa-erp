"use client";

import * as React from "react";
import { Download } from "lucide-react";
import type { BeneficioFechamentoLinhaUI } from "@/lib/types";
import { exportarBeneficiosXlsx } from "@/lib/beneficios/exportar-xlsx";

type Props = {
  linhas: BeneficioFechamentoLinhaUI[];
  ano: number;
  mes: number;
};

export function BotaoExportarXlsxFechamento({ linhas, ano, mes }: Props) {
  const [baixando, setBaixando] = React.useState(false);

  async function handleExportar() {
    setBaixando(true);
    try {
      await exportarBeneficiosXlsx(
        linhas.map((l) => ({
          colaborador_nome: l.colaborador_nome,
          beneficio_operadora: l.beneficio_operadora,
          beneficio_nome: l.beneficio_nome,
          modo_custeio: l.modo_custeio,
          qtd_dependentes: l.qtd_dependentes_na_competencia,
          valor_titular: Number(l.valor_titular),
          valor_dependentes_total: Number(l.valor_dependentes_total),
          valor_integral: Number(l.valor_integral),
          valor_empresa: Number(l.valor_empresa),
          valor_colaborador: Number(l.valor_colaborador),
        })),
        { ano, mes },
      );
    } finally {
      setBaixando(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleExportar}
      disabled={baixando || linhas.length === 0}
      className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-foreground shadow-soft transition-colors hover:border-california-red/40 hover:text-california-red disabled:opacity-50 disabled:cursor-not-allowed"
    >
      <Download className="h-4 w-4" />
      {baixando ? "Gerando…" : "Exportar XLSX"}
    </button>
  );
}
