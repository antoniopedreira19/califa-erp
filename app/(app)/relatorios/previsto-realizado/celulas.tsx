"use client";

import * as React from "react";
import { Clock } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { corDaDiferenca, diferenca, formatar, percentual, type Celula, type Natureza } from "@/lib/relatorios/previsto-realizado";

export const TD = "px-2.5 py-2 text-right tabular-nums whitespace-nowrap";
const TRACO = <span className="text-muted-foreground/60">—</span>;
const zero = (v: number) => Math.abs(v) < 0.005;

export const Valor = ({ v, casas = 2 }: { v: number; casas?: number }) => (zero(v) ? TRACO : <>{formatar(v, casas)}</>);

/** O valor que abre os títulos que o compõem, com o relógio quando há atraso. */
export function ValorAbre({
  valor,
  rotulo,
  onAbrir,
  casas = 2,
  atraso = 0,
  atrasoFora = false,
}: {
  valor: number;
  rotulo: string;
  onAbrir: () => void;
  casas?: number;
  atraso?: number;
  /** O atraso de cliente não soma no valor. */
  atrasoFora?: boolean;
}) {
  if (zero(valor) && zero(atraso)) return TRACO;
  return (
    <>
      {!zero(atraso) && (
        <Dica
          rotulo="Em atraso"
          conteudo={`R$ ${formatar(atraso)} em atraso${atrasoFora ? ", fora da conta" : ""}`}
          className="mr-1.5 inline-flex align-[-2px] text-amber-600"
        >
          <Clock className="h-3.5 w-3.5" />
        </Dica>
      )}
      <button
        type="button"
        onClick={onAbrir}
        aria-label={`${rotulo}: ver os títulos`}
        className="rounded-sm decoration-dotted underline-offset-4 hover:text-california-red hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-california-red/40"
      >
        {zero(valor) ? "—" : formatar(valor, casas)}
      </button>
    </>
  );
}

export function Diferenca({ c, natureza, casas = 2 }: { c: Celula; natureza: Natureza; casas?: number }) {
  const d = diferenca(c);
  if (zero(d)) return TRACO;
  return (
    <span className={corDaDiferenca(d, natureza)}>
      {d > 0 ? "+" : "−"}
      {formatar(Math.abs(d), casas)}
    </span>
  );
}

export function Percentual({ c, natureza }: { c: Celula; natureza: Natureza }) {
  const p = percentual(c);
  if (p === null || Math.abs(p) < 0.05) return TRACO;
  return (
    <span className={corDaDiferenca(diferenca(c), natureza)}>
      {Math.abs(p) > 999 ? (p > 0 ? ">999" : "<−999") : `${p > 0 ? "+" : "−"}${formatar(Math.abs(p), 1)}`}%
    </span>
  );
}
