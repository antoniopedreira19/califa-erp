/**
 * As somas dos relatórios do Fechamento num ano de competência (decisão 211,
 * 30/11/2026): a função `historico_fechamento` devolve as somas do Resultado
 * por regional com o serviço do job, o nome do job que a planilha não divide
 * e o imposto pela alíquota do job na planilha. As regras ficam em
 * `lib/historico-financeiro/fechamento.ts`. Com `previsoes`, soma também as
 * previsões da planilha que ainda não aconteceram (decisão 232).
 */
import type { createClient } from "@/lib/supabase/server";
import {
  PREFIXOS_DO_REGIONAL,
  type AgregadoRegional,
  type AgregadoRegionalJobs,
  type PercentualDoRateio,
} from "@/lib/historico-financeiro/regional";

type Supabase = ReturnType<typeof createClient>;

export interface SomasDoFechamento {
  /** O período que as cargas ativas cobrem; nulo quando não há carga. */
  cobertura: { de: string; ate: string } | null;
  /** A tabela de rateio do ano, como a planilha registra. */
  rateio: PercentualDoRateio[];
  porGrupo: AgregadoRegional[];
  porJobs: AgregadoRegionalJobs[];
}

type Numero = number | string;
type Resposta = {
  cobertura: { de: string; ate: string } | null;
  rateio?: (Omit<PercentualDoRateio, "percentual"> & { percentual: Numero })[];
  grupos?: {
    sigla: string;
    grupo: string;
    trimestre: number;
    aba: string;
    regional: string | null;
    todas: boolean;
    pelo_job: boolean;
    regional_do_job: string | null;
    servico: string | null;
    job: string | null;
    credito: Numero;
    debito: Numero;
    teorico: Numero;
    teorico_planilha: Numero;
  }[];
  jobs?: (Omit<AgregadoRegionalJobs, "credito" | "debito"> & { credito: Numero; debito: Numero })[];
};

/** As somas do ano, ou `null` quando a leitura falha. */
export async function carregarSomasDoFechamento(
  supabase: Supabase,
  tenantId: string,
  ano: number,
  previsoes: boolean,
): Promise<SomasDoFechamento | null> {
  const { data, error } = await supabase.rpc("historico_fechamento", {
    p_tenant_id: tenantId,
    p_ano: ano,
    p_prefixos: [...PREFIXOS_DO_REGIONAL],
    p_previsoes: previsoes,
  });
  if (error) {
    console.error("[relatorios.fechamento]", error.message);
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
      servico: g.servico,
      job: g.job,
      credito: Number(g.credito),
      debito: Number(g.debito),
      teorico: Number(g.teorico),
      teoricoPlanilha: Number(g.teorico_planilha),
    })),
    porJobs: (r.jobs ?? []).map((j) => ({ ...j, credito: Number(j.credito), debito: Number(j.debito) })),
  };
}
