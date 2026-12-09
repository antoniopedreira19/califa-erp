"use client";

/**
 * Paginação das listas do Financeiro (09/12/2026). Nasceu em Títulos a
 * Pagar e foi levada para PPs, Notas fiscais (Tomadas e Emitidas) e
 * Títulos a Receber.
 *
 * Só corta o que a TABELA mostra. O resumo do caixa, os contadores dos
 * chips, o Exportar XLSX e o "marcar todos" da baixa em lote continuam
 * sobre a lista filtrada inteira: quem chama passa a fatia para a
 * planilha e a lista completa para todo o resto.
 *
 * O visual repete o da lista de Fornecedores (botões de 32 px, página
 * ativa em vermelho California, "…" onde pula).
 */

import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export { fatiarGrupos } from "./fatiar-grupos";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const OPCOES_POR_PAGINA = [25, 50, 75, 100] as const;
export type PorPagina = (typeof OPCOES_POR_PAGINA)[number];
export const POR_PAGINA_PADRAO: PorPagina = 50;

/**
 * A página atual, que volta para a 1 sozinha quando a `chave` muda.
 *
 * A chave resume os filtros e a quantidade por página: trocar qualquer um
 * deles leva de volta ao começo. Guardar a chave junto da página (em vez
 * de um effect que zera depois do render) evita um quadro com a página
 * velha sobre a lista nova. Se a lista encolher (baixa dada, por exemplo),
 * a página fica presa à última que existe.
 */
export function usePaginacao(total: number, porPagina: number, chave: string) {
  const [estado, setEstado] = React.useState({ chave, pagina: 1 });
  // A chave mudou: esquece a página velha já neste render. Sem isso, voltar
  // ao filtro anterior trazia de volta a página em que se estava nele.
  if (estado.chave !== chave) setEstado({ chave, pagina: 1 });
  const paginaPedida = estado.chave === chave ? estado.pagina : 1;
  const totalPaginas = Math.max(1, Math.ceil(total / porPagina));
  const pagina = Math.min(paginaPedida, totalPaginas);
  const inicio = (pagina - 1) * porPagina;
  return {
    pagina,
    totalPaginas,
    inicio,
    fim: Math.min(inicio + porPagina, total),
    irPara: (destino: number) =>
      setEstado({ chave, pagina: Math.min(Math.max(1, destino), totalPaginas) }),
  };
}

/** Os números mostrados: até 7 páginas, todas; acima disso, a 1ª, a última
 *  e uma janela em volta da atual, com "…" onde pula. */
function paginasVisiveis(atual: number, total: number): Array<number | "..."> {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const resultado: Array<number | "..."> = [1];
  const inicio = Math.max(2, atual - 1);
  const fim = Math.min(total - 1, atual + 1);
  if (inicio > 2) resultado.push("...");
  for (let i = inicio; i <= fim; i++) resultado.push(i);
  if (fim < total - 1) resultado.push("...");
  resultado.push(total);
  return resultado;
}

export function PaginacaoDaLista({
  total,
  pagina,
  totalPaginas,
  inicio,
  fim,
  porPagina,
  onPorPagina,
  onIrPara,
  singular,
  plural,
}: {
  total: number;
  pagina: number;
  totalPaginas: number;
  inicio: number;
  fim: number;
  porPagina: PorPagina;
  onPorPagina: (n: PorPagina) => void;
  onIrPara: (p: number) => void;
  singular: string;
  plural: string;
}) {
  if (total === 0) return null;
  const paginas = paginasVisiveis(pagina, totalPaginas);
  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <div className="flex flex-wrap items-center gap-4">
        <p className="text-[12.5px] text-muted-foreground">
          Mostrando{" "}
          <span className="font-semibold text-foreground">
            {(inicio + 1).toLocaleString("pt-BR")}–{fim.toLocaleString("pt-BR")}
          </span>{" "}
          de{" "}
          <span className="font-semibold text-foreground">{total.toLocaleString("pt-BR")}</span>{" "}
          {total === 1 ? singular : plural}
        </p>
        <div className="flex items-center gap-2">
          <span className="text-[12.5px] text-muted-foreground">Por página</span>
          <Select
            value={String(porPagina)}
            onValueChange={(v) => onPorPagina(Number(v) as PorPagina)}
          >
            <SelectTrigger className="h-8 w-[76px] px-2.5 text-[12.5px]" aria-label={`${plural.charAt(0).toUpperCase()}${plural.slice(1)} por página`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {OPCOES_POR_PAGINA.map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {n}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {totalPaginas > 1 && (
        <nav className="flex items-center gap-1" aria-label="Paginação">
          <BotaoPaginacao
            onClick={() => onIrPara(pagina - 1)}
            disabled={pagina === 1}
            aria-label="Página anterior"
          >
            <ChevronLeft className="h-4 w-4" />
            Anterior
          </BotaoPaginacao>
          {paginas.map((p, i) =>
            p === "..." ? (
              <span key={`gap-${i}`} className="px-2 text-[12.5px] text-muted-foreground" aria-hidden>
                …
              </span>
            ) : (
              <BotaoPaginacao
                key={p}
                onClick={() => onIrPara(p)}
                ativa={p === pagina}
                aria-label={`Página ${p}`}
                aria-current={p === pagina ? "page" : undefined}
              >
                {p}
              </BotaoPaginacao>
            ),
          )}
          <BotaoPaginacao
            onClick={() => onIrPara(pagina + 1)}
            disabled={pagina === totalPaginas}
            aria-label="Próxima página"
          >
            Próxima
            <ChevronRight className="h-4 w-4" />
          </BotaoPaginacao>
        </nav>
      )}
    </div>
  );
}

function BotaoPaginacao({
  children,
  ativa,
  disabled,
  onClick,
  ...rest
}: {
  children: React.ReactNode;
  ativa?: boolean;
  disabled?: boolean;
  onClick: () => void;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onClick" | "disabled" | "children">) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "inline-flex h-8 min-w-8 items-center justify-center gap-1 rounded-md border px-2 text-[12.5px] font-semibold transition-colors",
        ativa
          ? "border-california-red bg-california-red text-white"
          : "border-border bg-white text-foreground hover:border-california-red/30 hover:bg-california-red/[0.06]",
        disabled && "cursor-not-allowed opacity-40 hover:border-border hover:bg-white",
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
