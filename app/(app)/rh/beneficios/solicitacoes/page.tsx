import { redirect } from "next/navigation";
import { ShieldPlus } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { PageHeader } from "@/components/ui/page-header";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";
import { listarSolicitacoesDoTenant } from "@/lib/queries/solicitacao-beneficio";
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

  const solicitacoes = await listarSolicitacoesDoTenant(session.activeTenant.id);

  return (
    <div className="space-y-6 max-w-[1480px] mx-auto">
      <BotaoVoltar reserva="/rh/beneficios" />
      <PageHeader
        title="Solicitações de Benefícios"
        description="Pedidos de adesão a planos enviados pelos colaboradores. Aprove ou recuse cada solicitação."
        icon={ShieldPlus}
      />

      <TabelaSolicitacoes solicitacoes={solicitacoes} />
    </div>
  );
}
