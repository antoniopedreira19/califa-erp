"use client";

/**
 * Decisão 295: faixa vermelha que avisa o GP quando um envio para
 * faturamento foi rejeitado pelo financeiro. Aparece no topo da página do
 * job enquanto o usuário não dispensar o aviso com "Entendi".
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { formatDataAsHoraBr } from "@/lib/formatar-data-hora";
import { dismissRejeicaoEnvio } from "./actions-dismiss-rejeicao";

type Props = {
  jobId: string;
  envioId: string;
  rejeitadoPorNome: string;
  rejeitadoEm: string; // ISO
  motivo: string;
  valorFaturado: number;
};

export function EnvioRejeitadoFaixa({
  jobId,
  envioId,
  rejeitadoPorNome,
  rejeitadoEm,
  motivo,
  valorFaturado,
}: Props) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [erro, setErro] = React.useState<string | null>(null);

  function dispensar() {
    setErro(null);
    startTransition(async () => {
      const res = await dismissRejeicaoEnvio({ envioId, jobId });
      if (!res.ok) {
        setErro(res.message);
        return;
      }
      router.refresh();
    });
  }

  const valorFormatado = valorFaturado.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });

  return (
    <div className="rounded-2xl border border-california-red/40 bg-california-red/5 p-6 shadow-soft">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-california-red" />
            <p className="text-xs font-semibold uppercase tracking-wider text-california-red">
              Envio para faturamento rejeitado
            </p>
          </div>
          <p className="mb-1 text-sm text-foreground">
            Envio de{" "}
            <span className="font-semibold">{valorFormatado}</span> rejeitado
            por <span className="font-semibold">{rejeitadoPorNome}</span> em{" "}
            {formatDataAsHoraBr(rejeitadoEm)}
          </p>
          <p className="text-sm text-muted-foreground">
            Motivo: {motivo}
          </p>
          {erro && (
            <p className="mt-2 text-xs text-california-red">{erro}</p>
          )}
        </div>
        <button
          type="button"
          onClick={dispensar}
          disabled={pending}
          className="inline-flex items-center gap-2 rounded-lg border border-california-red/40 bg-white px-4 py-2 text-sm font-semibold text-california-red transition-colors hover:bg-california-red/5 disabled:opacity-50"
        >
          Entendi
        </button>
      </div>
    </div>
  );
}
