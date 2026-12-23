"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { CheckCircle2, LifeBuoy, ListChecks, Loader2, MapPin } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  ANEXO_LIMITE_MB,
  CATEGORIAS,
  MODULOS,
  PRIORIDADES,
  moduloDaRota,
  type ChamadoCategoria,
  type ChamadoModulo,
  type ChamadoPrioridade,
} from "@/lib/suporte/chamados";
import { abrirChamado } from "@/app/(app)/suporte/actions";
import {
  BotaoAnexar,
  ChipAnexo,
  aceitarArquivos,
  enviarAnexos,
  imagensColadas,
  type ArquivoEscolhido,
} from "./anexos-do-chamado";

const PLACEHOLDER: Record<ChamadoCategoria, string> = {
  duvida: "O que você quer saber?",
  bug: "O que você fez, o que esperava e o que apareceu na tela?",
  ajuste: "O que precisa mudar e por quê?",
  acesso: "Qual tela ou ação você não consegue acessar?",
};

/**
 * Aba "Ajuda" na borda direita de toda tela logada (decisão 352, D1). Abre
 * direto o formulário do chamado, já com quem está logado, o perfil e a
 * tela atual.
 */
export function BotaoSuporte({
  usuarioId,
  nome,
  perfil,
  ehSuporte,
  pendentes,
}: {
  usuarioId: string;
  nome: string;
  /** Rótulo do perfil do vínculo ativo (roleLabel). */
  perfil: string;
  /** Administrador: o atalho leva à fila, não a "Meus chamados". */
  ehSuporte: boolean;
  /**
   * Chamados que pedem ação do suporte (decisão 352, D9). Só o
   * administrador recebe um número; para os outros papéis, 0.
   */
  pendentes: number;
}) {
  const comContador = ehSuporte && pendentes > 0;
  const numero = pendentes > 99 ? "99+" : String(pendentes);
  const dicaContador = `${pendentes} ${pendentes === 1 ? "chamado pede ação" : "chamados pedem ação"}`;
  const rota = usePathname() ?? "";
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [categoria, setCategoria] = React.useState<ChamadoCategoria | "">("");
  const [modulo, setModulo] = React.useState<ChamadoModulo>("outro");
  const [prioridade, setPrioridade] = React.useState<ChamadoPrioridade>("normal");
  const [descricao, setDescricao] = React.useState("");
  const [anexos, setAnexos] = React.useState<ArquivoEscolhido[]>([]);
  const [erro, setErro] = React.useState<string | null>(null);
  const [tentou, setTentou] = React.useState(false);
  const [enviando, setEnviando] = React.useState(false);
  const [arrastando, setArrastando] = React.useState(false);
  const [aberto, setAberto] = React.useState<{ id: string; numero: number; falhas: number } | null>(null);

  function abrir() {
    setCategoria("");
    setModulo(moduloDaRota(rota));
    setPrioridade("normal");
    setDescricao("");
    setAnexos([]);
    setErro(null);
    setTentou(false);
    setAberto(null);
    setOpen(true);
  }

  function somar(files: File[]) {
    const r = aceitarArquivos(files);
    setAnexos((a) => [...a, ...r.ok]);
    setErro(r.erro);
  }

  async function enviar() {
    setTentou(true);
    if (!categoria || descricao.trim().length === 0) return;
    setEnviando(true);
    setErro(null);
    const r = await abrirChamado({ rota, categoria, modulo, prioridade, descricao });
    if (!r.ok) {
      setEnviando(false);
      setErro(r.message);
      return;
    }
    const falhas = await enviarAnexos({
      tenantId: r.tenantId,
      chamadoId: r.id,
      mensagemId: null,
      enviadoPor: usuarioId,
      arquivos: anexos,
    });
    setEnviando(false);
    setAberto({ id: r.id, numero: r.numero, falhas });
    // Na fila, a lista; para o administrador, também o número da aba.
    if (ehSuporte || rota.startsWith("/suporte")) router.refresh();
  }

  const faltaCategoria = tentou && !categoria;
  const faltaDescricao = tentou && descricao.trim().length === 0;

  return (
    <>
      <button
        type="button"
        onClick={abrir}
        aria-label={comContador ? `Ajuda / Suporte: ${dicaContador}` : "Ajuda / Suporte"}
        title={comContador ? dicaContador : "Ajuda / Suporte"}
        className="fixed right-0 top-1/2 z-40 flex -translate-y-1/2 flex-col items-center gap-1.5 rounded-l-lg border border-r-0 border-border bg-white px-1.5 py-3 text-muted-foreground shadow-soft transition-colors hover:bg-california-red hover:text-white"
      >
        <LifeBuoy className="h-4 w-4" />
        <span className="text-[11px] font-semibold">Ajuda</span>
        {comContador && (
          <span className="absolute -left-2 -top-2 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-california-red px-1 text-[10.5px] font-bold leading-none text-white ring-2 ring-white">
            {numero}
          </span>
        )}
      </button>

      <Dialog open={open} onOpenChange={(v) => !enviando && setOpen(v)}>
        <DialogContent className="max-w-[560px]">
          {aberto ? (
            <div className="flex flex-col items-center gap-3 py-4 text-center">
              <CheckCircle2 className="h-10 w-10 text-emerald-600" />
              <DialogTitle className="text-lg">Chamado #{aberto.numero} aberto</DialogTitle>
              <DialogDescription>
                {ehSuporte ? "Ele já está na fila de suporte." : "A resposta do suporte aparece em Meus chamados."}
              </DialogDescription>
              {aberto.falhas > 0 && (
                <p className="text-xs text-red-600">
                  {aberto.falhas === 1 ? "Um anexo não subiu." : `${aberto.falhas} anexos não subiram.`} Anexe de novo pela conversa do chamado.
                </p>
              )}
              <div className="mt-2 flex gap-2">
                <Button variant="outline" onClick={() => setOpen(false)}>
                  Fechar
                </Button>
                <Button asChild>
                  <Link href={`/suporte?chamado=${aberto.id}`} prefetch={false} onClick={() => setOpen(false)}>
                    Ver chamado
                  </Link>
                </Button>
              </div>
            </div>
          ) : (
            <>
              <DialogHeader>
                <div className="flex items-start justify-between gap-3 pr-6">
                  <div>
                    <DialogTitle>Abrir chamado</DialogTitle>
                    <DialogDescription className="mt-1">
                      Dúvida, erro ou pedido de ajuste. O suporte responde por aqui.
                    </DialogDescription>
                  </div>
                  <Link
                    href="/suporte"
                    prefetch={false}
                    onClick={() => setOpen(false)}
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-semibold text-california-red hover:underline"
                  >
                    <ListChecks className="h-3.5 w-3.5" />
                    {ehSuporte ? "Fila de suporte" : "Meus chamados"}
                    {comContador && (
                      <span
                        title={dicaContador}
                        className="ml-0.5 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-california-red px-1 text-[10.5px] font-bold leading-none text-white"
                      >
                        {numero}
                      </span>
                    )}
                  </Link>
                </div>
              </DialogHeader>

              <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                <span className="truncate font-semibold text-foreground">{nome}</span>
                <span>·</span>
                <span className="whitespace-nowrap">{perfil}</span>
                <span className="ml-auto inline-flex min-w-0 items-center gap-1" title="A tela de onde você abriu o chamado">
                  <MapPin className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate font-mono text-[11px]">{rota}</span>
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Categoria</Label>
                  <Select value={categoria} onValueChange={(v) => setCategoria(v as ChamadoCategoria)}>
                    <SelectTrigger className={cn("h-10", faltaCategoria && "border-red-400")}>
                      <SelectValue placeholder="Escolha" />
                    </SelectTrigger>
                    <SelectContent>
                      {CATEGORIAS.map((c) => (
                        <SelectItem key={c.v} value={c.v}>
                          {c.l}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {faltaCategoria && <p className="text-[11px] text-red-600">Escolha a categoria.</p>}
                </div>
                <div className="space-y-1.5">
                  <Label>Módulo</Label>
                  <Select value={modulo} onValueChange={(v) => setModulo(v as ChamadoModulo)}>
                    <SelectTrigger className="h-10">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {MODULOS.map((m) => (
                        <SelectItem key={m.v} value={m.v}>
                          {m.l}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Prioridade</Label>
                <div className="grid grid-cols-3 gap-1 rounded-lg border border-border bg-muted/40 p-1">
                  {PRIORIDADES.map((p) => (
                    <button
                      key={p.v}
                      type="button"
                      aria-pressed={prioridade === p.v}
                      onClick={() => setPrioridade(p.v)}
                      className={cn(
                        "rounded-md px-2 py-1.5 text-xs font-semibold transition-colors",
                        prioridade === p.v
                          ? p.v === "bloqueante"
                            ? "bg-red-600 text-white shadow-sm"
                            : "bg-white text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {p.l}
                    </button>
                  ))}
                </div>
                {prioridade === "bloqueante" && (
                  <p className="text-[11px] text-red-700">Use quando o problema impede o seu trabalho agora.</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label>Descrição</Label>
                <Textarea
                  rows={5}
                  maxLength={5000}
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                  placeholder={categoria ? PLACEHOLDER[categoria] : "Conte o que aconteceu."}
                  className={cn("resize-none", faltaDescricao && "border-red-400")}
                  onPaste={(e) => {
                    const imgs = imagensColadas(e);
                    if (imgs.length) {
                      e.preventDefault();
                      somar(imgs);
                    }
                  }}
                />
                {faltaDescricao && <p className="text-[11px] text-red-600">Descreva o chamado.</p>}
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setArrastando(true);
                }}
                onDragLeave={() => setArrastando(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setArrastando(false);
                  somar(Array.from(e.dataTransfer.files));
                }}
                className={cn(
                  "rounded-lg border border-dashed px-3 py-2.5 transition-colors",
                  arrastando ? "border-california-red bg-california-red/5" : "border-border",
                )}
              >
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <BotaoAnexar onArquivos={somar} rotulo="Anexar print ou arquivo" className="text-foreground" disabled={enviando} />
                  <span>· arraste ou cole com Ctrl+V · PDF ou imagem, até {ANEXO_LIMITE_MB} MB</span>
                </div>
                {anexos.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {anexos.map((a, i) => (
                      <ChipAnexo
                        key={i}
                        nome={a.nome}
                        tamanho={a.tamanho}
                        onRemover={enviando ? undefined : () => setAnexos((x) => x.filter((_, j) => j !== i))}
                      />
                    ))}
                  </div>
                )}
              </div>
              {erro && <p className="-mt-2 text-xs text-red-600">{erro}</p>}

              <div className="flex justify-end gap-2 pt-1">
                <Button variant="outline" onClick={() => setOpen(false)} disabled={enviando}>
                  Cancelar
                </Button>
                <Button onClick={enviar} disabled={enviando}>
                  {enviando && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                  Enviar chamado
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
