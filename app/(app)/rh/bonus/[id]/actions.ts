"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import { createClient } from "@/lib/supabase/server";
import { pode } from "@/lib/permissoes";
import { calcularValorBonus } from "@/lib/bonus/calc";
import {
  casarImportacao,
  type LinhaXlsx,
  type LinhaImportada,
  type ColaboradorElegivel,
} from "@/lib/bonus/importador";

type Result = { ok: true } | { ok: false; message: string };
type ResultWith<T> = ({ ok: true } & T) | { ok: false; message: string };

// ---------------------------------------------------------------------------
// adicionarColaboradorNaFolha
// ---------------------------------------------------------------------------

const AdicionarInput = z.object({
  folhaId: z.string().uuid(),
  colaboradorId: z.string().uuid(),
  multiplicador: z.number().positive().nullable().optional(),
  valorManual: z.number().positive().nullable().optional(),
});

export async function adicionarColaboradorNaFolha(input: {
  folhaId: string;
  colaboradorId: string;
  multiplicador?: number | null;
  valorManual?: number | null;
}): Promise<ResultWith<{ id: string }>> {
  const session = await requireSession();
  if (!pode(session.activeRole, "rh.bonus.editar")) {
    return { ok: false, message: "Sem permissão para editar folha de bônus." };
  }

  const parsed = AdicionarInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Dados inválidos. Verifique os campos." };
  }

  const { folhaId, colaboradorId, multiplicador, valorManual } = parsed.data;
  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  // 1. Valida a folha
  const { data: folha, error: errFolha } = await supabase
    .from("bonus_folhas")
    .select("id, tenant_id, status")
    .eq("id", folhaId)
    .maybeSingle();

  if (errFolha || !folha) {
    return { ok: false, message: "Folha de bônus não encontrada." };
  }
  if (folha.tenant_id !== tenantId) {
    return { ok: false, message: "Folha de bônus não pertence ao tenant ativo." };
  }
  if (folha.status === "concluida") {
    return { ok: false, message: "Folha concluída não pode ser editada." };
  }

  // 2. Valida o colaborador
  const { data: colab, error: errColab } = await supabase
    .from("colaboradores")
    .select("id, tenant_id, nome, cpf, tipo_contratacao, funcao, status")
    .eq("id", colaboradorId)
    .maybeSingle();

  if (errColab || !colab) {
    return { ok: false, message: "Colaborador não encontrado." };
  }
  if (colab.tenant_id !== tenantId) {
    return { ok: false, message: "Colaborador não pertence ao tenant ativo." };
  }
  if (colab.status !== "ativo") {
    return { ok: false, message: "Colaborador inativo não pode ser adicionado." };
  }
  // Qualquer tipo de contratação pode receber bônus — California paga direto,
  // sem passar por contabilidade. Risco fiscal de não retenção pra CLT fica
  // registrado no ADR (decisão do negócio, não do sistema).

  // 3. Verifica duplicata
  const { data: jaExiste } = await supabase
    .from("bonus_linhas")
    .select("id")
    .eq("folha_id", folhaId)
    .eq("colaborador_id", colaboradorId)
    .maybeSingle();

  if (jaExiste) {
    return { ok: false, message: "Colaborador já está nesta folha de bônus." };
  }

  // 4. Busca salário vigente
  const { data: salarioRow, error: errSal } = await supabase
    .from("colaboradores_salarios")
    .select("valor")
    .eq("colaborador_id", colaboradorId)
    .eq("tenant_id", tenantId)
    .is("data_fim", null)
    .maybeSingle();

  if (errSal || !salarioRow) {
    return { ok: false, message: "Colaborador sem salário vigente cadastrado." };
  }

  const salario = Number(salarioRow.valor);

  // 5. Calcula o valor do bônus
  let valorBruto: number;
  try {
    const { valor } = calcularValorBonus({
      salario,
      multiplicador: multiplicador ?? null,
      valorManual: valorManual ?? null,
    });
    valorBruto = valor;
  } catch {
    return {
      ok: false,
      message: "Informe o multiplicador ou o valor manual do bônus.",
    };
  }

  // 6. Insere a linha
  const { data: novaLinha, error: errInsert } = await supabase
    .from("bonus_linhas")
    .insert({
      tenant_id: tenantId,
      folha_id: folhaId,
      colaborador_id: colaboradorId,
      snapshot_nome: colab.nome,
      snapshot_cpf: colab.cpf ?? null,
      snapshot_tipo_contratacao: colab.tipo_contratacao,
      snapshot_funcao: colab.funcao,
      snapshot_salario: salario.toFixed(2),
      multiplicador: multiplicador != null ? multiplicador.toString() : null,
      valor_bruto: valorBruto.toFixed(2),
      status: "rascunho",
    })
    .select("id")
    .single();

  if (errInsert || !novaLinha) {
    if (errInsert?.code === "23505") {
      return { ok: false, message: "Colaborador já está nesta folha de bônus." };
    }
    console.error("[rh.bonus.actions] adicionarColaboradorNaFolha:", errInsert?.message);
    return { ok: false, message: "Erro ao adicionar colaborador à folha." };
  }

  await logAuditEvent({
    acao: "rh.bonus.linha.criada",
    tenantId,
    entidadeTipo: "bonus_linhas",
    entidadeId: novaLinha.id,
    metadata: {
      bonus_folha_id: folhaId,
      bonus_linha_id: novaLinha.id,
      valor_bruto: valorBruto.toFixed(2),
      multiplicador: multiplicador ?? null,
    },
  });

  revalidatePath(`/rh/bonus/${folhaId}`);
  return { ok: true, id: novaLinha.id };
}

// ---------------------------------------------------------------------------
// editarLinhaBonus
// ---------------------------------------------------------------------------

const EditarInput = z.object({
  linhaId: z.string().uuid(),
  multiplicador: z.number().positive().nullable().optional(),
  valorManual: z.number().positive().nullable().optional(),
  observacao: z.string().max(500).nullable().optional(),
});

export async function editarLinhaBonus(input: {
  linhaId: string;
  multiplicador?: number | null;
  valorManual?: number | null;
  observacao?: string | null;
}): Promise<Result> {
  const session = await requireSession();
  if (!pode(session.activeRole, "rh.bonus.editar")) {
    return { ok: false, message: "Sem permissão para editar folha de bônus." };
  }

  const parsed = EditarInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Dados inválidos." };
  }

  const { linhaId, multiplicador, valorManual, observacao } = parsed.data;
  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  // 1. Busca a linha e valida
  const { data: linha, error: errLinha } = await supabase
    .from("bonus_linhas")
    .select("id, tenant_id, status, snapshot_salario, multiplicador, valor_bruto, observacao")
    .eq("id", linhaId)
    .maybeSingle();

  if (errLinha || !linha) {
    return { ok: false, message: "Linha não encontrada." };
  }
  if (linha.tenant_id !== tenantId) {
    return { ok: false, message: "Linha não pertence ao tenant ativo." };
  }
  if (linha.status !== "rascunho") {
    return { ok: false, message: "Linha já enviada, não editável." };
  }

  // 2. Calcula novo valor se necessário
  const atualizacoes: Record<string, unknown> = {};

  if (multiplicador !== undefined || valorManual !== undefined) {
    const salario = Number(linha.snapshot_salario);

    // Fix I2: quando o caller passa só valorManual (sem multiplicador explícito),
    // zerar o multiplicador salvo — senão calcularValorBonus prioriza o antigo e
    // o valorManual é silenciosamente ignorado.
    const multiplicadorEfetivo: number | null =
      multiplicador !== undefined
        ? multiplicador ?? null
        : valorManual !== undefined
          ? null // zera multiplicador salvo para dar espaço ao valorManual
          : (linha.multiplicador ? Number(linha.multiplicador) : null);

    try {
      const { valor } = calcularValorBonus({
        salario,
        multiplicador: multiplicadorEfetivo,
        valorManual: valorManual !== undefined ? valorManual ?? null : null,
      });
      atualizacoes.valor_bruto = valor.toFixed(2);
    } catch {
      return {
        ok: false,
        message: "Informe o multiplicador ou o valor manual do bônus.",
      };
    }
    if (multiplicador !== undefined) {
      atualizacoes.multiplicador = multiplicador != null ? multiplicador.toString() : null;
    } else if (valorManual !== undefined) {
      // Quando só valorManual foi fornecido, persistir multiplicador=null para
      // deixar claro que o valor é manual (não multiplicador de salário).
      atualizacoes.multiplicador = null;
    }
  }

  if (observacao !== undefined) {
    atualizacoes.observacao = observacao ?? null;
  }

  if (Object.keys(atualizacoes).length === 0) {
    return { ok: true };
  }

  const { error: errUpdate } = await supabase
    .from("bonus_linhas")
    .update(atualizacoes)
    .eq("id", linhaId)
    .eq("tenant_id", tenantId);

  if (errUpdate) {
    if (errUpdate.code === "P0001") {
      // trigger de imutabilidade
      return { ok: false, message: "Linha já enviada, não editável." };
    }
    console.error("[rh.bonus.actions] editarLinhaBonus:", errUpdate.message);
    return { ok: false, message: "Erro ao editar linha de bônus." };
  }

  await logAuditEvent({
    acao: "rh.bonus.linha.editada",
    tenantId,
    entidadeTipo: "bonus_linhas",
    entidadeId: linhaId,
    metadata: {
      bonus_linha_id: linhaId,
      antes: {
        multiplicador: linha.multiplicador,
        valor_bruto: linha.valor_bruto,
        observacao: linha.observacao,
      },
      depois: atualizacoes,
    },
  });

  // busca folha_id para revalidar
  const { data: linhaComFolha } = await supabase
    .from("bonus_linhas")
    .select("folha_id")
    .eq("id", linhaId)
    .maybeSingle();

  if (linhaComFolha?.folha_id) {
    revalidatePath(`/rh/bonus/${linhaComFolha.folha_id}`);
  }

  return { ok: true };
}

// ---------------------------------------------------------------------------
// removerLinhaBonus
// ---------------------------------------------------------------------------

const RemoverInput = z.object({
  linhaId: z.string().uuid(),
});

export async function removerLinhaBonus(input: {
  linhaId: string;
}): Promise<Result> {
  const session = await requireSession();
  if (!pode(session.activeRole, "rh.bonus.editar")) {
    return { ok: false, message: "Sem permissão para editar folha de bônus." };
  }

  const parsed = RemoverInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "ID inválido." };
  }

  const { linhaId } = parsed.data;
  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  // 1. Busca a linha
  const { data: linha, error: errLinha } = await supabase
    .from("bonus_linhas")
    .select("id, tenant_id, folha_id, status, snapshot_nome, valor_bruto")
    .eq("id", linhaId)
    .maybeSingle();

  if (errLinha || !linha) {
    return { ok: false, message: "Linha não encontrada." };
  }
  if (linha.tenant_id !== tenantId) {
    return { ok: false, message: "Linha não pertence ao tenant ativo." };
  }
  if (linha.status !== "rascunho") {
    return { ok: false, message: "Apenas linhas em rascunho podem ser removidas." };
  }

  const { error: errDelete } = await supabase
    .from("bonus_linhas")
    .delete()
    .eq("id", linhaId)
    .eq("tenant_id", tenantId);

  if (errDelete) {
    console.error("[rh.bonus.actions] removerLinhaBonus:", errDelete.message);
    return { ok: false, message: "Erro ao remover linha de bônus." };
  }

  await logAuditEvent({
    acao: "rh.bonus.linha.removida",
    tenantId,
    entidadeTipo: "bonus_linhas",
    entidadeId: linhaId,
    metadata: {
      bonus_linha_id: linhaId,
      bonus_folha_id: linha.folha_id,
      snapshot_nome: linha.snapshot_nome,
      valor_bruto: linha.valor_bruto,
    },
  });

  revalidatePath(`/rh/bonus/${linha.folha_id}`);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// enviarLinhasBonus
// ---------------------------------------------------------------------------

const EnviarInput = z.object({
  folhaId: z.string().uuid(),
  linhaIds: z.array(z.string().uuid()).min(1),
});

export async function enviarLinhasBonus(input: {
  folhaId: string;
  linhaIds: string[];
}): Promise<
  | { ok: true; enviadas: { linhaId: string; folhaPagamentoId: string }[]; rejeitadas: { linhaId: string; motivo: string }[] }
  | { ok: false; message: string }
> {
  const session = await requireSession();
  if (!pode(session.activeRole, "rh.bonus.enviar")) {
    return { ok: false, message: "Sem permissão para enviar linhas de bônus." };
  }

  const parsed = EnviarInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Dados inválidos. Verifique os campos." };
  }

  const { folhaId, linhaIds } = parsed.data;
  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  // 1. Valida a folha
  const { data: folha, error: errFolha } = await supabase
    .from("bonus_folhas")
    .select("id, tenant_id, status, competencia_ano, competencia_mes")
    .eq("id", folhaId)
    .maybeSingle();

  if (errFolha || !folha) {
    return { ok: false, message: "Folha de bônus não encontrada." };
  }
  if (folha.tenant_id !== tenantId) {
    return { ok: false, message: "Folha de bônus não pertence ao tenant ativo." };
  }
  if (folha.status === "concluida") {
    return { ok: false, message: "Folha concluída não pode ser alterada." };
  }

  // 2. Busca as linhas solicitadas
  const { data: linhasData, error: errLinhas } = await supabase
    .from("bonus_linhas")
    .select("id, tenant_id, folha_id, colaborador_id, status, valor_bruto")
    .in("id", linhaIds)
    .eq("folha_id", folhaId)
    .eq("tenant_id", tenantId);

  if (errLinhas) {
    console.error("[rh.bonus.actions] enviarLinhasBonus busca linhas:", errLinhas.message);
    return { ok: false, message: "Erro ao buscar linhas de bônus." };
  }

  const linhas = linhasData ?? [];
  const enviadas: { linhaId: string; folhaPagamentoId: string }[] = [];
  const rejeitadas: { linhaId: string; motivo: string }[] = [];

  // Fix I3: batch-query todos os colaboradores de uma vez para evitar N+1.
  // Review Focus #2: valida tipo_contratacao e status no momento do envio,
  // não só no momento da criação da linha.
  const colabIds = linhas.map((l) => l.colaborador_id);
  const { data: colabsData, error: errColabs } = await supabase
    .from("colaboradores")
    .select("id, tipo_contratacao, status")
    .in("id", colabIds)
    .eq("tenant_id", tenantId);

  if (errColabs) {
    console.error("[rh.bonus.actions] enviarLinhasBonus batch colabs:", errColabs.message);
    return { ok: false, message: "Erro ao validar colaboradores." };
  }

  const snapMap = new Map(
    (colabsData ?? []).map((c) => [c.id, c] as [string, { id: string; tipo_contratacao: string; status: string }]),
  );

  // 3. Processa linha a linha
  for (const linha of linhas) {
    if (linha.status !== "rascunho") {
      rejeitadas.push({ linhaId: linha.id, motivo: `Linha não está em rascunho (status: ${linha.status}).` });
      continue;
    }

    // Usa o Map pré-carregado (uma query para todos, não N queries).
    const colab = snapMap.get(linha.colaborador_id);

    if (!colab) {
      rejeitadas.push({ linhaId: linha.id, motivo: "Colaborador não encontrado no cadastro atual." });
      continue;
    }
    if (colab.status !== "ativo") {
      rejeitadas.push({ linhaId: linha.id, motivo: `Colaborador inativo (status: ${colab.status}). Remova a linha antes de enviar.` });
      continue;
    }
    // Aceita qualquer tipo de contratação — California paga direto. Removido
    // o guard de Review Focus #2 porque o módulo deixou de restringir tipo.

    // 4. Insere folhas_pagamento com tipo='bonus'
    const { data: novaFolha, error: errInsert } = await supabase
      .from("folhas_pagamento")
      .insert({
        tenant_id: tenantId,
        colaborador_id: linha.colaborador_id,
        competencia_ano: folha.competencia_ano,
        competencia_mes: folha.competencia_mes,
        salario_base: Number(linha.valor_bruto).toFixed(2),
        status: "enviada",
        tipo: "bonus",
        origem: "california",
        bonus_linha_id: linha.id,
      })
      .select("id")
      .single();

    if (errInsert || !novaFolha) {
      console.error("[rh.bonus.actions] enviarLinhasBonus insert folha:", errInsert?.message);
      rejeitadas.push({ linhaId: linha.id, motivo: "Erro ao criar registro de pagamento. Tente novamente." });
      continue;
    }

    // 4.1 Replica o pacote de alocação vigente do colaborador para
    // folhas_pagamento_alocacoes. Sem isso, o bônus chega em Contas a Pagar
    // sem rateio por empresa/regional e some do DRE e do fluxo de caixa por
    // empresa. Mesmo padrão do 13º (lib/decimo-terceiro/enviar-selecionadas-core.ts)
    // e das férias (lib/ferias/criar-folhas-pagamento.ts): se a RPC falhar,
    // loga e segue — não bloqueia o envio, mas registra pra investigação.
    const { error: errAloc } = await supabase.rpc("replicar_alocacao_para_folha", {
      p_folha_id: novaFolha.id,
    });
    if (errAloc) {
      console.error(
        "[rh.bonus.actions] enviarLinhasBonus replicar_alocacao_para_folha:",
        errAloc.message,
      );
    }

    // 5. Atualiza bonus_linha status → enviada
    const { error: errUpdate } = await supabase
      .from("bonus_linhas")
      .update({
        status: "enviada",
        enviada_em: new Date().toISOString(),
        enviada_por: session.profile.id,
      })
      .eq("id", linha.id)
      .eq("tenant_id", tenantId);

    if (errUpdate) {
      console.error("[rh.bonus.actions] enviarLinhasBonus update linha:", errUpdate.message);
      // O UPDATE de bonus_linhas falhou depois do INSERT em folhas_pagamento.
      // Reverter o INSERT para evitar estado inconsistente (colaborador vê NF
      // pendente no quadro, mas RH ainda enxerga a linha como rascunho).
      const { error: errRollback } = await supabase
        .from("folhas_pagamento")
        .delete()
        .eq("id", novaFolha.id)
        .eq("tenant_id", tenantId);

      if (errRollback) {
        console.warn(
          "[rh.bonus.actions] enviarLinhasBonus rollback falhou — limpeza manual necessária:",
          `folhas_pagamento.id=${novaFolha.id}`,
          errRollback.message
        );
        rejeitadas.push({
          linhaId: linha.id,
          motivo:
            "Falha ao finalizar envio — tente novamente (limpeza manual necessária: folhas_pagamento.id=" +
            novaFolha.id +
            ").",
        });
      } else {
        rejeitadas.push({
          linhaId: linha.id,
          motivo: "Falha ao finalizar envio — tente novamente (revertido).",
        });
      }
      continue;
    }

    enviadas.push({ linhaId: linha.id, folhaPagamentoId: novaFolha.id });

    // 6. Audit por linha
    await logAuditEvent({
      acao: "rh.bonus.linha.enviada",
      tenantId,
      entidadeTipo: "bonus_linhas",
      entidadeId: linha.id,
      metadata: {
        bonus_folha_id: folhaId,
        bonus_linha_id: linha.id,
        folha_pagamento_id: novaFolha.id,
        valor: linha.valor_bruto,
      },
    });
  }

  // 7. Recalcula status da bonus_folha
  const { data: todasLinhas } = await supabase
    .from("bonus_linhas")
    .select("status")
    .eq("folha_id", folhaId)
    .eq("tenant_id", tenantId);

  const statusSet = new Set((todasLinhas ?? []).map((l) => l.status as string));
  let novoStatusFolha: string;
  if (statusSet.size === 0) {
    novoStatusFolha = "rascunho";
  } else if (statusSet.has("rascunho") && (statusSet.has("enviada") || statusSet.has("aprovada") || statusSet.has("paga"))) {
    novoStatusFolha = "parcial_enviada";
  } else if (!statusSet.has("rascunho") && !statusSet.has("devolvida") && [...statusSet].every((s) => s === "paga")) {
    novoStatusFolha = "concluida";
  } else if (!statusSet.has("rascunho") && !statusSet.has("devolvida")) {
    novoStatusFolha = "enviada";
  } else if (!statusSet.has("enviada") && !statusSet.has("aprovada") && !statusSet.has("paga")) {
    // Fix I1 (Option B): `devolvida` é valor vestigial do enum — o trigger
    // fn_folha_bonus_propaga_devolucao reverte linhas devolvidas pra `rascunho`
    // antes que o app as leia. Chegar aqui com `devolvida` = folha só tem
    // rascunho+devolvida (sem nada em voo), o comportamento correto é rascunho.
    novoStatusFolha = "rascunho";
  } else if (statusSet.has("devolvida") && (statusSet.has("enviada") || statusSet.has("aprovada") || statusSet.has("paga"))) {
    // Mistura de devolvida com linhas em voo → parcial_enviada (defensivo).
    novoStatusFolha = "parcial_enviada";
  } else {
    novoStatusFolha = "parcial_enviada";
  }

  await supabase
    .from("bonus_folhas")
    .update({ status: novoStatusFolha })
    .eq("id", folhaId)
    .eq("tenant_id", tenantId);

  revalidatePath(`/rh/bonus/${folhaId}`);
  revalidatePath("/financeiro/contas-a-pagar");

  return { ok: true, enviadas, rejeitadas };
}

// ---------------------------------------------------------------------------
// previewImportacaoBonus
// ---------------------------------------------------------------------------

export async function previewImportacaoBonus(input: {
  folhaId: string;
  linhasXlsx: LinhaXlsx[];
}): Promise<
  | { ok: true; importadas: LinhaImportada[]; rejeitadas: import("@/lib/bonus/importador").LinhaRejeitada[] }
  | { ok: false; message: string }
> {
  const session = await requireSession();
  if (!pode(session.activeRole, "rh.bonus.editar")) {
    return { ok: false, message: "Sem permissão para editar folha de bônus." };
  }

  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  // 1. Valida folha
  const { data: folha, error: errFolha } = await supabase
    .from("bonus_folhas")
    .select("id, tenant_id, status")
    .eq("id", input.folhaId)
    .maybeSingle();

  if (errFolha || !folha) {
    return { ok: false, message: "Folha de bônus não encontrada." };
  }
  if (folha.tenant_id !== tenantId) {
    return { ok: false, message: "Folha de bônus não pertence ao tenant ativo." };
  }
  if (folha.status === "concluida") {
    return { ok: false, message: "Folha concluída não pode ser editada." };
  }

  // 2. Colaboradores elegíveis (pj/mei ativos com salário vigente)
  const { data: colabsData, error: errColabs } = await supabase
    .from("colaboradores")
    .select("id, nome, tipo_contratacao, status, colaboradores_salarios!inner(valor)")
    .eq("tenant_id", tenantId)
    .eq("status", "ativo")
    .is("colaboradores_salarios.data_fim", null);

  if (errColabs) {
    console.error("[rh.bonus.actions] previewImportacaoBonus colabs:", errColabs.message);
    return { ok: false, message: "Erro ao buscar colaboradores elegíveis." };
  }

  type ColabRow = {
    id: string;
    nome: string;
    tipo_contratacao: string;
    status: string;
    colaboradores_salarios: Array<{ valor: string }>;
  };

  const elegiveis: ColaboradorElegivel[] = ((colabsData ?? []) as ColabRow[])
    .filter((c) => c.colaboradores_salarios.length > 0)
    .map((c) => ({
      id: c.id,
      nome: c.nome,
      tipo_contratacao: c.tipo_contratacao as ColaboradorElegivel["tipo_contratacao"],
      salario: Number(c.colaboradores_salarios[0].valor),
      ativo: c.status === "ativo",
    }));

  // 3. Colaboradores já na folha
  const { data: linhasExistentes, error: errLinhas } = await supabase
    .from("bonus_linhas")
    .select("colaborador_id")
    .eq("folha_id", input.folhaId)
    .eq("tenant_id", tenantId);

  if (errLinhas) {
    console.error("[rh.bonus.actions] previewImportacaoBonus linhas:", errLinhas.message);
    return { ok: false, message: "Erro ao verificar linhas existentes." };
  }

  const jaNaFolha = new Set((linhasExistentes ?? []).map((l) => l.colaborador_id));

  // 4. Casa a importação
  const { importadas, rejeitadas } = casarImportacao({
    linhasXlsx: input.linhasXlsx,
    elegiveis,
    jaNaFolha,
  });

  return { ok: true, importadas, rejeitadas };
}

// ---------------------------------------------------------------------------
// importarBonusXlsxEmLote
// ---------------------------------------------------------------------------

export async function importarBonusXlsxEmLote(input: {
  folhaId: string;
  linhasParaImportar: LinhaImportada[];
}): Promise<ResultWith<{ criadas: number }>> {
  const session = await requireSession();
  if (!pode(session.activeRole, "rh.bonus.editar")) {
    return { ok: false, message: "Sem permissão para editar folha de bônus." };
  }

  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  // 1. Valida folha
  const { data: folha, error: errFolha } = await supabase
    .from("bonus_folhas")
    .select("id, tenant_id, status")
    .eq("id", input.folhaId)
    .maybeSingle();

  if (errFolha || !folha) {
    return { ok: false, message: "Folha de bônus não encontrada." };
  }
  if (folha.tenant_id !== tenantId) {
    return { ok: false, message: "Folha de bônus não pertence ao tenant ativo." };
  }
  if (folha.status === "concluida") {
    return { ok: false, message: "Folha concluída não pode ser editada." };
  }

  if (input.linhasParaImportar.length === 0) {
    return { ok: false, message: "Nenhuma linha para importar." };
  }

  // 2. Batch query: busca snapshot completo de todos os colaboradores de uma vez
  const colabIds = input.linhasParaImportar.map(l => l.colaborador_id);
  const { data: colabsSnap, error: errColabs } = await supabase
    .from("colaboradores")
    .select("id, nome, cpf, tipo_contratacao, funcao")
    .in("id", colabIds)
    .eq("tenant_id", tenantId);

  if (errColabs) {
    console.error("[rh.bonus.actions] importarBonusXlsxEmLote batch query:", errColabs.message);
    return { ok: false, message: "Erro ao buscar dados de colaboradores. Tente novamente." };
  }

  const snapMap = new Map((colabsSnap ?? []).map(c => [c.id, c]));

  // 3. Monta inserts verificando cada ID no mapa
  const inserts: Record<string, unknown>[] = [];

  for (const linha of input.linhasParaImportar) {
    const colab = snapMap.get(linha.colaborador_id);

    if (!colab) {
      console.error("[rh.bonus.actions] importarBonusXlsxEmLote colab não encontrado:", linha.colaborador_id);
      return {
        ok: false,
        message: `Colaborador não encontrado ao importar: ${linha.nome_xlsx}.`,
      };
    }

    inserts.push({
      tenant_id: tenantId,
      folha_id: input.folhaId,
      colaborador_id: linha.colaborador_id,
      snapshot_nome: colab.nome,
      snapshot_cpf: colab.cpf ?? null,
      snapshot_tipo_contratacao: colab.tipo_contratacao,
      snapshot_funcao: colab.funcao,
      snapshot_salario: linha.snapshot_salario.toFixed(2),
      multiplicador: linha.multiplicador != null ? linha.multiplicador.toString() : null,
      valor_bruto: linha.valor_bruto.toFixed(2),
    });
  }

  // 4. Bulk insert atômico
  const { error: errInsert } = await supabase
    .from("bonus_linhas")
    .insert(inserts);

  if (errInsert) {
    if (errInsert.code === "23505") {
      return { ok: false, message: "Um ou mais colaboradores já estão nesta folha de bônus." };
    }
    console.error("[rh.bonus.actions] importarBonusXlsxEmLote insert:", errInsert.message);
    return { ok: false, message: "Erro ao importar linhas. Tente novamente." };
  }

  // 5. Audit em lote
  await logAuditEvent({
    acao: "rh.bonus.linhas.importadas_em_lote",
    tenantId,
    entidadeTipo: "bonus_folhas",
    entidadeId: input.folhaId,
    metadata: {
      bonus_folha_id: input.folhaId,
      total: inserts.length,
    },
  });

  revalidatePath(`/rh/bonus/${input.folhaId}`);
  return { ok: true, criadas: inserts.length };
}
