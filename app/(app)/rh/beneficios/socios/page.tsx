import { redirect } from "next/navigation";
import { ShieldPlus, Users } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { PageHeader } from "@/components/ui/page-header";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";
import { Card, CardContent } from "@/components/ui/card";
import {
  listarFamiliasComBeneficiarios,
  somaValorCobrado,
} from "@/lib/queries/socios-beneficios";
import { contarPendentes } from "@/lib/queries/solicitacao-beneficio";
import { NavBeneficios } from "../_components/nav-beneficios";
import { CardTotalGeral } from "./_components/card-total-geral";
import { CardFamilia } from "./_components/card-familia";

export const dynamic = "force-dynamic";

export default async function SociosBeneficiosPage() {
  const session = await requireSession();
  if (
    session.activeRole !== "administrador" &&
    session.activeRole !== "rh" &&
    session.activeRole !== "financeiro"
  ) {
    redirect("/home?reason=sem_permissao_rh");
  }

  const podeVerSolicitacoes =
    session.activeRole === "administrador" || session.activeRole === "rh";

  const [familias, somaCobrado, pendentes] = await Promise.all([
    listarFamiliasComBeneficiarios({ tenantId: session.activeTenant.id }),
    somaValorCobrado({ tenantId: session.activeTenant.id }),
    podeVerSolicitacoes
      ? contarPendentes(session.activeTenant.id)
      : Promise.resolve(0),
  ]);

  return (
    <div className="space-y-6 max-w-[1480px] mx-auto">
      <BotaoVoltar reserva="/rh/beneficios" />
      <PageHeader
        title="Gestão de Benefícios"
        description="Planos de saúde, dental e dependentes dos colaboradores. Custo mensal calculado por faixa etária e modo de custeio."
        icon={ShieldPlus}
      />

      <NavBeneficios
        ativo="socios"
        pendentes={pendentes}
        podeVerSolicitacoes={podeVerSolicitacoes}
      />

      <div className="text-sm text-muted-foreground">
        Fluxo paralelo manual. Mostra o valor dos benefícios dos sócios e família
        a abater fora do sistema. Não entra na folha nem no DRE.
      </div>

      <CardTotalGeral valor={somaCobrado} />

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
                Os dados são inseridos diretamente no banco pela equipe técnica.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {familias.map((f) => (
            <CardFamilia key={f.id} familia={f} />
          ))}
        </div>
      )}
    </div>
  );
}
