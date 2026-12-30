"use client";

/**
 * Carteira Flash (decisão 344): as cargas (cada PIX para o Flash), quanto foi
 * pago em títulos e quanto sobrou. Abrir uma carga mostra quem recebeu cada
 * parte. As cargas são lidas ao abrir, não a cada visita da página.
 */
import * as React from "react";
import { useSearchParams } from "next/navigation";
import { ChevronDown, ChevronRight, Loader2, Plus, Wallet } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import { cn } from "@/lib/utils";
import { r2, type CarteiraFlash } from "@/lib/financeiro/carteira-flash";
import { lerCarteiraFlash } from "./actions-carga-flash";
import { br, moeda } from "./carga-flash-dialog";

export function BotaoCarteiraFlash({ onNovaCarga }: { onNovaCarga: () => void }) {
  // `?carteira=flash`: o "Ver repasses" da entrada da Conciliação (decisão 370).
  const pedida = useSearchParams().get("carteira") === "flash";
  const [aberto, setAberto] = React.useState(pedida);
  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        title="Cargas do Flash e a sobra de cada uma"
        className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-border bg-white px-3 text-sm font-medium hover:bg-accent"
      >
        <Wallet className="h-4 w-4 text-california-red" />
        Carteira Flash
      </button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="flex max-h-[90vh] max-w-[960px] flex-col gap-0 overflow-hidden p-0">
          {aberto && (
            <Conteudo
              onNovaCarga={() => {
                setAberto(false);
                onNovaCarga();
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Conteudo({ onNovaCarga }: { onNovaCarga: () => void }) {
  const [carteira, setCarteira] = React.useState<CarteiraFlash | null | undefined>(undefined);
  const [erro, setErro] = React.useState<string | null>(null);
  const [aberta, setAberta] = React.useState<string | null>(null);
  React.useEffect(() => {
    let vivo = true;
    lerCarteiraFlash()
      .then((r) => {
        if (!vivo) return;
        if (r.ok) setCarteira(r.carteira);
        else setErro(r.message);
      })
      .catch(() => vivo && setErro("Não foi possível ler a Carteira Flash. Feche e abra de novo."));
    return () => {
      vivo = false;
    };
  }, []);

  const sobra = carteira ? r2(carteira.cargas.reduce((s, c) => s + c.sobra, 0)) : 0;
  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pb-6 pt-6">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 pr-8">
          <Wallet className="h-5 w-5 text-california-red" />
          Carteira Flash
        </DialogTitle>
        <DialogDescription>
          {erro ??
            (carteira === null
              ? "Nenhuma conta está marcada como Carteira Flash. Marque a conta do Flash em Cadastros › Contas bancárias."
              : carteira
                ? <>Sobra <strong className="font-mono font-semibold text-foreground">{moeda(sobra)}</strong>. Os pagamentos daqui não entram na conciliação do banco: só o PIX da carga.</>
                : "Lendo as cargas…")}
        </DialogDescription>
      </DialogHeader>
      {carteira === undefined && !erro && (
        <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Lendo as cargas…
        </div>
      )}
      {carteira && (
        <>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onNovaCarga}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-california-red px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-california-red/90"
            >
              <Plus className="h-4 w-4" />
              Nova carga
            </button>
          </div>
          <div className="relative overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[880px] table-fixed text-[13px]">
              <colgroup>
                <col className="w-[36px]" />
                <col className="w-[104px]" />
                <col className="w-[96px]" />
                <col />
                <col className="w-[124px]" />
                <col className="w-[124px]" />
                <col className="w-[124px]" />
                <col className="w-[132px]" />
              </colgroup>
              <thead className="bg-muted text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th />
                  <th className="px-3 py-2 font-semibold">Carga</th>
                  <th className="px-3 py-2 font-semibold">PIX em</th>
                  <th className="px-3 py-2 font-semibold">Conta de origem</th>
                  <th className="px-3 py-2 text-right font-semibold">Carregado</th>
                  <th className="px-3 py-2 text-right font-semibold">Pago</th>
                  <th className="px-3 py-2 text-right font-semibold">Sobra</th>
                  <th className="px-3 py-2 font-semibold">Extrato</th>
                </tr>
              </thead>
              <tbody>
                {carteira.cargas.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-3 py-8 text-center text-muted-foreground">
                      Nenhuma carga ainda.
                    </td>
                  </tr>
                )}
                {carteira.cargas.map((c) => {
                  const abre = aberta === c.id;
                  return (
                    <React.Fragment key={c.id}>
                      <tr className={cn("cursor-pointer border-t border-border align-top hover:bg-accent/50", abre && "bg-accent/40")} onClick={() => setAberta(abre ? null : c.id)}>
                        <td className="py-2 pl-3 text-muted-foreground">{abre ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</td>
                        <td className="px-3 py-2 font-semibold">{c.codigo}</td>
                        <td className="whitespace-nowrap px-3 py-2 tabular-nums">{br(c.data)}</td>
                        <td className="px-3 py-2">
                          <TruncateTooltip text={c.contaOrigemNome} />
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{moeda(c.valor)}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{moeda(c.alocado)}</td>
                        <td className={cn("whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums", c.sobra === 0 && "text-muted-foreground")}>{moeda(c.sobra)}</td>
                        <td className="px-3 py-2">
                          <span className={cn("inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold", c.conciliada ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800")}>
                            {c.conciliada ? "Conciliado" : "Aguardando"}
                          </span>
                        </td>
                      </tr>
                      {abre && (
                        <tr className="border-t border-border bg-muted/30">
                          <td />
                          <td colSpan={7} className="px-3 pb-3 pt-2">
                            <table className="w-full table-fixed text-[12.5px]">
                              <colgroup>
                                <col />
                                <col className="w-[260px]" />
                                <col className="w-[200px]" />
                                <col className="w-[124px]" />
                              </colgroup>
                              <thead className="text-left text-[10.5px] uppercase tracking-wider text-muted-foreground">
                                <tr>
                                  <th className="py-1 pr-3 font-semibold">Título</th>
                                  <th className="py-1 pr-3 font-semibold">Quem recebe</th>
                                  <th className="py-1 pr-3 font-semibold">Job</th>
                                  <th className="py-1 text-right font-semibold">Valor</th>
                                </tr>
                              </thead>
                              <tbody>
                                {c.alocacoes.map((a) => (
                                  <tr key={a.lancamentoId} className="border-t border-border/60 align-top">
                                    <td className="py-1.5 pr-3">
                                      <TruncateTooltip linhas={2} text={`${a.titulo} · ${a.descricao}`} />
                                    </td>
                                    <td className="py-1.5 pr-3">
                                      <TruncateTooltip linhas={2} text={a.quem} />
                                    </td>
                                    <td className="py-1.5 pr-3">{a.job ? <TruncateTooltip linhas={2} text={a.job} /> : <span className="text-muted-foreground">Administrativo</span>}</td>
                                    <td className="whitespace-nowrap py-1.5 text-right tabular-nums">{moeda(a.valor)}</td>
                                  </tr>
                                ))}
                                {c.sobra > 0 && (
                                  <tr className="border-t border-border/60 text-muted-foreground">
                                    <td className="py-1.5 pr-3 italic" colSpan={3}>
                                      Sobra na carga
                                    </td>
                                    <td className="whitespace-nowrap py-1.5 text-right font-semibold tabular-nums">{moeda(c.sobra)}</td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
