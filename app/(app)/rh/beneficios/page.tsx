import { redirect } from "next/navigation";
import { ShieldPlus } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { PageHeader } from "@/components/ui/page-header";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";
import {
  listarColaboradoresComBeneficios,
  listarColaboradoresLightPorTenant,
  listarBeneficiosDoCatalogo,
  listarBeneficiosCompletos,
  listarFechamentos,
  listarAnosComFechamento,
  listarRetroativos,
} from "@/lib/queries/beneficios";
import { contarPendentes } from "@/lib/queries/solicitacao-beneficio";
import type { BeneficioModoCusteio } from "@/lib/types";
import { KpisBeneficios } from "./_components/kpis-beneficios";
import { FiltrosQuadro } from "./_components/filtros-quadro";
import { TabelaColaboradores } from "./_components/tabela-colaboradores";
import { TabCatalogo } from "./_components/tab-catalogo";
import { TabFechamentos } from "./_components/tab-fechamentos";
import { TabRetroativos } from "./_components/tab-retroativos";
import { BotaoAdicionarBeneficiario } from "./_components/botao-adicionar-beneficiario";
import { BotaoExportarXlsxQuadro } from "./_components/botao-exportar-xlsx-quadro";
import { NavBeneficios } from "./_components/nav-beneficios";

export const dynamic = "force-dynamic";

type Tab = "quadro" | "catalogo" | "fechamentos" | "retroativos" | "solicitacoes";

function normalizarTab(valor: string | undefined): Tab {
  if (valor === "catalogo") return "catalogo";
  if (valor === "fechamentos") return "fechamentos";
  if (valor === "retroativos") return "retroativos";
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
    anoRetroativo?: string;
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
  const anoRetroativo = Number(searchParams.anoRetroativo) || hoje.getFullYear();

  // Carrega dados específicos de cada tab em paralelo.
  // KPIs são DERIVADOS de `linhas` abaixo — evita chamar fn_beneficios_custo_mensal_tenant
  // em paralelo com listarColaboradoresComBeneficios (ambas calculam o mesmo por colab).
  const [linhas, catalogoCompleto, fechamentos, anosFechamento, pendentes, retroativos, colabsLightRetroativos] =
    await Promise.all([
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
      tab === "retroativos"
        ? listarRetroativos({
            tenantId: session.activeTenant.id,
            ano: anoRetroativo,
          })
        : Promise.resolve([]),
      tab === "retroativos"
        ? listarColaboradoresLightPorTenant({
            tenantId: session.activeTenant.id,
          })
        : Promise.resolve([] as Array<{
            id: string;
            nome: string;
            tipo_contratacao: string;
          }>),
    ]);

  const linhasComBeneficios = linhas.filter((l) => l.planos_ativos.length > 0);
  const colaboradoresParaPicker = linhas.map((l) => ({
    id: l.colaborador_id,
    nome: l.nome,
    tipo_contratacao: l.tipo_contratacao,
    qtde_saude: l.planos_ativos.filter((p) => p.tipo === "saude").length,
    qtde_dental: l.planos_ativos.filter((p) => p.tipo === "dental").length,
  }));

  // KPIs derivados de `linhas` — evita chamada paralela à fn_beneficios_custo_mensal_tenant
  // (que recalcula o mesmo que listarColaboradoresComBeneficios já traz).
  const kpis =
    tab === "quadro"
      ? {
          qtde_vinculos_saude: linhasComBeneficios.reduce(
            (n, l) => n + l.planos_ativos.filter((p) => p.tipo === "saude").length,
            0,
          ),
          qtde_vinculos_dental: linhasComBeneficios.reduce(
            (n, l) => n + l.planos_ativos.filter((p) => p.tipo === "dental").length,
            0,
          ),
          custo_total_empresa: linhasComBeneficios.reduce(
            (s, l) => s + Number(l.custo_empresa),
            0,
          ),
          custo_total_colaboradores: linhasComBeneficios.reduce(
            (s, l) => s + Number(l.custo_colaborador),
            0,
          ),
        }
      : {
          qtde_vinculos_saude: 0,
          qtde_vinculos_dental: 0,
          custo_total_empresa: 0,
          custo_total_colaboradores: 0,
        };

  return (
    <div className="space-y-6 max-w-[1480px] mx-auto">
      <BotaoVoltar reserva="/rh" />
      <PageHeader
        title="Gestão de Benefícios"
        description="Planos de saúde, dental e dependentes dos colaboradores. Custo mensal calculado por faixa etária e modo de custeio."
        icon={ShieldPlus}
        topActions={
          tab === "quadro" ? (
            <div className="flex items-center gap-2">
              <BotaoExportarXlsxQuadro ano={ano} mes={mes} />
              <BotaoAdicionarBeneficiario
                colaboradores={colaboradoresParaPicker}
                catalogo={catalogoCompleto.filter((b) => b.ativo)}
                ano={ano}
                mes={mes}
              />
            </div>
          ) : undefined
        }
      />

      {/* Tabs */}
      <NavBeneficios
        ativo={tab}
        pendentes={pendentes}
        ano={ano}
        mes={mes}
        podeVerSolicitacoes={podeVerSolicitacoes}
      />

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

      {tab === "retroativos" && (
        <TabRetroativos
          ano={anoRetroativo}
          retroativos={retroativos}
          anosDisponiveis={anosFechamento}
          colaboradoresPicker={colabsLightRetroativos.map((c) => ({
            id: c.id,
            nome: c.nome,
          }))}
        />
      )}

    </div>
  );
}
