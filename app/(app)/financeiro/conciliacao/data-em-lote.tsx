"use client";

/** Alterar a data prevista dos marcados na Movimentação, a pagar e a receber
 *  juntos: uma data só para todos, como em Títulos a Pagar (decisões 329 e 372). */
import * as React from "react";
import { format } from "date-fns";
import { AlertTriangle, CalendarClock, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import { Valor } from "@/components/valores-ocultos";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { alterarDataEmLote, lerVencimentosDasLinhas } from "./actions-data-em-lote";
import { semCifrao } from "./leitura-da-comparacao";
import type { LinhaDaMovimentacao } from "./movimentacao-tipos";

/** Quantos vão por chamada: o lote grande não estoura o tempo do servidor. */
const POR_ENVIO = 10;

const lancamentos = (n: number) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "lançamento" : "lançamentos"}`;

export function AlterarDataEmLoteDialog({
  linhas: iniciais,
  onFechar,
  onAlterou,
}: {
  linhas: LinhaDaMovimentacao[];
  onFechar: () => void;
  /** Os que mudaram. `todos`: nenhum ficou para trás. */
  onAlterou: (chaves: string[], data: string, todos: boolean) => void;
}) {
  const [linhas, setLinhas] = React.useState(iniciais);
  const [vencimentos, setVencimentos] = React.useState<Record<string, string | null> | null>(null);
  const [data, setData] = React.useState("");
  const [falhas, setFalhas] = React.useState<Record<string, string>>({});
  const [erro, setErro] = React.useState<string | null>(null);
  const [parte, setParte] = React.useState(false);
  const [salvando, setSalvando] = React.useState(false);
  const [andamento, setAndamento] = React.useState(0);

  React.useEffect(() => {
    let vivo = true;
    lerVencimentosDasLinhas({ documentos: iniciais.map((l) => l.chave) })
      .then((r) => vivo && setVencimentos(r.ok ? r.vencimentos : {}))
      .catch(() => vivo && setVencimentos({}));
    return () => {
      vivo = false;
    };
    // Só ao abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const n = linhas.length;
  const saem = linhas.reduce((s, l) => s + l.debito, 0);
  const entram = linhas.reduce((s, l) => s + l.credito, 0);
  const depois = (l: LinhaDaMovimentacao) => Boolean(data && vencimentos?.[l.chave] && data > vencimentos[l.chave]!);
  const pagarDepois = linhas.filter((l) => l.debito > 0 && depois(l)).length;
  const receberDepois = linhas.filter((l) => l.credito > 0 && depois(l)).length;

  async function salvar() {
    if (!data) return setErro("Escolha a nova data prevista.");
    setSalvando(true);
    setErro(null);
    setFalhas({});
    setAndamento(0);
    const chaves = linhas.map((l) => l.chave);
    const feitas = new Set<string>();
    const motivos: Record<string, string> = {};
    let aviso: string | null = null;
    try {
      for (let i = 0; i < chaves.length; i += POR_ENVIO) {
        const r = await alterarDataEmLote({ documentos: chaves.slice(i, i + POR_ENVIO), data });
        if (!r.ok) {
          aviso = r.erro;
          break;
        }
        r.feitas.forEach((c) => feitas.add(c));
        r.falhas.forEach((x) => (motivos[x.documento] = x.motivo));
        setAndamento(Math.min(chaves.length, i + POR_ENVIO));
      }
    } catch (e) {
      console.error("[conciliacao.data_em_lote]", e);
      aviso = "A conexão caiu no meio. Feche e confira na lista o que já mudou.";
    }
    setSalvando(false);
    const restantes = linhas.filter((l) => !feitas.has(l.chave));
    if (restantes.length > 0) {
      setLinhas(restantes);
      setFalhas(motivos);
      if (feitas.size > 0) setParte(true);
      setErro(
        aviso ??
          `${feitas.size === 0 ? "Nenhum mudou" : feitas.size === 1 ? "1 mudou" : `${feitas.size} mudaram`} de data. ${restantes.length === 1 ? "1 ficou" : `${restantes.length} ficaram`}: veja o motivo.`,
      );
    }
    onAlterou([...feitas], data, restantes.length === 0);
  }

  return (
    <Dialog open onOpenChange={(aberto) => !aberto && !salvando && onFechar()}>
      <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="pr-8">Alterar a data prevista de {lancamentos(n)}</DialogTitle>
          <DialogDescription>Uma data só para todos. O vencimento e o valor não mudam.</DialogDescription>
        </DialogHeader>
        <div className="space-y-1">
          <label htmlFor="data_em_lote" className="block text-xs text-muted-foreground">
            Nova data prevista
          </label>
          <div className="max-w-[260px]">
            <DatePicker
              id="data_em_lote"
              name="data_em_lote"
              disabled={salvando}
              onDateChange={(d) => {
                setData(d ? format(d, "yyyy-MM-dd") : "");
                setErro(null);
              }}
            />
          </div>
        </div>
        {(pagarDepois > 0 || receberDepois > 0) && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
            <span>
              Depois do vencimento:{" "}
              {[
                pagarDepois > 0 && `${pagarDepois} a pagar (a baixa vai pedir multa e juros)`,
                receberDepois > 0 && `${receberDepois} a receber (seguem contando como inadimplência)`,
              ]
                .filter(Boolean)
                .join(" e ")}
              .
            </span>
          </div>
        )}
        <div className="min-h-0 overflow-y-auto rounded-lg border border-border">
          <table className="w-full table-fixed text-xs">
            <colgroup>
              <col />
              <col style={{ width: 116 }} />
              <col style={{ width: 100 }} />
              <col style={{ width: 112 }} />
              <col style={{ width: 100 }} />
            </colgroup>
            <thead className="sticky top-0 bg-muted text-left text-[11px] uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-semibold">Lançamento</th>
                <th className="px-3 py-2 text-right font-semibold">Valor</th>
                <th className="px-3 py-2 font-semibold">Vencimento</th>
                <th className="px-3 py-2 font-semibold">Prevista hoje</th>
                <th className="px-3 py-2 font-semibold">Nova</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.chave} className={cn("border-b border-border/60 align-top last:border-0", falhas[l.chave] && "bg-red-50")}>
                  <td className="px-3 py-2">
                    <TruncateTooltip text={l.descricao} linhas={2} />
                    {l.contraparte && <TruncateTooltip className="text-muted-foreground" text={l.contraparte} />}
                    {falhas[l.chave] && <p className="mt-0.5 font-medium text-california-red">{falhas[l.chave]}</p>}
                  </td>
                  <td className={cn("whitespace-nowrap px-3 py-2 text-right font-mono", l.credito > 0 ? "text-emerald-700" : "text-california-red")}>
                    <Valor texto={semCifrao(l.credito > 0 ? l.credito : -l.debito)} mascara="••••••" />
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono">{vencimentos === null ? "…" : vencimentos[l.chave] ? formatDate(vencimentos[l.chave]!) : "—"}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-muted-foreground">{formatDate(l.data)}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono font-semibold">{data ? formatDate(data) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="flex justify-end gap-4 text-xs text-muted-foreground">
          {saem > 0 && <span>Saem <strong className="font-mono text-california-red"><Valor texto={formatCurrency(saem)} /></strong></span>}
          {entram > 0 && <span>Entram <strong className="font-mono text-emerald-700"><Valor texto={formatCurrency(entram)} /></strong></span>}
        </p>
        <DialogFooter className="items-center gap-2">
          {erro && <p role="alert" className="mr-auto text-xs font-medium text-california-red">{erro}</p>}
          <Button variant="outline" size="sm" onClick={onFechar} disabled={salvando}>
            {parte ? "Fechar" : "Cancelar"}
          </Button>
          <Button size="sm" onClick={salvar} disabled={salvando || !data}>
            {salvando ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <CalendarClock className="mr-1.5 h-3.5 w-3.5" />}
            {salvando ? `Alterando… ${andamento} de ${n}` : `Alterar data de ${n}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
