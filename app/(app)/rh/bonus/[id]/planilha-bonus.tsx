"use client";

import * as React from "react";
import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { editarLinhaBonus, removerLinhaBonus } from "./actions";
import type { BonusLinha, BonusLinhaStatus } from "@/lib/types";

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

interface Props {
  linhas: BonusLinha[];
  editavel: boolean;
  folhaId: string;
}

export function PlanilhaBonus({ linhas, editavel, folhaId }: Props) {
  const router = useRouter();

  const totalBruto = linhas.reduce((acc, l) => acc + Number(l.valor_bruto), 0);

  if (linhas.length === 0) {
    return (
      <div className="rounded-2xl border border-border bg-card p-10 text-center">
        <p className="text-sm text-muted-foreground">
          Nenhum colaborador nesta folha ainda.{" "}
          {editavel && 'Use o botão "Adicionar colaborador" para começar.'}
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-border bg-card shadow-soft overflow-hidden">
      <div className="relative overflow-x-auto">
        <table className="table-fixed w-full text-sm">
          {/* colgroup com 8 colunas conforme CLAUDE.md § Planilhas */}
          <colgroup>
            <col style={{ width: 40 }} />   {/* checkbox — reservado para Task 8 */}
            <col style={{ width: 320 }} />  {/* Colaborador */}
            <col style={{ width: 120 }} />  {/* Tipo */}
            <col style={{ width: 140 }} />  {/* Salário snapshot */}
            <col style={{ width: 120 }} />  {/* Multiplicador */}
            <col style={{ width: 140 }} />  {/* Valor bruto */}
            <col style={{ width: 120 }} />  {/* Status */}
            <col style={{ width: 80 }} />   {/* Ação */}
          </colgroup>

          <thead>
            <tr className="border-b border-border bg-muted/40">
              {/* checkbox — desativado (Task 8) */}
              <th className="w-10 px-3 py-3" />
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Colaborador
              </th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Tipo
              </th>
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Salário snapshot
              </th>
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Multiplicador
              </th>
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Valor bruto
              </th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Status
              </th>
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Ação
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-border">
            {linhas.map((linha) => (
              <LinhaBonus
                key={linha.id}
                linha={linha}
                editavel={editavel && linha.status === "rascunho"}
                onAtualizar={() => router.refresh()}
              />
            ))}
          </tbody>

          <tfoot>
            <tr className="border-t-2 border-border bg-muted/20">
              <td className="px-3 py-3" />
              <td
                colSpan={4}
                className="px-4 py-3 text-sm font-semibold text-muted-foreground"
              >
                Total ({linhas.length} {linhas.length === 1 ? "colaborador" : "colaboradores"})
              </td>
              <td className="px-4 py-3 text-right text-sm font-bold tabular-nums text-california-red">
                {brl.format(totalBruto)}
              </td>
              <td colSpan={2} className="px-4 py-3" />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// LinhaBonus — uma linha da planilha
// ---------------------------------------------------------------------------

function LinhaBonus({
  linha,
  editavel,
  onAtualizar,
}: {
  linha: BonusLinha;
  editavel: boolean;
  onAtualizar: () => void;
}) {
  const [multInput, setMultInput] = React.useState(
    linha.multiplicador != null ? String(Number(linha.multiplicador)) : "",
  );
  const [salvando, setSalvando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);

  async function salvarMultiplicador() {
    const valor = parseFloat(multInput);
    if (isNaN(valor) || valor <= 0) {
      setErro("Multiplicador inválido.");
      return;
    }
    setSalvando(true);
    setErro(null);
    const res = await editarLinhaBonus({
      linhaId: linha.id,
      multiplicador: valor,
    });
    setSalvando(false);
    if (!res.ok) {
      setErro(res.message);
    } else {
      onAtualizar();
    }
  }

  return (
    <tr className="group transition-colors hover:bg-muted/30">
      {/* Checkbox placeholder — Task 8 */}
      <td className="w-10 px-3 py-3">
        <div className="h-4 w-4 rounded border border-border bg-muted/50 opacity-40" />
      </td>

      {/* Colaborador */}
      <td className="px-4 py-3">
        <TruncateTooltip
          text={linha.snapshot_nome}
          linhas={2}
          className="text-sm font-medium text-foreground"
        />
        {linha.snapshot_funcao && (
          <TruncateTooltip
            text={linha.snapshot_funcao}
            className="mt-0.5 text-xs text-muted-foreground"
          />
        )}
      </td>

      {/* Tipo */}
      <td className="px-4 py-3">
        <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {tipoLabel(linha.snapshot_tipo_contratacao)}
        </span>
      </td>

      {/* Salário snapshot */}
      <td className="px-4 py-3 text-right tabular-nums text-sm text-muted-foreground">
        {brl.format(Number(linha.snapshot_salario))}
      </td>

      {/* Multiplicador — editável inline quando em rascunho */}
      <td className="px-4 py-3 text-right">
        {editavel ? (
          <div className="flex flex-col items-end gap-1">
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={multInput}
              onChange={(e) => {
                setMultInput(e.target.value);
                setErro(null);
              }}
              onBlur={salvarMultiplicador}
              disabled={salvando}
              className="w-24 rounded-md border border-input bg-background px-2 py-1 text-right text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
              aria-label="Multiplicador"
            />
            {erro && (
              <span className="text-[11px] text-destructive leading-tight">{erro}</span>
            )}
          </div>
        ) : (
          <span className="tabular-nums text-sm text-muted-foreground">
            {linha.multiplicador != null ? Number(linha.multiplicador).toFixed(2) : "—"}
          </span>
        )}
      </td>

      {/* Valor bruto */}
      <td className="px-4 py-3 text-right">
        <span className="tabular-nums text-sm font-semibold text-foreground">
          {brl.format(Number(linha.valor_bruto))}
        </span>
      </td>

      {/* Status */}
      <td className="px-4 py-3">
        <StatusBadge status={linha.status} />
      </td>

      {/* Ação */}
      <td className="px-4 py-3 text-right">
        {editavel && (
          <ConfirmarRemocaoButton linhaId={linha.id} nome={linha.snapshot_nome} />
        )}
      </td>
    </tr>
  );
}

// ---------------------------------------------------------------------------
// Confirmar remoção
// ---------------------------------------------------------------------------

function ConfirmarRemocaoButton({
  linhaId,
  nome,
}: {
  linhaId: string;
  nome: string;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [removendo, setRemovendo] = React.useState(false);

  async function handleRemover() {
    setRemovendo(true);
    const res = await removerLinhaBonus({ linhaId });
    setRemovendo(false);
    if (res.ok) {
      setOpen(false);
      router.refresh();
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={removendo}
        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
        title="Remover linha"
      >
        <Trash2 className="h-4 w-4" />
        <span className="sr-only">Remover</span>
      </button>
      <ConfirmDialog
        open={open}
        onOpenChange={(o) => !removendo && setOpen(o)}
        title="Remover colaborador"
        description={`Deseja remover ${nome} desta folha de bônus? Esta ação não pode ser desfeita.`}
        confirmLabel="Remover"
        variant="destructive"
        pending={removendo}
        onConfirm={handleRemover}
      />
    </>
  );
}

// ---------------------------------------------------------------------------
// StatusBadge
// ---------------------------------------------------------------------------

function StatusBadge({ status }: { status: BonusLinhaStatus }) {
  const cfg: Record<BonusLinhaStatus, { label: string; classes: string }> = {
    rascunho: {
      label: "Rascunho",
      classes: "bg-muted text-muted-foreground",
    },
    enviada: {
      label: "Enviada",
      classes: "bg-blue-100 text-blue-700",
    },
    aprovada: {
      label: "Aprovada",
      classes: "bg-emerald-100 text-emerald-700",
    },
    paga: {
      label: "Paga",
      classes: "bg-emerald-100 text-emerald-800",
    },
    devolvida: {
      label: "Devolvida",
      classes: "bg-amber-100 text-amber-800",
    },
  };

  const { label, classes } = cfg[status] ?? { label: status, classes: "bg-muted text-muted-foreground" };

  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${classes}`}
    >
      {label}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function tipoLabel(tipo: string): string {
  switch (tipo) {
    case "pj":
      return "PJ";
    case "mei":
      return "MEI";
    default:
      return tipo.toUpperCase();
  }
}
