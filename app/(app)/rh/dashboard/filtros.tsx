"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

type Empresa = { id: string; nome: string };

export function DashboardFiltros({
  ano,
  empresaFiltrada,
  anosDisponiveis,
  empresas,
}: {
  ano: number;
  empresaFiltrada: string | null;
  anosDisponiveis: number[];
  empresas: Empresa[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function atualizar(novoAno: number, novaEmpresa: string | null) {
    const params = new URLSearchParams();
    params.set("ano", String(novoAno));
    if (novaEmpresa) params.set("empresa", novaEmpresa);
    const qs = params.toString();
    startTransition(() => {
      router.push(`/rh/dashboard${qs ? `?${qs}` : ""}`);
    });
  }

  return (
    <div className="flex items-center gap-2 flex-wrap" aria-busy={pending}>
      <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        Ano
        <select
          className="h-9 rounded-md border border-border bg-background px-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-california-red/30"
          value={ano}
          onChange={(e) => atualizar(Number(e.target.value), empresaFiltrada)}
          disabled={pending}
        >
          {anosDisponiveis.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        Empresa
        <select
          className="h-9 rounded-md border border-border bg-background px-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-california-red/30"
          value={empresaFiltrada ?? ""}
          onChange={(e) => atualizar(ano, e.target.value || null)}
          disabled={pending}
        >
          <option value="">Todas</option>
          {empresas.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nome}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
