"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  FileText,
  Clock,
  CheckCircle2,
  Paperclip,
  Download,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { formatDiaBr } from "@/lib/formatar-data-hora";
import {
  lancamentoEnviavel,
  type FolhaMin,
  type NfMin,
} from "@/lib/ferias/lancamento-enviavel";
import { DialogAnexarReciboContabil } from "./dialog-anexar-recibo-contabil";
import { DialogConfirmarEnvioFinanceiro } from "./dialog-confirmar-envio-financeiro";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  baixarReciboContabilFolhaFerias,
  removerReciboContabilFolhaFerias,
} from "../actions-pagamentos";
import {
  baixarNfColaborador,
  removerNfColaborador,
} from "@/lib/nf/anexos-actions";

type FolhaComValor = FolhaMin & {
  salario_base: string | number | null;
  data_pagamento_prevista: string | null;
};

type NfComMeta = {
  id: string;
  escopo_tipo: "ferias_usufruto" | "ferias_abono";
  arquivo_nome: string | null;
  uploaded_at: string | null;
};

type StatusLancamento =
  | "aguardando_gestor"
  | "pendente_aprovacao"
  | "aprovado"
  | "nf_anexada"
  | "enviado_financeiro"
  | "aguardando_financeiro"
  | "reprovado"
  | "cancelado"
  | "concluido";

const STATUSES_FECHADOS: StatusLancamento[] = [
  "enviado_financeiro",
  "concluido",
  "reprovado",
  "cancelado",
];

function rotuloDoc(
  origem: FolhaMin["origem"],
  tipo: FolhaMin["tipo_folha_ferias"],
): string {
  if (origem === "california") {
    return tipo === "abono" ? "NF de abono" : "NF de férias";
  }
  return tipo === "abono"
    ? "Recibo de abono California"
    : "Recibo da contabilidade";
}

function nomeArquivoRecibo(anexo_url: string | null): string | null {
  if (!anexo_url) return null;
  const partes = anexo_url.split("/");
  return partes[partes.length - 1] ?? null;
}

export function BlocoDocumentosLancamento({
  lancamentoId,
  statusLancamento,
  folhas,
  nfsPorEscopo,
  role,
}: {
  lancamentoId: string;
  statusLancamento: StatusLancamento;
  folhas: FolhaComValor[];
  nfsPorEscopo: NfComMeta[];
  role: string;
}) {
  const router = useRouter();
  const [folhaAnexando, setFolhaAnexando] = React.useState<FolhaComValor | null>(
    null,
  );
  const [confirmandoEnvio, setConfirmandoEnvio] = React.useState(false);
  const [pendingAcao, setPendingAcao] = React.useState<string | null>(null);
  const [confirmarRemover, setConfirmarRemover] = React.useState<
    | { tipo: "contabil"; folhaId: string; rotulo: string }
    | { tipo: "nf"; anexoId: string; rotulo: string }
    | null
  >(null);
  const [erroAcao, setErroAcao] = React.useState<string | null>(null);

  const ehRh = role === "rh" || role === "administrador";
  const fechado = STATUSES_FECHADOS.includes(statusLancamento);

  async function handleBaixarContabil(folhaId: string) {
    setErroAcao(null);
    setPendingAcao("baixar:" + folhaId);
    try {
      const res = await baixarReciboContabilFolhaFerias(folhaId);
      if (!res.ok) {
        setErroAcao(res.message);
        return;
      }
      window.open(res.url, "_blank", "noopener,noreferrer");
    } finally {
      setPendingAcao(null);
    }
  }

  async function handleBaixarNf(anexoId: string) {
    setErroAcao(null);
    setPendingAcao("baixar:" + anexoId);
    try {
      const res = await baixarNfColaborador(anexoId);
      if (!res.ok) {
        setErroAcao(res.message);
        return;
      }
      window.open(res.url, "_blank", "noopener,noreferrer");
    } finally {
      setPendingAcao(null);
    }
  }

  async function handleRemoverConfirmado() {
    if (!confirmarRemover) return;
    setErroAcao(null);
    setPendingAcao("remover");
    try {
      const res =
        confirmarRemover.tipo === "contabil"
          ? await removerReciboContabilFolhaFerias(confirmarRemover.folhaId)
          : await removerNfColaborador(confirmarRemover.anexoId);
      if (!res.ok) {
        setErroAcao(res.message);
        return;
      }
      setConfirmarRemover(null);
      router.refresh();
    } finally {
      setPendingAcao(null);
    }
  }

  const nfsMin: NfMin[] = nfsPorEscopo.map((n) => ({
    escopo_tipo: n.escopo_tipo,
    escopo_id: lancamentoId,
  }));
  const resultado = lancamentoEnviavel(lancamentoId, folhas, nfsMin);
  // Recibo de abono California é pós-pagamento: fica fora do contador
  // de anexados pra não ficar travado em "3/4" eternamente.
  const folhasObrigatorias = folhas.filter(
    (f) => !(f.origem === "contabilidade" && f.tipo_folha_ferias === "abono"),
  );
  const totalFolhas = folhasObrigatorias.length;
  const folhasAnexadas = folhasObrigatorias.filter((f) => {
    if (f.origem === "contabilidade") return !!f.anexo_url;
    const escopo =
      f.tipo_folha_ferias === "abono" ? "ferias_abono" : "ferias_usufruto";
    return nfsPorEscopo.some((n) => n.escopo_tipo === escopo);
  }).length;

  const folhasRascunho = folhas.filter((f) => f.status === "rascunho");
  const valorTotalRascunho = folhasRascunho.reduce(
    (acc, f) => acc + Number(f.salario_base ?? 0),
    0,
  );
  const datasPrevistas = folhasRascunho
    .map((f) => f.data_pagamento_prevista)
    .filter((v): v is string => !!v)
    .sort();
  const dataPagamentoDefault = datasPrevistas[0] ?? "";

  const botaoHabilitado = resultado.ok && !fechado && folhasRascunho.length > 0;
  const tooltipDesabilitado = !botaoHabilitado
    ? fechado
      ? "Lançamento já finalizado."
      : !resultado.ok
        ? "Faltam documentos: " + resultado.falta.join(", ") + "."
        : "Sem folhas em rascunho pra enviar."
    : undefined;

  return (
    <div className="rounded-xl border border-border bg-muted/20 p-3 space-y-2">
      <div className="flex items-center gap-2">
        <FileText className="h-4 w-4 text-muted-foreground" />
        <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Documentos
        </h4>
        <span className="ml-auto text-[11px] font-medium text-muted-foreground">
          {folhasAnexadas}/{totalFolhas} anexado{totalFolhas === 1 ? "" : "s"}
        </span>
      </div>

      <ul className="space-y-1.5">
        {folhas.map((f) => {
          const label = rotuloDoc(f.origem, f.tipo_folha_ferias);
          const escopoEsperado =
            f.tipo_folha_ferias === "abono"
              ? "ferias_abono"
              : "ferias_usufruto";
          const nfsDaFolha =
            f.origem === "california"
              ? nfsPorEscopo.filter((n) => n.escopo_tipo === escopoEsperado)
              : [];
          const anexado =
            f.origem === "contabilidade" ? !!f.anexo_url : nfsDaFolha.length > 0;
          // Recibo de abono California é pós-pagamento: linha fica neutra
          // (nem "anexado", nem "pendente que trava"), só documental.
          const opcionalPosPagamento =
            f.origem === "contabilidade" &&
            f.tipo_folha_ferias === "abono" &&
            !anexado;

          return (
            <li
              key={f.id}
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                anexado
                  ? "border-sky-200 bg-sky-50/50"
                  : opcionalPosPagamento
                    ? "border-dashed border-border bg-muted/30"
                    : "border-dashed border-amber-300 bg-amber-50/40"
              }`}
            >
              {anexado ? (
                <CheckCircle2 className="h-4 w-4 text-sky-700 shrink-0" />
              ) : (
                <Clock
                  className={`h-4 w-4 shrink-0 ${opcionalPosPagamento ? "text-muted-foreground" : "text-amber-700"}`}
                />
              )}
              <div className="min-w-0 flex-1">
                <p
                  className={`text-xs font-semibold ${anexado ? "text-sky-900" : opcionalPosPagamento ? "text-muted-foreground" : "text-amber-900"}`}
                >
                  {label}
                </p>
                {nfsDaFolha.length > 0 ? (
                  // Uma linha por arquivo: o lançamento aceita várias NFs (322).
                  <ul className="space-y-0.5">
                    {nfsDaFolha.map((n) => (
                      <li key={n.id} className="flex items-center gap-1">
                        <span className="min-w-0 flex-1 truncate text-[11px] text-sky-800/70" title={n.arquivo_nome ?? undefined}>
                          {n.arquivo_nome ?? "NF"}
                          {n.uploaded_at ? ` · ${formatDiaBr(n.uploaded_at)}` : ""}
                        </span>
                        {ehRh && (
                          <button
                            type="button"
                            title="Baixar NF"
                            onClick={() => handleBaixarNf(n.id)}
                            disabled={pendingAcao === "baixar:" + n.id}
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-sky-900/70 hover:text-sky-900 hover:bg-sky-100 transition-colors disabled:opacity-50"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {ehRh && !fechado && (
                          <button
                            type="button"
                            title="Remover NF (o colaborador anexa de novo pelo perfil)"
                            onClick={() =>
                              setConfirmarRemover({
                                tipo: "nf",
                                anexoId: n.id,
                                rotulo: nfsDaFolha.length > 1 ? `${label} (${n.arquivo_nome ?? "NF"})` : label,
                              })
                            }
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-california-red/70 hover:text-california-red hover:bg-california-red/10 transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : anexado ? (
                  <p className="text-[11px] text-sky-800/70 truncate">
                    {nomeArquivoRecibo(f.anexo_url) ?? "Anexado"}
                  </p>
                ) : (
                  <p
                    className={`text-[11px] ${opcionalPosPagamento ? "text-muted-foreground" : "text-amber-800/80"}`}
                  >
                    {f.origem === "california"
                      ? "Aguardando colaborador anexar no perfil."
                      : f.tipo_folha_ferias === "abono"
                        ? "Opcional — RH anexa o recibo após o pagamento."
                        : ehRh
                          ? "Aguardando o RH anexar o recibo da contabilidade."
                          : "Aguardando RH anexar."}
                  </p>
                )}
              </div>
              {!anexado && f.origem === "contabilidade" && ehRh && (
                <button
                  type="button"
                  onClick={() => setFolhaAnexando(f)}
                  className="inline-flex items-center gap-1 rounded-lg border border-california-red bg-white px-2.5 py-1 text-xs font-medium text-california-red hover:bg-california-red/5 transition-colors"
                >
                  <Paperclip className="h-3.5 w-3.5" />
                  Anexar
                </button>
              )}
              {anexado && ehRh && f.origem === "contabilidade" && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    title="Baixar PDF"
                    onClick={() => handleBaixarContabil(f.id)}
                    disabled={pendingAcao === "baixar:" + f.id}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-sky-900/70 hover:text-sky-900 hover:bg-sky-100 transition-colors disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  {!fechado && (
                    <>
                      <button
                        type="button"
                        title="Substituir por outro PDF"
                        onClick={() => setFolhaAnexando(f)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-sky-900/70 hover:text-sky-900 hover:bg-sky-100 transition-colors"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Remover anexo"
                        onClick={() =>
                          setConfirmarRemover({
                            tipo: "contabil",
                            folhaId: f.id,
                            rotulo: label,
                          })
                        }
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-california-red/70 hover:text-california-red hover:bg-california-red/10 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {ehRh && !fechado && folhasRascunho.length > 0 && (
        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={() => setConfirmandoEnvio(true)}
            disabled={!botaoHabilitado}
            title={tooltipDesabilitado}
            className="inline-flex items-center gap-2 rounded-lg bg-california-red px-3 py-1.5 text-xs font-medium text-white hover:bg-california-red/90 transition-colors disabled:cursor-not-allowed disabled:opacity-50"
          >
            Enviar ao financeiro
          </button>
        </div>
      )}

      {folhaAnexando && (
        <DialogAnexarReciboContabil
          aberto={!!folhaAnexando}
          folhaId={folhaAnexando.id}
          valorBasePreview={
            folhaAnexando.salario_base
              ? Number(folhaAnexando.salario_base)
              : null
          }
          rotulo={rotuloDoc(
            folhaAnexando.origem,
            folhaAnexando.tipo_folha_ferias,
          )}
          onFechar={() => setFolhaAnexando(null)}
        />
      )}

      {confirmandoEnvio && (
        <DialogConfirmarEnvioFinanceiro
          aberto={confirmandoEnvio}
          lancamentoId={lancamentoId}
          totalFolhasRascunho={folhasRascunho.length}
          valorTotal={valorTotalRascunho}
          dataPagamentoDefault={dataPagamentoDefault}
          onFechar={() => setConfirmandoEnvio(false)}
        />
      )}

      <ConfirmDialog
        open={!!confirmarRemover}
        onOpenChange={(o) => {
          if (!o) {
            setConfirmarRemover(null);
            setErroAcao(null);
          }
        }}
        title="Remover anexo?"
        description={
          confirmarRemover
            ? confirmarRemover.tipo === "contabil"
              ? `O PDF do ${confirmarRemover.rotulo} sai do bucket e a folha volta a ficar sem anexo. Você vai precisar anexar de novo pra enviar ao financeiro.`
              : `A NF de ${confirmarRemover.rotulo} sai do sistema. O colaborador vai precisar reenviar pelo perfil.`
            : undefined
        }
        variant="destructive"
        confirmLabel="Remover"
        pending={pendingAcao === "remover"}
        onConfirm={handleRemoverConfirmado}
      />

      {erroAcao && !confirmarRemover && (
        <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded px-2 py-1 mt-1">
          {erroAcao}
        </p>
      )}
    </div>
  );
}
