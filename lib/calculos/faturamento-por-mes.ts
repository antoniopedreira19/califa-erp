/**
 * O faturamento de cada mês de um job do modelo mensal — Fee e Always On
 * (decisão 078, entrega 3).
 *
 * O mês mora no GRUPO da versão aprovada (`versoes_orcamento_grupos.mes_id`)
 * e o item do job aponta para o grupo. Cada mês fecha pela MESMA conta da
 * planilha (`calcularTotaisVersao`, com os percentuais da versão): é o
 * valor que o envio daquele mês leva para o financeiro e o que a previsão
 * de recebimento daquele mês espera.
 *
 * Função pura: quem chama traz os itens (da cópia do job, com as erratas),
 * os grupos e os meses.
 *
 * A Mídia Off também fatura por mês (decisão 167), mas pela conta DELA —
 * honorários + veículos em A · Repasse (`fechamentoDosItens`) —, e o mês só
 * libera depois da última veiculação dele: quem chama passa `midia`.
 */

import {
  calcularTotaisVersao,
  type ItemParaTotais,
  type ParametrosInternacionais,
} from "./versao-totais";
import {
  fechamentoDosItens,
  mesEmVeiculacao,
  ultimaVeiculacaoDoMes,
  type ParametrosMidia,
} from "./midia-off";

export interface MesDoJob {
  id: string;
  /** Primeiro dia do mês, `yyyy-mm-dd`. */
  mes: string;
}

export interface GrupoComMes {
  id: string;
  mes_id: string | null;
}

/** Decisão 287: a conta e o % retido da linha digital vão junto — o mês da
 *  planilha de mídia fecha por eles. Quem lê as linhas de um job ou versão
 *  de mídia pede os dois no select (sem eles a linha digital fecha como
 *  80/20); nas outras planilhas não pesam. */
export type ItemComGrupo = ItemParaTotais & {
  grupo_id: string;
  conta_midia?: string | null;
  percentual_retido?: number | string | null;
};

export interface FaturamentoDoMes {
  mesId: string;
  mes: string;
  /** O que a California emite nota naquele mês. */
  faturamento: number;
  /** Quanto do `faturamento` é receita de save (linhas em save do mês). */
  save: number;
  qtdItens: number;
}

function centavos(valor: number): number {
  return Math.round(valor * 100) / 100;
}

/** Um valor por mês, na ordem dos meses. Item de grupo sem mês não entra
 *  em mês nenhum — num job mensal ele não deveria existir. */
export function faturamentoPorMes(
  meses: MesDoJob[],
  grupos: GrupoComMes[],
  itens: ItemComGrupo[],
  percentualHonorarios: number,
  percentualImposto: number,
  internacional: ParametrosInternacionais | null = null,
  /** Mídia Off (decisão 167): o mês fecha pela conta da mídia. */
  midia: ParametrosMidia | null = null,
): FaturamentoDoMes[] {
  const mesDoGrupo = new Map(grupos.map((g) => [g.id, g.mes_id]));
  return [...meses]
    .sort((a, b) => a.mes.localeCompare(b.mes))
    .map((m) => {
      const itensDoMes = itens.filter((it) => mesDoGrupo.get(it.grupo_id) === m.id);
      if (midia) {
        return {
          mesId: m.id,
          mes: m.mes,
          faturamento: centavos(
            fechamentoDosItens(
              itensDoMes.map((it) => ({
                ...it,
                conta_midia: it.conta_midia ?? null,
                percentual_retido: it.percentual_retido ?? null,
              })),
              midia,
            ).faturamentoPrevisto,
          ),
          // A Mídia Off não tem save (decisão 147).
          save: 0,
          qtdItens: itensDoMes.length,
        };
      }
      const totais = calcularTotaisVersao(
        itensDoMes,
        percentualHonorarios,
        percentualImposto,
        internacional,
      );
      return {
        mesId: m.id,
        mes: m.mes,
        faturamento: centavos(totais.faturamentoPrevisto),
        save: centavos(totais.save.receita),
        qtdItens: itensDoMes.length,
      };
    });
}

/**
 * A data de recebimento de um mês: o dia informado, no mês SEGUINTE ao de
 * referência (Tiago, 14/09/2026 — julho recebe em 20/08). Dia que o mês
 * não tem vira o último dia dele (31 em setembro → 30/09).
 */
export function dataDeRecebimentoDoMes(mes: string, dia: number): string {
  const [ano, mesNum] = mes.slice(0, 7).split("-").map(Number);
  const anoSeguinte = mesNum === 12 ? ano + 1 : ano;
  const mesSeguinte = mesNum === 12 ? 1 : mesNum + 1;
  const ultimoDia = new Date(Date.UTC(anoSeguinte, mesSeguinte, 0)).getUTCDate();
  const diaNoMes = Math.min(Math.max(1, Math.trunc(dia)), ultimoDia);
  return `${anoSeguinte}-${String(mesSeguinte).padStart(2, "0")}-${String(diaNoMes).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// A situação de cada mês na barra de faturamento do job (entrega 3)

/** A enviar → na fila do financeiro → faturado parcial → faturado. Não
 *  existe "devolvido": o envio é definitivo (Tiago, 14/09/2026).
 *
 *  `sem_faturamento`: mês cuja planilha não fatura nada (só custo pago
 *  direto pelo cliente). Não tem o que enviar, e por isso não segura o
 *  encerramento nem a liquidação do job.
 *
 *  `em_veiculacao`: só Mídia Off (decisão 167) — o mês ainda não passou da
 *  última veiculação dele, e o envio não libera. */
export type SituacaoDoMes =
  | "em_veiculacao"
  | "a_enviar"
  | "na_fila"
  | "faturado_parcial"
  | "faturado"
  | "sem_faturamento";

export interface ParcelaDoEnvio {
  id: string;
  ordem: number;
  valor: number;
  data_vencimento: string;
  /** A nota do envio a que o vencimento pertence (decisão 123). */
  nota_id: string;
}

/** Uma nota fiscal do envio (decisão 123): o valor é a soma das parcelas. */
export interface NotaDoEnvio {
  id: string;
  ordem: number;
  /** Nulo quando o GP marcou o tomador no exterior (decisão 184). */
  cnpj: string | null;
  tomador_exterior: boolean;
  cnae_sugerido: string | null;
  descritivo: string | null;
}

/** Um arquivo da PO anexado no envio (decisão 123). */
export interface AnexoDoEnvio {
  id: string;
  nome_arquivo: string;
  path: string;
  mime_type: string;
  tamanho_bytes: number;
}

export interface EnvioDoJobComParcelas {
  id: string;
  /** Nulo no envio único dos jobs que não são mensais. */
  mes: string | null;
  valor_faturado: number;
  valor_save: number | null;
  data_faturamento: string;
  numero_po: string | null;
  descricao_nf: string | null;
  portal_url: string | null;
  enviado_em: string;
  parcelas: ParcelaDoEnvio[];
  notas: NotaDoEnvio[];
  anexos: AnexoDoEnvio[];
}

/** Item de nota EMITIDA que cobre uma parcela de envio. */
export interface ItemDeNotaDaParcela {
  envio_parcela_id: string;
  valor: number | string;
  faturamento: { numero_nf: string | null; data_emissao: string | null } | null;
}

export interface NotaDoMes {
  numero: string | null;
  dataEmissao: string | null;
  valor: number;
}

/** Decisão 256: uma nota do Novo faturamento do job (o financeiro faturou
 *  sem o envio da produção). `mes` é o mês que ela fatura no mensal. */
export interface NotaDoFinanceiro {
  numero: string;
  dataEmissao: string;
  valor: number;
  mes: string | null;
}

export interface MesDeFaturamento extends FaturamentoDoMes {
  /** Decisão 256: o financeiro faturou o mês pelo Novo faturamento, sem o
   *  envio da produção — o envio do mês está fechado. */
  peloFinanceiro: boolean;
  envio: EnvioDoJobComParcelas | null;
  /** Quanto das parcelas do envio já saiu em nota emitida. */
  faturado: number;
  notas: NotaDoMes[];
  situacao: SituacaoDoMes;
  /** Só Mídia Off (decisão 167): a última veiculação do mês — o envio
   *  libera no dia seguinte. `null` fora da mídia. */
  ultimaVeiculacao: string | null;
}

export function situacaoDoMes(
  envio: EnvioDoJobComParcelas | null,
  faturado: number,
  /** Decisão 229: a variação cambial do câmbio fechado; o envio fecha pelo
   *  convertido. Zero fora do internacional. */
  variacaoCambial = 0,
): SituacaoDoMes {
  if (!envio) return "a_enviar";
  if (faturado <= 0.004) return "na_fila";
  return faturado >= envio.valor_faturado + variacaoCambial - 0.01 ? "faturado" : "faturado_parcial";
}

/** Um mês por linha: o valor pela planilha, o envio dele (se houve), as
 *  notas emitidas sobre as parcelas e a situação. */
export function montarFaturamentoMensal({
  meses,
  grupos,
  itens,
  percentualHonorarios,
  percentualImposto,
  envios,
  itensDeNota,
  midia = null,
  notasDoFinanceiro = [],
}: {
  meses: MesDoJob[];
  grupos: GrupoComMes[];
  itens: ItemComGrupo[];
  percentualHonorarios: number;
  percentualImposto: number;
  envios: EnvioDoJobComParcelas[];
  itensDeNota: ItemDeNotaDaParcela[];
  /** Decisão 256: as notas do Novo faturamento do job, cada uma com o mês. */
  notasDoFinanceiro?: NotaDoFinanceiro[];
  /** Mídia Off (decisão 167): a conta da mídia, o dia de hoje e as datas
   *  de veiculação das linhas (as mesmas `itens`, pelo id). */
  midia?: {
    params: ParametrosMidia;
    hoje: string;
    datas: ReadonlyArray<{
      id: string;
      insercoes_por_dia: Record<string, number | string> | null;
      data_fim: string | null;
    }>;
  } | null;
}): MesDeFaturamento[] {
  const envioPorMes = new Map(
    envios.filter((e) => e.mes !== null).map((e) => [e.mes as string, e]),
  );
  const mesDoGrupo = new Map(grupos.map((g) => [g.id, g.mes_id]));
  const datasPorId = new Map((midia?.datas ?? []).map((d) => [d.id, d]));

  return faturamentoPorMes(
    meses,
    grupos,
    itens,
    percentualHonorarios,
    percentualImposto,
    null,
    midia?.params ?? null,
  ).map((m) => {
    const envio = envioPorMes.get(m.mes) ?? null;
    const { faturado, notas } = notasDoEnvio(envio, itensDeNota);
    const ultimaVeiculacao = midia
      ? ultimaVeiculacaoDoMes(
          m.mes,
          itens
            .filter((it) => mesDoGrupo.get(it.grupo_id) === m.mesId)
            .map((it) => datasPorId.get((it as { id?: string }).id ?? ""))
            .filter((d): d is NonNullable<typeof d> => d !== undefined),
        )
      : null;
    // Decisão 256: o mês que o financeiro faturou pelo Novo faturamento,
    // sem envio: o envio do mês fecha, mesmo abaixo do previsto.
    const doFinanceiro = envio ? [] : notasDoFinanceiro.filter((n) => n.mes === m.mes);
    if (doFinanceiro.length > 0) {
      const total = centavos(doFinanceiro.reduce((t, n) => t + n.valor, 0));
      return {
        ...m,
        envio,
        faturado: total,
        notas: doFinanceiro.map((n) => ({ numero: n.numero, dataEmissao: n.dataEmissao, valor: n.valor })),
        situacao: total >= m.faturamento - 0.05 ? "faturado" : "faturado_parcial",
        ultimaVeiculacao,
        peloFinanceiro: true,
      };
    }
    const situacao: SituacaoDoMes =
      !envio && m.faturamento <= 0
        ? "sem_faturamento"
        : !envio && midia && mesEmVeiculacao(m.mes, ultimaVeiculacao, midia.hoje)
          ? "em_veiculacao"
          : situacaoDoMes(envio, faturado);
    return { ...m, envio, faturado, notas, situacao, ultimaVeiculacao, peloFinanceiro: false };
  });
}

/**
 * Quanto do envio já saiu em nota EMITIDA, e quais notas — uma por número e
 * data de emissão, somando os itens que cobrem parcelas do mesmo envio.
 * Serve ao envio de cada mês e ao envio único do job normal, que desde a
 * decisão 087 (16/09/2026) ganhou o mesmo "Ver envio" do mensal.
 */
export function notasDoEnvio(
  envio: EnvioDoJobComParcelas | null,
  itensDeNota: ItemDeNotaDaParcela[],
): { faturado: number; notas: NotaDoMes[] } {
  if (!envio) return { faturado: 0, notas: [] };
  const parcelas = new Set(envio.parcelas.map((par) => par.id));
  let faturado = 0;
  const notas = new Map<string, NotaDoMes>();
  for (const it of itensDeNota) {
    if (!parcelas.has(it.envio_parcela_id)) continue;
    const valor = Number(it.valor ?? 0);
    faturado += valor;
    const chave = `${it.faturamento?.numero_nf ?? "—"}|${it.faturamento?.data_emissao ?? ""}`;
    const nota = notas.get(chave) ?? {
      numero: it.faturamento?.numero_nf ?? null,
      dataEmissao: it.faturamento?.data_emissao ?? null,
      valor: 0,
    };
    nota.valor = centavos(nota.valor + valor);
    notas.set(chave, nota);
  }
  return {
    faturado: centavos(faturado),
    notas: [...notas.values()].sort((a, b) =>
      (a.dataEmissao ?? "").localeCompare(b.dataEmissao ?? ""),
    ),
  };
}

/** O faturamento do job que não é mensal: um envio só (decisão 087). */
export interface FaturamentoDoEnvioUnico {
  envio: EnvioDoJobComParcelas | null;
  faturado: number;
  notas: NotaDoMes[];
  situacao: SituacaoDoMes;
  /** Decisão 229: a variação cambial do câmbio fechado (+ ganho, − perda).
   *  O envio fecha por `envio.valor_faturado + variacaoCambial`. Zero fora
   *  do internacional. */
  variacaoCambial: number;
  /** Decisão 256: o job que o financeiro faturou pelo Novo faturamento,
   *  sem envio — o envio está fechado, mesmo abaixo do previsto. Nulo com
   *  envio e sem nota do financeiro. */
  peloFinanceiro: { notas: NotaDoMes[]; total: number; coberto: boolean } | null;
}

export function montarFaturamentoDoEnvioUnico({
  envio,
  itensDeNota,
  semFaturamento,
  variacaoCambial,
  notasDoFinanceiro = [],
  faturamentoPrevisto = 0,
}: {
  envio: EnvioDoJobComParcelas | null;
  itensDeNota: ItemDeNotaDaParcela[];
  /** Decisão 256: as notas do Novo faturamento do job, e o previsto dele. */
  notasDoFinanceiro?: NotaDoFinanceiro[];
  faturamentoPrevisto?: number;
  /** Nada a faturar: faturamento previsto zero, como o job pago só por
   *  save (decisão 028 §11). */
  semFaturamento: boolean;
  variacaoCambial: number;
}): FaturamentoDoEnvioUnico {
  // Decisão 256: sem envio, o Novo faturamento fecha o envio do job.
  const doFinanceiro = envio ? [] : notasDoFinanceiro.filter((n) => n.mes === null);
  if (doFinanceiro.length > 0) {
    const total = centavos(doFinanceiro.reduce((t, n) => t + n.valor, 0));
    const notas = doFinanceiro.map((n) => ({ numero: n.numero, dataEmissao: n.dataEmissao, valor: n.valor }));
    const coberto = total >= faturamentoPrevisto - 0.05;
    return {
      envio,
      faturado: total,
      notas,
      situacao: coberto ? "faturado" : "faturado_parcial",
      variacaoCambial,
      peloFinanceiro: { notas, total, coberto },
    };
  }
  const { faturado, notas } = notasDoEnvio(envio, itensDeNota);
  const situacao: SituacaoDoMes =
    !envio && semFaturamento ? "sem_faturamento" : situacaoDoMes(envio, faturado, variacaoCambial);
  return { envio, faturado, notas, situacao, variacaoCambial, peloFinanceiro: null };
}
