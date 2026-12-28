/**
 * As duas visões da planilha durante a errata (decisão 363): a planilha
 * como ela vai ficar, ou só as linhas que mudaram. É só recorte de tela: os
 * subtotais, os Totais e o que se grava seguem com a planilha inteira.
 */

import type { ItemPlanilhaJob } from "@/lib/types";

export type VistaDaErrata = "final" | "mudou";

export type MudancaNaLinha = "nova" | "alterada" | "renomeada" | "movida" | "cancelada";

type Linha = Pick<ItemPlanilhaJob, "id" | "grupo_id" | "cancelada_em">;

/** O que a errata mudou em cada linha: valor ou tipo, nome, ou agrupamento.
 *  Uma marca por linha; a de valor vem primeiro. */
export function linhasQueMudaram(
  mudancas: ReadonlyArray<{ chave: string; acao: "alterada" | "nova" | "cancelada" }>,
  itens: readonly Linha[],
  salvos: readonly Linha[],
  renomeada: (id: string) => boolean,
): Map<string, MudancaNaLinha> {
  const m = new Map<string, MudancaNaLinha>(mudancas.map((x) => [x.chave, x.acao]));
  const grupoSalvo = new Map(salvos.map((i) => [i.id, i.grupo_id]));
  for (const i of itens) {
    if (m.has(i.id) || i.cancelada_em) continue;
    if (renomeada(i.id)) m.set(i.id, "renomeada");
    else if (grupoSalvo.has(i.id) && grupoSalvo.get(i.id) !== i.grupo_id) m.set(i.id, "movida");
  }
  return m;
}

/** O recorte dos agrupamentos em cada visão. */
export function gruposDaVista<I extends Linha, G extends { id: string; itens: I[] }>(
  grupos: G[],
  vista: VistaDaErrata,
  {
    mudaram,
    salvos,
    gruposNovos,
    gruposQueSaem,
    comCanceladas,
  }: {
    mudaram: ReadonlyMap<string, MudancaNaLinha>;
    /** As linhas gravadas: a cancelada agora aparece com os valores de antes. */
    salvos: readonly I[];
    gruposNovos: ReadonlySet<string>;
    gruposQueSaem: readonly string[];
    /** "Exibir → Linhas canceladas" ligado: elas aparecem na planilha final. */
    comCanceladas: boolean;
  },
): G[] {
  const salvo = new Map(salvos.map((i) => [i.id, i]));
  return grupos.flatMap((g) => {
    const itens =
      vista === "final"
        ? g.itens.filter((i) => comCanceladas || !i.cancelada_em)
        : g.itens.flatMap((i) => {
            const m = mudaram.get(i.id);
            if (!m) return [];
            return m === "cancelada"
              ? [{ ...(salvo.get(i.id) ?? i), grupo_id: i.grupo_id, cancelada_em: i.cancelada_em }]
              : [i];
          });
    // O agrupamento sem linha nenhuma continua à vista para receber a
    // primeira: na planilha final, todos os que ficam; no recorte, só o
    // criado agora.
    const vazioAVista =
      g.itens.length === 0 &&
      (vista === "final" ? !gruposQueSaem.includes(g.id) : gruposNovos.has(g.id));
    return itens.length > 0 || vazioAVista ? [{ ...g, itens }] : [];
  });
}

/**
 * O arrasto mede a posição entre as linhas à vista; o rascunho conta a
 * posição na planilha inteira. Aqui uma vira a outra: a linha cai logo antes
 * da que estava depois dela na tela (ou logo depois da última à vista).
 */
export function posicaoNaPlanilhaInteira(
  chave: string,
  grupoId: string,
  indice: number,
  inteira: ReadonlyArray<{ id: string; itens: ReadonlyArray<{ id: string }> }>,
  recorte: ReadonlyArray<{ id: string; itens: ReadonlyArray<{ id: string }> }>,
): number {
  const idsDe = (gs: typeof inteira) =>
    (gs.find((g) => g.id === grupoId)?.itens ?? []).map((i) => i.id).filter((id) => id !== chave);
  const todas = idsDe(inteira);
  const vistas = idsDe(recorte);
  const seguinte = vistas[indice];
  if (seguinte !== undefined) return todas.indexOf(seguinte);
  const ultima = vistas[vistas.length - 1];
  return ultima !== undefined ? todas.indexOf(ultima) + 1 : todas.length;
}
