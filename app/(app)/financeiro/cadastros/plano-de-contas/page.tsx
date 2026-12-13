import { redirect } from "next/navigation";
import { ListTree } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type {
  PlanoContaTipo,
  PlanoContaSubtipo,
  PlanoContabilConta,
  PlanoDeparaAtual,
  PlanoDeparaPlanilha,
  UsoDoParDaPlanilha,
  PlanoNovoSubtipo,
  PlanoNovoTipo,
} from "@/lib/types";
import { PlanoContasTree } from "./plano-contas-tree";
import { ABAS_DO_PLANO, type AbaDoPlano } from "@/lib/financeiro/plano-novo";
import { AbasDoPlano } from "./abas-do-plano";
import { PageHeader } from "@/components/ui/page-header";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function PlanoDeContasPage({ searchParams }: Props) {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    redirect("/home?reason=sem_permissao_financeira");
  }
  const supabase = createClient();
  const params = await searchParams;
  // Decisão 304: o plano atual na primeira aba; o novo, o de-para, o contábil e a ponte nas outras.
  const aba: AbaDoPlano = ABAS_DO_PLANO.find((a) => a === params.aba) ?? "atual";

  const [tiposRes, subtiposRes, lancTipoRes, lancSubtipoRes, tiposNovosRes, subtiposNovosRes, deparaRes, contasRes, planilhaRes, usoRes] =
    await Promise.all([
      supabase
        .from("plano_contas_tipos")
        .select("*")
        .eq("tenant_id", session.activeTenant.id)
        .order("codigo", { ascending: true })
        .returns<PlanoContaTipo[]>(),
      supabase
        .from("plano_contas_subtipos")
        .select("*")
        .eq("tenant_id", session.activeTenant.id)
        .order("codigo", { ascending: true })
        .returns<PlanoContaSubtipo[]>(),
      // Ids de tipos que já têm lançamento — bloqueia edição de código na UI
      supabase
        .from("lancamentos_financeiros")
        .select("plano_conta_tipo_id")
        .eq("tenant_id", session.activeTenant.id),
      // Ids de subtipos que já têm lançamento
      supabase
        .from("lancamentos_financeiros")
        .select("plano_conta_subtipo_id")
        .eq("tenant_id", session.activeTenant.id),
      supabase
        .from("plano_novo_tipos")
        .select("id, tenant_id, codigo, nome, linha_dre, nota, ativo")
        .eq("tenant_id", session.activeTenant.id)
        .returns<PlanoNovoTipo[]>(),
      supabase
        .from("plano_novo_subtipos")
        .select("id, tenant_id, tipo_id, codigo, nome, linha_dre, nota, codigo_anterior, ponte_contabil, origem_planilha, novo, ativo")
        .eq("tenant_id", session.activeTenant.id)
        .returns<PlanoNovoSubtipo[]>(),
      supabase
        .from("plano_depara_atual")
        .select("id, tenant_id, subtipo_atual_id, subtipo_novo_id, ordem")
        .eq("tenant_id", session.activeTenant.id)
        .returns<PlanoDeparaAtual[]>(),
      supabase
        .from("plano_contabil_contas")
        .select("id, tenant_id, codigo, nome, sintetica, ordem, ativo")
        .eq("tenant_id", session.activeTenant.id)
        .order("ordem", { ascending: true })
        .returns<PlanoContabilConta[]>(),
      supabase
        .from("plano_depara_planilha")
        .select("id, tenant_id, grupo, cod, subtipo_novo_id, tipo_novo_id, linha_dre, como")
        .eq("tenant_id", session.activeTenant.id)
        .returns<PlanoDeparaPlanilha[]>(),
      // Quantas linhas do histórico cada par tem: agregação no banco, não as linhas.
      supabase.rpc("plano_depara_planilha_uso", { p_tenant_id: session.activeTenant.id }),
    ]);
  for (const [nome, r] of [
    ["plano_novo_tipos", tiposNovosRes],
    ["plano_novo_subtipos", subtiposNovosRes],
    ["plano_depara_atual", deparaRes],
    ["plano_contabil_contas", contasRes],
    ["plano_depara_planilha", planilhaRes],
    ["plano_depara_planilha_uso", usoRes],
  ] as const) {
    if (r.error) console.error(`[${nome}.page]`, r.error.message);
  }

  if (tiposRes.error)
    console.error("[plano_contas_tipos.page]", tiposRes.error.message);
  if (subtiposRes.error)
    console.error("[plano_contas_subtipos.page]", subtiposRes.error.message);
  // lancamentos_financeiros pode não existir ainda — falha silenciosa

  const tipos = tiposRes.data ?? [];
  const subtipos = subtiposRes.data ?? [];
  const tiposComLancamento = Array.from(
    new Set(
      (lancTipoRes.data ?? []).map(
        (r: { plano_conta_tipo_id: string }) => r.plano_conta_tipo_id,
      ),
    ),
  );
  const subtiposComLancamento = Array.from(
    new Set(
      (lancSubtipoRes.data ?? []).map(
        (r: { plano_conta_subtipo_id: string | null }) =>
          r.plano_conta_subtipo_id,
      ),
    ),
  ).filter((id): id is string => id !== null);

  const canEdit =
    session.activeRole === "administrador" ||
    session.activeRole === "financeiro";

  return (
    <div className="space-y-6">
      <div>
        <BotaoVoltar reserva="/financeiro/cadastros" className="mb-3" />
        <PageHeader
          eyebrow="FINANCEIRO"
          title="Plano de contas"
          description="O plano atual classifica cada lançamento e é a base da DRE. O plano novo e o contábil convivem com ele, ligados pelo de-para e pela ponte."
          icon={ListTree}
        />
      </div>

      <AbasDoPlano
        inicial={aba}
        tiposAtuais={tipos}
        subtiposAtuais={subtipos}
        tiposNovos={tiposNovosRes.data ?? []}
        subtiposNovos={subtiposNovosRes.data ?? []}
        depara={deparaRes.data ?? []}
        contas={contasRes.data ?? []}
        deparaDaPlanilha={planilhaRes.data ?? []}
        usoDaPlanilha={((usoRes.data ?? []) as UsoDoParDaPlanilha[]).map((u) => ({ ...u, linhas: Number(u.linhas), linhas_recentes: Number(u.linhas_recentes) }))}
        atual={
          <PlanoContasTree
            tipos={tipos}
            subtipos={subtipos}
            tiposComLancamento={tiposComLancamento}
            subtiposComLancamento={subtiposComLancamento}
            canEdit={canEdit}
          />
        }
      />
    </div>
  );
}
