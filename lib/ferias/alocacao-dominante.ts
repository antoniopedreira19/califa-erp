import type { SupabaseClient } from "@supabase/supabase-js";
import { regionalDominante } from "./dashboard-agregacoes";

type AlocacaoLinha = {
  colaborador_id: string;
  alocacao_item_id: string;
  percentual_empresa: number;
  percentual_regional: number;
  regional_id: string;
  regional_nome: string;
};

/**
 * Carrega a regional dominante de cada colaborador ativo do tenant,
 * consolidando `percentual_empresa × percentual_regional` entre todas as
 * regionais explícitas da alocação vigente (data_fim IS NULL).
 *
 * Simplificação: itens com `usa_rateio_empresa = true` não participam —
 * a regional ficaria pra ser derivada do rateio padrão da empresa, que
 * não vale a complexidade pro dashboard. Colaborador cujas linhas somam
 * zero (só rateio padrão ou sem alocação) cai em `null` → "Sem regional".
 *
 * Empate de percentual total resolve por nome da regional ASC (pt-BR),
 * via `regionalDominante`.
 */
export async function carregarRegionalDominantePorColaborador(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Map<string, { id: string; nome: string } | null>> {
  // Ancora na alocação VIGENTE (data_fim IS NULL) com inner-join nos itens
  // não-rateio e nas regionais explícitas. Evita puxar histórico de anos
  // anteriores — review final 2026-12-04, fix #3.
  const { data, error } = await supabase
    .from("colaboradores_alocacoes")
    .select(
      `
      colaborador_id,
      itens:colaboradores_alocacoes_itens!alocacao_id!inner (
        percentual_empresa,
        usa_rateio_empresa,
        regionais:colaboradores_alocacoes_itens_regionais!alocacao_item_id!inner (
          percentual_regional,
          regional_id,
          regional:regionais!regional_id ( nome )
        )
      )
      `,
    )
    .eq("tenant_id", tenantId)
    .is("data_fim", null);

  if (error) throw error;

  type RegionalRow = {
    percentual_regional: string | number;
    regional_id: string;
    regional: { nome: string } | null;
  };
  type ItemRow = {
    percentual_empresa: string | number;
    usa_rateio_empresa: boolean;
    regionais: RegionalRow[] | null;
  };
  type PacoteRow = {
    colaborador_id: string;
    itens: ItemRow[] | null;
  };

  const linhas: AlocacaoLinha[] = [];
  for (const pacote of (data ?? []) as unknown as PacoteRow[]) {
    for (const item of pacote.itens ?? []) {
      if (item.usa_rateio_empresa) continue;
      for (const reg of item.regionais ?? []) {
        linhas.push({
          colaborador_id: pacote.colaborador_id,
          alocacao_item_id: "",
          percentual_empresa: Number(item.percentual_empresa),
          percentual_regional: Number(reg.percentual_regional),
          regional_id: reg.regional_id,
          regional_nome: reg.regional?.nome ?? "—",
        });
      }
    }
  }

  // Consolida por (colaborador, regional) com peso = empresa × regional / 100
  const porColab = new Map<
    string,
    Map<string, { nome: string; peso: number }>
  >();
  for (const l of linhas) {
    let regs = porColab.get(l.colaborador_id);
    if (!regs) {
      regs = new Map();
      porColab.set(l.colaborador_id, regs);
    }
    const existente = regs.get(l.regional_id);
    const acrescimo = (l.percentual_empresa * l.percentual_regional) / 100;
    if (existente) existente.peso += acrescimo;
    else regs.set(l.regional_id, { nome: l.regional_nome, peso: acrescimo });
  }

  const resultado = new Map<string, { id: string; nome: string } | null>();
  for (const [colabId, regs] of porColab) {
    const itens = Array.from(regs.entries()).map(([id, v]) => ({
      regional_id: id,
      regional_nome: v.nome,
      percentual: v.peso,
    }));
    resultado.set(colabId, regionalDominante(itens));
  }
  return resultado;
}
