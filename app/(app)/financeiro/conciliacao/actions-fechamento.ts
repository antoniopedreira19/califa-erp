"use server";

/**
 * O fechamento da conciliação (task 029, fase 4, decisão 205; por mês desde a
 * decisão 262): fechar até o fim do mês e reabrir mês a mês, com motivo. As
 * regras moram nas funções do banco (`fechar_conciliacao`,
 * `reabrir_mes_da_conciliacao`) e no gatilho dos
 * lançamentos, que travam qualquer caminho; aqui só a forma da entrada e as
 * mensagens.
 */

import { revalidatePath } from "next/cache";
import { aTelaRele } from "@/lib/releitura";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

type Resultado = { ok: true } | { ok: false; message: string };

const UUID = z.string().uuid();
const DATA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** As funções do banco levantam exceção com o texto pronto para a tela; o
 *  que não for assim (erro técnico) vira a mensagem genérica. */
function mensagemDoBanco(msg: string, generica: string): string {
  const limpa = msg.replace(/^.*?(?:ERROR|erro):\s*/i, "").trim();
  if (limpa && !/["]|\b[a-z]+_[a-z_]+\b/.test(limpa)) return limpa;
  return generica;
}

async function gate() {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    return { ok: false as const, message: "Só admin ou financeiro concilia o extrato do banco." };
  }
  return { ok: true as const, session, supabase: createClient() };
}

function revalidar() {
  // A Conciliação automática relê a página sozinha, uma vez por gesto (`lib/releitura.ts`).
  if (aTelaRele()) return;
  revalidatePath("/financeiro/conciliacao");
}

/** Fecha a conciliação da conta até o dia (na tela, o fim do mês: "Fechar
 *  outubro"). O banco confere as três condições de novo. */
export async function fecharConciliacao(contaId: string, ate: string): Promise<Resultado> {
  if (!UUID.safeParse(contaId).success || !DATA.safeParse(ate).success) return { ok: false, message: "Entrada inválida." };
  const g = await gate();
  if (!g.ok) return g;
  const { error } = await g.supabase.rpc("fechar_conciliacao", { p_conta_id: contaId, p_ate: ate });
  if (error) {
    console.error("[conciliacao.fechar]", error.message);
    return { ok: false, message: mensagemDoBanco(error.message, "Não foi possível fechar a conciliação. Tente de novo.") };
  }
  revalidar();
  return { ok: true };
}

/**
 * Reabre o mês fechado da conta (decisão 262), com o motivo (10 caracteres
 * ou mais): o mês anterior continua fechado se já tinha sido fechado alguma
 * vez. Devolve até quando a conta continua fechada (nulo, toda aberta).
 */
export async function reabrirMesDaConciliacao(
  contaId: string,
  motivo: string,
): Promise<{ ok: true; continuaFechadaAte: string | null } | { ok: false; message: string }> {
  if (!UUID.safeParse(contaId).success) return { ok: false, message: "Entrada inválida." };
  const texto = typeof motivo === "string" ? motivo.trim() : "";
  if (texto.length < 10) return { ok: false, message: "Explique o motivo (pelo menos 10 caracteres)." };
  if (texto.length > 1000) return { ok: false, message: "O motivo passa de 1.000 caracteres: resuma." };
  const g = await gate();
  if (!g.ok) return g;
  const { data, error } = await g.supabase.rpc("reabrir_mes_da_conciliacao", { p_conta_id: contaId, p_motivo: texto });
  if (error) {
    console.error("[conciliacao.reabrir_mes]", error.message);
    return { ok: false, message: mensagemDoBanco(error.message, "Não foi possível reabrir o mês. Tente de novo.") };
  }
  revalidar();
  const ate = (data as { continua_fechada_ate?: string | null } | null)?.continua_fechada_ate ?? null;
  return { ok: true, continuaFechadaAte: ate };
}
