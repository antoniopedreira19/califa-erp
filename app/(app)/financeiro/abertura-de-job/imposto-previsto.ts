/**
 * O imposto previsto do job — a base do cronograma de recolhimento da
 * abertura (decisão 100).
 *
 * Módulo comum, sem `"use server"`: quem lê é a página da abertura (para
 * mostrar) e a Server Action (para conferir a soma). A action NÃO confia
 * no número que veio do navegador — relê daqui, como já faz com o custo e
 * o faturamento previstos.
 *
 * O número sai do MESMO `calcularTotaisVersao` do card de Totais da
 * planilha interna, sobre a cópia do orçado do job e a versão aprovada:
 *
 *   * lado `faturamento` do fechamento — o imposto da nota que a California
 *     emite. Sem save, é o mesmo imposto do card de Totais;
 *   * no internacional, imposto brasileiro + int. taxes. Os custos de
 *     transação ficam de fora (Tiago, 23/09/2026 — decisão adiada).
 *
 * As linhas entram "como o financeiro vê" (decisão 099): pedido de save
 * `job_aberto` que aguarda é desfeito na conta, menos os de `contar` — a
 * aprovação conta o pedido que está aprovando. É a mesma regra do
 * faturamento previsto do formulário; sem ela, com um consumo aguardando,
 * o imposto sairia sobre uma base e o faturamento sobre outra.
 *
 * Na Mídia Off (decisão 167) o imposto é a alíquota da versão sobre os
 * HONORÁRIOS (`fechamentoDosItens`), de dentro deles — a mesma conta do
 * card de Totais da mídia. A mídia não tem save.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { modeloDoOrcamentoEmbutido } from "@/lib/types";
import { calcularTotaisVersao } from "@/lib/calculos/versao-totais";
import { fechamentoDosItens, parametrosDaVersao } from "@/lib/calculos/midia-off";
import { configDaPlanilha } from "@/app/(app)/_planilha/modelo-planilha";
import { itensParaOFinanceiro } from "@/lib/calculos/save-financeiro";
import { pedidosParaFinanceiroDoJob } from "@/lib/data/saves";
import { emCentavos } from "./curva";
import { SELECT_PARAMETROS_DO_JOB, comParametrosDoJob } from "@/lib/data/parametros-do-job";

export interface ImpostoDoJob {
  /** O total que o cronograma de recolhimento precisa fechar. */
  impostoPrevisto: number;
  /** Alíquota do imposto brasileiro da versão aprovada, em %. */
  aliquotaImposto: number;
  /** Int. taxes da versão, em % — nulo fora do internacional. */
  aliquotaIntTaxes: number | null;
  /** A parte do `impostoPrevisto` que é int. taxes (0 fora do internacional).
   *  O destrinche por tributo (decisão 318) põe ela em linhas próprias. */
  intTaxesPrevisto: number;
  /** Valor do job e deduções do resultado, pela mesma cadeia — o que a
   *  tela usa para comparar a rentabilidade com a da planilha. */
  valorJob: number;
  deducoesDoResultado: number;
}

export async function impostoDoJob(
  supabase: SupabaseClient,
  tenantId: string,
  jobId: string,
  /** Pedidos de save que contam como aprovados (a revisão que aprova). */
  contar: string[] = [],
): Promise<ImpostoDoJob | null> {
  const [jobRes, itensRes, pedidos] = await Promise.all([
    supabase
      .from("jobs")
      .select(
        "versao:versoes_orcamento!versao_orcamento_aprovada_id(percentual_honorarios, percentual_imposto, percentual_int_taxes, int_transaction_costs, moeda_estrangeira, cambio_compra, percentual_veiculo, base_honorarios, comissao_digital_base), " +
          "orcamento:orcamentos(planilha_midia, categoria:categorias_dominio!categoria_id(modelo_planilha)), " +
          // Os parâmetros do job, quando o financeiro os alterou (decisão 224).
          SELECT_PARAMETROS_DO_JOB,
      )
      .eq("tenant_id", tenantId)
      .eq("id", jobId)
      .maybeSingle(),
    supabase
      .from("jobs_itens_orcado")
      // Decisão 287: e a conta e o % retido das linhas digitais.
      .select("id, tipo_custo, total_orcado, em_save, save_consumido, conta_midia, percentual_retido")
      .eq("tenant_id", tenantId)
      .eq("job_id", jobId),
    pedidosParaFinanceiroDoJob(supabase, tenantId, jobId).catch((e: Error) => {
      console.error("[abertura-job.imposto.pedidos]", e.message);
      return null;
    }),
  ]);

  if (jobRes.error || itensRes.error) {
    console.error(
      "[abertura-job.imposto]",
      (jobRes.error ?? itensRes.error)?.message,
    );
    return null;
  }

  // Sem os pedidos o imposto sairia sobre a base da produção em silêncio.
  if (pedidos === null) return null;

  const job = jobRes.data as any;
  const versao = comParametrosDoJob(job?.versao ?? null, job?.parametros);
  if (!versao) return null;

  if (modeloDoOrcamentoEmbutido(job?.orcamento) === "midia_off") {
    const f = fechamentoDosItens(
      ((itensRes.data ?? []) as any[]).map((i) => ({
        tipo_custo: i.tipo_custo as string,
        total_orcado: Number(i.total_orcado ?? 0),
        conta_midia: (i.conta_midia as string | null) ?? null,
        percentual_retido: (i.percentual_retido as number | string | null) ?? null,
      })),
      parametrosDaVersao(versao),
    );
    return {
      impostoPrevisto: emCentavos(f.imposto),
      aliquotaImposto: Number(versao.percentual_imposto ?? 0),
      aliquotaIntTaxes: null,
      intTaxesPrevisto: 0,
      valorJob: f.valorJob,
      deducoesDoResultado: f.imposto,
    };
  }

  // Qual fechamento: pela categoria do ORÇAMENTO, nunca a do job
  // (decisão 072) — a mesma função da planilha interna.
  const planilha = configDaPlanilha(
    modeloDoOrcamentoEmbutido(job?.orcamento),
    versao,
  );
  const vistos = itensParaOFinanceiro(
    ((itensRes.data ?? []) as any[]).map((i) => ({
      id: i.id as string,
      tipo_custo: i.tipo_custo,
      total_orcado: Number(i.total_orcado ?? 0),
      em_save: i.em_save === true,
      save_consumido: Number(i.save_consumido ?? 0),
    })),
    pedidos,
    contar,
  );
  const totais = calcularTotaisVersao(
    vistos.map((i) => ({
      tipo_custo: i.tipo_custo,
      total_orcado: i.total_orcado,
      em_save: i.em_save,
      save_consumido: i.save_consumido,
    })),
    Number(versao.percentual_honorarios ?? 0),
    Number(versao.percentual_imposto ?? 0),
    planilha.internacional,
  );

  return {
    impostoPrevisto: emCentavos(
      totais.faturamento.imposto + totais.faturamento.intTaxes,
    ),
    aliquotaImposto: Number(versao.percentual_imposto ?? 0),
    aliquotaIntTaxes: planilha.internacional
      ? planilha.internacional.percentualIntTaxes
      : null,
    intTaxesPrevisto: emCentavos(totais.faturamento.intTaxes),
    valorJob: totais.valorJob,
    deducoesDoResultado: totais.deducoesDoResultado,
  };
}
