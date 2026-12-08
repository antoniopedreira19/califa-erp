import type { LinhaJobRentabilidade } from "@/lib/types";
import { calcularResultadoOperacional } from "@/lib/calculos/versao-totais";

/** Modo do toggle Previsto | Realizado (spec §3.3). */
export type ModoRentabilidade = "previsto" | "realizado";

/** Toggle de visualização Cliente | Marca | Job (spec §5.2). */
export type VisaoRentabilidade = "cliente" | "marca" | "job";

/**
 * As 4 bases somadas + o resultado da fórmula.
 *
 * `resultadoOperacional` e `resultadoGeral` são `null` quando a fórmula
 * não roda (custo <= 0 ou faturamento = 0) — a UI mostra travessão.
 */
export interface BasesAgregadas {
  /** Faturamento dos jobs — a base do Result. Op e do Rent %. */
  faturamento: number;
  imposto: number;
  custo: number;
  bv: number;
  /** Todos os jobs das bases fecham o resultado sem custo (Mídia Off sem
   *  A · Repasse, decisão 167): custo zero não vira travessão. */
  resultadoSemCusto: boolean;
  /** Save a consumir dos jobs do grupo (decisão 103, 24/09/2026): entra no
   *  faturamento que a tela mostra, mas não no Result. Op nem no Rent % —
   *  não é receita de job nenhum até alguém consumir. */
  saveAConsumir: number;
  /** Os honorários dos jobs (08/12/2026): no sistema, os orçados; no
   *  histórico, o FEE LÍQUIDO da planilha. Job sem honorário conta zero. */
  honorarios: number;
  resultadoOperacional: number | null;
  resultadoGeral: number | null;
}

/**
 * A rentabilidade sem honorários (08/12/2026): o resultado menos os
 * honorários, o que o job rende só nas linhas (negociação, margem de
 * fornecedor). Sem resultado, sem rentabilidade; o % é sobre o faturamento
 * dos jobs, como o Rent %.
 */
export function rentabilidadeSemHonorarios(bases: {
  faturamento: number;
  honorarios: number;
  resultadoOperacional: number | null;
}): { valor: number | null; pct: number | null } {
  if (bases.resultadoOperacional === null) return { valor: null, pct: null };
  const valor = bases.resultadoOperacional - bases.honorarios;
  return { valor, pct: bases.faturamento > 0 ? (valor / bases.faturamento) * 100 : null };
}

/** O faturamento que a tela mostra: o dos jobs mais o save a consumir.
 *  É o que fecha com o que foi faturado ao cliente. */
export function faturamentoComSave(bases: {
  faturamento: number;
  saveAConsumir: number;
}): number {
  return bases.faturamento + bases.saveAConsumir;
}

/** O save a consumir de um job, no modo da tela. */
export function saveAConsumirDaLinha(
  l: LinhaJobRentabilidade,
  modo: ModoRentabilidade,
): number {
  return modo === "previsto"
    ? l.save_a_consumir_previsto
    : l.save_a_consumir_realizado;
}

/** Um grupo da tabela (cliente, marca ou o próprio job na visão flat). */
export interface GrupoRentabilidade {
  chave: string;
  rotulo: string;
  bases: BasesAgregadas;
  /** Jobs individuais dentro do grupo. Na visão "job" tem 1 elemento (ele mesmo). */
  jobs: LinhaJobRentabilidade[];
  /** Representatividade sobre o total do universo filtrado. */
  representatividadePct: number;
}

/**
 * Threshold do badge verde da Rent%. Calibrado pelos mockups
 * (Deezer 29,6% verde, Prefeitura Ambev 7,0% laranja). Constante
 * exportada pra facilitar ajuste sem caça em várias telas.
 */
export const THRESHOLD_RENT_VERDE = 20;

/**
 * Fórmula-central do Result. Op + Rent% sobre bases já somadas.
 * Fonte-única para: linha total da tabela, linhas de job individual,
 * comparativo, e agregarBases. Evita 4 implementações inline da mesma conta.
 *
 * `custo - bv` porque BV retorna pra agência, restituindo custo (decisão 022,
 * mesma lógica de components/resumo-resultado.tsx). `resultadoGeral` volta
 * `null` quando faturamento = 0 — `calcularResultadoOperacional` só olha o
 * custo, então precisamos travar o % aqui.
 */
export function computarResultado(bases: {
  faturamento: number;
  imposto: number;
  custo: number;
  bv: number;
  resultadoSemCusto: boolean;
}): { resultadoOperacional: number | null; resultadoGeral: number | null } {
  // Mídia Off sem A · Repasse (decisão 167, Tiago, 13/10/2026): o veículo
  // cobra direto do cliente e o A · Direto fica fora do custo do relatório,
  // então o job nunca tem custo — e a trava do "custo zero" o deixaria
  // sempre com travessão. O resultado sai com a mesma base do relatório.
  if (bases.resultadoSemCusto && bases.custo - bases.bv <= 0 && bases.faturamento > 0) {
    const resultadoOperacional = bases.faturamento - bases.imposto - (bases.custo - bases.bv);
    return {
      resultadoOperacional,
      resultadoGeral: (resultadoOperacional / bases.faturamento) * 100,
    };
  }
  const { resultadoOperacional, resultadoGeral } = calcularResultadoOperacional(
    bases.faturamento,
    bases.imposto,
    bases.custo - bases.bv,
  );
  const resultadoGeralFinal = bases.faturamento > 0 ? resultadoGeral : null;
  return { resultadoOperacional, resultadoGeral: resultadoGeralFinal };
}

/**
 * Soma as bases das linhas e roda a fórmula UMA vez sobre a soma.
 * A regra dura da spec §3.9: `Rent% do grupo` não é média dos `Rent%`
 * dos jobs — é `Result.Op / Faturamento` recalculado das somas.
 */
export function agregarBases(
  linhas: LinhaJobRentabilidade[],
  modo: ModoRentabilidade,
): BasesAgregadas {
  const faturamento = linhas.reduce(
    (s, l) => s + (modo === "previsto" ? l.faturamento_previsto : l.faturamento_realizado),
    0,
  );
  const imposto = linhas.reduce(
    (s, l) => s + (modo === "previsto" ? l.imposto_previsto : l.imposto_realizado),
    0,
  );
  const custo = linhas.reduce((s, l) => s + l.custo_realizado, 0);
  const bv = linhas.reduce((s, l) => s + l.bv_realizado, 0);
  const resultadoSemCusto = linhas.length > 0 && linhas.every((l) => l.resultado_sem_custo);
  const saveAConsumir = linhas.reduce(
    (s, l) => s + saveAConsumirDaLinha(l, modo),
    0,
  );
  const honorarios = linhas.reduce((s, l) => s + (l.honorarios_previstos ?? 0), 0);

  const { resultadoOperacional, resultadoGeral } = computarResultado({
    faturamento,
    imposto,
    custo,
    bv,
    resultadoSemCusto,
  });
  return {
    faturamento,
    imposto,
    custo,
    bv,
    saveAConsumir,
    resultadoSemCusto,
    honorarios,
    resultadoOperacional,
    resultadoGeral,
  };
}

/**
 * Agrupa por dimensão (cliente/marca/job), roda `agregarBases` em cada
 * grupo e calcula representatividade % sobre o total.
 *
 * `resolveRotulo` faz o de/para chave → nome legível — o caller passa um
 * `Map<id, nome>` já carregado (evita N queries a partir daqui).
 */
export function agruparEComputar(
  linhas: LinhaJobRentabilidade[],
  visao: VisaoRentabilidade,
  modo: ModoRentabilidade,
  resolveRotulo: (chave: string) => string,
): GrupoRentabilidade[] {
  const chaveDe = (l: LinhaJobRentabilidade): string | null => {
    if (visao === "cliente") return l.cliente_id;
    if (visao === "marca") return l.marca_id;
    return l.job_id;
  };

  const porChave = new Map<string, LinhaJobRentabilidade[]>();
  for (const l of linhas) {
    const c = chaveDe(l);
    if (c === null) continue; // linha sem marca não entra na visão marca
    const lista = porChave.get(c) ?? [];
    lista.push(l);
    porChave.set(c, lista);
  }

  // Com o save a consumir: a representatividade é sobre o faturado.
  const totalFaturamento = linhas.reduce(
    (s, l) =>
      s +
      (modo === "previsto" ? l.faturamento_previsto : l.faturamento_realizado) +
      saveAConsumirDaLinha(l, modo),
    0,
  );

  const grupos: GrupoRentabilidade[] = [];
  for (const [chave, jobs] of porChave) {
    const bases = agregarBases(jobs, modo);
    const representatividadePct =
      totalFaturamento > 0
        ? (faturamentoComSave(bases) / totalFaturamento) * 100
        : 0;
    grupos.push({
      chave,
      rotulo: resolveRotulo(chave),
      bases,
      jobs,
      representatividadePct,
    });
  }

  // Ordena por faturamento desc (padrão da tabela).
  grupos.sort(
    (a, b) => faturamentoComSave(b.bases) - faturamentoComSave(a.bases),
  );
  return grupos;
}

/** Classifica o badge da coluna Rent% pelo threshold. */
export function classificarRentBadge(pct: number | null): "verde" | "laranja" | "vermelho" {
  if (pct === null) return "laranja"; // travessão herda cor neutra
  if (pct >= THRESHOLD_RENT_VERDE) return "verde";
  if (pct >= 0) return "laranja";
  return "vermelho";
}
