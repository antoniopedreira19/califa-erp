import { createClient } from "@/lib/supabase/server";

interface ProgressoRow {
  parcela: 1 | 2;
  elegiveis: number;
  enviadas: number;
  aprovadas: number;
  pagas: number;
  devolvidas: number;
  pendentes: number;
}

interface Props {
  folhaId: string;
}

export async function FaixaProgresso({ folhaId }: Props) {
  const supabase = createClient();

  const { data, error } = await supabase.rpc("progresso_folha_13", {
    p_folha_id: folhaId,
  });

  if (error) {
    console.error("[FaixaProgresso] progresso_folha_13:", error.message);
    return null;
  }

  const rows = (data ?? []) as ProgressoRow[];
  const p1 = rows.find((r) => r.parcela === 1);
  const p2 = rows.find((r) => r.parcela === 2);

  if (!p1 && !p2) return null;

  return (
    <div className="rounded-2xl border border-border bg-card px-5 py-4 shadow-soft">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Progresso do envio
      </p>
      <div className="flex flex-col gap-1 text-sm">
        {p1 && (
          <LinhaProgresso
            label="1ª parcela"
            row={p1}
          />
        )}
        {p2 && (
          <LinhaProgresso
            label="2ª parcela"
            row={p2}
          />
        )}
      </div>
    </div>
  );
}

function LinhaProgresso({
  label,
  row,
}: {
  label: string;
  row: ProgressoRow;
}) {
  const partes: string[] = [];
  if (row.enviadas > 0) partes.push(`${row.enviadas} enviadas`);
  if (row.aprovadas > 0) partes.push(`${row.aprovadas} aprovadas`);
  if (row.pagas > 0) partes.push(`${row.pagas} pagas`);
  if (row.devolvidas > 0) partes.push(`${row.devolvidas} devolvidas`);
  if (row.pendentes > 0) partes.push(`${row.pendentes} pendentes`);

  const resumo =
    partes.length > 0 ? partes.join(" · ") : "nenhuma enviada ainda";

  return (
    <div className="flex flex-wrap items-baseline gap-x-1 text-sm">
      <span className="font-medium text-foreground">{label}:</span>
      <span className="text-muted-foreground">{resumo}</span>
      <span className="text-xs text-muted-foreground/70">
        (de {row.elegiveis} elegíveis)
      </span>
    </div>
  );
}
