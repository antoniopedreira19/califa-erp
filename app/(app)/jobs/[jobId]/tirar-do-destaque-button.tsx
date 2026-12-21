"use client";

/** O "×" da faixa da devolução (decisão 338): tira a faixa do destaque na
 *  página do job, para todos. O motivo continua no card de Erratas. */
import * as React from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { tirarDevolucaoDoDestaque } from "@/app/(app)/financeiro/abertura-de-job/devolucao-actions";

export function TirarDoDestaqueButton({ devolucaoId, jobId }: { devolucaoId: string; jobId: string }) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [erro, setErro] = React.useState<string | null>(null);
  return (
    <div className="absolute right-4 top-4 flex flex-col items-end gap-1">
      <button
        type="button"
        aria-label="Tirar do destaque"
        title="Tirar do destaque · o motivo continua no card de Erratas"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const r = await tirarDevolucaoDoDestaque(devolucaoId, jobId);
            if (!r.ok) {
              setErro(r.message);
              return;
            }
            router.refresh();
          })
        }
        className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-california-red/10 hover:text-california-red disabled:opacity-50"
      >
        <X className="h-4 w-4" />
      </button>
      {erro && <span className="text-[11px] text-california-red">{erro}</span>}
    </div>
  );
}
