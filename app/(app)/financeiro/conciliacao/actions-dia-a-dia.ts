"use server";

/**
 * As ações da conciliação dia a dia (decisão 254) que as de sempre da aba
 * (`actions-conciliacao.ts`) não cobriam.
 *
 * `conciliarMisto`: a linha do banco que paga, de uma vez, baixas que já
 * estavam no sistema e títulos ainda em aberto. Os títulos ganham a baixa
 * com os dados do banco (a baixa em lote de sempre, com as travas e a
 * retenção da aprovação) e a linha se liga a tudo. A soma é conferida pelo
 * banco (`conciliar_linha`).
 *
 * `mudarDataDaBaixa` e `mudarDataDaPrevisao`: o que está no dia errado muda
 * de dia sem cancelar e refazer. As regras (papel, período fechado, baixa já
 * conciliada, data futura) são das funções do banco.
 *
 * `previaDeRetirarExtrato` e `retirarExtrato`: tirar da conta o último
 * extrato importado. Desfazer as conciliações das linhas dele usa o
 * `desfazerConciliacao` de sempre (que cancela a baixa nascida na
 * conciliação), em partes, para nenhuma chamada passar do tempo da função;
 * o banco só apaga com todas as linhas sem conciliação.
 *
 * Decisão 262: o acerto e o centro de custo da linha, o "Corrigir o valor do
 * título" e o recebimento antes da NF pela linha do banco.
 *
 * Decisão 281: `conciliarMisto` com `movimentoIds` é a ligação mista — o PIX
 * que paga títulos do sistema e itens que só existem na planilha.
 */

import { revalidatePath } from "next/cache";
import { aTelaRele } from "@/lib/releitura";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { EntradaDaBaixaEmLote } from "@/lib/financeiro/baixa-em-lote";
import { baixarEConciliar, baixarPelaLinha, cancelarBaixasDesfeitas, desfazerConciliacao } from "./actions-conciliacao";
import { cabeNoArredondamento, LIMITE_DO_ARREDONDAMENTO, repartirArredondamento } from "@/lib/financeiro/diferenca-na-baixa";

type Resultado = { ok: true; mensagem?: string } | { ok: false; message: string };
type ItensDaBaixa = EntradaDaBaixaEmLote["itens"];

const UUID = z.string().uuid();
const DATA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
/** A previsão da devolução do pagamento a maior é opcional (revisão da 290, 02/12/2026): vazia vira nula. */
const previsaoOuNula = (v: string | null | undefined): string | null | false => {
  const t = (v ?? "").trim();
  if (!t) return null;
  return DATA.safeParse(t).success ? t : false;
};
/** O fim da mensagem: a previsão, ou fora do fluxo de caixa. */
const quandoVolta = (previsao: string | null) =>
  previsao ? `previstos para ${ddmm(previsao)}` : "sem previsão de devolução (fora do fluxo de caixa)";

async function gate() {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    return { ok: false as const, message: "Só admin ou financeiro concilia o extrato do banco." };
  }
  return { ok: true as const, session, supabase: createClient() };
}

function revalidar() {
  // A Conciliação automática relê a página sozinha, uma vez por gesto (`lib/releitura.ts`).
  if (aTelaRele()) return;
  revalidatePath("/financeiro/conciliacao");
  revalidatePath("/financeiro/contas-a-pagar");
  revalidatePath("/financeiro/contas-a-receber");
  revalidatePath("/financeiro/fluxo-caixa");
}

/** As funções do banco levantam exceção com o texto pronto para a tela; o
 *  que não for assim (erro técnico) vira a mensagem genérica. */
function mensagemDoBanco(msg: string, generica: string): string {
  const limpa = msg.replace(/^.*?(?:ERROR|erro):\s*/i, "").trim();
  if (limpa && !/["]|\b[a-z]+_[a-z_]+\b/.test(limpa)) return limpa;
  return generica;
}

/** A coluna de `lancamentos_financeiros` que guarda o documento de cada baixa do lote. */
function baixaDoItem(alvo: ItensDaBaixa[number]["alvo"]): { origem: string; coluna: string } {
  if (alvo.modulo === "imposto") return { origem: "imposto_baixa", coluna: "imposto_a_pagar_id" };
  if (alvo.modulo === "receber") return alvo.origem === "nf" ? { origem: "titulo_baixa", coluna: "titulo_receber_id" } : { origem: "avulsa_baixa", coluna: "conta_avulsa_id" };
  return alvo.origem === "pp" ? { origem: "pp_baixa", coluna: "pedido_compra_parcela_id" } : { origem: "avulsa_baixa", coluna: "conta_avulsa_id" };
}

export async function conciliarMisto(entrada: {
  linhaId: string;
  lancamentoIds: string[];
  itens: ItensDaBaixa;
  /** Decisão 281: as linhas da planilha que o mesmo PIX pagou (a ligação mista). */
  movimentoIds?: string[];
}): Promise<Resultado> {
  const movimentoIds = entrada.movimentoIds ?? [];
  if (
    !UUID.safeParse(entrada.linhaId).success ||
    !z.array(UUID).max(500).safeParse(entrada.lancamentoIds).success ||
    !z.array(UUID).max(500).safeParse(movimentoIds).success
  ) {
    return { ok: false, message: "Entrada inválida." };
  }
  if (!Array.isArray(entrada.itens) || entrada.itens.length > 100) return { ok: false, message: "Entrada inválida." };
  if (movimentoIds.length) return conciliarComAPlanilha({ ...entrada, movimentoIds });
  if (entrada.itens.length === 0) return { ok: false, message: "Entrada inválida." };
  // Só títulos: é o "baixar e conciliar" de sempre, que o Desfazer sabe cancelar.
  if (entrada.lancamentoIds.length === 0) return baixarEConciliar({ linhaId: entrada.linhaId, itens: entrada.itens });

  const g = await gate();
  if (!g.ok) return g;
  const tenantId = g.session.activeTenant.id;
  const { data: linha, error } = await g.supabase
    .from("vw_extrato_linhas")
    .select("id, conta_bancaria_id, data")
    .eq("tenant_id", tenantId)
    .eq("id", entrada.linhaId)
    .maybeSingle<{ id: string; conta_bancaria_id: string; data: string }>();
  if (error || !linha) return { ok: false, message: "Linha do extrato não encontrada." };

  const baixa = await baixarPelaLinha({ linhaId: entrada.linhaId, itens: entrada.itens });
  if (!baixa.ok) return baixa;

  // As baixas que acabaram de nascer: a de cada documento, nesta conta e sem linha.
  const achadas = await Promise.all(
    entrada.itens.map((i) => {
      const { origem, coluna } = baixaDoItem(i.alvo);
      return g.supabase
        .from("lancamentos_financeiros")
        .select("id")
        .eq("tenant_id", tenantId)
        .eq("conta_bancaria_id", linha.conta_bancaria_id)
        .is("extrato_linha_id", null)
        .eq("origem", origem)
        .eq(coluna, i.alvo.id)
        .eq("data_movimento", linha.data)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle<{ id: string }>();
    }),
  );
  const novas = achadas.map((r) => r.data?.id).filter((id): id is string => !!id);
  if (novas.length !== entrada.itens.length) {
    revalidar();
    return {
      ok: false,
      message: "Os títulos foram baixados com os dados do banco, mas a linha ficou sem conciliar: as baixas aparecem em “Só no sistema” deste dia. Adicione-as à linha e concilie.",
    };
  }

  const { error: erroDaLiga } = await g.supabase.rpc("conciliar_linha", {
    p_linha_id: entrada.linhaId,
    p_lancamento_ids: [...entrada.lancamentoIds, ...novas],
    p_como: "ligacao",
    p_sozinha: null,
  });
  revalidar();
  if (erroDaLiga) {
    console.error("[conciliacao.conciliar_misto]", erroDaLiga.message);
    return {
      ok: false,
      message: `${mensagemDoBanco(erroDaLiga.message, "Não foi possível ligar a linha do banco.")} Os títulos já foram baixados e aparecem em “Só no sistema” deste dia.`,
    };
  }
  const n = entrada.lancamentoIds.length + novas.length;
  return {
    ok: true,
    mensagem: `${novas.length === 1 ? "1 título baixado" : `${novas.length} títulos baixados`} com os dados do banco e ${n} lançamentos conciliados com a linha.`,
  };
}

/**
 * A ligação mista (decisão 281): o PIX que paga títulos do sistema junto com
 * itens que só existem na planilha do financeiro. Os títulos em aberto ganham a
 * baixa com os dados do banco (como no misto de sempre); depois a linha se liga
 * às baixas e às linhas da planilha numa chamada só (`conciliar_linha_mista`),
 * que confere a soma e liga a baixa de cada PP à linha da planilha que cita a PP.
 * O Desfazer solta tudo e não cancela baixa nenhuma (a baixa feita aqui volta a
 * "Só no sistema", como no misto de sempre).
 */
async function conciliarComAPlanilha(entrada: {
  linhaId: string;
  lancamentoIds: string[];
  itens: ItensDaBaixa;
  movimentoIds: string[];
}): Promise<Resultado> {
  if (entrada.lancamentoIds.length === 0 && entrada.itens.length === 0) {
    return { ok: false, message: "Só linhas da planilha: concilie pela planilha." };
  }
  const g = await gate();
  if (!g.ok) return g;
  const tenantId = g.session.activeTenant.id;
  const { data: linha, error } = await g.supabase
    .from("vw_extrato_linhas")
    .select("id, conta_bancaria_id, data")
    .eq("tenant_id", tenantId)
    .eq("id", entrada.linhaId)
    .maybeSingle<{ id: string; conta_bancaria_id: string; data: string }>();
  if (error || !linha) return { ok: false, message: "Linha do extrato não encontrada." };

  let novas: string[] = [];
  if (entrada.itens.length) {
    const baixa = await baixarPelaLinha({ linhaId: entrada.linhaId, itens: entrada.itens });
    if (!baixa.ok) return baixa;
    const achadas = await Promise.all(
      entrada.itens.map((i) => {
        const { origem, coluna } = baixaDoItem(i.alvo);
        return g.supabase
          .from("lancamentos_financeiros")
          .select("id")
          .eq("tenant_id", tenantId)
          .eq("conta_bancaria_id", linha.conta_bancaria_id)
          .is("extrato_linha_id", null)
          .eq("origem", origem)
          .eq(coluna, i.alvo.id)
          .eq("data_movimento", linha.data)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle<{ id: string }>();
      }),
    );
    novas = achadas.map((r) => r.data?.id).filter((id): id is string => !!id);
    if (novas.length !== entrada.itens.length) {
      revalidar();
      return {
        ok: false,
        message: "Os títulos foram baixados com os dados do banco, mas a linha ficou sem conciliar: as baixas aparecem em “Só no sistema” deste dia. Monte a linha de novo com elas e as linhas da planilha.",
      };
    }
  }

  const { data, error: erroDaLiga } = await g.supabase.rpc("conciliar_linha_mista", {
    p_linha_id: entrada.linhaId,
    p_lancamento_ids: [...entrada.lancamentoIds, ...novas],
    p_movimento_ids: entrada.movimentoIds,
  });
  revalidar();
  if (erroDaLiga) {
    console.error("[conciliacao.conciliar_linha_mista]", erroDaLiga.message);
    const base = mensagemDoBanco(erroDaLiga.message, "Não foi possível ligar a linha do banco.");
    return { ok: false, message: novas.length ? `${base} Os títulos já foram baixados e aparecem em “Só no sistema” deste dia.` : base };
  }
  const semPar = ((data as { sem_par?: Array<{ pp: string }> } | null)?.sem_par ?? []).map((s) => s.pp);
  const n = entrada.lancamentoIds.length + novas.length;
  return {
    ok: true,
    mensagem:
      `Linha conciliada com ${n === 1 ? "1 lançamento do sistema" : `${n} lançamentos do sistema`} e ${entrada.movimentoIds.length === 1 ? "1 linha da planilha" : `${entrada.movimentoIds.length} linhas da planilha`}.` +
      (semPar.length ? ` Sem a linha da planilha de ${semPar.join(", ")}: confira se ela não conta duas vezes nas previsões.` : ""),
  };
}

// ---------------------------------------------------------------------------
// As datas
// ---------------------------------------------------------------------------

/** A baixa lançada no dia errado (ainda sem linha do banco) muda de dia. */
export async function mudarDataDaBaixa(lancamentoIds: string[], data: string): Promise<Resultado> {
  if (!z.array(UUID).min(1).max(500).safeParse(lancamentoIds).success || !DATA.safeParse(data).success) {
    return { ok: false, message: "Entrada inválida." };
  }
  const g = await gate();
  if (!g.ok) return g;
  const { error } = await g.supabase.rpc("mudar_data_da_baixa", { p_lancamento_ids: lancamentoIds, p_data: data });
  if (error) {
    console.error("[conciliacao.mudar_data_da_baixa]", error.message);
    return { ok: false, message: mensagemDoBanco(error.message, "Não foi possível mudar a data da baixa. Tente de novo.") };
  }
  revalidar();
  return { ok: true, mensagem: `Data da baixa alterada para ${ddmm(data)}.` };
}

/** A previsão da planilha muda de data; a carga nova da planilha não desfaz o ajuste. */
export async function mudarDataDaPrevisao(movimentoId: string, data: string): Promise<Resultado> {
  if (!UUID.safeParse(movimentoId).success || !DATA.safeParse(data).success) return { ok: false, message: "Entrada inválida." };
  const g = await gate();
  if (!g.ok) return g;
  const { data: res, error } = await g.supabase.rpc("mudar_data_da_previsao", { p_movimento_id: movimentoId, p_data: data });
  if (error) {
    console.error("[conciliacao.mudar_data_da_previsao]", error.message);
    return { ok: false, message: mensagemDoBanco(error.message, "Não foi possível mudar a data da previsão. Tente de novo.") };
  }
  revalidar();
  const planilha = (res as { data_da_planilha?: string } | null)?.data_da_planilha;
  return {
    ok: true,
    mensagem:
      planilha && planilha !== data
        ? `Data da previsão alterada para ${ddmm(data)}. A da planilha (${ddmm(planilha)}) continua registrada.`
        : `A previsão voltou à data da planilha, ${ddmm(data)}.`,
  };
}

// ---------------------------------------------------------------------------
// Retirar o extrato importado
// ---------------------------------------------------------------------------

export interface PreviaDaRetirada {
  importacaoId: string;
  arquivo: string;
  linhas: number;
  conciliadas: number;
  ignoradas: number;
  /** A conta está fechada até este dia e o extrato tem linhas nele. */
  fechadoAte: string | null;
  /** Outro motivo que impede a retirada, pronto para a tela. */
  travada: string | null;
}

type PreviaCrua = { importacao_id: string; arquivo: string; linhas: number; conciliadas: number; ignoradas: number; fechado_ate: string | null; presas: number };

async function lerPrevia(supabase: ReturnType<typeof createClient>, contaId: string): Promise<{ ok: true; previa: PreviaDaRetirada } | { ok: false; message: string }> {
  const { data, error } = await supabase.rpc("previa_de_retirar_extrato", { p_conta_id: contaId });
  if (error || !data) {
    if (error) console.error("[conciliacao.previa_de_retirar_extrato]", error.message);
    return { ok: false, message: mensagemDoBanco(error?.message ?? "", "Não foi possível ler o extrato desta conta. Tente de novo.") };
  }
  const p = data as PreviaCrua;
  return {
    ok: true,
    previa: {
      importacaoId: p.importacao_id,
      arquivo: p.arquivo,
      linhas: p.linhas,
      conciliadas: p.conciliadas,
      ignoradas: p.ignoradas,
      fechadoAte: p.fechado_ate,
      travada:
        p.presas > 0
          ? "Este extrato tem linha com correção de baixa em vigor ou IOF de mútuo registrado no histórico: ele não pode ser retirado."
          : null,
    },
  };
}

/** O último extrato importado da conta e o que sairia com ele. Não muda nada. */
export async function previaDeRetirarExtrato(contaId: string): Promise<{ ok: true; previa: PreviaDaRetirada } | { ok: false; message: string }> {
  if (!UUID.safeParse(contaId).success) return { ok: false, message: "Entrada inválida." };
  const g = await gate();
  if (!g.ok) return g;
  return lerPrevia(g.supabase, contaId);
}

/** Quantas conciliações uma chamada desfaz antes de devolver para a tela chamar de novo. */
const DESFAZER_POR_CHAMADA = 5;

/**
 * Retira o extrato em partes. Enquanto houver linha dele conciliada, desfaz
 * algumas e devolve `continua` (a tela chama de novo); com todas livres,
 * apaga as linhas e o arquivo pelo banco, com a auditoria e o motivo.
 */
export async function retirarExtrato(entrada: {
  contaId: string;
  importacaoId: string;
  motivo: string;
  /** Quantas conciliações o extrato tinha na confirmação: vai para a auditoria. */
  conciliadasNoInicio: number;
}): Promise<Resultado & { continua?: boolean }> {
  if (!UUID.safeParse(entrada.contaId).success || !UUID.safeParse(entrada.importacaoId).success) return { ok: false, message: "Entrada inválida." };
  const desfeitas = Number.isInteger(entrada.conciliadasNoInicio) && entrada.conciliadasNoInicio > 0 ? entrada.conciliadasNoInicio : 0;
  const motivo = String(entrada.motivo ?? "").trim();
  const g = await gate();
  if (!g.ok) return g;

  const lida = await lerPrevia(g.supabase, entrada.contaId);
  if (!lida.ok) return lida;
  const previa = lida.previa;
  if (previa.importacaoId !== entrada.importacaoId) return { ok: false, message: "Outro extrato foi importado nesta conta depois: recarregue a página." };
  if (previa.fechadoAte) {
    return { ok: false, message: `A conciliação desta conta está fechada até ${ddmm(previa.fechadoAte)}, e este extrato tem linhas nesse período: reabra a conciliação antes de retirar o extrato.` };
  }
  if (previa.travada) return { ok: false, message: previa.travada };
  if ((desfeitas > 0 || previa.conciliadas > 0) && motivo.length < 10) return { ok: false, message: "Explique o motivo (pelo menos 10 caracteres)." };

  if (previa.conciliadas > 0) {
    const { data: linhas, error } = await g.supabase
      .from("vw_extrato_linhas")
      .select("id")
      .eq("tenant_id", g.session.activeTenant.id)
      .eq("importacao_id", previa.importacaoId)
      .eq("conciliada", true)
      .order("data", { ascending: true })
      .order("ordem", { ascending: true })
      .limit(DESFAZER_POR_CHAMADA)
      .returns<Array<{ id: string }>>();
    if (error || !linhas?.length) return { ok: false, message: "Não foi possível ler as linhas conciliadas deste extrato. Tente de novo." };
    for (const l of linhas) {
      // Desfeita junto com outra do mesmo grupo: o desfazer não acha o que mexer e devolve ok.
      const res = await desfazerConciliacao(l.id);
      if (!res.ok) return { ok: false, message: `O extrato não foi retirado. ${res.message}` };
      let restantes = res.restantes ?? [];
      while (restantes.length) {
        const parte = await cancelarBaixasDesfeitas(restantes.slice(0, 20));
        if (!parte.ok) return { ok: false, message: `O extrato não foi retirado. ${parte.message}` };
        restantes = restantes.slice(20);
      }
    }
    return { ok: true, continua: true };
  }

  const { data, error } = await g.supabase.rpc("retirar_extrato", {
    p_conta_id: entrada.contaId,
    p_importacao_id: entrada.importacaoId,
    p_motivo: motivo.slice(0, 1000),
    p_conciliacoes_desfeitas: desfeitas,
  });
  if (error) {
    console.error("[conciliacao.retirar_extrato]", error.message);
    return { ok: false, message: mensagemDoBanco(error.message, "Não foi possível retirar o extrato. Tente de novo.") };
  }
  revalidar();
  const r = data as { arquivo: string; linhas: number };
  return {
    ok: true,
    mensagem: `Extrato ${r.arquivo} retirado: ${r.linhas === 1 ? "1 linha saiu" : `${r.linhas} linhas saíram`}${
      desfeitas ? ` e ${desfeitas === 1 ? "1 conciliação foi desfeita" : `${desfeitas} conciliações foram desfeitas`}` : ""
    }. Dá para importar o mesmo arquivo de novo.`,
  };
}

// ---------------------------------------------------------------------------
// Decisão 262 (parte 1): o acerto guardado no banco, o centro de custo trocado
// na linha e o valor do título corrigido pela linha.
// ---------------------------------------------------------------------------

const ITEM = z.string().regex(/^[tlh]:.+/).max(300);
// Decisão 307: os ajustes da 290 (amais, abater) e os da 307 (desconto, arredondamento) também se guardam.
const AJUSTE = z.enum(["juros", "retencao", "parcial", "correcao", "valor", "amais", "abater", "desconto", "arredondamento"]);

/** Guarda o acerto da linha (sem itens nem caso especial, tira). Rascunho: não revalida a página. */
export async function salvarAcertoDaLinha(entrada: {
  linhaId: string;
  itens: string[];
  ajuste: string | null;
  especial: { k: string; texto: string } | null;
}): Promise<Resultado> {
  if (!UUID.safeParse(entrada.linhaId).success || !z.array(ITEM).max(200).safeParse(entrada.itens).success) {
    return { ok: false, message: "Entrada inválida." };
  }
  if (entrada.ajuste !== null && !AJUSTE.safeParse(entrada.ajuste).success) return { ok: false, message: "Entrada inválida." };
  const g = await gate();
  if (!g.ok) return g;
  const { error } = await g.supabase.rpc("salvar_acerto_da_linha", {
    p_linha_id: entrada.linhaId,
    p_itens: entrada.itens,
    p_ajuste: entrada.ajuste,
    p_especial: entrada.especial ? { k: String(entrada.especial.k).slice(0, 20), texto: String(entrada.especial.texto).slice(0, 500) } : null,
  });
  if (error) {
    console.error("[conciliacao.salvar_acerto]", error.message);
    return { ok: false, message: mensagemDoBanco(error.message, "Não foi possível guardar o acerto da linha.") };
  }
  return { ok: true };
}

/** Guarda o centro de custo escolhido para um lançamento (tipo nulo tira). Rascunho: não revalida a página. */
export async function salvarCentroDaConciliacao(entrada: {
  contaId: string;
  item: string;
  tipoId: string | null;
  subtipoId: string | null;
}): Promise<Resultado> {
  if (
    !UUID.safeParse(entrada.contaId).success ||
    !ITEM.safeParse(entrada.item).success ||
    (entrada.tipoId !== null && !UUID.safeParse(entrada.tipoId).success) ||
    (entrada.subtipoId !== null && !UUID.safeParse(entrada.subtipoId).success)
  ) {
    return { ok: false, message: "Entrada inválida." };
  }
  const g = await gate();
  if (!g.ok) return g;
  const { error } = await g.supabase.rpc("salvar_centro_da_conciliacao", {
    p_conta_id: entrada.contaId,
    p_item: entrada.item,
    p_tipo_id: entrada.tipoId,
    p_subtipo_id: entrada.subtipoId,
  });
  if (error) {
    console.error("[conciliacao.salvar_centro]", error.message);
    return { ok: false, message: mensagemDoBanco(error.message, "Não foi possível guardar o centro de custo.") };
  }
  return { ok: true };
}

/** Guarda a regional escolhida para um lançamento (decisão 280): uma regional, o TD ou nada (tira). Rascunho: não revalida a página. */
export async function salvarRegionalDaConciliacao(entrada: {
  contaId: string;
  item: string;
  regionalId: string | null;
  td: boolean;
}): Promise<Resultado> {
  if (
    !UUID.safeParse(entrada.contaId).success ||
    !ITEM.safeParse(entrada.item).success ||
    (entrada.regionalId !== null && !UUID.safeParse(entrada.regionalId).success) ||
    typeof entrada.td !== "boolean"
  ) {
    return { ok: false, message: "Entrada inválida." };
  }
  const g = await gate();
  if (!g.ok) return g;
  const { error } = await g.supabase.rpc("salvar_regional_da_conciliacao", {
    p_conta_id: entrada.contaId,
    p_item: entrada.item,
    p_regional_id: entrada.td ? null : entrada.regionalId,
    p_td: entrada.td,
  });
  if (error) {
    console.error("[conciliacao.salvar_regional]", error.message);
    return { ok: false, message: mensagemDoBanco(error.message, "Não foi possível guardar a regional.") };
  }
  return { ok: true };
}

const DOCUMENTO_DA_REGIONAL = z.enum(["avulsa", "desembolso", "titulo_receber", "baixa", "planilha"]);

/**
 * A regional escolhida na linha, gravada no documento antes de conciliar
 * (decisão 280): o rateio do avulso, da nota avulsa ou do desembolso, a
 * regional da baixa manual ou a da linha da planilha. O que é de job fica na
 * regional do job (decisão 069): o banco recusa. TD = a tabela de rateio da
 * empresa, do ano da data do lançamento.
 */
export async function trocarRegionalPelaConciliacao(entrada: {
  documento: string;
  ids: string[];
  regionalId: string | null;
  td: boolean;
  data: string;
}): Promise<Resultado> {
  if (
    !DOCUMENTO_DA_REGIONAL.safeParse(entrada.documento).success ||
    !z.array(UUID).min(1).max(100).safeParse(entrada.ids).success ||
    (entrada.regionalId !== null && !UUID.safeParse(entrada.regionalId).success) ||
    typeof entrada.td !== "boolean" ||
    (!entrada.td && entrada.regionalId === null) ||
    !DATA.safeParse(entrada.data).success
  ) {
    return { ok: false, message: "Entrada inválida." };
  }
  const g = await gate();
  if (!g.ok) return g;
  const { error } = await g.supabase.rpc("trocar_regional_pela_conciliacao", {
    p_tipo: entrada.documento,
    p_ids: entrada.ids,
    p_regional_id: entrada.td ? null : entrada.regionalId,
    p_td: entrada.td,
    p_data: entrada.data,
  });
  if (error) {
    console.error("[conciliacao.trocar_regional]", error.message);
    return { ok: false, message: mensagemDoBanco(error.message, "Não foi possível trocar a regional.") };
  }
  return { ok: true };
}

/** O centro de custo escolhido na linha para uma baixa já feita: gravado antes de conciliar a linha. */
export async function trocarCentroDosLancamentos(lancamentoIds: string[], tipoId: string, subtipoId: string): Promise<Resultado> {
  if (!z.array(UUID).min(1).max(100).safeParse(lancamentoIds).success || !UUID.safeParse(tipoId).success || !UUID.safeParse(subtipoId).success) {
    return { ok: false, message: "Entrada inválida." };
  }
  const g = await gate();
  if (!g.ok) return g;
  const { error } = await g.supabase.rpc("trocar_centro_dos_lancamentos", { p_lancamento_ids: lancamentoIds, p_tipo_id: tipoId, p_subtipo_id: subtipoId });
  if (error) {
    console.error("[conciliacao.trocar_centro_dos_lancamentos]", error.message);
    return { ok: false, message: mensagemDoBanco(error.message, "Não foi possível trocar o centro de custo da baixa.") };
  }
  return { ok: true };
}

/** O centro de custo escolhido na linha para uma linha da planilha: gravado antes de conciliar a linha. */
export async function trocarCentroDasPrevisoes(movimentoIds: string[], tipoId: string, subtipoId: string): Promise<Resultado> {
  if (!z.array(UUID).min(1).max(100).safeParse(movimentoIds).success || !UUID.safeParse(tipoId).success || !UUID.safeParse(subtipoId).success) {
    return { ok: false, message: "Entrada inválida." };
  }
  const g = await gate();
  if (!g.ok) return g;
  const { error } = await g.supabase.rpc("trocar_centro_das_previsoes", { p_movimento_ids: movimentoIds, p_tipo_id: tipoId, p_subtipo_id: subtipoId });
  if (error) {
    console.error("[conciliacao.trocar_centro_das_previsoes]", error.message);
    return { ok: false, message: mensagemDoBanco(error.message, "Não foi possível trocar o centro de custo da linha da planilha.") };
  }
  return { ok: true };
}

/**
 * "Corrigir o valor do título" (o custo fixo com valor estimado): o título
 * avulso passa ao valor que o banco pagou e sai a baixa pela linha. Se a
 * baixa falhar, o valor corrigido fica (é o valor certo) e a linha volta a
 * pedir a conciliação.
 */
export async function corrigirValorDoTituloEBaixar(entrada: { linhaId: string; itens: ItensDaBaixa }): Promise<Resultado> {
  if (!UUID.safeParse(entrada.linhaId).success || !Array.isArray(entrada.itens) || entrada.itens.length !== 1) {
    return { ok: false, message: "Entrada inválida." };
  }
  const item = entrada.itens[0];
  if (item.alvo.modulo !== "pagar" || (item.alvo.origem !== "avulso" && item.alvo.origem !== "recorrencia")) {
    return { ok: false, message: "Só o título avulso (ou de recorrência) corrige o valor pela linha." };
  }
  const g = await gate();
  if (!g.ok) return g;
  const { data, error } = await g.supabase.rpc("corrigir_valor_do_titulo_pela_linha", { p_linha_id: entrada.linhaId, p_conta_avulsa_id: item.alvo.id });
  if (error) {
    console.error("[conciliacao.corrigir_valor_do_titulo]", error.message);
    return { ok: false, message: mensagemDoBanco(error.message, "Não foi possível corrigir o valor do título.") };
  }
  const r = data as { de: number; para: number };
  const baixa = await baixarEConciliar({ linhaId: entrada.linhaId, itens: [{ ...item, aberto: Number(r.para) }] });
  if (!baixa.ok) return { ok: false, message: `O título passou a ${Number(r.para).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}, mas a baixa não saiu: ${baixa.message}` };
  revalidar();
  return { ok: true, mensagem: `O título passou de ${Number(r.de).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} para ${Number(r.para).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}, com a baixa e a conciliação.` };
}

/**
 * Recebimento antes da NF pela linha do banco (decisão 262, D11): a data, o
 * valor e a conta vêm da linha de entrada; o alvo é a nota do envio, o BV ou
 * o job sem envio. O banco grava o recebimento e concilia a linha na mesma
 * transação (`registrar_recebimento_antes_nf_pela_linha`), com as travas de
 * sempre (saldo, papel, conta, centro de custo, internacional, nota de lote).
 * O Desfazer da linha cancela o recebimento.
 */
export async function registrarRecebimentoAntesNfPelaLinha(entrada: {
  linhaId: string;
  envioNotaId: string | null;
  itemBvId: string | null;
  jobId: string | null;
  tipoId: string;
  subtipoId: string;
}): Promise<Resultado> {
  const ok = z
    .object({
      linhaId: UUID,
      envioNotaId: UUID.nullable(),
      itemBvId: UUID.nullable(),
      jobId: UUID.nullable(),
      tipoId: z.string().uuid("Selecione o centro de custo do recebimento."),
      subtipoId: z.string().uuid("Selecione o centro de custo do recebimento."),
    })
    .refine((e) => [e.envioNotaId, e.itemBvId, e.jobId].filter(Boolean).length === 1, { message: "Escolha o job ou o BV do recebimento." })
    .safeParse(entrada);
  if (!ok.success) return { ok: false, message: ok.error.issues[0]?.message ?? "Entrada inválida." };
  const g = await gate();
  if (!g.ok) return g;
  const e = ok.data;
  const { data, error } = await g.supabase.rpc("registrar_recebimento_antes_nf_pela_linha", {
    p_linha_id: e.linhaId,
    p_envio_nota_id: e.envioNotaId,
    p_item_bv_id: e.itemBvId,
    p_job_id: e.jobId,
    p_tipo_id: e.tipoId,
    p_subtipo_id: e.subtipoId,
  });
  if (error) {
    console.error("[conciliacao.recebimento_antes_nf_pela_linha]", error.message);
    return { ok: false, message: mensagemDoBanco(error.message, "Não foi possível registrar o recebimento.") };
  }
  revalidar();
  const presoAoJob = (data as { preso_ao_job?: boolean } | null)?.preso_ao_job === true;
  return {
    ok: true,
    mensagem: presoAoJob
      ? "Recebimento antes da NF registrado e conciliado com a linha. Fica preso ao job: o Novo faturamento associa à nota."
      : "Recebimento antes da NF registrado e conciliado com a linha. Na emissão da nota, entra como a parcela 1, já recebida.",
  };
}

// ---------------------------------------------------------------------------
// Decisão 290, parte 2: o pagamento a maior por erro
// ---------------------------------------------------------------------------

/** Dá a baixa dos títulos com os dados do banco (a baixa em lote de sempre) e
 *  devolve as baixas que acabaram de nascer, uma por título. */
async function baixarOsTitulosDaLinha(
  g: { supabase: ReturnType<typeof createClient>; session: { activeTenant: { id: string } } },
  linhaId: string,
  itens: ItensDaBaixa,
): Promise<{ ok: true; ids: string[] } | { ok: false; message: string }> {
  const tenantId = g.session.activeTenant.id;
  const { data: linha, error } = await g.supabase
    .from("vw_extrato_linhas")
    .select("id, conta_bancaria_id, data")
    .eq("tenant_id", tenantId)
    .eq("id", linhaId)
    .maybeSingle<{ id: string; conta_bancaria_id: string; data: string }>();
  if (error || !linha) return { ok: false, message: "Linha do extrato não encontrada." };
  const baixa = await baixarPelaLinha({ linhaId, itens });
  if (!baixa.ok) return baixa;
  const achadas = await Promise.all(
    itens.map((i) => {
      const { origem, coluna } = baixaDoItem(i.alvo);
      return g.supabase
        .from("lancamentos_financeiros")
        .select("id")
        .eq("tenant_id", tenantId)
        .eq("conta_bancaria_id", linha.conta_bancaria_id)
        .is("extrato_linha_id", null)
        .eq("origem", origem)
        .eq(coluna, i.alvo.id)
        .eq("data_movimento", linha.data)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle<{ id: string }>();
    }),
  );
  const ids = achadas.map((r) => r.data?.id).filter((id): id is string => !!id);
  if (ids.length !== itens.length) {
    revalidar();
    return {
      ok: false,
      message: "O título foi baixado com os dados do banco, mas a linha ficou sem conciliar: a baixa aparece em “Só no sistema” deste dia.",
    };
  }
  return { ok: true, ids };
}

const cents = (v: number) => Math.round(v * 100);
const moedaBr = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/**
 * O banco pagou mais que o título por erro: o título é baixado pelo valor
 * dele, e o excesso vira a saída "02 · Pagamento a maior" (sem job) e o valor
 * a recuperar do fornecedor, na mesma linha (`registrar_pago_a_mais_pela_linha`).
 *
 * Um PIX pode pagar vários títulos de uma vez, alguns já baixados sem linha
 * (como no misto): `lancamentoIds` são essas baixas; `itens`, os títulos a
 * baixar agora. O excesso é a linha menos a soma de todos.
 */
export async function registrarPagoAMaisPelaLinha(entrada: {
  linhaId: string;
  itens: ItensDaBaixa;
  motivo: string;
  /** Opcional: sem data, o valor fica a recuperar, fora do fluxo de caixa. */
  previsao?: string | null;
  lancamentoIds?: string[];
}): Promise<Resultado> {
  const lancamentoIds = entrada.lancamentoIds ?? [];
  const previsao = previsaoOuNula(entrada.previsao);
  if (
    !UUID.safeParse(entrada.linhaId).success ||
    previsao === false ||
    !z.array(UUID).max(500).safeParse(lancamentoIds).success ||
    !Array.isArray(entrada.itens)
  ) {
    return { ok: false, message: "Entrada inválida." };
  }
  if (lancamentoIds.length + entrada.itens.length === 0) return { ok: false, message: "Escolha o título que esta linha do banco pagou." };
  const motivo = String(entrada.motivo ?? "").trim().slice(0, 500);
  if (motivo.length < 5) return { ok: false, message: "Escreva o que aconteceu no pagamento." };
  const g = await gate();
  if (!g.ok) return g;
  let novas: string[] = [];
  if (entrada.itens.length > 0) {
    const baixa = await baixarOsTitulosDaLinha(g, entrada.linhaId, entrada.itens);
    if (!baixa.ok) return baixa;
    novas = baixa.ids;
  }
  const { data, error } = await g.supabase.rpc("registrar_pago_a_mais_pela_linha", {
    p_linha_id: entrada.linhaId,
    p_lancamento_ids: [...lancamentoIds, ...novas],
    p_motivo: motivo,
    p_previsao: previsao,
  });
  revalidar();
  if (error) {
    console.error("[conciliacao.pago_a_mais]", error.message);
    return {
      ok: false,
      message: `${mensagemDoBanco(error.message, "Não foi possível registrar o pagamento a maior.")}${novas.length > 0 ? " O título já foi baixado e aparece em “Só no sistema” deste dia." : ""}`,
    };
  }
  const r = (data ?? {}) as { valor?: number; titulo?: string; codigo?: string };
  const n = lancamentoIds.length + novas.length;
  const inicio =
    n > 1
      ? `Linha conciliada com ${n} títulos.`
      : novas.length > 0
        ? `${r.titulo ?? "Título"} baixado e linha conciliada.`
        : `Linha conciliada com ${r.titulo ?? "o título"}.`;
  return {
    ok: true,
    mensagem: `${inicio} Os ${moedaBr(Number(r.valor ?? 0))} pagos a mais ficam a recuperar do fornecedor${r.codigo ? ` (${r.codigo})` : ""}, ${quandoVolta(previsao)}.`,
  };
}

/** Um título já pago em outro PIX, candidato ao "Pagamento em dobro" desta linha. */
export type TituloPagoDoMesmoValor = {
  lancamentoId: string;
  tituloRef: string;
  fornecedor: string | null;
  pagoEm: string;
  valor: number;
  conta: string | null;
  outraLinhaData: string;
};

/**
 * O pagamento em dobro num PIX à parte (estende a decisão 290, 02/12/2026):
 * os títulos já pagos (baixa de PP ou de conta avulsa) com o mesmo valor da
 * linha de saída, conciliados com OUTRA linha do banco, a até 60 dias.
 */
export async function titulosPagosDoMesmoValor(linhaId: string): Promise<{ ok: true; titulos: TituloPagoDoMesmoValor[] } | { ok: false; message: string }> {
  if (!UUID.safeParse(linhaId).success) return { ok: false, message: "Entrada inválida." };
  const g = await gate();
  if (!g.ok) return g;
  const { data, error } = await g.supabase.rpc("titulos_pagos_do_mesmo_valor", { p_linha_id: linhaId });
  if (error) {
    console.error("[conciliacao.titulos_pagos_do_mesmo_valor]", error.message);
    return { ok: false, message: mensagemDoBanco(error.message, "Não foi possível buscar os títulos já pagos.") };
  }
  const linhas = (data ?? []) as Array<{
    lancamento_id: string;
    titulo_ref: string;
    fornecedor: string | null;
    pago_em: string;
    valor: number | string;
    conta: string | null;
    outra_linha_data: string;
  }>;
  return {
    ok: true,
    titulos: linhas.map((l) => ({
      lancamentoId: l.lancamento_id,
      tituloRef: l.titulo_ref,
      fornecedor: l.fornecedor,
      pagoEm: l.pago_em,
      valor: Number(l.valor),
      conta: l.conta,
      outraLinhaData: l.outra_linha_data,
    })),
  };
}

/**
 * O título foi pago duas vezes, em dois PIX: esta linha inteira é o segundo
 * pagamento. Vira a saída "02 · Pagamento a maior" (sem job) e o mesmo valor
 * fica a recuperar do fornecedor; a baixa do título, na outra linha, não muda
 * (`registrar_pago_em_dobro_pela_linha`).
 */
export async function registrarPagoEmDobroPelaLinha(entrada: {
  linhaId: string;
  lancamentoId: string;
  motivo: string;
  /** Opcional: sem data, o valor fica a recuperar, fora do fluxo de caixa. */
  previsao?: string | null;
}): Promise<Resultado> {
  const previsao = previsaoOuNula(entrada.previsao);
  if (!UUID.safeParse(entrada.linhaId).success || !UUID.safeParse(entrada.lancamentoId).success || previsao === false) {
    return { ok: false, message: "Entrada inválida." };
  }
  const motivo = String(entrada.motivo ?? "").trim().slice(0, 500);
  if (motivo.length < 5) return { ok: false, message: "Escreva o que aconteceu no pagamento." };
  const g = await gate();
  if (!g.ok) return g;
  const { data, error } = await g.supabase.rpc("registrar_pago_em_dobro_pela_linha", {
    p_linha_id: entrada.linhaId,
    p_lancamento_id: entrada.lancamentoId,
    p_motivo: motivo,
    p_previsao: previsao,
  });
  revalidar();
  if (error) {
    console.error("[conciliacao.pago_em_dobro]", error.message);
    return { ok: false, message: mensagemDoBanco(error.message, "Não foi possível registrar o pagamento em dobro.") };
  }
  const r = (data ?? {}) as { valor?: number; titulo?: string; codigo?: string };
  return {
    ok: true,
    mensagem: `Linha conciliada como pagamento em dobro da ${r.titulo ?? "título"}. Os ${moedaBr(Number(r.valor ?? 0))} ficam a recuperar do fornecedor${r.codigo ? ` (${r.codigo})` : ""}, ${quandoVolta(previsao)}.`,
  };
}

/**
 * O fornecedor descontou do pagamento o que recebeu a mais antes: o título é
 * baixado pelo valor cheio e os valores a recuperar, pela diferença, na mesma
 * linha (`abater_pago_a_mais_pela_linha`).
 */
export async function abaterPagoAMaisPelaLinha(entrada: { linhaId: string; itens: ItensDaBaixa; recuperarIds: string[] }): Promise<Resultado> {
  if (!UUID.safeParse(entrada.linhaId).success || !z.array(UUID).min(1).max(50).safeParse(entrada.recuperarIds).success) {
    return { ok: false, message: "Entrada inválida." };
  }
  if (!Array.isArray(entrada.itens) || entrada.itens.length !== 1) return { ok: false, message: "O abatimento é num título só." };
  const g = await gate();
  if (!g.ok) return g;
  const baixa = await baixarOsTitulosDaLinha(g, entrada.linhaId, entrada.itens);
  if (!baixa.ok) return baixa;
  const { data, error } = await g.supabase.rpc("abater_pago_a_mais_pela_linha", {
    p_linha_id: entrada.linhaId,
    p_lancamento_ids: baixa.ids,
    p_recuperar_ids: entrada.recuperarIds,
  });
  revalidar();
  if (error) {
    console.error("[conciliacao.abater_pago_a_mais]", error.message);
    return {
      ok: false,
      message: `${mensagemDoBanco(error.message, "Não foi possível abater do valor a recuperar.")} O título já foi baixado e aparece em “Só no sistema” deste dia.`,
    };
  }
  const r = (data ?? {}) as { abatido?: number };
  return { ok: true, mensagem: `Título baixado pelo valor cheio e ${moedaBr(Number(r.abatido ?? 0))} abatidos do valor a recuperar do fornecedor. Linha conciliada.` };
}

/**
 * Decisão 307: a linha do banco que difere do título em até R$ 2,00, para mais
 * ou para menos, concilia num clique. A baixa sai pelos dados do banco (a
 * menos: o título menos a diferença; a mais: o que falta) e o banco grava o
 * arredondamento na baixa (no custo do próprio título, sem juros e sem valor
 * a recuperar) e liga a linha.
 *
 * Entrega 4 (23/12/2026): vale também para a linha que paga (ou recebe) dois
 * ou mais títulos da mesma origem. O limite é do TOTAL da linha; a diferença
 * inteira entra no título de maior valor em aberto (no empate, o último) e os
 * outros baixam pelo valor cheio (`repartirArredondamento`).
 * `arredondar_baixas_e_conciliar` confere a soma e liga a linha a todas.
 */
export async function arredondarEConciliar(entrada: { linhaId: string; itens: ItensDaBaixa }): Promise<Resultado> {
  if (!UUID.safeParse(entrada.linhaId).success) return { ok: false, message: "Entrada inválida." };
  if (!Array.isArray(entrada.itens) || entrada.itens.length === 0) return { ok: false, message: "Escolha o título que esta linha do banco pagou." };
  const itens = entrada.itens;
  const varios = itens.length > 1;
  // Decisão 307, entrega 2: também no recebimento (NF a receber e recebimento avulso).
  const recebe = itens[0].alvo.modulo === "receber";
  const aceita = recebe ? ["nf", "recebimento_avulso"] : ["pp", "avulso", "recorrencia"];
  if (itens.some((i) => i.alvo.modulo === "imposto" || (i.alvo.modulo === "receber") !== recebe || !aceita.includes(String(i.alvo.origem)))) {
    return { ok: false, message: "O arredondamento vale para o pagamento de PP, avulso ou recorrência, e para o recebimento de NF ou avulso." };
  }
  const g = await gate();
  if (!g.ok) return g;
  const { data: linha } = await g.supabase
    .from("vw_extrato_linhas")
    .select("id, valor")
    .eq("tenant_id", g.session.activeTenant.id)
    .eq("id", entrada.linhaId)
    .maybeSingle<{ id: string; valor: number | string }>();
  if (!linha) return { ok: false, message: "Linha do extrato não encontrada." };
  if (recebe ? Number(linha.valor) <= 0 : Number(linha.valor) >= 0) {
    return { ok: false, message: recebe ? "O recebimento é de uma linha de entrada do banco." : "O pagamento é de uma linha de saída do banco." };
  }
  // Positivo: o banco movimentou mais que os títulos (pagou ou recebeu a mais).
  const dif = Math.round((Math.abs(Number(linha.valor)) - itens.reduce((t, i) => t + Number(i.aberto), 0)) * 100) / 100;
  const parte = repartirArredondamento(itens.map((i) => Number(i.aberto)), Number(linha.valor));
  if (!parte) {
    if (cabeNoArredondamento(dif)) return { ok: false, message: "A diferença é maior que o título: o arredondamento não cabe." };
    return {
      ok: false,
      message: recebe
        ? `A diferença passa de ${moedaBr(LIMITE_DO_ARREDONDAMENTO)}: use a baixa parcial ou a retenção.`
        : `A diferença passa de ${moedaBr(LIMITE_DO_ARREDONDAMENTO)}: use o desconto do fornecedor, a baixa parcial, os juros ou o pago a mais.`,
    };
  }
  const aBaixar = itens.map((i, k) => (cents(parte.aBaixar[k]) === cents(Number(i.aberto)) ? i : { ...i, aberto: parte.aBaixar[k] }));
  const baixa = await baixarOsTitulosDaLinha(g, entrada.linhaId, aBaixar);
  if (!baixa.ok) return baixa;
  const { error } = await g.supabase.rpc("arredondar_baixas_e_conciliar", {
    p_linha_id: entrada.linhaId,
    p_lancamento_ids: baixa.ids,
    p_ajuste_lancamento_id: baixa.ids[parte.indice],
  });
  revalidar();
  if (error) {
    console.error("[conciliacao.arredondar]", error.message);
    return {
      ok: false,
      message: `${mensagemDoBanco(error.message, "Não foi possível gravar o arredondamento.")} ${varios ? "Os títulos já foram baixados e aparecem" : "O título já foi baixado e aparece"} em “Só no sistema” deste dia.`,
    };
  }
  const quanto = `Arredondamento de ${moedaBr(Math.abs(dif))} ${dif > 0 ? "a mais" : "a menos"}`;
  if (varios) {
    return {
      ok: true,
      mensagem: recebe
        ? `${itens.length} títulos recebidos pelo valor do banco e linha conciliada. ${quanto}, no título de maior valor: a receita do job passa ao valor recebido.`
        : `${itens.length} títulos quitados pelo valor do banco e linha conciliada. ${quanto}, no custo do título de maior valor.`,
    };
  }
  return {
    ok: true,
    mensagem: recebe
      ? `Título recebido pelo valor do banco e linha conciliada. ${quanto}: a receita do job passa ao valor recebido.`
      : `Título quitado pelo valor do banco e linha conciliada. ${quanto}, no custo do próprio título.`,
  };
}

/** Decisão 307, entrega 3: um título só de pagamento (PP, avulso, recorrência), linha de saída. */
async function linhaDeSaidaDeUmTitulo(
  entrada: { linhaId: string; itens: ItensDaBaixa },
): Promise<{ ok: true; g: Extract<Awaited<ReturnType<typeof gate>>, { ok: true }>; item: ItensDaBaixa[number]; banco: number } | { ok: false; message: string }> {
  if (!UUID.safeParse(entrada.linhaId).success) return { ok: false, message: "Entrada inválida." };
  if (!Array.isArray(entrada.itens) || entrada.itens.length !== 1) return { ok: false, message: "Esta conciliação é de um título só." };
  const item = entrada.itens[0];
  if (item.alvo.modulo !== "pagar" || !["pp", "avulso", "recorrencia"].includes(String(item.alvo.origem))) {
    return { ok: false, message: "Vale para o pagamento de PP, avulso ou recorrência." };
  }
  const g = await gate();
  if (!g.ok) return g;
  const { data: linha } = await g.supabase
    .from("vw_extrato_linhas")
    .select("id, valor")
    .eq("tenant_id", g.session.activeTenant.id)
    .eq("id", entrada.linhaId)
    .maybeSingle<{ id: string; valor: number | string }>();
  if (!linha) return { ok: false, message: "Linha do extrato não encontrada." };
  if (Number(linha.valor) >= 0) return { ok: false, message: "O pagamento é de uma linha de saída do banco." };
  return { ok: true, g, item, banco: Math.round(Math.abs(Number(linha.valor)) * 100) / 100 };
}

/**
 * Decisão 307, entrega 3: juros e multa num clique, em qualquer forma de
 * pagamento. O título é baixado pelo valor dele e a diferença para o banco
 * entra como juros, no centro do título (decisão 309).
 */
export async function jurosEConciliar(entrada: { linhaId: string; itens: ItensDaBaixa }): Promise<Resultado> {
  const v = await linhaDeSaidaDeUmTitulo(entrada);
  if (!v.ok) return v;
  const juros = Math.round((v.banco - Number(v.item.aberto)) * 100) / 100;
  if (juros < 0.01) return { ok: false, message: "O banco não pagou mais que o título: não há juros a lançar." };
  const baixa = await baixarOsTitulosDaLinha(v.g, entrada.linhaId, [v.item]);
  if (!baixa.ok) return baixa;
  const { error } = await v.g.supabase.rpc("juros_e_conciliar", { p_linha_id: entrada.linhaId, p_lancamento_id: baixa.ids[0] });
  revalidar();
  if (error) {
    console.error("[conciliacao.juros]", error.message);
    return {
      ok: false,
      message: `${mensagemDoBanco(error.message, "Não foi possível lançar os juros.")} O título já foi baixado e aparece em “Só no sistema” deste dia.`,
    };
  }
  return { ok: true, mensagem: `Título baixado e linha conciliada, com ${moedaBr(juros)} de juros e multa no centro do título.` };
}

/**
 * Decisão 307, entrega 3: o desconto do fornecedor ou a baixa parcial, com o
 * motivo escrito na própria linha. A baixa sai pelo valor do banco; o desconto
 * quita o título com menos, a parcial deixa o resto a pagar.
 */
export async function diferencaEConciliar(entrada: {
  linhaId: string;
  itens: ItensDaBaixa;
  tipo: "desconto" | "combinado" | "erro" | "outro";
  motivo: string;
  /** Decisão 308: PP de verba — só muda o texto da confirmação. */
  ehVerba: boolean;
}): Promise<Resultado> {
  if (!["desconto", "combinado", "erro", "outro"].includes(entrada.tipo)) return { ok: false, message: "Entrada inválida." };
  const motivo = String(entrada.motivo ?? "").trim().slice(0, 500);
  if (entrada.tipo !== "combinado" && motivo.length < 5) {
    return { ok: false, message: entrada.tipo === "desconto" ? "Escreva o motivo do desconto." : "Escreva o motivo da baixa parcial." };
  }
  const v = await linhaDeSaidaDeUmTitulo(entrada);
  if (!v.ok) return v;
  const falta = Math.round((Number(v.item.aberto) - v.banco) * 100) / 100;
  if (falta < 0.01) return { ok: false, message: "O banco não pagou menos que o título." };
  const baixa = await baixarOsTitulosDaLinha(v.g, entrada.linhaId, [{ ...v.item, aberto: v.banco }]);
  if (!baixa.ok) return baixa;
  const { error } = await v.g.supabase.rpc("diferenca_e_conciliar", {
    p_linha_id: entrada.linhaId,
    p_lancamento_id: baixa.ids[0],
    p_tipo: entrada.tipo,
    p_motivo: motivo || null,
  });
  revalidar();
  if (error) {
    console.error("[conciliacao.diferenca]", error.message);
    return {
      ok: false,
      message: `${mensagemDoBanco(error.message, "Não foi possível gravar a diferença.")} O título já foi baixado e aparece em “Só no sistema” deste dia.`,
    };
  }
  return {
    ok: true,
    mensagem:
      entrada.tipo === "desconto"
        ? entrada.ehVerba
          ? `Verba quitada por ${moedaBr(v.banco)}, ${moedaBr(falta)} a menos que a PP, e linha conciliada. A prestação de contas é sobre o valor pago.`
          : `Título quitado por ${moedaBr(v.banco)}, com ${moedaBr(falta)} de desconto, e linha conciliada.`
        : `Baixa parcial de ${moedaBr(v.banco)} com o motivo, e linha conciliada. ${moedaBr(falta)} continuam a pagar.`,
  };
}

/** Os juros e multa já lançados numa linha conciliada eram pagamento a maior. */
export async function reclassificarJurosComoPagoAMais(entrada: { linhaId: string; motivo: string; previsao?: string | null }): Promise<Resultado> {
  const previsao = previsaoOuNula(entrada.previsao);
  if (!UUID.safeParse(entrada.linhaId).success || previsao === false) return { ok: false, message: "Entrada inválida." };
  const motivo = String(entrada.motivo ?? "").trim().slice(0, 500);
  if (motivo.length < 5) return { ok: false, message: "Escreva o que aconteceu no pagamento." };
  const g = await gate();
  if (!g.ok) return g;
  const { data, error } = await g.supabase.rpc("reclassificar_juros_como_pago_a_mais", {
    p_linha_id: entrada.linhaId,
    p_motivo: motivo,
    p_previsao: previsao,
  });
  revalidar();
  if (error) {
    console.error("[conciliacao.reclassificar_juros]", error.message);
    return { ok: false, message: mensagemDoBanco(error.message, "Não foi possível passar os juros a pagamento a maior.") };
  }
  const r = (data ?? {}) as { valor?: number; codigo?: string };
  return {
    ok: true,
    mensagem: `Os ${moedaBr(Number(r.valor ?? 0))} saíram de juros e multa e passaram a pagamento a maior, a recuperar do fornecedor${r.codigo ? ` (${r.codigo})` : ""}, ${quandoVolta(previsao)}. A conciliação da linha não mudou.`,
  };
}

/** O que não vai voltar: encerra o valor a recuperar, sem despesa nova (o custo já está na DRE). */
export async function encerrarValorARecuperar(entrada: { avulsaId: string; motivo: string }): Promise<Resultado> {
  if (!UUID.safeParse(entrada.avulsaId).success) return { ok: false, message: "Entrada inválida." };
  const motivo = String(entrada.motivo ?? "").trim().slice(0, 500);
  if (motivo.length < 5) return { ok: false, message: "Escreva por que o valor não vai voltar." };
  const g = await gate();
  if (!g.ok) return g;
  const { data, error } = await g.supabase.rpc("encerrar_valor_a_recuperar", {
    p_recuperar_avulsa_id: entrada.avulsaId,
    p_motivo: motivo,
  });
  revalidar();
  if (error) {
    console.error("[conciliacao.encerrar_a_recuperar]", error.message);
    return { ok: false, message: mensagemDoBanco(error.message, "Não foi possível encerrar o valor a recuperar.") };
  }
  const r = (data ?? {}) as { recebido?: number; encerrado?: number };
  return {
    ok: true,
    mensagem:
      Number(r.recebido ?? 0) > 0
        ? `Valor a recuperar encerrado: voltaram ${moedaBr(Number(r.recebido))} e ${moedaBr(Number(r.encerrado ?? 0))} não vão voltar.`
        : `Valor a recuperar encerrado: ${moedaBr(Number(r.encerrado ?? 0))} não vão voltar. O custo já estava na DRE.`,
  };
}
