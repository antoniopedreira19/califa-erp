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
import { TELAS, arrumarConfig, type TelaDeVisoes } from "./visao/modelo";

type IdDaTela = TelaDeVisoes["id"];
const telaDe = (id: IdDaTela) => TELAS.find((x) => x.id === id) ?? null;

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
function nomeDoSistema(tela: TelaDeVisoes, nome: string): boolean {
  return tela.visoes.some((v) => v.nome.toLowerCase() === nome.toLowerCase());
}

export async function criarVisao(idDaTela: IdDaTela, nomeBruto: string, configBruta: ConfigDaVisao): Promise<ResultadoDaCriacao> {
  const ctx = await contexto();
  if (!ctx) return SEM_PERMISSAO;
  const tela = telaDe(idDaTela);
  if (!tela) return NAO_ENCONTRADA;
  const nome = nomeDaVisaoSchema.safeParse(nomeBruto);
  if (!nome.success) return { ok: false, message: nome.error.issues[0].message };
  if (nomeDoSistema(tela, nome.data)) return { ok: false, message: "Já existe uma visão com esse nome." };
  const config = configDaVisaoSchema.safeParse(configBruta);
  if (!config.success) return { ok: false, message: "A configuração da visão é inválida." };

  const { data, error } = await ctx.supabase
    .from("visoes_grid")
    .insert({ tenant_id: ctx.tenant_id, user_id: ctx.user_id, tela: tela.id, nome: nome.data, config: arrumarConfig(config.data) })
    .select("id")
    .single();
  if (error) return erroDoBanco("criar", error);
  return { ok: true, id: data.id as string };
}

async function atualizar(idDaTela: IdDaTela, id: string, mudanca: { nome?: string; config?: ConfigDaVisao }): Promise<Resultado> {
  const ctx = await contexto();
  if (!ctx) return SEM_PERMISSAO;
  if (!telaDe(idDaTela) || !z.string().uuid().safeParse(id).success) return NAO_ENCONTRADA;
  const { data, error } = await ctx.supabase
    .from("visoes_grid")
    .update(mudanca)
    .eq("id", id)
    .eq("tenant_id", ctx.tenant_id)
    .eq("user_id", ctx.user_id)
    .eq("tela", idDaTela)
    .select("id");
  if (error) return erroDoBanco("atualizar", error);
  return data.length > 0 ? { ok: true } : NAO_ENCONTRADA;
}

export async function salvarVisao(idDaTela: IdDaTela, id: string, configBruta: ConfigDaVisao): Promise<Resultado> {
  const config = configDaVisaoSchema.safeParse(configBruta);
  if (!config.success) return { ok: false, message: "A configuração da visão é inválida." };
  return atualizar(idDaTela, id, { config: arrumarConfig(config.data) });
}

export async function renomearVisao(idDaTela: IdDaTela, id: string, nomeBruto: string): Promise<Resultado> {
  const tela = telaDe(idDaTela);
  if (!tela) return NAO_ENCONTRADA;
  const nome = nomeDaVisaoSchema.safeParse(nomeBruto);
  if (!nome.success) return { ok: false, message: nome.error.issues[0].message };
  if (nomeDoSistema(tela, nome.data)) return { ok: false, message: "Já existe uma visão com esse nome." };
  return atualizar(idDaTela, id, { nome: nome.data });
}

export async function excluirVisao(idDaTela: IdDaTela, id: string): Promise<Resultado> {
  const ctx = await contexto();
  if (!ctx) return SEM_PERMISSAO;
  if (!telaDe(idDaTela) || !z.string().uuid().safeParse(id).success) return NAO_ENCONTRADA;
  const { error } = await ctx.supabase
    .from("visoes_grid")
    .delete()
    .eq("id", id)
    .eq("tenant_id", ctx.tenant_id)
    .eq("user_id", ctx.user_id)
    .eq("tela", idDaTela);
  if (error) {
    console.error("[contas-a-pagar.visoes.excluir]", error.message);
    return { ok: false, message: "Não foi possível excluir a visão. Tente de novo em instantes." };
  }
  return { ok: true };
}

/** A visão que abre primeiro: uma do sistema (a chave) ou uma salva (o id). */
export async function abrirVisaoPorPadrao(idDaTela: IdDaTela, id: string): Promise<Resultado> {
  const ctx = await contexto();
  if (!ctx) return SEM_PERMISSAO;
  const tela = telaDe(idDaTela);
  if (!tela) return NAO_ENCONTRADA;
  const sistema = tela.visoes.some((v) => v.id === id);
  if (!sistema && !z.string().uuid().safeParse(id).success) return NAO_ENCONTRADA;
  const { error } = await ctx.supabase.from("visoes_grid_padrao").upsert(
    {
      tenant_id: ctx.tenant_id,
      user_id: ctx.user_id,
      tela: tela.id,
      visao_id: sistema ? null : id,
      visao_sistema: sistema ? id : null,
    },
    { onConflict: "tenant_id,user_id,tela" },
  );
  if (error) return erroDoBanco("padrao", error);
  return { ok: true };
}
