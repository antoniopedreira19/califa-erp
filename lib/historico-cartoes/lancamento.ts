/**
 * O histórico dos cartões (decisão 316): os tipos, o plano de contas como as
 * telas o mostram e a leitura da lista que vem do banco. Módulo puro.
 */

import type { PlanoContaSubtipo, PlanoContaTipo } from "@/lib/types";

export type TipoDoLancamento = "a_vista" | "parcelada" | "estorno" | "iof" | "tarifa";

/** Um lançamento do histórico, com a conta que vale (a da tela; senão, a da planilha). */
export interface LancamentoDoHistorico {
  /** O `ID_LANCAMENTO` da planilha. */
  codigo: string;
  /** Os 4 últimos dígitos; `null` quando a planilha não informou. */
  cartaoFinal: string | null;
  titular: string;
  /** `AAAA-MM`. */
  fechamento: string;
  /** `AAAA-MM`: é o mês que identifica a fatura no histórico. */
  vencimento: string;
  /** A data que vale: a corrigida na tela; senão, a da planilha. `null` = sem data. */
  data: string | null;
  /** `null` quando a data da planilha não era válida. */
  dataDaPlanilha: string | null;
  /** A data foi corrigida na tela, e prevalece sobre a planilha. */
  dataNaTela: boolean;
  estabelecimento: string;
  original: string;
  parcelaAtual: number | null;
  parcelaTotal: number | null;
  /** Negativo = estorno ou crédito. */
  valor: number;
  tipo: TipoDoLancamento;
  centro: string | null;
  /** Texto livre da planilha: não define a conta. */
  observacao: string | null;
  /** O código do tipo no plano de contas ("08"). `null` = a verificar. */
  tipoCodigo: string | null;
  /** O código do subtipo dentro do tipo ("007"). `null` = a verificar. */
  subtipoCodigo: string | null;
  /** O tipo é proposta de regra automática, ainda não confirmada. */
  sugerido: boolean;
  /** A conta foi definida na tela, e prevalece sobre a planilha. */
  naTela: boolean;
  aba: string;
  linha: number;
  bloco: string | null;
  alerta: string | null;
}

/** A ORDEM é contrato com a função `historico_cartoes_lista` do banco. */
export type LinhaDaLista = [
  codigo: string,
  cartaoFinal: string | null,
  titular: string,
  fechamento: string,
  vencimento: string,
  data: string | null,
  estabelecimento: string,
  original: string | null,
  parcelaAtual: number | null,
  parcelaTotal: number | null,
  valor: number,
  tipo: TipoDoLancamento,
  centro: string | null,
  observacao: string | null,
  tipoCodigo: string | null,
  subtipoCodigo: string | null,
  sugerido: boolean,
  naTela: boolean,
  aba: string,
  linha: number,
  bloco: string | null,
  alerta: string | null,
  dataDaPlanilha: string | null,
  dataNaTela: boolean,
];

export function lerLinhaDaLista(l: LinhaDaLista): LancamentoDoHistorico {
  return {
    codigo: l[0],
    cartaoFinal: l[1],
    titular: l[2],
    fechamento: l[3].slice(0, 7),
    vencimento: l[4].slice(0, 7),
    data: l[5],
    dataDaPlanilha: l[22],
    dataNaTela: l[23],
    estabelecimento: l[6],
    // O banco só manda o texto original quando ele difere do estabelecimento.
    original: l[7] ?? l[6],
    parcelaAtual: l[8],
    parcelaTotal: l[9],
    valor: Number(l[10]),
    tipo: l[11],
    centro: l[12],
    observacao: l[13],
    tipoCodigo: l[14],
    subtipoCodigo: l[15],
    sugerido: l[16],
    naTela: l[17],
    aba: l[18],
    linha: l[19],
    bloco: l[20],
    alerta: l[21],
  };
}

// ---------------------------------------------------------------------------
// O cartão
// ---------------------------------------------------------------------------

/** O cartão não tem cadastro no histórico: é o par final + titular. */
export function chaveDoCartao(l: Pick<LancamentoDoHistorico, "cartaoFinal" | "titular">): string {
  return `${l.cartaoFinal ?? "sem-final"}|${l.titular}`;
}

export interface CartaoDoHistorico {
  chave: string;
  /** Os 4 últimos dígitos; `null` quando a planilha não informou. */
  final: string | null;
  titular: string;
  banco: string | null;
  bandeira: string | null;
  /** Um dos cartões em uso, pela planilha. */
  emUso: boolean;
}

/** Uma linha da função `historico_cartoes_faturas` do banco. */
export interface FaturaDoHistorico {
  cartao_final: string | null;
  titular: string;
  banco: string | null;
  bandeira: string | null;
  cartao_em_uso: boolean;
  fatura_vencimento: string;
  itens: number;
  total: number;
}

/** Os cartões: os em uso primeiro e, em cada grupo, o que tem mais lançamentos. */
export function cartoesDasFaturas(faturas: FaturaDoHistorico[]): CartaoDoHistorico[] {
  const m = new Map<string, CartaoDoHistorico & { itens: number }>();
  for (const f of faturas) {
    const chave = chaveDoCartao({ cartaoFinal: f.cartao_final, titular: f.titular });
    const c = m.get(chave);
    if (c) {
      c.itens += f.itens;
      c.banco ??= f.banco;
      c.bandeira ??= f.bandeira;
      c.emUso ||= f.cartao_em_uso;
    } else {
      m.set(chave, {
        chave,
        final: f.cartao_final,
        titular: f.titular,
        banco: f.banco,
        bandeira: f.bandeira,
        emUso: f.cartao_em_uso,
        itens: f.itens,
      });
    }
  }
  return [...m.values()]
    .sort((a, b) => Number(b.emUso) - Number(a.emUso) || b.itens - a.itens)
    .map(({ itens: _itens, ...c }) => c);
}

// ---------------------------------------------------------------------------
// O plano de contas
// ---------------------------------------------------------------------------

/** As siglas da planilha financeira (decisão 211) para os tipos do plano. O
 *  cadastro não tem sigla; o tipo sem uma aparece pelo código. */
const SIGLA: Record<string, string> = {
  "02": "CO",
  "03": "CT",
  "04": "CF",
  "05": "DP",
  "06": "DM",
  "07": "DA",
  "08": "DC",
  "09": "DT",
  "11": "DJ",
  "12": "EMP",
  "13": "IMOB",
  "14": "BON",
  "15": "DL",
  "16": "CAMB",
};

export interface SubtipoDoHistorico {
  id: string;
  codigo: string;
  nome: string;
}

export interface TipoDoHistorico {
  id: string;
  codigo: string;
  sigla: string;
  nome: string;
  /** Todos os subtipos, para mostrar o nome do que já está classificado. */
  subtipos: SubtipoDoHistorico[];
  /** Os que se escolhem: sem os de uso do sistema (`uso_especifico`). */
  escolhas: SubtipoDoHistorico[];
}

/** Os tipos de saída do plano de contas, na ordem do código. */
export function planoDoHistorico(
  tipos: Pick<PlanoContaTipo, "id" | "codigo" | "nome" | "natureza_padrao" | "ativo">[],
  subtipos: Pick<PlanoContaSubtipo, "id" | "tipo_id" | "codigo" | "nome" | "ativo" | "uso_especifico">[],
): TipoDoHistorico[] {
  return tipos
    .filter((t) => t.ativo && t.natureza_padrao !== "entrada")
    .map((t) => {
      const doTipo = subtipos
        .filter((s) => s.tipo_id === t.id && s.ativo)
        .sort((a, b) => a.codigo.localeCompare(b.codigo));
      const enxuto = ({ id, codigo, nome }: SubtipoDoHistorico): SubtipoDoHistorico => ({ id, codigo, nome });
      return {
        id: t.id,
        codigo: t.codigo,
        sigla: SIGLA[t.codigo] ?? t.codigo,
        nome: t.nome,
        subtipos: doTipo.map(enxuto),
        escolhas: doTipo.filter((s) => !s.uso_especifico).map(enxuto),
      };
    })
    .sort((a, b) => a.codigo.localeCompare(b.codigo));
}

/** "DC › Passagem", "CF › Verificar" ou "Verificar". */
export function contaEmTexto(
  plano: TipoDoHistorico[],
  conta: { tipoCodigo: string | null; subtipoCodigo: string | null },
): string {
  if (!conta.tipoCodigo) return "Verificar";
  const tipo = plano.find((t) => t.codigo === conta.tipoCodigo);
  const subtipo = tipo?.subtipos.find((s) => s.codigo === conta.subtipoCodigo);
  return `${tipo?.sigla ?? conta.tipoCodigo} › ${subtipo?.nome ?? "Verificar"}`;
}

/** Sem tipo, o subtipo também falta: conta uma vez só, no tipo. */
export function faltaClassificar(
  l: Pick<LancamentoDoHistorico, "tipoCodigo" | "subtipoCodigo">,
): "tipo" | "subtipo" | null {
  if (!l.tipoCodigo) return "tipo";
  return l.subtipoCodigo ? null : "subtipo";
}

/** O intervalo que a data da compra aceita: até o fim do mês em que a fatura
 *  vence. Depois disso a compra não poderia estar nela. */
export function limitesDaData(vencimento: string): { de: string; ate: string } {
  const [ano, mes] = vencimento.split("-").map(Number);
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return { de: "2015-01-01", ate: `${vencimento}-${String(ultimo).padStart(2, "0")}` };
}

/** Os quatro números da tela. A conta é em centavos: 10 mil somas em ponto
 *  flutuante já erram o último dígito. */
export function somarLancamentos(ls: Pick<LancamentoDoHistorico, "valor" | "tipo">[]) {
  let compras = 0;
  let estornos = 0;
  let encargos = 0;
  for (const l of ls) {
    const c = Math.round(l.valor * 100);
    if (c < 0) estornos -= c;
    else if (l.tipo === "iof" || l.tipo === "tarifa") encargos += c;
    else compras += c;
  }
  return {
    compras: compras / 100,
    estornos: estornos / 100,
    encargos: encargos / 100,
    total: (compras + encargos - estornos) / 100,
  };
}
