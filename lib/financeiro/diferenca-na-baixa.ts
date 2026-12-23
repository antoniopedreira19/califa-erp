/**
 * Decisão 307: a diferença entre o título e o que foi pago mora na baixa.
 *
 * A PP (ou a avulsa) fica com o valor emitido. A baixa diz o que aconteceu:
 * - juros e multa (já existia, boleto, no centro do título pela decisão 309, no Realizado);
 * - desconto do fornecedor: quita o título com menos, com motivo;
 * - arredondamento: até `LIMITE_DO_ARREDONDAMENTO`, para mais ou para menos,
 *   num clique na conciliação, sem motivo;
 * - baixa parcial com motivo (combinado em partes, pago a menos por erro, outro):
 *   o resto continua a pagar.
 *
 * O Realizado do job segue a regra B (Tiago, 05/12/2026): o valor da PP menos o
 * desconto e o arredondamento (o arredondamento a mais soma); o que falta pagar
 * continua dentro. Desde 14/12/2026 (com a 309) os juros e a multa somam: o
 * item fica no que saiu do banco. A mesma conta está no banco
 * (`recalcular_realizado_do_item`); aqui ela é só para a tela.
 *
 * Decisão 308: a PP de verba aceita o mesmo (menos a retenção). Na verba, o
 * desconto se chama "Verba paga a menos", e a prestação de contas é sobre a
 * verba paga: a PP menos o desconto e o arredondamento (`_verba_paga` no banco).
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

/** Decisão 308: na verba, quem recebe é o titular, não um fornecedor que deu desconto. */
export const NOME_DO_DESCONTO_NA_VERBA = "Verba paga a menos";

/** O nome da diferença, com o da verba no lugar do desconto. */
export function nomeDaDiferenca(tipo: TipoDaDiferenca | "juros", ehVerba: boolean): string {
  return tipo === "desconto" && ehVerba ? NOME_DO_DESCONTO_NA_VERBA : NOME_DA_DIFERENCA[tipo];
}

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

/**
 * Decisão 307, entrega 4: a linha do banco que paga (ou recebe) DOIS OU MAIS
 * títulos com diferença de centavos. O limite é o mesmo, no TOTAL da linha
 * (não por título). A diferença inteira entra num título só: o de maior
 * valor em aberto e, no empate, o último. Os outros baixam pelo valor cheio.
 *
 * `diferenca` é banco − soma dos títulos (positivo: o banco movimentou mais).
 * `aBaixar` é o valor da baixa de cada título, na ordem recebida: a menos, o
 * título do arredondamento baixa com a diferença já tirada; a mais, todos
 * baixam cheios e o banco soma a diferença na baixa do escolhido. Nulo: não
 * cabe no arredondamento (zero, acima do limite, ou maior que o título).
 */
export function repartirArredondamento(
  abertos: readonly number[],
  banco: number,
): { indice: number; diferenca: number; aBaixar: number[] } | null {
  if (!abertos.length || abertos.some((a) => !(cents(a) > 0))) return null;
  const diferenca = (cents(Math.abs(banco)) - abertos.reduce((t, a) => t + cents(a), 0)) / 100;
  if (!cabeNoArredondamento(diferenca)) return null;
  let indice = 0;
  abertos.forEach((a, k) => {
    if (cents(a) >= cents(abertos[indice])) indice = k;
  });
  const aBaixar = abertos.map((a, k) => (k === indice && diferenca < 0 ? r2(a + diferenca) : r2(a)));
  if (!(cents(aBaixar[indice]) > 0)) return null;
  return { indice, diferenca, aBaixar };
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
  /** Decisão 308: a PP é de verba (o `carregarPagoDasPPs` junta, de `pedidos_compra`). */
  eh_verba: boolean;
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
  /** Quanto a PP pesa no Realizado do item (regra B, com os juros desde 14/12/2026). */
  noRealizado: number;
  /** Decisão 308: a PP é de verba (o desconto é "verba paga a menos"). */
  ehVerba: boolean;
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
    noRealizado: r2(valor - desconto - arredondamento + juros),
    ehVerba: l.eh_verba,
  };
}

/** O mapa por PP, para as telas que mostram várias. */
export function pagoPorPP(linhas: PagoDaPPLinha[] | null | undefined): Map<string, PagoDaPP> {
  return new Map((linhas ?? []).map((l) => [l.pedido_compra_id, pagoDaPP(l)]));
}

const moeda = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/**
 * A marca curta embaixo do valor da PP (aba de PPs) e na sublinha da planilha.
 * A produção (comentário do Tiago, 05/12/2026) vê o pago, o desconto e, desde
 * 14/12/2026, os juros (que entram no Realizado): sem motivo, sem "falta
 * pagar", sem arredondamento.
 */
export function rotuloCurtoDoPago(x: PagoDaPP, producao: boolean): { texto: string; alerta: boolean } {
  if (!producao && x.falta > 0.004) return { texto: `falta ${moeda(x.falta)}`, alerta: true };
  // Decisão 308: a verba paga a menos mostra o pago, não um "desconto".
  if (x.ehVerba && x.desconto > 0.004) return { texto: `paga ${moeda(x.pago)}`, alerta: false };
  if (x.juros > 0.004 && x.desconto > 0.004) return { texto: `pago ${moeda(x.pago)}`, alerta: false };
  if (x.juros > 0.004) return { texto: `+ ${moeda(x.juros)} juros`, alerta: false };
  if (x.desconto > 0.004) return { texto: `− ${moeda(x.desconto)} desconto`, alerta: false };
  return { texto: `pago ${moeda(x.pago)}`, alerta: false };
}

/** O texto da sublinha da PP na Planilha Interna (o que mexeu no Realizado). */
export function textoDoAjusteDaPP(x: PagoDaPP, producao: boolean): string | null {
  if (!x.diferente) return null;
  const partes: string[] = [];
  if (x.desconto > 0.004) partes.push(x.ehVerba ? `verba paga ${moeda(x.principal)}` : `− ${moeda(x.desconto)} de desconto`);
  if (x.juros > 0.004) partes.push(`+ ${moeda(x.juros)} de juros e multa`);
  if (producao) return partes.length ? partes.join(" · ") : `pago ${moeda(x.pago)}`;
  if (Math.abs(x.arredondamento) > 0.004) partes.push(`${x.arredondamento > 0 ? "−" : "+"} ${moeda(Math.abs(x.arredondamento))} de arredondamento`);
  if (x.falta > 0.004) partes.push(`falta pagar ${moeda(x.falta)}`);
  return partes.join(" · ") || null;
}

/** A regra do Realizado, para o rodapé da baixa. */
export const TEXTO_DA_REGRA_DO_REALIZADO =
  "valor da PP menos o desconto do fornecedor, mais os juros e a multa";

/**
 * Decisão 308: a verba da prestação de contas — o valor da PP menos o desconto
 * ("verba paga a menos") e o arredondamento. Sem baixa diferente, é o valor da
 * PP. A mesma conta de `_verba_paga` no banco, que é quem decide o saldo.
 */
export function verbaPaga(valor: number, pago: PagoDaPP | null | undefined): number {
  if (!pago) return valor;
  return r2(valor - pago.desconto - pago.arredondamento);
}
