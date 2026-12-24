"use server";

/**
 * Decisão 360: os saves do job aberto que aguardam voltam junto com a
 * errata, na mesma transação (`devolver_errata_e_saves`).
 *
 * Devolver a errata à produção, com motivo (decisão 333). Quem confere o
 * papel, a errata pendente e a devolução repetida é a função do banco
 * (`devolver_errata_do_job`), numa transação, e é ela que audita. As
 * mensagens dela já vêm em pt-BR e vão direto para a tela.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import { checarPermissao } from "@/lib/permissoes-server";
import { createClient } from "@/lib/supabase/server";
import { lerPreviaDoDesfazer, prontaTemConteudo, resumoDaPronta } from "@/lib/data/desfazer-errata";
import type { PlanoDoDesfazer } from "@/lib/calculos/desfazer-errata";

const schema = z.object({
  jobId: z.string().uuid("Job inválido."),
  motivo: z
    .string()
    .trim()
    .min(10, "Escreva o motivo com pelo menos 10 caracteres.")
    .max(500, "O motivo passa de 500 caracteres."),
});

/** A trilha dos saves que voltaram com a errata, um por pedido, como no
 *  cancelamento pela Produção. */
async function auditarSavesDevolvidos(tenantId: string, jobId: string, saves: string[]) {
  await Promise.all(
    saves.map((id) =>
      logAuditEvent({
        acao: "save.pedido.cancelado",
        tenantId,
        entidadeTipo: "job",
        entidadeId: jobId,
        metadata: { pedido_id: id, na: "devolucao_da_errata" },
      }),
    ),
  );
}

function atualizarTelas(jobId: string) {
  revalidatePath("/financeiro/abertura-de-job");
  revalidatePath(`/financeiro/jobs/${jobId}`);
  revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/jobs");
}

export async function devolverErrata(
  jobId: string,
  motivo: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "jobs.devolver_errata");
  if (!gate.ok) return gate;

  const parsed = schema.safeParse({ jobId, motivo });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const supabase = createClient();
  const { data: aguardando, error: savesErr } = await supabase
    .from("saves_aprovacoes")
    .select("id")
    .eq("job_id", parsed.data.jobId)
    .eq("tenant_id", session.activeTenant.id)
    .eq("situacao", "aguardando")
    .eq("momento", "job_aberto");
  if (savesErr) {
    console.error("[abertura-job.devolver-errata.saves]", savesErr.message);
    return { ok: false, message: "Não foi possível ler os saves do job. Tente de novo." };
  }
  const saves = (aguardando ?? []).map((s) => s.id as string);

  const { error } =
    saves.length > 0
      ? await supabase.rpc("devolver_errata_e_saves", {
          p_job_id: parsed.data.jobId,
          p_motivo: parsed.data.motivo,
          p_pedidos: saves,
          p_desfazer: false,
          p_ultima_errata_id: null,
          p_plano: null,
        })
      : await supabase.rpc("devolver_errata_do_job", {
          p_job_id: parsed.data.jobId,
          p_motivo: parsed.data.motivo,
        });
  if (error) {
    console.error("[abertura-job.devolver-errata]", error.message);
    // P0001: as recusas da própria função, escritas para o usuário.
    return {
      ok: false,
      message: error.code === "P0001" ? error.message : "Não foi possível devolver a errata. Tente de novo.",
    };
  }

  await auditarSavesDevolvidos(session.activeTenant.id, parsed.data.jobId, saves);
  atualizarTelas(parsed.data.jobId);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Decisão 338: devolver desfazendo
// ---------------------------------------------------------------------------

/** A prévia do pop-up: o que volta no job e os avisos. */
export interface PreviaDaDevolucao {
  podeDesfazer: boolean;
  /** Por que não dá para desfazer (só "continuam valendo"). */
  motivo: string | null;
  fatAgora: number;
  fatDepois: number;
  valorAgora: number;
  valorDepois: number;
  linhas: PlanoDoDesfazer["previa"];
  conflitos: PlanoDoDesfazer["conflitos"];
  nomesMantidos: string[];
  organizacao: boolean;
  parametros: boolean;
  meses: number;
}

export async function carregarPreviaDoDesfazer(
  jobId: string,
): Promise<{ ok: true; previa: PreviaDaDevolucao } | { ok: false; message: string }> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "jobs.devolver_errata");
  if (!gate.ok) return gate;
  if (!z.string().uuid().safeParse(jobId).success) return { ok: false, message: "Job inválido." };

  const r = await lerPreviaDoDesfazer(createClient(), session.activeTenant.id, jobId);
  if (!r.ok) {
    return {
      ok: true,
      previa: {
        podeDesfazer: false, motivo: r.message, fatAgora: 0, fatDepois: 0, valorAgora: 0, valorDepois: 0,
        linhas: [], conflitos: [], nomesMantidos: [], organizacao: false, parametros: false, meses: 0,
      },
    };
  }
  const { plano, antes, depois } = r.previa;
  return {
    ok: true,
    previa: {
      podeDesfazer: true,
      motivo: null,
      fatAgora: antes.faturamento_previsto,
      fatDepois: depois.faturamento_previsto,
      valorAgora: antes.valor_total,
      valorDepois: depois.valor_total,
      linhas: plano.previa,
      conflitos: plano.conflitos,
      nomesMantidos: plano.nomesMantidos,
      organizacao:
        plano.gruposRenomear.length + plano.itensRenomear.length + plano.itensMover.length +
          plano.gruposRestaurar.length + plano.gruposRemover.length > 0,
      parametros: plano.parametros !== null,
      meses: plano.mesesRemover.length,
    },
  };
}

export async function devolverErrataDesfazendo(
  jobId: string,
  motivo: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "jobs.devolver_errata");
  if (!gate.ok) return gate;

  const parsed = schema.safeParse({ jobId, motivo });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const supabase = createClient();
  const r = await lerPreviaDoDesfazer(supabase, session.activeTenant.id, parsed.data.jobId);
  if (!r.ok) return r;
  const { plano, depois, comPronta, descricao, ultimaErrataId, saves } = r.previa;

  // A pronta que volta para a Produção: do job como fica ("antes") ao job
  // com as erratas de novo ("depois").
  const pronta = prontaTemConteudo(plano.pronta)
    ? {
        conteudo: plano.pronta,
        descricao,
        resumo: resumoDaPronta(plano),
        custo_orcado_antes: depois.custo,
        custo_orcado_depois: comPronta.custo,
        valor_job_antes: depois.valor_total,
        valor_job_depois: comPronta.valor_total,
        faturamento_previsto_antes: depois.faturamento_previsto,
        faturamento_previsto_depois: comPronta.faturamento_previsto,
      }
    : null;

  const p_plano = {
    apagar: plano.apagar,
    vermelhas: plano.vermelhas,
    restaurar: plano.restaurar.map((x) => x.id),
    grupos_restaurar: plano.gruposRestaurar,
    grupos_renomear: plano.gruposRenomear,
    itens_renomear: plano.itensRenomear,
    itens_mover: plano.itensMover,
    grupos_remover: plano.gruposRemover,
    meses_remover: plano.mesesRemover,
    espelhos: {
      valor_total: depois.valor_total,
      faturamento_previsto: depois.faturamento_previsto,
      faturamento_save_previsto: depois.faturamento_save_previsto,
    },
    pronta,
  };
  const doDesfazer = {
    p_job_id: parsed.data.jobId,
    p_motivo: parsed.data.motivo,
    p_ultima_errata_id: ultimaErrataId,
    p_plano,
  };
  const { error } =
    saves.length > 0
      ? await supabase.rpc("devolver_errata_e_saves", { ...doDesfazer, p_pedidos: saves, p_desfazer: true })
      : await supabase.rpc("desfazer_errata_do_job", doDesfazer);
  if (error) {
    console.error("[abertura-job.desfazer-errata]", error.message);
    return {
      ok: false,
      message: error.code === "P0001" ? error.message : "Não foi possível devolver a errata. Tente de novo.",
    };
  }

  await auditarSavesDevolvidos(session.activeTenant.id, parsed.data.jobId, saves);
  atualizarTelas(parsed.data.jobId);
  return { ok: true };
}

/** Tira a faixa da devolução do destaque na página do job, para todos
 *  (decisão 338). O motivo continua no card de Erratas. */
export async function tirarDevolucaoDoDestaque(
  devolucaoId: string,
  jobId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  await requireSession();
  if (!z.string().uuid().safeParse(devolucaoId).success || !z.string().uuid().safeParse(jobId).success) {
    return { ok: false, message: "Devolução inválida." };
  }
  const { error } = await createClient().rpc("tirar_devolucao_do_destaque", { p_devolucao_id: devolucaoId });
  if (error) {
    console.error("[job.devolucao.tirar-do-destaque]", error.message);
    return {
      ok: false,
      message: error.code === "P0001" ? error.message : "Não foi possível tirar do destaque. Tente de novo.",
    };
  }
  revalidatePath(`/jobs/${jobId}`);
  return { ok: true };
}
