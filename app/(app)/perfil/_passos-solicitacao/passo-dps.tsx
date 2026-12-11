"use client";

import type { DpsPessoaPayload } from "@/lib/types";
import { PainelDps, type PessoaDps } from "../_dps/painel-dps";

// ---------------------------------------------------------------------------
// PassoDps
// ---------------------------------------------------------------------------
//
// Reusado por dois modais: solicitar-beneficio (titular + deps que entram no
// plano novo) e adicionar-dependente (só os deps, titular já declarou quando
// entrou no plano).
//
// A diferença fica no `pessoas[]` que o modal monta antes de passar aqui —
// este componente não sabe nem precisa saber de qual fluxo veio.

export function PassoDps({
  pessoasDps,
  dpsState,
  onDpsChange,
}: {
  pessoasDps: PessoaDps[];
  dpsState: Record<string, DpsPessoaPayload>;
  onDpsChange: (next: Record<string, DpsPessoaPayload>) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3">
        <p className="text-xs text-amber-800">
          Este plano exige uma Declaração Pessoal de Saúde para cada pessoa que
          vai entrar no plano. Preencha os dados abaixo antes de enviar.
        </p>
      </div>
      <PainelDps
        pessoas={pessoasDps}
        valores={dpsState}
        onChange={onDpsChange}
      />
    </div>
  );
}
