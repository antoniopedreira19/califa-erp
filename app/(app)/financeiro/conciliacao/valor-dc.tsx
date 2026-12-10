"use client";

/**
 * D ou C ao lado do Valor do sistema na Conciliação automática (pedido do
 * Tiago, 08/12/2026, protótipo "Conciliação flexível").
 *
 * A letra vem do centro de custo do lançamento: tipo de natureza `saida` = D
 * (débito), `entrada` = C (crédito); sem tipo, ou `ambos` (Empréstimos,
 * Distribuição de Lucro), pelo sentido do dinheiro. Número e letra seguem a
 * cor do valor (vermelho saída, verde entrada). Quando a letra contraria o
 * sentido do dinheiro é débito ou crédito NEGATIVO — a devolução do
 * fornecedor (entrada num centro de despesa) ou o estorno ao cliente (saída
 * num centro de receita) — e ganha fundo âmbar, com a explicação na dica.
 */
import * as React from "react";
import type { PlanoContaTipo } from "@/lib/types";

export type Natureza = "entrada" | "saida" | "ambos";
interface TipoDaLetra {
  codigo: string;
  nome: string;
  natureza: Natureza | null;
}

/** O plano de contas da tela, por id e por código ou sigla (a coluna Tipo mostra a sigla). */
export interface NaturezasDoPlano {
  porId: Map<string, TipoDaLetra>;
  porCodigo: Map<string, TipoDaLetra>;
}

export function naturezasDoPlano(tipos: ReadonlyArray<Pick<PlanoContaTipo, "id" | "codigo" | "nome"> & { natureza_padrao?: string | null }>, siglas: Record<string, string>): NaturezasDoPlano {
  const porId = new Map<string, TipoDaLetra>();
  const porCodigo = new Map<string, TipoDaLetra>();
  for (const t of tipos) {
    const n = t.natureza_padrao;
    const tipo: TipoDaLetra = { codigo: t.codigo, nome: t.nome, natureza: n === "entrada" || n === "saida" || n === "ambos" ? n : null };
    porId.set(t.id, tipo);
    porCodigo.set(t.codigo, tipo);
    const sigla = siglas[t.codigo];
    if (sigla && !porCodigo.has(sigla)) porCodigo.set(sigla, tipo);
  }
  return { porId, porCodigo };
}

const NATUREZAS_VAZIAS: NaturezasDoPlano = { porId: new Map(), porCodigo: new Map() };
/** Dado pela tabela do dia, que já lê o plano de contas. */
export const NaturezasContext = React.createContext<NaturezasDoPlano>(NATUREZAS_VAZIAS);

export interface LetraDC {
  letra: "D" | "C";
  negativo: boolean;
  /** O tipo que decidiu a letra ("02 · Custo Operacional"); nulo, decidiu o sentido do dinheiro. */
  tipo: string | null;
}

export function letraDC(v: number, plano: NaturezasDoPlano, tipoId: string | null, siglaOuCodigo: string | null): LetraDC {
  const t = (tipoId ? plano.porId.get(tipoId) : undefined) ?? (siglaOuCodigo ? plano.porCodigo.get(siglaOuCodigo) : undefined);
  const nat = t?.natureza;
  const letra: "D" | "C" = nat === "saida" ? "D" : nat === "entrada" ? "C" : v < 0 ? "D" : "C";
  return {
    letra,
    negativo: (letra === "D" && v > 0) || (letra === "C" && v < 0),
    tipo: t && (nat === "saida" || nat === "entrada") ? `${t.codigo} · ${t.nome}` : null,
  };
}

// Um formatador só (10/12/2026): `toLocaleString` com opções monta um novo a cada número.
const DUAS_CASAS = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const moeda = (v: number) => "R$ " + DUAS_CASAS.format(Math.abs(v));
const comSinal = (v: number) => (v < 0 ? "− " : "+ ") + moeda(v);

function dica(v: number, dc: LetraDC): string {
  if (dc.negativo && dc.letra === "D")
    return `Débito negativo: entrou dinheiro (${moeda(v)}) num centro de custo de despesa${dc.tipo ? ` (${dc.tipo})` : ""}, como a devolução de um fornecedor. Reduz a despesa; no Extrato aparece em Débito, com sinal de menos.`;
  if (dc.negativo)
    return `Crédito negativo: saiu dinheiro (${moeda(v)}) num centro de custo de receita${dc.tipo ? ` (${dc.tipo})` : ""}, como o estorno a um cliente. Reduz a receita; no Extrato aparece em Crédito, com sinal de menos.`;
  return dc.letra === "D" ? `Débito${dc.tipo ? ` · ${dc.tipo}` : ""}` : `Crédito${dc.tipo ? ` · ${dc.tipo}` : ""}`;
}

/** O valor com sinal e a letra ao lado, pelo tipo escolhido na linha ou pela sigla que a tela mostra. */
export function ValorComLetra({ v, tipoId = null, sigla = null }: { v: number; tipoId?: string | null; sigla?: string | null }) {
  const plano = React.useContext(NaturezasContext);
  const dc = letraDC(v, plano, tipoId, sigla);
  return (
    <span
      className={dc.negativo ? "inline-flex items-center justify-end gap-1 rounded bg-amber-100 px-1 py-0.5 ring-1 ring-amber-300" : "inline-flex items-center justify-end gap-1"}
      title={dica(v, dc)}
    >
      {comSinal(v)}
      <span
        className={
          dc.negativo
            ? "inline-flex h-4 min-w-[15px] items-center justify-center rounded bg-amber-400 px-0.5 font-sans text-[10px] font-bold text-amber-950"
            : v < 0
              ? "inline-flex h-4 min-w-[15px] items-center justify-center rounded bg-red-50 px-0.5 font-sans text-[10px] font-semibold text-california-red ring-1 ring-california-red/30"
              : "inline-flex h-4 min-w-[15px] items-center justify-center rounded bg-emerald-50 px-0.5 font-sans text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-600/30"
        }
      >
        {dc.letra}
      </span>
    </span>
  );
}
