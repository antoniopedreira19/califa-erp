/** A porta que o envio para faturamento fecha.
 *
 *  Quando um job é enviado para faturamento, `jobs_envio_faturamento`
 *  guarda uma CÓPIA CONGELADA do valor e as parcelas são definidas contra
 *  ela. Mexer no orçado depois disso — por errata ou por save — muda
 *  `jobs.faturamento_previsto` e deixa os dois números divergentes: a nota
 *  sairia pelo valor antigo.
 *
 *  A decisão 008 §3 montou uma rede para essa divergência (o resumo de
 *  fechamento mostra os dois números e pede confirmação ao financeiro).
 *  Desde 27/08/2026, por decisão do Tiago, a divergência deixa de ser
 *  criada: depois do envio, nem errata nem save. A rede da 008 §3 fica
 *  para os jobs que já a tinham gravada.
 *
 *  ⚠️ Antes de 03/12/2026 (ADR 295), este envio era porta sem volta. Desde
 *  a decisão 295, financeiro e admin podem REJEITAR um envio ainda não
 *  faturado em NF, via RPC `rejeitar_envio_faturamento`. A rejeição faz
 *  soft-delete em `jobs_envio_faturamento` (campos `rejeitado_em`,
 *  `rejeitado_por`, `motivo_rejeicao`), e todas as leituras daqui já
 *  ignoram linhas rejeitadas. O lado `financeiro` (NF do Novo Faturamento)
 *  NÃO é afetado pela rejeição — se o job já tem NF do Novo, a porta
 *  segue fechada mesmo após rejeitar o envio.
 *
 *  ⚠️ Desde 22/09/2026 (decisão 099) o SAVE tem porta própria, e as duas
 *  deixaram de falar igual:
 *   - a errata comum segue fechando no envio para faturamento
 *     (`MENSAGEM_JA_ENVIADO`, `mensagemMesJaEnviado`);
 *   - o CONSUMO de save (consumir, editar o consumo, retirar o consumo)
 *     fecha no mesmo envio — no modelo mensal, no mês da linha —, porque
 *     muda o faturamento previsto (`MENSAGEM_CONSUMO_JA_ENVIADO`,
 *     `mensagemConsumoMesJaEnviado`);
 *   - GERAR save (e retirar o save gerado) continua possível até o envio
 *     para encerramento: a linha em save continua no faturamento, só sai do
 *     valor do job.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { notasEmitidasDosJobs } from "@/lib/data/faturamento-por-job";

/** O que fechou a porta do faturamento: o envio do GP, ou a nota do Novo
 *  faturamento (decisão 265). `false` com a porta aberta. */
export type PortaDoFaturamento = false | "envio" | "financeiro";

/** Os meses do job que o financeiro já faturou pelo Novo faturamento
 *  (decisão 265): `inteiro` quando a nota é do job todo (mês nulo). Lido
 *  pela função do banco porque a errata é do GP e do produtor, que nem
 *  sempre leem a nota. */
async function novoFaturamentoDoJob(
  supabase: SupabaseClient,
  jobId: string,
): Promise<{ inteiro: boolean; meses: string[] }> {
  const { data, error } = await supabase.rpc("novo_faturamento_do_job", { p_job_id: jobId });
  if (error) throw new Error(error.message);
  const linhas = (data ?? []) as Array<{ mes: string | null }>;
  return {
    inteiro: linhas.some((l) => l.mes === null),
    meses: linhas.flatMap((l) => (l.mes ? [String(l.mes).slice(0, 10)] : [])),
  };
}

/** Verdadeiro (`"envio"` ou `"financeiro"`) quando o job já teve o envio
 *  ÚNICO para faturamento ou, desde a decisão 265, a nota do Novo
 *  faturamento do job inteiro. Nos jobs do modelo mensal cada mês tem o seu
 *  envio, e a porta fecha por mês — ver `mesesEnviadosDoJob`. */
export async function jobJaEnviadoParaFaturamento(
  supabase: SupabaseClient,
  jobId: string,
  tenantId: string,
): Promise<PortaDoFaturamento> {
  const [{ count }, novo] = await Promise.all([
    supabase
      .from("jobs_envio_faturamento")
      .select("id", { count: "exact", head: true })
      .eq("job_id", jobId)
      .eq("tenant_id", tenantId)
      .is("mes", null)
      .is("rejeitado_em", null),
    novoFaturamentoDoJob(supabase, jobId).catch((e: Error) => {
      console.error("[envio-faturamento.novo]", e.message);
      return { inteiro: false, meses: [] as string[] };
    }),
  ]);
  if ((count ?? 0) > 0) return "envio";
  return novo.inteiro ? "financeiro" : false;
}

/** Os meses (primeiro dia, `yyyy-mm-dd`) de um job do modelo mensal que
 *  já foram enviados para faturamento — Fee e Always On (decisão 078) —
 *  ou, desde a decisão 265, faturados pelo financeiro no Novo faturamento.
 *  Errata e consumo de save travam só nesses meses; os outros seguem
 *  editáveis. */
export async function mesesEnviadosDoJob(
  supabase: SupabaseClient,
  jobId: string,
  tenantId: string,
): Promise<Set<string>> {
  const [{ data, error }, novo] = await Promise.all([
    supabase
      .from("jobs_envio_faturamento")
      .select("mes")
      .eq("job_id", jobId)
      .eq("tenant_id", tenantId)
      .not("mes", "is", null)
      .is("rejeitado_em", null),
    novoFaturamentoDoJob(supabase, jobId).catch((e: Error) => e),
  ]);
  if (error || novo instanceof Error) {
    // Sem saber o que foi enviado, trava tudo: é o lado seguro da porta.
    console.error("[envio-faturamento.meses]", error?.message ?? (novo as Error).message);
    throw new Error("Não foi possível conferir os meses enviados para faturamento.");
  }
  return new Set([...((data ?? []) as { mes: string }[]).map((e) => e.mes), ...novo.meses]);
}

/** A frase da porta mensal, com os meses que ela fecha ("outubro"). */
export function mensagemMesJaEnviado(nomesDosMeses: string[]): string {
  const lista =
    nomesDosMeses.length <= 1
      ? nomesDosMeses.join("")
      : `${nomesDosMeses.slice(0, -1).join(", ")} e ${nomesDosMeses[nomesDosMeses.length - 1]}`;
  const texto = lista.charAt(0).toUpperCase() + lista.slice(1);
  // "nem save" saiu em 22/09/2026 (decisão 099): gerar save continua
  // possível depois do envio, e o consumo tem a frase própria abaixo.
  return nomesDosMeses.length === 1
    ? `${texto} já foi enviado para faturamento e o valor da nota daquele mês está congelado: não há errata nele. Os outros meses seguem editáveis.`
    : `${texto} já foram enviados para faturamento e o valor das notas desses meses está congelado: não há errata neles. Os outros meses seguem editáveis.`;
}

/** A porta da ERRATA comum. Desde 22/09/2026 (decisão 099) o save tem a
 *  dele — ver `MENSAGEM_CONSUMO_JA_ENVIADO`. */
export const MENSAGEM_JA_ENVIADO =
  "Este job já foi enviado para faturamento e o valor da nota está " +
  "congelado: alterá-lo agora faria a nota sair por um número que não é " +
  "mais o do job. Daqui em diante não há errata. Se algo estiver " +
  "errado, fale com o financeiro antes da emissão da nota.";

/** A mesma porta, fechada pela nota do Novo faturamento (decisão 265): o
 *  financeiro já faturou o job sem o envio da produção. */
export const MENSAGEM_JA_FATURADO_PELO_FINANCEIRO =
  "O financeiro já faturou este job e o valor da nota está congelado: " +
  "alterá-lo agora faria a nota sair por um número que não é mais o do " +
  "job. Daqui em diante não há errata. Se algo estiver errado, fale com o " +
  "financeiro.";

/** A porta da errata, com a frase de quem a fechou. */
export function mensagemDaPorta(porta: Exclude<PortaDoFaturamento, false>): string {
  return porta === "financeiro" ? MENSAGEM_JA_FATURADO_PELO_FINANCEIRO : MENSAGEM_JA_ENVIADO;
}

/** A porta do CONSUMO de save no envio único (decisão 099, 22/09/2026):
 *  consumir, editar o consumo e retirá-lo mudam o faturamento previsto, que
 *  a nota já congelou. Gerar save não passa por aqui. */
export const MENSAGEM_CONSUMO_JA_ENVIADO =
  "Este job já foi enviado para faturamento e o valor da nota está " +
  "congelado: daqui em diante nenhuma linha passa a consumir saldo de save, " +
  "muda o consumo ou deixa de consumir. Gerar save continua possível até o " +
  "envio para encerramento.";

/** Decisão 279: a frase da trava por valor — quando a edição faria o job
 *  cair abaixo da soma já emitida em NF do Novo faturamento. */
export function mensagemValorAbaixoDasNotas(
  contexto: "errata" | "edicao",
  valorNovo: string,
  somaDasNotas: string,
): string {
  const quem = contexto === "errata" ? "Esta errata" : "Esta edição";
  return (
    `O financeiro já emitiu notas que somam ${somaDasNotas} sobre este job. ` +
    `${quem} faria o valor do job cair para ${valorNovo}, abaixo do já emitido. ` +
    `Ajuste para não deixar o job valer menos do que já foi cobrado, ou peça ` +
    `o cancelamento da nota antes.`
  );
}

/** A porta do consumo fechada pela nota do Novo faturamento (decisão 265). */
export const MENSAGEM_CONSUMO_JA_FATURADO_PELO_FINANCEIRO =
  "O financeiro já faturou este job e o valor da nota está congelado: " +
  "daqui em diante nenhuma linha passa a consumir saldo de save, muda o " +
  "consumo ou deixa de consumir. Gerar save continua possível até o envio " +
  "para encerramento.";

/** Decisão 279: a soma da parte do job em todas as notas emitidas sobre
 *  ele, pela mesma leitura da esteira (`notasEmitidasDosJobs`). É o "piso"
 *  que o valor do job não pode furar depois da primeira NF do Novo
 *  faturamento (decisão 256) parcial: a errata da produção e o "Editar
 *  planilha" do financeiro deixam de ser travados por "existe nota" — passam
 *  a ser travados por "valor do job ficaria abaixo do já emitido". Assim o
 *  padrão do YouTube (cliente deposita conforme precisa, financeiro emite NF
 *  parcial a cada depósito, trimestre fecha depois) continua ajustável
 *  enquanto o trimestre não fecha.
 *
 *  Nota cancelada não entra (a esteira já a exclui); `parte_do_job` é sempre
 *  a parte do job na NF, nunca o total agrupado. */
export async function somaDasNotasEmitidasDoJob(
  tenantId: string,
  jobId: string,
): Promise<number> {
  const notasPorJob = await notasEmitidasDosJobs(tenantId, [jobId]);
  const notas = notasPorJob.get(jobId) ?? [];
  return notas.reduce((s, n) => s + n.parte_do_job, 0);
}

/** ADR 349 (addendum da 279 pro mensal): a soma da parte do job em NFs
 *  emitidas, quebrada por MÊS. No mensal cada NF cobre um mês específico,
 *  e a trava por valor confere mês a mês — o faturamento de um mês depois
 *  da errata não pode cair abaixo do que já foi emitido em NF naquele mês.
 *
 *  O mês vem de dois caminhos:
 *   - NF do Novo faturamento (decisão 265): `faturamentos.mes_novo_faturamento`.
 *   - NF emitida contra parcela de envio mensal: o mês do envio, pelas
 *     parcelas (`jobs_envio_faturamento.mes`, envio não rejeitado).
 *
 *  Nota cancelada é excluída pelo filtro `status = 'emitido'`. Mês nulo (o
 *  envio ou NF do job inteiro) não entra — essa trava é por mês. */
export async function notasEmitidasPorMesDoJob(
  tenantId: string,
  jobId: string,
): Promise<Map<string, number>> {
  const supabase = createClient();

  // 1. Parcelas de envio mensal do job → id da parcela → mês do envio.
  const parcelasRes = await supabase
    .from("jobs_envio_faturamento_parcelas")
    .select("id, envio:jobs_envio_faturamento!inner(mes, rejeitado_em)")
    .eq("tenant_id", tenantId)
    .eq("job_id", jobId)
    .is("envio.rejeitado_em", null)
    .not("envio.mes", "is", null);
  if (parcelasRes.error) {
    console.error("[envio-faturamento.notasPorMes.parcelas]", parcelasRes.error.message);
    throw new Error("Não foi possível conferir as NFs por mês deste job.");
  }
  const mesPorParcela = new Map<string, string>();
  for (const p of (parcelasRes.data ?? []) as any[]) {
    const mes = p.envio?.mes ? String(p.envio.mes).slice(0, 10) : null;
    if (mes) mesPorParcela.set(p.id as string, mes);
  }

  // 2. Itens das NFs emitidas do job (origem_tipo job ou save, origem_id
  //    = jobId). Cada item traz ou `envio_parcela_id` (envio virou NF) ou
  //    `mes_novo_faturamento` no cabeçalho (NF do Novo faturamento).
  const itensRes = await supabase
    .from("faturamento_itens")
    .select(
      "valor, envio_parcela_id, faturamento:faturamentos!inner(status, mes_novo_faturamento, faturado_pelo_financeiro)",
    )
    .eq("tenant_id", tenantId)
    .eq("origem_id", jobId)
    .in("origem_tipo", ["job", "save"])
    .eq("faturamento.status", "emitido");
  if (itensRes.error) {
    console.error("[envio-faturamento.notasPorMes.itens]", itensRes.error.message);
    throw new Error("Não foi possível conferir as NFs por mês deste job.");
  }

  const mapa = new Map<string, number>();
  for (const it of (itensRes.data ?? []) as any[]) {
    const valor = Number(it.valor ?? 0);
    const mesNovo =
      it.faturamento?.faturado_pelo_financeiro && it.faturamento?.mes_novo_faturamento
        ? String(it.faturamento.mes_novo_faturamento).slice(0, 10)
        : null;
    const mesEnvio = it.envio_parcela_id
      ? (mesPorParcela.get(it.envio_parcela_id) ?? null)
      : null;
    const mes = mesNovo ?? mesEnvio;
    if (mes) mapa.set(mes, (mapa.get(mes) ?? 0) + valor);
  }
  return mapa;
}

/** ADR 349: a frase da trava por valor por mês — quando a errata faria o
 *  faturamento de um mês cair abaixo do que já foi emitido em NF nele. */
export function mensagemValorDoMesAbaixoDaNota(
  contexto: "errata" | "edicao",
  nomeDoMes: string,
  valorNovo: string,
  somaDasNotas: string,
): string {
  const quem = contexto === "errata" ? "Esta errata" : "Esta edição";
  const mes = nomeDoMes.charAt(0).toUpperCase() + nomeDoMes.slice(1);
  return (
    `${mes} já tem nota emitida somando ${somaDasNotas}. ` +
    `${quem} faria o faturamento desse mês cair para ${valorNovo}, abaixo do já emitido. ` +
    `Ajuste para o mês não valer menos do que já foi cobrado, ou peça o cancelamento da nota antes.`
  );
}

/** A porta do CONSUMO de save no modelo mensal: fecha só no mês já
 *  enviado (decisão 099, 22/09/2026). */
export function mensagemConsumoMesJaEnviado(nomesDosMeses: string[]): string {
  const lista =
    nomesDosMeses.length <= 1
      ? nomesDosMeses.join("")
      : `${nomesDosMeses.slice(0, -1).join(", ")} e ${nomesDosMeses[nomesDosMeses.length - 1]}`;
  const texto = lista.charAt(0).toUpperCase() + lista.slice(1);
  return nomesDosMeses.length === 1
    ? `${texto} já foi enviado para faturamento e o valor da nota daquele mês está congelado: nenhuma linha dele passa a consumir saldo de save, muda o consumo ou deixa de consumir. Gerar save continua possível em qualquer mês até o envio para encerramento.`
    : `${texto} já foram enviados para faturamento e o valor das notas desses meses está congelado: nenhuma linha deles passa a consumir saldo de save, muda o consumo ou deixa de consumir. Gerar save continua possível em qualquer mês até o envio para encerramento.`;
}
