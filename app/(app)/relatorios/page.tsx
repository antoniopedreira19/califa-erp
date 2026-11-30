import Link from "next/link";
import { BarChart3, ArrowRight, TrendingUp, FileText, ScrollText, MapPinned, BadgePercent, Receipt, Layers, Network, Tags, ReceiptText, Building2, FolderKanban, type LucideIcon } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { PageHeader } from "@/components/ui/page-header";

export const dynamic = "force-dynamic";

export default async function RelatoriosPage() {
  const session = await requireSession();
  // Os relatórios do histórico da planilha (decisão 211) são de admin e financeiro, como o histórico.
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
        <RelatorioCard
          href="/relatorios/rentabilidade"
          icon={TrendingUp}
          title="Rentabilidade de Jobs"
          description="Faturamento, resultado operacional e rentabilidade por cliente, marca ou job. Comparativo entre períodos."
        />
        <RelatorioCard
          href="/relatorios/faturamento"
          icon={FileText}
          title="Faturamento de Jobs"
          description="Valor contratado × valor faturado por job, com saldo e status (Não Faturado, Parcial, Faturado)."
        />
        {veHistorico && (
          <>
            <RelatorioCard
              href="/relatorios/dre-historico"
              icon={ScrollText}
              title="DRE do histórico"
              description="DRE por competência de cada empresa, trimestre a trimestre, refeita dos lançamentos da planilha financeira."
            />
            <RelatorioCard
              href="/relatorios/consolidada-historico"
              icon={Layers}
              title="DRE consolidada do histórico"
              description="As DREs da California, da CCH, da Hitlab e da Ventura lado a lado, com o total até o lucro líquido, como a consolidada do Fechamento."
            />
            <RelatorioCard
              href="/relatorios/consolidada-regional-historico"
              icon={Network}
              title="Consolidada por regional do histórico"
              description="As regionais da California e da CCH, a Hitlab e a Ventura lado a lado, com o total igual à DRE consolidada."
            />
            <RelatorioCard
              href="/relatorios/servicos-historico"
              icon={Tags}
              title="Faturamento por serviço do histórico"
              description="Faturamento, imposto sem o benefício, custo e resultado de Ativação/Conteúdo, Mídia, Always On e Fee."
            />
            <RelatorioCard
              href="/relatorios/imposto-historico"
              icon={ReceiptText}
              title="Imposto e benefício por regional do histórico"
              description="O imposto teórico de cada regional, o benefício do ISS e do PERSE e o imposto pago."
            />
            <RelatorioCard
              href="/relatorios/sga-historico"
              icon={Building2}
              title="SG&A por regional do histórico"
              description="Custo fixo, pessoal, marketing, administrativa e comercial de cada regional, próprios e rateados."
            />
            <RelatorioCard
              href="/relatorios/projetos-historico"
              icon={FolderKanban}
              title="Projetos proprietários do histórico"
              description="A Copa e os projetos da CCH: faturamento, imposto, custo, benefício e a divisão de cada trimestre."
            />
            <RelatorioCard
              href="/relatorios/regional-historico"
              icon={MapPinned}
              title="Resultado por regional do histórico"
              description="A DRE regional da planilha, com o faturamento e o custo divididos pelos jobs e o TD pelo percentual de cada ano."
            />
            <RelatorioCard
              href="/relatorios/rentabilidade-historico"
              icon={BadgePercent}
              title="Rentabilidade dos jobs do histórico"
              description="Resultado e rentabilidade depois do fee de cada job das abas Res. Jobs, por cliente, marca ou job."
            />
            <RelatorioCard
              href="/relatorios/faturamento-historico"
              icon={Receipt}
              title="Faturamento dos jobs do histórico"
              description="As notas por CNPJ emissor, mês a mês, como as abas de Faturamento, e o faturado, o recebido e o a receber de cada job."
            />
          </>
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
