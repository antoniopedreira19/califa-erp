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
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { TipoContratacao } from "@/lib/types";

export type RescisaoSnapshot = {
  salario_vigente: number;
  saldo_salario_dias: number;
  saldo_salario_valor: number;
  avos_ferias: number;
  valor_ferias: number;
  valor_um_terco_ferias: number;
  avos_decimo: number;
  valor_decimo_terceiro: number;
  total_bruto: number;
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

/**
 * Monta o snapshot do cálculo da rescisão. Retorna null se faltar
 * salário vigente (colaborador sem registro em colaboradores_salarios).
 */
export async function calcularSnapshotRescisao(
  supabase: SupabaseClient,
  colaboradorId: string,
  dataAdmissao: string,
  dataDemissao: string,
  tipoContratacao: TipoContratacao,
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

  const { data: avosFeriasData } = await supabase.rpc(
    "fn_calcular_meses_rescisao",
    {
      p_colaborador_id: colaboradorId,
      p_data_demissao: dataDemissao,
    },
  );
  const avosFerias = Number(avosFeriasData ?? 0);

  const dem = new Date(dataDemissao + "T00:00:00");
  const diasFeriasNoMes = await calcularDiasFeriasNoSaldo(
    supabase,
    colaboradorId,
    dataDemissao,
  );
  // Saldo de salário desconta dias de férias já gozadas no mês. Larissa
  // demitida em 27/11 com férias 09/10–07/11 = 7 dias de nov em férias
  // → saldo = 27 - 7 = 20 dias efetivamente trabalhados.
  const saldoDias = Math.max(0, dem.getDate() - diasFeriasNoMes);
  const avosDecimo = calcularAvos13Rescisao(dataAdmissao, dataDemissao);

  const saldoValor = round2((salario / 30) * saldoDias);
  const valorFerias = round2((salario / 12) * avosFerias);
  // Estagiário não tem direito a 1/3 constitucional de férias — a Lei
  // do Estágio (11.788/2008) prevê recesso remunerado proporcional,
  // sem o adicional de 1/3.
  const valorUmTerco =
    tipoContratacao === "estagio" ? 0 : round2(valorFerias / 3);
  const valorDecimo = round2((salario / 12) * avosDecimo);
  const totalBruto = round2(saldoValor + valorFerias + valorUmTerco + valorDecimo);

  return {
    salario_vigente: salario,
    saldo_salario_dias: saldoDias,
    saldo_salario_valor: saldoValor,
    avos_ferias: avosFerias,
    valor_ferias: valorFerias,
    valor_um_terco_ferias: valorUmTerco,
    avos_decimo: avosDecimo,
    valor_decimo_terceiro: valorDecimo,
    total_bruto: totalBruto,
  };
}

export function calcularTotalLiquido(
  totalBruto: number,
  ajusteValor: number,
): number {
  return round2(totalBruto - (ajusteValor || 0));
}
