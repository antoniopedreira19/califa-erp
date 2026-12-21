"use server";

/**
 * Decisão 336: o saldo informado pelo banco, na conta de aplicação sem
 * extrato (ContaMax, Rende Fácil, XP). O financeiro informa o saldo que o
 * aplicativo do banco mostra no fim de um dia, com o comprovante, e a
 * diferença para o sistema vira um ajuste já conciliado na mão:
 * - positiva: o Rendimento de aplicação de sempre (um por conta e mês);
 * - negativa: lançamento de saída com o centro de custo escolhido;
 * - acima de 2% do saldo: recusada (é lançamento que falta).
 * As regras moram nas funções do banco (`previa_do_saldo_informado`,
 * `informar_saldo_do_banco`); aqui, o portão, a regional virando rateio e o
 * link do comprovante.
 */

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { rateioDaRegional, tabelasDoTd } from "@/lib/financeiro/rateio-da-regional";
import type { PlanoContaSubtipo, PlanoContaTipo } from "@/lib/types";

type Resultado<T extends object = object> = ({ ok: true } & T) | { ok: false; message: string };

const BUCKET = "contas-avulsas";
const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data do saldo.");

async function gate() {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    return { ok: false as const, message: "Só admin ou financeiro informa o saldo do banco." };
  }
  return { ok: true as const, session, supabase: createClient() };
}

/** O texto da exceção do banco já vem pronto para a tela; o técnico não. */
function mensagemDoBanco(msg: string, generica: string): string {
  const limpa = msg.replace(/^.*?(?:ERROR|erro):\s*/i, "").trim();
  if (limpa && !/["]|\b[a-z]+_[a-z_]+\b/.test(limpa)) return limpa;
  return generica;
}

// ---------------------------------------------------------------------
// O contexto do diálogo
// ---------------------------------------------------------------------

export interface ContextoDoSaldoInformado {
  tenantId: string;
  empresas: Array<{ id: string; nome: string }>;
  regionais: Array<{ id: string; nome: string; empresa_id: string }>;
  /** As empresas com a tabela de rateio (TD) completa. */
  empresasComTd: string[];
  /** Os tipos de entrada e de saída: o rendimento usa os de entrada, a diferença
   *  negativa os de saída e o 10 (Receita Financeira, abatendo o rendimento). */
  tipos: Array<Pick<PlanoContaTipo, "id" | "codigo" | "nome" | "natureza_padrao">>;
  subtipos: Array<Pick<PlanoContaSubtipo, "id" | "tipo_id" | "codigo" | "nome">>;
  /** A empresa gerencial e a regional da conta contábil (GoCrazy = California, SS);
   *  sem gerencial, a California, e sem regional, Todas (TD) — decisão 340. */
  padrao: { empresaId: string | null; regional: string };
}

export async function contextoDoSaldoInformado(contaId: string): Promise<Resultado<{ contexto: ContextoDoSaldoInformado }>> {
  if (!z.string().uuid().safeParse(contaId).success) return { ok: false, message: "Conta inválida." };
  const g = await gate();
  if (!g.ok) return g;
  const tenantId = g.session.activeTenant.id;
  const [contaRes, empresasRes, regionaisRes, tiposRes, subtiposRes, td] = await Promise.all([
    g.supabase
      .from("contas_bancarias")
      .select("empresa_contabil:empresas_contabeis!empresa_contabil_id(empresa_gerencial_id, regional_padrao_id)")
      .eq("id", contaId)
      .eq("tenant_id", tenantId)
      .maybeSingle(),
    g.supabase.from("empresas").select("id, nome_fantasia, razao_social").eq("tenant_id", tenantId).eq("ativo", true).order("nome_fantasia"),
    g.supabase.from("regionais").select("id, nome, empresa_id").eq("tenant_id", tenantId).eq("ativo", true).order("nome"),
    g.supabase
      .from("plano_contas_tipos")
      .select("id, codigo, nome, natureza_padrao")
      .eq("tenant_id", tenantId)
      .eq("ativo", true)
      .in("natureza_padrao", ["entrada", "saida", "ambos"])
      .order("codigo"),
    g.supabase.from("plano_contas_subtipos").select("id, tipo_id, codigo, nome").eq("tenant_id", tenantId).eq("ativo", true).order("codigo"),
    tabelasDoTd(g.supabase, tenantId),
  ]);
  const erro = contaRes.error ?? empresasRes.error ?? regionaisRes.error ?? tiposRes.error ?? subtiposRes.error;
  if (erro || !contaRes.data) {
    if (erro) console.error("[saldo_informado.contexto]", erro.message);
    return { ok: false, message: "Não foi possível abrir o formulário. Feche e abra de novo." };
  }
  const ec = (contaRes.data as unknown as { empresa_contabil: { empresa_gerencial_id: string | null; regional_padrao_id: string | null } | null })
    .empresa_contabil;
  const tipos = (tiposRes.data ?? []) as ContextoDoSaldoInformado["tipos"];
  const idsDosTipos = new Set(tipos.map((t) => t.id));
  const empresas = ((empresasRes.data ?? []) as Array<{ id: string; nome_fantasia: string | null; razao_social: string }>).map((e) => ({
    id: e.id,
    nome: e.nome_fantasia || e.razao_social,
  }));
  return {
    ok: true,
    contexto: {
      tenantId,
      empresas,
      regionais: (regionaisRes.data ?? []) as ContextoDoSaldoInformado["regionais"],
      empresasComTd: td.ok ? Object.keys(td.td) : [],
      tipos,
      subtipos: ((subtiposRes.data ?? []) as ContextoDoSaldoInformado["subtipos"]).filter((s) => idsDosTipos.has(s.tipo_id)),
      padrao: {
        empresaId: ec?.empresa_gerencial_id ?? empresas.find((e) => /california/i.test(e.nome))?.id ?? null,
        regional: ec?.regional_padrao_id ?? "td",
      },
    },
  };
}

// ---------------------------------------------------------------------
// A prévia
// ---------------------------------------------------------------------

export interface PreviaDoSaldoInformado {
  sistema: number;
  diferenca: number;
  limite: number;
  situacao: "bate" | "rendimento" | "negativo" | "grande";
  /** O código do rendimento que esta conta já tem no mês (um por conta e mês). */
  rendimentoDoMes: string | null;
  aConciliar: { n: number; soma: number };
  /** O que a planilha do financeiro tem nesta conta e o sistema ainda não. */
  naPlanilha: Array<{ data: string; valor: number; descricao: string | null; fornecedor: string | null }>;
}

const previaSchema = z.object({ contaId: z.string().uuid(), data: dataIso, valor: z.number().finite() });

export async function previaDoSaldoInformado(input: unknown): Promise<Resultado<{ previa: PreviaDoSaldoInformado }>> {
  const p = previaSchema.safeParse(input);
  if (!p.success) return { ok: false, message: p.error.issues[0]?.message ?? "Entrada inválida." };
  const g = await gate();
  if (!g.ok) return g;
  const { data, error } = await g.supabase.rpc("previa_do_saldo_informado", {
    p_conta_id: p.data.contaId,
    p_data: p.data.data,
    p_valor: p.data.valor,
  });
  if (error || !data) {
    if (error) console.error("[saldo_informado.previa]", error.message);
    return { ok: false, message: mensagemDoBanco(error?.message ?? "", "Não foi possível calcular a diferença. Tente de novo.") };
  }
  const r = data as {
    sistema: number | string;
    diferenca: number | string;
    limite: number | string;
    situacao: PreviaDoSaldoInformado["situacao"];
    rendimento_do_mes: string | null;
    a_conciliar: { n: number; soma: number | string };
    na_planilha: Array<{ data: string; valor: number | string; descricao: string | null; fornecedor: string | null }>;
  };
  return {
    ok: true,
    previa: {
      sistema: Number(r.sistema),
      diferenca: Number(r.diferenca),
      limite: Number(r.limite),
      situacao: r.situacao,
      rendimentoDoMes: r.rendimento_do_mes,
      aConciliar: { n: Number(r.a_conciliar?.n ?? 0), soma: Number(r.a_conciliar?.soma ?? 0) },
      naPlanilha: (r.na_planilha ?? []).map((x) => ({ ...x, valor: Number(x.valor) })),
    },
  };
}

// ---------------------------------------------------------------------
// Informar
// ---------------------------------------------------------------------

const informarSchema = z.object({
  contaId: z.string().uuid(),
  data: dataIso,
  valor: z.number().finite(),
  comprovantePath: z.string().min(1, "Anexe o comprovante do saldo (print ou PDF do aplicativo)."),
  comprovanteNome: z.string().trim().max(200),
  empresaId: z.string().uuid("Escolha a empresa.").nullable(),
  /** "td" ou o id da regional. */
  regional: z.string().nullable(),
  tipoId: z.string().uuid().nullable(),
  subtipoId: z.string().uuid().nullable(),
});

export async function informarSaldoDoBanco(
  input: unknown,
): Promise<Resultado<{ diferenca: number; ajuste: boolean; conciliados: number }>> {
  const p = informarSchema.safeParse(input);
  if (!p.success) return { ok: false, message: p.error.issues[0]?.message ?? "Entrada inválida." };
  const d = p.data;
  const g = await gate();
  if (!g.ok) return g;
  const tenantId = g.session.activeTenant.id;
  if (!d.comprovantePath.startsWith(`${tenantId}/saldos-informados/`)) {
    return { ok: false, message: "Anexe o comprovante do saldo (print ou PDF do aplicativo)." };
  }

  // O rendimento leva o rateio da regional (TD pela tabela da empresa, ou
  // uma regional a 100%), como o rendimento lançado pelo Novo lançamento.
  let rateio: Array<{ regional_id: string; percentual: number }> = [];
  if (d.empresaId && d.regional) {
    const previa = await g.supabase.rpc("previa_do_saldo_informado", { p_conta_id: d.contaId, p_data: d.data, p_valor: d.valor });
    if ((previa.data as { situacao?: string } | null)?.situacao === "rendimento") {
      const r = await rateioDaRegional(g.supabase, tenantId, d.empresaId, d.regional, null);
      if (!r.ok) return { ok: false, message: r.message };
      rateio = r.rateio ?? [];
    }
  }

  const { data, error } = await g.supabase.rpc("informar_saldo_do_banco", {
    p_conta_id: d.contaId,
    p_data: d.data,
    p_valor: d.valor,
    p_comprovante_path: d.comprovantePath,
    p_comprovante_nome: d.comprovanteNome,
    p_empresa_id: d.empresaId,
    p_rateio: rateio,
    p_regional_id: d.regional && d.regional !== "td" ? d.regional : null,
    p_tipo_id: d.tipoId,
    p_subtipo_id: d.subtipoId,
    // Ignorado no banco desde a decisão 340: a conta precisa estar em dia.
    p_conciliar_tudo: false,
  });
  if (error || !data) {
    if (error) console.error("[saldo_informado.informar]", error.message);
    return { ok: false, message: mensagemDoBanco(error?.message ?? "", "Não foi possível gravar o saldo. Tente de novo.") };
  }
  const r = data as { diferenca: number | string; ajuste_lancamento_id: string | null; conciliados: number };

  revalidatePath("/financeiro/conciliacao");
  revalidatePath("/financeiro/contas-a-receber");
  revalidatePath("/financeiro/fluxo-caixa");
  return { ok: true, diferenca: Number(r.diferenca), ajuste: !!r.ajuste_lancamento_id, conciliados: Number(r.conciliados ?? 0) };
}

// ---------------------------------------------------------------------
// O comprovante
// ---------------------------------------------------------------------

/** O link do comprovante (URL assinada de 10 minutos). */
export async function urlDoComprovanteDoSaldo(path: string): Promise<Resultado<{ url: string }>> {
  const g = await gate();
  if (!g.ok) return g;
  if (!path.startsWith(`${g.session.activeTenant.id}/saldos-informados/`)) return { ok: false, message: "Comprovante não encontrado." };
  const { data, error } = await g.supabase.storage.from(BUCKET).createSignedUrl(path, 600);
  if (error || !data) return { ok: false, message: "Não foi possível abrir o comprovante." };
  return { ok: true, url: data.signedUrl };
}
