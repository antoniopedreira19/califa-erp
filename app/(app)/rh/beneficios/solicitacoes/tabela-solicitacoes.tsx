"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ClipboardList } from "lucide-react";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import type { SolicitacaoBeneficioLista, SolicitacaoBeneficioStatus } from "@/lib/types";
import { ModalDetalheSolicitacaoBeneficio } from "./modal-detalhe-solicitacao-beneficio";

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------

type FiltroStatus = "todas" | SolicitacaoBeneficioStatus;

// ---------------------------------------------------------------------------
// Dados de filtro
// ---------------------------------------------------------------------------

const FILTROS: Array<{ key: FiltroStatus; label: string; cor: string }> = [
  { key: "todas", label: "Todas", cor: "bg-muted text-muted-foreground" },
  { key: "pendente", label: "Pendentes", cor: "bg-amber-100 text-amber-900" },
  { key: "aprovada", label: "Aprovadas", cor: "bg-emerald-100 text-emerald-800" },
  { key: "recusada", label: "Recusadas", cor: "bg-rose-100 text-rose-800" },
  { key: "cancelada", label: "Canceladas", cor: "bg-slate-100 text-slate-500" },
];

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

type Props = {
  solicitacoes: SolicitacaoBeneficioLista[];
};

// ---------------------------------------------------------------------------
// Componente principal
// ---------------------------------------------------------------------------

export function TabelaSolicitacoes({ solicitacoes }: Props) {
  const router = useRouter();
  const [filtro, setFiltro] = React.useState<FiltroStatus>("todas");
  const [selecionada, setSelecionada] =
    React.useState<SolicitacaoBeneficioLista | null>(null);

  // Contagens por status para os chips
  const contagens = React.useMemo(() => {
    const m: Record<FiltroStatus, number> = {
      todas: solicitacoes.length,
      pendente: 0,
      aprovada: 0,
      recusada: 0,
      cancelada: 0,
    };
    for (const s of solicitacoes) {
      m[s.status] = (m[s.status] ?? 0) + 1;
    }
    return m;
  }, [solicitacoes]);

  const filtradas = React.useMemo(
    () =>
      filtro === "todas"
        ? solicitacoes
        : solicitacoes.filter((s) => s.status === filtro),
    [solicitacoes, filtro],
  );

  if (solicitacoes.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <ClipboardList className="h-12 w-12 text-muted-foreground mb-3" />
        <p className="text-base font-medium">Nenhuma solicitação registrada</p>
        <p className="text-sm text-muted-foreground mt-1">
          Quando um colaborador solicitar um benefício, o pedido aparecerá aqui.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Chips de filtro por status */}
      <div className="flex flex-wrap items-center gap-1.5">
        {FILTROS.map((f) => {
          const ativo = filtro === f.key;
          const count = contagens[f.key] ?? 0;
          return (
            <button
              key={f.key}
              type="button"
              onClick={() => setFiltro(f.key)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                ativo
                  ? "border-california-red bg-california-red text-white"
                  : `border-border ${f.cor} hover:brightness-95`
              }`}
            >
              {f.label}
              <span
                className={`inline-flex items-center justify-center min-w-[18px] rounded-full px-1 text-[10px] font-semibold ${
                  ativo ? "bg-white/20 text-white" : "bg-white/60"
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Resultado vazio após filtro */}
      {filtradas.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-muted/30 p-10 text-center">
          <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-muted/50">
            <ClipboardList className="h-5 w-5 text-muted-foreground" />
          </div>
          <p className="text-sm font-medium text-foreground">
            Nenhuma solicitação encontrada
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Ajuste os filtros para ver outros pedidos.
          </p>
        </div>
      ) : (
        <div className="relative overflow-x-auto rounded-2xl border border-border bg-white shadow-soft">
          <table className="w-full table-fixed text-xs">
            <colgroup>
              <col style={{ width: "340px" }} />
              <col style={{ width: "280px" }} />
              <col style={{ width: "80px" }} />
              <col style={{ width: "110px" }} />
              <col style={{ width: "120px" }} />
            </colgroup>
            <thead className="bg-muted/20 border-b border-border">
              <tr>
                <Th>Colaborador</Th>
                <Th>Plano</Th>
                <Th align="center"># Dep.</Th>
                <Th>Pedido em</Th>
                <Th align="center">Status</Th>
              </tr>
            </thead>
            <tbody>
              {filtradas.map((row) => (
                <LinhaSolicitacao
                  key={row.id}
                  row={row}
                  onAbrir={() => setSelecionada(row)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal de detalhe */}
      {selecionada && (
        <ModalDetalheSolicitacaoBeneficio
          row={selecionada}
          onFechar={() => setSelecionada(null)}
          onSucesso={() => {
            setSelecionada(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Linha da tabela
// ---------------------------------------------------------------------------

function LinhaSolicitacao({
  row,
  onAbrir,
}: {
  row: SolicitacaoBeneficioLista;
  onAbrir: () => void;
}) {
  const pedidoEm = row.created_at
    ? new Date(row.created_at).toLocaleDateString("pt-BR")
    : "—";

  return (
    <tr
      role="button"
      tabIndex={0}
      onClick={onAbrir}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onAbrir();
        }
      }}
      className="border-b border-border last:border-b-0 hover:bg-california-red/[0.02] transition-colors cursor-pointer"
    >
      <Td>
        <TruncateTooltip
          text={row.colaborador_nome}
          linhas={2}
          className="font-semibold text-foreground text-sm uppercase"
        />
      </Td>
      <Td>
        <TruncateTooltip
          text={row.beneficio_nome}
          linhas={2}
          className="text-xs text-foreground"
        />
        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
          <p className="text-[11px] text-muted-foreground uppercase tracking-wider">
            {tipoLabel(row.beneficio_tipo)}
          </p>
          <ChipTipoSolicitacao tipo={row.tipo} />
        </div>
      </Td>
      <Td align="center">
        <span className="text-sm font-semibold text-foreground">
          {row.qtde_dependentes > 0 ? row.qtde_dependentes : "—"}
        </span>
      </Td>
      <Td>
        <span className="text-xs text-muted-foreground">{pedidoEm}</span>
      </Td>
      <Td align="center">
        <ChipStatus status={row.status} />
      </Td>
    </tr>
  );
}

// ---------------------------------------------------------------------------
// Helpers de tabela
// ---------------------------------------------------------------------------

function Th({
  children,
  align = "left",
}: {
  children: React.ReactNode;
  align?: "left" | "center" | "right";
}) {
  const alignCls =
    align === "right"
      ? "text-right"
      : align === "center"
        ? "text-center"
        : "text-left";
  return (
    <th
      className={`px-4 py-2.5 ${alignCls} text-[10px] font-semibold uppercase tracking-wider text-muted-foreground`}
    >
      {children}
    </th>
  );
}

function Td({
  children,
  align = "left",
}: {
  children: React.ReactNode;
  align?: "left" | "center" | "right";
}) {
  const alignCls =
    align === "right"
      ? "text-right"
      : align === "center"
        ? "text-center"
        : "text-left";
  return <td className={`px-4 py-3 align-middle ${alignCls}`}>{children}</td>;
}

// ---------------------------------------------------------------------------
// Chip de status
// ---------------------------------------------------------------------------

function ChipStatus({ status }: { status: SolicitacaoBeneficioStatus }) {
  const map: Record<
    SolicitacaoBeneficioStatus,
    { label: string; cls: string; dot: string }
  > = {
    pendente: {
      label: "Pendente",
      cls: "bg-amber-100 text-amber-900",
      dot: "bg-amber-500",
    },
    aprovada: {
      label: "Aprovada",
      cls: "bg-emerald-100 text-emerald-800",
      dot: "bg-emerald-500",
    },
    recusada: {
      label: "Recusada",
      cls: "bg-rose-100 text-rose-800",
      dot: "bg-rose-500",
    },
    cancelada: {
      label: "Cancelada",
      cls: "bg-slate-100 text-slate-500",
      dot: "bg-slate-400",
    },
  };
  const info = map[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${info.cls}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${info.dot}`} />
      {info.label}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Chip do tipo de solicitação (plano novo × adicionar dep)
// ---------------------------------------------------------------------------

function ChipTipoSolicitacao({ tipo }: { tipo: SolicitacaoBeneficioLista["tipo"] }) {
  if (tipo === "adicionar_dependente") {
    return (
      <span className="inline-flex items-center rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-violet-800">
        Incluir dependente
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-800">
      Plano novo
    </span>
  );
}

// ---------------------------------------------------------------------------
// Helpers visuais
// ---------------------------------------------------------------------------

function tipoLabel(tipo: string): string {
  if (tipo === "saude") return "Saúde";
  if (tipo === "dental") return "Odontológico";
  return tipo;
}
