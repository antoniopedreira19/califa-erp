/**
 * A Conciliação automática um dia por vez (10/12/2026, a lentidão da aba):
 * as contas de juntar, na tela, o que veio com a página (as pendentes de
 * qualquer data, as linhas do dia aberto e o resumo dos outros dias) com os
 * dias que a pessoa foi abrindo depois (`carregarLinhasDosDias`).
 *
 * A regra de quem ganha: o que veio com a página. O dia pedido depois só
 * acrescenta a linha que a página ainda não tinha (a resolvida de outro
 * dia); a linha que a página já tem, pendente ou não, fica como está. O
 * motor rodou sobre a leitura da página, e o dia que chega não o faz rodar de
 * novo: a linha nova é resolvida, e sai pelo `resultadoSemMotor`.
 *
 * Módulo puro: vale na tela e no teste.
 */

import { naOrdemDoExtrato } from "@/lib/conciliacao/dia-a-dia";
import type { DadosDaAbaBanco, LinhaDoBanco, LinhaParaTroca, LinhasDosDias } from "./banco-dados";
import { regrasPorId, resultadoSemMotor, type ConciliacaoDaConta } from "./motor-da-conta";

/** O que a tela já pediu além do que veio com a página. */
export interface DiasCarregados {
  /** A leitura da página a que estes dias pertencem: relida a página (depois de
   *  uma ação, ou em outra conta), eles não valem mais. */
  base: DadosDaAbaBanco;
  /** Os dias pedidos um a um. */
  dias: ReadonlySet<string>;
  /** "Todos os dias" já veio. */
  todos: boolean;
  linhas: LinhaDoBanco[];
  extratoPorLancamento: DadosDaAbaBanco["extratoPorLancamento"];
  quemPorDocumento: DadosDaAbaBanco["quemPorDocumento"];
}

export function semDias(base: DadosDaAbaBanco): DiasCarregados {
  return { base, dias: new Set(), todos: false, linhas: [], extratoPorLancamento: {}, quemPorDocumento: {} };
}

/** Os dias que chegaram do servidor entram no que a tela já tinha pedido. */
export function comMaisDias(c: DiasCarregados, pedido: string[] | "todos", r: LinhasDosDias): DiasCarregados {
  const tem = new Set(c.linhas.map((l) => l.id));
  return {
    base: c.base,
    dias: pedido === "todos" ? c.dias : new Set([...c.dias, ...pedido]),
    todos: c.todos || pedido === "todos",
    linhas: [...c.linhas, ...r.linhas.filter((l) => !tem.has(l.id))],
    extratoPorLancamento: { ...c.extratoPorLancamento, ...r.extratoPorLancamento },
    quemPorDocumento: { ...c.quemPorDocumento, ...r.quemPorDocumento },
  };
}

/**
 * Do que a tela já pediu, só as linhas do dia aberto (`null`: todas). O dia
 * vizinho, adiantado, fica guardado sem entrar no que a tela desenha; o que
 * já veio (`dias`, `todos`) continua valendo para saber o que falta pedir.
 */
export function doDiaAberto(c: DiasCarregados, dia: string | null): DiasCarregados {
  if (dia === null || !c.linhas.length) return c;
  const linhas = c.linhas.filter((l) => l.data === dia);
  return linhas.length === c.linhas.length ? c : { ...c, linhas };
}

/**
 * A tela tem todas as linhas do dia (`null`: de todos os dias em aberto)?
 * O dia sem linha resolvida está sempre completo: as pendentes vêm todas com
 * a página. Fora do modo um dia por vez (sem o resumo), também.
 */
export function diaEstaCarregado(banco: DadosDaAbaBanco, c: DiasCarregados, dia: string | null): boolean {
  const resumo = banco.resumoDosDias;
  if (!resumo || banco.diaCarregado === "todos" || c.todos) return true;
  const tem = (d: string) => banco.diaCarregado === d || c.dias.has(d);
  const comResolvidas = resumo.filter((d) => d.resolvidas > 0).map((d) => d.data);
  return dia === null ? comResolvidas.every(tem) : !comResolvidas.includes(dia) || tem(dia);
}

/** A leitura da página com as linhas dos dias pedidos depois. */
export function bancoComOsDias(banco: DadosDaAbaBanco, c: DiasCarregados): DadosDaAbaBanco {
  if (c.base !== banco || !c.linhas.length) return banco;
  const tem = new Set(banco.linhas.map((l) => l.id));
  const novas = c.linhas.filter((l) => !tem.has(l.id));
  if (!novas.length) return banco;
  return {
    ...banco,
    linhas: [...banco.linhas, ...novas].sort(naOrdemDoExtrato),
    extratoPorLancamento: { ...c.extratoPorLancamento, ...banco.extratoPorLancamento },
    quemPorDocumento: { ...c.quemPorDocumento, ...banco.quemPorDocumento },
  };
}

/** O resultado do motor com as linhas dos dias pedidos depois: resolvidas, sem passar por ele. */
export function conciliacaoComOsDias(conciliacao: ConciliacaoDaConta, banco: DadosDaAbaBanco, c: DiasCarregados): ConciliacaoDaConta {
  if (c.base !== banco || !c.linhas.length) return conciliacao;
  const tem = new Set(conciliacao.resultados.map((r) => r.mov.id));
  const novas = c.linhas.filter((l) => !tem.has(l.id));
  if (!novas.length) return conciliacao;
  const regras = regrasPorId(banco.regras);
  return {
    ...conciliacao,
    resultados: [...conciliacao.resultados, ...novas.map((l) => resultadoSemMotor(l, regras))].sort((a, b) => naOrdemDoExtrato(a.mov, b.mov)),
  };
}

const paraTrocaPorBanco = new WeakMap<DadosDaAbaBanco, LinhaParaTroca[]>();

/**
 * Onde o "Trocar pela baixa" procura (`linhasDaPlanilhaDaBaixa`): as linhas
 * que a tela tem e as de outros dias que o servidor separou para as baixas
 * sem linha (`linhasParaTroca`), na ordem do extrato. Com todos os dias na
 * tela, é a lista de sempre. Guardada por leitura, para não refazer a cada
 * linha da tabela.
 */
export function linhasDaTroca(banco: DadosDaAbaBanco): LinhaParaTroca[] {
  const pronta = paraTrocaPorBanco.get(banco);
  if (pronta) return pronta;
  const tem = new Set(banco.linhas.map((l) => l.id));
  const todas: LinhaParaTroca[] = [...banco.linhas, ...banco.linhasParaTroca.filter((l) => !tem.has(l.id))].sort(naOrdemDoExtrato);
  paraTrocaPorBanco.set(banco, todas);
  return todas;
}
