"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { DialogBeneficiario } from "./dialog-beneficiario";

export function BotaoNovoBeneficiario({ familiaId }: { familiaId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <Plus className="h-3.5 w-3.5" />
        Adicionar beneficiário
      </button>
      {open && (
        <DialogBeneficiario open={open} onOpenChange={setOpen} familiaId={familiaId} />
      )}
    </>
  );
}
