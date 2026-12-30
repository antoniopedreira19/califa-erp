"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import { formatDate } from "@/lib/utils";
import { salvarContasDaEmpresa } from "./actions";

export type EmpresaComContas = {
  id: string;
  nome: string;
  /** Nulo: usa a conta do grupo. */
  pagamentos: string | null;
  recebimentos: string | null;
  valeDesde: string | null;
  autor: string | null;
};
type Conta = { id: string; nome: string };
type DoGrupo = { pagamentos: string | null; recebimentos: string | null };

export function ContasPorEmpresa({ empresas, contas, doGrupo }: { empresas: EmpresaComContas[]; contas: Conta[]; doGrupo: DoGrupo }) {
  return (
    <div className="space-y-3">
      <div className="relative overflow-x-auto rounded-xl border border-border bg-card shadow-soft">
        <table className="w-full min-w-[860px] table-fixed text-sm">
          <colgroup>
            <col />
            <col className="w-[290px]" />
            <col className="w-[290px]" />
            <col className="w-[120px]" />
          </colgroup>
          <thead>
            <tr className="border-b border-border bg-muted/40 text-left text-[11px] uppercase tracking-wider text-muted-foreground">
              <th className="px-4 py-3 font-semibold">Empresa</th>
              <th className="px-3 py-3 font-semibold">Paga por</th>
              <th className="px-3 py-3 font-semibold">Recebe em</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {empresas.map((e) => (
              <Linha key={`${e.id}|${e.pagamentos}|${e.recebimentos}`} e={e} contas={contas} doGrupo={doGrupo} />
            ))}
            {empresas.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-10 text-center text-muted-foreground">
                  Nenhuma empresa ativa.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        A mudança vale para o que vence de hoje em diante. O que já venceu e o que já foi pago não mudam. Num título
        específico, troque a conta na própria Movimentação.
      </p>
    </div>
  );
}

function Linha({ e, contas, doGrupo }: { e: EmpresaComContas; contas: Conta[]; doGrupo: DoGrupo }) {
  const router = useRouter();
  const [pagamentos, setPagamentos] = React.useState(e.pagamentos);
  const [recebimentos, setRecebimentos] = React.useState(e.recebimentos);
  const [erro, setErro] = React.useState<string | null>(null);
  const [salvando, startTransition] = React.useTransition();
  const mudou = pagamentos !== e.pagamentos || recebimentos !== e.recebimentos;

  function salvar() {
    setErro(null);
    startTransition(async () => {
      const r = await salvarContasDaEmpresa({ empresaId: e.id, pagamentos, recebimentos });
      if (!r.ok) return setErro(r.message);
      router.refresh();
    });
  }

  return (
    <tr className="border-b border-border/60 align-top last:border-0">
      <td className="px-4 py-3">
        <TruncateTooltip text={e.nome} linhas={2} className="font-semibold" />
        <p className="mt-0.5 text-xs text-muted-foreground">
          {e.valeDesde ? `Desde ${formatDate(e.valeDesde)}${e.autor ? `, por ${e.autor}` : ""}` : "Usa as contas do grupo"}
        </p>
        {erro && <p className="mt-1 text-xs font-medium text-california-red">{erro}</p>}
      </td>
      <td className="px-3 py-3">
        <Escolha rotulo={`${e.nome} paga por`} valor={pagamentos} contas={contas} grupo={doGrupo.pagamentos} onMudar={setPagamentos} desligado={salvando} />
      </td>
      <td className="px-3 py-3">
        <Escolha rotulo={`${e.nome} recebe em`} valor={recebimentos} contas={contas} grupo={doGrupo.recebimentos} onMudar={setRecebimentos} desligado={salvando} />
      </td>
      <td className="px-3 py-3 text-right">
        {mudou || salvando ? (
          <Button size="sm" onClick={salvar} disabled={salvando}>
            {salvando ? "Salvando…" : "Salvar"}
          </Button>
        ) : (
          e.valeDesde && (
            <span className="inline-flex h-9 items-center gap-1.5 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" /> Salvo
            </span>
          )
        )}
      </td>
    </tr>
  );
}

function Escolha({ rotulo, valor, contas, grupo, onMudar, desligado }: { rotulo: string; valor: string | null; contas: Conta[]; grupo: string | null; onMudar: (v: string | null) => void; desligado: boolean }) {
  return (
    <Select value={valor ?? "grupo"} onValueChange={(v) => onMudar(v === "grupo" ? null : v)} disabled={desligado}>
      <SelectTrigger aria-label={rotulo}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="grupo">{grupo ? `${grupo} (do grupo)` : "Sem conta padrão"}</SelectItem>
        {contas.map((c) => (
          <SelectItem key={c.id} value={c.id}>
            {c.nome}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
