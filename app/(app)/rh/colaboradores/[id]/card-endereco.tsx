"use client";

import * as React from "react";
import { MapPin } from "lucide-react";
import type { Colaborador } from "@/lib/types";
import { EditarInformacoesPessoaisDrawer } from "./editar-informacoes-pessoais-drawer";

type Props = {
  colaborador: Colaborador;
  /** Sem a alçada de editar (Financeiro), o card é só leitura. */
  podeEditar: boolean;
};

export function CardEndereco({ colaborador, podeEditar }: Props) {
  const temEndereco =
    !!colaborador.cep ||
    !!colaborador.logradouro ||
    !!colaborador.bairro ||
    !!colaborador.cidade ||
    !!colaborador.uf;

  return (
    <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-california-red/10 p-2">
            <MapPin className="h-4 w-4 text-california-red" />
          </div>
          <h2 className="text-lg font-semibold">Endereço residencial</h2>
        </div>
        {podeEditar && (
          <EditarInformacoesPessoaisDrawer
            colaborador={colaborador}
            secaoInicial="endereco"
          />
        )}
      </div>

      {temEndereco ? (
        <div className="mt-5 grid gap-x-8 gap-y-4 md:grid-cols-2">
          <Info label="CEP" value={formatarCep(colaborador.cep)} />
          <Info
            label="Logradouro"
            value={
              colaborador.logradouro
                ? `${colaborador.logradouro}${colaborador.numero ? `, ${colaborador.numero}` : ""}`
                : "—"
            }
            hint={colaborador.complemento}
          />
          <Info label="Bairro" value={colaborador.bairro ?? "—"} />
          <Info
            label="Cidade/UF"
            value={
              colaborador.cidade || colaborador.uf
                ? `${colaborador.cidade ?? "—"}${colaborador.uf ? ` / ${colaborador.uf}` : ""}`
                : "—"
            }
          />
        </div>
      ) : (
        <p className="mt-5 text-sm text-muted-foreground">
          Endereço ainda não informado.
        </p>
      )}
    </div>
  );
}

function Info({
  label,
  value,
  hint,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string | null;
}) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 text-sm text-foreground">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function formatarCep(cep: string | null): string {
  if (!cep) return "—";
  if (cep.length !== 8) return cep;
  return `${cep.slice(0, 5)}-${cep.slice(5)}`;
}
