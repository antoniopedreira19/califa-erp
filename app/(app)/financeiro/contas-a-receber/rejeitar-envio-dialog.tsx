"use client";

/**
 * RejeitarEnvioDialog — devolver o envio para faturamento ao GP (ADR 295).
 *
 * O mesmo diálogo na fila e no Faturar. Com um envio, como sempre; com os
 * vários da nota (decisão 346), a lista dos jobs, todos marcados, para
 * desmarcar o que está certo. O envio volta inteiro, com as outras notas
 * dele, e o que já tem nota emitida não pode voltar. O motivo é um só.
 */

import * as React from "react";
import { AlertTriangle, AlertCircle, XCircle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { rotuloMes } from "@/lib/calculos/meses-trimestre";
import { cn } from "@/lib/utils";
import { devolverEnvios } from "./actions-rejeicao-envio";
import type { EnvioParaDevolver } from "./envios-para-devolver";

// ---------------------------------------------------------------------------
// Helpers de formatação (definidos localmente — não há @/lib/formatos ainda)
// ---------------------------------------------------------------------------

function formatMoney(n: number): string {
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatDataHoraCurta(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const fmt = (o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", ...o }).format(d);
  return `${fmt({ day: "2-digit", month: "2-digit", year: "numeric" })} ${fmt({ hour: "2-digit", minute: "2-digit" })}`;
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

type Props = {
  aberto: boolean;
  onFechar: () => void;
  /** Um envio (linha comum e Faturar) ou os da nota do lote. */
  envios: EnvioParaDevolver[];
  /** A nota do lote, quando a linha é de lote: "Nota 1 de 2 do lote · Cliente". */
  notaDoLote?: string | null;
  novoFaturamentoAbertoPorJob: Record<string, boolean>;
  onDevolvidos: (codigos: string[]) => void;
};

const MOTIVO_MINIMO = 10;
const MOTIVO_MAXIMO = 500;

// ---------------------------------------------------------------------------
// Componente
// ---------------------------------------------------------------------------

/** "A", "A e B", "A, B e C". */
function juntar(itens: string[]): string {
  return itens.length > 1 ? `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}` : (itens[0] ?? "");
}

export function RejeitarEnvioDialog({
  aberto,
  onFechar,
  envios,
  notaDoLote = null,
  novoFaturamentoAbertoPorJob,
  onDevolvidos,
}: Props): JSX.Element {
  const [motivo, setMotivo] = React.useState("");
  const [erro, setErro] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();
  const livres = envios.filter((e) => e.envioId);
  // Todos já marcados: o comum é a nota inteira voltar.
  const [marcados, setMarcados] = React.useState<Set<string>>(() => new Set(livres.map((e) => e.chave)));
  const escolhidos = livres.filter((e) => marcados.has(e.chave));
  const varios = envios.length > 1;
  const total = escolhidos.reduce((soma, e) => soma + e.total, 0);
  const travadosPeloNovo = escolhidos.filter((e) => novoFaturamentoAbertoPorJob[e.jobId]);
  const emOutraNota = escolhidos.filter((e) => e.notas.length > 1);
  const plural = escolhidos.length > 1;
  const ficam = envios.length - escolhidos.length;

  function alternar(chave: string) {
    setMarcados((a) => {
      const n = new Set(a);
      if (n.has(chave)) n.delete(chave);
      else n.add(chave);
      return n;
    });
    setErro(null);
  }

  function handleSubmit() {
    setErro(null);
    startTransition(async () => {
      const r = await devolverEnvios({ envioIds: escolhidos.map((e) => e.envioId as string), motivo });
      if (!r.ok) {
        setErro(r.message);
        return;
      }
      onDevolvidos(escolhidos.map((e) => e.codigo));
      onFechar();
    });
  }

  const motivoValido = motivo.trim().length >= MOTIVO_MINIMO;
  const detalheDasNotas = (e: EnvioParaDevolver) =>
    e.notas.length > 1 ? (
      <span>
        {e.notas.map((n) => `${n.rotulo}: ${formatMoney(n.valor)}`).join(" · ")}
      </span>
    ) : null;

  return (
    <Dialog open={aberto} onOpenChange={(open) => { if (!open && !pending) onFechar(); }}>
      <DialogContent className={varios ? "sm:max-w-[640px]" : "sm:max-w-[560px]"}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-[17px]">
            <XCircle className="h-5 w-5 text-california-red" />
            {varios ? "Devolver envios ao GP" : "Devolver envio ao GP"}
          </DialogTitle>
        </DialogHeader>

        {varios ? (
          <div className="space-y-2.5">
            <p className="text-[13px] text-muted-foreground">
              {notaDoLote ? <strong className="font-semibold text-foreground">{notaDoLote}</strong> : null}
              {notaDoLote ? " · " : ""}enviado por {envios[0].autor} em {formatDataHoraCurta(envios[0].enviadoEm)}.
              {livres.length > 1 ? " Desmarque o job que está certo." : ""}
            </p>
            <div className="max-h-[300px] overflow-y-auto rounded-xl border border-border">
              {envios.map((e, i) => {
                const travado = !e.envioId;
                const marcado = !travado && marcados.has(e.chave);
                return (
                  <label
                    key={e.chave}
                    className={cn(
                      "flex items-start gap-3 px-4 py-3 text-[13px]",
                      i > 0 && "border-t border-border",
                      travado ? "cursor-not-allowed bg-muted/40" : "cursor-pointer hover:bg-muted/40",
                    )}
                  >
                    <Checkbox
                      className="mt-0.5"
                      checked={marcado}
                      disabled={travado || pending}
                      onCheckedChange={() => alternar(e.chave)}
                      aria-label={`Devolver o envio do ${e.codigo}`}
                    />
                    <span className="min-w-0 flex-1">
                      <span className={cn("block font-semibold", travado ? "text-muted-foreground" : "text-foreground")}>
                        {e.codigo} · {e.nome}
                        {e.mes ? ` · ${rotuloMes(e.mes)}` : ""}
                      </span>
                      <span className="block text-[12px] text-muted-foreground">
                        {travado ? "Este envio já tem nota emitida ou valor recebido: não dá para devolver." : detalheDasNotas(e)}
                      </span>
                    </span>
                    <span className={cn("whitespace-nowrap font-mono font-semibold tabular-nums", travado && "text-muted-foreground")}>
                      {formatMoney(e.total)}
                    </span>
                  </label>
                );
              })}
              <div className="flex items-center justify-between border-t border-border bg-muted/50 px-4 py-2.5 text-[13px]">
                <span className="text-muted-foreground">
                  {escolhidos.length === 0 ? "Nenhum job marcado" : `${escolhidos.length} de ${envios.length} jobs voltam para o GP`}
                </span>
                <span className="font-mono font-bold tabular-nums">{formatMoney(total)}</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-0.5 rounded-xl border border-border bg-muted/50 px-4 py-3 text-[13px]">
            <p className="font-semibold text-foreground">
              {envios[0].codigo} · {envios[0].nome}
              {envios[0].mes ? ` · ${rotuloMes(envios[0].mes)}` : ""}
            </p>
            <p className="text-muted-foreground">
              {formatMoney(envios[0].total)} · enviado por {envios[0].autor} em {formatDataHoraCurta(envios[0].enviadoEm)}
            </p>
            {envios[0].notas.length > 1 && <p className="text-[12px] text-muted-foreground">{detalheDasNotas(envios[0])}</p>}
          </div>
        )}

        {/* Aviso amarelo — o que acontece com os envios marcados */}
        {escolhidos.length > 0 && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-[13px] text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div className="space-y-1">
              <p>
                {plural
                  ? "Isso desfaz os envios marcados, reabre a planilha e o save desses jobs, e eles voltam para a fila do GP com o motivo que você escrever abaixo."
                  : `Isso desfaz o envio${varios ? ` do ${escolhidos[0].codigo}` : ""}, reabre a planilha e o save do job, e o job volta para a fila do GP com o motivo que você escrever abaixo.`}
              </p>
              {emOutraNota.length > 0 && (
                <p>
                  <strong>O envio volta inteiro:</strong> {juntar(emOutraNota.map((e) => e.codigo))}{" "}
                  {emOutraNota.length > 1 ? "saem de todas as notas em que estão" : "sai de todas as notas em que está"}, não só desta.
                </p>
              )}
              {varios && ficam > 0 && (
                <p>{ficam > 1 ? `Os outros ${ficam} jobs continuam nesta nota.` : "O outro job continua nesta nota."}</p>
              )}
              {travadosPeloNovo.length > 0 && (
                <p>
                  A planilha e o save de {juntar(travadosPeloNovo.map((e) => e.codigo))} seguem travados: existe NF do Novo
                  faturamento sobre o job. Para editar a planilha, cancele aquela NF antes.
                </p>
              )}
            </div>
          </div>
        )}

        {/* Textarea do motivo */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold">
            Motivo da devolução <span className="text-california-red">*</span>
            {plural && <span className="ml-1 font-normal text-muted-foreground">(o mesmo para os {escolhidos.length} jobs)</span>}
          </label>
          <textarea
            value={motivo}
            onChange={(e) => {
              setMotivo(e.target.value);
              setErro(null);
            }}
            maxLength={MOTIVO_MAXIMO}
            rows={4}
            autoFocus
            className="w-full rounded-lg border border-border bg-white p-2.5 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-california-red/30"
            placeholder={`Explique por que ${plural ? "os envios estão sendo devolvidos" : "o envio está sendo devolvido"} — o GP vai ler esta mensagem.`}
          />
          <p className="text-[11.5px] text-muted-foreground">
            {motivo.trim().length}/mín. {MOTIVO_MINIMO}
          </p>
        </div>

        {/* Erro do Server Action */}
        {erro && (
          <div className="flex items-start gap-2 rounded-lg border border-california-red/40 bg-california-red/5 p-3 text-sm text-california-red">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{erro}</span>
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
          <button
            type="button"
            onClick={onFechar}
            disabled={pending}
            className="rounded-lg border border-border bg-white px-4 py-2 text-sm font-medium text-muted-foreground hover:text-foreground disabled:opacity-50"
          >
            Voltar
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!motivoValido || pending || escolhidos.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-california-red px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-california-red-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending ? "Devolvendo..." : plural ? `Devolver ${escolhidos.length} envios` : "Devolver envio"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
