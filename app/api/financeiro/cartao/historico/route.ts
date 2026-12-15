import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { cartoesDasFaturas, type FaturaDoHistorico } from "@/lib/historico-cartoes/lancamento";

export const dynamic = "force-dynamic";

/**
 * `GET /api/financeiro/cartao/historico` — os lançamentos da carga ativa do
 * histórico dos cartões (decisão 316), para a aba Cartão e para a conferência
 * de uma planilha nova.
 *
 * Rota à parte, e não na página de Contas a Pagar: são ~10 mil linhas (2 MB,
 * ~210 KB comprimidos) que só interessam a quem abre o Histórico.
 */
export async function GET() {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    return NextResponse.json({ error: "Você não tem permissão para ver o histórico dos cartões." }, { status: 403 });
  }
  const supabase = createClient();
  const tenantId = session.activeTenant.id;
  const [listaRes, faturasRes, cargaRes] = await Promise.all([
    supabase.rpc("historico_cartoes_lista", { p_tenant_id: tenantId }),
    // Uma linha por fatura: de lá saem os cartões, com banco, bandeira e "em uso".
    supabase.rpc("historico_cartoes_faturas", { p_tenant_id: tenantId }),
    supabase
      .from("historico_cartoes_cargas")
      .select("arquivo, vencimento_de, vencimento_ate, concluida_em, criada:profiles!criada_por(nome)")
      .eq("tenant_id", tenantId)
      .eq("situacao", "ativa")
      .maybeSingle(),
  ]);
  const erro = listaRes.error ?? faturasRes.error ?? cargaRes.error;
  if (erro) {
    console.error("[historico-cartoes.lista]", erro.message);
    return NextResponse.json({ error: "Não foi possível ler o histórico dos cartões. Tente de novo." }, { status: 500 });
  }
  const carga = cargaRes.data as unknown as {
    arquivo: string;
    vencimento_de: string;
    vencimento_ate: string;
    concluida_em: string;
    criada: { nome: string | null } | null;
  } | null;
  return NextResponse.json({
    linhas: listaRes.data ?? [],
    cartoes: cartoesDasFaturas((faturasRes.data ?? []) as FaturaDoHistorico[]),
    carga: carga && {
      arquivo: carga.arquivo,
      de: carga.vencimento_de.slice(0, 7),
      ate: carga.vencimento_ate.slice(0, 7),
      carregadaEm: carga.concluida_em,
      quem: carga.criada?.nome ?? null,
    },
  });
}
