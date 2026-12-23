/**
 * Cálculo de verbas rescisórias. Centralizado aqui pra que a action de
 * criação (ao inativar) e a action de recálculo (na tela) partam da
 * mesma fonte. Snapshot gerado é persistido na tabela `rescisoes`.
 *
 * Fontes:
 * - Salário vigente → `colaboradores_salarios` (data_fim null OU >= dem)
 * - Avos de férias → RPC `fn_calcular_meses_rescisao` (soma períodos
 *   aquisitivos + mês em curso pela regra do dia 15)
 * - Avos de 13º → regra do dia 15 em TS (mês admissão só conta se
 *   admitiu ≤15; mês demissão só conta se demitiu ≥15). Doc
 *   `docs/modulos/rh/60-decimo-terceiro.md` §5.1.
 *
 * Causa + aviso prévio (migration 20261221900001):
 * - A causa (SJ2/SJ3/PD/AM/JC/FC/MO) determina quais verbas entram.
 * - Aviso indenizado projeta `data_rescisao + dias_aviso` e recalcula
 *   os avos de férias com essa data projetada. O delta vai pra
 *   `avos_ferias_aviso` / `valor_ferias_sobre_aviso` (verba 71 TRCT).
 *
 * Aviso prévio reavido (migration 20261223970002):
 * - Em pedido de demissão (`regras.avisoReavido`) + aviso trabalhado
 *   parcialmente, o colaborador deve ao empregador os dias faltantes
 *   do aviso legal. Fórmula: (dias_devidos − dias_cumpridos) × (sal/30).
 *   Entra como desconto em `total_descontos` (TRCT rubrica 49).
 *
 * Deduções (INSS/IRRF/adiantamento 13º): tabela padrão Receita (ver
 * `tabelas-fiscais.ts`). INSS saldo e INSS 13º são lançados separados
 * porque a base de incidência é diferente (TRCT 112.1 e 112.2). Aviso
 * indenizado e multa FGTS ficam isentos (Lei 7.713/88 art. 6º).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  CausaAfastamento,
  TipoAvisoPrevio,
  TipoContratacao,
} from "@/lib/types";
import { regrasPorCausa } from "@/lib/types";
import { calcularInss, calcularIrrf } from "./tabelas-fiscais";

export type RescisaoSnapshot = {
  salario_vigente: number;
  saldo_salario_dias: number;
  saldo_salario_valor: number;
  avos_ferias: number;
  valor_ferias: number;
  valor_um_terco_ferias: number;
  avos_decimo: number;
  valor_decimo_terceiro: number;
  valor_aviso_indenizado: number;
  avos_ferias_aviso: number;
  valor_ferias_sobre_aviso: number;
  dias_aviso_cumpridos: number | null;
  valor_aviso_reavido: number;
  desconto_adiantamento_13: number;
  desconto_inss: number;
  desconto_inss_decimo: number;
  desconto_irrf: number;
  total_descontos: number;
  total_bruto: number;
};

export type EntradasCausa = {
  causa: CausaAfastamento | null;
  tipoAviso: TipoAvisoPrevio | null;
  diasAviso: number | null;
  /** Dias do aviso prévio efetivamente cumpridos pelo colaborador em PD
   *  com aviso `trabalhado`. Quando < `diasAviso`, gera aviso reavido. */
  diasCumpridos?: number | null;
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function calcularAvos13Rescisao(
  dataAdmissao: string,
  dataDemissao: string,
): number {
  const adm = new Date(dataAdmissao + "T00:00:00");
  const dem = new Date(dataDemissao + "T00:00:00");
  const anoDemissao = dem.getFullYear();

  let mesInicio: number;
  if (adm.getFullYear() < anoDemissao) {
    mesInicio = 1;
  } else if (adm.getFullYear() === anoDemissao) {
    const mesAdm = adm.getMonth() + 1;
    mesInicio = adm.getDate() <= 15 ? mesAdm : mesAdm + 1;
  } else {
    return 0;
  }

  const mesDem = dem.getMonth() + 1;
  const mesFim = dem.getDate() >= 15 ? mesDem : mesDem - 1;

  return Math.max(0, mesFim - mesInicio + 1);
}

/**
 * Dias de férias gozadas que caem entre o primeiro dia do mês da
 * rescisão e o dia da rescisão. Serve pra abater do saldo de salário:
 * o colaborador já recebeu esses dias no lançamento de férias, não
 * pode cobrar de novo via saldo. Espelha a lógica de
 * `fn_dias_ferias_na_competencia` — proporcional pra `abono_combinado`
 * e integral pra `usufruto` — mas com teto em `dataDemissao`, não no
 * último dia do mês. Só considera lançamentos `aprovado`/`concluido`.
 */
export async function calcularDiasFeriasNoSaldo(
  supabase: SupabaseClient,
  colaboradorId: string,
  dataDemissao: string,
): Promise<number> {
  const dem = new Date(dataDemissao + "T00:00:00");
  const primeiroDoMes = new Date(dem.getFullYear(), dem.getMonth(), 1);
  const primeiroISO = `${primeiroDoMes.getFullYear()}-${String(primeiroDoMes.getMonth() + 1).padStart(2, "0")}-01`;

  const { data: lancs } = await supabase
    .from("colaboradores_ferias_lancamentos")
    .select("tipo, dias, dias_abono, data_inicio, data_fim")
    .eq("colaborador_id", colaboradorId)
    .in("status", ["aprovado", "concluido"])
    .in("tipo", ["usufruto", "abono_combinado"])
    .lte("data_inicio", dataDemissao)
    .gte("data_fim", primeiroISO);

  if (!lancs || lancs.length === 0) return 0;

  const umDia = 24 * 60 * 60 * 1000;
  let total = 0;
  for (const l of lancs) {
    const ini = new Date((l.data_inicio as string) + "T00:00:00");
    const fim = new Date((l.data_fim as string) + "T00:00:00");

    const intIni = ini > primeiroDoMes ? ini : primeiroDoMes;
    const intFim = fim < dem ? fim : dem;
    if (intIni > intFim) continue;

    const diasNoIntervalo =
      Math.round((intFim.getTime() - intIni.getTime()) / umDia) + 1;
    const periodoTotal =
      Math.round((fim.getTime() - ini.getTime()) / umDia) + 1;
    if (periodoTotal <= 0) continue;

    const diasFolgaTotal =
      l.tipo === "abono_combinado"
        ? Number(l.dias ?? 0) - Number(l.dias_abono ?? 0)
        : Number(l.dias ?? 0);

    total += Math.round((diasNoIntervalo * diasFolgaTotal) / periodoTotal);
  }

  return total;
}

function addDias(isoDate: string, dias: number): string {
  const d = new Date(isoDate + "T00:00:00");
  d.setDate(d.getDate() + dias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Monta o snapshot do cálculo da rescisão. Retorna null se faltar
 * salário vigente (colaborador sem registro em colaboradores_salarios).
 *
 * `entradas` é opcional pra compatibilidade com rescisões antigas sem
 * causa/aviso preenchidos. Nesse caso cai no modo "legado" (as 4 verbas
 * originais, sem aviso, sem deduções automáticas).
 */
export async function calcularSnapshotRescisao(
  supabase: SupabaseClient,
  colaboradorId: string,
  dataAdmissao: string,
  dataDemissao: string,
  tipoContratacao: TipoContratacao,
  entradas?: EntradasCausa,
): Promise<RescisaoSnapshot | null> {
  const { data: salarios } = await supabase
    .from("colaboradores_salarios")
    .select("valor")
    .eq("colaborador_id", colaboradorId)
    .lte("data_inicio", dataDemissao)
    .or(`data_fim.is.null,data_fim.gte.${dataDemissao}`)
    .order("data_inicio", { ascending: false })
    .limit(1);

  if (!salarios || salarios.length === 0) return null;
  const salario = Number(salarios[0].valor);

  const regras = entradas?.causa ? regrasPorCausa(entradas.causa) : null;
  const avisoIndenizado =
    entradas?.tipoAviso === "indenizado" &&
    !!regras?.aviso &&
    (entradas?.diasAviso ?? 0) > 0;
  const diasAviso = avisoIndenizado ? Number(entradas?.diasAviso ?? 0) : 0;

  // Aviso reavido: colaborador em PD com aviso trabalhado parcialmente
  // deve ao empregador os dias faltantes do aviso legal. Em `dispensado`
  // o empregador abriu mão (sem desconto). `indenizado` não se aplica
  // (empresa não indeniza colaborador que pediu demissão).
  const avisoReavidoAtivo =
    !!regras?.avisoReavido &&
    entradas?.tipoAviso === "trabalhado" &&
    (entradas?.diasAviso ?? 0) > 0;
  const diasAvisoDevidos = avisoReavidoAtivo
    ? Number(entradas?.diasAviso ?? 0)
    : 0;
  const diasAvisoCumpridosEntrada = Math.max(
    0,
    Number(entradas?.diasCumpridos ?? 0),
  );
  const diasAvisoCumpridosSnap = avisoReavidoAtivo
    ? Math.min(diasAvisoDevidos, diasAvisoCumpridosEntrada)
    : null;
  const diasAvisoReavidos = avisoReavidoAtivo
    ? Math.max(0, diasAvisoDevidos - (diasAvisoCumpridosSnap ?? 0))
    : 0;

  // Avos originais (sem projeção).
  const { data: avosOriginalData } = await supabase.rpc(
    "fn_calcular_meses_rescisao",
    {
      p_colaborador_id: colaboradorId,
      p_data_demissao: dataDemissao,
    },
  );
  const avosFeriasOriginal = Number(avosOriginalData ?? 0);

  // Avos com projeção do aviso indenizado (data_rescisao + dias_aviso).
  // O delta é o que entra como "férias sobre aviso" (TRCT verba 71).
  let avosFeriasTotal = avosFeriasOriginal;
  if (avisoIndenizado) {
    const dataProjetada = addDias(dataDemissao, diasAviso);
    const { data: avosProjData } = await supabase.rpc(
      "fn_calcular_meses_rescisao",
      {
        p_colaborador_id: colaboradorId,
        p_data_demissao: dataProjetada,
      },
    );
    avosFeriasTotal = Number(avosProjData ?? avosFeriasOriginal);
  }
  const avosFeriasAviso = Math.max(0, avosFeriasTotal - avosFeriasOriginal);

  const dem = new Date(dataDemissao + "T00:00:00");
  const diasFeriasNoMes = await calcularDiasFeriasNoSaldo(
    supabase,
    colaboradorId,
    dataDemissao,
  );
  // Saldo de salário desconta dias de férias já gozadas no mês. Larissa
  // demitida em 27/11 com férias 09/10–07/11 = 7 dias de nov em férias
  // → saldo = 27 - 7 = 20 dias efetivamente trabalhados.
  // Cap em 30: CLT art. 64 usa base 30 avos, então mês cheio (mesmo 31 dias)
  // paga salário integral, não 31/30.
  const saldoDias = Math.max(0, Math.min(30, dem.getDate()) - diasFeriasNoMes);
  const avosDecimo = regras && !regras.decimoProp
    ? 0
    : calcularAvos13Rescisao(dataAdmissao, dataDemissao);

  const feriasOn = regras ? regras.feriasProp : true;
  const ehEstagio = tipoContratacao === "estagio";

  const saldoValor = round2((salario / 30) * saldoDias);
  const valorFerias = feriasOn ? round2((salario / 12) * avosFeriasOriginal) : 0;
  const valorFeriasAviso = feriasOn ? round2((salario / 12) * avosFeriasAviso) : 0;
  // Estagiário não tem direito a 1/3 constitucional de férias — a Lei
  // do Estágio (11.788/2008) prevê recesso remunerado proporcional,
  // sem o adicional de 1/3. Nos demais, 1/3 incide sobre o total de
  // férias (originais + projetadas pelo aviso).
  const valorUmTerco = ehEstagio
    ? 0
    : round2((valorFerias + valorFeriasAviso) / 3);
  const valorDecimo = round2((salario / 12) * avosDecimo);
  const valorAvisoIndenizado = avisoIndenizado
    ? round2(((salario * (regras?.fatorAviso ?? 1)) / 30) * diasAviso)
    : 0;
  const valorAvisoReavido = avisoReavidoAtivo
    ? round2((salario / 30) * diasAvisoReavidos)
    : 0;

  const totalBruto = round2(
    saldoValor +
      valorFerias +
      valorUmTerco +
      valorDecimo +
      valorAvisoIndenizado +
      valorFeriasAviso,
  );

  // DEDUÇÕES automáticas (só quando a causa está preenchida; sem causa
  // continua tudo zero e vale o ajuste manual).
  let descontoInss = 0;
  let descontoInssDecimo = 0;
  let descontoIrrf = 0;
  let descontoAdiantamento13 = 0;
  if (regras) {
    // Adiantamento = 50% do 13º proporcional (regra típica da 1ª
    // parcela paga em novembro). Só faz sentido se o colaborador foi
    // admitido antes de novembro do ano da rescisão. Default pragmático
    // que o Financeiro ajusta na tela se divergir.
    const adm = new Date(dataAdmissao + "T00:00:00");
    const recebeu1aParcela =
      adm.getFullYear() < dem.getFullYear() ||
      (adm.getFullYear() === dem.getFullYear() && adm.getMonth() <= 9); // out=9
    descontoAdiantamento13 = recebeu1aParcela ? round2(valorDecimo * 0.5) : 0;

    // INSS saldo: base = saldo salário (não incide sobre aviso
    // indenizado nem férias indenizadas conforme interpretação padrão
    // da Receita; férias proporcionais tributadas por cautela — delta
    // residual cai no ajuste manual se o contador divergir).
    descontoInss = calcularInss(saldoValor);

    // INSS 13º: base = valor do 13º proporcional. Tributação separada
    // conforme Lei 8.620/93 art. 7º.
    descontoInssDecimo = calcularInss(valorDecimo);

    // IRRF: base = saldo + férias prop + 1/3 sobre férias prop − INSS.
    // Aviso indenizado isento (Lei 7.713/88 art. 6º IV). Férias
    // indenizadas sobre aviso + 1/3 sobre aviso: isentas (natureza
    // indenizatória, Súmula 125 TST). 13º tributado em separado, não
    // soma aqui (fica como ajuste do contador se o TRCT trouxer IRRF
    // do 13º — é edge case).
    const umTercoFeriasProp = valorFerias > 0 ? round2(valorFerias / 3) : 0;
    const baseIrrf = Math.max(
      0,
      saldoValor + valorFerias + umTercoFeriasProp - descontoInss,
    );
    descontoIrrf = calcularIrrf(baseIrrf);
  }
  const totalDescontos = round2(
    descontoAdiantamento13 +
      descontoInss +
      descontoInssDecimo +
      descontoIrrf +
      valorAvisoReavido,
  );

  return {
    salario_vigente: salario,
    saldo_salario_dias: saldoDias,
    saldo_salario_valor: saldoValor,
    avos_ferias: avosFeriasOriginal,
    valor_ferias: valorFerias,
    valor_um_terco_ferias: valorUmTerco,
    avos_decimo: avosDecimo,
    valor_decimo_terceiro: valorDecimo,
    valor_aviso_indenizado: valorAvisoIndenizado,
    avos_ferias_aviso: avosFeriasAviso,
    valor_ferias_sobre_aviso: valorFeriasAviso,
    dias_aviso_cumpridos: diasAvisoCumpridosSnap,
    valor_aviso_reavido: valorAvisoReavido,
    desconto_adiantamento_13: descontoAdiantamento13,
    desconto_inss: descontoInss,
    desconto_inss_decimo: descontoInssDecimo,
    desconto_irrf: descontoIrrf,
    total_descontos: totalDescontos,
    total_bruto: totalBruto,
  };
}

/**
 * Líquido = bruto − descontos automáticos − ajuste manual.
 *
 * `ajusteValor` continua bidirecional? Não: pela modelagem do campo
 * (positivo = desconto), mantém só subtração. Quando o contador emite
 * TRCT com delta positivo (líquido maior que o calculado) o ajuste vai
 * com sinal negativo pelo motivo. Edge case raro.
 */
export function calcularTotalLiquido(
  totalBruto: number,
  totalDescontos: number,
  ajusteValor: number,
): number {
  return round2(totalBruto - (totalDescontos || 0) - (ajusteValor || 0));
}
