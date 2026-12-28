"use client";

/**
 * Aprovação da PP com condição negociada (decisão 364, 23/12/2026): no lugar da
 * data única (que desloca as demais parcelas), a lista das parcelas como o
 * fornecedor aceitou. Só a parcela que cai em dia não útil pede a data de
 * pagamento; as outras ficam como foram negociadas.
 */

import * as React from "react";
import { AlertTriangle } from "lucide-react";
import { format } from "date-fns";
import { DatePicker } from "@/components/ui/date-picker";
import { formatCurrency } from "@/lib/utils";
import { diaNaoUtil } from "@/lib/calculos/condicao-negociada";
import { isoParaBr } from "@/lib/calculos/janelas-pagamento";

export interface ParcelaNegociada {
  numero: number;
  data: string;
  valor: number;
}

/** As datas que vão para os títulos: a negociada, ou a escolhida aqui. */
export function datasFinais(parcelas: ParcelaNegociada[], ajustes: Record<number, string>): string[] {
  return parcelas.map((p) => ajustes[p.numero] ?? p.data);
}

/** O que impede a aprovação, ou null. */
export function problemaDasDatasNaAprovacao(
  parcelas: ParcelaNegociada[],
  ajustes: Record<number, string>,
  feriados: string[],
): string | null {
  for (const p of parcelas) {
    const nao = diaNaoUtil(p.data, feriados);
    if (nao && !ajustes[p.numero]) {
      return `A ${p.numero}ª parcela (${isoParaBr(p.data)}) cai num ${nao}: escolha o dia útil de pagamento.`;
    }
  }
  return null;
}

export function DatasNegociadas({
  parcelas,
  feriados,
  ajustes,
  onAjuste,
}: {
  parcelas: ParcelaNegociada[];
  feriados: string[];
  ajustes: Record<number, string>;
  onAjuste: (numero: number, iso: string) => void;
}) {
  const finais = datasFinais(parcelas, ajustes);
  const n = parcelas.length;
  return (
    <div data-novo className="space-y-1.5">
      <p className="text-sm font-bold">
        Datas de pagamento <span className="text-california-red">*</span>
      </p>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {parcelas.map((p, i) => {
          const nao = diaNaoUtil(p.data, feriados);
          const antes = i > 0 ? finais[i - 1] : "";
          const depois = i < n - 1 ? finais[i + 1] : "";
          return (
            <li key={p.numero} className="px-3 py-2">
              <div className="grid grid-cols-[36px_1fr_auto] items-center gap-2 text-[12.5px]">
                <span className="font-mono text-[11px] text-muted-foreground">
                  {p.numero}/{n}
                </span>
                <span className="flex items-center gap-1.5 font-mono">
                  <span className={nao ? "text-muted-foreground line-through decoration-amber-600/60" : ""}>
                    {isoParaBr(p.data)}
                  </span>
                  {nao && (
                    <span className="rounded bg-amber-50 px-1.5 py-0.5 font-sans text-[10.5px] font-semibold text-amber-800">
                      {nao}
                    </span>
                  )}
                </span>
                <span className="font-mono font-semibold">{formatCurrency(p.valor, "BRL")}</span>
              </div>
              {nao && (
                <div className="mt-2 space-y-1 pl-[44px]">
                  {ajustes[p.numero] ? (
                    <p className="text-[11px] font-medium text-muted-foreground">Paga no dia útil escolhido</p>
                  ) : (
                    <p className="flex items-center gap-1.5 text-[11px] font-medium text-amber-800">
                      <AlertTriangle className="h-3 w-3" />
                      Escolha o dia útil de pagamento
                    </p>
                  )}
                  <DatePicker
                    name={`aprovar_pp_parcela_${p.numero}`}
                    defaultValue={ajustes[p.numero]}
                    mesInicial={p.data}
                    dateDisabled={(d: Date) => {
                      const iso = format(d, "yyyy-MM-dd");
                      if (diaNaoUtil(iso, feriados)) return true;
                      if (antes && iso <= antes) return true;
                      if (depois && iso >= depois) return true;
                      return false;
                    }}
                    onDateChange={(d) => d && onAjuste(p.numero, format(d, "yyyy-MM-dd"))}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-[11px] text-muted-foreground">As outras parcelas ficam nas datas negociadas.</p>
    </div>
  );
}
