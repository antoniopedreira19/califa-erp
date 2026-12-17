"use server";

/**
 * As visões salvas de Contas a Pagar (decisão 328): criar, salvar, renomear,
 * excluir e escolher a que abre primeiro. O RLS só deixa mexer nas próprias.
 *
 * De propósito sem `revalidatePath`: a página é a mais pesada do sistema, e a
 * tela já sabe o que mudou (`use-visoes.ts`).
 */

import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { configDaVisaoSchema, nomeDaVisaoSchema, type ConfigDaVisao } from "@/lib/validations/visao-do-grid";
import { VISOES_DO_SISTEMA, arrumarConfig } from "./visao/modelo";

const TELA = "contas_a_pagar";

type Resultado = { ok: true } | { ok: false; message: string };
type ResultadoDaCriacao = { ok: true; id: string } | { ok: false; message: string };

const SEM_PERMISSAO = { ok: false as const, message: "Você não tem permissão para usar o Contas a Pagar." };
const NAO_ENCONTRADA = { ok: false as const, message: "Esta visão não existe mais. Recarregue a página." };

async function contexto() {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") return null;
  return { supabase: createClient(), tenant_id: session.activeTenant.id, user_id: session.profile.id };
}

function erroDoBanco(acao: string, e: { code?: string; message: string }): { ok: false; message: string } {
  if (e.code === "23505") return { ok: false, message: "Já existe uma visão com esse nome." };
  console.error(`[contas-a-pagar.visoes.${acao}]`, e.message);
  return { ok: false, message: "Não foi possível salvar a visão. Tente de novo em instantes." };
}

/** O nome não repete o de uma visão do sistema (o banco cuida das próprias). */
function nomeDoSistema(nome: string): boolean {
  return VISOES_DO_SISTEMA.some((v) => v.nome.toLowerCase() === nome.toLowerCase());
}

export async function criarVisao(nomeBruto: string, configBruta: ConfigDaVisao): Promise<ResultadoDaCriacao> {
  const ctx = await contexto();
  if (!ctx) return SEM_PERMISSAO;
  const nome = nomeDaVisaoSchema.safeParse(nomeBruto);
  if (!nome.success) return { ok: false, message: nome.error.issues[0].message };
  if (nomeDoSistema(nome.data)) return { ok: false, message: "Já existe uma visão com esse nome." };
  const config = configDaVisaoSchema.safeParse(configBruta);
  if (!config.success) return { ok: false, message: "A configuração da visão é inválida." };

  const { data, error } = await ctx.supabase
    .from("visoes_grid")
    .insert({ tenant_id: ctx.tenant_id, user_id: ctx.user_id, tela: TELA, nome: nome.data, config: arrumarConfig(config.data) })
    .select("id")
    .single();
  if (error) return erroDoBanco("criar", error);
  return { ok: true, id: data.id as string };
}

async function atualizar(id: string, mudanca: { nome?: string; config?: ConfigDaVisao }): Promise<Resultado> {
  const ctx = await contexto();
  if (!ctx) return SEM_PERMISSAO;
  if (!z.string().uuid().safeParse(id).success) return NAO_ENCONTRADA;
  const { data, error } = await ctx.supabase
    .from("visoes_grid")
    .update(mudanca)
    .eq("id", id)
    .eq("tenant_id", ctx.tenant_id)
    .eq("user_id", ctx.user_id)
    .eq("tela", TELA)
    .select("id");
  if (error) return erroDoBanco("atualizar", error);
  return data.length > 0 ? { ok: true } : NAO_ENCONTRADA;
}

export async function salvarVisao(id: string, configBruta: ConfigDaVisao): Promise<Resultado> {
  const config = configDaVisaoSchema.safeParse(configBruta);
  if (!config.success) return { ok: false, message: "A configuração da visão é inválida." };
  return atualizar(id, { config: arrumarConfig(config.data) });
}

export async function renomearVisao(id: string, nomeBruto: string): Promise<Resultado> {
  const nome = nomeDaVisaoSchema.safeParse(nomeBruto);
  if (!nome.success) return { ok: false, message: nome.error.issues[0].message };
  if (nomeDoSistema(nome.data)) return { ok: false, message: "Já existe uma visão com esse nome." };
  return atualizar(id, { nome: nome.data });
}

export async function excluirVisao(id: string): Promise<Resultado> {
  const ctx = await contexto();
  if (!ctx) return SEM_PERMISSAO;
  if (!z.string().uuid().safeParse(id).success) return NAO_ENCONTRADA;
  const { error } = await ctx.supabase
    .from("visoes_grid")
    .delete()
    .eq("id", id)
    .eq("tenant_id", ctx.tenant_id)
    .eq("user_id", ctx.user_id)
    .eq("tela", TELA);
  if (error) {
    console.error("[contas-a-pagar.visoes.excluir]", error.message);
    return { ok: false, message: "Não foi possível excluir a visão. Tente de novo em instantes." };
  }
  return { ok: true };
}

/** A visão que abre primeiro: uma do sistema (a chave) ou uma salva (o id). */
export async function abrirVisaoPorPadrao(id: string): Promise<Resultado> {
  const ctx = await contexto();
  if (!ctx) return SEM_PERMISSAO;
  const sistema = VISOES_DO_SISTEMA.some((v) => v.id === id);
  if (!sistema && !z.string().uuid().safeParse(id).success) return NAO_ENCONTRADA;
  const { error } = await ctx.supabase.from("visoes_grid_padrao").upsert(
    {
      tenant_id: ctx.tenant_id,
      user_id: ctx.user_id,
      tela: TELA,
      visao_id: sistema ? null : id,
      visao_sistema: sistema ? id : null,
    },
    { onConflict: "tenant_id,user_id,tela" },
  );
  if (error) return erroDoBanco("padrao", error);
  return { ok: true };
}
