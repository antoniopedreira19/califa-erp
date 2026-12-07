// "Exportar XLSX" da aba Títulos a Pagar: a planilha completa do que a
// tela mostra com os filtros de agora (topo, títulos das colunas e ordem).
// Importado dinamicamente no clique, para o ExcelJS não entrar no bundle da
// página.
//
// Cada linha da planilha é uma linha da tela, na mesma ordem. As colunas
// que a tela já calcula (Débito, Crédito, Status, Centro de Custo, TRI,
// Empresa, REG) saem da MESMA montagem da tela (`Linha`), para a soma do
// arquivo bater com a da tela. O resto vem de `DetalheParaExportar`, que a
// Server Action busca no banco só no clique.

import type { TituloRow } from "./titulos-pagar-list";
import type { Linha } from "../conciliacao/linhas-da-aba";
import { ROTULO_DO_STATUS } from "@/components/financeiro/planilha-de-titulos/colunas";
import {
  colunaDoValor,
  dataEfetiva,
  diasEntre,
  juntarRateio,
  trimestreDe,
} from "@/lib/financeiro/planilha-de-titulos";
import { formaPagamentoLabel, situacaoVerbaLabel, type FormaPagamento } from "@/lib/types";

/** O que a tela não tem e a exportação busca no banco, por título. */
export interface DetalheParaExportar {
  /** `pagar|<origem>|<id>`, a chave da linha. */
  chave: string;
  /** PP-00841, DES-0004, FC-00012, o código do avulso ou da recorrência. */
  codigo: string | null;
  nf_data_emissao: string | null;
  /** AAAA-MM: avulso, recorrência, folha e fatura. Nula nas outras. */
  competencia: string | null;
  job: {
    codigo: string;
    nome: string;
    cliente: string | null;
    marca: string | null;
    categoria: string | null;
    servico: string | null;
    /** A competência do job ("4T26"). */
    trimestre: string | null;
    gp: string | null;
    produtor: string | null;
  } | null;
  empresa: { nome: string; razao_social: string | null; cnpj: string | null };
  fornecedor: {
    nome: string;
    razao_social: string | null;
    cpf_cnpj: string | null;
    banco: string | null;
    agencia: string | null;
    conta: string | null;
    tipo_conta: string | null;
    pix_tipo: string | null;
    pix_chave: string | null;
    /** PP: os dados de pagamento são os congelados na emissão. */
    dados_congelados_na_pp: boolean;
  } | null;
  /** A conta escolhida para pagar o que ainda está em aberto. */
  conta_prevista: string | null;
  cartao: string | null;
  /** Remessa Santander: "Enviada", "Paga pelo banco", "Rejeitada · motivo". */
  remessa: string | null;
  /** A baixa casou com uma linha do extrato. Nula sem baixa. */
  conciliado: boolean | null;
  juros: number;
  solicitante: string | null;
  aprovado_por: string | null;
  aprovado_em: string | null;
  criado_em: string | null;
  observacoes: string | null;
  /** PP paga fora do cadastro (decisão 137): o meio e o motivo. */
  fora_do_cadastro: string | null;
}

export interface FiltroDaExportacao {
  rotulo: string;
  valor: string;
}

// O mesmo formato do "Exportar planilha" da seleção (_titulos-exportar-excel).
// A célula guarda o número puro: o "R$" é só formato, e a SOMA funciona.
const FORMATO_MOEDA = '"R$" #,##0.00;-"R$" #,##0.00';
const FORMATO_DATA = "dd/mm/yyyy";
const IMPOSTOS = ["ISS", "IRRF", "PIS", "COFINS", "CSLL", "NAO_DESTRINCHADO"] as const;
const NOME_IMPOSTO: Record<(typeof IMPOSTOS)[number], string> = {
  ISS: "ISS retido",
  IRRF: "IRRF retido",
  PIS: "PIS retido",
  COFINS: "COFINS retido",
  CSLL: "CSLL retido",
  NAO_DESTRINCHADO: "Ajuste sem NF",
};

const ORIGEM: Record<TituloRow["origem"], string> = {
  pp: "PP",
  avulso: "Avulso",
  folha: "People",
  recorrencia: "Recorrência",
  desembolso: "Desembolso",
  pp_devolucao_verba: "Estorno de verba",
  fatura_cartao: "Fatura de cartão",
};

type Tipo = "texto" | "moeda" | "data" | "inteiro";
interface Coluna {
  grupo: string;
  titulo: string;
  largura: number;
  tipo: Tipo;
  valor: (c: Contexto) => string | number | Date | null;
}
interface Contexto {
  l: Linha;
  t: TituloRow;
  d: DetalheParaExportar | undefined;
  hoje: string;
  retido: Record<(typeof IMPOSTOS)[number], number>;
  retencaoPrevista: boolean;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Data ISO → Date em UTC: o Excel lê o dia certo, sem o fuso deslocar. */
function data(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d));
}

function simNao(v: boolean | null | undefined): string {
  return v == null ? "" : v ? "Sim" : "Não";
}

function competencia(iso: string | null): string {
  if (!iso) return "";
  const [y, m] = iso.split("-");
  return `${m}/${y}`;
}

function forma(f: FormaPagamento | null): string {
  return f ? formaPagamentoLabel(f) : "";
}

/** Retenções do título: as das baixas feitas; sem baixa, as previstas na
 *  aprovação da PP ou do avulso — o mesmo que a tela mostra no valor. */
function retencoes(t: TituloRow, aliquotas: Record<string, number> | undefined) {
  const soma = Object.fromEntries(IMPOSTOS.map((i) => [i, 0])) as Contexto["retido"];
  if (t.baixas.length > 0) {
    for (const b of t.baixas) for (const r of b.retencoes) {
      const k = r.imposto as (typeof IMPOSTOS)[number];
      if (k in soma) soma[k] = r2(soma[k] + r.valor);
    }
    return { soma, prevista: false };
  }
  if (aliquotas) {
    for (const [imp, a] of Object.entries(aliquotas)) {
      const k = imp as (typeof IMPOSTOS)[number];
      if (k in soma) soma[k] = r2((t.valor * a) / 100);
    }
    return { soma, prevista: true };
  }
  return { soma, prevista: false };
}

function statusDaLinha(l: Linha): string {
  return l.situacaoDaVerba ? situacaoVerbaLabel(l.situacaoDaVerba) : ROTULO_DO_STATUS[l.status];
}

function situacaoDoVencimento(c: Contexto): string {
  const { t, hoje } = c;
  if (t.status === "pago") return "Pago";
  if (!t.data_pagamento) return "Sem data";
  if (t.data_pagamento < hoje) return "Vencido";
  if (t.data_pagamento === hoje) return "Vence hoje";
  return "A vencer";
}

// Ordem de leitura (ajuste de 07/12/2026): identificação, datas, valores,
// vínculos; fornecedor, pagamento e auditoria no fim. Saíram Ajuste sem NF
// (entra no Total retido), Estornado, Cartão (a Forma de pagamento já diz)
// e a razão social e o CNPJ da empresa. Banco, agência, conta e PIX viraram
// duas colunas: Dados bancários e PIX.
const RETIDOS_COM_COLUNA = ["ISS", "IRRF", "PIS", "COFINS", "CSLL"] as const;

function dadosBancarios(f: DetalheParaExportar["fornecedor"]): string {
  if (!f || (!f.banco && !f.conta)) return "";
  const tipo = f.tipo_conta === "Poupança" ? "CP" : f.tipo_conta === "Pagamento" ? "Conta pgto" : "CC";
  return [f.banco, f.agencia && `Ag ${f.agencia}`, f.conta && `${tipo} ${f.conta}`].filter(Boolean).join(" · ");
}

function pix(f: DetalheParaExportar["fornecedor"]): string {
  if (!f?.pix_chave) return "";
  return f.pix_tipo ? `${f.pix_tipo}: ${f.pix_chave}` : f.pix_chave;
}

const COLUNAS: Coluna[] = [
  // Identificação e origem
  { grupo: "Identificação", titulo: "ID do título", largura: 38, tipo: "texto", valor: (c) => c.t.id },
  { grupo: "Identificação", titulo: "Origem", largura: 16, tipo: "texto", valor: (c) => ORIGEM[c.t.origem] },
  { grupo: "Identificação", titulo: "Código", largura: 18, tipo: "texto", valor: (c) => c.d?.codigo ?? c.t.origem_label },
  { grupo: "Identificação", titulo: "Parcela", largura: 9, tipo: "texto", valor: (c) => `${c.t.parcela_numero}/${c.t.parcela_total}` },
  { grupo: "Identificação", titulo: "Urgente", largura: 9, tipo: "texto", valor: (c) => simNao(c.t.urgente) },
  { grupo: "Identificação", titulo: "Justificativa da urgência", largura: 40, tipo: "texto", valor: (c) => c.t.urgente_justificativa },
  { grupo: "Identificação", titulo: "NF", largura: 12, tipo: "texto", valor: (c) => c.t.nf_numero },
  { grupo: "Identificação", titulo: "Emissão da NF", largura: 13, tipo: "data", valor: (c) => data(c.d?.nf_data_emissao) },
  { grupo: "Identificação", titulo: "Descrição", largura: 60, tipo: "texto", valor: (c) => c.t.descricao },
  // Datas e competência
  { grupo: "Datas", titulo: "Vencimento", largura: 13, tipo: "data", valor: (c) => data(c.t.venc_original) },
  { grupo: "Datas", titulo: "Data prevista de pagamento", largura: 15, tipo: "data", valor: (c) => data(c.t.data_pagamento) },
  { grupo: "Datas", titulo: "Data do pagamento", largura: 13, tipo: "data", valor: (c) => data(c.t.status === "pago" || c.t.baixas.length ? c.t.pago_em : null) },
  { grupo: "Datas", titulo: "Situação do vencimento", largura: 14, tipo: "texto", valor: situacaoDoVencimento },
  {
    grupo: "Datas", titulo: "Dias em atraso", largura: 10, tipo: "inteiro",
    valor: (c) => (c.t.status !== "pago" && c.t.data_pagamento && c.t.data_pagamento < c.hoje ? diasEntre(c.t.data_pagamento, c.hoje) : null),
  },
  { grupo: "Datas", titulo: "TRI", largura: 7, tipo: "texto", valor: (c) => trimestreDe(dataEfetiva(c.l, c.hoje)) },
  { grupo: "Datas", titulo: "Competência", largura: 12, tipo: "texto", valor: (c) => competencia(c.d?.competencia ?? null) },
  // Valores, retenções e saldo
  { grupo: "Valores", titulo: "Débito", largura: 15, tipo: "moeda", valor: (c) => (colunaDoValor(c.l, null).coluna === "debito" ? c.l.valor.conta : null) },
  { grupo: "Valores", titulo: "Crédito", largura: 15, tipo: "moeda", valor: (c) => (colunaDoValor(c.l, null).coluna === "credito" ? c.l.valor.conta : null) },
  { grupo: "Valores", titulo: "Valor bruto", largura: 15, tipo: "moeda", valor: (c) => c.t.valor },
  ...RETIDOS_COM_COLUNA.map<Coluna>((i) => ({ grupo: "Valores", titulo: NOME_IMPOSTO[i], largura: 13, tipo: "moeda", valor: (c) => c.retido[i] || null })),
  // Soma também o ajuste sem NF (decisão 286), que não tem coluna própria.
  { grupo: "Valores", titulo: "Total retido", largura: 14, tipo: "moeda", valor: (c) => r2(IMPOSTOS.reduce((s, i) => s + c.retido[i], 0)) || null },
  { grupo: "Valores", titulo: "Retenção", largura: 12, tipo: "texto", valor: (c) => (IMPOSTOS.some((i) => c.retido[i]) ? (c.retencaoPrevista ? "Prevista" : "Retida") : "") },
  { grupo: "Valores", titulo: "Juros", largura: 12, tipo: "moeda", valor: (c) => c.d?.juros || null },
  { grupo: "Valores", titulo: "Valor pago (líquido)", largura: 15, tipo: "moeda", valor: (c) => r2(c.t.baixas.reduce((s, b) => s + b.movimentado, 0)) || (c.t.status === "pago" ? c.t.valor : null) },
  { grupo: "Valores", titulo: "Baixado (líquido + retidos)", largura: 16, tipo: "moeda", valor: (c) => c.t.baixado || (c.t.status === "pago" ? c.t.valor : null) },
  // Com o sinal da tela (decisão 081, 8a): o estorno de verba é dinheiro que
  // volta e abate o "Em aberto". Assim a SOMA da coluna bate com a faixa.
  {
    grupo: "Valores", titulo: "Saldo em aberto", largura: 15, tipo: "moeda",
    valor: (c) => (c.t.status === "pago" ? 0 : (c.t.origem === "pp_devolucao_verba" ? -1 : 1) * Math.max(0, r2(c.t.valor - c.t.baixado))),
  },
  { grupo: "Valores", titulo: "Status", largura: 20, tipo: "texto", valor: (c) => statusDaLinha(c.l) },
  // Vínculos
  { grupo: "Vínculos", titulo: "Empresa", largura: 18, tipo: "texto", valor: (c) => c.d?.empresa.nome ?? c.l.empresa ?? "" },
  {
    grupo: "Vínculos", titulo: "Regional (REG)", largura: 18, tipo: "texto",
    valor: (c) => juntarRateio(c.l.rateio).map((p) => (p.percentual === 100 ? p.regional : `${p.regional} ${String(p.percentual).replace(".", ",")}%`)).join(" · "),
  },
  {
    grupo: "Vínculos", titulo: "Centro de custo", largura: 26, tipo: "texto",
    valor: (c) => (c.l.centro.tipo === "plano" ? c.l.centro.rotulo : c.l.centro.tipo === "definir_na_baixa" ? "Definir na baixa" : ""),
  },
  {
    grupo: "Vínculos", titulo: "Subtipo", largura: 26, tipo: "texto",
    valor: (c) => (c.l.centro.tipo === "plano" && c.l.centro.completo !== c.l.centro.rotulo ? c.l.centro.completo.slice(c.l.centro.rotulo.length + 3) : ""),
  },
  { grupo: "Vínculos", titulo: "Job", largura: 14, tipo: "texto", valor: (c) => c.d?.job?.codigo ?? "" },
  { grupo: "Vínculos", titulo: "Nome do job", largura: 40, tipo: "texto", valor: (c) => c.d?.job?.nome ?? "" },
  { grupo: "Vínculos", titulo: "Cliente", largura: 28, tipo: "texto", valor: (c) => c.d?.job?.cliente ?? "" },
  { grupo: "Vínculos", titulo: "Marca", largura: 24, tipo: "texto", valor: (c) => c.d?.job?.marca ?? "" },
  { grupo: "Vínculos", titulo: "Categoria", largura: 14, tipo: "texto", valor: (c) => c.d?.job?.categoria ?? "" },
  { grupo: "Vínculos", titulo: "Serviço", largura: 16, tipo: "texto", valor: (c) => c.d?.job?.servico ?? "" },
  { grupo: "Vínculos", titulo: "Trimestre do job", largura: 11, tipo: "texto", valor: (c) => c.d?.job?.trimestre ?? "" },
  // Fornecedor
  { grupo: "Fornecedor", titulo: "Fornecedor", largura: 34, tipo: "texto", valor: (c) => c.d?.fornecedor?.nome ?? (c.t.fornecedor_nome === "—" ? "" : c.t.fornecedor_nome) },
  { grupo: "Fornecedor", titulo: "CPF/CNPJ", largura: 20, tipo: "texto", valor: (c) => c.d?.fornecedor?.cpf_cnpj ?? "" },
  { grupo: "Fornecedor", titulo: "Razão social", largura: 40, tipo: "texto", valor: (c) => c.d?.fornecedor?.razao_social ?? "" },
  // Pagamento
  { grupo: "Pagamento", titulo: "Forma prevista", largura: 16, tipo: "texto", valor: (c) => forma(c.t.forma_prevista) },
  { grupo: "Pagamento", titulo: "Forma de pagamento", largura: 16, tipo: "texto", valor: (c) => forma(c.t.forma_pagamento) },
  { grupo: "Pagamento", titulo: "Conta prevista", largura: 18, tipo: "texto", valor: (c) => c.d?.conta_prevista ?? "" },
  { grupo: "Pagamento", titulo: "Conta do pagamento", largura: 18, tipo: "texto", valor: (c) => c.t.conta_nome ?? "" },
  { grupo: "Pagamento", titulo: "Remessa Santander", largura: 26, tipo: "texto", valor: (c) => c.d?.remessa ?? (c.t.em_remessa ? "Enviada" : "") },
  { grupo: "Pagamento", titulo: "Conciliado", largura: 11, tipo: "texto", valor: (c) => simNao(c.d?.conciliado) },
  { grupo: "Pagamento", titulo: "Dados bancários", largura: 36, tipo: "texto", valor: (c) => dadosBancarios(c.d?.fornecedor ?? null) },
  { grupo: "Pagamento", titulo: "PIX", largura: 36, tipo: "texto", valor: (c) => pix(c.d?.fornecedor ?? null) },
  // Só quando a data foi repactuada: o banco grava a primeira data em todo
  // título, e igual à prevista ela só repetiria a coluna.
  {
    grupo: "Pagamento", titulo: "Primeira data prevista", largura: 15, tipo: "data",
    valor: (c) => (c.t.data_pagamento_primeira && c.t.data_pagamento_primeira !== c.t.data_pagamento ? data(c.t.data_pagamento_primeira) : null),
  },
  { grupo: "Pagamento", titulo: "Pagamento fora do cadastro", largura: 36, tipo: "texto", valor: (c) => c.d?.fora_do_cadastro ?? "" },
  // Auditoria
  { grupo: "Auditoria", titulo: "Solicitante", largura: 26, tipo: "texto", valor: (c) => c.d?.solicitante ?? "" },
  { grupo: "Auditoria", titulo: "GP responsável", largura: 26, tipo: "texto", valor: (c) => c.d?.job?.gp ?? "" },
  { grupo: "Auditoria", titulo: "Produtor responsável", largura: 26, tipo: "texto", valor: (c) => c.d?.job?.produtor ?? "" },
  { grupo: "Auditoria", titulo: "Aprovado por", largura: 26, tipo: "texto", valor: (c) => c.d?.aprovado_por ?? "" },
  { grupo: "Auditoria", titulo: "Aprovado em", largura: 13, tipo: "data", valor: (c) => data(c.d?.aprovado_em) },
  { grupo: "Auditoria", titulo: "Criado em", largura: 13, tipo: "data", valor: (c) => data(c.d?.criado_em) },
  { grupo: "Auditoria", titulo: "Observações", largura: 48, tipo: "texto", valor: (c) => c.d?.observacoes ?? "" },
];

/** Tons claros por grupo, só no cabeçalho: ajudam a achar o bloco. */
const COR_DO_GRUPO: Record<string, string> = {
  Identificação: "FFF3F3F2",
  Datas: "FFEFF4FB",
  Valores: "FFEEF6F1",
  Vínculos: "FFFBF3EA",
  Fornecedor: "FFF4F0FA",
  Pagamento: "FFF4F0FA",
  Auditoria: "FFF1F1F1",
};

/** Contas_a_Pagar_Califa_2026-12-04_1530.xlsx, na hora de Brasília. */
export function nomeDoArquivo(agora = new Date()): string {
  const p = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(agora);
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return `Contas_a_Pagar_Califa_${v("year")}-${v("month")}-${v("day")}_${v("hour")}${v("minute")}.xlsx`;
}

export const TOTAL_DE_COLUNAS = COLUNAS.length;

/** Monta o arquivo; devolve o binário e o nome. Quem chama baixa. */
export async function montarPlanilhaDeContasAPagar(e: {
  linhas: Linha[];
  detalhes: Record<string, DetalheParaExportar>;
  retencaoDaAprovacao: Record<string, Partial<Record<string, number>>>;
  filtros: FiltroDaExportacao[];
  hoje: string;
  quem: string;
}): Promise<{ arquivo: Blob; nome: string }> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Califa ERP";
  wb.created = new Date();
  const ws = wb.addWorksheet("Contas a Pagar", { views: [{ state: "frozen", ySplit: 1 }] });

  ws.columns = COLUNAS.map((c) => ({ header: c.titulo, width: c.largura }));
  const cab = ws.getRow(1);
  cab.font = { bold: true, color: { argb: "FF282828" } };
  cab.alignment = { vertical: "middle", wrapText: true };
  cab.height = 30;
  COLUNAS.forEach((c, i) => {
    const cell = cab.getCell(i + 1);
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COR_DO_GRUPO[c.grupo] ?? "FFF3F3F2" } };
    cell.border = { bottom: { style: "thin", color: { argb: "FFBDBDBD" } } };
  });

  for (const l of e.linhas) {
    const t = l.t as TituloRow;
    const { soma, prevista } = retencoes(t, e.retencaoDaAprovacao[t.id] as Record<string, number> | undefined);
    const ctx: Contexto = { l, t, d: e.detalhes[l.chave], hoje: e.hoje, retido: soma, retencaoPrevista: prevista };
    const row = ws.addRow(COLUNAS.map((c) => {
      const v = c.valor(ctx);
      return v === "" ? null : v;
    }));
    COLUNAS.forEach((c, i) => {
      const cell = row.getCell(i + 1);
      if (c.tipo === "moeda") cell.numFmt = FORMATO_MOEDA;
      else if (c.tipo === "data") cell.numFmt = FORMATO_DATA;
      else if (c.tipo === "inteiro") cell.numFmt = "0";
    });
  }
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: e.linhas.length + 1, column: COLUNAS.length } };

  // Largura pelo conteúdo: o maior texto da coluna (cabeçalho incluído),
  // com piso e teto — a descrição de 500 caracteres não vira uma coluna de
  // 500. Data e dinheiro têm largura conhecida.
  COLUNAS.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    let maior = 0;
    col.eachCell({ includeEmpty: false }, (cell, linha) => {
      if (linha === 1) return;
      const v = cell.value;
      const n = v instanceof Date ? 10 : typeof v === "number" ? (c.tipo === "moeda" ? 4 + v.toFixed(2).length + Math.floor(Math.abs(Math.trunc(v)).toString().length / 3) : String(v).length) : String(v ?? "").length;
      if (n > maior) maior = n;
    });
    const cabecalho = Math.min(c.titulo.length, 18); // o cabeçalho quebra linha
    col.width = Math.max(8, Math.min(60, Math.max(maior, cabecalho) + 2));
  });

  // Aba de conferência: quando, quem, os filtros e os totais das linhas
  // exportadas. Os totais vão como NÚMERO, já somados: com fórmula, leitores
  // que não recalculam mostravam a célula vazia, e o ExcelJS não grava o
  // resultado zero junto da fórmula (o total do crédito sem estorno saía
  // em branco).
  const info = wb.addWorksheet("Sobre a exportação");
  info.columns = [{ width: 30 }, { width: 70 }];
  const ultima = e.linhas.length + 1;
  const indice = (titulo: string) => COLUNAS.findIndex((c) => c.titulo === titulo) + 1;
  const total = (titulo: string) => {
    const col = indice(titulo);
    let soma = 0;
    for (let i = 2; i <= ultima; i++) {
      const v = ws.getRow(i).getCell(col).value;
      if (typeof v === "number") soma += v;
    }
    return { total: r2(soma) };
  };
  const linhasInfo: Array<[string, string | number | { total: number }]> = [
    ["Relatório", "Contas a Pagar · Títulos a Pagar"],
    ["Gerado em", new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date())],
    ["Gerado por", e.quem],
    ["Títulos", e.linhas.length],
    ...e.filtros.map((f) => [f.rotulo, f.valor] as [string, string]),
    ["Total do débito", total("Débito")],
    ["Total do crédito", total("Crédito")],
    ["Total do saldo em aberto", total("Saldo em aberto")],
  ];
  for (const [k, v] of linhasInfo) {
    const r = info.addRow([k, typeof v === "object" ? v.total : v]);
    r.getCell(1).font = { bold: true };
    if (typeof v === "object") r.getCell(2).numFmt = FORMATO_MOEDA;
    r.getCell(2).alignment = { horizontal: "left", wrapText: true };
  }

  const buffer = await wb.xlsx.writeBuffer();
  return {
    arquivo: new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    nome: nomeDoArquivo(),
  };
}

/** Baixa o arquivo no navegador. */
export function baixarArquivo(arquivo: Blob, nome: string): void {
  const url = URL.createObjectURL(arquivo);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
