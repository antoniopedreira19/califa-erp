/**
 * O motor de correspondência da Conciliação automática (decisão 199),
 * portado do protótipo "Conciliação com o banco" (`prototipo/src/ofx.js`,
 * `casar`, na versão recomendada, que a Alternativa aprovada usa). A ordem e
 * os limites de cada passo valem como especificação (seção 4.5).
 *
 * A correspondência só vale NO MESMO DIA (decisão 254, que revê as janelas
 * da 199): a baixa, o título e a retenção de outro dia não são sugeridos,
 * ficam para a escolha da pessoa na linha ("Em outras datas"). Na fila única
 * de antes, o título de valor igual em qualquer data casava com a linha, e
 * as correspondências erradas vieram daí.
 *
 * Roda sobre as linhas do banco ainda sem solução, da tentativa mais certa
 * para a menos certa:
 *
 *   1.  a baixa feita à mão que bate (mesmo valor e sinal, no dia);
 *   1c. as baixas de uma remessa, no mesmo dia, que somam a linha (o banco
 *       que debita a remessa inteira numa linha);
 *   1b. a baixa feita à mão que diverge (até R$ 1 ou 1%, no dia);
 *   2.  saiu e voltou (a devolução e a saída de mesmo valor no mesmo dia);
 *   2b. a regra do histórico (antes dos títulos: uma tarifa de R$ 250 não
 *       é a PP de R$ 250 que vence na semana — Tiago, 28/10/2026);
 *   3.  o título do dia pelo valor exato, por pontos (forma, CNPJ);
 *   3a. linhas iguais em número igual ao de títulos empatados;
 *   3b. a retenção na fonte que explica o banco ter menos;
 *   4.  a remessa (lote) que soma centavo a centavo;
 *   4b. de 2 a 6 títulos da mesma contraparte, do dia, que somam a linha;
 *   5.  juros e multa no boleto e na guia;
 *   5b. o título a até R$ 2,00 da linha, pelo arredondamento (decisão 307):
 *       só quando nada acima achou;
 *   6.  o título de OUTRA data com o valor exato e o CNPJ do histórico da
 *       mesma empresa (decisão 326): só sugestão, a conferir;
 *   7.  sem correspondência.
 *
 * O CNPJ do histórico e o do título se comparam pela RAIZ (decisão 326): os
 * 8 primeiros caracteres, iguais na matriz e nas filiais. A TED da matriz
 * (0001) que paga a nota emitida para a filial (0002) é do mesmo cliente.
 *
 * Função pura: recebe o que o sistema tem e devolve, para cada linha, o
 * estado, a confiança e o motivo. Os nomes dos campos são os do protótipo,
 * para o teste rodar sobre os mesmos dados.
 *
 * Diferenças deliberadas do protótipo:
 * - a remessa (passo 4) só casa com uma linha de saída do banco — no
 *   protótipo ela não conferia o sinal;
 * - a remessa é conciliada linha a linha (Tiago, 21/10/2026, decisão 202): o
 *   Santander debita cada pagamento da remessa numa linha própria, e um
 *   pagamento que falha sai noutro dia. O protótipo supunha a folha numa
 *   linha só do banco. O título da remessa casa sozinho, pelo valor dele,
 *   e só fica guardado para o passo 4 quando alguma linha do banco tem o
 *   total exato da remessa; as baixas da remessa casam uma a uma, e o
 *   grupo delas (passo 1c) só quando uma linha tem a soma exata.
 */

import { normalizar } from "./ofx";
import { combinacoesQueSomam } from "./combinacoes";
import { reconhecerCustoFixo, type CustoFixoDoTitulo } from "./custo-fixo";
import { LIMITE_DO_ARREDONDAMENTO } from "@/lib/financeiro/diferenca-na-baixa";

export type LadoDoTitulo = "pagar" | "receber" | "imposto" | "transf";

/** Um movimento do banco, como o motor o recebe. */
export interface MovimentoDoMotor {
  /** O id da linha em `extrato_linhas` (o protótipo não tem). */
  id?: string;
  ordem: number;
  data: string;
  valor: number;
  historico: string;
  tipo?: string;
}

export interface CentroDoTitulo {
  tipo: string;
  sub: string;
}

/** Um título em aberto, como o motor o recebe. */
export interface TituloDoMotor {
  id: string;
  lado: LadoDoTitulo;
  origem: string;
  ref: string;
  contraparte: string;
  cnpj?: string | null;
  /** A data prevista (o protótipo chama de vencimento). */
  vencimento: string;
  /** O vencimento do documento, quando difere da data prevista. */
  vencOrig?: string | null;
  /** O valor bruto. */
  valor: number;
  /** O retido na aprovação (a PP com retenção já está pelo líquido). */
  retencao?: number;
  /** Decisão 311: título da folha cuja linha tem NF anexada — só com ela a
   *  diferença do banco pode ser retenção na fonte. Ausente = sem NF. */
  comNf?: boolean;
  /** O que sai ou entra da conta: o aberto, pelo líquido. */
  liquido: number;
  /** O já baixado. */
  baixado?: number;
  /** A forma prevista: pix, transferencia, boleto, guia… */
  forma?: string | null;
  /** O centro de custo, quando o título já tem (o "certo" pede centro). */
  centro?: CentroDoTitulo | null;
  /** A remessa em que o título está (o passo 4 o leva junto). */
  loteId?: string | null;
  /** O título que entra na conta sem ser de receber (o estorno de verba). */
  entra?: boolean;
  /** Decisão 308: a PP de verba (o desconto se chama "Verba paga a menos"). */
  ehVerba?: boolean;
  /** Título de recorrência: o passo 3 aceita a janela em volta do
   *  vencimento, a conta que varia e o texto do débito automático
   *  (decisão 272, `custo-fixo.ts`). */
  custoFixo?: CustoFixoDoTitulo | null;
}

/** Um lançamento da conta ainda não conciliado. */
export interface LancamentoDoMotor {
  id: string;
  data: string;
  /** Com sinal, já com os juros da baixa (decisão 196). */
  valor: number;
  juros?: number;
  descricao: string;
  tituloId?: string | null;
}

/** As baixas de uma remessa no mesmo dia, juntas (passo 1c): `membros` são
 *  os ids dos lançamentos que o grupo junta, como estão em `lancamentos`. */
export type RemessaBaixadaDoMotor = LancamentoDoMotor & { membros: string[] };

export interface LoteDoMotor {
  id: string;
  nome: string;
  descricao?: string;
  total: number;
  titulos: TituloDoMotor[];
}

export interface RegraDoMotor {
  id?: string;
  padrao: string;
  /** "04 · Tarifa bancária". */
  centro: string;
  criadaEm: string;
  usos: number;
  [extra: string]: unknown;
}

export type EstadoDaLinha =
  | "ja_lancado"
  | "divergencia"
  | "par"
  | "sugestao"
  | "diferenca"
  | "soma"
  | "combinacao"
  | "regra"
  | "historico"
  | "sem_par";

export type Confianca = "alta" | "media" | "baixa";

export interface ResultadoDoMotor<M extends MovimentoDoMotor = MovimentoDoMotor> {
  mov: M;
  estado: EstadoDaLinha;
  confianca?: Confianca;
  motivo?: string;
  candidatos: Array<{ t: TituloDoMotor; s: number }>;
  lancamento?: LancamentoDoMotor;
  /** Na divergência: o que a baixa tem a mais que o banco. */
  diferencaBaixa?: number;
  par?: ResultadoDoMotor<M>;
  titulo?: TituloDoMotor | null;
  pontos?: number;
  empate?: number;
  iguais?: number;
  retencaoSugerida?: Record<string, number>;
  /** As alíquotas da retenção sugerida (em %), para a baixa abrir com elas. */
  retencaoAliquotas?: Record<string, number>;
  /** Juros e multa: o banco pagou a mais. No arredondamento (passo 5b), a
   *  diferença com o sinal: positiva quando o banco movimentou mais. */
  diferenca?: number;
  /** Passo 5b (decisão 307): a diferença para o título é arredondamento. */
  arredondamento?: boolean;
  lote?: LoteDoMotor;
  titulos?: TituloDoMotor[];
  regra?: RegraDoMotor;
  /** A cauda do histórico que a linha paga ou recebe (decisão 211, A6). */
  historicos?: Array<{
    id: string;
    data: string;
    valor: number;
    job: string | null;
    descricao: string | null;
    /** Da planilha, para as colunas da fila (decisão 243). */
    fornecedor?: string | null;
    regional?: string | null;
    grupo?: string | null;
  }>;
}

export interface SistemaDoMotor {
  titulos: TituloDoMotor[];
  lancamentos: LancamentoDoMotor[];
  lotes: LoteDoMotor[];
  /** As baixas de cada remessa no mesmo dia, juntas (passo 1c). */
  remessasBaixadas?: RemessaBaixadaDoMotor[];
  regras: RegraDoMotor[];
  /** Só o protótipo usa: desloca os vencimentos do exemplo. */
  deslocamento?: number;
}

// ---------------------------------------------------------------------------
// Auxiliares
// ---------------------------------------------------------------------------

export function diasEntre(a: string, b: string): number {
  const [y1, m1, d1] = a.split("-").map(Number);
  const [y2, m2, d2] = b.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

const diasSomados = new Map<string, string>();
export function somaDias(iso: string, n: number): string {
  // Guardado por data e deslocamento (04/12/2026, a lentidão da Conciliação
  // automática): o motor chama isto a cada par linha × lançamento, ~160 ms
  // por render na California Santander. A conta é pura; a data inválida
  // continua estourando igual, porque só se guarda depois de calcular.
  const k = `${iso}|${n}`;
  const guardado = diasSomados.get(k);
  if (guardado !== undefined) return guardado;
  const [y, m, d] = iso.split("-").map(Number);
  const v = new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
  if (diasSomados.size >= 50_000) diasSomados.clear();
  diasSomados.set(k, v);
  return v;
}

const cents = (v: number) => Math.round(Math.abs(v) * 100);
const r2 = (n: number) => Math.round(n * 100) / 100;

// Um formatador só (10/12/2026): `toLocaleString` com opções monta um novo a
// cada número, e o motor escreve o valor no motivo de milhares de candidatos.
const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function fmt(n: number): string {
  return BRL.format(Math.abs(n));
}

export type FormaDoHistorico = "tarifa" | "concessionaria" | "boleto" | "devolucao" | "pix" | "ted" | "outro";

/** O que o histórico do banco diz sobre a forma do pagamento. */
export function formaDoHistorico(h: string): FormaDoHistorico {
  const n = normalizar(h);
  if (/^TAR /.test(n)) return "tarifa";
  if (n.includes("CONCESSIONARIA")) return "concessionaria";
  if (n.includes("PAGAMENTO DE TITULO")) return "boleto";
  // O Santander escreve "DEVOLUCAO DE PIX" e também "PIX DEVOLVIDO".
  if (n.includes("DEVOLUCAO") || n.includes("DEVOLVID")) return "devolucao";
  if (n.includes("PIX")) return "pix";
  if (n.includes("TED")) return "ted";
  return "outro";
}

/** A forma de pagamento do sistema que o histórico do banco diz (a baixa
 *  aberta pela linha, decisão 196). Concessionária entra como boleto. */
export function formaDaBaixaPeloHistorico(h: string): "pix" | "transferencia" | "boleto" | null {
  const f = formaDoHistorico(h);
  if (f === "pix") return "pix";
  if (f === "ted") return "transferencia";
  if (f === "boleto" || f === "concessionaria") return "boleto";
  return null;
}

export function cnpjDoHistorico(h: string): string | null {
  const m = (h || "").match(/\b(\d{14})\b/);
  if (m) return m[1];
  // O CNPJ alfanumérico (desde julho de 2026): letras nas 12 primeiras
  // posições. Só vale com o dígito verificador certo, para um código
  // qualquer do banco não passar por CNPJ (decisão 326).
  for (const x of (h || "").toUpperCase().match(/\b[0-9A-Z]{12}\d{2}\b/g) ?? []) {
    if (/[A-Z]/.test(x) && cnpjValido(x)) return x;
  }
  return null;
}

/** O documento só com letras e dígitos, em maiúsculas (o CNPJ alfanumérico tem letras). */
export function documentoLimpo(doc: string | null | undefined): string | null {
  const x = (doc ?? "").replace(/[^0-9A-Za-z]/g, "").toUpperCase();
  return x || null;
}

/**
 * O dígito verificador do CNPJ, numérico ou alfanumérico (a regra da Receita
 * para o alfanumérico: cada caractere vale o código ASCII menos 48, e os
 * pesos e o módulo 11 são os de sempre).
 */
export function cnpjValido(cnpj: string): boolean {
  if (!/^[0-9A-Z]{12}\d{2}$/.test(cnpj)) return false;
  const dv = (base: string) => {
    let soma = 0;
    let peso = 2;
    for (let i = base.length - 1; i >= 0; i--) {
      soma += (base.charCodeAt(i) - 48) * peso;
      peso = peso === 9 ? 2 : peso + 1;
    }
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  const d1 = dv(cnpj.slice(0, 12));
  const d2 = dv(cnpj.slice(0, 12) + d1);
  return cnpj.slice(12) === `${d1}${d2}`;
}

/** A raiz do CNPJ: os 8 primeiros caracteres, iguais na matriz e nas filiais. O CPF fica inteiro. */
export function raizDoDocumento(doc: string | null | undefined): string | null {
  if (!doc) return null;
  return doc.length === 14 ? doc.slice(0, 8) : doc;
}

/** O motivo, quando o CNPJ do histórico é o do título ou de outro estabelecimento da mesma empresa. */
function textoDoCnpj(doHistorico: string | null, doTitulo: string | null): string | null {
  if (!mesmaEmpresa(doHistorico, doTitulo)) return null;
  return doHistorico === doTitulo ? "CNPJ do histórico é o do cliente" : "CNPJ do histórico é de outro estabelecimento da mesma empresa";
}

/** O histórico e o título são da mesma empresa: o mesmo CNPJ ou outro estabelecimento dela (decisão 326). */
export function mesmaEmpresa(doHistorico: string | null | undefined, doTitulo: string | null | undefined): boolean {
  return !!doHistorico && !!doTitulo && raizDoDocumento(doHistorico) === raizDoDocumento(doTitulo);
}

// As retenções que mais aparecem, para reconhecer a diferença do banco.
export const RETENCOES_COMUNS: Array<{ nome: string; aliquotas: Record<string, number> }> = [
  { nome: "IRRF 1,5% e PIS/COFINS/CSLL 4,65% (6,15%)", aliquotas: { IRRF: 1.5, PIS: 0.65, COFINS: 3, CSLL: 1 } },
  { nome: "PIS/COFINS/CSLL 4,65%", aliquotas: { PIS: 0.65, COFINS: 3, CSLL: 1 } },
  { nome: "IRRF 1,5%", aliquotas: { IRRF: 1.5 } },
  { nome: "ISS 5%", aliquotas: { ISS: 5 } },
  { nome: "ISS 2%", aliquotas: { ISS: 2 } },
  { nome: "IRRF, PIS/COFINS/CSLL e ISS 5% (11,15%)", aliquotas: { IRRF: 1.5, PIS: 0.65, COFINS: 3, CSLL: 1, ISS: 5 } },
];

function liquidoCom(valor: number, aliquotas: Record<string, number>): number {
  return r2(valor - Object.values(aliquotas).reduce((s, a) => s + r2((valor * a) / 100), 0));
}

/** Os valores retidos, imposto a imposto; o centavo do arredondamento vai
 *  no maior, para o líquido bater com o banco. */
export function valoresRetidos(valor: number, aliquotas: Record<string, number>, liquidoDoBanco?: number): Record<string, number> {
  const v: Record<string, number> = Object.fromEntries(
    Object.entries(aliquotas).map(([k, a]) => [k, r2((valor * a) / 100)]),
  );
  if (liquidoDoBanco !== undefined) {
    const sobra = r2(valor - Object.values(v).reduce((s, x) => s + x, 0) - liquidoDoBanco);
    if (sobra !== 0) {
      const maior = Object.keys(v).sort((a, b) => v[b] - v[a])[0];
      v[maior] = r2(v[maior] + sobra);
    }
  }
  return v;
}

/** A retenção de alíquotas comuns que explica o banco ter menos que o
 *  título (a mesma do passo 3b), para a busca manual. Só para título que
 *  pode ter retenção e que não a tem combinada na aprovação. */
export function retencaoQueExplica(
  t: Pick<TituloDoMotor, "retencao" | "baixado" | "origem" | "valor" | "comNf">,
  valorDoBanco: number,
): { nome: string; retidos: Record<string, number> } | null {
  if ((t.retencao ?? 0) > 0 || (t.baixado ?? 0) > 0) return null;
  if (!["pp", "avulso", "recorrencia", "desembolso", "nf", "rec_avulso", "recebimento_avulso"].includes(t.origem) && !(t.origem === "folha" && t.comNf === true)) return null;
  const combo = RETENCOES_COMUNS.find((c) => Math.abs(liquidoCom(t.valor, c.aliquotas) - valorDoBanco) <= 0.01);
  return combo ? { nome: combo.nome, retidos: valoresRetidos(t.valor, combo.aliquotas, valorDoBanco) } : null;
}

// ---------------------------------------------------------------------------
// O motor
// ---------------------------------------------------------------------------

export function casar<M extends MovimentoDoMotor>(movimentos: M[], sistema: SistemaDoMotor): ResultadoDoMotor<M>[] {
  const { titulos, lancamentos, lotes, regras, remessasBaixadas = [], deslocamento = 0 } = sistema;
  const usados = new Set<string>();
  const lancUsados = new Set<string>();
  const res: ResultadoDoMotor<M>[] = movimentos.map((m) => ({ mov: m, estado: "sem_par", candidatos: [] }));

  // Pré-computações (04/12/2026, a lentidão da Conciliação automática): o
  // motor roda ~O(N×M) por passo, e cada par chamava `somaDias`, `cents`,
  // `normalizar`, `cnpjDoHistorico` de novo. Aqui, uma vez por item.
  type TituloPronto = {
    t: TituloDoMotor;
    vencISO: string;
    vencLegalISO: string;
    centsLiquido: number;
    centsValor: number;
    cnpjLimpo: string | null;
    entra: boolean;
  };
  const titulosProntos: TituloPronto[] = titulos.map((t) => ({
    t,
    vencISO: somaDias(t.vencimento, deslocamento),
    vencLegalISO: somaDias(t.vencOrig ?? t.vencimento, deslocamento),
    centsLiquido: cents(t.liquido),
    centsValor: cents(t.valor),
    cnpjLimpo: documentoLimpo(t.cnpj),
    entra: t.lado === "receber" || !!t.entra,
  }));
  const porT = new Map<TituloDoMotor, TituloPronto>(titulosProntos.map((tp) => [tp.t, tp]));

  type MovPronto = {
    centsValor: number;
    sinal: number;
    forma: FormaDoHistorico;
    historicoNormalizado: string;
    cnpjDoHistorico: string | null;
  };
  const movPronto = new Map<ResultadoDoMotor<M>, MovPronto>();
  for (const r of res) {
    movPronto.set(r, {
      centsValor: cents(r.mov.valor),
      sinal: Math.sign(r.mov.valor),
      forma: formaDoHistorico(r.mov.historico),
      historicoNormalizado: normalizar(r.mov.historico),
      cnpjDoHistorico: cnpjDoHistorico(r.mov.historico),
    });
  }

  type LancPronto = { l: LancamentoDoMotor; dataISO: string; centsValor: number; sinal: number };
  const lancsProntos: LancPronto[] = lancamentos.map((l) => ({
    l,
    dataISO: somaDias(l.data, deslocamento),
    centsValor: cents(l.valor),
    sinal: Math.sign(l.valor),
  }));
  // Índice por (data, sinal, cents) para o passo 1 (ja_lancado).
  const lancsPorChave = new Map<string, LancPronto[]>();
  // Índice por (data, sinal) para o passo 1b (divergência): range match, sem
  // dar pra usar `cents` na chave.
  const lancsPorDataSinal = new Map<string, LancPronto[]>();
  for (const lp of lancsProntos) {
    const k1 = `${lp.dataISO}|${lp.sinal}|${lp.centsValor}`;
    (lancsPorChave.get(k1) ?? lancsPorChave.set(k1, []).get(k1)!).push(lp);
    const k2 = `${lp.dataISO}|${lp.sinal}`;
    (lancsPorDataSinal.get(k2) ?? lancsPorDataSinal.set(k2, []).get(k2)!).push(lp);
  }

  // Índice de remessas já baixadas por (data, sinal, cents) para o passo 1c.
  // Saída sempre: as remessas baixadas vêm negativas.
  const remessasPorChave = new Map<string, Array<RemessaBaixadaDoMotor & { dataISO: string }>>();
  for (const g of remessasBaixadas) {
    const dataISO = somaDias(g.data, deslocamento);
    const k = `${dataISO}|${Math.sign(g.valor)}|${cents(g.valor)}`;
    const arr = remessasPorChave.get(k) ?? remessasPorChave.set(k, []).get(k)!;
    arr.push(Object.assign(g, { dataISO }));
  }

  // Índice de movimentos negativos por (data, cents) para o passo 2.
  const resNegPorChave = new Map<string, Array<ResultadoDoMotor<M>>>();
  for (const r of res) {
    if (r.mov.valor >= 0) continue;
    const aux = movPronto.get(r)!;
    const k = `${r.mov.data}|${aux.centsValor}`;
    (resNegPorChave.get(k) ?? resNegPorChave.set(k, []).get(k)!).push(r);
  }

  // Regras com o padrão já normalizado: evita normalizar por movimento × regra.
  const regrasProntas = regras.map((g) => ({ g, padraoNormalizado: normalizar(g.padrao) }));

  // 1. Já lançado: a baixa feita à mão que bate.
  res.forEach((r) => {
    const aux = movPronto.get(r)!;
    const k = `${r.mov.data}|${aux.sinal}|${aux.centsValor}`;
    const cands = lancsPorChave.get(k);
    if (!cands) return;
    const lp = cands.find((x) => !lancUsados.has(x.l.id));
    if (lp) {
      lancUsados.add(lp.l.id);
      r.estado = "ja_lancado";
      r.lancamento = lp.l;
      r.confianca = "alta";
      r.motivo = "Já está no extrato do sistema, lançado à mão. Conciliar só liga as duas linhas.";
    }
  });

  // 1c. A remessa já baixada que o banco debitou inteira: as baixas dela no
  //     mesmo dia somam a linha centavo a centavo, e nenhuma casou sozinha.
  res.forEach((r) => {
    if (r.estado !== "sem_par" || r.mov.valor >= 0) return;
    const aux = movPronto.get(r)!;
    const k = `${r.mov.data}|${aux.sinal}|${aux.centsValor}`;
    const cands = remessasPorChave.get(k);
    if (!cands) return;
    const g = cands.find((x) => x.membros.every((id) => !lancUsados.has(id)));
    if (g) {
      g.membros.forEach((id) => lancUsados.add(id));
      r.estado = "ja_lancado";
      r.lancamento = g;
      r.confianca = "alta";
      r.motivo = g.id.startsWith("ag:")
        ? `${g.descricao}: as ${g.membros.length} baixas do dia somam a linha centavo a centavo. O banco pagou tudo num lançamento só.`
        : `As ${g.membros.length} baixas da remessa somam a linha centavo a centavo. Conciliar só liga as linhas.`;
    }
  });

  // 1b. Já lançado com outro valor: a baixa não bate com o banco (juros a
  //     mais, dígito trocado). Até R$ 1 ou 1%, na mesma direção, até 3 dias.
  res.forEach((r) => {
    if (r.estado !== "sem_par") return;
    const aux = movPronto.get(r)!;
    const cands = lancsPorDataSinal.get(`${r.mov.data}|${aux.sinal}`);
    if (!cands) return;
    const absMov = Math.abs(r.mov.valor);
    const tolerancia = Math.max(1, absMov * 0.01);
    const lp = cands.find(
      (x) =>
        !lancUsados.has(x.l.id) &&
        x.centsValor !== aux.centsValor &&
        Math.abs(Math.abs(x.l.valor) - absMov) <= tolerancia,
    );
    if (lp) {
      const l = lp.l;
      lancUsados.add(l.id);
      r.estado = "divergencia";
      r.lancamento = l;
      r.confianca = "media";
      r.diferencaBaixa = r2(Math.abs(l.valor) - Math.abs(r.mov.valor));
      r.motivo = `A baixa registrou ${fmt(Math.abs(l.valor))}${l.juros ? `, com ${fmt(l.juros)} de juros` : ""}; o banco ${r.mov.valor < 0 ? "debitou" : "creditou"} ${fmt(Math.abs(r.mov.valor))}.`;
    }
  });

  // 2. Saiu e voltou: a devolução e a saída de mesmo valor no mesmo dia.
  res.forEach((r) => {
    if (r.estado !== "sem_par") return;
    const aux = movPronto.get(r)!;
    if (aux.forma !== "devolucao") return;
    const cands = resNegPorChave.get(`${r.mov.data}|${aux.centsValor}`);
    if (!cands) return;
    const outro = cands.find((o) => o !== r && o.estado === "sem_par");
    if (outro) {
      const t = titulosProntos.find((tp) => !usados.has(tp.t.id) && tp.t.lado === "pagar" && tp.centsLiquido === aux.centsValor)?.t;
      r.estado = outro.estado = "par";
      r.par = outro;
      outro.par = r;
      r.titulo = outro.titulo = t || null;
      r.confianca = outro.confianca = "alta";
      r.motivo = outro.motivo = t
        ? `O PIX de ${t.contraparte} saiu e voltou no mesmo dia. As duas linhas entram no extrato e o título continua a pagar.`
        : "Saiu e voltou no mesmo dia. As duas linhas entram no extrato, e nenhum título é baixado.";
    }
  });

  // 2b. Regras do histórico, antes dos títulos (Tiago, 28/10/2026): a linha
  //     cujo histórico casa com uma regra (tarifa, IOF, aplicação) não é
  //     pagamento de título, mesmo quando algum título tem o mesmo valor.
  res.forEach((r) => {
    if (r.estado !== "sem_par") return;
    const aux = movPronto.get(r)!;
    const rp = regrasProntas.find((x) => aux.historicoNormalizado.startsWith(x.padraoNormalizado));
    if (rp) {
      r.estado = "regra";
      r.regra = rp.g;
      r.confianca = "alta";
      r.motivo = `Regra "${rp.g.padrao}…" → ${rp.g.centro}. Criada em ${rp.g.criadaEm}, usada ${rp.g.usos} ${rp.g.usos === 1 ? "vez" : "vezes"}.`;
    }
  });

  // O título da remessa fica guardado para o passo 4 só quando alguma linha
  // de saída ainda sem par tem o total exato da remessa; senão, ele casa
  // pelo valor dele, linha a linha (decisão 202).
  const lotesNaLinha = new Set(
    lotes
      .filter((l) => res.some((r) => r.estado === "sem_par" && r.mov.valor < 0 && cents(l.total) === cents(r.mov.valor)))
      .map((l) => l.id),
  );
  const guardado = (t: TituloDoMotor) => !!t.loteId && lotesNaLinha.has(t.loteId);

  // 3. O título pelo valor exato.
  const pontuar = (m: MovimentoDoMotor, tp: TituloPronto, aux: MovPronto) => {
    let s = 60;
    const d = Math.abs(diasEntre(tp.vencISO, m.data));
    s += d === 0 ? 20 : d <= 3 ? 15 : d <= 7 ? 5 : d > 20 ? -25 : 0;
    if (tp.t.forma && (tp.t.forma === aux.forma || (aux.forma === "boleto" && tp.t.forma === "guia"))) s += 10;
    if (mesmaEmpresa(aux.cnpjDoHistorico, tp.cnpjLimpo)) s += 30;
    return s;
  };

  const pendentes = res.filter((r) => r.estado === "sem_par");
  const pares: Array<{ r: ResultadoDoMotor<M>; t: TituloDoMotor; s: number }> = [];
  // O loop interno mantém a ordem global dos títulos (o sort depois é
  // estável): o resultado em empates é bit-idêntico ao do protótipo. Só o
  // conteúdo da iteração é mais barato — `vencISO`, `centsLiquido`, `cnpjLimpo`
  // e as auxiliares do movimento estão prontos.
  pendentes.forEach((r) => {
    const aux = movPronto.get(r)!;
    titulosProntos.forEach((tp) => {
      const t = tp.t;
      if (guardado(t)) return;
      // compativel(m, t)
      if (r.mov.valor < 0 ? tp.entra : !tp.entra) return;
      if (tp.centsLiquido === aux.centsValor && tp.vencISO === r.mov.data) {
        pares.push({ r, t, s: pontuar(r.mov, tp, aux) });
        return;
      }
      // O custo fixo (decisão 272): a janela em volta do vencimento, a conta
      // que varia e o débito automático.
      const fixo = t.custoFixo ? reconhecerCustoFixo(t.custoFixo, r.mov, tp.vencISO, Math.abs(t.liquido)) : null;
      if (fixo) pares.push({ r, t, s: pontuar(r.mov, tp, aux) + fixo.bonus });
    });
  });
  pares.sort((a, b) => b.s - a.s);
  pares.forEach(({ r, t, s }) => {
    r.candidatos.push({ t, s });
    if (r.estado !== "sem_par" || usados.has(t.id)) return;
    usados.add(t.id);
    r.estado = "sugestao";
    r.titulo = t;
    r.pontos = s;
  });
  res.forEach((r) => {
    if (r.estado !== "sugestao" || !r.titulo) return;
    const titulo = r.titulo;
    const tp = porT.get(titulo)!;
    const aux = movPronto.get(r)!;
    const pontos = r.pontos ?? 0;
    // Vários títulos do mesmo valor: a escolha é pela data, e pede conferência.
    const mesmos = r.candidatos.filter((c) => c.t.id !== titulo.id && c.s >= pontos - 5).length;
    r.empate = mesmos;
    // O custo fixo fora do dia exato: a frase diz por que ele foi sugerido.
    const fixo =
      titulo.custoFixo && !(tp.centsLiquido === aux.centsValor && tp.vencISO === r.mov.data)
        ? reconhecerCustoFixo(titulo.custoFixo, r.mov, tp.vencISO, Math.abs(titulo.liquido))
        : null;
    if (fixo) {
      r.confianca = fixo.valorIgual && !mesmos ? "alta" : "media";
      r.motivo = fixo.motivo + (mesmos ? ` · há ${mesmos + 1} títulos possíveis — confira` : "");
      return;
    }
    r.confianca = pontos >= 90 && !mesmos ? "alta" : pontos >= 75 ? "media" : "baixa";
    const d = Math.abs(diasEntre(tp.vencISO, r.mov.data));
    r.motivo = [
      "valor exato",
      titulo.retencao ? "pelo líquido, depois da retenção" : null,
      textoDoCnpj(aux.cnpjDoHistorico, tp.cnpjLimpo),
      d === 0 ? "mesma data" : d === 1 ? "1 dia de diferença" : `${d} dias de diferença`,
      mesmos ? `há ${mesmos + 1} títulos de ${fmt(r.mov.valor)} — confira o fornecedor` : null,
    ]
      .filter(Boolean)
      .join(" · ");
  });

  // 3a. Linhas iguais (mesmo dia, mesmo valor) e o mesmo número de títulos
  //     empatados: cada linha paga um, e qual fica com qual não muda o
  //     Extrato. Com mais títulos que linhas, o empate continua.
  const iguais = new Map<string, ResultadoDoMotor<M>[]>();
  res.forEach((r) => {
    if (r.estado !== "sugestao" || !r.empate) return;
    const k = `${r.mov.data}|${movPronto.get(r)!.centsValor}`;
    iguais.set(k, [...(iguais.get(k) ?? []), r]);
  });
  iguais.forEach((linhas) => {
    const empatados = new Set<string>();
    linhas.forEach((r) => {
      if (r.titulo) empatados.add(r.titulo.id);
      r.candidatos.forEach((c) => c.s >= (r.pontos ?? 0) - 5 && empatados.add(c.t.id));
    });
    if (empatados.size !== linhas.length) return;
    linhas.forEach((r) => {
      r.empate = 0;
      r.confianca = "alta";
      r.iguais = linhas.length;
      r.motivo = `valor exato · ${linhas.length} linhas iguais e ${linhas.length} títulos de ${fmt(Math.abs(r.mov.valor))}: cada linha paga um`;
    });
  });

  // Índice de títulos por (vencISO, entra): os passos 3b, 4b e 5 só olham
  // títulos vencendo exatamente no dia da linha do banco, e no lado certo do
  // sinal. Pré-indexar derruba a varredura total.
  const titulosPorVencEntra = new Map<string, TituloPronto[]>();
  for (const tp of titulosProntos) {
    const k = `${tp.vencISO}|${tp.entra ? 1 : 0}`;
    (titulosPorVencEntra.get(k) ?? titulosPorVencEntra.set(k, []).get(k)!).push(tp);
  }

  // 3b. Retenção na fonte: o banco tem menos que a nota, e a diferença bate
  //     com as retenções de sempre. Só para título sem retenção combinada na
  //     aprovação. Não concilia sozinho: a baixa abre com a retenção.
  res.forEach((r) => {
    if (r.estado !== "sem_par") return;
    const aux = movPronto.get(r)!;
    const entra = r.mov.valor >= 0;
    const cands = titulosPorVencEntra.get(`${r.mov.data}|${entra ? 1 : 0}`);
    if (!cands) return;
    const abs = Math.abs(r.mov.valor);
    for (const tp of cands) {
      const t = tp.t;
      if (usados.has(t.id) || guardado(t) || (t.retencao ?? 0) > 0) continue;
      const combo = RETENCOES_COMUNS.find((c) => Math.abs(liquidoCom(t.valor, c.aliquotas) - abs) <= 0.01);
      if (!combo) continue;
      usados.add(t.id);
      r.estado = "diferenca";
      r.titulo = t;
      r.confianca = "media";
      r.retencaoSugerida = valoresRetidos(t.valor, combo.aliquotas, abs);
      r.retencaoAliquotas = combo.aliquotas;
      r.motivo = `O banco tem ${fmt(t.valor - abs)} a menos que o título: bate com ${combo.nome} retidos na fonte.`;
      break;
    }
  });

  // 4. Lote: uma linha de saída do banco = a remessa (a folha).
  const lotesPorCents = new Map<number, LoteDoMotor[]>();
  for (const l of lotes) {
    const c = cents(l.total);
    (lotesPorCents.get(c) ?? lotesPorCents.set(c, []).get(c)!).push(l);
  }
  res.forEach((r) => {
    if (r.estado !== "sem_par" || r.mov.valor >= 0) return;
    const cands = lotesPorCents.get(movPronto.get(r)!.centsValor);
    if (!cands) return;
    const lote = cands.find((l) => l.titulos.every((t) => !usados.has(t.id)));
    if (lote) {
      r.estado = "soma";
      r.lote = lote;
      r.confianca = "alta";
      r.motivo = `A soma dos ${lote.titulos.length} títulos da ${lote.nome} bate centavo a centavo.`;
      lote.titulos.forEach((t) => usados.add(t.id));
    }
  });

  // 4b. Vários títulos da mesma contraparte numa linha só (2 a 4, vencendo
  //     no dia, soma exata, de 2 a 6 títulos). Uma combinação só: alta; mais de
  //     uma: média.
  res.forEach((r) => {
    if (r.estado !== "sem_par") return;
    const aux = movPronto.get(r)!;
    const alvo = aux.centsValor;
    const cnpj = aux.cnpjDoHistorico;
    const entra = r.mov.valor >= 0;
    const cands = titulosPorVencEntra.get(`${r.mov.data}|${entra ? 1 : 0}`);
    if (!cands) return;
    const porContraparte = new Map<string, TituloDoMotor[]>();
    for (const tp of cands) {
      const t = tp.t;
      if (usados.has(t.id) || guardado(t) || tp.centsLiquido >= alvo) continue;
      if (cnpj && tp.cnpjLimpo && !mesmaEmpresa(cnpj, tp.cnpjLimpo)) continue;
      porContraparte.set(t.contraparte, [...(porContraparte.get(t.contraparte) ?? []), t]);
    }
    // 10/12/2026 (caso 13 de docs/PERFORMANCE.md): quantas combinações há e a
    // primeira delas, sem testar todas uma a uma (`combinacoes.ts`). Com 82
    // títulos da mesma contraparte no dia (Santander GoCrazy), a busca de
    // antes levava 79 s com o navegador travado. A resposta é a mesma.
    let quantas = 0;
    let primeira: TituloDoMotor[] | null = null;
    porContraparte.forEach((ts) => {
      const achado = combinacoesQueSomam(ts.map((t) => porT.get(t)!.centsLiquido), alvo);
      quantas += achado.quantas;
      if (!primeira && achado.primeira) primeira = achado.primeira.map((i) => ts[i]);
    });
    if (!primeira) return;
    const ts: TituloDoMotor[] = primeira;
    ts.forEach((t) => usados.add(t.id));
    r.estado = "combinacao";
    r.titulos = ts;
    r.confianca = quantas === 1 ? "alta" : "media";
    r.motivo = `A soma de ${ts.length} títulos de ${ts[0].contraparte} bate centavo a centavo${quantas > 1 ? ` · há ${quantas} combinações possíveis` : ""}.`;
  });

  // 5. Juros e multa: no boleto pago depois (até 3%, até 10 dias) e na guia
  //    de imposto paga em atraso (até 25%, até 60 dias do vencimento da
  //    guia). Só quando o banco diz que foi boleto ou guia.
  res.forEach((r) => {
    const aux = movPronto.get(r)!;
    if (r.estado !== "sem_par" || r.mov.valor > 0 || aux.forma !== "boleto") return;
    // Saída: entra === false.
    const cands = titulosPorVencEntra.get(`${r.mov.data}|0`);
    if (!cands) return;
    const cabe = (tp: TituloPronto) => {
      const t = tp.t;
      if (t.lado !== "imposto" && (t.forma !== "boleto" || t.origem === "fatura")) return false;
      const dif = aux.centsValor - tp.centsLiquido;
      if (dif <= 0) return false;
      if (t.lado === "imposto" && r.mov.data > tp.vencLegalISO) {
        return dif <= tp.centsLiquido * 0.25 && diasEntre(tp.vencLegalISO, r.mov.data) <= 60;
      }
      return dif <= tp.centsLiquido * 0.03 && Math.abs(diasEntre(tp.vencISO, r.mov.data)) <= 10;
    };
    const tp = cands.find((x) => !usados.has(x.t.id) && !guardado(x.t) && cabe(x));
    if (tp) {
      const t = tp.t;
      usados.add(t.id);
      r.estado = "diferenca";
      r.titulo = t;
      r.diferenca = r2(Math.abs(r.mov.valor) - t.liquido);
      r.confianca = "media";
      const atraso = diasEntre(tp.vencLegalISO, r.mov.data);
      r.motivo =
        t.lado === "imposto"
          ? `Guia paga ${atraso} ${atraso === 1 ? "dia" : "dias"} depois do vencimento: os ${fmt(r.diferenca)} a mais entram como multa e juros (11 · Despesa com Juros).`
          : `O banco pagou ${fmt(r.diferenca)} a mais que o título: entra como juros e multa, no centro de custo do título.`;
    }
  });

  // 5b. Arredondamento (decisão 307, 14/12/2026): a linha que nada acima
  //     casou procura, no mesmo dia e no mesmo sentido, o título a até
  //     R$ 2,00 dela — PP, avulso ou recorrência na saída; NF ou recebimento
  //     avulso na entrada. O de valor mais perto; confiança média (a linha
  //     chega preenchida, mas a pessoa confere antes de conciliar).
  const limiteCents = Math.round(LIMITE_DO_ARREDONDAMENTO * 100);
  res.forEach((r) => {
    if (r.estado !== "sem_par") return;
    const aux = movPronto.get(r)!;
    const entra = r.mov.valor >= 0;
    const cands = titulosPorVencEntra.get(`${r.mov.data}|${entra ? 1 : 0}`);
    if (!cands) return;
    const cnpj = aux.cnpjDoHistorico;
    const aceita = entra ? ["nf", "recebimento_avulso", "rec_avulso"] : ["pp", "avulso", "recorrencia"];
    const perto = cands
      .filter(
        (tp) =>
          !usados.has(tp.t.id) &&
          !guardado(tp.t) &&
          aceita.includes(tp.t.origem) &&
          !(cnpj && tp.cnpjLimpo && !mesmaEmpresa(cnpj, tp.cnpjLimpo)) &&
          tp.centsLiquido !== aux.centsValor &&
          Math.abs(tp.centsLiquido - aux.centsValor) <= limiteCents,
      )
      .sort((a, b) => Math.abs(a.centsLiquido - aux.centsValor) - Math.abs(b.centsLiquido - aux.centsValor));
    if (!perto.length) return;
    const t = perto[0].t;
    usados.add(t.id);
    r.estado = "diferenca";
    r.titulo = t;
    r.arredondamento = true;
    r.diferenca = r2(Math.abs(r.mov.valor) - t.liquido);
    r.confianca = "media";
    r.motivo = `O título de ${fmt(t.liquido)} de ${t.contraparte} fica a ${fmt(Math.abs(r.diferenca))} do banco: arredondamento, até ${fmt(LIMITE_DO_ARREDONDAMENTO)}.${perto.length > 1 ? ` Há ${perto.length} títulos perto deste valor no dia: confira.` : ""}`;
  });

  // 6. Outra data, pelo CNPJ (decisão 326, 17/12/2026; o caso da NF 6446): a
  //    linha que nada acima casou procura, em QUALQUER data, o título em
  //    aberto com o valor exato e o CNPJ do histórico da mesma empresa
  //    (pela raiz). Fora do dia a data não confirma nada, então fica sempre
  //    como sugestão a conferir (confiança média, nunca entre as prontas): a
  //    regra do mesmo dia da decisão 254 continua para todo o resto. Sem
  //    CNPJ no histórico, nada muda. Entre vários, o de data mais perto.
  res.forEach((r) => {
    if (r.estado !== "sem_par") return;
    const aux = movPronto.get(r)!;
    const cnpj = aux.cnpjDoHistorico;
    if (!cnpj) return;
    const entra = r.mov.valor >= 0;
    const distancia = (tp: TituloPronto) => Math.abs(diasEntre(tp.vencISO, r.mov.data));
    const cands = titulosProntos
      .filter(
        (tp) =>
          tp.entra === entra &&
          tp.centsLiquido === aux.centsValor &&
          !usados.has(tp.t.id) &&
          !guardado(tp.t) &&
          mesmaEmpresa(cnpj, tp.cnpjLimpo),
      )
      .sort((a, b) => distancia(a) - distancia(b));
    if (!cands.length) return;
    const tp = cands[0];
    const t = tp.t;
    usados.add(t.id);
    for (const c of cands) r.candidatos.push({ t: c.t, s: pontuar(r.mov, c, aux) });
    r.estado = "sugestao";
    r.titulo = t;
    r.pontos = pontuar(r.mov, tp, aux);
    r.empate = cands.length - 1;
    r.confianca = "media";
    const d = diasEntre(r.mov.data, tp.vencISO);
    const n = Math.abs(d);
    r.motivo = [
      "valor exato",
      textoDoCnpj(cnpj, tp.cnpjLimpo),
      n === 0 ? "mesma data" : `previsão ${n} ${n === 1 ? "dia" : "dias"} ${d > 0 ? "depois" : "antes"} do banco — confira`,
      cands.length > 1 ? `há ${cands.length} títulos de ${fmt(r.mov.valor)} dessa empresa — confira` : null,
    ]
      .filter(Boolean)
      .join(" · ");
  });

  // 7. O que sobrou.
  res.forEach((r) => {
    if (r.estado !== "sem_par") return;
    r.motivo = r.candidatos.length
      ? `Os títulos de ${fmt(r.mov.valor)} do dia já foram para outras linhas do extrato.`
      : "Nenhum título ou lançamento do sistema tem esse valor neste dia.";
  });
  return res;
}

// ---------------------------------------------------------------------------
// Depois do motor
// ---------------------------------------------------------------------------

/** O que conta como certo: confiança alta com centro de custo definido. */
export function ehCerto(r: Pick<ResultadoDoMotor, "estado" | "confianca" | "titulo" | "titulos">): boolean {
  if (r.confianca !== "alta") return false;
  if (r.estado === "sugestao") return !!r.titulo?.centro;
  if (r.estado === "combinacao") return (r.titulos ?? []).every((t) => !!t.centro);
  return false;
}

export interface GrupoDeIguais<M extends MovimentoDoMotor = MovimentoDoMotor> {
  chave: string;
  linhas: ResultadoDoMotor<M>[];
  /** Os títulos do grupo: os escolhidos primeiro, depois os outros do mesmo valor. */
  titulos: TituloDoMotor[];
  /** O título escolhido para cada linha, na ordem das linhas. */
  marcados: string[];
}

/**
 * As linhas iguais do banco (mesmo dia, mesmo valor) com mais títulos que
 * linhas: o banco não diz quem recebeu cada PIX, e qual fica com qual não
 * muda o Extrato. Vêm marcados os títulos que o motor escolheu, um por
 * linha; os outros com o mesmo valor ficam para trocar (`banco.jsx`,
 * `gruposDeIguais`).
 */
export function gruposDeIguais<M extends MovimentoDoMotor>(pend: ResultadoDoMotor<M>[]): GrupoDeIguais<M>[] {
  const por = new Map<string, ResultadoDoMotor<M>[]>();
  pend.forEach((r) => {
    if (r.estado !== "sugestao" || !r.empate) return;
    const k = `${r.mov.data}|${Math.round(r.mov.valor * 100)}`;
    por.set(k, [...(por.get(k) ?? []), r]);
  });
  const atribuidos = new Set(pend.map((r) => r.titulo?.id).filter((x): x is string => !!x));
  return [...por.entries()].map(([chave, linhas]) => {
    const marcados = linhas.map((r) => r.titulo as TituloDoMotor);
    const vistos = new Set(marcados.map((t) => t.id));
    const outros: TituloDoMotor[] = [];
    linhas.forEach((r) =>
      r.candidatos.forEach(({ t }) => {
        if (vistos.has(t.id) || atribuidos.has(t.id)) return;
        vistos.add(t.id);
        outros.push(t);
      }),
    );
    const porData = (a: TituloDoMotor, b: TituloDoMotor) => a.vencimento.localeCompare(b.vencimento) || a.ref.localeCompare(b.ref);
    return {
      chave,
      linhas,
      titulos: [...[...marcados].sort(porData), ...outros.sort(porData)],
      marcados: marcados.map((t) => t.id),
    };
  });
}

/**
 * O que a correção da baixa feita à mão muda (seção 4.6, item 1): ela passa
 * a ter o valor e a data do banco. A diferença para o título vira juros e
 * multa só onde eles existem (boleto e guia); no resto, muda o valor pago.
 */
/**
 * A correção da baixa pelo valor do banco só cabe quando o banco pagou o
 * mesmo ou menos (a parte que falta volta a aberto), ou quando é boleto de PP
 * ou de avulsa (a diferença a mais vira juros). O banco que debitou A MAIS
 * fora do boleto não corrige a baixa: provavelmente é outro pagamento.
 * É a mesma regra que o pop-up "Corrigir a baixa" aplica.
 */
export function correcaoDaBaixaCabe(
  lanc: { valor: number; juros?: number | null; forma?: string | null; origem?: string | null },
  mov: { valor: number },
): boolean {
  const boleto = lanc.forma === "boleto" && (lanc.origem === "pp_baixa" || lanc.origem === "avulsa_baixa");
  const principal = r2(Math.abs(lanc.valor) - (lanc.juros ?? 0));
  return boleto || Math.abs(mov.valor) <= principal + 0.004;
}

export function correcaoDaBaixa(
  lanc: Pick<LancamentoDoMotor, "valor" | "juros" | "data">,
  mov: Pick<MovimentoDoMotor, "valor" | "data">,
  t: Pick<TituloDoMotor, "liquido" | "forma" | "origem"> | null,
): {
  antes: { data: string; principal: number; juros: number; total: number };
  depois: { data: string; principal: number; juros: number; total: number };
} {
  const total = Math.abs(lanc.valor);
  const jurosAntes = lanc.juros ?? 0;
  const banco = Math.abs(mov.valor);
  const principal = t ? t.liquido : r2(total - jurosAntes);
  const cabeJuros = !!t && (t.forma === "boleto" || t.forma === "guia" || t.origem === "imposto");
  const juros = cabeJuros ? Math.max(0, r2(banco - principal)) : 0;
  return {
    antes: { data: lanc.data, principal: r2(total - jurosAntes), juros: jurosAntes, total },
    depois: { data: mov.data, principal: r2(banco - juros), juros, total: banco },
  };
}
