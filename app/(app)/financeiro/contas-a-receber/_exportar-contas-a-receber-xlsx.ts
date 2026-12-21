// "Exportar XLSX" da aba Títulos a Receber: a planilha completa do que a
// tela mostra com os filtros de agora (status, recorte do Resumo, títulos
// das colunas e ordem), todas as páginas. Importado dinamicamente no
// clique, para o ExcelJS não entrar no bundle da página.
//
// Cada linha da planilha é uma linha da tela, na mesma ordem. O que a tela
// já calcula (Débito, Crédito, Status, Centro de custo, TRI, Empresa, REG)
// sai da MESMA montagem (`linhaAReceber`), para a soma do arquivo bater com
// a da tela. O resto vem de `DetalheAReceber`, que a Server Action busca no
// banco só no clique.

import type { TituloRow } from "./titulos-list";
import type { Linha } from "../conciliacao/linhas-da-aba";
import { ROTULO_DO_STATUS } from "@/components/financeiro/planilha-de-titulos/colunas";
import {
  colunaDoValor,
  dataEfetiva,
  diasEntre,
  juntarRateio,
  trimestreDe,
} from "@/lib/financeiro/planilha-de-titulos";
import {
  agoraEmBrasilia,
  competenciaDoXlsx,
  dataDoXlsx as data,
  montarXlsx,
  r2,
  simNao,
  type ColunaDoXlsx,
  type FiltroDaExportacao,
} from "@/lib/financeiro/exportar-xlsx";

/** O que a tela não tem e a exportação busca no banco, por título. */
export interface DetalheAReceber {
  /** `receber|<origem>|<id>`, a chave da linha. */
  chave: string;
  /** Quem paga: o cliente da nota (ou o fornecedor da nota de BV), ou o do
   *  recebimento avulso. Nulo na transferência e no avulso sem cliente. */
  pagador: { nome: string; razao_social: string | null; cpf_cnpj: string | null } | null;
  /** AAAA-MM: recebimento avulso e rendimento. Nula na nota. */
  competencia: string | null;
  /** A conta prevista para receber (rendimento e avulso). */
  conta_prevista: string | null;
  /** A baixa casou com uma linha do extrato. Nula sem baixa. */
  conciliado: boolean | null;
  /** Nota: quem emitiu e quando; avulso: quem lançou e quando. */
  criado_por: string | null;
  criado_em: string | null;
}

const IMPOSTOS = ["ISS", "IRRF", "PIS", "COFINS", "CSLL"] as const;
type Imposto = (typeof IMPOSTOS)[number];

const ORIGEM: Record<TituloRow["origem"], string> = {
  nf: "Nota fiscal",
  recebimento_avulso: "Recebimento avulso",
  rendimento: "Rendimento",
  transferencia: "Transferência",
};

interface Contexto {
  l: Linha;
  t: TituloRow;
  d: DetalheAReceber | undefined;
  hoje: string;
  retido: Record<Imposto, number>;
  retencaoPrevista: boolean;
}

/** Retenções do título: as das baixas feitas; sem baixa, as que o Faturar
 *  informou que o cliente retém (decisão 256), sobre o valor da parcela. */
function retencoes(t: TituloRow): { soma: Record<Imposto, number>; prevista: boolean } {
  const soma = Object.fromEntries(IMPOSTOS.map((i) => [i, 0])) as Record<Imposto, number>;
  if (t.baixas.length > 0) {
    for (const b of t.baixas) for (const r of b.retencoes) {
      const k = r.imposto as Imposto;
      if (k in soma) soma[k] = r2(soma[k] + r.valor);
    }
    return { soma, prevista: false };
  }
  if (t.retencao_da_nota && t.status !== "pago") {
    for (const [imp, a] of Object.entries(t.retencao_da_nota)) {
      const k = imp as Imposto;
      if (k in soma && a) soma[k] = r2((t.valor * a) / 100);
    }
    return { soma, prevista: IMPOSTOS.some((i) => soma[i]) };
  }
  return { soma, prevista: false };
}

const faltaReceber = (t: TituloRow) => Math.max(0, r2(t.valor - t.baixado));

function situacaoDoVencimento(c: Contexto): string {
  const { t, hoje } = c;
  if (t.status === "cancelado") return "Cancelado";
  if (t.status === "pago") return "Recebido";
  if (!t.data_vencimento) return "Sem data";
  if (t.data_vencimento < hoje) return "Vencido";
  if (t.data_vencimento === hoje) return "Vence hoje";
  return "A vencer";
}

function nomesDosJobs(t: TituloRow): string[] {
  if (t.jobs.length === 0) return [];
  return t.jobs.map((j, i) => {
    const rotulo = t.jobs_cobertos[i] ?? "";
    return rotulo.startsWith(`${j.codigo} `) ? rotulo.slice(j.codigo.length + 1) : rotulo;
  });
}

function prevista(t: TituloRow): string | null {
  return t.sem_previsao ? null : t.data_previsao_recebimento;
}

const COLUNAS: Array<ColunaDoXlsx<Contexto>> = [
  // Identificação
  { grupo: "Identificação", titulo: "ID do título", tipo: "texto", valor: (c) => c.t.id },
  { grupo: "Identificação", titulo: "Origem", tipo: "texto", valor: (c) => ORIGEM[c.t.origem] ?? "" },
  { grupo: "Identificação", titulo: "Código", tipo: "texto", valor: (c) => c.t.codigo_avulsa },
  { grupo: "Identificação", titulo: "NF", tipo: "texto", valor: (c) => (c.t.origem === "nf" ? c.t.fat_numero_nf : null) },
  { grupo: "Identificação", titulo: "Parcela", tipo: "texto", valor: (c) => `${c.t.numero_parcela}/${c.t.total_parcelas}` },
  { grupo: "Identificação", titulo: "Emissão da NF", tipo: "data", valor: (c) => (c.t.origem === "nf" ? data(c.t.fat_data_emissao) : null) },
  { grupo: "Identificação", titulo: "Descrição", tipo: "texto", valor: (c) => c.t.fat_descricao },
  // Datas: o vencimento é o da nota e nunca muda; a prevista anda.
  { grupo: "Datas", titulo: "Vencimento", tipo: "data", valor: (c) => data(c.t.data_vencimento) },
  { grupo: "Datas", titulo: "Data prevista de recebimento", tipo: "data", valor: (c) => data(prevista(c.t)) },
  {
    grupo: "Datas", titulo: "Prevista depois do vencimento", tipo: "texto",
    valor: (c) => {
      const p = prevista(c.t);
      return c.t.status === "pago" || c.t.status === "cancelado" || !p ? "" : simNao(p > c.t.data_vencimento);
    },
  },
  {
    grupo: "Datas", titulo: "Primeira data prevista", tipo: "data",
    valor: (c) => (c.t.data_previsao_recebimento_primeira && c.t.data_previsao_recebimento_primeira !== c.t.data_previsao_recebimento ? data(c.t.data_previsao_recebimento_primeira) : null),
  },
  { grupo: "Datas", titulo: "Data do recebimento", tipo: "data", valor: (c) => data(c.t.status === "pago" || c.t.baixas.length ? c.t.pago_em ?? c.t.baixas.at(-1)?.data : null) },
  { grupo: "Datas", titulo: "Situação do vencimento", tipo: "texto", valor: situacaoDoVencimento },
  {
    grupo: "Datas", titulo: "Dias em atraso", tipo: "inteiro",
    valor: (c) => (c.t.status === "em_aberto" && c.t.data_vencimento && c.t.data_vencimento < c.hoje ? diasEntre(c.t.data_vencimento, c.hoje) : null),
  },
  { grupo: "Datas", titulo: "Inadimplente desde", tipo: "data", valor: (c) => data(c.t.inadimplente_desde) },
  { grupo: "Datas", titulo: "TRI", tipo: "texto", valor: (c) => trimestreDe(dataEfetiva(c.l, c.hoje)) },
  { grupo: "Datas", titulo: "Competência", tipo: "texto", valor: (c) => competenciaDoXlsx(c.d?.competencia) },
  // Valores
  // Como o Total da tela: a transferência entre contas fica fora (as duas
  // colunas vazias; o valor está no Valor bruto). Assim a SOMA do Crédito
  // bate com o Total do rodapé.
  { grupo: "Valores", titulo: "Débito", tipo: "moeda", valor: (c) => (colunaDoValor(c.l, null).coluna === "debito" ? c.l.valor.conta : null) },
  { grupo: "Valores", titulo: "Crédito", tipo: "moeda", valor: (c) => (colunaDoValor(c.l, null).coluna === "credito" ? c.l.valor.conta : null) },
  { grupo: "Valores", titulo: "Valor bruto", tipo: "moeda", valor: (c) => c.t.valor },
  ...IMPOSTOS.map<ColunaDoXlsx<Contexto>>((i) => ({ grupo: "Valores", titulo: `${i} retido`, tipo: "moeda", valor: (c) => c.retido[i] || null })),
  { grupo: "Valores", titulo: "Total retido", tipo: "moeda", valor: (c) => r2(IMPOSTOS.reduce((s, i) => s + c.retido[i], 0)) || null },
  { grupo: "Valores", titulo: "Retenção", tipo: "texto", valor: (c) => (IMPOSTOS.some((i) => c.retido[i]) ? (c.retencaoPrevista ? "Prevista" : "Retida") : "") },
  { grupo: "Valores", titulo: "Valor recebido (líquido)", tipo: "moeda", valor: (c) => r2(c.t.baixas.reduce((s, b) => s + b.movimentado, 0)) || (c.t.status === "pago" ? c.t.valor : null) },
  { grupo: "Valores", titulo: "Baixado (líquido + retidos)", tipo: "moeda", valor: (c) => c.t.baixado || (c.t.status === "pago" ? c.t.valor : null) },
  { grupo: "Valores", titulo: "Saldo a receber", tipo: "moeda", valor: (c) => (c.t.status === "pago" || c.t.status === "cancelado" || c.t.origem === "transferencia" ? 0 : faltaReceber(c.t)) },
  { grupo: "Valores", titulo: "Status", tipo: "texto", valor: (c) => ROTULO_DO_STATUS[c.l.status] },
  // Vínculos
  { grupo: "Vínculos", titulo: "Empresa", tipo: "texto", valor: (c) => c.l.empresa ?? "" },
  { grupo: "Vínculos", titulo: "CNPJ emissor da NF", tipo: "texto", valor: (c) => c.t.fat_cnpj_emissor },
  {
    grupo: "Vínculos", titulo: "Regional (REG)", tipo: "texto",
    valor: (c) => juntarRateio(c.l.rateio).map((p) => (p.percentual === 100 ? p.regional : `${p.regional} ${String(p.percentual).replace(".", ",")}%`)).join(" · "),
  },
  {
    grupo: "Vínculos", titulo: "Centro de custo", tipo: "texto",
    valor: (c) => (c.l.centro.tipo === "plano" ? c.l.centro.rotulo : c.l.centro.tipo === "definir_na_baixa" ? "Definir na baixa" : c.l.centro.tipo === "fora_do_dre" ? "Fora do DRE" : ""),
  },
  {
    grupo: "Vínculos", titulo: "Subtipo", tipo: "texto",
    valor: (c) => (c.l.centro.tipo === "plano" && c.l.centro.completo !== c.l.centro.rotulo ? c.l.centro.completo.slice(c.l.centro.rotulo.length + 3) : ""),
  },
  // Os jobs vêm da tela: `jobs` traz o código; `jobs_cobertos`, "<código>
  // <nome do financeiro>" (decisão 243), na mesma ordem.
  { grupo: "Vínculos", titulo: "Jobs", tipo: "texto", valor: (c) => c.t.jobs.map((j) => j.codigo).join(" · ") },
  { grupo: "Vínculos", titulo: "Nome do job", tipo: "texto", valor: (c) => nomesDosJobs(c.t).join(" · ") },
  // Cliente
  { grupo: "Cliente", titulo: "Cliente", tipo: "texto", valor: (c) => c.d?.pagador?.nome ?? "" },
  { grupo: "Cliente", titulo: "Razão social", tipo: "texto", valor: (c) => c.d?.pagador?.razao_social ?? "" },
  { grupo: "Cliente", titulo: "CPF/CNPJ", tipo: "texto", valor: (c) => c.d?.pagador?.cpf_cnpj ?? "" },
  // Recebimento
  { grupo: "Recebimento", titulo: "Conta prevista", tipo: "texto", valor: (c) => c.d?.conta_prevista ?? "" },
  { grupo: "Recebimento", titulo: "Conta do recebimento", tipo: "texto", valor: (c) => [...new Set(c.t.baixas.map((b) => b.contaNome).filter(Boolean))].join(" · ") },
  { grupo: "Recebimento", titulo: "Conciliado", tipo: "texto", valor: (c) => simNao(c.d?.conciliado) },
  // Auditoria
  { grupo: "Auditoria", titulo: "Emitido/lançado por", tipo: "texto", valor: (c) => c.d?.criado_por ?? "" },
  { grupo: "Auditoria", titulo: "Emitido/lançado em", tipo: "data", valor: (c) => data(c.d?.criado_em) },
];

export const TOTAL_DE_COLUNAS = COLUNAS.length;

/** Monta o arquivo; devolve o binário e o nome. Quem chama baixa. */
export async function montarPlanilhaDeContasAReceber(e: {
  linhas: Linha[];
  detalhes: Record<string, DetalheAReceber>;
  filtros: FiltroDaExportacao[];
  hoje: string;
  quem: string;
}): Promise<{ arquivo: Blob; nome: string }> {
  const ctxs: Contexto[] = e.linhas.map((l) => {
    const t = l.t as TituloRow;
    const { soma, prevista } = retencoes(t);
    return { l, t, d: e.detalhes[l.chave], hoje: e.hoje, retido: soma, retencaoPrevista: prevista };
  });
  return montarXlsx({
    aba: "Contas a Receber",
    colunas: COLUNAS,
    linhas: ctxs,
    prefixo: "Contas_a_Receber_Califa",
    sobre: [
      ["Relatório", "Contas a Receber · Títulos a Receber"],
      ["Gerado em", agoraEmBrasilia()],
      ["Gerado por", e.quem],
      ["Títulos", e.linhas.length],
      ...e.filtros.map((f) => [f.rotulo, f.valor] as [string, string]),
      ["Total do crédito", { total: "Crédito" }],
      ["Total recebido (líquido)", { total: "Valor recebido (líquido)" }],
      // O Total do rodapé da tela soma só os em aberto: é este.
      ["Total do saldo a receber (o Total da tela)", { total: "Saldo a receber" }],
    ],
  });
}
