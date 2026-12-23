"use client";

import * as React from "react";
import { FileText, ImageIcon, Paperclip, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { chaveDoAnexo } from "@/lib/chave-do-anexo";
import { ANEXO_LIMITE_MB, ANEXO_TIPOS, BUCKET_CHAMADOS } from "@/lib/suporte/chamados";

/** Arquivo escolhido na tela, ainda não enviado. */
export interface ArquivoEscolhido {
  nome: string;
  tamanho: number;
  file: File;
}

/** Valida os arquivos escolhidos (tipo e tamanho); devolve o erro, se houver. */
export function aceitarArquivos(files: File[]): { ok: ArquivoEscolhido[]; erro: string | null } {
  const ok: ArquivoEscolhido[] = [];
  let erro: string | null = null;
  for (const f of files) {
    if (!(ANEXO_TIPOS as readonly string[]).includes(f.type)) {
      erro = `"${f.name || "arquivo"}" não é PDF nem imagem.`;
      continue;
    }
    if (f.size > ANEXO_LIMITE_MB * 1024 * 1024) {
      erro = `"${f.name}" passa de ${ANEXO_LIMITE_MB} MB.`;
      continue;
    }
    ok.push({ nome: f.name || "print-colado.png", tamanho: f.size, file: f });
  }
  return { ok, erro };
}

/** As imagens coladas com Ctrl+V. */
export function imagensColadas(e: React.ClipboardEvent): File[] {
  return Array.from(e.clipboardData.files).filter((f) => f.type.startsWith("image/"));
}

/**
 * Sobe os arquivos para o bucket e registra cada um em chamado_anexos. A
 * policy do bucket só aceita a pasta de um chamado que a pessoa enxerga.
 * Devolve quantos falharam (o chamado ou a resposta já existem).
 */
export async function enviarAnexos(args: {
  tenantId: string;
  chamadoId: string;
  mensagemId: string | null;
  enviadoPor: string;
  arquivos: ArquivoEscolhido[];
}): Promise<number> {
  if (args.arquivos.length === 0) return 0;
  const supabase = createClient();
  const resultados = await Promise.all(
    args.arquivos.map(async (a) => {
      const id = crypto.randomUUID();
      const path = chaveDoAnexo(`${args.tenantId}/${args.chamadoId}/`, id, a.file);
      const up = await supabase.storage
        .from(BUCKET_CHAMADOS)
        .upload(path, a.file, { contentType: a.file.type, upsert: false });
      if (up.error) {
        console.error("Envio do anexo do chamado falhou:", a.nome, up.error);
        return false;
      }
      const { error } = await supabase.from("chamado_anexos").insert({
        id,
        tenant_id: args.tenantId,
        chamado_id: args.chamadoId,
        mensagem_id: args.mensagemId,
        enviado_por: args.enviadoPor,
        arquivo_path: path,
        arquivo_nome_original: a.nome.slice(0, 255),
        tamanho_bytes: a.tamanho,
        content_type: a.file.type,
      });
      if (error) {
        console.error("Registro do anexo do chamado falhou:", a.nome, error);
        return false;
      }
      return true;
    }),
  );
  return resultados.filter((r) => !r).length;
}

export function tamanhoLegivel(b: number) {
  return b >= 1024 * 1024
    ? `${(b / 1024 / 1024).toFixed(1).replace(".", ",")} MB`
    : `${Math.max(1, Math.round(b / 1024))} KB`;
}

async function abrirAnexo(path: string) {
  // Abre a aba já no clique: o navegador barra janela aberta depois de um await.
  const aba = window.open("", "_blank");
  const { data, error } = await createClient().storage.from(BUCKET_CHAMADOS).createSignedUrl(path, 300);
  if (error || !data?.signedUrl) {
    aba?.close();
    window.alert("Não foi possível abrir o arquivo.");
    return;
  }
  if (aba) aba.location.href = data.signedUrl;
  else window.location.href = data.signedUrl;
}

/** Chip de anexo. Com `path`, abre o arquivo; com `onRemover`, mostra o X. */
export function ChipAnexo({
  nome,
  tamanho,
  path,
  onRemover,
  escuro,
}: {
  nome: string;
  tamanho: number;
  path?: string;
  onRemover?: () => void;
  escuro?: boolean;
}) {
  const Icone = /\.pdf$/i.test(nome) ? FileText : ImageIcon;
  return (
    <span
      className={cn(
        "inline-flex max-w-[260px] items-center gap-1.5 rounded-md border px-2 py-1 text-[11.5px]",
        escuro ? "border-white/25 bg-white/10 text-white" : "border-border bg-white text-foreground",
      )}
    >
      <Icone className={cn("h-3.5 w-3.5 shrink-0", /\.pdf$/i.test(nome) ? "text-red-600" : escuro ? "text-white" : "text-sky-700")} />
      {path ? (
        <button type="button" className="truncate font-medium hover:underline" title={nome} onClick={() => void abrirAnexo(path)}>
          {nome}
        </button>
      ) : (
        <span className="truncate font-medium" title={nome}>{nome}</span>
      )}
      <span className={escuro ? "text-white/70" : "text-muted-foreground"}>{tamanhoLegivel(tamanho)}</span>
      {onRemover && (
        <button
          type="button"
          onClick={onRemover}
          aria-label={`Remover ${nome}`}
          className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </span>
  );
}

/** Clipe que abre o seletor de arquivos. */
export function BotaoAnexar({
  onArquivos,
  className,
  rotulo,
  disabled,
}: {
  onArquivos: (f: File[]) => void;
  className?: string;
  rotulo?: string;
  disabled?: boolean;
}) {
  const ref = React.useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => ref.current?.click()}
        className={cn("inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-california-red disabled:opacity-50", className)}
        aria-label="Anexar arquivo"
        title="Anexar print ou arquivo"
      >
        <Paperclip className="h-4 w-4" />
        {rotulo}
      </button>
      <input
        ref={ref}
        type="file"
        multiple
        accept={ANEXO_TIPOS.join(",")}
        className="hidden"
        onChange={(e) => {
          onArquivos(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
    </>
  );
}
