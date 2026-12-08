"use server";

/**
 * A PP que ainda não é título, aberta da Conciliação automática (pedido do
 * Tiago, 08/12/2026): a mesma tela da PP do Contas a Pagar. Na em avaliação,
 * o financeiro aprova ali mesmo ("Seguir para a aprovação"); na gerada e na
 * rejeitada, só lê — quem resolve é a produção.
 *
 * As leituras são as da página do Contas a Pagar para a PP (a consulta e o
 * mapeamento do financeiro, o cadastro fiscal da aprovação e os CNPJs); o
 * plano de contas e os cartões a aba já tem. A aprovação continua sendo a
 * `aprovarPPComData`/`aprovarPPComNotaFiscal`, com a trava do financeiro.
 */
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { SELECT_PP_DO_FINANCEIRO, mapearPPsDoFinanceiro } from "../contas-a-pagar/dados-dos-titulos";
import type { PPRow } from "../contas-a-pagar/pedidos-compra-list";
import type { EstabelecimentoDaNota } from "../contas-a-pagar/pp-dossie";
import { carregarFiscalDaAprovacaoPP, type FiscalDaAprovacaoPP } from "@/lib/fiscal/aprovacao-da-pp";
import { COLUNAS_DE_PAGAMENTO } from "@/lib/data/foto-pagamento-da-pp";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function carregarPPDaConciliacao(
  ppId: string,
): Promise<{ ok: true; pp: PPRow; fiscal: FiscalDaAprovacaoPP; estabelecimentos: EstabelecimentoDaNota[] } | { ok: false; message: string }> {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    return { ok: false, message: "Só o financeiro abre a PP pela conciliação." };
  }
  if (!UUID.test(ppId)) return { ok: false, message: "PP não encontrada." };
  const supabase = createClient();
  const tenantId = session.activeTenant.id;

  const [ppRes, estabelecimentosRes] = await Promise.all([
    supabase.from("pedidos_compra").select(SELECT_PP_DO_FINANCEIRO).eq("id", ppId).eq("tenant_id", tenantId).maybeSingle(),
    // Todos os CNPJs, inclusive os inativos (a nota antiga mostra o dela).
    supabase.from("fiscal_estabelecimentos").select("id, nome, cnpj, ativo").eq("tenant_id", tenantId).order("ordem").order("nome"),
  ]);
  if (ppRes.error) {
    console.error("[conciliacao.pp-sem-titulo]", ppRes.error.message);
    return { ok: false, message: "Não foi possível carregar a PP. Tente de novo." };
  }
  if (!ppRes.data) return { ok: false, message: "PP não encontrada." };
  if (estabelecimentosRes.error) console.error("[conciliacao.pp-sem-titulo.cnpjs]", estabelecimentosRes.error.message);

  // O asterisco da decisão 067: a foto do pagamento × o cadastro de hoje.
  const linha = ppRes.data as unknown as { dados_pagamento_congelados_em: string | null; fornecedor: { id: string } | null };
  let fornecedores: unknown[] = [];
  if (linha.dados_pagamento_congelados_em && linha.fornecedor?.id) {
    const { data } = await supabase.from("fornecedores").select(`id, ${COLUNAS_DE_PAGAMENTO}`).eq("id", linha.fornecedor.id).eq("tenant_id", tenantId);
    fornecedores = data ?? [];
  }
  const [pp] = mapearPPsDoFinanceiro([ppRes.data], fornecedores);
  // As seções fiscais da aprovação só valem para a PP em avaliação com NF.
  const fiscal = await carregarFiscalDaAprovacaoPP(supabase, tenantId, pp.status === "em_avaliacao" && pp.notas_fiscais !== null ? [pp] : []);
  return { ok: true, pp, fiscal, estabelecimentos: (estabelecimentosRes.data ?? []) as EstabelecimentoDaNota[] };
}
