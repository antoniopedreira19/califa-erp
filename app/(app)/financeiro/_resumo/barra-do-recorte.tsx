"use client";

import { X } from "lucide-react";
import { formatBRL } from "@/lib/format";

/** Aparece quando a lista abriu por um número do Resumo ou da Home: diz o
 *  que está recortado, com o total clicado, e devolve a lista inteira. */
export function BarraDoRecorte({
  texto,
  quantidade,
  total,
  onLimpar,
}: {
  texto: string;
  quantidade: number;
  total: number;
  onLimpar: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-california-red/30 bg-california-red/5 px-3.5 py-2 text-[12px] text-muted-foreground">
      <span className="min-w-0 truncate">
        Mostrando: <strong className="text-foreground">{texto}</strong> · {quantidade}{" "}
        {quantidade === 1 ? "título" : "títulos"} ·{" "}
        <strong className="tabular-nums text-foreground">{formatBRL(total)}</strong>
      </span>
      <button
        type="button"
        onClick={onLimpar}
        className="inline-flex shrink-0 items-center gap-1 font-semibold text-california-red hover:underline"
      >
        <X className="h-3.5 w-3.5" />
        Ver todos
      </button>
    </div>
  );
}
