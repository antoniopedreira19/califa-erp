/**
 * O motor de correspondência sobre os dados reais de uma conta (decisão
 * 199): traduz as linhas da planilha de títulos e as remessas para o
 * formato do motor (`lib/conciliacao/motor.ts`), roda o `casar` nas linhas
 * do banco ainda sem solução e separa o resultado nas seções da aba Banco
 * — a versão Alternativa do protótipo (`banco.jsx`, `AbaBancoRecomendada`).
 *
 * Módulo puro: vale no cliente (a aba), no servidor (a automação da
 * importação, decisão 201) e no teste.
 */

import type { MutuoDaLinha } from "@/lib/financeiro/mutuo";
import {
  casar,
  gruposDeIguais,
  type CentroDoTitulo,
  type GrupoDeIguais,
  type LoteDoMotor,
  type MovimentoDoMotor,
  type ResultadoDoMotor,
  type TituloDoMotor,
} from "@/lib/conciliacao/motor";
import { casarComHistorico } from "@/lib/conciliacao/historico";
import type { CustoFixoDoTitulo } from "@/lib/conciliacao/custo-fixo";
import { normalizar } from "@/lib/conciliacao/ofx";
import { efeitoNaConta, r2 } from "@/lib/financeiro/planilha-de-titulos";
import type { EntradaDaBaixaEmLote } from "@/lib/financeiro/baixa-em-lote";
import type { ResolucaoSozinha } from "@/lib/types";
import type { Linha } from "./linhas-da-aba";
import {
  diaCoberto,
  diaCompleto,
  type DadosDaAbaBanco,
  type LancamentoSemLinha,
  type LinhaDoBanco,
  type RemessaBaixada,
} from "./banco-dados";

// ---------------------------------------------------------------------------
// Os títulos
// ---------------------------------------------------------------------------

/** A forma prevista do título no vocabulário do histórico do banco
 *  (`formaDoHistorico`): "ted" é a transferência; a guia é do imposto. */
function formaDoTitulo(l: Linha): string | null {
  if (l.lado === "imposto") return "guia";
  if (l.lado !== "pagar") return null;
  const f = l.t.forma_prevista ?? l.t.forma_pagamento;
  return f === "transferencia" ? "ted" : f === "cartao_credito" ? "cartao" : f;
}

/** O centro de custo, quando o título já tem (o "certo" pede centro). O
 *  título que vai pela baixa em lote precisa do par completo, tipo e
 *  subtipo (o lote recusa sem ele); o imposto usa o dele, do banco. */
function centroDoTitulo(l: Linha): CentroDoTitulo | null {
  if (l.lote && l.lote.tipo !== "imposto" && !l.lote.centroDeCusto) return null;
  switch (l.centro.tipo) {
    case "plano":
      return { tipo: l.centro.rotulo, sub: l.centro.completo };
    case "fora_do_dre":
      return { tipo: "Fora do DRE", sub: "transferência entre contas" };
    case "itens_da_fatura":
      return { tipo: "Itens da fatura", sub: "cada item no seu centro" };
    case "definir_na_baixa":
      return null;
  }
}

/** A referência curta do título: "PP-00162", "NF 1196", "DES-00021"… */
function refDoTitulo(l: Linha): string {
  switch (l.lado) {
    case "pagar":
      return ["pp", "desembolso", "fatura_cartao", "pp_devolucao_verba"].includes(l.t.origem) ? l.t.origem_label : l.t.descricao;
    case "receber":
      return l.origem === "nf" ? `NF ${l.t.fat_numero_nf}` : l.t.codigo_avulsa ?? l.t.fat_descricao;
    case "transferencia":
      return l.t.codigo_avulsa ?? "Transferência";
    case "imposto":
      return `Guia de ${l.t.titulo}`;
  }
}

/** O fornecedor ou o cliente do título, para o CNPJ do histórico. */
function parteDoTitulo(l: Linha): string | null {
  return l.lado === "pagar" || l.lado === "receber" ? l.t.parte_id : null;
}

/** O documento do título como a remessa o guarda (`cnab_remessas_itens`):
 *  a parcela da PP ou a conta avulsa. */
function documentoNaRemessa(l: Linha): string | null {
  if (l.lado !== "pagar") return null;
  return ["pp", "avulso", "recorrencia", "folha"].includes(l.t.origem) ? l.t.id : null;
}

/**
 * Os títulos em aberto que mexem nesta conta, no formato do motor. O id é a
 * chave da linha da planilha (`pagar|pp|<id>`…), única entre os lados. O
 * título sem data (a avulsa a receber sem previsão) conta como de hoje, como
 * a planilha o põe no saldo previsto (`dataEfetiva`).
 */
export function titulosDoMotor(
  linhas: Linha[],
  contaId: string,
  documentoDaParte: Record<string, string>,
  hoje: string,
  custosFixos: Record<string, CustoFixoDoTitulo> = {},
): TituloDoMotor[] {
  const saida: TituloDoMotor[] = [];
  for (const l of linhas) {
    const efeito = efeitoNaConta(l, contaId);
    if (efeito === 0) continue;
    const parte = parteDoTitulo(l);
    const semBaixa = l.valor.baixado === 0;
    saida.push({
      id: l.chave,
      lado: l.lado === "transferencia" ? "transf" : l.lado,
      origem: l.origem,
      ref: refDoTitulo(l),
      contraparte: l.contraparte,
      cnpj: parte ? documentoDaParte[parte] ?? null : null,
      vencimento: l.dataPrevista || l.vencimento || hoje,
      vencOrig: l.vencimento,
      valor: l.valor.bruto,
      // A retenção da aprovação da PP: o título já está pelo líquido.
      retencao: semBaixa ? r2(l.valor.retencoes.reduce((s, x) => s + x.valor, 0)) : 0,
      liquido: Math.abs(efeito),
      // Decisão 311: a folha só tem a diferença como retenção com a NF anexada.
      comNf: l.lado === "pagar" ? l.t.folha_com_nf : false,
      baixado: l.valor.baixado,
      forma: formaDoTitulo(l),
      centro: centroDoTitulo(l),
      loteId: null,
      entra: efeito > 0,
      ehVerba: l.lado === "pagar" && l.t.origem === "pp" && l.t.eh_verba,
      // O título de recorrência (decisão 272): a chave é `pagar|recorrencia|<id>`.
      custoFixo: l.origem === "recorrencia" ? custosFixos[l.chave.split("|").pop() ?? ""] ?? null : null,
    });
  }
  return saida;
}

/**
 * As remessas que ainda podem casar (passo 4): todos os itens com o título
 * em aberto e sem baixa. O total é o que o banco debita — a soma do que
 * cada item pagou (o líquido, decisão 145). Marca nos títulos o `loteId`:
 * o título da remessa não casa sozinho.
 */
export function lotesDoMotor(
  remessas: DadosDaAbaBanco["remessas"],
  linhas: Linha[],
  titulos: TituloDoMotor[],
): LoteDoMotor[] {
  const porChave = new Map(titulos.map((t) => [t.id, t]));
  const porDocumento = new Map<string, TituloDoMotor>();
  for (const l of linhas) {
    const doc = documentoNaRemessa(l);
    const t = porChave.get(l.chave);
    if (doc && t && (t.baixado ?? 0) === 0) porDocumento.set(doc, t);
  }
  const lotes: LoteDoMotor[] = [];
  const jaNumLote = new Set<string>();
  for (const r of remessas) {
    if (r.itens.length === 0) continue;
    const ts = r.itens.map((i) => porDocumento.get(i.origemId));
    if (ts.some((t) => !t || jaNumLote.has(t.id))) continue;
    const doLote = ts as TituloDoMotor[];
    doLote.forEach((t) => {
      t.loteId = r.id;
      jaNumLote.add(t.id);
    });
    lotes.push({
      id: r.id,
      nome: r.nome,
      descricao: r.descricao,
      total: r2(r.itens.reduce((s, i) => s + i.valor, 0)),
      titulos: doLote,
    });
  }
  return lotes;
}

// ---------------------------------------------------------------------------
// O resultado de cada linha do banco
// ---------------------------------------------------------------------------

/** O movimento do banco com a linha de onde veio. */
export interface MovimentoDaLinha extends MovimentoDoMotor {
  id: string;
  linha: LinhaDoBanco;
}

/** A linha já resolvida: conciliada ou ignorada. */
export interface Resolucao {
  estado: "conciliado" | "ignorado";
  sozinho: ResolucaoSozinha | null;
  /** O que a coluna No sistema diz. */
  texto: string;
  /** Ligou uma baixa feita à mão (a seção dela, decisão 199). */
  ligados: boolean;
}

export type ResultadoDaLinha = ResultadoDoMotor<MovimentoDaLinha> & {
  resolvido: Resolucao | null;
  /** A linha sem correspondência que é um mútuo (decisão 230): a aba preenche. */
  mutuo?: MutuoDaLinha;
  /** Decisão 307: o "Desconto do fornecedor" escolhido na linha — a baixa
   *  abre com o desconto ligado. Só a tela da conciliação marca. */
  descontoNaBaixa?: true;
};

function aspas(s: string) {
  return `“${s}”`;
}

// Um formatador só (10/12/2026): `toLocaleString` com opções monta um novo a cada número.
const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const moeda = (v: number) => BRL.format(v);
const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** O texto da linha resolvida, pelo jeito como ela se conciliou
 *  (`conciliada_como`, decisão 200) e pelo que está ligado a ela. */
export function resolucaoDaLinha(
  l: LinhaDoBanco,
  regras: ReadonlyMap<string, { centro: string }> = new Map(),
): Resolucao | null {
  if (l.ignorada) {
    return {
      estado: "ignorado",
      sozinho: null,
      texto: `Ignorada: não entra no extrato do sistema${l.ignorada.motivo ? ` · ${aspas(l.ignorada.motivo)}` : ""}`,
      ligados: false,
    };
  }
  if (!l.conciliada) return null;
  const principais = l.ligados.filter((x) => x.origem !== "juros_baixa");
  const primeira = (principais[0] ?? l.ligados[0])?.descricao ?? "lançamento";
  const varios = principais.length > 1 ? ` e mais ${principais.length - 1}` : "";
  const regra = l.regraId ? regras.get(l.regraId)?.centro ?? primeira : primeira;
  const troca = l.datasTrocadas[0];
  let texto: string;
  switch (l.conciliadaComo) {
    case "ligacao":
      texto = `Já baixado no sistema: ${aspas(primeira)}${troca ? ` · data de ${diaMes(troca.de)} para ${diaMes(l.data)}, a do banco` : ""}`;
      break;
    case "correcao":
      texto = l.correcao
        ? `Baixa corrigida de ${moeda(l.correcao.de)} para ${moeda(l.correcao.para)}, o valor do banco · ${aspas(l.correcao.motivo)}`
        : `Baixa corrigida pelo valor do banco: ${primeira}`;
      break;
    case "regra":
      // O IOF do mútuo entra como o avulso da regra, sem regra (decisão 230).
      texto = !l.regraId
        ? `Lançado pela linha do banco: ${primeira}`
        : l.transferenciaId
        ? `${l.resolvidaSozinha === "regra" ? "Transferência feita sozinha" : "Transferência feita"} pela regra: ${regra}`
        : l.resolvidaSozinha === "regra"
          ? `Lançado sozinho pela regra: ${regra}`
          : `Avulso lançado pela regra: ${regra}`;
      break;
    case "par":
      texto = "Saída e devolução registradas; nenhum título baixado";
      break;
    case "conjunto":
      texto = `Em conjunto com outras linhas do banco: ${aspas(primeira)}${varios}${troca ? ` · data de ${diaMes(troca.de)} para ${diaMes(l.data)}, a do banco` : ""}`;
      break;
    case "avulso":
      // Decisão 262: o recebimento antes da NF lançado pela linha (antes e depois de a nota sair).
      texto = principais.some((x) => x.origem === "recebimento_antes_nf" || String(x.descricao ?? "").startsWith("Recebimento antes da NF"))
        ? `Lançado pela linha do banco: ${primeira}`
        : `Avulso criado e baixado: ${primeira}`;
      break;
    case "misto": {
      // Decisão 281: o PIX que pagou títulos do sistema e itens só da planilha.
      const n = l.historicos.length;
      texto = `Sistema e planilha: ${aspas(primeira)}${varios} e ${n === 1 ? "1 linha" : `${n} linhas`} da planilha`;
      break;
    }
    case "historico": {
      const jobs = [...new Set(l.historicos.map((h) => h.job ?? h.descricao ?? "sem job"))];
      texto = `Do histórico da planilha: ${aspas(jobs[0] ?? "competência até o 3T")}${jobs.length > 1 ? ` e mais ${jobs.length - 1}` : ""}`;
      break;
    }
    default:
      texto =
        l.resolvidaSozinha === "remessa"
          ? `Baixa dos ${principais.length} títulos da remessa, numa linha só`
          : l.resolvidaSozinha === "titulo"
            ? `Baixado e conciliado sozinho: ${primeira}${varios}`
            : `Baixa de ${primeira}${varios}`;
  }
  return { estado: "conciliado", sozinho: l.resolvidaSozinha, texto, ligados: l.conciliadaComo === "ligacao" || l.conciliadaComo === "misto" };
}

export interface ConciliacaoDaConta {
  resultados: ResultadoDaLinha[];
  /** Os títulos do motor, pelo id (a chave da linha da planilha). */
  titulos: Map<string, TituloDoMotor>;
  /** Os lançamentos sem linha, pelo id. */
  lancamentos: Map<string, LancamentoSemLinha>;
  /** As baixas de dias completos já importados que o banco não mostra. */
  naoApareceu: LancamentoSemLinha[];
}

/**
 * O pagamento agrupado (decisão 254): o banco pagou num lançamento só várias
 * baixas do MESMO fornecedor feitas no MESMO dia. Para cada linha do banco
 * sem baixa de valor igual no dia, as baixas de um fornecedor naquele dia (de
 * 2 a 6) que somam a linha centavo a centavo; só quando a combinação é única.
 * Sai no formato da remessa já baixada, e o passo 1c do motor a liga.
 */
export function pagamentosAgrupados(pendentes: MovimentoDaLinha[], lancamentos: LancamentoSemLinha[]): RemessaBaixada[] {
  const c = (v: number) => Math.round(Math.abs(v) * 100);
  const saida: RemessaBaixada[] = [];
  const usadas = new Set<string>();
  for (const m of pendentes) {
    const doDia = lancamentos.filter((l) => l.data === m.data && Math.sign(l.valor) === Math.sign(m.valor) && !usadas.has(l.id));
    if (doDia.some((l) => c(l.valor) === c(m.valor))) continue;
    const porFornecedor = new Map<string, LancamentoSemLinha[]>();
    for (const l of doDia) if (l.fornecedor) porFornecedor.set(l.fornecedor, [...(porFornecedor.get(l.fornecedor) ?? []), l]);
    const achadas: LancamentoSemLinha[][] = [];
    for (const ls of porFornecedor.values()) {
      if (ls.length < 2 || ls.length > 12) continue;
      const busca = (i: number, escolhidas: LancamentoSemLinha[], soma: number): void => {
        if (soma === c(m.valor) && escolhidas.length >= 2) {
          achadas.push(escolhidas);
          return;
        }
        if (escolhidas.length === 6 || soma >= c(m.valor)) return;
        for (let k = i; k < ls.length; k++) busca(k + 1, [...escolhidas, ls[k]], soma + c(ls[k].valor));
      };
      busca(0, [], 0);
    }
    if (achadas.length !== 1) continue;
    const ls = achadas[0];
    ls.forEach((l) => usadas.add(l.id));
    saida.push({
      ...ls[0],
      id: `ag:${m.id}`,
      ids: ls.flatMap((l) => l.ids),
      membros: ls.map((l) => l.id),
      valor: Math.sign(m.valor) * (c(m.valor) / 100),
      descricao: `${ls.length} baixas · ${ls[0].fornecedor}`,
      corrigivel: false,
      cancelamento: null,
    });
  }
  return saida;
}

/** A linha do banco como o motor a recebe. */
export function movimentoDaLinha(l: LinhaDoBanco): MovimentoDaLinha {
  return { id: l.id, ordem: l.ordem, data: l.data, valor: l.valor, historico: l.historico, tipo: l.tipo ?? undefined, linha: l };
}

/**
 * O resultado de uma linha que o motor não olhou: a resolvida, com o que a
 * coluna No sistema diz dela. Vale também para a linha que chega depois de o
 * motor rodar (um dia por vez, 10/12/2026: os outros dias vêm quando a pessoa
 * chega neles, e só trazem o que a página ainda não tinha).
 */
export function resultadoSemMotor(l: LinhaDoBanco, regras: ReadonlyMap<string, { centro: string }>): ResultadoDaLinha {
  return { mov: movimentoDaLinha(l), estado: "sem_par", candidatos: [], resolvido: resolucaoDaLinha(l, regras) };
}

/** As regras da conta como `resolucaoDaLinha` as procura. */
export function regrasPorId(regras: Array<{ id: string; centro: string }>): Map<string, { centro: string }> {
  return new Map(regras.map((g) => [g.id, { centro: g.centro }]));
}

/** Roda o motor nas linhas do banco ainda sem solução. */
export function conciliarConta(
  dados: Pick<DadosDaAbaBanco, "linhas" | "lancamentos" | "remessasBaixadas" | "remessas" | "regras" | "periodos"> &
    Partial<Pick<DadosDaAbaBanco, "historico" | "previsoes" | "previsoesDesde">>,
  linhasDaPlanilha: Linha[],
  contaId: string,
  documentoDaParte: Record<string, string>,
  hoje: string,
  custosFixos: Record<string, CustoFixoDoTitulo> = {},
): ConciliacaoDaConta {
  const titulos = titulosDoMotor(linhasDaPlanilha, contaId, documentoDaParte, hoje, custosFixos);
  const lotes = lotesDoMotor(dados.remessas, linhasDaPlanilha, titulos);
  const movimentos: MovimentoDaLinha[] = dados.linhas.map(movimentoDaLinha);
  const pendentes = movimentos.filter((m) => !m.linha.conciliada && !m.linha.ignorada);

  // A cauda do histórico (decisão 211, A6), antes dos títulos: a linha da
  // cauda do mesmo dia e do mesmo valor é dela — um pagamento de job do 3T
  // não vira baixa de um título do 4T de mesmo valor. A baixa feita à mão
  // (passo 1) continua na frente.
  const cauda = dados.historico ?? [];
  // 04/12/2026: temBaixa e daRegra rodavam O(movimentos × lançamentos) e
  // O(movimentos × regras × tamanho do padrão) por renderização da aba. O
  // índice e os padrões pré-normalizados derrubam para O(1) por movimento.
  const lancsChave = new Set<string>();
  for (const l of dados.lancamentos) lancsChave.add(`${l.data}|${Math.round(l.valor * 100)}`);
  const temBaixa = (m: MovimentoDaLinha) => lancsChave.has(`${m.data}|${Math.round(m.valor * 100)}`);
  // A linha que uma regra do extrato descreve (a tarifa, a aplicação e o
  // resgate automáticos) é do banco, não de um job: em 27/10/2026 uma
  // aplicação de R$ 11.000 casou com dois pagamentos de um job do mesmo dia
  // que somavam o mesmo valor.
  const padroesNorm = dados.regras.map((g) => normalizar(g.padrao));
  const daRegra = (m: MovimentoDaLinha) => {
    const h = normalizar(m.historico);
    return padroesNorm.some((p) => h.startsWith(p));
  };
  const doDia = casarComHistorico(pendentes.filter((m) => !temBaixa(m) && !daRegra(m)), cauda, { soNoDia: true });
  const usadasDaCauda = new Set([...doDia.values()].flat());
  const agrupados = pagamentosAgrupados(pendentes.filter((m) => !doDia.has(m)), dados.lancamentos);
  const res = casar(pendentes.filter((m) => !doDia.has(m)), {
    titulos,
    lancamentos: dados.lancamentos,
    lotes,
    remessasBaixadas: [...dados.remessasBaixadas, ...agrupados],
    regras: dados.regras,
  });
  // Depois dos títulos: o que ficou sem par procura a cauda até 5 dias e
  // pelas somas do dia.
  const semPar = res.filter((r) => r.estado === "sem_par").map((r) => r.mov);
  const depois = casarComHistorico(semPar, cauda.filter((h) => !usadasDaCauda.has(h)), { janela: 0 });
  const doHistorico = new Map([...doDia, ...depois]);
  const porId = new Map(res.map((r) => [r.mov.id, r]));
  for (const [m, historicos] of doHistorico) {
    const um = historicos.length === 1;
    porId.set(m.id, {
      mov: m,
      estado: "historico",
      confianca: "alta",
      candidatos: [],
      historicos,
      motivo: um
        ? `A linha do histórico de ${diaMes(historicos[0].data)} com o mesmo valor.`
        : `${historicos.length} linhas do histórico de ${diaMes(historicos[0].data)} que somam o valor do banco.`,
    });
  }
  // Por último, as previsões da planilha (decisão 232): o que ainda ficou sem
  // par procura a previsão de mesmo valor NO DIA (decisão 254; antes, até 10
  // dias antes da data prevista e sem limite depois). A previsão de outra
  // data não se perde: a pessoa muda a data dela ou a escolhe na linha. O
  // título do sistema vem antes. Só se resolve sozinha a previsão única desse
  // valor no dia; com outra igual, pede conferência. A linha do banco até o
  // dia da planilha não é previsão: a planilha já a teria como realizada.
  const previsoes = dados.previsoes ?? [];
  if (previsoes.length) {
    const desde = dados.previsoesDesde ?? "";
    const aindaSemPar = semPar.filter((m) => !depois.has(m) && m.data > desde);
    for (const [m, historicos] of casarComHistorico(aindaSemPar, previsoes, { soNoDia: true })) {
      const um = historicos.length === 1;
      const iguais = previsoes.filter(
        (h) => Math.round(h.valor * 100) === Math.round(m.valor * 100) && h.data === m.data,
      ).length;
      porId.set(m.id, {
        mov: m,
        estado: "historico",
        confianca: um && iguais === 1 ? "alta" : "media",
        candidatos: [],
        historicos,
        motivo: um
          ? `A previsão da planilha para ${diaMes(historicos[0].data)}, com o mesmo valor${iguais > 1 ? `; há ${iguais} previsões desse valor em aberto, confira` : ""}.`
          : `${historicos.length} previsões da planilha de ${diaMes(historicos[0].data)} que somam o valor do banco.`,
      });
    }
  }
  const regras = regrasPorId(dados.regras);
  const resultados: ResultadoDaLinha[] = movimentos.map((m) => {
    const r = porId.get(m.id);
    return r ? { ...r, resolvido: null } : { mov: m, estado: "sem_par", candidatos: [], resolvido: resolucaoDaLinha(m.linha, regras) };
  });
  // O grupo da remessa (passo 1c) usa as baixas que junta.
  const usados = new Set(
    res.flatMap((r) => (r.lancamento ? [r.lancamento.id, ...((r.lancamento as Partial<RemessaBaixada>).membros ?? [])] : [])),
  );
  const naoApareceu = dados.lancamentos.filter((l) => !usados.has(l.id) && diaCoberto(l.data, dados.periodos));
  return {
    resultados,
    titulos: new Map(titulos.map((t) => [t.id, t])),
    lancamentos: new Map([...dados.lancamentos, ...dados.remessasBaixadas, ...agrupados].map((l) => [l.id, l])),
    naoApareceu,
  };
}

/**
 * O ⚠ da coluna Banco do Extrato (decisão 202; o `alertasDoExtrato` do
 * protótipo, `main.jsx`): a baixa feita à mão que não bate com a linha do
 * banco (passo 1b) e a que falta num dia que o extrato já cobre por inteiro.
 * Por id de lançamento — todos os que a linha do Extrato junta (a baixa e os
 * juros, as partes da guia). Não precisa dos títulos: os dois casos vêm
 * antes deles no motor.
 */
export function alertasDoExtrato(
  dados: Pick<DadosDaAbaBanco, "linhas" | "lancamentos" | "remessasBaixadas" | "remessas" | "regras" | "periodos">,
  contaId: string,
  hoje: string,
): Record<string, string> {
  const { resultados, naoApareceu, lancamentos } = conciliarConta(dados, [], contaId, {}, hoje);
  const alertas: Record<string, string> = {};
  for (const r of resultados) {
    if (r.resolvido || r.estado !== "divergencia" || !r.lancamento) continue;
    const l = lancamentos.get(r.lancamento.id);
    for (const id of l?.ids ?? [r.lancamento.id]) alertas[id] = `Não bate com o banco. ${r.motivo ?? ""}`.trim();
  }
  const ate = dados.periodos
    .map((p) => diaCompleto(p))
    .filter((d): d is string => !!d)
    .sort()
    .pop();
  if (ate) {
    for (const l of naoApareceu) {
      for (const id of l.ids) {
        alertas[id] = `Não está no extrato do banco até ${diaMes(ate)}: paga em outra conta, com a data errada ou não paga.`;
      }
    }
  }
  return alertas;
}

// ---------------------------------------------------------------------------
// As seções
// ---------------------------------------------------------------------------

export interface SecoesDoBanco {
  divergencia: ResultadoDaLinha[];
  manual: ResultadoDaLinha[];
  alta: ResultadoDaLinha[];
  conferir: ResultadoDaLinha[];
  /** Os grupos de linhas iguais com mais títulos que linhas (em Conferir). */
  grupos: GrupoDeIguais<MovimentoDaLinha>[];
  soma: ResultadoDaLinha[];
  par: ResultadoDaLinha[];
  regra: ResultadoDaLinha[];
  /** A cauda do histórico da planilha (A6). */
  historico: ResultadoDaLinha[];
  /** A linha entre CNPJs, reconhecida depois de tudo o mais (decisão 230). */
  mutuo: ResultadoDaLinha[];
  /** O PIX de quem tem cadastro de empresa de fora (decisão 231). */
  empresaDeFora: ResultadoDaLinha[];
  sem: ResultadoDaLinha[];
  conciliados: ResultadoDaLinha[];
}

const comCentro = (t: TituloDoMotor | null | undefined) => !!t?.centro;

/** As seções na ordem do protótipo (`AbaBancoRecomendada`). */
export function secoesDoBanco(resultados: ResultadoDaLinha[]): SecoesDoBanco {
  const pend = resultados.filter((r) => !r.resolvido);
  const resolvidos = resultados.filter((r) => r.resolvido);
  // Linhas iguais do banco (mesmo dia, mesmo valor) com títulos empatados
  // viram um grupo só: qual linha fica com qual título não muda o Extrato.
  const grupos = gruposDeIguais(pend) as GrupoDeIguais<MovimentoDaLinha>[];
  const nosGrupos = new Set(grupos.flatMap((g) => g.linhas.map((r) => r.mov.id)));
  const prontoSugestao = (r: ResultadoDaLinha) => r.estado === "sugestao" && r.confianca === "alta" && comCentro(r.titulo);
  const prontaSoma = (r: ResultadoDaLinha) =>
    r.estado === "combinacao" && r.confianca === "alta" && (r.titulos ?? []).every((t) => comCentro(t));
  return {
    divergencia: pend.filter((r) => r.estado === "divergencia"),
    // A baixa feita à mão que bate com o banco aparece sempre, conciliada
    // sozinha ou não (Tiago, 21/10/2026).
    manual: resultados.filter((r) => (!r.resolvido && r.estado === "ja_lancado") || r.resolvido?.ligados),
    alta: pend.filter((r) => prontoSugestao(r) || prontaSoma(r)),
    conferir: pend.filter(
      (r) => !nosGrupos.has(r.mov.id) && ((r.estado === "sugestao" && !prontoSugestao(r)) || r.estado === "diferenca"),
    ),
    grupos,
    soma: pend.filter((r) => r.estado === "soma" || (r.estado === "combinacao" && !prontaSoma(r))),
    par: pend.filter((r) => r.estado === "par"),
    regra: pend.filter((r) => r.estado === "regra"),
    historico: pend.filter((r) => r.estado === "historico"),
    mutuo: [],
    empresaDeFora: [],
    sem: pend.filter((r) => r.estado === "sem_par"),
    conciliados: resolvidos.filter((r) => !r.resolvido?.ligados),
  };
}


// ---------------------------------------------------------------------------
// As ações: o que cada título leva à baixa e à conciliação (decisão 200)
// ---------------------------------------------------------------------------

/** O documento de um título, como `conciliar_linha_pelos_documentos` o
 *  procura na conta da linha depois da baixa. */
export type DocumentoDoTitulo = {
  tipo: "pp" | "avulsa" | "titulo_receber" | "desembolso" | "devolucao_verba" | "fatura" | "imposto" | "transferencia";
  id: string;
};

export function documentoDaLinha(l: Linha): DocumentoDoTitulo | null {
  switch (l.lado) {
    case "pagar":
      switch (l.t.origem) {
        case "pp":
          return { tipo: "pp", id: l.t.id };
        case "avulso":
        case "recorrencia":
        case "folha":
          return { tipo: "avulsa", id: l.t.id };
        case "desembolso":
          return { tipo: "desembolso", id: l.t.id };
        case "fatura_cartao":
          return { tipo: "fatura", id: l.t.id };
        case "pp_devolucao_verba":
          return { tipo: "devolucao_verba", id: l.t.id };
        default:
          return null;
      }
    case "receber":
      return l.origem === "nf"
        ? { tipo: "titulo_receber", id: l.t.id }
        : l.t.conta_avulsa_id
          ? { tipo: "avulsa", id: l.t.conta_avulsa_id }
          : null;
    case "transferencia":
      return { tipo: "transferencia", id: l.t.id };
    case "imposto":
      return { tipo: "imposto", id: l.t.id };
  }
}

/** O item da baixa em lote do título, para o "Baixar e conciliar" de um
 *  clique; `null` quando ele não vai pelo lote (desembolso, fatura,
 *  estorno de verba, transferência, o imposto sem guia, o título sem
 *  centro completo) — esses abrem a baixa de um por um. */
export function itemDoLote(l: Linha): EntradaDaBaixaEmLote["itens"][number] | null {
  const t = l.lote;
  if (!t || l.motivoForaDoLote !== null) return null;
  if (t.tipo === "imposto") {
    if (!t.imposto.guiaPath) return null;
    return {
      chave: t.chave,
      rotulo: t.titulo.slice(0, 200),
      alvo: t.alvo,
      aberto: r2(t.aberto),
      centro: null,
      imposto: { multa_juros: 0, guia_path: null, comprovante_path: "" },
    };
  }
  if (!t.centroDeCusto) return null;
  return { chave: t.chave, rotulo: t.titulo.slice(0, 200), alvo: t.alvo, aberto: r2(t.aberto), centro: t.centroDeCusto, imposto: null };
}

/** O banco pagou menos que o título e nenhuma retenção explica: a baixa
 *  aberta pela linha começa parcial com o valor do banco. Só onde há baixa
 *  parcial (PP, avulso, recorrência, nota e recebimento avulso) e o título
 *  não tem retenção da aprovação (aí o líquido já é o do banco). */
export function parcialPeloBanco(
  r: Pick<ResultadoDaLinha, "mov" | "retencaoAliquotas">,
  t: Pick<TituloDoMotor, "liquido" | "retencao" | "origem">,
): number | null {
  const banco = r2(Math.abs(r.mov.valor));
  if (r.retencaoAliquotas || (t.retencao ?? 0) > 0) return null;
  if (!["pp", "avulso", "recorrencia", "nf", "recebimento_avulso", "folha"].includes(t.origem)) return null;
  return banco < t.liquido - 0.004 ? banco : null;
}
