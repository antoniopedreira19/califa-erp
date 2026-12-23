/**
 * As visões de Contas a Pagar (decisão 328): o catálogo de campos, os filtros
 * e as visões do sistema. Só regra, sem React — o teste está ao lado.
 *
 * Uma visão é o conjunto salvo com nome: as colunas na ordem, os filtros, o
 * funil dos títulos das colunas, os títulos por página e o modo. As do sistema
 * moram aqui e ninguém edita; as da pessoa, em `visoes_grid`.
 *
 * "Atrasados" e "Vencendo" contam pelo VENCIMENTO (Gustavo, 17/12/2026); o
 * título sem vencimento usa a data prevista, como o "venceu há X dias".
 */

import { filtroAtivo } from "@/lib/calculos/filtro-de-coluna";
import { formatBRL } from "@/lib/format";
import { formaPagamentoLabel, situacaoVerbaLabel } from "@/lib/types";
import {
  dataEfetiva,
  juntarRateio,
  r2,
  siglaDaRegional,
  situacaoDaData,
  somaDias,
  trimestreDe,
} from "@/lib/financeiro/planilha-de-titulos";
import { ROTULO_DO_STATUS, rotuloDoCentro } from "@/components/financeiro/planilha-de-titulos/colunas";
import {
  configDaVisaoSchema,
  type CondicaoDaVisao,
  type ConfigDaVisao,
  type FiltroDeData,
  type FiltrosDaVisao,
  type OperadorDoFiltro,
} from "@/lib/validations/visao-do-grid";
import type { Linha } from "../../conciliacao/linhas-da-aba";
import type { TituloRow } from "../titulos-pagar-list";

// ---------------------------------------------------------------------------
// Os campos
// ---------------------------------------------------------------------------

export type TipoDoCampo = "data" | "numero" | "valor" | "texto" | "outros";

export const TIPOS_DE_CAMPO: Array<{ tipo: TipoDoCampo; rotulo: string }> = [
  { tipo: "data", rotulo: "Data" },
  { tipo: "numero", rotulo: "Número" },
  { tipo: "valor", rotulo: "Valor" },
  { tipo: "texto", rotulo: "Texto" },
  { tipo: "outros", rotulo: "Outros" },
];

export function rotuloDoTipo(tipo: TipoDoCampo): string {
  return TIPOS_DE_CAMPO.find((t) => t.tipo === tipo)!.rotulo;
}

export interface Campo {
  chave: string;
  rotulo: string;
  tipo: TipoDoCampo;
  /** Em px. Na Descrição é o mínimo: ela absorve a sobra. */
  largura: number;
  /** Não desliga: sem o valor a pagar, a linha não serve para dar baixa. */
  fixo: boolean;
  /** Coluna que a planilha já desenha (`PlanilhaDeTitulos`). As outras são
   *  texto, com o `mostrar` daqui. */
  daPlanilha: boolean;
  /** Só a Base Completa oferece (decisão 355): em Títulos a Pagar viria sempre vazio. */
  soNaBase: boolean;
  /** A cor do selo, quando a célula é um selo (a Situação). */
  selo?: (l: Linha) => string;
  ler: (l: Linha, hoje: string) => string | number | null;
}

const ORIGENS: Record<string, string> = {
  pp: "PP",
  avulso: "Avulso",
  folha: "People",
  recorrencia: "Recorrência",
  desembolso: "Desembolso",
  pp_devolucao_verba: "Estorno de verba",
  fatura_cartao: "Fatura de cartão",
};

/** A lista de Contas a Pagar só monta linhas a pagar. */
export function tituloDe(l: Linha): TituloRow {
  return l.t as TituloRow;
}

const semTraco = (s: string | null | undefined) => (!s || s === "—" ? null : s);

/** O que já foi pago e o que falta somam sempre o valor do título: o pago
 *  com desconto não deixa saldo. O estorno de verba abate (decisão 081). */
export function valorDoTitulo(t: TituloRow): number {
  return t.origem === "pp_devolucao_verba" ? -t.valor : t.valor;
}
export function pagoDoTitulo(t: TituloRow): number {
  const pago = t.status === "pago" ? t.valor : Math.min(t.baixado, t.valor);
  return t.origem === "pp_devolucao_verba" ? -pago : pago;
}
export function abertoDoTitulo(t: TituloRow): number {
  return r2(valorDoTitulo(t) - pagoDoTitulo(t));
}

/**
 * Os totais do rodapé. O item pago no cartão fica fora: quem sai da conta é a
 * fatura, que já está na lista como título — somar os dois contaria o mesmo
 * dinheiro duas vezes.
 */
export function totaisDosTitulos(titulos: TituloRow[]): { total: number; pago: number; aberto: number } {
  const somam = titulos.filter((t) => t.forma_pagamento !== "cartao_credito");
  const soma = (f: (t: TituloRow) => number) => r2(somam.reduce((s, t) => s + f(t), 0));
  return { total: soma(valorDoTitulo), pago: soma(pagoDoTitulo), aberto: soma(abertoDoTitulo) };
}

type Def = Omit<Campo, "fixo" | "daPlanilha" | "soNaBase"> & { fixo?: true; daPlanilha?: true; soNaBase?: true };

const DEFINICOES: Def[] = [
  // Data
  { chave: "vencimento", rotulo: "Data de vencimento", tipo: "data", largura: 114, daPlanilha: true, ler: (l) => l.vencimento },
  { chave: "data", rotulo: "Data prevista", tipo: "data", largura: 122, daPlanilha: true, ler: (l) => l.pagoEm ?? l.dataPrevista },
  { chave: "pagamento", rotulo: "Data de pagamento", tipo: "data", largura: 118, ler: (l) => l.pagoEm },
  { chave: "prevista_original", rotulo: "Primeira data prevista", tipo: "data", largura: 122, ler: (l) => tituloDe(l).data_pagamento_primeira ?? tituloDe(l).data_pagamento },
  { chave: "emissao_nf", rotulo: "Emissão da NF", tipo: "data", largura: 112, ler: (l) => tituloDe(l).visao.emissao_nf },
  { chave: "aprovado_em", rotulo: "Data de aprovação", tipo: "data", largura: 114, ler: (l) => tituloDe(l).visao.aprovado_em },
  { chave: "criado_em", rotulo: "Data de criação", tipo: "data", largura: 112, ler: (l) => tituloDe(l).visao.criado_em },
  // Número
  {
    chave: "dias_atraso", rotulo: "Dias em atraso", tipo: "numero", largura: 98,
    ler: (l, hoje) => {
      const s = situacaoDaData(l, hoje);
      return s.tipo === "vencido" ? s.dias : null;
    },
  },
  { chave: "parcela", rotulo: "Número da parcela", tipo: "numero", largura: 100, ler: (l) => tituloDe(l).parcela_numero },
  { chave: "parcelas", rotulo: "Total de parcelas", tipo: "numero", largura: 100, ler: (l) => tituloDe(l).parcela_total },
  { chave: "baixas", rotulo: "Quantidade de baixas", tipo: "numero", largura: 112, ler: (l) => tituloDe(l).baixas.length },
  // Valor
  { chave: "debito", rotulo: "Débito", tipo: "valor", largura: 116, fixo: true, daPlanilha: true, ler: (l) => (l.entra ? null : l.valor.conta) },
  { chave: "credito", rotulo: "Crédito", tipo: "valor", largura: 110, daPlanilha: true, ler: (l) => (l.entra ? l.valor.conta : null) },
  { chave: "valor_bruto", rotulo: "Valor bruto", tipo: "valor", largura: 116, ler: (l) => tituloDe(l).valor },
  { chave: "retido", rotulo: "Retido na fonte", tipo: "valor", largura: 112, ler: (l) => r2(l.valor.retencoes.reduce((s, x) => s + Math.abs(x.valor), 0)) || null },
  { chave: "valor_pago", rotulo: "Valor pago", tipo: "valor", largura: 116, ler: (l) => Math.abs(pagoDoTitulo(tituloDe(l))) || null },
  { chave: "em_aberto", rotulo: "Valor em aberto", tipo: "valor", largura: 116, ler: (l) => Math.abs(abertoDoTitulo(tituloDe(l))) || null },
  { chave: "juros", rotulo: "Juros e multa", tipo: "valor", largura: 106, ler: (l) => tituloDe(l).visao.juros || null },
  // Texto
  { chave: "descricao", rotulo: "Descrição", tipo: "texto", largura: 200, daPlanilha: true, ler: (l) => l.descricao },
  { chave: "documento", rotulo: "Documento", tipo: "texto", largura: 124, ler: (l) => tituloDe(l).visao.documento },
  { chave: "nf", rotulo: "Número da NF", tipo: "texto", largura: 108, ler: (l) => tituloDe(l).nf_numero },
  { chave: "job_nome", rotulo: "Nome do job", tipo: "texto", largura: 190, ler: (l) => semTraco(tituloDe(l).job_nome) },
  { chave: "observacoes", rotulo: "Observações", tipo: "texto", largura: 190, ler: (l) => tituloDe(l).visao.observacoes },
  // Outros
  { chave: "contraparte", rotulo: "Fornecedor", tipo: "outros", largura: 156, daPlanilha: true, ler: (l) => semTraco(l.contraparte) },
  { chave: "cliente", rotulo: "Cliente", tipo: "outros", largura: 156, ler: (l) => tituloDe(l).visao.cliente },
  { chave: "projeto", rotulo: "Projeto", tipo: "outros", largura: 156, ler: (l) => tituloDe(l).visao.projeto },
  { chave: "job", rotulo: "Job", tipo: "outros", largura: 100, daPlanilha: true, ler: (l) => l.job?.codigo ?? null },
  { chave: "centro", rotulo: "Centro de Custo", tipo: "outros", largura: 156, daPlanilha: true, ler: (l) => rotuloDoCentro(l) },
  { chave: "tri", rotulo: "Trimestre", tipo: "outros", largura: 58, daPlanilha: true, ler: (l, hoje) => trimestreDe(dataEfetiva(l, hoje)) },
  { chave: "empresa", rotulo: "Empresa", tipo: "outros", largura: 130, daPlanilha: true, ler: (l) => l.empresa },
  {
    chave: "reg", rotulo: "Regional", tipo: "outros", largura: 64, daPlanilha: true,
    ler: (l) => {
      const partes = juntarRateio(l.rateio);
      return partes.length === 0 ? null : partes.length === 1 ? siglaDaRegional(partes[0].regional) : "TD";
    },
  },
  {
    chave: "status", rotulo: "Status", tipo: "outros", largura: 100, daPlanilha: true,
    ler: (l) => (l.situacaoDaVerba ? situacaoVerbaLabel(l.situacaoDaVerba) : ROTULO_DO_STATUS[l.status]),
  },
  { chave: "origem", rotulo: "Origem", tipo: "outros", largura: 116, ler: (l) => ORIGENS[tituloDe(l).origem] ?? null },
  {
    chave: "forma", rotulo: "Forma de pagamento", tipo: "outros", largura: 124,
    ler: (l) => {
      const f = tituloDe(l).forma_pagamento ?? tituloDe(l).forma_prevista;
      return f ? formaPagamentoLabel(f) : null;
    },
  },
  { chave: "conta", rotulo: "Conta bancária", tipo: "outros", largura: 130, ler: (l) => semTraco(tituloDe(l).conta_nome) },
  { chave: "solicitante", rotulo: "Solicitante", tipo: "outros", largura: 156, ler: (l) => tituloDe(l).visao.solicitante },
  { chave: "aprovado_por", rotulo: "Aprovado por", tipo: "outros", largura: 156, ler: (l) => tituloDe(l).visao.aprovado_por },
  { chave: "urgente", rotulo: "Urgente", tipo: "outros", largura: 84, ler: (l) => (tituloDe(l).urgente ? "Sim" : "Não") },
  // Só na Base Completa (decisão 355): o que acontece antes e fora do título.
  {
    chave: "situacao", rotulo: "Situação", tipo: "outros", largura: 118, soNaBase: true,
    ler: (l) => ROTULO_DA_SITUACAO[situacaoNaBase(tituloDe(l))],
    selo: (l) => TOM_DA_SITUACAO[situacaoNaBase(tituloDe(l))],
  },
  { chave: "enviado_em", rotulo: "Envio ao financeiro", tipo: "data", largura: 118, soNaBase: true, ler: (l) => tituloDe(l).visao.enviado_em },
  { chave: "encerrado_em", rotulo: "Data da rejeição ou cancelamento", tipo: "data", largura: 136, soNaBase: true, ler: (l) => tituloDe(l).visao.encerrado_em },
  { chave: "encerrado_por", rotulo: "Rejeitado ou cancelado por", tipo: "outros", largura: 156, soNaBase: true, ler: (l) => tituloDe(l).visao.encerrado_por },
  { chave: "motivo", rotulo: "Motivo da rejeição ou cancelamento", tipo: "texto", largura: 220, soNaBase: true, ler: (l) => tituloDe(l).visao.motivo },
];

export const CAMPOS: Campo[] = DEFINICOES.map((d) => ({ ...d, fixo: !!d.fixo, daPlanilha: !!d.daPlanilha, soNaBase: !!d.soNaBase }));

// ---------------------------------------------------------------------------
// A situação na Base Completa (decisão 355)
// ---------------------------------------------------------------------------

/** Onde o lançamento está: antes do título (em avaliação), fora dele
 *  (rejeitado, cancelado) ou no título (a pagar, parcial, pago, no cartão). */
export type SituacaoNaBase = "em_avaliacao" | "a_pagar" | "parcial" | "pago" | "no_cartao" | "rejeitado" | "cancelado";

export const ROTULO_DA_SITUACAO: Record<SituacaoNaBase, string> = {
  em_avaliacao: "Em avaliação",
  a_pagar: "A pagar",
  parcial: "Parcial",
  pago: "Pago",
  no_cartao: "No cartão",
  rejeitado: "Rejeitado",
  cancelado: "Cancelado",
};

const TOM_DA_SITUACAO: Record<SituacaoNaBase, string> = {
  em_avaliacao: "border-sky-200 bg-sky-50 text-sky-700",
  a_pagar: "border-amber-200 bg-[#fffbeb] text-[#92400e]",
  parcial: "border-sky-200 bg-sky-50 text-sky-700",
  pago: "border-emerald-200 bg-emerald-50 text-emerald-700",
  no_cartao: "border-violet-200 bg-violet-50 text-violet-700",
  rejeitado: "border-red-200 bg-red-50 text-[#b3323c]",
  cancelado: "border-border bg-muted text-muted-foreground",
};

export function situacaoNaBase(t: TituloRow): SituacaoNaBase {
  if (t.visao.situacao) return t.visao.situacao;
  if (t.status === "pago") return t.forma_pagamento === "cartao_credito" ? "no_cartao" : "pago";
  if (t.forma_pagamento === "cartao_credito") return "no_cartao";
  return t.baixado > 0.004 ? "parcial" : "a_pagar";
}

/** O botão de Situação da Base. */
export function casaNaBase(t: TituloRow, status: FiltrosDaVisao["status"]): boolean {
  const s = situacaoNaBase(t);
  switch (status) {
    case "todos":
      return true;
    case "em_avaliacao":
      return s === "em_avaliacao";
    case "a_pagar":
      return s === "a_pagar" || s === "parcial";
    case "parcial":
      return s === "parcial";
    case "pago":
      return s === "pago" || s === "no_cartao";
    case "recusados":
      return s === "rejeitado" || s === "cancelado";
    default:
      return false;
  }
}

/** Os totais da Base: cada linha cai numa caixa só, e as caixas somam o total.
 *  O item pago no cartão fica fora pelo mesmo motivo do rodapé de Títulos a
 *  Pagar: quem sai da conta é a fatura, que também está na lista. */
export function totaisDaBase(titulos: TituloRow[]) {
  const r = { total: 0, pago: 0, aPagar: 0, emAvaliacao: 0, recusado: 0 };
  for (const t of titulos) {
    if (t.forma_pagamento === "cartao_credito") continue;
    const s = situacaoNaBase(t);
    const v = valorDoTitulo(t);
    r.total += v;
    if (s === "em_avaliacao") r.emAvaliacao += v;
    else if (s === "rejeitado" || s === "cancelado") r.recusado += v;
    else {
      r.pago += pagoDoTitulo(t);
      r.aPagar += abertoDoTitulo(t);
    }
  }
  return { total: r2(r.total), pago: r2(r.pago), aPagar: r2(r.aPagar), emAvaliacao: r2(r.emAvaliacao), recusado: r2(r.recusado) };
}

const POR_CHAVE = new Map(CAMPOS.map((c) => [c.chave, c]));
/** As chaves que saem da tela já passaram por `normalizarConfig`. */
export function campo(chave: string): Campo {
  return POR_CHAVE.get(chave)!;
}

export function dataBR(iso: string): string {
  return iso.slice(0, 10).split("-").reverse().join("/");
}

/** O que a célula (ou o card) mostra. */
export function mostrar(c: Campo, l: Linha, hoje: string): string {
  const v = c.ler(l, hoje);
  if (v === null || v === "") return "—";
  if (c.tipo === "data") return dataBR(String(v));
  if (c.tipo === "valor") return formatBRL(Number(v));
  return String(v);
}

/** As colunas da lista antes das visões, na mesma ordem. */
export const COLUNAS_PADRAO = [
  "vencimento", "data", "credito", "debito", "descricao", "contraparte", "job", "centro", "tri", "empresa", "reg", "status",
];

// ---------------------------------------------------------------------------
// Os filtros
// ---------------------------------------------------------------------------

export const ROTULO_OPERADOR: Record<OperadorDoFiltro, string> = {
  entre: "está entre",
  igual: "é igual a",
  antes: "é antes de",
  depois: "é depois de",
  maior: "é maior que",
  menor: "é menor que",
  contem: "contém",
  nao_contem: "não contém",
  diferente: "é diferente de",
  vazio: "está vazio",
  preenchido: "está preenchido",
};

export const OPERADORES: Record<TipoDoCampo, OperadorDoFiltro[]> = {
  data: ["entre", "igual", "antes", "depois", "vazio", "preenchido"],
  numero: ["igual", "maior", "menor", "entre", "vazio", "preenchido"],
  valor: ["maior", "menor", "entre", "igual", "vazio", "preenchido"],
  texto: ["contem", "nao_contem", "igual", "vazio", "preenchido"],
  outros: ["igual", "diferente", "vazio", "preenchido"],
};

export const DATA_VAZIA: FiltroDeData = { op: "entre", de: "", ate: "" };
export const FILTROS_PADRAO: FiltrosDaVisao = {
  status: "a_pagar",
  origem: "todas",
  periodo: null,
  documento: "",
  fornecedor: null,
  cliente: null,
  projeto: null,
  pagamento: DATA_VAZIA,
  vencimento: DATA_VAZIA,
  condicoes: [],
};

export function semValor(op: OperadorDoFiltro): boolean {
  return op === "vazio" || op === "preenchido";
}
export function dataAtiva(f: FiltroDeData): boolean {
  return semValor(f.op) || f.de !== "" || (f.op === "entre" && f.ate !== "");
}
export function condicaoAtiva(c: CondicaoDaVisao): boolean {
  return semValor(c.op) || c.a.trim() !== "" || (c.op === "entre" && c.b.trim() !== "");
}

interface Periodo {
  chave: string;
  rotulo: string;
  /** Em aberto conta pelo vencimento; pago, pelo dia do pagamento. */
  base: "vencimento" | "pagamento";
  intervalo: (hoje: string) => { de: string; ate: string };
}

function mesDe(hoje: string): { de: string; ate: string } {
  const [a, m] = hoje.split("-").map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return { de: `${hoje.slice(0, 7)}-01`, ate: `${hoje.slice(0, 7)}-${String(ultimo).padStart(2, "0")}` };
}

export const PERIODOS: Periodo[] = [
  { chave: "atrasados", rotulo: "Atrasados", base: "vencimento", intervalo: (h) => ({ de: "", ate: somaDias(h, -1) }) },
  { chave: "hoje", rotulo: "Vencendo hoje", base: "vencimento", intervalo: (h) => ({ de: h, ate: h }) },
  { chave: "7", rotulo: "Vencendo em 7 dias", base: "vencimento", intervalo: (h) => ({ de: h, ate: somaDias(h, 7) }) },
  { chave: "30", rotulo: "Vencendo em 30 dias", base: "vencimento", intervalo: (h) => ({ de: h, ate: somaDias(h, 30) }) },
  { chave: "mes", rotulo: "Vencendo este mês", base: "vencimento", intervalo: mesDe },
  { chave: "pagos7", rotulo: "Pagos em 7 dias", base: "pagamento", intervalo: (h) => ({ de: somaDias(h, -7), ate: h }) },
  { chave: "pagosmes", rotulo: "Pagos este mês", base: "pagamento", intervalo: mesDe },
];
const periodoDe = (chave: string | null) => PERIODOS.find((p) => p.chave === chave) ?? null;

/** O período rápido traz o status junto: pago não vence, e em aberto não tem
 *  dia de pagamento. */
export function comPeriodo(f: FiltrosDaVisao, chave: string | null): FiltrosDaVisao {
  const p = periodoDe(chave);
  if (!p) return { ...f, periodo: null };
  return { ...f, periodo: p.chave, status: p.base === "pagamento" ? "pago" : "a_pagar" };
}

export function comStatus(f: FiltrosDaVisao, status: FiltrosDaVisao["status"]): FiltrosDaVisao {
  return { ...f, status };
}

/**
 * O período que está valendo. Com um Status que não combina (Atrasados em
 * "Pagos"), ele fica suspenso, não apagado: voltando para "A pagar", a visão
 * volta a mostrar só os atrasados. Até 17/12/2026 ele se perdia, e a visão
 * "* Atrasados" mostrava todos os títulos em aberto.
 */
export function periodoValendo(f: FiltrosDaVisao): Periodo | null {
  const p = periodoDe(f.periodo);
  if (!p) return null;
  const combina = p.base === "pagamento" ? f.status === "pago" : f.status === "a_pagar" || f.status === "parcial";
  return combina ? p : null;
}

export function normalizar(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** "1.234,56", "1234,56" e "1234.56" são o mesmo número; "1.234" é mil. */
export function lerNumero(s: string): number {
  const t = s.trim();
  if (t.includes(",")) return Number(t.replace(/\./g, "").replace(",", "."));
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) return Number(t.replace(/\./g, ""));
  return Number(t);
}

export function testar(v: string | number | null, tipo: TipoDoCampo, op: OperadorDoFiltro, a: string, b: string): boolean {
  const vazio = v === null || v === "";
  if (op === "vazio") return vazio;
  if (op === "preenchido") return !vazio;
  if (op === "nao_contem") return vazio || !normalizar(String(v)).includes(normalizar(a.trim()));
  if (op === "diferente") return vazio || normalizar(String(v)) !== normalizar(a);
  if (vazio) return false;
  if (op === "contem") return normalizar(String(v)).includes(normalizar(a.trim()));
  if (tipo === "data") {
    const d = String(v).slice(0, 10);
    if (op === "igual") return d === a;
    if (op === "antes") return d < a;
    if (op === "depois") return d > a;
    return (!a || d >= a) && (!b || d <= b);
  }
  if (tipo === "valor" || tipo === "numero") {
    const n = Number(v);
    if (op === "igual") return Math.abs(n - lerNumero(a)) < 0.005;
    if (op === "maior") return n > lerNumero(a);
    if (op === "menor") return n < lerNumero(a);
    return (!a || n >= lerNumero(a)) && (!b || n <= lerNumero(b));
  }
  return normalizar(String(v)) === normalizar(a.trim());
}

/** Os filtros da visão, menos Status e Origem: esses dependem do título e
 *  ficam com os botões da lista. */
export function passaNosFiltros(l: Linha, f: FiltrosDaVisao, hoje: string): boolean {
  const p = periodoValendo(f);
  if (p) {
    const { de, ate } = p.intervalo(hoje);
    const d = p.base === "pagamento" ? l.pagoEm : (l.vencimento ?? l.dataPrevista);
    if (!testar(d, "data", "entre", de, ate)) return false;
  }
  const doc = normalizar(f.documento.trim());
  if (doc) {
    const t = tituloDe(l);
    if (![t.visao.documento, t.origem_label, t.nf_numero].some((x) => x && normalizar(x).includes(doc))) return false;
  }
  if (f.fornecedor && l.contraparte !== f.fornecedor) return false;
  if (f.cliente && tituloDe(l).visao.cliente !== f.cliente) return false;
  if (f.projeto && tituloDe(l).visao.projeto !== f.projeto) return false;
  if (dataAtiva(f.pagamento) && !testar(l.pagoEm, "data", f.pagamento.op, f.pagamento.de, f.pagamento.ate)) return false;
  if (dataAtiva(f.vencimento) && !testar(l.vencimento, "data", f.vencimento.op, f.vencimento.de, f.vencimento.ate)) return false;
  return f.condicoes.every((c) => !condicaoAtiva(c) || testar(campo(c.campo).ler(l, hoje), campo(c.campo).tipo, c.op, c.a, c.b));
}

function textoDaData(f: FiltroDeData): string {
  if (semValor(f.op)) return ROTULO_OPERADOR[f.op];
  if (f.op !== "entre") return `${ROTULO_OPERADOR[f.op]} ${dataBR(f.de)}`;
  if (f.de && f.ate) return `${dataBR(f.de)} a ${dataBR(f.ate)}`;
  return f.de ? `a partir de ${dataBR(f.de)}` : `até ${dataBR(f.ate)}`;
}

export interface FiltroEmTexto {
  id: string;
  rotulo: string;
  valor: string;
  /** Os filtros sem este. */
  sem: FiltrosDaVisao;
}

/** O que está filtrando, para as etiquetas do topo e o resumo da exportação. */
export function filtrosEmTexto(f: FiltrosDaVisao): FiltroEmTexto[] {
  const r: FiltroEmTexto[] = [];
  const p = periodoValendo(f);
  if (p) r.push({ id: "periodo", rotulo: "Período", valor: p.rotulo, sem: { ...f, periodo: null } });
  if (f.documento.trim()) r.push({ id: "documento", rotulo: "Documento", valor: f.documento.trim(), sem: { ...f, documento: "" } });
  if (f.fornecedor) r.push({ id: "fornecedor", rotulo: "Fornecedor", valor: f.fornecedor, sem: { ...f, fornecedor: null } });
  if (f.cliente) r.push({ id: "cliente", rotulo: "Cliente", valor: f.cliente, sem: { ...f, cliente: null } });
  if (f.projeto) r.push({ id: "projeto", rotulo: "Projeto", valor: f.projeto, sem: { ...f, projeto: null } });
  if (dataAtiva(f.pagamento)) r.push({ id: "pagamento", rotulo: "Data de pagamento", valor: textoDaData(f.pagamento), sem: { ...f, pagamento: DATA_VAZIA } });
  if (dataAtiva(f.vencimento)) r.push({ id: "vencimento", rotulo: "Vencimento", valor: textoDaData(f.vencimento), sem: { ...f, vencimento: DATA_VAZIA } });
  for (const c of f.condicoes) {
    if (!condicaoAtiva(c)) continue;
    const k = campo(c.campo);
    const valor =
      k.tipo === "data"
        ? textoDaData({ op: c.op, de: c.a, ate: c.b })
        : semValor(c.op)
          ? ROTULO_OPERADOR[c.op]
          : c.op === "entre"
            ? `${ROTULO_OPERADOR.entre} ${c.a || "…"} e ${c.b || "…"}`
            : `${ROTULO_OPERADOR[c.op]} ${c.a}`;
    r.push({ id: c.id, rotulo: k.rotulo, valor, sem: { ...f, condicoes: f.condicoes.filter((x) => x.id !== c.id) } });
  }
  return r;
}

// ---------------------------------------------------------------------------
// A visão
// ---------------------------------------------------------------------------

export interface Visao {
  /** O id da linha em `visoes_grid`, ou a chave da visão do sistema. */
  id: string;
  nome: string;
  sistema: boolean;
  config: ConfigDaVisao;
}

export const CONFIG_PADRAO: ConfigDaVisao = {
  colunas: COLUNAS_PADRAO,
  filtros: FILTROS_PADRAO,
  funil: { filtros: {}, ordenacao: null },
  porPagina: 50,
  modo: "lista",
};

const doSistema = (id: string, nome: string, periodo: string | null): Visao => ({
  id,
  nome,
  sistema: true,
  config: { ...CONFIG_PADRAO, filtros: comPeriodo(FILTROS_PADRAO, periodo) },
});

export const VISAO_INICIAL = "em_aberto";
const VISOES_DE_TITULOS: Visao[] = [
  doSistema(VISAO_INICIAL, "Em aberto", null),
  doSistema("atrasados", "Atrasados", "atrasados"),
  doSistema("vencendo_hoje", "Vencendo hoje", "hoje"),
  doSistema("vencendo_7", "Vencendo em 7 dias", "7"),
  doSistema("vencendo_30", "Vencendo em 30 dias", "30"),
  doSistema("pagos_7", "Pagos em 7 dias", "pagos7"),
];


/** As colunas que a Base Completa abre. */
const COLUNAS_DA_BASE = [
  "documento", "situacao", "vencimento", "data", "debito", "descricao", "contraparte", "job", "empresa", "origem",
];
const CONFIG_DA_BASE: ConfigDaVisao = {
  ...CONFIG_PADRAO,
  colunas: COLUNAS_DA_BASE,
  filtros: { ...FILTROS_PADRAO, status: "todos" },
};
const naBase = (id: string, nome: string, status: FiltrosDaVisao["status"]): Visao => ({
  id,
  nome,
  sistema: true,
  config: { ...CONFIG_DA_BASE, filtros: { ...CONFIG_DA_BASE.filtros, status } },
});

/** Uma tela com visões (decisão 328): o que muda de uma para outra. */
export interface TelaDeVisoes {
  /** O valor de `visoes_grid.tela`. */
  id: "contas_a_pagar" | "base_completa";
  campos: Campo[];
  padrao: ConfigDaVisao;
  visoes: Visao[];
  inicial: string;
}

export const TELA_TITULOS: TelaDeVisoes = {
  id: "contas_a_pagar",
  campos: CAMPOS.filter((c) => !c.soNaBase),
  padrao: CONFIG_PADRAO,
  visoes: VISOES_DE_TITULOS,
  inicial: VISAO_INICIAL,
};

/** A Base Completa (decisão 355): tudo, de todos os status; o Status da
 *  planilha dá lugar à Situação, que também diz o que veio antes do título. */
export const TELA_BASE: TelaDeVisoes = {
  id: "base_completa",
  campos: CAMPOS.filter((c) => c.chave !== "status"),
  padrao: CONFIG_DA_BASE,
  visoes: [
    naBase("base_tudo", "Tudo", "todos"),
    naBase("base_em_avaliacao", "Em avaliação", "em_avaliacao"),
    naBase("base_a_pagar", "A pagar", "a_pagar"),
    naBase("base_pagos", "Pagos", "pago"),
    naBase("base_recusados", "Rejeitados e cancelados", "recusados"),
  ],
  inicial: "base_tudo",
};

export const TELAS: TelaDeVisoes[] = [TELA_TITULOS, TELA_BASE];
/** As visões do sistema de Títulos a Pagar (antes da Base, era a única tela). */
export const VISOES_DO_SISTEMA = VISOES_DE_TITULOS;

/**
 * Deixa a configuração coerente: só campos que existem, sem repetir, com o
 * Débito sempre; sem filtro vazio nem filtro de título de coluna desligada —
 * filtro que ninguém vê engana.
 */
export function arrumarConfig(c: ConfigDaVisao): ConfigDaVisao {
  const colunas = [...new Set(c.colunas)].filter((k) => POR_CHAVE.has(k));
  for (const k of CAMPOS) if (k.fixo && !colunas.includes(k.chave)) colunas.push(k.chave);
  const { filtros, ordenacao } = c.funil;
  return {
    ...c,
    colunas,
    filtros: {
      ...c.filtros,
      periodo: periodoDe(c.filtros.periodo)?.chave ?? null,
      condicoes: c.filtros.condicoes.filter((x) => POR_CHAVE.has(x.campo)),
    },
    funil: {
      filtros: Object.fromEntries(
        Object.entries(filtros)
          .filter(([k, f]) => colunas.includes(k) && filtroAtivo(f))
          .sort(([a], [b]) => a.localeCompare(b)),
      ),
      ordenacao: ordenacao && colunas.includes(ordenacao.coluna) ? ordenacao : null,
    },
  };
}

/** A configuração que veio do banco ou da aba do navegador; `null` se não for
 *  uma configuração. */
export function lerConfig(bruto: unknown): ConfigDaVisao | null {
  const r = configDaVisaoSchema.safeParse(bruto);
  return r.success ? arrumarConfig(r.data) : null;
}

/** Igual para quem usa: a ordem das chaves do jsonb não conta. */
export function mesmaConfig(a: ConfigDaVisao, b: ConfigDaVisao): boolean {
  return estavel(a) === estavel(b);
}
function estavel(v: unknown): string {
  return JSON.stringify(v, (_, x) =>
    x && typeof x === "object" && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b)))
      : x,
  );
}
