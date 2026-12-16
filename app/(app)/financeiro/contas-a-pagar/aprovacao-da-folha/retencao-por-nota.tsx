"use client";

/**
 * Decisão 322: a conferência da aprovação quando a linha tem mais de um
 * arquivo. A retenção é de cada nota, sobre o valor dela, e o título leva a
 * soma. Com uma NF só entre os arquivos, a base é o valor a pagar (311).
 */
import * as React from "react";
import { Lock } from "lucide-react";
import { Chave, GradeDeRetencoes } from "@/components/financeiro/retencoes-na-fonte";
import { cn, formatCurrency } from "@/lib/utils";
import type { ImpostoRetido, RegimeTributarioFornecedor } from "@/lib/types";
import { retencaoDoRegime, rotuloCurtoDoRegime } from "@/lib/fiscal/nf-da-pp";
import { totalRetido, valoresDaRetencao, type EscolhaDaRetencao } from "@/lib/financeiro/retencao-da-folha";
import type { DocumentoDaFolha } from "./nfs-da-folha";

const brl = (n: number) => formatCurrency(n, "BRL");
const r2 = (n: number) => Math.round(n * 100) / 100;
export type RetencaoNaTela = { ligada: boolean; escolha: EscolhaDaRetencao };

export function retencoesIniciais(notas: DocumentoDaFolha[], regime: RegimeTributarioFornecedor | null): Record<string, RetencaoNaTela> {
  const doRegime = retencaoDoRegime(regime);
  return Object.fromEntries(
    notas.map((d) => {
      const aliquotas: EscolhaDaRetencao["aliquotas"] = {};
      if (regime && doRegime !== "nenhuma")
        for (const [i, a] of Object.entries(d.nf.retidas)) {
          if (a && a > 0 && (doRegime === "todas" || i === "ISS")) aliquotas[i as ImpostoRetido] = a;
        }
      return [d.id, { ligada: Object.keys(aliquotas).length > 0, escolha: { modo: "destrinchada", aliquotas, valoresEditados: {}, ajusteValor: null, motivo: "" } }];
    }),
  );
}
/** A base da retenção de cada nota. */
export const baseDaNota = (d: DocumentoDaFolha, notas: DocumentoDaFolha[], valorAPagar: number) =>
  notas.length === 1 ? valorAPagar : d.nf.valor ?? 0;
export const retidoDaNota = (r: RetencaoNaTela | undefined, base: number) => (r?.ligada ? totalRetido(r.escolha, base) : 0);

export function RetencaoPorNota({
  notas,
  regime,
  quem,
  tomadores,
  estado,
  onEstado,
  valorAPagar,
  desligado,
}: {
  notas: DocumentoDaFolha[];
  regime: RegimeTributarioFornecedor | null;
  quem: string;
  tomadores: { id: string; nome: string; cnpj: string }[];
  estado: Record<string, RetencaoNaTela>;
  onEstado: (e: Record<string, RetencaoNaTela>) => void;
  valorAPagar: number;
  desligado: boolean;
}) {
  const trava = regime === null ? "Regime não consultado: consulte o CNPJ no cartão do colaborador antes de reter." : regime === "mei" ? "MEI: sem retenção na fonte." : null;
  const retidoDe = (d: DocumentoDaFolha) => retidoDaNota(estado[d.id], baseDaNota(d, notas, valorAPagar));
  const total = r2(notas.reduce((s, d) => s + retidoDe(d), 0));
  const mudar = (id: string, f: (e: EscolhaDaRetencao) => EscolhaDaRetencao) => onEstado({ ...estado, [id]: { ...estado[id], escolha: f(estado[id].escolha) } });
  return (
    <div>
      <div className="px-4 py-3">
        <p className="text-sm font-bold">Retenções na fonte, por nota</p>
        <p className="text-xs text-muted-foreground">{quem} · {rotuloCurtoDoRegime(regime)}</p>
        {trava && <p className="mt-1 flex items-center gap-1 text-xs text-california-red"><Lock className="h-3 w-3" />{trava}</p>}
      </div>
      {notas.map((d) => {
        const e = estado[d.id];
        const base = baseDaNota(d, notas, valorAPagar);
        const retido = retidoDe(d);
        return (
          <div key={d.id} className="border-t border-border">
            <div className="flex items-center gap-3 px-4 py-2.5">
              <label htmlFor={`reter-${d.id}`} className={cn("min-w-0 flex-1", !trava && "cursor-pointer")}>
                <span className="block text-[13px] font-semibold">NF {d.nf.numero} <span className="font-mono font-normal text-muted-foreground">· {brl(d.nf.valor ?? 0)}</span></span>
                <span className="block truncate text-[11px] text-muted-foreground">Para {tomadores.find((t) => t.id === d.nf.tomador)?.nome ?? "—"}</span>
              </label>
              {!e.ligada && <span className="text-[11px] text-muted-foreground">sem retenção</span>}
              <Chave id={`reter-${d.id}`} ligada={e.ligada && !trava} desligada={desligado || !!trava} onChange={(v) => onEstado({ ...estado, [d.id]: { ...e, ligada: v } })} rotulo={`Reter na fonte da NF ${d.nf.numero}`} />
            </div>
            {e.ligada && !trava && (
              <div className="px-4 pb-3">
                <GradeDeRetencoes
                  aliquotas={e.escolha.aliquotas}
                  valores={valoresDaRetencao(e.escolha, base)}
                  base={base}
                  regime={regime}
                  quemRecebe="colaborador"
                  onAliquota={(i, a) => mudar(d.id, (x) => { const { [i]: _f, ...resto } = x.valoresEditados; return { ...x, aliquotas: { ...x.aliquotas, [i]: a }, valoresEditados: resto }; })}
                  onValor={(i, v) => mudar(d.id, (x) => ({ ...x, valoresEditados: { ...x.valoresEditados, [i]: r2(v) } }))}
                  retido={retido}
                  liquido={r2(base - retido)}
                />
              </div>
            )}
          </div>
        );
      })}
      <div className="space-y-0.5 border-t border-sky-200 bg-sky-50 px-4 py-2.5 text-[12px] tabular-nums text-sky-900">
        <div className="flex justify-between"><span>Título a pagar</span><span className="font-mono">{brl(valorAPagar)}</span></div>
        {notas.filter((d) => retidoDe(d) > 0).map((d) => (
          <div key={d.id} className="flex justify-between"><span>Retido da NF {d.nf.numero}</span><span className="font-mono">− {brl(retidoDe(d))}</span></div>
        ))}
        <div className="flex justify-between border-t border-sky-200 pt-1 font-bold"><span>O banco paga</span><span className="font-mono">{brl(r2(valorAPagar - total))}</span></div>
        <p className="pt-0.5 text-[11.5px]">{notas.length === 1 ? "A NF entra" : `As ${notas.length} NFs entram`} em Notas Fiscais. O imposto de cada uma vai para a guia do CNPJ dela.</p>
      </div>
    </div>
  );
}
