"use client";

import { Pencil, UserMinus } from "lucide-react";
import type { SociosFamiliaComBeneficiarios } from "@/lib/types";

/**
 * Placeholder de ações por família. Task 4 pluga drawers reais.
 */
export function AcoesFamilia({ familia }: { familia: SociosFamiliaComBeneficiarios }) {
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        title="Editar família"
        aria-label="Editar família"
        disabled
      >
        <Pencil className="h-4 w-4" />
      </button>
      <button
        type="button"
        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        title="Inativar família"
        aria-label="Inativar família"
        disabled
      >
        <UserMinus className="h-4 w-4" />
      </button>
    </div>
  );
}
