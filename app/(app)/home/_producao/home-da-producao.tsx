import { Suspense } from "react";
import type { SessionContext } from "@/lib/types";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import type { PapelDaProducao } from "@/lib/home/producao";
import { TopoDoPainel } from "../_financeiro/painel";
import { carregarHomeDaProducao } from "./carregar";
import { PainelProducao } from "./painel";

/** A Home do GP e do produtor (decisão 332). O painel chega por streaming: o
 *  cabeçalho não espera as leituras. */
export function HomeDaProducao({ session, papel }: { session: SessionContext; papel: PapelDaProducao }) {
  return (
    <div className="space-y-7">
      <TopoDoPainel nome={session.profile.nome} hoje={hojeEmSaoPauloIso()} />
      <Suspense fallback={<div className="h-[820px] animate-pulse rounded-2xl bg-muted/50" />}>
        <Painel session={session} papel={papel} />
      </Suspense>
    </div>
  );
}

async function Painel({ session, papel }: { session: SessionContext; papel: PapelDaProducao }) {
  const dados = await carregarHomeDaProducao(session, papel).catch((e: unknown) => {
    console.error("[home.producao]", e instanceof Error ? e.message : e);
    return null;
  });
  if (!dados) {
    return (
      <p className="rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground shadow-soft">
        Não foi possível carregar os seus jobs agora. Atualize a página para tentar de novo.
      </p>
    );
  }
  return <PainelProducao papel={papel} dados={dados} />;
}
