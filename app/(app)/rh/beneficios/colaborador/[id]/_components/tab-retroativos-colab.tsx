import { ArrowUpFromLine, Clock } from "lucide-react";
import type { BeneficioRetroativoRow } from "@/lib/types";
import { BotaoLancarRetroativo } from "../../../_components/botao-lancar-retroativo";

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

export function TabRetroativosColab(props: {
  colaborador: { id: string; nome: string };
  retroativos: BeneficioRetroativoRow[];
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="text-sm text-muted-foreground">
          {props.retroativos.length === 0
            ? "Sem retroativos lançados."
            : `${props.retroativos.length} retroativo${props.retroativos.length === 1 ? "" : "s"} registrado${props.retroativos.length === 1 ? "" : "s"}.`}
        </div>
        <BotaoLancarRetroativo colaboradores={[props.colaborador]} />
      </div>

      {props.retroativos.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/20 p-8 text-center">
          <ArrowUpFromLine className="mx-auto mb-3 h-6 w-6 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            Nenhum retroativo deste colaborador. Use &quot;Lançar retroativo&quot;
            quando a operadora cobrar valor retroativo em competência passada.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card shadow-soft overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Vínculo</th>
                <th className="px-4 py-3 font-medium">Ref. origem</th>
                <th className="px-4 py-3 font-medium">Cobrança</th>
                <th className="px-4 py-3 font-medium text-right">Valor</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Motivo</th>
                <th className="px-4 py-3 font-medium">Lançado em</th>
              </tr>
            </thead>
            <tbody>
              {props.retroativos.map((r) => (
                <tr
                  key={r.id}
                  className="border-t border-border hover:bg-muted/30"
                >
                  <td className="px-4 py-3">
                    {r.operadora}
                    {r.beneficio_nome && r.beneficio_nome !== r.operadora && (
                      <span className="ml-1 text-xs text-muted-foreground">
                        · {r.beneficio_nome}
                      </span>
                    )}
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
                    {r.status === "cobrado" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                        Cobrado
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                        <Clock className="h-3 w-3" />
                        Pendente
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground max-w-xs truncate" title={r.motivo}>
                    {r.motivo}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {formatarData(r.created_at)}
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
