"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { SociosBeneficiario, SociosParentesco } from "@/lib/types";
import { criarBeneficiario, editarBeneficiario } from "../actions";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  familiaId: string;
  beneficiario?: SociosBeneficiario;
};

const PARENTESCOS: { value: SociosParentesco; label: string }[] = [
  { value: "titular", label: "Titular" },
  { value: "conjuge", label: "Cônjuge" },
  { value: "filho", label: "Filho(a)" },
  { value: "outro", label: "Outro" },
];

function hojeISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function DialogBeneficiario({ open, onOpenChange, familiaId, beneficiario }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [erro, setErro] = useState<string | null>(null);

  const [nome, setNome] = useState(beneficiario?.nome ?? "");
  const [cpf, setCpf] = useState(beneficiario?.cpf ?? "");
  const [dataNasc, setDataNasc] = useState(beneficiario?.data_nascimento ?? "");
  const [parentesco, setParentesco] = useState<SociosParentesco>(
    beneficiario?.parentesco ?? "titular",
  );
  const [inicio, setInicio] = useState(beneficiario?.inicio_vigencia ?? hojeISO());

  const editando = Boolean(beneficiario);
  const titulo = editando ? "Editar beneficiário" : "Adicionar beneficiário";

  function submit() {
    setErro(null);
    const payload = {
      ...(beneficiario ? { id: beneficiario.id } : {}),
      familia_id: familiaId,
      nome: nome.trim(),
      cpf: cpf.trim() || undefined,
      data_nascimento: dataNasc,
      parentesco,
      inicio_vigencia: inicio,
    };
    start(async () => {
      const res = editando
        ? await editarBeneficiario(payload)
        : await criarBeneficiario(payload);
      if (!res.ok) {
        setErro(res.message);
        return;
      }
      router.refresh();
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>
            Dados da pessoa coberta pelo plano. O CPF é opcional no primeiro cadastro.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="nome">Nome</Label>
            <Input
              id="nome"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Nome completo do beneficiário"
              disabled={pending}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="cpf">CPF (opcional)</Label>
              <Input
                id="cpf"
                value={cpf}
                onChange={(e) => setCpf(e.target.value)}
                placeholder="000.000.000-00"
                disabled={pending}
                inputMode="numeric"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="parentesco">Parentesco</Label>
              <Select
                value={parentesco}
                onValueChange={(v) => setParentesco(v as SociosParentesco)}
                disabled={pending}
              >
                <SelectTrigger id="parentesco">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PARENTESCOS.map((p) => (
                    <SelectItem key={p.value} value={p.value}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="data-nasc">Data de nascimento</Label>
              <Input
                id="data-nasc"
                type="date"
                value={dataNasc}
                onChange={(e) => setDataNasc(e.target.value)}
                disabled={pending}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="inicio-vig-b">Início de vigência</Label>
              <Input
                id="inicio-vig-b"
                type="date"
                value={inicio}
                onChange={(e) => setInicio(e.target.value)}
                disabled={pending}
              />
            </div>
          </div>

          {erro && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {erro}
            </div>
          )}
        </div>

        <DialogFooter>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            disabled={pending}
            className="inline-flex items-center rounded-md border border-border px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={pending}
            className="inline-flex items-center rounded-md bg-california-red px-3 py-2 text-sm font-medium text-white hover:bg-california-red/90 disabled:opacity-50"
          >
            {pending ? "Salvando…" : editando ? "Salvar" : "Adicionar"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
