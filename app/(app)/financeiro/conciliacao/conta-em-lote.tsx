"use client";

/** Trocar a conta sugerida de vários previstos de uma vez: a caixa da linha,
 *  a barra da seleção e o pop-up. A mesma troca do ⇄, em lote. */
import * as React from "react";
import { ArrowLeftRight, CalendarClock, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import { Valor } from "@/components/valores-ocultos";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { trocarContaPrevistaEmLote } from "./actions-movimentacao";
import { semCifrao } from "./leitura-da-comparacao";
import type { LinhaDaMovimentacao } from "./movimentacao-tipos";

export const emAberto = (l: LinhaDaMovimentacao) => l.situacao === "previsto" || l.situacao === "atrasado";
const lancamentos = (n: number) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "lançamento" : "lançamentos"}`;

/** A seleção guarda a linha inteira: ela atravessa página, filtro e período. */
export function useLinhasMarcadas(daTela: LinhaDaMovimentacao[]) {
  const [marcadas, setMarcadas] = React.useState<Map<string, LinhaDaMovimentacao>>(() => new Map());
  const possiveis = daTela.filter(emAberto);
  const nTela = possiveis.filter((l) => marcadas.has(l.chave)).length;
  return {
    linhas: [...marcadas.values()].sort((a, b) => a.data.localeCompare(b.data)),
    tem: (chave: string) => marcadas.has(chave),
    limpar: () => setMarcadas(new Map()),
    tirar: (chaves: string[]) => setMarcadas((m) => new Map([...m].filter(([c]) => !chaves.includes(c)))),
    alternar: (l: LinhaDaMovimentacao) =>
      setMarcadas((m) => {
        const n = new Map(m);
        if (!n.delete(l.chave)) n.set(l.chave, l);
        return n;
      }),
    possiveis: possiveis.length,
    todas: possiveis.length > 0 && nTela === possiveis.length,
    algumas: nTela > 0 && nTela < possiveis.length,
    alternarTodas: () =>
      setMarcadas((m) => {
        const n = new Map(m);
        const tirar = nTela === possiveis.length;
        possiveis.forEach((l) => (tirar ? n.delete(l.chave) : n.set(l.chave, l)));
        return n;
      }),
  };
}

export function Caixa({ marcada, parcial = false, rotulo, onAlternar }: { marcada: boolean; parcial?: boolean; rotulo: string; onAlternar: () => void }) {
  const ref = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    if (ref.current) ref.current.indeterminate = parcial;
  }, [parcial]);
  return (
    // A célula inteira marca, e o duplo clique da linha não vale aqui.
    <label className="flex cursor-pointer justify-center py-2" title={rotulo} onDoubleClick={(e) => e.stopPropagation()}>
      <input ref={ref} type="checkbox" checked={marcada} aria-label={rotulo} onChange={onAlternar} className="h-4 w-4 cursor-pointer accent-california-red" />
    </label>
  );
}

function somar(linhas: LinhaDaMovimentacao[]) {
  return { entram: linhas.reduce((s, l) => s + l.credito, 0), saem: linhas.reduce((s, l) => s + l.debito, 0) };
}

/** O rodapé dos saldos fica preso no pé da tela e muda de altura ao abrir
 *  "Mais informações": a barra para logo acima dele. */
function useAlturaDoPe() {
  const [altura, setAltura] = React.useState(0);
  React.useEffect(() => {
    const pe = document.getElementById("pe-da-conciliacao");
    if (!pe) return;
    const medir = () => setAltura(pe.offsetHeight);
    medir();
    const o = new ResizeObserver(medir);
    o.observe(pe);
    return () => o.disconnect();
  }, []);
  return altura;
}

export function BarraDaConta({ linhas, onLimpar, onTrocar, onAlterarData }: { linhas: LinhaDaMovimentacao[]; onLimpar: () => void; onTrocar: () => void; onAlterarData: () => void }) {
  const pe = useAlturaDoPe();
  if (linhas.length === 0) return null;
  const { entram, saem } = somar(linhas);
  return (
    <div className="pointer-events-none sticky z-30 flex justify-center" style={{ bottom: pe + 8 }}>
      <div role="region" aria-label="Seleção" className="pointer-events-auto flex items-center gap-4 rounded-2xl bg-[#282828] py-2.5 pl-5 pr-2.5 text-sm text-white shadow-elevated">
        <span className="font-semibold">
          {lancamentos(linhas.length)} {linhas.length === 1 ? "selecionado" : "selecionados"}
        </span>
        <span className="h-4 w-px bg-white/20" />
        {saem > 0 && (
          <span className="text-white/75">
            Saem <strong className="font-mono font-semibold text-white"><Valor texto={formatCurrency(saem)} /></strong>
          </span>
        )}
        {entram > 0 && (
          <span className="text-white/75">
            Entram <strong className="font-mono font-semibold text-emerald-300"><Valor texto={formatCurrency(entram)} /></strong>
          </span>
        )}
        <button type="button" onClick={onLimpar} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white/75 transition-colors hover:bg-white/10 hover:text-white">
          Limpar seleção
        </button>
        <button type="button" onClick={onAlterarData} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/30 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/10">
          <CalendarClock className="h-3.5 w-3.5" />
          Alterar data
        </button>
        <button type="button" onClick={onTrocar} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-california-red px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-california-red/90">
          <ArrowLeftRight className="h-3.5 w-3.5" />
          Trocar conta
        </button>
      </div>
    </div>
  );
}

export function TrocarContaEmLoteDialog({
  linhas,
  contaId,
  contaNome,
  contas,
  onFechar,
  onTrocou,
}: {
  linhas: LinhaDaMovimentacao[];
  contaId: string;
  contaNome: string;
  contas: Array<{ id: string; nome: string }>;
  onFechar: () => void;
  onTrocou: (mensagem: string) => void;
}) {
  const [nova, setNova] = React.useState("");
  const [erro, setErro] = React.useState<string | null>(null);
  const [salvando, setSalvando] = React.useState(false);
  const n = linhas.length;
  const { entram, saem } = somar(linhas);
  const todasEscolhidas = linhas.every((l) => l.contaDoPrevisto === "financeiro");

  async function salvar(contaNova: string | null) {
    setSalvando(true);
    setErro(null);
    const r = await trocarContaPrevistaEmLote({ documentos: linhas.map((l) => l.chave), contaId: contaNova });
    setSalvando(false);
    if (!r.ok) return setErro(r.erro);
    const nome = contas.find((c) => c.id === contaNova)?.nome;
    onTrocou(
      nome
        ? `Conta trocada: ${lancamentos(n)} agora ${n === 1 ? "aparece" : "aparecem"} em ${nome}.`
        : `${lancamentos(n)} ${n === 1 ? "voltou" : "voltaram"} à conta sugerida.`,
    );
  }

  return (
    <Dialog open onOpenChange={(aberto) => !aberto && !salvando && onFechar()}>
      <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="pr-8">Trocar a conta de {lancamentos(n)}</DialogTitle>
          <DialogDescription>Muda só a conta em que eles aparecem. Valor, datas e saldo realizado continuam iguais.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1">
            <span className="block text-xs text-muted-foreground">Sai de</span>
            <p className="flex h-10 items-center rounded-md border border-border bg-muted/40 px-3 text-sm">{contaNome}</p>
          </div>
          <div className="space-y-1">
            <span className="block text-xs text-muted-foreground">Vai para</span>
            <Select
              value={nova}
              disabled={salvando}
              onValueChange={(v) => {
                setNova(v);
                setErro(null);
              }}
            >
              <SelectTrigger aria-label="Vai para" className="h-10">
                <SelectValue placeholder="Escolha a conta" />
              </SelectTrigger>
              <SelectContent>
                {contas.filter((c) => c.id !== contaId).map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="min-h-0 overflow-y-auto rounded-lg border border-border">
          <table className="w-full table-fixed text-xs">
            <colgroup>
              <col style={{ width: 92 }} />
              <col style={{ width: 170 }} />
              <col />
              <col style={{ width: 116 }} />
            </colgroup>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.chave} className="border-b border-border/60 align-top last:border-0">
                  <td className="whitespace-nowrap px-3 py-2 font-mono">{formatDate(l.data)}</td>
                  <td className="px-3 py-2">
                    <TruncateTooltip text={l.contraparte ?? "—"} linhas={2} />
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">
                    <TruncateTooltip text={l.descricao} linhas={2} />
                  </td>
                  <td className={cn("whitespace-nowrap px-3 py-2 text-right font-mono", l.credito > 0 ? "text-emerald-700" : "text-california-red")}>
                    <Valor texto={semCifrao(l.credito > 0 ? l.credito : -l.debito)} mascara="••••••" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="flex justify-end gap-4 text-xs text-muted-foreground">
          {saem > 0 && <span>Saem <strong className="font-mono text-california-red"><Valor texto={formatCurrency(saem)} /></strong></span>}
          {entram > 0 && <span>Entram <strong className="font-mono text-emerald-700"><Valor texto={formatCurrency(entram)} /></strong></span>}
        </p>
        {erro && <p role="alert" className="text-xs font-medium text-california-red">{erro}</p>}
        <DialogFooter className="gap-2 sm:justify-between">
          {todasEscolhidas ? (
            <Button variant="ghost" size="sm" onClick={() => salvar(null)} disabled={salvando}>
              Voltar à sugerida
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={onFechar} disabled={salvando}>
              Cancelar
            </Button>
            <Button size="sm" onClick={() => salvar(nova)} disabled={salvando || !nova}>
              {salvando && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
              {salvando ? "Trocando…" : `Trocar conta de ${n}`}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
