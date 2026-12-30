"use client";

/**
 * Decisão 368: o pé da Movimentação separa o que é do SISTEMA (o que está
 * lançado aqui) do que é do BANCO (o saldo informado, com o comprovante), e só
 * compara os dois no mesmo dia.
 */
import * as React from "react";
import { Check, ChevronDown, ChevronUp, Landmark, Lock, Monitor, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Valor } from "@/components/valores-ocultos";
import { cn, formatCurrency } from "@/lib/utils";
import type { ConferenciaDaConta } from "./conferencia-dados";
import { bate, contaDoSistema, ddmm, lancamentos, lerComparacao, semCifrao } from "./leitura-da-comparacao";
import type { ResumoDaMovimentacao } from "./movimentacao-tipos";

export interface SaldosDoRodape {
  /** O período aberto na tela. */
  de: string;
  ate: string;
  resumo: ResumoDaMovimentacao;
  /** O saldo do sistema hoje, quando o período aberto não chega até hoje. */
  saldoHoje: number | null;
}

const r$ = (n: number) => <Valor texto={formatCurrency(n)} />;
const num = (n: number) => <Valor texto={semCifrao(n)} mascara="••••••" />;
const vespera = (d: string) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) - 1)).toISOString().slice(0, 10);

function Selo({ lado }: { lado: "sistema" | "banco" }) {
  const Icone = lado === "sistema" ? Monitor : Landmark;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset",
        lado === "sistema" ? "bg-slate-100 text-slate-800 ring-slate-300" : "bg-amber-50 text-amber-900 ring-amber-300",
      )}
    >
      <Icone className="h-3 w-3" aria-hidden />
      {lado === "sistema" ? "Sistema" : "Banco"}
    </span>
  );
}

function Numero({ rotulo, valor, sub, cor }: { rotulo: React.ReactNode; valor: React.ReactNode; sub: React.ReactNode; cor?: string }) {
  return (
    <div className="min-w-0">
      <div className="flex h-5 items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground">{rotulo}</div>
      <p className={cn("mt-0.5 whitespace-nowrap text-[17px] font-semibold leading-tight tabular-nums", cor)}>{valor}</p>
      <div className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{sub}</div>
    </div>
  );
}

function Conta({ rotulo, valor, total, sinal, nota }: { rotulo: string; valor: number; total?: boolean; sinal?: "+" | "−"; nota?: React.ReactNode }) {
  return (
    <div className={cn("flex items-baseline gap-2 py-[3px] text-[13px]", total && "mt-0.5 border-t border-border pt-1 font-semibold")}>
      <span className="w-3 shrink-0 text-center text-muted-foreground" aria-hidden>{total ? "=" : sinal}</span>
      <span className="min-w-0 flex-1">
        {rotulo}
        {nota && <span className="ml-2 text-[11px] font-normal text-muted-foreground">{nota}</span>}
      </span>
      <span className={cn("whitespace-nowrap tabular-nums", valor < 0 && "text-california-red")}>{num(valor)}</span>
    </div>
  );
}

/** O texto da comparação, com o valor em R$ que ele traz também oculto. */
function TextoComValor({ texto }: { texto: string }) {
  return (
    <span>
      {texto.split(/(-?R\$\s?[\d.]+,\d{2})/).map((t, i) => (i % 2 ? <Valor key={i} texto={t} /> : t))}
    </span>
  );
}

/** Aberto ou fechado, continua assim ao trocar de conta. */
let abertoAgora = false;

export function RodapeSistemaBanco({
  s,
  c,
  motivo,
  fechando,
  onInformar,
  onFechar,
  onComprovante,
}: {
  s: SaldosDoRodape;
  c: ConferenciaDaConta;
  motivo: string | null;
  fechando: boolean;
  onInformar: () => void;
  onFechar: () => void;
  onComprovante: () => void;
}) {
  const [mais, setMais] = React.useState(abertoAgora);
  const u = c.ultimo;
  const dia = c.fechavel?.data ?? null;
  const Seta = mais ? ChevronDown : ChevronUp;
  const comHoje = s.ate >= c.hoje;
  const { realizado, abertoAntes, previsto } = contaDoSistema(s.resumo);
  const hoje = s.saldoHoje ?? realizado;
  const depois = u ? c.aConciliarHoje.n - u.aConciliar.n : 0;
  const l = lerComparacao(c);
  const partes = c.aplicacao && u?.partes ? ([["Corrente", u.partes.corrente], [c.aplicacao.nome, u.partes.aplicacao]] as const) : [];
  const corDif = !u ? undefined : bate(u.diferenca) ? "text-emerald-700" : "text-red-700";
  const fonte = !u ? (
    "Nenhum saldo informado"
  ) : (
    <>
      Informado ·{" "}
      <button type="button" onClick={onComprovante} title={u.informadoPor ? `Informado por ${u.informadoPor}` : undefined} className="font-medium text-foreground underline underline-offset-2">
        comprovante
      </button>
    </>
  );

  return (
    <section aria-label="Saldos da conta" className="rounded-xl border border-border bg-card shadow-[0_-4px_16px_rgba(0,0,0,0.06)]">
      {mais && (
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] divide-x divide-border border-b border-border">
          <div className="px-5 py-3">
            <div className="mb-1 flex items-center gap-2">
              <Selo lado="sistema" />
              <h3 className="text-[13px] font-semibold">Do saldo anterior ao previsto</h3>
            </div>
            <Conta rotulo={`Saldo em ${ddmm(vespera(s.de))}`} valor={s.resumo.saldoAnterior} />
            <Conta sinal="+" rotulo="Entradas já recebidas" valor={s.resumo.entradasRealizadas} />
            <Conta sinal="−" rotulo="Saídas já pagas" valor={s.resumo.saidasRealizadas} />
            <Conta total rotulo={comHoje ? "Saldo hoje" : `Saldo em ${ddmm(s.ate)}`} valor={realizado} />
            <Conta sinal="+" rotulo="A receber no período" valor={s.resumo.entradasPrevistas} />
            <Conta sinal="−" rotulo="A pagar no período" valor={s.resumo.saidasPrevistas} />
            {!bate(abertoAntes) && <Conta sinal={abertoAntes < 0 ? "−" : "+"} rotulo="Em aberto de antes do período" valor={Math.abs(abertoAntes)} />}
            <Conta total rotulo={`Saldo previsto em ${ddmm(s.ate)}`} valor={previsto} />
          </div>
          <div className="flex flex-col px-5 py-3">
            <h3 className="mb-1 text-[13px] font-semibold">{u ? `Sistema e banco no mesmo dia: ${ddmm(u.data)}` : "Sistema e banco no mesmo dia"}</h3>
            <table className="w-full table-fixed text-[13px]">
              <colgroup>
                <col />
                <col className="w-[27%]" />
                <col className="w-[27%]" />
                <col className="w-[22%]" />
              </colgroup>
              <thead>
                <tr className="text-right text-xs text-muted-foreground">
                  <th />
                  <th className="py-1 font-normal"><Selo lado="sistema" /></th>
                  <th className="py-1 font-normal"><Selo lado="banco" /></th>
                  <th className="py-1 font-normal">Diferença</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {partes.map(([nome, p]) => (
                  <tr key={nome}>
                    <td className="truncate py-[3px]" title={nome}>{nome}</td>
                    <td className="text-right">{num(p.sistema)}</td>
                    <td className="text-right">{num(p.banco)}</td>
                    <td className={cn("text-right", bate(p.banco - p.sistema) ? "text-emerald-700" : "text-red-700")}>{num(p.banco - p.sistema)}</td>
                  </tr>
                ))}
                <tr className="border-t border-border font-semibold">
                  <td className="py-1">{partes.length ? "Total" : "Saldo da conta"}</td>
                  <td className="text-right">{u ? num(u.sistema) : "—"}</td>
                  <td className="text-right">{u ? num(u.valor) : "—"}</td>
                  <td className={cn("text-right", corDif)}>{u ? num(u.diferenca) : "—"}</td>
                </tr>
              </tbody>
            </table>
            <p className={cn("mt-2 flex items-start gap-1.5 rounded-md px-2.5 py-1.5 text-xs", l.tom === "ok" ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-900")}>
              {l.tom === "ok" ? <Check className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden /> : <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />}
              <TextoComValor texto={l.texto} />
            </p>
            {u && depois > 0 && (
              <p className="mt-1.5 text-[11px] text-muted-foreground">
                Depois de {ddmm(u.data)}: {lancamentos(depois)} a conciliar, ainda sem saldo do banco para comparar.
              </p>
            )}
          </div>
        </div>
      )}
      <div className="flex items-center gap-5 px-5 py-3">
        <button
          type="button"
          aria-expanded={mais}
          onClick={() => {
            abertoAgora = !mais;
            setMais(!mais);
          }}
          className="inline-flex w-[104px] shrink-0 items-center gap-1.5 rounded text-left text-[13px] font-medium text-foreground hover:text-california-red focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-california-red/40"
        >
          {mais ? "Menos informações" : "Mais informações"}
          <Seta className="h-4 w-4 shrink-0" aria-hidden />
        </button>
        <div className="grid flex-[2] grid-cols-2 gap-4 border-l border-border pl-5">
          <Numero rotulo={<><Selo lado="sistema" /> hoje</>} valor={r$(hoje)} cor={hoje < 0 ? "text-red-700" : undefined} sub={c.aConciliarHoje.n ? `${lancamentos(c.aConciliarHoje.n)} a conciliar` : "Tudo conciliado"} />
          <Numero rotulo={<><Selo lado="sistema" /> previsto em {ddmm(s.ate)}</>} valor={r$(previsto)} cor={previsto < 0 ? "text-red-700" : "text-violet-700"} sub={comHoje ? "Hoje + o que está em aberto" : "O do dia + o que ficou em aberto"} />
        </div>
        <div className="grid flex-[3] grid-cols-3 gap-4 border-l border-border pl-5">
          <Numero rotulo={<><Selo lado="sistema" />{u && ` em ${ddmm(u.data)}`}</>} valor={u ? r$(u.sistema) : "—"} sub="O que estava lançado" />
          <Numero rotulo={<><Selo lado="banco" />{u && ` em ${ddmm(u.data)}`}</>} valor={u ? r$(u.valor) : "—"} sub={fonte} />
          <Numero
            rotulo={u ? `Diferença em ${ddmm(u.data)}` : "Diferença"}
            valor={!u ? "—" : bate(u.diferenca) ? <span className="inline-flex items-center gap-1"><Check className="h-4 w-4" aria-hidden /> Bate</span> : r$(u.diferenca)}
            cor={corDif}
            sub={!u ? "Informe o saldo do banco" : bate(u.diferenca) ? "Os dois são iguais" : u.diferenca > 0 ? "O banco tem a mais" : "O banco tem a menos"}
          />
        </div>
        <div className="flex shrink-0 flex-col gap-1.5 border-l border-border pl-5">
          <Button size="sm" variant="secondary" onClick={onInformar}>Informar saldo</Button>
          <Tooltip>
            <TooltipTrigger asChild>
              <span tabIndex={motivo ? 0 : -1}>
                <Button size="sm" variant="outline" className="w-full" disabled={!!motivo || fechando} onClick={onFechar}>
                  <Lock className="mr-1.5 h-3.5 w-3.5" />
                  {dia ? `Fechar até ${ddmm(dia)}` : "Fechar"}
                </Button>
              </span>
            </TooltipTrigger>
            {motivo && <TooltipContent className="max-w-[260px]">{motivo}</TooltipContent>}
          </Tooltip>
        </div>
      </div>
    </section>
  );
}
