"use client";

/**
 * Reverter a aprovação de várias PPs de uma vez (decisão 313): todas voltam para "Em
 * avaliação", com um motivo só. Rejeitar continua uma a uma. A PP com baixa
 * não entra (decisão 253, D1), nem a que está numa remessa: essa pede a
 * confirmação na tela dela (decisão 314).
 */
import * as React from "react";
import { Loader2, Undo2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import { cn } from "@/lib/utils";
import { nomesDosArquivos, type RemessasPorPP } from "@/lib/financeiro/remessa-da-pp";
import { PPS_POR_ENVIO, temBaixa } from "@/lib/financeiro/aprovacao-em-lote";
import { quemRecebeAPP } from "./aprovar-em-lote-dialog";
import type { PPRow } from "./pedidos-compra-list";
import { reverterPPsEmLote } from "./actions-pps-em-lote";
import { lerRemessasDasPPs } from "./actions-reverter";

const moeda = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const br = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
const pps = (n: number) => `${n} ${n === 1 ? "PP" : "PPs"}`;

export function ReverterEmLoteDialog({ open, onOpenChange, linhas, onConcluido }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  linhas: PPRow[];
  onConcluido: (revertidas: string[], fechar: boolean) => void;
}) {
  const [ocupado, setOcupado] = React.useState(false);
  const [abertura, setAbertura] = React.useState(0);
  const [antes, setAntes] = React.useState(open);
  if (antes !== open) {
    setAntes(open);
    if (open) setAbertura((n) => n + 1);
  }
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!ocupado) onOpenChange(v); }}>
      <DialogContent className="flex max-w-[760px] flex-col gap-0 overflow-hidden p-0">
        <Conteudo key={abertura} linhas={linhas} ocupado={ocupado} setOcupado={setOcupado} onConcluido={onConcluido} onCancelar={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function Conteudo({ linhas: iniciais, ocupado, setOcupado, onConcluido, onCancelar }: {
  linhas: PPRow[]; ocupado: boolean; setOcupado: (v: boolean) => void;
  onConcluido: (revertidas: string[], fechar: boolean) => void; onCancelar: () => void;
}) {
  const [linhas] = React.useState(iniciais);
  const [motivo, setMotivo] = React.useState("");
  const [feitas, setFeitas] = React.useState<Set<string>>(new Set());
  const [falhas, setFalhas] = React.useState<Record<string, string>>({});
  const [andamento, setAndamento] = React.useState(0);
  const [erro, setErro] = React.useState<string | null>(null);

  /** Por PP, as remessas em que ela está; null = ainda conferindo. */
  const [remessas, setRemessas] = React.useState<RemessasPorPP | null>(null);
  React.useEffect(() => {
    let vivo = true;
    lerRemessasDasPPs({ pp_ids: linhas.map((p) => p.id) })
      .then((res) => {
        if (!vivo) return;
        if (res.ok) setRemessas(res.porPP);
        else setErro(res.message);
      })
      .catch(() => {
        if (vivo) setErro("Não foi possível conferir as remessas. Feche e tente de novo.");
      });
    return () => {
      vivo = false;
    };
  }, [linhas]);

  const motivoDeFora = (p: PPRow): string | null => {
    if (temBaixa(p)) return "Já tem baixa: cancele a baixa antes.";
    const r = remessas?.[p.id];
    return r ? `Está na remessa ${nomesDosArquivos(r)}: reverta pela PP, confirmando que o arquivo não vai ao banco.` : null;
  };
  const fora = linhas.filter((p) => motivoDeFora(p) !== null);
  const pendentes = linhas.filter((p) => motivoDeFora(p) === null && !feitas.has(p.id));
  const total = pendentes.reduce((s, p) => s + p.valor, 0);
  const tentouAntes = !ocupado && (feitas.size > 0 || Object.keys(falhas).length > 0);

  async function confirmar() {
    if (motivo.trim().length < 10) return setErro("Escreva o motivo (mínimo 10 caracteres).");
    setErro(null);
    setFalhas({});
    setOcupado(true);
    setAndamento(0);
    const ids = pendentes.map((p) => p.id);
    const revertidas: string[] = [];
    const naoForam: Record<string, string> = {};
    try {
      for (let i = 0; i < ids.length; i += PPS_POR_ENVIO) {
        const res = await reverterPPsEmLote({ pp_ids: ids.slice(i, i + PPS_POR_ENVIO), motivo: motivo.trim() });
        if (!res.ok) {
          setErro(res.message);
          break;
        }
        revertidas.push(...res.feitas);
        for (const f of res.falhas) naoForam[f.pp_id] = f.message;
        setAndamento(Math.min(ids.length, i + PPS_POR_ENVIO));
      }
    } catch (e) {
      console.error("[reverter_em_lote]", e);
      setErro("A conexão caiu no meio. Feche e confira na lista o que já foi revertido.");
    }
    setOcupado(false);
    setFeitas((s) => new Set([...s, ...revertidas]));
    setFalhas(naoForam);
    if (Object.keys(naoForam).length > 0) {
      setErro(`${revertidas.length === 0 ? "Nenhuma PP revertida" : revertidas.length === 1 ? "1 PP revertida" : `${revertidas.length} PPs revertidas`}. Veja o motivo na lista.`);
    }
    onConcluido(revertidas, revertidas.length === ids.length);
  }

  return (
    <>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pb-5 pt-6">
        <DialogHeader>
          <DialogTitle className="pr-8">
            {pendentes.length === 0 ? "Nenhuma destas PPs pode ser revertida"
              : tentouAntes ? `${pps(pendentes.length)} ${pendentes.length === 1 ? "não foi revertida" : "não foram revertidas"}`
              : `Reverter a aprovação de ${pps(pendentes.length)}?`}
          </DialogTitle>
          <DialogDescription>
            {pendentes.length === 0 ? "Veja o motivo de cada uma."
              : <>Total de <strong className="font-mono font-semibold text-foreground">{moeda(total)}</strong>. {pendentes.length === 1 ? "Ela sai" : "Elas saem"} de Títulos a Pagar e {pendentes.length === 1 ? "volta" : "voltam"} para “Em avaliação”.</>}
          </DialogDescription>
        </DialogHeader>

        {pendentes.length > 0 && (
          <>
            <div className="relative max-h-[264px] overflow-y-auto rounded-xl border border-border">
              <table className="w-full table-fixed text-[13px]">
                <colgroup><col className="w-[104px]" /><col /><col className="w-[130px]" /><col className="w-[124px]" /></colgroup>
                <thead className="sticky top-0 z-[1] bg-muted text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-semibold">PP</th>
                    <th className="px-3 py-2 font-semibold">Fornecedor</th>
                    <th className="px-3 py-2 text-right font-semibold">Valor</th>
                    <th className="px-3 py-2 font-semibold">Pagaria em</th>
                  </tr>
                </thead>
                <tbody>
                  {pendentes.map((p) => (
                    <tr key={p.id} className={cn("border-t border-border align-top", falhas[p.id] && "bg-red-50")}>
                      <td className="px-3 py-2 font-mono text-xs font-bold leading-5 text-california-red">{p.codigo}</td>
                      <td className="px-3 py-2">
                        <TruncateTooltip linhas={2} text={quemRecebeAPP(p)} />
                        {falhas[p.id] && <p className="mt-0.5 text-xs text-red-700">{falhas[p.id]}</p>}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums">{moeda(p.valor)}</td>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums">{br(p.prazo_pagamento_financeiro)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="space-y-2">
              <Label htmlFor="motivo_reversao_lote">Motivo</Label>
              <textarea id="motivo_reversao_lote" rows={2} maxLength={500} value={motivo} disabled={ocupado}
                onChange={(e) => { setMotivo(e.target.value); setErro(null); }}
                placeholder="Ex.: lote aprovado com a data errada"
                className="w-full resize-none rounded-lg border border-input bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-california-red/20" />
              <p className="text-[11.5px] text-muted-foreground">Fica no histórico de cada PP. A data e a forma de pagamento são escolhidas de novo na próxima aprovação.</p>
            </div>
          </>
        )}

        {fora.length > 0 && (
          <div className="rounded-xl border border-border bg-muted/30 p-4">
            <p className="text-sm font-medium">
              {fora.length === 1 ? "1 PP fica de fora e continua aprovada" : `${fora.length} PPs ficam de fora e continuam aprovadas`}
            </p>
            <ul className="mt-2 max-h-[132px] space-y-1.5 overflow-y-auto text-[13px]">
              {fora.map((p) => (
                <li key={p.id} className="flex gap-3">
                  <span className="w-[76px] shrink-0 font-mono text-xs font-bold leading-5 text-california-red">{p.codigo}</span>
                  <span className="text-muted-foreground">{motivoDeFora(p)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center justify-end gap-3 border-t border-border bg-card px-6 py-4">
        {erro && <p role="alert" className="mr-auto text-sm text-red-700">{erro}</p>}
        <button type="button" onClick={onCancelar} disabled={ocupado} className="rounded-xl border border-border bg-white px-4 py-2 text-sm font-medium hover:bg-accent disabled:opacity-50">
          {pendentes.length === 0 || feitas.size > 0 ? "Fechar" : "Cancelar"}
        </button>
        {pendentes.length > 0 && (
          <button type="button" onClick={confirmar} disabled={ocupado || remessas === null} className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-california-red px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-california-red/90 disabled:opacity-70">
            {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <Undo2 className="h-4 w-4" />}
            {ocupado ? `Revertendo… ${andamento} de ${pendentes.length}` : `${tentouAntes ? "Tentar de novo" : "Sim, reverter"} ${pps(pendentes.length)}`}
          </button>
        )}
      </div>
    </>
  );
}
