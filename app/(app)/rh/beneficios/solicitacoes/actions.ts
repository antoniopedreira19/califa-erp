"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import { createClient } from "@/lib/supabase/server";
import { isValidCpf } from "@/lib/utils";
import type { BeneficioModoCusteio } from "@/lib/types";

// ---------------------------------------------------------------------------
// Tipos públicos
// ---------------------------------------------------------------------------

export type SolicitarBeneficioPayload = {
  beneficio_id: string;
  observacao?: string;
  dependentes: Array<
    | { dependente_id: string }
    | {
        nome: string;
        cpf: string;
        data_nascimento: string;
        parentesco: string;
        observacao?: string;
      }
  >;
};

type ActionResult = { ok: true; id: string } | { ok: false; message: string };

// ---------------------------------------------------------------------------
// Guards
// ---------------------------------------------------------------------------

function assertRh(role: string): ActionResult | null {
  if (role !== "administrador" && role !== "rh") {
    return { ok: false, message: "Sem permissão para esta ação." };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Schemas Zod
// ---------------------------------------------------------------------------

const dependenteExistenteSchema = z
  .object({
    dependente_id: z.string().uuid(),
  })
  .strict();

const dependenteNovoSchema = z
  .object({
    nome: z.string().min(2, "Nome do dependente é obrigatório."),
    cpf: z
      .string()
      .length(11, "CPF deve ter 11 dígitos.")
      .refine(isValidCpf, "CPF inválido."),
    data_nascimento: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Data de nascimento inválida."),
    parentesco: z.string().min(1, "Parentesco é obrigatório."),
    observacao: z.string().optional(),
  })
  .strict();

const solicitarBeneficioSchema = z.object({
  beneficio_id: z.string().uuid("ID do benefício inválido."),
  observacao: z.string().optional(),
  // Array vazio = "Só eu (titular)". Itens podem ser ref existente ou novo.
  dependentes: z.array(z.union([dependenteExistenteSchema, dependenteNovoSchema])),
});

const recusarSchema = z.object({
  motivo: z.string().min(3, "Motivo deve ter pelo menos 3 caracteres."),
});

// ---------------------------------------------------------------------------
// solicitarBeneficio
// ---------------------------------------------------------------------------

export async function solicitarBeneficio(
  payload: SolicitarBeneficioPayload,
): Promise<ActionResult> {
  const session = await requireSession();
  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  // Resolve colaborador_id do usuário logado
  const { data: colab } = await supabase
    .from("colaboradores")
    .select("id")
    .eq("user_id", session.profile.id)
    .eq("tenant_id", tenantId)
    .maybeSingle();

  if (!colab) {
    return {
      ok: false,
      message: "Usuário logado não é colaborador deste tenant.",
    };
  }

  const colaboradorId = colab.id;

  // Valida payload com Zod
  const parsed = solicitarBeneficioSchema.safeParse(payload);
  if (!parsed.success) {
    const flat = parsed.error.flatten();
    const primeiro =
      flat.formErrors[0] ??
      Object.values(flat.fieldErrors).flat()[0] ??
      "Dados inválidos.";
    return { ok: false, message: primeiro };
  }

  const dados = parsed.data;

  // Checa CPF duplicado para cada dependente novo
  for (const dep of dados.dependentes) {
    if ("dependente_id" in dep) continue; // existente — sem checagem de CPF

    const { data: existente } = await supabase
      .from("dependentes")
      .select("id, colaborador_id")
      .eq("tenant_id", tenantId)
      .eq("cpf", dep.cpf)
      .maybeSingle();

    if (existente) {
      if (existente.colaborador_id === colaboradorId) {
        return {
          ok: false,
          message:
            "Você já tem um dependente cadastrado com este CPF. Selecione-o na lista em vez de criar um novo.",
        };
      }
      return {
        ok: false,
        message:
          "Este CPF já está cadastrado como dependente de outro colaborador. Fale com o RH.",
      };
    }
  }

  // Insere a solicitação
  const { data: solicitacao, error: errSol } = await supabase
    .from("solicitacao_beneficio")
    .insert({
      tenant_id: tenantId,
      colaborador_id: colaboradorId,
      beneficio_id: dados.beneficio_id,
      observacao_colaborador: dados.observacao ?? null,
      created_by: session.profile.id,
      status: "pendente",
    })
    .select("id")
    .single();

  if (errSol || !solicitacao) {
    console.error("[beneficio.solicitar]", errSol?.message);
    return {
      ok: false,
      message: "Falha ao criar solicitação: " + (errSol?.message ?? ""),
    };
  }

  const solicitacaoId = solicitacao.id as string;

  // Insere os dependentes
  const linhasDeps = dados.dependentes.map((dep) => {
    if ("dependente_id" in dep) {
      return {
        solicitacao_id: solicitacaoId,
        dependente_id: dep.dependente_id,
        nome: null as string | null,
        cpf: null as string | null,
        data_nascimento: null as string | null,
        parentesco: null as string | null,
        observacao: null as string | null,
      };
    }
    return {
      solicitacao_id: solicitacaoId,
      dependente_id: null as string | null,
      nome: dep.nome,
      cpf: dep.cpf,
      data_nascimento: dep.data_nascimento,
      parentesco: dep.parentesco,
      observacao: dep.observacao ?? null,
    };
  });

  const { error: errDeps } = await supabase
    .from("solicitacao_beneficio_dependente")
    .insert(linhasDeps);

  if (errDeps) {
    console.error("[beneficio.solicitar.deps]", errDeps.message);
    return {
      ok: false,
      message: "Falha ao registrar dependentes: " + errDeps.message,
    };
  }

  await logAuditEvent({
    acao: "beneficio_solicitacao.criada",
    tenantId,
    entidadeTipo: "solicitacao_beneficio",
    entidadeId: solicitacaoId,
    metadata: {
      solicitacao_id: solicitacaoId,
      beneficio_id: dados.beneficio_id,
      qtde_dependentes: dados.dependentes.length,
    },
  });

  revalidatePath("/perfil");
  revalidatePath("/rh/beneficios");

  return { ok: true, id: solicitacaoId };
}

// ---------------------------------------------------------------------------
// aprovarSolicitacaoBeneficio
// ---------------------------------------------------------------------------

export async function aprovarSolicitacaoBeneficio(
  id: string,
  modoCusteio: BeneficioModoCusteio,
  dataInicio: string,
  observacaoRh?: string,
): Promise<ActionResult> {
  const session = await requireSession();
  const bloqueio = assertRh(session.activeRole);
  if (bloqueio) return bloqueio;

  const supabase = createClient();

  const { data, error } = await supabase.rpc(
    "aprovar_solicitacao_beneficio",
    {
      p_solicitacao_id: id,
      p_modo_custeio: modoCusteio,
      p_data_inicio: dataInicio,
      p_observacao_rh: observacaoRh ?? null,
    },
  );

  if (error) {
    return { ok: false, message: error.message };
  }

  const resultado = data as { ok?: boolean; vinculo_id?: string } | null;
  const vinculoId = resultado?.vinculo_id ?? null;

  await logAuditEvent({
    acao: "beneficio_solicitacao.aprovada",
    tenantId: session.activeTenant.id,
    entidadeTipo: "solicitacao_beneficio",
    entidadeId: id,
    metadata: {
      solicitacao_id: id,
      vinculo_id: vinculoId,
      modo_custeio: modoCusteio,
      data_inicio: dataInicio,
    },
  });

  revalidatePath("/perfil");
  revalidatePath("/rh/beneficios");

  return { ok: true, id };
}

// ---------------------------------------------------------------------------
// recusarSolicitacaoBeneficio
// ---------------------------------------------------------------------------

export async function recusarSolicitacaoBeneficio(
  id: string,
  motivo: string,
): Promise<ActionResult> {
  const session = await requireSession();
  const bloqueio = assertRh(session.activeRole);
  if (bloqueio) return bloqueio;

  const parsed = recusarSchema.safeParse({ motivo });
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.flatten().fieldErrors.motivo?.[0] ?? "Motivo inválido.",
    };
  }

  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  const { data: updated, error } = await supabase
    .from("solicitacao_beneficio")
    .update({
      status: "recusada",
      motivo_recusa: parsed.data.motivo,
      resolvido_por: session.profile.id,
      resolvido_em: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("tenant_id", tenantId)
    .eq("status", "pendente")
    .select("id");

  if (error) {
    console.error("[beneficio.recusar]", error.message);
    return { ok: false, message: "Falha ao recusar: " + error.message };
  }

  if (!updated || updated.length === 0) {
    return {
      ok: false,
      message: "Solicitação não encontrada ou não está mais pendente.",
    };
  }

  await logAuditEvent({
    acao: "beneficio_solicitacao.recusada",
    tenantId,
    entidadeTipo: "solicitacao_beneficio",
    entidadeId: id,
    metadata: { solicitacao_id: id, motivo: parsed.data.motivo },
  });

  revalidatePath("/perfil");
  revalidatePath("/rh/beneficios");

  return { ok: true, id };
}

// ---------------------------------------------------------------------------
// carregarDetalhe (wrapper server action — evita vazar tenantId em prop client)
// ---------------------------------------------------------------------------

export async function carregarDetalhe(id: string) {
  const { carregarSolicitacaoCompleta } = await import(
    "@/lib/queries/solicitacao-beneficio"
  );
  const session = await requireSession();
  const bloqueio = assertRh(session.activeRole);
  if (bloqueio) return null;
  return carregarSolicitacaoCompleta(id, session.activeTenant.id);
}

// ---------------------------------------------------------------------------
// cancelarSolicitacaoBeneficio
// ---------------------------------------------------------------------------

export async function cancelarSolicitacaoBeneficio(
  id: string,
): Promise<ActionResult> {
  // NÃO usa assertRh — qualquer colaborador pode cancelar sua própria
  // solicitação. RLS enforces que só o próprio colaborador pode atualizar.
  const session = await requireSession();
  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  const { data: updated, error } = await supabase
    .from("solicitacao_beneficio")
    .update({
      status: "cancelada",
      resolvido_em: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("tenant_id", tenantId)
    .eq("status", "pendente")
    .select("id");

  if (error) {
    console.error("[beneficio.cancelar]", error.message);
    return { ok: false, message: "Falha ao cancelar: " + error.message };
  }

  if (!updated || updated.length === 0) {
    return {
      ok: false,
      message: "Solicitação não pode ser cancelada.",
    };
  }

  await logAuditEvent({
    acao: "beneficio_solicitacao.cancelada",
    tenantId,
    entidadeTipo: "solicitacao_beneficio",
    entidadeId: id,
    metadata: { solicitacao_id: id },
  });

  revalidatePath("/perfil");
  revalidatePath("/rh/beneficios");

  return { ok: true, id };
}
