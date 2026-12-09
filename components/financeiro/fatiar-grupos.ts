/**
 * A página de uma lista agrupada, contada por LINHA (não por grupo).
 *
 * Devolve só os grupos que têm linha na página, cada um com o pedaço dele
 * que cai ali. O `grupo` é o inteiro: a faixa do grupo mostra a contagem e
 * o total de todas as linhas dele, mesmo quando o grupo começa numa página
 * e termina na outra (a faixa se repete no topo da página seguinte).
 * `desde` é a posição, dentro do grupo, da primeira linha do pedaço.
 */
export function fatiarGrupos<G, L>(
  grupos: readonly G[],
  linhasDe: (g: G) => readonly L[],
  inicio: number,
  fim: number,
): Array<{ grupo: G; linhas: L[]; desde: number }> {
  const saida: Array<{ grupo: G; linhas: L[]; desde: number }> = [];
  let antes = 0;
  for (const grupo of grupos) {
    const linhas = linhasDe(grupo);
    const de = Math.max(inicio, antes);
    const ate = Math.min(fim, antes + linhas.length);
    if (de < ate) saida.push({ grupo, linhas: linhas.slice(de - antes, ate - antes), desde: de - antes });
    antes += linhas.length;
    if (antes >= fim) break;
  }
  return saida;
}
