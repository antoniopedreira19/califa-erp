"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/auth/audit";
import { isValidCpf, onlyDigits } from "@/lib/utils";

type ActionResult = { ok: true; id: string } | { ok: false; message: string };

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");

const criarBeneficiarioSchema = z.object({
  familia_id: z.string().uuid("Família inválida."),
  nome: z
    .string()
    .trim()
    .min(2, "Nome deve ter ao menos 2 caracteres.")
    .max(200),
  cpf: z
    .string()
    .optional()
    .transform((v) => (v ? onlyDigits(v) : ""))
    .refine((v) => v === "" || v.length === 11, "CPF deve ter 11 dígitos.")
    .refine((v) => v === "" || isValidCpf(v), "CPF inválido: dígitos verificadores não batem."),
  data_nascimento: isoDate,
  parentesco: z.enum(["conjuge", "filho", "outro"], {
    errorMap: () => ({ message: "Parentesco inválido." }),
  }),
  inicio_vigencia: isoDate,
  plano_nome: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((v) => v || null),
  premio_base: z
    .number()
    .nonnegative("Prêmio não pode ser negativo.")
    .nullable()
    .optional()
    .transform((v) => (v ?? null)),
  valor_cobrado: z
    .number()
    .nonnegative("Valor cobrado não pode ser negativo.")
    .nullable()
    .optional()
    .transform((v) => (v ?? null)),
});

export type CriarBeneficiarioSocioPayload = z.input<typeof criarBeneficiarioSchema>;

// ---------------------------------------------------------------------------
// Action
// ---------------------------------------------------------------------------

export async function criarBeneficiarioSocio(
  payload: CriarBeneficiarioSocioPayload,
): Promise<ActionResult> {
  const session = await requireSession();

  if (
    session.activeRole !== "administrador" &&
    session.activeRole !== "rh" &&
    session.activeRole !== "financeiro"
  ) {
    return { ok: false, message: "Você não tem permissão para esta ação." };
  }

  const parsed = criarBeneficiarioSchema.safeParse(payload);
  if (!parsed.success) {
    const flat = parsed.error.flatten();
    const primeiro =
      flat.formErrors[0] ??
      Object.values(flat.fieldErrors).flat()[0] ??
      "Dados inválidos.";
    return { ok: false, message: primeiro };
  }

  const dados = parsed.data;

  // Data de nascimento não pode ser no futuro
  const hojeIso = new Date().toISOString().slice(0, 10);
  if (dados.data_nascimento > hojeIso) {
    return { ok: false, message: "Data de nascimento não pode ser futura." };
  }

  const supabase = createClient();
  const tenantId = session.activeTenant.id;

  // Confere que a família existe no tenant e está ativa
  const { data: familia, error: errFamilia } = await supabase
    .from("socios_familias")
    .select("id, ativo")
    .eq("id", dados.familia_id)
    .eq("tenant_id", tenantId)
    .maybeSingle();

  if (errFamilia) {
    return { ok: false, message: "Falha ao verificar família: " + errFamilia.message };
  }
  if (!familia) {
    return { ok: false, message: "Família não encontrada neste tenant." };
  }
  if (!familia.ativo) {
    return { ok: false, message: "Família inativa — reative antes de adicionar dependentes." };
  }

  // Checagem de CPF duplicado dentro do tenant (só quando CPF foi informado)
  if (dados.cpf) {
    const { data: duplicado } = await supabase
      .from("socios_beneficiarios")
      .select("id, nome")
      .eq("tenant_id", tenantId)
      .eq("cpf", dados.cpf)
      .eq("ativo", true)
      .maybeSingle();

    if (duplicado) {
      return {
        ok: false,
        message: `CPF já cadastrado para "${duplicado.nome}" neste tenant.`,
      };
    }
  }

  const { data: inserido, error: errInsert } = await supabase
    .from("socios_beneficiarios")
    .insert({
      tenant_id: tenantId,
      familia_id: dados.familia_id,
      nome: dados.nome,
      cpf: dados.cpf || null,
      data_nascimento: dados.data_nascimento,
      parentesco: dados.parentesco,
      inicio_vigencia: dados.inicio_vigencia,
      ativo: true,
      plano_nome: dados.plano_nome,
      premio_base: dados.premio_base,
      valor_cobrado: dados.valor_cobrado,
      created_by: session.profile.id,
      updated_by: session.profile.id,
    })
    .select("id")
    .single();

  if (errInsert || !inserido) {
    return {
      ok: false,
      message: "Falha ao criar beneficiário: " + (errInsert?.message ?? ""),
    };
  }

  const beneficiarioId = inserido.id as string;

  await logAuditEvent({
    acao: "socios_beneficiario.criado",
    tenantId,
    entidadeTipo: "socios_beneficiario",
    entidadeId: beneficiarioId,
    metadata: {
      familia_id: dados.familia_id,
      parentesco: dados.parentesco,
    },
  });

  revalidatePath("/rh/beneficios/socios");

  return { ok: true, id: beneficiarioId };
}
