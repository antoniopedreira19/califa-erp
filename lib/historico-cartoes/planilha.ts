/**
 * A leitura e a conferência da planilha dos cartões (decisão 316). Módulo
 * puro: recebe as células e devolve os lançamentos, os erros (impedem a carga
 * inteira) e os avisos (não impedem). Quem abre o .xlsx é `ler-xlsx.ts`.
 */

import { z } from "zod";
import {
  contaEmTexto,
  type LancamentoDoHistorico,
  type TipoDoHistorico,
  type TipoDoLancamento,
} from "./lancamento";

/** Uma célula já sem fórmula nem formatação. Data vem como `AAAA-MM-DD`. */
export type Celula = string | number | boolean | null | { erro: string };

export interface AbaLida {
  nome: string;
  /** A primeira linha é o cabeçalho; `celulas[k]` é a linha `k + 1` do Excel. */
  celulas: Celula[][];
}

/** O histórico começa na fatura que vence neste mês. */
export const PRIMEIRO_VENCIMENTO = "2023-01";

/** Quantos lançamentos vão por vez: bem abaixo de 1 MB, o limite da action. */
export const LINHAS_POR_PARTE = 1000;

const OBRIGATORIAS = [
  "ID_LANCAMENTO",
  "TITULAR",
  "FATURA_MES_FECHAMENTO",
  "FATURA_MES_VENCIMENTO",
  "DATA_COMPRA",
  "ESTABELECIMENTO",
  "VALOR_RS",
  "TIPO_LANCAMENTO",
  "TIPO",
  "SUBTIPO",
] as const;

const TIPO_DO_LANCAMENTO: Record<string, TipoDoLancamento> = {
  "compra a vista": "a_vista",
  "compra parcelada": "parcelada",
  "estorno/credito": "estorno",
  iof: "iof",
  "anuidade/tarifa": "tarifa",
};

const mesIso = /^\d{4}-(0[1-9]|1[0-2])-01$/;
const diaIso = /^\d{4}-\d{2}-\d{2}$/;
const texto = (max: number) => z.string().trim().min(1).max(max);

/** O lançamento como vai para o banco (`historico_cartoes_gravar_parte`). O
 *  servidor confere de novo: o que vem do navegador não é confiável. */
export const ESQUEMA_DA_LINHA = z
  .object({
    codigo: texto(40),
    cartao_final: z.string().regex(/^\d{4}$/).nullable(),
    titular: texto(120),
    banco: texto(80).nullable(),
    bandeira: texto(40).nullable(),
    cartao_em_uso: z.boolean(),
    fatura_fechamento: z.string().regex(mesIso),
    fatura_vencimento: z.string().regex(mesIso),
    data_compra: z.string().regex(diaIso).nullable(),
    descricao_original: texto(300),
    estabelecimento: texto(300),
    parcela_atual: z.number().int().min(1).max(999).nullable(),
    parcela_total: z.number().int().min(1).max(999).nullable(),
    valor: z.number().finite().min(-9_999_999).max(9_999_999),
    tipo_lancamento: z.enum(["a_vista", "parcelada", "estorno", "iof", "tarifa"]),
    centro_custo: texto(500).nullable(),
    observacao: texto(500).nullable(),
    tipo_codigo: texto(10).nullable(),
    subtipo_nome: texto(200).nullable(),
    tipo_sugerido: z.boolean(),
    aba_origem: texto(120),
    linha_origem: z.number().int().min(1),
    cartao_titulo: texto(200).nullable(),
    alerta: texto(500).nullable(),
  })
  .strict();

export type LinhaDaPlanilha = z.infer<typeof ESQUEMA_DA_LINHA>;

export interface ProblemaDaPlanilha {
  /** A linha no Excel. */
  linha: number;
  coluna: string;
  problema: string;
}

export interface LeituraDaPlanilha {
  aba: string;
  linhas: LinhaDaPlanilha[];
  /** A soma do valor, em reais, conferida pelo banco ao concluir. */
  total: number;
  /** Lançamentos de faturas que venceram antes de jan/2023. */
  ignorados: number;
  erros: ProblemaDaPlanilha[];
  avisos: ProblemaDaPlanilha[];
}

function semAcento(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

const ehErro = (c: Celula | undefined): c is { erro: string } => typeof c === "object" && c !== null;

function comoTexto(c: Celula | undefined): string | null {
  if (c === null || c === undefined || ehErro(c)) return null;
  const t = String(c).trim();
  return t === "" ? null : t;
}

/** O mês da fatura: uma data do Excel vira o primeiro dia do mês. */
function comoMes(c: Celula | undefined): string | null {
  const t = comoTexto(c);
  return t && diaIso.test(t) ? `${t.slice(0, 7)}-01` : null;
}

/** A data da compra vale se é data e cai num ano possível para a fatura. */
function comoDataDaCompra(c: Celula | undefined, vencimento: string): string | null {
  const t = comoTexto(c);
  if (!t || !diaIso.test(t)) return null;
  const ano = Number(t.slice(0, 4));
  return ano >= 2015 && ano <= Number(vencimento.slice(0, 4)) + 1 ? t : null;
}

function comoInteiro(c: Celula | undefined): number | null {
  const n = typeof c === "number" ? c : Number(comoTexto(c) ?? NaN);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** A aba da base: a que tem todas as colunas obrigatórias. */
function acharAba(abas: AbaLida[]): { aba: AbaLida; coluna: Map<string, number> } | { faltam: string[] } {
  let menos: string[] = [...OBRIGATORIAS];
  for (const aba of abas) {
    const coluna = new Map<string, number>();
    (aba.celulas[0] ?? []).forEach((c, k) => {
      const t = comoTexto(c);
      if (t && !coluna.has(t.toUpperCase())) coluna.set(t.toUpperCase(), k);
    });
    const faltam = OBRIGATORIAS.filter((c) => !coluna.has(c));
    if (faltam.length === 0) return { aba, coluna };
    if (faltam.length < menos.length) menos = faltam;
  }
  return { faltam: menos };
}

export function lerPlanilhaDosCartoes(
  abas: AbaLida[],
  plano: TipoDoHistorico[],
): { ok: true; leitura: LeituraDaPlanilha } | { ok: false; message: string } {
  const achada = acharAba(abas);
  if ("faltam" in achada) {
    const nenhuma = achada.faltam.length === OBRIGATORIAS.length;
    return {
      ok: false,
      message: nenhuma
        ? "Esta planilha não é a base dos cartões: nenhuma aba tem as colunas dela (ID_LANCAMENTO, VALOR_RS, TIPO…)."
        : `Faltam colunas na planilha: ${achada.faltam.join(", ")}.`,
    };
  }
  const { aba, coluna } = achada;
  const erros: ProblemaDaPlanilha[] = [];
  const avisos: ProblemaDaPlanilha[] = [];
  const linhas: LinhaDaPlanilha[] = [];
  const vistos = new Map<string, number>();
  let ignorados = 0;
  let centavos = 0;

  const tipoPorSigla = new Map(plano.map((t) => [semAcento(t.sigla), t]));
  const subtiposPorNome = new Map(
    plano.map((t) => [t.codigo, new Map(t.subtipos.map((s) => [semAcento(s.nome), s.nome]))]),
  );

  for (let k = 1; k < aba.celulas.length; k++) {
    const celulas = aba.celulas[k];
    if (!celulas || celulas.every((c) => comoTexto(c) === null && !ehErro(c))) continue;
    const linha = k + 1;
    const celula = (nome: string): Celula | undefined => {
      const i = coluna.get(nome);
      return i === undefined ? undefined : celulas[i];
    };
    const erro = (nome: string, problema: string) => erros.push({ linha, coluna: nome, problema });
    const aviso = (nome: string, problema: string) => avisos.push({ linha, coluna: nome, problema });
    /** Texto opcional: erro de fórmula não barra, entra vazio. */
    const livre = (nome: string): string | null => {
      const c = celula(nome);
      if (ehErro(c)) {
        aviso(nome, `A célula tem erro de fórmula (${c.erro}). Entra vazia.`);
        return null;
      }
      return comoTexto(c);
    };

    const vencimento = comoMes(celula("FATURA_MES_VENCIMENTO"));
    if (!vencimento) {
      erro("FATURA_MES_VENCIMENTO", "Está vazia ou não é uma data: não dá para saber de qual fatura é.");
      continue;
    }
    if (vencimento < `${PRIMEIRO_VENCIMENTO}-01`) {
      ignorados += 1;
      continue;
    }

    const antes = erros.length;
    const codigo = comoTexto(celula("ID_LANCAMENTO"));
    if (!codigo) erro("ID_LANCAMENTO", "Está vazia.");
    else if (vistos.has(codigo)) erro("ID_LANCAMENTO", `${codigo} repete o ID da linha ${vistos.get(codigo)}.`);
    else vistos.set(codigo, linha);

    const fechamento = comoMes(celula("FATURA_MES_FECHAMENTO"));
    if (!fechamento) erro("FATURA_MES_FECHAMENTO", "Está vazia ou não é uma data.");
    else if (fechamento > vencimento) erro("FATURA_MES_FECHAMENTO", "A fatura fecha depois de vencer.");

    const valorLido = celula("VALOR_RS");
    if (typeof valorLido !== "number" || !Number.isFinite(valorLido)) {
      const t = comoTexto(valorLido);
      erro("VALOR_RS", t ? `“${t}” não é um número.` : "Está vazia.");
    }
    const titular = comoTexto(celula("TITULAR"));
    if (!titular) erro("TITULAR", "Está vazia.");
    const estabelecimento = comoTexto(celula("ESTABELECIMENTO"));
    if (!estabelecimento) erro("ESTABELECIMENTO", "Está vazia.");
    const tipoTexto = comoTexto(celula("TIPO_LANCAMENTO"));
    const tipoLancamento = TIPO_DO_LANCAMENTO[semAcento(tipoTexto ?? "")];
    if (!tipoLancamento) {
      erro("TIPO_LANCAMENTO", tipoTexto ? `“${tipoTexto}” não é um tipo de lançamento conhecido.` : "Está vazia.");
    }
    if (erros.length > antes || !codigo || !fechamento || !titular || !estabelecimento || !tipoLancamento) continue;

    const alertas: string[] = [];
    const alertaDaPlanilha = livre("ALERTA");
    if (alertaDaPlanilha) alertas.push(alertaDaPlanilha);

    const dataCompra = comoDataDaCompra(celula("DATA_COMPRA"), vencimento);
    if (!dataCompra) {
      const bruta = comoTexto(celula("DATA_COMPRA"));
      aviso(
        "DATA_COMPRA",
        bruta ? `“${bruta}” não é uma data possível. Entra sem a data da compra.` : "Está vazia. Entra sem a data da compra.",
      );
      alertas.push(bruta ? `Data da compra na planilha: ${bruta}` : "Sem data da compra na planilha");
    }

    let parcelaAtual = comoInteiro(celula("PARCELA_ATUAL"));
    let parcelaTotal = comoInteiro(celula("PARCELA_TOTAL"));
    if ((parcelaAtual === null) !== (parcelaTotal === null) || (parcelaAtual ?? 0) > (parcelaTotal ?? 0)) {
      aviso("PARCELA_ATUAL", "A parcela não fecha com o total de parcelas. Entra sem parcela.");
      parcelaAtual = null;
      parcelaTotal = null;
    }

    // A conta. "Verificar" e vazio são a mesma coisa: entra sem tipo.
    const siglaTexto = livre("TIPO");
    const semTipo = !siglaTexto || semAcento(siglaTexto) === "verificar";
    const tipo = semTipo ? null : tipoPorSigla.get(semAcento(siglaTexto)) ?? null;
    if (!semTipo && !tipo) {
      aviso("TIPO", `“${siglaTexto}” não é um tipo do plano de contas. Entra com o tipo a verificar.`);
    }
    const subtipoTexto = livre("SUBTIPO");
    const semSubtipo = !subtipoTexto || semAcento(subtipoTexto) === "verificar";
    let subtipo: string | null = null;
    if (tipo && !semSubtipo) {
      subtipo = subtiposPorNome.get(tipo.codigo)?.get(semAcento(subtipoTexto)) ?? null;
      if (!subtipo) {
        aviso("SUBTIPO", `“${subtipoTexto}” não é subtipo de ${tipo.sigla}. Entra com o subtipo a verificar.`);
      }
    }

    const final = comoTexto(celula("CARTAO_FINAL"));
    const candidata = {
      codigo,
      cartao_final: final && /^\d{1,4}$/.test(final) ? final.padStart(4, "0") : null,
      titular,
      banco: livre("BANCO"),
      bandeira: livre("BANDEIRA"),
      cartao_em_uso: semAcento(comoTexto(celula("STATUS_CARTAO")) ?? "") === "ativo",
      fatura_fechamento: fechamento,
      fatura_vencimento: vencimento,
      data_compra: dataCompra,
      descricao_original: livre("DESCRICAO_ORIGINAL") ?? estabelecimento,
      estabelecimento,
      parcela_atual: parcelaAtual,
      parcela_total: parcelaTotal,
      valor: Math.round((valorLido as number) * 100) / 100,
      tipo_lancamento: tipoLancamento,
      centro_custo: livre("CENTRO_CUSTO_JOB"),
      observacao: livre("CLASSIFICACAO_OBS"),
      tipo_codigo: tipo?.codigo ?? null,
      subtipo_nome: subtipo,
      tipo_sugerido: tipo !== null && semAcento(comoTexto(celula("SITUACAO")) ?? "") === "sugerido",
      aba_origem: livre("ABA_ORIGEM") ?? aba.nome,
      linha_origem: comoInteiro(celula("LINHA_ORIGEM")) ?? linha,
      cartao_titulo: livre("CARTAO_TITULO_ORIGINAL"),
      alerta: alertas.length > 0 ? alertas.join(". ") : null,
    };
    const conferida = ESQUEMA_DA_LINHA.safeParse(candidata);
    if (!conferida.success) {
      erro(String(conferida.error.issues[0]?.path[0] ?? "—"), "O conteúdo é longo demais ou está fora do formato.");
      continue;
    }
    centavos += Math.round(conferida.data.valor * 100);
    linhas.push(conferida.data);
  }

  if (linhas.length === 0 && erros.length === 0) {
    return {
      ok: false,
      message:
        ignorados > 0
          ? "Todos os lançamentos são de faturas que venceram antes de jan/23: não há o que carregar."
          : `A aba “${aba.nome}” não tem nenhum lançamento.`,
    };
  }
  return { ok: true, leitura: { aba: aba.nome, linhas, total: centavos / 100, ignorados, erros, avisos } };
}

// ---------------------------------------------------------------------------
// O que muda em relação à carga ativa
// ---------------------------------------------------------------------------

export interface Conflito {
  codigo: string;
  estabelecimento: string;
  valor: number;
  naTela: string;
  naPlanilha: string;
}

export interface Mudancas {
  novos: number;
  alterados: number;
  saem: number;
  iguais: number;
  /** Classificados na tela que continuam no histórico. */
  naTela: number;
  /** Desses, os que a planilha classifica de outro jeito. A tela prevalece. */
  conflitos: Conflito[];
  /** Classificados na tela cujo ID passou a ser de outra compra: sinal de ID reaproveitado. */
  trocados: Conflito[];
}

export function compararComAtiva(
  linhas: LinhaDaPlanilha[],
  ativa: LancamentoDoHistorico[],
  plano: TipoDoHistorico[],
): Mudancas {
  const atual = new Map(ativa.map((l) => [l.codigo, l]));
  const codigoDoSubtipo = new Map(
    plano.flatMap((t) => t.subtipos.map((s) => [`${t.codigo}|${s.nome}`, s.codigo] as const)),
  );
  const m: Mudancas = { novos: 0, alterados: 0, saem: 0, iguais: 0, naTela: 0, conflitos: [], trocados: [] };
  for (const n of linhas) {
    const a = atual.get(n.codigo);
    if (!a) {
      m.novos += 1;
      continue;
    }
    atual.delete(n.codigo);
    const conta = {
      tipoCodigo: n.tipo_codigo,
      subtipoCodigo: n.subtipo_nome ? codigoDoSubtipo.get(`${n.tipo_codigo}|${n.subtipo_nome}`) ?? null : null,
    };
    const mesmaConta = a.tipoCodigo === conta.tipoCodigo && a.subtipoCodigo === conta.subtipoCodigo;
    const mesmaCompra = a.valor === n.valor && a.estabelecimento === n.estabelecimento;
    const mesmosDados =
      mesmaCompra &&
      a.vencimento === n.fatura_vencimento.slice(0, 7) &&
      a.fechamento === n.fatura_fechamento.slice(0, 7) &&
      a.dataDaPlanilha === n.data_compra &&
      a.cartaoFinal === n.cartao_final &&
      a.titular === n.titular &&
      a.centro === n.centro_custo &&
      a.observacao === n.observacao &&
      a.parcelaAtual === n.parcela_atual &&
      a.parcelaTotal === n.parcela_total &&
      a.tipo === n.tipo_lancamento;
    // Classificado na tela: a conta da planilha não muda nada.
    if (mesmosDados && (a.naTela || (mesmaConta && a.sugerido === n.tipo_sugerido))) m.iguais += 1;
    else m.alterados += 1;
    if (a.naTela) {
      m.naTela += 1;
      const caso: Conflito = {
        codigo: n.codigo,
        estabelecimento: n.estabelecimento,
        valor: n.valor,
        naTela: contaEmTexto(plano, a),
        naPlanilha: contaEmTexto(plano, conta),
      };
      // Em branco na planilha não é divergência: é o que faltava classificar.
      const diverge =
        conta.tipoCodigo !== null &&
        (conta.tipoCodigo !== a.tipoCodigo || (conta.subtipoCodigo !== null && conta.subtipoCodigo !== a.subtipoCodigo));
      if (diverge) m.conflitos.push(caso);
      if (!mesmaCompra) m.trocados.push(caso);
    }
  }
  m.saem = atual.size;
  return m;
}
