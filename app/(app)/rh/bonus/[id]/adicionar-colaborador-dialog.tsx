"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus, Loader2, AlertCircle, UserPlus } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Combobox, type ComboboxItem } from "@/components/ui/combobox";
import { adicionarColaboradorNaFolha } from "./actions";

export interface ColaboradorOpcao {
  id: string;
  nome: string;
  tipo_contratacao: string;
  funcao: string;
}

interface Props {
  folhaId: string;
  opcoes: ColaboradorOpcao[];
}

export function AdicionarColaboradorDialog({ folhaId, opcoes }: Props) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [colaboradorId, setColaboradorId] = React.useState<string | null>(null);
  const [modo, setModo] = React.useState<"multiplicador" | "manual">("multiplicador");
  const [multiplicador, setMultiplicador] = React.useState<string>("");
  const [valorManual, setValorManual] = React.useState<string>("");
  const [enviando, setEnviando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);

  const itensCombobox: ComboboxItem[] = opcoes.map((c) => ({
    value: c.id,
    label: c.nome,
    descricao: `${tipoLabel(c.tipo_contratacao)} · ${c.funcao}`,
  }));

  function resetForm() {
    setColaboradorId(null);
    setModo("multiplicador");
    setMultiplicador("");
    setValorManual("");
    setErro(null);
  }

  function handleOpenChange(novoOpen: boolean) {
    if (!enviando) {
      setOpen(novoOpen);
      if (!novoOpen) resetForm();
    }
  }

  async function handleAdicionar() {
    setErro(null);

    if (!colaboradorId) {
      setErro("Selecione um colaborador.");
      return;
    }

    const multNum = modo === "multiplicador" ? parseFloat(multiplicador) : null;
    const manualNum = modo === "manual" ? parseFloat(valorManual) : null;

    if (modo === "multiplicador") {
      if (!multiplicador || isNaN(multNum!) || multNum! <= 0) {
        setErro("Informe um multiplicador válido (maior que zero).");
        return;
      }
    } else {
      if (!valorManual || isNaN(manualNum!) || manualNum! <= 0) {
        setErro("Informe um valor manual válido (maior que zero).");
        return;
      }
    }

    setEnviando(true);
    const res = await adicionarColaboradorNaFolha({
      folhaId,
      colaboradorId,
      multiplicador: modo === "multiplicador" ? multNum : null,
      valorManual: modo === "manual" ? manualNum : null,
    });
    setEnviando(false);

    if (!res.ok) {
      setErro(res.message);
      return;
    }

    setOpen(false);
    resetForm();
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-california-red px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-california-red-hover hover:shadow-brand transition-all"
        >
          <UserPlus className="h-4 w-4" />
          Adicionar colaborador
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Adicionar colaborador</DialogTitle>
          <DialogDescription>
            Adicione um colaborador PJ ou MEI à folha de bônus. O salário
            vigente será usado como base para o cálculo.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Colaborador */}
          <div className="space-y-2">
            <Label htmlFor="add-bonus-colaborador">Colaborador</Label>
            {opcoes.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nenhum colaborador PJ/MEI ativo disponível (todos já estão na folha ou
                não há colaboradores elegíveis no tenant).
              </p>
            ) : (
              <Combobox
                id="add-bonus-colaborador"
                items={itensCombobox}
                value={colaboradorId}
                onChange={setColaboradorId}
                placeholder="Selecione o colaborador..."
                buscaPlaceholder="Buscar por nome..."
                disabled={enviando}
                limpavel
              />
            )}
          </div>

          {/* Modo de cálculo */}
          <div className="space-y-2">
            <Label>Forma de cálculo</Label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setModo("multiplicador")}
                disabled={enviando}
                className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition-colors disabled:opacity-50 ${
                  modo === "multiplicador"
                    ? "border-california-red bg-california-red/5 text-california-red"
                    : "border-border bg-background text-muted-foreground hover:bg-muted"
                }`}
              >
                Multiplicador
              </button>
              <button
                type="button"
                onClick={() => setModo("manual")}
                disabled={enviando}
                className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition-colors disabled:opacity-50 ${
                  modo === "manual"
                    ? "border-california-red bg-california-red/5 text-california-red"
                    : "border-border bg-background text-muted-foreground hover:bg-muted"
                }`}
              >
                Valor manual
              </button>
            </div>
          </div>

          {/* Multiplicador */}
          {modo === "multiplicador" && (
            <div className="space-y-2">
              <Label htmlFor="add-bonus-multiplicador">
                Multiplicador{" "}
                <span className="text-muted-foreground font-normal">
                  (ex.: 1.0 = 1 salário; 0.5 = meio salário)
                </span>
              </Label>
              <Input
                id="add-bonus-multiplicador"
                type="number"
                step="0.01"
                min="0.01"
                placeholder="Ex.: 1.00"
                value={multiplicador}
                onChange={(e) => setMultiplicador(e.target.value)}
                disabled={enviando}
              />
            </div>
          )}

          {/* Valor manual */}
          {modo === "manual" && (
            <div className="space-y-2">
              <Label htmlFor="add-bonus-valor">
                Valor bruto (R$)
              </Label>
              <Input
                id="add-bonus-valor"
                type="number"
                step="0.01"
                min="0.01"
                placeholder="Ex.: 5000.00"
                value={valorManual}
                onChange={(e) => setValorManual(e.target.value)}
                disabled={enviando}
              />
            </div>
          )}

          {/* Erro */}
          {erro && (
            <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{erro}</span>
            </div>
          )}

          {/* Rodapé */}
          <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
            <button
              type="button"
              onClick={() => handleOpenChange(false)}
              disabled={enviando}
              className="rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted transition-colors disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleAdicionar}
              disabled={enviando || opcoes.length === 0}
              className="inline-flex items-center gap-2 rounded-lg bg-california-red px-4 py-2 text-sm font-semibold text-white hover:bg-california-red/90 transition-colors disabled:opacity-50"
            >
              {enviando && <Loader2 className="h-4 w-4 animate-spin" />}
              <Plus className="h-4 w-4" />
              Adicionar
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function tipoLabel(tipo: string): string {
  switch (tipo) {
    case "pj":
      return "PJ";
    case "mei":
      return "MEI";
    default:
      return tipo.toUpperCase();
  }
}
