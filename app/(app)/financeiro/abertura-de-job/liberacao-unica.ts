/**
 * A liberação única da errata e do save (decisão 360) — as contas e os
 * nomes que a fila, o resumo, a revisão e a devolução dividem. Módulo puro:
 * servidor, navegador e teste leem daqui.
 */

import type { SaveAprovacaoMomento, SaveAprovacaoTipo } from "@/lib/types";
import type { ErrataDaRevisao, RevisaoDeErrata } from "./dados";
import type { SavesDaAbertura } from "./saves-da-abertura";

/** Um pedido de save que aguarda no mesmo job da errata. */
export interface SaveJunto {
  /** `saves_aprovacoes.id`. */
  pedidoId: string;
  tipo: SaveAprovacaoTipo;
  momento: SaveAprovacaoMomento;
}

/** O que o `?aprovarSave=` diz quando o job tem errata e save: nada é
 *  "todos"; os outros três deixam algum de fora. */
export type EscolhaDosSaves = "nao" | "gera" | "consome";

export function escolhaDoLink(param: string | undefined | null): EscolhaDosSaves | null {
  return param === "nao" || param === "gera" || param === "consome" ? param : null;
}

/** O valor do `?aprovarSave=` para os tipos marcados. `null`: sem parâmetro
 *  (todos marcados, que é como o job abre). */
export function linkDaEscolha(
  tiposDoJob: readonly SaveAprovacaoTipo[],
  marcados: readonly SaveAprovacaoTipo[],
): EscolhaDosSaves | null {
  const presentes = (["gera", "consome"] as const).filter((t) => tiposDoJob.includes(t));
  const ficam = presentes.filter((t) => marcados.includes(t));
  if (ficam.length === 0) return "nao";
  return ficam.length === presentes.length ? null : ficam[0];
}

/** "save", "saves", "consumo" ou "consumos". Com os dois tipos, "saves". */
export function nomeDosSaves(saves: ReadonlyArray<{ tipo: SaveAprovacaoTipo }>): {
  nome: string;
  comArtigo: string;
  plural: boolean;
} {
  const plural = saves.length > 1;
  const soConsumo = saves.length > 0 && saves.every((s) => s.tipo === "consome");
  const nome = `${soConsumo ? "consumo" : "save"}${plural ? "s" : ""}`;
  return { nome, comArtigo: `${plural ? "os" : "o"} ${nome}`, plural };
}

/** "a errata", ou "as erratas": as de valores, sem as dos saves. */
export function nomeDaErrata(revisao: RevisaoDeErrata | null): { nome: string; comArtigo: string; varias: boolean } {
  const varias = (revisao?.erratas ?? []).filter((e) => !e.deSave).length > 1;
  return { nome: varias ? "erratas" : "errata", comArtigo: varias ? "as erratas" : "a errata", varias };
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * O antes → depois de um save que aguarda, sobre o número do job HOJE. O
 * pedido gravou os dois quando nasceu; se uma errata ou outro save foi
 * aprovado de lá para cá, o que segue valendo é o efeito dele (a diferença).
 */
export function sobreOJobDeHoje(
  antes: number | null,
  depois: number | null,
  hoje: number | null,
): { antes: number | null; depois: number | null } {
  if (antes === null || depois === null || hoje === null) return { antes, depois };
  return { antes: r2(hoje), depois: r2(hoje + depois - antes) };
}

/**
 * O "antes" e o "depois" de uma revisão. Sem save, da primeira errata à
 * última. O save não encadeia: cada pedido grava o próprio efeito sobre os
 * números sem os outros, e a errata seguinte parte dos números sem ele. Por
 * isso, com save, o depois é a soma dos efeitos, sem os cancelados.
 */
export function numerosDaRevisao(
  erratas: readonly ErrataDaRevisao[],
): Pick<RevisaoDeErrata, "faturamentoAntes" | "faturamentoDepois" | "valorJobAntes" | "valorJobDepois"> {
  const valem = erratas.filter((e) => !e.deSave || e.pedidoQueNaoVale === null);
  const lista = valem.length > 0 ? valem : erratas;
  const primeira = lista[0];
  const ultima = lista[lista.length - 1];
  const depois = (campo: "faturamento" | "valorJob") => {
    if (!primeira || !ultima) return null;
    const antes = primeira[`${campo}Antes`];
    if (antes === null || !lista.some((e) => e.deSave)) return ultima[`${campo}Depois`];
    let total = antes;
    for (const e of lista) {
      const [de, para] = [e[`${campo}Antes`], e[`${campo}Depois`]];
      if (de === null || para === null) return ultima[`${campo}Depois`];
      total += para - de;
    }
    return r2(total);
  };
  return {
    faturamentoAntes: primeira?.faturamentoAntes ?? null,
    faturamentoDepois: depois("faturamento"),
    valorJobAntes: primeira?.valorJobAntes ?? null,
    valorJobDepois: depois("valorJob"),
  };
}

/**
 * A revisão sem as erratas dos saves que ainda valem: a seção do save já é
 * elas, e a lista de erratas não as repete. O resto do resumo (a devolução,
 * os parâmetros) não muda: a errata de save não mexe nele.
 */
export function revisaoSemOsSaves(revisao: RevisaoDeErrata): RevisaoDeErrata {
  const erratas = revisao.erratas.filter((e) => !e.deSave || e.pedidoQueNaoVale !== null);
  const soma = (campo: "linhasAlteradas" | "linhasNovas" | "linhasRemovidas" | "linhasCanceladas") =>
    erratas.reduce((t, e) => t + e[campo], 0);
  return {
    ...revisao,
    erratas,
    ...numerosDaRevisao(erratas),
    linhasAlteradas: soma("linhasAlteradas"),
    linhasNovas: soma("linhasNovas"),
    linhasRemovidas: soma("linhasRemovidas"),
    linhasCanceladas: soma("linhasCanceladas"),
    organizacao: erratas.flatMap((e) => e.organizacao),
    soOrganizacao: erratas.length > 0 && erratas.every((e) => e.soOrganizacao),
  };
}

/** As linhas da faixa Saves como pedidos: o envio em lote (decisão 325) é
 *  uma linha da fila e vários pedidos. */
export function pedidosDaFila(
  saves: ReadonlyArray<{
    id: string;
    tipo: SaveAprovacaoTipo;
    momento: SaveAprovacaoMomento;
    lote: { linhas: ReadonlyArray<{ pedidoId: string }> } | null;
  }>,
): SaveJunto[] {
  return saves.flatMap((s) =>
    s.lote
      ? s.lote.linhas.map((l) => ({ pedidoId: l.pedidoId, tipo: s.tipo, momento: s.momento }))
      : [{ pedidoId: s.id, tipo: s.tipo, momento: s.momento }],
  );
}

/** Os que a devolução da errata cancela: só os do job aberto. O pedido que
 *  veio da abertura não nasceu com a errata e continua aguardando. */
export const voltamComAErrata = (saves: readonly SaveJunto[]) =>
  saves.filter((s) => s.momento === "job_aberto");

/**
 * O bloco "Saves deste job" na revisão: só as linhas que aguardam. O saldo
 * de hoje conta o que este job já tem aprovado — sem isto o "Hoje → depois"
 * esqueceria um crédito dele, e a origem de um consumo mostraria de volta
 * um saldo que outra linha já usou.
 */
export function savesDaRevisao(saves: SavesDaAbertura): SavesDaAbertura {
  const linhas = saves.linhas.filter((l) => l.aguardando !== null);
  const jaUsado = new Map<string, number>();
  for (const l of saves.linhas) {
    if (l.aguardando !== null) continue;
    for (const o of l.origens) jaUsado.set(o.jobId, (jaUsado.get(o.jobId) ?? 0) + o.valor);
  }
  return {
    ...saves,
    linhas,
    modoInteiro: null,
    saldoDoClienteAntes: r2(saves.saldoDoClienteAntes + (saves.credito?.livre ?? 0)),
    saldoDasOrigens: Object.fromEntries(
      Object.entries(saves.saldoDasOrigens).map(([id, v]) => [id, r2(v - (jaUsado.get(id) ?? 0))]),
    ),
  };
}
