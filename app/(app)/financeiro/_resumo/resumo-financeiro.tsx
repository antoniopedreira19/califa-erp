"use client";

/**
 * O Resumo no topo da Central Financeira (decisão 315): o saldo, os próximos
 * dez dias, o que se paga e se recebe no dia e os maiores atrasos. As contas
 * vêm prontas do servidor (`montarResumo`); aqui só se escolhe o dia. Cada
 * nome e valor leva à lista já recortada (`linkDoRecorte`).
 */

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, ChevronLeft, ChevronRight, Landmark } from "lucide-react";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import { cn } from "@/lib/utils";
import { formatarBRLCompleto as brl } from "@/lib/rh/dashboard-formatos";
import { linkDoRecorte, type QuadroDoDia, type ResumoDoFinanceiro } from "@/lib/financeiro/resumo";
import { COR, diaMes } from "./formato";
import { Valor } from "@/components/valores-ocultos";

const GraficoDezDias = dynamic(() => import("./grafico-dez-dias"), {
  ssr: false,
  loading: () => <div className="h-[240px]" />,
});

const ATRASOS_POR_PAGINA = 3;

interface Props {
  resumo: ResumoDoFinanceiro;
  /** As empresas que o link do a pagar pede (ver `linkDoRecorte`). */
  empresas: string[];
}

export function ResumoFinanceiro({ resumo, empresas }: Props) {
  const [indice, setIndice] = React.useState(0);
  const dia = resumo.dias[indice];
  const ehHoje = indice === 0;
  // Meio-dia: a data sozinha seria lida em UTC e cairia na véspera.
  const data = new Date(`${dia.data}T12:00:00`);
  const seta =
    "rounded-lg p-1.5 transition-colors hover:bg-white/15 disabled:opacity-30 disabled:hover:bg-transparent";

  return (
    <section aria-label="Resumo do financeiro" className="grid grid-cols-12 gap-4">
      <div
        className="col-span-12 flex flex-col justify-between rounded-2xl p-5 text-white shadow-soft lg:col-span-4"
        style={{ background: COR.saldo }}
      >
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <span className="text-5xl font-bold leading-none tabular-nums">{data.getDate()}</span>
            <span className="leading-tight">
              <span className="block text-base font-semibold">
                {data.toLocaleDateString("pt-BR", { month: "long" })}
              </span>
              <span className="block text-sm text-white/90">
                {data.toLocaleDateString("pt-BR", { weekday: "long" })}
              </span>
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Dia anterior"
              disabled={ehHoje}
              onClick={() => setIndice(indice - 1)}
              className={seta}
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={ehHoje}
              onClick={() => setIndice(0)}
              className={cn("rounded-lg px-2 py-1 text-xs font-semibold disabled:opacity-60", !ehHoje && "bg-white/15")}
            >
              Hoje
            </button>
            <button
              type="button"
              aria-label="Próximo dia"
              disabled={indice >= resumo.dias.length - 1}
              onClick={() => setIndice(indice + 1)}
              className={seta}
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
        <Link href="/financeiro/conciliacao" prefetch={false} className="group mt-6 block">
          <p className="flex items-center gap-2 text-sm text-white/90">
            <Landmark className="h-4 w-4" />
            {ehHoje ? "Saldo em contas" : `Saldo previsto em ${diaMes(dia.data)}`}
          </p>
          <p className="mt-1 whitespace-nowrap text-[34px] font-bold leading-tight tabular-nums group-hover:underline">
            <Valor texto={brl(ehHoje ? resumo.saldoCorrente + resumo.saldoAplicado : dia.saldo)} />
          </p>
          <p className="mt-1 text-xs tabular-nums text-white/90">
            {ehHoje
              ? <>Conta corrente <Valor texto={brl(resumo.saldoCorrente)} /> · Aplicado <Valor texto={brl(resumo.saldoAplicado)} /></>
              : "Sem contar os recebimentos em atraso"}
          </p>
        </Link>
      </div>

      <div className="col-span-12 flex flex-col rounded-2xl border border-border bg-card p-5 shadow-soft lg:col-span-8">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-foreground">Próximos {resumo.dias.length} dias</h2>
          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            {(
              [
                ["Saldo previsto", COR.saldo],
                ["A receber", COR.receber],
                ["A pagar", COR.pagar],
              ] as const
            ).map(([nome, cor]) => (
              <span key={nome} className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: cor }} />
                {nome}
              </span>
            ))}
          </div>
        </div>
        <GraficoDezDias
          dias={resumo.dias}
          dia={dia.data}
          onDia={(d) => setIndice(Math.max(0, resumo.dias.findIndex((x) => x.data === d)))}
        />
      </div>

      <div className="col-span-12 grid gap-4 lg:col-span-8">
        {/* Receber em cima, Pagar embaixo (pedido do Gustavo, 23/12/2026). */}
        <Quadro lado="receber" quadro={dia.receber} dia={dia.data} ehHoje={ehHoje} empresas={empresas} />
        <Quadro lado="pagar" quadro={dia.pagar} dia={dia.data} ehHoje={ehHoje} empresas={empresas} />
      </div>
      <MaioresAtrasos atrasos={resumo.atrasos} />
    </section>
  );
}

const TEXTOS = {
  pagar: { verbo: "Pagar", vazio: "Nenhum pagamento neste dia.", um: "centro de custo", varios: "centros de custo" },
  receber: { verbo: "Receber", vazio: "Nenhum recebimento neste dia.", um: "cliente", varios: "clientes" },
} as const;

function Quadro({
  lado,
  quadro,
  dia,
  ehHoje,
  empresas,
}: {
  lado: "pagar" | "receber";
  quadro: QuadroDoDia;
  dia: string;
  ehHoje: boolean;
  empresas: string[];
}) {
  const Icone = lado === "pagar" ? ArrowUpRight : ArrowDownLeft;
  const texto = TEXTOS[lado];
  const vence = ehHoje ? "hoje" : dia;
  return (
    <div
      className="relative grid min-h-[158px] items-center gap-x-6 gap-y-4 rounded-2xl p-5 text-white shadow-soft transition-shadow hover:shadow-elevated sm:grid-cols-2"
      style={{ background: COR[lado] }}
    >
      <div>
        <p className="flex items-center gap-2 text-sm font-semibold">
          <span className="rounded-lg bg-white/15 p-1.5">
            <Icone className="h-4 w-4" />
          </span>
          {texto.verbo} {ehHoje ? "hoje" : `em ${diaMes(dia)}`}
          <span className="font-normal text-white/90">
            · {quadro.quantidade} {quadro.quantidade === 1 ? "título" : "títulos"}
          </span>
        </p>
        {/* O total cobre o quadro: clicar no fundo é clicar nele. */}
        <Link
          href={linkDoRecorte(lado, { vence }, empresas)}
          prefetch={false}
          className="mt-2 block w-fit whitespace-nowrap text-[30px] font-bold leading-tight tabular-nums after:absolute after:inset-0 after:rounded-2xl hover:underline"
        >
          <Valor texto={brl(quadro.total)} />
        </Link>
        {ehHoje &&
          (quadro.emAtraso > 0 ? (
            <Link
              href={linkDoRecorte(lado, { vence: "atrasados" }, empresas)}
              prefetch={false}
              className="relative z-[1] mt-0.5 block w-fit text-xs tabular-nums text-white/90 hover:underline"
            >
              sendo <Valor texto={brl(quadro.emAtraso)} /> em atraso
            </Link>
          ) : (
            <p className="mt-0.5 text-xs text-white/90">Nada em atraso</p>
          ))}
      </div>
      {quadro.grupos.length === 0 ? (
        <p className="text-sm text-white/90">{texto.vazio}</p>
      ) : (
        <ul className="min-w-0 space-y-0.5 text-sm">
          {quadro.grupos.map((g) => (
            <li key={g.id}>
              <Link
                href={linkDoRecorte(lado, { vence, grupo: g.id }, empresas)}
                prefetch={false}
                className="relative z-[1] -mx-2 flex items-baseline gap-3 rounded-md px-2 py-1 transition-colors hover:bg-white/15"
              >
                <TruncateTooltip text={g.nome} className="min-w-0 flex-1 truncate" />
                <span className="shrink-0 font-semibold tabular-nums"><Valor texto={brl(g.valor)} /></span>
              </Link>
            </li>
          ))}
          {quadro.outros.quantidade > 0 && (
            <li className="flex gap-3 text-xs text-white/90">
              <span className="flex-1">
                Mais {quadro.outros.quantidade} {quadro.outros.quantidade === 1 ? texto.um : texto.varios}
              </span>
              <span className="tabular-nums"><Valor texto={brl(quadro.outros.valor)} /></span>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

function MaioresAtrasos({ atrasos }: { atrasos: ResumoDoFinanceiro["atrasos"] }) {
  const [pagina, setPagina] = React.useState(0);
  const paginas = Math.max(1, Math.ceil(atrasos.maiores.length / ATRASOS_POR_PAGINA));
  const botao =
    "rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted disabled:opacity-30 disabled:hover:bg-transparent";
  return (
    <div className="col-span-12 flex min-h-[332px] flex-col rounded-2xl border border-border bg-card p-5 shadow-soft lg:col-span-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-foreground">Maiores atrasos a receber</h2>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Atrasos anteriores"
            disabled={pagina === 0}
            onClick={() => setPagina(pagina - 1)}
            className={botao}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Próximos atrasos"
            disabled={pagina >= paginas - 1}
            onClick={() => setPagina(pagina + 1)}
            className={botao}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
      {atrasos.quantidade === 0 ? (
        <p className="m-auto text-sm text-muted-foreground">Nenhum recebimento em atraso.</p>
      ) : (
        <>
          <ul className="mt-2 flex-1 divide-y divide-border">
            {atrasos.maiores.slice(pagina * ATRASOS_POR_PAGINA, (pagina + 1) * ATRASOS_POR_PAGINA).map((t) => (
              <li key={t.id} className="py-1">
                <Link
                  href={linkDoRecorte("receber", { titulo: t.id })}
                  prefetch={false}
                  className="-mx-2 block rounded-md px-2 py-1.5 transition-colors hover:bg-muted"
                >
                  <div className="flex items-baseline gap-3">
                    <TruncateTooltip text={t.grupo} className="min-w-0 flex-1 truncate text-sm font-medium text-foreground" />
                    <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground"><Valor texto={brl(t.valor)} /></span>
                  </div>
                  <TruncateTooltip text={t.referencia} className="truncate text-xs text-muted-foreground" />
                  <p className="text-xs text-muted-foreground">
                    Venceu em {t.vencimento.split("-").reverse().join("/")} ·{" "}
                    <span className="font-medium text-[#B3323C]">
                      há {t.dias.toLocaleString("pt-BR")} {t.dias === 1 ? "dia" : "dias"}
                    </span>
                  </p>
                </Link>
              </li>
            ))}
          </ul>
          <Link
            href={linkDoRecorte("receber", { vence: "atrasados" })}
            prefetch={false}
            className="mt-2 w-fit text-xs font-semibold text-california-red hover:underline"
          >
            {atrasos.quantidade === 1 ? "Ver o título em atraso" : `Ver os ${atrasos.quantidade} em atraso`}
          </Link>
        </>
      )}
    </div>
  );
}
