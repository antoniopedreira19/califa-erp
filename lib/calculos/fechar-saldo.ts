/**
 * "Fechar saldo" (decisão 359): quanto uma linha precisa valer para o
 * faturamento previsto chegar a um valor informado, e como esse total se
 * reparte em R$ unitário × QT × D/M.
 *
 * Rodar o teste: `npm run test:fechar-saldo`.
 */

const cent = (n: number) => Math.round(n * 100);

/**
 * O total que a linha precisa ter para `faturamentoCom(total)` chegar ao
 * alvo. A conta da planilha é linear no custo da linha, então dois pontos
 * bastam; o centavo que o gross-up arredonda é acertado testando os
 * vizinhos. `null` = a linha não mexe no faturamento (tipo D, por exemplo).
 */
export function totalQueFecha(
  atual: number,
  alvo: number,
  faturamentoCom: (total: number) => number,
): number | null {
  const passo = 100_000;
  const f0 = faturamentoCom(atual);
  const porReal = (faturamentoCom(atual + passo) - f0) / passo;
  if (!Number.isFinite(porReal) || Math.abs(porReal) < 1e-9) return null;
  const perto = cent(atual + (alvo - f0) / porReal);
  let melhor = perto;
  let erro = Infinity;
  for (const c of [perto, perto - 1, perto + 1]) {
    const e = Math.abs(cent(faturamentoCom(c / 100)) - cent(alvo));
    if (e < erro) {
      erro = e;
      melhor = c;
    }
  }
  return melhor / 100;
}

/**
 * O total repartido. Fica com a QT e os D/M da linha quando o unitário fecha
 * no centavo; se não fechar (45 × 89,00 virando 13.645,00), a linha passa a
 * 1 × 1 × o total.
 */
export function partesDoTotal(
  total: number,
  quantidade: number,
  diasMeses: number,
): { unitario: number; quantidade: number; diasMeses: number } {
  const vezes = quantidade * diasMeses;
  if (vezes > 0) {
    const unitario = Math.round((total / vezes) * 100) / 100;
    if (cent(unitario * vezes) === cent(total)) return { unitario, quantidade, diasMeses };
  }
  return { unitario: Math.round(total * 100) / 100, quantidade: 1, diasMeses: 1 };
}
