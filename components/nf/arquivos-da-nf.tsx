"use client";

/**
 * Os arquivos de um lançamento de People (decisão 322): a lista, com baixar e
 * remover, e o envio de um ou vários. Usada no perfil, na ficha do
 * colaborador e na rescisão.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Download, FileText, Loader2, Trash2, X } from "lucide-react";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import { anexarNfPorEscopoForm, baixarNfColaborador, removerNfColaborador } from "@/lib/nf/anexos-actions";
import { validarArquivoDaNf } from "@/lib/nf/emissor-da-nf";
import type { NfAnexoDoLancamento, NfAnexoEscopo } from "@/lib/types";

type ArquivoDaLista = Pick<NfAnexoDoLancamento, "id" | "arquivo_nome" | "arquivo_tamanho_bytes" | "uploaded_at">;

interface Envio {
  chave: string;
  nome: string;
  estado: "fila" | "enviando" | "erro";
  erro?: string;
}

const tamanhoBr = (b: number) =>
  b >= 1024 * 1024
    ? `${(b / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`
    : `${Math.max(1, Math.round(b / 1024))} KB`;

const diaBr = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });

/** Abre o arquivo em outra aba. Devolve a mensagem quando não dá. */
export async function abrirAnexoDaNf(anexoId: string): Promise<string | null> {
  const r = await baixarNfColaborador(anexoId);
  if (!r.ok) return r.message;
  const a = document.createElement("a");
  a.href = r.url;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  a.click();
  return null;
}

/** O envio de um ou vários arquivos para o lançamento, um por vez: se um
 *  falhar, os outros ficam salvos. `campo` precisa estar na tela. */
export function useEnvioDeNfs(escopoTipo: NfAnexoEscopo, escopoId: string | null) {
  const router = useRouter();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [fila, setFila] = React.useState<Envio[]>([]);
  const enviando = fila.some((e) => e.estado !== "erro");

  async function enviar(files: File[]) {
    if (!escopoId || files.length === 0) return;
    const lote = Date.now();
    const novos = files.map((f, i): Envio => ({ chave: `${lote}-${i}`, nome: f.name, estado: "fila" }));
    setFila((a) => [...a.filter((e) => e.estado !== "erro"), ...novos]);
    for (let i = 0; i < files.length; i++) {
      const { chave } = novos[i];
      const falhou = (erro: string) =>
        setFila((a) => a.map((e) => (e.chave === chave ? { ...e, estado: "erro", erro } : e)));
      const invalido = validarArquivoDaNf(files[i]);
      if (invalido) {
        falhou(invalido);
        continue;
      }
      setFila((a) => a.map((e) => (e.chave === chave ? { ...e, estado: "enviando" } : e)));
      const formData = new FormData();
      formData.append("escopoTipo", escopoTipo);
      formData.append("escopoId", escopoId);
      formData.append("file", files[i]);
      try {
        const r = await anexarNfPorEscopoForm(formData);
        if (!r.ok) {
          falhou(r.message);
          continue;
        }
        setFila((a) => a.filter((e) => e.chave !== chave));
        router.refresh();
      } catch {
        falhou("A conexão caiu durante o envio. Tente de novo.");
      }
    }
  }

  return {
    fila,
    enviando,
    escolher: () => inputRef.current?.click(),
    dispensar: (chave: string) => setFila((a) => a.filter((e) => e.chave !== chave)),
    campo: (
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          void enviar(files);
        }}
      />
    ),
  };
}

export function ArquivosDaNf({
  arquivos,
  envio,
  podeRemover,
  aprovadaEm = null,
}: {
  arquivos: ArquivoDaLista[];
  envio: Pick<ReturnType<typeof useEnvioDeNfs>, "fila" | "dispensar">;
  podeRemover: boolean;
  /** Quando o pagamento foi aprovado: marca o arquivo que chegou depois. */
  aprovadaEm?: string | null;
}) {
  const router = useRouter();
  const [confirmando, setConfirmando] = React.useState<string | null>(null);
  const [removendo, setRemovendo] = React.useState<string | null>(null);
  const [erro, setErro] = React.useState<string | null>(null);

  async function remover(id: string) {
    setConfirmando(null);
    setErro(null);
    setRemovendo(id);
    const r = await removerNfColaborador(id);
    setRemovendo(null);
    if (!r.ok) setErro(r.message);
    else router.refresh();
  }

  if (arquivos.length === 0 && envio.fila.length === 0) return null;
  return (
    <div className="space-y-2">
      <ul className="divide-y divide-border/60 overflow-hidden rounded-lg border border-border/70 bg-muted/20">
        {arquivos.map((a) =>
          confirmando === a.id ? (
            <li key={a.id} className="flex items-center gap-2 bg-california-red/5 px-3 py-2 text-xs">
              <span className="min-w-0 flex-1 truncate">
                Remover <b className="font-semibold">{a.arquivo_nome}</b>?
              </span>
              <button
                type="button"
                onClick={() => setConfirmando(null)}
                className="rounded-md px-2 py-1 font-medium text-muted-foreground hover:bg-muted"
              >
                Cancelar
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => void remover(a.id)}
                className="rounded-md bg-california-red px-2.5 py-1 font-semibold text-white hover:bg-california-red-hover"
              >
                Remover
              </button>
            </li>
          ) : (
            <li key={a.id} className="flex items-center gap-2 px-3 py-2">
              <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <TruncateTooltip
                text={a.arquivo_nome}
                linhas={2}
                className="min-w-0 flex-1 break-words text-xs font-medium leading-snug"
              />
              {aprovadaEm && new Date(a.uploaded_at) > new Date(aprovadaEm) && (
                <span
                  title="Enviado depois da aprovação: fica salvo, mas não entra em Notas Fiscais. Fale com o Financeiro."
                  className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10.5px] font-medium text-amber-800"
                >
                  Após a aprovação
                </span>
              )}
              <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                {diaBr(a.uploaded_at)} · {tamanhoBr(a.arquivo_tamanho_bytes)}
              </span>
              <button
                type="button"
                title="Baixar"
                aria-label={`Baixar ${a.arquivo_nome}`}
                onClick={async () => setErro(await abrirAnexoDaNf(a.id))}
                className="shrink-0 rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Download className="h-3.5 w-3.5" />
              </button>
              {podeRemover && (
                <button
                  type="button"
                  title="Remover"
                  aria-label={`Remover ${a.arquivo_nome}`}
                  disabled={removendo !== null}
                  onClick={() => setConfirmando(a.id)}
                  className="shrink-0 rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-california-red disabled:opacity-50"
                >
                  {removendo === a.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
            </li>
          ),
        )}
        {envio.fila.map((e) => (
          <li
            key={e.chave}
            className={`flex items-center gap-2 px-3 py-2 text-xs ${e.estado === "erro" ? "bg-california-red/5" : ""}`}
          >
            {e.estado === "erro" ? (
              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-california-red" />
            ) : (
              <Loader2
                className={`h-3.5 w-3.5 shrink-0 text-muted-foreground ${e.estado === "enviando" ? "animate-spin" : "opacity-40"}`}
              />
            )}
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium" title={e.nome}>
                {e.nome}
              </span>
              {e.erro && <span className="block text-california-red">Não enviado. {e.erro}</span>}
            </span>
            {e.estado === "erro" ? (
              <button
                type="button"
                onClick={() => envio.dispensar(e.chave)}
                aria-label="Dispensar aviso"
                title="Dispensar"
                className="shrink-0 rounded-md p-1.5 text-muted-foreground hover:bg-muted"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : (
              <span className="shrink-0 text-[11px] text-muted-foreground">
                {e.estado === "enviando" ? "Enviando e conferindo…" : "Na fila"}
              </span>
            )}
          </li>
        ))}
      </ul>
      {erro && (
        <div className="flex items-start gap-2 rounded-lg border border-california-red/20 bg-california-red/5 px-3 py-2 text-xs text-california-red">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{erro}</span>
        </div>
      )}
    </div>
  );
}
