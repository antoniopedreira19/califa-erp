"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, UserMinus } from "lucide-react";
import type { SociosFamiliaComBeneficiarios } from "@/lib/types";
import { inativarFamilia } from "../actions";
import { DialogFamilia } from "./dialog-familia";

export function AcoesFamilia({
  familia,
  socios,
}: {
  familia: SociosFamiliaComBeneficiarios;
  socios: { id: string; nome: string }[];
}) {
  const router = useRouter();
  const [editOpen, setEditOpen] = useState(false);
  const [pending, start] = useTransition();

  function inativar() {
    const confirma = confirm(
      `Inativar a família de "${familia.titular_label}"? Beneficiários e lançamentos não são excluídos — a família apenas some das listas.`,
    );
    if (!confirma) return;
    start(async () => {
      const res = await inativarFamilia({ id: familia.id });
      if (!res.ok) {
        alert(`Erro ao inativar: ${res.message}`);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => setEditOpen(true)}
        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        title="Editar família"
        aria-label="Editar família"
        disabled={pending}
      >
        <Pencil className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={inativar}
        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-40"
        title="Inativar família"
        aria-label="Inativar família"
        disabled={pending}
      >
        <UserMinus className="h-4 w-4" />
      </button>

      {editOpen && (
        <DialogFamilia
          open={editOpen}
          onOpenChange={setEditOpen}
          familia={familia}
          socios={socios}
        />
      )}
    </div>
  );
}
