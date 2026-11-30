/**
 * A DRE consolidada do histórico (decisão 211): as quatro empresas lado a
 * lado — California, CCH, Hitlab e Ventura —, cada uma com a sua DRE do
 * histórico (`montarDre`), e o total.
 *
 * A consolidada é a soma das DREs das empresas (Tiago, 23/11/2026: "nada mais
 * do que a soma das partes"). O total vai até o lucro líquido, o corte da
 * linha 187 do Fechamento ("LUCRO LÍQUIDO APÓS INVESTIMENTOS", aba "DRE
 * Califa + CCH + Hit + Vet"). Abaixo dele vêm as linhas de cada DRE até o
 * reinvestimento no caixa — distribuição de lucro, empréstimos às outras
 * empresas, mútuo e provisão —, sem total: o empréstimo de uma empresa à
 * outra é o resultado da outra, e somar os dois conta o mesmo dinheiro duas
 * vezes (o "Empréstimo à Ventura" da California é o lucro da Ventura). Tiago,
 * 30/11/2026: a versão híbrida, com o total até o lucro líquido.
 *
 * As linhas que só uma empresa tem (o Doca e a Makkna da CCH, os empréstimos
 * da California e da Hitlab) ficam vazias nas outras.
 */
import { EMPRESAS_DA_DRE, montarDre, type AgregadoPorGrupo, type AgregadoPorJobs, type EmpresaDaDre, type LinhaDaDre } from "./dre";

/** A chave da linha que fecha o total: o lucro líquido. */
const CHAVE_DO_CORTE = "LL";

/** Os valores de uma linha num ano: do 1º ao 4º trimestre e o ano. */
export type ValoresDoAno = { trimestres: [number, number, number, number]; ano: number };

export type LinhaDaConsolidada = {
  /** Única na tabela: a chave da DRE e o rótulo ("J-FIT" é a perda na California e o empréstimo na Hitlab). */
  id: string;
  chave: string;
  rotulo: string;
  subtotal: boolean;
  /** Abaixo do lucro líquido: sem total, e só aparece quando a tela expande. */
  abaixoDoLucro: boolean;
  /** A linha de cada empresa, na ordem de `EMPRESAS_DA_CONSOLIDADA`; nula quando a DRE dela não tem a linha. */
  empresas: (LinhaDaDre | null)[];
  /** A soma das empresas; nula abaixo do lucro líquido. */
  total: ValoresDoAno | null;
};

/** As empresas da consolidada, na ordem do Fechamento. */
export const EMPRESAS_DA_CONSOLIDADA: readonly EmpresaDaDre[] = EMPRESAS_DA_DRE.map((e) => e.empresa);

const idDa = (l: { chave: string; rotulo: string }) => `${l.chave}|${l.rotulo}`;

/**
 * A ordem das linhas: a da California, com a linha que só outra empresa tem
 * logo antes da próxima linha dela que já está na lista (o Doca e a Makkna da
 * CCH antes do lucro líquido; o empréstimo da Hitlab à FitDance antes do
 * empréstimo à CCH).
 */
function ordemDasLinhas(dres: readonly LinhaDaDre[][]): { chave: string; rotulo: string; subtotal: boolean }[] {
  const ordem: { chave: string; rotulo: string; subtotal: boolean }[] = [];
  for (const dre of dres) {
    dre.forEach((l, i) => {
      if (ordem.some((o) => idDa(o) === idDa(l))) return;
      const proxima = dre.slice(i + 1).find((p) => ordem.some((o) => idDa(o) === idDa(p)));
      const posicao = proxima ? ordem.findIndex((o) => idDa(o) === idDa(proxima)) : ordem.length;
      ordem.splice(posicao, 0, { chave: l.chave, rotulo: l.rotulo, subtotal: l.subtotal });
    });
  }
  return ordem;
}

/** A DRE consolidada de um ano, a partir das mesmas somas da DRE do histórico. */
export function montarConsolidada(
  porGrupo: readonly AgregadoPorGrupo[],
  porJobs: readonly AgregadoPorJobs[],
): LinhaDaConsolidada[] {
  const dres = EMPRESAS_DA_CONSOLIDADA.map((e) => montarDre(e, porGrupo, porJobs));
  const ordem = ordemDasLinhas(dres);
  const corte = ordem.findIndex((o) => o.chave === CHAVE_DO_CORTE);
  // Soma em centavos para não acumular erro de ponto flutuante.
  const somar = (valores: number[]) => valores.reduce((s, v) => s + Math.round(v * 100), 0) / 100;
  return ordem.map((o, i) => {
    const empresas = dres.map((dre) => dre.find((l) => idDa(l) === idDa(o)) ?? null);
    const abaixoDoLucro = i > corte;
    const presentes = empresas.filter((l): l is LinhaDaDre => l !== null);
    return {
      id: idDa(o),
      chave: o.chave,
      rotulo: o.rotulo,
      subtotal: o.subtotal,
      abaixoDoLucro,
      empresas,
      total: abaixoDoLucro
        ? null
        : {
            trimestres: [0, 1, 2, 3].map((t) => somar(presentes.map((l) => l.trimestres[t]))) as ValoresDoAno["trimestres"],
            ano: somar(presentes.map((l) => l.ano)),
          },
    };
  });
}

/** O valor de uma linha no período: um trimestre (1 a 4) ou o ano (nulo). */
export function valorNoPeriodo(valores: ValoresDoAno, trimestre: number | null): number {
  return trimestre ? valores.trimestres[trimestre - 1] : valores.ano;
}
