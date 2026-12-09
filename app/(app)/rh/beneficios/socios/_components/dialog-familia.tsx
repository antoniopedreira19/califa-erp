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
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { SociosFamilia } from "@/lib/types";
import { criarFamilia, editarFamilia } from "../actions";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  familia?: SociosFamilia;
  socios: { id: string; nome: string }[];
};

type ModoTitular = "colaborador" | "externo";

const SEM_SOCIO = "__sem_socio__";

function hojeISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function DialogFamilia({ open, onOpenChange, familia, socios }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [erro, setErro] = useState<string | null>(null);

  const [modo, setModo] = useState<ModoTitular>(
    familia?.titular_colaborador_id ? "colaborador" : "externo",
  );
  const [colaboradorId, setColaboradorId] = useState<string>(
    familia?.titular_colaborador_id ?? SEM_SOCIO,
  );
  const [nomeExterno, setNomeExterno] = useState<string>(familia?.titular_nome_externo ?? "");
  const [inicio, setInicio] = useState<string>(familia?.inicio_vigencia ?? hojeISO());
  const [obs, setObs] = useState<string>(familia?.obs ?? "");

  const editando = Boolean(familia);
  const titulo = editando ? "Editar família" : "Nova família";

  function submit() {
    setErro(null);
    const payload = {
      ...(familia ? { id: familia.id } : {}),
      titular_colaborador_id:
        modo === "colaborador" && colaboradorId !== SEM_SOCIO ? colaboradorId : null,
      titular_nome_externo: modo === "externo" ? nomeExterno.trim() : null,
      inicio_vigencia: inicio,
      obs: obs.trim() || undefined,
    };
    start(async () => {
      const res = editando
        ? await editarFamilia(payload)
        : await criarFamilia(payload);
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
            Uma família agrupa o titular e seus dependentes. O titular pode ser um sócio
            cadastrado como colaborador ou um nome externo (ex: parente).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Tipo de titular</Label>
            <div className="flex gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  checked={modo === "colaborador"}
                  onChange={() => setModo("colaborador")}
                  disabled={pending}
                />
                Sócio cadastrado
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  checked={modo === "externo"}
                  onChange={() => setModo("externo")}
                  disabled={pending}
                />
                Nome externo
              </label>
            </div>
          </div>

          {modo === "colaborador" ? (
            <div className="space-y-2">
              <Label>Sócio</Label>
              <Select value={colaboradorId} onValueChange={setColaboradorId} disabled={pending}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione um sócio" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={SEM_SOCIO}>Selecione…</SelectItem>
                  {socios.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {socios.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  Nenhum colaborador com tipo &quot;sócio&quot; e status ativo no tenant.
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <Label htmlFor="nome-externo">Nome do titular externo</Label>
              <Input
                id="nome-externo"
                value={nomeExterno}
                onChange={(e) => setNomeExterno(e.target.value)}
                placeholder="Nome completo do titular externo"
                disabled={pending}
              />
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="inicio-vig">Início de vigência</Label>
            <Input
              id="inicio-vig"
              type="date"
              value={inicio}
              onChange={(e) => setInicio(e.target.value)}
              disabled={pending}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="obs">Observação (opcional)</Label>
            <Textarea
              id="obs"
              value={obs}
              onChange={(e) => setObs(e.target.value)}
              rows={3}
              disabled={pending}
            />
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
            {pending ? "Salvando…" : editando ? "Salvar" : "Criar família"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
