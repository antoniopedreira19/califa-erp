"use client";

import * as React from "react";
import { CornerUpLeft, History, ArrowRight, ChevronRight, TrendingUp, TrendingDown } from "lucide-react";
import { cn, formatCurrency } from "@/lib/utils";
import {
  tipoCustoLabel,
  type DevolucaoDaErrata,
  type ErrataPronta,
  type JobErrataComItens,
  type JobErrataItem,
} from "@/lib/types";
import { formatDiaBr } from "@/lib/formatar-data-hora";
import { LinhaDeEstrutura } from "./realizado/errata-confirmar-dialog";

interface Props {
  /** `preparada_por_nome`: a errata veio de uma errata pronta para envio
   *  (decisão 159) — quem preparou; o autor é quem enviou. */
  erratas: JobErrataComItens[];
  /** As devoluções do financeiro (decisão 333), entre as erratas, na ordem
   *  em que aconteceram. */
  devolucoes: DevolucaoDaErrata[];
  /** A errata pronta para envio do job, se houver: entra no topo da lista,
   *  sem os números ainda — ela não mexeu no job. */
  pronta: ErrataPronta | null;
  /** Valor do job congelado na abertura. */
  valorJobAbertura: number | null;
  /** Faturamento previsto congelado na abertura. `null` nos jobs que já
   *  tinham errata quando a coluna nasceu — ali a tela mostra travessão. */
  faturamentoPrevistoAbertura: number | null;
  valorJobAtual: number;
  faturamentoPrevistoAtual: number;
  moeda: string;
}

function comSinal(v: number, moeda: string): string {
  const s = formatCurrency(Math.abs(v), moeda);
  if (v === 0) return s;
  return `${v > 0 ? "+" : "−"}${s}`;
}

/** Classifica a mudança do item pro rótulo colorido, como no design. */
function tagDaMudanca(i: JobErrataItem): { rotulo: string; classe: string } {
  // Decisão 151: a linha cancelada fica na planilha com o orçado zerado.
  if (i.acao === "cancelada") {
    return {
      rotulo: "Cancelada",
      classe: "border-border bg-muted text-muted-foreground",
    };
  }
  const mudouTipo = i.tipo_custo_de !== i.tipo_custo_para;
  const mudouValor = i.valor_unitario_de !== i.valor_unitario_para;
  if (mudouTipo && !mudouValor) {
    return {
      rotulo: "Tipo de custo",
      classe: "border-[#ddd6c9] bg-[#f1f0ec] text-foreground",
    };
  }
  return {
    rotulo: "Valor",
    classe: "border-blue-200 bg-blue-50 text-blue-700",
  };
}

/** Uma devolução do financeiro: o motivo, quem e a vez (decisão 333). */
function LinhaDaDevolucao({ d }: { d: DevolucaoDaErrata }) {
  return (
    <div className="grid w-full grid-cols-[96px_1fr_auto_20px] items-center gap-4 border-b border-border/60 bg-amber-50/50 px-6 py-3.5 last:border-0">
      <span className="font-mono text-[11.5px] text-muted-foreground">{formatDiaBr(d.em)}</span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="whitespace-pre-wrap break-words text-[13px] leading-snug">“{d.motivo}”</span>
        <span className="text-[11.5px] text-muted-foreground">Financeiro · {d.porNome}</span>
      </div>
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-amber-800">
        <CornerUpLeft className="h-3 w-3" />
        {d.desfez ? "Devolvida e desfeita" : d.vez > 1 ? `${d.vez}ª devolução` : "Devolvida"}
      </span>
      <span />
    </div>
  );
}

export function ErratasCard({
  erratas,
  devolucoes,
  valorJobAbertura,
  faturamentoPrevistoAbertura,
  valorJobAtual,
  faturamentoPrevistoAtual,
  moeda,
  pronta,
}: Props) {
  // Primeira aberta, como no design.
  const [abertas, setAbertas] = React.useState<Record<string, boolean>>({});

  React.useEffect(() => {
    if (erratas.length > 0) setAbertas({ [erratas[0].id]: true });
  }, [erratas]);

  const baseJob = valorJobAbertura ?? valorJobAtual;
  const deltaJob = valorJobAtual - baseJob;
  const deltaFat =
    faturamentoPrevistoAbertura === null
      ? null
      : faturamentoPrevistoAtual - faturamentoPrevistoAbertura;
  const vazio = erratas.length === 0;
  // Erratas e devoluções numa lista só, da mais recente à mais antiga.
  const historico = [
    ...erratas.map((e) => ({ em: e.created_at, errata: e, devolucao: null })),
    ...devolucoes.map((d) => ({ em: d.em, errata: null, devolucao: d })),
  ].sort((a, b) => new Date(b.em).getTime() - new Date(a.em).getTime());

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft md:col-span-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-6 py-5">
        <History className="h-4 w-4 text-california-red" />
        <h2 className="text-sm font-semibold uppercase tracking-wider">
          Erratas
        </h2>
        <span className="text-[11.5px] text-muted-foreground">
          Alterações de itens orçados, planejados e tipos de custo após a abertura do job
        </span>

        {/* Sem errata não há "antes x depois" que faça sentido: mostra só o
            faturamento atual, e o card fica visível pra funcionalidade não
            parecer inexistente. */}
        <div className="ml-auto flex items-center gap-4">
          {!vazio && (
            <>
              <div className="text-right">
                <p className="text-[9.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Na abertura
                </p>
                <p className="mt-0.5 font-mono text-[11.5px] text-muted-foreground">
                  {faturamentoPrevistoAbertura === null
                    ? "—"
                    : formatCurrency(faturamentoPrevistoAbertura, moeda)}
                </p>
                <p className="font-mono text-[13px] text-muted-foreground">
                  {formatCurrency(baseJob, moeda)}
                </p>
              </div>
              <ArrowRight className="h-3.5 w-3.5 text-[#c9c9c9]" />
            </>
          )}
          {/* Faturamento previsto em cima, em cinza; valor do job embaixo,
              em preto — mesma hierarquia do card de Totais. */}
          <div className="text-right">
            <p className="text-[9.5px] font-semibold uppercase tracking-wider text-muted-foreground">
              {vazio ? "Fechamento" : "Atual"}
            </p>
            <p className="mt-0.5 font-mono text-[11.5px] text-muted-foreground">
              {formatCurrency(faturamentoPrevistoAtual, moeda)}
            </p>
            <p className="font-mono text-[13px] font-bold">
              {formatCurrency(valorJobAtual, moeda)}
            </p>
          </div>
          {!vazio && (
            <div className="flex flex-col items-end gap-1">
              <span className="whitespace-nowrap font-mono text-[10.5px] text-muted-foreground">
                fat. {deltaFat === null ? "—" : comSinal(deltaFat, moeda)}
              </span>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 font-mono text-xs font-bold",
                  deltaJob >= 0
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-red-200 bg-red-50 text-red-700",
                )}
              >
                {deltaJob >= 0 ? (
                  <TrendingUp className="h-3 w-3" />
                ) : (
                  <TrendingDown className="h-3 w-3" />
                )}
                {comSinal(deltaJob, moeda)}
              </span>
            </div>
          )}
        </div>
      </div>

      {pronta && (
        <div className="grid w-full grid-cols-[96px_1fr_auto_auto_20px] items-center gap-4 border-b border-border/60 px-6 py-3.5">
          <span className="font-mono text-[11.5px] text-muted-foreground">
            {formatDiaBr(pronta.preparadaEm)}
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate text-[13.5px] font-semibold leading-tight">
              {/* Decisão 338: a pronta que voltou da devolução desfeita. */}
              {pronta.descricao ??
                (pronta.daDevolucao ? "Errata devolvida e desfeita pelo financeiro" : "Errata sem descrição")}
            </span>
            <span className="text-[11.5px] text-muted-foreground">
              {pronta.resumo} · preparada por {pronta.preparadaPorNome}
            </span>
          </div>
          <span className="whitespace-nowrap text-[11.5px] text-muted-foreground">
            {pronta.daDevolucao ? "Devolvida e desfeita pelo financeiro" : "Aguardando o envio por um GP"}
          </span>
          <span className="inline-flex items-center whitespace-nowrap rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-amber-800">
            Pronta para envio
          </span>
          <span />
        </div>
      )}

      {vazio && !pronta && (
        <p className="px-6 py-5 text-sm text-muted-foreground">
          Nenhuma errata registrada. Alterações no orçado do job são feitas pelo
          botão <strong className="text-foreground">Editar planilha</strong>, na
          aba Planilha Interna, e aparecem aqui. Linha vermelha não é errata e
          não entra nesta lista.
        </p>
      )}

      {historico.map(({ errata: e, devolucao }) => {
        if (devolucao) return <LinhaDaDevolucao key={devolucao.id} d={devolucao} />;
        if (!e) return null;
        const aberta = !!abertas[e.id];
        // A organização da planilha que a errata mudou (decisão 162).
        const estrutura = e.estrutura ?? [];
        // Os parâmetros do job que a errata mudou (decisão 233).
        const parametros = e.parametros?.campos ?? [];
        const deltaErrata = e.valor_job_depois - e.valor_job_antes;
        const deltaErrataFat =
          e.faturamento_previsto_antes === null ||
          e.faturamento_previsto_depois === null
            ? null
            : e.faturamento_previsto_depois - e.faturamento_previsto_antes;
        const deltaCusto = e.custo_orcado_depois - e.custo_orcado_antes;

        return (
          <div key={e.id} className="border-b border-border/60 last:border-0">
            <button
              type="button"
              onClick={() =>
                setAbertas((prev) => ({ ...prev, [e.id]: !prev[e.id] }))
              }
              className="grid w-full grid-cols-[96px_1fr_auto_auto_20px] items-center gap-4 px-6 py-3.5 text-left transition-colors hover:bg-california-red/[0.025]"
            >
              <span className="font-mono text-[11.5px] text-muted-foreground">
                {/* `created_at` é timestamptz: o dia sai no horário de
                    Brasília, como na linha da errata pronta acima. */}
                {formatDiaBr(e.created_at)}
              </span>
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className={cn("text-[13.5px] font-semibold leading-tight", e.desfeita_em && "text-muted-foreground")}>
                  {e.titulo}
                  {/* Decisão 338: desfeita na devolução, fica só no histórico. */}
                  {e.desfeita_em && (
                    <span className="ml-2 inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Desfeita
                    </span>
                  )}
                </span>
                {e.desfeita_em && (
                  <span className="text-[11.5px] text-muted-foreground">
                    Desfeita pelo financeiro em {formatDiaBr(e.desfeita_em)}: os números dela não valem mais no job.
                  </span>
                )}
                <span className="text-[11.5px] text-muted-foreground">
                  {e.itens.length > 0 &&
                    `${e.itens.length} ${e.itens.length === 1 ? "item" : "itens"}`}
                  {e.itens.length > 0 && estrutura.length > 0 && " · "}
                  {estrutura.length > 0 && (
                    <span>
                      {estrutura.length}{" "}
                      {estrutura.length === 1 ? "mudança" : "mudanças"} na organização
                    </span>
                  )}
                  {(e.itens.length > 0 || estrutura.length > 0) && parametros.length > 0 && " · "}
                  {parametros.length > 0 &&
                    (parametros.length === 1 ? "1 parâmetro" : `${parametros.length} parâmetros`)}
                  {e.autor_nome ? ` · ${e.autor_nome}` : ""}
                  {e.preparada_por_nome && (
                    <span> · preparada por {e.preparada_por_nome}</span>
                  )}
                </span>
              </div>
              <span className="whitespace-nowrap text-[11.5px] text-muted-foreground">
                Orçado {comSinal(deltaCusto, moeda)}
              </span>
              <span className="flex flex-col items-end gap-0.5">
                <span className="whitespace-nowrap font-mono text-[10.5px] text-muted-foreground">
                  fat.{" "}
                  {deltaErrataFat === null
                    ? "—"
                    : comSinal(deltaErrataFat, moeda)}
                </span>
                <span
                  className={cn(
                    "inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-1 font-mono text-[11.5px] font-bold",
                    e.desfeita_em
                      ? "border-border bg-muted text-muted-foreground line-through"
                      : deltaErrata >= 0
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-red-200 bg-red-50 text-red-700",
                  )}
                >
                  {comSinal(deltaErrata, moeda)}
                </span>
              </span>
              <ChevronRight
                className={cn(
                  "h-4 w-4 text-[#c9c9c9] transition-transform",
                  aberta && "rotate-90",
                )}
              />
            </button>

            {aberta && (
              <div className="border-t border-border bg-muted/30 px-6 pb-4 pt-1.5">
                {parametros.length > 0 && (
                  <div className="pb-2 pt-2.5">
                    <p className="pb-1.5 text-[9.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Parâmetros do job
                    </p>
                    <ul className="flex flex-col gap-1.5">
                      {parametros.map((c) => (
                        <li key={c.rotulo} className="flex items-center gap-2 text-[12px]">
                          <span className="text-foreground">{c.rotulo}</span>
                          <span className="font-mono text-[11.5px] text-muted-foreground line-through">{c.de}</span>
                          <span className="text-muted-foreground">→</span>
                          <span className="font-mono text-[11.5px] font-bold text-foreground">{c.para}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {estrutura.length > 0 && (
                  <div className="pb-2 pt-2.5">
                    <p className="pb-1.5 text-[9.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Organização da planilha
                    </p>
                    <ul className="flex flex-col gap-1.5">
                      {estrutura.map((m) => (
                        <li key={`${m.tipo}:${m.chave}`} className="flex items-center gap-2">
                          <LinhaDeEstrutura m={m} />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {e.itens.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[860px] border-collapse">
                    <thead>
                      <tr className="text-[9.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                        <th className="w-[104px] py-2.5 pr-2 text-left">
                          Alteração
                        </th>
                        <th className="px-2 py-2.5 text-left">Item orçado</th>
                        <th className="w-[190px] px-2 py-2.5 text-left">
                          Tipo de custo
                        </th>
                        <th className="w-[200px] px-2 py-2.5 text-right">
                          Valor orçado
                        </th>
                        <th className="w-[200px] px-2 py-2.5 text-right">
                          Planejado
                        </th>
                        <th className="w-[130px] px-2 py-2.5 text-right">
                          Efeito no fat. previsto
                        </th>
                        <th className="w-[130px] py-2.5 pl-2 text-right">
                          Efeito no valor do job
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {e.itens.map((i) => {
                        const tag = tagDaMudanca(i);
                        const tipoMudou = i.tipo_custo_de !== i.tipo_custo_para;
                        return (
                          <tr key={i.id} className="border-t border-border">
                            <td className="py-2.5 pr-2 align-top">
                              <span
                                className={cn(
                                  "inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider",
                                  tag.classe,
                                )}
                              >
                                {tag.rotulo}
                              </span>
                            </td>
                            <td className="px-2 py-2.5 align-top">
                              <div className="flex flex-col gap-0.5">
                                <span className="text-[12.5px] font-medium leading-tight">
                                  {i.item_nome}
                                </span>
                                <span className="text-[11px] text-muted-foreground">
                                  {i.grupo_nome}
                                </span>
                              </div>
                            </td>
                            <td className="px-2 py-2.5 align-top">
                              {tipoMudou ? (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="inline-flex items-center rounded-full border border-border bg-white px-2 py-0.5 text-[10.5px] text-muted-foreground line-through">
                                    {tipoCustoLabel(i.tipo_custo_de)}
                                  </span>
                                  <ArrowRight className="h-3 w-3 text-[#c9c9c9]" />
                                  <span className="inline-flex items-center rounded-full border border-[#ddd6c9] bg-[#f1f0ec] px-2 py-0.5 text-[10.5px] font-semibold">
                                    {tipoCustoLabel(i.tipo_custo_para)}
                                  </span>
                                </div>
                              ) : (
                                <span className="inline-flex items-center rounded-full border border-border bg-white px-2 py-0.5 text-[10.5px] text-muted-foreground">
                                  {tipoCustoLabel(i.tipo_custo_para)}
                                </span>
                              )}
                            </td>
                            <td className="px-2 py-2.5 text-right align-top">
                              <div className="flex flex-wrap items-center justify-end gap-1.5">
                                {i.total_de !== i.total_para && (
                                  <>
                                    <span className="whitespace-nowrap font-mono text-xs text-muted-foreground line-through">
                                      {formatCurrency(i.total_de, moeda)}
                                    </span>
                                    <ArrowRight className="h-3 w-3 text-[#c9c9c9]" />
                                  </>
                                )}
                                <span className="whitespace-nowrap font-mono text-xs font-semibold">
                                  {formatCurrency(i.total_para, moeda)}
                                </span>
                              </div>
                            </td>
                            {/* O planejado entrou na errata em 07/09/2026
                                (decisão 054). Nas erratas anteriores as
                                colunas são nulas e a célula mostra
                                travessão — não há número a inventar. */}
                            <td className="px-2 py-2.5 text-right align-top">
                              {i.total_planejado_para === null ? (
                                <span className="font-mono text-xs text-muted-foreground">
                                  —
                                </span>
                              ) : (
                                <div className="flex flex-wrap items-center justify-end gap-1.5">
                                  {i.total_planejado_de !== null &&
                                    i.total_planejado_de !== i.total_planejado_para && (
                                      <>
                                        <span className="whitespace-nowrap font-mono text-xs text-muted-foreground line-through">
                                          {formatCurrency(i.total_planejado_de, moeda)}
                                        </span>
                                        <ArrowRight className="h-3 w-3 text-[#c9c9c9]" />
                                      </>
                                    )}
                                  <span className="whitespace-nowrap font-mono text-xs text-[#047857]">
                                    {formatCurrency(i.total_planejado_para, moeda)}
                                  </span>
                                </div>
                              )}
                            </td>
                            <td className="px-2 py-2.5 text-right align-top">
                              <span
                                className={cn(
                                  "whitespace-nowrap font-mono text-xs",
                                  i.efeito_faturamento_previsto === null
                                    ? "text-muted-foreground"
                                    : i.efeito_faturamento_previsto >= 0
                                      ? "text-emerald-700"
                                      : "text-red-700",
                                )}
                              >
                                {i.efeito_faturamento_previsto === null
                                  ? "—"
                                  : comSinal(
                                      i.efeito_faturamento_previsto,
                                      moeda,
                                    )}
                              </span>
                            </td>
                            <td className="py-2.5 pl-2 text-right align-top">
                              <span
                                className={cn(
                                  "whitespace-nowrap font-mono text-xs font-semibold",
                                  i.efeito_valor_job >= 0
                                    ? "text-emerald-700"
                                    : "text-red-700",
                                )}
                              >
                                {comSinal(i.efeito_valor_job, moeda)}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-t-[#d7d7d7]">
                        <td
                          colSpan={3}
                          className="pr-2 pt-3 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground"
                        >
                          Total desta errata
                        </td>
                        <td className="whitespace-nowrap px-2 pt-3 text-right font-mono text-xs text-muted-foreground">
                          Orçado {comSinal(deltaCusto, moeda)}
                        </td>
                        <td />
                        <td className="whitespace-nowrap px-2 pt-3 text-right font-mono text-xs text-muted-foreground">
                          {deltaErrataFat === null
                            ? "—"
                            : comSinal(deltaErrataFat, moeda)}
                        </td>
                        <td className="pl-2 pt-3 text-right">
                          <span
                            className={cn(
                              "inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-1 font-mono text-[11.5px] font-bold",
                              deltaErrata >= 0
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : "border-red-200 bg-red-50 text-red-700",
                            )}
                          >
                            {comSinal(deltaErrata, moeda)}
                          </span>
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
