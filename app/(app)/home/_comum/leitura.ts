/** Leituras das Homes: a que falha lança, com o nome dela. Um card zerado por
 *  erro diria que está tudo em dia. */
type Erro = { message: string } | null;

export function contagem(nome: string, res: { count: number | null; error: Erro }): number {
  if (res.error) throw new Error(`${nome}: ${res.error.message}`);
  return res.count ?? 0;
}

export function linhas<T>(nome: string, res: { data: unknown; error: Erro }): T[] {
  if (res.error) throw new Error(`${nome}: ${res.error.message}`);
  return (res.data ?? []) as T[];
}
