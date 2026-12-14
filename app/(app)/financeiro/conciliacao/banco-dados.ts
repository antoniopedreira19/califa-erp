/**
 * Os dados da aba Banco da conciliação de uma conta (task 029, fase 3,
 * decisões 198 e 199): o extrato importado do banco e o que o motor de
 * correspondência precisa do lado do sistema.
 *
 * - **as linhas do banco**: as pendentes desde o início da conta (sem lançamento
 *   ligado e não ignoradas) e as resolvidas do período aberto, pela view
 *   `vw_extrato_linhas` (o `conciliada` calculado). Na Conciliação
 *   automática (10/12/2026, um dia por vez), as resolvidas vêm só do dia
 *   aberto, com o resumo dos outros dias; a tela pede cada dia quando a
 *   pessoa chega nele (`carregarLinhasDosDias`);
 * - **a última importação** (o cabeçalho, o saldo do banco e o dia em
 *   andamento) e os períodos de todas (os dias que o extrato cobre);
 * - **os lançamentos da conta ainda sem linha**, agrupados como o banco os
 *   mostra: a baixa e os juros dela (decisão 196), as partes de uma guia de
 *   imposto (decisão 141) e as baixas dos itens de uma remessa no mesmo dia
 *   são um débito só;
 * - **as remessas** da conta, para o passo 4 (a soma centavo a centavo);
 * - **as regras do histórico** ativas da conta e as de todas;
 * - **a cauda do histórico da planilha** (decisão 211, A6): os movimentos
 *   dos jobs até o 3T depois do início da conta, os ainda sem linha do
 *   banco para o motor e os ligados para a coluna No sistema.
 *
 * Os títulos em aberto vêm da leitura da aba Títulos
 * (`carregarTitulosDaConciliacao`), que a página lê junto.
 *
 * Duas rodadas de leituras em paralelo: a segunda depende das datas que a
 * primeira devolve (as linhas e os períodos importados).
 */

import type { createClient } from "@/lib/supabase/server";
import type { ConciliadaComo, ExtratoLinhaComSituacao, ResolucaoSozinha } from "@/lib/types";
import type { LancamentoDoMotor, RegraDoMotor } from "@/lib/conciliacao/motor";
import type { HistoricoDoMotor } from "@/lib/conciliacao/historico";
import { todasAsLinhas } from "@/lib/supabase/todas-as-linhas";
import type { ContextoDoMutuoNaConta, ParteDoMutuo } from "@/lib/financeiro/mutuo";
import { contextoDoMutuoNaConta } from "../mutuos/dados";
import { somaDias } from "@/lib/conciliacao/motor";
import { contaTemNumero } from "@/lib/conciliacao/ofx";
import { codigosDePp, eDeNfPaga, eDePpPaga, numerosDeNf } from "@/lib/conciliacao/planilha-de-titulo";
import { ehRetencao } from "@/lib/conciliacao/historico";
import { calcularSaldoAnterior } from "@/lib/calculos/saldo-conta";
import { diaIsoBr, formatDiaBr } from "@/lib/formatar-data-hora";
import { carregarValoresARecuperar, type ValorARecuperar } from "./a-recuperar-dados";

type Supabase = ReturnType<typeof createClient>;

const r2 = (n: number) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------------------
// Os tipos
// ---------------------------------------------------------------------------

export interface ImportacaoDoBanco {
  id: string;
  arquivo: string;
  bancoId: string | null;
  conta: string | null;
  inicio: string | null;
  fim: string | null;
  /** Quando o banco gerou o arquivo (DTSERVER), ISO. */
  geradoEm: string | null;
  /** O dia e a hora da geração em Brasília ("2026-10-20", "09:19"). */
  geradoDia: string | null;
  geradoHora: string | null;
  saldoBanco: number | null;
  saldoEm: string | null;
  movimentos: number;
  novos: number;
  importadaEm: string;
}

/** Uma linha do extrato do banco, como a aba a mostra. */
export interface LinhaDoBanco {
  id: string;
  digital: string;
  data: string;
  /** Com sinal: o que sai é negativo. */
  valor: number;
  historico: string;
  tipo: string | null;
  documento: string | null;
  ordem: number;
  conciliada: boolean;
  ignorada: { em: string; motivo: string | null } | null;
  resolvidaSozinha: ResolucaoSozinha | null;
  /** Alguém desfez: não se resolve mais sozinha (decisão 201). */
  semAuto: boolean;
  /** Já passou pela avaliação única da importação (decisão 201). */
  avaliada: boolean;
  /** Os lançamentos ligados (na conciliada). */
  ligados: Array<{ id: string; descricao: string; valor: number; origem: string }>;
  /** Como se conciliou (decisão 200). */
  conciliadaComo: ConciliadaComo | null;
  /** As linhas que se desfazem juntas. */
  grupo: string | null;
  /** As baixas que mudaram para a data do banco. */
  datasTrocadas: Array<{ id: string; de: string }>;
  /** A correção da baixa, quando a linha se conciliou corrigindo. */
  correcao: { de: number; para: number; motivo: string } | null;
  /** A regra que lançou a linha. */
  regraId: string | null;
  /** A transferência que a regra criou (a aplicação e o resgate, decisão 211, A5). */
  transferenciaId: string | null;
  /** A cauda do histórico ligada (na conciliada `como 'historico'`, A6). */
  historicos: Array<{
    id: string;
    valor: number;
    job: string | null;
    descricao: string | null;
    /** Para as colunas da fila (decisão 243). */
    fornecedor?: string | null;
    regional?: string | null;
    grupo?: string | null;
  }>;
}

/** O que a tela cancela para tirar uma baixa sem linha no banco: o tipo e o
 *  id que `cancelarBaixa` recebe (o imposto vai por `cancelarBaixaImposto`). */
export type CancelamentoDaBaixa = { tipo: "baixa" | "desembolso" | "pp_devolucao_verba" | "fatura_cartao" | "transferencia" | "imposto"; id: string };

/** As baixas de uma remessa no mesmo dia, juntas (o passo 1c do motor):
 *  `membros` são os ids, em `lancamentos`, dos débitos que o grupo junta. */
export type RemessaBaixada = LancamentoSemLinha & { membros: string[] };

/** Um débito ou crédito do sistema ainda sem linha do banco. */
export interface LancamentoSemLinha extends LancamentoDoMotor {
  /** Todos os lançamentos que ele junta (a baixa e os juros, as partes da
   *  guia, as baixas da remessa): a conciliação liga todos. */
  ids: string[];
  origem: string;
  fornecedor: string | null;
  /** A forma da baixa (a correção: a diferença vira juros só no boleto). */
  forma: string | null;
  /** A baixa de um documento só, que se corrige pela linha do banco
   *  (PP, avulsa e nota a receber; a remessa e a guia, não). */
  corrigivel: boolean;
  /** Como cancelar a baixa ("sem linha no banco"); `null` não se cancela
   *  por aqui (lançamento manual, estorno). */
  cancelamento: CancelamentoDaBaixa | null;
}

/** Uma remessa CNAB da conta, com o que cada item pagou. */
export interface RemessaDaConta {
  id: string;
  nome: string;
  descricao: string;
  itens: Array<{ origemTipo: string; origemId: string; valor: number }>;
}

/** A regra com o que o lançamento dela leva. */
export interface RegraDaConta extends RegraDoMotor {
  id: string;
  empresa: string;
  tipoId: string | null;
  subtipoId: string | null;
  empresaId: string | null;
  /** `null` vale para todas as contas. */
  contaId: string | null;
  /** A regra de transferência (decisão 211, A5): a conta de aplicação. */
  contaDestinoId: string | null;
  /** A regional do lançamento; `null` é todas (o "TD" da planilha). */
  regionalId: string | null;
}

/** Um dia do período aberto, pela função `conciliacao_resumo_dos_dias`:
 *  o que a barra de dias, a linha dos meses e o saldo depois de cada linha
 *  precisam dos dias que a tela não carregou. */
export interface ResumoDoDia {
  data: string;
  /** Todas as linhas do banco do dia. */
  linhas: number;
  /** As já resolvidas: conciliadas ou ignoradas. */
  resolvidas: number;
  /** A soma de todas as linhas do dia, com sinal (a ignorada entra: mexeu no saldo). */
  soma: number;
}

/** O que o "Trocar pela baixa" olha numa linha do banco (`planilha-da-baixa.ts`). */
export type LinhaParaTroca = Pick<LinhaDoBanco, "id" | "data" | "ordem" | "valor" | "historico" | "conciliada" | "conciliadaComo" | "grupo" | "historicos">;

/** As linhas de dias que a tela ainda não tinha, com o que elas mostram:
 *  o que a barra de dias pede ao servidor (`carregarLinhasDosDias`). */
export interface LinhasDosDias {
  linhas: LinhaDoBanco[];
  /** Dos lançamentos ligados a essas linhas. */
  extratoPorLancamento: DadosDaAbaBanco["extratoPorLancamento"];
  /** Dos documentos no texto dessas linhas. */
  quemPorDocumento: DadosDaAbaBanco["quemPorDocumento"];
}

export interface DadosDaAbaBanco {
  conta: {
    id: string;
    nome: string;
    banco: string;
    agencia: string | null;
    numero: string | null;
    /** Tem agência e número para reconhecer o arquivo. */
    temNumero: boolean;
    /** A empresa gerencial do CNPJ da conta (decisão 230, D10). */
    empresaId: string | null;
    /** O início da conta (`saldo_inicial_data`): antes dele é histórico, e a
     *  Conciliação automática não olha (decisão 211; revisão de 08/12/2026). */
    inicio: string | null;
  };
  ultima: ImportacaoDoBanco | null;
  /** Os períodos de todas as importações: os dias que o extrato cobre. */
  periodos: Array<{ inicio: string | null; fim: string | null; geradoDia: string | null }>;
  linhas: LinhaDoBanco[];
  /** Um dia por vez (10/12/2026): o resumo de cada dia do período aberto.
   *  Nulo fora da Conciliação automática (a aba Títulos lê o período do
   *  filtro, e `linhas` tem o que ela usa). */
  resumoDosDias: ResumoDoDia[] | null;
  /** O dia cujas linhas resolvidas vieram em `linhas`; "todos", as de todos
   *  os dias em aberto; nulo, as de nenhum dia (ou fora da Automática). */
  diaCarregado: string | "todos" | null;
  /** As linhas resolvidas, de qualquer dia em aberto, que o "Trocar pela
   *  baixa" procura para as baixas sem linha (`conciliacao_linhas_para_troca`);
   *  vazio quando `linhas` já tem todos os dias. */
  linhasParaTroca: LinhaParaTroca[];
  /** Um por débito que o banco mostra: a baixa da remessa é um débito só
   *  dela (decisão 202). */
  lancamentos: LancamentoSemLinha[];
  /** As baixas de cada remessa no mesmo dia, juntas: casam só com a linha
   *  que tem a soma exata (o banco que debita a remessa inteira). */
  remessasBaixadas: RemessaBaixada[];
  remessas: RemessaDaConta[];
  regras: RegraDaConta[];
  /** O mútuo na conta aberta: o que reconhece a linha entre CNPJs (decisão 230). */
  mutuo: ContextoDoMutuoNaConta & { partes: ParteDoMutuo[] };
  /** O saldo do sistema no fim do último dia do extrato. */
  saldoSistemaNoFim: number | null;
  /** Decisão 290: os valores a recuperar em aberto (o pagamento a maior por erro), de todas as contas. */
  aRecuperar: ValorARecuperar[];
  /** A cauda do histórico da conta ainda sem linha do banco (A6). */
  historico: HistoricoDoMotor[];
  /** As previsões da planilha da conta que ainda não aconteceram (decisão 232). */
  previsoes: HistoricoDoMotor[];
  /** O dia da planilha das previsões: a linha do banco até esse dia já estaria na planilha como realizada. */
  previsoesDesde: string | null;
  /** As regionais ativas, para a regional da regra. */
  regionais: Array<{ id: string; nome: string; empresaId: string }>;
  /** Decisão 243: de quem é cada CNPJ ou CPF que aparece no texto do
   *  banco, pelo cadastro (só os que aparecem; chave = só os dígitos). */
  quemPorDocumento: Record<string, { nome: string; papel: string }>;
  /** Decisão 243: de cada baixa da fila (as sem linha e as ligadas), o
   *  fornecedor, o job e a regional como o Extrato mostra — pela função
   *  `conciliacao_como_no_extrato`, que repete a regra de
   *  `montarLinhasDeLancamentos` (mudou lá, muda na função). */
  extratoPorLancamento: Record<string, { fornecedor: string | null; job: { codigo: string; nome: string } | null; jobs: number; reg: string | null; tipo: string | null; tri: string | null; /** Decisão 262: a coluna Subtipo da conciliação. */ subtipo: string | null }>;
  /** Decisão 262: o acerto guardado de cada linha do banco ainda sem conciliação. */
  acertos: Record<string, { itens: string[]; ajuste: "juros" | "retencao" | "parcial" | "correcao" | "valor" | null; especial: { k: "regra" | "par" | "mutuo"; texto: string } | null }>;
  /** Decisão 262: o centro de custo escolhido na tela para um lançamento (chave da tela: "t:", "l:", "h:"). */
  centros: Record<string, { tipoId: string; subtipoId: string | null }>;
  /** Decisão 280: a regional escolhida na tela para um lançamento (mesma chave); `td` = o rateio da tabela da empresa. */
  regionaisEscolhidas: Record<string, { regionalId: string | null; td: boolean }>;
  /** Decisão 280: a tabela de rateio (TD) de cada empresa, por ano (`empresas_rateios_regionais`). */
  rateiosTd: Array<{ empresaId: string; ano: number; regionalId: string; percentual: number }>;
  /** Decisão 280: a empresa de cada baixa sem linha (por id do lançamento), para as regionais da troca. */
  empresaDoLancamento: Record<string, string | null>;
  /** Decisão 280: a empresa de cada linha da planilha (por id), para as regionais da troca. */
  empresaDaPlanilha: Record<string, string | null>;
}

/** Os lançamentos como o Extrato os mostra (decisão 243): pelos ids, ou
 *  pelas linhas do banco a que estão ligados (`extrato_linha_id`), que é
 *  como a leitura dos ligados os acha — assim as duas correm juntas.
 *
 *  Pela função `conciliacao_como_no_extrato` (04/12/2026, a lentidão da
 *  conciliação, fase 2): antes era a leitura inteira do Extrato
 *  (`SELECT_LANCAMENTO_LINHA` + `montarLinhasDeLancamentos`) em lotes de
 *  150, 14 consultas pesadas por abertura na California Santander (~1,5 s
 *  de CPU no banco). A função devolve os mesmos sete campos numa consulta
 *  só, e os ligados crus junto. ⚠️ Ela repete a regra de
 *  `montarLinhasDeLancamentos` (lib/data/lancamento-linha.ts): quem mudar
 *  lá como se chega ao fornecedor, ao job, à regional, ao tipo, ao
 *  trimestre ou ao subtipo muda também a migration
 *  `20261204970001_conciliacao_como_no_extrato.sql`. Os ids vão no corpo do
 *  pedido (POST), então não há mais o limite de tamanho do endereço que
 *  pedia os lotes; a resposta vem paginada, pelo corte de 1.000 linhas. */
async function comoNoExtrato(
  supabase: Supabase,
  tenantId: string,
  filtro: { coluna: "id" | "extrato_linha_id"; ids: string[] },
): Promise<{ porLancamento: DadosDaAbaBanco["extratoPorLancamento"]; crus: LigadoCru[] }> {
  const out: DadosDaAbaBanco["extratoPorLancamento"] = {};
  const crus: LigadoCru[] = [];
  if (!filtro.ids.length) return { porLancamento: out, crus };
  type Linha = LigadoCru & {
    fornecedor: string | null;
    job_codigo: string | null;
    job_nome: string | null;
    jobs: number;
    reg: string | null;
    tipo: string | null;
    tri: string | null;
    subtipo: string | null;
    /** A posição pela ordem física da tabela: a ordem em que a leitura
     *  antiga devolvia os ligados de uma linha (a tela mostra o primeiro). */
    ordem: number;
  };
  const args = filtro.coluna === "id" ? { p_tenant: tenantId, p_ids: filtro.ids } : { p_tenant: tenantId, p_linhas: filtro.ids };
  const { data, error } = await todasAsLinhas<Linha>((de, ate) =>
    supabase.rpc("conciliacao_como_no_extrato", args).order("id").range(de, ate) as unknown as PromiseLike<{ data: Linha[] | null; error: { message: string } | null }>,
  );
  if (error) console.error("[conciliacao.banco.extrato]", error.message);
  for (const l of [...data].sort((x, y) => x.ordem - y.ordem)) {
    crus.push({ id: l.id, descricao: l.descricao, natureza: l.natureza, valor: l.valor, origem: l.origem, extrato_linha_id: l.extrato_linha_id });
    out[l.id] = {
      fornecedor: l.fornecedor,
      job: l.job_codigo ? { codigo: l.job_codigo, nome: l.job_nome ?? l.job_codigo } : null,
      jobs: l.jobs,
      reg: l.reg,
      tipo: l.tipo,
      tri: l.tri,
      subtipo: l.subtipo,
    };
  }
  return { porLancamento: out, crus };
}

/** O que a linha conciliada mostra de cada lançamento ligado a ela. */
type LigadoCru = Pick<LancamentoCru, "id" | "descricao" | "natureza" | "valor" | "origem" | "extrato_linha_id">;

/** Os CNPJs (14 dígitos) e CPFs (11) soltos no texto do banco. */
export function documentosDoTexto(texto: string): string[] {
  return [...texto.matchAll(/(?<!\d)(\d{14}|\d{11})(?!\d)/g)].map((m) => m[1]);
}
const comMascara = (d: string) =>
  d.length === 14
    ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`
    : `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
const digitos = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

/** Fornecedores, clientes e empresas do grupo com esses documentos. O
 *  cadastro guarda só os dígitos; a máscara vai junto por garantia. */
async function quemDosDocumentos(supabase: Supabase, tenantId: string, docs: string[]): Promise<DadosDaAbaBanco["quemPorDocumento"]> {
  const out: DadosDaAbaBanco["quemPorDocumento"] = {};
  if (!docs.length) return out;
  const chaves = [...docs, ...docs.map(comMascara)];
  const [f, c, e] = await Promise.all([
    supabase.from("fornecedores").select("cpf_cnpj, razao_social, nome").eq("tenant_id", tenantId).in("cpf_cnpj", chaves),
    supabase.from("clientes").select("cnpj, razao_social, nome_fantasia").eq("tenant_id", tenantId).in("cnpj", chaves),
    supabase.from("empresas").select("cnpj, razao_social, nome_fantasia").eq("tenant_id", tenantId).in("cnpj", chaves),
  ]);
  for (const x of (f.data ?? []) as Array<{ cpf_cnpj: string; razao_social: string | null; nome: string | null }>)
    out[digitos(x.cpf_cnpj)] = { nome: x.razao_social ?? x.nome ?? "—", papel: "Fornecedor" };
  for (const x of (c.data ?? []) as Array<{ cnpj: string; razao_social: string | null; nome_fantasia: string | null }>)
    out[digitos(x.cnpj)] ??= { nome: x.razao_social ?? x.nome_fantasia ?? "—", papel: "Cliente" };
  for (const x of (e.data ?? []) as Array<{ cnpj: string; razao_social: string | null; nome_fantasia: string | null }>)
    out[digitos(x.cnpj)] = { nome: x.razao_social ?? x.nome_fantasia ?? "—", papel: "Empresa do grupo" };
  return out;
}

/** As PPs pagas que as saídas da planilha citam (revisão de 23/11/2026 da
 *  decisão 262, D2): a linha da planilha delas não é oferecida nem proposta.
 *  Só os códigos do sistema (PP-00001 a PP-09999); os de 5 dígitos ("PP 25684")
 *  são da numeração antiga da planilha. Em partes, para a URL não crescer. */
async function ppsPagasDaPlanilha(supabase: Supabase, tenantId: string, itens: HistoricoDoMotor[]): Promise<Set<string>> {
  const codigos = [...new Set(itens.filter((h) => h.valor < 0).flatMap((h) => codigosDePp(h.descricao)))].filter((c) => Number(c.slice(3)) < 10000);
  const pagas = new Set<string>();
  const partes: string[][] = [];
  for (let i = 0; i < codigos.length; i += 200) partes.push(codigos.slice(i, i + 200));
  const res = await Promise.all(
    partes.map((parte) => supabase.from("pedidos_compra").select("codigo").eq("tenant_id", tenantId).eq("status", "pago").in("codigo", parte)),
  );
  for (const r of res) {
    if (r.error) console.error("[conciliacao.banco.pps_pagas]", r.error.message);
    for (const x of (r.data ?? []) as Array<{ codigo: string }>) pagas.add(x.codigo);
  }
  return pagas;
}

/** As NFs pagas que a planilha cita no recebimento ou na retenção na fonte
 *  (decisão 276): a linha delas não é oferecida nem proposta, como a de PP
 *  paga. Paga = todos os títulos da NF pagos; o número que aparece em mais de
 *  uma nota emitida só conta se todas estiverem pagas. */
async function nfsPagasDaPlanilha(supabase: Supabase, tenantId: string, itens: HistoricoDoMotor[]): Promise<Set<string>> {
  const numeros = [...new Set(itens.filter((h) => h.valor > 0 || ehRetencao(h)).flatMap((h) => h.nfs))];
  const pagas = new Set<string>();
  const abertas = new Set<string>();
  const partes: string[][] = [];
  for (let i = 0; i < numeros.length; i += 200) partes.push(numeros.slice(i, i + 200));
  const res = await Promise.all(
    partes.map((parte) =>
      supabase
        .from("faturamentos")
        .select("numero_nf, titulos:titulos_receber(status)")
        .eq("tenant_id", tenantId)
        .eq("status", "emitido")
        .in("numero_nf", parte),
    ),
  );
  for (const r of res) {
    if (r.error) console.error("[conciliacao.banco.nfs_pagas]", r.error.message);
    for (const f of (r.data ?? []) as Array<{ numero_nf: string; titulos: Array<{ status: string }> | null }>) {
      const numero = f.numero_nf.replace(/^0+/, "");
      const titulos = (f.titulos ?? []).filter((t) => t.status !== "cancelado");
      if (titulos.length > 0 && titulos.every((t) => t.status === "pago")) pagas.add(numero);
      else abertas.add(numero);
    }
  }
  for (const n of abertas) pagas.delete(n);
  return pagas;
}

// ---------------------------------------------------------------------------
// Os dias que o extrato cobre
// ---------------------------------------------------------------------------

/**
 * O último dia completo de uma importação: o arquivo gerado no mesmo dia do
 * último movimento ainda não tinha o dia inteiro (Tiago, 20/10/2026), então
 * vai até a véspera (`diaCompleto` do protótipo).
 */
export function diaCompleto(p: { fim: string | null; geradoDia: string | null }): string | null {
  if (!p.fim) return null;
  return p.geradoDia && p.geradoDia > p.fim ? p.fim : somaDias(p.fim, -1);
}

/** O dia está num período já importado e completo? */
export function diaCoberto(dia: string, periodos: DadosDaAbaBanco["periodos"]): boolean {
  return periodos.some((p) => {
    const ate = diaCompleto(p);
    return !!p.inicio && !!ate && dia >= p.inicio && dia <= ate;
  });
}

// ---------------------------------------------------------------------------
// A leitura
// ---------------------------------------------------------------------------

/** O PostgREST devolve no máximo um teto de linhas por consulta: lê de
 *  página em página até a última. */
async function todasAsPaginas<T>(
  ler: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  rotulo: string,
): Promise<T[]> {
  const PAGINA = 1000;
  // Três páginas de cada vez, e não uma depois da outra (04/12/2026, a
  // lentidão da Conciliação automática): as 1.710 linhas da Santander
  // eram 2 idas ao banco em fila, e a cauda do histórico 4. A página
  // pedida além do fim volta vazia e é descartada; o resultado é o mesmo
  // da leitura em fila, na mesma ordem, e para no mesmo erro.
  const DE_CADA_VEZ = 3;
  const saida: T[] = [];
  for (let de = 0; de < 50_000; de += PAGINA * DE_CADA_VEZ) {
    const paginas = await Promise.all(
      Array.from({ length: DE_CADA_VEZ }, (_, i) => de + i * PAGINA).map((inicio) => ler(inicio, inicio + PAGINA - 1)),
    );
    for (const { data, error } of paginas) {
      if (error) {
        console.error(`[conciliacao.banco.${rotulo}]`, error.message);
        return saida;
      }
      saida.push(...(data ?? []));
      if (!data || data.length < PAGINA) return saida;
    }
  }
  return saida;
}

export type LancamentoCru = {
  id: string;
  data_movimento: string;
  descricao: string;
  natureza: "entrada" | "saida";
  valor: string | number;
  origem: string;
  forma_pagamento: string | null;
  juros_de_lancamento_id: string | null;
  imposto_a_pagar_id: string | null;
  conta_avulsa_id: string | null;
  pedido_compra_parcela_id: string | null;
  titulo_receber_id: string | null;
  desembolso_parcela_id: string | null;
  pp_verba_devolucao_id: string | null;
  fatura_cartao_id: string | null;
  transferencia_id: string | null;
  extrato_linha_id: string | null;
  /** Decisão 280: a empresa do lançamento (as regionais da troca na linha). */
  empresa_id: string | null;
  fornecedores: { nome: string | null; razao_social: string | null } | null;
};

const SELECT_LANCAMENTO =
  "id, data_movimento, descricao, natureza, valor, origem, forma_pagamento, juros_de_lancamento_id, imposto_a_pagar_id, " +
  "conta_avulsa_id, pedido_compra_parcela_id, titulo_receber_id, desembolso_parcela_id, pp_verba_devolucao_id, " +
  "fatura_cartao_id, transferencia_id, extrato_linha_id, empresa_id, fornecedores(nome, razao_social)";

/** A mesma tradução da RPC `_cancelamento_da_baixa`. */
function cancelamentoDe(l: LancamentoCru): CancelamentoDaBaixa | null {
  switch (l.origem) {
    case "pp_baixa":
      return l.pedido_compra_parcela_id ? { tipo: "baixa", id: l.id } : null;
    case "avulsa_baixa":
    case "titulo_baixa":
      return { tipo: "baixa", id: l.id };
    case "desembolso_baixa":
      return l.desembolso_parcela_id ? { tipo: "desembolso", id: l.desembolso_parcela_id } : null;
    case "pp_devolucao_verba":
      return l.pp_verba_devolucao_id ? { tipo: "pp_devolucao_verba", id: l.pp_verba_devolucao_id } : null;
    case "fatura_cartao_baixa":
      return l.fatura_cartao_id ? { tipo: "fatura_cartao", id: l.fatura_cartao_id } : null;
    case "transferencia_saida":
    case "transferencia_entrada":
    case "mutuo_saida":
    case "mutuo_entrada":
      return l.transferencia_id ? { tipo: "transferencia", id: l.transferencia_id } : null;
    case "imposto_baixa":
      return l.imposto_a_pagar_id ? { tipo: "imposto", id: l.imposto_a_pagar_id } : null;
    default:
      return null;
  }
}

type CaudaCrua = {
  id: string;
  data: string;
  /** Com sinal, como a planilha: o que entra é positivo. */
  valor: string | number;
  job_nome: string | null;
  descricao: string | null;
  documento: string | null;
  observacao: string | null;
  parcela: string | null;
  fornecedor: string | null;
  regional_nome: string | null;
  regional_todas: boolean | null;
  /** Decisão 280: a empresa da linha (as regionais da troca na linha). */
  empresa_id: string | null;
  grupo: string | null;
  extrato_linha_id: string | null;
  /** A data da planilha, quando a previsão tem outra data (ligada ao banco, ou ajustada pela tela). */
  data_prevista: string | null;
  carga: { tipo: string; planilha_versao: string | null } | null;
};

/** A cauda do histórico separada: a ligada a uma linha do banco, as
 *  previsões (decisão 232) e o histórico solto. */
function separarACauda(caudaCrua: CaudaCrua[]): {
  caudaPorLinha: Map<string, LinhaDoBanco["historicos"]>;
  historico: HistoricoDoMotor[];
  previsoes: HistoricoDoMotor[];
  previsoesDesde: string | null;
} {
  const caudaPorLinha = new Map<string, LinhaDoBanco["historicos"]>();
  const historico: HistoricoDoMotor[] = [];
  const previsoes: HistoricoDoMotor[] = [];
  let previsoesDesde: string | null = null;
  for (const h of caudaCrua) {
    const item = {
      id: h.id,
      data: h.data,
      valor: Number(h.valor),
      job: h.job_nome,
      descricao: h.descricao,
      fornecedor: h.fornecedor,
      // Decisão 243: a regional da planilha ("TD" quando é de todas).
      regional: h.regional_todas ? "TD" : h.regional_nome,
      grupo: h.grupo,
      // Decisão 262: a coluna Subtipo da conciliação.
      subtipo: (h as { subtipo?: { nome: string } | null }).subtipo?.nome ?? null,
      // Decisão 254: a data que a planilha tem, quando a tela ajustou a da previsão.
      dataDaPlanilha: h.data_prevista && h.data_prevista !== h.data ? h.data_prevista : null,
      // Decisão 276: as NFs que a linha cita.
      nfs: numerosDeNf([h.descricao, h.documento, h.observacao, h.parcela].filter(Boolean).join(" ")),
    };
    if (h.extrato_linha_id) {
      caudaPorLinha.set(h.extrato_linha_id, [...(caudaPorLinha.get(h.extrato_linha_id) ?? []), item]);
    } else if (h.carga?.tipo === "previsao") {
      previsoes.push(item);
      const dia = h.carga.planilha_versao;
      if (dia && (!previsoesDesde || dia > previsoesDesde)) previsoesDesde = dia;
    } else {
      historico.push(item);
    }
  }
  return { caudaPorLinha, historico, previsoes, previsoesDesde };
}

const assinado = (l: Pick<LancamentoCru, "natureza" | "valor">) => (l.natureza === "entrada" ? Number(l.valor) : -Number(l.valor));

const SELECT_CAUDA =
  "id, data, data_prevista, valor, job_nome, descricao, documento, observacao, parcela, fornecedor, regional_nome, regional_todas, empresa_id, grupo, extrato_linha_id, subtipo:plano_contas_subtipos(nome), carga:historico_cargas!inner(tipo, situacao, planilha_versao)";

/** A cauda do histórico (A6) e as previsões (decisão 232) da conta: desde o
 *  início dela, das cargas ativas. Quem chama diz quais (todas, as sem linha
 *  do banco, as de certas linhas), a ordem e a página. */
function consultaDaCauda(supabase: Supabase, tenantId: string, contaId: string, inicioDaConta: string) {
  return supabase
    .from("historico_movimentos")
    .select(SELECT_CAUDA)
    .eq("tenant_id", tenantId)
    .eq("conta_bancaria_id", contaId)
    .in("carga.tipo", ["cauda", "previsao"])
    .eq("carga.situacao", "ativa")
    .gte("data", inicioDaConta);
}

/** Quantos ids vão num endereço: 150 UUIDs cabem com folga (o limite que o
 *  "como no Extrato" usava antes de virar função). */
const IDS_POR_PEDIDO = 150;

/**
 * As linhas da planilha ligadas a certas linhas do banco (um dia por vez,
 * 10/12/2026): a mesma consulta da cauda, só das linhas pedidas. Antes a aba
 * lia a cauda inteira da conta, e 1.359 das 3.718 linhas da Santander eram
 * as já ligadas a linhas conciliadas de outros dias.
 */
async function caudaDasLinhas(
  supabase: Supabase,
  tenantId: string,
  contaId: string,
  inicioDaConta: string | null,
  linhaIds: string[],
): Promise<CaudaCrua[]> {
  if (!inicioDaConta || !linhaIds.length) return [];
  const partes: string[][] = [];
  for (let i = 0; i < linhaIds.length; i += IDS_POR_PEDIDO) partes.push(linhaIds.slice(i, i + IDS_POR_PEDIDO));
  const res = await Promise.all(
    partes.map((parte) =>
      todasAsLinhas<CaudaCrua>((de, ate) =>
        consultaDaCauda(supabase, tenantId, contaId, inicioDaConta)
          .in("extrato_linha_id", parte)
          .order("data", { ascending: true })
          .order("id", { ascending: true })
          .range(de, ate)
          .returns<CaudaCrua[]>(),
      ),
    ),
  );
  for (const r of res) if (r.error) console.error("[conciliacao.banco.cauda_das_linhas]", r.error.message);
  return res.flatMap((r) => r.data);
}

/** A correção da baixa de cada linha conciliada corrigindo (a não desfeita). */
async function correcoesDasLinhas(
  supabase: Supabase,
  tenantId: string,
  conciliadas: ExtratoLinhaComSituacao[],
): Promise<Map<string, NonNullable<LinhaDoBanco["correcao"]>>> {
  const corrigidas = conciliadas.filter((l) => l.conciliada_como === "correcao").map((l) => l.id);
  if (!corrigidas.length) return new Map();
  const { data, error } = await supabase
    .from("baixa_correcoes")
    .select("extrato_linha_id, de, para, motivo")
    .eq("tenant_id", tenantId)
    .in("extrato_linha_id", corrigidas)
    .is("desfeita_em", null);
  if (error) console.error("[conciliacao.banco.correcoes]", error.message);
  return new Map(
    ((data ?? []) as Array<{ extrato_linha_id: string; de: { total: number }; para: { total: number }; motivo: string }>).map((c) => [
      c.extrato_linha_id,
      { de: Number(c.de.total), para: Number(c.para.total), motivo: c.motivo },
    ]),
  );
}

/** As linhas da view como a aba as mostra: com os lançamentos ligados, a
 *  correção da baixa e as linhas da planilha de cada uma. */
function montarLinhasDoBanco(
  cruas: ExtratoLinhaComSituacao[],
  ligadosCrus: LigadoCru[],
  correcaoDaLinha: Map<string, NonNullable<LinhaDoBanco["correcao"]>>,
  caudaPorLinha: Map<string, LinhaDoBanco["historicos"]>,
): LinhaDoBanco[] {
  const ligadosPorLinha = new Map<string, LinhaDoBanco["ligados"]>();
  for (const l of ligadosCrus) {
    if (!l.extrato_linha_id) continue;
    const lista = ligadosPorLinha.get(l.extrato_linha_id) ?? [];
    lista.push({ id: l.id, descricao: l.descricao, valor: assinado(l), origem: l.origem });
    ligadosPorLinha.set(l.extrato_linha_id, lista);
  }
  return cruas.map((l) => ({
    id: l.id,
    digital: l.digital,
    data: l.data,
    valor: Number(l.valor),
    historico: l.historico,
    tipo: l.tipo,
    documento: l.documento,
    ordem: l.ordem,
    conciliada: l.conciliada,
    ignorada: l.ignorada_em ? { em: l.ignorada_em, motivo: l.motivo_ignorada } : null,
    resolvidaSozinha: l.resolvida_sozinha,
    semAuto: l.sem_auto,
    avaliada: l.avaliada_em !== null,
    ligados: ligadosPorLinha.get(l.id) ?? [],
    conciliadaComo: l.conciliada_como,
    grupo: l.grupo,
    datasTrocadas: l.desfazer?.datas ?? [],
    correcao: correcaoDaLinha.get(l.id) ?? null,
    regraId: l.desfazer?.regra_id ?? null,
    transferenciaId: l.desfazer?.transferencia_id ?? null,
    historicos: caudaPorLinha.get(l.id) ?? [],
  }));
}

/**
 * De onde a Conciliação automática começa a olhar (decisão 254): do início
 * da conta, ou do dia seguinte ao último fechado, o que vier depois. Nulo,
 * a conta não tem nem um nem outro.
 */
export function inicioDoPeriodoAberto(inicioDaConta: string | null, fechadaAte: string | null): string | null {
  const depoisDoFechado = fechadaAte ? somaDias(fechadaAte, 1) : null;
  return [depoisDoFechado, inicioDaConta].filter((d): d is string => !!d).sort().pop() ?? null;
}

/** As linhas que as funções `conciliacao_linhas_*` devolvem: a linha da view inteira, em `linha`. */
type LinhaEmJson = { linha: ExtratoLinhaComSituacao };
type RespostaEmJson = PromiseLike<{ data: LinhaEmJson[] | null; error: { message: string } | null }>;

/**
 * As linhas já resolvidas, de qualquer dia em aberto, que o "Trocar pela
 * baixa" procura para as baixas sem linha no banco (08/12/2026,
 * `planilha-da-baixa.ts`): a conciliada só pela planilha com o valor de uma
 * baixa, e a devolução desse valor. A tela procurava nas linhas de todos os
 * dias; com um dia por vez, o banco devolve só as que podem servir
 * (`conciliacao_linhas_para_troca`), e a regra continua na tela.
 */
async function linhasParaATroca(
  supabase: Supabase,
  a: { tenantId: string; contaId: string; abertoDesde: string; inicioDaConta: string | null; centavos: number[] },
): Promise<LinhaParaTroca[]> {
  if (!a.centavos.length) return [];
  const { data, error } = await todasAsLinhas<LinhaEmJson>(
    (de, ate) =>
      supabase
        .rpc("conciliacao_linhas_para_troca", { p_tenant: a.tenantId, p_conta: a.contaId, p_de: a.abertoDesde, p_centavos: a.centavos })
        .order("data", { ascending: true })
        .order("ordem", { ascending: true })
        .order("id", { ascending: true })
        .range(de, ate) as unknown as RespostaEmJson,
  );
  if (error) console.error("[conciliacao.banco.para_troca]", error.message);
  const cruas = data.map((r) => r.linha);
  const { caudaPorLinha } = separarACauda(
    await caudaDasLinhas(supabase, a.tenantId, a.contaId, a.inicioDaConta, cruas.filter((l) => l.conciliada).map((l) => l.id)),
  );
  return cruas.map((l) => ({
    id: l.id,
    data: l.data,
    ordem: l.ordem,
    valor: Number(l.valor),
    historico: l.historico,
    conciliada: l.conciliada,
    conciliadaComo: l.conciliada_como,
    grupo: l.grupo,
    // Só o que a troca lê de cada linha da planilha (o nome, a PP citada e o valor).
    historicos: (caudaPorLinha.get(l.id) ?? []).map((h) => ({ id: h.id, valor: h.valor, job: h.job, descricao: h.descricao, fornecedor: h.fornecedor })),
  }));
}

/**
 * O número do selo da aba Conciliação automática, para quando ela não está
 * aberta (04/12/2026, a lentidão da conciliação): no Extrato, o carregador
 * inteiro do banco rodava só para este número. É a mesma conta que a página
 * fazia sobre `carregarBancoDaConciliacao(...).linhas`: as linhas pendentes
 * (nem conciliadas nem ignoradas) a partir do início da conta, e "novo"
 * quando a conta ainda não tem extrato importado.
 */
export async function contarPendentesDoBanco(
  supabase: Supabase,
  args: { tenantId: string; contaId: string },
): Promise<number | "novo"> {
  const { tenantId, contaId } = args;
  const [conta, importacoes] = await Promise.all([
    supabase.from("contas_bancarias").select("saldo_inicial_data").eq("tenant_id", tenantId).eq("id", contaId).maybeSingle<{ saldo_inicial_data: string | null }>(),
    supabase.from("extrato_importacoes").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).eq("conta_bancaria_id", contaId),
  ]);
  if (!importacoes.count) return "novo";
  let q = supabase
    .from("vw_extrato_linhas")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantId)
    .eq("conta_bancaria_id", contaId)
    .eq("conciliada", false)
    .is("ignorada_em", null);
  // A pendente de antes do início da conta é histórico (decisão 211).
  if (conta.data?.saldo_inicial_data) q = q.gte("data", conta.data.saldo_inicial_data);
  const { count, error } = await q;
  if (error) console.error("[conciliacao.banco.selo]", error.message);
  return count ?? 0;
}

export async function carregarBancoDaConciliacao(
  supabase: Supabase,
  args: {
    tenantId: string;
    contaId: string;
    dataDe: string;
    dataAte: string;
    diasAbertos?: boolean;
    /** Com `diasAbertos` (10/12/2026, um dia por vez): o dia aberto na barra
     *  de dias, de que vêm as linhas resolvidas; "todos", as de todos os dias
     *  em aberto; sem ele, o primeiro dia do período aberto com linha. */
    dia?: string | "todos" | null;
  },
): Promise<DadosDaAbaBanco> {
  const { tenantId, contaId } = args;
  let { dataDe, dataAte } = args;
  // Cada leitura começa assim que tem o que precisa (04/12/2026, a
  // lentidão da Conciliação automática). Antes eram quatro rodadas em fila,
  // e cada uma esperava a anterior inteira: a cauda do histórico, que só
  // depende da conta, esperava as linhas do extrato; os acertos e as
  // regionais, que não dependem de nada, esperavam tudo. O resultado é o
  // mesmo, campo a campo.
  //
  // `Promise.resolve` em volta da consulta: o supabase-js refaz o pedido a
  // cada `then`, e a conta, por exemplo, é esperada por três caminhos.

  // Decisão 290: lido em paralelo com o resto, desde o começo.
  const aRecuperarP = carregarValoresARecuperar(supabase, tenantId);
  const contaP = Promise.resolve(
    supabase
      .from("contas_bancarias")
      .select(
        "id, nome, banco, agencia, numero_conta, numero_conta_dv, saldo_inicial_data, empresa:empresas_contabeis!empresa_contabil_id(empresa_gerencial_id)",
      )
      .eq("tenant_id", tenantId)
      .eq("id", contaId)
      .maybeSingle(),
  );
  const importacoesP = Promise.resolve(
    supabase
      .from("extrato_importacoes")
      .select(
        "id, arquivo_nome, banco_id, conta_no_arquivo, periodo_inicio, periodo_fim, gerado_em, saldo_banco, saldo_em, qtd_movimentos, qtd_novos, created_at",
      )
      .eq("tenant_id", tenantId)
      .eq("conta_bancaria_id", contaId)
      .order("created_at", { ascending: true }),
  );
  // Os itens das remessas vivas da conta. Embed pelo nome da FK: o par
  // de tabelas só tem uma.
  const itensP = Promise.resolve(
    supabase
      .from("cnab_remessas_itens")
      .select("remessa_id, origem_tipo, origem_id, valor, remessa:cnab_remessas!inner(sequencial_arquivo, data_geracao, status, conta_bancaria_id)")
      .eq("tenant_id", tenantId)
      .eq("remessa.status", "gerado")
      .eq("remessa.conta_bancaria_id", contaId),
  );
  const regrasP = Promise.resolve(
    supabase
      .from("extrato_regras")
      .select(
        "id, conta_bancaria_id, padrao, usos, created_at, empresa_id, plano_conta_tipo_id, plano_conta_subtipo_id, conta_destino_id, " +
          "regional_id, tipo:plano_contas_tipos(codigo, nome), subtipo:plano_contas_subtipos(nome), " +
          "empresa:empresas(nome_fantasia, razao_social), regional:regionais(nome), " +
          "destino:contas_bancarias!extrato_regras_conta_destino_id_fkey(nome)",
      )
      .eq("tenant_id", tenantId)
      .eq("ativa", true)
      .or(`conta_bancaria_id.is.null,conta_bancaria_id.eq.${contaId}`),
  );
  const regionaisP = Promise.resolve(
    supabase.from("regionais").select("id, nome, empresa_id").eq("tenant_id", tenantId).eq("ativo", true).order("nome"),
  );
  const acertosP = Promise.resolve(
    supabase
      .from("conciliacao_acertos")
      .select("extrato_linha_id, itens, ajuste, especial")
      .eq("tenant_id", tenantId)
      .eq("conta_bancaria_id", contaId),
  );
  const centrosP = Promise.resolve(
    supabase
      .from("conciliacao_centros")
      .select("item, plano_conta_tipo_id, plano_conta_subtipo_id")
      .eq("tenant_id", tenantId)
      .eq("conta_bancaria_id", contaId),
  );
  // Decisão 280: a regional escolhida na linha e a tabela de rateio (TD) das empresas.
  const regionaisEscolhidasP = Promise.resolve(
    supabase
      .from("conciliacao_regionais")
      .select("item, regional_id, td")
      .eq("tenant_id", tenantId)
      .eq("conta_bancaria_id", contaId),
  );
  const rateiosTdP = Promise.resolve(
    supabase.from("empresas_rateios_regionais").select("empresa_id, ano_vigencia, regional_id, percentual").eq("tenant_id", tenantId),
  );

  // Na Conciliação automática (decisão 254, revê a 239), as resolvidas são
  // as dos dias em aberto: do começo da conta, ou do dia seguinte ao último
  // fechado, em diante. A tela é dia a dia e precisa de cada dia inteiro (o
  // "N de M linhas conciliadas" do dia e o saldo depois de cada linha). O
  // começo da conta vem da própria leitura da conta.
  //
  // Um dia por vez (10/12/2026, a lentidão da aba): as resolvidas de todos
  // os dias em aberto eram 2.100 das 2.422 linhas da Santander (1,9 MB), e
  // crescem ~1.700 por mês, para a tela mostrar um dia. No modo `dia` vêm só
  // as do dia aberto na barra de dias, e dos outros o resumo
  // (`resumoDosDias`); a tela pede cada dia quando a pessoa chega nele
  // (`carregarLinhasDosDias`). "Todos os dias" lê tudo, como antes.
  //
  // Decisão 310 (14/12/2026): a barra de dias abre no dia mais recente e
  // mostra também os dias dos meses fechados (só consulta). O resumo vem do
  // começo da conta (`resumoDesde`), e o dia que vem com a página, sem pedido,
  // é o último com linha no extrato (`ultimoDia`, lido junto com o período).
  // "Todos os dias" continua sendo só os dias em aberto.
  type Periodo =
    | { modo: "periodo" }
    | { modo: "todos"; abertoDesde: string; resumoDesde: string }
    | { modo: "dia"; abertoDesde: string; resumoDesde: string; diaPedido: string | null };
  const periodoP: Promise<Periodo> = args.diasAbertos
    ? Promise.all([
        contaP,
        supabase
          .from("conciliacao_fechamentos")
          .select("ate")
          .eq("tenant_id", tenantId)
          .eq("conta_bancaria_id", contaId)
          .eq("ativo", true)
          .maybeSingle<{ ate: string }>(),
        // O último dia com linha no extrato: onde a barra de dias abre (decisão 310).
        supabase
          .from("extrato_linhas")
          .select("data")
          .eq("tenant_id", tenantId)
          .eq("conta_bancaria_id", contaId)
          .order("data", { ascending: false })
          .limit(1)
          .maybeSingle<{ data: string }>(),
      ]).then(([inicio, fechado, ultimo]): Periodo => {
        const comeco = (inicio.data as { saldo_inicial_data: string | null } | null)?.saldo_inicial_data ?? null;
        const de = inicioDoPeriodoAberto(comeco, fechado.data?.ate ?? null);
        if (!de) return { modo: "periodo" };
        dataDe = de;
        dataAte = "9999-12-31";
        const resumoDesde = comeco ?? de;
        if (args.dia === "todos") return { modo: "todos", abertoDesde: de, resumoDesde };
        // O dia de antes do começo da conta não é da barra de dias; sem pedido,
        // o mais recente (o dia fechado vale: fica na barra, só para consulta).
        const ultimoDia = ultimo.data?.data && ultimo.data.data >= resumoDesde ? ultimo.data.data : null;
        return { modo: "dia", abertoDesde: de, resumoDesde, diaPedido: args.dia && args.dia >= resumoDesde ? args.dia : ultimoDia };
      })
    : Promise.resolve({ modo: "periodo" });

  // As pendentes de qualquer data e as resolvidas do período aberto (no modo
  // `dia`, só as do dia); as pendentes de antes do início da conta saem logo
  // depois da leitura.
  const linhasLidasP = periodoP.then((periodo) =>
    periodo.modo === "dia"
      ? todasAsLinhas<LinhaEmJson>(
          (de, ate) =>
            supabase
              .rpc("conciliacao_linhas_do_dia", { p_tenant: tenantId, p_conta: contaId, p_de: periodo.abertoDesde, p_dia: periodo.diaPedido })
              .order("data", { ascending: true })
              .order("ordem", { ascending: true })
              .order("id", { ascending: true })
              .range(de, ate) as unknown as RespostaEmJson,
        ).then(({ data, error }) => {
          if (error) console.error("[conciliacao.banco.linhas]", error.message);
          return data.map((r) => r.linha);
        })
      : todasAsPaginas<ExtratoLinhaComSituacao>(
          (de, ate) =>
            supabase
              .from("vw_extrato_linhas")
              .select("*")
              .eq("tenant_id", tenantId)
              .eq("conta_bancaria_id", contaId)
              .or(`and(conciliada.is.false,ignorada_em.is.null),and(data.gte.${dataDe},data.lte.${dataAte})`)
              .order("data", { ascending: true })
              .order("ordem", { ascending: true })
              .order("id", { ascending: true })
              .range(de, ate),
          "linhas",
        ),
  );
  // O resumo de cada dia do período aberto: a barra de dias, os meses e o
  // saldo depois de cada linha, dos dias que a tela não carregou.
  const resumoP: Promise<ResumoDoDia[] | null> = periodoP.then((periodo) =>
    periodo.modo === "periodo"
      ? null
      : todasAsLinhas<{ data: string; linhas: number; resolvidas: number; soma: string | number }>(
          (de, ate) =>
            supabase
              .rpc("conciliacao_resumo_dos_dias", { p_tenant: tenantId, p_conta: contaId, p_de: periodo.resumoDesde })
              .order("data", { ascending: true })
              .range(de, ate) as unknown as PromiseLike<{
              data: Array<{ data: string; linhas: number; resolvidas: number; soma: string | number }> | null;
              error: { message: string } | null;
            }>,
        ).then(({ data, error }) => {
          if (error) console.error("[conciliacao.banco.resumo_dos_dias]", error.message);
          return data.map((d) => ({ data: d.data, linhas: d.linhas, resolvidas: d.resolvidas, soma: Number(d.soma) }));
        }),
  );

  // A cauda do histórico (A6) e as previsões (decisão 232): desde o início
  // da conta, das cargas ativas. Só depende da conta (e do modo: com um dia
  // por vez, a já ligada a uma linha do banco vem só das linhas carregadas,
  // por `caudaDasLinhas`; aqui, a que ainda não tem linha).
  const caudaP = Promise.all([contaP, periodoP]).then(([res, periodo]) => {
    const inicioDaConta = (res.data as { saldo_inicial_data: string | null } | null)?.saldo_inicial_data ?? null;
    return inicioDaConta
      ? todasAsPaginas<CaudaCrua>(
          (de, ate) => {
            const q = consultaDaCauda(supabase, tenantId, contaId, inicioDaConta);
            return (periodo.modo === "dia" ? q.is("extrato_linha_id", null) : q)
              .order("data", { ascending: true })
              .order("id", { ascending: true })
              .range(de, ate)
              .returns<CaudaCrua[]>();
          },
          "cauda",
        )
      : Promise.resolve([] as CaudaCrua[]);
  });
  const caudaSeparadaP = caudaP.then(separarACauda);
  // As PPs e NFs da planilha que já estão pagas: dependem só da cauda.
  const pagasDaPlanilhaP = caudaSeparadaP.then(({ historico, previsoes }) =>
    Promise.all([
      ppsPagasDaPlanilha(supabase, tenantId, [...previsoes, ...historico]),
      nfsPagasDaPlanilha(supabase, tenantId, [...previsoes, ...historico]),
    ]),
  );
  // O saldo do sistema no fim do extrato: depende só das importações.
  const saldoNoFimP = importacoesP.then((res) => {
    const lista = (res.data ?? []) as Array<{ periodo_fim: string | null }>;
    const fim = lista.length ? lista[lista.length - 1].periodo_fim : null;
    return fim
      ? calcularSaldoAnterior(supabase, { tenantId, contaId, dataDe: somaDias(fim, 1) }).then((s) => s.saldoAnterior)
      : null;
  });

  // ---- Rodada 1: a conta, as importações, as linhas, as remessas e as regras ----
  const [contaRes, importacoesRes, linhasLidas, itensRes, regrasRes, regionaisRes] = await Promise.all([
    contaP,
    importacoesP,
    linhasLidasP,
    itensP,
    regrasP,
    regionaisP,
  ]);
  for (const [nome, res] of [
    ["conta", contaRes],
    ["importacoes", importacoesRes],
    ["remessas", itensRes],
    ["regras", regrasRes],
    ["regionais", regionaisRes],
  ] as const) {
    if (res.error) console.error(`[conciliacao.banco.${nome}]`, res.error.message);
  }

  const c = contaRes.data as {
    id: string;
    nome: string;
    banco: string;
    agencia: string | null;
    numero_conta: string | null;
    numero_conta_dv: string | null;
    saldo_inicial_data: string;
    empresa: { empresa_gerencial_id: string | null } | null;
  } | null;
  // O que vem antes do início da conta é histórico (decisão 211, o recomeço
  // de 03/11/2026): a linha pendente de antes dele sai da fila e se resolve
  // com as lacunas do histórico. As resolvidas do período continuam.
  const linhasCruas = c?.saldo_inicial_data
    ? linhasLidas.filter((l) => l.conciliada || l.ignorada_em || l.data >= c.saldo_inicial_data)
    : linhasLidas;
  const conta: DadosDaAbaBanco["conta"] = {
    id: contaId,
    nome: c?.nome ?? "Conta",
    banco: c?.banco ?? "",
    agencia: c?.agencia ?? null,
    numero: c?.numero_conta ? `${c.numero_conta}${c.numero_conta_dv ? `-${c.numero_conta_dv}` : ""}` : null,
    temNumero: c ? contaTemNumero(c) : false,
    empresaId: c?.empresa?.empresa_gerencial_id ?? null,
    inicio: c?.saldo_inicial_data ?? null,
  };

  const importacoes: ImportacaoDoBanco[] = (
    (importacoesRes.data ?? []) as Array<{
      id: string;
      arquivo_nome: string;
      banco_id: string | null;
      conta_no_arquivo: string | null;
      periodo_inicio: string | null;
      periodo_fim: string | null;
      gerado_em: string | null;
      saldo_banco: string | number | null;
      saldo_em: string | null;
      qtd_movimentos: number;
      qtd_novos: number;
      created_at: string;
    }>
  ).map((i) => ({
    id: i.id,
    arquivo: i.arquivo_nome,
    bancoId: i.banco_id,
    conta: i.conta_no_arquivo,
    inicio: i.periodo_inicio,
    fim: i.periodo_fim,
    geradoEm: i.gerado_em,
    geradoDia: i.gerado_em ? diaIsoBr(i.gerado_em) : null,
    geradoHora: i.gerado_em
      ? new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(
          new Date(i.gerado_em),
        )
      : null,
    saldoBanco: i.saldo_banco === null ? null : Number(i.saldo_banco),
    saldoEm: i.saldo_em,
    movimentos: i.qtd_movimentos,
    novos: i.qtd_novos,
    importadaEm: i.created_at,
  }));
  const ultima = importacoes.length ? importacoes[importacoes.length - 1] : null;
  const periodos = importacoes.map((i) => ({ inicio: i.inicio, fim: i.fim, geradoDia: i.geradoDia }));

  // ---- As remessas: os itens por remessa, e de cada documento a remessa
  // mais nova em que ele está ----
  type ItemCru = {
    remessa_id: string;
    origem_tipo: string;
    origem_id: string;
    valor: string | number;
    remessa: { sequencial_arquivo: number; data_geracao: string } | null;
  };
  const porRemessa = new Map<string, RemessaDaConta & { geradaEm: string }>();
  for (const i of (itensRes.data ?? []) as unknown as ItemCru[]) {
    const r =
      porRemessa.get(i.remessa_id) ??
      {
        id: i.remessa_id,
        nome: `remessa nº ${i.remessa?.sequencial_arquivo ?? "—"}`,
        descricao: `Remessa Santander nº ${i.remessa?.sequencial_arquivo ?? "—"} · ${formatDiaBr(i.remessa?.data_geracao ?? null)}`,
        geradaEm: i.remessa?.data_geracao ?? "",
        itens: [],
      };
    r.itens.push({ origemTipo: i.origem_tipo, origemId: i.origem_id, valor: Number(i.valor) });
    porRemessa.set(i.remessa_id, r);
  }
  const remessaDoDocumento = new Map<string, { id: string; geradaEm: string }>();
  for (const r of porRemessa.values()) {
    for (const i of r.itens) {
      const atual = remessaDoDocumento.get(i.origemId);
      if (!atual || r.geradaEm > atual.geradaEm) remessaDoDocumento.set(i.origemId, { id: r.id, geradaEm: r.geradaEm });
    }
  }
  const remessas: RemessaDaConta[] = [...porRemessa.values()]
    .sort((a, b) => b.geradaEm.localeCompare(a.geradaEm))
    .map(({ geradaEm: _g, ...r }) => r);

  // ---- As regras: as da conta antes das de todas, e o padrão mais longo
  // antes do mais curto (o mais específico ganha) ----
  type RegraCrua = {
    id: string;
    conta_bancaria_id: string | null;
    padrao: string;
    usos: number;
    created_at: string;
    empresa_id: string | null;
    plano_conta_tipo_id: string | null;
    plano_conta_subtipo_id: string | null;
    conta_destino_id: string | null;
    regional_id: string | null;
    tipo: { codigo: string; nome: string } | null;
    subtipo: { nome: string } | null;
    empresa: { nome_fantasia: string | null; razao_social: string | null } | null;
    regional: { nome: string } | null;
    destino: { nome: string } | null;
  };
  const regras: RegraDaConta[] = ((regrasRes.data ?? []) as unknown as RegraCrua[])
    .map((g) => ({
      id: g.id,
      padrao: g.padrao,
      centro: g.conta_destino_id
        ? `Transferência para ${g.destino?.nome ?? "a conta de aplicação"}`
        : [g.tipo ? `${g.tipo.codigo} · ${g.tipo.nome}` : null, g.subtipo?.nome, g.regional?.nome].filter(Boolean).join(" · "),
      criadaEm: formatDiaBr(g.created_at),
      usos: g.usos,
      empresa: g.empresa?.nome_fantasia ?? g.empresa?.razao_social ?? "—",
      tipoId: g.plano_conta_tipo_id,
      subtipoId: g.plano_conta_subtipo_id,
      empresaId: g.empresa_id,
      contaId: g.conta_bancaria_id,
      contaDestinoId: g.conta_destino_id,
      regionalId: g.regional_id,
    }))
    .sort((a, b) => (a.contaId ? 0 : 1) - (b.contaId ? 0 : 1) || b.padrao.length - a.padrao.length);

  // ---- Rodada 2: os lançamentos sem linha, os ligados e o saldo ----
  const pendentes = linhasCruas.filter((l) => !l.conciliada && !l.ignorada_em);
  const conciliadas = linhasCruas.filter((l) => l.conciliada);
  // A janela dos lançamentos sem linha: os dias das linhas pendentes, com
  // os 3 dias do passo 1, e os dias que o extrato cobre (o "sem linha no
  // banco"). Sem importação nenhuma, não há o que ler.
  const dias = [
    ...pendentes.map((l) => l.data),
    ...periodos.flatMap((p) => [p.inicio, p.fim]).filter((d): d is string => !!d),
  ].sort();
  // A janela começa no início da conta (08/12/2026): a baixa de antes dele é
  // histórico, conferida no Extrato antes do início, como a linha do banco
  // pendente de antes dele (decisão 211). Começando no extrato mais antigo
  // (02/08 na Santander), as baixas de agosto a outubro apareciam em "Só no
  // sistema · travam o mês", e o fechamento do banco já não as contava.
  const deJanela = dias.length ? somaDias(dias[0], -3) : null;
  const janela =
    deJanela
      ? { de: conta.inicio && conta.inicio > deJanela ? conta.inicio : deJanela, ate: somaDias(dias[dias.length - 1], 3) }
      : null;

  const periodo = await periodoP;
  const docsDoTexto = [...new Set(linhasCruas.flatMap((l) => documentosDoTexto(l.historico ?? "")))];
  // Os lançamentos das linhas conciliadas, numa leitura só: os ligados de
  // cada linha e como o Extrato os mostra (decisão 243). Antes eram duas
  // leituras dos mesmos lançamentos, a segunda depois da primeira.
  const ligadosP = comoNoExtrato(supabase, tenantId, { coluna: "extrato_linha_id", ids: conciliadas.map((l) => l.id) });
  const semLinhaP = janela
      ? todasAsPaginas<LancamentoCru>(
          (de, ate) =>
            supabase
              .from("lancamentos_financeiros")
              .select(SELECT_LANCAMENTO)
              .eq("tenant_id", tenantId)
              .eq("conta_bancaria_id", contaId)
              .is("extrato_linha_id", null)
              .gte("data_movimento", janela.de)
              .lte("data_movimento", janela.ate)
              .order("data_movimento", { ascending: true })
              .order("created_at", { ascending: true })
              .order("id", { ascending: true })
              .range(de, ate)
              .returns<LancamentoCru[]>(),
          "sem_linha",
        )
      : Promise.resolve([] as LancamentoCru[]);
  // As baixas sem linha como o Extrato as mostra: logo que elas chegam.
  const extratoDosSemLinhaP = semLinhaP.then((crus) =>
    comoNoExtrato(supabase, tenantId, { coluna: "id", ids: agruparComoNoBanco(crus).map((l) => l.id) }).then((r) => r.porLancamento),
  );
  // Um dia por vez: a planilha ligada só às linhas carregadas, e as linhas
  // de outros dias que o "Trocar pela baixa" procura para as baixas sem linha.
  const caudaLigadaP = periodo.modo === "dia" ? caudaDasLinhas(supabase, tenantId, contaId, conta.inicio, conciliadas.map((l) => l.id)) : null;
  const linhasParaTrocaP: Promise<LinhaParaTroca[]> =
    periodo.modo === "dia"
      ? semLinhaP.then((crus) =>
          linhasParaATroca(supabase, {
            tenantId,
            contaId,
            abertoDesde: periodo.abertoDesde,
            inicioDaConta: conta.inicio,
            centavos: [...new Set(agruparComoNoBanco(crus).map((l) => Math.round(l.valor * 100)))],
          }),
        )
      : Promise.resolve([]);
  // O mútuo só olha a data e o valor das pendentes: começa já.
  const mutuoP = contextoDoMutuoNaConta(
    supabase,
    tenantId,
    contaId,
    pendentes.map((l) => ({ data: l.data, valor: Number(l.valor) })),
  );
  const [semLinhaCrus, ligadosRes, saldoNoFim, correcaoDaLinha, caudaCrua, quemPorDocumento, caudaLigada] = await Promise.all([
    semLinhaP,
    ligadosP,
    saldoNoFimP,
    correcoesDasLinhas(supabase, tenantId, conciliadas),
    caudaP,
    quemDosDocumentos(supabase, tenantId, docsDoTexto),
    caudaLigadaP,
  ]);

  // ---- Os lançamentos sem linha, agrupados como o banco os mostra ----
  const lancamentos = agruparComoNoBanco(semLinhaCrus);
  const remessasBaixadas = remessasJaBaixadas(lancamentos, semLinhaCrus, remessaDoDocumento);

  // ---- As linhas ----
  const { caudaPorLinha: caudaPorLinhaDaConta, historico, previsoes, previsoesDesde } = await caudaSeparadaP;
  // Com um dia por vez, a cauda da conta veio sem a ligada: a das linhas carregadas veio à parte.
  const caudaPorLinha = caudaLigada ? separarACauda(caudaLigada).caudaPorLinha : caudaPorLinhaDaConta;
  const linhas = montarLinhasDoBanco(linhasCruas, ligadosRes.crus, correcaoDaLinha, caudaPorLinha);

  // O mútuo e as baixas como o Extrato as mostra (decisão 243): juntos.
  const pendentesDaConta = linhas.filter((l) => !l.conciliada && !l.ignorada).map((l) => l.id);
  const [mutuo, extratoDosSemLinha, extratoDosLigados, acertosRes, centrosRes, [ppsPagas, nfsPagas], regionaisEscolhidasRes, rateiosTdRes, resumoDosDias, linhasParaTroca] = await Promise.all([
    mutuoP,
    extratoDosSemLinhaP,
    ligadosRes.porLancamento,
    acertosP,
    centrosP,
    pagasDaPlanilhaP,
    regionaisEscolhidasP,
    rateiosTdP,
    resumoP,
    linhasParaTrocaP,
  ]);
  // O dia cujas linhas resolvidas vieram: o pedido (sem cookie, o mais
  // recente, decisão 310); sem nenhum, o que a função escolheu (o das
  // resolvidas que chegaram, ou o primeiro do resumo).
  const diaCarregado =
    periodo.modo === "periodo"
      ? null
      : periodo.modo === "todos"
        ? "todos"
        : (periodo.diaPedido ?? linhasCruas.find((l) => l.conciliada || l.ignorada_em)?.data ?? resumoDosDias?.[0]?.data ?? null);
  const extratoPorLancamento = { ...extratoDosSemLinha, ...extratoDosLigados };
  // Só o acerto das linhas ainda em aberto (a conciliada não guarda acerto).
  const abertas = new Set(pendentesDaConta);
  const acertos: DadosDaAbaBanco["acertos"] = {};
  for (const a of (acertosRes.data ?? []) as Array<{ extrato_linha_id: string; itens: string[]; ajuste: DadosDaAbaBanco["acertos"][string]["ajuste"]; especial: DadosDaAbaBanco["acertos"][string]["especial"] }>) {
    if (abertas.has(a.extrato_linha_id)) acertos[a.extrato_linha_id] = { itens: a.itens ?? [], ajuste: a.ajuste ?? null, especial: a.especial ?? null };
  }
  const centros: DadosDaAbaBanco["centros"] = {};
  for (const c of (centrosRes.data ?? []) as Array<{ item: string; plano_conta_tipo_id: string; plano_conta_subtipo_id: string | null }>) {
    centros[c.item] = { tipoId: c.plano_conta_tipo_id, subtipoId: c.plano_conta_subtipo_id };
  }
  if (regionaisEscolhidasRes.error) console.error("[conciliacao.banco.regionais_escolhidas]", regionaisEscolhidasRes.error.message);
  if (rateiosTdRes.error) console.error("[conciliacao.banco.rateios_td]", rateiosTdRes.error.message);
  const regionaisEscolhidas: DadosDaAbaBanco["regionaisEscolhidas"] = {};
  for (const r of (regionaisEscolhidasRes.data ?? []) as Array<{ item: string; regional_id: string | null; td: boolean }>) {
    regionaisEscolhidas[r.item] = { regionalId: r.regional_id, td: r.td };
  }

  return {
    conta,
    ultima,
    periodos,
    linhas,
    resumoDosDias,
    diaCarregado,
    linhasParaTroca,
    lancamentos,
    remessas,
    regras,
    remessasBaixadas,
    mutuo,
    extratoPorLancamento,
    acertos,
    centros,
    regionaisEscolhidas,
    rateiosTd: ((rateiosTdRes.data ?? []) as Array<{ empresa_id: string; ano_vigencia: number; regional_id: string; percentual: number | string }>).map((r) => ({
      empresaId: r.empresa_id,
      ano: Number(r.ano_vigencia),
      regionalId: r.regional_id,
      percentual: Number(r.percentual),
    })),
    empresaDoLancamento: Object.fromEntries(semLinhaCrus.map((l) => [l.id, l.empresa_id ?? null])),
    empresaDaPlanilha: Object.fromEntries([...caudaCrua, ...(caudaLigada ?? [])].map((h) => [h.id, h.empresa_id ?? null])),
    saldoSistemaNoFim: saldoNoFim === null ? null : r2(saldoNoFim),
    aRecuperar: await aRecuperarP,
    // Revisão de 23/11/2026 (D2): a linha da planilha de PP já paga sai antes do motor e da tabela;
    // e a do recebimento de NF já paga (decisão 276).
    historico: historico.filter((h) => !eDePpPaga(h, ppsPagas) && !eDeNfPaga({ valor: h.valor, nfs: h.nfs, retencao: ehRetencao(h) }, nfsPagas)),
    previsoes: previsoes.filter((h) => !eDePpPaga(h, ppsPagas) && !eDeNfPaga({ valor: h.valor, nfs: h.nfs, retencao: ehRetencao(h) }, nfsPagas)),
    previsoesDesde,
    regionais: ((regionaisRes.data ?? []) as Array<{ id: string; nome: string; empresa_id: string }>).map((r) => ({
      id: r.id,
      nome: r.nome,
      empresaId: r.empresa_id,
    })),
    quemPorDocumento,
  };
}

/**
 * As linhas de um ou mais dias do período aberto, como a aba as mostra, para
 * a barra de dias da Conciliação automática (um dia por vez, 10/12/2026): a
 * abertura traz só o dia aberto, e a tela pede os outros quando a pessoa
 * chega neles (`/api/financeiro/conciliacao/linhas-dos-dias`). "todos" são
 * todos os dias em aberto, para o "Todos os dias".
 *
 * As linhas saem do mesmo jeito que em `carregarBancoDaConciliacao`
 * (`montarLinhasDoBanco`, com os ligados, a correção e a planilha de cada
 * uma): o dia pedido depois é igual ao que viria na abertura.
 */
export async function carregarLinhasDosDias(
  supabase: Supabase,
  args: { tenantId: string; contaId: string; dias: string[] | "todos" },
): Promise<LinhasDosDias> {
  const { tenantId, contaId } = args;
  const vazio: LinhasDosDias = { linhas: [], extratoPorLancamento: {}, quemPorDocumento: {} };
  const pedidos = args.dias === "todos" ? null : args.dias;
  if (pedidos && !pedidos.length) return vazio;
  const periodoP = Promise.all([
    supabase.from("contas_bancarias").select("saldo_inicial_data").eq("tenant_id", tenantId).eq("id", contaId).maybeSingle<{ saldo_inicial_data: string | null }>(),
    supabase
      .from("conciliacao_fechamentos")
      .select("ate")
      .eq("tenant_id", tenantId)
      .eq("conta_bancaria_id", contaId)
      .eq("ativo", true)
      .maybeSingle<{ ate: string }>(),
  ]).then(([contaRes, fechadoRes]) => {
    const inicioDaConta = contaRes.data?.saldo_inicial_data ?? null;
    return { inicioDaConta, abertoDesde: inicioDoPeriodoAberto(inicioDaConta, fechadoRes.data?.ate ?? null) };
  });
  const pagina = (desde: string | null) => (de: number, ate: number) => {
    const q = supabase.from("vw_extrato_linhas").select("*").eq("tenant_id", tenantId).eq("conta_bancaria_id", contaId);
    return (pedidos ? q.in("data", pedidos) : q.gte("data", desde as string))
      .order("data", { ascending: true })
      .order("ordem", { ascending: true })
      .order("id", { ascending: true })
      .range(de, ate)
      .returns<ExtratoLinhaComSituacao[]>();
  };
  // Os dias pedidos são lidos junto com o período aberto (um ou dois dias
  // cabem numa página); todos os dias esperam por ele e vão de três em três.
  const [{ inicioDaConta, abertoDesde }, dosDias] = await Promise.all([
    periodoP,
    pedidos
      ? todasAsLinhas<ExtratoLinhaComSituacao>(pagina(null)).then(({ data, error }) => {
          if (error) console.error("[conciliacao.banco.linhas_dos_dias]", error.message);
          return data;
        })
      : null,
  ]);
  if (!abertoDesde) return vazio;
  // Os dias pedidos vão do começo da conta (os de mês fechado ficam na barra,
  // só para consulta, decisão 310); "todos" são só os do período aberto.
  const desdeDosPedidos = inicioDaConta ?? abertoDesde;
  const cruas = dosDias ? dosDias.filter((l) => l.data >= desdeDosPedidos) : await todasAsPaginas<ExtratoLinhaComSituacao>(pagina(abertoDesde), "linhas_dos_dias");
  if (!cruas.length) return vazio;
  const dias = pedidos;

  const conciliadas = cruas.filter((l) => l.conciliada);
  const [ligados, correcaoDaLinha, cauda, quemPorDocumento] = await Promise.all([
    comoNoExtrato(supabase, tenantId, { coluna: "extrato_linha_id", ids: conciliadas.map((l) => l.id) }),
    correcoesDasLinhas(supabase, tenantId, conciliadas),
    dias
      ? caudaDasLinhas(supabase, tenantId, contaId, inicioDaConta, conciliadas.map((l) => l.id))
      : inicioDaConta
        ? todasAsPaginas<CaudaCrua>(
            (de, ate) =>
              consultaDaCauda(supabase, tenantId, contaId, inicioDaConta)
                .not("extrato_linha_id", "is", null)
                .order("data", { ascending: true })
                .order("id", { ascending: true })
                .range(de, ate)
                .returns<CaudaCrua[]>(),
            "cauda_ligada",
          )
        : Promise.resolve([] as CaudaCrua[]),
    quemDosDocumentos(supabase, tenantId, [...new Set(cruas.flatMap((l) => documentosDoTexto(l.historico ?? "")))]),
  ]);
  return {
    linhas: montarLinhasDoBanco(cruas, ligados.crus, correcaoDaLinha, separarACauda(cauda).caudaPorLinha),
    extratoPorLancamento: ligados.porLancamento,
    quemPorDocumento,
  };
}

/**
 * Os lançamentos sem linha do banco, juntados como o banco os mostra:
 *
 * - a baixa e os juros dela (`juros_de_lancamento_id`, decisão 196);
 * - as partes de uma guia de imposto (`imposto_a_pagar_id`, decisão 141).
 *
 * As baixas dos itens de uma remessa NÃO se juntam aqui (decisão 202): o
 * Santander debita cada pagamento da remessa numa linha própria, e um
 * pagamento que falha sai noutro dia. O grupo da remessa vem à parte
 * (`remessasJaBaixadas`), para o banco que debita o total.
 *
 * Exportada para o teste.
 */
export function agruparComoNoBanco(crus: LancamentoCru[]): LancamentoSemLinha[] {
  const ids = new Set(crus.map((l) => l.id));
  // A chave de cada lançamento: o grupo a que ele pertence.
  const chave = (l: LancamentoCru): string => {
    if (l.origem === "juros_baixa" && l.juros_de_lancamento_id && ids.has(l.juros_de_lancamento_id)) {
      const baixa = crus.find((x) => x.id === l.juros_de_lancamento_id);
      return baixa ? chave(baixa) : `l:${l.id}`;
    }
    if (l.origem === "imposto_baixa" && l.imposto_a_pagar_id) return `g:${l.imposto_a_pagar_id}:${l.data_movimento}`;
    return `l:${l.id}`;
  };
  const grupos = new Map<string, LancamentoCru[]>();
  for (const l of crus) {
    const k = chave(l);
    grupos.set(k, [...(grupos.get(k) ?? []), l]);
  }
  const saida: LancamentoSemLinha[] = [];
  for (const membros of grupos.values()) {
    const base = membros.find((m) => m.origem !== "juros_baixa") ?? membros[0];
    const juros = r2(membros.filter((m) => m.origem === "juros_baixa").reduce((s, m) => s + Number(m.valor), 0));
    const principais = membros.filter((m) => m.origem !== "juros_baixa");
    saida.push({
      id: base.id,
      ids: membros.map((m) => m.id),
      data: base.data_movimento,
      valor: r2(membros.reduce((s, m) => s + assinado(m), 0)),
      juros: juros || undefined,
      descricao: base.descricao,
      origem: base.origem,
      fornecedor: base.fornecedores?.razao_social ?? base.fornecedores?.nome ?? null,
      forma: base.forma_pagamento,
      corrigivel:
        principais.length === 1 &&
        (base.origem === "avulsa_baixa" || base.origem === "titulo_baixa" || (base.origem === "pp_baixa" && !!base.pedido_compra_parcela_id)),
      cancelamento: principais.length === 1 ? cancelamentoDe(base) : null,
    });
  }
  return saida.sort((a, b) => a.data.localeCompare(b.data));
}

/**
 * As baixas dos itens de uma mesma remessa, no mesmo dia, juntas: o débito
 * da remessa inteira, para o banco que debita o total numa linha só (o passo
 * 1c do motor). Só grupos de duas baixas ou mais. Exportada para o teste.
 */
export function remessasJaBaixadas(
  lancamentos: LancamentoSemLinha[],
  crus: LancamentoCru[],
  remessaDoDocumento: Map<string, { id: string }>,
): RemessaBaixada[] {
  const cruPorId = new Map(crus.map((l) => [l.id, l]));
  const grupos = new Map<string, LancamentoSemLinha[]>();
  for (const l of lancamentos) {
    const c = cruPorId.get(l.id);
    const doc = c ? c.pedido_compra_parcela_id ?? c.conta_avulsa_id : null;
    const remessa = c && doc && (c.origem === "pp_baixa" || c.origem === "avulsa_baixa") ? remessaDoDocumento.get(doc) : undefined;
    if (!remessa) continue;
    const k = `r:${remessa.id}:${l.data}`;
    grupos.set(k, [...(grupos.get(k) ?? []), l]);
  }
  const saida: RemessaBaixada[] = [];
  for (const [k, membros] of grupos) {
    if (membros.length < 2) continue;
    const juros = r2(membros.reduce((s, m) => s + (m.juros ?? 0), 0));
    saida.push({
      id: k,
      ids: membros.flatMap((m) => m.ids),
      membros: membros.map((m) => m.id),
      data: membros[0].data,
      valor: r2(membros.reduce((s, m) => s + m.valor, 0)),
      juros: juros || undefined,
      descricao: `${membros.length} baixas da remessa, no mesmo dia`,
      origem: membros[0].origem,
      fornecedor: null,
      forma: membros[0].forma,
      corrigivel: false,
      cancelamento: null,
    });
  }
  return saida;
}
