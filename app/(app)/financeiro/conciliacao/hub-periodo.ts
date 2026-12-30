/**
 * Períodos da página inicial da Conciliação (decisão 091).
 *
 * Módulo PURO: ele é importado pelo componente client da tabela, e um
 * `next/headers` na cadeia quebraria a rota inteira.
 */

import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import type { SaldosDoBanco } from "./saldos-dados";

export type PeriodoChave = "mes" | "anterior" | "90d" | "ano";

export const PERIODOS: Array<{ chave: PeriodoChave; label: string }> = [
  { chave: "mes", label: "Mês atual" },
  { chave: "anterior", label: "Mês anterior" },
  { chave: "90d", label: "Últimos 90 dias" },
  { chave: "ano", label: "No ano" },
];

export const TIPO_CONTA_LABEL: Record<string, string> = {
  corrente: "Conta corrente",
  poupanca: "Poupança",
  investimento: "Investimento",
  caixa: "Caixa",
  cartao_credito: "Cartão de crédito",
};

/** Data de calendário em ISO, montada em UTC: fuso nenhum muda o dia. */
function isoDoDia(ano: number, mes: number, dia: number): string {
  return new Date(Date.UTC(ano, mes - 1, dia)).toISOString().slice(0, 10);
}

/**
 * O período parte do dia de Brasília (21/10/2026). O relógio do servidor é
 * UTC na Vercel: depois das 21h ele já dava amanhã, e no último dia do mês
 * o "Mês atual" virava o seguinte.
 */
export function faixaDoPeriodo(chave: PeriodoChave): {
  de: string;
  ate: string;
  label: string;
} {
  const hoje = hojeEmSaoPauloIso();
  const [ano, mes, dia] = hoje.split("-").map(Number);
  const label = PERIODOS.find((p) => p.chave === chave)?.label ?? "Mês atual";
  switch (chave) {
    case "anterior":
      return { de: isoDoDia(ano, mes - 1, 1), ate: isoDoDia(ano, mes, 0), label };
    case "90d":
      return { de: isoDoDia(ano, mes, dia - 89), ate: hoje, label };
    case "ano":
      return { de: isoDoDia(ano, 1, 1), ate: hoje, label };
    default:
      return { de: isoDoDia(ano, mes, 1), ate: isoDoDia(ano, mes + 1, 0), label };
  }
}

export function lerPeriodo(valor: string | undefined): PeriodoChave {
  return valor === "anterior" || valor === "90d" || valor === "ano"
    ? valor
    : "mes";
}

/** A lista com o período. */
export function hrefLista(periodo: PeriodoChave): string {
  return `/financeiro/conciliacao?${new URLSearchParams({ periodo }).toString()}`;
}

/** "17/09/26" — a data como o extrato já mostra. */
export function dataCurta(iso: string | null): string {
  if (!iso) return "—";
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a.slice(2)}`;
}

export function hrefExtrato(contaId: string, de: string, ate: string): string {
  return `/financeiro/conciliacao?conta=${contaId}&de=${de}&ate=${ate}`;
}

/** O OFX da conta, a tela principal de conciliar (decisão 375). */
export function hrefOfx(contaId: string, de: string, ate: string): string {
  return `${hrefExtrato(contaId, de, ate)}&aba=banco`;
}

/** Uma conta na página inicial, com os agregados que a RPC devolve. */
export type ContaResumo = {
  id: string;
  nome: string;
  banco: string;
  tipo: string;
  agenciaConta: string | null;
  empresaContabil: string;
  ativa: boolean;
  /** saldo_inicial + tudo que entrou e saiu até hoje. */
  saldoAtual: number;
  creditosPeriodo: number;
  debitosPeriodo: number;
  lancamentosPeriodo: number;
  ultimoMovimento: string | null;
  /** Na aplicação automática: a corrente dela (decisão 249). */
  correnteId: string | null;
  /** Na corrente: a aplicação automática dela, quando tem. */
  aplicacaoId: string | null;
  /** Decisão 290: o saldo do banco e o conciliado no último dia completo dos
   *  extratos; nulo na conta sem extrato importado. */
  saldos: SaldosDoBanco | null;
};

export type TotaisConciliacao = {
  saldo: number;
  creditos: number;
  debitos: number;
  contas: number;
  lancamentos: number;
};
