/**
 * Testes da releitura única da Conciliação automática (10/12/2026): a ação
 * chamada por `semRevalidar` não revalida, nem as que ela chamar, nem depois
 * de esperar por algo; fora dela, a revalidação é a de sempre.
 *
 * Rode com:  node --import tsx --test lib/releitura.test.ts
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import { aTelaRele, semRevalidar } from "./releitura";

test("fora de semRevalidar, a ação revalida como sempre", () => {
  assert.equal(aTelaRele(), false);
});

test("dentro de semRevalidar a ação não revalida, nem depois de uma espera, nem a ação que ela chama", async () => {
  const interna = async () => {
    await new Promise((ok) => setTimeout(ok, 5));
    return aTelaRele();
  };
  const visto = await semRevalidar(async () => {
    const antes = aTelaRele();
    await new Promise((ok) => setTimeout(ok, 5));
    return { antes, depois: aTelaRele(), naInterna: await interna() };
  });
  assert.deepEqual(visto, { antes: true, depois: true, naInterna: true });
  assert.equal(aTelaRele(), false, "acabou a chamada, acabou o efeito");
});

test("uma chamada sem releitura não contamina outra que corre ao mesmo tempo", async () => {
  const lenta = semRevalidar(async () => {
    await new Promise((ok) => setTimeout(ok, 20));
    return aTelaRele();
  });
  const comum = (async () => {
    await new Promise((ok) => setTimeout(ok, 5));
    return aTelaRele();
  })();
  assert.deepEqual(await Promise.all([lenta, comum]), [true, false]);
});

test("o erro da ação passa adiante", async () => {
  await assert.rejects(semRevalidar(async () => Promise.reject(new Error("falhou"))), /falhou/);
  assert.equal(aTelaRele(), false);
});

test("revalidarCaminho: dentro de semRevalidar não chama o revalidatePath; fora, chama", async () => {
  const { revalidarCaminho } = await import("./releitura");
  // Fora de um pedido do Next, o `revalidatePath` de verdade falha: serve para ver se ele foi chamado.
  assert.throws(() => revalidarCaminho("/financeiro/conciliacao"), "fora de semRevalidar, o revalidatePath de sempre é chamado");
  await semRevalidar(async () => {
    revalidarCaminho("/financeiro/conciliacao");
    await new Promise((ok) => setTimeout(ok, 5));
    revalidarCaminho("/financeiro/contas-a-pagar");
  });
});
