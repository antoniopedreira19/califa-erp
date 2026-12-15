/** As cores do Resumo (decisão 315): o saldo em grafite, o que sai em vermelho
 *  e o que entra em azul. Azul e não verde: verde e vermelho se confundem
 *  para quem tem daltonismo, e os dois ficam lado a lado no gráfico. */
export const COR = { saldo: "#282828", pagar: "#C9303C", receber: "#2563B8" } as const;

/** "2026-12-18" → "18/12". */
export const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
