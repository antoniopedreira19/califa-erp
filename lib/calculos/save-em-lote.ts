/** O SAVE EM LOTE (decisão 325): a conta pura por trás da seleção de linhas.
 *
 *  Na planilha do orçamento e na Planilha Interna do job aberto, o GP marca
 *  várias linhas na coluna Save e define o save de todas de uma vez —
 *  gerar, consumir saldo ou retirar. Este arquivo decide, sem tocar em
 *  banco nem em tela:
 *
 *   - quais linhas marcadas entram em cada ação, e por que as outras ficam
 *     de fora (`motivoForaDoLote`) — o mesmo critério que o pop-up de uma
 *     linha e o banco aplicam, para a tela explicar antes do clique;
 *   - como o consumo se divide entre os saldos escolhidos
 *     (`distribuirConsumo`): o GP escolhe os saldos um a um e define quanto
 *     usar de cada; as linhas são pagas na ordem da planilha, pelo valor do
 *     1º saldo, depois pelo do 2º, e assim por diante. Uma linha pode ser
 *     paga por dois saldos (decisão 028: a linha bebe de vários). O que não
 *     fecha — falta ou sobra — bloqueia (Tiago, 17/12/2026).
 *
 *  A conta é em CENTAVOS inteiros: dividir R$ 0,10 em parcelas de ponto
 *  flutuante deixa resto de 0,0000001 que vira "falta R$ 0,00".
 */

export type AcaoDoLote = "gera" | "consome" | "retira";

export type ContextoDoLote = "orcamento" | "job";

/** Uma ponta do consumo: o saldo de um job ou de um save avulso. */
export interface OrigemDoLote {
  /** Id do job de origem ou do save avulso (decisão 247). */
  id: string;
  codigo: string;
  valor: number;
  avulso: boolean;
}

/** Situação de um lado do save na linha — a mesma de `situacaoDoSave`. */
export type SituacaoDoLado = "sem_save" | "nao_enviado" | "aguardando" | "aprovado" | "recusado";

/** O que o lote precisa saber de UMA linha. */
export interface LinhaDoLote {
  id: string;
  grupoId: string;
  grupoNome: string;
  nome: string;
  /** Total orçado da linha. */
  orcado: number;
  emSave: boolean;
  /** As origens do consumo de hoje (vazio quando não consome). */
  origens: OrigemDoLote[];
  /** No orçamento os dois lados são sempre "sem_save" ou "aprovado"
   *  (lá o save não passa por aprovação). */
  situacaoGera: SituacaoDoLado;
  situacaoConsumo: SituacaoDoLado;
  /** Linha cancelada por errata (decisão 151): não gera nem consome. */
  cancelada: boolean;
  /** Gerar travado, com o motivo escrito: PP ou BV ativos no job (decisão
   *  099 §16), BV na linha do orçamento (linha em save não aceita BV).
   *  `null` quando pode gerar. Quem monta a linha decide o que vale. */
  travaGera: string | null;
  /** Consumir ou desfazer consumo travado (job já enviado para faturamento,
   *  ou o mês da linha — decisão 099 §14). Sempre `null` no orçamento. */
  travaConsumo: string | null;
  /** O crédito que esta linha gerou já foi consumido por outro job: o save
   *  aprovado não sai (decisão 099 §13). Códigos de quem consumiu. */
  destinos: string[];
}

const codigos = (o: OrigemDoLote[]) => o.map((x) => x.codigo).join(", ");

/** Por que a linha marcada fica FORA da ação — `null` quando ela entra.
 *  A frase completa a lista "Ficam de fora": "<item> — <motivo>". */
export function motivoForaDoLote(
  l: LinhaDoLote,
  acao: AcaoDoLote,
  // O contexto fica na assinatura para a frase poder mudar por tela; hoje
  // as travas já chegam decididas por quem monta a linha.
  _contexto: ContextoDoLote,
): string | null {
  const aguarda = l.situacaoGera === "aguardando" || l.situacaoConsumo === "aguardando";
  const consome = l.origens.length > 0;

  if (acao === "retira") {
    if (l.situacaoGera === "recusado" || l.situacaoConsumo === "recusado") return null;
    if (aguarda) return null;
    if (!l.emSave && !consome) return "não tem save";
    if (l.emSave && l.destinos.length > 0) {
      return `o crédito dela já foi usado por ${l.destinos.join(", ")}: o save não sai`;
    }
    if (consome && l.travaConsumo) return l.travaConsumo;
    return null;
  }

  if (l.cancelada) return "foi cancelada por errata: não gera nem consome save";
  if (aguarda) return "tem pedido de save aguardando o financeiro";
  if (l.situacaoGera === "recusado") return "tem save recusado: retire a recusa antes";
  if (l.situacaoConsumo === "recusado") return "tem consumo recusado: retire a recusa antes";

  if (acao === "gera") {
    if (l.emSave) return "já gera save";
    if (consome) return `é paga pelo saldo de ${codigos(l.origens)}: desfaça o consumo antes`;
    if (l.travaGera) return l.travaGera;
    if (l.orcado <= 0.004) return "não tem valor orçado";
    return null;
  }

  // consome
  if (l.emSave) return "gera save: retire o save antes";
  if (consome) return `já consome de ${codigos(l.origens)}`;
  if (l.travaConsumo) return l.travaConsumo;
  if (l.orcado <= 0.004) return "não tem valor orçado";
  return null;
}

/** As linhas marcadas que entram e as que ficam de fora, com o motivo. */
export function separarDoLote(
  linhas: LinhaDoLote[],
  acao: AcaoDoLote,
  contexto: ContextoDoLote,
): { entram: LinhaDoLote[]; fora: Array<{ linha: LinhaDoLote; motivo: string }> } {
  const entram: LinhaDoLote[] = [];
  const fora: Array<{ linha: LinhaDoLote; motivo: string }> = [];
  for (const l of linhas) {
    const motivo = motivoForaDoLote(l, acao, contexto);
    if (motivo) fora.push({ linha: l, motivo });
    else entram.push(l);
  }
  return { entram, fora };
}

const cent = (v: number) => Math.round(v * 100);

/** O saldo escolhido e quanto usar dele. */
export interface SaldoEscolhido {
  id: string;
  codigo: string;
  avulso: boolean;
  valor: number;
}

export interface Distribuicao {
  /** As origens de cada linha, na ordem dos saldos. Linha sem saldo fica
   *  com lista vazia. */
  porLinha: Record<string, OrigemDoLote[]>;
  /** Quanto cada saldo paga de fato. */
  usado: Record<string, number>;
  /** O que as linhas pedem e os saldos não cobrem. */
  falta: number;
  /** O que os saldos somam além do que as linhas pedem. */
  sobra: number;
}

/** Divide as linhas entre os saldos escolhidos, na ordem da planilha. */
export function distribuirConsumo(
  linhas: Array<{ id: string; orcado: number }>,
  saldos: SaldoEscolhido[],
): Distribuicao {
  const resta = saldos.map((s) => Math.max(0, cent(s.valor)));
  const usado: Record<string, number> = Object.fromEntries(saldos.map((s) => [s.id, 0]));
  const porLinha: Record<string, OrigemDoLote[]> = {};
  let falta = 0;
  for (const l of linhas) {
    let precisa = Math.max(0, cent(l.orcado));
    const pontas: OrigemDoLote[] = [];
    for (let i = 0; i < saldos.length && precisa > 0; i++) {
      if (resta[i] <= 0) continue;
      const v = Math.min(resta[i], precisa);
      resta[i] -= v;
      precisa -= v;
      usado[saldos[i].id] += v / 100;
      pontas.push({ id: saldos[i].id, codigo: saldos[i].codigo, avulso: saldos[i].avulso, valor: v / 100 });
    }
    porLinha[l.id] = pontas;
    falta += precisa;
  }
  for (const k of Object.keys(usado)) usado[k] = cent(usado[k]) / 100;
  return { porLinha, usado, falta: falta / 100, sobra: resta.reduce((s, r) => s + r, 0) / 100 };
}

/** Quanto sugerir para um saldo que acabou de entrar: o que ainda falta
 *  cobrir, limitado ao livre dele. */
export function sugestaoParaOSaldo(totalDasLinhas: number, jaDefinido: number, livre: number): number {
  const falta = Math.max(0, cent(totalDasLinhas) - cent(jaDefinido));
  return Math.min(falta, Math.max(0, cent(livre))) / 100;
}

/** "1.234,56", "1234,5", "R$ 10" → número. Vazio ou inválido → 0. */
export function lerValorEmReais(texto: string): number {
  const limpo = texto.replace(/[^\d,.-]/g, "");
  // Com vírgula, o ponto é milhar; sem vírgula, o ponto é decimal só se
  // tiver até duas casas depois dele ("10.5"), senão é milhar ("10.000").
  let normal: string;
  if (limpo.includes(",")) normal = limpo.replace(/\./g, "").replace(",", ".");
  else if (/\.\d{1,2}$/.test(limpo) && (limpo.match(/\./g)?.length ?? 0) === 1) normal = limpo;
  else normal = limpo.replace(/\./g, "");
  const n = Number(normal);
  return Number.isFinite(n) && n > 0 ? cent(n) / 100 : 0;
}

/** As linhas entre a âncora e a clicada, na ordem da planilha — o Shift +
 *  clique. Sem âncora (ou âncora fora da lista), só a clicada. */
export function faixaDaSelecao(ordem: readonly string[], ancora: string | null, clicada: string): string[] {
  const b = ordem.indexOf(clicada);
  const a = ancora ? ordem.indexOf(ancora) : -1;
  if (a < 0 || b < 0) return [clicada];
  const [i, j] = a < b ? [a, b] : [b, a];
  return ordem.slice(i, j + 1);
}

/** O que o pop-up do lote manda gravar. As linhas já são só as que ENTRAM
 *  (as de fora não vão ao servidor), na ordem da planilha. */
export type PedidoDoLote =
  | {
      acao: "gera";
      linhas: string[];
      /** Orçamento com TODAS as linhas: liga o "Orçamento de save" (decisão
       *  154) — a linha nova já nasce em save. Ignorado no job. */
      dedicar: boolean;
      /** Save parcial (item 14): quanto de cada linha vira crédito, só das
       *  linhas em que é MENOS que o orçado. A linha se divide em duas: a
       *  original com o resto e "<item> · em save" com o crédito. */
      parciais?: Record<string, number>;
    }
  | {
      acao: "consome";
      linhas: Array<{ id: string; origens: Array<{ jobOrigemId: string; valor: number }> }>;
      /** Orçamento com TODAS as linhas pagas por UM saldo: liga o modo
       *  "consome o saldo de um job" (decisão 154). O id é o do saldo (job
       *  ou save avulso). `null` no job e nos outros casos. */
      dedicarA: string | null;
    }
  | { acao: "retira"; linhas: string[] };

export type ResultadoDoLote = { ok: true } | { ok: false; message: string };

/** O que o pop-up simula em cada linha: o save, o consumo e, no save
 *  parcial (item 14), quanto da linha vira crédito. */
export interface MudancaDoLote {
  emSave: boolean;
  consumido: number;
  /** Save parcial: o crédito, menor que o orçado. Sem ele, a linha inteira. */
  gerado?: number;
}

/** As linhas da conta com as mudanças do pop-up. No save parcial a linha se
 *  divide como o banco divide (decisão 325, item 14): a original fica com o
 *  resto, sem save, e uma cópia "· em save" leva o crédito — assim os
 *  Totais, o faturamento por mês e o valor do job saem da mesma conta de
 *  sempre, sem regra nova. */
export function itensComMudancas<
  T extends { id: string; total_orcado: number | string | null; em_save?: boolean | null; save_consumido?: number | string | null },
>(itens: readonly T[], mudancas: Record<string, MudancaDoLote>): T[] {
  return itens.flatMap((i) => {
    const m = mudancas[i.id];
    if (!m) return [i];
    const total = Number(i.total_orcado ?? 0);
    if (m.emSave && m.gerado !== undefined && m.gerado > 0.004 && m.gerado < total - 0.004) {
      const credito = cent(m.gerado) / 100;
      return [
        { ...i, total_orcado: (cent(total) - cent(credito)) / 100, em_save: false, save_consumido: 0 },
        { ...i, id: `${i.id}:em-save`, total_orcado: credito, em_save: true, save_consumido: 0 },
      ];
    }
    return [{ ...i, em_save: m.emSave, save_consumido: m.consumido }];
  });
}
