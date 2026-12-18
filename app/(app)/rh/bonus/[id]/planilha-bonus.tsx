"use client";

import * as React from "react";
import { AlertCircle, Loader2, Search, Send, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { editarLinhaBonus, removerLinhaBonus, enviarLinhasBonus } from "./actions";
import type { BonusLinha, BonusLinhaStatus } from "@/lib/types";

const TODOS = "__all__";

function normalizar(texto: string): string {
  return texto.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
}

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

  // Filtros
  const [busca, setBusca] = React.useState("");
  const [filtroTipo, setFiltroTipo] = React.useState<string>(TODOS);
  const [filtroStatus, setFiltroStatus] = React.useState<string>(TODOS);

  const tiposDisponiveis = React.useMemo(() => {
    const set = new Set<string>();
    for (const l of linhas) set.add(l.snapshot_tipo_contratacao);
    return Array.from(set).sort();
  }, [linhas]);

  const statusDisponiveis = React.useMemo(() => {
    const set = new Set<BonusLinhaStatus>();
    for (const l of linhas) set.add(l.status);
    return Array.from(set);
  }, [linhas]);

  const linhasFiltradas = React.useMemo(() => {
    const buscaNorm = normalizar(busca);
    return linhas.filter((l) => {
      if (filtroTipo !== TODOS && l.snapshot_tipo_contratacao !== filtroTipo) return false;
      if (filtroStatus !== TODOS && l.status !== filtroStatus) return false;
      if (buscaNorm && !normalizar(l.snapshot_nome).includes(buscaNorm)) return false;
      return true;
    });
  }, [linhas, busca, filtroTipo, filtroStatus]);

  const temFiltro = busca !== "" || filtroTipo !== TODOS || filtroStatus !== TODOS;

  function limparFiltros() {
    setBusca("");
    setFiltroTipo(TODOS);
    setFiltroStatus(TODOS);
  }

  // linhasRascunhoTodas: pra pruning de seleção quando a folha muda (manter
  // seleções mesmo com filtro aplicado). linhasRascunhoVisiveis: pra master
  // checkbox e botão "selecionar todas" só agirem sobre o que tá visível.
  const linhasRascunhoTodas = linhas.filter((l) => l.status === "rascunho");
  const linhasRascunhoVisiveis = linhasFiltradas.filter((l) => l.status === "rascunho");
  const totalBruto = linhas.reduce((acc, l) => acc + Number(l.valor_bruto), 0);

  // Seleção: Set de IDs de linhas rascunho selecionadas
  const [selecionados, setSelecionados] = React.useState<Set<string>>(new Set());

  // Envio
  const [enviando, setEnviando] = React.useState(false);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [resumoEnvio, setResumoEnvio] = React.useState<string | null>(null);

  // Resetar seleção quando as linhas da folha mudam (ex: refresh após envio).
  // Usa TODAS as linhas da folha, não as filtradas, pra não perder seleção
  // quando o filtro esconde temporariamente uma linha selecionada.
  React.useEffect(() => {
    setSelecionados((prev) => {
      const idsValidos = new Set(linhasRascunhoTodas.map((l) => l.id));
      const next = new Set<string>();
      for (const id of prev) {
        if (idsValidos.has(id)) next.add(id);
      }
      return next;
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linhas]);

  // Master checkbox reflete estado das linhas VISÍVEIS (coerente com o filtro).
  const todasRascunhoSelecionadas =
    linhasRascunhoVisiveis.length > 0 &&
    linhasRascunhoVisiveis.every((l) => selecionados.has(l.id));
  const algumaRascunhoSelecionada =
    linhasRascunhoVisiveis.some((l) => selecionados.has(l.id)) && !todasRascunhoSelecionadas;

  function alternarTodas() {
    if (todasRascunhoSelecionadas) {
      // Desmarca apenas as visíveis — preserva seleção fora do filtro.
      setSelecionados((prev) => {
        const next = new Set(prev);
        for (const l of linhasRascunhoVisiveis) next.delete(l.id);
        return next;
      });
    } else {
      // Adiciona as visíveis à seleção existente.
      setSelecionados((prev) => {
        const next = new Set(prev);
        for (const l of linhasRascunhoVisiveis) next.add(l.id);
        return next;
      });
    }
  }

  function alternarLinha(id: string) {
    setSelecionados((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const idsSelecionados = Array.from(selecionados);
  const nSelecionados = idsSelecionados.length;
  const totalSelecionado = linhas
    .filter((l) => selecionados.has(l.id))
    .reduce((acc, l) => acc + Number(l.valor_bruto), 0);

  async function handleEnviar() {
    if (nSelecionados === 0 || enviando) return;
    setEnviando(true);
    setResumoEnvio(null);
    const res = await enviarLinhasBonus({ folhaId, linhaIds: idsSelecionados });
    setEnviando(false);
    setConfirmOpen(false);
    if (!res.ok) {
      setResumoEnvio(`Erro: ${res.message}`);
      return;
    }
    const msgEnviadas = `${res.enviadas.length} ${res.enviadas.length === 1 ? "linha enviada" : "linhas enviadas"} ao financeiro.`;
    const msgRejeitadas =
      res.rejeitadas.length > 0
        ? ` ${res.rejeitadas.length} rejeitada${res.rejeitadas.length > 1 ? "s" : ""}: ${res.rejeitadas.map((r) => r.motivo).slice(0, 2).join("; ")}`
        : "";
    setResumoEnvio(msgEnviadas + msgRejeitadas);
    setSelecionados(new Set());
    router.refresh();
  }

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
    <div className="space-y-3">
      {/* Toolbar de envio — só aparece quando há linhas rascunho selecionadas */}
      {editavel && nSelecionados > 0 && (
        <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5">
          <span className="text-sm font-medium text-amber-800">
            {nSelecionados} {nSelecionados === 1 ? "linha selecionada" : "linhas selecionadas"}{" "}
            · {brl.format(totalSelecionado)}
          </span>
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            disabled={enviando}
            className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-amber-700 disabled:opacity-60"
          >
            {enviando ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Enviando…
              </>
            ) : (
              <>
                <Send className="h-4 w-4" />
                Enviar selecionados ({nSelecionados})
              </>
            )}
          </button>
        </div>
      )}

      {/* Resumo pós-envio */}
      {resumoEnvio && (
        <div className="flex items-center justify-between rounded-xl border border-border bg-muted/40 px-4 py-2.5 text-sm">
          <span>{resumoEnvio}</span>
          <button
            type="button"
            onClick={() => setResumoEnvio(null)}
            className="ml-3 text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            fechar
          </button>
        </div>
      )}

      {/* Barra de filtros */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[260px] flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por nome…"
            className="pl-9"
          />
        </div>

        <div className="min-w-[160px]">
          <Select value={filtroTipo} onValueChange={setFiltroTipo}>
            <SelectTrigger>
              <SelectValue placeholder="Tipo" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TODOS}>Todos os tipos</SelectItem>
              {tiposDisponiveis.map((t) => (
                <SelectItem key={t} value={t}>
                  {tipoLabelLongo(t)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="min-w-[160px]">
          <Select value={filtroStatus} onValueChange={setFiltroStatus}>
            <SelectTrigger>
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TODOS}>Todos os status</SelectItem>
              {statusDisponiveis.map((s) => (
                <SelectItem key={s} value={s}>
                  {statusLabel(s)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {temFiltro && (
          <button
            type="button"
            onClick={limparFiltros}
            className="rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted"
          >
            Limpar filtros
          </button>
        )}

        <div className="ml-auto text-xs text-muted-foreground">
          {linhasFiltradas.length === linhas.length
            ? `${linhas.length} ${linhas.length === 1 ? "linha" : "linhas"}`
            : `${linhasFiltradas.length} de ${linhas.length} linhas`}
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card shadow-soft overflow-hidden">
        <div className="relative overflow-x-auto">
          <table className="table-fixed w-full text-sm">
            {/* colgroup com 8 colunas conforme CLAUDE.md § Planilhas */}
            <colgroup>
              <col style={{ width: 40 }} />   {/* checkbox */}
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
                <th className="w-10 px-3 py-3">
                  {editavel && linhasRascunhoVisiveis.length > 0 ? (
                    <CaixaHibrida
                      todas={todasRascunhoSelecionadas}
                      algumas={algumaRascunhoSelecionada}
                      onAlternar={alternarTodas}
                    />
                  ) : (
                    <div className="h-4 w-4" />
                  )}
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Colaborador
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Tipo
                </th>
                <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Salário atual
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
              {linhasFiltradas.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-sm text-muted-foreground">
                    Nenhum colaborador bate com os filtros.
                  </td>
                </tr>
              )}
              {linhasFiltradas.map((linha) => (
                <LinhaBonus
                  key={linha.id}
                  linha={linha}
                  editavel={editavel && linha.status === "rascunho"}
                  selecionada={selecionados.has(linha.id)}
                  podeSelecionarCheckbox={editavel && linha.status === "rascunho"}
                  onToggleSelecao={() => alternarLinha(linha.id)}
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

      {/* Diálogo de confirmação do envio */}
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={(o) => !enviando && setConfirmOpen(o)}
        title={`Enviar ${nSelecionados} ${nSelecionados === 1 ? "linha" : "linhas"} ao financeiro?`}
        description={`Após o envio, as linhas ficam imutáveis até que o financeiro devolva com motivo. O financeiro verá ${brl.format(totalSelecionado)} em bônus pendentes de NF.`}
        confirmLabel="Confirmar envio"
        pending={enviando}
        onConfirm={handleEnviar}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// LinhaBonus — uma linha da planilha
// ---------------------------------------------------------------------------

function LinhaBonus({
  linha,
  editavel,
  selecionada,
  podeSelecionarCheckbox,
  onToggleSelecao,
  onAtualizar,
}: {
  linha: BonusLinha;
  editavel: boolean;
  selecionada: boolean;
  podeSelecionarCheckbox: boolean;
  onToggleSelecao: () => void;
  onAtualizar: () => void;
}) {
  const [multInput, setMultInput] = React.useState(
    linha.multiplicador != null ? String(Number(linha.multiplicador)) : "",
  );
  const [valorInput, setValorInput] = React.useState(
    String(Number(linha.valor_bruto)),
  );
  const [salvando, setSalvando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);

  // Quando o server devolve nova linha (ex: editei multiplicador e o valor
  // bruto recalculou, ou editei valor manual e o multiplicador foi zerado),
  // sincroniza os inputs com os novos valores.
  React.useEffect(() => {
    setMultInput(linha.multiplicador != null ? String(Number(linha.multiplicador)) : "");
    setValorInput(String(Number(linha.valor_bruto)));
  }, [linha.multiplicador, linha.valor_bruto]);

  async function salvarMultiplicador() {
    const valor = parseFloat(multInput);
    if (isNaN(valor) || valor <= 0) {
      setErro("Multiplicador inválido.");
      return;
    }
    // Sem alteração em relação ao valor já salvo: não dispara request.
    if (linha.multiplicador != null && Number(linha.multiplicador) === valor) {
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

  async function salvarValorManual() {
    const valor = parseFloat(valorInput);
    if (isNaN(valor) || valor <= 0) {
      setErro("Valor inválido.");
      return;
    }
    // Sem alteração: não dispara request.
    if (Number(linha.valor_bruto) === valor) return;
    setSalvando(true);
    setErro(null);
    // Passa valorManual + multiplicador=null explicitamente pro server zerar o
    // multiplicador antigo e passar a tratar como valor manual (ver actions
    // commit 9c15b8da).
    const res = await editarLinhaBonus({
      linhaId: linha.id,
      multiplicador: null,
      valorManual: valor,
    });
    setSalvando(false);
    if (!res.ok) {
      setErro(res.message);
    } else {
      onAtualizar();
    }
  }

  return (
    <tr className="group transition-colors odd:bg-muted/[0.15] hover:bg-california-red/[0.04]">
      {/* Checkbox */}
      <td className="w-10 px-3 py-3">
        {podeSelecionarCheckbox ? (
          <input
            type="checkbox"
            checked={selecionada}
            onChange={onToggleSelecao}
            onClick={(e) => e.stopPropagation()}
            aria-label={selecionada ? "Tirar da seleção" : "Selecionar para envio"}
            className="h-4 w-4 cursor-pointer accent-california-red"
          />
        ) : (
          <div className="h-4 w-4 rounded border border-border bg-muted/50 opacity-40" />
        )}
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
        <TipoChip tipo={linha.snapshot_tipo_contratacao} />
      </td>

      {/* Salário snapshot */}
      <td className="px-4 py-3 text-right tabular-nums text-sm text-foreground/70">
        {brl.format(Number(linha.snapshot_salario))}
      </td>

      {/* Multiplicador — editável inline quando em rascunho */}
      <td className="px-4 py-3 text-right">
        {editavel ? (
          <div className="flex flex-col items-end gap-1">
            <div className="relative inline-flex items-center">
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
                className="w-24 rounded-md border border-input bg-background px-2 py-1.5 pr-6 text-right text-sm tabular-nums transition-colors hover:border-california-red/40 focus:outline-none focus:border-california-red focus:ring-1 focus:ring-california-red/30 disabled:opacity-50"
                aria-label="Multiplicador"
              />
              <span className="pointer-events-none absolute right-2 text-xs text-muted-foreground">×</span>
            </div>
            {erro && (
              <span className="text-[11px] text-destructive leading-tight">{erro}</span>
            )}
          </div>
        ) : (
          <span className="tabular-nums text-sm text-muted-foreground">
            {linha.multiplicador != null ? `${Number(linha.multiplicador).toFixed(2)} ×` : "—"}
          </span>
        )}
      </td>

      {/* Valor bruto — editável inline quando em rascunho (vira valor manual
          e zera o multiplicador). */}
      <td className="px-4 py-3 text-right">
        {editavel ? (
          <div className="flex flex-col items-end gap-1">
            <div className="relative inline-flex items-center">
              <span className="pointer-events-none absolute left-2 text-xs text-muted-foreground">R$</span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={valorInput}
                onChange={(e) => {
                  setValorInput(e.target.value);
                  setErro(null);
                }}
                onBlur={salvarValorManual}
                disabled={salvando}
                className="w-32 rounded-md border border-input bg-background pl-7 pr-2 py-1.5 text-right text-sm font-semibold tabular-nums transition-colors hover:border-california-red/40 focus:outline-none focus:border-california-red focus:ring-1 focus:ring-california-red/30 disabled:opacity-50"
                aria-label="Valor bruto do bônus"
              />
            </div>
          </div>
        ) : (
          <span className="tabular-nums text-sm font-semibold text-foreground">
            {brl.format(Number(linha.valor_bruto))}
          </span>
        )}
      </td>

      {/* Status */}
      <td className="px-4 py-3">
        <div className="flex flex-col items-start gap-1">
          <StatusBadge status={linha.status} />
          {linha.status === "rascunho" && linha.observacao_financeiro && (
            <div className="flex items-start gap-1">
              <AlertCircle className="mt-0.5 h-3 w-3 shrink-0 text-amber-600" />
              <span
                className="text-[11px] leading-tight text-amber-700"
                title={linha.observacao_financeiro}
              >
                {linha.observacao_financeiro.length > 60
                  ? linha.observacao_financeiro.slice(0, 60) + "…"
                  : linha.observacao_financeiro}
              </span>
            </div>
          )}
        </div>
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
// CaixaHibrida — checkbox com estado indeterminado
// ---------------------------------------------------------------------------

function CaixaHibrida({
  todas,
  algumas,
  onAlternar,
}: {
  todas: boolean;
  algumas: boolean;
  onAlternar: () => void;
}) {
  const ref = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    if (ref.current) ref.current.indeterminate = algumas;
  }, [algumas]);
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={todas}
      onChange={onAlternar}
      onClick={(e) => e.stopPropagation()}
      aria-label={todas ? "Desmarcar todas" : "Selecionar todas em rascunho"}
      className="h-4 w-4 cursor-pointer accent-california-red"
    />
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
        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground/60 opacity-0 transition-all hover:bg-destructive/10 hover:text-destructive focus:opacity-100 focus:outline-none focus:ring-2 focus:ring-destructive/30 disabled:opacity-50 group-hover:opacity-100"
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
// StatusBadge — dot + pill. Dot carrega a semântica da cor; o pill carrega o
// label. Rascunho é slate (em edição), Enviada azul, Aprovada/Paga emerald
// (Paga um tom mais forte), Devolvida âmbar.
// ---------------------------------------------------------------------------

function StatusBadge({ status }: { status: BonusLinhaStatus }) {
  const cfg: Record<
    BonusLinhaStatus,
    { label: string; pill: string; dot: string }
  > = {
    rascunho: {
      label: "Rascunho",
      pill: "bg-slate-50 text-slate-700 ring-1 ring-inset ring-slate-200",
      dot: "bg-slate-400",
    },
    enviada: {
      label: "Enviada",
      pill: "bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-200",
      dot: "bg-blue-500",
    },
    aprovada: {
      label: "Aprovada",
      pill: "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200",
      dot: "bg-emerald-500",
    },
    paga: {
      label: "Paga",
      pill: "bg-emerald-100 text-emerald-800 ring-1 ring-inset ring-emerald-300",
      dot: "bg-emerald-600",
    },
    devolvida: {
      label: "Devolvida",
      pill: "bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200",
      dot: "bg-amber-500",
    },
  };

  const { label, pill, dot } = cfg[status] ?? cfg.rascunho;

  return (
    <span
      className={`inline-flex w-fit items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${pill}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden />
      {label}
    </span>
  );
}

// ---------------------------------------------------------------------------
// TipoChip — mini badge pra tipo de contratação (PJ / MEI).
// ---------------------------------------------------------------------------

function TipoChip({ tipo }: { tipo: string }) {
  const cfg: Record<string, string> = {
    pj: "bg-violet-50 text-violet-700 ring-violet-200",
    mei: "bg-indigo-50 text-indigo-700 ring-indigo-200",
    clt: "bg-rose-50 text-rose-700 ring-rose-200",
    clt_recibo: "bg-fuchsia-50 text-fuchsia-700 ring-fuchsia-200",
    socio: "bg-amber-50 text-amber-800 ring-amber-200",
    estagio: "bg-sky-50 text-sky-700 ring-sky-200",
  };
  const classes =
    cfg[tipo] ?? "bg-muted text-muted-foreground ring-border";
  return (
    <span
      className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ring-1 ring-inset ${classes}`}
    >
      {tipoLabelCurto(tipo)}
    </span>
  );
}

function tipoLabelCurto(tipo: string): string {
  switch (tipo) {
    case "clt_recibo":
      return "CLT+REC";
    default:
      return tipo.toUpperCase();
  }
}

function tipoLabelLongo(tipo: string): string {
  switch (tipo) {
    case "pj":
      return "PJ";
    case "mei":
      return "MEI";
    case "clt":
      return "CLT";
    case "clt_recibo":
      return "Híbrido (CLT + Recibo)";
    case "socio":
      return "Sócio";
    case "estagio":
      return "Estágio";
    default:
      return tipo;
  }
}

function statusLabel(status: BonusLinhaStatus): string {
  switch (status) {
    case "rascunho":
      return "Rascunho";
    case "enviada":
      return "Enviada";
    case "aprovada":
      return "Aprovada";
    case "paga":
      return "Paga";
    case "devolvida":
      return "Devolvida";
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

