"use client";

import * as React from "react";
import { HeartPulse } from "lucide-react";
import type { Colaborador } from "@/lib/types";
import {
  etniaLabel,
  generoIdentidadeLabel,
  orientacaoSexualLabel,
  pcdOpcaoLabel,
} from "@/lib/types";
import { EditarInformacoesPessoaisDrawer } from "./editar-informacoes-pessoais-drawer";

type Props = {
  colaborador: Colaborador;
  /** Sem a alçada de editar (Financeiro), o card é só leitura. */
  podeEditar: boolean;
};

export function CardDiversidadeSaude({ colaborador, podeEditar }: Props) {
  return (
    <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-california-red/10 p-2">
            <HeartPulse className="h-4 w-4 text-california-red" />
          </div>
          <h2 className="text-lg font-semibold">Diversidade e saúde</h2>
        </div>
        {podeEditar && (
          <EditarInformacoesPessoaisDrawer
            colaborador={colaborador}
            secaoInicial="diversidade"
          />
        )}
      </div>

      <div className="mt-5 grid gap-x-8 gap-y-4 md:grid-cols-2">
        <Info
          label="Etnia (autodeclaração)"
          value={colaborador.etnia ? etniaLabel(colaborador.etnia) : "—"}
        />
        <Info
          label="Identidade de gênero"
          value={
            colaborador.genero_identidade
              ? generoIdentidadeLabel(colaborador.genero_identidade)
              : "—"
          }
        />
        <Info
          label="Orientação sexual/afetiva"
          value={
            colaborador.orientacao_sexual
              ? orientacaoSexualLabel(colaborador.orientacao_sexual)
              : "—"
          }
        />
        <Info
          label="Pessoa com deficiência"
          value={colaborador.pcd ? pcdOpcaoLabel(colaborador.pcd) : "—"}
          hint={
            colaborador.pcd === "sim" && colaborador.pcd_descricao
              ? colaborador.pcd_descricao
              : null
          }
        />
        <Info
          label="Vegetariano(a)?"
          value={
            colaborador.vegetariano === null
              ? "—"
              : colaborador.vegetariano
                ? "Sim"
                : "Não"
          }
        />
        <Info
          label="Restrição alimentar"
          value={colaborador.restricao_alimentar ?? "—"}
        />
        <div className="md:col-span-2">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Observações de saúde
          </p>
          <p className="mt-1 text-sm text-foreground whitespace-pre-wrap">
            {colaborador.observacao_saude ?? "—"}
          </p>
        </div>
      </div>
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
      {hint && (
        <p className="mt-0.5 text-xs text-muted-foreground whitespace-pre-wrap">
          {hint}
        </p>
      )}
    </div>
  );
}
