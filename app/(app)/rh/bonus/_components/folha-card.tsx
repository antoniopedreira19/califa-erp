import Link from "next/link";
import { Sparkles, Users, Wallet, ArrowRight } from "lucide-react";

const NOMES_MES = [
  "Jan", "Fev", "Mar", "Abr", "Mai", "Jun",
  "Jul", "Ago", "Set", "Out", "Nov", "Dez",
];

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export interface FolhaCardProps {
  id: string;
  competencia_ano: number;
  competencia_mes: number;
  nome: string | null;
  status: string;
  total_linhas: number;
  total_bruto: number;
}

function statusLabel(status: string): string {
  switch (status) {
    case "rascunho":
      return "Rascunho";
    case "parcial_enviada":
      return "Parcialmente enviada";
    case "enviada":
      return "Enviada";
    case "concluida":
      return "Concluída";
    default:
      return status;
  }
}

export function FolhaCard({ id, competencia_ano, competencia_mes, nome, status, total_linhas, total_bruto }: FolhaCardProps) {
  const nomeMes = NOMES_MES[competencia_mes - 1] ?? String(competencia_mes);
  const titulo = nome
    ? `${nome} · ${nomeMes}/${competencia_ano}`
    : `Bônus · ${nomeMes}/${competencia_ano}`;

  return (
    <Link
      href={`/rh/bonus/${id}`}
      prefetch={false}
      className="group relative flex flex-col rounded-2xl border border-border bg-card p-6 shadow-soft transition-all hover:border-california-red/30 hover:shadow-elevated"
    >
      <div className="flex items-center justify-between">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-california-red/10 text-california-red">
          <Sparkles className="h-5 w-5" />
        </div>
        <span className="inline-flex items-center rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium">
          {statusLabel(status)}
        </span>
      </div>

      <h3 className="mt-4 text-2xl font-bold text-foreground group-hover:text-california-red transition-colors">
        {titulo}
      </h3>

      <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-muted-foreground" />
          <span className="text-muted-foreground">Colaboradores</span>
        </div>
        <div className="text-right font-semibold">{total_linhas}</div>

        <div className="flex items-center gap-2">
          <Wallet className="h-4 w-4 text-muted-foreground" />
          <span className="text-muted-foreground">Total bruto</span>
        </div>
        <div className="text-right font-semibold tabular-nums text-california-red">
          {brl.format(total_bruto)}
        </div>
      </div>

      <div className="mt-6 flex items-center justify-end border-t border-border pt-4">
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-california-red">
          Abrir
          <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
    </Link>
  );
}
