import { redirect } from "next/navigation";
import { ShieldPlus } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { PageHeader } from "@/components/ui/page-header";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";
import {
  listarSolicitacoesDoTenant,
  contarPendentes,
} from "@/lib/queries/solicitacao-beneficio";
import { NavBeneficios } from "../_components/nav-beneficios";
import { TabelaSolicitacoes } from "./tabela-solicitacoes";

export const dynamic = "force-dynamic";

export default async function SolicitacoesBeneficiosPage() {
  const session = await requireSession();

  // Apenas administrador e rh — financeiro não entra nessa rota.
  if (
    session.activeRole !== "administrador" &&
    session.activeRole !== "rh"
  ) {
    redirect("/home?reason=sem_permissao_rh");
  }

  const tenantId = session.activeTenant.id;

  const [solicitacoes, pendentes] = await Promise.all([
    listarSolicitacoesDoTenant(tenantId),
    contarPendentes(tenantId),
  ]);

  return (
    <div className="space-y-6 max-w-[1480px] mx-auto">
      <BotaoVoltar reserva="/rh/beneficios" />
      <PageHeader
        title="Gestão de Benefícios"
        description="Planos de saúde, dental e dependentes dos colaboradores. Custo mensal calculado por faixa etária e modo de custeio."
        icon={ShieldPlus}
      />

      {/* Nav de tabs — ativo hardcoded nesta rota */}
      <NavBeneficios ativo="solicitacoes" pendentes={pendentes} />

      <TabelaSolicitacoes solicitacoes={solicitacoes} tenantId={tenantId} />
    </div>
  );
}
