"use client";

type Segmento = { chave: string; label: string; total: number; cor: string };

export function BarraHorizontal({
  titulo,
  segmentos,
  totalGeral,
}: {
  titulo: string;
  segmentos: Segmento[];
  totalGeral: number;
}) {
  return (
    <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
      <h3 className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
        {titulo}
      </h3>
      <div className="mt-4 flex h-6 overflow-hidden rounded-full bg-muted">
        {segmentos.map((s) => {
          const pct = totalGeral === 0 ? 0 : (s.total / totalGeral) * 100;
          if (pct === 0) return null;
          return (
            <div
              key={s.chave}
              className="h-full"
              style={{ width: `${pct}%`, backgroundColor: s.cor }}
              title={`${s.label}: ${s.total}`}
            />
          );
        })}
      </div>
      <ul className="mt-4 space-y-1.5 text-xs">
        {segmentos.map((s) => {
          const pct = totalGeral === 0 ? 0 : (s.total / totalGeral) * 100;
          return (
            <li key={s.chave} className="flex items-center gap-2">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: s.cor }}
                aria-hidden
              />
              <span className="flex-1 truncate text-foreground">{s.label}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {s.total} · {pct.toFixed(0)}%
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
