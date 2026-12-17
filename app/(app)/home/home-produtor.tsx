import type { SessionContext } from "@/lib/types";
import { HomeDaProducao } from "./_producao/home-da-producao";

/** A Home do produtor (decisão 332). */
export function HomeProdutor({ session }: { session: SessionContext }) {
  return <HomeDaProducao session={session} papel="produtor" />;
}
