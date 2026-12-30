/**
 * A planilha de movimentações (decisão 374): as colunas do modelo, a leitura
 * de cada linha e o que ainda falta nela. Puro, para ter teste sem banco.
 */

/** Abaixo do teto da função do banco (500): 500 linhas levaram 7,9 s no
 *  Sandbox, e o banco corta a chamada em 8 s. */
export const TETO_DA_PLANILHA = 300;

export const TD = "TD (todas)";
export const ABA_DOS_LANCAMENTOS = "Lançamentos";

export const FORMAS = {
  PIX: "pix",
  Transferência: "transferencia",
  Boleto: "boleto",
  "Débito automático": "debito_automatico",
} as const;
export type NomeDaForma = keyof typeof FORMAS;
export const NOMES_DAS_FORMAS = Object.keys(FORMAS) as NomeDaForma[];

export interface CentroDaPlanilha {
  /** "Custo Fixo › Tarifa bancária": o que aparece na lista e na planilha. */
  rotulo: string;
  tipoId: string;
  subtipoId: string;
  natureza: "entrada" | "saida" | "ambos";
}
export interface EmpresaDaPlanilha {
  id: string;
  nome: string;
  regionais: Array<{ id: string; nome: string }>;
  /** Tem a tabela de rateio completa: pode escolher TD. */
  comTd: boolean;
}
export interface ContaDaPlanilha {
  id: string;
  nome: string;
  /** Transferência só entre contas do mesmo CNPJ; entre CNPJs é mútuo. */
  mesmoCnpj: boolean;
}
export interface ListasDaPlanilha {
  centros: CentroDaPlanilha[];
  empresas: EmpresaDaPlanilha[];
  /** As outras contas, sem a que está aberta. */
  contas: ContaDaPlanilha[];
}

export const COLUNAS = [
  { nome: "Data", obrigatoria: "Sim", como: "O dia em que o dinheiro entrou ou saiu no banco.", exemplo: "10/12/2026", largura: 13 },
  { nome: "Descrição", obrigatoria: "Sim", como: "O que foi. Pode copiar o histórico do extrato.", exemplo: "Tarifa pacote de serviços", largura: 46 },
  { nome: "Valor", obrigatoria: "Sim", como: "Saída com sinal de menos. Entrada sem sinal.", exemplo: "-119,95", largura: 15 },
  { nome: "Centro de custo", obrigatoria: "Sim*", como: "Escolha na lista.", exemplo: "Custo Fixo › Tarifa bancária", largura: 46 },
  { nome: "Empresa", obrigatoria: "Sim*", como: "Escolha na lista.", exemplo: "CCH", largura: 20 },
  { nome: "Regional", obrigatoria: "Sim*", como: "Escolha na lista. TD divide entre todas as regionais da empresa.", exemplo: TD, largura: 15 },
  { nome: "Transferência com", obrigatoria: "Só em transferência", como: "A outra conta, do mesmo CNPJ. Com ela, deixe centro, empresa e regional em branco.", exemplo: "Nome da outra conta", largura: 30 },
  { nome: "Forma de pagamento", obrigatoria: "Não", como: "Só nas saídas. Em branco, entra como Transferência.", exemplo: "Débito automático", largura: 21 },
  { nome: "Fornecedor ou cliente", obrigatoria: "Não", como: "Nome ou CNPJ, como está no cadastro.", exemplo: "Nome no cadastro", largura: 36 },
] as const;

export interface LinhaDaPlanilha {
  /** A linha no Excel. */
  n: number;
  data: string;
  descricao: string;
  /** Com sinal: a saída é negativa. */
  valor: number;
  centro: string;
  empresa: string;
  regional: string;
  /** O nome da outra conta, só na transferência. */
  conta: string;
  forma: NomeDaForma | "";
  parte: string;
  /** O que só se corrige na planilha (data ou valor que não se leem). */
  erros: string[];
}

/** O que o sistema já tem para a linha. */
export type Achado =
  | { tipo: "lancado"; descricao: string; data: string }
  | {
      tipo: "titulo";
      chave: string;
      descricao: string;
      data: string;
      /** O centro do título; vazio, a pessoa escolhe na linha. */
      centro: string;
      /** Por que a baixa deste não é daqui. */
      bloqueio: string | null;
    };

/** Sem acento, sem espaço sobrando e em minúsculas. */
export const semAcento = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
const daLista = (v: string, lista: readonly string[]) => (v.trim() ? lista.find((x) => semAcento(x) === semAcento(v)) ?? "" : "");

/** O texto de uma célula do ExcelJS (texto puro, formatado, link ou fórmula). */
function texto(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v !== "object" || v instanceof Date) return String(v);
  const o = v as { richText?: Array<{ text: string }>; result?: unknown; text?: unknown };
  if (o.richText) return o.richText.map((t) => t.text).join("");
  if (o.result !== undefined) return texto(o.result);
  return texto(o.text);
}

function eData(v: unknown): v is Date {
  return typeof v === "object" && v !== null && typeof (v as Date).toISOString === "function";
}

function lerData(v: unknown): string {
  const cru = typeof v === "object" && v !== null && "result" in v ? (v as { result: unknown }).result : v;
  if (eData(cru)) return isNaN(cru.getTime()) ? "" : cru.toISOString().slice(0, 10);
  const t = texto(cru).trim();
  const br = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  const iso = br
    ? `${br[3].length === 2 ? `20${br[3]}` : br[3]}-${br[2].padStart(2, "0")}-${br[1].padStart(2, "0")}`
    : (t.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? "");
  if (!iso) return "";
  const d = new Date(`${iso}T00:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : "";
}

function lerValor(v: unknown): number {
  const cru = typeof v === "object" && v !== null && "result" in v ? (v as { result: unknown }).result : v;
  if (typeof cru === "number") return Number.isFinite(cru) ? Math.round(cru * 100) / 100 : 0;
  let t = texto(cru).replace(/R\$|\s/g, "").replace(/[−–]/g, "-");
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  // "1.234" sem vírgula é milhar ou decimal? Não adivinha: a linha volta com erro.
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) return 0;
  return /^-?\d+(\.\d+)?$/.test(t) ? Math.round(Number(t) * 100) / 100 : 0;
}

export const dataBr = (iso: string) => iso.split("-").reverse().join("/");

/** As opções de regional da empresa (o TD só com a tabela de rateio). */
export function regionaisDa(empresa: string, l: ListasDaPlanilha): string[] {
  const e = l.empresas.find((x) => x.nome === empresa);
  return e ? [...(e.comTd ? [TD] : []), ...e.regionais.map((r) => r.nome)] : [];
}

/** A saída não usa centro de receita. A entrada usa qualquer um: a devolução
 *  de um fornecedor volta no centro do custo (regra do recebimento avulso). */
export function servePara(centro: CentroDaPlanilha, valor: number): boolean {
  return valor > 0 || centro.natureza !== "entrada";
}

/** Lê a matriz da aba (`celulas[0]` é a linha 1 do Excel). */
export function lerPlanilha(
  celulas: unknown[][],
  listas: ListasDaPlanilha,
  limites: { hoje: string; desde: string; motivoDoDesde: string },
): { ok: true; linhas: LinhaDaPlanilha[] } | { ok: false; erro: string } {
  const topo = celulas.findIndex((l) => ["data", "valor"].every((t) => l.some((c) => semAcento(texto(c)) === t)));
  if (topo < 0) return { ok: false, erro: "Não achei as colunas Data e Valor. Use o modelo, sem mudar o nome das colunas." };
  const onde = COLUNAS.map((c) => celulas[topo].findIndex((x) => semAcento(texto(x)) === semAcento(c.nome)));
  if (onde[1] < 0) return { ok: false, erro: "Falta a coluna Descrição. Use o modelo, sem mudar o nome das colunas." };

  const regionais = listas.empresas.flatMap((e) => e.regionais.map((r) => r.nome));
  const linhas: LinhaDaPlanilha[] = [];
  celulas.slice(topo + 1).forEach((l, i) => {
    const c = (k: number) => (onde[k] < 0 ? null : l[onde[k]]);
    const t = (k: number) => texto(c(k)).trim();
    if (!t(0) && !t(1) && !t(2)) return;
    const data = lerData(c(0));
    const valor = lerValor(c(2));
    const descricao = t(1).replace(/\s+/g, " ").slice(0, 500);
    const conta = daLista(t(6), listas.contas.map((x) => x.nome));
    const erros: string[] = [];
    if (!data) erros.push(t(0) ? `Data não reconhecida: "${t(0)}"` : "Sem data");
    else if (data > limites.hoje) erros.push("Data no futuro");
    else if (data < limites.desde) erros.push(limites.motivoDoDesde);
    if (!valor) erros.push(t(2) ? `Valor não reconhecido: "${t(2)}"` : "Sem valor");
    if (descricao.length < 3) erros.push("Sem descrição");
    if (t(6) && !conta) erros.push(`Conta da transferência não encontrada: "${t(6)}"`);
    linhas.push({
      n: topo + 2 + i,
      data,
      descricao,
      valor,
      erros,
      centro: daLista(t(3), listas.centros.map((x) => x.rotulo)),
      empresa: daLista(t(4), listas.empresas.map((x) => x.nome)),
      regional: /^td\b/.test(semAcento(t(5))) ? TD : daLista(t(5), regionais),
      conta,
      forma: daLista(t(7), NOMES_DAS_FORMAS) as NomeDaForma | "",
      parte: t(8),
    });
  });
  if (!linhas.length) return { ok: false, erro: "A planilha não tem nenhuma linha preenchida." };
  if (linhas.length > TETO_DA_PLANILHA) {
    return { ok: false, erro: `A planilha tem ${linhas.length} linhas. Importe no máximo ${TETO_DA_PLANILHA} por vez.` };
  }
  return { ok: true, linhas };
}

const eComVirgula = (xs: string[]) => xs.join(", ").replace(/, ([^,]*)$/, " e $1");

/** O que ainda falta para a linha entrar. `titulo`: ela dá baixa num título
 *  em aberto, e só o centro pode faltar. */
export function faltaNaLinha(l: LinhaDaPlanilha, listas: ListasDaPlanilha, titulo: Extract<Achado, { tipo: "titulo" }> | null): string[] {
  if (l.erros.length) return l.erros;
  if (titulo?.bloqueio) return [titulo.bloqueio];
  if (!titulo && l.conta) {
    const conta = listas.contas.find((c) => c.nome === l.conta);
    return conta?.mesmoCnpj ? [] : ["Conta de outro CNPJ: lance como mútuo pela tela"];
  }
  const falta: string[] = [];
  const rotulo = titulo?.centro || l.centro;
  const centro = listas.centros.find((c) => c.rotulo === rotulo);
  if (!titulo?.centro) {
    if (!centro) falta.push("centro de custo");
    else if (!servePara(centro, l.valor)) return ["Este centro é de entrada, e o valor é de saída"];
  }
  if (!titulo) {
    if (!l.empresa) falta.push("empresa");
    if (!l.regional) falta.push("regional");
    else if (l.empresa && !regionaisDa(l.empresa, listas).includes(l.regional)) {
      return [l.regional === TD ? `${l.empresa} não tem a tabela de rateio (TD): escolha a regional` : `A regional ${l.regional} não é da ${l.empresa}`];
    }
  }
  return falta.length ? [`Falta ${eComVirgula(falta)}`] : [];
}

export interface MovimentoDoSistema {
  chave: string;
  data: string;
  /** Com sinal. */
  valor: number;
  realizado: boolean;
}

const dias = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;

/** Até quantos dias de diferença ainda é o mesmo movimento. */
export const TOLERANCIA = { lancado: 3, titulo: 15 } as const;

/**
 * Liga cada linha ao que o sistema já tem com o mesmo valor: primeiro o que
 * já foi lançado, depois o título em aberto. O de mesma data casa antes, e
 * cada movimento serve a uma linha só: duas tarifas iguais no dia, com uma
 * lançada, deixam a outra para criar.
 */
export function casar(
  linhas: Array<Pick<LinhaDaPlanilha, "n" | "data" | "valor">>,
  movimentos: MovimentoDoSistema[],
): Map<number, MovimentoDoSistema> {
  const achados = new Map<number, MovimentoDoSistema>();
  const usados = new Set<string>();
  const centavos = (v: number) => Math.round(v * 100);
  for (const [realizado, tolerancia] of [[true, TOLERANCIA.lancado], [false, TOLERANCIA.titulo]] as const) {
    for (const exata of [true, false]) {
      for (const l of linhas) {
        if (!l.data || !l.valor || achados.has(l.n)) continue;
        let melhor: MovimentoDoSistema | null = null;
        for (const m of movimentos) {
          if (m.realizado !== realizado || usados.has(m.chave) || centavos(m.valor) !== centavos(l.valor)) continue;
          const d = dias(m.data, l.data);
          if (d > (exata ? 0 : tolerancia)) continue;
          if (!melhor || d < dias(melhor.data, l.data)) melhor = m;
        }
        if (!melhor) continue;
        usados.add(melhor.chave);
        achados.set(l.n, melhor);
      }
    }
  }
  return achados;
}
