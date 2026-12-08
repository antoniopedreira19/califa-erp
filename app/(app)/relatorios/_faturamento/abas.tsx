import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * As abas da tela Faturamento (08/12/2026): o contratado × faturado de cada
 * job do sistema e as notas emitidas da planilha por CNPJ, mês a mês. A
 * segunda só aparece para o admin e o financeiro, como os relatórios do
 * histórico; o GP vê só a primeira.
 */
export function AbasDoFaturamento({
  aba,
  veHistorico,
  ano,
}: {
  aba: "contratado" | "notas";
  veHistorico: boolean;
  ano: number | null;
}) {
  if (!veHistorico) return null;
  const comAno = (caminho: string, extra = "") => `${caminho}?${ano ? `ano=${ano}` : ""}${extra}`;
  const abas = [
    { chave: "contratado", rotulo: "Contratado × faturado", href: comAno("/relatorios/faturamento") },
    { chave: "notas", rotulo: "Notas por CNPJ", href: comAno("/relatorios/faturamento-historico", "&visao=cnpj") },
  ] as const;
  return (
    <nav aria-label="Faturamento" className="inline-flex h-10 items-center gap-0.5 rounded-lg bg-muted p-1">
      {abas.map((a) => (
        <Link
          key={a.chave}
          href={a.href}
          prefetch={false}
          aria-current={a.chave === aba ? "page" : undefined}
          className={cn(
            "inline-flex h-8 items-center whitespace-nowrap rounded-md px-3.5 text-sm font-medium transition-colors",
            a.chave === aba ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {a.rotulo}
        </Link>
      ))}
    </nav>
  );
}
