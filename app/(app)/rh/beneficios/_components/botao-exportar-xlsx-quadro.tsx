"use client";

import * as React from "react";
import { Download } from "lucide-react";
import { exportarBeneficiosXlsx } from "@/lib/beneficios/exportar-xlsx";
import { obterBreakdownParaExport } from "../actions";

type Props = {
  ano: number;
  mes: number;
};

export function BotaoExportarXlsxQuadro({ ano, mes }: Props) {
  const [baixando, setBaixando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);

  async function handleExportar() {
    setBaixando(true);
    setErro(null);
    try {
      const res = await obterBreakdownParaExport(ano, mes);
      if (!res.ok) {
        setErro(res.message);
        return;
      }
      await exportarBeneficiosXlsx(res.linhas, { ano, mes });
    } finally {
      setBaixando(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={handleExportar}
        disabled={baixando}
        className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-foreground shadow-soft transition-colors hover:border-california-red/40 hover:text-california-red disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <Download className="h-4 w-4" />
        {baixando ? "Gerando…" : "Exportar XLSX"}
      </button>
      {erro && (
        <span className="text-[11px] text-destructive">{erro}</span>
      )}
    </div>
  );
}
