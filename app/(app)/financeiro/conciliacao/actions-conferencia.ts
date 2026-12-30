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
import { rateioDaRegional } from "@/lib/financeiro/rateio-da-regional";

type Resultado<T extends object = object> = ({ ok: true } & T) | { ok: false; message: string };

const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data do saldo.");

async function gate() {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    return { ok: false as const, message: "Só admin ou financeiro confere a conta." };
  }
  return { ok: true as const, supabase: createClient(), tenantId: session.activeTenant.id };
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

// ---------------------------------------------------------------------
// A corrente e a aplicação automática (decisão 370)
// ---------------------------------------------------------------------

export interface LeituraDoPar {
  sistemaCorrente: number;
  sistemaAplicacao: number;
  diferenca: number;
  situacao: "bate" | "rendimento" | "diferenca";
  /** Da aplicação para a corrente (resgate); negativo, aplicação. */
  transferencia: number;
  rendimento: number;
  /** O mês já tem o rendimento: a sobra entra como complemento. */
  complemento: boolean;
  aConciliar: { n: number; soma: number };
}

const parSchema = z.object({
  contaId: z.string().uuid(),
  data: dataIso,
  corrente: z.number().finite("Informe o saldo da conta corrente."),
  aplicacao: z.number().finite("Informe o saldo da aplicação."),
});

type Supabase = ReturnType<typeof createClient>;

async function lerPar(supabase: Supabase, d: z.infer<typeof parSchema>): Promise<Resultado<{ leitura: LeituraDoPar }>> {
  const { data, error } = await supabase.rpc("previa_dos_saldos_do_par", {
    p_conta_id: d.contaId,
    p_data: d.data,
    p_corrente: d.corrente,
    p_aplicacao: d.aplicacao,
  });
  if (error || !data) {
    if (error) console.error("[conciliacao.previa_do_par]", error.message);
    return { ok: false, message: mensagemDoBanco(error?.message ?? "", "Não foi possível calcular a diferença. Tente de novo.") };
  }
  const r = data as Record<"sistema_corrente" | "sistema_aplicacao" | "diferenca" | "transferencia" | "rendimento", number | string> & {
    situacao: LeituraDoPar["situacao"];
    complemento: boolean;
    a_conciliar: { n: number; soma: number | string };
  };
  return {
    ok: true,
    leitura: {
      sistemaCorrente: Number(r.sistema_corrente),
      sistemaAplicacao: Number(r.sistema_aplicacao),
      diferenca: Number(r.diferenca),
      situacao: r.situacao,
      transferencia: Number(r.transferencia),
      rendimento: Number(r.rendimento),
      complemento: r.complemento,
      aConciliar: { n: Number(r.a_conciliar.n), soma: Number(r.a_conciliar.soma) },
    },
  };
}

/** O que vai ser lançado com estes dois saldos, antes de gravar. */
export async function previaDosSaldosDoPar(input: unknown): Promise<Resultado<{ leitura: LeituraDoPar }>> {
  const p = parSchema.safeParse(input);
  if (!p.success) return { ok: false, message: p.error.issues[0]?.message ?? "Entrada inválida." };
  const g = await gate();
  if (!g.ok) return g;
  return lerPar(g.supabase, p.data);
}

const informarParSchema = parSchema.extend({
  aplicacaoId: z.string().uuid(),
  comprovantePath: informarSchema.shape.comprovantePath,
  comprovanteNome: informarSchema.shape.comprovanteNome,
});

/**
 * Grava os dois saldos do banco. Quando a soma bate, ou sobra até 2% da
 * aplicação, o banco lança a transferência automática que falta e o rendimento.
 */
export async function informarSaldosDoPar(
  input: unknown,
): Promise<Resultado<{ diferenca: number; transferencia: number; rendimento: number }>> {
  const p = informarParSchema.safeParse(input);
  if (!p.success) return { ok: false, message: p.error.issues[0]?.message ?? "Entrada inválida." };
  const g = await gate();
  if (!g.ok) return g;
  const d = p.data;

  // O título de rendimento leva o rateio da regional da conta contábil (ou a
  // tabela da empresa); sem ela, o rendimento entra só como lançamento.
  const previa = await lerPar(g.supabase, d);
  if (!previa.ok) return previa;
  let rateio: Array<{ regional_id: string; percentual: number }> = [];
  if (previa.leitura.rendimento > 0 && !previa.leitura.complemento) {
    const { data: conta, error } = await g.supabase
      .from("contas_bancarias")
      .select("empresa_contabil:empresas_contabeis!empresa_contabil_id(empresa_gerencial_id, regional_padrao_id)")
      .eq("id", d.aplicacaoId)
      .eq("tenant_id", g.tenantId)
      .maybeSingle();
    if (error) console.error("[conciliacao.rateio_do_par]", error.message);
    const ec = (conta as unknown as { empresa_contabil: { empresa_gerencial_id: string | null; regional_padrao_id: string | null } | null } | null)
      ?.empresa_contabil;
    if (ec?.empresa_gerencial_id) {
      const r = await rateioDaRegional(g.supabase, g.tenantId, ec.empresa_gerencial_id, ec.regional_padrao_id ?? "td", null);
      if (r.ok) rateio = r.rateio ?? [];
    }
  }

  const { data, error } = await g.supabase.rpc("informar_saldos_do_par", {
    p_conta_id: d.contaId,
    p_data: d.data,
    p_corrente: d.corrente,
    p_aplicacao: d.aplicacao,
    p_comprovante_path: d.comprovantePath,
    p_comprovante_nome: d.comprovanteNome,
    p_rateio: rateio,
  });
  if (error || !data) {
    if (error) console.error("[conciliacao.informar_saldos_do_par]", error.message);
    return { ok: false, message: mensagemDoBanco(error?.message ?? "", "Não foi possível gravar os saldos. Tente de novo.") };
  }
  const r = data as Record<"diferenca" | "transferencia" | "rendimento", number | string>;
  revalidatePath("/financeiro/conciliacao");
  revalidatePath("/financeiro/contas-a-receber");
  revalidatePath("/financeiro/fluxo-caixa");
  return { ok: true, diferenca: Number(r.diferenca), transferencia: Number(r.transferencia), rendimento: Number(r.rendimento) };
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
