"use client";

/**
 * Decisão 322: as NFs da linha com mais de um arquivo, na coluna da direita
 * da revisão. Cada arquivo com o tipo e, se for NF, os dados lidos pela IA,
 * editáveis; um aberto por vez, junto com o documento ao lado.
 */
import * as React from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Loader2, Sparkles } from "lucide-react";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import { chaveDoNumeroDaNf } from "@/lib/fiscal/nf-da-pp";
import { cn, formatCurrency } from "@/lib/utils";
import type { NfDaFolha } from "@/lib/financeiro/retencao-da-folha";
import { situacaoDoEmissor } from "@/lib/nf/emissor-da-nf";
import { DOCUMENTO_TIPOS, documentoTipoLabel, type DocumentoTipo } from "@/lib/types";
import { formatarCnpjTomador, textoDasRetidas } from "./nf-da-folha";

const brl = (n: number) => formatCurrency(n, "BRL");
const r2 = (n: number) => Math.round(n * 100) / 100;
const isoDe = (d: Date | null) =>
  d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : "";

export interface DocumentoDaFolha {
  id: string;
  /** O CNPJ de quem emitiu, lido pela IA; nulo = não deu para ler. */
  emissor: string | null;
  arquivo_nome: string;
  tipo: DocumentoTipo;
  nf: NfDaFolha;
}

/** O aviso ao financeiro: CNPJ do emissor não lido, ou diferente (nota
 *  anexada antes da conferência no envio). Não trava a aprovação. */
export function AvisoDoEmissor({ emissor, cadastro }: { emissor: string | null; cadastro: string | null }) {
  const s = situacaoDoEmissor(emissor, cadastro);
  if (s === "ok") return null;
  const cad = cadastro ? formatarCnpjTomador(cadastro) : null;
  return (
    <div className={cn("flex items-start gap-2 rounded-lg border px-3 py-2 text-[12px] leading-snug", s === "outro" ? "border-california-red/40 bg-california-red/5 text-california-red" : "border-amber-200 bg-amber-50 text-amber-900")}>
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      {s === "outro" ? (
        <span>
          <b className="font-semibold">Emitida por outro CNPJ:</b> <span className="font-mono">{formatarCnpjTomador(emissor ?? "")}</span>. O do cadastro é <span className="font-mono">{cad}</span>.
        </span>
      ) : (
        <span>
          <b className="font-semibold">Confira o CNPJ de quem emitiu:</b>{" "}
          {!cad ? (
            "o colaborador está sem CNPJ no cadastro."
          ) : (
            <>
              a IA não conseguiu ler. No documento, precisa ser <span className="font-mono">{cad}</span>.
            </>
          )}
        </span>
      )}
    </div>
  );
}

/** O que falta em cada documento; vazio quando está pronto. */
export function pendenciaDoDocumento(d: DocumentoDaFolha, todos: DocumentoDaFolha[]): string | null {
  if (d.tipo !== "nota_fiscal") return null;
  const falta = [
    !d.nf.numero.trim() && "número",
    !d.nf.emissao && "emissão",
    !((d.nf.valor ?? 0) > 0) && "valor",
    !d.nf.tomador && "CNPJ tomador",
  ].filter(Boolean);
  if (falta.length) return `Falta: ${falta.join(", ")}`;
  const i = todos.indexOf(d);
  const igual = todos.slice(0, i).find((o) => o.tipo === "nota_fiscal" && o.nf.numero.trim() && chaveDoNumeroDaNf(o.nf.numero) === chaveDoNumeroDaNf(d.nf.numero));
  return igual ? `NF ${d.nf.numero} repetida` : null;
}

function Campo({ rotulo, htmlFor, children }: { rotulo: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 space-y-1">
      <label htmlFor={htmlFor} className="block text-[11px] font-medium text-muted-foreground">
        {rotulo}
      </label>
      {children}
    </div>
  );
}

export function NfsDaFolhaNoPainel({
  documentos,
  ativo,
  onAtivo,
  onDocumento,
  lendo,
  valorAPagar,
  desconto,
  tomadores,
  desabilitado,
  cnpjDoCadastro,
}: {
  documentos: DocumentoDaFolha[] | null;
  ativo: string | null;
  onAtivo: (id: string) => void;
  onDocumento: (id: string, patch: Partial<DocumentoDaFolha>) => void;
  lendo: number;
  valorAPagar: number;
  desconto: number;
  tomadores: { id: string; nome: string; cnpj: string }[];
  desabilitado: boolean;
  cnpjDoCadastro: string | null;
}) {
  const [fechado, setFechado] = React.useState(false);
  if (!documentos) {
    return (
      <div className="space-y-2">
        <p className="text-sm font-medium leading-none">Notas fiscais do colaborador</p>
        <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Lendo os {lendo} arquivos anexados…
        </p>
      </div>
    );
  }
  const notas = documentos.filter((d) => d.tipo === "nota_fiscal");
  const soma = r2(notas.reduce((s, d) => s + (d.nf.valor ?? 0), 0));
  const esperado = r2(valorAPagar + desconto);
  const dif = r2(soma - esperado);
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-medium leading-none">Notas fiscais do colaborador</p>
        <span className="text-[11.5px] text-muted-foreground">
          {notas.length} {notas.length === 1 ? "NF" : "NFs"} em {documentos.length} arquivos
        </span>
      </div>
      {documentos.some((d) => d.nf.lida) && (
        <p className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
          <Sparkles className="h-3.5 w-3.5 text-violet-600" />
          Lidas pela IA: confira cada uma com o documento ao lado.
        </p>
      )}
      <div className="overflow-hidden rounded-xl border border-border">
        {documentos.map((d) => {
          const eNf = d.tipo === "nota_fiscal";
          const noFoco = ativo === d.id;
          const aberto = noFoco && !fechado;
          const pend = pendenciaDoDocumento(d, documentos);
          const emissor = eNf ? situacaoDoEmissor(d.emissor, cnpjDoCadastro) : "ok";
          const id = `nf-${d.id}`;
          const mudar = (patch: Partial<NfDaFolha>) => onDocumento(d.id, { nf: { ...d.nf, ...patch } });
          return (
            <div key={d.id} className={cn("border-b border-border last:border-0", noFoco && "bg-california-red/[0.03]")}>
              <button
                type="button"
                aria-expanded={aberto}
                onClick={() => {
                  setFechado(noFoco && !fechado);
                  onAtivo(d.id);
                }}
                className={cn("flex w-full items-center gap-2 border-l-2 px-3 py-2 text-left hover:bg-muted/40", noFoco ? "border-california-red" : "border-transparent")}
              >
                {aberto ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-[12.5px] font-semibold">
                    {eNf ? `NF ${d.nf.numero || "sem número"}` : documentoTipoLabel(d.tipo)}
                    {pend ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-1.5 py-px text-[10.5px] font-medium text-amber-800">
                        <AlertTriangle className="h-2.5 w-2.5" /> {pend}
                      </span>
                    ) : emissor !== "ok" ? null : eNf ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-label="Completa" />
                    ) : (
                      <span className="rounded-full bg-muted px-1.5 py-px text-[10.5px] font-medium text-muted-foreground">só anexo</span>
                    )}
                    {emissor !== "ok" && (
                      <span className={cn("inline-flex items-center gap-1 rounded-full px-1.5 py-px text-[10.5px] font-medium", emissor === "outro" ? "bg-california-red/10 text-california-red" : "bg-amber-100 text-amber-800")}>
                        <AlertTriangle className="h-2.5 w-2.5" /> {emissor === "outro" ? "Outro CNPJ" : "Conferir CNPJ"}
                      </span>
                    )}
                  </span>
                  <TruncateTooltip text={d.arquivo_nome} as="span" className="block truncate text-[11px] text-muted-foreground" />
                </span>
                {eNf && <span className="shrink-0 font-mono text-[12.5px] font-semibold tabular-nums">{d.nf.valor != null ? brl(d.nf.valor) : "—"}</span>}
              </button>
              {aberto && (
                <div className="space-y-2 px-3 pb-3 pt-1">
                  {eNf && <AvisoDoEmissor emissor={d.emissor} cadastro={cnpjDoCadastro} />}
                  <div className="grid grid-cols-6 gap-2">
                    <div className="col-span-2">
                      <Campo rotulo="Tipo do arquivo" htmlFor={`${id}-tipo`}>
                        <Select value={d.tipo} onValueChange={(v) => onDocumento(d.id, { tipo: v as DocumentoTipo })} disabled={desabilitado}>
                          <SelectTrigger id={`${id}-tipo`} className="h-8 px-2 text-xs"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {DOCUMENTO_TIPOS.map((t) => <SelectItem key={t} value={t} className="text-xs">{documentoTipoLabel(t)}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </Campo>
                    </div>
                    {eNf && (
                      <>
                        <div className="col-span-2">
                          <Campo rotulo="Número" htmlFor={`${id}-numero`}>
                            <Input id={`${id}-numero`} value={d.nf.numero} disabled={desabilitado} onChange={(e) => mudar({ numero: e.target.value.replace(/\s+/g, "").slice(0, 30) })} className="h-8 px-2 py-1 font-mono text-xs" />
                          </Campo>
                        </div>
                        <div className="col-span-2">
                          <Campo rotulo="Data de emissão" htmlFor={`${id}-emissao`}>
                            <DatePicker id={`${id}-emissao`} name={`${id}_emissao`} value={d.nf.emissao} disabled={desabilitado} placeholder="Selecione" onDateChange={(x) => mudar({ emissao: isoDe(x) })} className="h-8 px-2 text-xs" />
                          </Campo>
                        </div>
                        <div className="col-span-3">
                          <Campo rotulo="Valor da NF" htmlFor={`${id}-valor`}>
                            <MoneyInput id={`${id}-valor`} value={d.nf.valor} disabled={desabilitado} onValueChange={(v) => mudar({ valor: v })} aria-label="Valor da NF" className="h-8 px-2 text-[11.5px]" />
                          </Campo>
                        </div>
                        <div className="col-span-3">
                          <Campo rotulo="CNPJ tomador" htmlFor={`${id}-tomador`}>
                            <Select value={d.nf.tomador || undefined} onValueChange={(v) => mudar({ tomador: v })} disabled={desabilitado}>
                              <SelectTrigger id={`${id}-tomador`} className="h-8 px-2 font-mono text-[11px]">
                                <SelectValue placeholder="Selecione">{formatarCnpjTomador(tomadores.find((t) => t.id === d.nf.tomador)?.cnpj ?? "") || "Selecione"}</SelectValue>
                              </SelectTrigger>
                              <SelectContent>
                                {tomadores.map((t) => <SelectItem key={t.id} value={t.id} className="text-xs">{t.nome} · <span className="font-mono">{formatarCnpjTomador(t.cnpj)}</span></SelectItem>)}
                              </SelectContent>
                            </Select>
                          </Campo>
                        </div>
                      </>
                    )}
                  </div>
                  {eNf && !d.nf.lida && <p className="text-[11.5px] text-muted-foreground">A leitura automática não respondeu: preencha conferindo com o documento ao lado.</p>}
                  {eNf && Object.values(d.nf.retidas).some((a) => (a ?? 0) > 0) && (
                    <p className="text-[11.5px] text-amber-800">Retenção destacada: {textoDasRetidas(d.nf.retidas, d.nf.valor ?? 0)}</p>
                  )}
                </div>
              )}
            </div>
          );
        })}
        <div className={cn("flex items-center justify-between gap-3 border-t border-border px-3 py-2 text-[12px]", dif === 0 ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-900")}>
          <span>
            {dif === 0 ? "As NFs somam o valor esperado" : `As NFs somam ${brl(Math.abs(dif))} a ${dif > 0 ? "mais" : "menos"} que o esperado`}
            {desconto > 0 && <span className="block text-[11px] opacity-80">Esperado: {brl(esperado)} ({brl(valorAPagar)} a pagar + {brl(desconto)} de benefícios)</span>}
            {desconto === 0 && dif !== 0 && <span className="block text-[11px] opacity-80">Esperado: {brl(esperado)}. Dá para aprovar assim mesmo.</span>}
          </span>
          <span className="shrink-0 font-mono font-bold tabular-nums">{brl(soma)}</span>
        </div>
      </div>
    </div>
  );
}
