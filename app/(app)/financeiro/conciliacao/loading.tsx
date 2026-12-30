/** O esqueleto das duas telas da Conciliação (decisão 370): o cabeçalho com
 *  Contas e Movimentação, a linha de filtros e a tabela. */
export default function Loading() {
  return (
    <div className="space-y-5" aria-busy="true">
      <div className="space-y-2">
        <div className="h-3 w-52 animate-pulse rounded bg-muted/60" />
        <div className="h-9 w-72 animate-pulse rounded bg-muted" />
        <div className="h-4 w-[28rem] max-w-full animate-pulse rounded bg-muted/60" />
      </div>
      <div className="flex gap-6 border-b border-border pb-3">
        <div className="h-5 w-20 animate-pulse rounded bg-muted" />
        <div className="h-5 w-44 animate-pulse rounded bg-muted/60" />
      </div>
      <div className="flex flex-wrap gap-2">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="h-9 w-36 animate-pulse rounded-full bg-muted/60" />
        ))}
      </div>
      <div className="space-y-3 rounded-xl border border-border bg-card p-4">
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <div key={i} className="h-8 w-full animate-pulse rounded bg-muted/50" />
        ))}
      </div>
    </div>
  );
}
