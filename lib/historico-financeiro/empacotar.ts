/**
 * Do padronizado (E2) ao pacote de carga (A1, decisão 211): as linhas de cada
 * tabela na ordem de `COLUNAS_DO_PACOTE`, o rateio lido das células das abas
 * Gerencial e os saldos da planilha no fim de cada mês. Funções puras; quem
 * lê e escreve os arquivos é `scripts/historico-financeiro/empacotar.ts`.
 */
import { indiceDaColuna } from "./csv";
import { COLUNAS_DO_PACOTE, type TabelaDoPacote, type ValorDoPacote } from "./pacote";
import { REGIONAIS_DA_CALIFORNIA, REGIONAIS_DA_CMH, normalizarTexto } from "./regras";

/** Uma linha de CSV do padronizado ou da validação, pelo nome da coluna. */
export type LinhaLida = Record<string, string>;

const texto = (v: string | undefined): string | null => (v !== undefined && v.trim() !== "" ? v : null);
const numero = (v: string | undefined): number | null => (v !== undefined && v.trim() !== "" ? Number(v) : null);

function emOrdem(tabela: TabelaDoPacote, valores: Record<string, ValorDoPacote>): ValorDoPacote[] {
  return COLUNAS_DO_PACOTE[tabela].map((c) => {
    if (!(c.nome in valores)) throw new Error(`Falta a coluna "${c.nome}" na tabela ${tabela}.`);
    return valores[c.nome];
  });
}

/** O movimento com sinal, como no extrato: o que entra é positivo, o que sai é negativo. */
export function linhaDeMovimento(m: LinhaLida): ValorDoPacote[] {
  const valor = Number(m.valor);
  // O padronizado escreve o subtipo com o tipo na frente ("02.999"); o cadastro guarda só "999".
  const subtipo = texto(m.plano_subtipo)?.split(".").pop() ?? null;
  return emOrdem("movimentos", {
    conta: m.conta,
    data: m.data,
    valor: m.natureza === "entrada" ? valor : -valor,
    credito_planilha: numero(m.credito_planilha),
    debito_planilha: numero(m.debito_planilha),
    classe: m.classe,
    empresa: texto(m.empresa),
    sigla_planilha: texto(m.sigla_planilha),
    grupo: texto(m.grupo),
    cod: texto(m.cod),
    competencia_trimestre: numero(m.competencia_trimestre),
    competencia_ano: numero(m.competencia_ano),
    plano_tipo: texto(m.plano_tipo),
    plano_subtipo: subtipo,
    regional: texto(m.regional),
    regional_todas: m.regional_todas === "sim",
    regional_planilha: texto(m.regional_planilha),
    job_chave: texto(m.job_id),
    job_nome: texto(m.job_nome),
    job_coluna: texto(m.job_achado_em),
    tipo_planilha: texto(m.tipo_planilha),
    descricao: texto(m.descricao),
    fornecedor: texto(m.fornecedor),
    parcela: texto(m.parcela),
    documento: texto(m.documento),
    observacao: texto(m.observacao),
    contrapartida: texto(m.contrapartida),
    coluna_jobs: texto(m.coluna_jobs),
    coluna_evento: texto(m.coluna_evento),
    coluna_reg: texto(m.coluna_reg),
    coluna_reg_cmh: texto(m.coluna_reg_cmh),
    dre_extra: texto(m.dre_extra),
    ano_comp: texto(m.ano_comp),
    aba: m.aba,
    linha: Number(m.linha),
    digital: m.digital,
  });
}

export function linhaDeNota(n: LinhaLida): ValorDoPacote[] {
  return emOrdem("notas", {
    empresa: n.empresa,
    empresa_por: texto(n.empresa_por),
    estabelecimento: n.estabelecimento,
    numero: n.numero,
    situacao: n.situacao,
    classe: n.classe,
    emissao: texto(n.emissao),
    competencia_trimestre: numero(n.competencia_trimestre),
    competencia_ano: numero(n.competencia_ano),
    vencimento: texto(n.vencimento),
    recebimento: texto(n.recebimento),
    valor: numero(n.valor),
    deducao: numero(n.deducao),
    valor_tributavel: numero(n.valor_tributavel),
    iss: numero(n.iss),
    pis: numero(n.pis),
    cofins: numero(n.cofins),
    csll: numero(n.csll),
    ir: numero(n.ir),
    adicional_ir: numero(n.adicional_ir),
    retencoes: numero(n.retencoes),
    total_impostos: numero(n.total_impostos),
    job_chave: texto(n.job_id),
    job_nome: texto(n.job_nome),
    coluna_job: texto(n.coluna_job),
    cliente: texto(n.cliente),
    municipio: texto(n.municipio),
    cnae: texto(n.cnae),
    obs: texto(n.obs),
    observacao: texto(n.observacao),
    aba: n.aba,
    linha: Number(n.linha),
  });
}

/**
 * O job vai para a cauda (A6): até o 3T de 2026, ou de ano anterior, e fora
 * do sistema (sem `job_sistema` no de-para). Os jobs do 4T e os que existem
 * no sistema seguem pelo sistema depois do corte.
 */
export function jobDaCauda(j: LinhaLida): boolean {
  if (j.job_sistema) return false;
  const ano = Number(j.ano);
  const tri = Number((j.trimestre || "").replace(/T$/, ""));
  if (!ano) return false;
  if (ano < 2026) return true;
  return ano === 2026 && tri >= 1 && tri <= 3;
}

/** O empréstimo só entra depois de aparecer no extrato. As devoluções de 20 e
 *  21/10 entraram primeiro; as duas que a planilha punha em 25/10 aparecem no
 *  extrato da California Santander em 28/10 (extrato de 31/10), principal mais
 *  juros, e a planilha de 01/11 já as tem em 28/10. */
const EMPRESTIMO_NO_EXTRATO_ATE = "2026-10-28";

/**
 * O movimento depois do corte que vai para a cauda: o do job da cauda
 * (`jobDaCauda`) e, sem job, o do DRE com competência até o 3T de 2026 ou de
 * ano anterior — a folha de setembro, os impostos, os custos fixos, as contas
 * avulsas e as devoluções de empréstimo pagos em outubro (Tiago, 30/10/2026:
 * "no sistema ficam só os do 4T"). Ficam de fora o mútuo, que tem função
 * própria, a transferência, o estorno e o que não tem competência.
 *
 * Sem job, o 4T também entra: o histórico vai até o extrato de cada conta
 * (Tiago, 02/11/2026), e o que já foi pago pelo sistema sai pela lista do só
 * DRE (`separarCaudaESoDre`).
 */
export function movimentoDaCauda(m: LinhaLida, jobsDaCauda: ReadonlySet<string>): boolean {
  if (m.job_id) return jobsDaCauda.has(m.job_id);
  if (m.classe !== "dre" || m.grupo === "MÚTUO INT") return false;
  if (m.grupo === "EMP" && (!m.data || m.data > EMPRESTIMO_NO_EXTRATO_ATE)) return false;
  const ano = Number(m.competencia_ano);
  const tri = Number(m.competencia_trimestre);
  if (!ano || !tri) return false;
  return ano < 2026 || (ano === 2026 && tri >= 1 && tri <= 4);
}

/** O código de PP do sistema citado na linha (PP-00340 vem como "PP00340"); a numeração antiga da planilha começa em 19.000. */
const PP_NA_LINHA = /PP[\s\-_]*0*(\d{2,5})/i;
const ULTIMO_CODIGO_DO_SISTEMA = 9999;

export function temPPDoSistema(m: LinhaLida): boolean {
  const achado = PP_NA_LINHA.exec([m.descricao, m.documento, m.observacao, m.coluna_evento].filter(Boolean).join(" "));
  return achado !== null && Number(achado[1]) <= ULTIMO_CODIGO_DO_SISTEMA;
}

/**
 * O pagamento de job do 4T de 2026 que o sistema não registra vai para a cauda
 * (Tiago, 30/11/2026: "Sim, levar"): a linha de custo operacional sem PP do
 * sistema, ou de job que só existe na planilha (decisão 276). Antes ficava no
 * só DRE: contava no resultado e não no saldo, e o ajuste de abertura do
 * Extrato carregava a diferença. O que o sistema já pagou continua no só DRE,
 * pela lista (`separarCaudaESoDre`).
 */
export function pagamentoDeJobForaDoSistema(m: LinhaLida, job: LinhaLida | undefined): boolean {
  if (!job || m.classe !== "dre" || m.grupo !== "CO") return false;
  if (Number(m.competencia_ano) !== 2026 || Number(m.competencia_trimestre) !== 4) return false;
  return !job.job_sistema || !temPPDoSistema(m);
}

/** Até que dia cada conta tem extrato. A conta sem extrato usa o `padrao`. */
export type CortesDoExtrato = { padrao: string; contas: Readonly<Record<string, string>> };

/** A linha depois do extrato da conta fica para a rodada seguinte: não há banco com que bater. */
export function dentroDoCorte(m: LinhaLida, cortes: CortesDoExtrato): boolean {
  return m.data <= (cortes.contas[m.conta] ?? cortes.padrao);
}

/**
 * Separa a cauda do só DRE. O só DRE são as linhas já pagas pelo sistema (a PP
 * baixada, a tarifa lançada pela regra): a lista vem da conferência com o
 * banco, e não de uma regra da planilha. Elas saem da cauda, ou contariam duas
 * vezes no saldo, mesmo quando a planilha põe a linha em outro job: quem manda
 * é a baixa. A linha que falta na planilha para o pacote. Com os jobs, leva
 * também o pagamento de job do 4T que o sistema não registra
 * (`pagamentoDeJobForaDoSistema`).
 */
export function separarCaudaESoDre(
  movimentos: readonly LinhaLida[],
  ids: ReadonlySet<string>,
  jobsDaCauda: ReadonlySet<string>,
  jobs?: ReadonlyMap<string, LinhaLida>,
  naCaudaDecididas: ReadonlySet<string> = new Set(Object.keys(LINHAS_NA_CAUDA_DECIDIDAS)),
): { cauda: LinhaLida[]; soDre: LinhaLida[] } {
  const naLista = movimentos.filter((m) => ids.has(m.id));
  if (naLista.length !== ids.size) {
    throw new Error(`A lista traz ${ids.size} linhas e a planilha tem ${naLista.length} delas.`);
  }
  const decidida = (m: LinhaLida) => !!m.digital && naCaudaDecididas.has(m.digital);
  const daCauda = (m: LinhaLida) =>
    movimentoDaCauda(m, jobsDaCauda) || (jobs !== undefined && !!m.job_id && pagamentoDeJobForaDoSistema(m, jobs.get(m.job_id)));
  return {
    cauda: movimentos.filter((m) => decidida(m) || (!ids.has(m.id) && daCauda(m))),
    soDre: naLista.filter((m) => !decidida(m)),
  };
}

/**
 * Linhas da planilha decididas para a cauda pela digital, mesmo estando na lista do só DRE.
 * NFs 6222 e 6233 (Tiago, 30/11/2026, "Cauda agora, título depois"): NF de vários jobs, que o
 * sistema ainda não registra. O recebimento conta no Extrato pela cauda; quando a NF entrar
 * como título, a baixa se liga a esta linha e não conta duas vezes. O DRE não muda (as duas
 * cargas contam nele). Se a digital sumir da planilha, o empacotamento avisa.
 *
 * Pagamentos do 3T sem PP do sistema, pagos por fora em outubro, de jobs que passaram a existir no
 * sistema depois (Tiago, 30/11/2026, "Levar para a cauda", como o 4T de `pagamentoDeJobForaDoSistema`).
 * Só as linhas que o banco prova, dia a dia: o dia que já fecha com a linha fora do Extrato não
 * leva a linha (em 20/10, por exemplo, R$ 60,7 mil do 3T sem PP já aparecem no Extrato por outro
 * caminho), por isso a lista e não uma regra pelo Tipo.
 */
const NF_DE_VARIOS_JOBS = "NF de vários jobs sem caminho no sistema: cauda agora, título depois (Tiago, 30/11/2026)";
const PAGO_POR_FORA_NO_3T = "pagamento do 3T sem PP, pago por fora em outubro, de job que hoje existe no sistema (Tiago, 30/11/2026)";
const SEM_PP_NO_SISTEMA = "pagamento de outubro feito pelo banco, sem PP no sistema (Tiago, 01/12/2026)";
const CENTAVOS_RECEBIDOS = "recebimento de centavos de outubro, sem lançamento no sistema (Tiago, 01/12/2026)";
export const LINHAS_NA_CAUDA_DECIDIDAS: Readonly<Record<string, string>> = {
  // NF 6222, BB California 23/10/2026, a parte do 4T (linhas 44243 e 44247 a 44251 na planilha de 29/11).
  "445e20fea44f7588": `NF 6222 · ${NF_DE_VARIOS_JOBS}`,
  d3d0c0ad46874c24: `NF 6222 · ${NF_DE_VARIOS_JOBS}`,
  "0dd2aaf94327516b": `NF 6222 · ${NF_DE_VARIOS_JOBS}`,
  "70ad806c5c176818": `NF 6222 · ${NF_DE_VARIOS_JOBS}`,
  a6b2f185725ee1b5: `NF 6222 · ${NF_DE_VARIOS_JOBS}`,
  "9ca5839329165d57": `NF 6222 · ${NF_DE_VARIOS_JOBS}`,
  // NF 6233, BB California 29/10/2026, a parte do 4T (linha 44262).
  c148914490732133: `NF 6233 · ${NF_DE_VARIOS_JOBS}`,
  // Santander GoCrazy, jobs WSL Challenger (01, 08 e 14/10; linhas 3971, 3972, 4002, 4003, 4022, 4023,
  // 4039 e 4040 na planilha de 29/11): R$ 18.678,14.
  de893189ee21c36c: PAGO_POR_FORA_NO_3T,
  "1b67c74cef4e14da": PAGO_POR_FORA_NO_3T,
  acf72a61a006f5b0: PAGO_POR_FORA_NO_3T,
  "7d498c38ed7b8706": PAGO_POR_FORA_NO_3T,
  "8a785fe6babf4e45": PAGO_POR_FORA_NO_3T,
  cb5da599c0953fd3: PAGO_POR_FORA_NO_3T,
  "46d0cb7aa3a6b902": PAGO_POR_FORA_NO_3T,
  "1bd88948c7fb3dc8": PAGO_POR_FORA_NO_3T,
  // California Santander (08, 14, 16 e 28/10; linhas 56843, 56642, 56727, 56728, 57267, 57263, 57380
  // e 58094): R$ 32.741,12.
  "206293ac192e6371": PAGO_POR_FORA_NO_3T,
  "7ae7cdd4348876ed": PAGO_POR_FORA_NO_3T,
  "7543bed15190b836": PAGO_POR_FORA_NO_3T,
  b5a39b1bcd4d7bb1: PAGO_POR_FORA_NO_3T,
  dcb6dec4fc246f0f: PAGO_POR_FORA_NO_3T,
  bbbdb97209bb449c: PAGO_POR_FORA_NO_3T,
  fb5e9f9595703b2b: PAGO_POR_FORA_NO_3T,
  "976668336b4f9071": PAGO_POR_FORA_NO_3T,
  // California Santander 05/10, linha 56555 (PP de código antigo, job do 3T): R$ 688,19. A PP-642, do
  // mesmo dia, foi aprovada e baixada pelo histórico; esta não tem PP no sistema (Tiago, 01/12/2026).
  ec8f6c234805c004: PAGO_POR_FORA_NO_3T,
  // California Santander, pagamentos de outubro que o banco fez e o sistema não tem como PP (Tiago,
  // 01/12/2026). Estavam no só DRE porque o sistema tinha, no mesmo dia, um lançamento de mesmo valor
  // de outra coisa; o dia a dia banco × Extrato mostrou que são pagamentos à parte.
  // 08/10, PPs de código antigo de jobs do 4T (linhas 57019, 57030 e 57037): 3 × R$ 4.000,00.
  "0d42e420ebb525f5": SEM_PP_NO_SISTEMA,
  "062a3bf5cc0bde8f": SEM_PP_NO_SISTEMA,
  "0a2fc5d1cacf9185": SEM_PP_NO_SISTEMA,
  // 08/10, despesas do Bees Bootcamp sem PP (linhas 57093 e 57095): R$ 500,00 e R$ 250,00.
  d195b0648c6bb102: SEM_PP_NO_SISTEMA,
  "6c2034c4420f5736": SEM_PP_NO_SISTEMA,
  // 19/10, verba de alimentação do Deezer Sessions sem PP (linha 57403): R$ 150,00.
  c565497c9164fb01: SEM_PP_NO_SISTEMA,
  // 21/10, PP-00157 cancelada no sistema e paga pelo banco no lote de R$ 48.450,00 (linha 57902): R$ 5.000,00.
  "8a88aba87702b5cc": SEM_PP_NO_SISTEMA,
  // 28/10, a PP-00571 paga duas vezes pelo banco (28/10 e 11/11, os mesmos galões); o sistema baixou a de
  // 11/11, e esta fica como saída real (linha 58106): R$ 75,00.
  "7c0c73fbdf7b738d": "pagamento em dobro da PP-00571, o primeiro dos dois PIX (Tiago, 01/12/2026)",
  // 20/10, o lote do dia: com a PP-00103 em duas metades (20/10 e 09/11), o dia fecha no centavo só com
  // estas linhas pagas pelo banco sem PP no sistema (combinação única; as linhas 57875, 57552 e 57878
  // não saíram nesse dia e ficam no só DRE).
  // Influenciadores de job do 3T (linhas 57516, 57517, 57549 e 57548): R$ 19.000,00.
  cef22b39a490d518: SEM_PP_NO_SISTEMA,
  "1462bfe852732925": SEM_PP_NO_SISTEMA,
  bd473204a2e36c43: SEM_PP_NO_SISTEMA,
  "9ff28a915c1aa0c9": SEM_PP_NO_SISTEMA,
  // PPs de código antigo de jobs do 4T (linhas 57719 e 57771): R$ 6.500,00 e R$ 300,00.
  "4a805cb621bb3bb2": SEM_PP_NO_SISTEMA,
  "990a91c0381e9670": SEM_PP_NO_SISTEMA,
  // Despesas de jobs do 3T sem PP (linhas 57527, 57544 e 57558): R$ 3.475,00, R$ 700,00 e R$ 694,53.
  "8a33a2cf35a406f4": SEM_PP_NO_SISTEMA,
  "70b2a6bebe815f87": SEM_PP_NO_SISTEMA,
  "745b0088c9088d1b": SEM_PP_NO_SISTEMA,
  // Insumos do Trident Festa Debut (linha 57747): R$ 6.000,00, a segunda metade da PP-01166, baixada pelo
  // histórico e ligada a esta linha (Tiago, 01/12/2026: "Pelas PPs").
  "0c317d7072538fe9": "segunda metade da PP-01166, paga em 20/10 e ligada à baixa (Tiago, 01/12/2026)",
  // 01/10, NF 5903 (linha 56126): a baixa de R$ 100.000,00 está ligada às quatro linhas da nota; com três
  // na cauda e esta no só DRE, faltavam R$ 25.000,00 no Extrato. A nota inteira fica na cauda.
  a0a55fff93e1b718: "NF 5903: a nota inteira na cauda, com a baixa ligada às quatro linhas (Tiago, 01/12/2026)",
  // A PP-00077: em 08/10 o PIX foi para a chave de outro fornecedor, que devolveu em 15/10; a PP foi paga de
  // novo em 20/10, e a baixa do sistema é essa. A saída e a volta (linhas 56731 e 57355) se anulam no DRE.
  "4fc636320a61f66f": "PIX da PP-00077 enviado à chave errada em 08/10 (Tiago, 01/12/2026)",
  "5e45f43785fab0f1": "devolução, em 15/10, do PIX da PP-00077 enviado à chave errada (Tiago, 01/12/2026)",
  // Os 28 recebimentos de centavos do mesmo pagador, de 01 a 30/10: R$ 132,42.
  "7f4440721033079f": CENTAVOS_RECEBIDOS,
  bd6b92b6540ada49: CENTAVOS_RECEBIDOS,
  d8e81b723c2b3d62: CENTAVOS_RECEBIDOS,
  "4680183ca6e2f53f": CENTAVOS_RECEBIDOS,
  "7f220da2d8faaafa": CENTAVOS_RECEBIDOS,
  "8552d665bc535f60": CENTAVOS_RECEBIDOS,
  "489f83085d536231": CENTAVOS_RECEBIDOS,
  ab92e00ed88e9716: CENTAVOS_RECEBIDOS,
  e7226b62d5325c2c: CENTAVOS_RECEBIDOS,
  d541104281f9a1f7: CENTAVOS_RECEBIDOS,
  c7f0ee2007f3c420: CENTAVOS_RECEBIDOS,
  "01277e1c8fbe8896": CENTAVOS_RECEBIDOS,
  dde2e32774e304bb: CENTAVOS_RECEBIDOS,
  "089edf6cfdc2f398": CENTAVOS_RECEBIDOS,
  "70e24165fd172d27": CENTAVOS_RECEBIDOS,
  "68ee43b5d6df9f8a": CENTAVOS_RECEBIDOS,
  "1a3f3b0bc651a086": CENTAVOS_RECEBIDOS,
  cf6358453dc0065f: CENTAVOS_RECEBIDOS,
  d63a0bcd2359fc15: CENTAVOS_RECEBIDOS,
  "29aadf493824a746": CENTAVOS_RECEBIDOS,
  e91da28ca58953da: CENTAVOS_RECEBIDOS,
  bfb3d59a99df4ced: CENTAVOS_RECEBIDOS,
  "97e3f51cfe6aa21a": CENTAVOS_RECEBIDOS,
  "61f93ca7060161fa": CENTAVOS_RECEBIDOS,
  "4dd99c2c858af07c": CENTAVOS_RECEBIDOS,
  "14888eb5a3b9b2b4": CENTAVOS_RECEBIDOS,
  cd75af88403b2097: CENTAVOS_RECEBIDOS,
  eb0fb57c2edfa659: CENTAVOS_RECEBIDOS,
  // NF 147 de Fortaleza (California Santander 27/10, linha 58061 na planilha de 29/11): a metade do 4T.
  // A outra metade (58059) e o ISS retido (58060, 58062) estão na cauda; a nota inteira fica num lugar
  // só, e a baixa dela, ligada às quatro linhas, não conta duas vezes (Tiago, 30/11/2026).
  "880a71c6b766c9b4": "NF 147 de Fortaleza: a nota inteira na cauda, com a outra metade e o ISS retido (30/11/2026)",
};

export function linhaDeJob(j: LinhaLida): ValorDoPacote[] {
  return emOrdem("jobs", {
    chave: j.id,
    nome: j.nome,
    empresa: j.empresa,
    aba: j.aba,
    linha: Number(j.linha),
    ano: Number(j.ano),
    trimestre: texto(j.trimestre),
    projeto: texto(j.projeto),
    cliente_sigla: texto(j.cliente_sistema),
    cliente_planilha: texto(j.cliente),
    marca: texto(j.marca_sistema),
    marca_planilha: texto(j.marca),
    servico: texto(j.servico_sistema),
    servico_planilha: texto(j.servico),
    gp: texto(j.gp),
    data_inicio: texto(j.data_inicio),
    regional: texto(j.regional),
    regional_todas: j.regional_por === "todas (rateio)",
    regional_planilha: texto(j.regional_planilha),
    regional_por: texto(j.regional_por),
    marcador: texto(j.marcador),
    status_planilha: texto(j.status),
    codigo_antigo: texto(j.codigo_antigo),
    job_codigo: texto(j.job_sistema),
    fora_do_resultado: texto(j.fora_do_resultado),
    outras_abas: texto(j.outras_abas),
    rateio_regional: texto(j.rateio_regional),
    imposto_teorico_percentual: numero(j.imposto_teorico_percentual),
    fee_percentual: numero(j.fee_percentual),
    imposto_planilha_percentual: aliquotaDaPlanilha(j.planilha_imposto, j.planilha_receita),
  });
}

/** A alíquota do job na planilha: a coluna IMPOSTO ÷ a TOTAL RECEITA da aba Res. Jobs; nula sem receita. */
export function aliquotaDaPlanilha(imposto: string | undefined, receita: string | undefined): number | null {
  const i = numero(imposto);
  const r = numero(receita);
  if (i === null || r === null || !Number.isFinite(i) || !Number.isFinite(r) || r === 0) return null;
  return Math.round((i / r) * 1e10) / 1e10;
}

// ---------------------------------------------------------------- rateio

/**
 * Uma linha de percentuais de uma aba Gerencial: a linha dos valores e a do
 * cabeçalho com as regionais. Trimestre e grupos só quando a planilha usa a
 * linha num trimestre e em grupos certos (a linha 147 da Gerencial 24 vale
 * para o imobilizado e o PL do 4T 2024).
 */
export type FonteDoRateio = {
  ano: number;
  trimestre?: number;
  grupos?: readonly string[];
  empresa: "Agência California" | "CCH";
  aba: string;
  linha: number;
  cabecalho: number;
  colunas: string;
};

/** As linhas de percentual que as abas Gerencial usam, conferidas célula a célula (decisão 211). */
export const FONTES_DO_RATEIO: readonly FonteDoRateio[] = [
  { ano: 2022, empresa: "Agência California", aba: "Gerencial 22", linha: 127, cabecalho: 4, colunas: "EFGHIJ" },
  { ano: 2023, empresa: "Agência California", aba: "Gerencial 23", linha: 131, cabecalho: 4, colunas: "EFGHIJ" },
  { ano: 2023, empresa: "CCH", aba: "Gerencial 23 CMH", linha: 143, cabecalho: 4, colunas: "EFGHIJ" },
  { ano: 2024, empresa: "Agência California", aba: "Gerencial 24", linha: 135, cabecalho: 4, colunas: "EFGHIJ" },
  { ano: 2024, trimestre: 4, grupos: ["IMOB", "PL"], empresa: "Agência California", aba: "Gerencial 24", linha: 147, cabecalho: 4, colunas: "EFGHIJ" },
  { ano: 2024, empresa: "CCH", aba: "Gerencial 24 CMH", linha: 185, cabecalho: 4, colunas: "EFGHIJ" },
  { ano: 2025, empresa: "Agência California", aba: "Gerencial 25", linha: 224, cabecalho: 4, colunas: "EFGHIJ" },
  { ano: 2025, empresa: "CCH", aba: "Gerencial 25 CMH", linha: 245, cabecalho: 4, colunas: "EFGHIJ" },
  { ano: 2026, empresa: "Agência California", aba: "Gerencial 26", linha: 133, cabecalho: 4, colunas: "EFGHIJ" },
  { ano: 2026, empresa: "CCH", aba: "Gerencial 26", linha: 133, cabecalho: 132, colunas: "QR" },
];

/** A regional do cabeçalho no nome do cadastro, ou `null` se a coluna não é de regional. */
function regionalDoCabecalho(empresa: FonteDoRateio["empresa"], celula: string): string | null {
  const codigo = normalizarTexto(celula);
  if (empresa === "CCH") return REGIONAIS_DA_CMH[codigo] ?? null;
  return REGIONAIS_DA_CALIFORNIA.has(codigo) || codigo === "BH" ? codigo : null;
}

/**
 * As linhas do rateio de uma fonte. `linhasDaAba` é a aba do bruto (E1), pela
 * linha da planilha; a célula guarda a fração (0,265), e o pacote, o
 * percentual (26,5). Célula vazia fica de fora: a regional não recebeu rateio
 * naquele ano.
 */
export function linhasDoRateio(fonte: FonteDoRateio, linhasDaAba: ReadonlyMap<number, readonly string[]>): {
  linhas: ValorDoPacote[][];
  soma: number;
} {
  const cabecalho = linhasDaAba.get(fonte.cabecalho) ?? [];
  const valores = linhasDaAba.get(fonte.linha) ?? [];
  const linhas: ValorDoPacote[][] = [];
  let soma = 0;
  for (const letra of fonte.colunas) {
    const k = indiceDaColuna(letra);
    const regional = regionalDoCabecalho(fonte.empresa, cabecalho[k] ?? "");
    const fracao = numero(valores[k]);
    if (regional === null || fracao === null) continue;
    const percentual = Math.round(fracao * 1_000_000) / 10_000;
    soma += percentual;
    for (const grupo of fonte.grupos ?? [null]) {
      linhas.push(
        emOrdem("rateio", {
          ano: fonte.ano,
          trimestre: fonte.trimestre ?? null,
          empresa: fonte.empresa,
          grupo,
          regional,
          percentual,
          origem: `${fonte.aba}, linha ${fonte.linha}`,
        }),
      );
    }
  }
  return { linhas, soma: Math.round(soma * 10_000) / 10_000 };
}

// ---------------------------------------------------------------- saldos

const mesAnterior = (mes: string) => {
  const [a, m] = mes.split("-").map(Number);
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`;
};

/**
 * Os saldos de uma conta (linhas de `validacao/saldos.csv`, um mês por linha,
 * só os meses com movimento): o de abertura, no mês antes do período, e o de
 * cada mês do período. O de abertura é o último saldo da planilha até aquele
 * mês — sem movimento depois dele, o saldo não mudou. Conta sem nenhum mês
 * antes do período abre em zero e não leva linha de abertura.
 */
export function linhasDeSaldo(conta: string, meses: readonly LinhaLida[], de: string, ate: string): ValorDoPacote[][] {
  const mesDe = de.slice(0, 7);
  const mesAte = ate.slice(0, 7);
  const abertura = mesAnterior(mesDe);
  const ordenados = [...meses].sort((a, b) => a.mes.localeCompare(b.mes));
  const linhas: ValorDoPacote[][] = [];
  const antes = ordenados.filter((m) => m.mes <= abertura);
  const ultimo = antes[antes.length - 1];
  if (ultimo) {
    const saldo = numero(ultimo.saldo_planilha_fim_do_mes) ?? numero(ultimo.saldo_encadeado);
    if (saldo !== null) {
      linhas.push(emOrdem("saldos", { conta, mes: `${abertura}-01`, saldo_planilha: saldo, movimento: null, abertura: true }));
    }
  }
  for (const m of ordenados) {
    if (m.mes < mesDe || m.mes > mesAte) continue;
    linhas.push(
      emOrdem("saldos", {
        conta,
        mes: `${m.mes}-01`,
        saldo_planilha: numero(m.saldo_planilha_fim_do_mes),
        movimento: numero(m.movimento_padronizado) ?? 0,
        abertura: false,
      }),
    );
  }
  return linhas;
}
