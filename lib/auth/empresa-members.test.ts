import { test } from "node:test";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  expandirEntradasParaInsert,
  substituirEscopoEmpresaDoUsuario,
} from "./empresa-members";

const base = { tenantId: "t1", userId: "u1", actorId: "a1" };

test("expandirEntradasParaInsert: regionais 'all' vira 1 linha com regional_id=null", () => {
  const r = expandirEntradasParaInsert({
    ...base,
    entradas: [{ empresa_id: "e1", regionais: "all" }],
  });
  assert.deepEqual(r, [
    {
      tenant_id: "t1",
      user_id: "u1",
      empresa_id: "e1",
      regional_id: null,
      status: "ativo",
      created_by: "a1",
    },
  ]);
});

test("expandirEntradasParaInsert: regionais explícitas viram N linhas", () => {
  const r = expandirEntradasParaInsert({
    ...base,
    entradas: [{ empresa_id: "e1", regionais: ["r1", "r2"] }],
  });
  assert.equal(r.length, 2);
  assert.deepEqual(
    r.map((x) => x.regional_id),
    ["r1", "r2"],
  );
});

test("expandirEntradasParaInsert: mescla empresas com modos diferentes", () => {
  const r = expandirEntradasParaInsert({
    ...base,
    entradas: [
      { empresa_id: "e1", regionais: "all" },
      { empresa_id: "e2", regionais: ["r3"] },
    ],
  });
  assert.equal(r.length, 2);
  assert.equal(r[0].empresa_id, "e1");
  assert.equal(r[0].regional_id, null);
  assert.equal(r[1].empresa_id, "e2");
  assert.equal(r[1].regional_id, "r3");
});

test("expandirEntradasParaInsert: lista vazia produz 0 linhas", () => {
  const r = expandirEntradasParaInsert({ ...base, entradas: [] });
  assert.deepEqual(r, []);
});

test("substituirEscopoEmpresaDoUsuario: personalizado com entradas vazias rejeita sem chamar o banco", async () => {
  let fromCalls = 0;
  const service = {
    from: () => {
      fromCalls++;
      throw new Error("não deveria ter sido chamado");
    },
  } as unknown as SupabaseClient;

  const r = await substituirEscopoEmpresaDoUsuario({
    service,
    tenantId: "t1",
    userId: "u1",
    actorId: "a1",
    escopo: "personalizado",
    entradas: [],
  });

  assert.deepEqual(r, {
    ok: false,
    message: "Escolha pelo menos uma empresa ou mude para 'todas'.",
  });
  assert.equal(fromCalls, 0);
});
