/**
 * Tipo compartilhado entre PeopleList e RevisarFolhaDrawer.
 * Representa uma linha de folha de pagamento como o financeiro a vê:
 * com dados do colaborador, NF, status e alocações.
 */
import type { FolhaLinhaStatus, FolhaOrigem, NfAnexoDoLancamento, NfAnexoEscopo } from "@/lib/types";
import type { ColaboradorPagamento } from "@/lib/financeiro/colaboradores-pagamento";

export type FolhaLinhaFinanceiro = {
  id: string;
  competencia_ano: number;
  competencia_mes: number;
  salario_base: string;
  status: FolhaLinhaStatus;
  motivo_pendencia: string | null;
  /** Origem da linha: "california" (fluxo PJ) ou "contabilidade" (fluxo CLT). */
  origem: FolhaOrigem;
  /** Escopo da linha — distingue folha_mensal de férias, 13° etc. Define
   *  título, legenda e documento esperado no drawer de revisão. */
  escopo_tipo: NfAnexoEscopo;
  /** Os arquivos do lançamento, do mais antigo ao mais novo (decisão 322). Só
   *  relevantes quando origem=california e tipo in (pj, mei, clt_recibo). */
  nfs: NfAnexoDoLancamento[];
  /** Já abatido do valor: as NFs somam o valor a pagar mais ele. */
  desconto_beneficios: string;
  /** Recibo gravado em `folhas_pagamento.anexo_url` (bucket `recibos-ferias`).
   *  Hoje só CLT férias (origem=contabilidade) usa esse caminho — o recibo
   *  não entra em colaboradores_nf_anexos. Null quando não há. */
  folha_anexo_url: string | null;
  /** Id da rescisão associada. Só preenche quando `escopo_tipo === 'rescisao'`
   *  — usado pelo drawer pra oferecer o download do distrato (termo de
   *  quitação) ao financeiro na mesma tela de aprovação. */
  rescisao_id: string | null;
  /**
   * O colaborador inteiro como o financeiro enxerga (decisão 132): nome,
   * contratação, documentos e pagamento. Obrigatório de propósito — um
   * campo a menos aqui sumiria em silêncio da tela (CLAUDE.md).
   */
  colaborador: ColaboradorPagamento;
  alocacoes: {
    id: string;
    empresa_id: string;
    regional_id: string;
    percentual: string;
    empresa_nome: string;
    regional_nome: string;
  }[];
};
