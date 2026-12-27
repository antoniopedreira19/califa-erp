/**
 * O que a DRE por regional lê a mais no plano de contas novo (decisão 304,
 * entrega 4): as linhas do histórico que o de-para leva para um tipo
 * diferente do tipo do grupo (função `historico_regional_plano_novo`, com o
 * mesmo filtro de `historico_regional`) e os nomes dos tipos do plano novo.
 */
import { TIPO_NOVO_DO_GRUPO } from "@/lib/financeiro/plano-novo";
import type { RemanejoRegional, TipoDoPlano } from "@/lib/historico-financeiro/regional-plano-novo";
import type { createClient } from "@/lib/supabase/server";

type Supabase = ReturnType<typeof createClient>;

export interface DadosDaRegionalNoPlanoNovo {
  remanejos: RemanejoRegional[];
  tipos: TipoDoPlano[];
}

type Resposta = { remanejos?: (Omit<RemanejoRegional, "credito" | "debito"> & { credito: number | string; debito: number | string })[] };

/** Os remanejos do ano e os tipos do plano novo, ou `null` quando alguma leitura falha. */
export async function carregarDadosDaRegionalNoPlanoNovo(
  supabase: Supabase,
  tenantId: string,
  ano: number,
  previsoes: boolean,
): Promise<DadosDaRegionalNoPlanoNovo | null> {
  const [remanejos, tipos] = await Promise.all([
    supabase.rpc("historico_regional_plano_novo", {
      p_tenant_id: tenantId,
      p_ano: ano,
      p_previsoes: previsoes,
      p_tipo_do_grupo: TIPO_NOVO_DO_GRUPO,
    }),
    supabase.from("plano_novo_tipos").select("codigo, nome").eq("tenant_id", tenantId).eq("ativo", true).returns<TipoDoPlano[]>(),
  ]);
  if (remanejos.error || tipos.error) {
    console.error("[relatorios.dre.regional-plano-novo]", remanejos.error?.message ?? tipos.error?.message);
    return null;
  }
  if (!remanejos.data) return null;
  const r = remanejos.data as Resposta;
  return {
    remanejos: (r.remanejos ?? []).map((x) => ({ ...x, credito: Number(x.credito), debito: Number(x.debito) })),
    tipos: tipos.data ?? [],
  };
}
