"use client";

import * as React from "react";
import { AlertCircle, Building2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Empresa, EscopoColaboradorAtual, Regional } from "@/lib/types";
import {
  AcessoEmpresasEditor,
  type AcessoEmpresa,
  type AcessoEscopo,
} from "@/app/(app)/admin/usuarios/acesso-empresas-editor";
import { atualizarEscopoColaborador } from "../actions-acesso";

type Props = {
  colaboradorId: string;
  empresas: Pick<Empresa, "id" | "razao_social" | "nome_fantasia">[];
  regionais: Pick<Regional, "id" | "nome" | "empresa_id">[];
  escopoAtual: EscopoColaboradorAtual;
  onFechar: () => void;
  onSucesso: () => void;
};

export function ModalEditarEscopoAcesso({
  colaboradorId,
  empresas,
  regionais,
  escopoAtual,
  onFechar,
  onSucesso,
}: Props) {
  const [pending, startTransition] = React.useTransition();
  const [escopo, setEscopo] = React.useState<AcessoEscopo>(escopoAtual.escopo);
  const [empresasEscolhidas, setEmpresasEscolhidas] = React.useState<
    AcessoEmpresa[]
  >(
    escopoAtual.empresas.map((e) => ({
      empresaId: e.empresaId,
      regionais: e.regionais,
    })),
  );
  const [erro, setErro] = React.useState<string | null>(null);

  function handleSalvar() {
    setErro(null);
    startTransition(async () => {
      const res = await atualizarEscopoColaborador({
        colaborador_id: colaboradorId,
        escopo,
        empresas_escolhidas: empresasEscolhidas.map((e) => ({
          empresa_id: e.empresaId,
          regionais: e.regionais,
        })),
      });
      if (!res.ok) {
        setErro(res.message);
        return;
      }
      onSucesso();
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-california-red" />
            Editar acesso a empresas
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {erro && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{erro}</span>
            </div>
          )}

          <AcessoEmpresasEditor
            empresas={empresas}
            regionais={regionais}
            escopo={escopo}
            empresasEscolhidas={empresasEscolhidas}
            onChange={(novoEscopo, novoEmp) => {
              setEscopo(novoEscopo);
              setEmpresasEscolhidas(novoEmp);
            }}
          />

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
            <button
              type="button"
              onClick={onFechar}
              disabled={pending}
              className="rounded-lg border border-border bg-white px-3 py-1.5 text-sm font-medium hover:bg-muted transition-colors disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSalvar}
              disabled={pending}
              className="rounded-lg bg-california-red px-3 py-1.5 text-sm font-medium text-white hover:bg-california-red/90 transition-colors disabled:opacity-50"
            >
              {pending ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
