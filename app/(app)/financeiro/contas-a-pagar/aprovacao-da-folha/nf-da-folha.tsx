"use client";

/**
 * Decisão 311: a "Nota fiscal do colaborador" na coluna da direita da
 * revisão da folha, como a "Nota fiscal do fornecedor" da PP. Lida pela IA
 * do anexo (número, emissão, valor, CNPJ tomador e as retenções que a nota
 * destaca), tudo editável. É o que entra no cadastro de notas fiscais na
 * aprovação.
 */
import * as React from "react";
import { AlertTriangle, Loader2, Sparkles } from "lucide-react";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatCurrency, onlyDigits } from "@/lib/utils";
import type { ImpostoRetido } from "@/lib/types";
import type { NfDaFolha } from "@/lib/financeiro/retencao-da-folha";
import type { TomadorDaNf } from "../actions-aprovacao-da-folha";

const brl = (n: number) => formatCurrency(n, "BRL");
const r2 = (n: number) => Math.round(n * 100) / 100;
const isoDe = (d: Date | null) =>
  d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : "";

export function formatarCnpjTomador(c: string): string {
  const d = onlyDigits(c);
  return d.length === 14 ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}` : c;
}

/** "ISS 2% (R$ 82,00)". */
export function textoDasRetidas(retidas: Partial<Record<ImpostoRetido, number>>, base: number): string {
  return Object.entries(retidas)
    .filter(([, a]) => (a ?? 0) > 0)
    .map(([i, a]) => `${i} ${String(a).replace(".", ",")}% (${brl(r2((base * (a as number)) / 100))})`)
    .join(", ");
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

export function NfDaFolhaNoPainel({
  linhaId,
  temNf,
  nf,
  onNf,
  lendo,
  avisoLeitura,
  valor,
  tomadores,
  desabilitado,
}: {
  linhaId: string;
  temNf: boolean;
  nf: NfDaFolha | null;
  onNf: (nf: NfDaFolha) => void;
  lendo: boolean;
  avisoLeitura: string | null;
  valor: string;
  tomadores: TomadorDaNf[];
  desabilitado: boolean;
}) {
  const base = Number(valor) || 0;
  const id = `folha-nf-${linhaId.slice(-6)}`;
  const tomador = tomadores.find((t) => t.id === nf?.tomador);
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium leading-none">Nota fiscal do colaborador</p>
      {!temNf ? (
        <p className="rounded-lg border border-dashed border-border px-3 py-2 text-[12px] text-muted-foreground">
          Sem NF anexada: a aprovação segue sem retenção na fonte, que vem sempre da NF.
        </p>
      ) : lendo || !nf ? (
        <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Lendo a NF anexada…
        </p>
      ) : (
        <>
          {nf.lida ? (
            <p className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
              <Sparkles className="h-3.5 w-3.5 text-violet-600" />
              Lida pela IA da NF anexada: confira com a nota ao lado.
            </p>
          ) : avisoLeitura ? (
            <p className="text-[11.5px] text-muted-foreground">{avisoLeitura}</p>
          ) : null}
          <div className="grid grid-cols-2 gap-x-2 gap-y-2">
            <Campo rotulo="Número" htmlFor={`${id}-numero`}>
              <Input
                id={`${id}-numero`}
                value={nf.numero}
                disabled={desabilitado}
                onChange={(e) => onNf({ ...nf, numero: e.target.value.replace(/\s+/g, "").slice(0, 30) })}
                className="h-8 px-2 py-1 font-mono text-xs"
              />
            </Campo>
            <Campo rotulo="Data de emissão" htmlFor={`${id}-emissao`}>
              <DatePicker
                id={`${id}-emissao`}
                name="folha_nf_emissao"
                value={nf.emissao}
                disabled={desabilitado}
                placeholder="Selecione"
                onDateChange={(d) => onNf({ ...nf, emissao: isoDe(d) })}
                className="h-8 px-2 text-xs"
              />
            </Campo>
            <Campo rotulo="Valor da NF" htmlFor={`${id}-valor`}>
              <MoneyInput
                id={`${id}-valor`}
                value={nf.valor}
                disabled={desabilitado}
                onValueChange={(v) => onNf({ ...nf, valor: v })}
                aria-label="Valor da NF"
                className="h-8 px-2 text-[11.5px]"
              />
            </Campo>
            <Campo rotulo="CNPJ tomador" htmlFor={`${id}-tomador`}>
              <Select value={nf.tomador || undefined} onValueChange={(v) => onNf({ ...nf, tomador: v })} disabled={desabilitado}>
                <SelectTrigger id={`${id}-tomador`} aria-label="CNPJ tomador" className="h-8 px-2 font-mono text-[11px]">
                  <SelectValue placeholder="Selecione">{tomador ? formatarCnpjTomador(tomador.cnpj) : "Selecione"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {tomadores.map((t) => (
                    <SelectItem key={t.id} value={t.id} className="text-xs">
                      {t.nome} · <span className="font-mono">{formatarCnpjTomador(t.cnpj)}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Campo>
          </div>
          {nf.valor != null && base > 0 && Math.abs(nf.valor - base) > 0.004 && (
            <p className="text-[11.5px] font-medium text-california-red">
              O valor da NF ({brl(nf.valor)}) difere do valor a pagar ({brl(base)}).
            </p>
          )}
          {Object.values(nf.retidas).some((a) => (a ?? 0) > 0) && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] leading-snug text-amber-900">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
              <span>
                <b className="font-semibold">A NF destaca retenção na fonte:</b> {textoDasRetidas(nf.retidas, base)}. A
                aprovação já abre com ela; o banco paga o líquido.
              </span>
            </div>
          )}
        </>
      )}
    </div>
  );
}
