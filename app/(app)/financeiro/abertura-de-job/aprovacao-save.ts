/**
 * Aprovação de save no financeiro — as contas e leituras que a abertura,
 * a aprovação e a recusa dividem (decisão 099, 22/09/2026).
 *
 * Módulo comum, sem `"use server"`, pelo mesmo motivo de `fotos.ts`: quem
 * grava são as Server Actions (`actions.ts`, `save-actions.ts`) e quem lê
 * é a página do job no financeiro. Em arquivo `"use server"` toda export
 * viraria Server Action.
 *
 * Os números do financeiro saem SEMPRE de `lib/data/espelhos-do-job.ts`
 * (`lerBaseDosEspelhos` → `totaisDoFinanceiro` → `espelhosDe`): é a única
 * conta dos espelhos do job, e a do banco (`vw_itens_orcado_financeiro`)
 * bate com ela.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { ItemDaMidia } from "@/lib/calculos/midia-off";
import {
  espelhosDe,
  lerBaseDosEspelhos,
  totaisDoFinanceiro,
  totaisParaRpc,
  type BaseDosEspelhos,
  type EspelhosDoJob,
  type LinhaDoEspelho,
  type TotaisParaRpc,
} from "@/lib/data/espelhos-do-job";
import { grupoDoPedido, idDaOrigem, pedidosParaFinanceiroDoJob, rotulosDasOrigens } from "@/lib/data/saves";
import { tipoGeraDesembolso } from "@/lib/calculos/versao-totais";
import { linhasComPlanejadoDevolvido, planejadoAntesDoSave } from "@/lib/calculos/save-financeiro";
import { desembolsoDaMidia } from "@/lib/calculos/midia-off";
import { lerMidiaDoJob } from "@/lib/data/midia-do-job";
import type {
  OrigemDeSave,
  PlanejadoAntesDoSave,
  SaveAprovacaoMomento,
  SaveAprovacaoTipo,
  TipoCusto,
} from "@/lib/types";
import { formatDataHoraBr } from "./formatos";
import { sobreOJobDeHoje } from "./liberacao-unica";

/** Os números antes → depois que o pedido guarda (`p_numeros`). */
export interface NumerosDoPedido {
  valor_job_antes: number;
  valor_job_depois: number;
  faturamento_previsto_antes: number;
  faturamento_previsto_depois: number;
}

/**
 * A linha do job sem o save: a que gera deixa de ser save, a que consome
 * volta a `consumoAntes` (zero quando não havia consumo antes do pedido).
 */
export function linhaSemOSave(
  itens: LinhaDoEspelho[],
  linhaId: string,
  tipo: SaveAprovacaoTipo,
  consumoAntes: number,
): LinhaDoEspelho[] {
  return itens.map((i) => {
    if (i.id !== linhaId) return i;
    return tipo === "gera"
      ? { ...i, em_save: false }
      : { ...i, save_consumido: consumoAntes };
  });
}

/**
 * Os números de cada linha com save ou consumo do job, para o
 * `save_enviar_pendentes` da abertura: "depois" é o job como está (o
 * financeiro acabou de conferir estes números), "antes" é o mesmo job sem
 * o save daquela linha. É o efeito do save, que o pop-up de aprovação
 * mostra.
 */
export function numerosDasLinhasComSave(
  base: BaseDosEspelhos,
): Record<string, NumerosDoPedido> {
  const depois = espelhosDe(totaisDoFinanceiro(base.itens, base));
  const saida: Record<string, NumerosDoPedido> = {};
  for (const l of base.itens) {
    const gera = l.em_save;
    if (!gera && l.save_consumido <= 0) continue;
    const antes = espelhosDe(
      totaisDoFinanceiro(
        linhaSemOSave(base.itens, l.id, gera ? "gera" : "consome", 0),
        base,
      ),
    );
    saida[l.id] = {
      valor_job_antes: antes.valor_total,
      valor_job_depois: depois.valor_total,
      faturamento_previsto_antes: antes.faturamento_previsto,
      faturamento_previsto_depois: depois.faturamento_previsto,
    };
  }
  return saida;
}

/** O cabeçalho do job no financeiro, na conta do financeiro. */
export interface ResumoDoFinanceiro {
  valorJob: number;
  deducoesDoResultado: number;
  faturamentoPrevisto: number;
  /** O planejado que os pedidos de GERAR save que ainda aguardam zeraram na
   *  linha. Soma-se ao planejado da planilha para o resultado planejado. */
  planejadoDosPedidos: number;
}

/**
 * Valor do job, deduções e faturamento previsto como o FINANCEIRO vê
 * (decisão 099, §3), mais o planejado que um "gerar save" que aguarda já
 * zerou na linha (24/09/2026).
 *
 * A página do job no financeiro montava o cabeçalho com as linhas cruas —
 * como a produção vê —, e durante um pedido o "Valor do job" já aparecia
 * sem a linha, enquanto "Visualizar Jobs" e os espelhos mostravam o número
 * de antes. Aqui nenhum pedido conta: é o número oficial até a aprovação.
 * `null` quando a leitura falha — quem chama volta aos números da planilha.
 */
export async function resumoComoOFinanceiroVe(
  supabase: SupabaseClient,
  tenantId: string,
  jobId: string,
): Promise<ResumoDoFinanceiro | null> {
  const lida = await lerBaseDosEspelhos(supabase, tenantId, jobId, {
    comMeses: false,
  });
  if (!lida.ok) {
    console.error("[job-financeiro.resumo]", lida.message);
    return null;
  }
  const totais = totaisDoFinanceiro(lida.base.itens, lida.base);

  const linhasDevolvidas = linhasComPlanejadoDevolvido(lida.base.pedidos);

  let planejadoDosPedidos = 0;
  if (linhasDevolvidas.length > 0) {
    const { data, error } = await supabase
      .from("jobs_itens_orcado")
      .select("id, planejado_antes_save")
      .eq("tenant_id", tenantId)
      .eq("job_id", jobId)
      .in("id", linhasDevolvidas);
    if (error) {
      console.error("[job-financeiro.resumo.planejado]", error.message);
      return null;
    }
    for (const linha of (data ?? []) as {
      id: string;
      planejado_antes_save: PlanejadoAntesDoSave | null;
    }[]) {
      planejadoDosPedidos += planejadoAntesDoSave(linha.planejado_antes_save);
    }
  }

  return {
    valorJob: totais.valorJob,
    deducoesDoResultado: totais.deducoesDoResultado,
    faturamentoPrevisto: totais.faturamentoPrevisto,
    planejadoDosPedidos,
  };
}

/**
 * O CUSTO PREVISTO do job como o FINANCEIRO vê (decisão 099): o planejado
 * dos tipos que geram PP (docs/decisions/004), com os pedidos de save que
 * ele ainda não conta desfeitos na conta.
 *
 * Marcar save zera o planejado da linha na hora — é a produção vendo o
 * pedido imediatamente. Se o custo previsto saísse do `total_planejado`
 * cru, um save que AINDA AGUARDA sumiria do custo gravado na abertura, e
 * uma recusa depois deixaria a curva de desembolso menor que o custo real,
 * sem aviso nenhum. Por isso a linha com pedido `gera` `job_aberto`
 * aguardando volta com o planejado de antes do save
 * (`planejado_antes_save`), que é o que o trigger devolveria numa recusa.
 *
 * `aprovando` é o pedido que a revisão está aprovando: ele JÁ conta como
 * save (a linha fica sem planejado), e por isso fica de fora da devolução.
 *
 * Consumo não entra: consumir saldo não mexe no planejado da linha.
 */
export async function custoPrevistoDoFinanceiro(
  supabase: SupabaseClient,
  tenantId: string,
  jobId: string,
  /** O pedido que a revisão aprova — ou os de um envio em lote (decisão
   *  325), que se aprova inteiro. */
  aprovando: string | string[] | null,
): Promise<{ ok: true; custo: number } | { ok: false; message: string }> {
  const aprovados = new Set(Array.isArray(aprovando) ? aprovando : aprovando ? [aprovando] : []);
  // As leituras são independentes: vão juntas (docs/PERFORMANCE.md).
  const [itensRes, pedidosRes, midiaDoJob] = await Promise.all([
    supabase
      .from("jobs_itens_orcado")
      // Decisão 287: e a conta e o % retido das linhas digitais.
      .select("id, tipo_custo, total_planejado, planejado_antes_save, total_orcado, conta_midia, percentual_retido")
      .eq("job_id", jobId)
      .eq("tenant_id", tenantId),
    pedidosParaFinanceiroDoJob(supabase, tenantId, jobId).then(
      (p) => ({ ok: true as const, p }),
      (e: Error) => ({ ok: false as const, e }),
    ),
    lerMidiaDoJob(supabase, tenantId, jobId),
  ]);
  if (itensRes.error || !itensRes.data || !midiaDoJob.ok) {
    console.error("[abertura-job.custo-previsto]", itensRes.error?.message);
    return { ok: false, message: "Não foi possível ler a planilha do job." };
  }
  // Mídia Off (decisão 167): a nota dos veículos em A · Repasse. A mídia
  // não tem save.
  if (midiaDoJob.midia) {
    return {
      ok: true,
      custo: desembolsoDaMidia(
        itensRes.data as ItemDaMidia[],
        midiaDoJob.midia,
      ),
    };
  }
  if (!pedidosRes.ok) {
    console.error(pedidosRes.e.message);
    return {
      ok: false,
      message: "Não foi possível ler os pedidos de save do job.",
    };
  }

  const devolver = new Set<string>();
  for (const pedido of pedidosRes.p) {
    if (
      pedido.situacao === "aguardando" &&
      pedido.momento === "job_aberto" &&
      pedido.tipo === "gera" &&
      pedido.jobItemOrcadoId &&
      !aprovados.has(pedido.id)
    ) {
      devolver.add(pedido.jobItemOrcadoId);
    }
  }

  let custo = 0;
  for (const linha of itensRes.data as {
    id: string;
    tipo_custo: TipoCusto;
    total_planejado: number | string | null;
    planejado_antes_save: PlanejadoAntesDoSave | null;
  }[]) {
    if (!tipoGeraDesembolso(linha.tipo_custo)) continue;
    if (devolver.has(linha.id)) {
      const antes = linha.planejado_antes_save;
      // Linha marcada como save sem planejado nenhum não guardou nada:
      // zero é o valor certo, e é o que ela já valia.
      custo += antes
        ? Number(antes.valor_unitario ?? 0) *
          Number(antes.quantidade ?? 0) *
          Number(antes.dias_meses ?? 0)
        : 0;
      continue;
    }
    custo += Number(linha.total_planejado ?? 0);
  }
  return { ok: true, custo: Math.round(custo * 100) / 100 };
}

/**
 * Houve devolução deste job antes (rejeitado pelo financeiro e reenviado)?
 * Decide o `momento` do pedido na abertura: 'reenvio' ou 'abertura'.
 *
 * Desde a decisão 136 (01/10/2026) o job guarda `devolvido_em`, preenchido
 * também para as devoluções antigas a partir da auditoria. A consulta à
 * auditoria fica como reserva: o financeiro só lê os PRÓPRIOS eventos
 * (policy `audit_events_select_self`), e era só com ela que esta função
 * contava. O momento é só rótulo do histórico: os dois contam igual para o
 * financeiro e se decidem igual.
 */
export async function jobJaFoiDevolvido(
  supabase: SupabaseClient,
  tenantId: string,
  jobId: string,
): Promise<boolean> {
  const { data: job } = await supabase
    .from("jobs")
    .select("devolvido_em")
    .eq("id", jobId)
    .eq("tenant_id", tenantId)
    .maybeSingle<{ devolvido_em: string | null }>();
  if (job?.devolvido_em) return true;

  const { data, error } = await supabase
    .from("audit_events")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("entidade_tipo", "job")
    .eq("entidade_id", jobId)
    .in("acao", ["job.abertura_rejeitada", "job.reenviado_para_aprovacao"])
    .limit(1);
  if (error) {
    console.error("[abertura-job.devolvido]", error.message);
    return false;
  }
  return (data ?? []).length > 0;
}

/**
 * Enfileira os saves e consumos do job que acabou de ser aberto
 * (`save_enviar_pendentes`, decisão 099): cada linha vira um pedido na
 * faixa Saves. Chamar DEPOIS de o job estar `aberto` — a RPC recusa antes.
 *
 * Devolve quantos pedidos nasceram, ou a mensagem do problema. Quem chama
 * não desfaz a abertura por isso.
 */
export async function enfileirarSavesDoJob(
  supabase: SupabaseClient,
  tenantId: string,
  jobId: string,
  momento: "abertura" | "reenvio",
): Promise<{ ok: true; quantidade: number } | { ok: false; message: string }> {
  const lida = await lerBaseDosEspelhos(supabase, tenantId, jobId);
  if (!lida.ok) return { ok: false, message: lida.message };
  const numeros = numerosDasLinhasComSave(lida.base);
  // Sem save nem consumo no job, não há o que enfileirar — e a RPC não
  // precisa ser chamada.
  if (Object.keys(numeros).length === 0) return { ok: true, quantidade: 0 };

  const { data, error } = await supabase.rpc("save_enviar_pendentes", {
    p_job_id: jobId,
    p_momento: momento,
    p_numeros: numeros,
  });
  if (error) {
    console.error("[abertura-job.saves-enfileirar]", error.message);
    return { ok: false, message: error.message };
  }
  return { ok: true, quantidade: Number(data ?? 0) };
}

/**
 * Decisão 155: cria os pedidos de save do job que acabou de ser aberto E os
 * aprova, numa transação só (`save_aprovar_na_abertura`). É o que o
 * financeiro marcou no formulário ("Aprovar save gerado", "Aprovar consumo
 * de save"). Chamar DEPOIS de o job estar `aberto`, como a de cima.
 *
 * Se falhar, nada fica gravado, e quem chama cai em `enfileirarSavesDoJob`:
 * os pedidos vão para a faixa Saves e se aprovam pelo caminho de antes.
 */
export async function aprovarSavesNaAbertura(
  supabase: SupabaseClient,
  tenantId: string,
  jobId: string,
  momento: "abertura" | "reenvio",
): Promise<{ ok: true; quantidade: number } | { ok: false; message: string }> {
  const lida = await lerBaseDosEspelhos(supabase, tenantId, jobId);
  if (!lida.ok) return { ok: false, message: lida.message };
  const numeros = numerosDasLinhasComSave(lida.base);
  if (Object.keys(numeros).length === 0) return { ok: true, quantidade: 0 };

  const { data, error } = await supabase.rpc("save_aprovar_na_abertura", {
    p_job_id: jobId,
    p_momento: momento,
    p_numeros: numeros,
  });
  if (error) {
    console.error("[abertura-job.saves-aprovar]", error.message);
    return { ok: false, message: error.message };
  }
  return { ok: true, quantidade: Number(data ?? 0) };
}

/**
 * O pedido que a página do job no financeiro está aprovando
 * (`?aprovarSave=<id>`): a faixa "Aprovação de save · revisão da
 * abertura" e os números que o formulário mostra e valida.
 */
export interface AprovacaoDeSave {
  /** O pedido do link (`?aprovarSave=`). No envio em lote, um deles. */
  pedidoId: string;
  /** Envio em lote (decisão 325): aprova-se o envio inteiro. `null` no
   *  pedido de uma linha. */
  loteId: string | null;
  /** Todos os pedidos que esta aprovação decide (um só, fora do lote). */
  pedidoIds: string[];
  /** As linhas a destacar na planilha (uma por pedido; as removidas saem). */
  linhaIds: string[];
  /** No lote, cada linha do envio, para a faixa e o histórico. */
  linhasDoLote: Array<{ grupoNome: string | null; itemDescricao: string; valor: number }>;
  /** A linha do pedido (`jobs_itens_orcado.id`) — é ela que a planilha do
   *  job destaca na aba Planilha Interna (decisão 099). `null` quando a
   *  linha foi removida: aí não há o que destacar, e a RPC já recusa a
   *  decisão do pedido. */
  linhaId: string | null;
  tipo: SaveAprovacaoTipo;
  momento: SaveAprovacaoMomento;
  itemDescricao: string;
  grupoNome: string | null;
  valor: number;
  /** Consome: as origens pedidas, maior primeiro. Gera: `[]`. */
  origens: { jobId: string; codigo: string; valor: number }[];
  enviadoPorNome: string | null;
  /** "22/09/2026 · 14:05" — pronto, calculado no servidor. */
  enviadoEmLabel: string;
  /** A errata de save que o pedido gerou (só `job_aberto`): a faixa não a
   *  repete na lista de erratas, porque a linha do save já é ela. */
  errataId: string | null;
  /** Decisão 360: a errata de valores pendente é aprovada no mesmo registro,
   *  e esta aprovação leva todos os saves que aguardam (menos os que a
   *  revisão deixou de fora). */
  comErrata: boolean;
  /** Os tipos dos pedidos que se aprovam: com a errata podem ser os dois. */
  tipos: SaveAprovacaoTipo[];
  /** As erratas de save de todos os pedidos (`errataId` é a do primeiro). */
  errataIds: string[];
  /** Os números gravados no pedido (antes → depois). */
  valorJobAntes: number | null;
  valorJobDepois: number | null;
  faturamentoPrevistoAntes: number | null;
  faturamentoPrevistoDepois: number | null;
  /**
   * Os espelhos do job DEPOIS da aprovação — o que o formulário mostra e
   * valida. No `job_aberto` saem da conta com este pedido contado
   * (`contar = [id]`; os outros que aguardam seguem de fora); nos outros
   * momentos o financeiro já contava a linha, e são os espelhos de hoje.
   */
  depois: EspelhosDoJob;
}

/** Os espelhos do job depois de aprovar o pedido — a mesma conta que a
 *  página mostra e a action grava. `null` quando não há o que regravar
 *  (pedido de outro momento: o financeiro já contava a linha). */
export async function espelhosDaAprovacao(
  supabase: SupabaseClient,
  tenantId: string,
  jobId: string,
  /** O pedido, ou os pedidos de um envio em lote (decisão 325). */
  pedidoId: string | string[],
  momento: SaveAprovacaoMomento,
): Promise<{ ok: true; totais: TotaisParaRpc | null } | { ok: false; message: string }> {
  if (momento !== "job_aberto") return { ok: true, totais: null };
  const lida = await lerBaseDosEspelhos(supabase, tenantId, jobId);
  if (!lida.ok) return { ok: false, message: lida.message };
  // No mensal leva junto a parte de save dos meses já enviados.
  const contar = Array.isArray(pedidoId) ? pedidoId : [pedidoId];
  return { ok: true, totais: totaisParaRpc(lida.base.itens, lida.base, contar) };
}

/**
 * Os pedidos que a aprovação do link decide: o pedido, ou — no envio em
 * lote (decisão 325) — todos os do envio que ainda aguardam. O financeiro
 * aprova ou recusa o envio inteiro (Tiago, 17/12/2026). Link de pedido que
 * não é deste job devolve só o id, e quem chama recusa adiante.
 */
export async function pedidosDoEnvioDeSave(
  supabase: SupabaseClient,
  tenantId: string,
  jobId: string,
  pedidoId: string | undefined | null,
): Promise<{ loteId: string | null; ids: string[] }> {
  if (!pedidoId) return { loteId: null, ids: [] };
  const { data: p, error } = await supabase
    .from("saves_aprovacoes")
    .select("id, lote_id")
    .eq("id", pedidoId)
    .eq("tenant_id", tenantId)
    .eq("job_id", jobId)
    .maybeSingle<{ id: string; lote_id: string | null }>();
  if (error) console.error("[abertura-job.envio-de-save]", error.message);
  if (!p?.lote_id) return { loteId: null, ids: [pedidoId] };
  const { data: doLote, error: loteErr } = await supabase
    .from("saves_aprovacoes")
    .select("id")
    .eq("lote_id", p.lote_id)
    .eq("tenant_id", tenantId)
    .eq("job_id", jobId)
    .eq("situacao", "aguardando");
  if (loteErr) console.error("[abertura-job.envio-de-save.lote]", loteErr.message);
  const ids = ((doLote ?? []) as { id: string }[]).map((x) => x.id);
  return { loteId: p.lote_id, ids: ids.length > 0 ? ids : [pedidoId] };
}

/**
 * Lê os pedidos que a visita aprova (`lerSavesDaVisita`). `null` quando ela
 * não aprova save; `{ ok: false }` quando algum deles não é deste job ou já
 * não aguarda — link velho, ou decidido por outra pessoa.
 */
export async function carregarAprovacaoDeSave(
  supabase: SupabaseClient,
  tenantId: string,
  jobId: string,
  visita: { pedidoId: string | null; ids: string[]; juntos: readonly unknown[] },
): Promise<{ ok: true; aprovacao: AprovacaoDeSave } | { ok: false } | null> {
  if (!visita.pedidoId) return null;
  const { data, error } = await supabase
    .from("saves_aprovacoes")
    .select(
      "id, job_id, job_item_orcado_id, situacao, tipo, momento, item_descricao, grupo_nome, mes_do_pedido, valor, origens, enviado_por, enviado_em, errata_id, lote_id, valor_job_antes, valor_job_depois, faturamento_previsto_antes, faturamento_previsto_depois",
    )
    .in("id", visita.ids)
    .eq("tenant_id", tenantId)
    .eq("job_id", jobId)
    .eq("situacao", "aguardando")
    .order("enviado_em", { ascending: true });
  if (error) console.error("[abertura-job.aprovacao-save]", error.message);
  // No envio em lote (decisão 325) e junto da errata (decisão 360), todos.
  const doEnvio = (data ?? []) as any[];
  const p = doEnvio.find((x) => x.id === visita.pedidoId);
  if (!p) return { ok: false };
  const varios = doEnvio.length > 1 || Boolean(p.lote_id);
  const momento: SaveAprovacaoMomento = doEnvio.some((x) => x.momento === "job_aberto")
    ? "job_aberto"
    : p.momento;
  const pedidoIds = doEnvio.map((x) => x.id as string);

  // As origens do envio, somadas por origem (no lote, várias linhas podem
  // beber do mesmo saldo).
  const somaPorOrigem = new Map<string, OrigemDeSave>();
  for (const x of doEnvio) {
    for (const o of (x.origens ?? []) as OrigemDeSave[]) {
      const id = idDaOrigem(o);
      const ja = somaPorOrigem.get(id);
      somaPorOrigem.set(id, { ...o, valor: Number(ja?.valor ?? 0) + Number(o.valor ?? 0) });
    }
  }
  const origens = [...somaPorOrigem.values()];

  const [pessoaRes, origensRes, espelhos, jobRes] = await Promise.all([
    p.enviado_por
      ? supabase
          .from("profiles")
          .select("nome")
          .eq("id", p.enviado_por)
          .maybeSingle<{ nome: string | null }>()
      : Promise.resolve({ data: null, error: null }),
    // O código do job, ou o nome do save avulso (decisão 247).
    rotulosDasOrigens(supabase, origens),
    espelhosDaAprovacao(supabase, tenantId, jobId, pedidoIds, momento),
    supabase
      .from("jobs")
      .select("valor_total, faturamento_previsto, faturamento_save_previsto")
      .eq("id", jobId)
      .eq("tenant_id", tenantId)
      .maybeSingle<{
        valor_total: number | string | null;
        faturamento_previsto: number | string | null;
        faturamento_save_previsto: number | string | null;
      }>(),
  ]);
  if (!espelhos.ok) {
    // Sem a conta dos números a revisão validaria contra o número errado:
    // melhor não abrir a aprovação.
    console.error("[abertura-job.aprovacao-save.espelhos]", espelhos.message);
    return { ok: false };
  }
  const numOuNulo = (v: unknown) =>
    v === null || v === undefined ? null : Number(v);
  // "TES-1003/26", ou "save “Verba PDV 2027”" (decisão 247): os textos dizem
  // "do saldo do …" nos dois casos.
  const rotuloDaOrigem = (o: OrigemDeSave) => {
    const r = origensRes.get(idDaOrigem(o));
    return r?.avulso ? `save “${r.codigo}”` : (r?.codigo ?? "—");
  };

  // Cada envio gravou o próprio efeito, sem os outros: com mais de um, o
  // depois é a soma deles (decisão 360).
  const envios = new Map<string, any[]>();
  for (const x of doEnvio as any[]) {
    const chave = x.lote_id ?? x.id;
    envios.set(chave, [...(envios.get(chave) ?? []), x]);
  }
  const depoisDosEnvios = (antes: string, depois: string): number | null => {
    let total = numOuNulo((p as any)[antes]);
    for (const linhas of envios.values()) {
      const [de, para] = [numOuNulo(linhas[0][antes]), numOuNulo(linhas[linhas.length - 1][depois])];
      if (total === null || de === null || para === null) return null;
      total += para - de;
    }
    return total === null ? null : Math.round(total * 100) / 100;
  };
  const valorDoJob = sobreOJobDeHoje(
    numOuNulo(p.valor_job_antes),
    depoisDosEnvios("valor_job_antes", "valor_job_depois"),
    numOuNulo(jobRes.data?.valor_total),
  );
  const faturamento = sobreOJobDeHoje(
    numOuNulo(p.faturamento_previsto_antes),
    depoisDosEnvios("faturamento_previsto_antes", "faturamento_previsto_depois"),
    numOuNulo(jobRes.data?.faturamento_previsto),
  );

  return {
    ok: true,
    aprovacao: {
      pedidoId: p.id,
      loteId: p.lote_id ?? null,
      pedidoIds,
      linhaIds: doEnvio.map((x) => x.job_item_orcado_id as string | null).filter((v): v is string => Boolean(v)),
      linhasDoLote: varios
        ? doEnvio.map((x) => ({
            grupoNome: grupoDoPedido(x.grupo_nome ?? null, x.mes_do_pedido ?? null),
            itemDescricao: x.item_descricao as string,
            valor: Number(x.valor ?? 0),
          }))
        : [],
      linhaId: p.job_item_orcado_id ?? null,
      tipo: p.tipo as SaveAprovacaoTipo,
      momento,
      // No envio em lote, o resumo do envio; as linhas vão em `linhasDoLote`.
      itemDescricao: varios
        ? `${visita.juntos.length === 0 ? "Envio de save" : doEnvio.length === 1 ? "Save junto da errata" : "Saves junto da errata"} · ${doEnvio.length} ${doEnvio.length === 1 ? "linha" : "linhas"}`
        : p.item_descricao,
      // No mensal, com o mês na frente (24/09/2026).
      grupoNome: varios ? null : grupoDoPedido(p.grupo_nome ?? null, p.mes_do_pedido ?? null),
      valor: doEnvio.reduce((s, x) => s + Number(x.valor ?? 0), 0),
      origens: origens
        .map((o) => ({
          jobId: idDaOrigem(o),
          codigo: rotuloDaOrigem(o),
          valor: Number(o.valor ?? 0),
        }))
        .sort((a, b) => b.valor - a.valor),
      enviadoPorNome: pessoaRes.data?.nome ?? null,
      enviadoEmLabel: formatDataHoraBr(p.enviado_em),
      errataId: p.errata_id ?? null,
      comErrata: visita.juntos.length > 0,
      tipos: [...new Set(doEnvio.map((x) => x.tipo as SaveAprovacaoTipo))],
      errataIds: [...new Set(doEnvio.map((x) => x.errata_id as string | null).filter((v): v is string => Boolean(v)))],
      valorJobAntes: valorDoJob.antes,
      valorJobDepois: valorDoJob.depois,
      faturamentoPrevistoAntes: faturamento.antes,
      faturamentoPrevistoDepois: faturamento.depois,
      depois: espelhos.totais ?? {
        valor_total: Number(jobRes.data?.valor_total ?? 0),
        faturamento_previsto: Number(jobRes.data?.faturamento_previsto ?? 0),
        faturamento_save_previsto: Number(jobRes.data?.faturamento_save_previsto ?? 0),
      },
    },
  };
}
