/**
 * Testes de integração: progresso_folha_13
 *
 * Exercita a função SQL criada pela Task 4 do plano de envio parcial do 13º
 * (2026-12-17).
 *
 * Padrão de setup/teardown:
 *   - Cada teste cria entidades no tenant sandbox (db9278e5-…) usando um ano
 *     futuro fictício distinto por teste (2031/2032) para evitar colisão com
 *     outros testes (UNIQUE(tenant_id, ano) em decimo_terceiro_folhas).
 *   - Teardown apaga na ordem inversa das FKs:
 *       folhas_pagamento → decimo_terceiro_linhas → decimo_terceiro_folhas.
 *   - Zero PII: snapshots usam COLABORADOR NNN EXEMPLO, CPF 190.000.NNN-00.
 *
 * Rodar:
 *   node --import tsx --test supabase/tests/fn-progresso-folha-13.test.ts
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// ---------------------------------------------------------------------------
// Cliente com service role (bypassa RLS)
// ---------------------------------------------------------------------------

function loadEnv(): Record<string, string> {
  const envPath = resolve(process.cwd(), ".env.local");
  const lines = readFileSync(envPath, "utf-8").split("\n");
  const env: Record<string, string> = {};
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 0) continue;
    env[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
  }
  return env;
}

const env = loadEnv();
const supabase = createClient(
  env["NEXT_PUBLIC_SUPABASE_URL"],
  env["SUPABASE_SERVICE_ROLE_KEY"],
  { auth: { autoRefreshToken: false, persistSession: false } },
);

// ---------------------------------------------------------------------------
// Constantes de teste
// ---------------------------------------------------------------------------

const SANDBOX_TENANT = "db9278e5-1293-407f-bd33-d71b7061a849";

// Colaboradores reais do sandbox (apenas UUID técnico, sem dado pessoal)
const COLAB_A = "b234585a-4bcf-4294-ac83-7058d6fa8992";
const COLAB_B = "cd176d38-5488-4c79-bf88-224371454727";
const COLAB_C = "af1eae2b-3dfa-4d00-8662-6a514e9e15f8"; // colaborador real sandbox

// ---------------------------------------------------------------------------
// Helpers de setup/teardown
// ---------------------------------------------------------------------------

/** Cria uma decimo_terceiro_folhas e retorna seu id. */
async function criarFolha13(ano: number): Promise<string> {
  const { data, error } = await supabase
    .from("decimo_terceiro_folhas")
    .insert({ tenant_id: SANDBOX_TENANT, ano, status: "rascunho" })
    .select("id")
    .single();
  if (error) throw new Error(`criarFolha13 (ano=${ano}): ${error.message}`);
  return data.id as string;
}

/** Cria uma decimo_terceiro_linhas e retorna seu id. */
async function criarLinha13(
  folhaId: string,
  colaboradorId: string,
  avos: number,
  seq: number,
): Promise<string> {
  const { data, error } = await supabase
    .from("decimo_terceiro_linhas")
    .insert({
      tenant_id: SANDBOX_TENANT,
      folha_id: folhaId,
      colaborador_id: colaboradorId,
      snapshot_nome: `COLABORADOR ${String(seq).padStart(3, "0")} EXEMPLO`,
      snapshot_cpf: `190.000.${String(seq).padStart(3, "0")}-00`,
      snapshot_tipo_contratacao: "pj",
      snapshot_funcao: "Funcao Exemplo",
      snapshot_data_admissao: "2020-01-01",
      snapshot_salario: 5000,
      avos,
      primeira_parcela: 2500,
      segunda_parcela: 2500,
      total_bruto: 5000,
      total_liquido: 5000,
      desconto_inss: 0,
      desconto_irrf: 0,
    })
    .select("id")
    .single();
  if (error) throw new Error(`criarLinha13 seq=${seq}: ${error.message}`);
  return data.id as string;
}

/** Insere uma folha_pagamento vinculada a uma linha de 13º e retorna seu id. */
async function inserirFolhaPagamento(opts: {
  colaboradorId: string;
  linhaId: string;
  tipo: "decimo_terceiro_1a_parcela" | "decimo_terceiro_2a_parcela";
  status: "enviada" | "aprovada" | "paga" | "pendente_correcao";
  compAno: number;
  compMes: number;
}): Promise<string> {
  const { data, error } = await supabase
    .from("folhas_pagamento")
    .insert({
      tenant_id: SANDBOX_TENANT,
      colaborador_id: opts.colaboradorId,
      competencia_ano: opts.compAno,
      competencia_mes: opts.compMes,
      salario_base: 5000,
      status: opts.status,
      origem: "california",
      tipo: opts.tipo,
      decimo_terceiro_linha_id: opts.linhaId,
    })
    .select("id")
    .single();
  if (error) throw new Error(`inserirFP (${opts.tipo}): ${error.message}`);
  return data.id as string;
}

/** Chama a função SQL e retorna o resultado. */
async function chamarProgresso(
  folhaId: string,
): Promise<
  Array<{
    parcela: number;
    enviadas: number;
    aprovadas: number;
    pagas: number;
    devolvidas: number;
    pendentes: number;
    elegiveis: number;
  }>
> {
  const { data, error } = await supabase.rpc("progresso_folha_13", {
    p_folha_id: folhaId,
  });
  if (error) throw new Error(`progresso_folha_13: ${error.message}`);
  return data as typeof data;
}

/** Apaga tudo criado pelo teste (na ordem inversa das FKs). */
async function limpar(opts: {
  fpIds?: string[];
  linhaIds?: string[];
  folhaId?: string;
}) {
  if (opts.fpIds?.length) {
    const { error } = await supabase
      .from("folhas_pagamento")
      .delete()
      .in("id", opts.fpIds);
    if (error) console.error("limpar fp:", error.message);
  }
  if (opts.linhaIds?.length) {
    const { error } = await supabase
      .from("decimo_terceiro_linhas")
      .delete()
      .in("id", opts.linhaIds);
    if (error) console.error("limpar linhas:", error.message);
  }
  if (opts.folhaId) {
    const { error } = await supabase
      .from("decimo_terceiro_folhas")
      .delete()
      .eq("id", opts.folhaId);
    if (error) console.error("limpar folha:", error.message);
  }
}

// ---------------------------------------------------------------------------
// Teste 1 — folha com 0 linhas retorna sempre 2 linhas com tudo zerado
//
// Verifica o requisito "sempre retorna 2 linhas mesmo que a folha não tenha
// linhas elegíveis". Sem a garantia do UNION ALL parcelas, a função retornaria
// 0 linhas e a UI quebraria ao tentar acessar parcela[0] e parcela[1].
//
// RED proof: sem o CROSS JOIN base + LEFT JOIN contagens + UNION ALL parcelas,
//   a função retornaria 0 linhas e assert.equal(rows.length, 2) falharia.
// ---------------------------------------------------------------------------

test("progresso_folha_13 retorna 2 linhas com tudo zerado para folha vazia", async () => {
  const ANO = 2031;
  const folhaId = await criarFolha13(ANO);
  try {
    const rows = await chamarProgresso(folhaId);

    // Sempre 2 linhas
    assert.equal(rows.length, 2, "deve retornar exatamente 2 linhas");

    // parcela=1 toda zerada
    const p1 = rows.find((r) => r.parcela === 1);
    assert.ok(p1, "linha parcela=1 deve existir");
    assert.equal(p1!.enviadas,   0, "parcela=1 enviadas=0");
    assert.equal(p1!.aprovadas,  0, "parcela=1 aprovadas=0");
    assert.equal(p1!.pagas,      0, "parcela=1 pagas=0");
    assert.equal(p1!.devolvidas, 0, "parcela=1 devolvidas=0");
    assert.equal(p1!.pendentes,  0, "parcela=1 pendentes=0 (0 elegíveis)");
    assert.equal(p1!.elegiveis,  0, "parcela=1 elegiveis=0");

    // parcela=2 toda zerada
    const p2 = rows.find((r) => r.parcela === 2);
    assert.ok(p2, "linha parcela=2 deve existir");
    assert.equal(p2!.enviadas,   0, "parcela=2 enviadas=0");
    assert.equal(p2!.aprovadas,  0, "parcela=2 aprovadas=0");
    assert.equal(p2!.pagas,      0, "parcela=2 pagas=0");
    assert.equal(p2!.devolvidas, 0, "parcela=2 devolvidas=0");
    assert.equal(p2!.pendentes,  0, "parcela=2 pendentes=0 (0 elegíveis)");
    assert.equal(p2!.elegiveis,  0, "parcela=2 elegiveis=0");
  } finally {
    await limpar({ folhaId });
  }
});

// ---------------------------------------------------------------------------
// Teste 2 — conta corretamente por estado
//
// Cenário: folha com 3 linhas elegíveis (avos=12):
//   - Linha A: 1ª parcela com status='enviada'
//   - Linha B: 1ª parcela com status='enviada'
//   - Linha C: 1ª parcela com status='aprovada'
//   - Nenhuma 2ª parcela inserida
//
// Esperado:
//   parcela=1 → enviadas=2, aprovadas=1, pagas=0, devolvidas=0, pendentes=0, elegiveis=3
//   parcela=2 → enviadas=0, aprovadas=0, pagas=0, devolvidas=0, pendentes=3, elegiveis=3
//
// RED proof: sem o COUNT FILTER correto por status, as contagens estariam
//   erradas (ex: aprovadas=0 em vez de 1). Sem o GREATEST(0, …), pendentes
//   poderia ser negativo quando todas as linhas estão em algum estado.
// ---------------------------------------------------------------------------

test("conta corretamente por estado: 2 enviadas + 1 aprovada na 1a, 0 na 2a", async () => {
  const ANO = 2032;
  const folhaId = await criarFolha13(ANO);
  const fpIds: string[] = [];
  const linhaIds: string[] = [];
  try {
    // 3 linhas elegíveis (avos=12)
    const linhaA = await criarLinha13(folhaId, COLAB_A, 12, 41);
    linhaIds.push(linhaA);
    const linhaB = await criarLinha13(folhaId, COLAB_B, 12, 42);
    linhaIds.push(linhaB);

    const linhaC = await criarLinha13(folhaId, COLAB_C, 12, 43);
    linhaIds.push(linhaC);

    // 1ª parcela — linha A: enviada (compMes=11 pra não colidir com outras)
    const fp1 = await inserirFolhaPagamento({
      colaboradorId: COLAB_A,
      linhaId: linhaA,
      tipo: "decimo_terceiro_1a_parcela",
      status: "enviada",
      compAno: ANO,
      compMes: 11,
    });
    fpIds.push(fp1);

    // 1ª parcela — linha B: enviada (compMes=11 pra COLAB_B — sem colisão)
    const fp2 = await inserirFolhaPagamento({
      colaboradorId: COLAB_B,
      linhaId: linhaB,
      tipo: "decimo_terceiro_1a_parcela",
      status: "enviada",
      compAno: ANO,
      compMes: 11,
    });
    fpIds.push(fp2);

    // 1ª parcela — linha C: aprovada (COLAB_C, compMes=11 — sem colisão)
    const fp3 = await inserirFolhaPagamento({
      colaboradorId: COLAB_C,
      linhaId: linhaC,
      tipo: "decimo_terceiro_1a_parcela",
      status: "aprovada",
      compAno: ANO,
      compMes: 11,
    });
    fpIds.push(fp3);

    // Verificar contagens
    const rows = await chamarProgresso(folhaId);
    assert.equal(rows.length, 2, "deve retornar exatamente 2 linhas");

    const p1 = rows.find((r) => r.parcela === 1);
    assert.ok(p1, "linha parcela=1 deve existir");
    assert.equal(p1!.enviadas,   2, "parcela=1 enviadas=2");
    assert.equal(p1!.aprovadas,  1, "parcela=1 aprovadas=1");
    assert.equal(p1!.pagas,      0, "parcela=1 pagas=0");
    assert.equal(p1!.devolvidas, 0, "parcela=1 devolvidas=0");
    assert.equal(p1!.pendentes,  0, "parcela=1 pendentes=0 (3 de 3 em algum estado)");
    assert.equal(p1!.elegiveis,  3, "parcela=1 elegiveis=3");

    const p2 = rows.find((r) => r.parcela === 2);
    assert.ok(p2, "linha parcela=2 deve existir");
    assert.equal(p2!.enviadas,   0, "parcela=2 enviadas=0");
    assert.equal(p2!.aprovadas,  0, "parcela=2 aprovadas=0");
    assert.equal(p2!.pagas,      0, "parcela=2 pagas=0");
    assert.equal(p2!.devolvidas, 0, "parcela=2 devolvidas=0");
    assert.equal(p2!.pendentes,  3, "parcela=2 pendentes=3 (nenhuma 2ª enviada)");
    assert.equal(p2!.elegiveis,  3, "parcela=2 elegiveis=3");
  } finally {
    await limpar({ fpIds, linhaIds, folhaId });
  }
});
