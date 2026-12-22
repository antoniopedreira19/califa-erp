/**
 * Rodar: node --import tsx --test lib/supabase/em-lotes.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { emLotes, partirEmLotes, TAMANHO_DO_LOTE } from "./em-lotes";

const ids = (n: number) => Array.from({ length: n }, (_, i) => `id-${i}`);

test("lista vazia não consulta", async () => {
  let chamadas = 0;
  const r = await emLotes([], async () => {
    chamadas++;
    return { data: [], error: null };
  });
  assert.deepEqual(r, { data: [], error: null });
  assert.equal(chamadas, 0);
});

test("parte em lotes sem perder nem repetir id", () => {
  const lista = ids(TAMANHO_DO_LOTE * 7 + 80);
  const lotes = partirEmLotes(lista);
  assert.equal(lotes.length, 8);
  assert.ok(lotes.every((l) => l.length <= TAMANHO_DO_LOTE));
  assert.deepEqual(lotes.flat(), lista);
});

test("junta as linhas de todos os lotes", async () => {
  const lista = ids(1130);
  const pedidos: number[] = [];
  const r = await emLotes(lista, async (lote) => {
    pedidos.push(lote.length);
    return { data: lote.map((id) => ({ id })), error: null };
  });
  assert.equal(r.error, null);
  assert.equal(pedidos.length, 8);
  assert.deepEqual(r.data.map((l) => l.id), lista);
});

test("devolve o erro de qualquer lote", async () => {
  const r = await emLotes(ids(400), async (lote) =>
    lote[0] === "id-150" ? { data: null, error: { message: "falhou" } } : { data: [{ ok: true }], error: null },
  );
  assert.equal(r.error?.message, "falhou");
});
