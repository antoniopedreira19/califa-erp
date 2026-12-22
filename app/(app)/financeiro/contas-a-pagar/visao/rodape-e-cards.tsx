"use client";

/**
 * O rodapé de totais e o modo cards de Contas a Pagar (decisão 328). Os totais
 * são da lista filtrada inteira, não da página; o Selecionado segue a seleção
 * da baixa em lote.
 */

import * as React from "react";
import { CreditCard, Eye } from "lucide-react";
import { formatBRL } from "@/lib/format";
import { SeloDoStatus } from "@/components/financeiro/planilha-de-titulos/planilha";
import type { Linha } from "../../conciliacao/linhas-da-aba";
import type { TituloRow } from "../titulos-pagar-list";
import { campo, mostrar, totaisDosTitulos } from "./modelo";

const brl = (n: number) => (n < 0 ? `−${formatBRL(-n)}` : formatBRL(n));

export function RodapeDeTotais({ titulos, selecionados }: { titulos: TituloRow[]; selecionados: TituloRow[] }) {
  const lista = React.useMemo(() => totaisDosTitulos(titulos), [titulos]);
  const itens: Array<[string, string, number, string]> = [
    ["selecionado", `Selecionado · ${selecionados.length}`, totaisDosTitulos(selecionados).total, selecionados.length ? "text-foreground" : "text-muted-foreground"],
    ["total", `Total · ${titulos.length} ${titulos.length === 1 ? "título" : "títulos"}`, lista.total, "text-foreground"],
    ["pago", "Pago", lista.pago, "text-emerald-700"],
    ["aberto", "Em aberto", lista.aberto, "text-california-red"],
  ];
  return (
    <div className="grid grid-cols-4 divide-x divide-border rounded-xl border border-border bg-card">
      {itens.map(([k, rotulo, valor, cor]) => (
        <div key={k} className="px-5 py-3">
          <p className="text-xs text-muted-foreground">{rotulo}</p>
          <p className={`mt-0.5 font-mono text-[15px] font-semibold ${cor}`}>{brl(valor)}</p>
        </div>
      ))}
    </div>
  );
}

export function TitulosEmCards({ linhas, colunas, hoje, caixa, caixaNosPagos = false, detalhes, onBaixar, onVerBaixas, vazio }: {
  linhas: Linha[]; hoje: string; colunas: string[]; caixa: (l: Linha) => React.ReactNode; detalhes: (l: Linha) => React.ReactNode;
  onBaixar: (l: Linha) => void; onVerBaixas: (l: Linha) => void; vazio: string;
  /** A caixa também nos pagos: desfazer a baixa em lote (decisão 348). */
  caixaNosPagos?: boolean;
}) {
  if (linhas.length === 0) return <div className="rounded-xl border border-border bg-card px-3 py-12 text-center text-sm text-muted-foreground">{vazio}</div>;
  const resto = colunas.filter((c) => !["descricao", "status", "debito", "credito"].includes(c));
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(340px,1fr))] gap-3">
      {linhas.map((l) => (
        <article key={l.chave} className="flex flex-col rounded-xl border border-border bg-card p-4">
          <div className="flex items-start gap-3">
            <span className="pt-0.5">{(!l.pagoEm || caixaNosPagos) && caixa(l)}</span>
            <h3 className="line-clamp-2 min-w-0 flex-1 break-words text-sm font-semibold leading-snug" title={l.descricao}>{l.descricao}</h3>
            {colunas.includes("status") && <SeloDoStatus l={l} />}
          </div>
          <p className={`mt-3 font-mono text-lg font-semibold ${l.entra ? "text-emerald-700" : "text-california-red"}`}>{formatBRL(l.valor.conta)}</p>
          <dl className="mb-4 mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5">
            {resto.map((c) => (
              <div key={c} className="min-w-0">
                <dt className="text-[11px] text-muted-foreground">{campo(c).rotulo}</dt>
                <dd className="truncate text-[13px]" title={mostrar(campo(c), l, hoje)}>{mostrar(campo(c), l, hoje)}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-auto flex items-center gap-2 border-t border-border pt-3">
            {l.pagoEm ? (
              <button type="button" onClick={() => onVerBaixas(l)} className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-semibold hover:bg-muted"><Eye className="h-3.5 w-3.5" /> Ver as baixas</button>
            ) : (
              <button type="button" onClick={() => onBaixar(l)} className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"><CreditCard className="h-3.5 w-3.5" /> Baixar</button>
            )}
            {detalhes(l)}
          </div>
        </article>
      ))}
    </div>
  );
}
