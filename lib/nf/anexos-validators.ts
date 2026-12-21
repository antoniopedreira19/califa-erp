/**
 * Lógica pura de validação e resolução de escopo para NF de colaborador.
 *
 * Sem importações de Next.js, React, Supabase server ou qualquer módulo com
 * efeitos colaterais — pode ser importada em testes Node.js sem mocks adicionais.
 *
 * `anexos-actions.ts` importa deste módulo e injeta o client real de Supabase.
 */

import type { NfAnexoEscopo } from "@/lib/nf/anexos-escopo";

// ---------------------------------------------------------------------------
// Tipos públicos
// ---------------------------------------------------------------------------

export interface EscopoResolvido {
  colaboradorId: string;
  competenciaAno: number;
  competenciaMes: number;
}

/**
 * Subconjunto mínimo do client Supabase usado pelos resolvers.
 * Definido estruturalmente para permitir DI em testes sem importar o módulo
 * server do Supabase.
 *
 * `maybeSingle` retorna `any` pois o tipo real é `PostgrestBuilder` (não um
 * `Promise` plain) — a interface é suficientemente larga para aceitar ambos.
 */
export interface SupabaseQueryClient {
  from(table: string): any;
}

// ---------------------------------------------------------------------------
// Resolvers (aceitam cliente via parâmetro — testável por injeção)
// ---------------------------------------------------------------------------

export async function resolverFolhaMensal(
  supabase: SupabaseQueryClient,
  tenantId: string,
  escopoId: string,
): Promise<EscopoResolvido | null> {
  const { data } = await supabase
    .from("folhas_pagamento")
    .select("colaborador_id, competencia_ano, competencia_mes")
    .eq("id", escopoId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (!data) return null;
  return {
    colaboradorId: data.colaborador_id as string,
    competenciaAno: data.competencia_ano as number,
    competenciaMes: data.competencia_mes as number,
  };
}

export async function resolverFeriasLancamento(
  supabase: SupabaseQueryClient,
  tenantId: string,
  escopoId: string,
): Promise<EscopoResolvido | null> {
  const { data } = await supabase
    .from("colaboradores_ferias_lancamentos")
    .select("colaborador_id, data_inicio")
    .eq("id", escopoId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (!data) return null;
  const d = new Date(data.data_inicio as string);
  return {
    colaboradorId: data.colaborador_id as string,
    competenciaAno: d.getUTCFullYear(),
    competenciaMes: d.getUTCMonth() + 1,
  };
}

/** Resolves decimo_terceiro_linhas; join via select string retorna objeto aninhado. */
export async function resolverDecimoTerceiroLinha(
  supabase: SupabaseQueryClient,
  tenantId: string,
  escopoId: string,
  escopo: "decimo_terceiro_p1" | "decimo_terceiro_p2",
): Promise<EscopoResolvido | null> {
  // O join Supabase retorna `decimo_terceiro_folhas` como objeto aninhado.
  // A interface SupabaseQueryClient usa `Record<string,unknown>`, então o cast
  // para `any` aqui é necessário — o schema garante a FK.
  const { data } = await supabase
    .from("decimo_terceiro_linhas")
    .select("colaborador_id, folha_id, decimo_terceiro_folhas!inner(ano)")
    .eq("id", escopoId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (!data) return null;
  const folha = (data as any).decimo_terceiro_folhas as { ano: number } | null;
  if (!folha) return null;
  return {
    colaboradorId: data.colaborador_id as string,
    competenciaAno: folha.ano,
    competenciaMes: escopo === "decimo_terceiro_p1" ? 11 : 12,
  };
}

export async function resolverEscopo(
  supabase: SupabaseQueryClient,
  tenantId: string,
  escopoTipo: NfAnexoEscopo,
  escopoId: string,
): Promise<EscopoResolvido | null> {
  switch (escopoTipo) {
    case "folha_mensal":
      return resolverFolhaMensal(supabase, tenantId, escopoId);
    case "ferias_usufruto":
    case "ferias_abono":
      return resolverFeriasLancamento(supabase, tenantId, escopoId);
    case "decimo_terceiro_p1":
    case "decimo_terceiro_p2":
      return resolverDecimoTerceiroLinha(supabase, tenantId, escopoId, escopoTipo);
    case "decimo_terceiro_adiantamento":
      return resolverDecimoTerceiroAdiantamento(supabase, tenantId, escopoId);
    case "rescisao":
      return resolverRescisao(supabase, tenantId, escopoId);
    case "bonus":
      return resolverBonus(supabase, tenantId, escopoId);
  }
}

/**
 * Resolve escopo de bônus a partir do `bonus_linhas.id` (que é o escopo_id
 * usado em `vw_nf_pendentes_colaborador`).
 *
 * IMPORTANTE: NÃO consulta `bonus_linhas` direto — a RLS dessa tabela é
 * `admin OR rh` e o colaborador (quem chama no fluxo de anexar NF) não tem
 * acesso. A lookup vai por `folhas_pagamento.bonus_linha_id`, que tem
 * policy que libera o colaborador dono + já carrega `colaborador_id` e
 * `competencia_ano/mes` diretos.
 *
 * Só retorna linhas que já foram enviadas pro financeiro (quando existe
 * row em `folhas_pagamento` com `tipo='bonus'`). Bônus em rascunho não é
 * visível pelo quadro do colaborador — portanto não deveria gerar anexo.
 */
export async function resolverBonus(
  supabase: SupabaseQueryClient,
  tenantId: string,
  escopoId: string,
): Promise<EscopoResolvido | null> {
  const { data } = await supabase
    .from("folhas_pagamento")
    .select("colaborador_id, competencia_ano, competencia_mes")
    .eq("bonus_linha_id", escopoId)
    .eq("tenant_id", tenantId)
    .eq("tipo", "bonus")
    .maybeSingle();
  if (!data) return null;
  return {
    colaboradorId: data.colaborador_id as string,
    competenciaAno: data.competencia_ano as number,
    competenciaMes: data.competencia_mes as number,
  };
}

export async function resolverRescisao(
  supabase: SupabaseQueryClient,
  tenantId: string,
  escopoId: string,
): Promise<EscopoResolvido | null> {
  const { data } = await supabase
    .from("rescisoes")
    .select("colaborador_id, data_rescisao")
    .eq("id", escopoId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (!data) return null;
  const d = new Date((data.data_rescisao as string) + "T00:00:00");
  return {
    colaboradorId: data.colaborador_id as string,
    competenciaAno: d.getFullYear(),
    competenciaMes: d.getMonth() + 1,
  };
}

export async function resolverDecimoTerceiroAdiantamento(
  supabase: SupabaseQueryClient,
  tenantId: string,
  escopoId: string,
): Promise<EscopoResolvido | null> {
  const { data } = await supabase
    .from("decimo_terceiro_adiantamentos")
    .select("colaborador_id, ano")
    .eq("id", escopoId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (!data) return null;
  return {
    colaboradorId: data.colaborador_id as string,
    competenciaAno: data.ano as number,
    competenciaMes: 12,
  };
}

// ---------------------------------------------------------------------------
// Validação pura de acesso (sem I/O)
// ---------------------------------------------------------------------------

/**
 * Verifica se a sessão tem acesso à NF do colaborador.
 *
 * Regra: dono do recurso (`userIdColaborador === userIdSessao`) OU
 * papel com alçada `rh.nf.anexar_qualquer`.
 *
 * Retorna `{ ok: false, message }` quando nenhuma das condições for satisfeita
 * — a mensagem é usada diretamente pela action.
 */
export function validarAcessoAnexo(params: {
  temAlcada: boolean;
  userIdSessao: string;
  userIdColaborador: string | null | undefined;
}): { ok: true } | { ok: false; message: string } {
  if (params.temAlcada) return { ok: true };
  if (params.userIdColaborador && params.userIdColaborador === params.userIdSessao) {
    return { ok: true };
  }
  return { ok: false, message: "Não é o colaborador dono desse escopo." };
}
