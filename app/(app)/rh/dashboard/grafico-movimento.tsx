"use client";

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import type { MovimentoMensal } from "@/lib/rh/dashboard-agregacoes";

const NOMES_MES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

type Props = { data: MovimentoMensal[] };

export function GraficoMovimento({ data }: Props) {
  const chartData = data.map((m) => ({
    mes: NOMES_MES[m.mes - 1],
    Contratações: m.contratacoes,
    Rescisões: m.rescisoes,
  }));

  return (
    <div className="h-80 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" vertical={false} />
          <XAxis
            dataKey="mes"
            tick={{ fill: "#606060", fontSize: 12 }}
            tickLine={false}
            axisLine={{ stroke: "#e5e5e5" }}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fill: "#606060", fontSize: 12 }}
            tickLine={false}
            axisLine={{ stroke: "#e5e5e5" }}
          />
          <Tooltip
            cursor={{ fill: "rgba(231,75,86,0.05)" }}
            contentStyle={{
              borderRadius: 8,
              border: "1px solid #e5e5e5",
              fontSize: 12,
            }}
            labelStyle={{ color: "#282828", fontWeight: 600 }}
          />
          <Legend
            iconType="circle"
            wrapperStyle={{ fontSize: 12, paddingTop: 8 }}
          />
          <Bar dataKey="Contratações" fill="#059669" radius={[4, 4, 0, 0]} />
          <Bar dataKey="Rescisões" fill="#282828" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
