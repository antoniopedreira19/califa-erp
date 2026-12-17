"use client";

/** SAVE EM LOTE no orçamento (decisão 325): as linhas da seleção e o
 *  rodapé, num lugar só.
 *
 *  Fora do mensal, a `PlanilhaVersao` usa as duas peças direto. No mensal
 *  cada mês é uma `PlanilhaVersao` (e o mês recolhido nem monta): a
 *  seleção vale para a VERSÃO inteira — "Selecionar todas" é o orçamento
 *  inteiro da decisão 154, como no menu antigo —, e o rodapé é montado uma
 *  vez só, pela `PlanilhaMensal`, abaixo dos meses. Montado num mês, ele
 *  sumiria ao recolher o mês e ficaria preso na altura dele.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import type { VersaoOrcamentoItem } from "@/lib/types";
import type { SaldoDeSave } from "@/lib/data/saves";
import { RodapeDoSaveEmLote } from "@/app/(app)/_planilha/save-em-lote";
import type { LinhaDoLote } from "@/lib/calculos/save-em-lote";
import {
  calcularTotaisVersao,
  type ParametrosInternacionais,
} from "@/lib/calculos/versao-totais";
import { aplicarSaveEmLoteNoOrcamento } from "./save-actions";

interface Props {
  versaoId: string;
  escopo: string;
  linhas: LinhaDoLote[];
  /** Todas as linhas da versão: no mensal, os meses todos. */
  itensDaVersao: VersaoOrcamentoItem[];
  saldosDeSave: SaldoDeSave[];
  moeda: string;
  percentualHonorarios: number;
  percentualImposto: number;
  internacional: ParametrosInternacionais | null;
}

export function RodapeDoSaveDoOrcamento({
  versaoId,
  escopo,
  linhas,
  itensDaVersao,
  saldosDeSave,
  moeda,
  percentualHonorarios,
  percentualImposto,
  internacional,
}: Props) {
  const router = useRouter();

  const simular = React.useCallback(
    (mudancas: Record<string, { emSave: boolean; consumido: number }>) => {
      const conta = (lista: VersaoOrcamentoItem[]) => {
        const t = calcularTotaisVersao(lista, percentualHonorarios, percentualImposto, internacional);
        return { valorJob: t.valorJob, faturamentoPrevisto: t.faturamentoPrevisto };
      };
      const depois = itensDaVersao.map((i) => {
        const m = mudancas[i.id];
        return m ? { ...i, em_save: m.emSave, save_consumido: m.consumido } : i;
      });
      return { antes: conta(itensDaVersao), depois: conta(depois) };
    },
    [itensDaVersao, percentualHonorarios, percentualImposto, internacional],
  );

  const aplicar = React.useCallback(
    async (pedido: Parameters<typeof aplicarSaveEmLoteNoOrcamento>[1]) => {
      const r = await aplicarSaveEmLoteNoOrcamento(versaoId, pedido);
      // A coluna Save abre sozinha quando a versão passa a ter save (ver
      // `PlanilhaVersao`): basta reler a página.
      if (r.ok) router.refresh();
      return r;
    },
    [versaoId, router],
  );

  return (
    <RodapeDoSaveEmLote
      escopo={escopo}
      contexto="orcamento"
      linhas={linhas}
      saldos={saldosDeSave}
      moeda={moeda}
      simular={simular}
      aplicar={aplicar}
      linhasDaVersao={itensDaVersao.length}
    />
  );
}
