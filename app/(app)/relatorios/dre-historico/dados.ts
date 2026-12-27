/**
 * As somas da DRE do histórico num ano de competência (decisão 211, A4): a
 * função `historico_dre` soma os movimentos das cargas ativas por Tipo e pela
 * chave de empréstimo da coluna Jobs; a regra de cada linha fica em
 * `lib/historico-financeiro/dre.ts`. Com `previsoes`, soma também as previsões
 * da planilha que ainda não aconteceram (decisão 232); sem, só as já ligadas
 * ao banco.
 */
import type { createClient } from "@/lib/supabase/server";
import { PREFIXOS_DA_DRE, type AgregadoPorGrupo, type AgregadoPorJobs } from "@/lib/historico-financeiro/dre";
import type { AgregadoPorSubcodigo, PlanoParaADre } from "@/lib/historico-financeiro/dre-plano-novo";
import type { PlanoDeparaPlanilha, PlanoNovoSubtipo, PlanoNovoTipo } from "@/lib/types";

type Supabase = ReturnType<typeof createClient>;

export interface SomasDaDre {
  /** O período que as cargas ativas cobrem; nulo quando não há carga. */
  cobertura: { de: string; ate: string } | null;
  porGrupo: AgregadoPorGrupo[];
  porJobs: AgregadoPorJobs[];
  /** As previsões do ano que ainda não aconteceram (somadas só com `previsoes`). */
  previstas: number;
}

type Resposta = {
  cobertura: { de: string; ate: string } | null;
  grupos?: { sigla: string; grupo: string; trimestre: number; aba: string; credito: number | string; debito: number | string }[];
  jobs?: { prefixo: string; trimestre: number; aba: string; credito: number | string; debito: number | string }[];
  previstas?: number;
};

/** As somas do ano, ou `null` quando a leitura falha. */
export async function carregarSomasDaDre(
  supabase: Supabase,
  tenantId: string,
  ano: number,
  previsoes: boolean,
): Promise<SomasDaDre | null> {
  const { data, error } = await supabase.rpc("historico_dre", {
    p_tenant_id: tenantId,
    p_ano: ano,
    p_prefixos: [...PREFIXOS_DA_DRE],
    p_previsoes: previsoes,
  });
  if (error) {
    console.error("[relatorios.dre-historico]", error.message);
    return null;
  }
  if (!data) return null;
  const r = data as Resposta;
  return {
    cobertura: r.cobertura,
    porGrupo: (r.grupos ?? []).map((g) => ({ ...g, credito: Number(g.credito), debito: Number(g.debito) })),
    porJobs: (r.jobs ?? []).map((j) => ({ ...j, credito: Number(j.credito), debito: Number(j.debito) })),
    previstas: Number(r.previstas ?? 0),
  };
}

/** O que a DRE pelo plano novo lê a mais: as somas abertas por Cod e serviço, e o plano com o de-para da planilha. */
export interface DadosDoPlanoNovo {
  porSubcodigo: AgregadoPorSubcodigo[];
  plano: PlanoParaADre;
}

type RespostaDoPlanoNovo = {
  grupos?: {
    sigla: string;
    grupo: string;
    cod: string;
    servico: string | null;
    trimestre: number;
    aba: string;
    credito: number | string;
    debito: number | string;
  }[];
};

/**
 * As somas do ano abertas por Grupo, Cod e serviço do job (função
 * `historico_dre_plano_novo`, com o mesmo filtro de `historico_dre`) e o
 * cadastro do plano novo com o de-para da planilha (decisão 304, entrega 3).
 * `null` quando alguma leitura falha.
 */
export async function carregarDadosDoPlanoNovo(
  supabase: Supabase,
  tenantId: string,
  ano: number,
  previsoes: boolean,
): Promise<DadosDoPlanoNovo | null> {
  const [somas, tipos, subtipos, depara] = await Promise.all([
    supabase.rpc("historico_dre_plano_novo", { p_tenant_id: tenantId, p_ano: ano, p_previsoes: previsoes }),
    supabase
      .from("plano_novo_tipos")
      .select("id, tenant_id, codigo, nome, linha_dre, nota, ativo")
      .eq("tenant_id", tenantId)
      .eq("ativo", true)
      .returns<PlanoNovoTipo[]>(),
    supabase
      .from("plano_novo_subtipos")
      .select("id, tenant_id, tipo_id, codigo, nome, linha_dre, nota, codigo_anterior, ponte_contabil, origem_planilha, novo, ativo")
      .eq("tenant_id", tenantId)
      .eq("ativo", true)
      .returns<PlanoNovoSubtipo[]>(),
    supabase
      .from("plano_depara_planilha")
      .select("id, tenant_id, grupo, cod, subtipo_novo_id, tipo_novo_id, linha_dre, como")
      .eq("tenant_id", tenantId)
      .returns<PlanoDeparaPlanilha[]>(),
  ]);
  for (const [nome, r] of [
    ["historico_dre_plano_novo", somas],
    ["plano_novo_tipos", tipos],
    ["plano_novo_subtipos", subtipos],
    ["plano_depara_planilha", depara],
  ] as const) {
    if (r.error) {
      console.error(`[relatorios.dre-historico.plano-novo] ${nome}: ${r.error.message}`);
      return null;
    }
  }
  if (!somas.data) return null;
  const r = somas.data as RespostaDoPlanoNovo;
  return {
    porSubcodigo: (r.grupos ?? []).map((g) => ({ ...g, credito: Number(g.credito), debito: Number(g.debito) })),
    plano: { tipos: tipos.data ?? [], subtipos: subtipos.data ?? [], depara: depara.data ?? [] },
  };
}
