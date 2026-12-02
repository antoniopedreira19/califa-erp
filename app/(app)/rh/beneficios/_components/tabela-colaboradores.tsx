"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { HeartPulse, Smile, Users2, UserRound, Search } from "lucide-react";
import type { LinhaColaboradorBeneficios } from "@/lib/queries/beneficios";
import type { BeneficioTipo } from "@/lib/types";
import {
  coresBeneficio,
  compararPlanosParaChip,
} from "@/lib/beneficios/cores";

const formatarBrl = (n: number) =>
  n.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
  });

const TIPO_LABEL: Record<string, string> = {
  pj: "PJ",
  mei: "MEI",
  clt_recibo: "CLT + Recibo",
  clt: "CLT",
  estagio: "Estagiário",
  socio: "Sócio",
};

/** Normaliza string pra busca sem acento. */
function normalizar(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function TabelaColaboradores({
  linhas,
  ano,
  mes,
}: {
  linhas: LinhaColaboradorBeneficios[];
  ano: number;
  mes: number;
}) {
  const [busca, setBusca] = useState("");

  const linhasFiltradas = useMemo(() => {
    const termo = normalizar(busca.trim());
    if (!termo) return linhas;
    return linhas.filter((l) => normalizar(l.nome).includes(termo));
  }, [linhas, busca]);

  return (
    <div className="space-y-3">
      <div className="relative min-w-[220px] max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="text"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por nome (sem acento funciona)"
          className="h-9 w-full rounded-md border border-border bg-background pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-california-red/20"
        />
      </div>

      {linhasFiltradas.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/20 p-10 text-center">
          <Users2 className="mx-auto h-10 w-10 text-muted-foreground/50" />
          <p className="mt-3 text-sm font-medium text-foreground">
            Nenhum colaborador encontrado
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {busca
              ? "Tente outro termo de busca."
              : "Ajuste os filtros ou cadastre vínculos de benefícios na aba Catálogo."}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card shadow-soft">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-left">Colaborador</th>
                <th className="px-4 py-3 text-left">Tipo</th>
                <th className="px-4 py-3 text-left">Planos ativos</th>
                <th className="px-4 py-3 text-center">Deps</th>
                <th className="px-4 py-3 text-right">Custo empresa</th>
                <th className="px-4 py-3 text-right">Desconto folha</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {linhasFiltradas.map((l) => {
                const params = new URLSearchParams();
                params.set("ano", String(ano));
                params.set("mes", String(mes));
                return (
                  <tr
                    key={l.colaborador_id}
                    className="transition-colors hover:bg-muted/30"
                  >
                    <td className="p-0">
                      <Link
                        href={`/rh/beneficios/colaborador/${l.colaborador_id}?${params.toString()}`}
                        prefetch={false}
                        className="block px-4 py-3 font-medium text-foreground hover:text-california-red uppercase"
                      >
                        {l.nome}
                      </Link>
                    </td>
                    <td className="p-0">
                      <Link
                        href={`/rh/beneficios/colaborador/${l.colaborador_id}?${params.toString()}`}
                        prefetch={false}
                        className="block px-4 py-3 text-muted-foreground"
                      >
                        {TIPO_LABEL[l.tipo_contratacao] ?? l.tipo_contratacao}
                      </Link>
                    </td>
                    <td className="p-0">
                      <Link
                        href={`/rh/beneficios/colaborador/${l.colaborador_id}?${params.toString()}`}
                        prefetch={false}
                        className="block px-4 py-3"
                      >
                        {l.planos_ativos.length === 0 ? (
                          <span className="text-xs text-muted-foreground">—</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {[...l.planos_ativos]
                              .sort(compararPlanosParaChip)
                              .map((p) => (
                                <ChipPlano
                                  key={p.beneficio_id}
                                  nome={p.nome}
                                  tipo={p.tipo}
                                />
                              ))}
                          </div>
                        )}
                      </Link>
                    </td>
                    <td className="p-0 text-center">
                      <Link
                        href={`/rh/beneficios/colaborador/${l.colaborador_id}?${params.toString()}`}
                        prefetch={false}
                        className="block px-4 py-3"
                      >
                        {l.qtde_dependentes > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-muted/40 px-2 py-0.5 text-xs font-medium tabular-nums text-foreground">
                            <UserRound className="h-3 w-3" />
                            {l.qtde_dependentes}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </Link>
                    </td>
                    <td className="p-0">
                      <Link
                        href={`/rh/beneficios/colaborador/${l.colaborador_id}?${params.toString()}`}
                        prefetch={false}
                        className="block px-4 py-3 text-right tabular-nums text-emerald-700"
                      >
                        {Number(l.custo_empresa) > 0
                          ? formatarBrl(Number(l.custo_empresa))
                          : "—"}
                      </Link>
                    </td>
                    <td className="p-0">
                      <Link
                        href={`/rh/beneficios/colaborador/${l.colaborador_id}?${params.toString()}`}
                        prefetch={false}
                        className="block px-4 py-3 text-right tabular-nums text-amber-700"
                      >
                        {Number(l.custo_colaborador) > 0
                          ? formatarBrl(Number(l.custo_colaborador))
                          : "—"}
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="border-t border-border bg-muted/20 px-4 py-2 text-[11px] text-muted-foreground">
            {linhasFiltradas.length} de {linhas.length}
            {busca ? ` · filtro "${busca}"` : ""}
          </p>
        </div>
      )}
    </div>
  );
}

function ChipPlano({ nome, tipo }: { nome: string; tipo: BeneficioTipo }) {
  const Icon = tipo === "saude" ? HeartPulse : Smile;
  const cores = coresBeneficio(tipo);
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs font-medium ${cores.chip}`}
    >
      <Icon className="h-3 w-3" />
      {nome}
    </span>
  );
}
