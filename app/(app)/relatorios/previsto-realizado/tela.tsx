"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import type { Empresa } from "@/lib/types";
import { Checkbox } from "@/components/ui/checkbox";
import { MultiSelectEmpresas } from "@/components/ui/multi-select-empresas";
import { MultiSelectRegionais } from "@/components/ui/multi-select-regionais";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { chaveMes, MESES, montarTabela, type Lado, type LinhaDoAno } from "@/lib/relatorios/previsto-realizado";
import type { DadosDoAno, LinhasCompactas } from "./carregar";
import { TabelaPrevistoRealizado, type Medida, type Visao } from "./tabela";
import { TitulosDrawer, type Alvo } from "./titulos-drawer";

function Segmentos<T extends string>({ rotulo, valor, opcoes, onChange }: { rotulo: string; valor: T; opcoes: { v: T; l: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={rotulo} className="inline-flex h-10 items-center gap-0.5 rounded-lg bg-muted p-1">
      {opcoes.map((o) => (
        <button
          key={o.v}
          type="button"
          aria-pressed={o.v === valor}
          onClick={() => onChange(o.v)}
          className={cn(
            "inline-flex h-8 items-center whitespace-nowrap rounded-md px-3 text-sm font-medium transition-colors",
            o.v === valor ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.l}
        </button>
      ))}
    </div>
  );
}

/** O inverso de `compactar`, em carregar.ts. */
function expandir({ chaves, linhas }: LinhasCompactas): LinhaDoAno[] {
  return linhas.map(([mes, subtipo, tipo, lado, empresa, regional, realizado, realizar, atraso]) => ({
    mes: chaves[mes]!,
    subtipo_id: chaves[subtipo],
    tipo_id: chaves[tipo],
    lado: (lado === 0 ? "entrada" : "saida") as Lado,
    empresa_id: chaves[empresa],
    regional_id: chaves[regional],
    realizado,
    realizar,
    atraso,
  }));
}

const nomeDaVersao = (numero: number) => (numero === 0 ? "Original" : `Revisado ${numero}`);

export function TelaPrevistoRealizado({
  plano, compactas, orcamento, versoes, versaoId, regionais, rateio, justificativas, ano, anos, hoje, empresas,
}: DadosDoAno & { ano: number; anos: number[]; hoje: string; empresas: Empresa[] }) {
  const router = useRouter();
  const [indo, startTransition] = React.useTransition();
  const [mes, setMes] = React.useState(Number(hoje.slice(5, 7)));
  const [visao, setVisao] = React.useState<Visao>("mes");
  const [medida, setMedida] = React.useState<Medida>("tendencia");
  const [soComMovimento, setSoComMovimento] = React.useState(true);
  const [empresasDoFiltro, setEmpresasDoFiltro] = React.useState<string[]>([]);
  const [regionaisDoFiltro, setRegionaisDoFiltro] = React.useState<string[]>([]);
  const [alvo, setAlvo] = React.useState<Alvo | null>(null);

  const ir = (novoAno: number, versao?: string) =>
    startTransition(() => router.push(`/relatorios/previsto-realizado?ano=${novoAno}${versao ? `&versao=${versao}` : ""}`, { scroll: false }));

  const linhas = React.useMemo(() => expandir(compactas), [compactas]);
  const filtro = React.useMemo(() => ({ empresas: empresasDoFiltro, regionais: regionaisDoFiltro }), [empresasDoFiltro, regionaisDoFiltro]);
  const tabela = React.useMemo(() => montarTabela(linhas, orcamento, filtro, rateio), [linhas, orcamento, filtro, rateio]);
  const regionaisVisiveis = empresasDoFiltro.length ? regionais.filter((r) => r.empresa_id && empresasDoFiltro.includes(r.empresa_id)) : regionais;

  return (
    <div className={cn("space-y-5 transition-opacity", indo && "pointer-events-none opacity-60")} aria-busy={indo}>
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-4 shadow-soft">
        <Select value={String(ano)} onValueChange={(v) => ir(Number(v))}>
          <SelectTrigger aria-label="Ano" className="h-10 w-[96px]"><SelectValue /></SelectTrigger>
          <SelectContent>{anos.map((a) => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={String(mes)} onValueChange={(v) => setMes(Number(v))}>
          <SelectTrigger aria-label="Mês" className="h-10 w-[138px]"><SelectValue /></SelectTrigger>
          <SelectContent>{MESES.map((m, i) => <SelectItem key={m} value={String(i + 1)}>{m}</SelectItem>)}</SelectContent>
        </Select>
        <Segmentos rotulo="Visão" valor={visao} onChange={setVisao} opcoes={[{ v: "mes", l: "Mês" }, { v: "trimestre", l: "Trimestre" }, { v: "ano", l: "Ano" }]} />
        {visao === "ano" && (
          <Segmentos
            rotulo="O que mostrar"
            valor={medida}
            onChange={setMedida}
            opcoes={[{ v: "previsto", l: "Previsto" }, { v: "tendencia", l: "Realizado + Realizar" }, { v: "diferenca", l: "Diferença R$" }, { v: "percentual", l: "Diferença %" }]}
          />
        )}
        <MultiSelectEmpresas
          empresas={empresas}
          selecionadas={empresasDoFiltro}
          showApplyButton={false}
          onSelectionChange={(ids) => {
            setEmpresasDoFiltro(ids);
            // A regional de empresa que saiu do filtro sai junto.
            if (ids.length) setRegionaisDoFiltro((r) => r.filter((x) => ids.includes(regionais.find((g) => g.id === x)?.empresa_id ?? "")));
          }}
        />
        <MultiSelectRegionais regionais={regionaisVisiveis} selecionadas={regionaisDoFiltro} onSelectionChange={setRegionaisDoFiltro} />
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <Checkbox checked={soComMovimento} onCheckedChange={(v) => setSoComMovimento(v === true)} />
          Só com movimento
        </label>
        {versoes.length > 0 && versaoId && (
          <div className="ml-auto">
            <Select value={versaoId} onValueChange={(v) => ir(ano, v)}>
              <SelectTrigger aria-label="Versão do orçamento" className="h-10 w-[206px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                {versoes.map((v) => <SelectItem key={v.id} value={v.id}>{nomeDaVersao(v.numero)}{v.status === "fechada" ? " · fechada" : ""}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      <TabelaPrevistoRealizado
        tabela={tabela}
        plano={plano}
        ano={ano}
        mes={mes}
        visao={visao}
        medida={medida}
        // Com o previsto na tela, o filtro esconderia a categoria orçada que ainda não teve movimento.
        soComMovimento={soComMovimento && !(visao === "ano" && medida === "previsto")}
        mesCorrente={chaveMes(Number(hoje.slice(0, 4)), Number(hoje.slice(5, 7)))}
        justificativas={justificativas}
        onAbrir={setAlvo}
      />
      <p className="text-xs text-muted-foreground">
        Transferências entre contas e mútuos internos ficam fora.
        {regionaisDoFiltro.length > 0 && " O que é da empresa inteira entra na regional pelo rateio do ano."}
      </p>

      <TitulosDrawer alvo={alvo} ano={ano} filtro={filtro} rateio={rateio} regionais={regionais} onFechar={() => setAlvo(null)} />
    </div>
  );
}
