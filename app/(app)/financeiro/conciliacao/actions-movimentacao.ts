"use server";

/**
 * As ações da aba Movimentação (decisão 299). Gravam pelas funções do banco
 * `trocar_conta_prevista` e `conciliar_na_mao`, que conferem o papel (admin
 * ou financeiro), o tenant e o período fechado, e auditam.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

type Resultado = { ok: true } | { ok: false; erro: string };

const UUID = z.string().uuid();
const ORIGENS = ["pp", "avulsa", "recorrente", "desembolso", "titulo", "fatura_cartao", "pp_devolucao_verba"] as const;

async function gate() {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    return { ok: false as const, erro: "Só admin ou financeiro mexe na movimentação da conta." };
  }
  return { ok: true as const, supabase: createClient() };
}

/** A mensagem do banco quando é frase para o usuário; senão, a genérica. */
function mensagemDoBanco(msg: string, generica: string): string {
  const limpa = msg.replace(/^.*?(?:ERROR|erro):\s*/i, "").trim();
  if (limpa && !/["]|\b[a-z]+_[a-z_]+\b/.test(limpa)) return limpa;
  return generica;
}

/** "<origem>:<id>" da linha da Movimentação. */
function separar(documento: string): { origem: string; id: string } | null {
  const i = documento.indexOf(":");
  if (i < 0) return null;
  const origem = documento.slice(0, i);
  const id = documento.slice(i + 1);
  return UUID.safeParse(id).success ? { origem, id } : null;
}

/** Troca a conta em que o previsto vai cair. `contaId` nulo volta ao padrão. */
export async function trocarContaPrevista(entrada: { documento: string; contaId: string | null }): Promise<Resultado> {
  const doc = separar(entrada.documento);
  if (!doc || !(ORIGENS as readonly string[]).includes(doc.origem)) return { ok: false, erro: "Título inválido." };
  if (entrada.contaId !== null && !UUID.safeParse(entrada.contaId).success) return { ok: false, erro: "Conta inválida." };
  const g = await gate();
  if (!g.ok) return g;
  const { error } = await g.supabase.rpc("trocar_conta_prevista", {
    p_origem_tipo: doc.origem,
    p_origem_id: doc.id,
    p_conta_id: entrada.contaId,
  });
  if (error) {
    console.error("[conciliacao.trocar_conta_prevista]", error.message);
    return { ok: false, erro: mensagemDoBanco(error.message, "Não foi possível trocar a conta prevista.") };
  }
  revalidatePath("/financeiro/conciliacao");
  return { ok: true };
}

/** Concilia na mão (sem extrato) o lançamento realizado, ou desfaz. */
export async function conciliarNaMao(entrada: { documento: string; conciliar: boolean }): Promise<Resultado> {
  const doc = separar(entrada.documento);
  if (!doc || doc.origem !== "lancamento") return { ok: false, erro: "Só o lançamento do sistema concilia na mão." };
  const g = await gate();
  if (!g.ok) return g;
  const { error } = await g.supabase.rpc("conciliar_na_mao", {
    p_lancamento_id: doc.id,
    p_conciliar: entrada.conciliar === true,
  });
  if (error) {
    console.error("[conciliacao.conciliar_na_mao]", error.message);
    return { ok: false, erro: mensagemDoBanco(error.message, "Não foi possível conciliar o lançamento.") };
  }
  revalidatePath("/financeiro/conciliacao");
  return { ok: true };
}
