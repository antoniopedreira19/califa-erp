"use server";

/**
 * Módulo fiscal (entrega 1, 02/10/2026): as retenções na fonte que o
 * financeiro informou na aprovação da PP, lidas quando a baixa de uma
 * parcela dela abre. A baixa chega com elas — a chave "Reter impostos na
 * fonte" ligada e as alíquotas editáveis — e grava o que de fato reteve em
 * `baixas_retencoes`, como sempre.
 *
 * Uma leitura avulsa, na abertura do pop-up, e não um campo a mais na linha
 * da lista: a baixa é uma parcela por vez, e a lista e a página de Títulos
 * a Pagar ficam como estão.
 *
 * Só leitura. `pedidos_compra_retencoes` só se grava pela função
 * `registrar_nf_da_pp`, na aprovação.
 */

import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/auth/audit";
import {
  diaEmSaoPaulo,
  montarRetencaoDaAprovacao,
  type RetencaoDaAprovacao,
} from "@/lib/fiscal/retencao-da-aprovacao";
import { aliquotasDaRemessa } from "@/lib/financeiro/baixa-em-lote";
import { IMPOSTOS_RETIDOS, type ImpostoRetido } from "@/lib/types";

type Resultado =
  | { ok: true; retencao: RetencaoDaAprovacao | null }
  | { ok: false; message: string };

const ERRO_DA_LEITURA = "Não foi possível buscar as retenções da aprovação da PP.";

interface LinhaDaParcela {
  pp: {
    aprovada_em: string | null;
    nf_registrada_em: string | null;
    retencoes: Array<{ imposto: string; aliquota: number | string | null }> | null;
  } | null;
}

/**
 * As alíquotas retidas da aprovação da PP de uma parcela. `retencao: null`
 * quando a PP foi aprovada sem retenção (ou antes do módulo fiscal): a
 * baixa abre como sempre abriu.
 *
 * Mesma trava da baixa (`darBaixaTitulo`): só admin ou financeiro, com
 * `acao_negada` no audit.
 */
export async function lerRetencaoDaAprovacao(parcelaId: unknown): Promise<Resultado> {
  const id = z.string().uuid().safeParse(parcelaId);
  if (!id.success) return { ok: false, message: ERRO_DA_LEITURA };

  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    await logAuditEvent({
      acao: "acao_negada",
      tenantId: session.activeTenant.id,
      entidadeTipo: "pedido_compra",
      entidadeId: id.data,
      metadata: {
        acao_tentada: "pedido_compra.retencoes_da_aprovacao_lidas",
        motivo: "sem_permissao_financeira",
      },
    });
    return { ok: false, message: "Apenas admin ou financeiro pode executar esta ação." };
  }

  const supabase = createClient();
  const [{ data, error }, remessaRes] = await Promise.all([
    supabase
      .from("pedidos_compra_parcelas")
      .select(
        "pp:pedidos_compra!pedido_compra_id(aprovada_em, nf_registrada_em, retencoes:pedidos_compra_retencoes(imposto, aliquota))",
      )
      .eq("id", id.data)
      .eq("tenant_id", session.activeTenant.id)
      .maybeSingle<LinhaDaParcela>(),
    // Decisão 145: a parcela numa remessa ativa que pagou o líquido repete
    // a retenção dela (o mesmo item que `_item_da_remessa` do banco lê).
    supabase
      .from("cnab_remessas_itens")
      .select("valor, retido, retencoes, created_at, remessa:cnab_remessas!inner(status)")
      .eq("origem_id", id.data)
      .eq("tenant_id", session.activeTenant.id)
      .neq("remessa.status", "cancelado")
      .order("created_at", { ascending: false })
      .limit(1),
  ]);

  if (error || remessaRes.error) {
    console.error("[contas-a-pagar.retencoes-da-aprovacao]", (error ?? remessaRes.error)?.message);
    return { ok: false, message: ERRO_DA_LEITURA };
  }
  const item = ((remessaRes.data ?? []) as Array<{
    valor: number | string;
    retido: number | string;
    retencoes: unknown;
    created_at: string;
  }>)[0];
  if (item && Number(item.retido) > 0) {
    const aliquotas = aliquotasDaRemessa(item.retencoes);
    if (aliquotas) {
      return {
        ok: true,
        retencao: { data: diaEmSaoPaulo(item.created_at), aliquotas, remessa: { liquido: Number(item.valor) } },
      };
    }
  }
  // A parcela some quando a PP é cancelada com a lista aberta: sem PP, não
  // há retenção a trazer — a baixa em si é que vai recusar.
  const pp = data?.pp ?? null;
  if (!pp) return { ok: true, retencao: null };

  // O dia da aprovação; a NF registrada na mesma aprovação é a rede para a
  // PP que não guardou o carimbo.
  const dia = diaEmSaoPaulo(pp.aprovada_em) ?? diaEmSaoPaulo(pp.nf_registrada_em);
  return { ok: true, retencao: montarRetencaoDaAprovacao(pp.retencoes ?? [], dia) };
}

/**
 * Decisão 285 (23/11/2026): as retenções decididas no lançamento avulso
 * (`contas_avulsas_retencoes`), lidas quando a baixa do título abre — a
 * mesma chave ligada e as alíquotas editáveis da PP. `retencao: null` sem
 * retenção (o avulso de antes da regra, ou sem NF).
 */
export async function lerRetencaoDoLancamentoAvulso(contaAvulsaId: unknown): Promise<Resultado> {
  const id = z.string().uuid().safeParse(contaAvulsaId);
  if (!id.success) return { ok: false, message: ERRO_DA_LEITURA_AVULSO };

  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    await logAuditEvent({
      acao: "acao_negada",
      tenantId: session.activeTenant.id,
      entidadeTipo: "conta_avulsa",
      entidadeId: id.data,
      metadata: {
        acao_tentada: "conta_avulsa.retencoes_do_lancamento_lidas",
        motivo: "sem_permissao_financeira",
      },
    });
    return { ok: false, message: "Apenas admin ou financeiro pode executar esta ação." };
  }

  const { data, error } = await createClient()
    .from("contas_avulsas")
    .select("codigo, folha_id, retencoes:contas_avulsas_retencoes(imposto, aliquota, motivo, created_at)")
    .eq("id", id.data)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle<{
      codigo: string | null;
      folha_id: string | null;
      retencoes: Array<{ imposto: string; aliquota: number | string; motivo: string | null; created_at: string }> | null;
    }>();
  if (error) {
    console.error("[contas-a-pagar.retencoes-do-avulso]", error.message);
    return { ok: false, message: ERRO_DA_LEITURA_AVULSO };
  }
  const linhas = data?.retencoes ?? [];
  const aliquotas: Partial<Record<ImpostoRetido, number>> = {};
  for (const { imposto } of IMPOSTOS_RETIDOS) {
    const l = linhas.find((x) => x.imposto === imposto);
    const a = l ? Number(l.aliquota) : NaN;
    if (Number.isFinite(a) && a > 0) aliquotas[imposto] = a;
  }
  // Decisão 286: o ajuste sem NF (sem destrinchar).
  const linhaDoAjuste = linhas.find((x) => x.imposto === "NAO_DESTRINCHADO");
  const aliquotaDoAjuste = linhaDoAjuste ? Number(linhaDoAjuste.aliquota) : NaN;
  const ajuste = Number.isFinite(aliquotaDoAjuste) && aliquotaDoAjuste > 0 ? { aliquota: aliquotaDoAjuste, motivo: linhaDoAjuste?.motivo ?? null } : null;
  if (Object.keys(aliquotas).length === 0 && !ajuste) return { ok: true, retencao: null };
  return {
    ok: true,
    retencao: {
      data: diaEmSaoPaulo(linhas[0]?.created_at ?? null),
      aliquotas,
      ajuste,
      remessa: null,
      origem: { tipo: "avulsa", codigo: data?.codigo ?? null, folha: !!data?.folha_id },
    },
  };
}

const ERRO_DA_LEITURA_AVULSO = "Não foi possível buscar as retenções do lançamento avulso.";
