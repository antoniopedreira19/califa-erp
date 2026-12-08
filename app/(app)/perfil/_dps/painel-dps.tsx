"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import type { DpsPessoaPayload } from "@/lib/types";
import { AccordionPessoaDps, validarDpsPessoa } from "./accordion-pessoa-dps";

// ---------------------------------------------------------------------------
// Tipos de props
// ---------------------------------------------------------------------------

export type PessoaDps = {
  chave: string;
  tipo: "titular" | "dependente";
  nome: string;
  sbd_index: number | null;
};

type Props = {
  pessoas: PessoaDps[];
  valores: Record<string, DpsPessoaPayload>;
  onChange: (next: Record<string, DpsPessoaPayload>) => void;
};

// ---------------------------------------------------------------------------
// PainelDps
// ---------------------------------------------------------------------------

export function PainelDps({ pessoas, valores, onChange }: Props) {
  const [aberta, setAberta] = React.useState<string | null>(
    pessoas[0]?.chave ?? null,
  );

  function onPessoaChange(chave: string, next: DpsPessoaPayload) {
    onChange({ ...valores, [chave]: next });
  }

  return (
    <div className="space-y-2">
      {pessoas.map((pessoa) => {
        const valor = valores[pessoa.chave];
        const completa = valor ? validarDpsPessoa(valor) : false;
        const estaAberta = aberta === pessoa.chave;

        return (
          <div
            key={pessoa.chave}
            className="rounded-lg border border-border overflow-hidden"
          >
            {/* Cabeçalho do accordion */}
            <button
              type="button"
              onClick={() => setAberta(estaAberta ? null : pessoa.chave)}
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/30 transition-colors"
              aria-expanded={estaAberta}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-sm font-medium text-foreground truncate">
                  {pessoa.nome}
                </span>
                <span className="shrink-0 text-[10px] text-muted-foreground">
                  {pessoa.tipo === "titular" ? "Titular" : "Dependente"}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {/* Badge de completude */}
                {completa ? (
                  <span className="inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                    Completo
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                    Pendente
                  </span>
                )}
                <ChevronDown
                  className={`h-4 w-4 text-muted-foreground transition-transform duration-200 ${
                    estaAberta ? "rotate-180" : ""
                  }`}
                />
              </div>
            </button>

            {/* Corpo do accordion */}
            {estaAberta && valor && (
              <div className="border-t border-border px-4 py-4">
                <AccordionPessoaDps
                  pessoaNome={pessoa.nome}
                  valor={valor}
                  onChange={(next) => onPessoaChange(pessoa.chave, next)}
                />
              </div>
            )}

            {/* Fallback: valor ainda não inicializado */}
            {estaAberta && !valor && (
              <div className="border-t border-border px-4 py-4 text-sm text-muted-foreground">
                Carregando…
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
