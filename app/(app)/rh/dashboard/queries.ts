import type { SupabaseClient } from "@supabase/supabase-js";
import { carregarRegionalDominantePorColaborador } from "@/lib/ferias/alocacao-dominante";
import { carregarEmpresaDominantePorColaborador } from "@/lib/rh/empresa-dominante";
import {
  agregarMovimentoMensal,
  agregarComposicao,
  agregarDiversidade,
  reconstruirHeadcountAtivoAoFimDe,
  calcularTurnoverAnualizado,
  type ColaboradorMinimo,
  type MovimentoMensal,
  type ComposicaoItem,
  type DiversidadeBloco,
} from "@/lib/rh/dashboard-agregacoes";
import {
  agregarFolhaMensal,
  aplicarAjusteBeneficios,
  totalDoMes,
  type FolhaBrutaLinhaEntrada,
  type FolhaLinhaMensal,
  type TipoFolha,
} from "@/lib/rh/dashboard-folha";

export type DashboardKPIs = {
  headcountAtivo: { atual: number; delta: number };
  contratacoesMes: { atual: number; ytd: number };
  rescisoesMes: { atual: number; ytd: number };
  turnoverAnualizado: number;
  folhaBrutaMes: { atual: number; delta: number; mesReferencia: number | null };
  folhaLiquidaMes: { atual: number; delta: number; mesReferencia: number | null };
};

export type DashboardDados = {
  kpis: DashboardKPIs;
  movimento: MovimentoMensal[];
  composicao: {
    porEmpresa: ComposicaoItem[];
    porRegional: ComposicaoItem[];
    porArea: ComposicaoItem[];
  };
  folha: FolhaLinhaMensal[];
  diversidade: DiversidadeBloco[];
  empresas: Array<{ id: string; nome: string }>;
  ano: number;
  anoCorrente: number;
  mesCorrente: number;
  empresaFiltrada: string | null;
  totalAtivosGlobal: number;
};

// Decisão 2026-12-08 (após primeira iteração): folha do dashboard = só
// salário mensal. Férias, 13º e rescisão têm sazonalidade que dificulta
// leitura executiva mês a mês. KPIs e gráfico de custo olham só salário.
const TIPOS_FOLHA_ACEITOS = ["salario"];

function hojeIsoSaoPaulo(): string {
  const agora = new Date();
  const saoPauloFmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return saoPauloFmt.format(agora);
}

export async function carregarDashboard(
  supabase: SupabaseClient,
  tenantId: string,
  ano: number,
  empresaFiltrada: string | null,
): Promise<DashboardDados> {
  const hojeIso = hojeIsoSaoPaulo();
  const anoCorrente = Number(hojeIso.slice(0, 4));
  const mesCorrente = Number(hojeIso.slice(5, 7));

  const [
    colaboradoresRes,
    folhasRes,
    ajusteBeneficiosRes,
    empresasRes,
    regionaisRes,
    empresaPorColab,
    regionalPorColab,
  ] = await Promise.all([
    supabase
      .from("colaboradores")
      .select(
        "id, status, data_admissao, data_encerramento, area, genero_identidade, etnia, orientacao_sexual, pcd, possui_filhos",
      )
      .eq("tenant_id", tenantId),
    supabase
      .from("folhas_pagamento")
      .select(
        "colaborador_id, competencia_ano, competencia_mes, tipo, salario_base, desconto_beneficios",
      )
      .eq("tenant_id", tenantId)
      .eq("competencia_ano", ano)
      .in("status", ["enviada", "aprovada", "paga"])
      .in("tipo", TIPOS_FOLHA_ACEITOS),
    // Review fix #1: vw_dre_despesa_pessoal_ajustada_mensal tem tenant_id —
    // sem o filtro aqui, o ajuste de benefícios de todos os tenants vazava
    // pro bruto da California (ou vice-versa).
    supabase
      .from("vw_dre_despesa_pessoal_ajustada_mensal")
      .select("ano, mes, valor_dre_pessoal_ajuste")
      .eq("tenant_id", tenantId)
      .eq("ano", ano),
    supabase
      .from("empresas")
      .select("id, razao_social, nome_fantasia, ativo")
      .eq("tenant_id", tenantId)
      .eq("ativo", true),
    supabase
      .from("regionais")
      .select("id, nome")
      .eq("tenant_id", tenantId)
      .eq("ativo", true),
    carregarEmpresaDominantePorColaborador(supabase, tenantId),
    carregarRegionalDominantePorColaborador(supabase, tenantId),
  ]);

  if (colaboradoresRes.error) throw colaboradoresRes.error;
  if (folhasRes.error) throw folhasRes.error;
  if (empresasRes.error) throw empresasRes.error;
  if (regionaisRes.error) throw regionaisRes.error;
  // vw_dre pode falhar se a view não existir num tenant; não bloqueia o dashboard
  const ajusteBeneficios = ajusteBeneficiosRes.error ? [] : (ajusteBeneficiosRes.data ?? []);

  const colaboradoresRaw = (colaboradoresRes.data ?? []) as Array<{
    id: string;
    status: "ativo" | "inativo";
    data_admissao: string;
    data_encerramento: string | null;
    area: string | null;
    genero_identidade: string | null;
    etnia: string | null;
    orientacao_sexual: string | null;
    pcd: string | null;
    possui_filhos: boolean | null;
  }>;

  // anexa empresa/regional dominantes a cada colaborador
  const colaboradores: ColaboradorMinimo[] = colaboradoresRaw.map((c) => {
    const empresa = empresaPorColab.get(c.id) ?? null;
    const regional = regionalPorColab.get(c.id) ?? null;
    return {
      ...c,
      empresa_id: empresa?.id ?? null,
      regional_id: regional?.id ?? null,
    };
  });

  const ativos = colaboradores.filter((c) => c.status === "ativo");

  // labels de empresa/regional
  const labelsEmpresas = new Map<string, string>();
  for (const e of empresasRes.data ?? []) {
    labelsEmpresas.set(
      e.id,
      (e.nome_fantasia as string | null)?.trim() || (e.razao_social as string).trim() || "—",
    );
  }
  const labelsRegionais = new Map<string, string>();
  for (const r of regionaisRes.data ?? []) {
    labelsRegionais.set(r.id, (r.nome as string).trim() || "—");
  }

  // Review fix #2+#3: a fonte oficial de "quem saiu" é
  // `colaboradores.data_encerramento` (gravada no cadastro no momento que a
  // rescisão nasce, mesmo em rascunho). Usar `rescisoes` direto misturava
  // rascunhos e canceladas. Além disso, esta fonte alinha movimento com a
  // reconstrução de headcount histórico (ambos olham data_encerramento).
  const inicioAno = `${ano}-01-01`;
  const fimAno = `${ano}-12-31`;
  const rescisoes = colaboradores
    .filter(
      (c) =>
        c.data_encerramento !== null &&
        c.data_encerramento >= inicioAno &&
        c.data_encerramento <= fimAno,
    )
    .map((c) => ({
      colaborador_id: c.id,
      data_rescisao: c.data_encerramento as string,
      empresa_id: c.empresa_id,
    }));

  // Folha: linhas com empresa_id dominante do colaborador
  const folhasRaw = (folhasRes.data ?? []) as Array<{
    colaborador_id: string;
    competencia_ano: number;
    competencia_mes: number;
    tipo: string;
    salario_base: number | string;
    desconto_beneficios: number | string;
  }>;
  const folhasEntrada: FolhaBrutaLinhaEntrada[] = folhasRaw.map((f) => ({
    competencia_ano: f.competencia_ano,
    competencia_mes: f.competencia_mes,
    tipo: f.tipo,
    salario_base: Number(f.salario_base),
    desconto_beneficios: Number(f.desconto_beneficios),
    colaborador_empresa_id: empresaPorColab.get(f.colaborador_id)?.id ?? null,
  }));

  const folhaAgregada = agregarFolhaMensal(folhasEntrada, ano, empresaFiltrada);
  const ajustesTyped = (ajusteBeneficios as Array<{
    ano: number;
    mes: number;
    valor_dre_pessoal_ajuste: number | string;
  }>).map((a) => ({
    ano: a.ano,
    mes: a.mes,
    valor_dre_pessoal_ajuste: Number(a.valor_dre_pessoal_ajuste),
  }));
  // Ajuste de benefícios é tenant-wide (não tem corte por empresa); só
  // aplicamos quando não há filtro de empresa, pra não inflar o bruto de
  // uma única empresa com o ajuste de todas. No V1 isso é aceitável.
  const folha = empresaFiltrada
    ? folhaAgregada
    : aplicarAjusteBeneficios(folhaAgregada, ajustesTyped);

  // KPIs — folha aponta pro último mês com salário efetivo no ano filtrado.
  // Evita mostrar R$ 0 em dezembro quando a folha de dezembro ainda não foi
  // enviada (fecha depois do dia 25).
  const tiposKpi: Set<TipoFolha> = new Set(["salario"]);
  const mesesComSalario = folha
    .filter((l) => tiposKpi.has(l.tipo) && l.bruto > 0)
    .map((l) => l.mes);
  const mesRefFolha =
    mesesComSalario.length > 0 ? Math.max(...mesesComSalario) : null;
  const folhaMesAtual =
    mesRefFolha !== null ? totalDoMes(folha, mesRefFolha, tiposKpi) : { bruto: 0, liquido: 0 };
  const folhaMesAnterior =
    mesRefFolha !== null && mesRefFolha > 1
      ? totalDoMes(folha, mesRefFolha - 1, tiposKpi)
      : { bruto: 0, liquido: 0 };

  const movimento = agregarMovimentoMensal({
    ano,
    colaboradores,
    rescisoes,
    empresaFiltrada,
  });

  const headcountFimDoMesAtual = reconstruirHeadcountAtivoAoFimDe(
    `${anoCorrente}-${String(mesCorrente).padStart(2, "0")}-${String(
      new Date(anoCorrente, mesCorrente, 0).getDate(),
    ).padStart(2, "0")}`,
    colaboradores,
    empresaFiltrada,
  );
  const mesAntesAtual = mesCorrente === 1 ? 12 : mesCorrente - 1;
  const anoAntesAtual = mesCorrente === 1 ? anoCorrente - 1 : anoCorrente;
  const headcountFimMesAnterior = reconstruirHeadcountAtivoAoFimDe(
    `${anoAntesAtual}-${String(mesAntesAtual).padStart(2, "0")}-${String(
      new Date(anoAntesAtual, mesAntesAtual, 0).getDate(),
    ).padStart(2, "0")}`,
    colaboradores,
    empresaFiltrada,
  );

  const idxMesCorrente = mesCorrente - 1;
  const contratacoesMesAtual =
    anoCorrente === ano ? movimento[idxMesCorrente]?.contratacoes ?? 0 : 0;
  const rescisoesMesAtual = anoCorrente === ano ? movimento[idxMesCorrente]?.rescisoes ?? 0 : 0;
  const contratacoesYtd =
    anoCorrente === ano
      ? movimento.slice(0, mesCorrente).reduce((s, m) => s + m.contratacoes, 0)
      : movimento.reduce((s, m) => s + m.contratacoes, 0);
  const rescisoesYtd =
    anoCorrente === ano
      ? movimento.slice(0, mesCorrente).reduce((s, m) => s + m.rescisoes, 0)
      : movimento.reduce((s, m) => s + m.rescisoes, 0);

  const turnover = calcularTurnoverAnualizado({
    ano,
    hojeIso,
    colaboradores,
    rescisoes,
    empresaFiltrada,
  });

  const kpis: DashboardKPIs = {
    headcountAtivo: {
      atual: headcountFimDoMesAtual,
      delta: headcountFimDoMesAtual - headcountFimMesAnterior,
    },
    contratacoesMes: { atual: contratacoesMesAtual, ytd: contratacoesYtd },
    rescisoesMes: { atual: rescisoesMesAtual, ytd: rescisoesYtd },
    turnoverAnualizado: turnover,
    folhaBrutaMes: {
      atual: folhaMesAtual.bruto,
      delta: folhaMesAtual.bruto - folhaMesAnterior.bruto,
      mesReferencia: mesRefFolha,
    },
    folhaLiquidaMes: {
      atual: folhaMesAtual.liquido,
      delta: folhaMesAtual.liquido - folhaMesAnterior.liquido,
      mesReferencia: mesRefFolha,
    },
  };

  const composicao = agregarComposicao(
    ativos,
    { empresas: labelsEmpresas, regionais: labelsRegionais },
    empresaFiltrada,
  );

  // Diversidade: sempre global (não filtra por empresa). Usa TODOS os ativos.
  const diversidade = agregarDiversidade(ativos);

  const empresas = Array.from(labelsEmpresas.entries())
    .map(([id, nome]) => ({ id, nome }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

  return {
    kpis,
    movimento,
    composicao,
    folha,
    diversidade,
    empresas,
    ano,
    anoCorrente,
    mesCorrente,
    empresaFiltrada,
    totalAtivosGlobal: ativos.length,
  };
}
