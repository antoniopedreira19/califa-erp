/**
 * O plano de contas novo, que convive com o atual até a virada (decisão 304).
 * As linhas da DRE gerencial em que cada subtipo novo soma, com o nome que a
 * tela mostra. O valor é o da coluna `plano_novo_subtipos.linha_dre`.
 */
import type { ComoChegaDaPlanilha, LinhaDreDoPlanoNovo } from "@/lib/types";

export const NOME_DA_LINHA_DRE: Record<LinhaDreDoPlanoNovo, string> = {
  faturamento: "Faturamento",
  impostos_faturamento: "Impostos sobre o faturamento",
  beneficios_fiscais: "Benefícios fiscais",
  custo_operacional: "Custo operacional",
  sga_pessoal: "SG&A · Pessoal",
  sga_gerais: "SG&A · Gerais e administrativas",
  sga_comercial: "SG&A · Comercial e marketing",
  depreciacao_amortizacao: "Depreciação e amortização",
  resultado_financeiro: "Resultado financeiro",
  ir_csll: "IR e CSLL",
  abaixo_da_dre: "Abaixo da DRE",
};

/** A ponte ainda depende de decisão ("a decidir", "a decidir (lacuna)"). */
export function ponteADecidir(ponte: string | null): boolean {
  return !ponte || /decidir/i.test(ponte);
}

/** As abas da tela do plano de contas; a primeira é o plano atual. Fica aqui, e não no componente de tela, porque a página (servidor) também lê. */
export type AbaDoPlano = "atual" | "novo" | "depara" | "planilha" | "contabil" | "ponte";
export const ABAS_DO_PLANO: readonly AbaDoPlano[] = ["atual", "novo", "depara", "planilha", "contabil", "ponte"];

/** Como o par Grupo + Cod da planilha chega ao plano novo: o nome e a explicação de cada caso. */
export const COMO_CHEGA_DA_PLANILHA: Record<ComoChegaDaPlanilha, { nome: string; dica: string }> = {
  direto: { nome: "Direto", dica: "O código tem subtipo próprio no plano novo." },
  servico: {
    nome: "Pelo serviço do job",
    dica: "O subtipo sai do serviço do job da linha: Ativação, Mídia, Fee ou Always On. O histórico já guarda o serviço de cada job.",
  },
  outro_tipo: { nome: "Outro tipo", dica: "Lançado num grupo que não é o do subcódigo: segue o subcódigo e muda de linha na DRE nova." },
  outros: { nome: "Cai em Outros", dica: "Sem subcódigo próprio: fica em Outros do grupo até ser reclassificado." },
  a_revisar: { nome: "A revisar", dica: "O destino é uma proposta incerta." },
  sem_destino: { nome: "Só o total", dica: "Não há subtipo novo que sirva: o valor entra só no total do tipo, sem abrir." },
};

/**
 * O tipo do plano novo (pelo código) em que cada Grupo da planilha cai por
 * natureza. Vale para o par Grupo + Cod que a planilha passe a usar e ainda
 * não tenha linha no de-para: o valor entra no total deste tipo, sem abrir.
 * Grupo fora da lista (provisão trabalhista) não tem tipo no plano novo.
 */
export const TIPO_NOVO_DO_GRUPO: Readonly<Record<string, string>> = {
  REC: "01",
  CT: "02",
  CO: "04",
  DP: "05",
  PL: "05",
  CF: "06",
  DA: "06",
  DT: "06",
  DM: "07",
  DMR: "07",
  DC: "07",
  MK: "07",
  RF: "09",
  DJ: "09",
  DL: "11",
  IMOB: "12",
  DOC: "12",
  EMP: "13",
  "MÚTUO INT": "13",
};
