/** A última conta aberta na Movimentação: um cookie da própria tela, para a
 *  entrada saber para onde a aba "Movimentação" vai (decisão 370). */
export const COOKIE_DA_ULTIMA_CONTA = "califa-conciliacao-conta";

export function lembrarConta(contaId: string) {
  document.cookie = `${COOKIE_DA_ULTIMA_CONTA}=${contaId}; path=/financeiro/conciliacao; max-age=31536000; samesite=lax`;
}
