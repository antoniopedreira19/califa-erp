"use client";

/**
 * A baixa e o cancelamento da baixa na própria linha da Movimentação
 * (propostas B5 e B8 da conciliação sem extrato).
 *
 * A baixa é a MESMA das listas e da aba Títulos: os diálogos reais
 * (`BaixaTituloDialog`, `BaixaRecebimentoDialog`, `TransferirDialog`) e as
 * ações reais, com a conta da tela já escolhida. O cancelamento é o
 * `cancelarBaixa` das outras telas, pela ação `cancelarBaixaDaLinha`.
 */

import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { BaixaTituloDialog } from "@/components/financeiro/baixa-titulo-dialog";
import { formatBRL } from "@/lib/format";
import { formatDate } from "@/lib/utils";
import { lerCompetencia, rotuloCurto } from "@/lib/cartoes/competencia";
import { BaixaRecebimentoDialog } from "../contas-a-receber/baixa-recebimento-dialog";
import { TransferirDialog } from "../contas-a-receber/transferir-dialog";
import { darBaixaTitulo as darBaixaTituloAPagar } from "../contas-a-pagar/actions-titulos";
import { darBaixaTitulo as darBaixaTituloAReceber } from "../contas-a-receber/actions";
import { darBaixaRecebimentoAvulso, darBaixaTransferencia } from "../contas-a-receber/actions-recebimento-avulso";
import { alvoDaBaixaAPagar, alvoDaBaixaAReceber, faltaPagar, faltaReceber } from "./alvos-da-baixa";
import { cancelarBaixaDaLinha, type BaixaDaLinha } from "./actions-movimentacao";
import type { LinhaDaMovimentacao } from "./movimentacao-tipos";

export type BaixaAberta = Extract<BaixaDaLinha, { ok: true }>;

const r2 = (v: number) => Math.round(v * 100) / 100;

/** Os diálogos de baixa do título aberto pelo botão "Baixar". */
export function BaixaDaLinhaDialogos({
  aberta,
  contaId,
  onFechar,
  onConcluido,
}: {
  aberta: BaixaAberta | null;
  contaId: string;
  onFechar: () => void;
  /** Depois da baixa: o aviso, e a tela recarrega. */
  onConcluido: (mensagem: string) => void;
}) {
  const [pending, startTransition] = React.useTransition();
  const [erro, setErro] = React.useState<string | null>(null);
  React.useEffect(() => setErro(null), [aberta]);

  const apoio = aberta?.apoio;
  const pagar = aberta?.lado === "pagar" ? aberta.titulo : null;
  const receber = aberta?.lado === "receber" ? aberta.titulo : null;
  const transferencia = aberta?.lado === "transferencia" ? aberta.titulo : null;

  /** Onde o movimento foi parar. */
  function aviso(contaEscolhidaId: string | null, data: string): string {
    if (contaEscolhidaId && contaEscolhidaId !== contaId) {
      const outra = apoio?.contas.find((c) => c.id === contaEscolhidaId);
      return `Baixa registrada na conta ${outra?.nome ?? "escolhida"}, em ${formatDate(data)}: o lançamento está na movimentação dela.`;
    }
    return `Baixa registrada em ${formatDate(data)}. O lançamento está a conciliar nesta conta.`;
  }

  return (
    <>
      <BaixaTituloDialog
        open={pagar !== null}
        onOpenChange={(o) => {
          if (!o) onFechar();
        }}
        alvo={pagar && apoio ? alvoDaBaixaAPagar(pagar, apoio.ultimasRetencoesPagar) : null}
        contas={apoio?.contas ?? []}
        tipos={apoio?.tipos ?? []}
        subtipos={apoio?.subtipos ?? []}
        cartoes={apoio?.cartoes ?? []}
        faturas={apoio?.faturasNaBaixa ?? []}
        cartaoPlanejadoId={pagar?.cartao_credito_id ?? pagar?.cartao_previsto_id ?? null}
        pending={pending}
        erro={erro}
        contaInicial={contaId}
        onConfirm={(payload) => {
          const alvo = pagar;
          if (!alvo) return;
          startTransition(async () => {
            const res = await darBaixaTituloAPagar({ origem: alvo.origem, id: alvo.id, ...payload });
            if (!res.ok) {
              setErro(res.message);
              return;
            }
            if (payload.forma_pagamento === "cartao_credito") {
              // No cartão nada sai da conta: o item entra numa fatura.
              const cartao = apoio?.cartoes.find((c) => c.id === payload.cartao_credito_id) ?? null;
              const competencia = res.fatura ? lerCompetencia(res.fatura.competencia_fechamento.slice(0, 7)) : null;
              onConcluido(
                res.fatura
                  ? `Confirmado no cartão · ${formatBRL(alvo.valor)} entrou na fatura${competencia ? ` de ${rotuloCurto(competencia)}` : ""}${cartao ? ` do ${cartao.nome}` : ""} (${res.fatura.codigo}). Nada sai da conta bancária agora.`
                  : "Baixa registrada no cartão: o item entra na fatura, e nada sai da conta bancária agora.",
              );
              return;
            }
            const retido = r2(payload.retencoes.reduce((acc, r) => acc + r.valor, 0));
            const resta = r2(faltaPagar(alvo) - payload.valor_baixa);
            onConcluido(
              aviso(payload.conta_bancaria_id, payload.pago_em) +
                (payload.juros > 0 ? ` Mais ${formatBRL(payload.juros)} de juros e multa, no centro de custo do título.` : "") +
                (retido > 0 ? ` ${formatBRL(retido)} retidos, a recolher.` : "") +
                (resta > 0.004 ? ` Faltam ${formatBRL(resta)}.` : ""),
            );
          });
        }}
      />

      <BaixaRecebimentoDialog
        open={receber !== null}
        onOpenChange={(o) => {
          if (!o) onFechar();
        }}
        alvo={receber && apoio ? alvoDaBaixaAReceber(receber, apoio.ultimasRetencoesReceber, apoio.hoje) : null}
        contas={apoio?.contas ?? []}
        tipos={apoio?.tipos ?? []}
        subtipos={apoio?.subtipos ?? []}
        pending={pending}
        erro={erro}
        contaInicial={contaId}
        onConfirm={(payload) => {
          const alvo = receber;
          if (!alvo) return;
          startTransition(async () => {
            const res =
              alvo.origem === "nf"
                ? await darBaixaTituloAReceber({ titulo_id: alvo.id, ...payload })
                : await darBaixaRecebimentoAvulso({ conta_avulsa_id: alvo.conta_avulsa_id, ...payload });
            if (!res.ok) {
              setErro(res.message);
              return;
            }
            const retido = r2(payload.retencoes.reduce((acc, r) => acc + r.valor, 0));
            const resta = r2(faltaReceber(alvo) - payload.valor_baixa);
            onConcluido(
              aviso(payload.conta_bancaria_id, payload.pago_em) +
                (retido > 0 ? ` ${formatBRL(retido)} de impostos retidos.` : "") +
                (resta > 0.004 ? ` Faltam ${formatBRL(resta)}.` : ""),
            );
          });
        }}
      />

      <TransferirDialog
        open={transferencia !== null}
        onOpenChange={(o) => {
          if (!o) onFechar();
        }}
        alvo={
          transferencia
            ? {
                id: transferencia.id,
                codigo: transferencia.codigo_avulsa ?? "—",
                contas: transferencia.contraparte_nome,
                descricao: transferencia.fat_descricao === "Transferência entre contas" ? null : transferencia.fat_descricao,
                valor: transferencia.valor,
                dataPrevista: transferencia.data_previsao_recebimento,
              }
            : null
        }
        pending={pending}
        erro={erro}
        onConfirmar={(data) => {
          const alvo = transferencia;
          if (!alvo) return;
          startTransition(async () => {
            const res = await darBaixaTransferencia({ transferencia_id: alvo.id, data });
            if (!res.ok) {
              setErro(res.message);
              return;
            }
            const mutuo = alvo.codigo_avulsa?.startsWith("MU-") ?? false;
            onConcluido(`${mutuo ? "Mútuo registrado" : "Transferência registrada"} · ${formatBRL(alvo.valor)} em ${formatDate(data)}.`);
          });
        }}
      />
    </>
  );
}

/** O cancelamento da baixa do lançamento "a conciliar". */
export function CancelarBaixaDaLinhaDialog({
  linha,
  onFechar,
  onConcluido,
}: {
  linha: LinhaDaMovimentacao | null;
  onFechar: () => void;
  onConcluido: (mensagem: string) => void;
}) {
  const [motivo, setMotivo] = React.useState("");
  const [erro, setErro] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();
  React.useEffect(() => {
    setMotivo("");
    setErro(null);
  }, [linha]);
  if (!linha) return null;
  const valor = linha.credito > 0 ? linha.credito : linha.debito;

  function confirmar() {
    const alvo = linha;
    if (!alvo) return;
    if (motivo.trim().length < 10) {
      setErro("Explique o motivo em pelo menos 10 caracteres.");
      return;
    }
    startTransition(async () => {
      const r = await cancelarBaixaDaLinha({ documento: alvo.chave, motivo: motivo.trim() });
      if (!r.ok) {
        setErro(r.erro);
        return;
      }
      onConcluido(
        `Baixa cancelada · o lançamento de ${formatBRL(r.valor)}${r.juros > 0 ? `, com ${formatBRL(r.juros)} de juros,` : ""} saiu da conta, e o título voltou a aberto.`,
      );
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onFechar()}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Cancelar a baixa</DialogTitle>
          <DialogDescription>
            {linha.descricao || "Lançamento"} · {formatDate(linha.data)} · {formatBRL(valor)}
          </DialogDescription>
        </DialogHeader>
        <p className="text-[12.5px] text-muted-foreground">
          O lançamento sai da conta, com os juros e a multa dele, e o título volta a aberto: Previsto, ou Atrasado se a
          data já passou.
        </p>
        <div className="space-y-1">
          <label htmlFor="cancelar-baixa-motivo" className="text-xs font-semibold">
            Motivo <span className="text-california-red">*</span>
          </label>
          <textarea
            id="cancelar-baixa-motivo"
            value={motivo}
            onChange={(e) => {
              setMotivo(e.target.value);
              setErro(null);
            }}
            rows={2}
            autoFocus
            placeholder="Ex.: a baixa foi feita na conta errada"
            className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm focus:border-california-red focus:outline-none"
          />
        </div>
        <DialogFooter className="items-center gap-2">
          {erro && (
            <p className="mr-auto text-xs text-california-red" role="alert">
              {erro}
            </p>
          )}
          <Button variant="outline" onClick={onFechar} disabled={pending}>
            Voltar
          </Button>
          <Button variant="destructive" onClick={confirmar} disabled={pending}>
            {pending ? "Cancelando…" : "Cancelar a baixa"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
