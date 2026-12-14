// Período de experiência de colaboradores CLT e estagiários: dois marcos
// (45° e 90° dia desde a admissão). O banner na lista avisa quando um
// marco está a <= 5 dias de vencer. Depois que o marco vence (passou do
// dia), o alerta some — a decisão de prorrogar/efetivar/encerrar deixa
// de ser lembrete e vira dívida de processo fora do escopo deste alerta.

import type { TipoContratacao } from "@/lib/types";

const JANELA_ALERTA_DIAS = 5;

export const TIPOS_COM_EXPERIENCIA: TipoContratacao[] = ["clt", "estagio"];

export type AvaliacaoMarco = {
  marco: 45 | 90;
  fim: string;
  diasAteVencimento: number;
};

export type AvaliacaoExperiencia = {
  marcos: AvaliacaoMarco[];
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

  const marcos: AvaliacaoMarco[] = [];

  for (const diasMarco of [45, 90] as const) {
    const fim = somarDias(dataAdmissaoISO, diasMarco);
    const diasAte = diferencaEmDias(hojeISO, fim);
    if (diasAte >= 0 && diasAte <= JANELA_ALERTA_DIAS) {
      marcos.push({
        marco: diasMarco,
        fim,
        diasAteVencimento: diasAte,
      });
    }
  }

  if (marcos.length === 0) return null;

  return { marcos };
}
