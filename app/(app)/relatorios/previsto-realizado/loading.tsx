/** Esqueleto do Previsto x Realizado: cabeçalho, filtros e a grade. */
export default function Loading() {
  return (
    <div className="space-y-5">
      <div className="h-9 w-24 animate-pulse rounded-md bg-muted" />
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-california-red">RELATÓRIOS</p>
        <div className="h-9 w-80 animate-pulse rounded bg-muted" />
        <div className="h-4 w-[32rem] max-w-full animate-pulse rounded bg-muted/60" />
      </header>
      <div className="h-[74px] animate-pulse rounded-2xl border border-border bg-card" />
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
        <div className="h-16 bg-muted" />
        {Array.from({ length: 14 }).map((_, i) => (
          <div key={i} className="flex items-center gap-6 border-b border-border px-4 py-3 last:border-0">
            <div className="h-4 w-56 animate-pulse rounded bg-muted/60" />
            {Array.from({ length: 6 }).map((__, k) => (
              <div key={k} className="ml-auto h-4 w-24 animate-pulse rounded bg-muted/60" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
