/**
 * Uma leitura da página por gesto na Conciliação automática (10/12/2026, a
 * lentidão da aba; casos 12 e 14 de docs/PERFORMANCE.md).
 *
 * No Next 14, a Server Action que chama `revalidatePath` (de qualquer
 * caminho) devolve, na própria resposta, a página em que a pessoa está
 * montada de novo. Na Conciliação automática isso custava a página inteira
 * (~100 consultas, 2,6 MB) a cada ação, e a tela ainda pedia a releitura
 * depois (`router.refresh()`): duas montagens ao mesmo tempo no "Desfazer",
 * uma por linha no "Conciliar tudo", e duas ou três nos diálogos que chamam
 * ações de outros módulos (a baixa real, cancelar a baixa, o avulso, o mútuo).
 *
 * Aqui a ação roda sem revalidar, e quem chamou relê a página uma vez, no
 * fim do gesto. `router.refresh()` também esvazia o cache de páginas do
 * navegador, que era o outro papel do `revalidatePath` (as telas do
 * financeiro são `force-dynamic`: não têm cache no servidor).
 *
 * Dois jeitos de dizer que a tela relê sozinha, e só a Conciliação
 * automática os usa (as outras telas continuam com a revalidação de sempre):
 *
 * 1. `semRevalidar(acao)`: a ação chamada por `actions-sem-releitura.ts`.
 * 2. O cookie `COOKIE_SEM_RELEITURA`, que a aba grava enquanto um diálogo de
 *    outro módulo está aberto nela (o avulso, o mútuo, a baixa do imposto):
 *    esses diálogos chamam as ações por dentro, e a aba não tem como
 *    embrulhá-las. Só vale com o pedido vindo da própria aba (`referer`).
 *
 * Quem grava (`revalidarCaminho` no lugar do `revalidatePath`) não muda nada
 * para as outras telas: sem um dos dois sinais, revalida como sempre.
 */

import { AsyncLocalStorage } from "node:async_hooks";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { CAMINHO_DO_COOKIE_DO_DIA, COOKIE_SEM_RELEITURA } from "@/lib/conciliacao/dia-a-dia";

const semReleitura = new AsyncLocalStorage<true>();

/** O pedido veio da Conciliação automática com um diálogo de outro módulo aberto. */
function aAutomaticaAvisou(): boolean {
  try {
    if (cookies().get(COOKIE_SEM_RELEITURA)?.value !== "1") return false;
    const de = headers().get("referer");
    if (!de) return false;
    const url = new URL(de);
    return url.pathname === CAMINHO_DO_COOKIE_DO_DIA && url.searchParams.get("aba") === "banco";
  } catch {
    // Fora de um pedido (teste, script): não há tela nenhuma relendo.
    return false;
  }
}

/** A tela que chamou relê a página sozinha: a ação não revalida. */
export function aTelaRele(): boolean {
  return semReleitura.getStore() === true || aAutomaticaAvisou();
}

/** Roda a ação sem a revalidação dela (e das ações que ela chamar). */
export function semRevalidar<T>(acao: () => Promise<T>): Promise<T> {
  return semReleitura.run(true, acao);
}

/**
 * O `revalidatePath` das ações que a Conciliação automática também chama:
 * revalida como sempre, menos quando a tela que chamou avisou que relê
 * sozinha (`aTelaRele`).
 */
export function revalidarCaminho(...args: Parameters<typeof revalidatePath>): void {
  if (aTelaRele()) return;
  revalidatePath(...args);
}
