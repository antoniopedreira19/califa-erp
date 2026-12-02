"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Loader2,
  Upload,
  Download,
  Trash2,
  Check,
  FileText,
  AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";

export type AnexoInfo = {
  nome: string;
  tamanho_bytes: number;
  uploaded_at: string | null;
} | null;

/**
 * Card genérico pra anexos (distrato e NF). Recebe o nome, estado atual
 * do anexo e três funções: upload, download, remove. Faz a parte visual
 * + estado de loading/erro.
 */
export function CardAnexo({
  titulo,
  icone,
  anexo,
  descricao,
  podeEditar,
  onUpload,
  onDownload,
  onRemover,
  acaoExtra,
}: {
  titulo: string;
  icone: React.ReactNode;
  anexo: AnexoInfo;
  descricao: string;
  podeEditar: boolean;
  onUpload: (file: File) => Promise<{ ok: boolean; message?: string }>;
  onDownload: () => Promise<{ ok: boolean; url?: string; nome?: string; message?: string }>;
  onRemover?: () => Promise<{ ok: boolean; message?: string }>;
  acaoExtra?: React.ReactNode;
}) {
  const router = useRouter();
  const [erro, setErro] = React.useState<string | null>(null);
  const [subindo, startSubir] = React.useTransition();
  const [baixando, startBaixar] = React.useTransition();
  const [removendo, startRemover] = React.useTransition();
  const inputRef = React.useRef<HTMLInputElement>(null);

  function handleSelectFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setErro(null);
    startSubir(async () => {
      const r = await onUpload(file);
      if (!r.ok) {
        setErro(r.message ?? "Falha ao anexar.");
        return;
      }
      router.refresh();
    });
  }

  function handleDownload() {
    setErro(null);
    startBaixar(async () => {
      const r = await onDownload();
      if (!r.ok || !r.url) {
        setErro(r.message ?? "Falha ao baixar.");
        return;
      }
      const a = document.createElement("a");
      a.href = r.url;
      a.download = r.nome ?? anexo?.nome ?? "arquivo.pdf";
      a.target = "_blank";
      document.body.appendChild(a);
      a.click();
      a.remove();
    });
  }

  function handleRemover() {
    if (!onRemover) return;
    if (!confirm("Remover este arquivo? A ação é imediata.")) return;
    setErro(null);
    startRemover(async () => {
      const r = await onRemover();
      if (!r.ok) {
        setErro(r.message ?? "Falha ao remover.");
        return;
      }
      router.refresh();
    });
  }

  const busy = subindo || baixando || removendo;

  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-soft">
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-california-red/10 p-2 shrink-0">
          {icone}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-base font-semibold">{titulo}</h3>
            {anexo && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
                <Check className="h-3 w-3" /> anexado
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">{descricao}</p>
        </div>
      </div>

      {anexo ? (
        <div className="mt-4 rounded-lg border border-border bg-muted/30 p-3">
          <div className="flex items-center gap-3">
            <FileText className="h-5 w-5 text-muted-foreground shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate" title={anexo.nome}>
                {anexo.nome}
              </p>
              <p className="text-xs text-muted-foreground tabular-nums">
                {formatarBytes(anexo.tamanho_bytes)}
                {anexo.uploaded_at && (
                  <> · {formatarDataHora(anexo.uploaded_at)}</>
                )}
              </p>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2 flex-wrap">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownload}
              disabled={busy}
              className="gap-1.5"
            >
              {baixando ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Baixar
            </Button>
            {podeEditar && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => inputRef.current?.click()}
                  disabled={busy}
                  className="gap-1.5"
                >
                  {subindo ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  Substituir
                </Button>
                {onRemover && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleRemover}
                    disabled={busy}
                    className="gap-1.5 text-california-red hover:text-california-red"
                  >
                    {removendo ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                    Remover
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      ) : podeEditar ? (
        <div className="mt-4 rounded-lg border border-dashed border-border bg-muted/20 p-4 text-center">
          <Upload className="mx-auto h-5 w-5 text-muted-foreground" />
          <p className="mt-1.5 text-xs text-muted-foreground">
            PDF até 10 MB
          </p>
          <Button
            type="button"
            size="sm"
            onClick={() => inputRef.current?.click()}
            disabled={busy}
            className="mt-3 gap-1.5 bg-california-red hover:bg-california-red/90"
          >
            {subindo ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5" />
            )}
            Anexar arquivo
          </Button>
        </div>
      ) : (
        <div className="mt-4 rounded-lg border border-dashed border-border bg-muted/20 p-4 text-center text-sm text-muted-foreground">
          Nenhum arquivo anexado.
        </div>
      )}

      {acaoExtra && <div className="mt-3">{acaoExtra}</div>}

      {erro && (
        <div className="mt-3 flex gap-2 rounded-lg border border-california-red/30 bg-california-red/5 p-2.5 text-xs text-california-red">
          <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          {erro}
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={handleSelectFile}
      />
    </div>
  );
}

function formatarBytes(b: number): string {
  if (b <= 0) return "—";
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

function formatarDataHora(iso: string): string {
  const d = new Date(iso);
  return (
    d.toLocaleDateString("pt-BR") +
    " às " +
    d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
  );
}
