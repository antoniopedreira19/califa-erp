"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { DialogFamilia } from "./dialog-familia";

export function BotaoNovaFamilia({ socios }: { socios: { id: string; nome: string }[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-md bg-california-red px-3 py-2 text-sm font-medium text-white hover:bg-california-red/90"
      >
        <Plus className="h-4 w-4" />
        Nova família
      </button>
      {open && <DialogFamilia open={open} onOpenChange={setOpen} socios={socios} />}
    </>
  );
}
