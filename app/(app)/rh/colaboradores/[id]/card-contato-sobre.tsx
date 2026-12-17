"use client";

import * as React from "react";
import { PhoneCall } from "lucide-react";
import type { Colaborador } from "@/lib/types";
import { EditarInformacoesPessoaisDrawer } from "./editar-informacoes-pessoais-drawer";

type Props = {
  colaborador: Colaborador;
  /** Sem a alçada de editar (Financeiro), o card é só leitura. */
  podeEditar: boolean;
};

export function CardContatoSobre({ colaborador, podeEditar }: Props) {
  return (
    <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-california-red/10 p-2">
            <PhoneCall className="h-4 w-4 text-california-red" />
          </div>
          <h2 className="text-lg font-semibold">
            Contato de emergência e sobre a pessoa
          </h2>
        </div>
        {podeEditar && (
          <EditarInformacoesPessoaisDrawer
            colaborador={colaborador}
            secaoInicial="emergencia"
          />
        )}
      </div>

      <div className="mt-5 space-y-5">
        <div>
          <p className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Contato de emergência
          </p>
          <div className="grid gap-x-8 gap-y-4 md:grid-cols-3">
            <Info label="Nome" value={colaborador.emergencia_nome ?? "—"} />
            <Info
              label="Parentesco"
              value={colaborador.emergencia_parentesco ?? "—"}
            />
            <Info
              label="Telefone"
              value={formatarTelefone(colaborador.emergencia_telefone)}
            />
          </div>
        </div>

        <div className="h-px bg-border" />

        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Hobbies
          </p>
          <p className="mt-1 text-sm text-foreground whitespace-pre-wrap">
            {colaborador.hobbies ?? "—"}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Curiosidade
          </p>
          <p className="mt-1 text-sm text-foreground whitespace-pre-wrap">
            {colaborador.curiosidade ?? "—"}
          </p>
        </div>
      </div>
    </div>
  );
}

function Info({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 text-sm text-foreground">{value}</p>
    </div>
  );
}

function formatarTelefone(tel: string | null): string {
  if (!tel) return "—";
  if (tel.length === 11) {
    return `(${tel.slice(0, 2)}) ${tel.slice(2, 7)}-${tel.slice(7)}`;
  }
  if (tel.length === 10) {
    return `(${tel.slice(0, 2)}) ${tel.slice(2, 6)}-${tel.slice(6)}`;
  }
  return tel;
}
