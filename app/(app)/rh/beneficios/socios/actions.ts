"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import { createClient } from "@/lib/supabase/server";
import { isValidCpf } from "@/lib/utils";
import type { SociosParentesco } from "@/lib/types";

type ActionResult = { ok: true; id: string } | { ok: false; message: string };
type ActionVoid = { ok: true } | { ok: false; message: string };

function assertRhOuFin(role: string): { ok: false; message: string } | null {
  if (role !== "administrador" && role !== "rh" && role !== "financeiro") {
    return { ok: false, message: "Sem permissão para esta ação." };
  }
  return null;
}

const dateISO = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida (use YYYY-MM-DD).");

const parentescoEnum = z.enum(["titular", "conjuge", "filho", "outro"]);

// ---------------------------------------------------------------------------
// Família
// ---------------------------------------------------------------------------

const familiaPayloadSchema = z
  .object({
    titular_colaborador_id: z.string().uuid().nullable().optional(),
    titular_nome_externo: z.string().trim().min(2).max(200).nullable().optional(),
    inicio_vigencia: dateISO,
    obs: z.string().trim().max(1000).optional(),
  })
  .superRefine((v, ctx) => {
    const temColab = Boolean(v.titular_colaborador_id);
    const temExterno = Boolean(v.titular_nome_externo && v.titular_nome_externo.length > 0);
    if (temColab === temExterno) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Escolha um sócio cadastrado OU informe o nome externo (exatamente um).",
        path: ["titular_colaborador_id"],
      });
    }
  });

export async function criarFamilia(input: unknown): Promise<ActionResult> {
  const session = await requireSession();
  const guard = assertRhOuFin(session.activeRole);
  if (guard) return guard;

  const parsed = familiaPayloadSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const supabase = createClient();
  const { data, error } = await supabase
    .from("socios_familias")
    .insert({
      tenant_id: session.activeTenant.id,
      titular_colaborador_id: parsed.data.titular_colaborador_id ?? null,
      titular_nome_externo: parsed.data.titular_nome_externo ?? null,
      inicio_vigencia: parsed.data.inicio_vigencia,
      obs: parsed.data.obs ?? null,
      created_by: session.profile.id,
      updated_by: session.profile.id,
    })
    .select("id")
    .single();
  if (error || !data) {
    return { ok: false, message: error?.message ?? "Erro ao criar família." };
  }

  await logAuditEvent({
    acao: "socios_familia.criada",
    tenantId: session.activeTenant.id,
    entidadeTipo: "socios_familias",
    entidadeId: data.id,
    metadata: {
      titular_colaborador_id: parsed.data.titular_colaborador_id ?? null,
      titular_nome_externo: parsed.data.titular_nome_externo ?? null,
    },
  });
  revalidatePath("/rh/beneficios/socios");
  return { ok: true, id: data.id };
}

const familiaEditarSchema = familiaPayloadSchema.and(z.object({ id: z.string().uuid() }));

export async function editarFamilia(input: unknown): Promise<ActionVoid> {
  const session = await requireSession();
  const guard = assertRhOuFin(session.activeRole);
  if (guard) return guard;

  const parsed = familiaEditarSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const supabase = createClient();
  const { error } = await supabase
    .from("socios_familias")
    .update({
      titular_colaborador_id: parsed.data.titular_colaborador_id ?? null,
      titular_nome_externo: parsed.data.titular_nome_externo ?? null,
      inicio_vigencia: parsed.data.inicio_vigencia,
      obs: parsed.data.obs ?? null,
      updated_by: session.profile.id,
    })
    .eq("id", parsed.data.id)
    .eq("tenant_id", session.activeTenant.id);
  if (error) return { ok: false, message: error.message };

  await logAuditEvent({
    acao: "socios_familia.editada",
    tenantId: session.activeTenant.id,
    entidadeTipo: "socios_familias",
    entidadeId: parsed.data.id,
  });
  revalidatePath("/rh/beneficios/socios");
  return { ok: true };
}

export async function inativarFamilia(input: unknown): Promise<ActionVoid> {
  const session = await requireSession();
  const guard = assertRhOuFin(session.activeRole);
  if (guard) return guard;

  const parsed = z.object({ id: z.string().uuid() }).safeParse(input);
  if (!parsed.success) return { ok: false, message: "ID inválido." };

  const hoje = new Date().toISOString().slice(0, 10);
  const supabase = createClient();
  const { error } = await supabase
    .from("socios_familias")
    .update({
      ativo: false,
      fim_vigencia: hoje,
      updated_by: session.profile.id,
    })
    .eq("id", parsed.data.id)
    .eq("tenant_id", session.activeTenant.id);
  if (error) return { ok: false, message: error.message };

  await logAuditEvent({
    acao: "socios_familia.inativada",
    tenantId: session.activeTenant.id,
    entidadeTipo: "socios_familias",
    entidadeId: parsed.data.id,
  });
  revalidatePath("/rh/beneficios/socios");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Beneficiário
// ---------------------------------------------------------------------------

const beneficiarioPayloadSchema = z.object({
  familia_id: z.string().uuid(),
  nome: z.string().trim().min(2, "Nome é obrigatório.").max(200),
  cpf: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? v.replace(/\D/g, "") : undefined))
    .refine(
      (v) => v === undefined || (v.length === 11 && isValidCpf(v)),
      "CPF inválido.",
    ),
  data_nascimento: dateISO,
  parentesco: parentescoEnum,
  inicio_vigencia: dateISO,
});

export async function criarBeneficiario(input: unknown): Promise<ActionResult> {
  const session = await requireSession();
  const guard = assertRhOuFin(session.activeRole);
  if (guard) return guard;

  const parsed = beneficiarioPayloadSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const supabase = createClient();
  const { data, error } = await supabase
    .from("socios_beneficiarios")
    .insert({
      tenant_id: session.activeTenant.id,
      familia_id: parsed.data.familia_id,
      nome: parsed.data.nome,
      cpf: parsed.data.cpf ?? null,
      data_nascimento: parsed.data.data_nascimento,
      parentesco: parsed.data.parentesco as SociosParentesco,
      inicio_vigencia: parsed.data.inicio_vigencia,
      created_by: session.profile.id,
      updated_by: session.profile.id,
    })
    .select("id")
    .single();
  if (error || !data) {
    return { ok: false, message: error?.message ?? "Erro ao criar beneficiário." };
  }

  await logAuditEvent({
    acao: "socios_beneficiario.criado",
    tenantId: session.activeTenant.id,
    entidadeTipo: "socios_beneficiarios",
    entidadeId: data.id,
    metadata: { familia_id: parsed.data.familia_id, parentesco: parsed.data.parentesco },
  });
  revalidatePath("/rh/beneficios/socios");
  return { ok: true, id: data.id };
}

const beneficiarioEditarSchema = beneficiarioPayloadSchema.and(
  z.object({ id: z.string().uuid() }),
);

export async function editarBeneficiario(input: unknown): Promise<ActionVoid> {
  const session = await requireSession();
  const guard = assertRhOuFin(session.activeRole);
  if (guard) return guard;

  const parsed = beneficiarioEditarSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const supabase = createClient();
  const { error } = await supabase
    .from("socios_beneficiarios")
    .update({
      nome: parsed.data.nome,
      cpf: parsed.data.cpf ?? null,
      data_nascimento: parsed.data.data_nascimento,
      parentesco: parsed.data.parentesco as SociosParentesco,
      inicio_vigencia: parsed.data.inicio_vigencia,
      updated_by: session.profile.id,
    })
    .eq("id", parsed.data.id)
    .eq("tenant_id", session.activeTenant.id);
  if (error) return { ok: false, message: error.message };

  await logAuditEvent({
    acao: "socios_beneficiario.editado",
    tenantId: session.activeTenant.id,
    entidadeTipo: "socios_beneficiarios",
    entidadeId: parsed.data.id,
  });
  revalidatePath("/rh/beneficios/socios");
  return { ok: true };
}

export async function inativarBeneficiario(input: unknown): Promise<ActionVoid> {
  const session = await requireSession();
  const guard = assertRhOuFin(session.activeRole);
  if (guard) return guard;

  const parsed = z.object({ id: z.string().uuid() }).safeParse(input);
  if (!parsed.success) return { ok: false, message: "ID inválido." };

  const hoje = new Date().toISOString().slice(0, 10);
  const supabase = createClient();
  const { error } = await supabase
    .from("socios_beneficiarios")
    .update({
      ativo: false,
      fim_vigencia: hoje,
      updated_by: session.profile.id,
    })
    .eq("id", parsed.data.id)
    .eq("tenant_id", session.activeTenant.id);
  if (error) return { ok: false, message: error.message };

  await logAuditEvent({
    acao: "socios_beneficiario.inativado",
    tenantId: session.activeTenant.id,
    entidadeTipo: "socios_beneficiarios",
    entidadeId: parsed.data.id,
  });
  revalidatePath("/rh/beneficios/socios");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Lançamento mensal
// ---------------------------------------------------------------------------

const lancamentoPayloadSchema = z.object({
  beneficiario_id: z.string().uuid(),
  competencia: dateISO.refine(
    (v) => v.endsWith("-01"),
    "A competência deve ser o primeiro dia do mês (ex: 2026-12-01).",
  ),
  plano_nome: z.string().trim().min(2, "Nome do plano é obrigatório.").max(200),
  premio_base: z.number().nonnegative("Prêmio não pode ser negativo."),
  valor_cobrado: z.number().nonnegative("Valor cobrado não pode ser negativo."),
  obs: z.string().trim().max(1000).optional(),
});

/**
 * Upsert por (beneficiario_id, competencia, plano_nome). Se já existe lançamento
 * nessa chave, atualiza os valores; senão insere.
 */
export async function lancarValorMensal(input: unknown): Promise<ActionResult> {
  const session = await requireSession();
  const guard = assertRhOuFin(session.activeRole);
  if (guard) return guard;

  const parsed = lancamentoPayloadSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const supabase = createClient();

  const { data: existente, error: errBusca } = await supabase
    .from("socios_beneficios_mensais")
    .select("id")
    .eq("beneficiario_id", parsed.data.beneficiario_id)
    .eq("competencia", parsed.data.competencia)
    .eq("plano_nome", parsed.data.plano_nome)
    .maybeSingle();
  if (errBusca) return { ok: false, message: errBusca.message };

  if (existente) {
    const { error } = await supabase
      .from("socios_beneficios_mensais")
      .update({
        premio_base: parsed.data.premio_base,
        valor_cobrado: parsed.data.valor_cobrado,
        obs: parsed.data.obs ?? null,
        updated_by: session.profile.id,
      })
      .eq("id", existente.id);
    if (error) return { ok: false, message: error.message };
    await logAuditEvent({
      acao: "socios_lancamento.editado",
      tenantId: session.activeTenant.id,
      entidadeTipo: "socios_beneficios_mensais",
      entidadeId: existente.id,
      metadata: { competencia: parsed.data.competencia, plano_nome: parsed.data.plano_nome },
    });
    revalidatePath("/rh/beneficios/socios");
    return { ok: true, id: existente.id };
  }

  const { data, error } = await supabase
    .from("socios_beneficios_mensais")
    .insert({
      tenant_id: session.activeTenant.id,
      beneficiario_id: parsed.data.beneficiario_id,
      competencia: parsed.data.competencia,
      plano_nome: parsed.data.plano_nome,
      premio_base: parsed.data.premio_base,
      valor_cobrado: parsed.data.valor_cobrado,
      obs: parsed.data.obs ?? null,
      created_by: session.profile.id,
      updated_by: session.profile.id,
    })
    .select("id")
    .single();
  if (error || !data) {
    return { ok: false, message: error?.message ?? "Erro ao lançar valor." };
  }

  await logAuditEvent({
    acao: "socios_lancamento.registrado",
    tenantId: session.activeTenant.id,
    entidadeTipo: "socios_beneficios_mensais",
    entidadeId: data.id,
    metadata: { competencia: parsed.data.competencia, plano_nome: parsed.data.plano_nome },
  });
  revalidatePath("/rh/beneficios/socios");
  return { ok: true, id: data.id };
}

export async function removerLancamento(input: unknown): Promise<ActionVoid> {
  const session = await requireSession();
  const guard = assertRhOuFin(session.activeRole);
  if (guard) return guard;

  const parsed = z.object({ id: z.string().uuid() }).safeParse(input);
  if (!parsed.success) return { ok: false, message: "ID inválido." };

  const supabase = createClient();
  const { error } = await supabase
    .from("socios_beneficios_mensais")
    .delete()
    .eq("id", parsed.data.id)
    .eq("tenant_id", session.activeTenant.id);
  if (error) return { ok: false, message: error.message };

  await logAuditEvent({
    acao: "socios_lancamento.removido",
    tenantId: session.activeTenant.id,
    entidadeTipo: "socios_beneficios_mensais",
    entidadeId: parsed.data.id,
  });
  revalidatePath("/rh/beneficios/socios");
  return { ok: true };
}
