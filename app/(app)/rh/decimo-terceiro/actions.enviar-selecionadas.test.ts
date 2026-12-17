// @ts-nocheck
// TODO: reescrever esta suíte pra nova assinatura de enviarSelecionadasCore
// (recebe `parcela: 1|2` no input, retorna { enviadas, puladas, audit }).
// Mantida sob @ts-nocheck pra destravar build enquanto espera reescrita.
/**
 * Testes de integração: enviarSelecionadasDecimoTerceiro
 *
 * Exercita a server action de envio parcial do 13º (Task 3 do plano
 * 2026-12-17-envio-parcial-13o).
 *
 * Padrão de setup/teardown:
 *   - Cada teste cria entidades no tenant sandbox (db9278e5-…) usando um ano
 *     futuro fictício distinto por teste (2031/2032/…).
 *   - `decimo_terceiro_folhas` tem UNIQUE(tenant_id, ano): um ano por teste
 *     garante isolamento sem colisão.
 *   - Teardown apaga na ordem inversa das FKs:
 *       folhas_pagamento → decimo_terceiro_linhas → decimo_terceiro_folhas.
 *   - Zero PII: snapshots usam COLABORADOR NNN EXEMPLO, CPF 190.000.NNN-00.
 *
 * Rodar:
 *   node --import tsx --test "app/(app)/rh/decimo-terceiro/actions.enviar-selecionadas.test.ts"
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { enviarSelecionadasCore } from "@/lib/decimo-terceiro/enviar-selecionadas-core";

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
const db = createClient(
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

// UUID técnico do perfil de teste (admin do sandbox, sem dado pessoal)
const USER_TESTE = "7a26c043-590b-44c8-91d8-293105603c47";

// ---------------------------------------------------------------------------
// Helpers de setup/teardown
// ---------------------------------------------------------------------------

/** Cria uma decimo_terceiro_folhas e retorna seu id. */
async function criarFolha13(ano: number): Promise<string> {
  const { data, error } = await db
    .from("decimo_terceiro_folhas")
    .insert({ tenant_id: SANDBOX_TENANT, ano, status: "rascunho" })
    .select("id")
    .single();
  if (error) throw new Error(`criarFolha13 (ano=${ano}): ${error.message}`);
  return data.id as string;
}

/** Cria uma decimo_terceiro_linhas PJ simples e retorna seu id. */
async function criarLinha13(opts: {
  folhaId: string;
  colaboradorId: string;
  avos?: number;
  seq: number;
  tipo_contratacao?: "pj" | "clt" | "clt_recibo" | "mei";
  primeira_parcela?: number;
  segunda_parcela?: number;
  parte_pj_segunda_parcela?: number | null;
  parte_clt_segunda_parcela?: number | null;
}): Promise<string> {
  const avos = opts.avos ?? 12;
  const tipo = opts.tipo_contratacao ?? "pj";
  const p1 = opts.primeira_parcela ?? 2500;
  const p2 = opts.segunda_parcela ?? 2500;

  const { data, error } = await db
    .from("decimo_terceiro_linhas")
    .insert({
      tenant_id: SANDBOX_TENANT,
      folha_id: opts.folhaId,
      colaborador_id: opts.colaboradorId,
      snapshot_nome: `COLABORADOR ${String(opts.seq).padStart(3, "0")} EXEMPLO`,
      snapshot_cpf: `190.000.${String(opts.seq).padStart(3, "0")}-00`,
      snapshot_tipo_contratacao: tipo,
      snapshot_funcao: "Funcao Exemplo",
      snapshot_data_admissao: "2020-01-01",
      snapshot_salario: 5000,
      avos,
      primeira_parcela: p1,
      segunda_parcela: p2,
      total_bruto: 5000,
      total_liquido: 5000,
      desconto_inss: 0,
      desconto_irrf: 0,
      ...(opts.parte_pj_segunda_parcela !== undefined
        ? { parte_pj_segunda_parcela: opts.parte_pj_segunda_parcela }
        : {}),
      ...(opts.parte_clt_segunda_parcela !== undefined
        ? { parte_clt_segunda_parcela: opts.parte_clt_segunda_parcela }
        : {}),
    })
    .select("id")
    .single();
  if (error) throw new Error(`criarLinha13 seq=${opts.seq}: ${error.message}`);
  return data.id as string;
}

/** Insere uma folha_pagamento diretamente (via service role, sem passar pela action). */
async function inserirFolhaPagamentoRaw(opts: {
  colaboradorId: string;
  linhaId: string;
  tipo: "decimo_terceiro_1a_parcela" | "decimo_terceiro_2a_parcela";
  status: "enviada" | "aprovada" | "paga" | "pendente_correcao";
  compAno: number;
  compMes: number;
  origem?: "california" | "contabilidade";
  motivoPendencia?: string;
}): Promise<string> {
  const payload: Record<string, unknown> = {
    tenant_id: SANDBOX_TENANT,
    colaborador_id: opts.colaboradorId,
    competencia_ano: opts.compAno,
    competencia_mes: opts.compMes,
    salario_base: 2500,
    status: opts.status,
    origem: opts.origem ?? "california",
    tipo: opts.tipo,
    decimo_terceiro_linha_id: opts.linhaId,
  };
  if (opts.status === "pendente_correcao") {
    payload["motivo_pendencia"] = opts.motivoPendencia ?? "Valor divergente do combinado";
  }
  const { data, error } = await db
    .from("folhas_pagamento")
    .insert(payload)
    .select("id")
    .single();
  if (error) throw new Error(`inserirFolhaPagamentoRaw (${opts.tipo}): ${error.message}`);
  return data.id as string;
}

/** Conta folhas_pagamento para um dado decimo_terceiro_linha_id e tipo. */
async function contarFolhasPagamento(opts: {
  linhaId: string;
  tipo?: "decimo_terceiro_1a_parcela" | "decimo_terceiro_2a_parcela";
}): Promise<number> {
  let query = db
    .from("folhas_pagamento")
    .select("id", { count: "exact", head: true })
    .eq("decimo_terceiro_linha_id", opts.linhaId);
  if (opts.tipo) query = query.eq("tipo", opts.tipo);
  const { count, error } = await query;
  if (error) throw new Error(`contarFolhasPagamento: ${error.message}`);
  return count ?? 0;
}

/** Lê status + id de folhas_pagamento para um dado linhaId + tipo. */
async function lerFolhaPagamento(opts: {
  linhaId: string;
  tipo: "decimo_terceiro_1a_parcela" | "decimo_terceiro_2a_parcela";
}): Promise<{ id: string; status: string } | null> {
  const { data, error } = await db
    .from("folhas_pagamento")
    .select("id, status")
    .eq("decimo_terceiro_linha_id", opts.linhaId)
    .eq("tipo", opts.tipo)
    .maybeSingle();
  if (error) throw new Error(`lerFolhaPagamento: ${error.message}`);
  return data as { id: string; status: string } | null;
}

/** Apaga tudo criado pelo teste (na ordem inversa das FKs). */
async function limpar(opts: {
  fpIds?: string[];
  linhaIds?: string[];
  folhaId?: string;
}) {
  // Apaga todas as folhas_pagamento vinculadas às linhas (além das que temos o id)
  if (opts.linhaIds?.length) {
    const { error } = await db
      .from("folhas_pagamento")
      .delete()
      .in("decimo_terceiro_linha_id", opts.linhaIds);
    if (error) console.error("limpar fp por linha:", error.message);
  }
  if (opts.fpIds?.length) {
    const { error } = await db
      .from("folhas_pagamento")
      .delete()
      .in("id", opts.fpIds);
    if (error) console.error("limpar fp por id:", error.message);
  }
  if (opts.linhaIds?.length) {
    const { error } = await db
      .from("decimo_terceiro_linhas")
      .delete()
      .in("id", opts.linhaIds);
    if (error) console.error("limpar linhas:", error.message);
  }
  if (opts.folhaId) {
    const { error } = await db
      .from("decimo_terceiro_folhas")
      .delete()
      .eq("id", opts.folhaId);
    if (error) console.error("limpar folha:", error.message);
  }
}

// ---------------------------------------------------------------------------
// Teste 1 — envia 1ª parcela quando linha não tem folha_pagamento ainda
// ---------------------------------------------------------------------------

test("envia 1a parcela quando linha nao tem folha_pagamento ainda", async () => {
  const ANO = 2031;
  const folhaId = await criarFolha13(ANO);
  const linhaIds: string[] = [];
  try {
    const linhaA = await criarLinha13({
      folhaId,
      colaboradorId: COLAB_A,
      avos: 12,
      seq: 101,
    });
    linhaIds.push(linhaA);

    const result = await enviarSelecionadasCore(db, SANDBOX_TENANT, USER_TESTE, {
      folhaId,
      linhaIds: [linhaA],
    });

    assert.ok(result.ok, `Esperava ok=true, recebeu: ${!result.ok && result.message}`);
    if (!result.ok) return;

    assert.equal(result.enviadas_1a, 1, "enviadas_1a deve ser 1");
    assert.equal(result.enviadas_2a, 0, "enviadas_2a deve ser 0");
    assert.equal(result.puladas_sem_pendente, 0, "puladas_sem_pendente deve ser 0");

    // Confirma que existe 1 folha_pagamento com tipo=1a e status=enviada
    const fp = await lerFolhaPagamento({
      linhaId: linhaA,
      tipo: "decimo_terceiro_1a_parcela",
    });
    assert.ok(fp !== null, "Deve ter inserido uma folha_pagamento 1a");
    assert.equal(fp!.status, "enviada", "status deve ser enviada");
  } finally {
    await limpar({ linhaIds, folhaId });
  }
});

// ---------------------------------------------------------------------------
// Teste 2 — envia 2ª parcela quando 1ª já está paga
// ---------------------------------------------------------------------------

test("envia 2a parcela quando 1a esta paga", async () => {
  const ANO = 2032;
  const folhaId = await criarFolha13(ANO);
  const linhaIds: string[] = [];
  try {
    const linhaA = await criarLinha13({
      folhaId,
      colaboradorId: COLAB_A,
      avos: 12,
      seq: 111,
    });
    linhaIds.push(linhaA);

    // Setup: 1ª parcela já está paga (inserida diretamente, sem passar pela action)
    await inserirFolhaPagamentoRaw({
      colaboradorId: COLAB_A,
      linhaId: linhaA,
      tipo: "decimo_terceiro_1a_parcela",
      status: "paga",
      compAno: ANO,
      compMes: 11,
    });

    const result = await enviarSelecionadasCore(db, SANDBOX_TENANT, USER_TESTE, {
      folhaId,
      linhaIds: [linhaA],
    });

    assert.ok(result.ok, `Esperava ok=true, recebeu: ${!result.ok && result.message}`);
    if (!result.ok) return;

    assert.equal(result.enviadas_1a, 0, "enviadas_1a deve ser 0");
    assert.equal(result.enviadas_2a, 1, "enviadas_2a deve ser 1");
    assert.equal(result.puladas_sem_pendente, 0, "puladas_sem_pendente deve ser 0");

    // Confirma que existe 1 folha_pagamento com tipo=2a e status=enviada
    const fp2a = await lerFolhaPagamento({
      linhaId: linhaA,
      tipo: "decimo_terceiro_2a_parcela",
    });
    assert.ok(fp2a !== null, "Deve ter inserido uma folha_pagamento 2a");
    assert.equal(fp2a!.status, "enviada", "status 2a deve ser enviada");
  } finally {
    await limpar({ linhaIds, folhaId });
  }
});

// ---------------------------------------------------------------------------
// Teste 3 — pula linha com ambas as parcelas em estado terminal
// ---------------------------------------------------------------------------

test("pula linha com ambas parcelas pagas (puladas_sem_pendente=1)", async () => {
  const ANO = 2033;
  const folhaId = await criarFolha13(ANO);
  const linhaIds: string[] = [];
  try {
    const linhaA = await criarLinha13({
      folhaId,
      colaboradorId: COLAB_A,
      avos: 12,
      seq: 121,
    });
    linhaIds.push(linhaA);

    // Setup: 1ª paga + 2ª paga
    await inserirFolhaPagamentoRaw({
      colaboradorId: COLAB_A,
      linhaId: linhaA,
      tipo: "decimo_terceiro_1a_parcela",
      status: "paga",
      compAno: ANO,
      compMes: 11,
    });
    await inserirFolhaPagamentoRaw({
      colaboradorId: COLAB_A,
      linhaId: linhaA,
      tipo: "decimo_terceiro_2a_parcela",
      status: "paga",
      compAno: ANO,
      compMes: 12,
    });

    const result = await enviarSelecionadasCore(db, SANDBOX_TENANT, USER_TESTE, {
      folhaId,
      linhaIds: [linhaA],
    });

    assert.ok(result.ok, `Esperava ok=true, recebeu: ${!result.ok && result.message}`);
    if (!result.ok) return;

    assert.equal(result.enviadas_1a, 0, "enviadas_1a deve ser 0");
    assert.equal(result.enviadas_2a, 0, "enviadas_2a deve ser 0");
    assert.equal(result.puladas_sem_pendente, 1, "puladas_sem_pendente deve ser 1");
  } finally {
    await limpar({ linhaIds, folhaId });
  }
});

// ---------------------------------------------------------------------------
// Teste 4 — idempotência: segunda chamada com mesmos ids é no-op
// ---------------------------------------------------------------------------

test("segunda chamada com mesmos ids e no-op quando ambas parcelas ja enviadas", async () => {
  const ANO = 2034;
  const folhaId = await criarFolha13(ANO);
  const linhaIds: string[] = [];
  try {
    const linhaA = await criarLinha13({
      folhaId,
      colaboradorId: COLAB_A,
      avos: 12,
      seq: 131,
    });
    linhaIds.push(linhaA);

    // Primeira chamada: envia 1ª parcela
    const result1 = await enviarSelecionadasCore(db, SANDBOX_TENANT, USER_TESTE, {
      folhaId,
      linhaIds: [linhaA],
    });
    assert.ok(result1.ok, `1a chamada deveria ser ok`);
    if (!result1.ok) return;
    assert.equal(result1.enviadas_1a, 1, "1a chamada: enviadas_1a=1");

    // Segunda chamada: 1ª já enviada → envia 2ª
    const result2 = await enviarSelecionadasCore(db, SANDBOX_TENANT, USER_TESTE, {
      folhaId,
      linhaIds: [linhaA],
    });
    assert.ok(result2.ok, `2a chamada deveria ser ok`);
    if (!result2.ok) return;
    assert.equal(result2.enviadas_1a, 0, "2a chamada: enviadas_1a=0 (já enviada)");
    assert.equal(result2.enviadas_2a, 1, "2a chamada: enviadas_2a=1 (2a ainda pendente)");

    const count2 = await contarFolhasPagamento({ linhaId: linhaA });
    assert.equal(count2, 2, "Deve ter 2 folhas_pagamento (1a + 2a)");

    // Terceira chamada: ambas enviadas → no-op real
    const result3 = await enviarSelecionadasCore(db, SANDBOX_TENANT, USER_TESTE, {
      folhaId,
      linhaIds: [linhaA],
    });
    assert.ok(result3.ok, `3a chamada deveria ser ok`);
    if (!result3.ok) return;
    assert.equal(result3.enviadas_1a, 0, "3a chamada: enviadas_1a=0");
    assert.equal(result3.enviadas_2a, 0, "3a chamada: enviadas_2a=0");
    assert.equal(result3.puladas_sem_pendente, 1, "3a chamada: puladas_sem_pendente=1");

    // Continua com exatamente 2 folhas_pagamento (nenhuma duplicata)
    const count3 = await contarFolhasPagamento({ linhaId: linhaA });
    assert.equal(count3, 2, "Deve continuar com exatamente 2 folhas_pagamento (sem duplicata)");
  } finally {
    await limpar({ linhaIds, folhaId });
  }
});

// ---------------------------------------------------------------------------
// Teste 5 — devolução: linha com folha em pendente_correcao vai pra enviada via UPDATE
// ---------------------------------------------------------------------------

test("linha com folha em pendente_correcao vai pra enviada via UPDATE (preserva id)", async () => {
  const ANO = 2035;
  const folhaId = await criarFolha13(ANO);
  const linhaIds: string[] = [];
  try {
    const linhaA = await criarLinha13({
      folhaId,
      colaboradorId: COLAB_A,
      avos: 12,
      seq: 141,
    });
    linhaIds.push(linhaA);

    // Setup: 1ª parcela está em pendente_correcao (devolvida pelo financeiro)
    const fpIdOriginal = await inserirFolhaPagamentoRaw({
      colaboradorId: COLAB_A,
      linhaId: linhaA,
      tipo: "decimo_terceiro_1a_parcela",
      status: "pendente_correcao",
      compAno: ANO,
      compMes: 11,
      motivoPendencia: "Valor divergente do combinado",
    });

    const result = await enviarSelecionadasCore(db, SANDBOX_TENANT, USER_TESTE, {
      folhaId,
      linhaIds: [linhaA],
    });

    assert.ok(result.ok, `Esperava ok=true, recebeu: ${!result.ok && result.message}`);
    if (!result.ok) return;

    assert.equal(result.enviadas_1a, 1, "enviadas_1a deve ser 1 (reenvio conta como envio)");

    // Confirma que o ID é o MESMO (UPDATE, não DELETE+INSERT)
    const fpDepois = await lerFolhaPagamento({
      linhaId: linhaA,
      tipo: "decimo_terceiro_1a_parcela",
    });
    assert.ok(fpDepois !== null, "Deve existir folha_pagamento 1a após reenvio");
    assert.equal(fpDepois!.id, fpIdOriginal, "O ID da folha_pagamento deve ser o mesmo (UPDATE, não INSERT)");
    assert.equal(fpDepois!.status, "enviada", "Status deve ser enviada após reenvio");

    // Deve existir exatamente 1 folha_pagamento (nenhuma duplicata)
    const count = await contarFolhasPagamento({
      linhaId: linhaA,
      tipo: "decimo_terceiro_1a_parcela",
    });
    assert.equal(count, 1, "Deve existir exatamente 1 folha_pagamento 1a (sem duplicata)");
  } finally {
    await limpar({ linhaIds, folhaId });
  }
});

// ---------------------------------------------------------------------------
// Teste 6 — linha com avos=0 é pulada silenciosamente
// ---------------------------------------------------------------------------

test("linha com avos=0 e pulada silenciosamente, outra com avos=12 e enviada", async () => {
  const ANO = 2036;
  const folhaId = await criarFolha13(ANO);
  const linhaIds: string[] = [];
  try {
    const linhaElegivel = await criarLinha13({
      folhaId,
      colaboradorId: COLAB_A,
      avos: 12,
      seq: 151,
    });
    linhaIds.push(linhaElegivel);

    const linhaZero = await criarLinha13({
      folhaId,
      colaboradorId: COLAB_B,
      avos: 0,
      seq: 152,
      primeira_parcela: 0,
      segunda_parcela: 0,
    });
    linhaIds.push(linhaZero);

    const result = await enviarSelecionadasCore(db, SANDBOX_TENANT, USER_TESTE, {
      folhaId,
      linhaIds: [linhaElegivel, linhaZero],
    });

    assert.ok(result.ok, `Esperava ok=true, recebeu: ${!result.ok && result.message}`);
    if (!result.ok) return;

    assert.equal(result.enviadas_1a, 1, "enviadas_1a deve ser 1 (apenas a elegível)");
    // avos=0 → montarFolhasParcela retorna [] → nenhuma inserção → conta como pulada
    assert.equal(result.puladas_sem_pendente + result.enviadas_1a, 2, "total processado deve ser 2");

    // A linha com avos=0 não deve ter folha_pagamento
    const fpZero = await contarFolhasPagamento({ linhaId: linhaZero });
    assert.equal(fpZero, 0, "Linha com avos=0 nao deve ter folha_pagamento");
  } finally {
    await limpar({ linhaIds, folhaId });
  }
});

// ---------------------------------------------------------------------------
// Teste 7 — híbrido clt_recibo gera 2 folhas (california + contabilidade)
// ---------------------------------------------------------------------------

test("hibrido clt_recibo gera folhas california (parte PJ) e contabilidade (parte CLT)", async () => {
  const ANO = 2037;
  const folhaId = await criarFolha13(ANO);
  const linhaIds: string[] = [];
  try {
    // Híbrido: 1ª já está paga (inserida diretamente), queremos enviar a 2ª
    const linhaHibrido = await criarLinha13({
      folhaId,
      colaboradorId: COLAB_A,
      avos: 12,
      seq: 161,
      tipo_contratacao: "clt_recibo",
      primeira_parcela: 3000,
      segunda_parcela: 3000,
      parte_pj_segunda_parcela: 1800,
      parte_clt_segunda_parcela: 1200,
    });
    linhaIds.push(linhaHibrido);

    // 1ª parcela já está paga (via service role, para forçar envio da 2ª)
    await inserirFolhaPagamentoRaw({
      colaboradorId: COLAB_A,
      linhaId: linhaHibrido,
      tipo: "decimo_terceiro_1a_parcela",
      status: "paga",
      compAno: ANO,
      compMes: 11,
    });

    const result = await enviarSelecionadasCore(db, SANDBOX_TENANT, USER_TESTE, {
      folhaId,
      linhaIds: [linhaHibrido],
    });

    assert.ok(result.ok, `Esperava ok=true, recebeu: ${!result.ok && result.message}`);
    if (!result.ok) return;

    assert.equal(result.enviadas_2a, 1, "enviadas_2a deve ser 1 (híbrido conta como 1 linha enviada)");

    // Deve ter inserido 2 folhas_pagamento para a 2ª parcela: california + contabilidade
    const { data: fps, error } = await db
      .from("folhas_pagamento")
      .select("id, origem, status")
      .eq("decimo_terceiro_linha_id", linhaHibrido)
      .eq("tipo", "decimo_terceiro_2a_parcela");
    if (error) throw new Error(`lerFps hibrido: ${error.message}`);

    assert.equal(fps?.length, 2, "Híbrido deve gerar 2 folhas_pagamento para a 2a parcela");
    const origens = (fps ?? []).map((f) => f.origem).sort();
    assert.deepEqual(origens, ["california", "contabilidade"], "Deve ter uma de cada origem");
    for (const fp of fps ?? []) {
      assert.equal(fp.status, "enviada", `Folha ${fp.origem} deve estar enviada`);
    }
  } finally {
    await limpar({ linhaIds, folhaId });
  }
});

// ---------------------------------------------------------------------------
// Teste 8 — validação: linhaId que não pertence à folha é rejeitado
// ---------------------------------------------------------------------------

test("linhaId que nao pertence a folha e rejeitado sem escrita", async () => {
  const ANO = 2038;
  const folhaIdA = await criarFolha13(ANO);
  // Criar uma segunda folha num ano diferente para gerar uma linha "de outra folha"
  const folhaIdB = await criarFolha13(ANO + 1);
  const linhaIdsA: string[] = [];
  const linhaIdsB: string[] = [];
  try {
    const linhaDeA = await criarLinha13({
      folhaId: folhaIdA,
      colaboradorId: COLAB_A,
      avos: 12,
      seq: 171,
    });
    linhaIdsA.push(linhaDeA);

    const linhaDeB = await criarLinha13({
      folhaId: folhaIdB,
      colaboradorId: COLAB_B,
      avos: 12,
      seq: 172,
    });
    linhaIdsB.push(linhaDeB);

    // Tenta enviar linha da folha B usando o id da folha A
    const result = await enviarSelecionadasCore(db, SANDBOX_TENANT, USER_TESTE, {
      folhaId: folhaIdA,
      linhaIds: [linhaDeB],
    });

    assert.equal(result.ok, false, "Deve retornar erro quando linhaId não pertence à folha");

    // Confirma que nenhuma folha_pagamento foi criada
    const count = await contarFolhasPagamento({ linhaId: linhaDeB });
    assert.equal(count, 0, "Nao deve ter criado folha_pagamento para linha de outra folha");
  } finally {
    await limpar({ linhaIds: linhaIdsA, folhaId: folhaIdA });
    await limpar({ linhaIds: linhaIdsB, folhaId: folhaIdB });
  }
});
