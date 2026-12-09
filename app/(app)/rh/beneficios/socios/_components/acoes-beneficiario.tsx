"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Receipt, UserMinus } from "lucide-react";
import type {
  SociosBeneficiario,
  SociosBeneficioMensal,
} from "@/lib/types";
import { inativarBeneficiario } from "../actions";
import { DialogBeneficiario } from "./dialog-beneficiario";
import { DialogLancamento } from "./dialog-lancamento";

export function AcoesBeneficiario({
  beneficiario,
  ano,
  mes,
  lancamentoExistente,
}: {
  beneficiario: SociosBeneficiario;
  ano: number;
  mes: number;
  lancamentoExistente: SociosBeneficioMensal | null;
}) {
  const router = useRouter();
  const [editOpen, setEditOpen] = useState(false);
  const [lancOpen, setLancOpen] = useState(false);
  const [pending, start] = useTransition();

  function inativar() {
    const confirma = confirm(`Inativar o beneficiário "${beneficiario.nome}"?`);
    if (!confirma) return;
    start(async () => {
      const res = await inativarBeneficiario({ id: beneficiario.id });
      if (!res.ok) {
        alert(`Erro ao inativar: ${res.message}`);
        return;
      }
      router.refresh();
    });
  }

  const tituloLanc = lancamentoExistente ? "Editar lançamento" : "Lançar valor da competência";

  return (
    <div className="inline-flex items-center gap-1">
      <button
        type="button"
        onClick={() => setEditOpen(true)}
        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        title="Editar beneficiário"
        aria-label="Editar beneficiário"
        disabled={pending}
      >
        <Pencil className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={() => setLancOpen(true)}
        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        title={tituloLanc}
        aria-label={tituloLanc}
        disabled={pending}
      >
        <Receipt className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={inativar}
        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-40"
        title="Inativar beneficiário"
        aria-label="Inativar beneficiário"
        disabled={pending}
      >
        <UserMinus className="h-3.5 w-3.5" />
      </button>

      {editOpen && (
        <DialogBeneficiario
          open={editOpen}
          onOpenChange={setEditOpen}
          familiaId={beneficiario.familia_id}
          beneficiario={beneficiario}
        />
      )}

      {lancOpen && (
        <DialogLancamento
          open={lancOpen}
          onOpenChange={setLancOpen}
          beneficiario={beneficiario}
          ano={ano}
          mes={mes}
          lancamentoExistente={lancamentoExistente}
        />
      )}
    </div>
  );
}
