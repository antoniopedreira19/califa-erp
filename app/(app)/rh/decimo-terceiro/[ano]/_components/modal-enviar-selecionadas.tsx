"use client";

import * as React from "react";
import { Loader2, Send } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { enviarSelecionadasDecimoTerceiro } from "@/app/(app)/rh/decimo-terceiro/actions";
import type { Parcela } from "./estado-da-linha";

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export interface LinhaParaEnviar {
  id: string;
  nome: string;
  valor: number;
  parcela: Parcela;
}

interface Props {
  open: boolean;
  folhaId: string;
  parcela: Parcela;
  linhas: LinhaParaEnviar[];
  onClose: () => void;
  onSucesso: () => void;
}

type Passo = "confirmando" | "enviando" | "sucesso";

export function ModalEnviarSelecionadas({
  open,
  folhaId,
  parcela,
  linhas,
  onClose,
  onSucesso,
}: Props) {
  const [passo, setPasso] = React.useState<Passo>("confirmando");
  const [erro, setErro] = React.useState<string | null>(null);

  // Resetar estado quando o modal fechar/abrir
  React.useEffect(() => {
    if (open) {
      setPasso("confirmando");
      setErro(null);
    }
  }, [open]);

  const totalValor = linhas.reduce((acc, l) => acc + l.valor, 0);
  const tituloParcela = parcela === 1 ? "1ª parcela" : "2ª parcela";
  const labelParcela = parcela === 1 ? "1ª" : "2ª";

  async function handleConfirmar() {
    setErro(null);
    setPasso("enviando");

    const result = await enviarSelecionadasDecimoTerceiro({
      folhaId,
      linhaIds: linhas.map((l) => l.id),
      parcela,
    });

    if (!result.ok) {
      setErro(result.message);
      setPasso("confirmando");
      return;
    }

    setPasso("sucesso");
    onSucesso();
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Enviar {tituloParcela} ao financeiro</DialogTitle>
          <DialogDescription>
            {linhas.length > 0 ? (
              <>
                <span className="font-medium text-foreground">
                  {linhas.length}{" "}
                  {linhas.length === 1 ? "linha" : "linhas"}
                </span>{" "}
                na {labelParcela} parcela —{" "}
                <span className="font-medium text-foreground">
                  {brl.format(totalValor)}
                </span>
              </>
            ) : (
              "Nenhuma linha selecionada."
            )}
          </DialogDescription>
        </DialogHeader>

        {erro && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {erro}
          </p>
        )}

        {linhas.length > 0 && (
          <div className="max-h-48 overflow-y-auto rounded-lg border border-border bg-muted/40 text-sm">
            {linhas.map((l) => (
              <div
                key={l.id}
                className="flex items-center justify-between border-b border-border/60 px-3 py-2 last:border-0"
              >
                <span className="uppercase text-foreground">{l.nome}</span>
                <span className="tabular-nums text-muted-foreground">
                  {brl.format(l.valor)}
                </span>
              </div>
            ))}
          </div>
        )}

        <DialogFooter className="gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={passo === "enviando"}
            className="rounded-lg border border-border bg-background px-4 py-2 text-sm font-semibold transition-colors hover:bg-muted disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirmar}
            disabled={passo === "enviando" || linhas.length === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-california-red px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-california-red/90 disabled:cursor-wait disabled:opacity-60"
          >
            {passo === "enviando" ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Enviando…
              </>
            ) : (
              <>
                <Send className="h-4 w-4" />
                Confirmar envio
              </>
            )}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
