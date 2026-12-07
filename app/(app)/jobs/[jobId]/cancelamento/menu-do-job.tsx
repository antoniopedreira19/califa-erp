"use client";

/**
 * O menu "⋯" do cabeçalho do job, ao lado da Equipe (decisão 169, opção A
 * do protótipo de 13/10/2026): a porta do pedido de cancelamento e, desde
 * a decisão 296, a do "Renomear job" — o nome da PRODUÇÃO (`jobs.nome`) e
 * o do orçamento de origem. O nome do financeiro (`jobs.nome_financeiro`,
 * decisão 243) não muda por aqui.
 *
 * Os dois itens têm portas próprias: o renomear aparece para quem pode
 * renomear (GP e administrador) em job aberto; o cancelamento, nas regras
 * de antes. Sem nenhum dos dois, o "⋯" não aparece.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Ban, MoreHorizontal, Pencil } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { SolicitarCancelamentoDialog, type PPDoPedido } from "./solicitar-cancelamento-dialog";
import { renomearJob } from "../actions-renomear";

const MIN_NOME = 2;
const MAX_NOME = 200;

export function MenuDoJob({
  jobId,
  jobCodigo,
  pps,
  travaForaDasPPs,
  podeCancelar = true,
  renomear = null,
}: {
  jobId: string;
  jobCodigo: string;
  pps: PPDoPedido[];
  travaForaDasPPs: string | null;
  /** O "Solicitar cancelamento" (as regras de `mostraMenuDoJob`). */
  podeCancelar?: boolean;
  /** O "Renomear job": null quando quem vê não pode renomear. */
  renomear?: { nome: string } | null;
}) {
  const [menu, setMenu] = React.useState(false);
  const [pedido, setPedido] = React.useState(false);
  const [renomeando, setRenomeando] = React.useState(false);

  return (
    <>
      <Popover open={menu} onOpenChange={setMenu}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="Mais ações do job"
            className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-lg border border-border bg-white text-foreground transition-colors hover:bg-accent"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[248px] p-1">
          {renomear && (
            <button
              type="button"
              onClick={() => {
                setMenu(false);
                setRenomeando(true);
              }}
              className="flex w-full items-start gap-2.5 rounded-lg px-3 py-2 text-left transition-colors hover:bg-accent"
            >
              <Pencil className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold">Renomear job</span>
                <span className="block text-[11.5px] text-muted-foreground">
                  O nome no financeiro não muda
                </span>
              </span>
            </button>
          )}
          {podeCancelar && (
            <button
              type="button"
              onClick={() => {
                setMenu(false);
                setPedido(true);
              }}
              className="flex w-full items-start gap-2.5 rounded-lg px-3 py-2 text-left transition-colors hover:bg-california-red/5"
            >
              <Ban className="mt-0.5 h-4 w-4 shrink-0 text-california-red" />
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-california-red">
                  Solicitar cancelamento
                </span>
                <span className="block text-[11.5px] text-muted-foreground">
                  O financeiro aprova ou recusa
                </span>
              </span>
            </button>
          )}
        </PopoverContent>
      </Popover>
      {podeCancelar && (
        <SolicitarCancelamentoDialog
          open={pedido}
          onOpenChange={setPedido}
          jobId={jobId}
          jobCodigo={jobCodigo}
          pps={pps}
          travaForaDasPPs={travaForaDasPPs}
        />
      )}
      {renomear && (
        <RenomearJobDialog
          open={renomeando}
          onOpenChange={setRenomeando}
          jobId={jobId}
          jobCodigo={jobCodigo}
          nome={renomear.nome}
        />
      )}
    </>
  );
}

/** O pop-up do "Renomear job": só o nome da produção. */
function RenomearJobDialog({
  open,
  onOpenChange,
  jobId,
  jobCodigo,
  nome,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  jobId: string;
  jobCodigo: string;
  nome: string;
}) {
  const router = useRouter();
  const [valor, setValor] = React.useState(nome);
  const [erro, setErro] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();
  const campo = React.useRef<HTMLInputElement>(null);

  // Cada abertura começa do nome atual, com o texto selecionado.
  React.useEffect(() => {
    if (!open) return;
    setValor(nome);
    setErro(null);
    const t = setTimeout(() => campo.current?.select(), 30);
    return () => clearTimeout(t);
  }, [open, nome]);

  const limpo = valor.trim().replace(/\s+/g, " ");
  const curto = limpo.length < MIN_NOME;
  const igual = limpo === nome.trim();

  function salvar() {
    if (curto || igual || pending) return;
    setErro(null);
    startTransition(async () => {
      const r = await renomearJob(jobId, limpo);
      if (!r.ok) {
        setErro(r.message);
        return;
      }
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="max-w-[520px]">
        <DialogHeader>
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-muted text-foreground">
              <Pencil className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1 pr-6">
              <DialogTitle className="text-[19px]">
                Renomear <span className="whitespace-nowrap">{jobCodigo}</span>
              </DialogTitle>
              <DialogDescription className="pt-1.5 text-[13.5px] leading-relaxed">
                Muda o nome do job na produção.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form
          className="space-y-4"
          onSubmit={(ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            salvar();
          }}
        >
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2.5">
              <label htmlFor="nome-do-job" className="text-[12.5px] font-semibold">
                Nome do job <span className="text-california-red">*</span>
              </label>
              <span className="font-mono text-[11px] text-muted-foreground">
                {valor.length}/{MAX_NOME}
              </span>
            </div>
            <input
              id="nome-do-job"
              ref={campo}
              value={valor}
              maxLength={MAX_NOME}
              onChange={(ev) => setValor(ev.target.value)}
              className={cn(
                "h-11 w-full rounded-lg border bg-white px-3.5 text-[14px] outline-none focus:ring-2 focus:ring-california-red/20",
                curto && valor.length > 0 ? "border-california-red" : "border-border",
              )}
            />
            {curto && (
              <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-california-red">
                <AlertCircle className="h-3 w-3" />
                Informe o nome do job (mín. {MIN_NOME} caracteres).
              </span>
            )}
          </div>

          {erro && (
            <div className="flex items-start gap-2 rounded-xl border border-california-red/20 bg-california-red/5 px-4 py-3 text-sm text-california-red">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{erro}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              disabled={pending}
              className="rounded-lg border border-border bg-white px-4 py-2.5 text-[13.5px] font-semibold transition-colors hover:bg-muted disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={pending || curto || igual}
              className="inline-flex items-center gap-1.5 rounded-lg bg-california-red px-4 py-2.5 text-[13.5px] font-semibold text-white transition-colors hover:bg-california-red-hover disabled:cursor-not-allowed disabled:opacity-45"
            >
              {pending ? "Salvando..." : "Salvar nome"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
