"use client";

import * as React from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  History,
  Loader2,
  Upload,
} from "lucide-react";
import { ArquivosDaNf, useEnvioDeNfs } from "@/components/nf/arquivos-da-nf";
import { diasAtePrazoNf } from "@/lib/folha/countdown-nf";
import { janelaDaNf } from "@/lib/folha/janela-pagamento";
import type { JanelaPagamento, NfAnexoDoLancamento, TipoContratacao } from "@/lib/types";
import { HistoricoNfModal } from "@/app/(app)/perfil/_components/historico-nf-modal";

const NOMES_MES = [
  "Janeiro","Fevereiro","Março","Abril","Maio","Junho",
  "Julho","Agosto","Setembro","Outubro","Novembro","Dezembro",
];

type NfVigente = Pick<NfAnexoDoLancamento, "id" | "arquivo_nome" | "arquivo_tamanho_bytes" | "uploaded_at">;

export interface BacklogPendente {
  ano: number;
  mes: number;
}

/** Card de NF para a página RH do colaborador. Mantido idêntico ao
 *  card que existia em /perfil antes da Task 7 do plano
 *  2026-10-26-quadro-nf-colaborador (que transformou /perfil no QuadroNf
 *  multi-evento). O RH continua usando o card simples por mês vigente. */
export function CardNfColaborador(props: {
  colaboradorId: string;
  tipoContratacao: TipoContratacao;
  /** A folha mensal do mês vigente; null quando ela ainda não existe. */
  folhaVigenteId: string | null;
  /** Os arquivos da folha do mês vigente, do mais antigo ao mais novo. */
  nfsVigentes: NfVigente[];
  /** Competências anteriores com folha PJ aberta sem NF. */
  backlog: BacklogPendente[];
  anoVigente: number;
  mesVigente: number;
  /** Admin e RH em qualquer NF; a própria pessoa, na dela. */
  podeAnexar: boolean;
}) {
  const envio = useEnvioDeNfs("folha_mensal", props.folhaVigenteId);
  const [histOpen, setHistOpen] = React.useState(false);

  // Só renderiza para tipos que exigem NF.
  // (Early return só depois dos hooks pra respeitar rules-of-hooks.)
  if (!["pj", "mei", "clt_recibo"].includes(props.tipoContratacao)) {
    return null;
  }

  const countdown = diasAtePrazoNf({
    hoje: new Date(),
    competenciaAno: props.anoVigente,
    competenciaMes: props.mesVigente,
  });

  const primeira = props.nfsVigentes[0] ?? null;
  const janela: JanelaPagamento | null = primeira
    ? janelaDaNf({
        uploadedAt: primeira.uploaded_at,
        competenciaAno: props.anoVigente,
        competenciaMes: props.mesVigente,
      }).janela
    : null;

  const nomeCompetencia = `${NOMES_MES[props.mesVigente - 1]}/${props.anoVigente}`;
  const mmSeguinte = String(
    props.mesVigente === 12 ? 1 : props.mesVigente + 1,
  ).padStart(2, "0");

  return (
    <div className="rounded-2xl border border-border bg-card p-6 shadow-soft space-y-4">
      {props.backlog.length > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>
            Você tem NF pendente de{" "}
            {props.backlog
              .map((b) => `${NOMES_MES[b.mes - 1].toLowerCase()}/${b.ano}`)
              .join(", ")}
            .{" "}
            <button
              type="button"
              onClick={() => setHistOpen(true)}
              className="underline font-medium"
            >
              Ver histórico
            </button>
          </span>
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-california-red/10 p-2">
            <FileText className="h-4 w-4 text-california-red" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">Nota Fiscal</h2>
            <p className="text-xs text-muted-foreground">
              {props.podeAnexar
                ? "Anexe a NF do mês para receber na janela de pagamento."
                : "NF do mês, para a janela de pagamento."}
            </p>
          </div>
        </div>
      </div>

      <div>
        <p className="text-sm font-semibold">{nomeCompetencia}</p>

        {primeira ? (
          <div className="mt-2 space-y-1 text-sm">
            <div className="flex items-center gap-2 text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              <span className="truncate">
                Enviada em{" "}
                {new Date(primeira.uploaded_at).toLocaleString("pt-BR", {
                  day: "2-digit",
                  month: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
                {props.nfsVigentes.length > 1 ? ` · ${props.nfsVigentes.length} arquivos` : ""}
              </span>
            </div>
            <p
              className={
                janela === "salarios"
                  ? "text-xs text-muted-foreground"
                  : "text-xs text-amber-700"
              }
            >
              {janela === "salarios"
                ? `Pagamento previsto: 03/${mmSeguinte} (janela de salários).`
                : `⚠ Fora do prazo — pagamento vai pra janela de fornecedores (08/${mmSeguinte}).`}
            </p>
          </div>
        ) : (
          <p
            className={
              countdown.vencido
                ? "mt-2 text-sm text-amber-700"
                : "mt-2 text-sm text-muted-foreground"
            }
          >
            ⏱ {countdown.mensagem}
          </p>
        )}
      </div>

      <ArquivosDaNf arquivos={props.nfsVigentes} envio={envio} podeRemover={props.podeAnexar} />

      <div className="flex items-center gap-2">
        {props.podeAnexar && envio.campo}
        {props.podeAnexar && (
          <button
            type="button"
            onClick={envio.escolher}
            disabled={envio.enviando || !props.folhaVigenteId}
            title={props.folhaVigenteId ? undefined : "A folha deste mês ainda não foi gerada."}
            className="inline-flex items-center gap-2 rounded-lg bg-california-red px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-california-red-hover disabled:opacity-50 transition-all"
          >
            {envio.enviando ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Upload className="h-4 w-4" />
            )}
            {envio.enviando ? "Enviando…" : primeira ? "Adicionar arquivos" : "Anexar NF"}
          </button>
        )}
        <button
          type="button"
          onClick={() => setHistOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground hover:bg-muted transition-colors"
        >
          <History className="h-4 w-4" />
          Ver histórico
        </button>
      </div>

      {histOpen && (
        <HistoricoNfModal
          colaboradorId={props.colaboradorId}
          podeAnexar={props.podeAnexar}
          open={histOpen}
          onOpenChange={setHistOpen}
        />
      )}
    </div>
  );
}
