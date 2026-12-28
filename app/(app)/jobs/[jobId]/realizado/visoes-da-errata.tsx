"use client";

/**
 * As duas visões da planilha durante a errata (decisão 363, 28/12/2026):
 * "Planilha final", como ela vai ficar, e "Só o que mudou", com a cancelada
 * riscada nos valores de antes. A regra mora em `lib/calculos/visoes-da-errata`.
 */

import type { MudancaNaLinha, VistaDaErrata } from "@/lib/calculos/visoes-da-errata";
import type { ItemPlanilhaJob } from "@/lib/types";
import { ERRATA } from "@/app/(app)/_planilha/blocos";
import { cn } from "@/lib/utils";

/** A linha cancelada em "Só o que mudou": os valores de antes, riscados. O
 *  risco não passa por cima do selo "cancelada". */
export const LINHA_RISCADA =
  "[&>td]:!bg-red-50 [&>td]:!text-red-800 [&>td:not(:has(.bg-california-red))]:line-through [&_.truncate]:line-through [&>td_*]:!text-red-800 [&_.bg-california-red]:!text-white";

const MUDANCAS: Array<{ tipo: MudancaNaLinha; uma: string; varias: string; tag: string }> = [
  { tipo: "cancelada", uma: "cancelada", varias: "canceladas", tag: ERRATA.tagCancelada },
  { tipo: "nova", uma: "nova", varias: "novas", tag: ERRATA.tagNova },
  { tipo: "alterada", uma: "alterada", varias: "alteradas", tag: ERRATA.tagAlterada },
  { tipo: "renomeada", uma: "renomeada", varias: "renomeadas", tag: ERRATA.tagAlterada },
  { tipo: "movida", uma: "movida", varias: "movidas", tag: ERRATA.tagAlterada },
];

/** O selo ao lado do nome. A cancelada e a renomeada já têm o delas na
 *  tabela; "alterada" fica só em "Só o que mudou". */
export function SeloDaMudanca({ tipo, vista }: { tipo: MudancaNaLinha | undefined; vista: VistaDaErrata }) {
  if (!tipo || tipo === "cancelada" || tipo === "renomeada") return null;
  if (tipo === "alterada" && vista === "final") return null;
  const m = MUDANCAS.find((x) => x.tipo === tipo)!;
  return <span className={cn(m.tag, "flex-none")}>{m.uma}</span>;
}

export function ChaveDasVisoes({
  vista,
  onChange,
  final,
  mudou,
}: {
  vista: VistaDaErrata;
  onChange: (v: VistaDaErrata) => void;
  /** Quantas linhas há em cada visão. */
  final: number;
  mudou: number;
}) {
  const opcoes = [
    ["final", `Planilha final (${final})`],
    ["mudou", `Só o que mudou (${mudou})`],
  ] as const;
  return (
    <div
      role="group"
      aria-label="O que mostrar"
      className="inline-flex overflow-hidden rounded-lg border border-border bg-white"
    >
      {opcoes.map(([v, rotulo]) => (
        <button
          key={v}
          type="button"
          aria-pressed={vista === v}
          onClick={() => onChange(v)}
          className={cn(
            "px-3.5 py-2 text-[13px] font-semibold transition-colors",
            vista === v ? "bg-foreground text-white" : "hover:bg-accent",
          )}
        >
          {rotulo}
        </button>
      ))}
    </div>
  );
}

/** A chave e o contador, em cima da planilha em edição. */
export function VisoesDaErrata({
  vista,
  onChange,
  mudaram,
  itens,
}: {
  vista: VistaDaErrata;
  onChange: (v: VistaDaErrata) => void;
  mudaram: ReadonlyMap<string, MudancaNaLinha>;
  itens: ItemPlanilhaJob[];
}) {
  const tipos = [...mudaram.values()];
  return (
    <div className="flex flex-wrap items-center gap-3">
      <ChaveDasVisoes
        vista={vista}
        onChange={onChange}
        final={itens.filter((i) => !i.cancelada_em).length}
        mudou={mudaram.size}
      />
      {MUDANCAS.map((m) => {
        const n = tipos.filter((t) => t === m.tipo).length;
        return (
          n > 0 && (
            <span key={m.tipo} className={m.tag}>
              {n} {n === 1 ? m.uma : m.varias}
            </span>
          )
        );
      })}
    </div>
  );
}

/** "Só o que mudou" sem nada para mostrar: na errata inteira, ou só no mês
 *  daquela tabela (Fee e Always On). */
export function NadaMudou({ noMes }: { noMes: boolean }) {
  return (
    <div className="rounded-2xl border border-dashed border-border bg-muted/20 p-12 text-center text-sm text-muted-foreground">
      {noMes
        ? "Nenhuma linha deste mês mudou."
        : "Nenhuma linha mudou ainda. Volte para a planilha final para editar, cancelar ou criar linhas."}
    </div>
  );
}
