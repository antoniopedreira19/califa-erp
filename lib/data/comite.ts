// Comitê de Aprovações (decisão 223): leituras comuns às telas de quem envia
// (versão do orçamento e PP) e ao módulo. As regras e a conta de "precisa
// do Comitê" moram no banco (`comite_situacao_da_versao`, gatilhos da 204);
// aqui só se lê e se dá forma.
import type { createClient } from "@/lib/supabase/server";
import {
  REGRAS_PADRAO_DO_COMITE,
  motivosDaVersaoNoComite,
  type RegrasDoComite,
} from "@/lib/calculos/limites-orcamento";
import type { ComiteConfigRow, ComitePedidoStatus, EscopoComite } from "@/lib/types";
import type { ProjetoDoEscopo } from "@/app/(app)/comite/tipos";
import {
  regrasDoComiteNaDupla,
  REGRA_DA_DUPLA_VAZIA,
  type DuplaDoPedido,
  type RegraDaDupla,
} from "@/lib/comite-dupla";
import {
  NEGOCIADA_DO_JOB_SEM_REGRA,
  type NegociadaDoJob,
  type NegociadaDoPedido,
  type ParcelaNegociada,
  type RegraDaNegociada,
} from "@/lib/comite-negociada";

type Supabase = ReturnType<typeof createClient>;

export function regrasDaLinha(row: ComiteConfigRow | null): RegrasDoComite {
  if (!row) return REGRAS_PADRAO_DO_COMITE;
  return {
    resultadoLigado: row.resultado_ligado,
    resultadoMinimo: Number(row.resultado_minimo),
    planejadoLigado: row.planejado_ligado,
    ppLigado: row.pp_ligado,
    linhasVermelhas: row.linhas_vermelhas,
    toleranciaLigada: row.tolerancia_ligada,
    toleranciaValor: Number(row.tolerancia_valor),
    toleranciaPct: Number(row.tolerancia_pct),
    adminDireto: row.admin_direto,
    excecaoLigada: row.excecao_ligada,
  };
}

export async function carregarRegrasDoComite(supabase: Supabase, tenantId: string): Promise<RegrasDoComite> {
  const { data } = await supabase
    .from("comite_config")
    .select("*")
    .eq("tenant_id", tenantId)
    .maybeSingle<ComiteConfigRow>();
  return regrasDaLinha(data ?? null);
}

/**
 * As regras que valem para as PPs de um job: as do tenant, ou, no job de
 * Pagamentos Atrasados com a regra das duas aprovações (decisão 354), toda
 * PP vai a Aprovações e ninguém aprova direto. Mesma conta do gatilho
 * `pp_confere_orcado_na_geracao`.
 */
export async function carregarRegrasDoComiteDoJob(
  supabase: Supabase,
  tenantId: string,
  jobId: string,
): Promise<RegrasDoComite> {
  const [regras, sob] = await Promise.all([
    carregarRegrasDoComite(supabase, tenantId),
    jobNaDupla(supabase, tenantId, jobId),
  ]);
  return sob ? regrasDoComiteNaDupla(regras) : regras;
}

/** Membro do Comitê (a barra lateral e o módulo). O administrador decide
 *  também, mas por ser administrador — ver `pode_decidir_no_comite`. */
export async function souMembroDoComite(supabase: Supabase, tenantId: string, userId: string): Promise<boolean> {
  const { count } = await supabase
    .from("comite_membros")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantId)
    .eq("user_id", userId);
  return (count ?? 0) > 0;
}

/** O pedido como as telas de quem envia o mostram. */
export interface PedidoDoComite {
  id: string;
  status: ComitePedidoStatus;
  motivo: string;
  enviadoPor: string;
  enviadoEm: string;
  decididoPor: string | null;
  decididoEm: string | null;
  comentario: string | null;
  /** Decisão 354: o pedido de PP de job de Pagamentos Atrasados pede duas
   *  aprovações. Null nos outros (e nas versões). */
  dupla: DuplaDoPedido | null;
}

/* ---- Duas aprovações nos Pagamentos Atrasados (decisão 354) --------------- */

/** A regra das duas aprovações, com os nomes de quem aprova. */
export interface RegraDaDuplaComNomes extends RegraDaDupla {
  nomes: Record<string, string>;
}

export async function carregarRegraDaDupla(supabase: Supabase, tenantId: string): Promise<RegraDaDuplaComNomes> {
  const [configRes, outrosRes] = await Promise.all([
    supabase
      .from("comite_dupla_config")
      .select("ligada, projeto_financeiro_id, obrigatorio_id, obrigatorio:profiles!comite_dupla_config_obrigatorio_id_fkey(nome)")
      .eq("tenant_id", tenantId)
      .maybeSingle<{
        ligada: boolean;
        projeto_financeiro_id: string | null;
        obrigatorio_id: string | null;
        obrigatorio: { nome: string } | null;
      }>(),
    supabase
      .from("comite_dupla_outros")
      .select("user_id, perfil:profiles!comite_dupla_outros_user_id_fkey(nome)")
      .eq("tenant_id", tenantId)
      .order("created_at")
      .returns<Array<{ user_id: string; perfil: { nome: string } | null }>>(),
  ]);
  if (configRes.error) console.error("[comite.dupla.config]", configRes.error.message);
  if (outrosRes.error) console.error("[comite.dupla.outros]", outrosRes.error.message);
  const c = configRes.data;
  if (!c) return { ...REGRA_DA_DUPLA_VAZIA, nomes: {} };
  const outros = outrosRes.data ?? [];
  const nomes: Record<string, string> = {};
  if (c.obrigatorio_id) nomes[c.obrigatorio_id] = c.obrigatorio?.nome ?? "—";
  for (const o of outros) nomes[o.user_id] = o.perfil?.nome ?? "—";
  return {
    ligada: c.ligada,
    projetoFinanceiroId: c.projeto_financeiro_id,
    obrigatorioId: c.obrigatorio_id,
    outrosIds: outros.map((o) => o.user_id),
    nomes,
  };
}

/* ---- PP com condição negociada (decisão 366) ------------------------------ */

/** A regra da PP negociada, com os nomes de quem aprova (Configurações e barra). */
export interface RegraDaNegociadaComNomes extends RegraDaNegociada {
  nomes: Record<string, string>;
}

export async function carregarRegraDaNegociada(supabase: Supabase, tenantId: string): Promise<RegraDaNegociadaComNomes> {
  const [configRes, listaRes] = await Promise.all([
    supabase
      .from("comite_negociada_config")
      .select("ligada")
      .eq("tenant_id", tenantId)
      .maybeSingle<{ ligada: boolean }>(),
    supabase
      .from("comite_negociada_aprovadores")
      .select("user_id, perfil:profiles!comite_negociada_aprovadores_user_id_fkey(nome)")
      .eq("tenant_id", tenantId)
      .order("created_at")
      .returns<Array<{ user_id: string; perfil: { nome: string } | null }>>(),
  ]);
  if (configRes.error) console.error("[comite.negociada.config]", configRes.error.message);
  if (listaRes.error) console.error("[comite.negociada.lista]", listaRes.error.message);
  const lista = listaRes.data ?? [];
  const nomes: Record<string, string> = {};
  for (const l of lista) nomes[l.user_id] = l.perfil?.nome ?? "—";
  return { ligada: configRes.data?.ligada ?? false, aprovadoresIds: lista.map((l) => l.user_id), nomes };
}

/** Quem aprova a PP negociada, com a regra ligada; vazio: a regra não vale. */
export async function aprovadoresDaNegociada(supabase: Supabase, tenantId: string): Promise<string[]> {
  const { data, error } = await supabase.rpc("comite_negociada_aprovadores_ids", { p_tenant_id: tenantId });
  if (error) console.error("[comite.negociada.ids]", error.message);
  return Array.isArray(data) ? (data as string[]) : [];
}

/**
 * A PP negociada precisa de Aprovações? A regra vale e não há pedido aprovado
 * com estas parcelas para a PP a emitir (ou a que ela refaz). Quem aprova
 * direto (administrador, com a regra "administrador aprova direto") fica de
 * fora antes de chamar. Mesma conta do gatilho do envio.
 */
export async function negociadaPrecisaDoComite(
  supabase: Supabase,
  tenantId: string,
  aEmitirId: string,
  parcelas: ReadonlyArray<ParcelaNegociada>,
): Promise<boolean> {
  const ids = await aprovadoresDaNegociada(supabase, tenantId);
  if (ids.length === 0) return false;
  const { data, error } = await supabase.rpc("comite_pedido_negociado_aprovado", {
    p_tenant_id: tenantId,
    p_a_emitir_id: aEmitirId,
    p_parcelas: parcelas.map((p) => ({ data_vencimento: p.data_vencimento.slice(0, 10), valor: p.valor })),
  });
  if (error) {
    console.error("[comite.negociada.aprovado]", error.message);
    return true;
  }
  return !data;
}

/** As aprovações embutidas na leitura do pedido. */
export const SELECT_APROVACOES_DA_DUPLA =
  "aprovacoes:comite_pedidos_aprovacoes(aprovado_por, vaga, created_at, por:profiles!comite_pedidos_aprovacoes_aprovado_por_fkey(nome))";

export interface AprovacaoComNome {
  aprovado_por: string;
  vaga: "obrigatoria" | "outra";
  created_at: string;
  por: { nome: string } | null;
}

/**
 * Dos pedidos dados, os que pedem duas aprovações. Pergunta ao banco
 * (`comite_pedidos_da_dupla`): o membro de Aprovações que não lê o job pela
 * RLS (papel de produtor) também precisa saber.
 */
export async function pedidosNaDupla(supabase: Supabase, tenantId: string, pedidoIds: string[]): Promise<Set<string>> {
  if (pedidoIds.length === 0) return new Set();
  const { data, error } = await supabase.rpc("comite_pedidos_da_dupla", {
    p_tenant_id: tenantId,
    p_pedido_ids: pedidoIds,
  });
  if (error) console.error("[comite.dupla.pedidos]", error.message);
  return new Set(((data ?? []) as Array<{ pedido_id: string }>).map((r) => r.pedido_id));
}

/** O job está sob a regra das duas aprovações (`comite_dupla_do_job`). */
export async function jobNaDupla(supabase: Supabase, tenantId: string, jobId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("comite_dupla_do_job", { p_tenant_id: tenantId, p_job_id: jobId });
  if (error) console.error("[comite.dupla.job]", error.message);
  return Array.isArray(data) && data.length > 0;
}

/**
 * A dupla do pedido. O pendente segue a regra viva (como o banco); o
 * decidido mostra o que de fato aconteceu: com as duas aprovações, as
 * duas, mesmo que a regra mude depois; decidido antes da regra (uma
 * aprovação só, sem linhas em `comite_pedidos_aprovacoes`) ou devolvido,
 * como sempre.
 */
export function duplaDoPedido(
  regra: RegraDaDuplaComNomes,
  sob: boolean,
  aprovacoes: AprovacaoComNome[] | null | undefined,
  status: ComitePedidoStatus,
): DuplaDoPedido | null {
  const dadas = [...(aprovacoes ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const mostra = status === "pendente" ? sob : status === "aprovado" && dadas.length >= 2;
  if (!mostra) return null;
  const pessoa = (id: string | null) => ({ id: id ?? "", nome: (id && regra.nomes[id]) || "—" });
  const daVaga = (v: "obrigatoria" | "outra") => dadas.find((a) => a.vaga === v);
  // Pendente: quem pode aprovar é o da regra. Aprovado: quem aprovou.
  const viva = status === "pendente";
  return {
    obrigatorio: viva
      ? pessoa(regra.obrigatorioId)
      : { id: daVaga("obrigatoria")?.aprovado_por ?? "", nome: daVaga("obrigatoria")?.por?.nome ?? "—" },
    outros: viva
      ? regra.outrosIds.map((id) => pessoa(id))
      : [{ id: daVaga("outra")?.aprovado_por ?? "", nome: daVaga("outra")?.por?.nome ?? "—" }],
    aprovacoes: dadas.map((a) => ({ porId: a.aprovado_por, por: a.por?.nome ?? "—", em: a.created_at, vaga: a.vaga })),
  };
}

export const SELECT_PEDIDO =
  "id, status, motivo, enviado_em, decidido_em, comentario, " +
  "enviado:profiles!comite_pedidos_enviado_por_fkey(nome), decidido:profiles!comite_pedidos_decidido_por_fkey(nome)";

export interface PedidoComNomes {
  id: string;
  status: ComitePedidoStatus;
  motivo: string;
  enviado_em: string;
  decidido_em: string | null;
  comentario: string | null;
  enviado: { nome: string } | null;
  decidido: { nome: string } | null;
}

export function pedidoDaLinha(p: PedidoComNomes): PedidoDoComite {
  return {
    id: p.id,
    status: p.status,
    motivo: p.motivo,
    enviadoPor: p.enviado?.nome ?? "—",
    enviadoEm: p.enviado_em,
    decididoPor: p.decidido?.nome ?? null,
    decididoEm: p.decidido_em,
    comentario: p.comentario,
    dupla: null,
  };
}

/** A versão diante do Comitê: o que a barra de aprovação precisa saber. */
export interface ComiteDaVersao {
  /** Os motivos que pegam agora, em frases. Vazio: nenhuma regra pega. */
  motivos: string[];
  /** Qual regra pega: o quadro do motivo lista os itens ou o resultado. */
  pegaPlanejado: boolean;
  pegaResultado: boolean;
  /** Decisão 225: a exceção no fechamento do internacional pega. */
  pegaExcecao: boolean;
  /** As três taxas da exceção, quando ela pega — o quadro do motivo. */
  taxasDaExcecao: { intTaxes: number; imposto: number; itc: number } | null;
  /** A regra da exceção está ligada: o pop-up da Exceção avisa que a
   *  aprovação vai ao Comitê. */
  excecaoVaiAoComite: boolean;
  resultadoMinimo: number;
  /** Precisa solicitar a aprovação: alguma regra pega, quem está na tela
   *  não aprova direto e nenhuma aprovação anterior do orçamento cobre a
   *  versão (volta ao Comitê só se piorar). */
  precisa: boolean;
  /** Já aprovada pelo Comitê antes, e não piorou: aprova direto. */
  coberta: boolean;
  /** O último pedido desta versão, menos os cancelados. */
  pedido: PedidoDoComite | null;
  /** Outra versão do orçamento aguardando o Comitê (o rótulo dela). */
  outraVersaoPendente: string | null;
}

export async function carregarComiteDaVersao(
  supabase: Supabase,
  tenantId: string,
  versao: {
    id: string;
    orcamento_id: string;
    // As taxas da exceção no fechamento (decisão 225), para o quadro do motivo.
    percentual_int_taxes: number | string | null;
    percentual_imposto: number | string | null;
    int_transaction_costs: number | string | null;
  },
  interno: boolean,
): Promise<ComiteDaVersao> {
  const [situacaoRes, regras, pedidosRes] = await Promise.all([
    supabase.rpc("comite_situacao_da_versao", { p_versao_id: versao.id }),
    carregarRegrasDoComite(supabase, tenantId),
    supabase
      .from("comite_pedidos")
      .select(`${SELECT_PEDIDO}, versao_orcamento_id, versao:versoes_orcamento!comite_pedidos_versao_orcamento_id_fkey(numero_versao)`)
      .eq("tenant_id", tenantId)
      .eq("tipo", "versao")
      .eq("orcamento_id", versao.orcamento_id)
      .neq("status", "cancelado")
      .order("enviado_em", { ascending: false })
      .limit(20),
  ]);
  const s = (situacaoRes.data ?? null) as {
    regra?: boolean;
    planejado?: boolean;
    resultado?: boolean;
    excecao?: boolean;
    itens_acima?: number;
    resultado_geral?: number | null;
    coberta?: boolean;
    direto?: boolean;
  } | null;
  const motivos = s?.regra
    ? motivosDaVersaoNoComite(
        regras,
        {
          itensAcima: Number(s.itens_acima ?? 0),
          resultadoGeral: s.resultado_geral ?? null,
          excecaoNoFechamento: s.excecao === true,
        },
        interno,
      )
    : [];
  const pedidos = (pedidosRes.data ?? []) as unknown as Array<
    PedidoComNomes & { versao_orcamento_id: string; versao: { numero_versao: number } | null }
  >;
  const desta = pedidos.find((p) => p.versao_orcamento_id === versao.id) ?? null;
  const outra = pedidos.find((p) => p.status === "pendente" && p.versao_orcamento_id !== versao.id) ?? null;
  const coberta = s?.coberta === true;
  return {
    motivos,
    pegaPlanejado: motivos.length > 0 && s?.planejado === true,
    pegaResultado: motivos.length > 0 && s?.resultado === true,
    pegaExcecao: motivos.length > 0 && s?.excecao === true,
    taxasDaExcecao:
      motivos.length > 0 && s?.excecao === true
        ? {
            intTaxes: Number(versao.percentual_int_taxes ?? 0),
            imposto: Number(versao.percentual_imposto ?? 0),
            itc: Number(versao.int_transaction_costs ?? 0),
          }
        : null,
    excecaoVaiAoComite: regras.excecaoLigada && !interno,
    resultadoMinimo: regras.resultadoMinimo,
    precisa: motivos.length > 0 && !s?.direto && !coberta,
    coberta: motivos.length > 0 && coberta,
    pedido: desta ? pedidoDaLinha(desta) : null,
    outraVersaoPendente: outra ? `v${outra.versao?.numero_versao ?? "?"}` : null,
  };
}

/** A versão aguardando o Comitê é só leitura (o banco também trava). */
export function versaoAguardandoComite(c: ComiteDaVersao | null): boolean {
  return c?.pedido?.status === "pendente";
}

/* ---- PPs ------------------------------------------------------------------ */

/**
 * O Comitê na planilha do job: as regras, quem aprova direto e, por id de
 * PP a emitir (que é o id da PP quando ela é gerada), o último pedido e o
 * maior valor aprovado — herdado pela PP reemitida, pela cadeia de
 * `refaz_pp_id` (volta ao Comitê só se ficar mais cara).
 */
export interface ComiteDaPP {
  regras: RegrasDoComite;
  aprovaDireto: boolean;
  pedidos: Record<string, PedidoDoComite>;
  valorAprovado: Record<string, number>;
  /** Decisão 366: a PP com condição negociada passa por Aprovações. */
  negociada: NegociadaDoJob;
}

/** Telas que não geram PP (financeiro): nada pede o Comitê nelas. */
export const COMITE_DA_PP_SEM_ACAO: ComiteDaPP = {
  regras: REGRAS_PADRAO_DO_COMITE,
  aprovaDireto: false,
  pedidos: {},
  valorAprovado: {},
  negociada: NEGOCIADA_DO_JOB_SEM_REGRA,
};

export async function carregarComiteDaPP(
  supabase: Supabase,
  tenantId: string,
  jobId: string,
  aprovaDiretoPeloPapel: boolean,
): Promise<ComiteDaPP> {
  const [regrasDoTenant, pedidosRes, aEmitirRes, regraDaDupla, sobADupla, aprovadoresNegociada] = await Promise.all([
    carregarRegrasDoComite(supabase, tenantId),
    supabase
      .from("comite_pedidos")
      .select(`${SELECT_PEDIDO}, pp_a_emitir_id, snapshot, ${SELECT_APROVACOES_DA_DUPLA}`)
      .eq("tenant_id", tenantId)
      .eq("tipo", "pp")
      .eq("job_id", jobId)
      .neq("status", "cancelado")
      .order("enviado_em", { ascending: true }),
    supabase
      .from("pedidos_compra_a_emitir")
      .select("id, refaz_pp_id")
      .eq("tenant_id", tenantId)
      .eq("job_id", jobId),
    // Decisão 354: o job de Pagamentos Atrasados pede duas aprovações.
    carregarRegraDaDupla(supabase, tenantId),
    jobNaDupla(supabase, tenantId, jobId),
    // Decisão 366: a PP com condição negociada passa por Aprovações.
    aprovadoresDaNegociada(supabase, tenantId),
  ]);
  if (pedidosRes.error) console.error("[comite.pps_do_job]", pedidosRes.error.message);
  const regras = sobADupla ? regrasDoComiteNaDupla(regrasDoTenant) : regrasDoTenant;
  const linhas = (pedidosRes.data ?? []) as unknown as Array<
    PedidoComNomes & {
      pp_a_emitir_id: string;
      snapshot: { valor?: number; parcelas_negociadas?: ParcelaNegociada[] };
      aprovacoes: AprovacaoComNome[] | null;
    }
  >;
  const pedidos: Record<string, PedidoDoComite> = {};
  const aprovadoDireto = new Map<string, number>();
  const negociadaDireto = new Map<string, ParcelaNegociada[][]>();
  for (const l of linhas) {
    // Em ordem de envio: o último sobrescreve.
    pedidos[l.pp_a_emitir_id] = { ...pedidoDaLinha(l), dupla: duplaDoPedido(regraDaDupla, sobADupla, l.aprovacoes, l.status) };
    if (l.status === "aprovado") {
      const v = Number(l.snapshot?.valor ?? 0);
      aprovadoDireto.set(l.pp_a_emitir_id, Math.max(aprovadoDireto.get(l.pp_a_emitir_id) ?? 0, v));
      const parcelas = l.snapshot?.parcelas_negociadas;
      if (Array.isArray(parcelas)) {
        negociadaDireto.set(l.pp_a_emitir_id, [...(negociadaDireto.get(l.pp_a_emitir_id) ?? []), parcelas]);
      }
    }
  }
  const refaz = new Map<string, string | null>(
    ((aEmitirRes.data ?? []) as { id: string; refaz_pp_id: string | null }[]).map((a) => [a.id, a.refaz_pp_id]),
  );
  const valorAprovado: Record<string, number> = {};
  const negociadasAprovadas: Record<string, ParcelaNegociada[][]> = {};
  for (const id of refaz.keys()) {
    let atual: string | null = id;
    let maior: number | null = null;
    const condicoes: ParcelaNegociada[][] = [];
    for (let passo = 0; atual && passo < 30; passo++) {
      const v = aprovadoDireto.get(atual);
      if (v !== undefined) maior = Math.max(maior ?? 0, v);
      condicoes.push(...(negociadaDireto.get(atual) ?? []));
      atual = refaz.get(atual) ?? null;
    }
    if (maior !== null) valorAprovado[id] = maior;
    if (condicoes.length > 0) negociadasAprovadas[id] = condicoes;
  }
  return {
    regras,
    // Na dupla, `regras.adminDireto` já vem desligado.
    aprovaDireto: aprovaDiretoPeloPapel && regras.adminDireto,
    pedidos,
    valorAprovado,
    negociada: { vale: aprovadoresNegociada.length > 0, aprovadas: negociadasAprovadas },
  };
}

/** O maior valor aprovado pelo Comitê para a PP (ou a que ela refaz). */
export async function valorAprovadoNoComite(
  supabase: Supabase,
  tenantId: string,
  ppId: string,
): Promise<number | null> {
  let atual: string | null = ppId;
  let maior: number | null = null;
  for (let passo = 0; atual && passo < 30; passo++) {
    const id: string = atual;
    const pedidosQ = supabase
      .from("comite_pedidos")
      .select("snapshot")
      .eq("tenant_id", tenantId)
      .eq("tipo", "pp")
      .eq("status", "aprovado")
      .eq("pp_a_emitir_id", id)
      .returns<{ snapshot: { valor?: number } }[]>();
    const aEmitirQ = supabase
      .from("pedidos_compra_a_emitir")
      .select("refaz_pp_id")
      .eq("tenant_id", tenantId)
      .eq("id", id)
      .maybeSingle<{ refaz_pp_id: string | null }>();
    const [pedidosRes, aEmitirRes] = await Promise.all([pedidosQ, aEmitirQ]);
    for (const p of pedidosRes.data ?? []) {
      maior = Math.max(maior ?? 0, Number(p.snapshot?.valor ?? 0));
    }
    const proximo: string | null = aEmitirRes.data?.refaz_pp_id ?? null;
    atual = proximo;
  }
  return maior;
}

/* ---- A página aberta pela caixa do Comitê --------------------------------- */

/** O pedido que a página do orçamento ou do job mostra no modo do Comitê. */
export interface PedidoEmDecisao {
  id: string;
  tipo: "versao" | "pp";
  situacao: ComitePedidoStatus;
  motivo: string;
  enviadoPor: string;
  enviadoEm: string;
  decididoPor: string | null;
  decididoEm: string | null;
  comentario: string | null;
  itemRealizadoId: string | null;
  ppAEmitirId: string | null;
  /** Decisão 354: a PP de Pagamentos Atrasados pede duas aprovações. */
  dupla: DuplaDoPedido | null;
  /** Decisão 366: o pedido da PP negociada, que só a lista decide. Null nos outros. */
  negociada: NegociadaDoPedido | null;
  /** Quem abriu (`profiles.id`): na dupla, a barra diz se ainda pode decidir. */
  eu: string;
}

/**
 * `?comite=<pedido>`: só vale para quem decide (membro ou administrador) e
 * para o pedido desta versão (`alvoId` = versão) ou deste job (`alvoId` =
 * job). Fora disso a página abre como sempre.
 */
export async function carregarPedidoEmDecisao(
  supabase: Supabase,
  tenantId: string,
  pedidoId: string,
  alvoId: string,
  euId: string,
): Promise<PedidoEmDecisao | null> {
  if (!/^[0-9a-f-]{36}$/i.test(pedidoId)) return null;
  const [podeRes, pedidoRes, regraDaDupla, naDupla, regraDaNegociada] = await Promise.all([
    supabase.rpc("pode_decidir_no_comite", { p_tenant_id: tenantId }),
    supabase
      .from("comite_pedidos")
      .select(
        `${SELECT_PEDIDO}, tipo, versao_orcamento_id, job_id, item_realizado_id, pp_a_emitir_id, snapshot, ${SELECT_APROVACOES_DA_DUPLA}`,
      )
      .eq("id", pedidoId)
      .eq("tenant_id", tenantId)
      .maybeSingle(),
    carregarRegraDaDupla(supabase, tenantId),
    pedidosNaDupla(supabase, tenantId, [pedidoId]),
    carregarRegraDaNegociada(supabase, tenantId),
  ]);
  if (podeRes.data !== true || !pedidoRes.data) return null;
  const p = pedidoRes.data as unknown as PedidoComNomes & {
    tipo: "versao" | "pp";
    versao_orcamento_id: string | null;
    job_id: string | null;
    item_realizado_id: string | null;
    pp_a_emitir_id: string | null;
    snapshot: { parcelas_negociadas?: unknown } | null;
    aprovacoes: AprovacaoComNome[] | null;
  };
  const alvo = p.tipo === "versao" ? p.versao_orcamento_id : p.job_id;
  if (alvo !== alvoId) return null;
  const base = pedidoDaLinha(p);
  return {
    id: base.id,
    tipo: p.tipo,
    situacao: base.status,
    motivo: base.motivo,
    enviadoPor: base.enviadoPor,
    enviadoEm: base.enviadoEm,
    decididoPor: base.decididoPor,
    decididoEm: base.decididoEm,
    comentario: base.comentario,
    itemRealizadoId: p.item_realizado_id,
    ppAEmitirId: p.pp_a_emitir_id,
    dupla: p.tipo === "pp" ? duplaDoPedido(regraDaDupla, naDupla.has(p.id), p.aprovacoes, p.status) : null,
    negociada:
      p.tipo === "pp" && p.snapshot?.parcelas_negociadas && regraDaNegociada.ligada && regraDaNegociada.aprovadoresIds.length > 0
        ? {
            nomes: regraDaNegociada.aprovadoresIds.map((id) => regraDaNegociada.nomes[id] ?? "—"),
            euNaLista: regraDaNegociada.aprovadoresIds.includes(euId),
          }
        : null,
    eu: euId,
  };
}

/** A PP a emitir aguardando o Comitê não se edita, não se gera e não se exclui.
 *  Usa RPC `security definer` porque quem está excluindo pode não ser membro
 *  do Comitê nem o próprio enviador — e, sem isso, a policy RLS esconde o
 *  pedido pendente e a trava passa em branco (incidente dez/2026, URB-1002). */
export async function ppAguardandoComite(supabase: Supabase, tenantId: string, aEmitirId: string): Promise<boolean> {
  const { data } = await supabase
    .rpc("pp_a_emitir_tem_comite_pendente", { p_tenant_id: tenantId, p_pp_a_emitir_id: aEmitirId });
  return data === true;
}

/* ---- Escopo por projetos (decisão 306) ------------------------------------ */

/**
 * Retorna os projetos do tenant divididos em dois grupos para o seletor de
 * escopo do membro: `daEquipe` (projetos em que o usuário é criador, GP ou
 * produtor de orçamento, via `equipe_do_usuario`) e `outros` (demais).
 * Ambos ordenados por nome (pt-BR).
 */
export async function carregarProjetosParaEscopo(
  supabase: Supabase,
  userId: string,
  tenantId: string,
): Promise<{ daEquipe: ProjetoDoEscopo[]; outros: ProjetoDoEscopo[] }> {
  const vazio = { daEquipe: [], outros: [] };

  const [equipeRes, projetosRes] = await Promise.all([
    supabase.rpc("equipe_do_usuario", { p_user_id: userId, p_tenant_id: tenantId }),
    supabase
      .from("projetos")
      .select("id, nome, codigo")
      .eq("tenant_id", tenantId)
      .order("nome"),
  ]);

  if (equipeRes.error) {
    console.error("[comite.projetos.escopo] equipe_do_usuario:", equipeRes.error.message);
    return vazio;
  }
  if (projetosRes.error) {
    console.error("[comite.projetos.escopo] projetos:", projetosRes.error.message);
    return vazio;
  }

  const equipeIds = new Set<string>((equipeRes.data ?? []) as string[]);
  const todos = (projetosRes.data ?? []) as ProjetoDoEscopo[];

  const daEquipe = todos
    .filter((p) => equipeIds.has(p.id))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const outros = todos
    .filter((p) => !equipeIds.has(p.id))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

  return { daEquipe, outros };
}

/**
 * Lê o escopo do membro e, quando for `'projetos'`, os ids dos projetos
 * autorizados em `comite_membros_projetos`.
 *
 * Retorna `null` em qualquer erro de leitura (membro não encontrado ou falha
 * de DB), para que o chamador não polua o campo `antes` do audit com um
 * default fabricado. Escopo `'projetos'` sem filhos é estado válido e retorna
 * `{ escopo: 'projetos', projetoIds: [] }`; falha ao ler os filhos retorna null.
 */
export async function carregarEscopoDoMembro(
  supabase: Supabase,
  membroId: string,
): Promise<{ escopo: EscopoComite; projetoIds: string[] } | null> {
  const { data: membro, error: membroErr } = await supabase
    .from("comite_membros")
    .select("escopo")
    .eq("id", membroId)
    .maybeSingle<{ escopo: EscopoComite }>();

  if (membroErr) {
    console.error("[comite.escopo.membro]", membroErr.message);
    return null;
  }
  if (!membro) return null;

  if (membro.escopo !== "projetos") {
    return { escopo: membro.escopo, projetoIds: [] };
  }

  const { data: vinculos, error: vinculosErr } = await supabase
    .from("comite_membros_projetos")
    .select("projeto_id")
    .eq("membro_id", membroId);

  if (vinculosErr) {
    // Membro sabidamente 'projetos' mas falha nos filhos — não minta sobre a lista vazia.
    console.error("[comite.escopo.projetos]", vinculosErr.message);
    return null;
  }

  const projetoIds = (vinculos ?? []).map((v: { projeto_id: string }) => v.projeto_id);
  return { escopo: "projetos", projetoIds };
}
