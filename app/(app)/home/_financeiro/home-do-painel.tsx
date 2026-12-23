import { Suspense } from "react";
import type { SessionContext } from "@/lib/types";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import { carregarAvisosDaOperacao, carregarPainelFinanceiro } from "./carregar";
import { BotaoValoresOcultos, ProvedorValoresOcultos } from "@/components/valores-ocultos";
import { Atalhos, PainelFinanceiro, TopoDoPainel } from "./painel";

/** A Home do Financeiro e do administrador (decisão 320). O painel chega por
 *  streaming: o cabeçalho não espera as leituras. Os valores em R$ começam
 *  ocultos, com o olho no cabeçalho (decisão 350). */
export function HomeDoPainel({ session, comOperacao }: { session: SessionContext; comOperacao: boolean }) {
  return (
    <ProvedorValoresOcultos>
      <div className="space-y-7">
        <TopoDoPainel nome={session.profile.nome} hoje={hojeEmSaoPauloIso()} acoes={<BotaoValoresOcultos />} />
        <Suspense fallback={<div className="h-[820px] animate-pulse rounded-2xl bg-muted/50" />}>
          <Painel
            tenantId={session.activeTenant.id}
            comOperacao={comOperacao}
            // O painel soma todas as empresas. Com o seletor do cabeçalho
            // filtrando, o link pede todas, para a lista somar o mesmo.
            empresas={session.activeEmpresas.length > 0 ? session.empresasVisiveis.map((e) => e.id) : []}
          />
        </Suspense>
      </div>
    </ProvedorValoresOcultos>
  );
}

async function Painel({ tenantId, comOperacao, empresas }: { tenantId: string; comOperacao: boolean; empresas: string[] }) {
  const lido = await Promise.all([
    carregarPainelFinanceiro(tenantId),
    comOperacao ? carregarAvisosDaOperacao(tenantId) : null,
  ]).catch((e: unknown) => {
    console.error("[home.painel]", e instanceof Error ? e.message : e);
    return null;
  });
  if (!lido) {
    return (
      <div className="space-y-7">
        <p className="rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground shadow-soft">
          Não foi possível carregar os números agora. Atualize a página para tentar de novo.
        </p>
        <Atalhos />
      </div>
    );
  }
  const [dados, operacao] = lido;
  return <PainelFinanceiro dados={dados} operacao={operacao} empresas={empresas} />;
}
