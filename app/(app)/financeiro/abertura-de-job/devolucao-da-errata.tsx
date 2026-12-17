"use client";

/**
 * O que foi pedido na devolução da errata (decisão 333), no resumo da
 * errata e no topo da revisão da abertura.
 */
import { CornerUpLeft, MessageSquare } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDataAsHoraBr } from "@/lib/formatar-data-hora";
import type { DevolucaoDaErrata } from "@/lib/types";
import type { RevisaoDeErrata } from "./dados";

/** A dica do selo da fila: a vez, quem, quando e o motivo. */
export function dicaDaDevolucao(d: DevolucaoDaErrata): string {
  return `${d.vez > 1 ? `${d.vez}ª devolução` : "Devolvida"} por ${d.porNome} em ${formatDataAsHoraBr(d.em)}\n“${d.motivo}”`;
}

export function BlocoDaDevolucao({
  revisao,
  className,
}: {
  revisao: RevisaoDeErrata;
  className?: string;
}) {
  // A pendente ou, com a errata já reenviada, a última: é por ela que o
  // financeiro confere se o que pediu foi corrigido.
  const d = revisao.devolucaoPendente ?? revisao.devolucoes[revisao.devolucoes.length - 1];
  if (!d) return null;
  const pendente = revisao.devolucaoPendente !== null;
  const Icone = pendente ? CornerUpLeft : MessageSquare;
  return (
    <div
      className={cn(
        "flex items-start gap-2.5 rounded-xl border px-3.5 py-3",
        pendente ? "border-amber-200 bg-amber-50" : "border-border bg-white",
        className,
      )}
    >
      <Icone
        className={cn("mt-0.5 h-4 w-4 flex-none", pendente ? "text-amber-700" : "text-muted-foreground")}
      />
      <div className="min-w-0 space-y-0.5">
        <p className={cn("text-[12.5px] font-semibold", pendente ? "text-amber-900" : "text-foreground")}>
          {pendente ? "Devolvida, aguardando Produção" : "Reenviada depois da devolução"}
          {d.vez > 1 && <span className="font-normal"> · {d.vez}ª devolução</span>}
        </p>
        <p className="whitespace-pre-wrap break-words text-[12.5px] leading-relaxed text-foreground">
          “{d.motivo}”
        </p>
        <p className="text-[11.5px] text-muted-foreground">
          {d.porNome} em {formatDataAsHoraBr(d.em)}
        </p>
      </div>
    </div>
  );
}
