import { createClient } from "@/lib/supabase/server";
import type {
  BeneficioKpisTenant,
  BeneficioCustoMensalLinha,
  BeneficioTipo,
  BeneficioModoCusteio,
  FolhaDescontoLado,
  FechamentoRow,
  FechamentoDetalhe,
  BeneficioFechamentoLinha,
  BeneficioFechamentoLinhaUI,
  BeneficioRetroativoRow,
  TipoContratacao,
} from "@/lib/types";

export interface PlanoAtivoChip {
  beneficio_id: string;
  nome: string;
  tipo: BeneficioTipo;
}

export interface LinhaColaboradorBeneficios {
  colaborador_id: string;
  nome: string;
  tipo_contratacao: string;
  planos_ativos: PlanoAtivoChip[];
  qtde_dependentes: number;
  custo_empresa: number;
  custo_colaborador: number;
}

/**
 * Lista enxuta de colaboradores ativos do tenant — só id + nome + tipo.
 * Usada por pickers (ex: modal de lançar retroativo) que não precisam do
 * cálculo mensal de benefícios (que é pesado — 200ms+ no tenant real).
 */
export async function listarColaboradoresLightPorTenant(args: {
  tenantId: string;
}): Promise<Array<{ id: string; nome: string; tipo_contratacao: string }>> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("colaboradores")
    .select("id, nome, tipo_contratacao")
    .eq("tenant_id", args.tenantId)
    .eq("status", "ativo")
    .order("nome");
  if (error) {
    throw new Error(`Erro ao listar colaboradores: ${error.message}`);
  }
  return (data ?? []) as Array<{
    id: string;
    nome: string;
    tipo_contratacao: string;
  }>;
}

/**
 * KPIs agregados da página /rh/beneficios para uma competência.
 * Chama a RPC fn_beneficios_custo_mensal_tenant que agrega todos os
 * colaboradores ativos do tenant.
 */
export async function kpisTenantBeneficios(args: {
  tenantId: string;
  ano: number;
  mes: number;
}): Promise<BeneficioKpisTenant> {
  const supabase = createClient();
  const { data, error } = await supabase
    .rpc("fn_beneficios_custo_mensal_tenant", {
      p_tenant_id: args.tenantId,
      p_ano: args.ano,
      p_mes: args.mes,
    })
    .single();
  if (error) {
    throw new Error(`Erro ao calcular KPIs de benefícios: ${error.message}`);
  }
  if (!data) {
    return {
      qtde_vinculos_saude: 0,
      qtde_vinculos_dental: 0,
      custo_total_empresa: 0,
      custo_total_colaboradores: 0,
    };
  }
  return data as BeneficioKpisTenant;
}

/**
 * Custo mensal detalhado por vínculo de um colaborador na competência.
 * Chama a RPC fn_beneficios_custo_mensal.
 */
export async function custoMensalDoColaborador(args: {
  ano: number;
  mes: number;
  colaboradorId: string;
}): Promise<BeneficioCustoMensalLinha[]> {
  const supabase = createClient();
  const { data, error } = await supabase.rpc("fn_beneficios_custo_mensal", {
    p_ano: args.ano,
    p_mes: args.mes,
    p_colaborador_id: args.colaboradorId,
  });
  if (error) {
    throw new Error(`Erro ao calcular custo mensal: ${error.message}`);
  }
  return (data ?? []) as BeneficioCustoMensalLinha[];
}

/**
 * Lista colaboradores ativos do tenant com seus benefícios ativos na competência.
 * Filtros opcionais: busca por nome (ilike), benefício específico, modo de custeio.
 */
export async function listarColaboradoresComBeneficios(args: {
  tenantId: string;
  ano: number;
  mes: number;
  busca?: string;
  beneficioId?: string;
  modoCusteio?: BeneficioModoCusteio;
}): Promise<LinhaColaboradorBeneficios[]> {
  const supabase = createClient();
  const { data, error } = await supabase.rpc("fn_beneficios_listar_colaboradores", {
    p_tenant_id: args.tenantId,
    p_ano: args.ano,
    p_mes: args.mes,
    p_busca: args.busca ?? null,
    p_beneficio_id: args.beneficioId ?? null,
    p_modo: args.modoCusteio ?? null,
  });
  if (error) {
    throw new Error(`Erro ao listar colaboradores com benefícios: ${error.message}`);
  }
  return (data ?? []) as LinhaColaboradorBeneficios[];
}

/**
 * Lista todos os benefícios do catálogo do tenant.
 * Usado para popular selects de filtro e CRUD de catálogo.
 */
export async function listarBeneficiosDoCatalogo(args: {
  tenantId: string;
}): Promise<
  Array<{
    id: string;
    nome: string;
    tipo: BeneficioTipo;
    ativo: boolean;
    beneficio_base_id: string | null;
  }>
> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("beneficios")
    .select("id, nome, tipo, ativo, beneficio_base_id")
    .eq("tenant_id", args.tenantId)
    .order("nome");
  if (error) {
    throw new Error(`Erro ao listar catálogo de benefícios: ${error.message}`);
  }
  return (data ?? []) as Array<{
    id: string;
    nome: string;
    tipo: BeneficioTipo;
    ativo: boolean;
    beneficio_base_id: string | null;
  }>;
}

export interface VinculoDoColaborador {
  id: string;
  beneficio_id: string;
  beneficio_nome: string;
  beneficio_operadora: string;
  beneficio_tipo: BeneficioTipo;
  exige_dps: boolean;
  modo_custeio: BeneficioModoCusteio;
  data_inicio: string;
  data_fim: string | null;
  observacao: string | null;
  valor_colaborador_override: number | null;
  override_motivo: string | null;
  desconto_titular_em: FolhaDescontoLado;
  desconto_deps_em: FolhaDescontoLado;
}

/**
 * Lista todos os vínculos de um colaborador (ativos e encerrados),
 * ordenados do mais recente pro mais antigo.
 */
export async function listarVinculosDoColaborador(args: {
  tenantId: string;
  colaboradorId: string;
}): Promise<VinculoDoColaborador[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("colaborador_beneficio")
    .select(
      `id, modo_custeio, data_inicio, data_fim, observacao,
       valor_colaborador_override, override_motivo,
       desconto_titular_em, desconto_deps_em,
       beneficio:beneficios ( id, nome, operadora, tipo, exige_dps )`,
    )
    .eq("tenant_id", args.tenantId)
    .eq("colaborador_id", args.colaboradorId)
    .order("data_inicio", { ascending: false });
  if (error) {
    throw new Error(`Erro ao listar vínculos: ${error.message}`);
  }
  type Row = {
    id: string;
    modo_custeio: BeneficioModoCusteio;
    data_inicio: string;
    data_fim: string | null;
    observacao: string | null;
    valor_colaborador_override: number | string | null;
    override_motivo: string | null;
    desconto_titular_em: FolhaDescontoLado;
    desconto_deps_em: FolhaDescontoLado;
    beneficio: {
      id: string;
      nome: string;
      operadora: string;
      tipo: BeneficioTipo;
      exige_dps: boolean;
    } | null;
  };
  return (data as unknown as Row[] | null ?? []).map((r) => ({
    id: r.id,
    beneficio_id: r.beneficio?.id ?? "",
    beneficio_nome: r.beneficio?.nome ?? "—",
    beneficio_operadora: r.beneficio?.operadora ?? "—",
    beneficio_tipo: (r.beneficio?.tipo ?? "saude") as BeneficioTipo,
    exige_dps: r.beneficio?.exige_dps ?? false,
    modo_custeio: r.modo_custeio,
    data_inicio: r.data_inicio,
    data_fim: r.data_fim,
    observacao: r.observacao,
    valor_colaborador_override:
      r.valor_colaborador_override === null
        ? null
        : Number(r.valor_colaborador_override),
    override_motivo: r.override_motivo,
    desconto_titular_em: r.desconto_titular_em,
    desconto_deps_em: r.desconto_deps_em,
  }));
}

export interface DependenteComPlanos {
  id: string;
  nome: string;
  cpf: string;
  data_nascimento: string | null;
  parentesco: string | null;
  ativo: boolean;
  data_inicio: string;
  data_fim: string | null;
  planos_incluidos: Array<{
    link_id: string;
    vinculo_id: string;
    beneficio_id: string;
    beneficio_nome: string;
    beneficio_tipo: BeneficioTipo;
    data_inicio: string;
  }>;
}

/**
 * Lista dependentes de um colaborador com os planos em que estão incluídos
 * (vínculos ativos nos quais o dep tem link ativo).
 */
export async function listarDependentesDoColaborador(args: {
  tenantId: string;
  colaboradorId: string;
}): Promise<DependenteComPlanos[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("dependentes")
    .select(
      `id, nome, cpf, data_nascimento, parentesco, ativo, data_inicio, data_fim,
       inclusoes:colaborador_beneficio_dependente (
         id, data_inicio, data_fim,
         vinculo:colaborador_beneficio (
           id, data_fim,
           beneficio:beneficios ( id, nome, tipo )
         )
       )`,
    )
    .eq("tenant_id", args.tenantId)
    .eq("colaborador_id", args.colaboradorId)
    .order("created_at", { ascending: true });
  if (error) {
    throw new Error(`Erro ao listar dependentes: ${error.message}`);
  }
  type Inclusao = {
    id: string;
    data_inicio: string;
    data_fim: string | null;
    vinculo: {
      id: string;
      data_fim: string | null;
      beneficio: { id: string; nome: string; tipo: BeneficioTipo } | null;
    } | null;
  };
  type Row = {
    id: string;
    nome: string;
    cpf: string;
    data_nascimento: string | null;
    parentesco: string | null;
    ativo: boolean;
    data_inicio: string;
    data_fim: string | null;
    inclusoes: Inclusao[] | null;
  };
  return (data as unknown as Row[] | null ?? []).map((d) => ({
    id: d.id,
    nome: d.nome,
    cpf: d.cpf,
    data_nascimento: d.data_nascimento,
    parentesco: d.parentesco,
    ativo: d.ativo,
    data_inicio: d.data_inicio,
    data_fim: d.data_fim,
    planos_incluidos: (d.inclusoes ?? [])
      .filter((i) => i.data_fim === null && i.vinculo && i.vinculo.data_fim === null)
      .map((i) => ({
        link_id: i.id,
        vinculo_id: i.vinculo!.id,
        beneficio_id: i.vinculo!.beneficio?.id ?? "",
        beneficio_nome: i.vinculo!.beneficio?.nome ?? "—",
        beneficio_tipo: (i.vinculo!.beneficio?.tipo ?? "saude") as BeneficioTipo,
        data_inicio: i.data_inicio,
      })),
  }));
}

export interface ColaboradorBasico {
  id: string;
  nome: string;
  tipo_contratacao: string;
  funcao: string;
  data_admissao: string;
  data_nascimento: string | null;
  cpf: string | null;
}

export interface BeneficioCompleto {
  id: string;
  nome: string;
  operadora: string;
  tipo: BeneficioTipo;
  modelo_preco: "faixa_etaria" | "flat";
  percentual_empresa_titular: number;
  percentual_colaborador_dependentes: number;
  valor_flat: number | null;
  beneficio_base_id: string | null;
  codigo_externo: string | null;
  ativo: boolean;
  observacao: string | null;
  faixas: Array<{
    id: string;
    idade_min: number;
    idade_max: number | null;
    valor: number;
  }>;
}

/**
 * Lista todos os benefícios com faixas aninhadas, para a tab Catálogo.
 */
export async function listarBeneficiosCompletos(args: {
  tenantId: string;
}): Promise<BeneficioCompleto[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("beneficios")
    .select(
      `id, nome, operadora, tipo, modelo_preco,
       percentual_empresa_titular, percentual_colaborador_dependentes,
       valor_flat, beneficio_base_id, codigo_externo, ativo, observacao,
       faixas:beneficio_faixas_preco ( id, idade_min, idade_max, valor )`,
    )
    .eq("tenant_id", args.tenantId)
    .order("nome");
  if (error) {
    throw new Error(`Erro ao listar catálogo completo: ${error.message}`);
  }
  type Row = Omit<BeneficioCompleto, "faixas"> & {
    faixas: Array<{
      id: string;
      idade_min: number;
      idade_max: number | null;
      valor: number;
    }> | null;
  };
  return (data as unknown as Row[] | null ?? []).map((b) => ({
    ...b,
    faixas: (b.faixas ?? []).sort((a, c) => a.idade_min - c.idade_min),
  }));
}

export async function colaboradorPorId(args: {
  tenantId: string;
  colaboradorId: string;
}): Promise<ColaboradorBasico | null> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("colaboradores")
    .select("id, nome, tipo_contratacao, funcao, data_admissao, data_nascimento, cpf")
    .eq("tenant_id", args.tenantId)
    .eq("id", args.colaboradorId)
    .maybeSingle();
  if (error) {
    throw new Error(`Erro ao carregar colaborador: ${error.message}`);
  }
  return data as ColaboradorBasico | null;
}

/**
 * Resumo compacto pro card de benefícios em /perfil. Combina vínculos
 * ativos + dependentes incluídos + breakdown da competência numa única
 * estrutura. Retorna null quando o colaborador não tem vínculo ativo.
 */
export async function resumoBeneficiosDoColaborador(args: {
  tenantId: string;
  colaboradorId: string;
  ano: number;
  mes: number;
}) {
  const [vinculos, dependentes, breakdown] = await Promise.all([
    listarVinculosDoColaborador({
      tenantId: args.tenantId,
      colaboradorId: args.colaboradorId,
    }),
    listarDependentesDoColaborador({
      tenantId: args.tenantId,
      colaboradorId: args.colaboradorId,
    }),
    custoMensalDoColaborador({
      ano: args.ano,
      mes: args.mes,
      colaboradorId: args.colaboradorId,
    }),
  ]);

  const vinculosAtivos = vinculos.filter((v) => v.data_fim === null);
  if (vinculosAtivos.length === 0) return null;

  const depsPorVinculo = new Map<string, number>();
  for (const d of dependentes) {
    if (!d.ativo || d.data_fim !== null) continue;
    for (const inc of d.planos_incluidos) {
      depsPorVinculo.set(
        inc.vinculo_id,
        (depsPorVinculo.get(inc.vinculo_id) ?? 0) + 1,
      );
    }
  }

  const qtdeDependentesTotal = dependentes.filter(
    (d) => d.ativo && d.data_fim === null && d.planos_incluidos.length > 0,
  ).length;

  const valorEmpresaMes = breakdown.reduce((s, l) => {
    const v = Number(l.valor_empresa_titular);
    return s + (Number.isFinite(v) ? v : 0);
  }, 0);
  const valorDescontoFolhaMes = breakdown.reduce((s, l) => {
    const v = Number(l.valor_desconto_folha_total);
    return s + (Number.isFinite(v) ? v : 0);
  }, 0);

  return {
    vinculos: vinculosAtivos.map((v) => ({
      id: v.id,
      beneficio_id: v.beneficio_id,
      beneficio_nome: v.beneficio_nome,
      beneficio_operadora: v.beneficio_operadora,
      beneficio_tipo: v.beneficio_tipo,
      exige_dps: v.exige_dps,
      modo_custeio: v.modo_custeio,
      qtde_dependentes_no_plano: depsPorVinculo.get(v.id) ?? 0,
    })),
    qtde_dependentes_total: qtdeDependentesTotal,
    valor_empresa_mes: valorEmpresaMes,
    valor_desconto_folha_mes: valorDescontoFolhaMes,
    competencia_mes: args.mes,
    competencia_ano: args.ano,
  };
}

// ============================================================================
// Fase 3 — Fechamentos (listar, obter detalhe, checar avulsa paga)
// ============================================================================

/** Lista fechamentos de uma competência/ano para o tenant, com totais agregados. */
export async function listarFechamentos(args: {
  tenantId: string;
  ano: number;
}): Promise<FechamentoRow[]> {
  const supabase = createClient();

  const { data: cabecalhos, error } = await supabase
    .from("beneficio_fechamento_mensal")
    .select(
      "id, tenant_id, ano, mes, fechado_em, fechado_por, reaberto_em, reaberto_por, observacao",
    )
    .eq("tenant_id", args.tenantId)
    .eq("ano", args.ano)
    .order("mes", { ascending: false });

  if (error) {
    throw new Error(`Erro ao listar fechamentos: ${error.message}`);
  }

  const rows = (cabecalhos ?? []) as Array<{
    id: string;
    tenant_id: string;
    ano: number;
    mes: number;
    fechado_em: string;
    fechado_por: string;
    reaberto_em: string | null;
    reaberto_por: string | null;
    observacao: string | null;
  }>;
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);

  const [{ data: agregados }, { data: perfis }] = await Promise.all([
    supabase
      .from("beneficio_fechamento_linha")
      .select("fechamento_id, valor_empresa, valor_colaborador, valor_integral")
      .in("fechamento_id", ids),
    supabase
      .from("profiles")
      .select("id, nome")
      .in(
        "id",
        Array.from(
          new Set(
            rows
              .map((r) => r.fechado_por)
              .filter((v): v is string => Boolean(v)),
          ),
        ),
      ),
  ]);

  const porId = new Map<
    string,
    { total_empresa: number; total_colaborador: number; valor_integral: number; qtd_vinculos: number }
  >();
  for (const a of (agregados ?? []) as Array<{
    fechamento_id: string;
    valor_empresa: number;
    valor_colaborador: number;
    valor_integral: number;
  }>) {
    const prev = porId.get(a.fechamento_id) ?? {
      total_empresa: 0,
      total_colaborador: 0,
      valor_integral: 0,
      qtd_vinculos: 0,
    };
    prev.total_empresa += Number(a.valor_empresa);
    prev.total_colaborador += Number(a.valor_colaborador);
    prev.valor_integral += Number(a.valor_integral);
    prev.qtd_vinculos += 1;
    porId.set(a.fechamento_id, prev);
  }

  const nomePorPerfilId = new Map<string, string>(
    ((perfis ?? []) as Array<{ id: string; nome: string | null }>).map((p) => [
      p.id,
      p.nome ?? "",
    ]),
  );

  return rows.map((r) => {
    const agg = porId.get(r.id) ?? {
      total_empresa: 0,
      total_colaborador: 0,
      valor_integral: 0,
      qtd_vinculos: 0,
    };
    return {
      ...r,
      fechado_por_nome: nomePorPerfilId.get(r.fechado_por) ?? null,
      total_empresa: agg.total_empresa,
      total_colaborador: agg.total_colaborador,
      valor_integral: agg.valor_integral,
      qtd_vinculos: agg.qtd_vinculos,
    };
  });
}

/** Lista os anos distintos com fechamento (vigente ou reaberto) no tenant. */
export async function listarAnosComFechamento(args: {
  tenantId: string;
}): Promise<number[]> {
  const supabase = createClient();
  const { data } = await supabase
    .from("beneficio_fechamento_mensal")
    .select("ano")
    .eq("tenant_id", args.tenantId);
  const anos = new Set<number>();
  (data ?? []).forEach((r: { ano: number }) => anos.add(r.ano));
  return Array.from(anos).sort((a, b) => b - a);
}

/** Detalhe de um fechamento específico: cabeçalho + agregados por operadora + linhas. */
export async function obterFechamento(args: {
  fechamentoId: string;
}): Promise<FechamentoDetalhe | null> {
  const supabase = createClient();

  const { data: cabRaw } = await supabase
    .from("beneficio_fechamento_mensal")
    .select(
      "id, tenant_id, ano, mes, fechado_em, fechado_por, reaberto_em, reaberto_por, observacao",
    )
    .eq("id", args.fechamentoId)
    .single();

  if (!cabRaw) return null;

  const cab = cabRaw as {
    id: string;
    tenant_id: string;
    ano: number;
    mes: number;
    fechado_em: string;
    fechado_por: string;
    reaberto_em: string | null;
    reaberto_por: string | null;
    observacao: string | null;
  };

  const [{ data: linhasData }, { data: avulsasData }, { data: perfil }] = await Promise.all([
    supabase
      .from("beneficio_fechamento_linha")
      .select(
        "id, tenant_id, fechamento_id, colaborador_beneficio_id, colaborador_id, beneficio_id, beneficio_nome, beneficio_operadora, beneficio_tipo, modo_custeio, valor_titular, valor_dependentes_total, valor_integral, valor_empresa, valor_colaborador, qtd_dependentes_na_competencia, created_at",
      )
      .eq("fechamento_id", args.fechamentoId),
    supabase
      .from("contas_avulsas")
      .select("id, codigo, descricao, data_prevista_pagamento, pago_em, fornecedor_id")
      .eq("beneficio_fechamento_id", args.fechamentoId),
    supabase.from("profiles").select("nome").eq("id", cab.fechado_por).maybeSingle(),
  ]);

  const linhasCru = (linhasData ?? []) as BeneficioFechamentoLinha[];

  // Enriquece com nome + tipo_contratacao do vínculo ativo do colaborador
  const colaboradorIds = Array.from(new Set(linhasCru.map((l) => l.colaborador_id)));
  const [{ data: colaboradoresData }, { data: vinculosData }] = await Promise.all([
    colaboradorIds.length
      ? supabase.from("colaboradores").select("id, nome").in("id", colaboradorIds)
      : Promise.resolve({ data: [] as Array<{ id: string; nome: string }> }),
    colaboradorIds.length
      ? supabase
          .from("colaborador_vinculos")
          .select("colaborador_id, tipo_contratacao, data_fim")
          .in("colaborador_id", colaboradorIds)
          .is("data_fim", null)
      : Promise.resolve({
          data: [] as Array<{
            colaborador_id: string;
            tipo_contratacao: TipoContratacao;
            data_fim: string | null;
          }>,
        }),
  ]);

  const nomePorColaborador = new Map<string, string>();
  for (const c of (colaboradoresData ?? []) as Array<{ id: string; nome: string }>) {
    nomePorColaborador.set(c.id, c.nome);
  }
  const tipoPorColaborador = new Map<string, TipoContratacao>();
  for (const v of (vinculosData ?? []) as Array<{
    colaborador_id: string;
    tipo_contratacao: TipoContratacao;
  }>) {
    // Se houver mais de um vínculo ativo (raro, só a sanity), fica o primeiro
    if (!tipoPorColaborador.has(v.colaborador_id)) {
      tipoPorColaborador.set(v.colaborador_id, v.tipo_contratacao);
    }
  }

  const linhas: BeneficioFechamentoLinhaUI[] = linhasCru.map((l) => ({
    ...l,
    colaborador_nome: nomePorColaborador.get(l.colaborador_id) ?? "—",
    tipo_contratacao: tipoPorColaborador.get(l.colaborador_id) ?? null,
  }));
  const avulsas = (avulsasData ?? []) as Array<{
    id: string;
    codigo: string | null;
    descricao: string;
    data_prevista_pagamento: string | null;
    pago_em: string | null;
    fornecedor_id: string | null;
  }>;

  const porOperadoraMap = new Map<
    string,
    {
      operadora: string;
      qtd_vinculos: number;
      valor_integral: number;
      valor_empresa: number;
      valor_colaborador: number;
    }
  >();
  let totEmp = 0;
  let totCol = 0;
  let totInt = 0;
  for (const l of linhas) {
    totEmp += Number(l.valor_empresa);
    totCol += Number(l.valor_colaborador);
    totInt += Number(l.valor_integral);
    const prev = porOperadoraMap.get(l.beneficio_operadora);
    if (prev) {
      prev.qtd_vinculos += 1;
      prev.valor_integral += Number(l.valor_integral);
      prev.valor_empresa += Number(l.valor_empresa);
      prev.valor_colaborador += Number(l.valor_colaborador);
    } else {
      porOperadoraMap.set(l.beneficio_operadora, {
        operadora: l.beneficio_operadora,
        qtd_vinculos: 1,
        valor_integral: Number(l.valor_integral),
        valor_empresa: Number(l.valor_empresa),
        valor_colaborador: Number(l.valor_colaborador),
      });
    }
  }

  // Associa avulsa à operadora pela descrição (formato: "Beneficios <operadora> - competencia MM/AAAA")
  function operadoraDaAvulsa(descricao: string): string | null {
    const m = descricao.match(/^Beneficios (.+?) - competencia/);
    return m?.[1] ?? null;
  }
  const avulsaPorOperadora = new Map<string, typeof avulsas[number]>();
  for (const a of avulsas) {
    const op = operadoraDaAvulsa(a.descricao);
    if (op) avulsaPorOperadora.set(op, a);
  }

  const por_operadora = Array.from(porOperadoraMap.values()).map((v) => {
    const a = avulsaPorOperadora.get(v.operadora);
    return {
      ...v,
      avulsa_id: a?.id ?? null,
      avulsa_codigo: a?.codigo ?? null,
      avulsa_vencimento: a?.data_prevista_pagamento ?? null,
      avulsa_pago_em: a?.pago_em ?? null,
    };
  });

  const cabecalho: FechamentoRow = {
    ...cab,
    fechado_por_nome: (perfil as { nome: string | null } | null)?.nome ?? null,
    total_empresa: totEmp,
    total_colaborador: totCol,
    valor_integral: totInt,
    qtd_vinculos: linhas.length,
  };

  return { cabecalho, por_operadora, linhas };
}

/** Checa se qualquer avulsa associada ao fechamento já foi paga. */
export async function temAvulsaPaga(args: {
  fechamentoId: string;
}): Promise<boolean> {
  const supabase = createClient();
  const { data } = await supabase
    .from("contas_avulsas")
    .select("id")
    .eq("beneficio_fechamento_id", args.fechamentoId)
    .not("pago_em", "is", null)
    .limit(1);
  return (data?.length ?? 0) > 0;
}

/**
 * Lista os benefícios do catálogo do tenant que o colaborador ainda não tem
 * como titular com vínculo ativo (data_fim IS NULL). Usada no passo 1 do
 * wizard de solicitação de benefício no perfil do colaborador.
 *
 * SQL equivalente:
 *   SELECT id, nome, operadora, tipo FROM beneficios
 *   WHERE tenant_id = $tenantId AND ativo = true
 *     AND id NOT IN (
 *       SELECT beneficio_id FROM colaborador_beneficio
 *       WHERE colaborador_id = $colaboradorId AND data_fim IS NULL
 *     )
 *   ORDER BY tipo, operadora, nome
 *
 * Implementado em dois passos para contornar a limitação do PostgREST
 * com subconsultas NOT IN: (1) busca os beneficio_ids já vinculados, (2)
 * filtra o catálogo com .not('id', 'in', ...).
 */
export async function listarBeneficiosDisponiveisParaSolicitacao(args: {
  tenantId: string;
  colaboradorId: string;
}): Promise<Array<{ id: string; nome: string; operadora: string; tipo: BeneficioTipo; exige_dps: boolean }>> {
  const supabase = createClient();

  // Passo 1: ids dos planos em que o colaborador já é titular ativo
  const { data: vinculosAtivos, error: errVinculos } = await supabase
    .from("colaborador_beneficio")
    .select("beneficio_id")
    .eq("colaborador_id", args.colaboradorId)
    .is("data_fim", null);

  if (errVinculos) {
    throw new Error(`Erro ao checar vínculos ativos: ${errVinculos.message}`);
  }

  const idsJaVinculados = (
    (vinculosAtivos ?? []) as Array<{ beneficio_id: string }>
  ).map((v) => v.beneficio_id);

  // Passo 2: catálogo ativo, excluindo os já vinculados
  let query = supabase
    .from("beneficios")
    .select("id, nome, operadora, tipo, exige_dps")
    .eq("tenant_id", args.tenantId)
    .eq("ativo", true)
    .order("tipo")
    .order("operadora")
    .order("nome");

  if (idsJaVinculados.length > 0) {
    query = query.not("id", "in", `(${idsJaVinculados.join(",")})`);
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(`Erro ao listar benefícios disponíveis: ${error.message}`);
  }

  return (data ?? []) as Array<{ id: string; nome: string; operadora: string; tipo: BeneficioTipo; exige_dps: boolean }>;
}

/** Retorna o fechamento VIGENTE (reaberto_em is null) de uma competência, se houver. */
export async function obterFechamentoVigenteDaCompetencia(args: {
  tenantId: string;
  ano: number;
  mes: number;
}): Promise<FechamentoRow | null> {
  const supabase = createClient();
  const { data: cab } = await supabase
    .from("beneficio_fechamento_mensal")
    .select(
      "id, tenant_id, ano, mes, fechado_em, fechado_por, reaberto_em, reaberto_por, observacao",
    )
    .eq("tenant_id", args.tenantId)
    .eq("ano", args.ano)
    .eq("mes", args.mes)
    .is("reaberto_em", null)
    .maybeSingle();

  if (!cab) return null;

  const [{ data: agregados }, { data: perfil }] = await Promise.all([
    supabase
      .from("beneficio_fechamento_linha")
      .select("valor_empresa, valor_colaborador, valor_integral")
      .eq("fechamento_id", cab.id),
    supabase.from("profiles").select("nome").eq("id", cab.fechado_por).maybeSingle(),
  ]);

  const agg = ((agregados ?? []) as Array<{
    valor_empresa: number;
    valor_colaborador: number;
    valor_integral: number;
  }>).reduce(
    (acc, cur) => ({
      total_empresa: acc.total_empresa + Number(cur.valor_empresa),
      total_colaborador: acc.total_colaborador + Number(cur.valor_colaborador),
      valor_integral: acc.valor_integral + Number(cur.valor_integral),
      qtd_vinculos: acc.qtd_vinculos + 1,
    }),
    { total_empresa: 0, total_colaborador: 0, valor_integral: 0, qtd_vinculos: 0 },
  );

  return {
    ...(cab as FechamentoRow),
    fechado_por_nome: (perfil as { nome: string | null } | null)?.nome ?? null,
    ...agg,
  };
}

// ---------- Retroativos (spec 2026-12-13) ----------

type RetroativoRaw = {
  id: string;
  tenant_id: string;
  colaborador_id: string;
  colaborador_beneficio_id: string;
  competencia_origem_ano: number;
  competencia_origem_mes: number;
  competencia_cobranca_ano: number;
  competencia_cobranca_mes: number;
  valor: number;
  motivo: string;
  cobrado_em_folha_id: string | null;
  created_at: string;
  created_by: string | null;
  updated_at: string | null;
  updated_by: string | null;
  colaboradores: { nome: string; tipo_contratacao: TipoContratacao } | null;
  colaborador_beneficio: {
    desconto_titular_em: "pj" | "clt";
    desconto_deps_em: "pj" | "clt";
    beneficios: { nome: string; operadora: string } | null;
  } | null;
};

async function montarRowsRetroativos(
  raws: RetroativoRaw[],
): Promise<BeneficioRetroativoRow[]> {
  if (raws.length === 0) return [];
  const supabase = createClient();
  const creatorIds = Array.from(
    new Set(raws.map((r) => r.created_by).filter((id): id is string => !!id)),
  );
  const nomes = new Map<string, string>();
  if (creatorIds.length > 0) {
    const { data: perfis } = await supabase
      .from("profiles")
      .select("id, nome")
      .in("id", creatorIds);
    (perfis ?? []).forEach((p: { id: string; nome: string | null }) => {
      if (p.nome) nomes.set(p.id, p.nome);
    });
  }
  return raws.map((r) => {
    const titEm = r.colaborador_beneficio?.desconto_titular_em;
    const depsEm = r.colaborador_beneficio?.desconto_deps_em;
    const informativo = titEm === "clt" && depsEm === "clt";
    const status = informativo
      ? ("informativo" as const)
      : r.cobrado_em_folha_id
        ? ("cobrado" as const)
        : ("pendente" as const);
    return {
      id: r.id,
      tenant_id: r.tenant_id,
      colaborador_id: r.colaborador_id,
      colaborador_beneficio_id: r.colaborador_beneficio_id,
      competencia_origem_ano: r.competencia_origem_ano,
      competencia_origem_mes: r.competencia_origem_mes,
      competencia_cobranca_ano: r.competencia_cobranca_ano,
      competencia_cobranca_mes: r.competencia_cobranca_mes,
      valor: Number(r.valor),
      motivo: r.motivo,
      cobrado_em_folha_id: r.cobrado_em_folha_id,
      created_at: r.created_at,
      created_by: r.created_by,
      updated_at: r.updated_at,
      updated_by: r.updated_by,
      colaborador_nome: r.colaboradores?.nome ?? "",
      tipo_contratacao: r.colaboradores?.tipo_contratacao ?? "pj",
      beneficio_nome: r.colaborador_beneficio?.beneficios?.nome ?? "",
      operadora: r.colaborador_beneficio?.beneficios?.operadora ?? "",
      status,
      informativo,
      created_by_nome: r.created_by ? nomes.get(r.created_by) ?? null : null,
    };
  });
}

/**
 * Lista retroativos de um tenant, com filtros opcionais por ano da cobrança,
 * colaborador e status (pendente/cobrado). Filtro por operadora pode entrar
 * no futuro quando a UI expor — hoje seria dead code.
 */
export async function listarRetroativos(args: {
  tenantId: string;
  ano?: number;
  colaboradorId?: string;
  status?: "pendente" | "cobrado" | "informativo";
}): Promise<BeneficioRetroativoRow[]> {
  const supabase = createClient();
  let query = supabase
    .from("beneficio_retroativos")
    .select(
      `id, tenant_id, colaborador_id, colaborador_beneficio_id,
       competencia_origem_ano, competencia_origem_mes,
       competencia_cobranca_ano, competencia_cobranca_mes,
       valor, motivo, cobrado_em_folha_id,
       created_at, created_by, updated_at, updated_by,
       colaboradores!inner(nome, tipo_contratacao),
       colaborador_beneficio!inner(
         desconto_titular_em, desconto_deps_em,
         beneficios!inner(nome, operadora)
       )`,
    )
    .eq("tenant_id", args.tenantId)
    .order("competencia_cobranca_ano", { ascending: false })
    .order("competencia_cobranca_mes", { ascending: false })
    .order("created_at", { ascending: false });

  if (args.ano !== undefined) {
    query = query.eq("competencia_cobranca_ano", args.ano);
  }
  if (args.colaboradorId) {
    query = query.eq("colaborador_id", args.colaboradorId);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Erro ao listar retroativos: ${error.message}`);
  }
  const raws = (data ?? []) as unknown as RetroativoRaw[];
  const rows = await montarRowsRetroativos(raws);
  // Filtro por status é em memória porque "informativo" depende de JOIN
  // nos eixos do vínculo — mais simples que fazer na query.
  if (args.status) {
    return rows.filter((r) => r.status === args.status);
  }
  return rows;
}

/** Lista retros de 1 colaborador específico (histórico na página do colab). */
export async function listarRetroativosDoColaborador(args: {
  tenantId: string;
  colaboradorId: string;
}): Promise<BeneficioRetroativoRow[]> {
  return listarRetroativos({
    tenantId: args.tenantId,
    colaboradorId: args.colaboradorId,
  });
}

/** Conta retros pendentes de cobrança numa competência específica. */
export async function contarRetroativosPendentes(args: {
  tenantId: string;
  ano: number;
  mes: number;
}): Promise<number> {
  const supabase = createClient();
  const { count, error } = await supabase
    .from("beneficio_retroativos")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", args.tenantId)
    .eq("competencia_cobranca_ano", args.ano)
    .eq("competencia_cobranca_mes", args.mes)
    .is("cobrado_em_folha_id", null);
  if (error) {
    throw new Error(`Erro ao contar retros: ${error.message}`);
  }
  return count ?? 0;
}

/**
 * Lista competências com linha PJ editável (rascunho ou pendente_correcao)
 * de um colaborador — alimenta o select de "competência de cobrança" no
 * modal de lançamento. Vazio ⇒ UI orienta a abrir folha primeiro.
 */
export async function listarCompetenciasComLinhaPjEditavel(args: {
  tenantId: string;
  colaboradorId: string;
}): Promise<Array<{ ano: number; mes: number }>> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("folhas_pagamento")
    .select("competencia_ano, competencia_mes")
    .eq("tenant_id", args.tenantId)
    .eq("colaborador_id", args.colaboradorId)
    .eq("tipo", "salario")
    .eq("origem", "california")
    .in("status", ["rascunho", "pendente_correcao"])
    .order("competencia_ano", { ascending: true })
    .order("competencia_mes", { ascending: true });
  if (error) {
    throw new Error(`Erro ao listar competências editáveis: ${error.message}`);
  }
  const vistos = new Set<string>();
  const result: Array<{ ano: number; mes: number }> = [];
  (data ?? []).forEach((l: { competencia_ano: number; competencia_mes: number }) => {
    const key = `${l.competencia_ano}-${l.competencia_mes}`;
    if (!vistos.has(key)) {
      vistos.add(key);
      result.push({ ano: l.competencia_ano, mes: l.competencia_mes });
    }
  });
  return result;
}

export interface BreakdownRetroItem {
  retroativo_id: string;
  beneficio_nome: string;
  operadora: string;
  competencia_origem_ano: number;
  competencia_origem_mes: number;
  valor: number;
}

export interface BreakdownDescontoBeneficios {
  mensalidade: number;
  retros: BreakdownRetroItem[];
  total: number;
}

/**
 * Separa o `desconto_beneficios` de uma linha PJ entre mensalidade e retros
 * já cobrados nessa linha. Deriva mensalidade como `total - Σretros` — evita
 * chamar fn_beneficios_custo_mensal, que é pesada e seria chamada toda vez
 * que o drawer abre.
 */
export async function obterBreakdownDescontoBeneficios(args: {
  folhaPagamentoId: string;
}): Promise<BreakdownDescontoBeneficios> {
  const supabase = createClient();
  const { data: folha, error: errFolha } = await supabase
    .from("folhas_pagamento")
    .select("desconto_beneficios")
    .eq("id", args.folhaPagamentoId)
    .single();
  if (errFolha || !folha) {
    throw new Error(`Folha não encontrada: ${errFolha?.message ?? ""}`);
  }
  const total = Number(folha.desconto_beneficios);

  const { data: retros, error: errRetros } = await supabase
    .from("beneficio_retroativos")
    .select(
      `id, competencia_origem_ano, competencia_origem_mes, valor,
       colaborador_beneficio!inner(beneficios!inner(nome, operadora))`,
    )
    .eq("cobrado_em_folha_id", args.folhaPagamentoId);
  if (errRetros) {
    throw new Error(`Erro ao listar retros da folha: ${errRetros.message}`);
  }
  const items: BreakdownRetroItem[] = (
    (retros ?? []) as unknown as Array<{
      id: string;
      competencia_origem_ano: number;
      competencia_origem_mes: number;
      valor: number;
      colaborador_beneficio: {
        beneficios: { nome: string; operadora: string } | null;
      } | null;
    }>
  ).map((r) => ({
    retroativo_id: r.id,
    beneficio_nome: r.colaborador_beneficio?.beneficios?.nome ?? "",
    operadora: r.colaborador_beneficio?.beneficios?.operadora ?? "",
    competencia_origem_ano: r.competencia_origem_ano,
    competencia_origem_mes: r.competencia_origem_mes,
    valor: Number(r.valor),
  }));
  const somaRetros = items.reduce((acc, r) => acc + r.valor, 0);
  const mensalidade = Math.max(0, total - somaRetros);
  return {
    mensalidade,
    retros: items,
    total,
  };
}
