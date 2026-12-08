"use client";

import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import type { ComposicaoItem } from "@/lib/rh/dashboard-agregacoes";

// Paleta de 8 cores + cinza pra "Outros". California-red, grafite, azul do
// ORÇADO, verde do PLANEJADO (de blocos.ts), âmbar, roxo, sky, rosa.
const PALETA = [
  "#E74B56",
  "#282828",
  "#2f6fdb",
  "#059669",
  "#d97706",
  "#7c3aed",
  "#0ea5e9",
  "#ec4899",
];
const COR_OUTROS = "#9ca3af";

export function DonutComposicao({
  titulo,
  dados,
  totalGeral,
}: {
  titulo: string;
  dados: ComposicaoItem[];
  totalGeral: number;
}) {
  const cores = dados.map((d, i) =>
    d.chave === "__outros__" ? COR_OUTROS : PALETA[i % PALETA.length],
  );

  return (
    <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
      <h3 className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
        {titulo}
      </h3>
      <div className="mt-4 grid grid-cols-5 gap-4">
        <div className="col-span-2 relative h-40">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={dados}
                dataKey="total"
                nameKey="label"
                innerRadius="60%"
                outerRadius="90%"
                stroke="#fff"
                strokeWidth={2}
              >
                {dados.map((_v, i) => (
                  <Cell key={i} fill={cores[i]} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{ borderRadius: 8, border: "1px solid #e5e5e5", fontSize: 12 }}
                formatter={(v: number) => [`${v} pessoa${v === 1 ? "" : "s"}`, ""]}
              />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <p className="text-xs text-muted-foreground">Total</p>
            <p className="text-xl font-bold text-foreground">{totalGeral}</p>
          </div>
        </div>
        <ul className="col-span-3 space-y-1.5 text-xs">
          {dados.map((item, i) => {
            const pct = totalGeral === 0 ? 0 : (item.total / totalGeral) * 100;
            return (
              <li key={item.chave} className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: cores[i] }}
                  aria-hidden
                />
                <span className="flex-1 truncate text-foreground">{item.label}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {item.total} · {pct.toFixed(0)}%
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
