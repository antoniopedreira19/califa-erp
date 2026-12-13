"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import { createClient } from "@/lib/supabase/server";
import { listarCompetenciasComLinhaPjEditavel } from "@/lib/queries/beneficios";

export type VinculoParaRetroativo = {
  id: string;
  beneficio_nome: string;
  operadora: string;
  desconto_titular_em: "pj" | "clt";
  desconto_deps_em: "pj" | "clt";
  data_inicio: string;
  data_fim: string | null;
};

/**
 * Lista vínculos (ativos + encerrados) de um colaborador pro select do modal
 * de retroativo. Inclui encerrados porque retro de vínculo passado é válido.
 */
export async function listarVinculosParaRetroativo(
  colaboradorId: string,
): Promise<VinculoParaRetroativo[]> {
  const session = await requireSession();
  const supabase = createClient();
  const { data, error } = await supabase
    .from("colaborador_beneficio")
    .select(
      `id, data_inicio, data_fim,
       desconto_titular_em, desconto_deps_em,
       colaboradores!inner(tenant_id),
       beneficios!inner(nome, operadora)`,
    )
    .eq("colaborador_id", colaboradorId)
    .order("data_fim", { ascending: false, nullsFirst: true })
    .order("data_inicio", { ascending: false });
  if (error) {
    console.error("[retroativos.vinculos]", error);
    return [];
  }
  const raws = (data ?? []) as unknown as Array<{
    id: string;
    data_inicio: string;
    data_fim: string | null;
    desconto_titular_em: "pj" | "clt";
    desconto_deps_em: "pj" | "clt";
    colaboradores: { tenant_id: string } | null;
    beneficios: { nome: string; operadora: string } | null;
  }>;
  // Se algum vínculo veio de outro tenant, isso é bug de contexto —
  // melhor estourar do que silenciosamente esconder.
  const alheios = raws.filter(
    (r) => r.colaboradores?.tenant_id !== session.activeTenant.id,
  );
  if (alheios.length > 0) {
    console.error(
      "[retroativos.vinculos] colab de outro tenant",
      colaboradorId,
      alheios.length,
    );
    return [];
  }
  return raws.map((r) => ({
    id: r.id,
    beneficio_nome: r.beneficios?.nome ?? "",
    operadora: r.beneficios?.operadora ?? "",
    desconto_titular_em: r.desconto_titular_em,
    desconto_deps_em: r.desconto_deps_em,
    data_inicio: r.data_inicio,
    data_fim: r.data_fim,
  }));
}

/**
 * Lista competências com folha PJ aberta (rascunho ou pendente_correcao) de
 * um colaborador — alimenta o select de cobrança no modal de retroativo.
 */
export async function listarCompetenciasParaRetroativo(
  colaboradorId: string,
): Promise<Array<{ ano: number; mes: number }>> {
  const session = await requireSession();
  return listarCompetenciasComLinhaPjEditavel({
    tenantId: session.activeTenant.id,
    colaboradorId,
  });
}

/**
 * Breakdown de desconto_beneficios de uma linha PJ pra exibir no drawer:
 * separa mensalidade de retros com ref. origem. Wrapper da query homônima
 * pra poder ser chamado do client component.
 */
export async function obterBreakdownDescontoBeneficiosAction(
  folhaPagamentoId: string,
): Promise<
  | { ok: true; mensalidade: number; total: number; retros: Array<{ retroativo_id: string; beneficio_nome: string; operadora: string; competencia_origem_ano: number; competencia_origem_mes: number; valor: number }> }
  | { ok: false; message: string }
> {
  await requireSession();
  try {
    const { obterBreakdownDescontoBeneficios } = await import("@/lib/queries/beneficios");
    const data = await obterBreakdownDescontoBeneficios({ folhaPagamentoId });
    return {
      ok: true,
      mensalidade: data.mensalidade,
      total: data.total,
      retros: data.retros,
    };
  } catch (err) {
    console.error("[retroativos.breakdown]", err);
    return { ok: false, message: "Erro ao carregar breakdown." };
  }
}

type LancarResult =
  | { ok: true; id: string }
  | { ok: false; message: string };

type EditarResult = { ok: true } | { ok: false; message: string };

type ExcluirResult = { ok: true } | { ok: false; message: string };

function assertAdminRhFin(role: string): { ok: false; message: string } | null {
  if (role !== "administrador" && role !== "rh" && role !== "financeiro") {
    return { ok: false, message: "Sem permissão para esta ação." };
  }
  return null;
}

function traduzErroTrigger(message: string): string | null {
  const match = message.match(/retroativo_imutavel_folha_(\w+)/);
  if (!match) return null;
  const status = match[1];
  if (status === "enviada") {
    return "Este retroativo já foi cobrado numa folha enviada ao Financeiro. Peça pro Financeiro reprovar a linha antes de editar/excluir.";
  }
  if (status === "aprovada") {
    return "Este retroativo já foi cobrado numa folha aprovada. Peça pro Financeiro devolver a linha antes de editar/excluir.";
  }
  if (status === "paga") {
    return "Este retroativo já foi cobrado numa folha paga — não dá pra desfazer.";
  }
  if (status === "cancelada_rescisao") {
    return "Este retroativo está vinculado a uma folha cancelada por rescisão.";
  }
  return `Operação bloqueada: folha está em ${status}.`;
}

function compInt(ano: number, mes: number): number {
  return ano * 100 + mes;
}

function primeiroDia(ano: number, mes: number): Date {
  return new Date(ano, mes - 1, 1);
}

function ultimoDia(ano: number, mes: number): Date {
  return new Date(ano, mes, 0);
}

export async function lancarRetroativo(input: {
  colaboradorId: string;
  colaboradorBeneficioId: string;
  competenciaOrigemAno: number;
  competenciaOrigemMes: number;
  competenciaCobrancaAno: number;
  competenciaCobrancaMes: number;
  valor: number;
  motivo: string;
}): Promise<LancarResult> {
  const session = await requireSession();
  const bloqueio = assertAdminRhFin(session.activeRole);
  if (bloqueio) return bloqueio;

  const motivo = input.motivo.trim();
  if (!motivo) {
    return { ok: false, message: "Informe um motivo para o retroativo." };
  }
  if (input.valor <= 0) {
    return { ok: false, message: "Valor precisa ser maior que zero." };
  }
  if (
    compInt(input.competenciaOrigemAno, input.competenciaOrigemMes) >
    compInt(input.competenciaCobrancaAno, input.competenciaCobrancaMes)
  ) {
    return {
      ok: false,
      message: "Competência de origem não pode ser depois da cobrança.",
    };
  }

  const supabase = createClient();

  const { data: vinculo, error: errVinc } = await supabase
    .from("colaborador_beneficio")
    .select("colaborador_id, data_inicio, data_fim, colaboradores!inner(tenant_id)")
    .eq("id", input.colaboradorBeneficioId)
    .maybeSingle();
  if (errVinc || !vinculo) {
    return { ok: false, message: "Vínculo de benefício não encontrado." };
  }
  if (vinculo.colaborador_id !== input.colaboradorId) {
    return { ok: false, message: "Vínculo não pertence ao colaborador informado." };
  }
  const tenantDoVinculo = (
    vinculo.colaboradores as unknown as { tenant_id: string } | null
  )?.tenant_id;
  if (tenantDoVinculo !== session.activeTenant.id) {
    return { ok: false, message: "Vínculo pertence a outro tenant." };
  }

  const inicioOrigem = primeiroDia(
    input.competenciaOrigemAno,
    input.competenciaOrigemMes,
  );
  const fimOrigem = ultimoDia(
    input.competenciaOrigemAno,
    input.competenciaOrigemMes,
  );
  const dataInicio = new Date(vinculo.data_inicio);
  const dataFim = vinculo.data_fim ? new Date(vinculo.data_fim) : null;
  if (dataInicio > fimOrigem || (dataFim && dataFim < inicioOrigem)) {
    return {
      ok: false,
      message:
        "Vínculo não estava ativo na competência de origem. Escolha outro vínculo ou outra competência.",
    };
  }

  const { data: folhaAberta, error: errFolha } = await supabase
    .from("folhas_pagamento")
    .select("id, status")
    .eq("tenant_id", session.activeTenant.id)
    .eq("colaborador_id", input.colaboradorId)
    .eq("competencia_ano", input.competenciaCobrancaAno)
    .eq("competencia_mes", input.competenciaCobrancaMes)
    .eq("tipo", "salario")
    .eq("origem", "california")
    .in("status", ["rascunho", "pendente_correcao"])
    .maybeSingle();
  if (errFolha) {
    console.error("[retroativos.lancar.folha]", errFolha);
    return { ok: false, message: "Erro ao validar folha de cobrança." };
  }
  if (!folhaAberta) {
    const compLabel = `${String(input.competenciaCobrancaMes).padStart(2, "0")}/${input.competenciaCobrancaAno}`;
    return {
      ok: false,
      message: `Não há folha PJ aberta pra ${compLabel} deste colaborador. Gere/abra a folha da competência antes de lançar o retroativo, ou escolha outra competência onde a folha ainda não foi enviada.`,
    };
  }

  const { data: inserted, error: errIns } = await supabase
    .from("beneficio_retroativos")
    .insert({
      tenant_id: session.activeTenant.id,
      colaborador_id: input.colaboradorId,
      colaborador_beneficio_id: input.colaboradorBeneficioId,
      competencia_origem_ano: input.competenciaOrigemAno,
      competencia_origem_mes: input.competenciaOrigemMes,
      competencia_cobranca_ano: input.competenciaCobrancaAno,
      competencia_cobranca_mes: input.competenciaCobrancaMes,
      valor: input.valor,
      motivo,
    })
    .select("id")
    .single();
  if (errIns || !inserted) {
    console.error("[retroativos.lancar.insert]", errIns);
    return { ok: false, message: `Erro ao lançar retroativo: ${errIns?.message ?? "desconhecido"}` };
  }

  const { data: enriq } = await supabase
    .from("colaborador_beneficio")
    .select("beneficios!inner(nome, operadora)")
    .eq("id", input.colaboradorBeneficioId)
    .maybeSingle();
  const benef = (
    enriq?.beneficios as unknown as { nome: string; operadora: string } | null
  );

  await logAuditEvent({
    acao: "beneficio.retroativo.lancado",
    tenantId: session.activeTenant.id,
    entidadeTipo: "beneficio_retroativo",
    entidadeId: inserted.id,
    metadata: {
      colaborador_id: input.colaboradorId,
      vinculo_id: input.colaboradorBeneficioId,
      beneficio_nome: benef?.nome ?? null,
      operadora: benef?.operadora ?? null,
      competencia_origem: {
        ano: input.competenciaOrigemAno,
        mes: input.competenciaOrigemMes,
      },
      competencia_cobranca: {
        ano: input.competenciaCobrancaAno,
        mes: input.competenciaCobrancaMes,
      },
      valor: input.valor,
    },
  });

  const compPath = `${input.competenciaCobrancaAno}-${String(input.competenciaCobrancaMes).padStart(2, "0")}`;
  revalidatePath("/rh/beneficios");
  revalidatePath(`/rh/beneficios/colaborador/${input.colaboradorId}`);
  revalidatePath(`/rh/folhas/${compPath}`);

  return { ok: true, id: inserted.id };
}

export async function editarRetroativo(input: {
  id: string;
  valor?: number;
  motivo?: string;
  competenciaCobrancaAno?: number;
  competenciaCobrancaMes?: number;
}): Promise<EditarResult> {
  const session = await requireSession();
  const bloqueio = assertAdminRhFin(session.activeRole);
  if (bloqueio) return bloqueio;

  const supabase = createClient();
  const { data: atualRaw, error: errRead } = await supabase
    .from("beneficio_retroativos")
    .select("*")
    .eq("id", input.id)
    .maybeSingle();
  const atual = atualRaw as {
    id: string;
    tenant_id: string;
    colaborador_id: string;
    colaborador_beneficio_id: string;
    competencia_origem_ano: number;
    competencia_origem_mes: number;
    competencia_cobranca_ano: number;
    competencia_cobranca_mes: number;
    valor: number;
    motivo: string;
    cobrado_em_folha_id: string | null;
  } | null;
  if (errRead || !atual) {
    return { ok: false, message: "Retroativo não encontrado." };
  }
  if (atual.tenant_id !== session.activeTenant.id) {
    return { ok: false, message: "Retroativo pertence a outro tenant." };
  }

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (input.valor !== undefined) {
    if (input.valor <= 0) {
      return { ok: false, message: "Valor precisa ser maior que zero." };
    }
    patch.valor = input.valor;
  }
  if (input.motivo !== undefined) {
    const m = input.motivo.trim();
    if (!m) return { ok: false, message: "Motivo não pode ficar vazio." };
    patch.motivo = m;
  }
  if (
    input.competenciaCobrancaAno !== undefined ||
    input.competenciaCobrancaMes !== undefined
  ) {
    const novoAno = input.competenciaCobrancaAno ?? atual.competencia_cobranca_ano;
    const novoMes = input.competenciaCobrancaMes ?? atual.competencia_cobranca_mes;
    if (
      compInt(atual.competencia_origem_ano, atual.competencia_origem_mes) >
      compInt(novoAno, novoMes)
    ) {
      return { ok: false, message: "Nova cobrança não pode ser antes da origem." };
    }
    const { data: aberta } = await supabase
      .from("folhas_pagamento")
      .select("id")
      .eq("tenant_id", session.activeTenant.id)
      .eq("colaborador_id", atual.colaborador_id)
      .eq("competencia_ano", novoAno)
      .eq("competencia_mes", novoMes)
      .eq("tipo", "salario")
      .eq("origem", "california")
      .in("status", ["rascunho", "pendente_correcao"])
      .maybeSingle();
    if (!aberta) {
      const compLabel = `${String(novoMes).padStart(2, "0")}/${novoAno}`;
      return {
        ok: false,
        message: `Não há folha PJ aberta pra ${compLabel} deste colaborador.`,
      };
    }
    patch.competencia_cobranca_ano = novoAno;
    patch.competencia_cobranca_mes = novoMes;
  }

  const { error: errUpd } = await supabase
    .from("beneficio_retroativos")
    .update(patch)
    .eq("id", input.id);
  if (errUpd) {
    const traduzido = traduzErroTrigger(errUpd.message);
    if (traduzido) return { ok: false, message: traduzido };
    console.error("[retroativos.editar]", errUpd);
    return { ok: false, message: `Erro ao editar retroativo: ${errUpd.message}` };
  }

  // Se o retro estava marcado como cobrado numa folha em rascunho, recalcula
  // o desconto_beneficios da folha (mudou valor ou cobrança).
  if (atual.cobrado_em_folha_id) {
    await supabase.rpc("ressincronizar_salarios_pj", {
      p_tenant_id: session.activeTenant.id,
      p_ano: atual.competencia_cobranca_ano,
      p_mes: atual.competencia_cobranca_mes,
    });
  }

  await logAuditEvent({
    acao: "beneficio.retroativo.editado",
    tenantId: session.activeTenant.id,
    entidadeTipo: "beneficio_retroativo",
    entidadeId: input.id,
    metadata: {
      antes: {
        valor: Number(atual.valor),
        motivo: atual.motivo,
        competencia_cobranca_ano: atual.competencia_cobranca_ano,
        competencia_cobranca_mes: atual.competencia_cobranca_mes,
      },
      depois: patch,
    },
  });

  const compAtualPath = `${atual.competencia_cobranca_ano}-${String(atual.competencia_cobranca_mes).padStart(2, "0")}`;
  revalidatePath("/rh/beneficios");
  revalidatePath(`/rh/beneficios/colaborador/${atual.colaborador_id}`);
  revalidatePath(`/rh/folhas/${compAtualPath}`);
  if (
    input.competenciaCobrancaAno !== undefined ||
    input.competenciaCobrancaMes !== undefined
  ) {
    const novoAno = input.competenciaCobrancaAno ?? atual.competencia_cobranca_ano;
    const novoMes = input.competenciaCobrancaMes ?? atual.competencia_cobranca_mes;
    const novoPath = `${novoAno}-${String(novoMes).padStart(2, "0")}`;
    revalidatePath(`/rh/folhas/${novoPath}`);
  }

  return { ok: true };
}

export async function excluirRetroativo(input: {
  id: string;
}): Promise<ExcluirResult> {
  const session = await requireSession();
  const bloqueio = assertAdminRhFin(session.activeRole);
  if (bloqueio) return bloqueio;

  const supabase = createClient();
  const { data: atualRaw, error: errRead } = await supabase
    .from("beneficio_retroativos")
    .select("*")
    .eq("id", input.id)
    .maybeSingle();
  const atual = atualRaw as {
    id: string;
    tenant_id: string;
    colaborador_id: string;
    colaborador_beneficio_id: string;
    competencia_origem_ano: number;
    competencia_origem_mes: number;
    competencia_cobranca_ano: number;
    competencia_cobranca_mes: number;
    valor: number;
    motivo: string;
    cobrado_em_folha_id: string | null;
  } | null;
  if (errRead || !atual) {
    return { ok: false, message: "Retroativo não encontrado." };
  }
  if (atual.tenant_id !== session.activeTenant.id) {
    return { ok: false, message: "Retroativo pertence a outro tenant." };
  }

  const { error: errDel } = await supabase
    .from("beneficio_retroativos")
    .delete()
    .eq("id", input.id);
  if (errDel) {
    const traduzido = traduzErroTrigger(errDel.message);
    if (traduzido) return { ok: false, message: traduzido };
    console.error("[retroativos.excluir]", errDel);
    return { ok: false, message: `Erro ao excluir retroativo: ${errDel.message}` };
  }

  // Se o retro estava marcado em folha rascunho/pendente, recalcula o desconto.
  if (atual.cobrado_em_folha_id) {
    await supabase.rpc("ressincronizar_salarios_pj", {
      p_tenant_id: session.activeTenant.id,
      p_ano: atual.competencia_cobranca_ano,
      p_mes: atual.competencia_cobranca_mes,
    });
  }

  await logAuditEvent({
    acao: "beneficio.retroativo.excluido",
    tenantId: session.activeTenant.id,
    entidadeTipo: "beneficio_retroativo",
    entidadeId: input.id,
    metadata: {
      colaborador_id: atual.colaborador_id,
      valor: Number(atual.valor),
      cobrado_em_folha_id: atual.cobrado_em_folha_id,
    },
  });

  const compPath = `${atual.competencia_cobranca_ano}-${String(atual.competencia_cobranca_mes).padStart(2, "0")}`;
  revalidatePath("/rh/beneficios");
  revalidatePath(`/rh/beneficios/colaborador/${atual.colaborador_id}`);
  revalidatePath(`/rh/folhas/${compPath}`);

  return { ok: true };
}
