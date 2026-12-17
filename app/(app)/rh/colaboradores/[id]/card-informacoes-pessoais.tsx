"use client";

import * as React from "react";
import { UserSquare2, ImageIcon } from "lucide-react";
import type { Colaborador } from "@/lib/types";
import {
  estadoCivilLabel,
  tamanhoCamisetaLabel,
} from "@/lib/types";
import { EditarInformacoesPessoaisDrawer } from "./editar-informacoes-pessoais-drawer";

type Props = {
  colaborador: Colaborador;
  /** Sem a alçada de editar (Financeiro), o card é só leitura. */
  podeEditar: boolean;
};

export function CardInformacoesPessoais({ colaborador, podeEditar }: Props) {
  const temFoto = !!colaborador.foto_path;

  return (
    <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-california-red/10 p-2">
            <UserSquare2 className="h-4 w-4 text-california-red" />
          </div>
          <h2 className="text-lg font-semibold">Informações pessoais</h2>
        </div>
        {podeEditar && (
          <EditarInformacoesPessoaisDrawer
            colaborador={colaborador}
            secaoInicial="pessoais"
          />
        )}
      </div>

      <div className="mt-5 grid gap-x-8 gap-y-4 md:grid-cols-2">
        <Info
          label="Nome preferido"
          value={colaborador.nome_preferido ?? "—"}
        />
        <Info
          label="Data de nascimento"
          value={
            colaborador.data_nascimento
              ? formatarData(colaborador.data_nascimento)
              : "—"
          }
          hint={
            colaborador.data_nascimento
              ? `${calcularIdade(colaborador.data_nascimento)} anos`
              : null
          }
        />
        <Info
          label="Cidade de origem"
          value={colaborador.cidade_origem ?? "—"}
        />
        <Info
          label="Estado civil"
          value={
            colaborador.estado_civil
              ? estadoCivilLabel(colaborador.estado_civil)
              : "—"
          }
        />
        <Info
          label="Tem filhos?"
          value={
            colaborador.possui_filhos === null
              ? "—"
              : colaborador.possui_filhos
                ? "Sim"
                : "Não"
          }
          hint={
            colaborador.possui_filhos === true &&
            colaborador.quantidade_filhos != null
              ? `${colaborador.quantidade_filhos} filho(s)`
              : null
          }
        />
        <Info
          label="Tamanho de camiseta"
          value={
            colaborador.tamanho_camiseta
              ? tamanhoCamisetaLabel(colaborador.tamanho_camiseta)
              : "—"
          }
        />
        <Info label="RG" value={colaborador.rg ?? "—"} />
        <Info
          label="E-mail pessoal"
          value={colaborador.email_pessoal ?? "—"}
        />
        <div className="md:col-span-2">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Foto do perfil
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-foreground">
            <ImageIcon className="h-3.5 w-3.5 text-muted-foreground" />
            {temFoto
              ? "Enviada pelo colaborador"
              : "Não enviada"}
          </p>
          {!temFoto && (
            <p className="mt-0.5 text-xs text-muted-foreground">
              A foto é anexada pelo colaborador no modal de boas-vindas.
            </p>
          )}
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
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function formatarData(iso: string): string {
  const [ano, mes, dia] = iso.split("-");
  if (!ano || !mes || !dia) return iso;
  return `${dia}/${mes}/${ano}`;
}

function calcularIdade(iso: string): number {
  const nasc = new Date(iso + "T00:00:00");
  const hoje = new Date();
  let idade = hoje.getFullYear() - nasc.getFullYear();
  const m = hoje.getMonth() - nasc.getMonth();
  if (m < 0 || (m === 0 && hoje.getDate() < nasc.getDate())) {
    idade--;
  }
  return idade;
}
