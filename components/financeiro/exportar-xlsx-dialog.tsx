"use client";

/**
 * "Exportar XLSX" das listas de títulos do financeiro: o botão e a
 * confirmação. Nasceu em Contas a Pagar (decisão 298) e serve também a
 * Contas a Receber. O modal diz quantos títulos vão e com que filtros; com
 * títulos marcados, pergunta se vão todos os filtrados (padrão) ou só os
 * marcados.
 */

import * as React from "react";
import { FileSpreadsheet, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { FiltroDaExportacao } from "@/lib/financeiro/exportar-xlsx";

export type Abrangencia = "filtrados" | "marcados";

export function ExportarXlsxDialog({
  relatorio,
  conteudo,
  totalFiltrados,
  totalMarcados,
  filtros,
  onExportar,
  textoDosMarcados = "Os títulos marcados na lista, inclusive os escondidos pelos filtros.",
}: {
  /** "Contas a Pagar", "Contas a Receber": vai na pergunta do modal. */
  relatorio: string;
  /** O que cada título leva, numa frase, embaixo da contagem. */
  conteudo: string;
  /** Quantos títulos a tela mostra agora (todos os filtros). */
  totalFiltrados: number;
  /** Quantos títulos estão marcados na seleção da baixa em lote. */
  totalMarcados: number;
  /** Os filtros em vigor, já em texto, na ordem da tela. */
  filtros: FiltroDaExportacao[];
  /** Gera e baixa o arquivo. Rejeita com a mensagem do erro. */
  onExportar: (abrangencia: Abrangencia) => Promise<void>;
  /** Contas a Pagar: os marcados escondidos pelo filtro continuam marcados.
   *  Contas a Receber: quem sai da lista sai da seleção. */
  textoDosMarcados?: string;
}) {
  const [aberto, setAberto] = React.useState(false);
  const [abrangencia, setAbrangencia] = React.useState<Abrangencia>("filtrados");
  const [gerando, setGerando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);

  const quantos = abrangencia === "marcados" ? totalMarcados : totalFiltrados;

  function abrir(v: boolean) {
    if (gerando) return; // não fecha no meio da geração
    setAberto(v);
    if (v) {
      setAbrangencia("filtrados");
      setErro(null);
    }
  }

  async function confirmar() {
    setGerando(true);
    setErro(null);
    try {
      await onExportar(abrangencia);
      setAberto(false);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível gerar a planilha.");
    } finally {
      setGerando(false);
    }
  }

  return (
    <>
      {/* Secundário e discreto (aprovado no protótipo, 07/12/2026): o
          vermelho fica com a ação principal da barra. */}
      <button
        type="button"
        onClick={() => abrir(true)}
        className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-border bg-white px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-foreground/30 hover:bg-muted/50"
      >
        <FileSpreadsheet className="h-4 w-4" />
        Exportar XLSX
      </button>

      <Dialog open={aberto} onOpenChange={abrir}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-california-red" />
              Exportar XLSX
            </DialogTitle>
            <DialogDescription>
              Deseja exportar o relatório de {relatorio} em XLSX?
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {totalMarcados > 0 && (
              <div role="radiogroup" aria-label="O que exportar" className="grid grid-cols-2 gap-2">
                <OpcaoDeAbrangencia
                  ativo={abrangencia === "filtrados"}
                  onClick={() => setAbrangencia("filtrados")}
                  titulo="Todos os filtrados"
                  quantos={totalFiltrados}
                  disabled={gerando}
                />
                <OpcaoDeAbrangencia
                  ativo={abrangencia === "marcados"}
                  onClick={() => setAbrangencia("marcados")}
                  titulo="Só os marcados"
                  quantos={totalMarcados}
                  disabled={gerando}
                />
              </div>
            )}

            <div className="rounded-xl border border-border bg-muted/30 px-4 py-3">
              <p className="text-sm text-foreground">
                <strong className="text-base font-bold tabular-nums">{quantos.toLocaleString("pt-BR")}</strong>{" "}
                {quantos === 1 ? "título será exportado" : "títulos serão exportados"}
              </p>
              {abrangencia === "filtrados" ? (
                <dl className="mt-2.5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[12.5px]">
                  {filtros.map((f) => (
                    <React.Fragment key={f.rotulo}>
                      <dt className="text-muted-foreground">{f.rotulo}</dt>
                      <dd className="min-w-0 break-words font-medium text-foreground">{f.valor}</dd>
                    </React.Fragment>
                  ))}
                </dl>
              ) : (
                <p className="mt-1.5 text-[12.5px] text-muted-foreground">
                  {textoDosMarcados}
                </p>
              )}
            </div>

            <p className="text-[12px] text-muted-foreground">
              {conteudo}
            </p>

            {erro && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] text-red-700">
                {erro}
              </p>
            )}
          </div>

          <DialogFooter>
            <button
              type="button"
              onClick={() => abrir(false)}
              disabled={gerando}
              className="rounded-lg border border-border bg-white px-4 py-2 text-sm font-semibold text-foreground hover:bg-muted/50 disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={confirmar}
              disabled={gerando || quantos === 0}
              title={quantos === 0 ? "Nenhum título nos filtros de agora." : undefined}
              className="inline-flex items-center gap-2 rounded-lg bg-california-red px-4 py-2 text-sm font-semibold text-white hover:bg-california-red-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {gerando ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Gerando planilha…
                </>
              ) : (
                "Confirmar exportação"
              )}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function OpcaoDeAbrangencia({
  ativo,
  onClick,
  titulo,
  quantos,
  disabled,
}: {
  ativo: boolean;
  onClick: () => void;
  titulo: string;
  quantos: number;
  disabled: boolean;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={ativo}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors",
        ativo ? "border-california-red bg-california-red/5" : "border-border bg-white hover:bg-muted/40",
      )}
    >
      <span
        className={cn(
          "flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
          ativo ? "border-california-red" : "border-muted-foreground/40",
        )}
      >
        {ativo && <span className="h-2 w-2 rounded-full bg-california-red" />}
      </span>
      <span>
        <span className="block text-sm font-semibold text-foreground">{titulo}</span>
        <span className="block text-[12px] text-muted-foreground tabular-nums">
          {quantos.toLocaleString("pt-BR")} {quantos === 1 ? "título" : "títulos"}
        </span>
      </span>
    </button>
  );
}
