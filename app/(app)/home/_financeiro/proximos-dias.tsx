"use client";

/** Os próximos dias da Home do Financeiro (decisão 320): o Resumo da Central,
 *  um dia por linha, a pagar ou a receber. */
import * as React from "react";
import Link from "next/link";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import { cn } from "@/lib/utils";
import { formatarBRLCompleto as brl } from "@/lib/rh/dashboard-formatos";
import { linkDoRecorte, type ResumoDoFinanceiro } from "@/lib/financeiro/resumo";
import { diaMes } from "../../financeiro/_resumo/formato";
import { Valor } from "@/components/valores-ocultos";

export function ProximosDias({ resumo, empresas }: { resumo: Pick<ResumoDoFinanceiro, "hoje" | "dias">; empresas: string[] }) {
  const [lado, setLado] = React.useState<"pagar" | "receber">("pagar");
  const dias = resumo.dias.filter((x, i) => i === 0 || x[lado].quantidade > 0).slice(0, 5);
  const quando = (iso: string) =>
    iso === resumo.hoje
      ? "Hoje"
      : `${diaMes(iso)}, ${new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "")}`;
  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-soft">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-foreground">Próximos dias</h2>
        <div className="flex rounded-lg bg-muted p-0.5" role="group" aria-label="O que mostrar">
          {(["pagar", "receber"] as const).map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={lado === l}
              onClick={() => setLado(l)}
              className={cn("rounded-md px-3 py-1 text-xs font-semibold transition-colors", lado === l ? "bg-card text-foreground shadow-soft" : "text-muted-foreground hover:text-foreground")}
            >
              {l === "pagar" ? "A pagar" : "A receber"}
            </button>
          ))}
        </div>
      </div>
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[480px] table-fixed text-sm">
          <colgroup>
            <col className="w-[16%]" />
            <col className="w-[12%]" />
            <col className="w-[40%]" />
            <col className="w-[32%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th className="py-2 font-medium">Dia</th>
              <th className="py-2 pr-5 text-right font-medium">Títulos</th>
              <th className="py-2 font-medium">{lado === "pagar" ? "Maior centro de custo" : "Maior cliente"}</th>
              <th className="py-2 text-right font-medium">Valor</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {dias.map((x) => {
              const q = x[lado];
              const ehHoje = x.data === resumo.hoje;
              return (
                <tr key={x.data} className="transition-colors hover:bg-muted/50">
                  <td className="py-2.5 font-medium">
                    <Link href={linkDoRecorte(lado, { vence: ehHoje ? "hoje" : x.data }, empresas)} prefetch={false} className="text-foreground hover:text-california-red hover:underline">
                      {quando(x.data)}
                    </Link>
                  </td>
                  <td className="py-2.5 pr-5 text-right tabular-nums text-muted-foreground">{q.quantidade}</td>
                  <td className="py-2.5 pr-4 text-muted-foreground">{q.grupos[0] ? <TruncateTooltip text={q.grupos[0].nome} className="truncate" /> : "—"}</td>
                  <td className="py-2.5 text-right">
                    <span className="block font-semibold tabular-nums text-foreground"><Valor texto={brl(q.total)} /></span>
                    {ehHoje && q.emAtraso > 0 && <span className="block text-xs tabular-nums text-[#B3323C]"><Valor texto={brl(q.emAtraso)} /> em atraso</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
