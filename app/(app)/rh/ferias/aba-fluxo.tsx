import { createClient } from "@/lib/supabase/server";
import type {
  ColaboradorFeriasLancamento,
  FeriasLancamentoStatus,
  FeriasLancamentoTipo,
  TipoContratacao,
} from "@/lib/types";
import { SolicitacoesTabelaCliente } from "./solicitacoes-tabela-cliente";

export type SolicitacaoRow = {
  id: string;
  colaborador_id: string;
  nome: string;
  tipo_contratacao: TipoContratacao;
  funcao: string | null;
  tipo: FeriasLancamentoTipo;
  dias: number;
  dias_abono: number;
  data_inicio: string;
  data_fim: string;
  status: FeriasLancamentoStatus;
  lancado_direto_por_rh: boolean;
  created_at: string;
  aprovado_em: string | null;
  motivo_reprovacao: string | null;
  observacao: string | null;
  // Rastros da etapa 1 (líder) — fluxo de duas etapas, PR 2+3.
  aprovado_pelo_lider_por: string | null;
  aprovado_pelo_lider_em: string | null;
  aprovacao_lider_override: boolean;
  motivo_override_lider: string | null;
  alocacao_empresa: string | null;
  alocacao_regional: string | null;
  // true quando a alocação vigente usa o rateio padrão da empresa (modelo "Hub").
  // Nesse caso regional_id = null e a UI mostra "Hub" no lugar da regional.
  alocacao_usa_rateio_empresa: boolean;
  // Período aquisitivo escolhido pelo colaborador na solicitação
  // (AAAA/AAAA, ex: "2024/2025"). Null só se o lançamento legado
  // vier sem periodo_id — não acontece em solicitação nova.
  aquisitivo_rotulo: string | null;
};

/**
 * Aba Solicitações — substituiu o kanban do antigo Fluxo em 2026-11-13.
 *
 * Filtro intencional: só mostra lançamentos que nasceram como solicitação
 * do colaborador (lancado_direto_por_rh = false). Imports históricos e
 * registros diretos pelo RH ficam fora — eles não têm fluxo de aprovação
 * nem NF pra acompanhar, viram ruído na lista.
 */
export async function AbaFluxo({ tenantId }: { tenantId: string }) {
  const supabase = createClient();

  // Puxa só solicitações reais (não-import). Esperado ficar baixo,
  // ordenação + filtro continuam client-side.
  const { data: lancs } = await supabase
    .from("colaboradores_ferias_lancamentos")
    .select(
      "id, colaborador_id, periodo_id, tipo, dias, dias_abono, data_inicio, data_fim, status, lancado_direto_por_rh, created_at, aprovado_em, motivo_reprovacao, observacao, aprovado_pelo_lider_por, aprovado_pelo_lider_em, aprovacao_lider_override, motivo_override_lider",
    )
    .eq("tenant_id", tenantId)
    .eq("lancado_direto_por_rh", false)
    .order("created_at", { ascending: false });

  const lancamentos = (lancs ?? []) as Array<
    Pick<
      ColaboradorFeriasLancamento,
      | "id"
      | "colaborador_id"
      | "periodo_id"
      | "tipo"
      | "dias"
      | "dias_abono"
      | "data_inicio"
      | "data_fim"
      | "status"
      | "lancado_direto_por_rh"
      | "created_at"
      | "aprovado_em"
      | "motivo_reprovacao"
      | "observacao"
      | "aprovado_pelo_lider_por"
      | "aprovado_pelo_lider_em"
      | "aprovacao_lider_override"
      | "motivo_override_lider"
    >
  >;

  const colabIds = Array.from(
    new Set(lancamentos.map((l) => l.colaborador_id)),
  );

  const colabIdsSeguro =
    colabIds.length > 0 ? colabIds : ["00000000-0000-0000-0000-000000000000"];

  const periodoIds = Array.from(
    new Set(
      lancamentos
        .map((l) => l.periodo_id)
        .filter((id): id is string => !!id),
    ),
  );
  const periodoIdsSeguro =
    periodoIds.length > 0 ? periodoIds : ["00000000-0000-0000-0000-000000000000"];

  const [colabsRes, alocacoesRes, periodosRes] = await Promise.all([
    supabase
      .from("colaboradores")
      .select("id, nome, tipo_contratacao, funcao, status")
      .in("id", colabIdsSeguro),
    supabase
      .from("colaboradores_alocacoes")
      .select(
        // FK dupla: colaboradores_alocacoes tem FK simples (empresa_id,
        // regional_id) + FK composto fk_alocacao_regional_pertence_empresa.
        // Sem a dica !nome_da_fk o PostgREST retorna empresa/regional como
        // null em silêncio (idem bug do 13º e de rh/colaboradores/[id]).
        "colaborador_id, empresa_id, regional_id, usa_rateio_empresa, data_inicio, empresa:empresas!colaboradores_alocacoes_empresa_id_fkey(nome_fantasia), regional:regionais!colaboradores_alocacoes_regional_id_fkey(nome)",
      )
      .eq("tenant_id", tenantId)
      .in("colaborador_id", colabIdsSeguro)
      .is("data_fim", null),
    supabase
      .from("colaboradores_ferias_periodos")
      .select("id, aquisitivo_inicio, aquisitivo_fim")
      .eq("tenant_id", tenantId)
      .in("id", periodoIdsSeguro),
  ]);

  const periodosPorId = new Map(
    ((periodosRes.data ?? []) as Array<{
      id: string;
      aquisitivo_inicio: string;
      aquisitivo_fim: string;
    }>).map(
      (p) =>
        [
          p.id,
          `${p.aquisitivo_inicio.slice(0, 4)}/${p.aquisitivo_fim.slice(0, 4)}`,
        ] as const,
    ),
  );

  const colabsPorId = new Map(
    (colabsRes.data ?? []).map((c) => [c.id, c] as const),
  );

  // Pega a alocação ativa mais recente por colaborador. Pode ter mais
  // de uma (rateio), aqui só a primeira — é só pra identificar na linha.
  type AlocRow = {
    colaborador_id: string;
    data_inicio: string | null;
    usa_rateio_empresa: boolean | null;
    empresa:
      | { nome_fantasia: string | null }
      | { nome_fantasia: string | null }[]
      | null;
    regional: { nome: string | null } | { nome: string | null }[] | null;
  };
  const alocacoesPorColab = new Map<
    string,
    { empresa: string | null; regional: string | null; usaRateio: boolean }
  >();
  const alocacoesOrdenadas = ((alocacoesRes.data ?? []) as AlocRow[]).sort(
    (a, b) => (b.data_inicio ?? "").localeCompare(a.data_inicio ?? ""),
  );
  for (const a of alocacoesOrdenadas) {
    if (alocacoesPorColab.has(a.colaborador_id)) continue;
    const emp = Array.isArray(a.empresa) ? a.empresa[0] : a.empresa;
    const reg = Array.isArray(a.regional) ? a.regional[0] : a.regional;
    alocacoesPorColab.set(a.colaborador_id, {
      empresa: emp?.nome_fantasia ?? null,
      regional: reg?.nome ?? null,
      usaRateio: a.usa_rateio_empresa === true,
    });
  }

  const rows: SolicitacaoRow[] = lancamentos.map((l) => {
    const c = colabsPorId.get(l.colaborador_id);
    const alocacao = alocacoesPorColab.get(l.colaborador_id);
    return {
      id: l.id,
      colaborador_id: l.colaborador_id,
      nome: c?.nome ?? "—",
      tipo_contratacao: (c?.tipo_contratacao ?? "pj") as TipoContratacao,
      funcao: c?.funcao ?? null,
      tipo: l.tipo,
      dias: l.dias,
      dias_abono: l.dias_abono ?? 0,
      data_inicio: l.data_inicio,
      data_fim: l.data_fim,
      status: l.status,
      lancado_direto_por_rh: l.lancado_direto_por_rh ?? false,
      created_at: l.created_at,
      aprovado_em: l.aprovado_em,
      motivo_reprovacao: l.motivo_reprovacao,
      observacao: l.observacao,
      aprovado_pelo_lider_por: l.aprovado_pelo_lider_por,
      aprovado_pelo_lider_em: l.aprovado_pelo_lider_em,
      aprovacao_lider_override: l.aprovacao_lider_override ?? false,
      motivo_override_lider: l.motivo_override_lider,
      alocacao_empresa: alocacao?.empresa ?? null,
      alocacao_regional: alocacao?.regional ?? null,
      alocacao_usa_rateio_empresa: alocacao?.usaRateio ?? false,
      aquisitivo_rotulo: periodosPorId.get(l.periodo_id) ?? null,
    };
  });

  return <SolicitacoesTabelaCliente rows={rows} />;
}
