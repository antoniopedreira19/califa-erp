import { History } from "lucide-react";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";
import { planoDoHistorico } from "@/lib/historico-cartoes/lancamento";
import type { HistoricoCartoesCarga, PlanoContaSubtipo, PlanoContaTipo } from "@/lib/types";
import { CargaDosCartoes, type CargaNaLista } from "./carga-dos-cartoes";

export const dynamic = "force-dynamic";

/** As cargas do histórico dos cartões (decisão 316): a lista e a planilha nova. */
export default async function HistoricoDosCartoesPage() {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    redirect("/home?reason=sem_permissao_financeira");
  }
  const supabase = createClient();
  const tenantId = session.activeTenant.id;
  const [cargasRes, tiposRes, subtiposRes] = await Promise.all([
    supabase
      .from("historico_cartoes_cargas")
      .select("id, arquivo, linhas, soma, vencimento_de, vencimento_ate, situacao, created_at, concluida_em, criada:profiles!criada_por(nome)")
      .eq("tenant_id", tenantId)
      // A que está entrando e a que parou no meio não são histórico de ninguém.
      .in("situacao", ["ativa", "substituida", "desfeita"])
      .order("created_at", { ascending: false })
      .limit(50),
    supabase.from("plano_contas_tipos").select("*").eq("tenant_id", tenantId).eq("ativo", true).returns<PlanoContaTipo[]>(),
    supabase.from("plano_contas_subtipos").select("*").eq("tenant_id", tenantId).eq("ativo", true).returns<PlanoContaSubtipo[]>(),
  ]);
  for (const r of [cargasRes, tiposRes, subtiposRes]) if (r.error) console.error("[historico-cartoes.page]", r.error.message);

  type Linha = Omit<CargaNaLista, "criada_por_nome"> & { criada: { nome: string | null } | null };
  const cargas = ((cargasRes.data ?? []) as unknown as Linha[]).map(
    ({ criada, ...c }): CargaNaLista => ({ ...c, soma: Number(c.soma), criada_por_nome: criada?.nome ?? null }),
  );

  return (
    <div className="space-y-6">
      <div>
        <BotaoVoltar reserva="/financeiro/cadastros" className="mb-3" />
        <PageHeader
          eyebrow="FINANCEIRO"
          title="Histórico dos cartões"
          description="As cargas da planilha dos cartões de crédito. Cada carga substitui a anterior, e o que foi classificado na tela é mantido."
          icon={History}
        />
      </div>
      <CargaDosCartoes cargas={cargas} plano={planoDoHistorico(tiposRes.data ?? [], subtiposRes.data ?? [])} />
    </div>
  );
}
