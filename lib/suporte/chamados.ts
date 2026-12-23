/**
 * Suporte / Chamados internos (decisão 352): tipos e rótulos.
 * Espelham os enums e as tabelas da migration 20261223970001.
 * Arquivo puro (client-safe).
 */

import type { AppRole } from "@/lib/types";

export type ChamadoCategoria = "duvida" | "bug" | "ajuste" | "acesso";
export type ChamadoModulo = "contas_pagar" | "contas_receber" | "conciliacao" | "people" | "jobs" | "outro";
export type ChamadoPrioridade = "baixa" | "normal" | "bloqueante";
export type ChamadoStatus = "aberto" | "em_atendimento" | "aguardando_usuario" | "resolvido";

export const CATEGORIAS: Array<{ v: ChamadoCategoria; l: string }> = [
  { v: "duvida", l: "Dúvida rápida" },
  { v: "bug", l: "Bug / Erro" },
  { v: "ajuste", l: "Solicitação de ajuste" },
  { v: "acesso", l: "Acesso" },
];
export const MODULOS: Array<{ v: ChamadoModulo; l: string }> = [
  { v: "contas_pagar", l: "Contas a Pagar" },
  { v: "contas_receber", l: "Contas a Receber" },
  { v: "conciliacao", l: "Conciliação" },
  { v: "people", l: "People" },
  { v: "jobs", l: "Jobs" },
  { v: "outro", l: "Outro" },
];
export const PRIORIDADES: Array<{ v: ChamadoPrioridade; l: string }> = [
  { v: "baixa", l: "Baixa" },
  { v: "normal", l: "Normal" },
  { v: "bloqueante", l: "Bloqueante" },
];
export const STATUS: Array<{ v: ChamadoStatus; l: string }> = [
  { v: "aberto", l: "Aberto" },
  { v: "em_atendimento", l: "Em atendimento" },
  { v: "aguardando_usuario", l: "Aguardando usuário" },
  { v: "resolvido", l: "Resolvido" },
];

function rotulo<T extends string>(lista: Array<{ v: T; l: string }>, v: T): string {
  return lista.find((x) => x.v === v)?.l ?? v;
}
export const categoriaLabel = (v: ChamadoCategoria) => rotulo(CATEGORIAS, v);
export const moduloLabel = (v: ChamadoModulo) => rotulo(MODULOS, v);
export const prioridadeLabel = (v: ChamadoPrioridade) => rotulo(PRIORIDADES, v);
export const statusLabel = (v: ChamadoStatus) => rotulo(STATUS, v);

export const STATUS_CORES: Record<ChamadoStatus, string> = {
  aberto: "border-amber-200 bg-amber-50 text-amber-800",
  em_atendimento: "border-sky-200 bg-sky-50 text-sky-800",
  aguardando_usuario: "border-violet-200 bg-violet-50 text-violet-800",
  resolvido: "border-emerald-200 bg-emerald-50 text-emerald-800",
};
export const PRIORIDADE_CORES: Record<ChamadoPrioridade, string> = {
  baixa: "border-border bg-muted text-muted-foreground",
  normal: "border-border bg-white text-foreground",
  bloqueante: "border-red-200 bg-red-50 text-red-700",
};

/** O módulo sugerido pela tela de onde o chamado foi aberto (D2). */
export function moduloDaRota(rota: string): ChamadoModulo {
  if (rota.startsWith("/financeiro/contas-a-pagar")) return "contas_pagar";
  if (rota.startsWith("/financeiro/contas-a-receber")) return "contas_receber";
  if (rota.startsWith("/financeiro/conciliacao")) return "conciliacao";
  if (rota.startsWith("/rh")) return "people";
  if (rota.startsWith("/jobs")) return "jobs";
  return "outro";
}

export const ANEXO_LIMITE_MB = 8;
export const ANEXO_TIPOS = ["application/pdf", "image/png", "image/jpeg", "image/webp"] as const;
export const BUCKET_CHAMADOS = "chamados-anexos";

export interface AnexoChamado {
  id: string;
  nome: string;
  tamanho: number;
  path: string;
}

export interface MensagemChamado {
  id: string;
  autorId: string;
  autorNome: string;
  doSuporte: boolean;
  /** "status" = troca de status, desenhada como linha do sistema. */
  tipo: "mensagem" | "status";
  texto: string;
  statusNovo: ChamadoStatus | null;
  criadoEm: string;
  anexos: AnexoChamado[];
}

/** A linha da lista: sem a conversa. */
export interface Chamado {
  id: string;
  numero: number;
  usuarioId: string;
  usuarioNome: string;
  perfil: AppRole;
  rotaOrigem: string;
  categoria: ChamadoCategoria;
  modulo: ChamadoModulo;
  prioridade: ChamadoPrioridade;
  status: ChamadoStatus;
  descricao: string;
  qtdMensagens: number;
  qtdAnexos: number;
  /** null = ninguém respondeu ainda. */
  ultimaRespostaDoSuporte: boolean | null;
  criadoEm: string;
  atualizadoEm: string;
}

/** O chamado aberto no painel: a linha, os anexos da abertura e a conversa. */
export interface ChamadoDetalhe extends Chamado {
  anexos: AnexoChamado[];
  mensagens: MensagemChamado[];
}

/** "23/12 · 09:54", no horário de Brasília. */
export function dataHoraCurta(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const f = (o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", ...o }).format(d);
  return `${f({ day: "2-digit", month: "2-digit" })} · ${f({ hour: "2-digit", minute: "2-digit" })}`;
}
