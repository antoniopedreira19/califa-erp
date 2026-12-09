import { redirect } from "next/navigation";
import { ShieldPlus, Users } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { PageHeader } from "@/components/ui/page-header";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";
import { Card, CardContent } from "@/components/ui/card";
import {
  listarFamiliasComBeneficiarios,
  listarSociosDisponiveis,
  somaValorCobradoCompetencia,
} from "@/lib/queries/socios-beneficios";
import { contarPendentes } from "@/lib/queries/solicitacao-beneficio";
import { NavBeneficios } from "../_components/nav-beneficios";
import { SeletorCompetencia } from "./_components/seletor-competencia";
import { CardTotalGeral } from "./_components/card-total-geral";
import { CardFamilia } from "./_components/card-familia";
import { BotaoNovaFamilia } from "./_components/botao-nova-familia";

export const dynamic = "force-dynamic";

export default async function SociosBeneficiosPage({
  searchParams,
}: {
  searchParams: { ano?: string; mes?: string };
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

  const podeVerSolicitacoes =
    session.activeRole === "administrador" || session.activeRole === "rh";

  const [familias, somaCobrado, pendentes, socios] = await Promise.all([
    listarFamiliasComBeneficiarios({
      tenantId: session.activeTenant.id,
      ano,
      mes,
    }),
    somaValorCobradoCompetencia({
      tenantId: session.activeTenant.id,
      ano,
      mes,
    }),
    podeVerSolicitacoes
      ? contarPendentes(session.activeTenant.id)
      : Promise.resolve(0),
    listarSociosDisponiveis({ tenantId: session.activeTenant.id }),
  ]);

  return (
    <div className="space-y-6 max-w-[1480px] mx-auto">
      <BotaoVoltar reserva="/rh/beneficios" />
      <PageHeader
        title="Gestão de Benefícios"
        description="Planos de saúde, dental e dependentes dos colaboradores. Custo mensal calculado por faixa etária e modo de custeio."
        icon={ShieldPlus}
        topActions={<BotaoNovaFamilia socios={socios} />}
      />

      <NavBeneficios
        ativo="socios"
        pendentes={pendentes}
        ano={ano}
        mes={mes}
        podeVerSolicitacoes={podeVerSolicitacoes}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-muted-foreground">
          Fluxo paralelo manual. Mostra o valor dos benefícios dos sócios e família
          a abater fora do sistema. Não entra na folha nem no DRE.
        </div>
        <SeletorCompetencia ano={ano} mes={mes} />
      </div>

      <CardTotalGeral valor={somaCobrado} ano={ano} mes={mes} />

      {familias.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <div className="rounded-full bg-muted p-4 text-muted-foreground">
              <Users className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-foreground">
                Nenhuma família cadastrada
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Use o botão &quot;Nova família&quot; acima para começar o cadastro manual.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {familias.map((f) => (
            <CardFamilia key={f.id} familia={f} ano={ano} mes={mes} socios={socios} />
          ))}
        </div>
      )}
    </div>
  );
}
