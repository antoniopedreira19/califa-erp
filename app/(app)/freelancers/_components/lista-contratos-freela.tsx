"use client";

import * as React from "react";
import { Loader2, AlertTriangle } from "lucide-react";
import { cn, nomeCurto } from "@/lib/utils";
import { formatarCargo } from "@/lib/formatar-cargo";
import { createClient } from "@/lib/supabase/client";

/**
 * Lista crua de contratos de um freela — tabela + loading + empty. Sem header,
 * sem banner, sem footer. Usada pelo "Revisar histórico" (fluxo Nova solicitação)
 * e pela tab Histórico do popover de aprovação.
 *
 * Fonte: RPC `get_historico_contratos_freela` (SECURITY DEFINER) — passa a RLS
 * que limitaria GP aos próprios contratos.
 */

export type StatusContrato =
  | "vigente"
  | "vencendo"
  | "vencido"
  | "agendado"
  | "encerrado"
  | "sem_data"
  | "stub";

export const STATUS_META: Record<StatusContrato, { label: string; pill: string }> = {
  vigente: {
    label: "Vigente",
    pill: "bg-emerald-50 text-emerald-700 border-emerald-500/30",
  },
  vencendo: {
    label: "Vencendo",
    pill: "bg-amber-50 text-amber-700 border-amber-500/30",
  },
  vencido: {
    label: "Vencido",
    pill: "bg-california-red/10 text-california-red border-california-red/30",
  },
  agendado: {
    label: "Agendado",
    pill: "bg-violet-50 text-violet-700 border-violet-500/30",
  },
  encerrado: {
    label: "Encerrado",
    pill: "bg-muted text-muted-foreground border-border",
  },
  sem_data: {
    label: "Sem data",
    pill: "bg-sky-50 text-sky-700 border-sky-500/30",
  },
  stub: {
    label: "Pendente",
    pill: "bg-sky-50 text-sky-700 border-sky-500/30",
  },
};

export interface Contrato {
  id: string;
  nome_job: string | null;
  cargo: string | null;
  data_inicio: string | null;
  data_termino: string | null;
  status_real: boolean | null;
  arquivo_url: string | null;
  minuta_url: string | null;
  responsavel_id: string | null;
  responsavel_nome: string | null;
}

export function calcularStatus(c: Contrato): StatusContrato {
  const stub =
    !c.nome_job && !c.data_inicio && !c.arquivo_url && !c.minuta_url;
  if (stub) return "stub";

  if (c.status_real === false) return "encerrado";

  if (!c.data_inicio) return "sem_data";

  const hoje = new Date().toISOString().slice(0, 10);
  if (c.data_inicio > hoje) return "agendado";

  if (c.data_termino) {
    if (c.data_termino < hoje) return "vencido";
    const limite = new Date();
    limite.setDate(limite.getDate() + 15);
    const limiteISO = limite.toISOString().slice(0, 10);
    if (c.data_termino <= limiteISO) return "vencendo";
  }

  return "vigente";
}

export function temContratoAtivo(contratos: Contrato[]): boolean {
  return contratos.some((c) => {
    const s = calcularStatus(c);
    return (
      s === "vigente" || s === "vencendo" || s === "agendado" || s === "sem_data"
    );
  });
}

function formatarData(iso: string): string {
  return new Date(iso + "T00:00:00").toLocaleDateString("pt-BR");
}

/**
 * Hook que busca o histórico do freela e devolve contratos (sem stubs) + flags.
 * Usado quando o consumidor precisa reagir a `temAtivo` no layout (ex: banner
 * de bloqueio no fluxo Revisar histórico).
 */
export function useHistoricoContratosFreela(freelancerId: string) {
  const supabase = React.useMemo(() => createClient(), []);
  const [contratos, setContratos] = React.useState<Contrato[]>([]);
  const [carregando, setCarregando] = React.useState(true);

  React.useEffect(() => {
    let cancelado = false;
    (async () => {
      const { data } = await supabase.rpc("get_historico_contratos_freela", {
        p_freelancer_id: freelancerId,
      });
      if (cancelado) return;
      setContratos((data ?? []) as Contrato[]);
      setCarregando(false);
    })();
    return () => {
      cancelado = true;
    };
  }, [freelancerId, supabase]);

  // Esconde stubs (sem job + sem data + sem arquivo) — não é "contrato" sob a
  // perspectiva de quem revisa. Entraram só pra vincular.
  const historico = React.useMemo(
    () => contratos.filter((c) => calcularStatus(c) !== "stub"),
    [contratos],
  );

  const temAtivo = React.useMemo(
    () => temContratoAtivo(contratos),
    [contratos],
  );

  return { contratos, historico, temAtivo, carregando };
}

interface ListaProps {
  historico: Contrato[];
  carregando: boolean;
  /** Mensagem do empty state. Default: "Sem contratos anteriores". */
  mensagemVazio?: string;
  subMensagemVazio?: string;
}

export function ListaContratosFreela({
  historico,
  carregando,
  mensagemVazio = "Sem contratos anteriores",
  subMensagemVazio = "Freela cadastrado mas nunca efetivou contrato na agência.",
}: ListaProps) {
  if (carregando) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (historico.length === 0) {
    return (
      <div className="text-center py-12">
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-muted/50 mb-3">
          <AlertTriangle className="h-5 w-5 text-muted-foreground/60" />
        </div>
        <p className="text-sm text-muted-foreground">{mensagemVazio}</p>
        {subMensagemVazio && (
          <p className="text-[11px] text-muted-foreground/80 mt-1">
            {subMensagemVazio}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border bg-muted/20">
            <Th>Período</Th>
            <Th>Job</Th>
            <Th>Cargo</Th>
            <Th>Responsável</Th>
            <Th>Status</Th>
          </tr>
        </thead>
        <tbody>
          {historico.map((c) => {
            const status = calcularStatus(c);
            return (
              <tr key={c.id} className="border-b border-border last:border-0">
                <td className="px-3 py-2.5">
                  <span className="text-xs text-foreground tabular-nums">
                    {c.data_inicio ? formatarData(c.data_inicio) : "—"}
                    {c.data_termino && (
                      <>
                        <span className="text-muted-foreground/60"> → </span>
                        {formatarData(c.data_termino)}
                      </>
                    )}
                  </span>
                </td>
                <td className="px-3 py-2.5">
                  <span className="text-xs font-semibold text-foreground">
                    {c.nome_job ?? "—"}
                  </span>
                </td>
                <td className="px-3 py-2.5">
                  <span className="text-xs text-muted-foreground">
                    {c.cargo ? formatarCargo(c.cargo) : "—"}
                  </span>
                </td>
                <td className="px-3 py-2.5">
                  <span className="text-xs text-foreground">
                    {nomeCurto(c.responsavel_nome)}
                  </span>
                </td>
                <td className="px-3 py-2.5">
                  <span
                    className={cn(
                      "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider",
                      STATUS_META[status].pill,
                    )}
                  >
                    {STATUS_META[status].label}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return (
    <th className="px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
      {children}
    </th>
  );
}
