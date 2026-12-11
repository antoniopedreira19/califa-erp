"use client";

import * as React from "react";
import { ArrowLeft, UserCheck, Ban } from "lucide-react";
import { cn, formatCpf } from "@/lib/utils";
import {
  ListaContratosFreela,
  useHistoricoContratosFreela,
} from "./lista-contratos-freela";

/**
 * Tela "Revisar histórico" — mostrada quando o GP/produtor tenta criar uma
 * solicitação pra um freela que já existe (via picker Buscar Freelancer ou via
 * CPF digitado no form). Lista TODOS os contratos anteriores, bloqueia se tem
 * algum contrato ativo, e devolve controle via onProsseguir / onVoltar.
 *
 * A tabela em si vive em `lista-contratos-freela.tsx` — reusada também pela
 * tab Histórico do popover de aprovação de solicitação.
 */

interface Props {
  freelancer: { id: string; nome: string; cpf: string | null };
  onProsseguir: () => void;
  onVoltar: () => void;
  /** Botão "Prosseguir" ganha label diferente conforme o chamador. */
  labelProsseguir?: string;
  /**
   * Quando true, o botão Prosseguir fica HABILITADO mesmo com contrato
   * ativo — vira "Prosseguir mesmo assim" com estilo warning. Útil pra
   * admin/RH/financeiro que podem criar aditivos legítimos.
   * Default false (comportamento conservador do GP/produtor).
   */
  permiteOverride?: boolean;
}

export function HistoricoContratosFreela({
  freelancer,
  onProsseguir,
  onVoltar,
  labelProsseguir = "Prosseguir pra solicitação",
  permiteOverride = false,
}: Props) {
  const { historico, temAtivo, carregando } = useHistoricoContratosFreela(
    freelancer.id,
  );

  const totalContratos = historico.length;
  const responsaveisUnicos = React.useMemo(() => {
    const set = new Set<string>();
    for (const c of historico) {
      if (c.responsavel_nome) set.add(c.responsavel_nome);
    }
    return set.size;
  }, [historico]);

  return (
    <div className="flex flex-col max-h-[85vh]">
      {/* Header */}
      <div className="px-6 py-4 border-b border-border shrink-0">
        <button
          type="button"
          onClick={onVoltar}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground mb-3"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar
        </button>
        <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-california-red flex items-center gap-1.5">
          <UserCheck className="h-3.5 w-3.5" />
          Revisar histórico
        </p>
        <h2 className="text-lg font-bold text-foreground mt-0.5">
          {freelancer.nome}
        </h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          {freelancer.cpf ? `CPF ${formatCpf(freelancer.cpf)} · ` : ""}
          {carregando
            ? "Carregando contratos..."
            : totalContratos === 0
              ? "Sem contratos anteriores no sistema"
              : `${totalContratos} ${totalContratos === 1 ? "contrato" : "contratos"} · ${responsaveisUnicos} ${responsaveisUnicos === 1 ? "responsável" : "responsáveis"}`}
        </p>
      </div>

      {/* Banner de bloqueio quando tem contrato ativo */}
      {!carregando && temAtivo && (
        <div className="mx-6 mt-4 rounded-lg border border-california-red/30 bg-california-red/5 p-3 flex items-start gap-2 shrink-0">
          <Ban className="h-4 w-4 text-california-red shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-xs font-bold text-california-red">
              Freela em contratação ativa
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Não pode entrar em nova solicitação enquanto houver contrato
              vigente ou agendado. Finalize o atual primeiro.
            </p>
          </div>
        </div>
      )}

      {/* Lista */}
      <div className="flex-1 overflow-y-auto px-6 py-4">
        <ListaContratosFreela historico={historico} carregando={carregando} />
      </div>

      {/* Footer */}
      <div className="px-6 py-4 border-t border-border bg-muted/10 flex items-center justify-end gap-2 shrink-0">
        <button
          type="button"
          onClick={onVoltar}
          className="rounded-lg border border-border px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted/40"
        >
          Voltar
        </button>
        <button
          type="button"
          onClick={onProsseguir}
          disabled={carregando || (temAtivo && !permiteOverride)}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold px-4 py-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed",
            temAtivo && permiteOverride
              ? "bg-amber-500 text-white hover:bg-amber-600"
              : "bg-california-red text-white hover:bg-california-red-hover",
          )}
          title={
            temAtivo && !permiteOverride
              ? "Freela com contrato ativo — não pode entrar em nova solicitação"
              : temAtivo && permiteOverride
                ? "Freela já tem contrato ativo. Aditivo deve ser compatível com o vigente."
                : undefined
          }
        >
          {temAtivo && permiteOverride ? "Prosseguir mesmo assim" : labelProsseguir}
        </button>
      </div>
    </div>
  );
}
