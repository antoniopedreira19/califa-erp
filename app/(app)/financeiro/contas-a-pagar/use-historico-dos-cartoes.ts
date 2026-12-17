"use client";

/**
 * O histórico dos cartões na aba Cartão (decisão 316): busca os lançamentos
 * na primeira vez que alguém precisa deles e guarda a lista. O Histórico e a
 * fatura dentro do cartão usam a MESMA lista: o que se classifica num aparece
 * no outro, sem buscar de novo.
 */

import * as React from "react";
import { buscarHistoricoDosCartoes, type HistoricoDosCartoes } from "@/lib/historico-cartoes/buscar";
import { planoDoHistorico, type TipoDoHistorico } from "@/lib/historico-cartoes/lancamento";
import type { PlanoContaSubtipo, PlanoContaTipo } from "@/lib/types";
import { classificarLancamentosDosCartoes, salvarLancamentoDosCartoes } from "../cadastros/historico-cartoes/actions";
import type { Classificar, MudancaNoLancamento } from "./cartao-historico";

export type EstadoDoHistorico =
  | { fase: "buscando" }
  | { fase: "erro"; message: string }
  | ({ fase: "pronto" } & HistoricoDosCartoes);

export interface HistoricoNaAba {
  estado: EstadoDoHistorico;
  plano: TipoDoHistorico[];
  classificar: Classificar;
  salvarLancamento: (codigo: string, mudanca: MudancaNoLancamento) => Promise<string | null>;
  tentarDeNovo: () => void;
}

/** `ativo`: só busca quando a tela vai mostrar lançamentos. */
export function useHistoricoDosCartoes(tipos: PlanoContaTipo[], subtipos: PlanoContaSubtipo[], ativo: boolean): HistoricoNaAba {
  const [estado, setEstado] = React.useState<EstadoDoHistorico>({ fase: "buscando" });
  const [tentativa, setTentativa] = React.useState(0);
  const plano = React.useMemo(() => planoDoHistorico(tipos, subtipos), [tipos, subtipos]);

  // Uma vez pedida, a lista fica: ir e voltar entre as telas não busca de novo.
  const [pedido, setPedido] = React.useState(ativo);
  if (ativo && !pedido) setPedido(true);
  React.useEffect(() => {
    if (!pedido) return;
    let vale = true;
    setEstado({ fase: "buscando" });
    void buscarHistoricoDosCartoes().then((r) => {
      if (!vale) return;
      setEstado(r.ok ? { fase: "pronto", lancamentos: r.lancamentos, cartoes: r.cartoes, carga: r.carga } : { fase: "erro", message: r.message });
    });
    return () => {
      vale = false;
    };
  }, [pedido, tentativa]);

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

  return { estado, plano, classificar, salvarLancamento, tentarDeNovo: () => setTentativa((n) => n + 1) };
}
