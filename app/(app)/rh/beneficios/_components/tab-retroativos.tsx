import Link from "next/link";
import { ArrowUpFromLine, Clock, Info } from "lucide-react";
import type { BeneficioRetroativoRow } from "@/lib/types";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import { BotaoLancarRetroativo } from "./botao-lancar-retroativo";

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const NOMES_MES_CURTO = [
  "jan", "fev", "mar", "abr", "mai", "jun",
  "jul", "ago", "set", "out", "nov", "dez",
];

function labelCompetencia(ano: number, mes: number): string {
  return `${NOMES_MES_CURTO[mes - 1]}/${String(ano).slice(-2)}`;
}

function formatarData(iso: string): string {
  const d = new Date(iso);
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${d.getFullYear()}`;
}

export function TabRetroativos(props: {
  ano: number;
  retroativos: BeneficioRetroativoRow[];
  anosDisponiveis: number[];
  colaboradoresPicker: Array<{ id: string; nome: string }>;
}) {
  const anoAtual = new Date().getFullYear();
  const anosOpcoes = Array.from(
    new Set([anoAtual, anoAtual - 1, ...props.anosDisponiveis, props.ano]),
  ).sort((a, b) => b - a);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <label htmlFor="ano-retroativo" className="text-sm text-muted-foreground">
            Ano:
          </label>
          <SeletorAno ano={props.ano} opcoes={anosOpcoes} />
        </div>
        <BotaoLancarRetroativo colaboradores={props.colaboradoresPicker} />
      </div>

      {props.retroativos.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/20 p-8 text-center">
          <ArrowUpFromLine className="mx-auto mb-3 h-6 w-6 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            Nenhum retroativo lançado em {props.ano}. Use &quot;Lançar retroativo&quot;
            para registrar uma cobrança retroativa de operadora.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card shadow-soft relative overflow-x-auto">
          <table className="table-fixed w-full text-sm">
            <colgroup>
              <col className="w-[260px]" />
              <col className="w-[220px]" />
              <col className="w-[80px]" />
              <col className="w-[90px]" />
              <col className="w-[110px]" />
              <col className="w-[100px]" />
              <col className="w-[110px]" />
              <col className="w-[160px]" />
            </colgroup>
            <thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Colaborador</th>
                <th className="px-4 py-3 font-medium">Vínculo</th>
                <th className="px-4 py-3 font-medium">Ref. origem</th>
                <th className="px-4 py-3 font-medium">Cobrança</th>
                <th className="px-4 py-3 font-medium text-right">Valor</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Lançado em</th>
                <th className="px-4 py-3 font-medium">Por</th>
              </tr>
            </thead>
            <tbody>
              {props.retroativos.map((r) => (
                <tr
                  key={r.id}
                  className="border-t border-border transition-colors hover:bg-muted/30"
                >
                  <td className="px-4 py-3">
                    <Link
                      href={`/rh/beneficios/colaborador/${r.colaborador_id}?tab=retroativos`}
                      prefetch={false}
                      className="block font-medium text-foreground hover:text-california-red"
                    >
                      <TruncateTooltip text={r.colaborador_nome} linhas={2} />
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    <TruncateTooltip
                      text={
                        r.beneficio_nome && r.beneficio_nome !== r.operadora
                          ? `${r.operadora} · ${r.beneficio_nome}`
                          : r.operadora
                      }
                      linhas={2}
                    />
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {labelCompetencia(r.competencia_origem_ano, r.competencia_origem_mes)}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {labelCompetencia(r.competencia_cobranca_ano, r.competencia_cobranca_mes)}
                  </td>
                  <td className="px-4 py-3 text-right font-medium tabular-nums">
                    {brl.format(r.valor)}
                  </td>
                  <td className="px-4 py-3">
                    <ChipStatusRetro status={r.status} />
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {formatarData(r.created_at)}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {r.created_by_nome ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function ChipStatusRetro(props: {
  status: "pendente" | "cobrado" | "informativo";
}) {
  if (props.status === "cobrado") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
        Cobrado
      </span>
    );
  }
  if (props.status === "informativo") {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-700"
        title="Vínculo 100% CLT — não cai na folha PJ do sistema. O desconto é feito pela contabilidade na folha CLT."
      >
        <Info className="h-3 w-3" />
        Informativo
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-700">
      <Clock className="h-3 w-3" />
      Pendente
    </span>
  );
}

function SeletorAno(props: { ano: number; opcoes: number[] }) {
  return (
    <div className="flex gap-1">
      {props.opcoes.map((a) => {
        const params = new URLSearchParams();
        params.set("tab", "retroativos");
        params.set("anoRetroativo", String(a));
        return (
          <Link
            key={a}
            href={`/rh/beneficios?${params.toString()}`}
            prefetch={false}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              a === props.ano
                ? "bg-california-red text-white"
                : "bg-background border border-border text-muted-foreground hover:bg-muted"
            }`}
          >
            {a}
          </Link>
        );
      })}
    </div>
  );
}
