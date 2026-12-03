"use client";

/**
 * RejeitarEnvioDialog — rejeição de envio para faturamento (ADR 295).
 *
 * O financeiro rejeita um envio que ainda não foi faturado em NF. Exibe um
 * aviso amarelo diferente conforme o job tenha ou não NF do Novo Faturamento
 * aberta sobre ele, pede um motivo (mínimo 10 caracteres) e chama o Server
 * Action `rejeitarEnvio`. Este dialog é compartilhado pela lista e pelo
 * drawer (Tasks 8 e 9).
 */

import * as React from "react";
import { AlertTriangle, AlertCircle, XCircle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { rejeitarEnvio } from "./actions-rejeicao-envio";

// ---------------------------------------------------------------------------
// Helpers de formatação (definidos localmente — não há @/lib/formatos ainda)
// ---------------------------------------------------------------------------

function formatMoney(n: number): string {
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatDataHoraCurta(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const fmt = (o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", ...o }).format(d);
  return `${fmt({ day: "2-digit", month: "2-digit", year: "numeric" })} ${fmt({ hour: "2-digit", minute: "2-digit" })}`;
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

type Props = {
  aberto: boolean;
  onFechar: () => void;
  envio: {
    id: string;
    codigoJob: string;
    nomeJob: string;
    valorFaturado: number;
    enviadoPorNome: string;
    enviadoEm: string; // ISO
    /** true se o job tem NF do Novo Faturamento aberta; muda o aviso amarelo. */
    temNovoFaturamentoAberto: boolean;
  };
  onRejeitado: () => void; // callback de sucesso (ex.: refresh + toast)
};

const MOTIVO_MINIMO = 10;
const MOTIVO_MAXIMO = 500;

// ---------------------------------------------------------------------------
// Componente
// ---------------------------------------------------------------------------

export function RejeitarEnvioDialog({
  aberto,
  onFechar,
  envio,
  onRejeitado,
}: Props): JSX.Element {
  const [motivo, setMotivo] = React.useState("");
  const [erro, setErro] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();

  // Resetar estado ao abrir
  React.useEffect(() => {
    if (aberto) {
      setMotivo("");
      setErro(null);
    }
  }, [aberto]);

  function handleSubmit() {
    setErro(null);
    startTransition(async () => {
      const r = await rejeitarEnvio({ envioId: envio.id, motivo });
      if (r.ok) {
        onRejeitado();
        onFechar();
      } else {
        setErro(r.message);
      }
    });
  }

  const motivoValido = motivo.trim().length >= MOTIVO_MINIMO;

  return (
    <Dialog open={aberto} onOpenChange={(open) => { if (!open && !pending) onFechar(); }}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-[17px]">
            <XCircle className="h-5 w-5 text-california-red" />
            Rejeitar envio para faturamento
          </DialogTitle>
        </DialogHeader>

        {/* Sub-header com dados do envio */}
        <div className="space-y-0.5 rounded-xl border border-border bg-muted/50 px-4 py-3 text-[13px]">
          <p className="font-semibold text-foreground">
            {envio.codigoJob} · {envio.nomeJob}
          </p>
          <p className="text-muted-foreground">
            {formatMoney(envio.valorFaturado)} · enviado por {envio.enviadoPorNome} em{" "}
            {formatDataHoraCurta(envio.enviadoEm)}
          </p>
        </div>

        {/* Aviso amarelo — texto condicional */}
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-[13px] text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          {envio.temNovoFaturamentoAberto ? (
            <span>
              Isso desfaz <strong>o envio</strong>. A planilha e o save deste job
              seguem travados porque existe NF do Novo Faturamento sobre ele —
              pra editar a planilha, cancele aquela NF antes.
            </span>
          ) : (
            <span>
              Isso desfaz o envio, reabre a planilha e o save do job, e o job
              volta para a fila do GP com o motivo que você escrever abaixo.
            </span>
          )}
        </div>

        {/* Textarea do motivo */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold">
            Motivo da rejeição <span className="text-california-red">*</span>
          </label>
          <textarea
            value={motivo}
            onChange={(e) => {
              setMotivo(e.target.value);
              setErro(null);
            }}
            maxLength={MOTIVO_MAXIMO}
            rows={4}
            autoFocus
            className="w-full rounded-lg border border-border bg-white p-2.5 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-california-red/30"
            placeholder="Explique por que o envio deve ser rejeitado — o GP vai ler esta mensagem."
          />
          <p className="text-[11.5px] text-muted-foreground">
            {motivo.trim().length}/mín. {MOTIVO_MINIMO}
          </p>
        </div>

        {/* Erro do Server Action */}
        {erro && (
          <div className="flex items-start gap-2 rounded-lg border border-california-red/40 bg-california-red/5 p-3 text-sm text-california-red">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{erro}</span>
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
          <button
            type="button"
            onClick={onFechar}
            disabled={pending}
            className="rounded-lg border border-border bg-white px-4 py-2 text-sm font-medium text-muted-foreground hover:text-foreground disabled:opacity-50"
          >
            Voltar
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!motivoValido || pending}
            className="inline-flex items-center gap-1.5 rounded-lg bg-california-red px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-california-red-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending ? "Rejeitando..." : "Rejeitar envio"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
