// Período de experiência de colaboradores CLT e estagiários: dois marcos
// (45° e 90° dia desde a admissão). O banner na lista avisa quando um
// marco está a <= 5 dias de vencer, e continua avisando quando venceu
// mas o colaborador ainda está dentro dos 90 dias (ou seja, a decisão
// de prorrogar/efetivar/encerrar ficou em aberto). Depois de 90 dias
// completos desde a admissão, a experiência acabou (de uma forma ou
// outra) e o alerta some.

import type { TipoContratacao } from "@/lib/types";

const JANELA_ALERTA_DIAS = 5;
const DURACAO_TOTAL_DIAS = 90;

export const TIPOS_COM_EXPERIENCIA: TipoContratacao[] = ["clt", "estagio"];

export type AvaliacaoMarco = {
  marco: 45 | 90;
  fim: string;
  diasAteVencimento: number;
  vencido: boolean;
};

export type AvaliacaoExperiencia = {
  marcos: AvaliacaoMarco[];
  temVencido: boolean;
};

function parseISODate(iso: string): Date {
  const [ano, mes, dia] = iso.split("-").map(Number);
  return new Date(Date.UTC(ano, mes - 1, dia));
}

function toISODate(d: Date): string {
  const ano = d.getUTCFullYear();
  const mes = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dia = String(d.getUTCDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

function somarDias(iso: string, dias: number): string {
  const d = parseISODate(iso);
  d.setUTCDate(d.getUTCDate() + dias);
  return toISODate(d);
}

function diferencaEmDias(deISO: string, ateISO: string): number {
  const ms = parseISODate(ateISO).getTime() - parseISODate(deISO).getTime();
  return Math.round(ms / (1000 * 60 * 60 * 24));
}

export function avaliarPeriodoExperiencia(
  tipo: TipoContratacao,
  dataAdmissaoISO: string,
  hojeISO: string,
): AvaliacaoExperiencia | null {
  if (!TIPOS_COM_EXPERIENCIA.includes(tipo)) return null;

  const diasDesdeAdmissao = diferencaEmDias(dataAdmissaoISO, hojeISO);
  if (diasDesdeAdmissao > DURACAO_TOTAL_DIAS) return null;

  const marcos: AvaliacaoMarco[] = [];

  for (const diasMarco of [45, 90] as const) {
    const fim = somarDias(dataAdmissaoISO, diasMarco);
    const diasAte = diferencaEmDias(hojeISO, fim);
    if (diasAte <= JANELA_ALERTA_DIAS) {
      marcos.push({
        marco: diasMarco,
        fim,
        diasAteVencimento: diasAte,
        vencido: diasAte < 0,
      });
    }
  }

  if (marcos.length === 0) return null;

  return {
    marcos,
    temVencido: marcos.some((m) => m.vencido),
  };
}
