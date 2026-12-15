/**
 * O imposto previsto da abertura destrinchado por tributo (decisão 318,
 * 15/12/2026).
 *
 * Cada parcela de recebimento é uma nota prevista. O imposto dela se reparte
 * pela composição dos 19,53% das abas de faturamento da Planilha Fin:
 *
 *   ISS 5 · PIS 0,65 · COFINS 3 · CSLL (32% × 9%) 2,88 ·
 *   IRPJ = IR (32% × 15%) 4,8 + Ad. IR (32% × 10%) 3,2  →  19,53
 *
 * Alíquota fora dos 19,53 (exceção do administrador, decisão 206): PIS,
 * COFINS, IRPJ e CSLL ficam nos 14,53 e a diferença sai do ISS (17,03 → ISS
 * 2,5). Abaixo de 14,53, tudo encolhe na proporção.
 *
 * No internacional, as int. taxes entram como duas linhas próprias, IR (int.
 * taxes) e IOF, na proporção 17,64 : 0,37, com a data escolhida à mão.
 *
 * Os vencimentos saem do mês de faturamento da nota, pelas mesmas regras da
 * Apuração (`lib/fiscal/apuracao.ts`):
 *   ISS ........ dia de Salvador no mês seguinte (a previsão não tem CNPJ:
 *                o título do Faturar é que tem, e ele substitui a previsão);
 *   PIS/COFINS . dia `pis_cofins_dia` do mês seguinte, antecipando;
 *   IRPJ/CSLL .. 3 cotas, no último dia útil de cada mês do trimestre seguinte.
 * Sem mês (a nota 2 em diante nasce sem, Tiago, 15/12/2026), as datas ficam
 * vazias até o financeiro escolher. É só previsão: o Faturar prevalece.
 *
 * Funções puras: a tela recalcula a cada mudança, e a action não depende
 * disto (ela confere só a soma).
 */
import {
  ajustarVencimento,
  proximoMes,
  r2,
  ultimoDiaDoMes,
  vencimentoNoMesSeguinte,
  type FeriadoDoVencimento,
  type RegraDoVencimento,
} from "@/lib/fiscal/datas";

export const TRIBUTOS_DA_PREVISAO = ["ISS", "PIS", "COFINS", "IRPJ", "CSLL", "IR_INT", "IOF"] as const;
export type TributoDaPrevisao = (typeof TRIBUTOS_DA_PREVISAO)[number];

export const ROTULO_DO_TRIBUTO: Record<TributoDaPrevisao, string> = {
  ISS: "ISS",
  PIS: "PIS",
  COFINS: "COFINS",
  IRPJ: "IRPJ",
  CSLL: "CSLL",
  IR_INT: "IR (int. taxes)",
  IOF: "IOF",
};

/** A composição da alíquota de 19,53% (abas de faturamento da Planilha Fin). */
export const COMPOSICAO_19_53 = { ISS: 5, PIS: 0.65, COFINS: 3, IRPJ: 8, CSLL: 2.88 } as const;
type TributoBR = keyof typeof COMPOSICAO_19_53;
const ORDEM_BR: TributoBR[] = ["ISS", "PIS", "COFINS", "IRPJ", "CSLL"];
const FEDERAIS = 14.53;

/** As int. taxes: IR 17,64% + IOF 0,37% (decisão 072). */
const INT_TAXES = { IR_INT: 17.64, IOF: 0.37 } as const;

/** Quanto de cada tributo, em %, numa alíquota brasileira. */
export function composicaoDaAliquota(aliquota: number): Record<TributoBR, number> {
  if (!(aliquota > 0) || Math.abs(aliquota - 19.53) < 0.0001) return { ...COMPOSICAO_19_53 };
  if (aliquota >= FEDERAIS) {
    return { ...COMPOSICAO_19_53, ISS: aliquota - FEDERAIS };
  }
  const k = aliquota / 19.53;
  return {
    ISS: COMPOSICAO_19_53.ISS * k,
    PIS: COMPOSICAO_19_53.PIS * k,
    COFINS: COMPOSICAO_19_53.COFINS * k,
    IRPJ: COMPOSICAO_19_53.IRPJ * k,
    CSLL: COMPOSICAO_19_53.CSLL * k,
  };
}

/** O que os vencimentos precisam do cadastro fiscal (montado na página). */
export interface CalendarioFiscal {
  /** O dia do ISS: sempre o de Salvador (decisão 318) — a previsão não tem CNPJ. */
  iss: { dia: number; regra: RegraDoVencimento; municipio: string };
  pisCofins: { dia: number; municipio: string };
  feriados: FeriadoDoVencimento[];
}

export interface NotaPrevista {
  /** 1 = a primeira parcela de recebimento. */
  nota: number;
  /** "R01", "Out"… — o rótulo da parcela na tela. */
  origem: string;
  valor: number;
  /** O mês de faturamento, "YYYY-MM-01", ou nulo enquanto não escolhido. */
  mes: string | null;
}

export interface LinhaDeImposto {
  /** Chave estável: a mesma nota, tributo e cota dão a mesma chave. */
  chave: string;
  nota: number;
  origem: string;
  mes: string | null;
  tributo: TributoDaPrevisao;
  cota: number | null;
  valor: number;
  /** Vazia sem mês, e sempre vazia nas int. taxes (data à mão). */
  data: string;
  /** "dia 5 do mês seguinte · Salvador", para a tela explicar. */
  regra: string;
  /** Por que a data mudou ("05/02/2027 é sábado · prorroga"), ou nulo. */
  motivo: string | null;
}

/** Parte um valor em 3 cotas; o centavo que sobra vai para a última. */
export function emTresCotas(total: number): [number, number, number] {
  const parte = r2(total / 3);
  return [parte, parte, r2(total - parte * 2)];
}

/** Os 3 meses do trimestre seguinte ao do mês ("2027-01" → abr, mai, jun). */
export function mesesDasCotas(competencia: string): [string, string, string] {
  const [y, m] = competencia.split("-").map(Number);
  let atual = `${y}-${String(Math.ceil(m / 3) * 3).padStart(2, "0")}`;
  const out: string[] = [];
  for (let i = 0; i < 3; i++) {
    atual = proximoMes(atual);
    out.push(atual);
  }
  return out as [string, string, string];
}

export const trimestreDoMes = (competencia: string) =>
  `${Math.ceil(Number(competencia.slice(5, 7)) / 3)}º tri/${competencia.slice(0, 4)}`;

/** Os vencimentos de uma nota faturada no mês `competencia` ("YYYY-MM"). */
export function vencimentosDaNota(competencia: string, cal: CalendarioFiscal) {
  const iss = vencimentoNoMesSeguinte(competencia, cal.iss.dia, cal.iss.regra, cal.feriados, cal.iss.municipio);
  const pisCofins = vencimentoNoMesSeguinte(competencia, cal.pisCofins.dia, "antecipa", cal.feriados, cal.pisCofins.municipio);
  const cotas = mesesDasCotas(competencia).map((m) =>
    ajustarVencimento(ultimoDiaDoMes(m), "ultimo_util", cal.feriados, cal.pisCofins.municipio),
  );
  return { iss, pisCofins, cotas };
}

/** Reparte `total` pelos pesos; o centavo que sobra vai para o último. */
function repartir(total: number, pesos: number[]): number[] {
  const soma = pesos.reduce((s, p) => s + p, 0);
  const out = pesos.map((p) => (soma > 0 ? r2((total * p) / soma) : 0));
  if (out.length) out[out.length - 1] = r2(total - out.slice(0, -1).reduce((s, v) => s + v, 0));
  return out;
}

/**
 * O cronograma sugerido: para cada nota, o imposto dela por tributo, com os
 * vencimentos do mês de faturamento. `impostoBR` e `intTaxes` são os totais
 * do job (a soma das linhas fecha com os dois, no centavo).
 */
export function destrincharImpostos(args: {
  notas: NotaPrevista[];
  impostoBR: number;
  intTaxes: number;
  aliquotaBR: number;
  calendario: CalendarioFiscal;
}): LinhaDeImposto[] {
  const { notas, calendario } = args;
  const impostoBR = r2(Math.max(args.impostoBR, 0));
  const intTaxes = r2(Math.max(args.intTaxes, 0));
  if (notas.length === 0 || impostoBR + intTaxes <= 0) return [];

  const pesosDasNotas = notas.map((n) => Math.max(n.valor, 0));
  const usarPesos = pesosDasNotas.some((p) => p > 0) ? pesosDasNotas : notas.map(() => 1);
  const brPorNota = repartir(impostoBR, usarPesos);
  const intPorNota = repartir(intTaxes, usarPesos);
  const comp = composicaoDaAliquota(args.aliquotaBR);

  const out: LinhaDeImposto[] = [];
  notas.forEach((n, i) => {
    const competencia = n.mes ? n.mes.slice(0, 7) : null;
    const v = competencia ? vencimentosDaNota(competencia, calendario) : null;
    const tri = competencia ? trimestreDoMes(competencia) : "";
    const linha = (
      tributo: TributoDaPrevisao,
      cota: number | null,
      valor: number,
      venc: { data: string; motivo: string | null } | null,
      regra: string,
    ) =>
      out.push({
        chave: `n${n.nota}-${tributo}${cota ? `-${cota}` : ""}`,
        nota: n.nota,
        origem: n.origem,
        mes: n.mes,
        tributo,
        cota,
        valor,
        data: venc?.data ?? "",
        regra,
        motivo: venc?.motivo ?? null,
      });

    if (brPorNota[i] > 0) {
      const [iss, pis, cofins, irpj, csll] = repartir(
        brPorNota[i],
        ORDEM_BR.map((t) => comp[t]),
      );
      linha("ISS", null, iss, v?.iss ?? null, `dia ${calendario.iss.dia} do mês seguinte · ${calendario.iss.municipio}`);
      linha("PIS", null, pis, v?.pisCofins ?? null, `dia ${calendario.pisCofins.dia} do mês seguinte`);
      linha("COFINS", null, cofins, v?.pisCofins ?? null, `dia ${calendario.pisCofins.dia} do mês seguinte`);
      emTresCotas(irpj).forEach((valor, k) =>
        linha("IRPJ", k + 1, valor, v?.cotas[k] ?? null, `${tri} · último dia útil`),
      );
      emTresCotas(csll).forEach((valor, k) =>
        linha("CSLL", k + 1, valor, v?.cotas[k] ?? null, `${tri} · último dia útil`),
      );
    }
    if (intPorNota[i] > 0) {
      const [ir, iof] = repartir(intPorNota[i], [INT_TAXES.IR_INT, INT_TAXES.IOF]);
      linha("IR_INT", null, ir, null, "int. taxes · data à mão");
      linha("IOF", null, iof, null, "int. taxes · data à mão");
    }
  });
  return out;
}

/** "2027-01-01" → "jan/2027". */
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const mesCurtoDaNota = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]}/${mes.slice(0, 4)}`;
