"use server";

/**
 * "Desfazer rejeição" da PP no Contas a Pagar (decisão 365).
 *
 * A PP rejeitada sem querer volta para "Em avaliação", com motivo. Chamada
 * pelo rodapé da tela da PP rejeitada. As regras moram no banco
 * (`desfazer_rejeicao_pp`): papel administrador ou financeiro, PP ainda
 * rejeitada (a reemissão da produção a cancela) e motivo de 10 a 500
 * caracteres. O histórico ganha "Rejeição desfeita".
 */

import { revalidarCaminho as revalidatePath } from "@/lib/releitura";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/auth/audit";

type Result = { ok: true } | { ok: false; message: string };

const schema = z.object({
  pp_id: z.string().uuid({ message: "PP não informada." }),
  motivo: z
    .string()
    .trim()
    .min(10, "Motivo precisa ter pelo menos 10 caracteres.")
    .max(500, "Motivo passa de 500 caracteres."),
});

export async function desfazerRejeicaoPP(input: { pp_id: string; motivo: string }): Promise<Result> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Entrada inválida." };
  }
  const { pp_id, motivo } = parsed.data;

  const session = await requireSession();
  const tenantId = session.activeTenant.id;
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    await logAuditEvent({
      acao: "acao_negada",
      tenantId,
      entidadeTipo: "pedido_compra",
      entidadeId: pp_id,
      metadata: { acao_tentada: "pedido_compra.rejeicao_desfeita", motivo: "sem_permissao_financeira" },
    });
    return { ok: false, message: "Apenas admin ou financeiro pode desfazer uma rejeição." };
  }
  const supabase = createClient();

  const { data: pp } = await supabase
    .from("pedidos_compra")
    .select("id, codigo, job_id, valor, rejeitada_em, motivo_rejeicao")
    .eq("id", pp_id)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (!pp) return { ok: false, message: "PP não encontrada." };

  const { error } = await supabase.rpc("desfazer_rejeicao_pp", { p_pp_id: pp_id, p_motivo: motivo });
  if (error) return { ok: false, message: error.message };

  await logAuditEvent({
    acao: "pedido_compra.rejeicao_desfeita",
    tenantId,
    entidadeTipo: "pedido_compra",
    entidadeId: pp_id,
    metadata: {
      pp_codigo: pp.codigo,
      job_id: pp.job_id,
      valor: Number(pp.valor),
      rejeitada_em: pp.rejeitada_em,
      motivo_rejeicao: pp.motivo_rejeicao,
      motivo,
    },
  });

  revalidatePath("/financeiro/contas-a-pagar");
  revalidatePath("/financeiro");
  if (pp.job_id) revalidatePath(`/jobs/${pp.job_id}`);
  return { ok: true };
}
