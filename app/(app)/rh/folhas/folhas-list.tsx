"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";

export type StatusAgregado = "rascunho" | "enviada" | "concluida";

export type CompetenciaResumo = {
  chave: string;
  ano: number;
  mes: number;
  nome: string;
  colaboradores: number;
  totalValor: number;
  statusAgregado: StatusAgregado;
};

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export function FolhasList({
  competencias,
}: {
  competencias: CompetenciaResumo[];
}) {
  const router = useRouter();
  const [totaisOcultos, setTotaisOcultos] = React.useState(true);

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
      <table className="w-full text-sm">
        <thead className="border-b border-border bg-muted/40">
          <tr>
            <th className="px-4 py-3 text-left font-medium text-muted-foreground">
              Competência
            </th>
            <th className="px-4 py-3 text-right font-medium text-muted-foreground w-32">
              Colaboradores
            </th>
            <th className="px-4 py-3 text-right font-medium text-muted-foreground w-40">
              <div className="inline-flex items-center gap-1.5">
                <span>Total</span>
                <button
                  type="button"
                  onClick={() => setTotaisOcultos((v) => !v)}
                  className="inline-flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  aria-label={totaisOcultos ? "Mostrar totais" : "Esconder totais"}
                  title={totaisOcultos ? "Mostrar totais" : "Esconder totais"}
                >
                  {totaisOcultos ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </th>
            <th className="px-4 py-3 text-left font-medium text-muted-foreground w-36">
              Status
            </th>
          </tr>
        </thead>
        <tbody>
          {competencias.map((c) => {
            const href = `/rh/folhas/${c.ano}-${String(c.mes).padStart(2, "0")}`;
            return (
              <tr
                key={c.chave}
                onClick={() => router.push(href)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    router.push(href);
                  }
                }}
                className="cursor-pointer border-b border-border last:border-0 transition-colors hover:bg-muted/50"
              >
                <td className="px-4 py-3 font-medium">{c.nome}</td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {c.colaboradores}
                </td>
                <td className="px-4 py-3 text-right tabular-nums font-semibold">
                  {totaisOcultos ? "R$ ●●●●●●" : brl.format(c.totalValor)}
                </td>
                <td className="px-4 py-3">
                  <BadgeStatusAgregado status={c.statusAgregado} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function BadgeStatusAgregado({ status }: { status: StatusAgregado }) {
  const label =
    status === "rascunho"
      ? "Rascunho"
      : status === "enviada"
        ? "Enviada"
        : "Concluída";
  const cor =
    status === "rascunho"
      ? "bg-muted text-muted-foreground"
      : status === "enviada"
        ? "bg-blue-50 text-blue-700"
        : "bg-emerald-600 text-white";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${cor}`}
    >
      {label}
    </span>
  );
}
