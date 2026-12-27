/**
 * Uma linha de DRE em árvore, com um valor por coluna (decisão 304, entrega
 * 4): a forma que as tabelas da DRE no plano de contas novo recebem, na
 * consolidada (uma coluna por empresa) e por regional (uma por regional).
 */
export type NoEmColunas = {
  chave: string;
  rotulo: string;
  /** Um valor por coluna, em reais; nulo deixa a célula vazia. */
  valores: (number | null)[];
  estilo: "linha" | "subtotal" | "titulo" | "final";
  filhos: NoEmColunas[];
  dica: string | null;
  /** Subtipo que não existe no plano atual. */
  novo: boolean;
  /** O que soma no tipo sem cair em nenhum subtipo. */
  semAbertura: boolean;
};
