/**
 * PP parcelada com condição negociada com o fornecedor (decisão 364, 23/12/2026).
 *
 * Só na PP com 2 ou mais parcelas. As datas são as que o fornecedor aceitou:
 * qualquer dia, em ordem crescente, sem as janelas 08/20 nem a regra de
 * pular uma janela. Dia que não é útil (sábado, domingo ou feriado nacional)
 * é aceito com o alerta: o financeiro ajusta na aprovação. O envio ao
 * financeiro vai até 15 dias corridos antes da 1ª parcela (no dia anterior,
 * se cair em feriado nacional).
 */
import { DIAS_DE_ANTECEDENCIA_DO_ENVIO, isoParaBr, isoParaUtc, utcParaIso } from "./janelas-pagamento";

const DIA_MS = 86_400_000;

/** Mínimo de caracteres da justificativa da negociação. */
export const NEGOCIACAO_JUSTIFICATIVA_MIN = 20;

/** "sábado", "domingo", "feriado nacional" ou null (dia útil). */
export function diaNaoUtil(iso: string, feriados: Iterable<string> = []): string | null {
  const ms = isoParaUtc(iso);
  if (ms === null) return null;
  const dia = new Date(ms).getUTCDay();
  if (dia === 6) return "sábado";
  if (dia === 0) return "domingo";
  const lista = new Set(Array.from(feriados, (f) => f.slice(0, 10)));
  if (lista.has(iso.slice(0, 10))) return "feriado nacional";
  return null;
}

/** O envio ao financeiro vai até 15 dias corridos antes da 1ª parcela; caindo
 *  em feriado nacional, volta ao dia anterior. */
export function limiteDeEnvioNegociado(primeiraIso: string, feriados: Iterable<string> = []): string | null {
  const ms = isoParaUtc(primeiraIso);
  if (ms === null) return null;
  const lista = new Set(Array.from(feriados, (f) => f.slice(0, 10)));
  let limite = ms - DIAS_DE_ANTECEDENCIA_DO_ENVIO * DIA_MS;
  while (lista.has(utcParaIso(limite))) limite -= DIA_MS;
  return utcParaIso(limite);
}

/** A 1ª parcela ainda pode ser escolhida hoje? (o envio cabe no prazo) */
export function primeiraNegociadaAceita(iso: string, hojeIso: string, feriados: Iterable<string> = []): boolean {
  const limite = limiteDeEnvioNegociado(iso, feriados);
  return limite !== null && hojeIso.slice(0, 10) <= limite;
}

/** A primeira data que a 1ª parcela negociada pode ter hoje. */
export function primeiraDataNegociadaPossivel(hojeIso: string, feriados: Iterable<string> = []): string {
  let ms = isoParaUtc(hojeIso)!;
  for (let i = 0; i < 60; i++, ms += DIA_MS) {
    const iso = utcParaIso(ms);
    if (primeiraNegociadaAceita(iso, hojeIso, feriados)) return iso;
  }
  return utcParaIso(ms);
}

/** As datas estão certas? Todas preenchidas e em ordem crescente. A frase do
 *  erro, ou null. */
export function problemaDasDatasNegociadas(datas: ReadonlyArray<string>): string | null {
  for (let i = 0; i < datas.length; i++) {
    if (!datas[i]) return `Escolha a data da ${i + 1}ª parcela.`;
    if (i > 0 && datas[i] <= datas[i - 1]) {
      return `A ${i + 1}ª parcela (${isoParaBr(datas[i])}) precisa vir depois da ${i}ª (${isoParaBr(datas[i - 1])}).`;
    }
  }
  return null;
}

/**
 * A trava do servidor para as datas negociadas (gerar, salvar e editar a PP).
 * A data já gravada que não mudou passa como está (como na decisão 077,
 * pergunta 6a); a que muda não pode estar no passado, e a 1ª ainda precisa
 * caber no prazo de envio. Devolve a frase do erro, ou null.
 */
export function erroDasDatasNegociadas(
  datas: ReadonlyArray<string>,
  gravadas: ReadonlyArray<string>,
  hojeIso: string,
  feriados: Iterable<string> = [],
): string | null {
  const lista = Array.from(feriados);
  if (datas.length < 2) return "A condição negociada vale só para PP com 2 ou mais parcelas.";
  const ordem = problemaDasDatasNegociadas(datas.map((d) => d.slice(0, 10)));
  if (ordem) return ordem;
  const hoje = hojeIso.slice(0, 10);
  for (let i = 0; i < datas.length; i++) {
    const data = datas[i].slice(0, 10);
    if (gravadas[i]?.slice(0, 10) === data) continue;
    if (data < hoje) return `O vencimento ${isoParaBr(data)} já passou.`;
    if (i === 0 && !primeiraNegociadaAceita(data, hoje, lista)) {
      return `O financeiro recebe a PP até 15 dias antes da 1ª parcela: para ${isoParaBr(data)}, o envio teria de ser até ${isoParaBr(limiteDeEnvioNegociado(data, lista) ?? data)}. A primeira data possível hoje é ${isoParaBr(primeiraDataNegociadaPossivel(hoje, lista))}.`;
    }
  }
  return null;
}
