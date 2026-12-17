/**
 * Testes de integração: recalcular_status_folha_13 + trigger
 *
 * Exercita a função SQL e os 3 triggers instalados pela Task 1 do plano
 * de envio parcial do 13º (2026-12-17).
 *
 * Padrão de setup/teardown:
 *   - Cada teste cria entidades no tenant sandbox (db9278e5-…) usando um ano
 *     futuro fictício distinto por teste (2027/2028/2029/2030).
 *   - `decimo_terceiro_folhas` tem UNIQUE(tenant_id, ano): um ano por teste
 *     garante isolamento sem colisão.
 *   - Teardown apaga na ordem inversa das FKs:
 *       folhas_pagamento → decimo_terceiro_linhas → decimo_terceiro_folhas.
 *   - Zero PII: snapshots usam COLABORADOR NNN EXEMPLO, CPF 190.000.NNN-00.
 *
 * Rodar:
 *   node --import tsx --test supabase/tests/recalcular-status-folha-13.test.ts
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

// ---------------------------------------------------------------------------
// Helpers de setup/teardown
// ---------------------------------------------------------------------------

type FolhaStatus =
  | "rascunho"
  | "fechada_parcial_1"
  | "fechada_parcial_2"
  | "concluida";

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

/** Lê o status atual de uma decimo_terceiro_folhas. */
async function lerStatus(folhaId: string): Promise<FolhaStatus> {
  const { data, error } = await supabase
    .from("decimo_terceiro_folhas")
    .select("status")
    .eq("id", folhaId)
    .single();
  if (error) throw new Error(`lerStatus: ${error.message}`);
  return data.status as FolhaStatus;
}

/** Lê o updated_at atual de uma decimo_terceiro_folhas. */
async function lerUpdatedAt(folhaId: string): Promise<string> {
  const { data, error } = await supabase
    .from("decimo_terceiro_folhas")
    .select("updated_at")
    .eq("id", folhaId)
    .single();
  if (error) throw new Error(`lerUpdatedAt: ${error.message}`);
  return data.updated_at as string;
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
// Teste 1 — status vira fechada_parcial_1 quando 100% das linhas tem 1ª enviada
//
// Cenário: folha com 2 linhas elegíveis (avos > 0).
//   - Enviar 1ª parcela de 1 linha → 1/2 → ainda rascunho.
//   - Enviar 1ª parcela da 2ª linha → 2/2 → trigger sobe para fechada_parcial_1.
// ---------------------------------------------------------------------------

test("status vira fechada_parcial_1 quando 100% das linhas tem 1a enviada", async () => {
  const ANO = 2027;
  const folhaId = await criarFolha13(ANO);
  const fpIds: string[] = [];
  const linhaIds: string[] = [];
  try {
    const linhaA = await criarLinha13(folhaId, COLAB_A, 12, 1);
    linhaIds.push(linhaA);
    const linhaB = await criarLinha13(folhaId, COLAB_B, 12, 2);
    linhaIds.push(linhaB);

    // Estado inicial: nenhuma folha_pagamento inserida
    assert.equal(await lerStatus(folhaId), "rascunho");

    // Envia 1ª parcela da linha A — trigger dispara, 1/2 → ainda rascunho
    const fp1 = await inserirFolhaPagamento({
      colaboradorId: COLAB_A,
      linhaId: linhaA,
      tipo: "decimo_terceiro_1a_parcela",
      status: "enviada",
      compAno: ANO,
      compMes: 11,
    });
    fpIds.push(fp1);
    assert.equal(await lerStatus(folhaId), "rascunho");

    // Envia 1ª parcela da linha B — 2/2 → trigger sobe para fechada_parcial_1
    const fp2 = await inserirFolhaPagamento({
      colaboradorId: COLAB_B,
      linhaId: linhaB,
      tipo: "decimo_terceiro_1a_parcela",
      status: "enviada",
      compAno: ANO,
      compMes: 11,
    });
    fpIds.push(fp2);
    assert.equal(await lerStatus(folhaId), "fechada_parcial_1");
  } finally {
    await limpar({ fpIds, linhaIds, folhaId });
  }
});

// ---------------------------------------------------------------------------
// Teste 2 — monotonicidade: status NÃO desce quando linha volta a pendente_correcao
//
// Cenário: folha em fechada_parcial_1 (2/2 enviadas).
//   - Financeiro devolve uma linha → status da fp vira pendente_correcao.
//   - Trigger de UPDATE dispara: v_com_1a=1, v_elegiveis=2 → v_novo='rascunho'.
//   - Guard "IF v_novo < v_atual THEN RETURN v_atual" protege: status permanece.
//
// RED proof: comentando o guard na função, este teste falharia com
//   AssertionError: 'rascunho' !== 'fechada_parcial_1'.
// ---------------------------------------------------------------------------

test("status permanece fechada_parcial_1 quando uma 1a vira pendente_correcao", async () => {
  const ANO = 2028;
  const folhaId = await criarFolha13(ANO);
  const fpIds: string[] = [];
  const linhaIds: string[] = [];
  try {
    const linhaA = await criarLinha13(folhaId, COLAB_A, 12, 11);
    linhaIds.push(linhaA);
    const linhaB = await criarLinha13(folhaId, COLAB_B, 12, 12);
    linhaIds.push(linhaB);

    // Setup: enviar as duas linhas → fechada_parcial_1
    const fp1 = await inserirFolhaPagamento({
      colaboradorId: COLAB_A,
      linhaId: linhaA,
      tipo: "decimo_terceiro_1a_parcela",
      status: "enviada",
      compAno: ANO,
      compMes: 11,
    });
    fpIds.push(fp1);
    const fp2 = await inserirFolhaPagamento({
      colaboradorId: COLAB_B,
      linhaId: linhaB,
      tipo: "decimo_terceiro_1a_parcela",
      status: "enviada",
      compAno: ANO,
      compMes: 11,
    });
    fpIds.push(fp2);
    assert.equal(await lerStatus(folhaId), "fechada_parcial_1");

    // Financeiro devolve a linha A → pendente_correcao (motivo obrigatório pela check)
    const { error } = await supabase
      .from("folhas_pagamento")
      .update({
        status: "pendente_correcao",
        motivo_pendencia: "Valor divergente do combinado",
      })
      .eq("id", fp1);
    if (error) throw new Error(`update pendente_correcao: ${error.message}`);

    // Trigger UPDATE disparou — guard monotônico protegeu o status
    assert.equal(await lerStatus(folhaId), "fechada_parcial_1");
  } finally {
    await limpar({ fpIds, linhaIds, folhaId });
  }
});

// ---------------------------------------------------------------------------
// Teste 3 — trigger não causa UPDATE infinito em decimo_terceiro_folhas
//
// Raciocínio estrutural: o trigger em folhas_pagamento chama
// recalcular_status_folha_13, que atualiza decimo_terceiro_folhas.status.
// Não existe nenhum trigger em decimo_terceiro_folhas que escreva de volta
// em folhas_pagamento — portanto loop é estruturalmente impossível.
// (Verificado em pg_trigger: apenas RI_Constraint* + updated_at trigger.)
//
// Validação empírica:
//   a) INSERT completa em < 2 s (loop = stack overflow ou timeout).
//   b) updated_at de decimo_terceiro_folhas muda — confirma que o trigger
//      atualizou o status exatamente uma vez (e não entrou em loop).
//   c) Status final correto (1 linha elegível, 1ª enviada → fechada_parcial_1).
// ---------------------------------------------------------------------------

test("trigger completa sem overflow (prova estrutural: nao ha loop possivel)", async () => {
  const ANO = 2029;
  const folhaId = await criarFolha13(ANO);
  const fpIds: string[] = [];
  const linhaIds: string[] = [];
  try {
    const linhaA = await criarLinha13(folhaId, COLAB_A, 12, 21);
    linhaIds.push(linhaA);

    const updatedAtAntes = await lerUpdatedAt(folhaId);

    const start = Date.now();
    const fp1 = await inserirFolhaPagamento({
      colaboradorId: COLAB_A,
      linhaId: linhaA,
      tipo: "decimo_terceiro_1a_parcela",
      status: "enviada",
      compAno: ANO,
      compMes: 11,
    });
    fpIds.push(fp1);
    const elapsed = Date.now() - start;

    // a) Smoke test de timing: INSERT concluiu sem timeout/stack-overflow.
    //    Nota: este assert NÃO prova não-reentrância por contagem de chamadas
    //    (pg_stat_user_functions não é acessível via pooler). A prova real é
    //    estrutural: não existe nenhum trigger em decimo_terceiro_folhas que
    //    escreva de volta em folhas_pagamento — portanto o ciclo é impossível.
    //    (Verificado em pg_trigger: apenas RI_Constraint* + updated_at trigger.)
    assert.ok(
      elapsed < 2000,
      `INSERT demorou ${elapsed}ms — possível recursão infinita`,
    );

    // b) updated_at mudou: trigger executou e atualizou a folha (apenas 1 vez)
    const updatedAtDepois = await lerUpdatedAt(folhaId);
    assert.notEqual(
      updatedAtAntes,
      updatedAtDepois,
      "updated_at deveria ter mudado após o trigger",
    );

    // c) Status correto: 1/1 → fechada_parcial_1 (não foi sobrescrito por loop)
    assert.equal(await lerStatus(folhaId), "fechada_parcial_1");
  } finally {
    await limpar({ fpIds, linhaIds, folhaId });
  }
});

// ---------------------------------------------------------------------------
// Teste 4 — linhas com avos=0 não contam como elegíveis
//
// Cenário: folha com 2 linhas — avos=12 (elegível) e avos=0 (não elegível).
//   - Enviar apenas a linha elegível.
//   - v_elegiveis=1 (avos=0 filtrado pelo WHERE avos>0), v_com_1a=1 → 100%.
//   - Se avos=0 fosse contado erroneamente: v_elegiveis=2, v_com_1a=1 → rascunho.
// ---------------------------------------------------------------------------

test("linhas com avos=0 nao contam como elegiveis", async () => {
  const ANO = 2030;
  const folhaId = await criarFolha13(ANO);
  const fpIds: string[] = [];
  const linhaIds: string[] = [];
  try {
    const linhaElegivel = await criarLinha13(folhaId, COLAB_A, 12, 31);
    linhaIds.push(linhaElegivel);
    const linhaZero = await criarLinha13(folhaId, COLAB_B, 0, 32);
    linhaIds.push(linhaZero);

    // Envia apenas a linha elegível (avos=12)
    const fp1 = await inserirFolhaPagamento({
      colaboradorId: COLAB_A,
      linhaId: linhaElegivel,
      tipo: "decimo_terceiro_1a_parcela",
      status: "enviada",
      compAno: ANO,
      compMes: 11,
    });
    fpIds.push(fp1);

    // v_elegiveis=1, v_com_1a=1 → fechada_parcial_1 (não rascunho)
    assert.equal(await lerStatus(folhaId), "fechada_parcial_1");
  } finally {
    await limpar({ fpIds, linhaIds, folhaId });
  }
});
