import { redirect } from "next/navigation";
import {
  BarChart3,
  Users,
  UserPlus,
  UserMinus,
  TrendingDown,
  Wallet,
  Receipt,
  type LucideIcon,
} from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import {
  formatarBRLAbreviado,
  formatarBRLCompleto,
  formatarDelta,
} from "@/lib/rh/dashboard-formatos";
import dynamicImport from "next/dynamic";
import { carregarDashboard } from "./queries";
import { DashboardFiltros } from "./filtros";

const GraficoMovimento = dynamicImport(
  () => import("./grafico-movimento").then((m) => m.GraficoMovimento),
  { ssr: false, loading: () => <div className="h-80 w-full animate-pulse rounded-xl bg-muted/50" /> },
);

const DonutComposicao = dynamicImport(
  () => import("./donut-composicao").then((m) => m.DonutComposicao),
  { ssr: false, loading: () => <div className="h-60 w-full animate-pulse rounded-2xl bg-muted/50" /> },
);

const GraficoCusto = dynamicImport(
  () => import("./grafico-custo").then((m) => m.GraficoCusto),
  { ssr: false, loading: () => <div className="h-80 w-full animate-pulse rounded-xl bg-muted/50" /> },
);

const SecaoDiversidade = dynamicImport(
  () => import("./secao-diversidade").then((m) => m.SecaoDiversidade),
  { ssr: false, loading: () => <div className="h-96 w-full animate-pulse rounded-2xl bg-muted/50" /> },
);

export const dynamic = "force-dynamic";

export default async function PeopleDashboardPage({
  searchParams,
}: {
  searchParams: { ano?: string; empresa?: string };
}) {
  const session = await requireSession();
  if (
    session.activeRole !== "administrador" &&
    session.activeRole !== "rh" &&
    session.activeRole !== "financeiro"
  ) {
    redirect("/home?reason=sem_permissao_rh");
  }

  const anoCorrente = new Date().getFullYear();
  const anoBruto = Number(searchParams.ano);
  const ano = Number.isFinite(anoBruto) && anoBruto > 2000 ? anoBruto : anoCorrente;
  const empresaFiltrada = searchParams.empresa?.trim() || null;

  const supabase = createClient();
  const dados = await carregarDashboard(
    supabase,
    session.activeTenant.id,
    ano,
    empresaFiltrada,
  );

  const anosDisponiveis = [anoCorrente - 2, anoCorrente - 1, anoCorrente].filter(
    (a) => a > 2023,
  );

  const deltaHeadcount = formatarDelta(
    dados.kpis.headcountAtivo.atual,
    dados.kpis.headcountAtivo.atual - dados.kpis.headcountAtivo.delta,
  );
  const deltaBruto = dados.kpis.folhaBrutaMes.delta;
  const deltaLiquido = dados.kpis.folhaLiquidaMes.delta;

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="PEOPLE"
        title="Dashboard"
        description="Visão panorâmica do time: headcount, movimento, custo da folha e diversidade."
        icon={BarChart3}
        filters={
          <DashboardFiltros
            ano={ano}
            empresaFiltrada={empresaFiltrada}
            anosDisponiveis={anosDisponiveis}
            empresas={dados.empresas}
          />
        }
      />

      {empresaFiltrada && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
          Filtro de empresa ativo. O ajuste de benefícios (ADR 174) é tenant-wide
          e não é aplicado nesta visão — a folha bruta/líquida fica ligeiramente
          subestimada em relação à visão &quot;Todas&quot;.
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <KpiCard
          icon={Users}
          title="Headcount ativo"
          description="Colaboradores ativos no fim do mês corrente."
          valor={String(dados.kpis.headcountAtivo.atual)}
          rodape={
            ano === dados.anoCorrente
              ? `${deltaHeadcount.sinal === "=" ? "sem mudança" : deltaHeadcount.texto} vs. mês passado`
              : "foto do fim do mês corrente"
          }
          sinal={deltaHeadcount.sinal}
        />
        <KpiCard
          icon={UserPlus}
          title="Contratações no mês"
          description={`Novas admissões em ${nomeDoMes(dados.mesCorrente)}.`}
          valor={String(dados.kpis.contratacoesMes.atual)}
          rodape={`YTD: ${dados.kpis.contratacoesMes.ytd}`}
          sinal="+"
        />
        <KpiCard
          icon={UserMinus}
          title="Rescisões no mês"
          description={`Desligamentos em ${nomeDoMes(dados.mesCorrente)}.`}
          valor={String(dados.kpis.rescisoesMes.atual)}
          rodape={`YTD: ${dados.kpis.rescisoesMes.ytd}`}
          sinal="−"
        />
        <KpiCard
          icon={TrendingDown}
          title="Turnover anualizado"
          description="Rescisões YTD / headcount médio × 12 / meses decorridos."
          valor={formatarPct(dados.kpis.turnoverAnualizado)}
          rodape="em 12 meses"
          sinal="="
        />
        <KpiCard
          icon={Wallet}
          title="Folha bruta do mês"
          description={`Soma de salário, férias, 13º e rescisão em ${nomeDoMes(dados.mesCorrente)}.`}
          valor={formatarBRLAbreviado(dados.kpis.folhaBrutaMes.atual)}
          rodape={
            ano === dados.anoCorrente
              ? `${deltaBruto >= 0 ? "+" : "−"}${formatarBRLAbreviado(Math.abs(deltaBruto)).replace("R$ ", "")} vs. mês passado`
              : formatarBRLCompleto(dados.kpis.folhaBrutaMes.atual)
          }
          sinal={deltaBruto === 0 ? "=" : deltaBruto > 0 ? "+" : "−"}
        />
        <KpiCard
          icon={Receipt}
          title="Folha líquida do mês"
          description="Bruto menos descontos de benefícios."
          valor={formatarBRLAbreviado(dados.kpis.folhaLiquidaMes.atual)}
          rodape={
            ano === dados.anoCorrente
              ? `${deltaLiquido >= 0 ? "+" : "−"}${formatarBRLAbreviado(Math.abs(deltaLiquido)).replace("R$ ", "")} vs. mês passado`
              : formatarBRLCompleto(dados.kpis.folhaLiquidaMes.atual)
          }
          sinal={deltaLiquido === 0 ? "=" : deltaLiquido > 0 ? "+" : "−"}
        />
      </div>

      <Secao titulo={`MOVIMENTO ${ano}`}>
        <GraficoMovimento data={dados.movimento} />
      </Secao>

      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <span className="h-5 w-1 rounded-full bg-california-red" aria-hidden />
          <h2 className="text-[11px] font-bold uppercase tracking-[0.1em] text-foreground">
            COMPOSIÇÃO ATUAL
          </h2>
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <DonutComposicao
            titulo="Por empresa"
            dados={dados.composicao.porEmpresa}
            totalGeral={dados.composicao.porEmpresa.reduce((s, i) => s + i.total, 0)}
          />
          <DonutComposicao
            titulo="Por regional"
            dados={dados.composicao.porRegional}
            totalGeral={dados.composicao.porRegional.reduce((s, i) => s + i.total, 0)}
          />
          <DonutComposicao
            titulo="Por área"
            dados={dados.composicao.porArea}
            totalGeral={dados.composicao.porArea.reduce((s, i) => s + i.total, 0)}
          />
        </div>
      </div>

      <Secao titulo="CUSTO DA FOLHA">
        <GraficoCusto linhas={dados.folha} />
      </Secao>

      <SecaoDiversidade blocos={dados.diversidade} totalAtivos={dados.totalAtivosGlobal} />
    </div>
  );
}

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3">
        <span className="h-5 w-1 rounded-full bg-california-red" aria-hidden />
        <h2 className="text-[11px] font-bold uppercase tracking-[0.1em] text-foreground">
          {titulo}
        </h2>
      </div>
      <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">{children}</div>
    </section>
  );
}

function KpiCard({
  icon: Icon,
  title,
  description,
  valor,
  rodape,
  sinal,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  valor: string;
  rodape: string;
  sinal: "+" | "−" | "=";
}) {
  const corRodape =
    sinal === "+"
      ? "text-emerald-600"
      : sinal === "−"
        ? "text-california-red"
        : "text-muted-foreground";
  return (
    <div className="group relative flex flex-col rounded-2xl border border-border bg-card p-6 shadow-soft">
      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-california-red/10 text-california-red">
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="mt-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </h3>
      <p className="mt-3 text-3xl font-bold text-foreground">{valor}</p>
      <p className="mt-2 text-xs text-muted-foreground">{description}</p>
      <div className="mt-4 border-t border-border pt-3">
        <p className={`text-xs font-medium ${corRodape}`}>{rodape}</p>
      </div>
    </div>
  );
}

function nomeDoMes(mes: number): string {
  const nomes = [
    "janeiro",
    "fevereiro",
    "março",
    "abril",
    "maio",
    "junho",
    "julho",
    "agosto",
    "setembro",
    "outubro",
    "novembro",
    "dezembro",
  ];
  return nomes[mes - 1] ?? "";
}

function formatarPct(fracao: number): string {
  if (!Number.isFinite(fracao)) return "—";
  return `${(fracao * 100).toFixed(1).replace(".", ",")}%`;
}
