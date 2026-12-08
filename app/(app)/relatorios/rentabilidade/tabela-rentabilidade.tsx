"use client";

import * as React from "react";
import { ChevronRight, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  classificarRentBadge,
  computarResultado,
  faturamentoComSave,
  rentabilidadeSemHonorarios,
  saveAConsumirDaLinha,
  type GrupoRentabilidade,
  type ModoRentabilidade,
  type VisaoRentabilidade,
} from "@/lib/relatorios/rentabilidade";
import type { LinhaJobRentabilidade } from "@/lib/types";

interface Props {
  visao: VisaoRentabilidade;
  modo: ModoRentabilidade;
  grupos: GrupoRentabilidade[];
  totalBases: {
    faturamento: number;
    imposto: number;
    custo: number;
    bv: number;
    resultadoSemCusto: boolean;
    /** Save a consumir somado (decisão 103). */
    saveAConsumir: number;
    /** Honorários somados (08/12/2026). */
    honorarios: number;
  };
  /** Mostra de onde vem cada job (sistema ou histórico). */
  mostrarOrigem: boolean;
}

/** Valor em reais sem o símbolo (a tabela tem nove colunas de número); travessão no nulo. */
function valor(v: number | null): string {
  if (v === null) return "—";
  // Sem "−0,00": o resto de centavo vira zero.
  const n = Math.abs(v) < 0.005 ? 0 : v;
  return n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function pct(v: number | null): string {
  return v === null ? "—" : `${v.toFixed(1).replace(".", ",")}%`;
}

const COLUNAS: readonly { rotulo: string; dica: string }[] = [
  { rotulo: "Receita", dica: "O faturamento do job (previsto ou realizado), com o save a consumir. No histórico, TOTAL RECEITA da aba Res. Jobs." },
  { rotulo: "Imposto", dica: "O imposto do faturamento. No histórico, o das notas emitidas." },
  { rotulo: "Custo", dica: "O custo realizado menos o BV. No histórico, TOTAL CO." },
  { rotulo: "Resultado", dica: "Receita − imposto − custo" },
  { rotulo: "%", dica: "O resultado sobre a receita dos jobs" },
  { rotulo: "Honorários", dica: "No sistema, os itens orçados com honorário (A, AR, B, D e F) × o percentual do job; no internacional, o Fee. No histórico, o FEE LÍQUIDO da planilha." },
  { rotulo: "Rentab. sem honorários", dica: "O resultado menos os honorários: o que o job rende só nas linhas" },
  { rotulo: "%", dica: "A rentabilidade sem honorários sobre a receita dos jobs" },
  { rotulo: "Rep %", dica: "A parte da receita do período" },
];

export function TabelaRentabilidade({
  visao,
  modo,
  grupos,
  totalBases,
  mostrarOrigem,
}: Props) {
  // Padrão: todos os grupos EXPANDIDOS. Rastreamos os RECOLHIDOS —
  // set vazio = tudo aberto, que é o comportamento esperado por default.
  const [recolhidos, setRecolhidos] = React.useState<Set<string>>(new Set());

  const toggleRecolher = (chave: string) => {
    setRecolhidos((s) => {
      const novo = new Set(s);
      if (novo.has(chave)) novo.delete(chave);
      else novo.add(chave);
      return novo;
    });
  };

  // Total = base filtrada; Rent% do total recalculado via helper único.
  const { resultadoOperacional: resultOpTotal, resultadoGeral: rentTotalPct } =
    computarResultado(totalBases);
  const semHonTotal = rentabilidadeSemHonorarios({ ...totalBases, resultadoOperacional: resultOpTotal });

  const rotuloVisao =
    visao === "cliente" ? "Clientes" : visao === "marca" ? "Marcas" : "Jobs";

  // O faturamento que a tabela mostra inclui o save a consumir (decisão 103,
  // 24/09/2026): fecha com o que foi faturado. Result. Op e Rent % seguem
  // só sobre os jobs — o save não é receita de job nenhum até ser consumido.
  const faturamentoTotal = faturamentoComSave(totalBases);
  const pctDoTotal = (v: number) =>
    faturamentoTotal > 0 ? pct((v / faturamentoTotal) * 100) : "—";

  if (grupos.length === 0) {
    return (
      <div className="rounded-2xl border border-border bg-card p-10 text-center">
        <p className="text-sm text-muted-foreground">
          Nenhum resultado encontrado com os filtros atuais.
        </p>
      </div>
    );
  }

  const td = "px-3 py-3 text-right font-mono";
  const tdJob = "px-3 py-2 text-right font-mono text-muted-foreground";

  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-card shadow-soft">
      <table className="w-full table-fixed text-sm" style={{ minWidth: 1220 }}>
        <colgroup>
          <col style={{ width: 290 }} />
          <col />
          <col />
          <col />
          <col />
          <col style={{ width: 72 }} />
          <col />
          <col />
          <col style={{ width: 72 }} />
          <col style={{ width: 72 }} />
        </colgroup>
        <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
          <tr>
            <th className="px-4 py-3 text-left font-semibold">{rotuloVisao}</th>
            {COLUNAS.map((c, i) => (
              <th key={i} title={c.dica} className={cn("px-3 py-3 font-semibold", c.rotulo.endsWith("%") ? "text-center" : "text-right")}>
                {c.rotulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {/* Linha total */}
          <tr className="bg-muted/20 font-bold">
            <td className="px-4 py-3">{rotuloVisao}</td>
            <td className={td}>{valor(faturamentoTotal)}</td>
            <td className={td}>{valor(totalBases.imposto)}</td>
            <td className={td}>{valor(totalBases.custo - totalBases.bv)}</td>
            <td className={td}>{valor(resultOpTotal)}</td>
            <td className="px-3 py-3 text-center">
              <BadgeRent pct={rentTotalPct} />
            </td>
            <td className={td}>{valor(totalBases.honorarios)}</td>
            <td className={td}>{valor(semHonTotal.valor)}</td>
            <td className="px-3 py-3 text-center font-mono">{pct(semHonTotal.pct)}</td>
            <td className="px-3 py-3 text-center">
              <BadgeRep pct={100} isTotal />
            </td>
          </tr>

          {grupos.map((g) => {
            const expandido = !recolhidos.has(g.chave);
            const podeExpandir = visao !== "job";
            const semHon = rentabilidadeSemHonorarios(g.bases);
            return (
              <React.Fragment key={g.chave}>
                <tr
                  className={cn(
                    "transition-colors",
                    podeExpandir && "cursor-pointer hover:bg-muted/40",
                  )}
                  onClick={
                    podeExpandir ? () => toggleRecolher(g.chave) : undefined
                  }
                >
                  <td className="px-4 py-3">
                    <span className="flex min-w-0 items-center gap-2">
                      {podeExpandir ? (
                        expandido ? (
                          <ChevronDown className="h-4 w-4 shrink-0 text-california-red" />
                        ) : (
                          <ChevronRight className="h-4 w-4 shrink-0 text-california-red" />
                        )
                      ) : (
                        <span className="w-4 shrink-0" />
                      )}
                      {mostrarOrigem && visao === "job" && <Origem origem={g.jobs[0]?.origem} />}
                      <span className="truncate" title={g.rotulo}>
                        {g.rotulo}
                      </span>
                    </span>
                  </td>
                  <td className={td}>{valor(faturamentoComSave(g.bases))}</td>
                  <td className={td}>{valor(g.bases.imposto)}</td>
                  <td className={td}>{valor(g.bases.custo - g.bases.bv)}</td>
                  <td className={td}>{valor(g.bases.resultadoOperacional)}</td>
                  <td className="px-3 py-3 text-center">
                    <BadgeRent pct={g.bases.resultadoGeral} />
                  </td>
                  <td className={td}>{valor(g.bases.honorarios)}</td>
                  <td className={td}>{valor(semHon.valor)}</td>
                  <td className="px-3 py-3 text-center font-mono">{pct(semHon.pct)}</td>
                  <td className="px-3 py-3 text-center">
                    <BadgeRep pct={g.representatividadePct} />
                  </td>
                </tr>

                {/* Na visão por job, a linha do grupo já é o job: sem a linha repetida embaixo. */}
                {expandido &&
                  podeExpandir &&
                  g.jobs.map((j) => {
                    const fatJ = faturamentoDaLinha(j, modo);
                    const resultOpJ = resultOpDaLinha(j, modo);
                    const honJ = j.honorarios_previstos;
                    const semHonJ = rentabilidadeSemHonorarios({ faturamento: fatJ, honorarios: honJ ?? 0, resultadoOperacional: resultOpJ });
                    return (
                      <tr key={j.job_id} className="bg-muted/10">
                        <td className="px-4 py-2 pl-12 text-muted-foreground">
                          <span className="flex min-w-0 items-center gap-2">
                            {mostrarOrigem && <Origem origem={j.origem} />}
                            <span className="truncate" title={rotuloDoJob(j)}>
                              {rotuloDoJob(j)}
                            </span>
                          </span>
                        </td>
                        <td className={tdJob}>{valor(fatJ)}</td>
                        <td className={tdJob}>{valor(impostoDaLinha(j, modo))}</td>
                        <td className={tdJob}>{valor(j.custo_realizado - j.bv_realizado)}</td>
                        <td className={tdJob}>{valor(resultOpJ)}</td>
                        <td className="px-3 py-2 text-center">
                          <BadgeRent pct={rentDaLinha(j, modo)} />
                        </td>
                        <td className={tdJob}>{valor(honJ)}</td>
                        <td className={tdJob}>{valor(semHonJ.valor)}</td>
                        <td className="px-3 py-2 text-center font-mono text-xs text-muted-foreground">{pct(semHonJ.pct)}</td>
                        <td className="px-3 py-2 text-center text-xs text-muted-foreground">
                          {pctDoTotal(fatJ)}
                        </td>
                      </tr>
                    );
                  })}

                {/* Save a consumir: uma linha por job que gerou save que
                    ninguém consumiu ainda, depois dos jobs do grupo. Entra
                    no faturamento; não tem resultado nem rentabilidade. */}
                {expandido &&
                  g.jobs
                    .filter((j) => saveAConsumirDaLinha(j, modo) > 0.004)
                    .map((j) => {
                      const saveJ = saveAConsumirDaLinha(j, modo);
                      return (
                        <tr key={`save-${j.job_id}`} className="bg-muted/10">
                          <td className="truncate px-4 py-2 pl-12 text-muted-foreground">
                            Save a consumir · {rotuloDoJob(j)}
                          </td>
                          <td className={tdJob}>{valor(saveJ)}</td>
                          {Array.from({ length: 7 }, (_, k) => (
                            <td key={k} className="px-3 py-2 text-center text-muted-foreground">
                              —
                            </td>
                          ))}
                          <td className="px-3 py-2 text-center text-xs text-muted-foreground">
                            {pctDoTotal(saveJ)}
                          </td>
                        </tr>
                      );
                    })}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
      {totalBases.saveAConsumir > 0.004 && (
        <p className="border-t border-border px-4 py-3 text-xs leading-relaxed text-muted-foreground">
          <span className="font-semibold text-foreground">Save a consumir</span>{" "}
          é o crédito de save que o cliente ainda não usou em outro job. Ele
          entra na receita, porque foi cobrado na nota, mas não no resultado
          nem na rentabilidade: esses são calculados só sobre os jobs.
          Quando outro job consome o crédito, o valor sai desta linha e vai
          para a receita dele.
        </p>
      )}
    </div>
  );
}

/** A origem do job, discreta: o sistema ou a planilha (histórico). */
function Origem({ origem }: { origem: LinhaJobRentabilidade["origem"] | undefined }) {
  if (!origem) return null;
  return (
    <span
      className={cn(
        "shrink-0 rounded-full border px-2 py-px text-[10px] font-semibold uppercase tracking-wide",
        origem === "sistema" ? "border-california-red/30 text-california-red" : "border-border text-muted-foreground",
      )}
    >
      {origem === "sistema" ? "Sistema" : "Histórico"}
    </span>
  );
}

/** O nome do job: o código e o nome no sistema; só o nome na planilha. */
function rotuloDoJob(l: LinhaJobRentabilidade): string {
  return l.job_codigo ? `${l.job_codigo} · ${l.job_nome}` : l.job_nome;
}

// Helpers de linha individual — mesma fórmula, sobre o job sozinho.
// `modo` vem via prop e é o mesmo que o server usou pra agregar (spec §5.4).
function faturamentoDaLinha(l: LinhaJobRentabilidade, modo: ModoRentabilidade) {
  return modo === "previsto" ? l.faturamento_previsto : l.faturamento_realizado;
}
function impostoDaLinha(l: LinhaJobRentabilidade, modo: ModoRentabilidade) {
  return modo === "previsto" ? l.imposto_previsto : l.imposto_realizado;
}
function basesDaLinha(l: LinhaJobRentabilidade, modo: ModoRentabilidade) {
  return {
    faturamento: faturamentoDaLinha(l, modo),
    imposto: impostoDaLinha(l, modo),
    custo: l.custo_realizado,
    bv: l.bv_realizado,
    resultadoSemCusto: l.resultado_sem_custo,
  };
}
function resultOpDaLinha(l: LinhaJobRentabilidade, modo: ModoRentabilidade) {
  return computarResultado(basesDaLinha(l, modo)).resultadoOperacional;
}
function rentDaLinha(
  l: LinhaJobRentabilidade,
  modo: ModoRentabilidade,
): number | null {
  return computarResultado(basesDaLinha(l, modo)).resultadoGeral;
}

function BadgeRent({ pct }: { pct: number | null }) {
  if (pct === null) return <span className="text-muted-foreground">—</span>;
  const classe = classificarRentBadge(pct);
  const cor = {
    verde: "bg-emerald-100 text-emerald-800",
    laranja: "bg-orange-100 text-orange-800",
    vermelho: "bg-california-red/10 text-california-red",
  }[classe];
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold font-mono",
        cor,
      )}
    >
      {pct.toFixed(1).replace(".", ",")}%
    </span>
  );
}

function BadgeRep({ pct, isTotal = false }: { pct: number; isTotal?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold font-mono",
        isTotal
          ? "bg-emerald-100 text-emerald-800"
          : "bg-orange-100 text-orange-800",
      )}
    >
      {pct.toFixed(1).replace(".", ",")}%
    </span>
  );
}
