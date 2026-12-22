import { createClient } from "@/lib/supabase/server";

/**
 * Recebimentos e custos totais de cada job do tenant.
 *
 * O número é o MAIS ATUAL que existe: o que já foi movimentado, mais o
 * que virou documento (PP, conta avulsa, desembolso, título a receber),
 * mais o que ainda é só previsão da abertura. Decisão do Tiago
 * (24/08/2026): "sempre a soma dos 3 pontos do fluxo de caixa —
 * movimentado, previsão e títulos, independente do tempo, sempre
 * priorizando o que foi realizado, o que se tornou título".
 *
 * A soma vem pronta de `vw_fluxo_caixa_job_resumo` (migration
 * 20261222980002), que agrega a `vw_fluxo_caixa`. Duas razões para não
 * refazer a conta aqui:
 *
 *   * a view já resolve o ABATIMENTO — previsão coberta por PP ou por
 *     nota sai da classe `previsao` e reaparece em `titulo`/`movimento`,
 *     nunca nas duas. Somar as tabelas de origem no TypeScript contaria
 *     em dobro;
 *   * a lista lê o tenant inteiro. Descer as linhas cruas da
 *     `vw_fluxo_caixa` para somar em memória é o embed pesado que
 *     `docs/PERFORMANCE.md` proíbe — a view devolve uma linha por job.
 *
 * O `realizado` vem separado porque a coluna traz uma segunda linha com
 * quanto do total já aconteceu ("62% recebido"). É o mesmo total,
 * recortado na classe `movimento`.
 */
export interface CaixaDoJob {
  /** Entradas: movimento + título + previsão. */
  recebimentos: number;
  /** A parte das entradas que já é dinheiro na conta. */
  recebimentos_realizado: number;
  /** Saídas: movimento + título + previsão. */
  custos: number;
  /** A parte das saídas que já saiu da conta. */
  custos_realizado: number;
}

/** Job sem nenhuma linha no fluxo de caixa — nem previsão, nem documento. */
export const CAIXA_VAZIO: CaixaDoJob = {
  recebimentos: 0,
  recebimentos_realizado: 0,
  custos: 0,
  custos_realizado: 0,
};

/**
 * As datas do fluxo de caixa de um job (decisão 248): a data média dos
 * pagamentos e a próxima e a última data de recebimento.
 */
export interface DatasDoCaixaDoJob {
  pagamento_data_media: string | null;
  recebimento_proximo: string | null;
  recebimento_ultimo: string | null;
}

/**
 * Os totais e as datas do caixa de cada job, numa leitura só.
 *
 * Antes eram duas views (`vw_fluxo_caixa_job_totais` e
 * `vw_fluxo_caixa_job_datas`) lidas em paralelo pela lista de jobs do
 * financeiro. Cada uma recalcula a `vw_fluxo_caixa` inteira (~1,5 s), e as
 * duas juntas encostavam no limite de 8 s do banco: em 22/12/2026, 21 de 34
 * aberturas da lista falharam e as colunas vieram em branco. A
 * `vw_fluxo_caixa_job_resumo` devolve as mesmas colunas das duas, com o
 * mesmo recorte, calculando o fluxo uma vez (caso 19 do
 * `docs/PERFORMANCE.md`).
 */
export async function caixaEDatasPorJob(tenantId: string): Promise<{
  caixa: Map<string, CaixaDoJob>;
  datas: Map<string, DatasDoCaixaDoJob>;
}> {
  const supabase = createClient();

  const { data, error } = await supabase
    .from("vw_fluxo_caixa_job_resumo")
    .select(
      "job_id, recebimentos_total, recebimentos_realizado, custos_total, custos_realizado, " +
        "pagamento_data_media, recebimento_proximo, recebimento_ultimo",
    )
    .eq("tenant_id", tenantId);

  const caixa = new Map<string, CaixaDoJob>();
  const datas = new Map<string, DatasDoCaixaDoJob>();
  if (error) {
    console.error("[caixa-por-job]", error.message);
    return { caixa, datas };
  }

  for (const l of (data ?? []) as any[]) {
    caixa.set(l.job_id, {
      recebimentos: Number(l.recebimentos_total ?? 0),
      recebimentos_realizado: Number(l.recebimentos_realizado ?? 0),
      custos: Number(l.custos_total ?? 0),
      custos_realizado: Number(l.custos_realizado ?? 0),
    });
    datas.set(l.job_id, {
      pagamento_data_media: l.pagamento_data_media ?? null,
      recebimento_proximo: l.recebimento_proximo ?? null,
      recebimento_ultimo: l.recebimento_ultimo ?? null,
    });
  }
  return { caixa, datas };
}
