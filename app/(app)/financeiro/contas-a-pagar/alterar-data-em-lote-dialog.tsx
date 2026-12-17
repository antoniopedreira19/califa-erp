"use client";

/**
 * Alterar a data prevista de vários títulos de uma vez (decisão 329): uma
 * data só para todos. O vencimento e a 1ª data de pagamento não mudam, como
 * no lápis. A lista mostra todos os marcados, também os que um filtro ou
 * outra página esconde.
 */
import * as React from "react";
import { format } from "date-fns";
import { AlertTriangle, CalendarClock, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DatePicker } from "@/components/ui/date-picker";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import { cn } from "@/lib/utils";
import { origemNoLote } from "../conciliacao/alvos-da-baixa";
import type { TituloRow } from "./titulos-pagar-list";
import { repactuarDatasEmLote } from "./actions-data-em-lote";

/** Quantos títulos vão por chamada: o lote grande não estoura o tempo do
 *  servidor, e a tela mostra o andamento. */
const TITULOS_POR_ENVIO = 10;

const moeda = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const br = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
const titulos = (n: number) => `${n} ${n === 1 ? "título" : "títulos"}`;

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  linhas: TituloRow[];
  /** Os títulos que mudaram de data. `fechar`: foram todos. */
  onConcluido: (alteradas: TituloRow[], data: string, fechar: boolean) => void;
}

export function AlterarDataEmLoteDialog({ open, onOpenChange, linhas, onConcluido }: Props) {
  const [ocupado, setOcupado] = React.useState(false);
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!ocupado) onOpenChange(v); }}>
      <DialogContent className="flex max-w-[820px] flex-col gap-0 overflow-hidden p-0">
        <Conteudo linhas={linhas} ocupado={ocupado} setOcupado={setOcupado} onConcluido={onConcluido} onCancelar={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function Conteudo({ linhas: iniciais, ocupado, setOcupado, onConcluido, onCancelar }: {
  linhas: TituloRow[];
  ocupado: boolean;
  setOcupado: (v: boolean) => void;
  onConcluido: Props["onConcluido"];
  onCancelar: () => void;
}) {
  // O que falta mudar: a lista não se mexe com a releitura da página, e o
  // que já mudou sai dela.
  const [linhas, setLinhas] = React.useState(iniciais);
  const [parteMudou, setParteMudou] = React.useState(false);
  const [data, setData] = React.useState("");
  const [falhas, setFalhas] = React.useState<Record<string, string>>({});
  const [andamento, setAndamento] = React.useState(0);
  const [erro, setErro] = React.useState<string | null>(null);

  const total = linhas.reduce((s, r) => s + r.valor - r.baixado, 0);
  const depoisDoVencimento = (r: TituloRow) => Boolean(data && r.venc_original && data > r.venc_original.slice(0, 10));
  const atrasados = linhas.filter(depoisDoVencimento).length;

  async function confirmar() {
    if (!data) return setErro("Escolha a nova data prevista.");
    setErro(null);
    setFalhas({});
    setOcupado(true);
    setAndamento(0);
    const envio = linhas.flatMap((r) => (origemNoLote(r.origem) ? [{ origem: r.origem, id: r.id }] : []));
    const feitas = new Set<string>();
    const naoForam: Record<string, string> = {};
    let aviso: string | null = null;
    try {
      for (let i = 0; i < envio.length; i += TITULOS_POR_ENVIO) {
        const res = await repactuarDatasEmLote({ data_pagamento: data, titulos: envio.slice(i, i + TITULOS_POR_ENVIO) });
        if (!res.ok) {
          aviso = res.message;
          break;
        }
        res.feitas.forEach((id) => feitas.add(id));
        for (const f of res.falhas) naoForam[f.id] = f.message;
        setAndamento(Math.min(envio.length, i + TITULOS_POR_ENVIO));
      }
    } catch (e) {
      console.error("[data_em_lote]", e);
      aviso = "A conexão caiu no meio. Feche e confira na lista o que já mudou.";
    }
    setOcupado(false);
    const alteradas = linhas.filter((r) => feitas.has(r.id));
    const restantes = linhas.filter((r) => !feitas.has(r.id));
    if (restantes.length > 0) {
      setLinhas(restantes);
      if (alteradas.length > 0) setParteMudou(true);
      setFalhas(naoForam);
      setErro(aviso ?? `${alteradas.length === 0 ? "Nenhum título mudou" : alteradas.length === 1 ? "1 título mudou" : `${alteradas.length} títulos mudaram`} de data. Veja o motivo na lista.`);
    }
    onConcluido(alteradas, data, restantes.length === 0);
  }

  return (
    <>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pb-5 pt-6">
        <DialogHeader>
          <DialogTitle className="pr-8">Alterar a data prevista de {titulos(linhas.length)}</DialogTitle>
          <DialogDescription>
            Total de <strong className="font-mono font-semibold text-foreground">{moeda(total)}</strong>. O vencimento não muda.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-1.5">
          <label htmlFor="data_em_lote" className="text-xs font-semibold">
            Nova data prevista <span className="text-california-red">*</span>
          </label>
          <div className="max-w-[260px]">
            <DatePicker
              id="data_em_lote"
              name="data_em_lote"
              disabled={ocupado}
              onDateChange={(d) => {
                setData(d ? format(d, "yyyy-MM-dd") : "");
                setErro(null);
              }}
            />
          </div>
        </div>

        {atrasados > 0 && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[13px] text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              {atrasados < linhas.length
                ? `${atrasados} de ${linhas.length} ${atrasados === 1 ? "fica" : "ficam"}`
                : atrasados === 1 ? "Fica" : "Todos ficam"}{" "}
              depois do vencimento: a baixa vai pedir multa e juros.
            </span>
          </div>
        )}

        <div className="relative max-h-[320px] overflow-auto rounded-xl border border-border">
          <table className="w-full min-w-[720px] table-fixed text-[13px]">
            <colgroup>
              <col />
              <col className="w-[124px]" />
              <col className="w-[112px]" />
              <col className="w-[124px]" />
              <col className="w-[112px]" />
            </colgroup>
            <thead className="sticky top-0 z-[1] bg-muted text-left text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-semibold">Título</th>
                <th className="px-3 py-2 text-right font-semibold">Valor</th>
                <th className="px-3 py-2 font-semibold">Vencimento</th>
                <th className="px-3 py-2 font-semibold">Prevista hoje</th>
                <th className="px-3 py-2 font-semibold">Nova</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((r) => (
                <tr key={r.id} className={cn("border-t border-border align-top", falhas[r.id] && "bg-red-50")}>
                  <td className="px-3 py-2">
                    <TruncateTooltip
                      linhas={2}
                      text={`${r.origem_label}${r.parcela_total > 1 ? ` · ${r.parcela_numero}/${r.parcela_total}` : ""} · ${r.descricao}`}
                    />
                    {r.fornecedor_nome !== "—" && (
                      <TruncateTooltip className="text-xs text-muted-foreground" text={r.fornecedor_nome} />
                    )}
                    {falhas[r.id] && <p className="mt-0.5 text-xs text-red-700">{falhas[r.id]}</p>}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums">{moeda(r.valor - r.baixado)}</td>
                  <td className="whitespace-nowrap px-3 py-2 tabular-nums">{br(r.venc_original)}</td>
                  <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted-foreground">{br(r.data_pagamento)}</td>
                  <td className={cn("whitespace-nowrap px-3 py-2 font-semibold tabular-nums", depoisDoVencimento(r) && "text-california-red")}>
                    {br(data || null)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="flex shrink-0 items-center justify-end gap-3 border-t border-border bg-card px-6 py-4">
        {erro && <p role="alert" className="mr-auto text-sm text-red-700">{erro}</p>}
        <button type="button" onClick={onCancelar} disabled={ocupado} className="rounded-xl border border-border bg-white px-4 py-2 text-sm font-medium hover:bg-accent disabled:opacity-50">
          {parteMudou ? "Fechar" : "Cancelar"}
        </button>
        <button type="button" onClick={confirmar} disabled={ocupado} className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-california-red px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-california-red/90 disabled:opacity-70">
          {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarClock className="h-4 w-4" />}
          {ocupado ? `Salvando… ${andamento} de ${linhas.length}` : `Alterar ${titulos(linhas.length)}`}
        </button>
      </div>
    </>
  );
}
