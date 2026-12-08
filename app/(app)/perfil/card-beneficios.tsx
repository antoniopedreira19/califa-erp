"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  HeartPulse,
  Plus,
  Smile,
  Users,
  XCircle,
} from "lucide-react";
import { CardBase } from "./card-base";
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
  beneficio_nome: string;
  beneficio_tipo: BeneficioTipo;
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
// CardBeneficios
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

  const temVinculos = resumo !== null && resumo.vinculos.length > 0;

  const pendentes = solicitacoes.filter((s) => s.status === "pendente");

  const trintaDiasAtras = new Date();
  trintaDiasAtras.setDate(trintaDiasAtras.getDate() - 30);
  const resolvidas = solicitacoes.filter(
    (s) =>
      (s.status === "aprovada" || s.status === "recusada") &&
      s.resolvido_em !== null &&
      new Date(s.resolvido_em) >= trintaDiasAtras,
  );

  const botaoSolicitar = (
    <button
      type="button"
      onClick={() => setOpenSolicitar(true)}
      className="inline-flex items-center gap-2 rounded-lg bg-california-red px-4 py-2 text-sm font-medium text-white shadow-soft transition-colors hover:bg-california-red/90"
    >
      <Plus className="h-4 w-4" />
      Solicitar benefício
    </button>
  );

  return (
    <>
      <CardBase titulo="Benefícios" icon={HeartPulse} acao={botaoSolicitar}>
        <div className="space-y-4">
          {/* Corpo principal: vinculos ou empty state */}
          {temVinculos ? (
            <div className="space-y-3">
              {/* Lista de planos (ordem canônica: dental primeiro) */}
              <ul className="space-y-2">
                {[...resumo.vinculos]
                  .sort((a, b) =>
                    compararPlanosParaChip(
                      { tipo: a.beneficio_tipo, nome: a.beneficio_nome },
                      { tipo: b.beneficio_tipo, nome: b.beneficio_nome },
                    ),
                  )
                  .map((v, i) => (
                    <LinhaVinculo key={i} vinculo={v} />
                  ))}
              </ul>

              {/* Dependentes */}
              {resumo.qtde_dependentes_total > 0 && (
                <div className="flex items-center gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
                  <Users className="h-3.5 w-3.5" />
                  <span>
                    {resumo.qtde_dependentes_total === 1
                      ? "1 dependente incluído"
                      : `${resumo.qtde_dependentes_total} dependentes incluídos`}
                  </span>
                </div>
              )}

              {/* Breakdown da competência atual */}
              <div className="space-y-1.5 rounded-md bg-muted/40 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Neste mês ({`${MESES_CURTOS[resumo.competencia_mes - 1]}/${resumo.competencia_ano}`})
                </p>
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">California cobre</span>
                  <span className="tabular-nums font-semibold text-emerald-700">
                    {formatarBrl(Number(resumo.valor_empresa_mes))}
                  </span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Desconto na sua folha</span>
                  <span className="tabular-nums font-semibold text-amber-700">
                    {formatarBrl(Number(resumo.valor_desconto_folha_mes))}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Você ainda não tem benefícios ativos.
            </p>
          )}

          {/* Seção: Solicitações em análise */}
          {pendentes.length > 0 && (
            <SectionSolicitacoes
              titulo="Solicitações em análise"
              itens={pendentes}
            />
          )}

          {/* Seção: Resolvidas recentemente */}
          {resolvidas.length > 0 && (
            <SectionResolvidas itens={resolvidas} />
          )}
        </div>
      </CardBase>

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
    </>
  );
}

// ---------------------------------------------------------------------------
// Sub-componentes internos
// ---------------------------------------------------------------------------

function LinhaVinculo({ vinculo }: { vinculo: VinculoResumo }) {
  const Icon = vinculo.beneficio_tipo === "saude" ? HeartPulse : Smile;
  const cores = coresBeneficio(vinculo.beneficio_tipo);
  return (
    <li className="flex items-start gap-2 text-sm">
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${cores.icon}`} />
      <div className="min-w-0 flex-1">
        <p className="font-medium leading-tight text-foreground">
          {vinculo.beneficio_nome}
        </p>
        <p className="text-[11px] text-muted-foreground">
          {MODO_LABEL[vinculo.modo_custeio]}
          {vinculo.qtde_dependentes_no_plano > 0 && (
            <> · {vinculo.qtde_dependentes_no_plano} dep.</>
          )}
        </p>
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
    <div className="border-t border-border pt-4">
      <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {titulo}
      </p>
      <ul className="space-y-2">
        {itens.map((sol) => (
          <li
            key={sol.id}
            className="flex items-start justify-between gap-2 rounded-md bg-amber-50 px-3 py-2"
          >
            <div className="flex items-start gap-2 min-w-0">
              <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
              <div className="min-w-0">
                <p className="text-xs font-medium text-foreground leading-tight">
                  {sol.beneficio_nome}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Pedido em {formatarData(sol.created_at)}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={loading === sol.id}
              onClick={() => handleCancelar(sol.id)}
              className="shrink-0 text-[11px] font-medium text-destructive hover:underline disabled:opacity-50"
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
    <div className="border-t border-border pt-4">
      <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        Resolvidas recentemente
      </p>
      <ul className="space-y-2">
        {itens.map((sol) => (
          <li
            key={sol.id}
            className="flex items-start gap-2 rounded-md bg-muted/30 px-3 py-2"
          >
            {sol.status === "aprovada" ? (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
            ) : (
              <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive" />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-xs font-medium text-foreground leading-tight">
                  {sol.beneficio_nome}
                </p>
                <span
                  className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                    sol.status === "aprovada"
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-red-100 text-red-800"
                  }`}
                >
                  {sol.status === "aprovada" ? "Aprovada" : "Recusada"}
                </span>
              </div>
              {sol.status === "recusada" && sol.motivo_recusa && (
                <p className="mt-0.5 text-[11px] text-muted-foreground">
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
