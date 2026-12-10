/**
 * Uma leitura da página por gesto na Conciliação automática (10/12/2026, a
 * lentidão da aba, passo 4; caso 12 de docs/PERFORMANCE.md).
 *
 * No Next 14, a Server Action que chama `revalidatePath` (de qualquer
 * caminho) devolve, na própria resposta, a página em que a pessoa está
 * montada de novo. Na Conciliação automática isso custava a página inteira
 * (~100 consultas, 2,6 MB) a cada ação, e a tela ainda pedia a releitura
 * depois (`router.refresh()`): duas montagens ao mesmo tempo no "Desfazer", e
 * uma por linha no "Conciliar tudo" (7 linhas, 7 páginas inteiras em 14 s,
 * visto na produção em 09/12).
 *
 * Aqui a ação roda sem revalidar, e quem chamou relê a página uma vez, no
 * fim do gesto. `router.refresh()` também esvazia o cache de páginas do
 * navegador, que era o outro papel do `revalidatePath` (as outras telas do
 * financeiro são `force-dynamic`: não têm cache no servidor).
 *
 * Só vale para quem chama pelas ações de `actions-sem-releitura.ts`: as
 * outras telas continuam com a revalidação de sempre.
 */

import { AsyncLocalStorage } from "node:async_hooks";

const semReleitura = new AsyncLocalStorage<true>();

/** A tela que chamou relê a página sozinha: a ação não revalida. */
export function aTelaRele(): boolean {
  return semReleitura.getStore() === true;
}

/** Roda a ação sem a revalidação dela (e das ações que ela chamar). */
export function semRevalidar<T>(acao: () => Promise<T>): Promise<T> {
  return semReleitura.run(true, acao);
}
