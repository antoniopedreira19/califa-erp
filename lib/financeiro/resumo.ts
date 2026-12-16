/**
 * O Resumo da Central Financeira (decisão 315) e o recorte que cada número
 * dele leva para Contas a Pagar e Contas a Receber.
 *
 * Módulo PURO, usado dos dois lados: o Resumo soma por aqui, e a lista de
 * destino filtra por aqui. É o que garante que o total da lista aberta seja
 * o número clicado.
 *
 * As duas regras aprovadas em 15/12/2026:
 * - o título a pagar vence pela data repactuada, não pela original;
 * - o título a receber vencido não conta no saldo previsto. A previsão dele
 *   rola sozinha de semana em semana (`rolar_previsao_de_titulos_vencidos`),
 *   e somá-lo daria como certo um dinheiro que está atrasado.
 */

import { somaDias } from "./planilha-de-titulos";

export const DIAS_DO_RESUMO = 10;

/** Um título em aberto, pelo que falta pagar ou receber. */
export interface TituloDoResumo {
  id: string;
  /** Pagar: o centro de custo. Receber: quem paga. */
  grupoId: string;
  grupo: string;
  /** "JOB-0142 Ativação · NF 1830". Só a receber; a pagar manda "". */
  referencia: string;
  /** Diz se está em atraso. Pagar: a data repactuada. Receber: o da nota. */
  vencimento: string;
  /** O dia em que o dinheiro deve sair ou entrar. */
  previsao: string;
  /** O que falta. Negativo na devolução de verba, que abate o a pagar. */
  valor: number;
}

export interface GrupoDoQuadro {
  id: string;
  nome: string;
  valor: number;
}

export interface QuadroDoDia {
  quantidade: number;
  total: number;
  emAtraso: number;
  quantidadeEmAtraso: number;
  /** Os maiores, do maior para o menor. */
  grupos: GrupoDoQuadro[];
  /** Os que não couberam em `grupos`. */
  outros: { quantidade: number; valor: number };
}

/** O que está previsto para o mês de hoje, e a parte dele já em atraso. */
export interface MesDoResumo {
  total: number;
  emAtraso: number;
}

export interface DiaDoResumo {
  data: string;
  entradas: number;
  saidas: number;
  /** O saldo previsto no fim do dia. */
  saldo: number;
  pagar: QuadroDoDia;
  receber: QuadroDoDia;
}

export interface AtrasoDoResumo {
  id: string;
  grupo: string;
  referencia: string;
  vencimento: string;
  dias: number;
  valor: number;
}

export interface ResumoDoFinanceiro {
  hoje: string;
  saldoCorrente: number;
  saldoAplicado: number;
  dias: DiaDoResumo[];
  /** Os números do mês da Home do Financeiro (decisão 320). */
  mes: { pagar: MesDoResumo; receber: MesDoResumo };
  /** Os maiores atrasos a receber; `quantidade` conta todos. */
  atrasos: { quantidade: number; maiores: AtrasoDoResumo[] };
}

const GRUPOS_NO_QUADRO = 3;
/** Dez páginas de três: o resto se vê em Contas a Receber. */
const ATRASOS_NO_QUADRO = 30;

const r2 = (n: number) => Math.round(n * 100) / 100;

export function somarTitulos(titulos: Array<{ valor: number }>): number {
  return titulos.reduce((s, t) => s + Math.round(t.valor * 100), 0) / 100;
}

type Datas = Pick<TituloDoResumo, "vencimento" | "previsao">;

export function emAtraso(t: Datas, hoje: string): boolean {
  return t.vencimento < hoje;
}

/** Hoje junta o que é do dia com o atrasado; outro dia, só o dele. */
function ehDoDia(t: Datas, dia: string, hoje: string): boolean {
  if (dia === hoje) return emAtraso(t, hoje) || t.previsao <= hoje;
  return !emAtraso(t, hoje) && t.previsao === dia;
}

function montarQuadro(titulos: TituloDoResumo[], dia: string, hoje: string): QuadroDoDia {
  const doDia = titulos.filter((t) => ehDoDia(t, dia, hoje));
  const atrasados = doDia.filter((t) => emAtraso(t, hoje));
  const porGrupo = new Map<string, GrupoDoQuadro>();
  for (const t of doDia) {
    const g = porGrupo.get(t.grupoId) ?? { id: t.grupoId, nome: t.grupo, valor: 0 };
    g.valor = r2(g.valor + t.valor);
    porGrupo.set(t.grupoId, g);
  }
  const ordenados = [...porGrupo.values()].sort((a, b) => b.valor - a.valor || a.nome.localeCompare(b.nome, "pt-BR"));
  const resto = ordenados.slice(GRUPOS_NO_QUADRO);
  return {
    quantidade: doDia.length,
    total: somarTitulos(doDia),
    emAtraso: somarTitulos(atrasados),
    quantidadeEmAtraso: atrasados.length,
    grupos: ordenados.slice(0, GRUPOS_NO_QUADRO),
    outros: { quantidade: resto.length, valor: somarTitulos(resto) },
  };
}

function montarMes(titulos: TituloDoResumo[], hoje: string): MesDoResumo {
  const doMes = titulos.filter((t) => t.previsao.slice(0, 7) === hoje.slice(0, 7));
  return { total: somarTitulos(doMes), emAtraso: somarTitulos(doMes.filter((t) => emAtraso(t, hoje))) };
}

export function montarResumo(e: {
  hoje: string;
  saldoCorrente: number;
  saldoAplicado: number;
  pagar: TituloDoResumo[];
  receber: TituloDoResumo[];
}): ResumoDoFinanceiro {
  let saldo = r2(e.saldoCorrente + e.saldoAplicado);
  const dias = Array.from({ length: DIAS_DO_RESUMO }, (_, i) => {
    const data = somaDias(e.hoje, i);
    const pagar = montarQuadro(e.pagar, data, e.hoje);
    const receber = montarQuadro(e.receber, data, e.hoje);
    // O a pagar em atraso sai hoje; o a receber em atraso fica de fora.
    const saidas = pagar.total;
    const entradas = r2(receber.total - receber.emAtraso);
    saldo = r2(saldo + entradas - saidas);
    return { data, entradas, saidas, saldo, pagar, receber };
  });
  const atrasados = e.receber
    .filter((t) => emAtraso(t, e.hoje))
    .sort((a, b) => b.valor - a.valor || a.vencimento.localeCompare(b.vencimento));
  return {
    hoje: e.hoje,
    saldoCorrente: e.saldoCorrente,
    saldoAplicado: e.saldoAplicado,
    dias,
    mes: { pagar: montarMes(e.pagar, e.hoje), receber: montarMes(e.receber, e.hoje) },
    atrasos: {
      quantidade: atrasados.length,
      maiores: atrasados.slice(0, ATRASOS_NO_QUADRO).map((t) => ({
        id: t.id,
        grupo: t.grupo,
        referencia: t.referencia,
        vencimento: t.vencimento,
        dias: diasDeAtraso(t.vencimento, e.hoje),
        valor: t.valor,
      })),
    },
  };
}

export function diasDeAtraso(vencimento: string, hoje: string): number {
  return Math.round((Date.parse(hoje) - Date.parse(vencimento)) / 86_400_000);
}

// ---------------------------------------------------------------------------
// O recorte na URL
// ---------------------------------------------------------------------------

/** O que a lista de destino mostra: os títulos em aberto de um dia
 *  (`AAAA-MM-DD`), os de hoje com os atrasados, ou só os atrasados — de um
 *  grupo, se vier —, ou um título só. */
export interface RecorteDoResumo {
  vence: "hoje" | "atrasados" | string;
  grupo: string | null;
  titulo: string | null;
}

const PARAMETROS = ["vence", "grupo", "titulo"] as const;

export function lerRecorte(
  q: { vence?: string; grupo?: string; titulo?: string } | undefined,
): RecorteDoResumo | null {
  const texto = (v: unknown) => (typeof v === "string" && v.length > 0 ? v : null);
  const titulo = texto(q?.titulo);
  const vence = texto(q?.vence);
  if (titulo) return { vence: "atrasados", grupo: null, titulo };
  if (!vence || !(vence === "hoje" || vence === "atrasados" || /^\d{4}-\d{2}-\d{2}$/.test(vence))) return null;
  return { vence, grupo: texto(q?.grupo), titulo: null };
}

export function casaRecorte(
  t: Datas & Pick<TituloDoResumo, "id" | "grupoId">,
  r: RecorteDoResumo,
  hoje: string,
): boolean {
  if (r.titulo) return t.id === r.titulo;
  if (r.grupo && t.grupoId !== r.grupo) return false;
  if (r.vence === "atrasados") return emAtraso(t, hoje);
  return ehDoDia(t, r.vence === "hoje" ? hoje : r.vence, hoje);
}

/** "Vencem hoje e em atraso · 04 · Custo Fixo". */
export function descreverRecorte(r: RecorteDoResumo, grupo: string | null, hoje: string): string {
  if (r.titulo) return "Um título";
  const quando =
    r.vence === "atrasados"
      ? "Em atraso"
      : r.vence === "hoje" || r.vence === hoje
        ? "De hoje e em atraso"
        : `Previstos para ${r.vence.split("-").reverse().join("/")}`;
  return [quando, r.grupo ? grupo : null].filter(Boolean).join(" · ");
}

export function linkDoRecorte(
  lado: "pagar" | "receber",
  r: Partial<RecorteDoResumo>,
  /** As empresas a mostrar, quando o seletor do cabeçalho está filtrando:
   *  o Resumo soma todas, e a lista tem de somar o mesmo. */
  empresas: string[] = [],
): string {
  const q = new URLSearchParams(lado === "pagar" ? { tab: "titulos" } : { aba: "titulos" });
  for (const p of PARAMETROS) {
    const v = r[p];
    if (v) q.set(p, v);
  }
  if (lado === "pagar" && empresas.length > 0) q.set("empresa", empresas.join(","));
  return `/financeiro/contas-a-${lado}?${q}`;
}

/** Tira o recorte da URL sem ir ao servidor. */
export function urlSemRecorte(href: string): string {
  const url = new URL(href);
  for (const p of PARAMETROS) url.searchParams.delete(p);
  return url.toString();
}
