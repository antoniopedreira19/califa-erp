/** SAVE EM LOTE no orçamento (decisão 325): as linhas da seleção. Módulo
 *  sem "use client" porque a `PlanilhaMensal`, que é server component,
 *  monta as linhas da versão inteira e as passa a cada mês. */

import type { ItemBv, VersaoOrcamentoGrupo, VersaoOrcamentoItem } from "@/lib/types";
import type { EstadoSaveDaLinha } from "@/app/(app)/_planilha/save-coluna";
import type { LinhaDoLote } from "@/lib/calculos/save-em-lote";

export type SecoesDoLote = Array<{ grupo: VersaoOrcamentoGrupo; itens: VersaoOrcamentoItem[] }>;

/** A seleção da versão inteira (mensal) ou da planilha (os outros). */
export function escopoDoLoteDoOrcamento(versaoId: string, mesId: string | null): string {
  return mesId ? `versao:${versaoId}:${mesId}` : `versao:${versaoId}`;
}

/** As linhas da seleção, na ordem da tela. No orçamento o save não passa
 *  por aprovação: o que está gravado vale. */
export function linhasDoLoteDoOrcamento(
  secoes: SecoesDoLote,
  nomeDoGrupo: Record<string, string>,
  savePorItem: Record<string, EstadoSaveDaLinha>,
  bvsPorItem: Record<string, ItemBv[]>,
): LinhaDoLote[] {
  return secoes.flatMap(({ grupo, itens }) =>
    itens.map((it) => {
      const s = savePorItem[it.id];
      const bvAtivo = (bvsPorItem[it.id] ?? []).some((b) => b.situacao !== "cancelado");
      const emSave = s?.emSave === true || it.em_save === true;
      return {
        id: it.id,
        grupoId: grupo.id,
        grupoNome: nomeDoGrupo[grupo.id] ?? grupo.nome,
        nome: it.item,
        orcado: Number(it.total_orcado ?? 0),
        emSave,
        origens: (s?.origens ?? []).map((o) => ({
          id: o.jobId,
          codigo: o.codigo,
          valor: o.valor,
          avulso: o.avulso,
        })),
        situacaoGera: emSave ? ("aprovado" as const) : ("sem_save" as const),
        situacaoConsumo: (s?.origens.length ?? 0) > 0 ? ("aprovado" as const) : ("sem_save" as const),
        cancelada: false,
        travaGera: bvAtivo ? "tem BV: linha em save não aceita BV" : null,
        travaConsumo: null,
        destinos: [],
      };
    }),
  );
}
