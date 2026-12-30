/**
 * Os tipos e as constantes da aba Movimentação (decisão 299), fora do
 * arquivo do cliente: o servidor (`movimentacao-dados.ts`) também os usa.
 */

export type SituacaoDaLinha = "conciliado" | "a_conciliar" | "previsto" | "atrasado";
export type FiltroDeSituacao = SituacaoDaLinha | "todas";
export type FiltroDeTipo = "todos" | "entradas" | "saidas";

export type EdicaoDaLinha =
  // O lápis: o documento abre num pop-up por cima da tela (decisão 356).
  | { tipo: "avulsa"; id: string }
  | { tipo: "desembolso"; id: string }
  | { tipo: "detalhe"; chave: string; recebimento: boolean };

export interface LinhaDaMovimentacao {
  /** "lancamento:<id>", "historico:<id>" (a cauda da planilha) ou
   *  "<origem da vw_fluxo_caixa>:<id>" no previsto ("pp:<id>", "titulo:<id>"…). */
  chave: string;
  data: string;
  situacao: SituacaoDaLinha;
  credito: number;
  debito: number;
  /** O saldo previsto depois desta linha (realizado + previsto), na ordem
   *  da data. */
  saldo: number;
  /** O saldo só do realizado depois desta linha: o previsto não o muda. */
  saldoRealizado: number;
  /** O que o botão do fim da linha abre: a tela de edição do documento
   *  (avulsa, desembolso), ou o detalhe do título onde não há tela própria
   *  (PP, NF, fatura, baixa sem documento). Nulo na linha da planilha. */
  editar: EdicaoDaLinha | null;
  descricao: string;
  contraparte: string | null;
  job: string | null;
  centro: string;
  centroCompleto: string;
  tri: string;
  empresa: string | null;
  reg: string | null;
  /** Só no previsto: a conta é a padrão ou foi escolhida pelo Financeiro. */
  contaDoPrevisto: "padrao" | "financeiro" | null;
  /** Só no previsto: a conta que o sistema sugere e de onde ela vem — a da
   *  empresa (decisão 369), a do grupo ou a informada no lançamento. */
  contaSugerida: string | null;
  sugestaoDe: "empresa" | "grupo" | "lancamento" | null;
  /** Só no conciliado: ligado a uma linha do extrato do banco, ou marcado
   *  na mão pelo Financeiro (duplo clique, sem extrato). */
  conciliadoComo: "extrato" | "manual" | null;
  /** Quem marcou na mão e quando (nome · dd/mm/aaaa hh:mm). */
  conciliadoPor: string | null;
  /** A baixa foi estornada (o Extrato risca a linha). */
  estornada: boolean;
  /** Na conta com aplicação automática (decisão 370): o dinheiro que só foi
   *  da corrente para a aplicação, ou voltou. Não muda o saldo nem se concilia. */
  interna: boolean;
  /** O lançamento é da aplicação automática (o rendimento), não da corrente. */
  naAplicacao: boolean;
  /** Só no "a conciliar": a baixa se cancela na própria linha (proposta
   *  B8). Falso no resto, e na baixa que só se cancela pela tela dela. */
  cancelavel: boolean;
}

export interface ResumoDaMovimentacao {
  /** O saldo realizado na véspera do período (só o que passou na conta). */
  saldoAnterior: number;
  /** O que ficou em aberto com data antes do período, entradas menos
   *  saídas: o atrasado (venceu e não foi pago) e o previsto que ainda vai
   *  acontecer antes do período (quando o período é futuro). Entra no saldo
   *  anterior para o saldo previsto dizer quanto vai sobrar. */
  atrasadosAntes: number;
  previstosAntes: number;
  entradasRealizadas: number;
  saidasRealizadas: number;
  entradasPrevistas: number;
  saidasPrevistas: number;
  contagem: Record<FiltroDeSituacao, number>;
  /** Os movimentos automáticos com a aplicação no período, à parte. */
  internas: number;
  /** Linhas com o filtro aplicado (todas as páginas). */
  total: number;
}

export interface FiltrosDaMovimentacao {
  situacao: FiltroDeSituacao;
  tipo: FiltroDeTipo;
  busca: string;
  pagina: number;
  /** Mostra os movimentos automáticos com a aplicação. */
  internas: boolean;
  /** Quantos lançamentos por página: 10, 25, 50 ou 100. */
  porPagina: number;
}

export const OPCOES_POR_PAGINA = [10, 25, 50, 100] as const;
export const POR_PAGINA = 50;
