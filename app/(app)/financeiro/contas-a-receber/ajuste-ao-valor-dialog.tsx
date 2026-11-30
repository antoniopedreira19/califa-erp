"use client";

/**
 * Decisão 288 (30/11/2026): o "Ajustar valor" do Faturar. O financeiro
 * digita o valor certo da nota e segue para a Planilha Interna, que abre
 * com a faixa "Ajustar ao valor a faturar" já preenchida. A planilha abre
 * sem nada mexido: o ajuste é o botão "Ajustar na linha mais rentável" da
 * faixa (ou a pessoa, à mão), e quem grava é a confirmação de sempre. Só
 * no Valor integral: no faturamento parcial não há o que ajustar.
 */

import * as React from "react";
import { Sheet } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MoneyInput } from "@/components/ui/money-input";
import { cn, formatCurrency } from "@/lib/utils";
import { rotuloMes } from "@/lib/calculos/meses-trimestre";

const brl = (n: number) => formatCurrency(n, "BRL");

export interface AlvoDoAjuste {
  jobId: string;
  codigo: string;
  nome: string;
  /** O que a nota fatura deste job hoje (o envio, ou o que falta faturar). */
  valorAtual: number;
  /** Mensal: o mês da nota (o ajuste fica nas linhas dele). */
  mes: string | null;
}

export function AjusteAoValorDialog({
  alvo,
  onOpenChange,
  onSeguir,
}: {
  alvo: AlvoDoAjuste | null;
  onOpenChange: (aberto: boolean) => void;
  /** Abre a planilha com a faixa preenchida com `valor`. */
  onSeguir: (alvo: AlvoDoAjuste, valor: number) => void;
}) {
  const [valor, setValor] = React.useState(0);
  React.useEffect(() => {
    if (alvo) setValor(alvo.valorAtual);
  }, [alvo]);
  const diferenca = alvo ? Math.round((valor - alvo.valorAtual) * 100) / 100 : 0;
  const temDiferenca = Math.abs(diferenca) >= 0.005;

  return (
    <Dialog open={alvo !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[560px]">
        <DialogHeader>
          <DialogTitle className="text-[17px]">Ajustar o job ao valor a faturar</DialogTitle>
          <DialogDescription className="text-[12.5px]">
            {alvo?.codigo} · {alvo?.nome}
            {alvo?.mes ? ` · ${rotuloMes(alvo.mes)}` : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-2 items-end gap-4">
            <div>
              <label htmlFor="ajuste-valor" className="mb-1.5 block text-[12.5px] font-semibold text-foreground">
                Valor certo a faturar
              </label>
              <MoneyInput id="ajuste-valor" value={valor} onValueChange={(v) => setValor(v)} />
            </div>
            <div className="pb-2 text-[12px] text-muted-foreground">
              Na planilha hoje: <span className="font-mono font-semibold text-foreground">{brl(alvo?.valorAtual ?? 0)}</span>
              <br />
              Diferença:{" "}
              <span
                className={cn(
                  "font-mono font-bold",
                  diferenca > 0 ? "text-[#c2410c]" : diferenca < 0 ? "text-[#047857]" : "text-muted-foreground",
                )}
              >
                {diferenca > 0 ? "+" : diferenca < 0 ? "−" : ""}
                {brl(Math.abs(diferenca))}
              </span>
            </div>
          </div>
          <p className="rounded-lg border border-dashed border-border px-3.5 py-3 text-[12.5px] text-muted-foreground">
            {temDiferenca
              ? "Na planilha, o botão Ajustar na linha mais rentável põe a diferença nela, ou você edita a linha que quiser."
              : "Digite o valor que vai na nota. A diferença vai para a linha de maior rentabilidade da planilha."}
          </p>
        </div>

        <div className="mt-2 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="rounded-lg border border-border bg-white px-4 py-2 text-xs font-semibold text-muted-foreground hover:text-foreground"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!temDiferenca}
            onClick={() => alvo && onSeguir(alvo, valor)}
            className="inline-flex items-center gap-2 rounded-lg bg-california-red px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-california-red-hover disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Sheet className="h-3.5 w-3.5" />
            Seguir para a planilha
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
