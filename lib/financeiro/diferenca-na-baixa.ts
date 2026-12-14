/**
 * Decisão 307: a diferença entre o título e o que foi pago mora na baixa.
 *
 * A PP (ou a avulsa) fica com o valor emitido. A baixa diz o que aconteceu:
 * - juros e multa (já existia, boleto, 11 · Despesa com Juros, fora do Realizado);
 * - desconto do fornecedor: quita o título com menos, com motivo;
 * - arredondamento: até `LIMITE_DO_ARREDONDAMENTO`, para mais ou para menos,
 *   num clique na conciliação, sem motivo;
 * - baixa parcial com motivo (combinado em partes, pago a menos por erro, outro):
 *   o resto continua a pagar.
 *
 * O Realizado do job segue a regra B (Tiago, 05/12/2026): o valor da PP menos o
 * desconto e o arredondamento (o arredondamento a mais soma); juros ficam fora;
 * o que falta pagar continua dentro. A mesma conta está no banco
 * (`recalcular_realizado_do_item`); aqui ela é só para a tela.
 */

/** Até quanto, para mais ou para menos, a diferença é arredondamento (o mesmo
 *  `_limite_do_arredondamento()` do banco). */
export const LIMITE_DO_ARREDONDAMENTO = 2;

export type TipoDaDiferenca = "desconto" | "arredondamento" | "combinado" | "erro" | "outro";
export type MotivoDaParcial = "combinado" | "erro" | "outro";

export const NOME_DA_DIFERENCA: Record<TipoDaDiferenca | "juros", string> = {
  juros: "Juros e multa",
  desconto: "Desconto do fornecedor",
  arredondamento: "Arredondamento",
  combinado: "Pago em partes, combinado",
  erro: "Pago a menos por erro",
  outro: "Pago a menos",
};

export const OPCOES_DO_PARCIAL: Array<{ id: MotivoDaParcial; nome: string }> = [
  { id: "combinado", nome: "Pago em partes, combinado" },
  { id: "erro", nome: "Pago a menos por erro" },
  { id: "outro", nome: "Outro" },
];

const r2 = (x: number) => Math.round(x * 100) / 100;
const cents = (x: number) => Math.round(x * 100);

/** A diferença (banco − título) cabe no arredondamento, e não é zero. */
export function cabeNoArredondamento(diferenca: number): boolean {
  const c = Math.abs(cents(diferenca));
  return c > 0 && c <= cents(LIMITE_DO_ARREDONDAMENTO);
}

/** Uma linha de `pago_das_pps`: o que foi pago por uma PP. */
export interface PagoDaPPLinha {
  pedido_compra_id: string;
  valor: number | string;
  /** O que as baixas quitaram em dinheiro (líquido + retido). */
  principal: number | string;
  juros: number | string;
  desconto: number | string;
  /** Com o sinal: positivo, pago a menos; negativo, pago a mais. */
  arredondamento: number | string;
  baixas: number;
  /** Só para admin e financeiro; nulo para os outros papéis. */
  motivos: Array<{ tipo: TipoDaDiferenca; motivo: string | null; data: string; ajuste: number | null }> | null;
}

export interface PagoDaPP {
  valor: number;
  principal: number;
  juros: number;
  desconto: number;
  arredondamento: number;
  /** O que saiu do banco por esta PP: o principal e os juros. */
  pago: number;
  falta: number;
  baixas: number;
  /** Nulo: o papel não vê o motivo (a produção). */
  motivos: Array<{ tipo: TipoDaDiferenca; texto: string; data: string }> | null;
  /** O pagamento difere do valor da PP (juros, desconto, arredondamento ou parcial com motivo). */
  diferente: boolean;
  /** Quanto a PP pesa no Realizado do item (regra B). */
  noRealizado: number;
}

export function pagoDaPP(l: PagoDaPPLinha): PagoDaPP {
  const valor = Number(l.valor);
  const principal = r2(Number(l.principal));
  const juros = r2(Number(l.juros));
  const desconto = r2(Number(l.desconto));
  const arredondamento = r2(Number(l.arredondamento));
  const falta = Math.max(0, r2(valor - principal - desconto - arredondamento));
  const motivos = l.motivos
    ? l.motivos.filter((m) => m.motivo).map((m) => ({ tipo: m.tipo, texto: m.motivo as string, data: m.data }))
    : null;
  const comMotivoDeParcial = (l.motivos ?? []).some((m) => m.tipo === "combinado" || m.tipo === "erro" || m.tipo === "outro");
  const diferente =
    l.baixas > 0 &&
    (juros > 0.004 || desconto > 0.004 || Math.abs(arredondamento) > 0.004 || (falta > 0.004 && comMotivoDeParcial));
  return {
    valor,
    principal,
    juros,
    desconto,
    arredondamento,
    pago: r2(principal + juros),
    falta,
    baixas: l.baixas,
    motivos,
    diferente,
    noRealizado: r2(valor - desconto - arredondamento),
  };
}

/** O mapa por PP, para as telas que mostram várias. */
export function pagoPorPP(linhas: PagoDaPPLinha[] | null | undefined): Map<string, PagoDaPP> {
  return new Map((linhas ?? []).map((l) => [l.pedido_compra_id, pagoDaPP(l)]));
}

const moeda = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/**
 * A marca curta embaixo do valor da PP (aba de PPs) e na sublinha da planilha.
 * A produção (comentário do Tiago, 05/12/2026) vê só o pago e o desconto: sem
 * motivo, sem "falta pagar", sem juros, sem arredondamento.
 */
export function rotuloCurtoDoPago(x: PagoDaPP, producao: boolean): { texto: string; alerta: boolean } {
  if (producao) return x.desconto > 0.004 ? { texto: `− ${moeda(x.desconto)} desconto`, alerta: false } : { texto: `pago ${moeda(x.pago)}`, alerta: false };
  if (x.falta > 0.004) return { texto: `falta ${moeda(x.falta)}`, alerta: true };
  if (x.juros > 0.004 && x.desconto > 0.004) return { texto: `pago ${moeda(x.pago)}`, alerta: false };
  if (x.juros > 0.004) return { texto: `+ ${moeda(x.juros)} juros`, alerta: false };
  if (x.desconto > 0.004) return { texto: `− ${moeda(x.desconto)} desconto`, alerta: false };
  return { texto: `pago ${moeda(x.pago)}`, alerta: false };
}

/** O texto da sublinha da PP na Planilha Interna (o que mexeu no Realizado). */
export function textoDoAjusteDaPP(x: PagoDaPP, producao: boolean): string | null {
  if (!x.diferente) return null;
  const partes: string[] = [];
  if (x.desconto > 0.004) partes.push(`− ${moeda(x.desconto)} de desconto`);
  if (producao) return x.desconto > 0.004 ? partes.join(" · ") : `pago ${moeda(x.pago)}`;
  if (Math.abs(x.arredondamento) > 0.004) partes.push(`${x.arredondamento > 0 ? "−" : "+"} ${moeda(Math.abs(x.arredondamento))} de arredondamento`);
  if (x.juros > 0.004) partes.push(`juros de ${moeda(x.juros)} fora do Realizado`);
  if (x.falta > 0.004) partes.push(`falta pagar ${moeda(x.falta)}`);
  return partes.join(" · ") || null;
}

/** A regra do Realizado, para o rodapé da baixa. */
export const TEXTO_DA_REGRA_DO_REALIZADO =
  "valor da PP menos o desconto do fornecedor; os juros ficam em 11 · Despesa com Juros";
