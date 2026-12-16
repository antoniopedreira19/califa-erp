import type { SessionContext } from "@/lib/types";
import { HomeDoPainel } from "./_financeiro/home-do-painel";

/** A Home do papel Financeiro (decisão 320). */
export function HomeFinanceiro({ session }: { session: SessionContext }) {
  return <HomeDoPainel session={session} comOperacao={false} />;
}
