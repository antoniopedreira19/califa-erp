import { createClient } from "@/lib/supabase/server";
import {
  consolidarNotasDoJob,
  type NotaDoJob,
  type SituacaoFaturamento,
  type TituloDaNota,
} from "@/lib/calculos/esteira-faturamento";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import { todasAsLinhas } from "@/lib/supabase/todas-as-linhas";

/**
 * Onde cada job está na esteira do faturamento, para um lote de jobs.
 *
 * Leituras rasas em paralelo e o cruzamento em memória: os envios, os
 * itens das notas emitidas e os títulos delas. Embed de `faturamentos`
 * dentro de `jobs` não existe (a ligação é polimórfica) e embed pesado é o
 * anti-padrão que `docs/PERFORMANCE.md` proíbe — o único embed aqui é o
 * cabeçalho da nota em cada item, uma linha por item.
 *
 * Módulo próprio desde 20/08/2026, quando a visão agregada do projeto no
 * financeiro passou a precisar da mesma classificação que a lista de jobs
 * abertos. Duas cópias dessa conta divergiriam na primeira nota
 * cancelada.
 *
 * ⚠️ Desde 14/09/2026 (decisão 075) a nota de um job se reconhece pelos
 * ITENS (`faturamento_itens.origem_id`), não mais por
 * `faturamentos.origem_id`. O cabeçalho fica com `origem_id` nulo sempre
 * que a nota tem mais de um item (decisão 017 §2) — NF agrupada, nota de
 * um job com saldo em save, nota com duas parcelas do mesmo job —, e a
 * leitura antiga deixava esses jobs em "enviado" com a nota já emitida.
 *
 * ⚠️ Desde 15/09/2026 a leitura das notas (`notasEmitidasDosJobs`) é
 * dividida com o selo da página do job, os prazos e o consumo da abertura,
 * e as duas funções aceitam um filtro por job.
 */
export interface FaturamentoDoJob {
  situacao: SituacaoFaturamento;
  /**
   * O número da coluna Faturamento: a PARTE do job nas notas emitidas
   * (nunca o total de uma NF agrupada), valor enviado quando só houve
   * envio, e nulo quando nenhum dos dois aconteceu (aí quem decide o
   * fallback é quem chamou).
   */
  valor: number | null;
  /** Todas as notas do job, em ordem de emissão: "101 · 102". */
  numero_nf: string | null;
  data_envio: string | null;
  /** Quanto já foi recebido — rateado pela parte do job em cada nota. */
  valor_recebido: number;
  /** Vencimento em aberto mais antigo. É o que data a inadimplência. */
  vencimento_em_aberto: string | null;
  /** A emissão da primeira nota do job (coluna Data de faturamento,
   *  decisão 248) e quantas notas emitidas ele tem. */
  data_primeira_nota: string | null;
  notas_emitidas: number;
  /**
   * Decisão 268: o previsto contra o qual se mede o "Parcial" — o do job no
   * envio único (o valor do envio, ou o faturamento previsto quando o
   * financeiro faturou pelo Novo faturamento); no mensal, o dos meses já
   * enviados ou faturados pelo financeiro. Nulo sem nota. Com `valor`, dá o
   * "R$ X de R$ Y · falta R$ Z" do selo.
   */
  valor_previsto: number | null;
}

/**
 * As notas EMITIDAS de cada job, lidas pelos itens: o cabeçalho de cada
 * nota, a parte do job nela e os títulos não cancelados da nota inteira.
 *
 * É a leitura que a esteira, o selo da página do job, os prazos e o consumo
 * da abertura dividem (decisão 075, nota de 15/09/2026) — até então três
 * delas casavam nota e job pelo cabeçalho.
 *
 * Sem `jobIds`, lê o tenant inteiro, com itens e títulos em paralelo. Com
 * `jobIds`, só as notas desses jobs, e os títulos são lidos depois, pelas
 * notas achadas — ler os títulos do tenant inteiro para um job só seria
 * desperdício.
 */
export async function notasEmitidasDosJobs(
  tenantId: string,
  jobIds?: string[],
): Promise<Map<string, NotaDoJob[]>> {
  const notasPorJob = new Map<string, NotaDoJob[]>();
  if (jobIds && jobIds.length === 0) return notasPorJob;

  const supabase = createClient();

  // Os itens de job e de save das notas emitidas. Nos dois tipos o
  // `origem_id` do item é o job (o CHECK `chk_fat_item_origem` o exige
  // preenchido) — é a mesma chave que a aba Faturamento usa para listar
  // os jobs cobertos por uma nota. Nota cancelada não conta como
  // faturada: o job volta a esperar.
  let itensQuery = supabase
    .from("faturamento_itens")
    .select(
      "faturamento_id, origem_id, valor, faturamento:faturamentos!inner(numero_nf, data_emissao, valor_total, status)",
    )
    .eq("tenant_id", tenantId)
    .in("origem_tipo", ["job", "save"])
    .eq("faturamento.status", "emitido");
  if (jobIds) itensQuery = itensQuery.in("origem_id", jobIds);

  // Título cancelado fica de fora: não é dinheiro a receber nem
  // recebido, então não pesa em recebido nem em inadimplente.
  const titulosQuery = () =>
    supabase
      .from("titulos_receber")
      .select("faturamento_id, valor, data_vencimento, status")
      .eq("tenant_id", tenantId)
      .neq("status", "cancelado");

  const [itensRes, titulosDoTenantRes] = await Promise.all([
    itensQuery,
    jobIds ? null : titulosQuery(),
  ]);

  if (itensRes.error) {
    console.error("[faturamento-por-job.itens]", itensRes.error.message);
  }

  // Cabeçalho de cada nota e, por job, quanto de cada nota é dele. Um job
  // pode estar em várias notas (uma por parcela do envio), e uma nota pode
  // cobrir vários jobs (NF agrupada) — os dois mapas cobrem os dois lados.
  const cabecalhoPorNota = new Map<
    string,
    { numero: string | null; data_emissao: string | null; valor_total: number }
  >();
  const partesPorJob = new Map<string, Map<string, number>>();
  for (const it of (itensRes.data ?? []) as any[]) {
    if (!it.origem_id || !it.faturamento) continue;
    cabecalhoPorNota.set(it.faturamento_id, {
      numero: it.faturamento.numero_nf ?? null,
      data_emissao: it.faturamento.data_emissao ?? null,
      valor_total: Number(it.faturamento.valor_total ?? 0),
    });
    const partes = partesPorJob.get(it.origem_id) ?? new Map<string, number>();
    partes.set(
      it.faturamento_id,
      (partes.get(it.faturamento_id) ?? 0) + Number(it.valor ?? 0),
    );
    partesPorJob.set(it.origem_id, partes);
  }

  const titulosRes =
    titulosDoTenantRes ??
    (cabecalhoPorNota.size > 0
      ? await titulosQuery().in("faturamento_id", [...cabecalhoPorNota.keys()])
      : { data: [], error: null });

  if (titulosRes.error) {
    console.error("[faturamento-por-job.titulos]", titulosRes.error.message);
  }

  const titulosPorNota = new Map<string, TituloDaNota[]>();
  for (const t of (titulosRes.data ?? []) as any[]) {
    const arr = titulosPorNota.get(t.faturamento_id) ?? [];
    arr.push({
      valor: Number(t.valor ?? 0),
      vencimento: t.data_vencimento,
      status: t.status,
    });
    titulosPorNota.set(t.faturamento_id, arr);
  }

  for (const [jobId, partes] of partesPorJob) {
    const notas: NotaDoJob[] = [];
    for (const [notaId, parte] of partes) {
      const cabecalho = cabecalhoPorNota.get(notaId);
      if (!cabecalho) continue;
      notas.push({
        id: notaId,
        ...cabecalho,
        parte_do_job: parte,
        titulos: titulosPorNota.get(notaId) ?? [],
      });
    }
    notasPorJob.set(jobId, notas);
  }

  return notasPorJob;
}

export async function faturamentoPorJob(
  tenantId: string,
  // Hoje em Brasília: em UTC, depois das 21h a nota que vence hoje já
  // marcava o job como inadimplente.
  hoje: string = hojeEmSaoPauloIso(),
  /** Só estes jobs — a página de um job. Sem ele, o tenant inteiro. */
  jobIds?: string[],
): Promise<Map<string, FaturamentoDoJob>> {
  const mapa = new Map<string, FaturamentoDoJob>();
  if (jobIds && jobIds.length === 0) return mapa;

  const supabase = createClient();

  let enviosQuery = supabase
    .from("jobs_envio_faturamento")
    .select("job_id, mes, valor_faturado, enviado_em")
    .eq("tenant_id", tenantId)
    .is("rejeitado_em", null); // ADR 295: envio rejeitado não conta como faturado
  // Linhas de job que consomem saldo de save. Cruzadas abaixo com o
  // faturamento previsto zero, dão o job que pula a etapa.
  let saveOnlyQuery = supabase
    .from("jobs_itens_orcado")
    .select("id, job_id, jobs!inner(faturamento_previsto)")
    .eq("tenant_id", tenantId)
    .gt("save_consumido", 0)
    .lte("jobs.faturamento_previsto", 0.004);
  // Todo job com faturamento previsto zero (decisão 105): o Interno, o
  // pago só por save, o de custo só direto ao fornecedor. Poucas linhas e
  // só o id — a coluna é gravada no envio para abertura e na errata.
  let semFaturamentoQuery = supabase
    .from("jobs")
    .select("id")
    .eq("tenant_id", tenantId)
    .lte("faturamento_previsto", 0.004);
  // Os pedidos de CONSUMO que decidem se aquele consumo já vale (decisão
  // 099): só o aprovado conta; o que aguarda ainda pode voltar ao
  // faturamento. Poucas linhas — um pedido por linha consumidora.
  let consumosDecididosQuery = supabase
    .from("saves_aprovacoes")
    .select("job_id, job_item_orcado_id, situacao")
    .eq("tenant_id", tenantId)
    .eq("tipo", "consome")
    .in("situacao", ["aprovado", "aguardando"]);
  // Os meses que o job mensal fatura (decisão 078): uma linha por mês com
  // faturamento na previsão de recebimento. É contra eles que se sabe se
  // falta mês a enviar.
  let mesesQuery = supabase
    .from("jobs_previsao_recebimento")
    .select("job_id, mes")
    .eq("tenant_id", tenantId)
    .not("mes", "is", null);
  // Decisão 265: os meses que o financeiro faturou pelo Novo faturamento
  // (decisão 256) fecham o mês como o envio do GP. Só as notas do mês
  // (`mes_novo_faturamento`) — a do job inteiro não é de mensal. Poucas
  // linhas, no índice parcial `idx_faturamentos_pelo_financeiro`.
  // Decisão 268: o faturamento previsto de cada job, a régua do "Parcial"
  // no envio único faturado pelo Novo faturamento (sem envio). Uma linha por
  // job, lida inteira (`todasAsLinhas`): o tenant passa de mil jobs um dia.
  const previstoDosJobs = todasAsLinhas<{ id: string; faturamento_previsto: number | string | null }>(
    (de, ate) => {
      let q = supabase
        .from("jobs")
        .select("id, faturamento_previsto")
        .eq("tenant_id", tenantId)
        .gt("faturamento_previsto", 0.004);
      if (jobIds) q = q.in("id", jobIds);
      return q.order("id").range(de, ate);
    },
  );
  let novoPorMesQuery = supabase
    .from("faturamentos")
    .select(
      "mes_novo_faturamento, previsto_do_mes, " +
        "itens:faturamento_itens!inner(origem_id, origem_tipo, envio_parcela_id, mes_referencia, previsto_do_mes)",
    )
    .eq("tenant_id", tenantId)
    .eq("status", "emitido")
    .eq("faturado_pelo_financeiro", true)
    .in("itens.origem_tipo", ["job", "save"]);
  // O filtro vale para as três: sem ele na previsão, a contagem de meses do
  // mensal sairia do tenant inteiro e nunca bateria.
  if (jobIds) {
    enviosQuery = enviosQuery.in("job_id", jobIds);
    saveOnlyQuery = saveOnlyQuery.in("job_id", jobIds);
    semFaturamentoQuery = semFaturamentoQuery.in("id", jobIds);
    mesesQuery = mesesQuery.in("job_id", jobIds);
    consumosDecididosQuery = consumosDecididosQuery.in("job_id", jobIds);
    novoPorMesQuery = novoPorMesQuery.in("itens.origem_id", jobIds);
  }

  const [
    enviosRes,
    notasPorJob,
    saveOnlyRes,
    mesesPrevistosRes,
    consumosDecididosRes,
    semFaturamentoRes,
    novoPorMesRes,
    previstoRes,
  ] = await Promise.all([
    enviosQuery,
    notasEmitidasDosJobs(tenantId, jobIds),
    saveOnlyQuery,
    mesesQuery,
    consumosDecididosQuery,
    semFaturamentoQuery,
    novoPorMesQuery,
    previstoDosJobs,
  ]);

  if (enviosRes.error) {
    console.error("[faturamento-por-job.envios]", enviosRes.error.message);
  }
  if (novoPorMesRes.error) {
    console.error("[faturamento-por-job.novo_por_mes]", novoPorMesRes.error.message);
  }
  if (previstoRes.error) {
    console.error("[faturamento-por-job.previsto]", previstoRes.error.message);
  }
  const previstoPorJob = new Map<string, number>(
    previstoRes.data.map((j) => [j.id, Number(j.faturamento_previsto ?? 0)]),
  );

  // Um envio por job — ou um por mês nos jobs do modelo mensal (decisão
  // 078). Com vários, o valor enviado é a soma e a data é a do primeiro.
  // Decisão 265: `porMes` guarda o valor de cada mês enviado, para o mês
  // que também tem Novo faturamento não contar duas vezes.
  const envioPorJob = new Map<
    string,
    { valor: number; em: string; mensais: number; porMes: Map<string, number> }
  >();
  for (const e of (enviosRes.data ?? []) as any[]) {
    const atual = envioPorJob.get(e.job_id);
    const porMes = atual?.porMes ?? new Map<string, number>();
    if (e.mes) {
      const chave = String(e.mes).slice(0, 10);
      porMes.set(chave, (porMes.get(chave) ?? 0) + Number(e.valor_faturado ?? 0));
    }
    envioPorJob.set(e.job_id, {
      valor: (atual?.valor ?? 0) + Number(e.valor_faturado ?? 0),
      em: atual && atual.em < e.enviado_em ? atual.em : e.enviado_em,
      mensais: (atual?.mensais ?? 0) + (e.mes ? 1 : 0),
      porMes,
    });
  }

  // Decisão 265: o Novo faturamento substitui o envio do mês. O valor
  // "enviado" do mês é o `previsto_do_mes` (o previsto que o mês tinha no
  // dia da nota), e não o valor da nota — a mesma régua do banco em
  // `job_faturamento_todo_enviado`. Com o valor da nota, todo Novo se
  // cobriria sozinho e o job iria a "Recebido" com o saldo do mês ainda
  // na fila do financeiro; com o previsto, o Novo abaixo do previsto fica
  // como o envio com parcela sem nota: falta faturar. Várias notas no mesmo
  // mês (a do saldo) levam o maior previsto, como no banco.
  const novoPorJob = new Map<string, Map<string, number>>();
  // Decisão 292: o mês e o previsto ficam em cada item (a nota pode ter
  // vários jobs, e o mesmo job em dois meses); as notas antigas, na nota.
  // O item do envio do GP numa nota mista não é do Novo.
  for (const f of (novoPorMesRes.data ?? []) as unknown as Array<{
    mes_novo_faturamento: string | null;
    previsto_do_mes: number | string | null;
    itens: Array<{
      origem_id: string | null;
      origem_tipo: string;
      envio_parcela_id: string | null;
      mes_referencia: string | null;
      previsto_do_mes: number | string | null;
    }>;
  }>) {
    for (const i of f.itens) {
      const mes = i.mes_referencia ?? f.mes_novo_faturamento;
      if (!i.origem_id || i.envio_parcela_id || !mes) continue;
      const previsto = i.mes_referencia ? i.previsto_do_mes : f.previsto_do_mes;
      const meses = novoPorJob.get(i.origem_id) ?? new Map<string, number>();
      const chave = String(mes).slice(0, 10);
      meses.set(chave, Math.max(meses.get(chave) ?? 0, Number(previsto ?? 0)));
      novoPorJob.set(i.origem_id, meses);
    }
  }
  if (mesesPrevistosRes.error) {
    console.error("[faturamento-por-job.meses]", mesesPrevistosRes.error.message);
  }
  const mesesPorJob = new Map<string, Set<string>>();
  for (const p of (mesesPrevistosRes.data ?? []) as any[]) {
    const meses = mesesPorJob.get(p.job_id) ?? new Set<string>();
    meses.add(p.mes);
    mesesPorJob.set(p.job_id, meses);
  }

  // Job pago SÓ por saldo de save: faturamento previsto zero e consumo
  // registrado. Ele pula a etapa de faturamento — a nota dele saiu no job
  // que gerou o crédito (decisão 028 §11). Desde a decisão 105 ele é
  // "sem faturamento", como todo job zerado (era "faturado").
  //
  // Desde 22/09/2026 (decisão 099) só conta consumo APROVADO: toda linha
  // que consome precisa ter o pedido aprovado e nenhum aguardando (a
  // edição de um consumo aprovado também espera). Consumo aguardando ou
  // nunca enviado ainda pode voltar ao faturamento, e o job teria de ser
  // faturado. Leitura dos pedidos que falhou: ninguém é "só save".
  if (consumosDecididosRes.error) {
    console.error("[faturamento-por-job.consumos]", consumosDecididosRes.error.message);
  }
  const aprovadas = new Set<string>();
  const aguardando = new Set<string>();
  for (const p of (consumosDecididosRes.data ?? []) as any[]) {
    if (!p.job_item_orcado_id) continue;
    (p.situacao === "aprovado" ? aprovadas : aguardando).add(p.job_item_orcado_id);
  }
  const linhasPorJob = new Map<string, string[]>();
  for (const o of (saveOnlyRes.data ?? []) as any[]) {
    if (!o.job_id) continue;
    const lista = linhasPorJob.get(o.job_id) ?? [];
    lista.push(o.id as string);
    linhasPorJob.set(o.job_id, lista);
  }
  // Job zerado cujo consumo de save ainda pode voltar ao faturamento:
  // alguma linha consome sem o pedido aprovado (ou com um aguardando).
  // Leitura dos pedidos que falhou: todo job que consome fica aqui.
  const consumoPendente = new Set<string>(
    [...linhasPorJob]
      .filter(
        ([, linhas]) =>
          consumosDecididosRes.error ||
          !linhas.every((id) => aprovadas.has(id) && !aguardando.has(id)),
      )
      .map(([jobId]) => jobId),
  );

  // Nada a faturar (decisão 105): faturamento previsto zero e nenhum
  // consumo de save que possa voltar. Até 25/09/2026 só o job pago por
  // save entrava aqui; o Interno e o de custo só direto ao fornecedor
  // ficavam em "aguardando envio" para sempre, até depois de finalizados.
  if (semFaturamentoRes.error) {
    console.error("[faturamento-por-job.sem_faturamento]", semFaturamentoRes.error.message);
  }
  const nadaAFaturar = new Set<string>(
    ((semFaturamentoRes.data ?? []) as { id: string }[])
      .map((j) => j.id)
      .filter((id) => !consumoPendente.has(id)),
  );

  // Todo job que apareceu em qualquer uma das leituras entra no mapa. Job
  // que não aparece em nenhuma não tem entrada — quem chamou trata como
  // `aguardando_envio`.
  const jobsNaEsteira = new Set<string>([
    ...envioPorJob.keys(),
    ...notasPorJob.keys(),
    ...nadaAFaturar,
  ]);

  for (const jobId of jobsNaEsteira) {
    const envio = envioPorJob.get(jobId);
    const notas = notasPorJob.get(jobId) ?? [];

    // Job mensal: só fica recebido com todos os meses enviados e as notas
    // cobrindo tudo o que foi enviado.
    // Decisão 265: o mês fechado pelo Novo faturamento conta como mês
    // enviado, pelo previsto dele; o envio do mesmo mês (se houver) sai da
    // conta para o mês não valer duas vezes — como no banco.
    const mesesDoNovo = novoPorJob.get(jobId) ?? new Map<string, number>();
    const enviosNosMesesDoNovo = [...(envio?.porMes ?? new Map<string, number>()).entries()].filter(
      ([mes]) => mesesDoNovo.has(mes),
    );
    const mensais = (envio?.mensais ?? 0) - enviosNosMesesDoNovo.length + mesesDoNovo.size;
    const valorEnviado =
      (envio?.valor ?? 0) -
      enviosNosMesesDoNovo.reduce((s, [, v]) => s + v, 0) +
      [...mesesDoNovo.values()].reduce((s, v) => s + v, 0);
    const parteNasNotas = notas.reduce((s, n) => s + n.parte_do_job, 0);
    const faltaFaturar =
      mensais > 0 &&
      (mensais < (mesesPorJob.get(jobId)?.size ?? 0) ||
        parteNasNotas < valorEnviado - 0.01);

    // Decisão 268: "Parcial" quando as notas somam menos que o previsto
    // (tolerância de R$ 0,05). No mensal, a régua é o que já foi enviado ou
    // faturado pelo financeiro — mês ainda não enviado não é saldo. No envio
    // único, o valor do envio (o previsto congelado no dia do envio) ou, sem
    // envio, o faturamento previsto do job (Novo faturamento).
    const previsto =
      mensais > 0
        ? valorEnviado
        : envio && envio.valor > 0.004
          ? envio.valor
          : (previstoPorJob.get(jobId) ?? 0);
    const parcial = notas.length > 0 && previsto > 0.004 && parteNasNotas < previsto - 0.05;

    const consolidado = consolidarNotasDoJob(
      notas,
      !!envio,
      hoje,
      nadaAFaturar.has(jobId) && !envio,
      faltaFaturar,
      parcial,
    );

    mapa.set(jobId, {
      situacao: consolidado.situacao,
      valor: consolidado.valor_faturado ?? envio?.valor ?? null,
      numero_nf: consolidado.numeros_nf,
      data_envio: envio?.em ?? null,
      valor_recebido: consolidado.valor_recebido,
      vencimento_em_aberto: consolidado.vencimento_em_aberto,
      data_primeira_nota:
        notas
          .map((n) => n.data_emissao)
          .filter((d): d is string => !!d)
          .sort()[0] ?? null,
      notas_emitidas: notas.length,
      valor_previsto: notas.length > 0 ? Math.round(previsto * 100) / 100 : null,
    });
  }

  return mapa;
}

/** O estado de quem ainda não entrou na esteira. */
export const FATURAMENTO_VAZIO: FaturamentoDoJob = {
  situacao: "aguardando_envio",
  valor: null,
  numero_nf: null,
  data_envio: null,
  valor_recebido: 0,
  vencimento_em_aberto: null,
  data_primeira_nota: null,
  notas_emitidas: 0,
  valor_previsto: null,
};
