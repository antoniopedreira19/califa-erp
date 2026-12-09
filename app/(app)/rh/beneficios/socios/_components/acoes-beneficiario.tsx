"use client";

import { Pencil, Receipt, UserMinus } from "lucide-react";
import type {
  SociosBeneficiario,
  SociosBeneficioMensal,
} from "@/lib/types";

/**
 * Placeholder. Task 4 pluga Drawer/Dialog reais.
 */
export function AcoesBeneficiario({
  beneficiario: _b,
  ano: _ano,
  mes: _mes,
  lancamentoExistente: _lanc,
}: {
  beneficiario: SociosBeneficiario;
  ano: number;
  mes: number;
  lancamentoExistente: SociosBeneficioMensal | null;
}) {
  return (
    <div className="inline-flex items-center gap-1">
      <button
        type="button"
        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
        title="Editar beneficiário"
        aria-label="Editar beneficiário"
        disabled
      >
        <Pencil className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
        title="Lançar valor da competência"
        aria-label="Lançar valor da competência"
        disabled
      >
        <Receipt className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
        title="Inativar beneficiário"
        aria-label="Inativar beneficiário"
        disabled
      >
        <UserMinus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
