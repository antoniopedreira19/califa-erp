import type { SessionContext } from "@/lib/types";
import { HomeDaProducao } from "./_producao/home-da-producao";

/** A Home do GP (decisão 332). */
export function HomeGerenteProducao({ session }: { session: SessionContext }) {
  return <HomeDaProducao session={session} papel="gp" />;
}
