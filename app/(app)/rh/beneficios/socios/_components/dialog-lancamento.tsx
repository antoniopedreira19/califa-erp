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
import { Textarea } from "@/components/ui/textarea";
import { MoneyInput } from "@/components/ui/money-input";
import type { SociosBeneficiario, SociosBeneficioMensal } from "@/lib/types";
import { lancarValorMensal, removerLancamento } from "../actions";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  beneficiario: SociosBeneficiario;
  ano: number;
  mes: number;
  lancamentoExistente?: SociosBeneficioMensal | null;
};

function competenciaISO(ano: number, mes: number): string {
  const mm = String(mes).padStart(2, "0");
  return `${ano}-${mm}-01`;
}

const MESES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

export function DialogLancamento({
  open,
  onOpenChange,
  beneficiario,
  ano,
  mes,
  lancamentoExistente,
}: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [erro, setErro] = useState<string | null>(null);

  const [planoNome, setPlanoNome] = useState(lancamentoExistente?.plano_nome ?? "");
  const [premio, setPremio] = useState<number | null>(
    lancamentoExistente ? Number(lancamentoExistente.premio_base) : null,
  );
  const [cobrado, setCobrado] = useState<number | null>(
    lancamentoExistente ? Number(lancamentoExistente.valor_cobrado) : null,
  );
  const [obs, setObs] = useState(lancamentoExistente?.obs ?? "");

  const titulo = lancamentoExistente
    ? `Editar lançamento — ${MESES[mes - 1]}/${ano}`
    : `Lançar valor — ${MESES[mes - 1]}/${ano}`;

  function submit() {
    setErro(null);
    const payload = {
      beneficiario_id: beneficiario.id,
      competencia: competenciaISO(ano, mes),
      plano_nome: planoNome.trim(),
      premio_base: premio ?? 0,
      valor_cobrado: cobrado ?? 0,
      obs: obs.trim() || undefined,
    };
    start(async () => {
      const res = await lancarValorMensal(payload);
      if (!res.ok) {
        setErro(res.message);
        return;
      }
      router.refresh();
      onOpenChange(false);
    });
  }

  function remover() {
    if (!lancamentoExistente) return;
    if (!confirm("Remover este lançamento?")) return;
    setErro(null);
    start(async () => {
      const res = await removerLancamento({ id: lancamentoExistente.id });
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
            Beneficiário: <span className="font-medium">{beneficiario.nome}</span>. Prêmio é o
            valor base do plano; valor cobrado é o que foi efetivamente faturado (com liminares
            e reajustes).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="plano">Plano</Label>
            <Input
              id="plano"
              value={planoNome}
              onChange={(e) => setPlanoNome(e.target.value)}
              placeholder="Ex: SulAmerica 50618-EXECUTIVO"
              disabled={pending}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="premio">Prêmio base</Label>
              <MoneyInput id="premio" value={premio} onValueChange={setPremio} disabled={pending} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cobrado">Valor cobrado</Label>
              <MoneyInput
                id="cobrado"
                value={cobrado}
                onValueChange={setCobrado}
                disabled={pending}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="obs-lanc">Observação (opcional)</Label>
            <Textarea
              id="obs-lanc"
              value={obs}
              onChange={(e) => setObs(e.target.value)}
              rows={2}
              disabled={pending}
            />
          </div>

          {erro && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {erro}
            </div>
          )}
        </div>

        <DialogFooter className="justify-between sm:justify-between">
          <div>
            {lancamentoExistente && (
              <button
                type="button"
                onClick={remover}
                disabled={pending}
                className="inline-flex items-center rounded-md border border-destructive/40 px-3 py-2 text-sm font-medium text-destructive hover:bg-destructive/10"
              >
                Remover lançamento
              </button>
            )}
          </div>
          <div className="flex gap-2">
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
              {pending ? "Salvando…" : "Salvar"}
            </button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
