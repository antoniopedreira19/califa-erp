/** Os números do FINANCEIRO de um job — os espelhos `jobs.valor_total`,
 *  `jobs.faturamento_previsto` e `jobs.faturamento_save_previsto`.
 *
 *  Uma conta só, para todo escritor dos espelhos (errata comum, errata de
 *  save, aprovação, recusa, cancelamento, retirada, reenvio): lê a versão
 *  aprovada do job (percentuais e cadeia internacional), as linhas do orçado
 *  do job e os pedidos de save que aguardam, passa as linhas por
 *  `itensParaOFinanceiro` (decisão 099: o financeiro só vê o pedido na
 *  aprovação) e fecha pela mesma `calcularTotaisVersao` do card de Totais.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { modeloDoOrcamentoEmbutido } from "@/lib/types";
import {
  calcularTotaisVersao,
  type ParametrosInternacionais,
  type VersaoTotais,
} from "@/lib/calculos/versao-totais";
import {
  itensParaOFinanceiro,
  type PedidoParaFinanceiro,
} from "@/lib/calculos/save-financeiro";
import { pedidosParaFinanceiroDoJob } from "@/lib/data/saves";
import { mesesDaVersaoQuery } from "@/lib/data/meses-versao";
import {
  faturamentoPorMes,
  type FaturamentoDoMes,
  type GrupoComMes,
  type MesDoJob,
} from "@/lib/calculos/faturamento-por-mes";
import { configDaPlanilha } from "@/app/(app)/_planilha/modelo-planilha";
import {
  comAContaDaMidia,
  fechamentoDosItens,
  parametrosDaVersao,
  type ParametrosMidia,
} from "@/lib/calculos/midia-off";
import type { CategoriaModeloPlanilha, TipoCusto } from "@/lib/types";
import {
  SELECT_PARAMETROS_DO_JOB,
  comParametrosDoJob,
  type ParametrosGravadosDoJob,
} from "@/lib/data/parametros-do-job";

/** Uma linha do orçado do job, com o id de `jobs_itens_orcado`. */
export interface LinhaDoEspelho {
  id: string;
  item: string;
  grupo_id: string | null;
  tipo_custo: TipoCusto;
  total_orcado: number;
  valor_unitario_orcado: number;
  em_save: boolean;
  save_consumido: number;
  /** Decisão 287: a conta da linha digital e o % retido (nulos fora do
   *  digital). Obrigatórios: o fechamento da mídia lê os dois. */
  conta_midia: string | null;
  percentual_retido: number | null;
}

/** Modelo mensal (decisão 078): os meses da versão aprovada, o mês de cada
 *  agrupamento e os meses que já foram enviados para faturamento. */
export interface MesesDoEspelho {
  meses: MesDoJob[];
  grupos: GrupoComMes[];
  /** `YYYY-MM-01` de cada mês com envio para faturamento. */
  enviados: string[];
}

export interface BaseDosEspelhos {
  itens: LinhaDoEspelho[];
  /** Pedidos de save que aguardam decisão. */
  pedidos: PedidoParaFinanceiro[];
  percentualHonorarios: number;
  percentualImposto: number;
  internacional: ParametrosInternacionais | null;
  modeloPlanilha: CategoriaModeloPlanilha;
  /** As condições da Mídia Off (decisão 167): com elas a conta é a da
   *  mídia, não a nacional. Nulo nos outros modelos. */
  midia: ParametrosMidia | null;
  /** Só nos modelos que faturam por mês (mensal e Mídia Off); nulo nos
   *  outros. */
  mensal: MesesDoEspelho | null;
}

/** Os três espelhos, em reais com duas casas, prontos para o `p_totais` das
 *  RPCs de save ou para um `update` de `jobs`. */
export interface EspelhosDoJob {
  valor_total: number;
  faturamento_previsto: number;
  faturamento_save_previsto: number;
}

/** A parte de save de um mês já enviado para faturamento (modelo mensal). */
export interface SaveDoMesEnviado {
  mes: string;
  valor_save: number;
}

/** O `p_totais` das RPCs de save: os três espelhos e, no modelo mensal com
 *  mês já enviado, a parte de save de cada um desses meses — que o envio
 *  gravou em `jobs_envio_faturamento.valor_save` e que a fila e o fluxo de
 *  caixa leem. A chave só existe quando há mês enviado: o banco recusa
 *  `saves_por_mes` que não seja lista. */
export type TotaisParaRpc = EspelhosDoJob & { saves_por_mes?: SaveDoMesEnviado[] };

const dinheiro = (n: number) => Number(n.toFixed(2));

/** O que os espelhos leem de `jobs`: a versão aprovada (percentuais e
 *  cadeia internacional) e o modelo da planilha. A lista de jobs do
 *  financeiro lê o MESMO select, em lote (`lib/data/rentabilidade-dos-jobs`). */
export const SELECT_JOB_DOS_ESPELHOS =
  // ⚠️ Dicas de FK obrigatórias: há duas FKs entre jobs e
  // versoes_orcamento, e duas entre versoes_orcamento e orcamentos.
  "id, versao_orcamento_aprovada_id, versao:versoes_orcamento!jobs_versao_orcamento_aprovada_id_fkey(percentual_honorarios, percentual_imposto, percentual_int_taxes, int_transaction_costs, moeda_estrangeira, cambio_compra, percentual_veiculo, base_honorarios, comissao_digital_base), orcamento:orcamentos(planilha_midia, categoria:categorias_dominio!categoria_id(modelo_planilha)), " +
  // Os parâmetros do job, quando o financeiro os alterou (decisão 224).
  SELECT_PARAMETROS_DO_JOB;

/** As colunas de `jobs_itens_orcado` que a conta dos espelhos usa. */
export const SELECT_ITENS_DOS_ESPELHOS =
  "id, item, grupo_id, tipo_custo, total_orcado, valor_unitario_orcado, em_save, save_consumido, conta_midia, percentual_retido";

/** Uma linha de `jobs` lida com `SELECT_JOB_DOS_ESPELHOS`. */
export interface JobDosEspelhos {
  id: string;
  versao_orcamento_aprovada_id: string | null;
  versao: {
    percentual_honorarios: number;
    percentual_imposto: number;
    percentual_int_taxes: number;
    int_transaction_costs: number;
    moeda_estrangeira: string | null;
    cambio_compra: number | null;
    percentual_veiculo: number | string | null;
    base_honorarios: string | null;
  } | null;
  orcamento: { planilha_midia: string | null; categoria: { modelo_planilha: CategoriaModeloPlanilha } | null } | null;
  parametros: ParametrosGravadosDoJob | null;
}

/**
 * Monta a base dos espelhos a partir do que já foi lido — a parte pura de
 * `lerBaseDosEspelhos`, para quem lê muitos jobs de uma vez fechar a MESMA
 * conta. Sai sem os meses do mensal (`mensal: null`).
 */
export function montarBaseDosEspelhos(
  job: JobDosEspelhos,
  itens: ReadonlyArray<Record<string, any>>,
  pedidos: PedidoParaFinanceiro[],
): BaseDosEspelhos {
  // Os parâmetros do job por cima dos da versão (decisão 224).
  job = { ...job, versao: comParametrosDoJob(job.versao, job.parametros) };
  const planilha = configDaPlanilha(
    modeloDoOrcamentoEmbutido(job.orcamento),
    job.versao ?? {
      percentual_int_taxes: 0,
      int_transaction_costs: 0,
      moeda_estrangeira: null,
      cambio_compra: null,
    },
  );

  const midia =
    planilha.modeloPlanilha === "midia_off" && job.versao
      ? parametrosDaVersao(job.versao)
      : null;

  return {
    itens: itens.map((i) => ({
      id: i.id,
      item: i.item,
      grupo_id: i.grupo_id ?? null,
      tipo_custo: i.tipo_custo as TipoCusto,
      total_orcado: Number(i.total_orcado ?? 0),
      valor_unitario_orcado: Number(i.valor_unitario_orcado ?? 0),
      em_save: i.em_save === true,
      save_consumido: Number(i.save_consumido ?? 0),
      conta_midia: i.conta_midia ?? null,
      percentual_retido: i.percentual_retido === null || i.percentual_retido === undefined ? null : Number(i.percentual_retido),
    })),
    pedidos,
    percentualHonorarios: Number(job.versao?.percentual_honorarios ?? 0),
    percentualImposto: Number(job.versao?.percentual_imposto ?? 0),
    internacional: planilha.internacional,
    modeloPlanilha: planilha.modeloPlanilha,
    midia,
    mensal: null,
  };
}

export async function lerBaseDosEspelhos(
  supabase: SupabaseClient,
  tenantId: string,
  jobId: string,
  /** `comMeses: false` pula a leitura dos meses do mensal — para quem só
   *  quer os espelhos (`totaisDoFinanceiro`) e não manda `saves_por_mes`. */
  opcoes: { comMeses?: boolean } = {},
): Promise<{ ok: true; base: BaseDosEspelhos } | { ok: false; message: string }> {
  // As três leituras são independentes: vão juntas (docs/PERFORMANCE.md).
  const [jobRes, itensRes, pedidosRes] = await Promise.all([
    supabase
      .from("jobs")
      .select(SELECT_JOB_DOS_ESPELHOS)
      .eq("id", jobId)
      .eq("tenant_id", tenantId)
      .maybeSingle<JobDosEspelhos>(),
    supabase
      .from("jobs_itens_orcado")
      .select(SELECT_ITENS_DOS_ESPELHOS)
      .eq("job_id", jobId)
      .eq("tenant_id", tenantId),
    pedidosParaFinanceiroDoJob(supabase, tenantId, jobId).then(
      (p) => ({ ok: true as const, p }),
      (e: Error) => ({ ok: false as const, e }),
    ),
  ]);
  const job = jobRes.data;
  if (jobRes.error || !job) {
    console.error("[espelhos.job]", jobRes.error?.message);
    return { ok: false, message: "Job não encontrado." };
  }
  if (itensRes.error || !itensRes.data) {
    console.error("[espelhos.itens]", itensRes.error?.message);
    return { ok: false, message: "Não foi possível ler o orçado do job." };
  }
  if (!pedidosRes.ok) {
    console.error(pedidosRes.e.message);
    return { ok: false, message: "Não foi possível ler os pedidos de save do job." };
  }
  const pedidos: PedidoParaFinanceiro[] = pedidosRes.p;

  const base = montarBaseDosEspelhos(job, itensRes.data as any[], pedidos);
  const midia = base.midia;

  // Modelo mensal: os meses, o mês de cada agrupamento e os meses já
  // enviados — só para a parte de save dos meses enviados (`totaisParaRpc`).
  // A Mídia Off também fatura por mês (decisão 167): o reenvio do job
  // devolvido confere a data de recebimento de cada mês por aqui.
  let mensal: MesesDoEspelho | null = null;
  if (
    opcoes.comMeses !== false &&
    (base.modeloPlanilha === "mensal" || midia) &&
    job.versao_orcamento_aprovada_id
  ) {
    const versaoId = job.versao_orcamento_aprovada_id;
    const [mesesRes, gruposRes, enviosRes] = await Promise.all([
      mesesDaVersaoQuery(supabase, tenantId, versaoId),
      supabase
        .from("versoes_orcamento_grupos")
        .select("id, mes_id")
        .eq("versao_orcamento_id", versaoId)
        .eq("tenant_id", tenantId)
        .returns<GrupoComMes[]>(),
      supabase
        .from("jobs_envio_faturamento")
        .select("mes")
        .eq("job_id", jobId)
        .eq("tenant_id", tenantId)
        .not("mes", "is", null)
        .is("rejeitado_em", null) // ADR 295: mês rejeitado não bloqueia novo envio do mesmo mês
        .returns<{ mes: string }[]>(),
    ]);
    const erro = mesesRes.error ?? gruposRes.error ?? enviosRes.error;
    if (erro) {
      // Sem os meses a parte de save do mês enviado sairia errada em silêncio.
      console.error("[espelhos.meses]", erro.message);
      return { ok: false, message: "Não foi possível ler os meses do job." };
    }
    mensal = {
      meses: (mesesRes.data ?? []).map((m) => ({ id: m.id, mes: m.mes })),
      grupos: gruposRes.data ?? [],
      enviados: (enviosRes.data ?? []).map((e) => e.mes),
    };
  }

  return { ok: true, base: { ...base, mensal } };
}

/**
 * Fecha os números do financeiro para um conjunto de linhas.
 *
 * `itens` são as linhas no estado que interessa (as de agora, ou as de
 * depois de uma mudança); os pedidos que aguardam são desfeitos na conta,
 * menos os de `contar` — a aprovação conta o pedido que está aprovando.
 */
export function totaisDoFinanceiro(
  itens: LinhaDoEspelho[],
  base: BaseDosEspelhos,
  contar: string[] = [],
): VersaoTotais {
  const vistos = itensParaOFinanceiro(itens, base.pedidos, contar);
  const totais = calcularTotaisVersao(
    vistos.map((i) => ({
      tipo_custo: i.tipo_custo,
      total_orcado: i.total_orcado,
      em_save: i.em_save,
      save_consumido: i.save_consumido,
    })),
    base.percentualHonorarios,
    base.percentualImposto,
    base.internacional,
  );
  // Mídia Off (decisão 167): valor do job e faturamento pela conta da mídia.
  return base.midia ? comAContaDaMidia(totais, fechamentoDosItens(vistos, base.midia)) : totais;
}

/** Os três espelhos a partir do fechamento. */
export function espelhosDe(totais: VersaoTotais): EspelhosDoJob {
  return {
    valor_total: dinheiro(totais.valorJob),
    faturamento_previsto: dinheiro(totais.faturamentoPrevisto),
    faturamento_save_previsto: dinheiro(totais.save.receita),
  };
}

/**
 * A parte de save de cada mês JÁ enviado para faturamento, com as linhas no
 * estado que interessa — a mesma conta do envio do mês
 * (`lerFaturamentoPorMesDoJob` → `faturamentoPorMes`), para o número do
 * envio seguir o save aprovado ou retirado depois dele (decisão 099). Nulo
 * fora do mensal ou sem mês enviado.
 */
export function savesDosMesesEnviados(
  itens: LinhaDoEspelho[],
  base: BaseDosEspelhos,
  contar: string[] = [],
): SaveDoMesEnviado[] | null {
  const mensal = base.mensal;
  if (!mensal || mensal.enviados.length === 0) return null;
  const vistos = itensParaOFinanceiro(itens, base.pedidos, contar);
  const porMes = faturamentoPorMes(
    mensal.meses,
    mensal.grupos,
    vistos.map((i) => ({
      grupo_id: i.grupo_id ?? "",
      tipo_custo: i.tipo_custo,
      total_orcado: i.total_orcado,
      em_save: i.em_save,
      save_consumido: i.save_consumido,
      // Decisão 287: o mês da planilha de mídia fecha pela conta da linha.
      conta_midia: i.conta_midia,
      percentual_retido: i.percentual_retido,
    })),
    base.percentualHonorarios,
    base.percentualImposto,
    null,
    base.midia,
  );
  return porMes
    .filter((m) => mensal.enviados.includes(m.mes))
    .map((m) => ({ mes: m.mes, valor_save: m.save }));
}

/**
 * O faturamento de CADA mês, com as linhas no estado que interessa — a
 * mesma conta de `savesDosMesesEnviados`, para todos os meses. É o que o
 * reenvio do job devolvido do mensal mostra e confere ao pedir a data de
 * recebimento de cada mês (decisão 149). Nulo fora do mensal, ou quando a
 * base foi lida com `comMeses: false`.
 */
export function faturamentoPorMesDoFinanceiro(
  itens: LinhaDoEspelho[],
  base: BaseDosEspelhos,
  contar: string[] = [],
): FaturamentoDoMes[] | null {
  const mensal = base.mensal;
  if (!mensal) return null;
  const vistos = itensParaOFinanceiro(itens, base.pedidos, contar);
  return faturamentoPorMes(
    mensal.meses,
    mensal.grupos,
    vistos.map((i) => ({
      grupo_id: i.grupo_id ?? "",
      tipo_custo: i.tipo_custo,
      total_orcado: i.total_orcado,
      em_save: i.em_save,
      save_consumido: i.save_consumido,
      // Decisão 287: o mês da planilha de mídia fecha pela conta da linha.
      conta_midia: i.conta_midia,
      percentual_retido: i.percentual_retido,
    })),
    base.percentualHonorarios,
    base.percentualImposto,
    null,
    base.midia,
  );
}

/** O `p_totais` das RPCs de save que mexem nos números do financeiro. */
export function totaisParaRpc(
  itens: LinhaDoEspelho[],
  base: BaseDosEspelhos,
  contar: string[] = [],
): TotaisParaRpc {
  const espelhos = espelhosDe(totaisDoFinanceiro(itens, base, contar));
  const porMes = savesDosMesesEnviados(itens, base, contar);
  return porMes ? { ...espelhos, saves_por_mes: porMes } : espelhos;
}
