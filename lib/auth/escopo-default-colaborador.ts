import type { SupabaseClient } from "@supabase/supabase-js";
import { buscarAlocacaoVigente } from "../alocacao/montar-snapshot";
import type { AlocacaoVigenteSnapshot } from "../types";

export type EscopoDefault = {
  escopo: "todas" | "personalizado";
  empresas: Array<{ empresaId: string; regionais: "all" | string[] }>;
};

/**
 * Função pura que converte o snapshot de alocação vigente no escopo
 * default do editor de empresas/regionais.
 *
 * Regra:
 * - snapshot null → { escopo: "todas", empresas: [] }
 * - item com usa_rateio_empresa=true → regionais: "all"
 * - item com usa_rateio_empresa=false E regionais explícitas → regionais: [ids]
 * - item com usa_rateio_empresa=false sem regionais (defensivo) → regionais: "all"
 */
export function inferirEscopoDeSnapshot(
  snapshot: AlocacaoVigenteSnapshot | null,
): EscopoDefault {
  if (!snapshot) {
    return { escopo: "todas", empresas: [] };
  }

  const empresas = snapshot.itens.map((item) => {
    if (item.usa_rateio_empresa) {
      return { empresaId: item.empresa_id, regionais: "all" as const };
    }
    if (item.regionais.length === 0) {
      return { empresaId: item.empresa_id, regionais: "all" as const };
    }
    return {
      empresaId: item.empresa_id,
      regionais: item.regionais.map((r) => r.regional_id),
    };
  });

  return { escopo: "personalizado", empresas };
}

/**
 * Wrapper que carrega a alocação vigente do colaborador e aplica a regra
 * pura acima. Usado pelos server components que preparam o default do
 * ModalConvidarAcesso.
 */
export async function inferirEscopoInicialColaborador(opts: {
  supabase: SupabaseClient;
  colaboradorId: string;
  tenantId: string;
}): Promise<EscopoDefault> {
  const snapshot = await buscarAlocacaoVigente(
    opts.supabase,
    opts.colaboradorId,
    opts.tenantId,
  );
  return inferirEscopoDeSnapshot(snapshot);
}
