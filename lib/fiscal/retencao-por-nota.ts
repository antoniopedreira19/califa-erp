/**
 * Decisão 322: a baixa retém por título, e o título da folha pode trazer
 * várias NFs, cada uma com a sua retenção e o seu CNPJ tomador. Aqui a baixa
 * se divide entre as notas, para a guia sair no CNPJ certo. Função pura,
 * testada em `retencao-por-nota.test.ts`.
 */
import type { ImpostoRetido } from "@/lib/types";

export interface NotaDoTitulo {
  id: string;
  /** O valor da NF neste título. */
  valor: number;
  /** O que a aprovação reteve desta NF, em reais. */
  retido: Partial<Record<ImpostoRetido, number>>;
}

export interface BaixaDividida {
  bruto: number;
  retido: Partial<Record<ImpostoRetido, number>>;
}

/** Divide centavos inteiros pelos pesos; o que o arredondamento deixa fica
 *  com a última nota de peso maior que zero, para o total fechar exato. */
function dividir(total: number, pesos: number[]): number[] {
  const soma = pesos.reduce((s, p) => s + p, 0);
  if (soma <= 0) return pesos.map(() => 0);
  const ultimo = pesos.reduce((u, p, i) => (p > 0 ? i : u), 0);
  let resta = total;
  const partes = pesos.map((p, i) => {
    if (i === ultimo) return 0;
    const parte = Math.round((total * p) / soma);
    resta -= parte;
    return parte;
  });
  partes[ultimo] = resta;
  return partes;
}

/**
 * Cada imposto vai para as notas que o retiveram, na proporção do que cada
 * uma reteve: a baixa parcial, ou corrigida na hora, mantém a divisão. O
 * imposto que nenhuma nota tinha (acrescentado na baixa) se divide pelo valor
 * das notas.
 */
export function dividirBaixaEntreNotas(
  baixa: BaixaDividida,
  notas: ReadonlyArray<NotaDoTitulo>,
): Map<string, BaixaDividida> {
  const porValor = notas.map((n) => n.valor);
  const partes: BaixaDividida[] = dividir(Math.round(baixa.bruto * 100), porValor).map((c) => ({ bruto: c / 100, retido: {} }));
  for (const [imposto, valor] of Object.entries(baixa.retido) as Array<[ImpostoRetido, number]>) {
    const doImposto = notas.map((n) => n.retido[imposto] ?? 0);
    const pesos = doImposto.some((p) => p > 0) ? doImposto : porValor;
    dividir(Math.round(valor * 100), pesos).forEach((c, i) => {
      if (c > 0) partes[i].retido[imposto] = c / 100;
    });
  }
  return new Map(notas.map((n, i) => [n.id, partes[i]]));
}
