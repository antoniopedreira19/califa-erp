import type { FormaPagamento } from "@/lib/types";

/**
 * Em que forma de pagamento a baixa aceita "+ Juros e multa" (decisão 373):
 * PIX, transferência e boleto. No cartão não: o item entra inteiro na fatura,
 * e o atraso é cobrado nela. A tela e o servidor leem a mesma regra; o banco
 * recusa o cartão de qualquer jeito.
 */
export function formaAceitaJuros(forma: FormaPagamento | null): boolean {
  return forma !== null && forma !== "cartao_credito";
}
