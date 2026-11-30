/**
 * As somas do resultado por regional do histórico num ano de competência
 * (decisão 211, A4): a função `historico_regional` soma os movimentos das
 * cargas ativas por Tipo e regional — o faturamento e o custo operacional
 * divididos pelas partes do job, com o imposto teórico —, e devolve a tabela
 * de rateio de todos os anos. A regra de cada linha fica em
 * `lib/historico-financeiro/regional.ts`. Com `previsoes`, soma também as
 * previsões da planilha que ainda não aconteceram, como a DRE (decisão 232).
 */
import type { createClient } from "@/lib/supabase/server";
import {
  PREFIXOS_DO_REGIONAL,
  type AgregadoRegional,
  type AgregadoRegionalJobs,
  type PercentualDoRateio,
} from "@/lib/historico-financeiro/regional";

type Supabase = ReturnType<typeof createClient>;

export interface SomasDoRegional {
  /** O período que as cargas ativas cobrem; nulo quando não há carga. */
  cobertura: { de: string; ate: string } | null;
  /** A tabela de rateio de todos os anos, como a planilha registra. */
  rateio: PercentualDoRateio[];
  porGrupo: AgregadoRegional[];
  porJobs: AgregadoRegionalJobs[];
}

type Numero = number | string;
type Resposta = {
  cobertura: { de: string; ate: string } | null;
  rateio?: (Omit<PercentualDoRateio, "percentual"> & { percentual: Numero })[];
  grupos?: (Omit<AgregadoRegional, "peloJob" | "regionalDoJob" | "credito" | "debito" | "teorico"> & {
    pelo_job: boolean;
    regional_do_job: string | null;
    credito: Numero;
    debito: Numero;
    teorico: Numero;
  })[];
  jobs?: (Omit<AgregadoRegionalJobs, "credito" | "debito"> & { credito: Numero; debito: Numero })[];
};

/** As somas do ano, ou `null` quando a leitura falha. */
export async function carregarSomasDoRegional(
  supabase: Supabase,
  tenantId: string,
  ano: number,
  previsoes: boolean,
): Promise<SomasDoRegional | null> {
  const { data, error } = await supabase.rpc("historico_regional", {
    p_tenant_id: tenantId,
    p_ano: ano,
    p_prefixos: [...PREFIXOS_DO_REGIONAL],
    p_previsoes: previsoes,
  });
  if (error) {
    console.error("[relatorios.regional-historico]", error.message);
    return null;
  }
  if (!data) return null;
  const r = data as Resposta;
  return {
    cobertura: r.cobertura,
    rateio: (r.rateio ?? []).map((p) => ({ ...p, percentual: Number(p.percentual) })),
    porGrupo: (r.grupos ?? []).map((g) => ({
      sigla: g.sigla,
      grupo: g.grupo,
      trimestre: g.trimestre,
      aba: g.aba,
      regional: g.regional,
      todas: g.todas,
      peloJob: g.pelo_job,
      regionalDoJob: g.regional_do_job,
      credito: Number(g.credito),
      debito: Number(g.debito),
      teorico: Number(g.teorico),
    })),
    porJobs: (r.jobs ?? []).map((j) => ({ ...j, credito: Number(j.credito), debito: Number(j.debito) })),
  };
}
