"use client";

/**
 * A confirmação da aprovação de PPs em lote (decisão 313). Uma tela só: o que vai ser
 * aprovado, quando cada PP vai ser paga e o que fica de fora, com o motivo.
 * O que exige decisão de uma PP só (cartão corporativo, pagamento fora do
 * cadastro, NF incompleta) não entra: segue pela conferência de sempre.
 */
import * as React from "react";
import { AlertTriangle, CheckCircle2, Info, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DatePicker } from "@/components/ui/date-picker";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import { cn } from "@/lib/utils";
import { nomeContraparteBRPP } from "@/lib/types";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import { PPS_POR_ENVIO, dataNoLote, motivoForaDoLote } from "@/lib/financeiro/aprovacao-em-lote";
import type { PPRow } from "./pedidos-compra-list";
import { aprovarPPsEmLote } from "./actions-pps-em-lote";

const moeda = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const br = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const pps = (n: number) => `${n} ${n === 1 ? "PP" : "PPs"}`;

/** Quem recebe, como a lista mostra. */
export function quemRecebeAPP(p: PPRow): string {
  return nomeContraparteBRPP({
    verba_producao: p.verba_producao,
    tipo_verba: p.tipo_verba,
    verba_titular_nome: p.responsavel_nome,
    fornecedor: p.fornecedor_nome ? { nome: p.fornecedor_nome } : null,
    responsavel: p.responsavel_nome ? { nome: p.responsavel_nome } : null,
  });
}

export function AprovarEmLoteDialog({
  open, onOpenChange, linhas, onConcluido,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  linhas: PPRow[];
  /** `fechar` só quando tudo deu certo. */
  onConcluido: (aprovadas: string[], fechar: boolean) => void;
}) {
  const [ocupado, setOcupado] = React.useState(false);
  // Cada abertura remonta o conteúdo: reabrir durante a animação de saída
  // não pode mostrar a seleção anterior.
  const [abertura, setAbertura] = React.useState(0);
  const [antes, setAntes] = React.useState(open);
  if (antes !== open) {
    setAntes(open);
    if (open) setAbertura((n) => n + 1);
  }
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!ocupado) onOpenChange(v); }}>
      <DialogContent className="flex max-w-[760px] flex-col gap-0 overflow-hidden p-0">
        <Conteudo key={abertura} linhas={linhas} onConcluido={onConcluido} ocupado={ocupado} setOcupado={setOcupado} onCancelar={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function Conteudo({
  linhas: iniciais, onConcluido, onCancelar, ocupado, setOcupado,
}: {
  linhas: PPRow[];
  onConcluido: (aprovadas: string[], fechar: boolean) => void; onCancelar: () => void;
  ocupado: boolean; setOcupado: (v: boolean) => void;
}) {
  // A seleção do momento em que abriu: a lista de trás relê enquanto aprova.
  const [linhas] = React.useState(iniciais);
  const [hoje] = React.useState(hojeEmSaoPauloIso);
  const [modo, setModo] = React.useState<"prazo" | "uma">("prazo");
  const [dataUnica, setDataUnica] = React.useState("");
  const [dataVencidas, setDataVencidas] = React.useState("");
  const [feitas, setFeitas] = React.useState<Set<string>>(new Set());
  const [falhas, setFalhas] = React.useState<Record<string, string>>({});
  const [andamento, setAndamento] = React.useState(0);
  const [erro, setErro] = React.useState<string | null>(null);

  const { entram, fora } = React.useMemo(() => {
    const entram: PPRow[] = [];
    const fora: Array<{ pp: PPRow; motivo: string }> = [];
    for (const pp of linhas) {
      const motivo = motivoForaDoLote(pp);
      if (motivo) fora.push({ pp, motivo });
      else entram.push(pp);
    }
    return { entram, fora };
  }, [linhas]);

  const pendentes = entram.filter((p) => !feitas.has(p.id));
  const total = pendentes.reduce((s, p) => s + p.valor, 0);
  const vencidas = pendentes.filter((p) => p.prazo_pagamento.slice(0, 10) < hoje);
  const mudaram = new Set(pendentes.filter((p) => p.cadastro_do_fornecedor_mudou).map((p) => p.fornecedor_id)).size;
  const comNota = pendentes.filter((p) => p.notas_fiscais).length;
  const dataDe = (p: PPRow) =>
    dataNoLote(p.prazo_pagamento, hoje, { modo, dataUnica, dataVencidas });

  const tentouAntes = !ocupado && (feitas.size > 0 || Object.keys(falhas).length > 0);

  async function confirmar() {
    if (modo === "uma" && !dataUnica) return setErro("Escolha a data de pagamento.");
    if (modo === "prazo" && vencidas.length > 0 && !dataVencidas) return setErro("Escolha a data das PPs com prazo vencido.");
    setErro(null);
    setFalhas({});
    setOcupado(true);
    setAndamento(0);
    const itens = pendentes.map((p) => ({ pp_id: p.id, data_pagamento: dataDe(p) }));
    const aprovadas: string[] = [];
    const naoForam: Record<string, string> = {};
    try {
      for (let i = 0; i < itens.length; i += PPS_POR_ENVIO) {
        const res = await aprovarPPsEmLote({ itens: itens.slice(i, i + PPS_POR_ENVIO) });
        if (!res.ok) {
          setErro(res.message);
          break;
        }
        aprovadas.push(...res.feitas);
        for (const f of res.falhas) naoForam[f.pp_id] = f.message;
        setAndamento(Math.min(itens.length, i + PPS_POR_ENVIO));
      }
    } catch (e) {
      console.error("[aprovar_em_lote]", e);
      setErro("A conexão caiu no meio. Feche e confira na lista o que já foi aprovado.");
    }
    setOcupado(false);
    setFeitas((s) => new Set([...s, ...aprovadas]));
    setFalhas(naoForam);
    const tudo = aprovadas.length === itens.length;
    if (Object.keys(naoForam).length > 0) {
      setErro(`${aprovadas.length === 0 ? "Nenhuma PP aprovada" : aprovadas.length === 1 ? "1 PP aprovada" : `${aprovadas.length} PPs aprovadas`}. Veja o motivo na lista.`);
    }
    onConcluido(aprovadas, tudo);
  }

  return (
    <>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pb-5 pt-6">
        <DialogHeader>
          <DialogTitle className="pr-8">
            {pendentes.length === 0 ? "Nenhuma destas PPs pode ir em lote" : tentouAntes ? `${pps(pendentes.length)} ${pendentes.length === 1 ? "não foi aprovada" : "não foram aprovadas"}` : pendentes.length === 1 ? "Aprovar 1 PP?" : `Aprovar ${pps(pendentes.length)} de uma vez?`}
          </DialogTitle>
          <DialogDescription>
            {pendentes.length === 0
              ? "Abra cada uma para conferir e aprovar."
              : <>Total de <strong className="font-mono font-semibold text-foreground">{moeda(total)}</strong>. {pendentes.length === 1 ? "Ela vira título a pagar sem abrir a conferência." : "Elas viram títulos a pagar sem abrir uma por uma."}</>}
          </DialogDescription>
        </DialogHeader>

        {pendentes.length > 0 && (
          <div className="space-y-3 rounded-xl border border-border p-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="text-sm font-medium">Data de pagamento</span>
              <div className="inline-flex rounded-lg bg-muted p-0.5" role="radiogroup" aria-label="Data de pagamento">
                {([["prazo", "O prazo de cada PP"], ["uma", "Uma data para todas"]] as const).map(([v, l]) => (
                  <button key={v} type="button" role="radio" aria-checked={modo === v} disabled={ocupado}
                    onClick={() => { setModo(v); setErro(null); }}
                    className={cn("rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                      modo === v ? "bg-white text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                    {l}
                  </button>
                ))}
              </div>
              {modo === "uma" && (
                <div className="w-48">
                  <DatePicker name="data_lote" value={dataUnica} disabled={ocupado} placeholder="Escolha a data"
                    onDateChange={(d) => { setDataUnica(d ? iso(d) : ""); setErro(null); }} />
                </div>
              )}
            </div>
            {modo === "prazo" && vencidas.length > 0 && (
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{vencidas.length === 1 ? "1 PP está com o prazo vencido." : `${vencidas.length} PPs estão com o prazo vencido.`} Pagar em</span>
                <div className="w-48">
                  <DatePicker name="data_vencidas" value={dataVencidas} disabled={ocupado} placeholder="Escolha a data"
                    onDateChange={(d) => { setDataVencidas(d ? iso(d) : ""); setErro(null); }} />
                </div>
              </div>
            )}
          </div>
        )}

        {pendentes.length > 0 && (
          <div className="relative max-h-[264px] overflow-y-auto rounded-xl border border-border">
            <table className="w-full table-fixed text-[13px]">
              <colgroup><col className="w-[104px]" /><col /><col className="w-[130px]" /><col className="w-[116px]" /></colgroup>
              <thead className="sticky top-0 z-[1] bg-muted text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-semibold">PP</th>
                  <th className="px-3 py-2 font-semibold">Fornecedor</th>
                  <th className="px-3 py-2 text-right font-semibold">Valor</th>
                  <th className="px-3 py-2 font-semibold">Pagar em</th>
                </tr>
              </thead>
              <tbody>
                {pendentes.map((p) => {
                  const d = dataDe(p);
                  return (
                    <tr key={p.id} className={cn("border-t border-border align-top", falhas[p.id] && "bg-red-50")}>
                      <td className="px-3 py-2 font-mono text-xs font-bold leading-5 text-california-red">{p.codigo}</td>
                      <td className="px-3 py-2">
                        <div className="flex min-w-0 items-start">
                          <TruncateTooltip linhas={2} className="min-w-0" text={quemRecebeAPP(p)} />
                          {p.cadastro_do_fornecedor_mudou && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span tabIndex={0} className="ml-1 shrink-0 cursor-help font-bold text-amber-600" aria-label="O cadastro do fornecedor mudou depois desta PP">*</span>
                              </TooltipTrigger>
                              <TooltipContent className="max-w-[280px]">Os dados de pagamento do fornecedor mudaram depois desta PP. Ela será paga pelos dados que estão no documento dela.</TooltipContent>
                            </Tooltip>
                          )}
                        </div>
                        {falhas[p.id] && <p className="mt-0.5 text-xs text-red-700">{falhas[p.id]}</p>}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums">{moeda(p.valor)}</td>
                      <td className={cn("whitespace-nowrap px-3 py-2 tabular-nums", !d && "text-amber-700")}>{d ? br(d) : "Escolher"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {mudaram > 0 && (
          <p className="flex gap-2 text-[13px] text-amber-800">
            <span className="w-4 shrink-0 text-center font-bold text-amber-600">*</span>
            <span>{mudaram === 1 ? "1 fornecedor mudou" : `${mudaram} fornecedores mudaram`} os dados de pagamento depois da PP. O pagamento sai pelos dados antigos, que estão na PP.</span>
          </p>
        )}

        {comNota > 0 && (
          <p className="flex gap-2 text-[13px] text-muted-foreground">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{comNota === 1 ? "1 tem nota fiscal: vai" : `${comNota} têm nota fiscal: vão`} com os dados informados pela produção e <strong className="font-semibold text-foreground">sem retenção na fonte</strong>.</span>
          </p>
        )}

        {fora.length > 0 && (
          <div className="rounded-xl border border-border bg-muted/30 p-4">
            <p className="text-sm font-medium">{fora.length === 1 ? "1 PP fica de fora" : `${fora.length} PPs ficam de fora`} e continua{fora.length === 1 ? "" : "m"} em avaliação</p>
            <ul className="mt-2 max-h-[132px] space-y-1.5 overflow-y-auto text-[13px]">
              {fora.map(({ pp, motivo }) => (
                <li key={pp.id} className="flex gap-3">
                  <span className="w-[76px] shrink-0 font-mono text-xs font-bold leading-5 text-california-red">{pp.codigo}</span>
                  <span className="text-muted-foreground">{motivo}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center justify-end gap-3 border-t border-border bg-card px-6 py-4">
        {erro && <p role="alert" className="mr-auto text-sm text-red-700">{erro}</p>}
        <button type="button" onClick={onCancelar} disabled={ocupado}
          className="rounded-xl border border-border bg-white px-4 py-2 text-sm font-medium hover:bg-accent disabled:opacity-50">
          {pendentes.length === 0 || feitas.size > 0 ? "Fechar" : "Cancelar"}
        </button>
        {pendentes.length > 0 && (
          <button type="button" onClick={confirmar} disabled={ocupado}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-70">
            {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            {ocupado ? `Aprovando… ${andamento} de ${pendentes.length}` : `${tentouAntes ? "Tentar de novo" : "Sim, aprovar"} ${pps(pendentes.length)}`}
          </button>
        )}
      </div>
    </>
  );
}
