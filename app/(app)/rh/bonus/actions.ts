"use server";

import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import { createClient } from "@/lib/supabase/server";
import { pode } from "@/lib/permissoes";

export type ActionResult<T = Record<string, never>> =
  | ({ ok: true } & T)
  | { ok: false; message: string };

const CriarFolhaInput = z.object({
  competencia_ano: z.number().int().min(2020).max(2100),
  competencia_mes: z.number().int().min(1).max(12),
  nome: z.string().optional(),
});

const NOMES_MES = [
  "Jan", "Fev", "Mar", "Abr", "Mai", "Jun",
  "Jul", "Ago", "Set", "Out", "Nov", "Dez",
];

function mesFormatado(mes: number, ano: number): string {
  const nomeMes = NOMES_MES[mes - 1] ?? String(mes);
  return `${nomeMes}/${ano}`;
}

/**
 * Cria uma folha de bônus para a competência informada.
 * Uma única folha por (tenant, ano, mês) — UNIQUE constraint na tabela.
 * Em caso de violação (código 23505), retorna mensagem clara.
 */
export async function criarFolhaBonus(input: {
  competencia_ano: number;
  competencia_mes: number;
  nome?: string;
}): Promise<ActionResult<{ id: string }>> {
  const session = await requireSession();
  if (!pode(session.activeRole, "rh.bonus.editar")) {
    return { ok: false, message: "Sem permissão para criar folha de bônus." };
  }

  const parsed = CriarFolhaInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Dados inválidos. Verifique o ano e o mês." };
  }

  const { competencia_ano, competencia_mes, nome } = parsed.data;
  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  const { data, error } = await supabase
    .from("bonus_folhas")
    .insert({
      tenant_id: tenantId,
      competencia_ano,
      competencia_mes,
      nome: nome ?? null,
      status: "rascunho",
      criada_por: session.profile.id,
    })
    .select("id")
    .single();

  if (error) {
    // UNIQUE violation — folha do mesmo mês/ano já existe
    if (error.code === "23505") {
      const label = mesFormatado(competencia_mes, competencia_ano);
      return {
        ok: false,
        message: `Folha de ${label} já existe. Abra a folha existente para adicionar colaboradores.`,
      };
    }
    console.error("[rh.bonus.actions] criarFolhaBonus:", error.message);
    return { ok: false, message: "Erro ao criar folha de bônus." };
  }

  await logAuditEvent({
    acao: "rh.bonus.folha.criada",
    tenantId,
    entidadeTipo: "bonus_folhas",
    entidadeId: data.id,
    metadata: { competencia_ano, competencia_mes, nome: nome ?? null },
  });

  return { ok: true, id: data.id };
}
