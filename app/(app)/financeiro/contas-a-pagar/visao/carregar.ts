/** As visões salvas de quem está na tela (decisão 328). Módulo do servidor. */

import type { createClient } from "@/lib/supabase/server";
import { VISAO_INICIAL, VISOES_DO_SISTEMA, lerConfig, type Visao } from "./modelo";

export interface VisoesSalvas {
  /** Só as da pessoa; as do sistema moram no código. */
  minhas: Visao[];
  padraoId: string;
  /** Dono da sessão da aba: outra pessoa no mesmo navegador não herda o que
   *  ficou sem salvar. */
  donoId: string;
  /** Quando saiu do banco: a tela prefere o que ela mesma gravou depois. */
  lidoEm: number;
}

export async function carregarVisoes(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
  userId: string,
): Promise<VisoesSalvas> {
  const lidoEm = Date.now();
  const [visoes, padrao] = await Promise.all([
    supabase
      .from("visoes_grid")
      .select("id, nome, config")
      .eq("tenant_id", tenantId)
      .eq("user_id", userId)
      .eq("tela", "contas_a_pagar")
      .order("nome"),
    supabase
      .from("visoes_grid_padrao")
      .select("visao_id, visao_sistema")
      .eq("tenant_id", tenantId)
      .eq("user_id", userId)
      .eq("tela", "contas_a_pagar")
      .maybeSingle(),
  ]);
  // Sem as visões salvas a lista abre igual, com as do sistema.
  if (visoes.error) console.error("[contas-a-pagar.visoes]", visoes.error.message);
  if (padrao.error) console.error("[contas-a-pagar.visoes.padrao]", padrao.error.message);

  const minhas = ((visoes.data ?? []) as Array<{ id: string; nome: string; config: unknown }>).flatMap((v): Visao[] => {
    const config = lerConfig(v.config);
    if (!config) {
      console.error("[contas-a-pagar.visoes] configuração ilegível", v.id);
      return [];
    }
    return [{ id: v.id, nome: v.nome, sistema: false, config }];
  });
  const escolhida = padrao.data?.visao_id ?? padrao.data?.visao_sistema ?? null;
  const existe = [...VISOES_DO_SISTEMA, ...minhas].some((v) => v.id === escolhida);
  return { minhas, padraoId: existe ? (escolhida as string) : VISAO_INICIAL, donoId: userId, lidoEm };
}
