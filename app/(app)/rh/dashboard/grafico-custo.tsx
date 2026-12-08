"use client";

import { useState, useMemo } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import {
  somarFolhaPorMes,
  type FolhaLinhaMensal,
  type TipoFolha,
} from "@/lib/rh/dashboard-folha";
import { formatarBRLAbreviado, formatarBRLCompleto } from "@/lib/rh/dashboard-formatos";

const NOMES_MES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

const TODOS_TIPOS: TipoFolha[] = ["salario", "ferias", "decimo_terceiro", "rescisao"];
const LABELS_TIPO: Record<TipoFolha, string> = {
  salario: "Salário",
  ferias: "Férias",
  decimo_terceiro: "13º",
  rescisao: "Rescisão",
};

type Props = { linhas: FolhaLinhaMensal[] };

export function GraficoCusto({ linhas }: Props) {
  const [tiposAtivos, setTiposAtivos] = useState<Set<TipoFolha>>(
    () => new Set(TODOS_TIPOS),
  );

  function toggle(t: TipoFolha) {
    setTiposAtivos((prev) => {
      const novo = new Set(prev);
      if (novo.has(t)) novo.delete(t);
      else novo.add(t);
      return novo;
    });
  }

  const chartData = useMemo(() => {
    const porMes = somarFolhaPorMes(linhas, tiposAtivos);
    return porMes.map((m) => ({
      mes: NOMES_MES[m.mes - 1],
      Bruto: m.bruto,
      Líquido: m.liquido,
    }));
  }, [linhas, tiposAtivos]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {TODOS_TIPOS.map((t) => {
          const ativo = tiposAtivos.has(t);
          return (
            <button
              key={t}
              type="button"
              onClick={() => toggle(t)}
              aria-pressed={ativo}
              className={
                ativo
                  ? "inline-flex h-7 items-center rounded-full border border-california-red/30 bg-california-red/10 px-3 text-xs font-semibold text-california-red transition-colors"
                  : "inline-flex h-7 items-center rounded-full border border-border bg-muted px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/70"
              }
            >
              {LABELS_TIPO[t]}
            </button>
          );
        })}
      </div>
      <div className="h-80 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 8, right: 16, bottom: 8, left: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" vertical={false} />
            <XAxis
              dataKey="mes"
              tick={{ fill: "#606060", fontSize: 12 }}
              tickLine={false}
              axisLine={{ stroke: "#e5e5e5" }}
            />
            <YAxis
              tickFormatter={(v: number) => formatarBRLAbreviado(v)}
              tick={{ fill: "#606060", fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: "#e5e5e5" }}
              width={80}
            />
            <Tooltip
              contentStyle={{ borderRadius: 8, border: "1px solid #e5e5e5", fontSize: 12 }}
              labelStyle={{ color: "#282828", fontWeight: 600 }}
              formatter={(v: number) => formatarBRLCompleto(v)}
            />
            <Legend iconType="circle" wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
            <Line
              type="monotone"
              dataKey="Bruto"
              stroke="#E74B56"
              strokeWidth={2.5}
              dot={{ r: 3, fill: "#E74B56" }}
              activeDot={{ r: 5 }}
            />
            <Line
              type="monotone"
              dataKey="Líquido"
              stroke="#282828"
              strokeWidth={2.5}
              dot={{ r: 3, fill: "#282828" }}
              activeDot={{ r: 5 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
