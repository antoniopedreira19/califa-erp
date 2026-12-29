"use server";

// Comitê de Aprovações (decisão 223): decidir, cancelar o envio e as regras.
// O pedido nasce nas telas de quem envia: `solicitarAprovacaoDaVersao`
// (versões) e `solicitarAprovacaoDaPP` (PPs a emitir). O banco guarda as
// transições (`comite_pedido_guarda`) e quem decide (`pode_decidir_no_comite`).
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import { pode } from "@/lib/permissoes";
import { listActiveMembers } from "@/lib/data/members";
import { aprovarVersaoPeloComite } from "@/app/(app)/orcamentos/[projetoId]/[orcId]/versoes/actions";
import type { RegrasDoComite } from "@/lib/calculos/limites-orcamento";
import { carregarEscopoDoMembro, carregarProjetosParaEscopo } from "@/lib/data/comite";
import type { ProjetoDoEscopo } from "@/app/(app)/comite/tipos";
import type { EscopoComite } from "@/lib/types";
import type { RegraDaDupla } from "@/lib/comite-dupla";
import type { RegraDaNegociada } from "@/lib/comite-negociada";

type Result = { ok: true } | { ok: false; message: string };

type Sessao = Awaited<ReturnType<typeof requireSession>>;
type Supabase = ReturnType<typeof createClient>;

async function podeDecidir(supabase: Supabase, tenantId: string): Promise<boolean> {
  const { data } = await supabase.rpc("pode_decidir_no_comite", { p_tenant_id: tenantId });
  return data === true;
}

async function negar(session: Sessao, acao: string, entidadeId: string | null) {
  await logAuditEvent({
    acao: "acao_negada",
    tenantId: session.activeTenant.id,
    entidadeTipo: "comite_pedido",
    entidadeId,
    metadata: { acao_tentada: acao, motivo: "fora_do_comite" },
  });
}

interface PedidoAlvo {
  id: string;
  tipo: "versao" | "pp";
  status: string;
  enviado_por: string;
  orcamento_id: string | null;
  job_id: string | null;
  pp_a_emitir_id: string | null;
}

async function carregarPedido(supabase: Supabase, tenantId: string, pedidoId: string) {
  const { data } = await supabase
    .from("comite_pedidos")
    .select("id, tipo, status, enviado_por, orcamento_id, job_id, pp_a_emitir_id")
    .eq("id", pedidoId)
    .eq("tenant_id", tenantId)
    .maybeSingle<PedidoAlvo>();
  return data;
}

/** Decisão 354: o pedido de PP de job sob a regra das duas aprovações. */
async function pedidoNaDupla(supabase: Supabase, tenantId: string, p: PedidoAlvo): Promise<boolean> {
  if (p.tipo !== "pp" || !p.job_id) return false;
  const { data, error } = await supabase.rpc("comite_dupla_do_job", { p_tenant_id: tenantId, p_job_id: p.job_id });
  if (error) console.error("[comite.dupla.job]", error.message);
  return Array.isArray(data) && data.length > 0;
}

/** As recusas das funções e gatilhos do Comitê já vêm em português para a
 *  tela; o resto (erro técnico) vira a mensagem padrão. */
function mensagemDoBanco(mensagem: string, padrao: string): string {
  const conhecidas = [
    "Esta PP é decidida só pelos aprovadores dos Pagamentos Atrasados.",
    "Esta PP precisa de duas aprovações: a obrigatória e mais uma.",
    "Você já aprovou esta PP.",
    "Esta aprovação já foi dada. Recarregue a página.",
    "Este pedido já foi decidido ou cancelado. Recarregue a página.",
    "Só um membro do Comitê de Aprovações decide este pedido.",
  ];
  return conhecidas.find((m) => mensagem.includes(m)) ?? padrao;
}

/** As telas de quem enviou, para mostrarem a decisão. */
async function revalidarOrigem(supabase: Supabase, p: PedidoAlvo) {
  if (p.tipo === "versao" && p.orcamento_id) {
    const { data } = await supabase
      .from("orcamentos")
      .select("projeto_id")
      .eq("id", p.orcamento_id)
      .maybeSingle<{ projeto_id: string }>();
    if (data) revalidatePath(`/orcamentos/${data.projeto_id}/${p.orcamento_id}`);
  }
  if (p.tipo === "pp" && p.job_id) revalidatePath(`/jobs/${p.job_id}`);
  revalidatePath("/comite");
}

/**
 * "Cancelar envio": quem enviou, ou quem poderia enviar (o GP da versão, a
 * produção da PP). A versão volta a ser editável; a PP a emitir, a ser
 * gerada ou enviada de novo.
 */
export async function cancelarEnvioAoComite(pedidoId: string): Promise<Result> {
  const session = await requireSession();
  const supabase = createClient();
  const tenantId = session.activeTenant.id;
  const pedido = await carregarPedido(supabase, tenantId, pedidoId);
  if (!pedido) return { ok: false, message: "Pedido não encontrado." };
  if (pedido.status !== "pendente") {
    return { ok: false, message: "Este pedido já foi decidido ou cancelado. Recarregue a página." };
  }
  const podeEnviar =
    pedido.tipo === "versao"
      ? pode(session.activeRole, "orcamentos.aprovar")
      : pode(session.activeRole, "jobs.emitir_pp");
  if (pedido.enviado_por !== session.profile.id && !podeEnviar) {
    await negar(session, "comite.cancelar_envio", pedidoId);
    return { ok: false, message: "Só quem enviou pode cancelar o envio." };
  }
  const { error } = await supabase
    .from("comite_pedidos")
    .update({ status: "cancelado" })
    .eq("id", pedidoId)
    .eq("tenant_id", tenantId)
    .eq("status", "pendente");
  if (error) {
    console.error("[comite.cancelar]", error.message);
    return { ok: false, message: "Não foi possível cancelar o envio." };
  }
  await logAuditEvent({
    acao: "comite.envio_cancelado",
    tenantId,
    entidadeTipo: "comite_pedido",
    entidadeId: pedidoId,
    metadata: { tipo: pedido.tipo },
  });
  await revalidarOrigem(supabase, pedido);
  return { ok: true };
}

/**
 * Aprovar: a versão é aprovada pelo Comitê (`aprovarVersaoPeloComite`); a
 * PP fica liberada para a produção gerar — o Comitê não gera a PP.
 */
export async function aprovarPedidoDoComite(pedidoId: string, comentario = ""): Promise<Result> {
  const session = await requireSession();
  const supabase = createClient();
  const tenantId = session.activeTenant.id;
  if (!(await podeDecidir(supabase, tenantId))) {
    await negar(session, "comite.aprovar", pedidoId);
    return { ok: false, message: "Só um membro de Aprovações decide este pedido." };
  }
  const pedido = await carregarPedido(supabase, tenantId, pedidoId);
  if (!pedido) return { ok: false, message: "Pedido não encontrado." };
  if (pedido.status !== "pendente") {
    return { ok: false, message: "Este pedido já foi decidido ou cancelado. Recarregue a página." };
  }

  const texto = comentario.trim().slice(0, 2000) || null;
  if (pedido.tipo === "versao") {
    const res = await aprovarVersaoPeloComite(pedidoId, texto);
    if (!res.ok) return { ok: false, message: res.message };
    await revalidarOrigem(supabase, pedido);
    return { ok: true };
  }

  const { data: aEmitir } = await supabase
    .from("pedidos_compra_a_emitir")
    .select("id, pp_id, excluida_em")
    .eq("id", pedido.pp_a_emitir_id!)
    .eq("tenant_id", tenantId)
    .maybeSingle<{ id: string; pp_id: string | null; excluida_em: string | null }>();
  if (!aEmitir || aEmitir.excluida_em) {
    return { ok: false, message: "A PP a emitir foi excluída. Recarregue a página." };
  }

  // Decisão 354: a PP de Pagamentos Atrasados pede duas aprovações. O banco
  // confere a vaga de quem aprova e só aprova o pedido com as duas.
  if (await pedidoNaDupla(supabase, tenantId, pedido)) {
    const { data: resultado, error: erroDupla } = await supabase.rpc("aprovar_pedido_do_comite_na_dupla", {
      p_pedido_id: pedidoId,
      p_comentario: texto,
    });
    if (erroDupla) {
      console.error("[comite.aprovar.dupla]", erroDupla.message);
      if (erroDupla.code === "42501") await negar(session, "comite.aprovar", pedidoId);
      return { ok: false, message: mensagemDoBanco(erroDupla.message, "Não foi possível registrar a aprovação.") };
    }
    await logAuditEvent({
      acao: resultado === "aprovado" ? "comite.pedido_aprovado" : "comite.pedido_aprovado_parcial",
      tenantId,
      entidadeTipo: "comite_pedido",
      entidadeId: pedidoId,
      metadata: { tipo: "pp", pp_a_emitir_id: pedido.pp_a_emitir_id, job_id: pedido.job_id, duas_aprovacoes: true },
    });
    await revalidarOrigem(supabase, pedido);
    return { ok: true };
  }

  const { error } = await supabase
    .from("comite_pedidos")
    .update({ status: "aprovado", comentario: texto })
    .eq("id", pedidoId)
    .eq("tenant_id", tenantId)
    .eq("status", "pendente");
  if (error) {
    console.error("[comite.aprovar.pp]", error.message);
    return { ok: false, message: "Não foi possível registrar a aprovação." };
  }
  await logAuditEvent({
    acao: "comite.pedido_aprovado",
    tenantId,
    entidadeTipo: "comite_pedido",
    entidadeId: pedidoId,
    metadata: { tipo: "pp", pp_a_emitir_id: pedido.pp_a_emitir_id, job_id: pedido.job_id },
  });
  await revalidarOrigem(supabase, pedido);
  return { ok: true };
}

/** Devolver, com o comentário de quem decidiu (obrigatório). */
export async function devolverPedidoDoComite(pedidoId: string, comentario: string): Promise<Result> {
  const session = await requireSession();
  const supabase = createClient();
  const tenantId = session.activeTenant.id;
  const texto = comentario.trim();
  if (!texto) return { ok: false, message: "Escreva o motivo da devolução." };
  if (texto.length > 2000) return { ok: false, message: "O motivo passou de 2.000 caracteres." };
  if (!(await podeDecidir(supabase, tenantId))) {
    await negar(session, "comite.devolver", pedidoId);
    return { ok: false, message: "Só um membro de Aprovações decide este pedido." };
  }
  const pedido = await carregarPedido(supabase, tenantId, pedidoId);
  if (!pedido) return { ok: false, message: "Pedido não encontrado." };
  if (pedido.status !== "pendente") {
    return { ok: false, message: "Este pedido já foi decidido ou cancelado. Recarregue a página." };
  }
  const { error } = await supabase
    .from("comite_pedidos")
    .update({ status: "devolvido", comentario: texto })
    .eq("id", pedidoId)
    .eq("tenant_id", tenantId)
    .eq("status", "pendente");
  if (error) {
    console.error("[comite.devolver]", error.message);
    // Decisão 354: a guarda das duas aprovações diz por que recusou.
    if (error.code === "42501") await negar(session, "comite.devolver", pedidoId);
    return { ok: false, message: mensagemDoBanco(error.message, "Não foi possível devolver o pedido.") };
  }
  await logAuditEvent({
    acao: "comite.pedido_devolvido",
    tenantId,
    entidadeTipo: "comite_pedido",
    entidadeId: pedidoId,
    metadata: { tipo: pedido.tipo },
  });
  await revalidarOrigem(supabase, pedido);
  return { ok: true };
}

/* ---- Configurações ------------------------------------------------------- */

function numeroValido(n: number, min: number, max: number) {
  return Number.isFinite(n) && n >= min && n <= max;
}

export async function salvarRegrasDoComite(regras: RegrasDoComite): Promise<Result> {
  const session = await requireSession();
  const supabase = createClient();
  const tenantId = session.activeTenant.id;
  if (!(await podeDecidir(supabase, tenantId))) {
    await negar(session, "comite.regras", null);
    return { ok: false, message: "Só os membros de Aprovações alteram as regras." };
  }
  if (!numeroValido(regras.resultadoMinimo, 0, 100)) {
    return { ok: false, message: "O resultado mínimo precisa ficar entre 0% e 100%." };
  }
  if (!numeroValido(regras.toleranciaValor, 0, 999_999_999)) {
    return { ok: false, message: "O valor da tolerância é inválido." };
  }
  if (!numeroValido(regras.toleranciaPct, 0, 100)) {
    return { ok: false, message: "O percentual da tolerância precisa ficar entre 0% e 100%." };
  }
  const { error } = await supabase.from("comite_config").upsert(
    {
      tenant_id: tenantId,
      resultado_ligado: regras.resultadoLigado,
      resultado_minimo: regras.resultadoMinimo,
      planejado_ligado: regras.planejadoLigado,
      pp_ligado: regras.ppLigado,
      linhas_vermelhas: regras.linhasVermelhas,
      tolerancia_ligada: regras.toleranciaLigada,
      tolerancia_valor: regras.toleranciaValor,
      tolerancia_pct: regras.toleranciaPct,
      admin_direto: regras.adminDireto,
      excecao_ligada: regras.excecaoLigada,
      atualizado_por: session.profile.id,
    },
    { onConflict: "tenant_id" },
  );
  if (error) {
    console.error("[comite.regras]", error.message);
    return { ok: false, message: "Não foi possível salvar as regras." };
  }
  await logAuditEvent({
    acao: "comite.regras_alteradas",
    tenantId,
    entidadeTipo: "comite_config",
    entidadeId: tenantId,
    metadata: { ...regras },
  });
  revalidatePath("/comite");
  return { ok: true };
}

/**
 * Decisão 354: a regra das duas aprovações nos Pagamentos Atrasados. O banco
 * (`salvar_dupla_do_comite`) confere quem decide, os membros e as escolhas.
 */
export async function salvarDuplaDoComite(regra: RegraDaDupla): Promise<Result> {
  const session = await requireSession();
  const supabase = createClient();
  const tenantId = session.activeTenant.id;
  if (!(await podeDecidir(supabase, tenantId))) {
    await negar(session, "comite.dupla", null);
    return { ok: false, message: "Só os membros de Aprovações alteram as regras." };
  }
  const { error } = await supabase.rpc("salvar_dupla_do_comite", {
    p_tenant_id: tenantId,
    p_ligada: regra.ligada,
    p_projeto_financeiro_id: regra.projetoFinanceiroId,
    p_obrigatorio_id: regra.obrigatorioId,
    p_outros_ids: regra.outrosIds,
  });
  if (error) {
    console.error("[comite.dupla.salvar]", error.message);
    const conhecidas = [
      "Escolha o projeto unificado dos Pagamentos Atrasados.",
      "Escolha quem aprova obrigatoriamente.",
      "Escolha ao menos um membro para a segunda aprovação.",
      "O aprovador obrigatório não pode estar também entre os outros.",
      "Quem aprova os Pagamentos Atrasados precisa ser membro de Aprovações.",
      "Só um membro de Aprovações altera as regras.",
    ];
    return {
      ok: false,
      message: conhecidas.find((m) => error.message.includes(m)) ?? "Não foi possível salvar a regra dos Pagamentos Atrasados.",
    };
  }
  await logAuditEvent({
    acao: "comite.dupla_alterada",
    tenantId,
    entidadeTipo: "comite_config",
    entidadeId: tenantId,
    metadata: { ...regra },
  });
  revalidatePath("/comite");
  return { ok: true };
}

/**
 * Decisão 366: a PP com condição negociada passa por Aprovações, e só a lista
 * decide. O banco (`salvar_negociada_do_comite`) confere quem salva e se
 * quem aprova é membro.
 */
export async function salvarNegociadaDoComite(regra: RegraDaNegociada): Promise<Result> {
  const session = await requireSession();
  const supabase = createClient();
  const tenantId = session.activeTenant.id;
  if (!(await podeDecidir(supabase, tenantId))) {
    await negar(session, "comite.negociada", null);
    return { ok: false, message: "Só os membros de Aprovações alteram as regras." };
  }
  const { error } = await supabase.rpc("salvar_negociada_do_comite", {
    p_tenant_id: tenantId,
    p_ligada: regra.ligada,
    p_aprovadores: regra.aprovadoresIds,
  });
  if (error) {
    console.error("[comite.negociada.salvar]", error.message);
    const conhecidas = [
      "Escolha ao menos uma pessoa para aprovar a condição negociada.",
      "Quem aprova a condição negociada precisa ser membro de Aprovações.",
      "Só um membro de Aprovações altera as regras.",
    ];
    return {
      ok: false,
      message: conhecidas.find((m) => error.message.includes(m)) ?? "Não foi possível salvar a regra da condição negociada.",
    };
  }
  await logAuditEvent({
    acao: "comite.negociada_alterada",
    tenantId,
    entidadeTipo: "comite_config",
    entidadeId: tenantId,
    metadata: { ...regra },
  });
  revalidatePath("/comite");
  return { ok: true };
}

export async function adicionarMembroDoComite(
  userId: string,
  escopo: EscopoComite = "todos",
  projetoIds: string[] = [],
): Promise<Result> {
  const session = await requireSession();
  const supabase = createClient();
  const tenantId = session.activeTenant.id;
  if (!(await podeDecidir(supabase, tenantId))) {
    await negar(session, "comite.membros", null);
    return { ok: false, message: "Só os membros de Aprovações alteram a lista de membros." };
  }
  // Validação de coerência de escopo
  if (escopo === "todos" && projetoIds.length > 0) {
    return { ok: false, message: "Escopo 'todos' não aceita lista de projetos." };
  }
  if (escopo === "projetos" && projetoIds.length === 0) {
    return { ok: false, message: "Escolha ao menos um projeto." };
  }
  // Só quem é do tenant, ativo e não freelancer (a mesma régua de
  // `is_comite_membro`). A lista vem da RPC: a RLS de `tenant_members` só
  // mostra a própria linha a quem não é administrador.
  const [ativos, perfil] = await Promise.all([
    listActiveMembers(tenantId),
    supabase.from("profiles").select("role").eq("id", userId).maybeSingle<{ role: string | null }>(),
  ]);
  if (!ativos.some((m) => m.id === userId) || perfil.data?.role === "freelancer") {
    return { ok: false, message: "Escolha um usuário ativo do sistema." };
  }
  const { data: novoMembro, error } = await supabase
    .from("comite_membros")
    .insert({ tenant_id: tenantId, user_id: userId, adicionado_por: session.profile.id, escopo })
    .select("id")
    .single<{ id: string }>();
  if (error) {
    if (error.code === "23505") {
      // Já é membro — sem mudança de estado, não audita
      revalidatePath("/comite");
      revalidatePath("/", "layout");
      return { ok: true };
    }
    console.error("[comite.membro.adicionar]", error.message);
    return { ok: false, message: "Não foi possível adicionar o membro." };
  }
  if (escopo === "projetos" && novoMembro) {
    const membroId = novoMembro.id;
    const { error: projError } = await supabase
      .from("comite_membros_projetos")
      .insert(projetoIds.map((id) => ({ membro_id: membroId, projeto_id: id, tenant_id: tenantId })));
    if (projError) {
      console.error("[comite.membro.adicionar.projetos]", projError.message);
      return { ok: false, message: "Não foi possível adicionar o membro." };
    }
  }
  await logAuditEvent({
    acao: "comite.membro_adicionado",
    tenantId,
    entidadeTipo: "comite_membro",
    entidadeId: userId,
    metadata: { escopo, projetos_count: projetoIds.length },
  });
  revalidatePath("/comite");
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function editarEscopoMembroComite(
  membroId: string,
  escopo: EscopoComite,
  projetoIds: string[],
): Promise<Result> {
  const session = await requireSession();
  const supabase = createClient();
  const tenantId = session.activeTenant.id;
  if (!(await podeDecidir(supabase, tenantId))) {
    await negar(session, "comite.membros", null);
    return { ok: false, message: "Só os membros de Aprovações alteram a lista de membros." };
  }
  // Validação de coerência de escopo
  if (escopo === "todos" && projetoIds.length > 0) {
    return { ok: false, message: "Escopo 'todos' não aceita lista de projetos." };
  }
  if (escopo === "projetos" && projetoIds.length === 0) {
    return { ok: false, message: "Escolha ao menos um projeto." };
  }
  // Carrega estado anterior para audit; pode ser null se a leitura falhar.
  const antes = await carregarEscopoDoMembro(supabase, membroId);
  const { error } = await supabase.rpc("editar_escopo_membro_comite", {
    p_membro_id: membroId,
    p_escopo: escopo,
    p_projeto_ids: projetoIds,
  });
  if (error) {
    if (error.code === "40001") {
      return { ok: false, message: "Conflito — tente de novo em instantes." };
    }
    console.error("[comite.membro.escopo]", error.message);
    return { ok: false, message: "Não foi possível alterar o escopo do membro." };
  }
  // Se `antes` for null, registra explicitamente que a leitura falhou — sem
  // inventar um default que poluiria o campo `antes` do audit (decisão 306).
  await logAuditEvent({
    acao: "comite.membro.escopo_alterado",
    tenantId,
    entidadeTipo: "comite_membro",
    entidadeId: membroId,
    metadata: {
      antes: antes !== null ? { escopo: antes.escopo, projetoIds: antes.projetoIds } : null,
      antes_erro: antes === null,
      depois: { escopo, projetoIds },
    },
  });
  revalidatePath("/comite");
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function removerMembroDoComite(userId: string): Promise<Result> {
  const session = await requireSession();
  const supabase = createClient();
  const tenantId = session.activeTenant.id;
  if (!(await podeDecidir(supabase, tenantId))) {
    await negar(session, "comite.membros", null);
    return { ok: false, message: "Só os membros de Aprovações alteram a lista de membros." };
  }
  const { count } = await supabase
    .from("comite_membros")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantId);
  if ((count ?? 0) <= 1) {
    return { ok: false, message: "Aprovações precisa de ao menos um membro." };
  }
  const { error } = await supabase
    .from("comite_membros")
    .delete()
    .eq("tenant_id", tenantId)
    .eq("user_id", userId);
  if (error) {
    console.error("[comite.membro.remover]", error.message);
    return { ok: false, message: "Não foi possível tirar o membro." };
  }
  await logAuditEvent({
    acao: "comite.membro_removido",
    tenantId,
    entidadeTipo: "comite_membro",
    entidadeId: userId,
  });
  revalidatePath("/comite");
  revalidatePath("/", "layout");
  return { ok: true };
}

/* ---- Escopo por projetos (decisão 306) ----------------------------------- */

type EstadoParaEditor =
  | {
      ok: true;
      escopo: EscopoComite;
      projetoIds: string[];
      daEquipe: ProjetoDoEscopo[];
      outros: ProjetoDoEscopo[];
    }
  | { ok: false; message: string };

/**
 * Projetos disponíveis para o editor de escopo ao **adicionar** um membro novo
 * (ainda sem linha em `comite_membros`). Checa `podeDecidir` antes.
 */
export async function carregarProjetosParaEscopoDoUsuario(
  userId: string,
): Promise<
  | { ok: true; daEquipe: ProjetoDoEscopo[]; outros: ProjetoDoEscopo[] }
  | { ok: false; message: string }
> {
  const session = await requireSession();
  const supabase = createClient();
  const tenantId = session.activeTenant.id;
  if (!(await podeDecidir(supabase, tenantId))) {
    return { ok: false, message: "Acesso negado." };
  }
  const { daEquipe, outros } = await carregarProjetosParaEscopo(supabase, userId, tenantId);
  return { ok: true as const, daEquipe, outros };
}

/**
 * Lê o estado atual do escopo do membro e os projetos disponíveis para o
 * editor de escopo (`DialogEditarEscopo`). Checa `podeDecidir` antes.
 */
export async function carregarEstadoParaEditor(membroId: string): Promise<EstadoParaEditor> {
  const session = await requireSession();
  const supabase = createClient();
  const tenantId = session.activeTenant.id;
  if (!(await podeDecidir(supabase, tenantId))) {
    return { ok: false, message: "Acesso negado." };
  }
  const { data: membro, error: membroErr } = await supabase
    .from("comite_membros")
    .select("user_id, tenant_id")
    .eq("id", membroId)
    .maybeSingle<{ user_id: string; tenant_id: string }>();
  if (membroErr || !membro) {
    return { ok: false, message: "Membro não encontrado." };
  }
  const [escopoRes, projetosRes] = await Promise.all([
    carregarEscopoDoMembro(supabase, membroId),
    carregarProjetosParaEscopo(supabase, membro.user_id, membro.tenant_id),
  ]);
  // null = falha de leitura no banco; retorna erro explícito para a UI em vez de
  // abrir o editor com estado fabricado (decisão 306).
  if (escopoRes === null) {
    return { ok: false, message: "Erro ao carregar estado do membro." };
  }
  return {
    ok: true,
    escopo: escopoRes.escopo,
    projetoIds: escopoRes.projetoIds,
    daEquipe: projetosRes.daEquipe,
    outros: projetosRes.outros,
  };
}
