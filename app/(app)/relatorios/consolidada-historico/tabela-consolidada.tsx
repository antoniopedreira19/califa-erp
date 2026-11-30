"use client";

import { Fragment, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Valor } from "../_historico/filtros";

/** A célula de uma empresa: o valor no período e de onde ele sai; nula quando a DRE da empresa não tem a linha. */
export type CelulaDaConsolidada = { valor: number; origem: string } | null;

/** Uma linha da consolidada no período escolhido (a linha estreita que a tela recebe; todos os campos são obrigatórios). */
export type LinhaDaTabelaConsolidada = {
  id: string;
  rotulo: string;
  subtotal: boolean;
  abaixoDoLucro: boolean;
  empresas: CelulaDaConsolidada[];
  /** Nulo abaixo do lucro líquido: ali não há total. */
  total: number | null;
};

const SEM_TOTAL =
  "Sem total: o empréstimo de uma empresa à outra repete o resultado da outra, e a soma contaria o mesmo dinheiro duas vezes.";

/**
 * A DRE consolidada num período: as linhas até o lucro líquido com as
 * empresas lado a lado e o total; abaixo dele, ao expandir, as linhas de cada
 * DRE até o reinvestimento no caixa, sem total. A dica de cada valor diz de
 * onde ele sai na DRE da empresa.
 */
export function TabelaConsolidada({
  empresas,
  linhas,
}: {
  empresas: readonly string[];
  linhas: LinhaDaTabelaConsolidada[];
}) {
  const [expandida, setExpandida] = useState(false);
  const ultimaAteOLucro = linhas.findLastIndex((l) => !l.abaixoDoLucro);
  const temAbaixo = linhas.some((l) => l.abaixoDoLucro);
  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-card shadow-soft">
      <table className="w-full table-fixed text-sm" style={{ minWidth: 360 + (empresas.length + 1) * 150 }}>
        <colgroup>
          <col style={{ width: 360 }} />
          {empresas.map((e) => (
            <col key={e} />
          ))}
          <col />
        </colgroup>
        <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
          <tr>
            <th className="px-4 py-3 text-left font-semibold">Linha</th>
            {empresas.map((e) => (
              <th key={e} className="px-4 py-3 text-right font-semibold">
                {e}
              </th>
            ))}
            <th className="px-4 py-3 text-right font-semibold">Total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {linhas.map((l, i) => (
            <Fragment key={l.id}>
              {(!l.abaixoDoLucro || expandida) && (
                <tr className={cn(l.subtotal && "bg-muted/30 font-semibold", l.abaixoDoLucro && !l.subtotal && "text-muted-foreground")}>
                  <td className={cn("px-4 py-2.5", l.abaixoDoLucro && !l.subtotal && "pl-9")}>{l.rotulo}</td>
                  {l.empresas.map((c, k) => (
                    <td key={empresas[k]} className="px-4 py-2.5 text-right font-mono" title={c?.origem}>
                      {c && <Valor valor={c.valor} />}
                    </td>
                  ))}
                  <td className="px-4 py-2.5 text-right font-mono" title={l.total === null ? SEM_TOTAL : undefined}>
                    {l.total !== null && <Valor valor={l.total} />}
                  </td>
                </tr>
              )}
              {i === ultimaAteOLucro && temAbaixo && (
                <tr>
                  <td colSpan={empresas.length + 2} className="px-4 py-2">
                    <button
                      type="button"
                      onClick={() => setExpandida((v) => !v)}
                      aria-expanded={expandida}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-california-red hover:underline"
                    >
                      {expandida ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                      {expandida ? "Esconder" : "Mostrar"} o que vem abaixo do lucro líquido, até o reinvestimento no caixa
                    </button>
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
