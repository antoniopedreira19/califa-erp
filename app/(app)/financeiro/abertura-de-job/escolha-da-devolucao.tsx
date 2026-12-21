"use client";

/**
 * A escolha do pop-up "Devolver errata" (decisão 338): os números da
 * errata continuam valendo (a 333) ou voltam ao que eram, com a prévia do
 * que volta no job e os avisos das PPs.
 */
import { AlertTriangle, Check } from "lucide-react";
import { cn, formatCurrency } from "@/lib/utils";
import type { PreviaDaDevolucao } from "./devolucao-actions";

export type ModoDaDevolucao = "valendo" | "desfaz";

function comSinal(v: number): string {
  const s = formatCurrency(Math.abs(v));
  if (Math.round(v * 100) === 0) return s;
  return `${v > 0 ? "+" : "−"}${s}`;
}

function Opcao({
  ativo,
  titulo,
  texto,
  desligada,
  onClick,
}: {
  ativo: boolean;
  titulo: string;
  texto: string;
  desligada?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={ativo}
      disabled={desligada}
      onClick={onClick}
      className={cn(
        "flex w-full items-start gap-2.5 rounded-xl border px-3.5 py-3 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-california-red/20 disabled:cursor-not-allowed disabled:opacity-55",
        ativo ? "border-california-red bg-california-red/5" : "border-border bg-white hover:border-california-red/40",
      )}
    >
      <span
        className={cn(
          "mt-0.5 flex h-4 w-4 flex-none items-center justify-center rounded-full border",
          ativo ? "border-california-red bg-california-red text-white" : "border-[#c9c9c9] bg-white",
        )}
      >
        {ativo && <Check className="h-3 w-3" />}
      </span>
      <span className="min-w-0 space-y-0.5">
        <span className="block text-[13px] font-semibold text-foreground">{titulo}</span>
        <span className="block text-[12px] leading-relaxed text-muted-foreground">{texto}</span>
      </span>
    </button>
  );
}

export function EscolhaDaDevolucao({
  modo,
  onModo,
  previa,
  carregando,
}: {
  modo: ModoDaDevolucao;
  onModo: (m: ModoDaDevolucao) => void;
  previa: PreviaDaDevolucao | null;
  carregando: boolean;
}) {
  const p = previa;
  const naoDa = p !== null && !p.podeDesfazer;
  return (
    <div className="space-y-2">
      <p className="text-[12.5px] font-semibold">Os números da errata</p>
      <div role="radiogroup" className="space-y-2">
        <Opcao
          ativo={modo === "valendo"}
          onClick={() => onModo("valendo")}
          titulo="Continuam valendo"
          texto="O job vai para Erratas devolvidas. A Produção corrige com uma errata nova."
        />
        <Opcao
          ativo={modo === "desfaz"}
          desligada={carregando || naoDa}
          onClick={() => onModo("desfaz")}
          titulo="Voltam ao que eram"
          texto={
            naoDa
              ? (p?.motivo ?? "")
              : "A errata é desfeita e o job vai para Erratas devolvidas até a correção. Ela volta pronta na Planilha Interna, para a Produção corrigir e reenviar."
          }
        />
      </div>

      {modo === "desfaz" && p && p.podeDesfazer && (
        <div className="rounded-xl border border-border">
          <p className="border-b border-border px-3.5 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            O job volta a
          </p>
          <div className="px-3.5 py-1.5">
            {(
              [
                ["Faturamento previsto", p.fatAgora, p.fatDepois],
                ["Valor do job · orçado", p.valorAgora, p.valorDepois],
              ] as const
            ).map(([rotulo, agora, depois]) => (
              <div key={rotulo} className="flex items-center justify-between gap-4 py-1.5">
                <span className="whitespace-nowrap text-[12.5px] text-muted-foreground">{rotulo}</span>
                <span className="flex items-baseline gap-2 whitespace-nowrap">
                  <span className="font-mono text-[11.5px] text-muted-foreground line-through">{formatCurrency(agora)}</span>
                  <span className="font-mono text-[13px] font-bold">{formatCurrency(depois)}</span>
                  <span className="font-mono text-[11.5px] font-bold text-muted-foreground">{comSinal(depois - agora)}</span>
                </span>
              </div>
            ))}
          </div>
          {p.linhas.length > 0 && (
            <ul className="divide-y divide-border border-t border-border">
              {p.linhas.map((l, k) => (
                <li key={k} className="flex items-center justify-between gap-3 px-3.5 py-2">
                  <span className="min-w-0 truncate text-[12.5px]">
                    <span className="text-muted-foreground">{l.grupo} · </span>
                    {l.item}
                  </span>
                  <span className="whitespace-nowrap font-mono text-[11.5px]">
                    {l.acao === "nova_vermelha" ? (
                      <span className="font-sans font-semibold text-california-red">vira linha vermelha</span>
                    ) : l.acao === "nova_sai" ? (
                      <span className="font-sans text-muted-foreground">linha nova sai da planilha</span>
                    ) : l.acao === "cancelada" ? (
                      <span className="font-sans text-muted-foreground">volta para a planilha</span>
                    ) : (
                      <>
                        <span className="text-muted-foreground line-through">{formatCurrency(l.de)}</span>
                        <span className="text-muted-foreground"> → </span>
                        <span className="font-bold">{formatCurrency(l.para)}</span>
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {(p.organizacao || p.parametros || p.meses > 0) && (
            <p className="border-t border-border px-3.5 py-2 text-[12px] text-muted-foreground">
              {[
                p.organizacao && "A organização da planilha volta como era (a ordem das linhas fica como está).",
                p.parametros && "Os parâmetros do job voltam aos de antes.",
                p.meses > 0 && (p.meses === 1 ? "O mês incluído pela errata sai do job." : `Os ${p.meses} meses incluídos pela errata saem do job.`),
              ]
                .filter(Boolean)
                .join(" ")}
            </p>
          )}
        </div>
      )}

      {modo === "desfaz" &&
        p?.podeDesfazer &&
        p.conflitos.map((c) => (
          <div key={c.linhaId} className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <p className="text-[12px] leading-relaxed text-amber-900">
              {c.linhaNova ? (
                <>
                  <strong>{c.item}</strong> tem PP de {formatCurrency(c.realizado)}. A linha fica na planilha como linha
                  vermelha, só com o realizado.
                </>
              ) : (
                <>
                  <strong>{c.item}</strong> tem PP de {formatCurrency(c.realizado)}. O orçado volta a{" "}
                  {formatCurrency(c.orcadoDepois)} e a linha fica {formatCurrency(c.realizado - c.orcadoDepois)} acima do
                  orçado.
                </>
              )}
            </p>
          </div>
        ))}

      {modo === "desfaz" && p?.podeDesfazer && p.nomesMantidos.length > 0 && (
        <p className="text-[12px] leading-relaxed text-muted-foreground">
          {p.nomesMantidos.length === 1 ? "O item" : "Os itens"} {p.nomesMantidos.join(", ")}{" "}
          {p.nomesMantidos.length === 1 ? "fica" : "ficam"} com o nome novo: já {p.nomesMantidos.length === 1 ? "tem" : "têm"} PP no financeiro.
        </p>
      )}
    </div>
  );
}
