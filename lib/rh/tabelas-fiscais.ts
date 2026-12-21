/**
 * Tabelas fiscais de INSS e IRRF usadas pelo cálculo da rescisão.
 *
 * Versão vigente: 2025 (Portaria MPS/MF nº 06/2025 pra INSS; Instrução
 * Normativa RFB nº 2.229/2024 pra IRRF). Pra atualizar em 2026/2027,
 * acrescentar novo bloco vigente e trocar `TABELA_INSS_VIGENTE` /
 * `TABELA_IRRF_VIGENTE`.
 *
 * Cálculos:
 *   - INSS: progressivo, cada faixa com sua alíquota, teto na última.
 *   - IRRF: progressivo com parcela a deduzir (fórmula da Receita).
 *
 * Caveat: INSS e IRRF em rescisão têm interpretações divergentes
 * (tributação ou isenção de férias indenizadas, projeção do aviso, etc.).
 * Aqui seguimos a fórmula padrão da Receita Federal (base = verbas
 * tributáveis; aviso indenizado e multa FGTS isentos). O contador pode
 * emitir TRCT com delta de ± R$ 20-30 por interpretações específicas.
 * Para absorver essa divergência residual o campo `ajuste_valor` continua
 * disponível, bidirecional.
 */

export type FaixaInss = {
  /** Teto da faixa (inclusivo). `null` = teto geral do INSS. */
  teto: number;
  /** Alíquota em fração decimal (ex.: 0.075 pra 7,5%). */
  aliquota: number;
};

export type FaixaIrrf = {
  /** Teto da faixa (inclusivo). `null` = sem teto. */
  teto: number | null;
  aliquota: number;
  /** Parcela a deduzir em reais. */
  deducao: number;
};

export const TABELA_INSS_2025: FaixaInss[] = [
  { teto: 1518.0, aliquota: 0.075 },
  { teto: 2793.88, aliquota: 0.09 },
  { teto: 4190.83, aliquota: 0.12 },
  { teto: 8157.41, aliquota: 0.14 },
];

export const TABELA_IRRF_2025: FaixaIrrf[] = [
  { teto: 2259.2, aliquota: 0, deducao: 0 },
  { teto: 2826.65, aliquota: 0.075, deducao: 169.44 },
  { teto: 3751.05, aliquota: 0.15, deducao: 381.44 },
  { teto: 4664.68, aliquota: 0.225, deducao: 662.77 },
  { teto: null, aliquota: 0.275, deducao: 896.0 },
];

export const TABELA_INSS_VIGENTE = TABELA_INSS_2025;
export const TABELA_IRRF_VIGENTE = TABELA_IRRF_2025;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * INSS progressivo sobre uma base (saldo, 13º, etc.). Cada faixa
 * tributa só a parte que cai dentro dela. Ex.: salário R$ 3.750 na
 * tabela 2025 → 7,5% dos primeiros 1.518 + 9% da faixa seguinte + 12%
 * do que sobra até 3.750.
 */
export function calcularInss(
  base: number,
  tabela: FaixaInss[] = TABELA_INSS_VIGENTE,
): number {
  if (base <= 0) return 0;
  let acumulado = 0;
  let pisoFaixa = 0;
  for (const faixa of tabela) {
    const tetoEfetivo = Math.min(faixa.teto, base);
    const tributavel = tetoEfetivo - pisoFaixa;
    if (tributavel > 0) {
      acumulado += tributavel * faixa.aliquota;
    }
    pisoFaixa = faixa.teto;
    if (base <= faixa.teto) break;
  }
  return round2(acumulado);
}

/**
 * IRRF com fórmula de alíquota efetiva e parcela a deduzir. Base é o
 * rendimento tributável líquido de INSS. Retorna 0 se abaixo da faixa
 * isenta.
 */
export function calcularIrrf(
  base: number,
  tabela: FaixaIrrf[] = TABELA_IRRF_VIGENTE,
): number {
  if (base <= 0) return 0;
  for (const faixa of tabela) {
    if (faixa.teto === null || base <= faixa.teto) {
      const imposto = base * faixa.aliquota - faixa.deducao;
      return round2(Math.max(0, imposto));
    }
  }
  return 0;
}
