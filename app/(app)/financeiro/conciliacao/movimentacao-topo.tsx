"use client";

/** Decisão 370: a conta e o período da Movimentação. A aplicação automática
 *  não aparece na lista: ela é parte da corrente. No OFX (decisão 375) vai só a
 *  conta, com as aplicações: o extrato é de cada uma, e o dia se escolhe lá. */
import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { format } from "date-fns";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import { cn } from "@/lib/utils";
import { faixaDoPeriodo } from "./hub-periodo";
import { lembrarConta } from "./ultima-conta";

export interface ContaDoTopo {
  id: string;
  nome: string;
  banco: string;
  agenciaConta: string | null;
  empresaContabil: string;
  /** As contas mais usadas vêm primeiro na empresa, nesta ordem. */
  principal: number | null;
}

/** A cor de cada banco, para reconhecer a conta de relance. */
const MARCA: Record<string, string> = {
  Santander: "bg-[#cc0000] text-white",
  "Banco do Brasil": "bg-[#f9dd16] text-[#1d3c8f]",
  "Banco do Brasil Americas": "bg-[#1d3c8f] text-white",
  Bradesco: "bg-[#b5122e] text-white",
  XP: "bg-[#1a1a1a] text-white",
  Paypal: "bg-[#003087] text-white",
  Flash: "bg-[#d6176b] text-white",
};
const sigla = (banco: string) =>
  banco
    .split(/\s+/)
    .filter((p) => p.length > 2)
    .map((p) => p[0].toUpperCase())
    .join("")
    .slice(0, 3);

function periodos(): Array<{ chave: string; rotulo: string; de: string; ate: string }> {
  const hoje = hojeEmSaoPauloIso();
  const [a, m, d] = hoje.split("-").map(Number);
  const quinze = new Date(Date.UTC(a, m - 1, d - 14)).toISOString().slice(0, 10);
  return [
    { chave: "mes", rotulo: "Mês atual", ...faixaDoPeriodo("mes") },
    { chave: "anterior", rotulo: "Mês anterior", ...faixaDoPeriodo("anterior") },
    { chave: "15d", rotulo: "Últimos 15 dias", de: quinze, ate: hoje },
    { chave: "90d", rotulo: "Últimos 90 dias", ...faixaDoPeriodo("90d") },
  ];
}

export function TopoDaMovimentacao({
  contas,
  conta,
  contaALembrar,
  comPeriodo,
  de,
  ate,
}: {
  contas: ContaDoTopo[];
  conta: ContaDoTopo;
  /** A corrente, quando a conta aberta é a aplicação automática dela. */
  contaALembrar: string;
  comPeriodo: boolean;
  de: string;
  ate: string;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [isPending, startTransition] = React.useTransition();
  const opcoes = periodos();
  const doPeriodo = opcoes.find((p) => p.de === de && p.ate === ate)?.chave ?? "datas";
  // A entrada reabre o OFX e a Movimentação nesta conta.
  React.useEffect(() => lembrarConta(contaALembrar), [contaALembrar]);
  const [datas, setDatas] = React.useState(doPeriodo === "datas");
  const escolhido = datas ? "datas" : doPeriodo;

  function ir(patch: Record<string, string>) {
    const q = new URLSearchParams(params.toString());
    q.delete("pag");
    q.delete("informar");
    q.delete("highlight");
    Object.entries(patch).forEach(([k, v]) => q.set(k, v));
    startTransition(() => router.push(`/financeiro/conciliacao?${q.toString()}`));
  }
  const itens = contas
    .slice()
    .sort((a, b) => a.empresaContabil.localeCompare(b.empresaContabil, "pt-BR") || (a.principal ?? 99) - (b.principal ?? 99) || a.nome.localeCompare(b.nome, "pt-BR"))
    .map((c) => ({ value: c.id, label: c.nome, grupo: c.empresaContabil, descricao: [c.banco, c.agenciaConta && `Ag. ${c.agenciaConta.replace(" / ", " · Conta ")}`].filter(Boolean).join(" · ") }));

  return (
    <div aria-busy={isPending || undefined} className={cn("flex flex-wrap items-end gap-4 transition-opacity", isPending && "opacity-60")}>
      <span className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-sm font-bold ${MARCA[conta.banco] ?? "bg-muted text-foreground"}`} aria-hidden>
        {sigla(conta.banco)}
      </span>
      <div className="w-[360px] space-y-1">
        <span className="block text-xs text-muted-foreground">Conta</span>
        <Combobox items={itens} value={conta.id} onChange={(v) => v && ir({ conta: v })} ariaLabel="Conta" buscaPlaceholder="Buscar conta ou banco" className="h-10 border-border font-medium" />
      </div>
      {comPeriodo && (
      <div className="w-[190px] space-y-1">
        <span className="block text-xs text-muted-foreground">Período</span>
        <Select
          value={escolhido}
          onValueChange={(v) => {
            const p = opcoes.find((x) => x.chave === v);
            setDatas(!p);
            if (p) ir({ de: p.de, ate: p.ate });
          }}
        >
          <SelectTrigger className="h-10 bg-white" aria-label="Período">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {opcoes.map((p) => (
              <SelectItem key={p.chave} value={p.chave}>
                {p.rotulo}
              </SelectItem>
            ))}
            <SelectItem value="datas">Escolher datas</SelectItem>
          </SelectContent>
        </Select>
      </div>
      )}
      {comPeriodo && escolhido === "datas" && (
        <>
          <div className="space-y-1">
            <span className="block text-xs text-muted-foreground">De</span>
            <DatePicker name="de" value={de} onDateChange={(d) => d && ir({ de: format(d, "yyyy-MM-dd") })} />
          </div>
          <div className="space-y-1">
            <span className="block text-xs text-muted-foreground">Até</span>
            <DatePicker name="ate" value={ate} onDateChange={(d) => d && ir({ ate: format(d, "yyyy-MM-dd") })} />
          </div>
        </>
      )}
    </div>
  );
}
