"use client";

import * as React from "react";
import { DPS_PERGUNTAS } from "@/lib/beneficios/dps-perguntas";
import type { DpsPessoaPayload } from "@/lib/types";

// ---------------------------------------------------------------------------
// Validação exportada (reutilizada em painel-dps.tsx)
// ---------------------------------------------------------------------------

export function validarDpsPessoa(valor: DpsPessoaPayload): boolean {
  // Altura e peso dentro dos limites
  if (valor.altura_cm < 30 || valor.altura_cm > 250) return false;
  if (valor.peso_kg < 1 || valor.peso_kg > 400) return false;

  if (valor.respondeu_tudo_nao === true) {
    // Nenhuma resposta pode ser 'S'
    const temSim = Object.values(valor.respostas).some((r) => r === "S");
    if (temSim) return false;
  } else {
    // Pelo menos 1 resposta 'S'
    const temSim = Object.values(valor.respostas).some((r) => r === "S");
    if (!temSim) return false;

    // Cada 'S' precisa ter detalhe não-vazio
    for (const [chave, resp] of Object.entries(valor.respostas)) {
      if (resp === "S") {
        const detalhe = valor.detalhes[chave as `q${number}`];
        if (!detalhe || detalhe.trim() === "") return false;
      }
    }
  }

  return valor.veracidade_aceita === true;
}

// ---------------------------------------------------------------------------
// IMC helpers
// ---------------------------------------------------------------------------

function calcularImc(alturaCm: number, pesoKg: number): number | null {
  if (alturaCm <= 0 || pesoKg <= 0) return null;
  return pesoKg / Math.pow(alturaCm / 100, 2);
}

type FaixaImc = "Baixo" | "Normal" | "Sobrepeso" | "Obesidade";

function faixaImc(imc: number): FaixaImc {
  if (imc < 18.5) return "Baixo";
  if (imc < 25) return "Normal";
  if (imc < 30) return "Sobrepeso";
  return "Obesidade";
}

// ---------------------------------------------------------------------------
// AccordionPessoaDps
// ---------------------------------------------------------------------------

type Props = {
  pessoaNome: string;
  valor: DpsPessoaPayload;
  onChange: (next: DpsPessoaPayload) => void;
};

export function AccordionPessoaDps({ pessoaNome: _pessoaNome, valor, onChange }: Props) {
  const imc = calcularImc(valor.altura_cm, valor.peso_kg);
  const faixa: FaixaImc | null = imc !== null ? faixaImc(imc) : null;

  const totalPerguntas = DPS_PERGUNTAS.length;
  const simCount = Object.values(valor.respostas).filter((r) => r === "S").length;
  const naoCount = totalPerguntas - simCount;

  // --- altura / peso ---
  function setAltura(v: number) {
    onChange({ ...valor, altura_cm: v });
  }
  function setPeso(v: number) {
    onChange({ ...valor, peso_kg: v });
  }

  // --- toggle de resposta por pergunta ---
  // `respondeu_tudo_nao` passa a ser DERIVADO: true quando nenhuma é S.
  // Assim o usuário vê e responde direto na lista; o atalho fica só pra resetar.
  function setResposta(chave: `q${number}`, resp: "S" | "N") {
    const novasRespostas = { ...valor.respostas, [chave]: resp };
    const novosDetalhes = { ...valor.detalhes };
    if (resp === "N") {
      delete novosDetalhes[chave];
    }
    const algumaSim = Object.values(novasRespostas).some((r) => r === "S");
    onChange({
      ...valor,
      respostas: novasRespostas,
      detalhes: novosDetalhes,
      respondeu_tudo_nao: !algumaSim,
    });
  }

  // --- resetar para "tudo NÃO" ---
  function resetarTudoNao() {
    onChange({
      ...valor,
      respondeu_tudo_nao: true,
      respostas: {},
      detalhes: {},
    });
  }

  // --- detalhe textual ---
  function setDetalhe(chave: `q${number}`, texto: string) {
    onChange({
      ...valor,
      detalhes: { ...valor.detalhes, [chave]: texto },
    });
  }

  // --- veracidade ---
  function setVeracidade(aceita: boolean) {
    onChange({ ...valor, veracidade_aceita: aceita });
  }

  return (
    <div className="space-y-5">
      {/* Grid altura / peso + IMC */}
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Dados físicos
        </p>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">
              Altura (cm) <span className="text-destructive">*</span>
            </label>
            <input
              type="number"
              min={30}
              max={250}
              value={valor.altura_cm === 0 ? "" : valor.altura_cm}
              onChange={(e) => {
                const n = parseInt(e.target.value, 10);
                setAltura(isNaN(n) ? 0 : n);
              }}
              placeholder="Ex: 170"
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-california-red/20"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">
              Peso (kg) <span className="text-destructive">*</span>
            </label>
            <input
              type="number"
              min={1}
              max={400}
              step={0.1}
              value={valor.peso_kg === 0 ? "" : valor.peso_kg}
              onChange={(e) => {
                const n = parseFloat(e.target.value);
                setPeso(isNaN(n) ? 0 : n);
              }}
              placeholder="Ex: 70"
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-california-red/20"
            />
          </div>
        </div>

        {/* IMC derivado */}
        {imc !== null && faixa !== null && (
          <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
            <span>IMC: {imc.toFixed(2)}</span>
            <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground">
              {faixa}
            </span>
          </div>
        )}
      </div>

      {/* Declaração de saúde — lista sempre visível, default NÃO */}
      <div>
        <div className="mb-2 flex items-end justify-between gap-3 flex-wrap">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Declaração de saúde
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Todas começam como <strong className="font-semibold">NÃO</strong>.
              Se alguma condição se aplica a você, troque pra{" "}
              <strong className="font-semibold text-california-red">SIM</strong>{" "}
              e descreva.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
              <span className="tabular-nums">{naoCount}</span> NÃO
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                simCount > 0
                  ? "bg-california-red/10 text-california-red"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              <span className="tabular-nums">{simCount}</span> SIM
            </span>
            {simCount > 0 && (
              <button
                type="button"
                onClick={resetarTudoNao}
                className="text-[11px] font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground"
              >
                Limpar
              </button>
            )}
          </div>
        </div>

        <div className="divide-y divide-border rounded-md border border-border bg-background">
          {DPS_PERGUNTAS.map((pergunta, idx) => {
            const chave = `q${idx + 1}` as `q${number}`;
            const resposta = valor.respostas[chave] ?? "N";
            const detalhe = valor.detalhes[chave] ?? "";
            const ehSim = resposta === "S";

            return (
              <div
                key={chave}
                className={`space-y-2 px-3 py-2.5 transition-colors ${
                  ehSim ? "bg-california-red/5" : ""
                }`}
              >
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 shrink-0 w-6 text-right text-[11px] font-semibold text-muted-foreground tabular-nums">
                    {idx + 1}.
                  </span>
                  <p className="flex-1 text-xs text-foreground leading-relaxed">
                    {pergunta}
                  </p>
                  <div className="shrink-0 flex gap-1" role="radiogroup" aria-label={`Pergunta ${idx + 1}`}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={!ehSim}
                      onClick={() => setResposta(chave, "N")}
                      className={`h-7 w-8 rounded text-xs font-semibold transition-colors ${
                        !ehSim
                          ? "bg-muted text-foreground ring-1 ring-border"
                          : "text-muted-foreground hover:bg-muted/50"
                      }`}
                    >
                      N
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={ehSim}
                      onClick={() => setResposta(chave, "S")}
                      className={`h-7 w-8 rounded text-xs font-semibold transition-colors ${
                        ehSim
                          ? "bg-california-red text-white"
                          : "text-muted-foreground hover:bg-muted/50"
                      }`}
                    >
                      S
                    </button>
                  </div>
                </div>

                {ehSim && (
                  <div className="ml-9">
                    <textarea
                      value={detalhe}
                      onChange={(e) => setDetalhe(chave, e.target.value)}
                      maxLength={500}
                      rows={2}
                      placeholder="Descreva com mais detalhes…"
                      className="w-full rounded-md border border-california-red/30 bg-background px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-california-red/20 resize-none"
                    />
                    {detalhe.trim() === "" && (
                      <p className="mt-0.5 text-[10px] text-destructive">
                        Descrição obrigatória para respostas SIM.
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Checkbox de veracidade */}
      <label className="flex cursor-pointer items-start gap-3 rounded-md border border-border px-4 py-3 hover:bg-muted/30 transition-colors">
        <input
          type="checkbox"
          checked={valor.veracidade_aceita}
          onChange={(e) => setVeracidade(e.target.checked)}
          className="mt-0.5 h-4 w-4 accent-california-red shrink-0"
        />
        <p className="text-sm text-foreground leading-relaxed">
          Declaro que as informações acima são verdadeiras e completas.
        </p>
      </label>
    </div>
  );
}
