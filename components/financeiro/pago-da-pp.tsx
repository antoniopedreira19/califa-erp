"use client";

/**
 * Decisão 307: o que foi pago por uma PP, nas telas da PP. A PP mostra o valor
 * que a produção emitiu; quando a baixa foi diferente (juros e multa, desconto
 * do fornecedor, arredondamento, baixa parcial com motivo), aparecem o que foi
 * pago, a diferença e quanto a PP pesa no Realizado (regra B).
 *
 * `producao`: as telas do job (/jobs/…) mostram o pago, o desconto e os juros
 * (que entram no Realizado desde 14/12/2026) — sem motivo, sem "falta pagar",
 * sem arredondamento (comentário do Tiago, 05/12/2026). As telas do financeiro
 * mostram a conta inteira. O motivo,
 * de todo jeito, só chega a admin e financeiro (o banco decide).
 */

import * as React from "react";
import { AlertTriangle, Info } from "lucide-react";
import { cn, formatCurrency } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { carregarPagoDasPPs } from "@/app/(app)/financeiro/actions-pago-das-pps";
import {
  nomeDaDiferenca,
  pagoPorPP,
  rotuloCurtoDoPago,
  type PagoDaPP,
} from "@/lib/financeiro/diferenca-na-baixa";

const moeda = (n: number, m = "BRL") => formatCurrency(n, m);

/** O pago das PPs, lido uma vez por conjunto de ids (uma chamada só). */
export function usePagoDasPPs(ids: string[]): Map<string, PagoDaPP> {
  const chave = React.useMemo(() => [...new Set(ids)].sort().join(","), [ids]);
  const [mapa, setMapa] = React.useState<Map<string, PagoDaPP>>(() => new Map());
  React.useEffect(() => {
    if (!chave) {
      setMapa(new Map());
      return;
    }
    let vivo = true;
    carregarPagoDasPPs(chave.split(",")).then((linhas) => {
      if (vivo) setMapa(pagoPorPP(linhas));
    });
    return () => {
      vivo = false;
    };
  }, [chave]);
  return mapa;
}

function Linha({ rotulo, valor, forte, className }: { rotulo: string; valor: string; forte?: boolean; className?: string }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-2", className)}>
      <span className={cn(forte ? "font-semibold" : "text-muted-foreground")}>{rotulo}</span>
      <span className={cn("font-mono", forte && "font-semibold")}>{valor}</span>
    </div>
  );
}

/** As linhas da conta: valor da PP, juros, desconto, arredondamento. */
function LinhasDaConta({ x, producao, m = "BRL" }: { x: PagoDaPP; producao: boolean; m?: string }) {
  return (
    <>
      <Linha rotulo="Valor da PP" valor={moeda(x.valor, m)} />
      {x.juros > 0.004 && <Linha rotulo="(+) Juros e multa" valor={moeda(x.juros, m)} />}
      {x.desconto > 0.004 && (
        <Linha rotulo={`(−) ${nomeDaDiferenca("desconto", x.ehVerba)}`} valor={`− ${moeda(x.desconto, m)}`} />
      )}
      {Math.abs(x.arredondamento) > 0.004 && !producao && (
        <Linha
          rotulo={x.arredondamento > 0 ? "(−) Arredondamento" : "(+) Arredondamento"}
          valor={`${x.arredondamento > 0 ? "− " : ""}${moeda(Math.abs(x.arredondamento), m)}`}
        />
      )}
    </>
  );
}

function Motivos({ x, producao, className }: { x: PagoDaPP; producao: boolean; className?: string }) {
  if (producao || !x.motivos?.length) return null;
  return (
    <>
      {x.motivos.map((mo, i) => (
        <p key={i} className={cn("mt-1.5 border-t border-border/70 pt-1.5 text-[11px] leading-snug", className)}>
          <span className="font-semibold">{nomeDaDiferenca(mo.tipo, x.ehVerba)}:</span> <span className="text-muted-foreground">{mo.texto}</span>
        </p>
      ))}
    </>
  );
}

// ---------------------------------------------------------------------------
// A tela da PP (coluna Dados)
// ---------------------------------------------------------------------------

/** No lugar do par "Valor · Quantidade": o valor da PP e, quando a baixa foi
 *  diferente, o bloco "Pago". */
export function ValorEPagoDaPP({
  valor,
  quantidade,
  pago,
  producao,
  Rotulo,
}: {
  valor: number;
  quantidade: React.ReactNode;
  pago: PagoDaPP | null;
  producao: boolean;
  Rotulo: (p: { rotulo: string; children: React.ReactNode }) => React.ReactElement;
}) {
  const x = pago && pago.diferente ? pago : null;
  const falta = x && !producao ? x.falta : 0;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 border-t border-border pt-3">
        <Rotulo rotulo="Valor da PP">
          <p className="font-mono text-base font-bold">{moeda(valor)}</p>
        </Rotulo>
        <Rotulo rotulo="Quantidade">
          <p className="text-[13px] font-semibold">{quantidade}</p>
        </Rotulo>
      </div>
      {x && (
        <div className={cn("rounded-xl border px-3 py-2.5", falta > 0.004 ? "border-amber-200 bg-amber-50/70" : "border-border bg-muted/30")}>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Pago</p>
            <span className="font-mono text-base font-bold">{moeda(x.pago)}</span>
          </div>
          <div className="space-y-0.5 text-[11.5px]">
            <LinhasDaConta x={x} producao={producao} />
            {falta > 0.004 && <Linha rotulo="Falta pagar" valor={moeda(falta)} forte className="text-amber-800" />}
          </div>
          <Motivos x={x} producao={producao} />
          <p className="mt-1.5 border-t border-border/70 pt-1.5 text-[11px] text-muted-foreground">
            No Realizado do job: <b className="font-mono text-foreground">{moeda(x.noRealizado)}</b>
          </p>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// A aba de PPs do job: o pago embaixo do valor
// ---------------------------------------------------------------------------

export function PagoEmbaixoDoValor({ pago, producao }: { pago: PagoDaPP | null | undefined; producao: boolean }) {
  if (!pago?.diferente) return null;
  const r = rotuloCurtoDoPago(pago, producao);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className={cn(
            "mt-0.5 flex cursor-default items-center justify-end gap-1 font-sans text-[10.5px] font-medium",
            r.alerta ? "text-amber-700" : "text-muted-foreground",
          )}
        >
          {r.alerta ? <AlertTriangle className="h-3 w-3" /> : <Info className="h-3 w-3" />}
          {r.texto}
        </span>
      </TooltipTrigger>
      <TooltipContent side="left">
        <div className="w-[280px] space-y-1 text-left text-[11.5px] leading-snug">
          <LinhasDaConta x={pago} producao={producao} />
          <Linha rotulo="Pago" valor={moeda(pago.pago)} forte />
          {!producao && pago.falta > 0.004 && <Linha rotulo="Falta pagar" valor={moeda(pago.falta)} forte />}
          <Linha rotulo="No Realizado do job" valor={moeda(pago.noRealizado)} />
        </div>
      </TooltipContent>
    </Tooltip>
  );
}

// ---------------------------------------------------------------------------
// O painel do item na Planilha Interna
// ---------------------------------------------------------------------------

/** No cartão da PP paga diferente: a conta e quanto ela pesa no Realizado. */
export function PagoNoCartaoDaPP({ pago, producao, moedaDoJob = "BRL" }: { pago: PagoDaPP | null | undefined; producao: boolean; moedaDoJob?: string }) {
  if (!pago?.diferente) return null;
  const x = pago;
  const falta = producao ? 0 : x.falta;
  const mudou = Math.abs(x.noRealizado - x.valor) > 0.004;
  return (
    <div className={cn("rounded-lg border px-3 py-2 text-[11.5px]", falta > 0.004 ? "border-amber-200 bg-amber-50/70" : "border-border bg-muted/30")}>
      <div className="space-y-0.5">
        <LinhasDaConta x={x} producao={producao} m={moedaDoJob} />
        <Linha rotulo="Pago" valor={moeda(x.pago, moedaDoJob)} forte />
        {falta > 0.004 && <Linha rotulo="Falta pagar" valor={moeda(falta, moedaDoJob)} forte className="text-amber-800" />}
      </div>
      <Motivos x={x} producao={producao} />
      <div className="mt-1.5 flex items-baseline justify-between gap-2 border-t border-border/70 pt-1.5">
        <span className="font-semibold">No Realizado do item</span>
        <span className="font-mono">
          <b>{moeda(x.noRealizado, moedaDoJob)}</b>
          {mudou && (
            <span className="ml-1 text-muted-foreground">
              ({x.noRealizado < x.valor ? "−" : "+"} {moeda(Math.abs(x.noRealizado - x.valor), moedaDoJob)})
            </span>
          )}
        </span>
      </div>
    </div>
  );
}

/** No topo do painel: quando alguma PP do item foi paga diferente, como as PPs viram o Realizado. */
export function AjusteDoItem({
  pps,
  pagos,
  producao,
  moedaDoJob,
}: {
  pps: Array<{ id: string; valor: number | string }>;
  pagos: Map<string, PagoDaPP>;
  producao: boolean;
  moedaDoJob: string;
}) {
  const xs = pps.map((p) => pagos.get(p.id)).filter((x): x is PagoDaPP => !!x);
  if (!xs.some((x) => x.diferente)) return null;
  const f = (n: number) => formatCurrency(n, moedaDoJob);
  const emPPs = pps.reduce((t, p) => t + Number(p.valor), 0);
  const desconto = xs.reduce((t, x) => t + x.desconto, 0);
  const arred = xs.reduce((t, x) => t + x.arredondamento, 0);
  const juros = xs.reduce((t, x) => t + x.juros, 0);
  const falta = xs.filter((x) => x.diferente).reduce((t, x) => t + x.falta, 0);
  const real = pps.reduce((t, p) => t + (pagos.get(p.id)?.noRealizado ?? Number(p.valor)), 0);
  const partes = [`${f(emPPs)} em PPs`];
  // Decisão 308: no item só de verbas, o desconto é a verba paga a menos.
  const soVerba = xs.length > 0 && xs.every((x) => x.ehVerba);
  if (desconto > 0.004) partes.push(`− ${f(desconto)} de ${soVerba ? "verba paga a menos" : "desconto do fornecedor"}`);
  if (Math.abs(arred) > 0.004 && !producao) partes.push(`${arred > 0 ? "−" : "+"} ${f(Math.abs(arred))} de arredondamento`);
  if (juros > 0.004) partes.push(`+ ${f(juros)} de juros e multa`);
  const notas: string[] = [];
  if (producao && desconto <= 0.004 && juros <= 0.004) notas.push(`${f(xs.reduce((t, x) => t + x.pago, 0))} pagos`);
  if (falta > 0.004 && !producao) notas.push(`${f(falta)} ainda a pagar, já no Realizado`);
  return (
    <div className="col-span-3 flex items-center justify-between gap-3 border-t border-border px-4 py-3">
      <span className="flex min-w-0 flex-col gap-1">
        <span className="text-[9.5px] font-bold uppercase tracking-[0.08em] text-muted-foreground">No Realizado do item</span>
        <span className="font-mono text-[11px] text-muted-foreground">
          {partes.join(" ")}
          {notas.length ? ` · ${notas.join(" · ")}` : ""}
        </span>
      </span>
      <span className="font-mono text-[15px] font-bold">{f(real)}</span>
    </div>
  );
}
