"use client";

import { Plus } from "lucide-react";

/**
 * Placeholder. Task 4 pluga o DrawerBeneficiario.
 */
export function BotaoNovoBeneficiario({ familiaId: _familiaId }: { familiaId: string }) {
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
      disabled
    >
      <Plus className="h-3.5 w-3.5" />
      Adicionar beneficiário
    </button>
  );
}
