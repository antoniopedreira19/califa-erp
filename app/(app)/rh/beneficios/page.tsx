import { redirect } from "next/navigation";
import Link from "next/link";
import { ShieldPlus } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { PageHeader } from "@/components/ui/page-header";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";
import {
  kpisTenantBeneficios,
  listarColaboradoresComBeneficios,
  listarBeneficiosDoCatalogo,
  listarBeneficiosCompletos,
  listarFechamentos,
  listarAnosComFechamento,
} from "@/lib/queries/beneficios";
import { contarPendentes } from "@/lib/queries/solicitacao-beneficio";
import type { BeneficioModoCusteio } from "@/lib/types";
import { KpisBeneficios } from "./_components/kpis-beneficios";
import { FiltrosQuadro } from "./_components/filtros-quadro";
import { TabelaColaboradores } from "./_components/tabela-colaboradores";
import { TabCatalogo } from "./_components/tab-catalogo";
import { TabFechamentos } from "./_components/tab-fechamentos";
import { BotaoAdicionarBeneficiario } from "./_components/botao-adicionar-beneficiario";

export const dynamic = "force-dynamic";

type Tab = "quadro" | "catalogo" | "fechamentos" | "solicitacoes";

function normalizarTab(valor: string | undefined): Tab {
  if (valor === "catalogo") return "catalogo";
  if (valor === "fechamentos") return "fechamentos";
  if (valor === "solicitacoes") return "solicitacoes";
  return "quadro";
}

const MODOS_VALIDOS: BeneficioModoCusteio[] = [
  "rateado",
  "integral_empresa",
  "integral_empresa_com_upgrade",
];

function normalizarModo(valor: string | undefined): BeneficioModoCusteio | undefined {
  if (!valor) return undefined;
  return MODOS_VALIDOS.includes(valor as BeneficioModoCusteio)
    ? (valor as BeneficioModoCusteio)
    : undefined;
}

export default async function BeneficiosPage({
  searchParams,
}: {
  searchParams: {
    tab?: string;
    ano?: string;
    mes?: string;
    busca?: string;
    beneficioId?: string;
    modoCusteio?: string;
    anoFechamento?: string;
  };
}) {
  const session = await requireSession();
  if (
    session.activeRole !== "administrador" &&
    session.activeRole !== "rh" &&
    session.activeRole !== "financeiro"
  ) {
    redirect("/home?reason=sem_permissao_rh");
  }

  const hoje = new Date();
  const ano = Number(searchParams.ano) || hoje.getFullYear();
  const mes = Number(searchParams.mes) || hoje.getMonth() + 1;
  const tab: Tab = normalizarTab(searchParams.tab);
  const beneficioId = searchParams.beneficioId?.trim() || undefined;
  const modoCusteio = normalizarModo(searchParams.modoCusteio);

  // A tab "Solicitações" é visível apenas para admin/rh (não para financeiro)
  const podeVerSolicitacoes =
    session.activeRole === "administrador" || session.activeRole === "rh";

  // Catálogo é usado em ambas as tabs (quadro: select de filtro + drawer; catalogo: lista)
  const catalogo = await listarBeneficiosDoCatalogo({
    tenantId: session.activeTenant.id,
  });

  const anoFechamento = Number(searchParams.anoFechamento) || hoje.getFullYear();

  // Carrega dados específicos de cada tab em paralelo
  const [kpis, linhas, catalogoCompleto, fechamentos, anosFechamento, pendentes] =
    await Promise.all([
      tab === "quadro"
        ? kpisTenantBeneficios({
            tenantId: session.activeTenant.id,
            ano,
            mes,
          })
        : Promise.resolve({
            qtde_vinculos_saude: 0,
            qtde_vinculos_dental: 0,
            custo_total_empresa: 0,
            custo_total_colaboradores: 0,
          }),
      tab === "quadro"
        ? listarColaboradoresComBeneficios({
            tenantId: session.activeTenant.id,
            ano,
            mes,
            beneficioId,
            modoCusteio,
          })
        : Promise.resolve([]),
      // Catálogo completo em quadro e catálogo: no quadro é pro modal de Novo
      tab === "catalogo" || tab === "quadro"
        ? listarBeneficiosCompletos({ tenantId: session.activeTenant.id })
        : Promise.resolve([]),
      tab === "fechamentos"
        ? listarFechamentos({
            tenantId: session.activeTenant.id,
            ano: anoFechamento,
          })
        : Promise.resolve([]),
      tab === "fechamentos"
        ? listarAnosComFechamento({ tenantId: session.activeTenant.id })
        : Promise.resolve([] as number[]),
      podeVerSolicitacoes
        ? contarPendentes(session.activeTenant.id)
        : Promise.resolve(0),
    ]);

  const linhasComBeneficios = linhas.filter((l) => l.planos_ativos.length > 0);
  const colaboradoresParaPicker = linhas.map((l) => ({
    id: l.colaborador_id,
    nome: l.nome,
    tipo_contratacao: l.tipo_contratacao,
    qtde_saude: l.planos_ativos.filter((p) => p.tipo === "saude").length,
    qtde_dental: l.planos_ativos.filter((p) => p.tipo === "dental").length,
  }));

  return (
    <div className="space-y-6 max-w-[1480px] mx-auto">
      <BotaoVoltar reserva="/rh" />
      <PageHeader
        title="Gestão de Benefícios"
        description="Planos de saúde, dental e dependentes dos colaboradores. Custo mensal calculado por faixa etária e modo de custeio."
        icon={ShieldPlus}
        topActions={
          tab === "quadro" ? (
            <BotaoAdicionarBeneficiario
              colaboradores={colaboradoresParaPicker}
              catalogo={catalogoCompleto.filter((b) => b.ativo)}
              ano={ano}
              mes={mes}
            />
          ) : undefined
        }
      />

      {/* Tabs */}
      <div className="border-b border-border">
        <nav className="flex gap-6">
          {(
            [
              { key: "quadro" as Tab, label: "Quadro", href: undefined },
              { key: "catalogo" as Tab, label: "Catálogo", href: undefined },
              { key: "fechamentos" as Tab, label: "Fechamentos", href: undefined },
              ...(podeVerSolicitacoes
                ? [{ key: "solicitacoes" as Tab, label: "Solicitações", badge: pendentes, href: "/rh/beneficios/solicitacoes" }]
                : []),
            ] as Array<{ key: Tab; label: string; badge?: number; href?: string }>
          ).map((t) => {
            const ativo = t.key === tab;
            let href = t.href;
            if (!href) {
              const params = new URLSearchParams();
              params.set("tab", t.key);
              // Preserva competência entre tabs
              params.set("ano", String(ano));
              params.set("mes", String(mes));
              href = `/rh/beneficios?${params.toString()}`;
            }
            const temBadge = typeof t.badge === "number" && t.badge > 0;
            return (
              <Link
                key={t.key}
                href={href}
                prefetch={false}
                className={`px-1 pb-3 text-sm font-medium transition-colors border-b-2 -mb-px inline-flex items-center gap-1.5 ${
                  ativo
                    ? "border-california-red text-california-red"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                <span>{t.label}</span>
                {temBadge && (
                  <span
                    className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-semibold ${
                      ativo
                        ? "bg-california-red text-white"
                        : "bg-california-red/10 text-california-red"
                    }`}
                  >
                    {t.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      {tab === "quadro" && (
        <div className="space-y-6">
          <FiltrosQuadro
            beneficioId={beneficioId}
            modoCusteio={modoCusteio}
            ano={ano}
            mes={mes}
            beneficios={catalogo
              .filter((b) => b.ativo)
              .map((b) => ({ id: b.id, nome: b.nome }))}
          />
          <KpisBeneficios kpis={kpis} />
          <TabelaColaboradores linhas={linhasComBeneficios} ano={ano} mes={mes} />
        </div>
      )}

      {tab === "catalogo" && <TabCatalogo beneficios={catalogoCompleto} />}

      {tab === "fechamentos" && (
        <TabFechamentos
          ano={anoFechamento}
          fechamentos={fechamentos}
          anosDisponiveis={anosFechamento}
        />
      )}

    </div>
  );
}
