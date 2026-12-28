/**
 * A planilha importada e a planilha do job, na edição do job (decisão 363).
 *
 * O sistema não reconhece linha nenhuma: a linha que a pessoa apaga sai (é
 * cancelada pela errata) e a que ela adiciona entra como linha nova. Casar
 * as duas pelo nome ficou de fora de propósito — nome repetido no mesmo job
 * é comum, e linha casada errado levaria o valor de uma para a PP de outra.
 * Só o agrupamento se junta pelo nome, porque o job não aceita dois iguais.
 */

import { chaveDoNome } from "@/lib/calculos/organizacao-errata";
import type { ItemPlanilhaJob, TipoCusto } from "@/lib/types";

export interface NumerosDaLinha {
  unitario: number;
  quantidade: number;
  diasMeses: number;
}

/** Uma linha lida do arquivo, pronta para a tela. */
export interface LinhaDaPlanilha {
  /** Única na aba: a linha do Excel de onde ela veio. */
  chave: string;
  grupoNome: string;
  item: string;
  tipo: TipoCusto;
  orcado: NumerosDaLinha;
  planejado: NumerosDaLinha;
}

/** Uma linha do job, com o que prende ela. */
export interface LinhaDoJob {
  id: string;
  grupoNome: string;
  item: string;
  tipo: TipoCusto;
  orcado: NumerosDaLinha;
  planejado: NumerosDaLinha;
  /** Por que a linha não pode sair; `null` quando pode. */
  naoSai: { porPP: boolean; motivo: string } | null;
}

/** O que a importação faz com o rascunho da errata. */
export interface PlanoDaImportacao {
  adicionar: Array<Omit<LinhaDaPlanilha, "chave">>;
  /** Ids das linhas do job (ou chaves das novas desta edição) que saem. */
  tirar: string[];
}

export const totalDaLinha = (n: NumerosDaLinha) => n.unitario * n.quantidade * n.diasMeses;

export const somaDasLinhas = (ns: NumerosDaLinha[]) => ns.reduce((s, n) => s + totalDaLinha(n), 0);

/** Prefixo do id das linhas e dos grupos que só existem na prévia. */
export const PREFIXO_IMPORTADA = "importada:";

/**
 * A planilha do job com o plano aplicado, para a última etapa do pop-up. É
 * a mesma conta que `importar` faz no rascunho da errata, sem mexer nele.
 */
export function aplicarPlano(
  gruposDeHoje: Array<{ id: string; nome: string }>,
  itensDeHoje: ItemPlanilhaJob[],
  plano: PlanoDaImportacao,
): { grupos: Array<{ id: string; nome: string }>; itens: ItemPlanilhaJob[] } {
  const grupos = gruposDeHoje.map((g) => ({ id: g.id, nome: g.nome }));
  const grupoDe = (nome: string) => {
    const achado = grupos.find((g) => chaveDoNome(g.nome) === chaveDoNome(nome));
    if (achado) return achado.id;
    const novo = { id: `${PREFIXO_IMPORTADA}grupo-${grupos.length}`, nome: nome.trim() };
    grupos.push(novo);
    return novo.id;
  };

  const tirar = new Set(plano.tirar);
  const agora = new Date().toISOString();
  const itens = itensDeHoje.map(
    (i): ItemPlanilhaJob =>
      tirar.has(i.id)
        ? {
            ...i,
            valor_unitario_orcado: 0,
            total_orcado: 0,
            valor_unitario_planejado: 0,
            total_planejado: 0,
            cancelada_em: agora,
          }
        : i,
  );
  plano.adicionar.forEach((n, k) => {
    const id = `${PREFIXO_IMPORTADA}${k}`;
    itens.push({
      id,
      orcado_id: id,
      item_versao_id: null,
      linha_vermelha: false,
      grupo_id: grupoDe(n.grupoNome),
      pagamento_atrasado_id: null,
      ordem: 20_000 + k,
      item: n.item,
      tipo_custo: n.tipo,
      categoria_id: null,
      valor_unitario_orcado: n.orcado.unitario,
      quantidade_orcada: n.orcado.quantidade,
      dias_meses_orcado: n.orcado.diasMeses,
      total_orcado: totalDaLinha(n.orcado),
      valor_unitario_planejado: n.planejado.unitario,
      quantidade_planejada: n.planejado.quantidade,
      dias_meses_planejado: n.planejado.diasMeses,
      total_planejado: totalDaLinha(n.planejado),
      bv_liquido_planejado: null,
      em_save: false,
      save_consumido: 0,
      cancelada_em: null,
      orcado_abertura: null,
      save_depois_da_abertura: false,
      conta_midia: null,
      percentual_retido: null,
    });
  });
  return { grupos, itens };
}
