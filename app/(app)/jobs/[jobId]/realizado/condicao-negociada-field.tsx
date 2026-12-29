"use client";

/**
 * Condição negociada com o fornecedor (decisão 364, 23/12/2026): só na PP com
 * 2 ou mais parcelas. Ligada, as datas das parcelas ficam livres (qualquer
 * dia, em ordem crescente) e a PP pede a justificativa e o comprovante da
 * negociação. O financeiro aprova (ou rejeita) na aprovação de sempre.
 * Mesmo desenho do "Pagamento urgente". O comprovante é um anexo da PP do
 * tipo `negociacao`, que sobe pelo campo daqui e fica fora da lista de
 * documentos.
 */

import * as React from "react";
import { FileText, Loader2, Paperclip, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { NEGOCIACAO_JUSTIFICATIVA_MIN } from "@/lib/calculos/condicao-negociada";

export function CondicaoNegociadaField({
  ligada,
  onLigar,
  justificativa,
  onJustificativa,
  comprovante,
  onArquivo,
  onRemover,
  destacarFalta,
  passaPorAprovacoes,
  disabled,
}: {
  ligada: boolean;
  onLigar: (ligada: boolean) => void;
  justificativa: string;
  onJustificativa: (texto: string) => void;
  /** O anexo do tipo negociação, ou null. */
  comprovante: { nome: string; status: string; mensagem?: string } | null;
  onArquivo: (arquivo: File) => void;
  onRemover: () => void;
  destacarFalta: boolean;
  /** Decisão 366: com a regra ligada (e fora o administrador que aprova
   *  direto), a condição passa por Aprovações; sem ela, pelo financeiro. */
  passaPorAprovacoes: boolean;
  disabled?: boolean;
}) {
  const arquivo = React.useRef<HTMLInputElement>(null);
  const caracteres = justificativa.trim().length;
  const curta = caracteres < NEGOCIACAO_JUSTIFICATIVA_MIN;
  return (
    <div
      className={cn(
        "rounded-lg border px-3 py-2.5 transition-colors",
        ligada ? "border-foreground/30 bg-muted/30" : "border-border",
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold">Condição negociada com o fornecedor</p>
          <p className="text-[11px] leading-snug text-muted-foreground">
            Libera qualquer data nas parcelas.{" "}
            {passaPorAprovacoes ? "A condição passa por Aprovações antes de gerar." : "O financeiro aprova a condição."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={ligada}
          aria-label="Condição negociada com o fornecedor"
          onClick={() => onLigar(!ligada)}
          disabled={disabled}
          className={cn(
            "relative inline-flex h-5 w-9 flex-none items-center rounded-full border-2 border-transparent transition-colors disabled:opacity-50",
            ligada ? "bg-foreground" : "bg-muted-foreground/30",
          )}
        >
          <span
            className={cn(
              "inline-block h-4 w-4 rounded-full bg-white shadow transition-transform",
              ligada ? "translate-x-4" : "translate-x-0",
            )}
          />
        </button>
      </div>

      {ligada && (
        <div className="mt-2.5 space-y-2.5">
          <div>
            <label htmlFor="pp-negociacao-justificativa" className="text-xs font-medium">
              Justificativa *
            </label>
            <textarea
              id="pp-negociacao-justificativa"
              value={justificativa}
              onChange={(e) => onJustificativa(e.target.value)}
              maxLength={1000}
              rows={2}
              disabled={disabled}
              placeholder="O que foi combinado com o fornecedor, e por quê?"
              className={cn(
                "mt-1 w-full rounded border bg-white p-2 text-sm",
                destacarFalta && curta ? "border-california-red" : "border-border",
              )}
            />
            <p className={cn("text-[11px]", destacarFalta && curta ? "text-california-red" : "text-muted-foreground")}>
              {caracteres} {caracteres === 1 ? "caractere" : "caracteres"} · mínimo {NEGOCIACAO_JUSTIFICATIVA_MIN}
            </p>
          </div>

          <div>
            <span className="text-xs font-medium">Comprovante da negociação *</span>
            <input
              ref={arquivo}
              type="file"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onArquivo(f);
                e.target.value = "";
              }}
            />
            {comprovante ? (
              <div className="mt-1 flex items-center gap-2 rounded-lg border border-border bg-white px-2.5 py-2 text-[12px]">
                {comprovante.status === "uploading" || comprovante.status === "selecionado" ? (
                  <Loader2 className="h-3.5 w-3.5 flex-none animate-spin text-muted-foreground" />
                ) : (
                  <FileText className="h-3.5 w-3.5 flex-none text-muted-foreground" />
                )}
                <span className="min-w-0 flex-1 truncate">
                  {comprovante.nome}
                  {comprovante.mensagem && (
                    <span className="ml-1.5 text-california-red">· {comprovante.mensagem}</span>
                  )}
                </span>
                <button
                  type="button"
                  aria-label="Remover o comprovante"
                  onClick={onRemover}
                  disabled={disabled}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-california-red"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => arquivo.current?.click()}
                disabled={disabled}
                className={cn(
                  "mt-1 flex w-full items-center justify-center gap-2 rounded-lg border border-dashed bg-white px-3 py-2.5 text-[12px] text-muted-foreground hover:border-california-red/40 hover:text-california-red",
                  destacarFalta ? "border-california-red text-california-red" : "border-border",
                )}
              >
                <Paperclip className="h-3.5 w-3.5" />
                Anexar a proposta, o e-mail ou a mensagem do fornecedor
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
