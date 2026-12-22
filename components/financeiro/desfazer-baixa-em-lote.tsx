"use client";

/**
 * Desfazer a baixa de vários títulos de uma vez (decisão 348): cada baixa se
 * cancela como no pop-up do olho (o lançamento sai do extrato e o título
 * volta a A pagar ou Em aberto), com um motivo só. O título pago em várias
 * baixas perde todas. A baixa conciliada também sai: a linha do banco volta a
 * pendente na Conciliação. A baixa num período fechado da conciliação fica de
 * fora. Ao abrir, o pop-up lê do banco quais baixas estão conciliadas e os
 * fechamentos das contas (como o "Reverter em lote" lê as remessas).
 */
import * as React from "react";
import { Loader2, Undo2, AlertTriangle } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import { cn } from "@/lib/utils";
import {
  cancelarBaixasEmLote,
  lerBaixasParaDesfazer,
  type BaixasParaDesfazer,
  type CancelamentoDoLote,
} from "@/app/(app)/financeiro/actions-desfazer-baixa-em-lote";

export interface BaixaNoDesfazer {
  /** Nulo na baixa antiga sem lançamento próprio: não se sabe se está conciliada. */
  lancamentoId: string | null;
  data: string | null;
  contaNome: string | null;
  contaBancariaId: string | null;
  movimentado: number;
}

export interface ItemDoDesfazer {
  chave: string;
  /** "PP-00950 · Locação de som…" */
  titulo: string;
  contraparte: string | null;
  baixas: BaixaNoDesfazer[];
  /** O que se cancela, na ordem: uma chamada por baixa. */
  cancelamentos: CancelamentoDoLote[];
}

const POR_ENVIO = 10;
const moeda = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const br = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
const r2 = (n: number) => Math.round(n * 100) / 100;

export function DesfazerBaixaEmLoteDialog(p: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  sentido: "pagar" | "receber";
  itens: ItemDoDesfazer[];
  /** As chaves desfeitas agora, quantas já foram desde a abertura e se foram todas. */
  onConcluido: (feitas: string[], total: number, fechar: boolean) => void;
}) {
  const [ocupado, setOcupado] = React.useState(false);
  const [abertura, setAbertura] = React.useState(0);
  const [antes, setAntes] = React.useState(p.open);
  if (antes !== p.open) {
    setAntes(p.open);
    if (p.open) setAbertura((n) => n + 1);
  }
  return (
    <Dialog open={p.open} onOpenChange={(v) => { if (!ocupado) p.onOpenChange(v); }}>
      <DialogContent className="flex max-w-[860px] flex-col gap-0 overflow-hidden p-0">
        <Conteudo key={abertura} {...p} ocupado={ocupado} setOcupado={setOcupado} onCancelar={() => p.onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function Conteudo({ sentido, itens: iniciais, onConcluido, onCancelar, ocupado, setOcupado }: {
  sentido: "pagar" | "receber";
  itens: ItemDoDesfazer[];
  onConcluido: (feitas: string[], total: number, fechar: boolean) => void;
  onCancelar: () => void;
  ocupado: boolean;
  setOcupado: (v: boolean) => void;
}) {
  const receber = sentido === "receber";
  const [itens] = React.useState(iniciais);
  const [motivo, setMotivo] = React.useState("");
  const [feitas, setFeitas] = React.useState<Set<string>>(new Set());
  const [falhas, setFalhas] = React.useState<Record<string, string>>({});
  const [andamento, setAndamento] = React.useState(0);
  const [erro, setErro] = React.useState<string | null>(null);

  /** O que o banco diz das baixas; null = ainda conferindo. */
  const [banco, setBanco] = React.useState<BaixasParaDesfazer | null>(null);
  React.useEffect(() => {
    let vivo = true;
    const baixas = itens.flatMap((it) => it.baixas);
    lerBaixasParaDesfazer({
      lancamento_ids: [...new Set(baixas.flatMap((b) => (b.lancamentoId ? [b.lancamentoId] : [])))],
      conta_ids: [...new Set(baixas.flatMap((b) => (b.contaBancariaId ? [b.contaBancariaId] : [])))],
    })
      .then((res) => {
        if (!vivo) return;
        if (res.ok) setBanco(res);
        else setErro(res.message);
      })
      .catch(() => {
        if (vivo) setErro("Não foi possível conferir as baixas. Feche e tente de novo.");
      });
    return () => {
      vivo = false;
    };
  }, [itens]);
  const fechadoAte = banco?.fechadoAte ?? {};
  const conciliadaSet = React.useMemo(() => new Set(banco?.conciliadas ?? []), [banco]);
  const conciliada = (b: BaixaNoDesfazer) => b.lancamentoId !== null && conciliadaSet.has(b.lancamentoId);

  const motivoDeFora = (it: ItemDoDesfazer): string | null => {
    const b = it.baixas.find((x) => x.contaBancariaId && x.data && fechadoAte[x.contaBancariaId] && x.data <= fechadoAte[x.contaBancariaId]);
    return b ? `Período fechado até ${br(fechadoAte[b.contaBancariaId!])} em ${b.contaNome}: reabra a conciliação para desfazer.` : null;
  };
  const fora = itens.filter((it) => motivoDeFora(it) !== null);
  const pendentes = itens.filter((it) => motivoDeFora(it) === null && !feitas.has(it.chave));
  const total = r2(pendentes.reduce((s, it) => s + it.baixas.reduce((x, b) => x + b.movimentado, 0), 0));
  const conciliadas = pendentes.flatMap((it) => it.baixas.filter(conciliada));
  const porConta = Object.entries(
    conciliadas.reduce<Record<string, number>>((m, b) => ({ ...m, [b.contaNome ?? "—"]: (m[b.contaNome ?? "—"] ?? 0) + 1 }), {}),
  );
  const tentouAntes = !ocupado && (feitas.size > 0 || Object.keys(falhas).length > 0);
  const titulos = (n: number) => `${n} ${n === 1 ? "título" : "títulos"}`;
  const volta = receber ? "Em aberto" : "A pagar";

  async function confirmar() {
    if (motivo.trim().length < 10) return setErro("Escreva o motivo (mínimo 10 caracteres).");
    setErro(null);
    setFalhas({});
    setOcupado(true);
    setAndamento(0);
    const lista = pendentes;
    const ok: string[] = [];
    const naoForam: Record<string, string> = {};
    try {
      for (let i = 0; i < lista.length; i += POR_ENVIO) {
        const parte = lista.slice(i, i + POR_ENVIO);
        const res = await cancelarBaixasEmLote({
          motivo: motivo.trim(),
          titulos: parte.map((it) => ({ chave: it.chave, cancelamentos: it.cancelamentos })),
        });
        if (!res.ok) {
          setErro(res.message);
          break;
        }
        ok.push(...res.feitas);
        for (const f of res.falhas) naoForam[f.chave] = f.message;
        setAndamento(Math.min(lista.length, i + POR_ENVIO));
      }
    } catch (e) {
      console.error("[desfazer_baixa_em_lote]", e);
      setErro("A conexão caiu no meio. Feche e confira na lista o que já foi desfeito.");
    }
    setOcupado(false);
    setFeitas((s) => new Set([...s, ...ok]));
    setFalhas(naoForam);
    if (Object.keys(naoForam).length > 0) {
      setErro(`${ok.length === 0 ? "Nenhuma baixa desfeita" : `${titulos(ok.length)} ${ok.length === 1 ? "desfeito" : "desfeitos"}`}. Veja o motivo na lista.`);
    }
    onConcluido(ok, feitas.size + ok.length, ok.length === lista.length);
  }

  return (
    <>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pb-5 pt-6">
        <DialogHeader>
          <DialogTitle className="pr-8">
            {pendentes.length === 0
              ? "Nenhuma destas baixas pode ser desfeita"
              : tentouAntes
                ? `${titulos(pendentes.length)} ainda com baixa`
                : `Desfazer a baixa de ${titulos(pendentes.length)}?`}
          </DialogTitle>
          <DialogDescription>
            {pendentes.length === 0 ? (
              "Veja o motivo de cada um."
            ) : (
              <>
                Os <strong className="font-mono font-semibold text-foreground">{moeda(total)}</strong> {receber ? "recebidos" : "pagos"} saem do extrato do sistema, e{" "}
                {pendentes.length === 1 ? "o título volta" : "os títulos voltam"} para “{volta}”.
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        {conciliadas.length > 0 && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[13px] text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              {conciliadas.length === 1 ? "1 baixa está conciliada" : `${conciliadas.length} baixas estão conciliadas`}: {conciliadas.length === 1 ? "a linha do banco volta" : "as linhas do banco voltam"} a pendente
              na Conciliação ({porConta.map(([c, n]) => `${c}: ${n}`).join(" · ")}).
            </span>
          </div>
        )}

        {pendentes.length > 0 && (
          <>
            <div className="relative max-h-[300px] overflow-auto rounded-xl border border-border">
              <table className="w-full min-w-[760px] table-fixed text-[13px]">
                <colgroup>
                  <col />
                  <col className="w-[118px]" />
                  <col className="w-[150px]" />
                  <col className="w-[124px]" />
                  <col className="w-[110px]" />
                </colgroup>
                <thead className="sticky top-0 z-[1] bg-muted text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Título</th>
                    <th className="px-3 py-2 font-semibold">{receber ? "Recebido em" : "Pago em"}</th>
                    <th className="px-3 py-2 font-semibold">Conta</th>
                    <th className="px-3 py-2 text-right font-semibold">Valor</th>
                    <th className="px-3 py-2 font-semibold">Banco</th>
                  </tr>
                </thead>
                <tbody>
                  {pendentes.map((it) => (
                    <tr key={it.chave} className={cn("border-t border-border align-top", falhas[it.chave] && "bg-red-50")}>
                      <td className="px-3 py-2">
                        <TruncateTooltip linhas={2} text={it.titulo} />
                        {it.contraparte && <TruncateTooltip className="text-xs text-muted-foreground" text={it.contraparte} />}
                        {falhas[it.chave] && <p className="mt-0.5 text-xs text-red-700">{falhas[it.chave]}</p>}
                      </td>
                      {/* Uma linha por baixa: o título pago em partes perde todas. */}
                      <td className="px-3 py-2 tabular-nums">{it.baixas.map((b, i) => <div key={i} className="leading-5">{br(b.data)}</div>)}</td>
                      <td className="px-3 py-2">{it.baixas.map((b, i) => <div key={i} className="truncate leading-5">{b.contaNome ?? "—"}</div>)}</td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">{it.baixas.map((b, i) => <div key={i} className="leading-5">{moeda(b.movimentado)}</div>)}</td>
                      <td className="px-3 py-2">
                        {it.baixas.map((b, i) => (
                          <div key={i} className="leading-5">
                            {conciliada(b) ? <span className="text-[11px] font-semibold text-amber-800">Conciliada</span> : <span className="text-muted-foreground">—</span>}
                          </div>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="space-y-2">
              <Label htmlFor="motivo_desfazer_lote">Motivo</Label>
              <textarea
                id="motivo_desfazer_lote"
                rows={2}
                maxLength={500}
                value={motivo}
                disabled={ocupado}
                onChange={(e) => {
                  setMotivo(e.target.value);
                  setErro(null);
                }}
                placeholder="Ex.: lote baixado com a data errada"
                className="w-full resize-none rounded-lg border border-input bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-california-red/20"
              />
              <p className="text-[11.5px] text-muted-foreground">Fica no histórico de cada título.</p>
            </div>
          </>
        )}

        {fora.length > 0 && (
          <div className="rounded-xl border border-border bg-muted/30 p-4">
            <p className="text-sm font-medium">
              {fora.length === 1 ? `1 título fica de fora e continua ${receber ? "recebido" : "pago"}` : `${fora.length} títulos ficam de fora e continuam ${receber ? "recebidos" : "pagos"}`}
            </p>
            <ul className="mt-2 max-h-[132px] space-y-1.5 overflow-y-auto text-[13px]">
              {fora.map((it) => (
                <li key={it.chave} className="flex gap-3">
                  <span className="w-[220px] shrink-0 truncate font-medium">{it.titulo}</span>
                  <span className="text-muted-foreground">{motivoDeFora(it)}</span>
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
          <button type="button" onClick={confirmar} disabled={ocupado || banco === null} className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-california-red px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-california-red/90 disabled:opacity-70">
            {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <Undo2 className="h-4 w-4" />}
            {ocupado ? `Desfazendo… ${andamento} de ${pendentes.length}` : banco === null && !erro ? "Conferindo…" : `${tentouAntes ? "Tentar de novo" : "Sim, desfazer"} ${titulos(pendentes.length)}`}
          </button>
        )}
      </div>
    </>
  );
}
