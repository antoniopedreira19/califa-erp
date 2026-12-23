"use server";

/**
 * Ações do Suporte (decisão 352). As regras de status (resolvido fechado
 * para o usuário, volta automática para "Em atendimento", troca de status só
 * pelo administrador) vivem nas funções do banco; aqui só se repassa e se
 * traduz o erro.
 */

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { carregarChamadoDetalhe } from "@/lib/data/chamados";
import {
  CATEGORIAS,
  MODULOS,
  PRIORIDADES,
  STATUS,
  type ChamadoCategoria,
  type ChamadoDetalhe,
  type ChamadoModulo,
  type ChamadoPrioridade,
  type ChamadoStatus,
} from "@/lib/suporte/chamados";

type Resultado<T> = ({ ok: true } & T) | { ok: false; message: string };

function mensagemDoErro(e: { message?: string } | null, padrao: string): string {
  const m = e?.message ?? "";
  // As exceções das funções do banco já vêm em português para o usuário.
  return m && !/^(permission denied|new row violates|duplicate key|violates)/i.test(m) ? m : padrao;
}

export async function abrirChamado(input: {
  rota: string;
  categoria: ChamadoCategoria;
  modulo: ChamadoModulo;
  prioridade: ChamadoPrioridade;
  descricao: string;
}): Promise<Resultado<{ id: string; numero: number; tenantId: string }>> {
  const session = await requireSession();
  if (!CATEGORIAS.some((c) => c.v === input.categoria)) return { ok: false, message: "Escolha a categoria." };
  if (!MODULOS.some((m) => m.v === input.modulo)) return { ok: false, message: "Escolha o módulo." };
  if (!PRIORIDADES.some((p) => p.v === input.prioridade)) return { ok: false, message: "Escolha a prioridade." };
  const descricao = (input.descricao ?? "").trim();
  if (!descricao) return { ok: false, message: "Descreva o chamado." };
  if (descricao.length > 5000) return { ok: false, message: "A descrição passa de 5.000 caracteres." };

  const supabase = createClient();
  const { data, error } = await supabase.rpc("chamado_abrir", {
    p_tenant_id: session.activeTenant.id,
    p_rota: (input.rota ?? "").slice(0, 500),
    p_categoria: input.categoria,
    p_modulo: input.modulo,
    p_prioridade: input.prioridade,
    p_descricao: descricao,
  });
  const linha = (Array.isArray(data) ? data[0] : data) as { id: string; numero: number } | null;
  if (error || !linha) {
    console.error("[suporte.abrir]", error?.message);
    return { ok: false, message: mensagemDoErro(error, "Não foi possível abrir o chamado. Tente de novo.") };
  }
  revalidatePath("/suporte");
  return { ok: true, id: linha.id, numero: Number(linha.numero), tenantId: session.activeTenant.id };
}

export async function responderChamado(input: {
  chamadoId: string;
  texto: string;
  temAnexo: boolean;
}): Promise<Resultado<{ mensagemId: string; tenantId: string }>> {
  const session = await requireSession();
  const texto = (input.texto ?? "").trim();
  if (!texto && !input.temAnexo) return { ok: false, message: "Escreva a resposta ou anexe um arquivo." };
  if (texto.length > 5000) return { ok: false, message: "A resposta passa de 5.000 caracteres." };

  const supabase = createClient();
  const { data, error } = await supabase.rpc("chamado_responder", {
    p_chamado_id: input.chamadoId,
    p_texto: texto,
  });
  if (error || !data) {
    console.error("[suporte.responder]", error?.message);
    return { ok: false, message: mensagemDoErro(error, "Não foi possível enviar a resposta. Tente de novo.") };
  }
  revalidatePath("/suporte");
  return { ok: true, mensagemId: data as string, tenantId: session.activeTenant.id };
}

export async function trocarStatusChamado(input: {
  chamadoId: string;
  status: ChamadoStatus;
}): Promise<Resultado<object>> {
  const session = await requireSession();
  if (session.activeRole !== "administrador") {
    return { ok: false, message: "Só o administrador muda o status do chamado." };
  }
  if (!STATUS.some((s) => s.v === input.status)) return { ok: false, message: "Status inválido." };

  const supabase = createClient();
  const { error } = await supabase.rpc("chamado_trocar_status", {
    p_chamado_id: input.chamadoId,
    p_status: input.status,
  });
  if (error) {
    console.error("[suporte.status]", error.message);
    return { ok: false, message: mensagemDoErro(error, "Não foi possível mudar o status. Tente de novo.") };
  }
  revalidatePath("/suporte");
  return { ok: true };
}

export async function carregarChamado(chamadoId: string): Promise<Resultado<{ chamado: ChamadoDetalhe }>> {
  const session = await requireSession();
  const supabase = createClient();
  try {
    const chamado = await carregarChamadoDetalhe(supabase, session.activeTenant.id, chamadoId);
    if (!chamado) return { ok: false, message: "Chamado não encontrado." };
    return { ok: true, chamado };
  } catch (e) {
    console.error("[suporte.carregar]", e);
    return { ok: false, message: "Não foi possível carregar o chamado." };
  }
}
