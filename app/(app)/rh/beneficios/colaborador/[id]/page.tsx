import { redirect, notFound } from "next/navigation";
import { requireSession } from "@/lib/auth/session";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";
import {
  colaboradorPorId,
  listarVinculosDoColaborador,
  listarDependentesDoColaborador,
  custoMensalDoColaborador,
  listarBeneficiosCompletos,
  listarRetroativosDoColaborador,
} from "@/lib/queries/beneficios";
import { HeaderColaborador } from "./_components/header-colaborador";
import { TabsNav, type AbaColaborador } from "./_components/tabs-nav";
import { TabVinculos } from "./_components/tab-vinculos";
import { TabDependentes } from "./_components/tab-dependentes";
import { TabDescontos } from "./_components/tab-descontos";
import { TabBreakdown } from "./_components/tab-breakdown";
import { TabRetroativosColab } from "./_components/tab-retroativos-colab";

export const dynamic = "force-dynamic";

function normalizarTab(valor: string | undefined): AbaColaborador {
  if (valor === "dependentes") return "dependentes";
  if (valor === "descontos") return "descontos";
  if (valor === "breakdown") return "breakdown";
  if (valor === "retroativos") return "retroativos";
  return "vinculos";
}

export default async function ColaboradorBeneficiosPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: {
    tab?: string;
    ano?: string;
    mes?: string;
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

  const tenantId = session.activeTenant.id;
  const hoje = new Date();
  const ano = Number(searchParams.ano) || hoje.getFullYear();
  const mes = Number(searchParams.mes) || hoje.getMonth() + 1;
  const tab = normalizarTab(searchParams.tab);

  const [colaborador, vinculos, dependentes, breakdown, catalogo, retroativos] =
    await Promise.all([
      colaboradorPorId({ tenantId, colaboradorId: params.id }),
      listarVinculosDoColaborador({ tenantId, colaboradorId: params.id }),
      listarDependentesDoColaborador({ tenantId, colaboradorId: params.id }),
      custoMensalDoColaborador({ ano, mes, colaboradorId: params.id }),
      listarBeneficiosCompletos({ tenantId }),
      tab === "retroativos"
        ? listarRetroativosDoColaborador({ tenantId, colaboradorId: params.id })
        : Promise.resolve([]),
    ]);

  if (!colaborador) {
    notFound();
  }

  const vinculosAtivos = vinculos.filter((v) => v.data_fim === null);
  const beneficiosAtivos = catalogo.filter((b) => b.ativo);

  const base = new URLSearchParams();
  base.set("ano", String(ano));
  base.set("mes", String(mes));

  return (
    <div className="space-y-6 max-w-[1480px] mx-auto">
      <BotaoVoltar reserva="/rh/beneficios?tab=quadro" />

      <HeaderColaborador
        colaborador={colaborador}
        colaboradorId={params.id}
        ano={ano}
        mes={mes}
        beneficios={beneficiosAtivos}
        vinculosAtivos={vinculosAtivos}
        colaboradorTemCpf={!!colaborador.cpf}
        colaboradorTemDataNasc={!!colaborador.data_nascimento}
      />

      <TabsNav
        tabAtual={tab}
        colaboradorId={params.id}
        baseParams={base.toString()}
      />

      {tab === "vinculos" && (
        <TabVinculos
          vinculos={vinculos}
          breakdown={breakdown}
          colaboradorTemCpf={!!colaborador.cpf}
          colaboradorTemDataNasc={!!colaborador.data_nascimento}
        />
      )}

      {tab === "dependentes" && (
        <TabDependentes
          dependentes={dependentes}
          vinculosAtivos={vinculosAtivos}
        />
      )}

      {tab === "descontos" && (
        <TabDescontos
          vinculos={vinculos}
          breakdown={breakdown}
          tipoContratacao={colaborador.tipo_contratacao ?? null}
        />
      )}

      {tab === "breakdown" && (
        <TabBreakdown breakdown={breakdown} ano={ano} mes={mes} />
      )}

      {tab === "retroativos" && (
        <TabRetroativosColab
          colaborador={{ id: params.id, nome: colaborador.nome }}
          retroativos={retroativos}
        />
      )}
    </div>
  );
}
