"use server";

/**
 * Decisão 358: informar o saldo do banco e fechar a conta sem extrato, pela
 * Movimentação. As regras moram nas funções do banco
 * (`informar_saldo_da_conta`, `fechar_conciliacao_pelo_saldo`); aqui, o
 * portão e a mensagem.
 */

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

type Resultado<T extends object = object> = ({ ok: true } & T) | { ok: false; message: string };

const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data do saldo.");

async function gate() {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    return { ok: false as const, message: "Só admin ou financeiro confere a conta." };
  }
  return { ok: true as const, supabase: createClient() };
}

/** O texto da exceção do banco já vem pronto para a tela; o técnico não. */
function mensagemDoBanco(msg: string, generica: string): string {
  const limpa = msg.replace(/^.*?(?:ERROR|erro):\s*/i, "").trim();
  if (limpa && !/["]|\b[a-z]+_[a-z_]+\b/.test(limpa)) return limpa;
  return generica;
}

const informarSchema = z.object({
  contaId: z.string().uuid(),
  data: dataIso,
  valor: z.number().finite("Informe o saldo do aplicativo do banco."),
  comprovantePath: z.string().min(1, "Anexe o comprovante do saldo (print ou PDF do aplicativo)."),
  comprovanteNome: z.string().trim().max(200),
});

/** Grava o saldo do banco num dia. A diferença fica registrada, sem ajuste. */
export async function informarSaldoDaConta(input: unknown): Promise<Resultado<{ diferenca: number }>> {
  const p = informarSchema.safeParse(input);
  if (!p.success) return { ok: false, message: p.error.issues[0]?.message ?? "Entrada inválida." };
  const g = await gate();
  if (!g.ok) return g;
  const d = p.data;
  const { data, error } = await g.supabase.rpc("informar_saldo_da_conta", {
    p_conta_id: d.contaId,
    p_data: d.data,
    p_valor: d.valor,
    p_comprovante_path: d.comprovantePath,
    p_comprovante_nome: d.comprovanteNome,
  });
  if (error || !data) {
    if (error) console.error("[conciliacao.informar_saldo_da_conta]", error.message);
    return { ok: false, message: mensagemDoBanco(error?.message ?? "", "Não foi possível gravar o saldo. Tente de novo.") };
  }
  revalidatePath("/financeiro/conciliacao");
  return { ok: true, diferenca: Number((data as { diferenca: number | string }).diferenca) };
}

const fecharSchema = z.object({ contaId: z.string().uuid(), ate: dataIso });

/** Fecha a conta até o dia do saldo informado, se bate e nada falta conciliar. */
export async function fecharPeloSaldo(input: unknown): Promise<Resultado> {
  const p = fecharSchema.safeParse(input);
  if (!p.success) return { ok: false, message: p.error.issues[0]?.message ?? "Entrada inválida." };
  const g = await gate();
  if (!g.ok) return g;
  const { error } = await g.supabase.rpc("fechar_conciliacao_pelo_saldo", { p_conta_id: p.data.contaId, p_ate: p.data.ate });
  if (error) {
    console.error("[conciliacao.fechar_pelo_saldo]", error.message);
    return { ok: false, message: mensagemDoBanco(error.message, "Não foi possível fechar a conta. Tente de novo.") };
  }
  revalidatePath("/financeiro/conciliacao");
  return { ok: true };
}
