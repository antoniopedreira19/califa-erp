"use client";

/**
 * A porta do histórico dos cartões (decisão 316): a tela inteira do Histórico
 * ou só uma fatura, dentro do cartão. Os dados vêm de `useHistoricoDosCartoes`.
 */

import Link from "next/link";
import { ChevronLeft, Loader2 } from "lucide-react";
import { CartaoHistorico } from "./cartao-historico";
import type { HistoricoNaAba } from "./use-historico-dos-cartoes";

export function CartaoHistoricoTela({
  historico: { estado, plano, classificar, salvarLancamento, tentarDeNovo },
  onVoltar,
  embutida = null,
  cartaoInicial = null,
}: {
  historico: HistoricoNaAba;
  onVoltar: () => void;
  embutida?: { chaves: string[]; vencimento: string } | null;
  cartaoInicial?: string | null;
}) {
  if (estado.fase === "pronto" && estado.carga && estado.lancamentos.length > 0) {
    return (
      <CartaoHistorico
        cartoes={estado.cartoes}
        lancamentos={estado.lancamentos}
        carga={estado.carga}
        plano={plano}
        onClassificar={classificar}
        onSalvarLancamento={salvarLancamento}
        onVoltar={onVoltar}
        embutida={embutida}
        cartaoInicial={cartaoInicial}
      />
    );
  }

  return (
    <div className="space-y-4">
      {!embutida && (
      <button
        type="button"
        onClick={onVoltar}
        className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
      >
        <ChevronLeft className="h-3.5 w-3.5" />
        Cartões
      </button>
      )}
      <div className="rounded-2xl border border-dashed border-border py-16 text-center text-sm text-muted-foreground" aria-live="polite">
        {estado.fase === "buscando" ? (
          <p className="inline-flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Buscando o histórico dos cartões…
          </p>
        ) : estado.fase === "erro" ? (
          <>
            <p>{estado.message}</p>
            <button
              type="button"
              onClick={tentarDeNovo}
              className="mt-3 font-semibold text-california-red hover:underline"
            >
              Tentar de novo
            </button>
          </>
        ) : (
          <>
            <p>O histórico dos cartões está vazio.</p>
            <Link
              href="/financeiro/cadastros/historico-cartoes"
              prefetch={false}
              className="mt-3 inline-block font-semibold text-california-red hover:underline"
            >
              Carregar planilha
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
