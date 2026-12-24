"use client";

/**
 * As retenções na fonte destrinchadas imposto a imposto: a chave "Reter na
 * fonte", o campo de alíquota e a grade Imposto · Alíquota · Valor (um
 * calcula o outro, sobre o valor da NF), com o retido e o líquido embaixo.
 *
 * Nasceu na aprovação da PP (módulo fiscal, 02/10/2026) e saiu de lá na
 * decisão 286 (29/11/2026), para o lançamento avulso usar o mesmo bloco
 * ("uma opção similar ao que temos no processo de aprovar uma PP").
 * `bancoPagou`: no avulso lançado pela linha da conciliação, a conferência do
 * líquido com o que o banco pagou.
 */

import * as React from "react";
import { Lock } from "lucide-react";
import { cn, formatCurrency } from "@/lib/utils";
import { MoneyInput } from "@/components/ui/money-input";
import { IMPOSTOS_RETIDOS, type ImpostoRetido, type RegimeTributarioFornecedor } from "@/lib/types";
import { percentual, travaDoRegime } from "@/lib/fiscal/nf-da-pp";

export const AVISO_RETENCAO_SO_EM_SERVICO =
  "A retenção na fonte só vale para serviço. Se a nota for de mercadoria (DANFE, NF-e), desligue: compra de mercadoria não tem retenção de PIS/COFINS/CSLL, IR, ISS nem INSS.";

/** A chave liga/desliga, com o desenho da chave da baixa
 *  (`components/financeiro/valor-da-baixa.tsx`). */
export function Chave({
  id,
  ligada,
  onChange,
  rotulo,
  desligada,
}: {
  id: string;
  ligada: boolean;
  onChange: (x: boolean) => void;
  rotulo: string;
  desligada: boolean;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={ligada}
      aria-label={rotulo}
      title={rotulo}
      disabled={desligada}
      onClick={() => onChange(!ligada)}
      className={cn(
        "relative inline-flex h-5 w-9 flex-none items-center rounded-full border-2 border-transparent transition-colors disabled:cursor-not-allowed",
        ligada ? "bg-california-red" : "bg-muted-foreground/30",
        desligada && !ligada && "bg-[#e5e5e5]",
      )}
    >
      <span
        className={cn(
          "inline-block h-4 w-4 rounded-full bg-white shadow transition-transform",
          ligada ? "translate-x-4" : "translate-x-0",
        )}
      />
    </button>
  );
}

/**
 * Percentual pt-BR controlado ("0,65"), o mesmo comportamento do campo de
 * alíquota da baixa, na altura compacta. O texto é do campo enquanto se
 * digita; só se reescreve quando o número muda por fora (o "Repetir", ou o
 * valor informado à mão recalculando a alíquota).
 */
function PercentualCompacto({
  valor,
  onChange,
  rotulo,
  travadoPor = null,
}: {
  valor: number | null;
  onChange: (x: number | null) => void;
  rotulo: string;
  /** O motivo da trava (vira o `title`); null = editável. */
  travadoPor?: string | null;
}) {
  const paraTexto = (n: number | null) =>
    n === null ? "" : n.toLocaleString("pt-BR", { maximumFractionDigits: 4 });
  const [texto, setTexto] = React.useState(paraTexto(valor));

  React.useEffect(() => {
    // "0," a meio caminho de "0,65" vale nulo, como o `onChange` mandou:
    // não pode reescrever o que a pessoa ainda está digitando.
    const n = Number(texto.replace(",", "."));
    const digitado = texto.trim() === "" || !Number.isFinite(n) || n <= 0 ? null : n;
    if (digitado !== valor) setTexto(paraTexto(valor));
    // Só o número de fora reescreve o texto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor]);

  return (
    <div className="relative">
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-label={rotulo}
        value={texto}
        disabled={travadoPor !== null}
        title={travadoPor ?? undefined}
        placeholder="0,00"
        onChange={(e) => {
          const limpo = e.target.value.replace(/[^\d,]/g, "");
          setTexto(limpo);
          if (limpo.trim() === "") {
            onChange(null);
            return;
          }
          const n = Number(limpo.replace(",", "."));
          if (Number.isFinite(n)) onChange(n > 0 ? n : null);
        }}
        className="flex h-8 w-full rounded-lg border border-border bg-white py-1 pl-2 pr-6 text-right font-mono text-xs tabular-nums transition-colors placeholder:text-muted-foreground/60 hover:border-california-red/40 focus-visible:border-california-red focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-california-red/15 disabled:cursor-not-allowed disabled:bg-muted/50 disabled:hover:border-border"
      />
      <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">
        %
      </span>
    </div>
  );
}

/**
 * A grade das alíquotas — imposto, alíquota e valor, um calcula o outro
 * (como na baixa, decisão 125), sobre o valor da NF. Aberta sempre que a
 * chave está ligada, com o retido e o líquido embaixo.
 */
export function GradeDeRetencoes({
  aliquotas,
  valores,
  base,
  regime,
  onAliquota,
  onValor,
  retido,
  liquido,
  issTravadoPor = null,
  bancoPagou = null,
  quemRecebe = "fornecedor",
}: {
  aliquotas: Partial<Record<ImpostoRetido, number | null>>;
  valores: Partial<Record<ImpostoRetido, number>>;
  base: number;
  /** Decisão 180: no Simples, só o ISS se edita (e, desde a 361, o INSS do fornecedor). */
  regime: RegimeTributarioFornecedor | null;
  onAliquota: (imposto: ImpostoRetido, aliquota: number | null) => void;
  onValor: (imposto: ImpostoRetido, reais: number) => void;
  retido: number;
  /** O líquido ao fornecedor; nulo enquanto não há valor. */
  liquido: number | null;
  /** Decisão 152: a NF já registrada por outra PP trava o ISS (o motivo). */
  issTravadoPor?: string | null;
  /** Decisão 286: o avulso lançado pela linha do banco confere o líquido com o banco. */
  bancoPagou?: number | null;
  /** Decisão 311: na folha, o líquido é ao colaborador. */
  quemRecebe?: "fornecedor" | "colaborador";
}) {
  const bate = bancoPagou != null && liquido != null && Math.abs(liquido - bancoPagou) <= 0.004;
  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <div className="grid grid-cols-[minmax(0,1fr)_88px_128px] gap-2 border-b border-border bg-muted/40 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
        <span>Imposto</span>
        <span className="text-right">Alíquota</span>
        <span className="text-right">Valor</span>
      </div>
      <div className="space-y-1 px-2.5 py-2">
        {IMPOSTOS_RETIDOS.map(({ imposto, dica }) => {
          const travadoPor =
            (imposto === "ISS" ? issTravadoPor : null) ??
            // Decisão 361: na folha, o colaborador do Simples segue só com o ISS
            // (a regra do banco); o INSS do Simples é do fornecedor do Anexo IV.
            (imposto === "INSS" && quemRecebe === "colaborador" && regime === "simples"
              ? "Colaborador do Simples: só o ISS é retido na fonte."
              : travaDoRegime(regime, imposto));
          return (
            <div key={imposto} className="grid grid-cols-[minmax(0,1fr)_88px_128px] items-center gap-2">
              <span
                className={cn(
                  "flex items-center gap-1 text-[12.5px] font-semibold",
                  travadoPor && imposto !== "ISS" && "text-muted-foreground",
                )}
                title={dica}
              >
                {imposto}
                {travadoPor && <Lock className="h-3 w-3 text-muted-foreground" aria-label={travadoPor} />}
              </span>
              <PercentualCompacto
                valor={aliquotas[imposto] ?? null}
                onChange={(x) => onAliquota(imposto, x)}
                rotulo={`Alíquota de ${imposto}`}
                travadoPor={travadoPor}
              />
              <MoneyInput
                value={valores[imposto] ?? 0}
                onValueChange={(x) => onValor(imposto, Math.round(x * 100) / 100)}
                aria-label={`Valor retido de ${imposto}`}
                disabled={travadoPor !== null}
                title={travadoPor ?? undefined}
                className="h-8 px-2 text-right text-xs"
              />
            </div>
          );
        })}
      </div>
      <div className="space-y-0.5 border-t border-border bg-muted/30 px-2.5 py-2 text-[12px] tabular-nums">
        <div className="flex justify-between">
          <span className="text-muted-foreground">
            Retido{retido > 0 && base > 0 ? ` (${percentual((retido / base) * 100)})` : ""}
          </span>
          <span className="font-mono font-semibold text-california-red">− {formatCurrency(retido, "BRL")}</span>
        </div>
        <div className="flex justify-between">
          <span className="font-semibold">Líquido ao {quemRecebe}</span>
          <span className="font-mono font-bold">{liquido == null ? "—" : formatCurrency(liquido, "BRL")}</span>
        </div>
        {bancoPagou != null && liquido != null && (
          <div className={cn("flex justify-between border-t border-border pt-1", bate ? "text-emerald-800" : "text-amber-800")}>
            <span>Banco pagou</span>
            <span className="font-mono">
              {formatCurrency(bancoPagou, "BRL")}{" "}
              {bate ? "✓" : `· ${liquido > bancoPagou ? "sobra" : "falta"} ${formatCurrency(Math.abs(liquido - bancoPagou), "BRL")}`}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
