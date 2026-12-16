import { Suspense } from "react";
import type { SessionContext } from "@/lib/types";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import { carregarPainelFinanceiro } from "./_financeiro/carregar";
import { Atalhos, PainelFinanceiro, TopoDoFinanceiro } from "./_financeiro/painel";

/** A Home do papel Financeiro (decisão 320). O painel chega por streaming:
 *  o cabeçalho não espera as leituras. */
export function HomeFinanceiro({ session }: { session: SessionContext }) {
  return (
    <div className="space-y-7">
      <TopoDoFinanceiro nome={session.profile.nome} hoje={hojeEmSaoPauloIso()} />
      <Suspense fallback={<div className="h-[820px] animate-pulse rounded-2xl bg-muted/50" />}>
        <Painel
          tenantId={session.activeTenant.id}
          // O painel soma todas as empresas. Com o seletor do cabeçalho
          // filtrando, o link pede todas, para a lista somar o mesmo.
          empresas={session.activeEmpresas.length > 0 ? session.empresasVisiveis.map((e) => e.id) : []}
        />
      </Suspense>
    </div>
  );
}

async function Painel({ tenantId, empresas }: { tenantId: string; empresas: string[] }) {
  const dados = await carregarPainelFinanceiro(tenantId).catch((e: unknown) => {
    console.error("[home.financeiro]", e instanceof Error ? e.message : e);
    return null;
  });
  if (!dados) {
    return (
      <div className="space-y-7">
        <p className="rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground shadow-soft">
          Não foi possível carregar os números agora. Atualize a página para tentar de novo.
        </p>
        <Atalhos />
      </div>
    );
  }
  return <PainelFinanceiro dados={dados} empresas={empresas} />;
}
