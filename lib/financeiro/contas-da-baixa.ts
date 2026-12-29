/**
 * De quais contas se paga e em quais se recebe, na lista das baixas (decisão
 * 367). A aplicação automática de uma corrente (ContaMax, Rende Fácil: a que
 * tem `conta_corrente_id`, decisão 249) fica fora: o banco varre a corrente
 * para ela no fim do dia, e nenhum pagamento ou recebimento passa por ela. A
 * exceção é o rendimento, que é baixado na própria aplicação.
 */
import type { ContaBancaria } from "@/lib/types";

type ContaDaLista = Pick<ContaBancaria, "id" | "conta_corrente_id">;

/** A lista da baixa, sem as aplicações automáticas. */
export function contasDaBaixa<T extends ContaDaLista>(contas: T[]): T[] {
  return contas.filter((c) => !c.conta_corrente_id);
}

/** A conta que já vem escolhida: aberta pela aplicação, a corrente dela. */
export function contaInicialDaBaixa(contas: ContaDaLista[], id: string | null | undefined): string | null {
  if (!id) return null;
  return contas.find((c) => c.id === id)?.conta_corrente_id ?? id;
}
