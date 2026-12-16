import type { SessionContext } from "@/lib/types";
import { HomeDoPainel } from "./_financeiro/home-do-painel";

/** A Home do administrador: a do Financeiro mais os avisos da operação (decisão 320). */
export function HomeAdmin({ session }: { session: SessionContext }) {
  return <HomeDoPainel session={session} comOperacao={true} />;
}
