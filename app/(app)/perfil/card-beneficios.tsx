"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  HeartPulse,
  Plus,
  Smile,
  UserPlus,
  Users,
  XCircle,
} from "lucide-react";
import type {
  BeneficioModoCusteio,
  BeneficioTipo,
  SolicitacaoBeneficioLista,
} from "@/lib/types";
import { coresBeneficio, compararPlanosParaChip } from "@/lib/beneficios/cores";
import { cancelarSolicitacaoBeneficio } from "@/app/(app)/rh/beneficios/solicitacoes/actions";
import {
  SolicitarBeneficioModal,
  type BeneficioDisponivel,
  type DependenteExistente,
} from "./solicitar-beneficio-modal";
import {
  AdicionarDependenteModal,
  type VinculoAlvo,
} from "./adicionar-dependente-modal";

// ---------------------------------------------------------------------------
// Helpers de formatação
// ---------------------------------------------------------------------------

const MODO_LABEL: Record<BeneficioModoCusteio, string> = {
  rateado: "Rateio 60/40",
  integral_empresa: "100% empresa",
  integral_empresa_com_upgrade: "Integral + upgrade",
};

const formatarBrl = (n: number) =>
  n.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
  });

function formatarData(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

const MESES_CURTOS = [
  "jan", "fev", "mar", "abr", "mai", "jun",
  "jul", "ago", "set", "out", "nov", "dez",
];

// ---------------------------------------------------------------------------
// Tipos de props públicas
// ---------------------------------------------------------------------------

export interface VinculoResumo {
  id: string;
  beneficio_id: string;
  beneficio_nome: string;
  beneficio_operadora: string;
  beneficio_tipo: BeneficioTipo;
  exige_dps: boolean;
  modo_custeio: BeneficioModoCusteio;
  qtde_dependentes_no_plano: number;
}

export interface BeneficiosResumo {
  vinculos: VinculoResumo[];
  qtde_dependentes_total: number;
  valor_empresa_mes: number;
  valor_desconto_folha_mes: number;
  competencia_mes: number;
  competencia_ano: number;
}

// ---------------------------------------------------------------------------
// CardBeneficios — layout grande, mesmo padrão de CardMinhasFerias
// ---------------------------------------------------------------------------

export function CardBeneficios({
  resumo,
  solicitacoes,
  beneficiosDisponiveis,
  dependentesExistentes,
  colaboradorNome,
  colaboradorId,
}: {
  resumo: BeneficiosResumo | null;
  solicitacoes: SolicitacaoBeneficioLista[];
  beneficiosDisponiveis: BeneficioDisponivel[];
  dependentesExistentes: DependenteExistente[];
  colaboradorNome: string;
  colaboradorId: string;
}) {
  const [openSolicitar, setOpenSolicitar] = React.useState(false);
  const [vinculoParaAddDep, setVinculoParaAddDep] =
    React.useState<VinculoAlvo | null>(null);

  const vinculos = resumo?.vinculos ?? [];
  const temVinculos = vinculos.length > 0;

  const pendentes = solicitacoes.filter((s) => s.status === "pendente");

  const trintaDiasAtras = new Date();
  trintaDiasAtras.setDate(trintaDiasAtras.getDate() - 30);
  const resolvidas = solicitacoes.filter(
    (s) =>
      (s.status === "aprovada" || s.status === "recusada") &&
      s.resolvido_em !== null &&
      new Date(s.resolvido_em) >= trintaDiasAtras,
  );

  // Status principal (equivalente ao SelogStatus do card de férias).
  const statusPrincipal: {
    label: string;
    tom: "ruim" | "atencao" | "bom" | "neutro";
  } = temVinculos
    ? { label: "Com benefícios", tom: "bom" }
    : pendentes.length > 0
      ? { label: "Solicitação em análise", tom: "atencao" }
      : { label: "Sem benefícios ativos", tom: "neutro" };

  const vinculosOrdenados = [...vinculos].sort((a, b) =>
    compararPlanosParaChip(
      { tipo: a.beneficio_tipo, nome: a.beneficio_nome },
      { tipo: b.beneficio_tipo, nome: b.beneficio_nome },
    ),
  );

  return (
    <>
      <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
        {/* Header: ícone + título + botão Solicitar */}
        <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-california-red/10 p-2">
              <HeartPulse className="h-4 w-4 text-california-red" />
            </div>
            <h2 className="text-lg font-semibold">Benefícios</h2>
          </div>
          <button
            type="button"
            onClick={() => setOpenSolicitar(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-california-red px-4 py-2 text-sm font-medium text-white shadow-soft transition-colors hover:bg-california-red/90"
          >
            <Plus className="h-4 w-4" />
            Solicitar
          </button>
        </div>

        {/* Hero: nº de planos ativos + status + breakdown do mês */}
        <div className="rounded-xl bg-muted/40 p-5 mb-6">
          <div className="flex items-baseline justify-between gap-4 flex-wrap">
            <div>
              <p className="text-xs uppercase tracking-wider text-muted-foreground">
                Planos ativos
              </p>
              <p className="mt-1 text-4xl font-bold tracking-tight">
                {vinculos.length}{" "}
                <span className="text-lg font-medium text-muted-foreground">
                  {vinculos.length === 1 ? "plano" : "planos"}
                </span>
              </p>
              {resumo && resumo.qtde_dependentes_total > 0 && (
                <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Users className="h-3.5 w-3.5" />
                  {resumo.qtde_dependentes_total === 1
                    ? "1 dependente incluído"
                    : `${resumo.qtde_dependentes_total} dependentes incluídos`}
                </p>
              )}
            </div>
            <div className="text-right">
              <SelogStatus tom={statusPrincipal.tom}>
                {statusPrincipal.label}
              </SelogStatus>
            </div>
          </div>

          {/* Breakdown da competência — só aparece quando há vínculos */}
          {resumo && temVinculos && (
            <div className="mt-5 border-t border-border/60 pt-4">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Neste mês (
                {`${MESES_CURTOS[resumo.competencia_mes - 1]}/${resumo.competencia_ano}`}
                )
              </p>
              <div className="grid gap-1.5 sm:grid-cols-2">
                <div className="flex items-center justify-between gap-3 sm:block">
                  <span className="text-xs text-muted-foreground">
                    California cobre
                  </span>
                  <span className="tabular-nums text-sm font-semibold text-emerald-700 sm:mt-0.5 sm:block">
                    {formatarBrl(Number(resumo.valor_empresa_mes))}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 sm:block sm:text-right">
                  <span className="text-xs text-muted-foreground">
                    Desconto na sua folha
                  </span>
                  <span className="tabular-nums text-sm font-semibold text-amber-700 sm:mt-0.5 sm:block">
                    {formatarBrl(Number(resumo.valor_desconto_folha_mes))}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Planos contratados — mesma cara que "Períodos em aberto" das férias */}
        <div>
          <p className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {vinculosOrdenados.length <= 1
              ? "Plano contratado"
              : "Planos contratados"}
          </p>
          {vinculosOrdenados.length === 0 ? (
            <p className="rounded-lg border border-border bg-muted/30 p-4 text-sm text-muted-foreground text-center">
              Você ainda não tem benefícios ativos.
            </p>
          ) : (
            <ul className="space-y-3">
              {vinculosOrdenados.map((v, i) => (
                <LinhaVinculo
                  key={i}
                  vinculo={v}
                  onAdicionarDep={() =>
                    setVinculoParaAddDep({
                      id: v.id,
                      beneficio_id: v.beneficio_id,
                      beneficio_nome: v.beneficio_nome,
                      beneficio_operadora: v.beneficio_operadora,
                      beneficio_tipo: v.beneficio_tipo,
                      exige_dps: v.exige_dps,
                    })
                  }
                />
              ))}
            </ul>
          )}
        </div>

        {/* Solicitações em análise */}
        {pendentes.length > 0 && (
          <SectionSolicitacoes
            titulo="Solicitações em análise"
            itens={pendentes}
          />
        )}

        {/* Resolvidas recentemente */}
        {resolvidas.length > 0 && <SectionResolvidas itens={resolvidas} />}
      </div>

      {openSolicitar && (
        <SolicitarBeneficioModal
          open
          onClose={() => setOpenSolicitar(false)}
          beneficiosDisponiveis={beneficiosDisponiveis}
          dependentesExistentes={dependentesExistentes}
          colaboradorNome={colaboradorNome}
          colaboradorId={colaboradorId}
        />
      )}

      {vinculoParaAddDep && (
        <AdicionarDependenteModal
          open
          onClose={() => setVinculoParaAddDep(null)}
          vinculo={vinculoParaAddDep}
          dependentesExistentes={dependentesExistentes.filter(
            (d) => !(d.planos_incluidos_ids ?? []).includes(vinculoParaAddDep.id),
          )}
          colaboradorId={colaboradorId}
        />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Sub-componentes internos
// ---------------------------------------------------------------------------

function LinhaVinculo({
  vinculo,
  onAdicionarDep,
}: {
  vinculo: VinculoResumo;
  onAdicionarDep: () => void;
}) {
  const Icon = vinculo.beneficio_tipo === "saude" ? HeartPulse : Smile;
  const cores = coresBeneficio(vinculo.beneficio_tipo);
  return (
    <li className="rounded-lg border border-border bg-background p-3">
      <div className="flex items-start gap-3">
        <div className={`rounded-md ${cores.bgSuave} p-2`}>
          <Icon className={`h-4 w-4 ${cores.icon}`} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium leading-tight text-foreground">
            {vinculo.beneficio_nome}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {MODO_LABEL[vinculo.modo_custeio]}
            {vinculo.qtde_dependentes_no_plano > 0 && (
              <>
                {" · "}
                {vinculo.qtde_dependentes_no_plano === 1
                  ? "1 dependente"
                  : `${vinculo.qtde_dependentes_no_plano} dependentes`}
              </>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={onAdicionarDep}
          aria-label={`Adicionar dependente em ${vinculo.beneficio_nome}`}
          className="shrink-0 inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-california-red/40 hover:text-california-red"
        >
          <UserPlus className="h-3.5 w-3.5" />
          Dep
        </button>
      </div>
    </li>
  );
}

function SectionSolicitacoes({
  titulo,
  itens,
}: {
  titulo: string;
  itens: SolicitacaoBeneficioLista[];
}) {
  const router = useRouter();
  const [loading, setLoading] = React.useState<string | null>(null);

  async function handleCancelar(id: string) {
    setLoading(id);
    try {
      await cancelarSolicitacaoBeneficio(id);
      router.refresh();
    } finally {
      setLoading(null);
    }
  }

  return (
    <div className="mt-6">
      <p className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
        {titulo}
      </p>
      <ul className="space-y-2">
        {itens.map((sol) => (
          <li
            key={sol.id}
            className="flex items-start justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3"
          >
            <div className="flex min-w-0 items-start gap-2">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div className="min-w-0">
                <p className="text-sm font-medium leading-tight text-foreground">
                  {sol.beneficio_nome}
                </p>
                <p className="text-xs text-muted-foreground">
                  Pedido em {formatarData(sol.created_at)}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={loading === sol.id}
              onClick={() => handleCancelar(sol.id)}
              className="shrink-0 text-xs font-medium text-destructive hover:underline disabled:opacity-50"
            >
              Cancelar
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SectionResolvidas({
  itens,
}: {
  itens: SolicitacaoBeneficioLista[];
}) {
  return (
    <div className="mt-6">
      <p className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
        Resolvidas recentemente
      </p>
      <ul className="space-y-2">
        {itens.map((sol) => (
          <li
            key={sol.id}
            className="flex items-start gap-3 rounded-lg border border-border bg-muted/30 px-4 py-3"
          >
            {sol.status === "aprovada" ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-medium leading-tight text-foreground">
                  {sol.beneficio_nome}
                </p>
                <span
                  className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                    sol.status === "aprovada"
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-red-100 text-red-800"
                  }`}
                >
                  {sol.status === "aprovada" ? "Aprovada" : "Recusada"}
                </span>
              </div>
              {sol.status === "recusada" && sol.motivo_recusa && (
                <p className="mt-1 text-xs text-muted-foreground">
                  {sol.motivo_recusa}
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SelogStatus({
  tom,
  children,
}: {
  tom: "ruim" | "atencao" | "bom" | "neutro";
  children: React.ReactNode;
}) {
  const cores: Record<typeof tom, string> = {
    ruim: "bg-red-100 text-red-800",
    atencao: "bg-amber-100 text-amber-900",
    bom: "bg-emerald-100 text-emerald-800",
    neutro: "bg-muted text-muted-foreground",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${cores[tom]}`}
    >
      {children}
    </span>
  );
}
