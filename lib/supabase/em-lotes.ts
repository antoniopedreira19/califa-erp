/**
 * A mesma consulta `.in()` em lotes de ids, em paralelo, com as linhas juntas.
 *
 * A lista de um `.in()` viaja na URL. Com ~1.100 ids (42 mil caracteres) o
 * servidor recusa o pedido com 400 antes de chegar ao banco: foi o que
 * aconteceu com a apuração fiscal em 21/12/2026, quando as PPs com nota
 * passaram desse tamanho (`lib/fiscal/apuracao-fatos.ts`). Lista de ids que
 * só cresce vem por aqui.
 *
 * Cada lote ainda está sujeito ao teto de 1.000 linhas do PostgREST
 * (`todas-as-linhas.ts`): o tamanho do lote tem de garantir que a resposta
 * de um lote caiba numa página.
 *
 * Uso:
 *   const res = await emLotes(ids, (lote) =>
 *     supabase.from("jobs").select("id, nome").in("id", lote));
 */

/** Quantos ids vão numa consulta `.in()`. */
export const TAMANHO_DO_LOTE = 150;

type Resposta<T> = PromiseLike<{
  data: T[] | null;
  error: { message: string } | null;
}>;

/** A lista partida em lotes de `tamanho`, na mesma ordem. */
export function partirEmLotes<T>(ids: T[], tamanho: number = TAMANHO_DO_LOTE): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < ids.length; i += tamanho) lotes.push(ids.slice(i, i + tamanho));
  return lotes;
}

export async function emLotes<T = unknown>(
  ids: string[],
  consulta: (lote: string[]) => Resposta<T>,
): Promise<{ data: T[]; error: { message: string } | null }> {
  if (ids.length === 0) return { data: [], error: null };
  const respostas = await Promise.all(partirEmLotes(ids).map((lote) => consulta(lote)));
  return {
    data: respostas.flatMap((r) => r.data ?? []),
    error: respostas.find((r) => r.error)?.error ?? null,
  };
}
