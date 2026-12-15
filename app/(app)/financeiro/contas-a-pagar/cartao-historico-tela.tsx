"use client";

/**
 * A porta do histórico dos cartões (decisão 316): busca os lançamentos quando
 * a pessoa abre o Histórico e guarda a lista, que a classificação troca no
 * lugar, sem buscar tudo de novo.
 */

import * as React from "react";
import Link from "next/link";
import { ChevronLeft, Loader2 } from "lucide-react";
import { buscarHistoricoDosCartoes, type HistoricoDosCartoes } from "@/lib/historico-cartoes/buscar";
import { planoDoHistorico } from "@/lib/historico-cartoes/lancamento";
import type { PlanoContaSubtipo, PlanoContaTipo } from "@/lib/types";
import { classificarLancamentosDosCartoes, salvarLancamentoDosCartoes } from "../cadastros/historico-cartoes/actions";
import { CartaoHistorico, type Classificar, type MudancaNoLancamento } from "./cartao-historico";

type Estado =
  | { fase: "buscando" }
  | { fase: "erro"; message: string }
  | ({ fase: "pronto" } & HistoricoDosCartoes);

export function CartaoHistoricoTela({
  tipos,
  subtipos,
  onVoltar,
}: {
  tipos: PlanoContaTipo[];
  subtipos: PlanoContaSubtipo[];
  onVoltar: () => void;
}) {
  const [estado, setEstado] = React.useState<Estado>({ fase: "buscando" });
  const [tentativa, setTentativa] = React.useState(0);
  const plano = React.useMemo(() => planoDoHistorico(tipos, subtipos), [tipos, subtipos]);

  React.useEffect(() => {
    let vale = true;
    setEstado({ fase: "buscando" });
    void buscarHistoricoDosCartoes().then((r) => {
      if (!vale) return;
      setEstado(r.ok ? { fase: "pronto", lancamentos: r.lancamentos, cartoes: r.cartoes, carga: r.carga } : { fase: "erro", message: r.message });
    });
    return () => {
      vale = false;
    };
  }, [tentativa]);

  const classificar: Classificar = async (codigos, tipo, subtipo) => {
    try {
      const r = await classificarLancamentosDosCartoes({ codigos, tipoId: tipo?.id ?? null, subtipoId: subtipo?.id ?? null });
      if (!r.ok) return r.message;
    } catch (erro) {
      console.error("[historico-cartoes.classificar]", erro);
      return "Não foi possível salvar a classificação. Confira a conexão e tente de novo.";
    }
    const alvo = new Set(codigos);
    setEstado((e) =>
      e.fase !== "pronto"
        ? e
        : {
            ...e,
            lancamentos: e.lancamentos.map((l) =>
              alvo.has(l.codigo)
                ? { ...l, tipoCodigo: tipo?.codigo ?? null, subtipoCodigo: subtipo?.codigo ?? null, sugerido: false, naTela: true }
                : l,
            ),
          },
    );
    return null;
  };

  async function salvarLancamento(codigo: string, { conta, data }: MudancaNoLancamento): Promise<string | null> {
    try {
      const r = await salvarLancamentoDosCartoes({
        codigo,
        conta: conta && { tipoId: conta.tipo?.id ?? null, subtipoId: conta.subtipo?.id ?? null },
        data,
      });
      if (!r.ok) return r.message;
    } catch (erro) {
      console.error("[historico-cartoes.salvar]", erro);
      return "Não foi possível salvar o lançamento. Confira a conexão e tente de novo.";
    }
    setEstado((e) =>
      e.fase !== "pronto"
        ? e
        : {
            ...e,
            lancamentos: e.lancamentos.map((l) =>
              l.codigo !== codigo
                ? l
                : {
                    ...l,
                    ...(conta && {
                      tipoCodigo: conta.tipo?.codigo ?? null,
                      subtipoCodigo: conta.subtipo?.codigo ?? null,
                      sugerido: false,
                      naTela: true,
                    }),
                    ...(data !== undefined && { data: data ?? l.dataDaPlanilha, dataNaTela: data !== null }),
                  },
            ),
          },
    );
    return null;
  }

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
      />
    );
  }

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={onVoltar}
        className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
      >
        <ChevronLeft className="h-3.5 w-3.5" />
        Cartões
      </button>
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
              onClick={() => setTentativa((n) => n + 1)}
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
