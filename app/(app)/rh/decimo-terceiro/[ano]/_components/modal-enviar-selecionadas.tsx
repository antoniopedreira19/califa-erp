"use client";

import * as React from "react";
import { Loader2, Send, ChevronRight } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { enviarSelecionadasDecimoTerceiro } from "@/app/(app)/rh/decimo-terceiro/actions";

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export interface LinhaParaEnviar {
  id: string;
  nome: string;
  valor: number;
  parcela: 1 | 2;
}

interface Props {
  open: boolean;
  folhaId: string;
  linhasPorParcela: Array<{
    parcela: 1 | 2;
    linhas: LinhaParaEnviar[];
  }>;
  onClose: () => void;
  onSucesso: () => void;
}

type Passo = "confirmando_1a" | "confirmando_2a" | "enviando" | "sucesso";

export function ModalEnviarSelecionadas({
  open,
  folhaId,
  linhasPorParcela,
  onClose,
  onSucesso,
}: Props) {
  const lote1 = linhasPorParcela.find((l) => l.parcela === 1);
  const lote2 = linhasPorParcela.find((l) => l.parcela === 2);

  const temMistura = !!lote1 && !!lote2;
  const passoInicial: Passo = "confirmando_1a";

  const [passo, setPasso] = React.useState<Passo>(passoInicial);
  const [erro, setErro] = React.useState<string | null>(null);

  // Resetar estado quando o modal fechar/abrir
  React.useEffect(() => {
    if (open) {
      setPasso("confirmando_1a");
      setErro(null);
    }
  }, [open]);

  const loteAtual =
    passo === "confirmando_1a" || passo === "enviando"
      ? lote1 ?? lote2
      : lote2;

  const parcelaAtual: 1 | 2 =
    passo === "confirmando_1a" ? (lote1 ? 1 : 2) : 2;

  const totalValor =
    loteAtual?.linhas.reduce((acc, l) => acc + l.valor, 0) ?? 0;

  async function handleConfirmar() {
    setErro(null);
    setPasso("enviando");

    const ids = loteAtual?.linhas.map((l) => l.id) ?? [];
    const result = await enviarSelecionadasDecimoTerceiro({
      folhaId,
      linhaIds: ids,
    });

    if (!result.ok) {
      setErro(result.message);
      setPasso(parcelaAtual === 1 ? "confirmando_1a" : "confirmando_2a");
      return;
    }

    // Se tinha mistura e confirmou a 1ª → avança pro passo da 2ª
    if (temMistura && parcelaAtual === 1) {
      setPasso("confirmando_2a");
      return;
    }

    // Caso contrário, encerrou
    setPasso("sucesso");
    onSucesso();
  }

  const tituloParcela = parcelaAtual === 1 ? "1ª parcela" : "2ª parcela";
  const labelParcela = parcelaAtual === 1 ? "1ª" : "2ª";

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        {temMistura && (
          <div className="mb-1 flex items-center gap-1 text-xs text-muted-foreground">
            <span
              className={
                passo === "confirmando_1a" || passo === "enviando" && parcelaAtual === 1
                  ? "font-semibold text-foreground"
                  : ""
              }
            >
              1ª parcela
            </span>
            <ChevronRight className="h-3 w-3" />
            <span
              className={
                passo === "confirmando_2a" || (passo === "enviando" && parcelaAtual === 2)
                  ? "font-semibold text-foreground"
                  : ""
              }
            >
              2ª parcela
            </span>
          </div>
        )}

        <DialogHeader>
          <DialogTitle>
            Enviar {tituloParcela} ao financeiro
          </DialogTitle>
          <DialogDescription>
            {loteAtual ? (
              <>
                <span className="font-medium text-foreground">
                  {loteAtual.linhas.length}{" "}
                  {loteAtual.linhas.length === 1 ? "linha" : "linhas"}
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

        {loteAtual && loteAtual.linhas.length > 0 && (
          <div className="max-h-48 overflow-y-auto rounded-lg border border-border bg-muted/40 text-sm">
            {loteAtual.linhas.map((l) => (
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
            disabled={passo === "enviando" || !loteAtual || loteAtual.linhas.length === 0}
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
                {temMistura && parcelaAtual === 1
                  ? "Enviar 1ª e continuar"
                  : "Confirmar envio"}
              </>
            )}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
