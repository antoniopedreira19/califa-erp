"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { MessageSquare, Paperclip } from "lucide-react";
import { cn } from "@/lib/utils";
import { roleLabel } from "@/lib/types";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  MODULOS,
  PRIORIDADES,
  PRIORIDADE_CORES,
  STATUS,
  STATUS_CORES,
  categoriaLabel,
  dataHoraCurta,
  moduloLabel,
  prioridadeLabel,
  statusLabel,
  type Chamado,
  type ChamadoModulo,
  type ChamadoPrioridade,
  type ChamadoStatus,
} from "@/lib/suporte/chamados";
import { ChamadoDrawer, Pilula, SeletorDeStatus } from "./chamado-drawer";

type FiltroStatus = ChamadoStatus | "em_aberto" | "todos";
const PESO: Record<ChamadoPrioridade, number> = { bloqueante: 0, normal: 1, baixa: 2 };

function Filtro<T extends string>({
  valor,
  onChange,
  opcoes,
  largura,
  rotulo,
}: {
  valor: T;
  onChange: (v: T) => void;
  opcoes: Array<{ v: T; l: string }>;
  largura: string;
  rotulo: string;
}) {
  return (
    <Select value={valor} onValueChange={(v) => onChange(v as T)}>
      <SelectTrigger aria-label={rotulo} className={cn("h-9 text-[13px]", largura)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {opcoes.map((o) => (
          <SelectItem key={o.v} value={o.v}>
            {o.l}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * "Meus chamados" (usuário) ou a fila de suporte (administrador), decisão
 * 352 D4/D5. Lista com texto livre em table-fixed + colgroup.
 */
export function ChamadosList({
  chamados,
  ehSuporte,
  usuarioId,
  chamadoInicial,
}: {
  chamados: Chamado[];
  ehSuporte: boolean;
  usuarioId: string;
  chamadoInicial: string | null;
}) {
  const router = useRouter();
  const [status, setStatus] = React.useState<FiltroStatus>(ehSuporte ? "em_aberto" : "todos");
  const [modulo, setModulo] = React.useState<ChamadoModulo | "todos">("todos");
  const [prioridade, setPrioridade] = React.useState<ChamadoPrioridade | "todos">("todos");
  const [abertoId, setAbertoId] = React.useState<string | null>(chamadoInicial);
  React.useEffect(() => {
    if (chamadoInicial) setAbertoId(chamadoInicial);
  }, [chamadoInicial]);

  const contagem = React.useMemo(() => {
    const c: Record<ChamadoStatus, number> = { aberto: 0, em_atendimento: 0, aguardando_usuario: 0, resolvido: 0 };
    chamados.forEach((x) => c[x.status]++);
    return c;
  }, [chamados]);

  const linhas = React.useMemo(
    () =>
      chamados
        .filter((c) => status === "todos" || (status === "em_aberto" ? c.status !== "resolvido" : c.status === status))
        .filter((c) => modulo === "todos" || c.modulo === modulo)
        .filter((c) => prioridade === "todos" || c.prioridade === prioridade)
        .sort((a, b) =>
          ehSuporte
            ? Number(a.status === "resolvido") - Number(b.status === "resolvido") ||
              PESO[a.prioridade] - PESO[b.prioridade] ||
              b.atualizadoEm.localeCompare(a.atualizadoEm)
            : b.atualizadoEm.localeCompare(a.atualizadoEm),
        ),
    [chamados, status, modulo, prioridade, ehSuporte],
  );

  const recarregarLista = () => router.refresh();
  function fechar() {
    setAbertoId(null);
    if (chamadoInicial) router.replace("/suporte", { scroll: false });
  }

  return (
    <div className="space-y-6">
      {ehSuporte && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {STATUS.map((s) => (
            <button
              key={s.v}
              type="button"
              onClick={() => setStatus(status === s.v ? "em_aberto" : s.v)}
              aria-pressed={status === s.v}
              className={cn(
                "rounded-xl border bg-card px-4 py-3 text-left shadow-soft transition-colors hover:border-california-red/30",
                status === s.v ? "border-california-red ring-1 ring-california-red/30" : "border-border",
              )}
            >
              <p className="text-xs font-medium text-muted-foreground">{s.l}</p>
              <p className="mt-0.5 text-2xl font-semibold text-foreground">{contagem[s.v]}</p>
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Filtro
          rotulo="Status"
          valor={status}
          onChange={setStatus}
          largura="w-[200px]"
          opcoes={[{ v: "em_aberto", l: "Em aberto" }, ...STATUS, { v: "todos", l: "Todos os status" }]}
        />
        {ehSuporte && (
          <Filtro
            rotulo="Módulo"
            valor={modulo}
            onChange={setModulo}
            largura="w-[190px]"
            opcoes={[{ v: "todos", l: "Todos os módulos" }, ...MODULOS]}
          />
        )}
        {ehSuporte && (
          <Filtro
            rotulo="Prioridade"
            valor={prioridade}
            onChange={setPrioridade}
            largura="w-[190px]"
            opcoes={[{ v: "todos", l: "Todas as prioridades" }, ...PRIORIDADES]}
          />
        )}
        <span className="ml-auto text-xs text-muted-foreground">
          {linhas.length} {linhas.length === 1 ? "chamado" : "chamados"}
        </span>
      </div>

      <div className="relative overflow-x-auto rounded-2xl border border-border bg-card shadow-soft">
        {/* Largura mínima: abaixo dela a coluna Chamado (a única sem largura
            fixa) sumiria; a caixa rola de lado em vez disso. */}
        <table className={cn("w-full table-fixed text-sm", ehSuporte ? "min-w-[1340px]" : "min-w-[1100px]")}>
          <colgroup>
            <col style={{ width: 72 }} />
            <col />
            {ehSuporte && <col style={{ width: 220 }} />}
            <col style={{ width: 160 }} />
            <col style={{ width: 120 }} />
            <col style={{ width: 210 }} />
            <col style={{ width: 130 }} />
          </colgroup>
          <thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">Nº</th>
              <th className="px-4 py-3 font-medium">Chamado</th>
              {ehSuporte && <th className="px-4 py-3 font-medium">Aberto por</th>}
              <th className="px-4 py-3 font-medium">Módulo</th>
              <th className="px-4 py-3 font-medium">Prioridade</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Atualizado</th>
            </tr>
          </thead>
          <tbody>
            {linhas.length === 0 && (
              <tr>
                <td colSpan={ehSuporte ? 7 : 6} className="px-4 py-14 text-center text-sm text-muted-foreground">
                  {chamados.length === 0
                    ? ehSuporte
                      ? "Nenhum chamado aberto até agora."
                      : "Você ainda não abriu nenhum chamado. Use o botão Ajuda, na borda direita da tela."
                    : "Nenhum chamado com esses filtros."}
                </td>
              </tr>
            )}
            {linhas.map((c) => {
              const respostaNova = !ehSuporte && c.status === "aguardando_usuario";
              const usuarioRespondeu = ehSuporte && c.status !== "resolvido" && c.ultimaRespostaDoSuporte === false;
              return (
                <tr
                  key={c.id}
                  onClick={() => setAbertoId(c.id)}
                  className="cursor-pointer border-t border-border align-top hover:bg-muted/30"
                >
                  <td className="px-4 py-3 font-mono text-xs text-muted-foreground">#{c.numero}</td>
                  <td className="px-4 py-3">
                    <TruncateTooltip text={c.descricao} linhas={2} className="text-[13px] text-foreground" />
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 whitespace-nowrap text-[11.5px] text-muted-foreground">
                      <span>{categoriaLabel(c.categoria)}</span>
                      {c.qtdMensagens > 0 && (
                        <span className="inline-flex items-center gap-0.5" title="Mensagens">
                          <MessageSquare className="h-3 w-3" />
                          {c.qtdMensagens}
                        </span>
                      )}
                      {c.qtdAnexos > 0 && (
                        <span className="inline-flex items-center gap-0.5" title="Anexos">
                          <Paperclip className="h-3 w-3" />
                          {c.qtdAnexos}
                        </span>
                      )}
                      {respostaNova && <span className="font-semibold text-violet-700">Resposta do suporte</span>}
                      {usuarioRespondeu && <span className="font-semibold text-california-red">Usuário respondeu</span>}
                    </p>
                  </td>
                  {ehSuporte && (
                    <td className="px-4 py-3">
                      <TruncateTooltip text={c.usuarioNome} linhas={2} className="text-[13px] text-foreground" />
                      <p className="text-[11.5px] text-muted-foreground">{roleLabel(c.perfil)}</p>
                    </td>
                  )}
                  <td className="px-4 py-3 text-[13px]">{moduloLabel(c.modulo)}</td>
                  <td className="px-4 py-3">
                    <Pilula className={PRIORIDADE_CORES[c.prioridade]}>{prioridadeLabel(c.prioridade)}</Pilula>
                  </td>
                  <td className="px-4 py-3">
                    {ehSuporte ? (
                      <SeletorDeStatus chamadoId={c.id} status={c.status} onTrocou={recarregarLista} compacto />
                    ) : (
                      <Pilula className={STATUS_CORES[c.status]}>{statusLabel(c.status)}</Pilula>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{dataHoraCurta(c.atualizadoEm)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ChamadoDrawer
        chamadoId={abertoId}
        ehSuporte={ehSuporte}
        usuarioId={usuarioId}
        onFechar={fechar}
        onMudou={recarregarLista}
      />
    </div>
  );
}
