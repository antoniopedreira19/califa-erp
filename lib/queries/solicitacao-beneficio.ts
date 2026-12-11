import { createClient } from "@/lib/supabase/server";
import type {
  SolicitacaoBeneficioStatus,
  SolicitacaoBeneficioLista,
  SolicitacaoBeneficioCompleta,
  SolicitacaoBeneficioTipo,
  BeneficioTipo,
  BeneficioModoCusteio,
  DpsPessoa,
  DpsRespostas,
  DpsDetalhes,
} from "@/lib/types";

// ---------------------------------------------------------------------------
// Helpers de cast internos
// ---------------------------------------------------------------------------

type SolicitacaoRow = {
  id: string;
  colaborador_id: string;
  tipo: SolicitacaoBeneficioTipo;
  colaborador_beneficio_id: string | null;
  status: SolicitacaoBeneficioStatus;
  motivo_recusa: string | null;
  created_at: string;
  resolvido_em: string | null;
  colaborador: { nome: string } | null;
  beneficio: { nome: string; tipo: BeneficioTipo } | null;
};

// ---------------------------------------------------------------------------
// Queries públicas
// ---------------------------------------------------------------------------

/**
 * Lista solicitações de um colaborador específico, ordenadas da mais recente
 * para a mais antiga. Quando `apenasRecentes=true`, filtra pelos últimos 30 dias
 * (útil para a seção "Solicitações em análise" do CardBeneficios no perfil).
 *
 * Conta de dependentes via subquery `count` — nunca embed pesado.
 */
export async function listarSolicitacoesDoColaborador(
  tenantId: string,
  colaboradorId: string,
  opts?: { apenasRecentes?: boolean },
): Promise<SolicitacaoBeneficioLista[]> {
  const supabase = createClient();

  // Subquery de contagem de dependentes via RPC não está disponível na
  // PostgREST select string; fazemos em dois passos em paralelo.
  let query = supabase
    .from("solicitacao_beneficio")
    .select(
      `id, colaborador_id, tipo, colaborador_beneficio_id, status, motivo_recusa, created_at, resolvido_em,
       colaborador:colaboradores ( nome ),
       beneficio:beneficios ( nome, tipo )`,
    )
    .eq("tenant_id", tenantId)
    .eq("colaborador_id", colaboradorId)
    .order("created_at", { ascending: false });

  if (opts?.apenasRecentes) {
    const limite = new Date();
    limite.setDate(limite.getDate() - 30);
    const limiteIso = limite.toISOString();
    // Cobre dois casos: solicitação criada nos últimos 30 dias OU
    // resolvida nos últimos 30 dias (evita perder solicitação antiga resolvida recentemente).
    query = query.or(`created_at.gte.${limiteIso},resolvido_em.gte.${limiteIso}`);
  }

  const { data: solicitacoes, error } = await query;

  if (error) {
    throw new Error(`Erro ao listar solicitações do colaborador: ${error.message}`);
  }

  const rows = (solicitacoes ?? []) as unknown as SolicitacaoRow[];
  if (rows.length === 0) return [];

  // Contagem de dependentes em query separada (nunca embed pesado)
  const ids = rows.map((r) => r.id);
  const { data: contagensReais, error: errCount } = await supabase
    .from("solicitacao_beneficio_dependente")
    .select("solicitacao_id")
    .in("solicitacao_id", ids);

  if (errCount) {
    throw new Error(`Erro ao contar dependentes: ${errCount.message}`);
  }

  const contagemPorId = new Map<string, number>();
  for (const c of (contagensReais ?? []) as Array<{ solicitacao_id: string }>) {
    contagemPorId.set(c.solicitacao_id, (contagemPorId.get(c.solicitacao_id) ?? 0) + 1);
  }

  return rows.map((r) => ({
    id: r.id,
    colaborador_id: r.colaborador_id,
    colaborador_nome: r.colaborador?.nome ?? "—",
    beneficio_nome: r.beneficio?.nome ?? "—",
    beneficio_tipo: (r.beneficio?.tipo ?? "saude") as BeneficioTipo,
    tipo: r.tipo,
    colaborador_beneficio_id: r.colaborador_beneficio_id,
    status: r.status,
    motivo_recusa: r.motivo_recusa,
    qtde_dependentes: contagemPorId.get(r.id) ?? 0,
    created_at: r.created_at,
    resolvido_em: r.resolvido_em,
  }));
}

/**
 * Lista todas as solicitações do tenant, com filtro opcional por status.
 * Usada pela tab "Solicitações" em /rh/beneficios.
 */
export async function listarSolicitacoesDoTenant(
  tenantId: string,
  opts?: { status?: SolicitacaoBeneficioStatus[] },
): Promise<SolicitacaoBeneficioLista[]> {
  const supabase = createClient();

  let query = supabase
    .from("solicitacao_beneficio")
    .select(
      `id, colaborador_id, tipo, colaborador_beneficio_id, status, motivo_recusa, created_at, resolvido_em,
       colaborador:colaboradores ( nome ),
       beneficio:beneficios ( nome, tipo )`,
    )
    .eq("tenant_id", tenantId)
    .order("created_at", { ascending: false });

  if (opts?.status && opts.status.length > 0) {
    query = query.in("status", opts.status);
  }

  const { data: solicitacoes, error } = await query;

  if (error) {
    throw new Error(`Erro ao listar solicitações do tenant: ${error.message}`);
  }

  const rows = (solicitacoes ?? []) as unknown as SolicitacaoRow[];
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const { data: contagensReais, error: errCount } = await supabase
    .from("solicitacao_beneficio_dependente")
    .select("solicitacao_id")
    .in("solicitacao_id", ids);

  if (errCount) {
    throw new Error(`Erro ao contar dependentes: ${errCount.message}`);
  }

  const contagemPorId = new Map<string, number>();
  for (const c of (contagensReais ?? []) as Array<{ solicitacao_id: string }>) {
    contagemPorId.set(c.solicitacao_id, (contagemPorId.get(c.solicitacao_id) ?? 0) + 1);
  }

  return rows.map((r) => ({
    id: r.id,
    colaborador_id: r.colaborador_id,
    colaborador_nome: r.colaborador?.nome ?? "—",
    beneficio_nome: r.beneficio?.nome ?? "—",
    beneficio_tipo: (r.beneficio?.tipo ?? "saude") as BeneficioTipo,
    tipo: r.tipo,
    colaborador_beneficio_id: r.colaborador_beneficio_id,
    status: r.status,
    motivo_recusa: r.motivo_recusa,
    qtde_dependentes: contagemPorId.get(r.id) ?? 0,
    created_at: r.created_at,
    resolvido_em: r.resolvido_em,
  }));
}

/**
 * Conta solicitações com status='pendente' no tenant.
 * Usada para o badge de pendentes na tab do /rh/beneficios.
 * Usa `head: true` + `count: 'exact'` — sem trazer linhas.
 */
export async function contarPendentes(tenantId: string): Promise<number> {
  const supabase = createClient();
  const { count, error } = await supabase
    .from("solicitacao_beneficio")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantId)
    .eq("status", "pendente");

  if (error) {
    throw new Error(`Erro ao contar solicitações pendentes: ${error.message}`);
  }
  return count ?? 0;
}

/**
 * Carrega o detalhe completo de uma solicitação: cabeçalho + dados do
 * colaborador, do benefício, de quem resolveu e lista normalizada de
 * dependentes (existentes via embed em `dependentes`, novos via payload).
 *
 * Retorna null quando o id não existe ou o tenant_id não bate (RLS cobre,
 * mas o guard explícito evita surpresas em server actions).
 */
export async function carregarSolicitacaoCompleta(
  id: string,
  tenantId: string,
): Promise<SolicitacaoBeneficioCompleta | null> {
  const supabase = createClient();

  // Rodamos header e dependentes em paralelo (não precisamos do header pra buscar deps).
  // A query de DPS é condicional a `beneficio.exige_dps`, por isso vem em seguida
  // após termos o header — cadeia sequencial inevitável aqui.
  const [{ data: sol, error: errSol }, { data: deps, error: errDeps }] =
    await Promise.all([
      supabase
        .from("solicitacao_beneficio")
        .select(
          `id, tenant_id, colaborador_id, beneficio_id, tipo, colaborador_beneficio_id,
           status, motivo_recusa, modo_custeio_aprovado, data_inicio_aprovado,
           observacao_colaborador, observacao_rh,
           created_by, resolvido_por, resolvido_em, created_at, updated_at,
           colaborador:colaboradores ( nome ),
           beneficio:beneficios ( nome, tipo, exige_dps ),
           resolvido_por_perfil:profiles!resolvido_por ( nome )`,
        )
        .eq("id", id)
        .eq("tenant_id", tenantId)
        .maybeSingle(),
      supabase
        .from("solicitacao_beneficio_dependente")
        .select(
          `id, solicitacao_id, dependente_id, nome, cpf, data_nascimento, parentesco, observacao, created_at,
           dependente:dependentes ( nome, cpf, data_nascimento, parentesco )`,
        )
        .eq("solicitacao_id", id),
    ]);

  if (errSol) {
    throw new Error(`Erro ao carregar solicitação: ${errSol.message}`);
  }
  if (errDeps) {
    throw new Error(`Erro ao carregar dependentes da solicitação: ${errDeps.message}`);
  }
  if (!sol) return null;

  type SolRaw = {
    id: string;
    tenant_id: string;
    colaborador_id: string;
    beneficio_id: string;
    tipo: SolicitacaoBeneficioTipo;
    colaborador_beneficio_id: string | null;
    status: SolicitacaoBeneficioStatus;
    motivo_recusa: string | null;
    modo_custeio_aprovado: BeneficioModoCusteio | null;
    data_inicio_aprovado: string | null;
    observacao_colaborador: string | null;
    observacao_rh: string | null;
    created_by: string;
    resolvido_por: string | null;
    resolvido_em: string | null;
    created_at: string;
    updated_at: string;
    colaborador: { nome: string } | null;
    beneficio: { nome: string; tipo: BeneficioTipo; exige_dps: boolean } | null;
    resolvido_por_perfil: { nome: string } | null;
  };

  type DepRaw = {
    id: string;
    solicitacao_id: string;
    dependente_id: string | null;
    nome: string | null;
    cpf: string | null;
    data_nascimento: string | null;
    parentesco: string | null;
    observacao: string | null;
    created_at: string;
    dependente: {
      nome: string;
      cpf: string;
      data_nascimento: string | null;
      parentesco: string | null;
    } | null;
  };

  const s = sol as unknown as SolRaw;
  const depsRaw = (deps ?? []) as unknown as DepRaw[];

  // Normaliza dependentes: lê do `dependentes` embed quando existente, do payload quando novo
  const dependentesNormalizados = depsRaw.map((d) => {
    if (d.dependente_id !== null && d.dependente !== null) {
      // Caminho A: dependente existente — lê do embed
      return {
        nome: d.dependente.nome,
        cpf: d.dependente.cpf,
        data_nascimento: d.dependente.data_nascimento ?? "",
        parentesco: d.dependente.parentesco ?? "",
        origem: "existente" as const,
      };
    }
    // Caminho B: dependente novo — lê do payload congelado na solicitação
    return {
      nome: d.nome ?? "",
      cpf: d.cpf ?? "",
      data_nascimento: d.data_nascimento ?? "",
      parentesco: d.parentesco ?? "",
      origem: "novo" as const,
    };
  });

  // ---- DPS: só busca quando o benefício exige ----
  const exigeDps = s.beneficio?.exige_dps ?? false;

  let dps: DpsPessoa[] | null = null;

  if (exigeDps) {
    type DpsRaw = {
      pessoa_tipo: "titular" | "dependente";
      sbd_id: string | null;
      altura_cm: number;
      // Supabase JS devolve numeric(5,2) como string em runtime — widened para coerce no mapping.
      peso_kg: number | string;
      imc: number | string;
      respondeu_tudo_nao: boolean;
      respostas: DpsRespostas;
      detalhes: DpsDetalhes;
      veracidade_aceita: boolean;
      // timestamptz sem NOT NULL: pode ser null em linhas com escrita direta no banco.
      declarada_em: string | null;
      created_at: string;
    };

    const { data: dpsData, error: errDps } = await supabase
      .from("solicitacao_beneficio_dps_pessoa")
      .select(
        "pessoa_tipo, sbd_id, altura_cm, peso_kg, imc, respondeu_tudo_nao, respostas, detalhes, veracidade_aceita, declarada_em, created_at",
      )
      .eq("solicitacao_id", id);

    if (errDps) {
      throw new Error(`Erro ao carregar DPS da solicitação: ${errDps.message}`);
    }

    // Mapa de sbd_id → nome do dependente, construído a partir do que já veio em `depsRaw`
    const nomeDepPorSbdId = new Map<string, string>();
    for (const d of depsRaw) {
      const nome =
        d.dependente_id !== null && d.dependente !== null
          ? d.dependente.nome   // dependente existente
          : (d.nome ?? "");     // dependente novo
      nomeDepPorSbdId.set(d.id, nome);
    }

    const titularNome = s.colaborador?.nome ?? "—";

    dps = ((dpsData ?? []) as unknown as DpsRaw[]).map((row) => {
      const pessoaNome =
        row.pessoa_tipo === "titular"
          ? titularNome
          : (row.sbd_id ? (nomeDepPorSbdId.get(row.sbd_id) ?? "—") : "—");

      return {
        pessoa_tipo: row.pessoa_tipo,
        pessoa_nome: pessoaNome,
        altura_cm: row.altura_cm,
        // Supabase JS devolve numeric(5,2) como string — coerce para number aqui.
        peso_kg: typeof row.peso_kg === "string" ? parseFloat(row.peso_kg) : row.peso_kg,
        imc: typeof row.imc === "string" ? parseFloat(row.imc) : row.imc,
        respondeu_tudo_nao: row.respondeu_tudo_nao,
        respostas: row.respostas ?? {},
        detalhes: row.detalhes ?? {},
        veracidade_aceita: row.veracidade_aceita,
        declarada_em: row.declarada_em,
      } satisfies DpsPessoa;
    });
  }

  return {
    id: s.id,
    tenant_id: s.tenant_id,
    colaborador_id: s.colaborador_id,
    beneficio_id: s.beneficio_id,
    tipo: s.tipo,
    colaborador_beneficio_id: s.colaborador_beneficio_id,
    status: s.status,
    motivo_recusa: s.motivo_recusa,
    modo_custeio_aprovado: s.modo_custeio_aprovado,
    data_inicio_aprovado: s.data_inicio_aprovado,
    observacao_colaborador: s.observacao_colaborador,
    observacao_rh: s.observacao_rh,
    created_by: s.created_by,
    resolvido_por: s.resolvido_por,
    resolvido_em: s.resolvido_em,
    created_at: s.created_at,
    updated_at: s.updated_at,
    colaborador_nome: s.colaborador?.nome ?? "—",
    beneficio_nome: s.beneficio?.nome ?? "—",
    beneficio_tipo: (s.beneficio?.tipo ?? "saude") as BeneficioTipo,
    resolvido_por_nome: s.resolvido_por_perfil?.nome ?? null,
    dependentes: dependentesNormalizados,
    dps,
  };
}
