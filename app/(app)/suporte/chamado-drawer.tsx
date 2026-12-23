"use client";

import * as React from "react";
import Link from "next/link";
import { Loader2, MapPin, Send, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { roleLabel } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogClose, DialogDescription, DialogTitle, DrawerContent } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  PRIORIDADE_CORES,
  STATUS,
  STATUS_CORES,
  categoriaLabel,
  dataHoraCurta,
  moduloLabel,
  prioridadeLabel,
  statusLabel,
  type ChamadoDetalhe,
  type ChamadoStatus,
  type MensagemChamado,
} from "@/lib/suporte/chamados";
import {
  BotaoAnexar,
  ChipAnexo,
  aceitarArquivos,
  enviarAnexos,
  imagensColadas,
  type ArquivoEscolhido,
} from "@/components/suporte/anexos-do-chamado";
import { carregarChamado, responderChamado, trocarStatusChamado } from "./actions";

function iniciais(nome: string) {
  return nome
    .split(" ")
    .filter(Boolean)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function Pilula({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold", className)}>
      {children}
    </span>
  );
}

/** O status num Select, para a troca rápida do administrador. */
export function SeletorDeStatus({
  chamadoId,
  status,
  onTrocou,
  compacto,
}: {
  chamadoId: string;
  status: ChamadoStatus;
  onTrocou: () => void;
  compacto?: boolean;
}) {
  const [pendente, setPendente] = React.useState(false);
  return (
    <Select
      value={status}
      disabled={pendente}
      onValueChange={async (v) => {
        setPendente(true);
        const r = await trocarStatusChamado({ chamadoId, status: v as ChamadoStatus });
        setPendente(false);
        if (!r.ok) window.alert(r.message);
        onTrocou();
      }}
    >
      <SelectTrigger
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        aria-label="Status do chamado"
        className={cn(
          "rounded-full border font-semibold",
          compacto ? "h-7 w-[172px] px-2.5 text-[11.5px]" : "h-8 w-[190px] px-3 text-xs",
          STATUS_CORES[status],
        )}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent onClick={(e) => e.stopPropagation()}>
        {STATUS.map((s) => (
          <SelectItem key={s.v} value={s.v}>
            {s.l}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Balao({ m, minha }: { m: MensagemChamado; minha: boolean }) {
  if (m.tipo === "status") {
    return (
      <p className="text-center text-[11px] text-muted-foreground">
        Status: {m.statusNovo ? statusLabel(m.statusNovo) : "—"} · {m.autorNome} · {dataHoraCurta(m.criadoEm)}
      </p>
    );
  }
  return (
    <div className={cn("flex items-start gap-2", minha && "flex-row-reverse")}>
      <div
        className={cn(
          "inline-flex h-7 w-7 flex-none items-center justify-center rounded-full text-[10.5px] font-bold text-white",
          m.doSuporte ? "bg-[#1e4fa3]" : "bg-california-red",
        )}
      >
        {iniciais(m.autorNome)}
      </div>
      <div className={cn("max-w-[78%] space-y-1", minha && "text-right")}>
        <p className="text-[11px] text-muted-foreground">
          <span className="font-semibold text-foreground">{m.autorNome}</span>
          {m.doSuporte && (
            <span className="ml-1 rounded bg-[#1e4fa3]/10 px-1 py-px text-[10px] font-semibold text-[#1e4fa3]">Suporte</span>
          )}
          <span className="ml-1.5">{dataHoraCurta(m.criadoEm)}</span>
        </p>
        <div
          className={cn(
            "whitespace-pre-wrap break-words rounded-xl px-3 py-2 text-left text-[13px] leading-relaxed",
            minha ? "rounded-tr-sm bg-california-dark text-white" : "rounded-tl-sm border border-border bg-white text-foreground",
          )}
        >
          {m.texto}
          {m.anexos.length > 0 && (
            <div className={cn("flex flex-wrap gap-1.5", m.texto && "mt-2")}>
              {m.anexos.map((a) => (
                <ChipAnexo key={a.id} nome={a.nome} tamanho={a.tamanho} path={a.path} escuro={minha} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * O chamado aberto: descrição, anexos e conversa. Carrega o detalhe ao abrir
 * e de novo a cada resposta ou troca de status.
 */
export function ChamadoDrawer({
  chamadoId,
  ehSuporte,
  usuarioId,
  onFechar,
  onMudou,
}: {
  chamadoId: string | null;
  ehSuporte: boolean;
  usuarioId: string;
  onFechar: () => void;
  /** Avisa a lista para recarregar. */
  onMudou: () => void;
}) {
  const [chamado, setChamado] = React.useState<ChamadoDetalhe | null>(null);
  const [erroCarga, setErroCarga] = React.useState<string | null>(null);
  const [texto, setTexto] = React.useState("");
  const [anexos, setAnexos] = React.useState<ArquivoEscolhido[]>([]);
  const [erro, setErro] = React.useState<string | null>(null);
  const [enviando, setEnviando] = React.useState(false);
  const fimRef = React.useRef<HTMLDivElement>(null);

  const recarregar = React.useCallback(async (id: string) => {
    const r = await carregarChamado(id);
    if (r.ok) {
      setChamado(r.chamado);
      setErroCarga(null);
    } else {
      setErroCarga(r.message);
    }
  }, []);

  React.useEffect(() => {
    setChamado(null);
    setErroCarga(null);
    setTexto("");
    setAnexos([]);
    setErro(null);
    if (chamadoId) void recarregar(chamadoId);
  }, [chamadoId, recarregar]);

  React.useEffect(() => {
    fimRef.current?.scrollIntoView({ block: "end" });
  }, [chamado?.mensagens.length, chamado?.id]);

  function somar(files: File[]) {
    const r = aceitarArquivos(files);
    setAnexos((a) => [...a, ...r.ok]);
    setErro(r.erro);
  }

  async function enviar() {
    if (!chamado || enviando || (!texto.trim() && anexos.length === 0)) return;
    setEnviando(true);
    setErro(null);
    const r = await responderChamado({ chamadoId: chamado.id, texto, temAnexo: anexos.length > 0 });
    if (!r.ok) {
      setEnviando(false);
      setErro(r.message);
      return;
    }
    const falhas = await enviarAnexos({
      tenantId: r.tenantId,
      chamadoId: chamado.id,
      mensagemId: r.mensagemId,
      enviadoPor: usuarioId,
      arquivos: anexos,
    });
    setTexto("");
    setAnexos([]);
    if (falhas > 0) setErro(falhas === 1 ? "Um anexo não subiu. Tente anexar de novo." : `${falhas} anexos não subiram. Tente anexar de novo.`);
    await recarregar(chamado.id);
    setEnviando(false);
    onMudou();
  }

  const fechadoParaMim = chamado?.status === "resolvido" && !ehSuporte;

  return (
    <Dialog open={!!chamadoId} onOpenChange={(v) => !v && onFechar()}>
      <DrawerContent className="sm:max-w-[640px]">
        <DialogClose
          className="absolute right-4 top-5 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label="Fechar"
        >
          <X className="h-4 w-4" />
        </DialogClose>

        {!chamado ? (
          <div className="flex flex-1 items-center justify-center p-8 text-sm text-muted-foreground">
            <DialogTitle className="sr-only">Chamado</DialogTitle>
            <DialogDescription className="sr-only">Carregando o chamado</DialogDescription>
            {erroCarga ?? <Loader2 className="h-5 w-5 animate-spin" />}
          </div>
        ) : (
          <>
            <div className="space-y-3 border-b border-border px-6 pb-4 pr-12 pt-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Chamado #{chamado.numero}</p>
                  <DialogTitle className="mt-0.5 text-lg">
                    {categoriaLabel(chamado.categoria)} · {moduloLabel(chamado.modulo)}
                  </DialogTitle>
                </div>
                {ehSuporte ? (
                  <SeletorDeStatus
                    chamadoId={chamado.id}
                    status={chamado.status}
                    onTrocou={() => {
                      void recarregar(chamado.id);
                      onMudou();
                    }}
                  />
                ) : (
                  <Pilula className={STATUS_CORES[chamado.status]}>{statusLabel(chamado.status)}</Pilula>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
                <Pilula className={PRIORIDADE_CORES[chamado.prioridade]}>{prioridadeLabel(chamado.prioridade)}</Pilula>
                <DialogDescription asChild>
                  <span>
                    Aberto por <span className="font-semibold text-foreground">{chamado.usuarioNome}</span> (
                    {roleLabel(chamado.perfil)}) em {dataHoraCurta(chamado.criadoEm)}
                  </span>
                </DialogDescription>
                <Link
                  href={chamado.rotaOrigem || "/home"}
                  prefetch={false}
                  className="inline-flex min-w-0 items-center gap-1 hover:text-california-red"
                  title="Abrir a tela de onde o chamado veio"
                >
                  <MapPin className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate font-mono text-[11px]">{chamado.rotaOrigem}</span>
                </Link>
              </div>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto bg-[#FAFAFA] px-6 py-5">
              <div className="rounded-xl border border-border bg-white p-4">
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Descrição</p>
                <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-foreground">{chamado.descricao}</p>
                {chamado.anexos.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {chamado.anexos.map((a) => (
                      <ChipAnexo key={a.id} nome={a.nome} tamanho={a.tamanho} path={a.path} />
                    ))}
                  </div>
                )}
              </div>
              {chamado.mensagens.length === 0 && (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  {ehSuporte ? "Nenhuma resposta ainda." : "O suporte ainda não respondeu."}
                </p>
              )}
              {chamado.mensagens.map((m) => (
                <Balao key={m.id} m={m} minha={m.autorId === usuarioId} />
              ))}
              <div ref={fimRef} />
            </div>

            {fechadoParaMim ? (
              <div className="border-t border-border bg-emerald-50/60 px-6 py-4 text-center text-xs text-emerald-800">
                Chamado resolvido. Se precisar de mais alguma coisa, abra um novo chamado pelo botão Ajuda.
              </div>
            ) : (
              <div className="space-y-2 border-t border-border px-6 py-4">
                <Textarea
                  rows={3}
                  maxLength={5000}
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                  className="resize-none"
                  placeholder={ehSuporte ? `Responder a ${chamado.usuarioNome.split(" ")[0]}…` : "Escreva uma resposta…"}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void enviar();
                  }}
                  onPaste={(e) => {
                    const imgs = imagensColadas(e);
                    if (imgs.length) {
                      e.preventDefault();
                      somar(imgs);
                    }
                  }}
                />
                {anexos.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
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
                {erro && <p className="text-xs text-red-600">{erro}</p>}
                <div className="flex items-center justify-between">
                  <BotaoAnexar onArquivos={somar} rotulo="Anexar" disabled={enviando} />
                  <Button size="sm" onClick={enviar} disabled={enviando || (!texto.trim() && anexos.length === 0)}>
                    {enviando ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-3.5 w-3.5" />}
                    Enviar
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </DrawerContent>
    </Dialog>
  );
}
