import Link from "next/link";
import { BarChart3, ArrowRight, TrendingUp, FileText, ScrollText, Scale, type LucideIcon } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { PageHeader } from "@/components/ui/page-header";

export const dynamic = "force-dynamic";

export default async function RelatoriosPage() {
  const session = await requireSession();
  // A DRE e as partes do histórico da planilha (decisão 211) são de admin e financeiro, como o histórico.
  // Três telas desde 08/12/2026: DRE (em abas), Faturamento (em abas) e Rentabilidade (sistema e histórico juntos).
  const veHistorico = session.activeRole === "administrador" || session.activeRole === "financeiro";

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="RELATÓRIOS"
        title="Relatórios gerenciais"
        description="Dashboards de leitura sobre operação e financeiro. Novos relatórios aparecem aqui à medida que os módulos vão sendo liberados."
        icon={BarChart3}
      />

      <div className="grid gap-4 md:grid-cols-2">
        {veHistorico && (
          <RelatorioCard
            href="/relatorios/consolidada-historico"
            icon={ScrollText}
            title="DRE"
            description="A DRE consolidada das empresas, a de cada empresa e o resultado por regional, com o detalhe de serviço, imposto, SG&A e projetos proprietários."
          />
        )}
        <RelatorioCard
          href="/relatorios/faturamento"
          icon={FileText}
          title="Faturamento"
          description={
            veHistorico
              ? "Valor contratado × valor faturado por job, e as notas emitidas por CNPJ, mês a mês."
              : "Valor contratado × valor faturado por job, com saldo e status (Não Faturado, Parcial, Faturado)."
          }
        />
        <RelatorioCard
          href="/relatorios/rentabilidade"
          icon={TrendingUp}
          title="Rentabilidade"
          description={
            veHistorico
              ? "Resultado e rentabilidade sem honorários por cliente, marca ou job, com os jobs do sistema e do histórico juntos."
              : "Resultado e rentabilidade sem honorários por cliente, marca ou job. Comparativo entre períodos."
          }
        />
        {veHistorico && (
          <RelatorioCard
            href="/relatorios/previsto-realizado"
            icon={Scale}
            title="Previsto x Realizado"
            description="O orçamento de cada categoria do plano de contas contra o que entrou, saiu e ainda vence, mês a mês e no ano."
          />
        )}
      </div>
    </div>
  );
}

function RelatorioCard({
  href,
  icon: Icon,
  title,
  description,
}: {
  href: string;
  icon: LucideIcon;
  title: string;
  description: string;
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

      <div className="mt-6 flex items-center justify-between border-t border-border pt-4">
        <span className="text-xs text-muted-foreground">Dashboard</span>
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-california-red">
          Abrir
          <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
    </Link>
  );
}
