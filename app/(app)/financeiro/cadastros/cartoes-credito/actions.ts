"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/auth/audit";
import {
  criarCartaoSchema,
  atualizarCartaoSchema,
} from "@/lib/validations/cartao-credito";

const idSchema = z.object({ id: z.string().uuid() });

type Result = { ok: true } | { ok: false; message: string };

async function checarGate(): Promise<
  | {
      ok: true;
      session: Awaited<ReturnType<typeof requireSession>>;
      supabase: ReturnType<typeof createClient>;
    }
  | { ok: false; message: string }
> {
  const session = await requireSession();
  if (
    session.activeRole !== "administrador" &&
    session.activeRole !== "financeiro"
  ) {
    return {
      ok: false,
      message: "Apenas admin ou financeiro pode gerenciar cartões.",
    };
  }
  return { ok: true, session, supabase: createClient() };
}

/** Um final só pode ter um dono: senão a mesma fatura entraria em dois cartões. */
async function finalDeOutroCartao(
  gate: Extract<Awaited<ReturnType<typeof checarGate>>, { ok: true }>,
  dados: { ultimos_4_digitos: string; finais_anteriores?: string[] },
  id: string | null,
): Promise<string | null> {
  const finais = dados.finais_anteriores ?? [];
  if (finais.length === 0) return null;
  if (finais.includes(dados.ultimos_4_digitos)) {
    return `O final ${dados.ultimos_4_digitos} é o deste cartão: ele não substitui a si mesmo.`;
  }
  const { data, error } = await gate.supabase
    .from("cartoes_credito")
    .select("id, nome, ultimos_4_digitos, finais_anteriores")
    .eq("tenant_id", gate.session.activeTenant.id);
  if (error) return `Falha ao conferir os finais: ${error.message}`;
  for (const c of data ?? []) {
    if (c.id === id) continue;
    const repetido = finais.find((f) => f === c.ultimos_4_digitos || (c.finais_anteriores as string[]).includes(f));
    if (repetido) return `O final ${repetido} já é do cartão "${c.nome}".`;
  }
  return null;
}

export async function criarCartao(input: unknown): Promise<Result> {
  const parsed = criarCartaoSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Entrada inválida.",
    };
  }
  const gate = await checarGate();
  if (!gate.ok) return gate;
  const conflito = await finalDeOutroCartao(gate, parsed.data, null);
  if (conflito) return { ok: false, message: conflito };

  const { data, error } = await gate.supabase
    .from("cartoes_credito")
    .insert({
      tenant_id: gate.session.activeTenant.id,
      ...parsed.data,
      created_by: gate.session.profile.id,
    })
    .select("id, nome")
    .single();

  if (error) {
    if (error.code === "23505") {
      return { ok: false, message: "Já existe um cartão com esse nome." };
    }
    return { ok: false, message: `Falha ao criar cartão: ${error.message}` };
  }

  await logAuditEvent({
    acao: "cartao_credito.criado",
    tenantId: gate.session.activeTenant.id,
    entidadeTipo: "cartao_credito",
    entidadeId: data.id,
    metadata: {
      nome: parsed.data.nome,
      banco: parsed.data.banco,
      bandeira: parsed.data.bandeira,
      ultimos_4_digitos: parsed.data.ultimos_4_digitos,
    },
  });

  revalidatePath("/financeiro/cadastros/cartoes-credito");
  revalidatePath("/cadastros");
  revalidatePath("/financeiro/contas-a-pagar");
  return { ok: true };
}

export async function atualizarCartao(input: unknown): Promise<Result> {
  const parsed = atualizarCartaoSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Entrada inválida.",
    };
  }
  const gate = await checarGate();
  if (!gate.ok) return gate;
  const { id, ...patch } = parsed.data;
  const conflito = await finalDeOutroCartao(gate, parsed.data, id);
  if (conflito) return { ok: false, message: conflito };

  const { error } = await gate.supabase
    .from("cartoes_credito")
    .update(patch)
    .eq("id", id)
    .eq("tenant_id", gate.session.activeTenant.id);

  if (error) {
    if (error.code === "23505") {
      return { ok: false, message: "Já existe um cartão com esse nome." };
    }
    return {
      ok: false,
      message: `Falha ao atualizar cartão: ${error.message}`,
    };
  }

  await logAuditEvent({
    acao: "cartao_credito.atualizado",
    tenantId: gate.session.activeTenant.id,
    entidadeTipo: "cartao_credito",
    entidadeId: id,
    metadata: { diff: patch },
  });

  revalidatePath("/financeiro/cadastros/cartoes-credito");
  revalidatePath("/cadastros");
  revalidatePath("/financeiro/contas-a-pagar");
  return { ok: true };
}

export async function inativarCartao(input: unknown): Promise<Result> {
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "ID inválido." };
  const gate = await checarGate();
  if (!gate.ok) return gate;

  const { error } = await gate.supabase
    .from("cartoes_credito")
    .update({ ativo: false })
    .eq("id", parsed.data.id)
    .eq("tenant_id", gate.session.activeTenant.id);
  if (error) return { ok: false, message: `Falha ao inativar: ${error.message}` };

  await logAuditEvent({
    acao: "cartao_credito.inativado",
    tenantId: gate.session.activeTenant.id,
    entidadeTipo: "cartao_credito",
    entidadeId: parsed.data.id,
    metadata: {},
  });

  revalidatePath("/financeiro/cadastros/cartoes-credito");
  revalidatePath("/financeiro/contas-a-pagar");
  return { ok: true };
}

export async function reativarCartao(input: unknown): Promise<Result> {
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "ID inválido." };
  const gate = await checarGate();
  if (!gate.ok) return gate;

  const { error } = await gate.supabase
    .from("cartoes_credito")
    .update({ ativo: true })
    .eq("id", parsed.data.id)
    .eq("tenant_id", gate.session.activeTenant.id);
  if (error) return { ok: false, message: `Falha ao reativar: ${error.message}` };

  await logAuditEvent({
    acao: "cartao_credito.reativado",
    tenantId: gate.session.activeTenant.id,
    entidadeTipo: "cartao_credito",
    entidadeId: parsed.data.id,
    metadata: {},
  });

  revalidatePath("/financeiro/cadastros/cartoes-credito");
  revalidatePath("/financeiro/contas-a-pagar");
  return { ok: true };
}
