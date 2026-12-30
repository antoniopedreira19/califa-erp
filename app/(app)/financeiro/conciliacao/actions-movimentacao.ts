"use server";

/**
 * As ações da aba Movimentação (decisão 299). Gravam pelas funções do banco
 * `trocar_conta_prevista` (e a em lote, decisão 371) e `conciliar_na_mao`, que conferem o papel (admin
 * ou financeiro), o tenant e o período fechado, e auditam.
 *
 * A baixa e o cancelamento na própria linha (decisão 356) não gravam nada
 * novo: abrem a baixa real (pelas ações de Contas a Pagar e a Receber) e
 * cancelam pelo `cancelarBaixa` das outras telas.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { cancelarBaixa } from "../actions-baixa-registrada";
import { todasAsLinhas } from "@/lib/supabase/todas-as-linhas";
import type { PlanoContaSubtipo, PlanoContaTipo } from "@/lib/types";
import type { CartaoOption } from "@/components/financeiro/forma-pagamento-field";
import { carregarTitulo, type DadosDoTitulo } from "../contas-a-pagar/avulsa/[id]/carregar-titulo";
import type { ListasDoTitulo } from "../contas-a-pagar/avulsa/[id]/corpo-do-titulo";
import { carregarPedidosDeDesembolso, carregarTomadores } from "../desembolsos/dados";
import type { PedidoDeDesembolso } from "../desembolsos/tipos";
import type { TomadorDaNf } from "@/app/(app)/jobs/[jobId]/realizado/anexos-da-pp";
import { MOTIVO_SO_PELA_FATURA, soPelaFatura } from "./alvos-da-baixa";
import { carregarTitulosDaConciliacao, type DadosDaAbaTitulos } from "./titulos-dados";
import type { TituloRow as TituloAPagar } from "../contas-a-pagar/titulos-pagar-list";
import type { TituloRow as TituloAReceber } from "../contas-a-receber/titulos-list";
import {
  cancelamentoDoLancamento,
  SELECT_DO_CANCELAMENTO,
  type LancamentoParaCancelar,
} from "./cancelamento-da-linha";

type Resultado = { ok: true } | { ok: false; erro: string };

const UUID = z.string().uuid();
/** O mesmo teto da função do banco. */
const TETO_DO_LOTE = 500;
const ORIGENS = ["pp", "avulsa", "recorrente", "desembolso", "titulo", "fatura_cartao", "pp_devolucao_verba"] as const;

async function gate() {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    return { ok: false as const, erro: "Só admin ou financeiro mexe na movimentação da conta." };
  }
  return { ok: true as const, supabase: createClient() };
}

/** A mensagem do banco quando é frase para o usuário; senão, a genérica. O
 *  banco ainda chama o OFX de Conciliação automática (decisão 375). */
function mensagemDoBanco(msg: string, generica: string): string {
  const limpa = msg.replace(/^.*?(?:ERROR|erro):\s*/i, "").replace("na Conciliação automática", "no OFX").trim();
  if (limpa && !/["]|\b[a-z]+_[a-z_]+\b/.test(limpa)) return limpa;
  return generica;
}

/** "<origem>:<id>" da linha da Movimentação. */
function separar(documento: string): { origem: string; id: string } | null {
  const i = documento.indexOf(":");
  if (i < 0) return null;
  const origem = documento.slice(0, i);
  const id = documento.slice(i + 1);
  return UUID.safeParse(id).success ? { origem, id } : null;
}

/** Troca a conta em que o previsto vai cair. `contaId` nulo volta ao padrão. */
export async function trocarContaPrevista(entrada: { documento: string; contaId: string | null }): Promise<Resultado> {
  const doc = separar(entrada.documento);
  if (!doc || !(ORIGENS as readonly string[]).includes(doc.origem)) return { ok: false, erro: "Título inválido." };
  if (entrada.contaId !== null && !UUID.safeParse(entrada.contaId).success) return { ok: false, erro: "Conta inválida." };
  const g = await gate();
  if (!g.ok) return g;
  const { error } = await g.supabase.rpc("trocar_conta_prevista", {
    p_origem_tipo: doc.origem,
    p_origem_id: doc.id,
    p_conta_id: entrada.contaId,
  });
  if (error) {
    console.error("[conciliacao.trocar_conta_prevista]", error.message);
    return { ok: false, erro: mensagemDoBanco(error.message, "Não foi possível trocar a conta prevista.") };
  }
  revalidatePath("/financeiro/conciliacao");
  return { ok: true };
}

/** A mesma troca para os previstos marcados na tela: ou todos, ou nenhum. */
export async function trocarContaPrevistaEmLote(entrada: { documentos: string[]; contaId: string | null }): Promise<Resultado> {
  if (!Array.isArray(entrada.documentos) || entrada.documentos.length === 0) return { ok: false, erro: "Selecione ao menos um lançamento." };
  if (entrada.documentos.length > TETO_DO_LOTE) return { ok: false, erro: `Troque no máximo ${TETO_DO_LOTE} lançamentos por vez.` };
  const docs = entrada.documentos.map((d) => separar(String(d)));
  if (docs.some((d) => !d || !(ORIGENS as readonly string[]).includes(d.origem))) return { ok: false, erro: "Título inválido." };
  if (entrada.contaId !== null && !UUID.safeParse(entrada.contaId).success) return { ok: false, erro: "Conta inválida." };
  const g = await gate();
  if (!g.ok) return g;
  const { error } = await g.supabase.rpc("trocar_conta_prevista_em_lote", { p_documentos: docs, p_conta_id: entrada.contaId });
  if (error) {
    console.error("[conciliacao.trocar_conta_prevista_em_lote]", error.message);
    return { ok: false, erro: mensagemDoBanco(error.message, "Não foi possível trocar a conta dos lançamentos.") };
  }
  revalidatePath("/financeiro/conciliacao");
  return { ok: true };
}

/** Concilia na mão (sem extrato) o lançamento realizado, ou desfaz. */
export async function conciliarNaMao(entrada: { documento: string; conciliar: boolean }): Promise<Resultado> {
  const doc = separar(entrada.documento);
  if (!doc || doc.origem !== "lancamento") return { ok: false, erro: "Só o lançamento do sistema concilia na mão." };
  const g = await gate();
  if (!g.ok) return g;
  const { error } = await g.supabase.rpc("conciliar_na_mao", {
    p_lancamento_id: doc.id,
    p_conciliar: entrada.conciliar === true,
  });
  if (error) {
    console.error("[conciliacao.conciliar_na_mao]", error.message);
    return { ok: false, erro: mensagemDoBanco(error.message, "Não foi possível conciliar o lançamento.") };
  }
  revalidatePath("/financeiro/conciliacao");
  return { ok: true };
}

// ---------------------------------------------------------------------
// A baixa e o cancelamento da baixa na própria linha (proposta B5 e B8)
// ---------------------------------------------------------------------

/** O que as duas baixas reais pedem além do título: as mesmas listas que a
 *  aba Títulos passa a elas. */
export type ApoioDaBaixa = Pick<
  DadosDaAbaTitulos,
  "hoje" | "contas" | "tipos" | "subtipos" | "cartoes" | "faturasNaBaixa" | "ultimasRetencoesPagar" | "ultimasRetencoesReceber"
>;

export type BaixaDaLinha =
  | { ok: true; lado: "pagar"; titulo: TituloAPagar; apoio: ApoioDaBaixa }
  | { ok: true; lado: "receber" | "transferencia"; titulo: TituloAReceber; apoio: ApoioDaBaixa }
  | { ok: false; erro: string };

/**
 * O título do previsto, no formato da lista real, para a Movimentação abrir
 * a MESMA baixa da aba Títulos. Lê pela mesma função da aba
 * (`carregarTitulosDaConciliacao`): as regras de quem está em aberto, do
 * cartão e da remessa ficam num lugar só. É a leitura pesada da aba Títulos,
 * feita só no clique.
 */
export async function lerBaixaDaLinha(documento: string): Promise<BaixaDaLinha> {
  const doc = separar(documento);
  if (!doc || !(ORIGENS as readonly string[]).includes(doc.origem)) return { ok: false, erro: "Título inválido." };
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    return { ok: false, erro: "Só admin ou financeiro dá baixa." };
  }
  const supabase = createClient();
  let dados: DadosDaAbaTitulos;
  try {
    dados = await carregarTitulosDaConciliacao(supabase, session.activeTenant.id);
  } catch (e) {
    console.error("[conciliacao.lerBaixaDaLinha]", e instanceof Error ? e.message : e);
    return { ok: false, erro: "Não foi possível abrir a baixa. Tente de novo." };
  }
  const apoio: ApoioDaBaixa = {
    hoje: dados.hoje,
    contas: dados.contas,
    tipos: dados.tipos,
    subtipos: dados.subtipos,
    cartoes: dados.cartoes,
    faturasNaBaixa: dados.faturasNaBaixa,
    ultimasRetencoesPagar: dados.ultimasRetencoesPagar,
    ultimasRetencoesReceber: dados.ultimasRetencoesReceber,
  };

  const naoEsta = "Este título não está mais em aberto. Recarregue a página.";
  if (doc.origem !== "titulo") {
    const pagar = dados.aPagar.find((t) => t.id === doc.id);
    if (pagar) {
      if (soPelaFatura(pagar)) return { ok: false, erro: MOTIVO_SO_PELA_FATURA };
      return { ok: true, lado: "pagar", titulo: pagar, apoio };
    }
  }
  const receber = dados.aReceber.find((t) => t.id === doc.id || t.conta_avulsa_id === doc.id);
  if (!receber) return { ok: false, erro: naoEsta };
  return { ok: true, lado: receber.origem === "transferencia" ? "transferencia" : "receber", titulo: receber, apoio };
}

/**
 * Cancela a baixa do lançamento "a conciliar": o título volta a aberto.
 * O conciliado não se cancela daqui: desfaz-se a conciliação antes. O banco
 * confere o resto (papel, período fechado, fatura fechada).
 */
export async function cancelarBaixaDaLinha(entrada: {
  documento: string;
  motivo: string;
}): Promise<{ ok: true; valor: number; juros: number } | { ok: false; erro: string }> {
  const doc = separar(entrada.documento);
  if (!doc || doc.origem !== "lancamento") return { ok: false, erro: "Só a baixa do sistema se cancela aqui." };
  const g = await gate();
  if (!g.ok) return g;
  const [{ data: lido }, { data: naMao }] = await Promise.all([
    g.supabase.from("lancamentos_financeiros").select(`${SELECT_DO_CANCELAMENTO}, valor`).eq("id", doc.id).maybeSingle(),
    g.supabase.from("conciliacoes_manuais").select("lancamento_id").eq("lancamento_id", doc.id).maybeSingle(),
  ]);
  const l = lido as (LancamentoParaCancelar & { extrato_linha_id: string | null; valor: number | string }) | null;
  if (!l) return { ok: false, erro: "Lançamento não encontrado. Recarregue a página." };
  if (l.extrato_linha_id) {
    return { ok: false, erro: "Este lançamento está ligado ao extrato do banco: desfaça a ligação antes de cancelar a baixa." };
  }
  if (naMao) return { ok: false, erro: "Este lançamento está conciliado: desfaça a conciliação (duplo clique) antes de cancelar a baixa." };
  const alvo = cancelamentoDoLancamento(l);
  if (!alvo) return { ok: false, erro: "Esta baixa se cancela pela tela do documento dela." };
  const r = await cancelarBaixa({ tipo: alvo.tipo, id: alvo.id, motivo: entrada.motivo });
  if (!r.ok) return { ok: false, erro: r.message };
  return { ok: true, valor: Number(l.valor), juros: r.juros ?? 0 };
}

// ---------------------------------------------------------------------
// O documento da linha num pop-up, no lugar de outra tela (decisão 356)
// ---------------------------------------------------------------------

export type AvulsaDaLinha =
  | {
      ok: true;
      dados: DadosDoTitulo;
      listas: ListasDoTitulo;
      tenantId: string;
    }
  | { ok: false; erro: string };

/**
 * O título avulso (também o de recorrência) para o lápis, que abre direto a
 * edição: a mesma carga e as mesmas listas da página `/avulsa/[id]`.
 */
export async function abrirAvulsaDaLinha(id: string): Promise<AvulsaDaLinha> {
  if (!UUID.safeParse(id).success) return { ok: false, erro: "Título inválido." };
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    return { ok: false, erro: "Você não tem permissão para ver títulos a pagar." };
  }
  const supabase = createClient();
  const tenantId = session.activeTenant.id;
  const [dados, empresasRes, tiposRes, subtiposRes, fornecedoresRes, clientesRes, cartoesRes] = await Promise.all([
    carregarTitulo(supabase, tenantId, id),
    supabase.from("empresas").select("id, razao_social, nome_fantasia").eq("tenant_id", tenantId).eq("ativo", true),
    supabase.from("plano_contas_tipos").select("*").eq("tenant_id", tenantId).eq("ativo", true).order("codigo"),
    supabase.from("plano_contas_subtipos").select("*").eq("tenant_id", tenantId).eq("ativo", true).order("codigo"),
    // Decisão 255: sem o corte de 1.000 linhas do PostgREST.
    todasAsLinhas((de, ate) =>
      supabase
        .from("fornecedores")
        .select("id, nome, razao_social, cpf_cnpj")
        .eq("tenant_id", tenantId)
        .eq("status", "ativo")
        .order("nome")
        .order("id")
        .range(de, ate),
    ),
    supabase.from("clientes").select("id, nome_fantasia, razao_social").eq("tenant_id", tenantId).eq("status", "ativo").order("nome_fantasia"),
    supabase
      .from("cartoes_credito")
      .select("id, nome, banco, bandeira, ultimos_4_digitos, dia_vencimento_fatura, dia_fechamento_fatura")
      .eq("tenant_id", tenantId)
      .eq("ativo", true)
      .order("nome"),
  ]);
  if (!dados) return { ok: false, erro: "Título não encontrado (pode ter sido excluído)." };
  type Nome = { id: string; razao_social: string | null; nome_fantasia?: string | null; nome?: string };
  const listas: ListasDoTitulo = {
    empresas: ((empresasRes.data ?? []) as Nome[]).map((e) => ({ id: e.id, nome: (e.razao_social ?? e.nome_fantasia) as string })),
    tipos: (tiposRes.data ?? []) as PlanoContaTipo[],
    subtipos: (subtiposRes.data ?? []) as PlanoContaSubtipo[],
    fornecedores: ((fornecedoresRes.data ?? []) as Array<Nome & { cpf_cnpj: string | null }>).map((f) => ({
      id: f.id,
      nome: (f.razao_social ?? f.nome) as string,
      cpf_cnpj: f.cpf_cnpj,
    })),
    clientes: ((clientesRes.data ?? []) as Nome[]).map((c) => ({ id: c.id, nome: (c.razao_social ?? c.nome_fantasia) as string })),
    cartoes: ((cartoesRes.data ?? []) as Array<CartaoOption & { dia_fechamento_fatura: number | null }>).map((c) => ({
      ...c,
      dia_fechamento_fatura: c.dia_fechamento_fatura ?? null,
    })),
  };
  return {
    ok: true,
    dados,
    listas,
    tenantId,
  };
}

export type DesembolsoDaLinha =
  | { ok: true; pedido: PedidoDeDesembolso; tomadores: TomadorDaNf[]; cartoes: CartaoOption[] }
  | { ok: false; erro: string };

/** O pedido de desembolso para a tela dele (`TelaDoDesembolso`), aberta por
 *  cima da Movimentação, como na aba Desembolsos do Contas a Pagar. */
export async function abrirDesembolsoDaLinha(id: string): Promise<DesembolsoDaLinha> {
  if (!UUID.safeParse(id).success) return { ok: false, erro: "Desembolso inválido." };
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    return { ok: false, erro: "Você não tem permissão para ver desembolsos." };
  }
  const supabase = createClient();
  const tenantId = session.activeTenant.id;
  const [pedidos, tomadores, cartoesRes] = await Promise.all([
    carregarPedidosDeDesembolso(supabase, tenantId),
    carregarTomadores(supabase, tenantId),
    supabase
      .from("cartoes_credito")
      .select("id, nome, banco, bandeira, ultimos_4_digitos, dia_vencimento_fatura, dia_fechamento_fatura")
      .eq("tenant_id", tenantId)
      .eq("ativo", true)
      .order("nome"),
  ]);
  const pedido = pedidos.find((p) => p.id === id);
  if (!pedido) return { ok: false, erro: "Desembolso não encontrado (pode ter sido excluído)." };
  return { ok: true, pedido, tomadores, cartoes: (cartoesRes.data ?? []) as CartaoOption[] };
}
