/**
 * O plano de contas novo, que convive com o atual até a virada (decisão 304).
 * As linhas da DRE gerencial em que cada subtipo novo soma, com o nome que a
 * tela mostra. O valor é o da coluna `plano_novo_subtipos.linha_dre`.
 */
import type { LinhaDreDoPlanoNovo } from "@/lib/types";

export const NOME_DA_LINHA_DRE: Record<LinhaDreDoPlanoNovo, string> = {
  faturamento: "Faturamento",
  impostos_faturamento: "Impostos sobre o faturamento",
  custo_operacional: "Custo operacional",
  sga_pessoal: "SG&A · Pessoal",
  sga_gerais: "SG&A · Gerais e administrativas",
  sga_comercial: "SG&A · Comercial e marketing",
  resultado_financeiro: "Resultado financeiro",
  ir_csll: "IR e CSLL",
  abaixo_da_dre: "Abaixo da DRE",
};

/** A ponte ainda depende de decisão ("a decidir", "a decidir (lacuna)"). */
export function ponteADecidir(ponte: string | null): boolean {
  return !ponte || /decidir/i.test(ponte);
}

/** As abas da tela do plano de contas; a primeira é o plano atual. Fica aqui, e não no componente de tela, porque a página (servidor) também lê. */
export type AbaDoPlano = "atual" | "novo" | "depara" | "contabil" | "ponte";
export const ABAS_DO_PLANO: readonly AbaDoPlano[] = ["atual", "novo", "depara", "contabil", "ponte"];
