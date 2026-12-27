"use client";

import * as React from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { LinhaDaConferencia, NoDaDreNova } from "@/lib/historico-financeiro/dre-plano-novo";

/** O valor em reais sem o símbolo, com "—" no zero (o mesmo dos outros relatórios do histórico). */
function Valor({ valor }: { valor: number }) {
  if (valor === 0) return <span className="text-muted-foreground">—</span>;
  return <>{valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</>;
}

const GRADE = (
  <colgroup>
    <col style={{ width: 460 }} />
    <col />
    <col />
    <col />
    <col />
    <col />
  </colgroup>
);

/**
 * A DRE de uma empresa num ano pelo plano de contas novo (decisão 304,
 * entrega 3): cada linha é um tipo e abre nos subtipos; o SG&A abre nos três
 * tipos dele. "Conferir com a DRE de hoje" mostra o caminho do lucro líquido
 * de um plano ao outro e o reinvestimento no caixa dos dois.
 */
export function TabelaDreNova({
  nos,
  conferencia,
  fecha,
  depoisDoHistorico,
  fimDoHistorico,
}: {
  nos: NoDaDreNova[];
  conferencia: LinhaDaConferencia[];
  fecha: boolean;
  /** Os trimestres que terminam depois do fim do histórico carregado. */
  depoisDoHistorico: [boolean, boolean, boolean, boolean];
  fimDoHistorico: string;
}) {
  const [abertos, setAbertos] = React.useState<Set<string>>(() => new Set(["SGA"]));
  const [conferindo, setConferindo] = React.useState(false);
  const todos = React.useMemo(() => {
    const chaves: string[] = [];
    const andar = (ns: NoDaDreNova[]) =>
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

  const linhas: { no: NoDaDreNova; nivel: number }[] = [];
  const andar = (ns: NoDaDreNova[], nivel: number) =>
    ns.forEach((n) => {
      linhas.push({ no: n, nivel });
      if (n.filhos.length && abertos.has(n.chave)) andar(n.filhos, nivel + 1);
    });
  andar(nos, 0);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
        <button type="button" onClick={() => setAbertos(new Set(todos))} className="rounded-md px-2 py-1 transition-colors hover:bg-muted">
          Expandir tudo
        </button>
        <span>·</span>
        <button type="button" onClick={() => setAbertos(new Set())} className="rounded-md px-2 py-1 transition-colors hover:bg-muted">
          Recolher tudo
        </button>
        {conferencia.length > 0 && (
          <button
            type="button"
            aria-pressed={conferindo}
            onClick={() => setConferindo((v) => !v)}
            className={cn(
              "ml-auto rounded-full border px-3 py-1.5 text-sm transition-colors",
              conferindo
                ? "border-california-red bg-california-red text-white"
                : "border-border text-foreground hover:border-california-red/40 hover:text-california-red",
            )}
          >
            Conferir com a DRE de hoje
          </button>
        )}
      </div>

      {conferindo && conferencia.length > 0 && (
        <div className="overflow-x-auto rounded-2xl border border-border bg-card shadow-soft">
          <table className="w-full min-w-[900px] table-fixed text-sm">
            {GRADE}
            <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-left font-semibold">Do plano atual para o novo</th>
                {[1, 2, 3, 4].map((t) => (
                  <th key={t} className="px-4 py-3 text-right font-semibold">
                    {t}º tri
                  </th>
                ))}
                <th className="px-4 py-3 text-right font-semibold">Ano</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {conferencia.map((l) => (
                <tr key={l.rotulo} className={cn(l.forte && "bg-muted/30 font-semibold")}>
                  <td className="px-4 py-2.5">{l.rotulo}</td>
                  {l.trimestres.map((v, i) => (
                    <td key={i} className="px-4 py-2.5 text-right font-mono">
                      <Valor valor={v} />
                    </td>
                  ))}
                  <td className="px-4 py-2.5 text-right font-mono">
                    <Valor valor={l.ano} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={cn("border-t border-border px-4 py-3 text-xs", fecha ? "text-muted-foreground" : "font-semibold text-california-red")}>
            {fecha
              ? "O reinvestimento no caixa é o mesmo nos dois planos, trimestre a trimestre. Dentro do resultado, as linhas mudam de lugar: a tarifa bancária vai para o resultado financeiro, a bonificação para pessoal, e o que foi lançado num grupo com o código de outro segue o código."
              : "Atenção: o reinvestimento no caixa não fechou entre os dois planos. Avise quem cuida do sistema antes de usar estes números."}
          </p>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-border bg-card shadow-soft">
        <table className="w-full min-w-[900px] table-fixed text-sm">
          {GRADE}
          <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="px-4 py-3 text-left font-semibold">Linha</th>
              {depoisDoHistorico.map((depois, i) => (
                <th
                  key={i}
                  className="px-4 py-3 text-right font-semibold"
                  title={depois ? `Termina depois de ${fimDoHistorico}: só o que a planilha lançou até lá` : undefined}
                >
                  {i + 1}º tri{depois ? "*" : ""}
                </th>
              ))}
              <th className="px-4 py-3 text-right font-semibold">Ano</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {linhas.map(({ no, nivel }) => {
              if (no.estilo === "titulo") {
                return (
                  <tr key={no.chave} className="bg-muted/40">
                    <td colSpan={6} className="px-4 py-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {no.rotulo}
                    </td>
                  </tr>
                );
              }
              const destaque = no.estilo === "subtotal" || no.estilo === "final";
              const aberto = abertos.has(no.chave);
              return (
                <tr
                  key={no.chave}
                  className={cn(destaque && "bg-muted/30 font-semibold", nivel > 0 && "text-[13px]", (nivel > 1 || no.semAbertura) && "text-muted-foreground")}
                >
                  <td className="px-4 py-2.5" title={no.dica ?? undefined} style={{ paddingLeft: 16 + nivel * 22 }}>
                    <span className="inline-flex items-center gap-1.5">
                      {no.filhos.length ? (
                        <button
                          type="button"
                          onClick={() => alternar(no.chave)}
                          aria-expanded={aberto}
                          className="-ml-1 inline-flex items-center gap-1.5 rounded px-1 text-left hover:bg-muted"
                        >
                          {aberto ? <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />}
                          <span>{no.rotulo}</span>
                        </button>
                      ) : (
                        <span className={cn(nivel > 0 && "pl-[22px]", no.semAbertura && "italic")}>{no.rotulo}</span>
                      )}
                      {no.novo && (
                        <span className="inline-flex items-center rounded-full bg-california-red/10 px-2 py-0.5 text-[11px] font-semibold text-california-red">
                          Novo
                        </span>
                      )}
                    </span>
                  </td>
                  {no.trimestres.map((v, i) => (
                    <td key={i} className={cn("px-4 py-2.5 text-right font-mono", depoisDoHistorico[i] && "text-muted-foreground")}>
                      <Valor valor={v} />
                    </td>
                  ))}
                  <td className="px-4 py-2.5 text-right font-mono">
                    <Valor valor={no.ano} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
