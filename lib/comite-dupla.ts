// Duas aprovações nas PPs dos jobs de Pagamentos Atrasados (decisão 354).
// Um aprovador obrigatório e mais um entre os outros, em qualquer ordem.
// A régua mora no banco (`comite_dupla_do_job`, `aprovar_pedido_do_comite_na_dupla`
// e o gatilho `trg_comite_pedidos_zz_dupla`); aqui ficam os tipos e as
// contas que as telas fazem para mostrar e esconder botões.
import type { RegrasDoComite } from "@/lib/calculos/limites-orcamento";

export interface PessoaDaDupla {
  id: string;
  nome: string;
}

export interface AprovacaoDaDupla {
  porId: string;
  por: string;
  em: string;
  vaga: "obrigatoria" | "outra";
}

/** O pedido que pede duas aprovações: quem aprova e o que já foi dado. */
export interface DuplaDoPedido {
  obrigatorio: PessoaDaDupla;
  /** Basta um deles. */
  outros: PessoaDaDupla[];
  aprovacoes: AprovacaoDaDupla[];
}

/** A regra do tenant, como Configurações a edita (`comite_dupla_config`). */
export interface RegraDaDupla {
  ligada: boolean;
  projetoFinanceiroId: string | null;
  obrigatorioId: string | null;
  outrosIds: string[];
}

export const REGRA_DA_DUPLA_VAZIA: RegraDaDupla = {
  ligada: false,
  projetoFinanceiroId: null,
  obrigatorioId: null,
  outrosIds: [],
};

/** A regra vale (ligada e completa), como `comite_dupla_do_job` a lê. */
export function regraDaDuplaAtiva(r: RegraDaDupla): boolean {
  return r.ligada && !!r.projetoFinanceiroId && !!r.obrigatorioId && r.outrosIds.length > 0;
}

/** O job está sob a regra? Mesma conta de `comite_dupla_do_job`. */
export function jobSobADupla(
  r: RegraDaDupla,
  job: { de_pagamentos: boolean | null; projeto_financeiro_id: string | null },
): boolean {
  return regraDaDuplaAtiva(r) && !!job.de_pagamentos && job.projeto_financeiro_id === r.projetoFinanceiroId;
}

/**
 * No job com a regra, toda PP com valor vai a Aprovações: não valem a
 * chave da regra de PP, a linha vermelha, a tolerância nem o
 * "administrador aprova direto". Mesma conta do ramo da decisão 354 em
 * `pp_confere_orcado_na_geracao`.
 */
export function regrasDoComiteNaDupla(regras: RegrasDoComite): RegrasDoComite {
  return { ...regras, ppLigado: true, linhasVermelhas: true, toleranciaLigada: false, adminDireto: false };
}

export const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] ?? nome;

export function aprovacaoObrigatoria(d: DuplaDoPedido) {
  return d.aprovacoes.find((a) => a.vaga === "obrigatoria") ?? null;
}
export function aprovacaoDosOutros(d: DuplaDoPedido) {
  return d.aprovacoes.find((a) => a.vaga === "outra") ?? null;
}

/** Quantas das duas já foram dadas. */
export function aprovacoesFeitas(d: DuplaDoPedido): number {
  return (aprovacaoObrigatoria(d) ? 1 : 0) + (aprovacaoDosOutros(d) ? 1 : 0);
}

/** "Bia ou Caio": os outros, pelo nome dado (inteiro ou o primeiro). */
export function nomesDosOutros(d: DuplaDoPedido, curto = false): string {
  return d.outros.map((p) => (curto ? primeiroNome(p.nome) : p.nome)).join(" ou ");
}

/** O que ainda falta, uma frase por vaga. */
export function faltaNaDupla(d: DuplaDoPedido, curto = false): string[] {
  const f: string[] = [];
  if (!aprovacaoObrigatoria(d)) f.push(curto ? primeiroNome(d.obrigatorio.nome) : d.obrigatorio.nome);
  if (!aprovacaoDosOutros(d)) f.push(nomesDosOutros(d, curto));
  return f;
}

/** Quem está vendo pode aprovar agora? */
export function podeAprovarNaDupla(d: DuplaDoPedido, eu: string | null): boolean {
  if (!eu || d.aprovacoes.some((a) => a.porId === eu)) return false;
  if (eu === d.obrigatorio.id) return !aprovacaoObrigatoria(d);
  if (d.outros.some((p) => p.id === eu)) return !aprovacaoDosOutros(d);
  return false;
}

/** Quem está vendo é um dos escolhidos e ainda não aprovou: pode devolver. */
export function podeDevolverNaDupla(d: DuplaDoPedido, eu: string | null): boolean {
  if (!eu) return false;
  const escolhido = eu === d.obrigatorio.id || d.outros.some((p) => p.id === eu);
  return escolhido && !d.aprovacoes.some((a) => a.porId === eu);
}
