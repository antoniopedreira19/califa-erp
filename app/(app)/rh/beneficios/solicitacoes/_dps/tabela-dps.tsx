"use client";

import * as React from "react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { DPS_PERGUNTAS } from "@/lib/beneficios/dps-perguntas";
import type { DpsPessoa } from "@/lib/types";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type FaixaImc = "Baixo" | "Normal" | "Sobrepeso" | "Obesidade";

function faixaImc(imc: number): FaixaImc {
  if (imc < 18.5) return "Baixo";
  if (imc < 25) return "Normal";
  if (imc < 30) return "Sobrepeso";
  return "Obesidade";
}

function labelTipoPessoa(tipo: "titular" | "dependente"): string {
  return tipo === "titular" ? "Titular" : "Dependente";
}

/** Extrai as chaves qN que têm resposta 'S', ordenadas numericamente. */
function simKeys(respostas: DpsPessoa["respostas"]): string[] {
  return Object.entries(respostas)
    .filter(([, v]) => v === "S")
    .map(([k]) => k)
    .sort((a, b) => {
      const na = parseInt(a.replace("q", ""), 10);
      const nb = parseInt(b.replace("q", ""), 10);
      return na - nb;
    });
}

/** Texto da pergunta para a chave qN (ex: "q7" → DPS_PERGUNTAS[6]). */
function textoPergunta(key: string): string {
  const idx = parseInt(key.replace("q", ""), 10) - 1;
  return DPS_PERGUNTAS[idx] ?? key;
}

// ---------------------------------------------------------------------------
// Sub-componentes
// ---------------------------------------------------------------------------

function BadgeImcFaixa({ faixa }: { faixa: FaixaImc }) {
  return (
    <span className="ml-1.5 inline-flex items-center rounded-sm bg-muted px-1 py-0 text-[9px] font-medium text-muted-foreground leading-4">
      {faixa}
    </span>
  );
}

function ChipStatusDps({
  respondeu_tudo_nao,
  total_sim,
}: {
  respondeu_tudo_nao: boolean;
  total_sim: number;
}) {
  if (respondeu_tudo_nao) {
    return (
      <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
        Todas NÃO
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
      {total_sim === 1 ? "1 pergunta SIM" : `${total_sim} perguntas SIM`}
    </span>
  );
}

function TagSim({
  chave,
  detalhe,
}: {
  chave: string;
  detalhe: string | undefined;
}) {
  const numero = chave.replace("q", "");
  const pergunta = textoPergunta(chave);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 hover:bg-amber-200 transition-colors cursor-pointer"
          aria-label={`Ver detalhe da pergunta ${numero}: ${pergunta}`}
        >
          q{numero} ▸
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        avoidCollisions={false}
        className="w-72 p-3 text-xs"
      >
        <p className="font-semibold text-foreground mb-1.5">{pergunta}</p>
        {detalhe ? (
          <p className="text-muted-foreground whitespace-pre-wrap leading-relaxed">
            {detalhe}
          </p>
        ) : (
          <p className="text-muted-foreground italic">
            Sem detalhamento preenchido.
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}

// ---------------------------------------------------------------------------
// Componente principal
// ---------------------------------------------------------------------------

export function TabelaDps({ dps }: { dps: DpsPessoa[] }): JSX.Element {
  return (
    <div className="relative overflow-x-auto rounded-lg border border-border">
      <table className="w-full table-fixed text-xs">
        <colgroup>
          <col style={{ width: "50%" }} />
          <col style={{ width: "15%" }} />
          <col style={{ width: "20%" }} />
          <col style={{ width: "15%" }} />
        </colgroup>
        <thead className="bg-muted/20 border-b border-border">
          <tr>
            <Th>Pessoa</Th>
            <Th>IMC</Th>
            <Th>Status</Th>
            <Th>SIM em</Th>
          </tr>
        </thead>
        <tbody>
          {dps.map((pessoa, i) => {
            const sims = simKeys(pessoa.respostas);
            const faixa = faixaImc(pessoa.imc);
            return (
              <tr key={i} className="border-b border-border last:border-b-0">
                {/* Pessoa */}
                <Td>
                  <span className="font-medium">{pessoa.pessoa_nome}</span>
                  <span className="ml-1.5 inline-flex items-center rounded-sm bg-muted px-1 py-0 text-[9px] font-medium text-muted-foreground leading-4">
                    {labelTipoPessoa(pessoa.pessoa_tipo)}
                  </span>
                </Td>

                {/* IMC */}
                <Td>
                  <span className="tabular-nums">
                    {pessoa.imc.toFixed(2).replace(".", ",")}
                  </span>
                  <BadgeImcFaixa faixa={faixa} />
                </Td>

                {/* Status */}
                <Td>
                  <ChipStatusDps
                    respondeu_tudo_nao={pessoa.respondeu_tudo_nao}
                    total_sim={sims.length}
                  />
                </Td>

                {/* SIM em */}
                <Td>
                  {sims.length === 0 ? (
                    <span className="text-muted-foreground">—</span>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {sims.map((chave) => (
                        <TagSim
                          key={chave}
                          chave={chave}
                          detalhe={pessoa.detalhes[chave as `q${number}`]}
                        />
                      ))}
                    </div>
                  )}
                </Td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Primitivos locais de célula
// ---------------------------------------------------------------------------

function Th({ children }: { children: React.ReactNode }) {
  return (
    <th className="px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
      {children}
    </th>
  );
}

function Td({ children }: { children: React.ReactNode }) {
  return (
    <td className="px-3 py-2.5 align-middle text-xs">{children}</td>
  );
}
