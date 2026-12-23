import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Landmark, Clock, ArrowRight, FileText, Files, Handshake, Receipt, Scale, TrendingUp, Wallet, BookOpen, FolderKanban, PieChart, type LucideIcon } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import { carregarPendenciasFiscais, detalheFiscal } from "./pendencias-fiscais";
import { carregarResumo } from "./_resumo/carregar";
import { ResumoFinanceiro } from "./_resumo/resumo-financeiro";
import { BotaoValoresOcultos, ProvedorValoresOcultos } from "@/components/valores-ocultos";

export const dynamic = "force-dynamic";

export default async function CentralFinanceiraPage() {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    redirect("/home?reason=sem_permissao_financeira");
  }

  const supabase = createClient();

  const [aguardandoRes, ppsRes, aFaturarRes, inadimplentesRes] = await Promise.all([
    supabase
      .from("jobs")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", session.activeTenant.id)
      .eq("status", "aguardando_abertura"),
    supabase
      .from("pedidos_compra")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", session.activeTenant.id)
      .eq("status", "em_avaliacao"),
    supabase
      .from("vw_faturamento_pendente")
      .select("origem_id", { count: "exact", head: true })
      .eq("tenant_id", session.activeTenant.id),
    supabase
      .from("titulos_receber")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", session.activeTenant.id)
      .eq("status", "em_aberto")
      .lt("data_vencimento", hojeEmSaoPauloIso()),
  ]);
  const aguardandoCount = aguardandoRes.count;
  const ppsCount = ppsRes.count;
  const aFaturarCount = aFaturarRes.count ?? 0;
  const inadimplentesCount = inadimplentesRes.count ?? 0;

  // Os valores em R$ começam ocultos, com o olho no cabeçalho (decisão 350).
  return (
    <ProvedorValoresOcultos>
    <div className="space-y-8">
      <PageHeader
        eyebrow="FINANCEIRO"
        title="Central Financeira"
        description="Ponto central pra decisões financeiras. Mais cards (DRE, conciliação, aprovações) chegam nas próximas fases."
        icon={Landmark}
        topActions={<BotaoValoresOcultos />}
      />

      {/* Decisão 315: o Resumo, por streaming, para não segurar os cartões. */}
      <Suspense fallback={<div className="h-[640px] animate-pulse rounded-2xl bg-muted/50" />}>
        <Resumo
          tenantId={session.activeTenant.id}
          // O Resumo soma todas as empresas. Com o seletor do cabeçalho
          // filtrando, o link pede todas, para a lista somar o mesmo.
          empresas={session.activeEmpresas.length > 0 ? session.empresasVisiveis.map((e) => e.id) : []}
        />
      </Suspense>

      <div className="grid gap-4 md:grid-cols-2">
        <FinanceiroCard
          href="/financeiro/abertura-de-job"
          icon={Clock}
          title="Abertura de Job"
          description="Confira os jobs enviados pela produção e complete o registro financeiro para abri-los."
          count={aguardandoCount ?? 0}
        />
        {/* Ao lado da Abertura (decisão 207): a mesma lista de jobs, com a
            Rentabilidade de cada um. Sem contagem — não é fila. */}
        <FinanceiroCard
          href="/financeiro/resultado-de-job"
          icon={PieChart}
          title="Resultado de Job"
          description="Acompanhar valor, faturamento e rentabilidade de cada job aberto no financeiro."
        />
        <FinanceiroCard
          href="/financeiro/contas-a-pagar"
          icon={Wallet}
          title="Contas a Pagar"
          description="Aprovar Pedidos de Compra, gerir avulsas e recorrências, dar baixa em aprovados."
          count={ppsCount ?? 0}
        />
        <FinanceiroCard
          href="/financeiro/contas-a-receber"
          icon={Receipt}
          title="Contas a Receber"
          description="Emitir NF a partir de jobs e BVs, acompanhar títulos até o recebimento."
          count={aFaturarCount + inadimplentesCount}
        />
        {/* Módulo fiscal (entrega 2): as guias a aprovar pedem o cálculo da
            Apuração — o cartão chega por streaming, sem segurar a Central. */}
        <Suspense fallback={<FinanceiroCard {...CARTAO_FISCAL} />}>
          <CartaoFiscal tenantId={session.activeTenant.id} />
        </Suspense>
        {/* Decisão 271: o controle das notas emitidas e das tomadas, ao lado
            do Fiscal. Sem contagem — não é fila. */}
        <FinanceiroCard
          href="/financeiro/notas-fiscais"
          icon={Files}
          title="Notas Fiscais"
          description="As notas que os CNPJs do grupo emitem e as que eles tomam."
        />
        <FinanceiroCard
          href="/financeiro/fluxo-caixa"
          icon={TrendingUp}
          title="Fluxo de caixa"
          description="Previsto + realizado por dia, semana ou mês, com saldo projetado."
        />
        <FinanceiroCard
          href="/financeiro/conciliacao"
          icon={BookOpen}
          title="Conciliação Bancária"
          description="Extrato por conta bancária. Base pra bater com o extrato do banco e pra o DRE."
        />
        <FinanceiroCard
          href="/financeiro/mutuos"
          icon={Handshake}
          title="Mútuos entre empresas"
          description="Quem deve a quem entre os CNPJs do grupo e com as empresas de fora."
        />
        <FinanceiroCard
          href="/financeiro/cadastros"
          icon={FolderKanban}
          title="Cadastros do Financeiro"
          description="Contas bancárias, plano de contas e cartões de crédito — a base pra operar o financeiro."
        />
        {/* Cards futuros: DRE, aprovações de pagamentos */}
      </div>
    </div>
    </ProvedorValoresOcultos>
  );
}

async function Resumo({ tenantId, empresas }: { tenantId: string; empresas: string[] }) {
  const resumo = await carregarResumo(tenantId, hojeEmSaoPauloIso()).catch((e: unknown) => {
    console.error("[central.resumo]", e instanceof Error ? e.message : e);
    return null;
  });
  if (!resumo) {
    return (
      <p className="rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground shadow-soft">
        Não foi possível carregar o resumo agora. Atualize a página para tentar de novo.
      </p>
    );
  }
  return <ResumoFinanceiro resumo={resumo} empresas={empresas} />;
}

const CARTAO_FISCAL = {
  href: "/financeiro/fiscal",
  icon: Scale,
  title: "Fiscal",
  description:
    "Apurar os impostos de cada mês e trimestre, aprovar as guias com a contabilidade e dar baixa nos impostos a pagar.",
};

/** O cartão Fiscal: guias a aprovar + impostos que vencem em 7 dias + vencidos. */
async function CartaoFiscal({ tenantId }: { tenantId: string }) {
  const p = await carregarPendenciasFiscais(tenantId);
  return (
    <FinanceiroCard
      {...CARTAO_FISCAL}
      count={(p.guiasAAprovar ?? 0) + p.vencendo + p.vencidos}
      detalhe={detalheFiscal(p)}
    />
  );
}

function FinanceiroCard({
  href,
  icon: Icon,
  title,
  description,
  count,
  detalhe,
}: {
  href: string;
  icon: LucideIcon;
  title: string;
  description: string;
  count?: number;
  /** O detalhe da contagem, ao lado de "N pendentes" (só o Fiscal). */
  detalhe?: string;
}) {
  return (
    <Link
      href={href}
      prefetch={false}
      className="group relative flex flex-col rounded-2xl border border-border bg-card p-6 shadow-soft transition-all hover:border-california-red/30 hover:shadow-elevated"
    >
      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-california-red/10 text-california-red">
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="mt-4 text-lg font-semibold text-foreground group-hover:text-california-red transition-colors">
        {title}
      </h3>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      {count !== undefined && (
        <div className="mt-6 flex items-center justify-between border-t border-border pt-4">
          <p className="text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">{count}</span>{" "}
            {count === 1 ? "pendente" : "pendentes"}
            {detalhe ? ` · ${detalhe}` : null}
          </p>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-california-red">
            Abrir
            <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
          </span>
        </div>
      )}
      {count === undefined && (
        <div className="mt-6 flex items-center justify-end border-t border-border pt-4">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-california-red">
            Abrir
            <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
          </span>
        </div>
      )}
    </Link>
  );
}
