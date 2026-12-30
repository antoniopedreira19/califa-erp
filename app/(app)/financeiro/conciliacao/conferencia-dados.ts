/**
 * Decisão 358: a conferência da conta sem extrato, na faixa da Movimentação.
 * Lê `conferencia_da_conta`: o último saldo informado pelo banco, o saldo do
 * sistema no mesmo dia (recalculado agora), a diferença, o que falta
 * conciliar até ele e até quando a conta está fechada.
 */

import type { createClient } from "@/lib/supabase/server";

type Supabase = ReturnType<typeof createClient>;

export interface ParteDaConta {
  sistema: number;
  banco: number;
}

export interface ConferenciaDaConta {
  hoje: string;
  /** Até quando a conciliação está fechada; nulo se nunca fechou. */
  fechadoAte: string | null;
  /** A aplicação automática desta corrente (decisão 370): tudo aqui é a soma
   *  das duas, no mesmo dia. */
  aplicacao: { id: string; nome: string } | null;
  /** O que está a conciliar até hoje. */
  aConciliarHoje: { n: number; soma: number };
  /** O dia mais recente que dá para fechar: saldo informado depois do
   *  fechamento, batendo, sem nada a conciliar até ele. */
  fechavel: { data: string; valor: number } | null;
  ultimo: {
    data: string;
    valor: number;
    sistema: number;
    /** Banco menos sistema, agora. Zero: bate. */
    diferenca: number;
    aConciliar: { n: number; soma: number };
    comprovantePath: string;
    comprovanteNome: string;
    informadoEm: string;
    informadoPor: string | null;
    /** Com aplicação, cada uma das duas no dia. */
    partes: { corrente: ParteDaConta; aplicacao: ParteDaConta } | null;
  } | null;
}

type ParteCrua = { sistema: number | string; banco: number | string };

type Cru = {
  hoje: string;
  aplicacao: { id: string; nome: string } | null;
  fechado_ate: string | null;
  a_conciliar_hoje: { n: number; soma: number | string };
  fechavel: { data: string; valor: number | string } | null;
  ultimo: {
    data: string;
    valor: number | string;
    sistema: number | string;
    diferenca: number | string;
    a_conciliar: { n: number; soma: number | string };
    comprovante_path: string;
    comprovante_nome: string;
    informado_em: string;
    informado_por: string | null;
    partes: { corrente: ParteCrua; aplicacao: ParteCrua } | null;
  } | null;
};

const parte = (p: ParteCrua): ParteDaConta => ({ sistema: Number(p.sistema), banco: Number(p.banco) });

/** O erro é lido e a faixa diz que não conseguiu ler. */
export async function carregarConferencia(supabase: Supabase, contaId: string): Promise<ConferenciaDaConta | null> {
  const { data, error } = await supabase.rpc("conferencia_da_conta", { p_conta_id: contaId });
  if (error || !data) {
    if (error) console.error("[conciliacao.conferencia]", error.message);
    return null;
  }
  const r = data as Cru;
  return {
    hoje: r.hoje,
    fechadoAte: r.fechado_ate,
    aplicacao: r.aplicacao ? { id: r.aplicacao.id, nome: r.aplicacao.nome } : null,
    aConciliarHoje: { n: Number(r.a_conciliar_hoje?.n ?? 0), soma: Number(r.a_conciliar_hoje?.soma ?? 0) },
    fechavel: r.fechavel ? { data: r.fechavel.data, valor: Number(r.fechavel.valor) } : null,
    ultimo: r.ultimo
      ? {
          data: r.ultimo.data,
          valor: Number(r.ultimo.valor),
          sistema: Number(r.ultimo.sistema),
          diferenca: Number(r.ultimo.diferenca),
          aConciliar: { n: Number(r.ultimo.a_conciliar?.n ?? 0), soma: Number(r.ultimo.a_conciliar?.soma ?? 0) },
          comprovantePath: r.ultimo.comprovante_path,
          comprovanteNome: r.ultimo.comprovante_nome,
          informadoEm: r.ultimo.informado_em,
          informadoPor: r.ultimo.informado_por,
          partes: r.ultimo.partes ? { corrente: parte(r.ultimo.partes.corrente), aplicacao: parte(r.ultimo.partes.aplicacao) } : null,
        }
      : null,
  };
}

/** A soma bate, mas a divisão entre a corrente e a aplicação, não: um
 *  lançamento entrou depois do saldo informado. */
export function partesNaoBatem(c: ConferenciaDaConta): boolean {
  const p = c.ultimo?.partes;
  return !!p && (Math.abs(p.corrente.banco - p.corrente.sistema) >= 0.005 || Math.abs(p.aplicacao.banco - p.aplicacao.sistema) >= 0.005);
}

/** Por que não dá para fechar; nulo quando há um dia que fecha. */
export function motivoParaNaoFechar(c: ConferenciaDaConta): string | null {
  if (c.fechavel) return null;
  const u = c.ultimo;
  if (!u) return "Informe o saldo do banco de um dia para fechar até ele.";
  if (c.fechadoAte && u.data <= c.fechadoAte) return "A conta já está fechada até o dia do último saldo: informe o saldo de um dia depois.";
  if (u.aConciliar.n > 0) {
    return `${u.aConciliar.n === 1 ? "1 lançamento" : `${u.aConciliar.n} lançamentos`} a conciliar até o dia do saldo.`;
  }
  if (Math.abs(u.diferenca) >= 0.005) return "O saldo do sistema não bate com o do banco no dia.";
  if (partesNaoBatem(c)) return "Entrou lançamento depois do saldo informado: informe os dois saldos de novo para acertar a corrente e a aplicação.";
  return null;
}
