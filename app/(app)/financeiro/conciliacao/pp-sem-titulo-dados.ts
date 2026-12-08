/**
 * As PPs que ainda não são título (gerada, em avaliação, rejeitada), para a
 * lista do "Adicionar lançamento" da Conciliação automática (pedido do
 * Tiago, 08/12/2026, protótipo "Conciliação flexível").
 *
 * O banco às vezes paga antes de a PP virar título. Ela aparece na lista,
 * com a situação e um cadeado, mas não entra na linha: o clique diz o que
 * falta — aprovar (o financeiro, ali mesmo), ou cancelar e refazer / enviar
 * (a produção). Só título aprovado é conciliado.
 */
import type { PPStatus } from "@/lib/types";

export type StatusSemTitulo = Extract<PPStatus, "gerada" | "em_avaliacao" | "rejeitada">;
export const STATUS_SEM_TITULO: StatusSemTitulo[] = ["gerada", "em_avaliacao", "rejeitada"];

export interface PPSemTitulo {
  id: string;
  codigo: string;
  servico: string;
  status: StatusSemTitulo;
  fornecedor: string | null;
  /** O vencimento da primeira parcela em aberto: a data na lista. */
  vencimento: string;
  /** O valor dessa parcela (positivo). */
  valor: number;
  /** "1/3", quando a PP tem mais de uma parcela. */
  parcela: string | null;
  criadaEm: string;
  enviadaEm: string | null;
  rejeitadaEm: string | null;
  motivoRejeicao: string | null;
}

export const SELECT_PP_SEM_TITULO =
  "id, codigo, servico, status, created_at, enviada_financeiro_em, rejeitada_em, motivo_rejeicao, " +
  "fornecedor:fornecedores(nome), parcelas:pedidos_compra_parcelas(numero, data_vencimento, valor, pago_em)";

interface LinhaCrua {
  id: string;
  codigo: string;
  servico: string | null;
  status: string;
  created_at: string;
  enviada_financeiro_em: string | null;
  rejeitada_em: string | null;
  motivo_rejeicao: string | null;
  fornecedor: { nome: string | null } | null;
  parcelas: Array<{ numero: number; data_vencimento: string | null; valor: number | string; pago_em: string | null }> | null;
}

export function montarPPsSemTitulo(linhas: readonly unknown[]): PPSemTitulo[] {
  const saida: PPSemTitulo[] = [];
  for (const cru of linhas as LinhaCrua[]) {
    if (!STATUS_SEM_TITULO.includes(cru.status as StatusSemTitulo)) continue;
    const parcelas = [...(cru.parcelas ?? [])].sort((a, b) => a.numero - b.numero);
    const aberta = parcelas.find((x) => !x.pago_em && x.data_vencimento);
    if (!aberta?.data_vencimento) continue;
    saida.push({
      id: cru.id,
      codigo: cru.codigo,
      servico: cru.servico ?? "",
      status: cru.status as StatusSemTitulo,
      fornecedor: cru.fornecedor?.nome ?? null,
      vencimento: aberta.data_vencimento.slice(0, 10),
      valor: Number(aberta.valor),
      parcela: parcelas.length > 1 ? `${aberta.numero}/${parcelas.length}` : null,
      criadaEm: cru.created_at,
      enviadaEm: cru.enviada_financeiro_em,
      rejeitadaEm: cru.rejeitada_em,
      motivoRejeicao: cru.motivo_rejeicao,
    });
  }
  return saida;
}

export const ROTULO_SEM_TITULO: Record<StatusSemTitulo, string> = {
  gerada: "não enviada",
  em_avaliacao: "em avaliação",
  rejeitada: "rejeitada",
};
