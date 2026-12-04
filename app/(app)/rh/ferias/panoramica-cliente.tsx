"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronRight, MapPin, UserCircle2 } from "lucide-react";
import {
  agruparPorMes,
  agruparPorRegional,
  agruparPorLider,
  type LancamentoAgregado,
} from "@/lib/ferias/dashboard-agregacoes";
import { SecaoProgramacaoMes } from "./secao-programacao-mes";

type RegionalInfo = { id: string; nome: string } | null;
type LiderInfo = { id: string; nome: string; funcao: string | null } | null;

type Props = {
  anoVigente: number;
  lancamentosAno: LancamentoAgregado[];
  regionalPorColaborador: Record<string, RegionalInfo>;
  liderPorColaborador: Record<string, LiderInfo>;
  nomesColaboradores: Record<string, string>;
};

type PeriodoKey = "este_ano" | "proximos_90d" | "proximos_30d";

const PERIODO_LABEL: Record<PeriodoKey, string> = {
  este_ano: "Este ano",
  proximos_90d: "Próximos 90 dias",
  proximos_30d: "Próximos 30 dias",
};

const MESES_LABEL = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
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

function janelaDoPeriodo(
  periodo: PeriodoKey,
  anoVigente: number,
): { inicio: string; fim: string } {
  if (periodo === "este_ano") {
    return { inicio: `${anoVigente}-01-01`, fim: `${anoVigente}-12-31` };
  }
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const dias = periodo === "proximos_90d" ? 90 : 30;
  const fim = new Date(hoje);
  fim.setDate(hoje.getDate() + dias);
  return {
    inicio: hoje.toISOString().slice(0, 10),
    fim: fim.toISOString().slice(0, 10),
  };
}

function filtrarPorPeriodo(
  lancamentos: LancamentoAgregado[],
  periodo: PeriodoKey,
  anoVigente: number,
): LancamentoAgregado[] {
  const { inicio, fim } = janelaDoPeriodo(periodo, anoVigente);
  return lancamentos.filter(
    (l) => l.data_inicio >= inicio && l.data_inicio <= fim,
  );
}

export function PanoramicaCliente({
  anoVigente,
  lancamentosAno,
  regionalPorColaborador,
  liderPorColaborador,
  nomesColaboradores,
  periodo,
  onChangePeriodo,
}: Props & {
  periodo: PeriodoKey;
  onChangePeriodo: (p: PeriodoKey) => void;
}) {
  // Deserializa Record → Map (agruparPor* espera Map)
  const regionalMap = React.useMemo(() => {
    const m = new Map<string, RegionalInfo>();
    for (const [k, v] of Object.entries(regionalPorColaborador)) m.set(k, v);
    return m;
  }, [regionalPorColaborador]);
  const liderMap = React.useMemo(() => {
    const m = new Map<string, LiderInfo>();
    for (const [k, v] of Object.entries(liderPorColaborador)) m.set(k, v);
    return m;
  }, [liderPorColaborador]);
  const nomesMap = React.useMemo(() => {
    const m = new Map<string, string>();
    for (const [k, v] of Object.entries(nomesColaboradores)) m.set(k, v);
    return m;
  }, [nomesColaboradores]);

  const lancamentosFiltrados = React.useMemo(
    () => filtrarPorPeriodo(lancamentosAno, periodo, anoVigente),
    [lancamentosAno, periodo, anoVigente],
  );

  const agregacoesMes = React.useMemo(
    () => agruparPorMes(lancamentosFiltrados, anoVigente),
    [lancamentosFiltrados, anoVigente],
  );
  const agregacoesRegional = React.useMemo(
    () => agruparPorRegional(lancamentosFiltrados, regionalMap),
    [lancamentosFiltrados, regionalMap],
  );
  const agregacoesLider = React.useMemo(
    () => agruparPorLider(lancamentosFiltrados, liderMap),
    [lancamentosFiltrados, liderMap],
  );

  return (
    <>
      <SecaoProgramacaoMes
        agregacoes={agregacoesMes}
        ano={anoVigente}
        nomesColaboradores={nomesMap}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <SecaoPorRegionalExpansivel
          agregacoes={agregacoesRegional}
          nomesColaboradores={nomesMap}
        />
        <SecaoPorLiderExpansivel
          agregacoes={agregacoesLider}
          nomesColaboradores={nomesMap}
        />
      </div>
    </>
  );
}

// Hook que o server component precisa expor pra passar o período no Select.
// Como o server component não tem useState, exportamos o select como
// componente client separado que o server component renderiza.
export function SelectPeriodo({
  periodo,
  onChange,
}: {
  periodo: PeriodoKey;
  onChange: (p: PeriodoKey) => void;
}) {
  return (
    <select
      value={periodo}
      onChange={(e) => onChange(e.target.value as PeriodoKey)}
      className="h-8 rounded-md border border-border bg-white px-2 text-xs font-medium text-foreground focus:border-california-red focus:outline-none focus:ring-2 focus:ring-california-red/15"
    >
      {(Object.keys(PERIODO_LABEL) as PeriodoKey[]).map((k) => (
        <option key={k} value={k}>
          {PERIODO_LABEL[k]}
        </option>
      ))}
    </select>
  );
}

/* ----------------------- Por Regional (expansível) ----------------------- */

const TETO_REGIONAL = 10;

function SecaoPorRegionalExpansivel({
  agregacoes,
  nomesColaboradores,
}: {
  agregacoes: ReturnType<typeof agruparPorRegional>;
  nomesColaboradores: Map<string, string>;
}) {
  const [abertos, setAbertos] = React.useState<Set<string>>(new Set());
  const totalColabs = agregacoes.reduce((s, x) => s + x.colaboradores, 0);
  const visiveis = agregacoes.slice(0, TETO_REGIONAL);
  const ocultas = agregacoes.length - visiveis.length;
  const maxColabs = visiveis[0]?.colaboradores ?? 0;

  function alternar(chave: string) {
    setAbertos((prev) => {
      const prox = new Set(prev);
      if (prox.has(chave)) prox.delete(chave);
      else prox.add(chave);
      return prox;
    });
  }

  return (
    <section className="space-y-3">
      <h2 className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground flex items-center gap-2">
        <span className="inline-block h-4 w-1 rounded-full bg-muted-foreground/40" />
        Por regional
      </h2>

      {agregacoes.length === 0 ? (
        <div className="rounded-xl border bg-card p-4">
          <p className="text-sm text-muted-foreground">
            Nenhuma férias no período.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border bg-card divide-y">
          {visiveis.map((r) => {
            const chave = r.regional_id ?? "__sem__";
            const aberto = abertos.has(chave);
            const pct = maxColabs > 0 ? (r.colaboradores / maxColabs) * 100 : 0;
            return (
              <div key={chave}>
                <button
                  type="button"
                  onClick={() => alternar(chave)}
                  className="w-full grid grid-cols-[1fr_minmax(0,140px)_60px_16px] items-center gap-3 px-4 py-2.5 text-left hover:bg-muted/40 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <MapPin className="h-4 w-4 text-muted-foreground shrink-0" />
                    <span className="text-sm font-medium truncate">
                      {r.regional_nome}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full bg-california-red/70"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="text-sm tabular-nums text-right">
                    {r.colaboradores}
                  </span>
                  <ChevronRight
                    className={`h-4 w-4 text-muted-foreground transition-transform ${
                      aberto ? "rotate-90" : ""
                    }`}
                  />
                </button>
                {aberto && (
                  <TabelaLancamentosExpandida
                    lancamentos={r.lancamentos}
                    nomesColaboradores={nomesColaboradores}
                  />
                )}
              </div>
            );
          })}
          {ocultas > 0 && (
            <div className="px-4 py-2.5 text-xs text-muted-foreground">
              + {ocultas} outras regionais
            </div>
          )}
          <div className="px-4 py-2 text-[11px] uppercase tracking-wide text-muted-foreground bg-muted/20">
            Total: {totalColabs} colaboradores
          </div>
        </div>
      )}
    </section>
  );
}

/* ------------------------ Por Líder (expansível) ------------------------ */

const TETO_LIDER = 15;

function SecaoPorLiderExpansivel({
  agregacoes,
  nomesColaboradores,
}: {
  agregacoes: ReturnType<typeof agruparPorLider>;
  nomesColaboradores: Map<string, string>;
}) {
  const [abertos, setAbertos] = React.useState<Set<string>>(new Set());
  const totalColabs = agregacoes.reduce((s, x) => s + x.colaboradores, 0);
  const visiveis = agregacoes.slice(0, TETO_LIDER);
  const ocultas = agregacoes.length - visiveis.length;
  const maxColabs = visiveis[0]?.colaboradores ?? 0;

  function alternar(chave: string) {
    setAbertos((prev) => {
      const prox = new Set(prev);
      if (prox.has(chave)) prox.delete(chave);
      else prox.add(chave);
      return prox;
    });
  }

  return (
    <section className="space-y-3">
      <h2 className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground flex items-center gap-2">
        <span className="inline-block h-4 w-1 rounded-full bg-muted-foreground/40" />
        Por líder
      </h2>

      {agregacoes.length === 0 ? (
        <div className="rounded-xl border bg-card p-4">
          <p className="text-sm text-muted-foreground">
            Nenhuma férias no período.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border bg-card divide-y">
          {visiveis.map((l) => {
            const chave = l.lider_id ?? "__sem__";
            const aberto = abertos.has(chave);
            const pct = maxColabs > 0 ? (l.colaboradores / maxColabs) * 100 : 0;
            return (
              <div key={chave}>
                <button
                  type="button"
                  onClick={() => alternar(chave)}
                  className="w-full grid grid-cols-[1fr_minmax(0,140px)_60px_16px] items-center gap-3 px-4 py-2.5 text-left hover:bg-muted/40 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <UserCircle2 className="h-4 w-4 text-muted-foreground shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">
                        {l.lider_nome}
                      </p>
                      {l.lider_funcao && (
                        <p className="text-xs text-muted-foreground truncate">
                          {l.lider_funcao}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="h-2 rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full bg-california-red/70"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="text-sm tabular-nums text-right">
                    {l.colaboradores}
                  </span>
                  <ChevronRight
                    className={`h-4 w-4 text-muted-foreground transition-transform ${
                      aberto ? "rotate-90" : ""
                    }`}
                  />
                </button>
                {aberto && (
                  <TabelaLancamentosExpandida
                    lancamentos={l.lancamentos}
                    nomesColaboradores={nomesColaboradores}
                  />
                )}
              </div>
            );
          })}
          {ocultas > 0 && (
            <div className="px-4 py-2.5 text-xs text-muted-foreground">
              + {ocultas} outros líderes
            </div>
          )}
          <div className="px-4 py-2 text-[11px] uppercase tracking-wide text-muted-foreground bg-muted/20">
            Total: {totalColabs} colaboradores
          </div>
        </div>
      )}
    </section>
  );
}

/* ---------------- Tabela de lançamentos expandida (compartilhada) ---------------- */

function TabelaLancamentosExpandida({
  lancamentos,
  nomesColaboradores,
}: {
  lancamentos: LancamentoAgregado[];
  nomesColaboradores: Map<string, string>;
}) {
  const ordenados = [...lancamentos].sort((a, b) =>
    a.data_inicio.localeCompare(b.data_inicio),
  );
  return (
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
          {ordenados.map((l) => {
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
                <td className="px-2 py-2 text-right tabular-nums">{l.dias}</td>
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
  );
}

/* -------- Wrapper client que concentra o state (filtro) ---------- */

export function PanoramicaComFiltro({
  cards,
  ...props
}: Props & { cards: React.ReactNode }) {
  const [periodo, setPeriodo] = React.useState<PeriodoKey>("este_ano");
  return (
    <>
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground flex items-center gap-2">
            <span className="inline-block h-4 w-1 rounded-full bg-california-red" />
            Resumo
          </h2>
          <SelectPeriodo periodo={periodo} onChange={setPeriodo} />
        </div>
        {cards}
      </section>
      <PanoramicaCliente
        {...props}
        periodo={periodo}
        onChangePeriodo={setPeriodo}
      />
    </>
  );
}
