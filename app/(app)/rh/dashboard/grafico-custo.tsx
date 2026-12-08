"use client";

import { useMemo } from "react";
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
const TIPOS_SALARIO: Set<TipoFolha> = new Set(["salario"]);

type Props = { linhas: FolhaLinhaMensal[] };

export function GraficoCusto({ linhas }: Props) {
  const chartData = useMemo(() => {
    const porMes = somarFolhaPorMes(linhas, TIPOS_SALARIO);
    return porMes.map((m) => ({
      mes: NOMES_MES[m.mes - 1],
      Bruto: m.bruto,
      Líquido: m.liquido,
    }));
  }, [linhas]);

  return (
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
            wrapperStyle={{ zIndex: 50, outline: "none" }}
            contentStyle={{
              borderRadius: 8,
              border: "1px solid #e5e5e5",
              fontSize: 12,
              boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
            }}
            labelStyle={{ color: "#282828", fontWeight: 600 }}
            formatter={(v: number, name: string) => [formatarBRLCompleto(v), name]}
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
            stroke="#f59e0b"
            strokeWidth={2.5}
            dot={{ r: 3, fill: "#f59e0b" }}
            activeDot={{ r: 5 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
