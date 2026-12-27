"use client";

import * as React from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { NoEmColunas } from "@/lib/historico-financeiro/no-em-colunas";

/** O valor em reais sem o símbolo, com "—" no zero (o mesmo dos outros relatórios do histórico). */
function Valor({ valor }: { valor: number }) {
  if (valor === 0) return <span className="text-muted-foreground">—</span>;
  return (
    <>
      {valor.toLocaleString("pt-BR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}
    </>
  );
}

export type ColunaDaArvore = { chave: string; rotulo: string; dica?: string };

/**
 * A DRE no plano de contas novo com um valor por coluna (decisão 304, entrega
 * 4): uma coluna por empresa, na consolidada, ou por regional. Cada linha é um
 * tipo e abre no que ele tem dentro; o SG&A abre nos três tipos dele. Grade
 * fixa (`table-fixed` + `colgroup`); com muitas colunas, a fonte e o respiro
 * apertam, como a consolidada do Fechamento.
 *
 * `recolhido` é a chave do título a partir do qual as linhas ficam escondidas
 * até a pessoa abrir (o "Abaixo da DRE" da consolidada), com o texto do botão.
 */
export function TabelaEmArvore({ colunas, nos, recolhido }: { colunas: ColunaDaArvore[]; nos: NoEmColunas[]; recolhido?: { chave: string; rotulo: string } }) {
  const [abertos, setAbertos] = React.useState<Set<string>>(() => new Set(["SGA"]));
  const [mostrandoORecolhido, setMostrandoORecolhido] = React.useState(false);
  const todos = React.useMemo(() => {
    const chaves: string[] = [];
    const andar = (ns: NoEmColunas[]) =>
      ns.forEach((n) => {
        if (n.filhos.length) {
          chaves.push(n.chave);
          andar(n.filhos);
        }
      });
    andar(nos);
    return chaves;
  }, [nos]);
  const alternar = (chave: string) =>
    setAbertos((s) => {
      const n = new Set(s);
      if (n.has(chave)) n.delete(chave);
      else n.add(chave);
      return n;
    });

  const corte = recolhido ? nos.findIndex((n) => n.chave === recolhido.chave) : -1;
  type Linha = { no: NoEmColunas; nivel: number };
  const achatar = (ns: NoEmColunas[], nivel = 0): Linha[] =>
    ns.flatMap((n) => [{ no: n, nivel }, ...(n.filhos.length && abertos.has(n.chave) ? achatar(n.filhos, nivel + 1) : [])]);
  const antes = achatar(corte >= 0 ? nos.slice(0, corte) : nos);
  const depois = corte >= 0 && mostrandoORecolhido ? achatar(nos.slice(corte)) : [];

  const larga = colunas.length > 7;
  const rotulo = larga ? 300 : 400;
  const celula = larga ? "px-3" : "px-4";
  const botaoDoRecolhido = recolhido && corte >= 0 && (
    <tr>
      <td colSpan={colunas.length + 1} className={cn(celula, "py-2")}>
        <button
          type="button"
          onClick={() => setMostrandoORecolhido((v) => !v)}
          aria-expanded={mostrandoORecolhido}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-california-red hover:underline"
        >
          {mostrandoORecolhido ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          {mostrandoORecolhido ? "Esconder" : "Mostrar"} {recolhido.rotulo}
        </button>
      </td>
    </tr>
  );

  const desenhar = ({ no, nivel }: Linha) => {
    if (no.estilo === "titulo") {
      return (
        <tr key={no.chave} className="bg-muted/40">
          <td colSpan={colunas.length + 1} className={cn(celula, "py-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground")}>
            {no.rotulo}
          </td>
        </tr>
      );
    }
    const destaque = no.estilo === "subtotal" || no.estilo === "final";
    const aberto = abertos.has(no.chave);
    return (
      <tr key={no.chave} className={cn(destaque && "bg-muted/30 font-semibold", (nivel > 1 || no.semAbertura) && "text-muted-foreground")}>
        <td className={cn(celula, "py-2.5")} title={no.dica ?? undefined} style={{ paddingLeft: (larga ? 12 : 16) + nivel * 20 }}>
          <span className="inline-flex items-center gap-1.5">
            {no.filhos.length ? (
              <button
                type="button"
                onClick={() => alternar(no.chave)}
                aria-expanded={aberto}
                className="-ml-1 inline-flex items-center gap-1.5 rounded px-1 text-left hover:bg-muted"
              >
                {aberto ? (
                  <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                ) : (
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                )}
                <span>{no.rotulo}</span>
              </button>
            ) : (
              <span className={cn(nivel > 0 && "pl-[22px]", no.semAbertura && "italic")}>{no.rotulo}</span>
            )}
            {no.novo && (
              <span className="inline-flex items-center rounded-full bg-california-red/10 px-2 py-0.5 text-[11px] font-semibold text-california-red">Novo</span>
            )}
          </span>
        </td>
        {no.valores.map((v, i) => (
          <td key={colunas[i]?.chave ?? i} className={cn(celula, "py-2.5 text-right font-mono")}>
            {v === null ? null : <Valor valor={v} />}
          </td>
        ))}
      </tr>
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-1 text-xs text-muted-foreground">
        <button type="button" onClick={() => setAbertos(new Set(todos))} className="rounded-md px-2 py-1 transition-colors hover:bg-muted">
          Expandir tudo
        </button>
        <span>·</span>
        <button type="button" onClick={() => setAbertos(new Set())} className="rounded-md px-2 py-1 transition-colors hover:bg-muted">
          Recolher tudo
        </button>
      </div>
      <div className="relative overflow-x-auto rounded-2xl border border-border bg-card shadow-soft">
        <table className={cn("w-full table-fixed", larga ? "text-[13px]" : "text-sm")} style={{ minWidth: rotulo + colunas.length * (larga ? 112 : 138) }}>
          <colgroup>
            <col style={{ width: rotulo }} />
            {colunas.map((c) => (
              <col key={c.chave} />
            ))}
          </colgroup>
          <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className={cn(celula, "py-3 text-left font-semibold")}>Linha</th>
              {colunas.map((c) => (
                <th key={c.chave} className={cn(celula, "py-3 text-right font-semibold")} title={c.dica}>
                  {c.rotulo}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {antes.map(desenhar)}
            {botaoDoRecolhido}
            {depois.map(desenhar)}
          </tbody>
        </table>
      </div>
    </div>
  );
}
