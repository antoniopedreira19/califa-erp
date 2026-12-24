"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CornerUpLeft, MessageSquare, Send } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  carregarPreviaDoDesfazer,
  devolverErrata,
  devolverErrataDesfazendo,
  type PreviaDaDevolucao,
} from "./devolucao-actions";
import { EscolhaDaDevolucao, type ModoDaDevolucao } from "./escolha-da-devolucao";
import type { RevisaoDeErrata } from "./dados";
import {
  nomeDaErrata,
  nomeDosSaves,
  revisaoSemOsSaves,
  voltamComAErrata,
  type SaveJunto,
} from "./liberacao-unica";
import { cn } from "@/lib/utils";
import { formatDataAsHoraBr } from "./formatos";

const MAX_MOTIVO = 500;
const MIN_MOTIVO = 10;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  jobId: string;
  jobCodigo: string;
  gpNome: string | null;
  produtorNome: string | null;
  revisao: RevisaoDeErrata;
  /** Os saves que aguardam no job (decisão 360): os do job aberto voltam
   *  com a errata. `[]` quando não há. */
  saves: readonly SaveJunto[];
  /** Para onde ir depois de devolver. Da fila, fica onde está. */
  redirecionarPara?: string;
  onDevolvida?: () => void;
}

/** O que acontece com o pedido e com a linha. */
function textoDoQueVolta(voltam: readonly SaveJunto[]): string {
  const varios = voltam.length > 1;
  const pedido = varios ? "os pedidos são cancelados" : "o pedido é cancelado";
  if (voltam.every((s) => s.tipo === "gera")) {
    return `${pedido}, ${varios ? "as linhas deixam" : "a linha deixa"} de ser save e a Produção ${varios ? "os" : "o"} define de novo na correção.`;
  }
  if (voltam.every((s) => s.tipo === "consome")) {
    return `${pedido}, ${varios ? "as linhas deixam" : "a linha deixa"} de usar o saldo e a Produção ${varios ? "os" : "o"} define de novo na correção.`;
  }
  return `${pedido}, as linhas voltam ao que eram antes dos saves e a Produção os define de novo na correção.`;
}

/**
 * Devolver a errata à produção, com motivo (decisão 333). Usado no resumo
 * da errata, na fila, e na revisão da abertura. Volta a revisão inteira:
 * com duas erratas pendentes, as duas.
 */
export function DevolverErrataDialog({
  open,
  onOpenChange,
  jobId,
  jobCodigo,
  gpNome,
  produtorNome,
  revisao: revisaoInteira,
  saves,
  redirecionarPara,
  onDevolvida,
}: Props) {
  const voltam = voltamComAErrata(saves);
  const save = nomeDosSaves(voltam);
  // A errata do save não conta como errata: quem a representa é o save.
  const revisao = voltam.length > 0 ? revisaoSemOsSaves(revisaoInteira) : revisaoInteira;
  const ultima = revisao.erratas[revisao.erratas.length - 1];
  const varias = revisao.erratas.length > 1;
  const router = useRouter();
  const [motivo, setMotivo] = React.useState("");
  const [erro, setErro] = React.useState<string | null>(null);
  const [tentouEnviar, setTentouEnviar] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  // Decisão 338: os números continuam valendo (333) ou voltam ao que eram.
  const [modo, setModo] = React.useState<ModoDaDevolucao>("valendo");
  const [previa, setPrevia] = React.useState<PreviaDaDevolucao | null>(null);
  const [carregando, setCarregando] = React.useState(false);

  // Reabrir o modal não deve trazer de volta o texto de uma devolução
  // que foi cancelada.
  React.useEffect(() => {
    if (open) {
      setMotivo("");
      setErro(null);
      setTentouEnviar(false);
      setModo("valendo");
      setPrevia(null);
    }
  }, [open]);

  // A prévia do "voltam ao que eram" só é lida quando a escolha é feita.
  React.useEffect(() => {
    if (!open || modo !== "desfaz" || previa !== null) return;
    let vivo = true;
    setCarregando(true);
    carregarPreviaDoDesfazer(jobId).then((r) => {
      if (!vivo) return;
      setCarregando(false);
      if (r.ok) {
        setPrevia(r.previa);
        if (!r.previa.podeDesfazer) setModo("valendo");
      } else {
        setErro(r.message);
        setModo("valendo");
      }
    });
    return () => {
      vivo = false;
    };
  }, [open, modo, previa, jobId]);

  const curto = motivo.trim().length < MIN_MOTIVO;
  const mostrarErroCampo = tentouEnviar && curto;

  function handleEnviar() {
    setTentouEnviar(true);
    if (curto) return;

    setErro(null);
    startTransition(async () => {
      const res =
        modo === "desfaz"
          ? await devolverErrataDesfazendo(jobId, motivo.trim())
          : await devolverErrata(jobId, motivo.trim());
      if (!res.ok) {
        setErro(res.message);
        return;
      }
      onOpenChange(false);
      onDevolvida?.();
      if (redirecionarPara) router.push(redirecionarPara);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-[520px] overflow-y-auto">
        <DialogHeader>
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-california-red/10 text-california-red">
            <CornerUpLeft className="h-5 w-5" />
          </div>
          <DialogTitle className="pt-4 text-[19px]">
            {voltam.length > 0
              ? `Devolver ${nomeDaErrata(revisao).comArtigo} e ${save.comArtigo} de ${jobCodigo}?`
              : varias ? `Devolver as ${revisao.erratas.length} erratas de ${jobCodigo}?` : `Devolver a errata de ${jobCodigo}?`}
          </DialogTitle>
          <DialogDescription className="text-[13.5px] leading-relaxed">
            Escreva o que a Produção precisa corrigir. O motivo aparece na
            página do job, e a correção volta para esta fila.
          </DialogDescription>
        </DialogHeader>

        {voltam.length > 0 && (
          <p className="rounded-xl border border-border bg-muted/50 px-3.5 py-3 text-xs leading-relaxed text-muted-foreground">
            <strong className="text-foreground">
              {save.plural
                ? `${save.comArtigo.replace(/^o/, "O")} voltam junto:`
                : `${save.comArtigo.replace(/^o/, "O")} volta junto:`}
            </strong>{" "}
            {textoDoQueVolta(voltam)}
          </p>
        )}

        <EscolhaDaDevolucao modo={modo} onModo={setModo} previa={previa} carregando={carregando} />

        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-2.5">
            <label
              htmlFor="motivo-devolucao"
              className="text-[12.5px] font-semibold"
            >
              Motivo <span className="text-california-red">*</span>
            </label>
            <span className="font-mono text-[11px] text-muted-foreground">
              {motivo.length}/{MAX_MOTIVO}
            </span>
          </div>
          <textarea
            id="motivo-devolucao"
            value={motivo}
            onChange={(e) => {
              setMotivo(e.target.value.slice(0, MAX_MOTIVO));
              setTentouEnviar(false);
            }}
            rows={4}
            className={cn(
              "min-h-[104px] w-full resize-y rounded-lg border bg-white px-3.5 py-3 text-[13px] leading-relaxed outline-none focus:ring-2 focus:ring-california-red/20",
              mostrarErroCampo ? "border-california-red" : "border-border",
            )}
            placeholder="Ex.: a diária do promotor foi aprovada em R$ 350,00, e a errata está com R$ 380,00."
          />
          {mostrarErroCampo && (
            <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-california-red">
              <AlertCircle className="h-3 w-3" />
              Escreva o motivo com pelo menos {MIN_MOTIVO} caracteres.
            </span>
          )}
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/50 px-3.5 py-3">
          <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          <p className="text-xs leading-relaxed text-muted-foreground">
            {modo === "desfaz"
              ? "O job continua aberto e volta aos números de antes da errata. A errata pronta segura o faturamento até a Produção enviar ou descartar. "
              : "O job continua aberto, os números da errata seguem valendo e o faturamento fica travado até a revisão. "}
            {varias ? "Última errata" : "Errata"} de{" "}
            <strong className="text-foreground">{ultima?.autorNome ?? "—"}</strong>, em{" "}
            {ultima ? formatDataAsHoraBr(ultima.em) : "—"}. GP responsável:{" "}
            <strong className="text-foreground">{gpNome ?? "—"}</strong>
            {produtorNome && (
              <>
                ; produtor: <strong className="text-foreground">{produtorNome}</strong>
              </>
            )}
            .
          </p>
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
            className="rounded-lg border border-border bg-white px-4 py-2.5 text-[13.5px] font-semibold transition-colors hover:bg-muted"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleEnviar}
            disabled={pending || (modo === "desfaz" && (carregando || !previa?.podeDesfazer))}
            className="inline-flex items-center gap-1.5 rounded-lg bg-california-red px-4 py-2.5 text-[13.5px] font-semibold text-white transition-colors hover:bg-california-red-hover disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Send className="h-4 w-4" />
            {pending ? "Devolvendo..." : "Devolver"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
