/**
 * A DRE consolidada pelo plano de contas NOVO (decisão 304, entrega 4): as
 * quatro empresas lado a lado, cada uma com a DRE dela no plano novo
 * (`montarDrePlanoNovo`), e o total.
 *
 * Como na consolidada de hoje (`consolidada.ts`), o total vai até o lucro
 * líquido. Abaixo da DRE cada empresa segue até o reinvestimento no caixa,
 * sem total: o empréstimo de uma empresa à outra repete o resultado da outra.
 * A linha que só uma empresa tem fica vazia nas outras.
 */
import { EMPRESAS_DA_CONSOLIDADA, type ValoresDoAno } from "./consolidada";
import { montarDre, type AgregadoPorGrupo, type AgregadoPorJobs } from "./dre";
import { montarDrePlanoNovo, type AgregadoPorSubcodigo, type DreDoPlanoNovo, type NoDaDreNova, type PlanoParaADre } from "./dre-plano-novo";

export type NoDaConsolidadaNova = {
  /** Única entre os irmãos: a chave e o rótulo ("J-FIT" é a perda na California e o empréstimo na Hitlab). */
  id: string;
  chave: string;
  rotulo: string;
  estilo: NoDaDreNova["estilo"];
  dica: string | null;
  novo: boolean;
  semAbertura: boolean;
  /** O valor de cada empresa, na ordem de `EMPRESAS_DA_CONSOLIDADA`; nulo quando a DRE dela não tem a linha. */
  empresas: (ValoresDoAno | null)[];
  /** A soma das empresas; nula abaixo da DRE. */
  total: ValoresDoAno | null;
  filhos: NoDaConsolidadaNova[];
};

export type ConsolidadaDoPlanoNovo = {
  nos: NoDaConsolidadaNova[];
  /** O reinvestimento no caixa de cada empresa é o mesmo nos dois planos. */
  fecha: boolean;
  /** Os pares Grupo + Cod com valor no ano e sem linha no de-para, de todas as empresas. */
  semDePara: DreDoPlanoNovo["semDePara"];
};

const idDo = (n: { chave: string; rotulo: string }) => `${n.chave}|${n.rotulo}`;
const somar = (valores: number[]) => valores.reduce((s, v) => s + Math.round(v * 100), 0) / 100;

/** Junta os nós de mesmo id das empresas, na ordem em que aparecem (o que só uma tem entra antes da próxima linha comum). */
function fundir(porEmpresa: (NoDaDreNova[] | null)[], comTotal: boolean): NoDaConsolidadaNova[] {
  const ordem: NoDaDreNova[] = [];
  for (const nos of porEmpresa) {
    (nos ?? []).forEach((n, i) => {
      if (ordem.some((o) => idDo(o) === idDo(n))) return;
      const proxima = nos!.slice(i + 1).find((p) => ordem.some((o) => idDo(o) === idDo(p)));
      const posicao = proxima ? ordem.findIndex((o) => idDo(o) === idDo(proxima)) : ordem.length;
      ordem.splice(posicao, 0, n);
    });
  }
  // Depois do título "Abaixo da DRE", as linhas ficam sem total.
  const corte = ordem.findIndex((o) => o.chave === "ABAIXO");
  return ordem.map((modelo, i) => {
    const iguais = porEmpresa.map((nos) => nos?.find((n) => idDo(n) === idDo(modelo)) ?? null);
    const presentes = iguais.filter((n): n is NoDaDreNova => n !== null);
    const totaliza = comTotal && (corte < 0 || i < corte);
    return {
      id: idDo(modelo),
      chave: modelo.chave,
      rotulo: modelo.rotulo,
      estilo: modelo.estilo,
      dica: modelo.dica,
      novo: modelo.novo,
      semAbertura: modelo.semAbertura,
      empresas: iguais.map((n) => (n ? { trimestres: n.trimestres, ano: n.ano } : null)),
      total: totaliza
        ? {
            trimestres: [0, 1, 2, 3].map((t) => somar(presentes.map((n) => n.trimestres[t]))) as ValoresDoAno["trimestres"],
            ano: somar(presentes.map((n) => n.ano)),
          }
        : null,
      filhos: fundir(
        iguais.map((n) => (n ? n.filhos : null)),
        totaliza,
      ),
    };
  });
}

/** A DRE consolidada de um ano pelo plano novo, a partir das mesmas somas da DRE por empresa. */
export function montarConsolidadaPlanoNovo(
  porSubcodigo: readonly AgregadoPorSubcodigo[],
  plano: PlanoParaADre,
  porGrupo: readonly AgregadoPorGrupo[],
  porJobs: readonly AgregadoPorJobs[],
): ConsolidadaDoPlanoNovo {
  const dres = EMPRESAS_DA_CONSOLIDADA.map((e) => montarDrePlanoNovo(e, porSubcodigo, plano, montarDre(e, porGrupo, porJobs)));
  const semDePara = new Map<string, { grupo: string; cod: string; centavos: number }>();
  for (const d of dres) {
    for (const s of d.semDePara) {
      const k = `${s.grupo}|${s.cod}`;
      const x = semDePara.get(k) ?? { grupo: s.grupo, cod: s.cod, centavos: 0 };
      x.centavos += Math.round(s.valor * 100);
      semDePara.set(k, x);
    }
  }
  return {
    nos: fundir(
      dres.map((d) => d.nos),
      true,
    ),
    fecha: dres.every((d) => d.fecha),
    semDePara: [...semDePara.values()].map((s) => ({ grupo: s.grupo, cod: s.cod, valor: s.centavos / 100 })),
  };
}
