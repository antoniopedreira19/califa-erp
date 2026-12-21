/**
 * Decisão 290, parte 1: o saldo do banco e o saldo conciliado de cada conta
 * (`saldos_banco_e_conciliado`), para a faixa das três abas da conta e a
 * coluna "Saldo no banco" da lista das contas.
 *
 * - Saldo do banco: o do último OFX que informa saldo, mais ou menos as linhas
 *   do extrato até o último dia completo (o R$ 0,00 dos OFX diários do
 *   Santander é real: resgate e aplicação automáticos).
 * - Saldo conciliado (regra do Tiago, 30/11/2026): o saldo inicial da conta e
 *   só o que está ligado a linhas do extrato (baixas e linhas da planilha).
 * - A diferença se explica pelas linhas do banco pendentes e ignoradas; as
 *   baixas sem linha no banco ficam fora do conciliado e vêm à parte.
 * - Decisão 310 (14/12/2026): na conta aberta vem junto a aplicação automática
 *   do par (`saldo_da_aplicacao_do_par`), e a faixa mostra a conta inteira
 *   (`saldos-da-conta.tsx`). Os campos daqui continuam sendo os da corrente:
 *   a lista das contas usa o saldo do banco como antes.
 */

import type { createClient } from "@/lib/supabase/server";
import type { AplicacaoDoPar } from "@/lib/types";

type Supabase = ReturnType<typeof createClient>;

export interface SaldosDoBanco {
  /** O último dia completo dos extratos importados (o dia dos dois saldos). */
  ate: string;
  /** Nulo: nenhum OFX da conta informa saldo. */
  saldoBanco: number | null;
  /** O arquivo e o dia do saldo que o banco informou (o LEDGERBAL). */
  arquivo: string | null;
  saldoInformadoEm: string | null;
  conciliado: number;
  /** Nulo quando não há saldo do banco. */
  diferenca: number | null;
  pendentes: { n: number; soma: number };
  ignoradas: { n: number; soma: number };
  semLinha: { n: number; soma: number };
  /** O que sobra da diferença depois das pendentes e das ignoradas. */
  outras: number;
  /** A aplicação automática do par (decisão 249) no mesmo dia; nula sem par
   *  ou fora da conta aberta (decisão 310: a faixa soma a conta inteira). */
  aplicacao: AplicacaoDoPar | null;
}

type Linha = {
  conta_bancaria_id: string;
  ate: string;
  saldo_banco: number | string | null;
  saldo_banco_arquivo: string | null;
  saldo_banco_em: string | null;
  conciliado: number | string;
  pendentes: number;
  pendentes_soma: number | string;
  ignoradas: number;
  ignoradas_soma: number | string;
  sem_linha: number;
  sem_linha_soma: number | string;
};

const r2 = (v: number) => Math.round(v * 100) / 100;

/** Por conta (só as que têm extrato importado). O erro é lido e a tela fica sem a faixa. */
export async function carregarSaldosDoBanco(
  supabase: Supabase,
  args: { tenantId: string; contaId?: string | null },
): Promise<Map<string, SaldosDoBanco>> {
  // Decisão 310: na conta aberta, a aplicação do par no mesmo dia (o último
  // completo dos extratos), pedida junto; na lista das contas, não.
  const [{ data, error }, aplicacaoRes] = await Promise.all([
    supabase.rpc("saldos_banco_e_conciliado", {
      p_tenant_id: args.tenantId,
      p_conta_id: args.contaId ?? null,
    }),
    args.contaId ? supabase.rpc("saldo_da_aplicacao_do_par", { p_conta_id: args.contaId }) : Promise.resolve({ data: null, error: null }),
  ]);
  if (aplicacaoRes.error) console.error("[conciliacao.saldo_da_aplicacao_do_par]", aplicacaoRes.error.message);
  const ap = aplicacaoRes.data as { ate: string; nome: string; banco: number | string; sistema: number | string } | null;
  if (error) {
    console.error("[conciliacao.saldos_do_banco]", error.message);
    return new Map();
  }
  const mapa = new Map<string, SaldosDoBanco>();
  for (const l of (data ?? []) as Linha[]) {
    const saldoBanco = l.saldo_banco === null ? null : Number(l.saldo_banco);
    const conciliado = Number(l.conciliado);
    const pendentes = { n: l.pendentes, soma: Number(l.pendentes_soma) };
    const ignoradas = { n: l.ignoradas, soma: Number(l.ignoradas_soma) };
    const diferenca = saldoBanco === null ? null : r2(saldoBanco - conciliado);
    mapa.set(l.conta_bancaria_id, {
      ate: l.ate,
      saldoBanco,
      arquivo: l.saldo_banco_arquivo,
      saldoInformadoEm: l.saldo_banco_em,
      conciliado,
      diferenca,
      pendentes,
      ignoradas,
      semLinha: { n: l.sem_linha, soma: Number(l.sem_linha_soma) },
      outras: diferenca === null ? 0 : r2(diferenca - pendentes.soma - ignoradas.soma),
      // Só no mesmo dia dos saldos da corrente (a função escolhe o dia igual).
      aplicacao: ap && ap.ate === l.ate ? { nome: ap.nome, banco: Number(ap.banco), sistema: Number(ap.sistema) } : null,
    });
  }
  return mapa;
}

// ---------------------------------------------------------------------------
// Decisão 336: o saldo informado pelo banco (conta de aplicação sem extrato)
// ---------------------------------------------------------------------------

export interface SaldoInformadoDaConta {
  /** Hoje em Brasília, o dia do "Saldo no sistema" antes do primeiro saldo informado. */
  hoje: string;
  sistemaHoje: number;
  ultimo: {
    id: string;
    data: string;
    valor: number;
    /** A diferença no momento em que foi informado (antes do ajuste). */
    diferenca: number;
    /** O saldo do sistema no dia, hoje (com o ajuste e o que entrou depois). */
    sistemaNoDia: number;
    conciliados: number;
    comprovantePath: string;
    comprovanteNome: string;
    informadoPor: string | null;
    ajuste: { valor: number; codigo: string | null } | null;
  } | null;
}

/** A faixa da conta de aplicação sem extrato. O erro é lido e a faixa fica sem o saldo. */
export async function carregarSaldoInformado(supabase: Supabase, contaId: string): Promise<SaldoInformadoDaConta | null> {
  const { data, error } = await supabase.rpc("saldo_informado_da_conta", { p_conta_id: contaId });
  if (error || !data) {
    if (error) console.error("[conciliacao.saldo_informado]", error.message);
    return null;
  }
  const r = data as {
    hoje: string;
    sistema_hoje: number | string;
    ultimo: {
      id: string;
      data: string;
      valor: number | string;
      diferenca: number | string;
      sistema_no_dia: number | string;
      conciliados: number;
      comprovante_path: string;
      comprovante_nome: string;
      informado_por: string | null;
      ajuste: { valor: number | string; codigo: string | null } | null;
    } | null;
  };
  const u = r.ultimo;
  return {
    hoje: r.hoje,
    sistemaHoje: Number(r.sistema_hoje),
    ultimo: u
      ? {
          id: u.id,
          data: u.data,
          valor: Number(u.valor),
          diferenca: Number(u.diferenca),
          sistemaNoDia: Number(u.sistema_no_dia),
          conciliados: Number(u.conciliados ?? 0),
          comprovantePath: u.comprovante_path,
          comprovanteNome: u.comprovante_nome,
          informadoPor: u.informado_por,
          ajuste: u.ajuste ? { valor: Number(u.ajuste.valor), codigo: u.ajuste.codigo } : null,
        }
      : null,
  };
}
