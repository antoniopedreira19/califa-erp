"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type {
  AgregacaoMes,
  LancamentoAgregado,
} from "@/lib/ferias/dashboard-agregacoes";

const MESES_LABEL = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

const TIPO_LABEL: Record<LancamentoAgregado["tipo"], string> = {
  usufruto: "Usufruto",
  abono_combinado: "Abono combinado",
  abono_avulso: "Abono avulso",
  abono_excepcional: "Abono excepcional",
};

const STATUS_LABEL: Record<LancamentoAgregado["status"], string> = {
  aguardando_gestor: "Aguardando gestor",
  pendente_aprovacao: "Pendente RH",
  aguardando_financeiro: "Aguardando financeiro",
  aprovado: "Aprovado",
  nf_anexada: "NF anexada",
  enviado_financeiro: "Enviado",
  reprovado: "Reprovado",
  cancelado: "Cancelado",
  concluido: "Concluído",
};

const STATUS_COR: Record<LancamentoAgregado["status"], string> = {
  aguardando_gestor: "bg-amber-100 text-amber-800",
  pendente_aprovacao: "bg-amber-100 text-amber-800",
  aguardando_financeiro: "bg-purple-100 text-purple-800",
  aprovado: "bg-sky-100 text-sky-800",
  nf_anexada: "bg-sky-100 text-sky-800",
  enviado_financeiro: "bg-purple-100 text-purple-800",
  reprovado: "bg-rose-100 text-rose-800",
  cancelado: "bg-muted text-muted-foreground",
  concluido: "bg-emerald-100 text-emerald-800",
};

function formatarDiaMes(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}

export function SecaoProgramacaoMes({
  agregacoes,
  ano,
  nomesColaboradores,
}: {
  agregacoes: AgregacaoMes[];
  ano: number;
  nomesColaboradores: Map<string, string>;
}) {
  const [abertos, setAbertos] = React.useState<Set<number>>(new Set());

  function alternar(mes: number) {
    setAbertos((prev) => {
      const prox = new Set(prev);
      if (prox.has(mes)) prox.delete(mes);
      else prox.add(mes);
      return prox;
    });
  }

  const maxTotal = Math.max(1, ...agregacoes.map((m) => m.total));

  return (
    <section className="space-y-3">
      <h2 className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground flex items-center gap-2">
        <span className="inline-block h-4 w-1 rounded-full bg-sky-500" />
        Programação {ano}
      </h2>

      <div className="rounded-xl border bg-card divide-y">
        {agregacoes.map((m) => {
          const vazio = m.total === 0;
          const aberto = abertos.has(m.mes);
          const pctConcluidos = (m.concluidos / maxTotal) * 100;
          const pctProgramados = (m.programados / maxTotal) * 100;
          const lancamentosOrdenados = [...m.lancamentos].sort((a, b) =>
            a.data_inicio.localeCompare(b.data_inicio),
          );
          return (
            <div key={m.mes}>
              <button
                type="button"
                onClick={() => (!vazio ? alternar(m.mes) : undefined)}
                disabled={vazio}
                className={`w-full grid grid-cols-[140px_1fr_80px_16px] items-center gap-3 px-4 py-2.5 text-left transition-colors ${
                  vazio
                    ? "text-muted-foreground cursor-default"
                    : "hover:bg-muted/40"
                }`}
              >
                <span className="text-sm font-medium">
                  {MESES_LABEL[m.mes - 1]}
                </span>
                <div className="h-1.5 rounded-full bg-muted overflow-hidden flex">
                  <div
                    className="h-full bg-neutral-400"
                    style={{ width: `${pctConcluidos}%` }}
                  />
                  <div
                    className="h-full bg-sky-500"
                    style={{ width: `${pctProgramados}%` }}
                  />
                </div>
                <span className="text-sm tabular-nums text-right">
                  {vazio ? "0" : `${m.total} ${m.total === 1 ? "pessoa" : "pessoas"}`}
                </span>
                {vazio ? (
                  <span />
                ) : (
                  <ChevronRight
                    className={`h-4 w-4 text-muted-foreground transition-transform ${
                      aberto ? "rotate-90" : ""
                    }`}
                  />
                )}
              </button>

              {aberto && !vazio && (
                <div className="bg-muted/10 border-t">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-[11px] uppercase tracking-wide text-muted-foreground">
                        <th className="text-left px-4 py-2 font-medium">Colaborador</th>
                        <th className="text-left px-2 py-2 font-medium">Tipo</th>
                        <th className="text-left px-2 py-2 font-medium">Início</th>
                        <th className="text-left px-2 py-2 font-medium">Fim</th>
                        <th className="text-right px-2 py-2 font-medium">Dias</th>
                        <th className="text-left px-4 py-2 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lancamentosOrdenados.map((l) => {
                        const nome = nomesColaboradores.get(l.colaborador_id) ?? "—";
                        return (
                          <tr key={l.id} className="border-t">
                            <td className="px-4 py-2">
                              <Link
                                href={`/rh/ferias/${l.colaborador_id}`}
                                prefetch={false}
                                className="hover:text-california-red"
                              >
                                {nome}
                              </Link>
                            </td>
                            <td className="px-2 py-2 text-muted-foreground">
                              {TIPO_LABEL[l.tipo]}
                            </td>
                            <td className="px-2 py-2 tabular-nums">
                              {formatarDiaMes(l.data_inicio)}
                            </td>
                            <td className="px-2 py-2 tabular-nums">
                              {formatarDiaMes(l.data_fim)}
                            </td>
                            <td className="px-2 py-2 text-right tabular-nums">
                              {l.dias}
                            </td>
                            <td className="px-4 py-2">
                              <span
                                className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_COR[l.status]}`}
                              >
                                {STATUS_LABEL[l.status]}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
