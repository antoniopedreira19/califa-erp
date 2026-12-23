"use client";

/**
 * Aba "Títulos a Pagar" (Tela 3.2) — a visão única de tudo que é pagável.
 *
 * O que entra aqui vem de duas tabelas, unificado no server component:
 * parcela de PP aprovada, lançamento avulso e ocorrência de recorrência.
 * O que a aba FAZ é uma coisa só: dar baixa e repactuar data. Aprovar e
 * rejeitar PP continua na aba de Pedidos de Produção — é a regra que o
 * protótipo escreve no rodapé e que o aviso ao pé da tabela repete.
 *
 * A linha PAGA não repete mais a baixa (08/09/2026). O subtítulo "Pago em
 * X · conta · centro de custo" que ficava sob a descrição saiu: o olho da
 * linha abre o `BaixaRegistradaDialog` com tudo aquilo, e lá o centro de
 * custo e o subtipo ocupam linhas próprias. Mesmo movimento feito na aba
 * Cartão e em Contas a Receber, no mesmo dia.
 *
 * Desde 29/09/2026 (decisão 120) o popup do olho tem duas ações: estornar
 * (transação nova, despesa negativa, o título continua pago) e cancelar a
 * baixa (o lançamento sai do extrato e o título volta para A pagar). A
 * linha com estorno mostra "estornado R$ X" sob o valor.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import {
  CalendarClock,
  CheckCheck,
  Eye,
  Info,
  Plus,
  Search,
  Undo2,
  Wallet,
} from "lucide-react";
import { AlterarDataEmLoteDialog } from "./alterar-data-em-lote-dialog";
import { CargaFlashDialog } from "./carga-flash-dialog";
import { BotaoCarteiraFlash } from "./carteira-flash-dialog";
import { botaoDoFlash } from "@/lib/financeiro/carteira-flash";
import { ReverterAprovacaoDialog } from "./reverter-aprovacao-dialog";
import { DesfazerBaixaEmLoteDialog, type ItemDoDesfazer } from "@/components/financeiro/desfazer-baixa-em-lote";
import { casaRecorte, descreverRecorte, somarTitulos, urlSemRecorte, type RecorteDoResumo } from "@/lib/financeiro/resumo";
import { BarraDoRecorte } from "../_resumo/barra-do-recorte";
import { GRUPO_DA_FATURA, tituloAPagarNoResumo } from "../_resumo/titulos-da-lista";
import { verbaAguardaProducao } from "@/lib/types";
import { cn } from "@/lib/utils";
import { DatePicker } from "@/components/ui/date-picker";
import type {
  ContaBancaria,
  FormaPagamento,
  OrigemTitulo,
  PlanoContaTipo,
  PlanoContaSubtipo,
  TituloPagarStatus,
  SituacaoVerba,
} from "@/lib/types";
import type { CartaoOption } from "@/components/financeiro/forma-pagamento-field";
import type { UltimaRetencao } from "@/components/financeiro/valor-da-baixa";
import type { FaturaDoCartaoNaBaixa } from "@/lib/financeiro/fatura-do-cartao";
import { ContaAvulsaDrawer } from "./conta-avulsa-drawer";
import {
  BaixaTituloDialog,
  type BaixaTituloAlvo,
} from "@/components/financeiro/baixa-titulo-dialog";
import { lerCompetencia, rotuloCurto } from "@/lib/cartoes/competencia";
import {
  BaixaRegistradaDialog,
  type BaixaDoTitulo,
  type BaixaRegistradaAlvo,
  type EstornoDaBaixa,
} from "@/components/financeiro/baixa-registrada-dialog";
import {
  cancelarBaixa,
  estornarValorDaBaixa,
} from "../actions-baixa-registrada";
import {
  EditarDataPagamentoDialog,
  type EditarDataAlvo,
} from "./editar-data-pagamento-dialog";
import {
  darBaixaTitulo,
  repactuarDataPagamento,
} from "./actions-titulos";
import {
  BaixaEmLoteDialog,
  BarraDeSelecao,
  CaixaDaLinha,
  CaixaDoCabecalho,
  elegivelDoLote,
  useSelecao,
  type TituloParaLote,
} from "@/components/financeiro/baixa-em-lote";
import {
  ORIGENS_PAGAR_NO_LOTE,
  type OrigemPagarNoLote,
} from "@/lib/financeiro/baixa-em-lote";
import { BarraDosFiltrosDeColuna, useFiltrosDeColuna, type ColunaFiltravel } from "@/components/ui/filtro-de-coluna";
import { PlanilhaDeTitulos } from "@/components/financeiro/planilha-de-titulos/planilha";
import { colunasFiltraveis } from "@/components/financeiro/planilha-de-titulos/colunas";
import { celulaData, celulaTexto, celulaValor, passaNaColuna } from "@/lib/calculos/filtro-de-coluna";
import type { ConfigDaVisao, FiltrosDaVisao } from "@/lib/validations/visao-do-grid";
import { BotaoDetalhes, type AcaoDoDetalhe } from "@/components/financeiro/detalhes-do-titulo/botao-detalhes";
import type { ExtrasDaPlanilha } from "@/lib/data/planilha-de-titulos";
import { linhaAPagar, prepararContexto, type FolhaTipoBadge, type Linha } from "../conciliacao/linhas-da-aba";
import {
  alvoDaBaixaAPagar,
  chaveDoLoteAPagar,
  motivoForaDoLoteAPagar,
  paraOLoteAPagar,
} from "../conciliacao/alvos-da-baixa";
import { ExportarRemessaCnabDialog } from "./remessa-cnab-dialog";
import { ExportarXlsxDialog, type Abrangencia } from "@/components/financeiro/exportar-xlsx-dialog";
import { detalhesParaExportar } from "./actions-exportar-xlsx";
import type { FiltroDaExportacao } from "./_exportar-contas-a-pagar-xlsx";
import type { VisoesSalvas } from "./visao/carregar";
import { useVisoes } from "./visao/use-visoes";
import { BarraDaVisao, type PedidoDeNome } from "./visao/barra";
import { PainelDaVisao, type AbaDoPainel } from "./visao/painel";
import { RodapeDeTotais, TitulosEmCards } from "./visao/rodape-e-cards";
import { CONFIG_PADRAO, TELA_TITULOS, campo, comStatus, filtrosEmTexto, mostrar, passaNosFiltros, tituloDe } from "./visao/modelo";
import {
  PaginacaoDaLista,
  usePaginacao,
  type PorPagina,
} from "@/components/financeiro/paginacao-da-lista";

// ---------------------------------------------------------------------------
// Tipo da linha
// ---------------------------------------------------------------------------

export interface TituloRow {
  /** Id da parcela (origem `pp`) ou da conta avulsa (demais origens). */
  id: string;
  origem: OrigemTitulo;
  /** `PP-00005`, `AVULSO` ou `RECORRÊNCIA` — o chip da coluna Origem. */
  origem_label: string;
  descricao: string;
  fornecedor_nome: string;
  /**
   * Decisão 067: o cadastro do fornecedor mudou depois que a PP tirou a
   * foto. Só origem `pp` pode acender — as outras quatro não têm foto e
   * mandam `false` explícito.
   *
   * **Obrigatório de propósito.** Como opcional, um produtor que
   * esquecesse de preencher devolveria `undefined` em silêncio, com `tsc`
   * limpo — e `undefined && …` simplesmente não pinta nada. O asterisco
   * sumiria sem ninguém perceber, que é exatamente o alçapão que este
   * campo já quase caiu uma vez (o `.map` não dispara a checagem de
   * propriedade extra do TypeScript).
   */
  cadastro_do_fornecedor_mudou: boolean;
  job_codigo: string;
  /**
   * Nome do job, ao lado do código, como na aba de PPs (16/09/2026).
   * Obrigatório pelo mesmo motivo do campo acima: origem sem job (avulsa,
   * recorrência, desembolso, fatura) manda `""` explícito.
   */
  job_nome: string;
  /** Data vigente de pagamento — o que a tela ordena e soma. */
  data_pagamento: string | null;
  /** Prazo negociado pela produção (PP) ou informado na criação (avulsa). */
  venc_original: string | null;
  data_pagamento_primeira: string | null;
  valor: number;
  parcela_numero: number;
  parcela_total: number;
  status: TituloPagarStatus;
  empresa_id: string;
  plano_conta_tipo_id: string | null;
  plano_conta_subtipo_id: string | null;
  pago_em: string | null;
  /** Conta, centro de custo (tipo) e subtipo da baixa. NÃO aparecem mais
   *  na linha (08/09/2026): só o olho, que abre a baixa registrada. */
  conta_nome: string | null;
  centro_nome: string | null;
  subtipo_nome: string | null;
  /**
   * O lançamento da baixa viva e a conta dele (decisão 120): o estorno se
   * pendura no primeiro e sugere a segunda. Nulos no título a pagar e na
   * fatura de cartão, que tem duas pernas e não tem estorno.
   */
  baixa_lancamento_id: string | null;
  baixa_conta_id: string | null;
  /** Estornos registrados sobre a baixa viva. Obrigatório: quem não tem
   *  manda `[]` explícito. */
  estornos_da_baixa: EstornoDaBaixa[];
  /**
   * Decisão 125: todas as baixas vivas do documento, da mais antiga para a
   * mais nova — parcela de PP e avulsa podem ter várias (baixa parcial),
   * cada uma com os impostos retidos dela. Os campos de uma baixa só, logo
   * acima, são os da ÚLTIMA. Obrigatório: sem baixa, `[]`.
   */
  baixas: BaixaDoTitulo[];
  /** O que as baixas quitaram: líquido + retidos. Falta = valor − baixado. */
  baixado: number;
  /** Já foi para uma remessa CNAB: só a baixa do que falta (o banco pagou
   *  o documento inteiro). */
  em_remessa: boolean;
  /** A remessa pagou o líquido, descontando a retenção da aprovação da PP
   *  (decisão 145): a baixa repete essa retenção. Falso na remessa que pagou
   *  o valor cheio, que segue sem retenção. */
  em_remessa_com_retencao: boolean;
  /** PP de verba de produção: só o valor inteiro, sem retenção (P3). */
  eh_verba: boolean;
  /** O fornecedor — chave do "Repetir as alíquotas". `null` sem fornecedor. */
  parte_id: string | null;
  /**
   * Forma de pagamento da conta avulsa ou recorrência.
   * Parcelas de PP ficam null (PP não tem forma_pagamento ainda).
   * Task 10 consome esses campos para separar cartões da aba comum.
   */
  forma_pagamento: FormaPagamento | null;
  /** Cartão de crédito associado. Null para PP ou formas sem cartão. */
  cartao_credito_id: string | null;
  /**
   * Intenção registrada na aprovação da PP ou no cadastro da avulsa
   * (decisão 093). Serve para PRÉ-PREENCHER a baixa, e só: não decide em
   * que aba a linha aparece — isso é `forma_pagamento`, que é a forma
   * REALIZADA (ou "cartão" quando a linha já está numa fatura). Sem isto
   * a PP aprovada "no cartão" chegava na baixa pedindo a forma de novo.
   */
  forma_prevista: FormaPagamento | null;
  cartao_previsto_id: string | null;
  /**
   * A fatura a que a linha pertence, quando pertence a alguma: item
   * confirmado na baixa, ou legado roteado antes da 093 que entra no
   * fechamento. É por ela que a aba Cartão liga a linha do extrato da
   * fatura às ações (estornar compra, ver a baixa). Obrigatório: origem
   * sem fatura manda `null`.
   */
  fatura_cartao_id: string | null;
  /**
   * Preenchido quando ESTA linha é um estorno — o id da compra que ela
   * desfaz. A aba Cartão mostra a linha como crédito e a subtrai da
   * fatura (29/08/2026).
   */
  /**
   * Onde a verba de produção está depois de paga (decisão 081) — só no
   * título de PP de verba; toda outra linha manda `null`. É o que alimenta
   * o status próprio e o filtro "Aguardando prestação".
   */
  verba_situacao: SituacaoVerba | null;
  /**
   * A PP de origem é urgente (decisão 077, pergunta 4a): a urgência não
   * termina na aprovação — o título sobe para o topo dos "a pagar" com a
   * mesma justificativa. Só PP tem urgência; toda outra origem manda
   * `false` e `null`. Obrigatório, pelo mesmo motivo do asterisco acima.
   */
  urgente: boolean;
  urgente_justificativa: string | null;
  /**
   * Decisão 137: a PP de origem paga por outra chave ou conta, e quem
   * pediu. Aparece só na baixa — a lista não muda (Tiago, 01/10/2026). Só
   * PP tem; toda outra origem manda `null` explícito.
   */
  fora_do_cadastro: BaixaTituloAlvo["foraDoCadastro"];
  /**
   * Módulo fiscal (decisão 139): o número da NF do fornecedor, que o
   * financeiro registrou na aprovação da PP. Decisão 152: as notas vêm do
   * cadastro `notas_fiscais_fornecedor`, e a PP com mais de uma mostra
   * todas ("602, 603"). A linha mostra "NF 602" embaixo do título, e o
   * lote e a aba Títulos da conciliação levam na referência ("PP-00110 ·
   * NF 602"). Null na PP sem NF registrada; toda outra origem manda `null`
   * explícito. Obrigatório pelo mesmo motivo do asterisco acima.
   */
  nf_numero: string | null;
  /** Decisão 311: título da folha cuja linha tem NF anexada. A baixa e a
   *  conciliação só oferecem a retenção na fonte da folha com ela. */
  folha_com_nf: boolean;
  /** Decisão 14/12/2026: categoria do título de folha, derivada de
   *  `folhas_pagamento.tipo` + `tipo_folha_ferias`. É isso que dirige o
   *  badge (`etiquetaDaFolha`) na lista de Títulos e na aba People.
   *  Null em toda outra origem (PP, avulso, desembolso, etc). */
  folha_tipo: FolhaTipoBadge | null;
  estorno_de_avulsa_id: string | null;
  /**
   * A COMPRA a que esta linha pertence — ela mesma, se for compra à vista
   * ou a primeira parcela; a cabeça, se for parcela do meio.
   *
   * É neste id que o estorno se prende: compra em 3x estornada por
   * inteiro é UM estorno do valor cheio, apontando para a cabeça
   * (29/08/2026). Fora do cartão, é o próprio id.
   */
  compra_id: string;
  /** Total da compra: a soma das parcelas dela. Uma parcela sozinha não
   *  é o teto do estorno. */
  compra_total: number;
  /**
   * Quanto desta COMPRA já foi estornado. Serve para a aba Cartão saber
   * se ainda cabe estorno e qual o teto. Sempre 0 fora do cartão.
   */
  estornado: number;
  /** O que só as colunas e os filtros da visão mostram (decisão 328).
   *  Obrigatório: origem que não tem o dado manda `null` explícito. */
  visao: {
    /** PP-00841, DES-0004, o código do avulso, o da fatura. */
    documento: string | null;
    cliente: string | null;
    projeto: string | null;
    emissao_nf: string | null;
    criado_em: string | null;
    aprovado_em: string | null;
    solicitante: string | null;
    aprovado_por: string | null;
    observacoes: string | null;
    /** Juros e multa das baixas (lançamento próprio, decisão 290). */
    juros: number;
    /** Só na Base Completa (decisão 355): o pedido que ainda não virou título
     *  ou que saiu dele. `null` no título de verdade, que diz a situação pelo
     *  status. */
    situacao: "em_avaliacao" | "rejeitado" | "cancelado" | null;
    enviado_em: string | null;
    encerrado_em: string | null;
    encerrado_por: string | null;
    motivo: string | null;
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Por que a baixa desta linha não aceita estorno (decisão 120). O estorno
 * é dinheiro que volta para uma conta bancária: a fatura de cartão não tem
 * (cancelar é o caminho), e o item pago no cartão já tem o "Estornar
 * compra", na fatura.
 */
function motivoSemEstorno(r: TituloRow): string | null {
  if (r.origem === "fatura_cartao") {
    return "Pagamento de fatura não tem estorno. Se foi lançado errado, cancele a baixa.";
  }
  if (r.forma_pagamento === "cartao_credito") {
    return "Pago no cartão: para devolver, use Estornar compra, na fatura do cartão.";
  }
  return null;
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

function formatMoney(n: number): string {
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Data de hoje em ISO local — não usar `toISOString`, que volta em UTC. */
function hojeISO(): string {
  const d = new Date();
  const mes = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mes}-${dia}`;
}

function somaDiasISO(iso: string, dias: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const base = new Date(y, m - 1, d + dias);
  const mes = String(base.getMonth() + 1).padStart(2, "0");
  const dia = String(base.getDate()).padStart(2, "0");
  return `${base.getFullYear()}-${mes}-${dia}`;
}

const CHIP_ORIGEM: Array<{ key: "todas" | OrigemTitulo; label: string }> = [
  { key: "todas", label: "Todas as origens" },
  { key: "pp", label: "PPs" },
  { key: "avulso", label: "Avulsos" },
  { key: "folha", label: "People" },
  { key: "recorrencia", label: "Recorrências" },
  { key: "desembolso", label: "Desembolsos" },
  { key: "pp_devolucao_verba", label: "Estornos de verba" },
  { key: "fatura_cartao", label: "Faturas de cartão" },
];

// ---------------------------------------------------------------------------
// Componente
// ---------------------------------------------------------------------------

/** "aguardando_prestacao": título de verba paga cuja prestação depende da
 *  produção — sem prestação ou reprovada (decisão 081, 4a). "parcial": com
 *  baixa e ainda faltando (decisão 125); ele também está em "A pagar". */
type StatusFiltro = FiltrosDaVisao["status"];

/** O estorno de verba é despesa negativa nas telas (decisão 081, 8a): no
 *  banco segue positivo, aqui abate as somas. */
function valorComSinal(r: TituloRow): number {
  return r.origem === "pp_devolucao_verba" ? -r.valor : r.valor;
}

/** O que falta pagar (decisão 125): o valor menos as baixas (líquido +
 *  retidos). */
function faltaPagar(r: TituloRow): number {
  return Math.max(0, Math.round((r.valor - r.baixado) * 100) / 100);
}

function ehParcial(r: TituloRow): boolean {
  return r.status === "a_pagar" && r.baixas.length > 0 && faltaPagar(r) > 0.004;
}

function casaStatus(r: TituloRow, status: StatusFiltro): boolean {
  if (status === "todos") return true;
  if (status === "aguardando_prestacao") return verbaAguardaProducao(r.verba_situacao);
  return status === "parcial" ? ehParcial(r) : r.status === status;
}

/** Com o sinal da devolução de verba. */
function comSinal(r: TituloRow, v: number): number {
  return r.origem === "pp_devolucao_verba" ? -v : v;
}

/**
 * O que saiu da conta num recorte de datas: cada baixa na data dela, pelo
 * líquido (decisão 125 — antes, o título inteiro na data da última baixa).
 * A fatura de cartão não tem baixa única (duas pernas): conta pelo título.
 */
function pagoNasDatas(r: TituloRow, casa: (data: string) => boolean): number {
  if (r.baixas.length === 0) {
    return r.status === "pago" && r.pago_em && casa(r.pago_em) ? valorComSinal(r) : 0;
  }
  return comSinal(
    r,
    r.baixas.reduce((acc, b) => (b.data && casa(b.data) ? acc + b.movimentado : acc), 0),
  );
}

// ---------------------------------------------------------------------------
// Baixa em lote (pedido do Tiago, 02/10/2026): quem entra, por que não e o
// título no formato do lote são os da aba Títulos da conciliação
// (`../conciliacao/alvos-da-baixa.ts`) desde a decisão 196.
// ---------------------------------------------------------------------------

/**
 * Os títulos das colunas com o filtro (decisão 165), para as colunas pedidas:
 * as da planilha, com a célula dela; as que só a visão tem, com o campo.
 */
function colunasDoFunil(chaves: string[], hoje: string): ColunaFiltravel<Linha>[] {
  const daPlanilha = colunasFiltraveis({
    contaId: null,
    hoje,
    rotuloContraparte: "Fornecedor",
    status: true,
    vencimento: true,
  }) as ColunaFiltravel<Linha>[];
  return chaves.flatMap((chave): ColunaFiltravel<Linha>[] => {
    const c = campo(chave);
    if (c.daPlanilha) return daPlanilha.filter((x) => x.chave === chave);
    const numero = c.tipo === "valor" || c.tipo === "numero";
    return [
      {
        chave,
        rotulo: c.rotulo,
        tipo: c.tipo === "data" || c.tipo === "valor" ? c.tipo : "texto",
        faixa: c.tipo === "valor",
        alinhar: numero ? "right" : "left",
        celula: (l) => {
          const v = c.ler(l, hoje);
          if (c.tipo === "data") return celulaData(v as string | null);
          if (c.tipo === "valor") return celulaValor(v as number | null, formatMoney);
          return celulaTexto(v === null ? null : String(v), typeof v === "number" ? v : undefined);
        },
      },
    ];
  });
}

interface Props {
  /** Base bruta — inclui a_pagar e pago (não cartão). Filtro é interno. */
  rows: TituloRow[];
  tenantId: string;
  contas: ContaBancaria[];
  tipos: PlanoContaTipo[];
  subtipos: PlanoContaSubtipo[];
  empresas: Array<{ id: string; nome: string }>;
  /** `cpf_cnpj` é a chave de busca e a segunda linha da opção do campo
   *  de fornecedor (decisão 067). Ele SÓ atravessa até aqui se cada
   *  fronteira declarar o campo: tipo de prop estreito não apaga o dado
   *  em tempo de execução, mas apaga do tipo — e o próximo `.map` no
   *  caminho o descartaria de vez, com `tsc` limpo. */
  fornecedores: Array<{ id: string; nome: string; cpf_cnpj?: string | null }>;
  clientes: Array<{ id: string; nome: string }>;
  regionais: Array<{ id: string; nome: string; ativo: boolean; empresa_id: string }>;
  /** Cartões de crédito ativos — repassados ao drawer de conta avulsa. */
  cartoes?: CartaoOption[];
  /** As faturas recentes dos cartões, para o campo Fatura da baixa no
   *  cartão (decisão 197). */
  faturasNaBaixa: FaturaDoCartaoNaBaixa[];
  /** A última retenção de cada fornecedor (por `parte_id`), para o
   *  "Repetir as alíquotas" da baixa (decisão 125). */
  ultimasRetencoes: Record<string, UltimaRetencao>;
  /** Botão "Exportar remessa Santander" já montado no server component,
   *  renderizado ao lado do "+ Lançamento Avulso" na toolbar. Módulo
   *  pgto-remessa. */
  exportarRemessaBotao?: React.ReactNode;
  /** Mesmos dados que alimentam `exportarRemessaBotao`, repassados pra
   *  cá pra abrir um 2º diálogo de remessa (só com os títulos marcados
   *  no sticky) a partir da seleção em lote. Opcional pra manter
   *  compatibilidade com outros callers (ex.: testes). */
  cnabContas?: import("./remessa-cnab-dialog").ContaSantanderElegivel[];
  cnabTitulos?: import("./remessa-cnab-dialog").TituloElegivelParaRemessa[];
  canGerarRemessa?: boolean;
  cnabEmpresas?: Array<{ id: string; nome: string }>;
  cnabRegionais?: Array<{ nome: string }>;
  /** Quem aprova folha pode devolver o título de folha para a aprovação
   *  (decisão 132). Obrigatório: a página decide, a lista não adivinha. */
  podeDevolverFolha: boolean;
  /** O dia de hoje em Brasília (decisão 195): o vencido e o trimestre. */
  hoje: string;
  /** Empresa → nome curto, para a coluna Empresa (a lista `empresas` leva a
   *  razão social, que é a do formulário). */
  nomesDasEmpresas: Record<string, string>;
  /** Regional, retenção da aprovação e itens da fatura (decisão 195). */
  extras: ExtrasDaPlanilha;
  /** Os títulos pagos no cartão: ficam na lista como "No cartão", com a
   *  fatura em que entraram (decisão 195), fora das somas do caixa. */
  pagosNoCartao: TituloRow[];
  /** O número do Resumo da Central que abriu a lista (decisão 315). `null`
   *  abre a lista inteira. */
  recorteInicial: RecorteDoResumo | null;
  /** As visões da pessoa e a que abre primeiro (decisão 328). */
  visoesSalvas: VisoesSalvas;
  /** O seletor de empresas do cabeçalho em texto ("Todas as empresas",
   *  "Hitlab, CCH"): entra no resumo do Exportar XLSX. */
  empresasDoFiltro: string;
}

const ROTULO_DO_STATUS_FILTRO: Record<StatusFiltro, string> = {
  a_pagar: "A pagar",
  parcial: "Parciais",
  aguardando_prestacao: "Aguardando prestação",
  pago: "Pagos",
  todos: "Todos",
  // Só a Base Completa usa (decisão 355); aqui não há botão para eles.
  em_avaliacao: "Em avaliação",
  recusados: "Rejeitados e cancelados",
};

function dataCurta(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

/** Decisão 348: por que o título pago não entra no desfazer em lote; null
 *  entra. O que fica fora se desfaz pelo olho, como sempre. */
function motivoForaDoDesfazer(r: TituloRow): string | null {
  if (r.origem === "fatura_cartao") return "Pagamento de fatura de cartão: cancele pela fatura.";
  if (r.fatura_cartao_id || r.forma_pagamento === "cartao_credito") return "Pago no cartão: desfaça pela fatura do cartão.";
  const porDocumento = r.origem === "desembolso" || r.origem === "pp_devolucao_verba";
  if (!porDocumento && !(r.baixas.length ? r.baixas.every((b) => b.lancamentoId) : r.baixa_lancamento_id)) {
    return "Baixa sem lançamento próprio: desfaça pelo olho.";
  }
  return null;
}

/** O título pago no formato do desfazer em lote (decisão 348). */
function itemDoDesfazer(r: TituloRow): ItemDoDesfazer {
  const baixas = r.baixas.length
    ? r.baixas
    : [{ lancamentoId: r.baixa_lancamento_id, data: r.pago_em, contaNome: r.conta_nome, contaBancariaId: r.baixa_conta_id, movimentado: r.valor }];
  return {
    chave: chaveDoLoteAPagar(r),
    titulo: `${r.origem_label}${r.parcela_total > 1 ? ` · ${r.parcela_numero}/${r.parcela_total}` : ""} · ${r.descricao}`,
    contraparte: r.fornecedor_nome !== "—" ? r.fornecedor_nome : null,
    baixas: baixas.map((b) => ({ lancamentoId: b.lancamentoId, data: b.data, contaNome: b.contaNome, contaBancariaId: b.contaBancariaId, movimentado: b.movimentado })),
    // Desembolso e devolução de verba se cancelam pelo documento, como no olho.
    cancelamentos:
      r.origem === "desembolso" || r.origem === "pp_devolucao_verba"
        ? [{ tipo: r.origem, id: r.id }]
        : baixas.flatMap((b) => (b.lancamentoId ? [{ tipo: "baixa" as const, id: b.lancamentoId }] : [])),
  };
}

export function TitulosPagarList({
  rows: rowsBruto,
  tenantId,
  contas,
  tipos,
  subtipos,
  empresas,
  fornecedores,
  clientes,
  regionais,
  cartoes = [],
  faturasNaBaixa,
  ultimasRetencoes,
  exportarRemessaBotao,
  cnabContas,
  cnabTitulos,
  canGerarRemessa = false,
  cnabEmpresas,
  cnabRegionais,
  podeDevolverFolha,
  hoje,
  nomesDasEmpresas,
  extras,
  pagosNoCartao,
  recorteInicial,
  visoesSalvas,
  empresasDoFiltro,
}: Props) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();

  // A visão aberta (decisão 328) guarda o status, a origem, os filtros, o
  // funil dos títulos, as colunas, os títulos por página e o modo. Chegando
  // pelo Resumo, abre limpa: a lista tem de somar o número clicado.
  const v = useVisoes(TELA_TITULOS, visoesSalvas, recorteInicial !== null);
  const { config } = v;
  const filtros = config.filtros;
  const mudarFiltros = (muda: (f: FiltrosDaVisao) => FiltrosDaVisao) => v.mudar((c) => ({ ...c, filtros: muda(c.filtros) }));
  const [painel, setPainel] = React.useState<AbaDoPainel | null>(null);
  const [pedidoDeNome, setPedidoDeNome] = React.useState<PedidoDeNome>(null);
  const statusFiltro: StatusFiltro = filtros.status;
  const setStatusFiltro = (s: StatusFiltro) => mudarFiltros((f) => comStatus(f, s));
  const filtroOrigem: "todas" | OrigemTitulo = filtros.origem;
  const setFiltroOrigem = (origem: FiltrosDaVisao["origem"]) => mudarFiltros((f) => ({ ...f, origem }));
  const contexto = React.useMemo(
    () =>
      prepararContexto({
        hoje,
        empresas: nomesDasEmpresas,
        tipos,
        subtipos,
        cartoes,
        contas,
        centroDoImposto: {},
        extras,
      }),
    [hoje, nomesDasEmpresas, tipos, subtipos, cartoes, contas, extras],
  );
  const [busca, setBusca] = React.useState("");
  // Filtro de período — só aplica quando o filtro de status inclui pagos.
  // Filtra por `pago_em` (ISO local). Datas vazias = sem limite naquele lado.
  const [dataDe, setDataDe] = React.useState<string>("");
  const [dataAte, setDataAte] = React.useState<string>("");

  const [recorte, setRecorte] = React.useState(recorteInicial);
  const noRecorte = React.useMemo(() => {
    const todas = [...rowsBruto, ...pagosNoCartao];
    if (!recorte) return todas;
    return todas.filter((r) => {
      const t = tituloAPagarNoResumo(r);
      return t !== null && casaRecorte(t, recorte, hoje);
    });
  }, [rowsBruto, pagosNoCartao, recorte, hoje]);

  // As linhas da planilha, uma vez só: os filtros da visão leem delas, e a
  // lista, o painel e as contagens usam as mesmas.
  const todasAsLinhas = React.useMemo(() => noRecorte.map((r) => linhaAPagar(r, contexto)), [noRecorte, contexto]);
  const linhaDoTitulo = React.useMemo(() => new Map(todasAsLinhas.map((l) => [tituloDe(l), l])), [todasAsLinhas]);

  // Recorte pelo status e pelos filtros da visão — o resto do componente
  // enxerga só isso.
  const rows = React.useMemo(
    () => todasAsLinhas.filter((l) => casaStatus(tituloDe(l), filtros.status) && passaNosFiltros(l, filtros, hoje)).map(tituloDe),
    [todasAsLinhas, filtros, hoje],
  );

  /** Quantos títulos uma visão mostra, para o seletor. */
  function contarNaVisao(c: ConfigDaVisao): number {
    const funil = colunasDoFunil(Object.keys(c.funil.filtros), hoje);
    return todasAsLinhas.filter(
      (l) =>
        casaStatus(tituloDe(l), c.filtros.status) &&
        (c.filtros.origem === "todas" || tituloDe(l).origem === c.filtros.origem) &&
        passaNosFiltros(l, c.filtros, hoje) &&
        funil.every((k) => {
          const cel = k.celula(l);
          return passaNaColuna(Array.isArray(cel) ? cel : [cel], c.funil.filtros[k.chave], !!k.faixa);
        }),
    ).length;
  }

  const [baixando, setBaixando] = React.useState<TituloRow | null>(null);
  // Decisão 253: o "Reverter aprovação" de PP, desembolso e folha ainda sem
  // baixa (substitui o "Devolver para a aprovação" da folha).
  const [revertendo, setRevertendo] = React.useState<TituloRow | null>(null);
  const reversivel = (r: TituloRow) =>
    (r.origem === "pp" || r.origem === "desembolso" || (r.origem === "folha" && podeDevolverFolha)) &&
    r.status !== "pago" &&
    !ehParcial(r);
  /** Título JÁ PAGO aberto para conferência — e para estornar, se for o
   *  caso. Clicar na linha paga é o que o abre (18/08/2026). */
  const [conferindo, setConferindo] = React.useState<TituloRow | null>(null);
  const [editando, setEditando] = React.useState<TituloRow | null>(null);
  const [erroAcao, setErroAcao] = React.useState<string | null>(null);
  const [toast, setToast] = React.useState<string | null>(null);
  const [exportandoSticky, setExportandoSticky] = React.useState(false);
  const [baixandoNfsSticky, setBaixandoNfsSticky] = React.useState(false);

  /**
   * "Criar e dar baixa": o lançamento é criado primeiro e a baixa vem
   * logo atrás. Como a linha nova só existe depois que o `router.refresh()`
   * do drawer volta do servidor, guardamos o id e abrimos a baixa assim
   * que ela aparece em `rows`.
   */
  const [baixarAposCriar, setBaixarAposCriar] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!baixarAposCriar) return;
    const nova = rowsBruto.find((r) => r.origem !== "pp" && r.id === baixarAposCriar);
    if (!nova) return;
    setBaixarAposCriar(null);
    setErroAcao(null);
    setBaixando(nova);
  }, [rowsBruto, baixarAposCriar]);

  React.useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  // O chip de origem conta respeitando a busca e o período ativos: o
  // número é literalmente "quantas linhas apareceriam se eu clicasse
  // aqui".
  const casaBusca = React.useCallback(
    (r: TituloRow, q: string) =>
      !q ||
      r.descricao.toLowerCase().includes(q) ||
      r.fornecedor_nome.toLowerCase().includes(q) ||
      r.job_codigo.toLowerCase().includes(q) ||
      r.job_nome.toLowerCase().includes(q) ||
      r.origem_label.toLowerCase().includes(q),
    [],
  );

  // Filtro de período só se aplica quando o filtro de status inclui pagos.
  // Filtra por `pago_em`. Em "a_pagar" os inputs ficam ocultos, retorna true.
  const mostraPeriodo = statusFiltro === "pago" || statusFiltro === "todos";
  const casaPeriodo = React.useCallback(
    (r: TituloRow) => {
      if (!mostraPeriodo) return true;
      if (!dataDe && !dataAte) return true;
      // Linhas ainda "a pagar" quando o filtro é "todos" passam sem período.
      if (r.status !== "pago") return true;
      const p = r.pago_em ?? "";
      if (!p) return false;
      if (dataDe && p < dataDe) return false;
      if (dataAte && p > dataAte) return false;
      return true;
    },
    [mostraPeriodo, dataDe, dataAte],
  );

  const contagemOrigem = React.useMemo(() => {
    const q = busca.trim().toLowerCase();
    const base = rows.filter((r) => casaBusca(r, q) && casaPeriodo(r));
    return {
      todas: base.length,
      pp: base.filter((r) => r.origem === "pp").length,
      avulso: base.filter((r) => r.origem === "avulso").length,
      folha: base.filter((r) => r.origem === "folha").length,
      recorrencia: base.filter((r) => r.origem === "recorrencia").length,
      desembolso: base.filter((r) => r.origem === "desembolso").length,
      pp_devolucao_verba: base.filter((r) => r.origem === "pp_devolucao_verba").length,
      fatura_cartao: base.filter((r) => r.origem === "fatura_cartao").length,
    };
  }, [rows, busca, casaBusca, casaPeriodo]);

  /** O que passa nos filtros de CIMA (status, origem, busca, período), na
   *  ordem de sempre. Os filtros dos títulos vêm depois, sobre esta lista. */
  const doTopo = React.useMemo(() => {
    const q = busca.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (filtroOrigem !== "todas" && r.origem !== filtroOrigem) return false;
        if (!casaPeriodo(r)) return false;
        return casaBusca(r, q);
      })
      .sort((a, b) => {
        // Urgente primeiro entre os "a pagar" (decisão 077, pergunta 4a):
        // a urgência da PP segue no título até ele ser pago.
        if (statusFiltro !== "pago") {
          const urgenteA = a.urgente && a.status === "a_pagar";
          const urgenteB = b.urgente && b.status === "a_pagar";
          if (urgenteA !== urgenteB) return urgenteA ? -1 : 1;
        }
        // Em "a pagar" o próximo vencimento vem primeiro; em "pagos" o mais
        // recente vem primeiro. "Todos": pagos abaixo, mais recente antes;
        // a pagar acima, por vencimento crescente.
        if (statusFiltro === "pago") {
          const paA = a.pago_em ?? "0000-00-00";
          const paB = b.pago_em ?? "0000-00-00";
          return paB.localeCompare(paA);
        }
        if (statusFiltro === "todos") {
          if (a.status !== b.status) return a.status === "a_pagar" ? -1 : 1;
          if (a.status === "pago") {
            return (b.pago_em ?? "0000-00-00").localeCompare(a.pago_em ?? "0000-00-00");
          }
        }
        return (a.data_pagamento ?? "9999-12-31").localeCompare(
          b.data_pagamento ?? "9999-12-31",
        );
      });
  }, [rows, filtroOrigem, busca, casaBusca, casaPeriodo, statusFiltro]);

  // Os filtros e a ordem dos títulos das colunas. `filtrados` é o que a
  // tabela mostra — e é dele que a baixa em lote tira os elegíveis: o
  // "selecionar todos" do cabeçalho só marca o que o filtro deixou, e o
  // título que some do filtro sai da seleção (`useSelecao`).
  //
  // Desde a decisão 195 a lista é a planilha de títulos: as linhas saem do
  // título pela mesma montagem da conciliação (`linhaAPagar`), e o filtro
  // pelo título vale sobre as colunas novas.
  const linhasDoTopo = React.useMemo(() => doTopo.map((r) => linhaDoTitulo.get(r)!), [doTopo, linhaDoTitulo]);
  // Filtro por "People" (folha): nenhum título de folha tem fornecedor ou
  // job vinculado. A coluna de Fornecedor fica só com "—" e a de Job só com
  // "Não Vinculado" — some junto com o filtro quando a aba é People.
  const colunasDaVisao = React.useMemo(
    () => config.colunas.filter((c) => filtroOrigem !== "folha" || (c !== "contraparte" && c !== "job")),
    [config.colunas, filtroOrigem],
  );
  const colunasDoFiltro = React.useMemo(() => colunasDoFunil(colunasDaVisao, hoje), [colunasDaVisao, hoje]);
  const colunasDaPlanilha = React.useMemo(
    () => ({
      colunas: colunasDaVisao.map((chave) => {
        const c = campo(chave);
        const numero = c.tipo === "valor" || c.tipo === "numero";
        return {
          chave,
          largura: c.largura,
          texto: c.daPlanilha
            ? null
            : { de: (l: Linha) => mostrar(c, l, hoje), direita: numero, mono: numero || c.tipo === "data" },
        };
      }),
    }),
    [colunasDaVisao, hoje],
  );
  const colunas = useFiltrosDeColuna<Linha>(linhasDoTopo, colunasDoFiltro, {
    controlado: { funil: config.funil, mudar: (muda) => v.mudar((c) => ({ ...c, funil: muda(c.funil) })) },
  });
  const filtrados = colunas.visiveis;
  /** "Ver todos": tira o recorte da lista e da URL. */
  function limparRecorte() {
    setRecorte(null);
    window.history.replaceState(null, "", urlSemRecorte(window.location.href));
  }
  const tipoDoRecorte = tipos.find((t) => t.id === recorte?.grupo);
  const textoDoRecorte = recorte
    ? descreverRecorte(
        recorte,
        recorte.grupo === GRUPO_DA_FATURA
          ? "Fatura de cartão"
          : tipoDoRecorte
            ? `${tipoDoRecorte.codigo} · ${tipoDoRecorte.nome}`
            : "Sem centro de custo",
        hoje,
      )
    : null;

  // Paginação (09/12/2026): corta só o que a planilha desenha. Exportar,
  // resumo, chips e o "marcar todos" seguem sobre `filtrados` inteiro.
  // Qualquer filtro (empresa, status, origem, busca, período, títulos das
  // colunas) ou a troca da quantidade por página volta para a página 1.
  const { porPagina } = config;
  const setPorPagina = (n: PorPagina) => v.mudar((c) => ({ ...c, porPagina: n }));
  const chaveDaPaginacao = JSON.stringify([
    empresasDoFiltro,
    v.ativa.id,
    filtros,
    busca.trim().toLowerCase(),
    dataDe,
    dataAte,
    colunas.emTexto,
    porPagina,
    recorte,
  ]);
  const paginacao = usePaginacao(filtrados.length, porPagina, chaveDaPaginacao);
  const daPagina = React.useMemo(
    () => filtrados.slice(paginacao.inicio, paginacao.fim),
    [filtrados, paginacao.inicio, paginacao.fim],
  );

  // Baixa em lote (pedido do Tiago, 02/10/2026): marcar vários títulos da
  // lista e dar baixa de uma vez. "Marcar todos" do cabeçalho segue os
  // visíveis; mas a seleção em si é preservada entre filtros — o
  // universo estável abaixo garante que só baixados (que saem do rowsBruto)
  // tirem a marca. Uma origem por lote (revisão da decisão 140, 05/10/2026).
  const elegiveis = filtrados.flatMap((l) => {
    const r = tituloDe(l);
    const t = motivoForaDoLoteAPagar(r) === null ? paraOLoteAPagar(r) : null;
    if (r.status === "pago") return motivoForaDoDesfazer(r) === null ? [{ chave: chaveDoLoteAPagar(r), origem: "desfazer" as const }] : [];
        return t ? [elegivelDoLote(t)] : [];
  });
  const universoDaSelecao = React.useMemo(
    () =>
      rowsBruto.flatMap((r) => {
        const t = motivoForaDoLoteAPagar(r) === null ? paraOLoteAPagar(r) : null;
        if (r.status === "pago") return motivoForaDoDesfazer(r) === null ? [{ chave: chaveDoLoteAPagar(r), origem: "desfazer" as const }] : [];
        return t ? [elegivelDoLote(t)] : [];
      }),
    [rowsBruto],
  );
  const selecao = useSelecao(elegiveis, { universoEstavel: universoDaSelecao });
  const [loteAberto, setLoteAberto] = React.useState(false);
  const [desfazendo, setDesfazendo] = React.useState(false);
  const [datasAberto, setDatasAberto] = React.useState(false);
  // Carteira Flash (decisão 344): os botões só aparecem com uma conta marcada.
  const temCarteiraFlash = contas.some((c) => c.controla_por_carga);
  const [flashAberto, setFlashAberto] = React.useState(false);
  const [flashIniciais, setFlashIniciais] = React.useState<string[]>([]);
  const abrirCargaFlash = (ids: string[]) => {
    setFlashIniciais(ids);
    setFlashAberto(true);
  };
  // Os selecionados vêm do rowsBruto (não de `filtrados`), pra que o
  // sticky conte os marcados escondidos pelo filtro — senão o botão "Dar
  // baixa em N" mentiria e o fluxo "marca, busca outro, marca" do Tiago
  // perderia o primeiro.
  const selecionadosRows = rowsBruto.filter((r) =>
    selecao.marcado(chaveDoLoteAPagar(r)),
  );
  // Decisão 348: os títulos pagos marcados, para desfazer a baixa.
  const pagosMarcados = selecionadosRows.filter((r) => r.status === "pago");
  const selecionados = selecionadosRows
    .map(paraOLoteAPagar)
    .filter((t): t is TituloParaLote => t !== null);

  // Remessa Santander a partir do sticky: abre o mesmo diálogo de exportar
  // CNAB, mas só com os títulos que estão marcados agora. Guardamos o
  // subset como snapshot (filtrado a cada clique no botão) e remontamos
  // o diálogo via `key` pra zerar o estado interno dele.
  const [remessaDoSticky, setRemessaDoSticky] = React.useState<{
    key: number;
    titulos: NonNullable<typeof cnabTitulos>;
  } | null>(null);

  // Mapeamento entre a origem da baixa em lote (`pp|avulso|recorrencia|folha`)
  // e a origem CNAB (`pp|avulsa|recorrente|folha`): só os `TituloParaLote`
  // do módulo "pagar" podem virar remessa, e só se a origem casar.
  const CNAB_ORIGEM_DO_LOTE: Record<
    OrigemPagarNoLote,
    import("./remessa-cnab-dialog").TituloElegivelParaRemessa["origemTipo"]
  > = {
    pp: "pp",
    avulso: "avulsa",
    recorrencia: "recorrente",
    folha: "folha",
  };
  const chavesCnabDosSelecionados = new Set(
    selecionados.flatMap((t) => {
      if (t.alvo.modulo !== "pagar") return [];
      const origemCnab = CNAB_ORIGEM_DO_LOTE[t.alvo.origem];
      return [`${origemCnab}:${t.alvo.id}`];
    }),
  );
  // Monta o subset que vai pra remessa: cruza com `cnabTitulos` por
  // (origemTipo, origemId). O que não bate (ex.: PP de verba cujo
  // destinatário ainda não tem PIX/banco cadastrado) fica de fora
  // silenciosamente; se ao abrir o diálogo nenhum sobrou, o botão fica
  // desabilitado — senão, abre com o que deu. Ser menos rígido aqui é
  // melhor UX do que travar o clique inteiro.
  const titulosParaRemessa =
    cnabTitulos?.filter((t) =>
      chavesCnabDosSelecionados.has(`${t.origemTipo}:${t.origemId}`),
    ) ?? [];
  const faltamNoCnab =
    chavesCnabDosSelecionados.size - titulosParaRemessa.length;
  const semNenhumElegivel =
    selecionados.length > 0 && titulosParaRemessa.length === 0;
  const remessaDesabilitada =
    !canGerarRemessa ||
    !cnabContas ||
    cnabContas.length === 0 ||
    selecionados.length === 0 ||
    semNenhumElegivel;
  const remessaTitle = !canGerarRemessa
    ? "Sem permissão pra gerar remessa"
    : !cnabContas || cnabContas.length === 0
      ? "Nenhuma conta Santander configurada"
      : semNenhumElegivel
        ? "Nenhum dos marcados entra em CNAB (destinatário sem PIX/banco, PP por boleto/guia/link ou fora da vw_a_pagar)"
        : faltamNoCnab > 0
          ? `Gerar remessa com os marcados — ${faltamNoCnab} fora por falta de dados de pagamento`
          : "Gerar remessa Santander com os títulos marcados";

  // Faixa de resumo — sobre a base bruta (todos os status), não sobre o
  // recorte do chip: é panorama do caixa. O corte de "mês" segue o mês
  // corrente local (America/Sao_Paulo). "Total pago (filtro)" respeita o
  // período quando ele está ativo.
  const aguardandoPrestacao = React.useMemo(
    () => rowsBruto.filter((r) => verbaAguardaProducao(r.verba_situacao)).length,
    [rowsBruto],
  );

  // Decisão 125: o "a pagar" soma o que FALTA de cada título, e os pagos
  // contam cada baixa na data dela, pelo que saiu da conta.
  const resumo = React.useMemo(() => {
    const hoje = hojeISO();
    const limite = somaDiasISO(hoje, 7);
    const mesAtual = hoje.slice(0, 7);
    const aPagar = rowsBruto.filter((r) => r.status === "a_pagar");
    const noPeriodo = (d: string) =>
      !mostraPeriodo || ((!dataDe || d >= dataDe) && (!dataAte || d <= dataAte));
    return {
      emAberto: aPagar.reduce((s, r) => s + comSinal(r, faltaPagar(r)), 0),
      semana: aPagar
        .filter((r) => {
          // Pelo vencimento, como a visão "Vencendo em 7 dias" (decisão 328).
          const vence = r.venc_original ?? r.data_pagamento;
          return vence && vence >= hoje && vence <= limite;
        })
        .reduce((s, r) => s + comSinal(r, faltaPagar(r)), 0),
      pagosHoje: rowsBruto.reduce((s, r) => s + pagoNasDatas(r, (d) => d === hoje), 0),
      pagosMes: rowsBruto.reduce(
        (s, r) => s + pagoNasDatas(r, (d) => d.slice(0, 7) === mesAtual),
        0,
      ),
      totalPago: rowsBruto.reduce((s, r) => s + pagoNasDatas(r, noPeriodo), 0),
    };
  }, [rowsBruto, mostraPeriodo, dataDe, dataAte]);

  // O mesmo `alvo` da aba Títulos da conciliação (decisão 196).
  const alvoBaixa: BaixaTituloAlvo | null = baixando
    ? alvoDaBaixaAPagar(baixando, ultimasRetencoes)
    : null;

  const alvoConferencia: BaixaRegistradaAlvo | null = conferindo
    ? {
        titulo: conferindo.descricao,
        origem:
          conferindo.origem === "pp"
            ? `Pedido de produção ${conferindo.origem_label}`
            : conferindo.origem === "recorrencia"
              ? `Recorrência · ${conferindo.descricao}`
              : conferindo.origem === "desembolso"
                ? `Desembolso ${conferindo.origem_label}`
                : conferindo.origem === "pp_devolucao_verba"
                  ? `Estorno de verba ${conferindo.origem_label.replace(/^ESTORNO /, "")}`
                  : conferindo.origem === "fatura_cartao"
                    ? `Fatura de cartão ${conferindo.origem_label}`
                    : conferindo.origem === "folha"
                      ? "People"
                      : "Lançamento avulso",
        parcela: `${conferindo.parcela_numero}/${conferindo.parcela_total}`,
        valor: conferindo.valor,
        vencOriginal: conferindo.venc_original,
        // As baixas do documento (decisão 125). A fatura de cartão não tem
        // um lançamento só (duas pernas): a baixa dela sai dos campos de
        // uma baixa só, e cancela pela fatura.
        baixas:
          conferindo.baixas.length > 0
            ? conferindo.baixas
            : [
                {
                  lancamentoId: conferindo.baixa_lancamento_id,
                  data: conferindo.pago_em,
                  contaNome: conferindo.conta_nome,
                  contaBancariaId: conferindo.baixa_conta_id,
                  centroNome: conferindo.centro_nome,
                  subtipoNome: conferindo.subtipo_nome,
                  movimentado: conferindo.valor,
                  retencoes: [],
                  estornos: conferindo.estornos_da_baixa,
                  ajuste: 0,
                  diferencaTipo: null,
                  antesDaNf: false,
                },
              ],
        viaCartao: conferindo.forma_pagamento === "cartao_credito",
        ehFaturaDeCartao: conferindo.origem === "fatura_cartao",
        ehTransferencia: false,
        ehVerba: conferindo.origem === "pp" && conferindo.eh_verba,
        semEstorno: motivoSemEstorno(conferindo),
      }
    : null;

  const alvoEdicao: EditarDataAlvo | null = editando
    ? {
        titulo: editando.descricao,
        origem:
          editando.origem === "pp"
            ? `${editando.origem_label} · ${editando.parcela_numero}/${editando.parcela_total}`
            : editando.origem === "desembolso"
              ? `Desembolso ${editando.origem_label}`
              : editando.origem === "pp_devolucao_verba"
                ? `Estorno de verba ${editando.origem_label.replace(/^ESTORNO /, "")}`
                : editando.origem_label,
        vencOriginal: editando.venc_original,
        primeiraData: editando.data_pagamento_primeira,
        dataAtual: editando.data_pagamento,
      }
    : null;

  // Exportar XLSX: os filtros de agora, em texto, para o modal e para a aba
  // "Sobre a exportação" do arquivo. Os quatro do topo sempre; período,
  // títulos das colunas e ordem só quando valem.
  const filtrosDaExportacao: FiltroDaExportacao[] = [
    { rotulo: "Empresa", valor: empresasDoFiltro },
    { rotulo: "Aba", valor: "Títulos a Pagar" },
    { rotulo: "Visão", valor: `${v.ativa.nome}${v.alterada(v.ativa.id) ? " (com alterações não salvas)" : ""}` },
    { rotulo: "Status", valor: ROTULO_DO_STATUS_FILTRO[statusFiltro] },
    { rotulo: "Origem", valor: CHIP_ORIGEM.find((c) => c.key === filtroOrigem)?.label ?? "Todas as origens" },
    ...(textoDoRecorte ? [{ rotulo: "Do Resumo", valor: textoDoRecorte }] : []),
    { rotulo: "Busca", valor: busca.trim() ? `“${busca.trim()}”` : "Nenhuma" },
    ...(mostraPeriodo && (dataDe || dataAte)
      ? [{
          rotulo: "Pago em",
          valor: dataDe && dataAte ? `${dataCurta(dataDe)} a ${dataCurta(dataAte)}` : dataDe ? `a partir de ${dataCurta(dataDe)}` : `até ${dataCurta(dataAte)}`,
        }]
      : []),
    ...filtrosEmTexto(filtros).map((f) => ({ rotulo: f.rotulo, valor: f.valor })),
    ...colunas.emTexto.filtros.map((f) => ({ rotulo: `Coluna ${f.rotulo}`, valor: f.valor })),
    { rotulo: "Ordem", valor: colunas.emTexto.ordem ?? "A da tela (urgentes primeiro, depois a data)" },
  ];

  async function exportarXlsx(abrangencia: Abrangencia) {
    const linhas =
      abrangencia === "marcados"
        ? selecionadosRows.map((r) => linhaAPagar(r, contexto))
        : filtrados;
    const res = await detalhesParaExportar(linhas.map((l) => l.chave));
    if (!res.ok) throw new Error(res.erro);
    const mod = await import("./_exportar-contas-a-pagar-xlsx");
    const { arquivo, nome } = await mod.montarPlanilhaDeContasAPagar({
      linhas,
      detalhes: res.detalhes,
      retencaoDaAprovacao: extras.retencaoDaAprovacao,
      filtros:
        abrangencia === "marcados"
          ? [{ rotulo: "Seleção", valor: `${linhas.length} ${linhas.length === 1 ? "título marcado" : "títulos marcados"} na lista` }]
          : filtrosDaExportacao,
      hoje,
      quem: res.quem,
    });
    mod.baixarArquivo(arquivo, nome);
    setToast(`Planilha exportada: ${nome}`);
  }

  const titulosFiltrados = React.useMemo(() => filtrados.map(tituloDe), [filtrados]);

  const caixaDe = (l: Linha) => {
    const r = tituloDe(l);
    const chaveLote = chaveDoLoteAPagar(r);
    const motivoLote = (r.status === "pago" ? motivoForaDoDesfazer(r) : motivoForaDoLoteAPagar(r)) ?? selecao.foraDaOrigem(chaveLote);
    return (
      <span title={motivoLote ?? undefined}>
        <CaixaDaLinha
          marcado={selecao.marcado(chaveLote)}
          onAlternar={() => selecao.alternar(chaveLote)}
          disponivel={motivoLote === null}
          motivo={motivoLote ?? undefined}
        />
      </span>
    );
  };

  const detalhesDe = (l: Linha) => {
    const r = tituloDe(l);
    // As ações que moravam soltas na linha (decisão 195): o olho do
    // parcial e, desde a 253, o "Reverter aprovação" (que também fica
    // embaixo da data prevista).
    const acoes: AcaoDoDetalhe[] = [];
    if (ehParcial(r)) {
      acoes.push({
        rotulo: "Ver as baixas",
        icone: Eye,
        onClick: () => {
          setErroAcao(null);
          setConferindo(r);
        },
      });
    }
    if (reversivel(r)) {
      acoes.push({
        rotulo: "Reverter aprovação",
        icone: Undo2,
        onClick: () => {
          setErroAcao(null);
          setRevertendo(r);
        },
      });
    }
    return (
      <BotaoDetalhes
        chave={l.chave}
        titulo={l.descricao}
        recebimento={l.entra}
        job={l.job}
        vencimentoDiferente={l.vencimento && l.vencimento !== l.dataPrevista ? l.vencimento : null}
        retencoes={l.valor.retencoes}
        rateio={l.rateio}
        acoes={acoes}
      />
    );
  };

  return (
    <div className="space-y-4">
      <BarraDaVisao
        v={v}
        contar={contarNaVisao}
        onPainel={setPainel}
        pedido={pedidoDeNome}
        onPedido={setPedidoDeNome}
        aviso={setToast}
      />
      <PainelDaVisao
        tela={TELA_TITULOS}
        aba={painel}
        onAba={setPainel}
        onFechar={() => setPainel(null)}
        visao={v.ativa}
        config={config}
        linhas={todasAsLinhas}
        hoje={hoje}
        onAplicar={(c) => {
          v.mudar(() => c);
          setPainel(null);
        }}
        onSalvar={async (c) => {
          // Primeiro vale na sessão: se a gravação falhar, nada se perde.
          v.mudar(() => c);
          setPainel(null);
          if (v.ativa.sistema) {
            setPedidoDeNome({ acao: "salvar_como", config: c });
            return;
          }
          const erro = await v.salvar(c);
          setToast(erro ?? `Visão “${v.ativa.nome}” salva.`);
        }}
      />

      {/* Linha 1: Status (esquerda) + botões de ação (direita extrema). */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Status
          </span>
          <StatusChip
            ativo={statusFiltro === "a_pagar"}
            onClick={() => setStatusFiltro("a_pagar")}
            label="A pagar"
          />
          <StatusChip
            ativo={statusFiltro === "parcial"}
            onClick={() => setStatusFiltro("parcial")}
            label="Parciais"
          />
          <StatusChip
            ativo={statusFiltro === "aguardando_prestacao"}
            onClick={() => setStatusFiltro("aguardando_prestacao")}
            label={
              aguardandoPrestacao > 0
                ? `Aguardando prestação · ${aguardandoPrestacao}`
                : "Aguardando prestação"
            }
          />
          <StatusChip
            ativo={statusFiltro === "pago"}
            onClick={() => setStatusFiltro("pago")}
            label="Pagos"
            titulo="Dos últimos 90 dias. Histórico completo em breve numa rota dedicada."
          />
          <StatusChip
            ativo={statusFiltro === "todos"}
            onClick={() => setStatusFiltro("todos")}
            label="Todos"
            titulo="A pagar + pagos dos últimos 90 dias. Histórico completo em breve numa rota dedicada."
          />
        </div>

        <div className="flex items-center gap-2">
          {temCarteiraFlash && <BotaoCarteiraFlash onNovaCarga={() => abrirCargaFlash([])} />}
          {/* Exportar XLSX: em todos os status, inclusive Pagos. */}
          <ExportarXlsxDialog
            relatorio="Contas a Pagar"
            conteudo="Cada título vem com job, cliente, fornecedor, retenções, pagamento e aprovação."
            totalFiltrados={filtrados.length}
            totalMarcados={selecionadosRows.length}
            filtros={filtrosDaExportacao}
            onExportar={exportarXlsx}
          />
        {statusFiltro !== "pago" && (
          <>
            {exportarRemessaBotao}
            <ContaAvulsaDrawer
              mode="criar"
              tenantId={tenantId}
              empresas={empresas}
              tipos={tipos}
              subtipos={subtipos}
              fornecedores={fornecedores}
              clientes={clientes}
              regionais={regionais}
              cartoes={cartoes}
              onCriadaParaBaixa={(id) => {
                setBusca("");
                // O lançamento novo tem de aparecer: os filtros da visão e os
                // dos títulos também limpam (só na sessão).
                v.mudar((c) => ({ ...c, filtros: CONFIG_PADRAO.filtros, funil: CONFIG_PADRAO.funil }));
                setBaixarAposCriar(id);
              }}
              trigger={
                <button
                  type="button"
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-california-red px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-california-red-hover"
                >
                  <Plus className="h-4 w-4" />
                  Lançamento Avulso
                </button>
              }
            />
          </>
        )}
        </div>
      </div>

      {textoDoRecorte && (
        <BarraDoRecorte
          texto={textoDoRecorte}
          quantidade={noRecorte.length}
          total={somarTitulos(noRecorte.map((r) => ({ valor: comSinal(r, faltaPagar(r)) })))}
          onLimpar={limparRecorte}
        />
      )}

      {/* Linha 2: busca (esquerda) + filtros de origem (após a busca). */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[240px] max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por título, fornecedor ou job..."
            className="w-full rounded-lg border border-border bg-white py-2 pl-9 pr-3 text-sm focus:border-california-red focus:outline-none"
          />
        </div>
        {CHIP_ORIGEM.map((c) => (
          <Chip
            key={c.key}
            ativo={filtroOrigem === c.key}
            onClick={() => setFiltroOrigem(c.key)}
            label={c.label}
            count={contagemOrigem[c.key]}
          />
        ))}
      </div>

      {/* Faixa de resumo — panorama do caixa. Itens fixos; o período só
          aparece quando o filtro de status inclui pagos. */}
      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card px-4 py-3">
        <ResumoItem
          icone={<Wallet className="h-3.5 w-3.5 text-california-red" />}
          label="Em aberto"
          valor={resumo.emAberto}
        />
        <div className="h-5 w-px bg-border" />
        <ResumoItem
          icone={<CalendarClock className="h-3.5 w-3.5 text-muted-foreground" />}
          label="Vencendo em 7 dias"
          valor={resumo.semana}
        />
        <div className="h-5 w-px bg-border" />
        <ResumoItem
          icone={<CheckCheck className="h-3.5 w-3.5 text-emerald-700" />}
          label="Pagos este mês"
          valor={resumo.pagosMes}
        />
        {mostraPeriodo && (
          <>
            <div className="h-5 w-px bg-border" />
            <ResumoItem
              icone={<Wallet className="h-3.5 w-3.5 text-muted-foreground" />}
              label="Total pago (filtro)"
              valor={resumo.totalPago}
            />
            {/* Filtro de período — ancorado à direita do card. Cada
                DatePicker traz seu próprio X pra limpar. */}
            <div className="ml-auto flex items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Pago em
              </span>
              <div className="w-[160px]">
                <DatePicker
                  name="pago_em_de"
                  defaultValue={dataDe}
                  placeholder="De"
                  onDateChange={(d) => setDataDe(d ? format(d, "yyyy-MM-dd") : "")}
                  className="h-9 px-3 text-xs"
                />
              </div>
              <span className="text-xs text-muted-foreground">até</span>
              <div className="w-[160px]">
                <DatePicker
                  name="pago_em_ate"
                  defaultValue={dataAte}
                  placeholder="Até"
                  onDateChange={(d) => setDataAte(d ? format(d, "yyyy-MM-dd") : "")}
                  className="h-9 px-3 text-xs"
                />
              </div>
            </div>
          </>
        )}
      </div>

      {/* Tabela — table-fixed para caber na largura da página sem scroll horizontal.
          Larguras em % para escalar com o container; Título e Fornecedor
          absorvem sobra e truncam quando precisa.

          O cabeçalho segue o alinhamento do conteúdo da coluna, como na
          aba Cartão: texto (Título, Fornecedor, Job) à esquerda, dinheiro à
          direita, o resto centralizado. Até 16/09/2026 todos os cabeçalhos
          eram centralizados, e com a página mais larga o "Título" ficava
          visivelmente solto do texto embaixo dele.

          A 1ª coluna é a seleção da baixa em lote (02/10/2026), da largura
          da coluna de caixas da remessa CNAB (`w-10`). Título e Fornecedor
          cederam 5% para ela: com as porcentagens somando 100% e mais 40px
          fixos, a tabela passaria da largura da página.

          Filtro pelo título (09/10/2026): o botão do título soma 16 px (a
          seta do funil) e, com a coluna ordenada, mais 14 px (a seta da
          ordem). Só "Parcela" não cabia: em 5% (≈ 83 px, 67 px úteis) o
          "PARCELA" com as duas setas pede 84 px e invadia o Status. Ela foi
          a 6% (≈ 100 px) e o Título, que quebra linha, cedeu o 1% (16% →
          15%). As outras colunas cabem com folga, medidas a 1838 px. */}
      {colunas.ativo && (
        <BarraDosFiltrosDeColuna
          visiveis={colunas.visiveis.length}
          total={colunas.total}
          singular="título"
          plural="títulos"
          onLimpar={colunas.limpar}
        />
      )}

      {/* A caixa de marcar vazia fica clara (09/12/2026, pedido do Gustavo):
          o preto nativo chamava atenção demais numa lista longa. Marcada,
          parcial ou com o mouse em cima, volta ao normal. A desligada desce
          junto, para continuar mais apagada que a vazia. Só nesta tela: a
          caixa é compartilhada (`baixa-em-lote.tsx`). */}
      <div className="[&_input[type=checkbox]:not(:checked):not(:indeterminate):not(:disabled):not(:hover)]:opacity-55 [&_input[type=checkbox]:disabled]:opacity-20">
      {config.modo === "cards" ? (
        <TitulosEmCards
          linhas={daPagina}
          colunas={colunasDaVisao}
          hoje={hoje}
          vazio="Nenhum título encontrado com esses filtros."
          caixa={caixaDe}
          caixaNosPagos
          detalhes={detalhesDe}
          onBaixar={(l) => {
            setErroAcao(null);
            setBaixando(tituloDe(l));
          }}
          onVerBaixas={(l) => {
            setErroAcao(null);
            setConferindo(tituloDe(l));
          }}
        />
      ) : (
      <PlanilhaDeTitulos<Linha>
        visao={colunasDaPlanilha}
        linhas={daPagina}
        contaId={null}
        hoje={hoje}
        colunaStatus
        colunaVencimento
        titulo={(chave) => colunas.titulo(chave)}
        cabecalhoDaSelecao={<CaixaDoCabecalho {...selecao.cabecalho} />}
        caixa={caixaDe}
          caixaNosPagos
        onBaixar={(l) => {
          setErroAcao(null);
          setBaixando(tituloDe(l));
        }}
        onEditarData={(l) => {
          setErroAcao(null);
          setEditando(tituloDe(l));
        }}
        onVerBaixas={(l) => {
          setErroAcao(null);
          setConferindo(tituloDe(l));
        }}
        aoReverter={(l) => {
          // Decisões 253 e 321: o "Reverter" embaixo da data prevista.
          const r = tituloDe(l);
          if (!reversivel(r)) return null;
          return () => {
            setErroAcao(null);
            setRevertendo(r);
          };
        }}
        detalhes={detalhesDe}
        vazio={
          doTopo.length > 0
            ? "Nenhum título com esse filtro."
            : rows.length === 0
              ? statusFiltro === "a_pagar"
                ? "Nenhum título a pagar. Aprove um Pedido de Produção ou crie um lançamento avulso."
                : statusFiltro === "pago"
                  ? "Nenhum título pago ainda. Baixas registradas aparecerão aqui."
                  : "Nenhum título encontrado."
              : "Nenhum título encontrado com esses filtros."
        }
      />
      )}
      </div>

      <RodapeDeTotais titulos={titulosFiltrados} selecionados={selecionadosRows} />

      <PaginacaoDaLista
        total={filtrados.length}
        pagina={paginacao.pagina}
        totalPaginas={paginacao.totalPaginas}
        inicio={paginacao.inicio}
        fim={paginacao.fim}
        porPagina={porPagina}
        onPorPagina={setPorPagina}
        onIrPara={paginacao.irPara}
        singular="título"
        plural="títulos"
      />

      {/* Baixa em lote: a barra da seleção — quantos títulos, o que sai da
          conta e "Dar baixa". Gruda no pé da tela enquanto a lista rola, e
          some sem seleção. Também carrega Exportar planilha e Baixar NFs,
          espelho do sticky da aba People. */}
      <BarraDeSelecao
        itens={selecionados}
        onLimpar={selecao.limpar}
        onBaixar={() => setLoteAberto(true)}
        desfazer={{
          quantos: pagosMarcados.length,
          total: pagosMarcados.reduce((s, r) => s + (r.baixas.length ? r.baixas.reduce((x, b) => x + b.movimentado, 0) : r.valor), 0),
          sentido: "pagar",
          onDesfazer: () => setDesfazendo(true),
        }}
        onAlterarData={() => setDatasAberto(true)}
        onCarregarFlash={temCarteiraFlash && botaoDoFlash(selecionadosRows).pode ? () => abrirCargaFlash(selecionadosRows.map((r) => r.id)) : undefined}
        carregarFlashTitle={temCarteiraFlash ? botaoDoFlash(selecionadosRows).title : undefined}
        onRemessa={
          cnabContas && cnabTitulos
            ? () =>
                setRemessaDoSticky({
                  key: Date.now(),
                  titulos: titulosParaRemessa,
                })
            : undefined
        }
        remessaDesabilitada={remessaDesabilitada}
        remessaTitle={remessaTitle}
        exportando={exportandoSticky}
        onExportar={async () => {
          if (exportandoSticky || selecionadosRows.length === 0) return;
          setExportandoSticky(true);
          try {
            const mod = await import("./_titulos-exportar-excel");
            await mod.exportarTitulosEmExcel(selecionadosRows, nomesDasEmpresas);
          } catch (err) {
            setErroAcao(
              `Falha ao exportar: ${err instanceof Error ? err.message : "erro desconhecido"}`,
            );
          } finally {
            setExportandoSticky(false);
          }
        }}
        baixandoNfs={baixandoNfsSticky}
        onBaixarNfs={async () => {
          if (baixandoNfsSticky || selecionadosRows.length === 0) return;
          // Só PP (via parcela) e títulos vindos de contas_avulsas (avulso,
          // recorrência, folha, desembolso) têm anexo de NF neste zip; o
          // id do TituloRow já é o da parcela (pp) ou o da conta_avulsa
          // (demais).
          const itens = selecionadosRows
            .map((r) => {
              if (r.origem === "pp") return { tipo: "pp" as const, id: r.id };
              if (
                r.origem === "avulso" ||
                r.origem === "recorrencia" ||
                r.origem === "folha" ||
                r.origem === "desembolso"
              ) {
                return { tipo: "avulsa" as const, id: r.id };
              }
              return null;
            })
            .filter((i): i is { tipo: "pp" | "avulsa"; id: string } => i !== null);
          if (itens.length === 0) {
            setToast("Nenhuma origem com NF anexável na seleção.");
            return;
          }
          setBaixandoNfsSticky(true);
          try {
            const res = await fetch(
              "/api/financeiro/contas-a-pagar/titulos/nfs-zip",
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ itens }),
              },
            );
            if (!res.ok) {
              const texto = await res.text().catch(() => "");
              setErroAcao(`Falha ao baixar NFs (${res.status}). ${texto}`);
              return;
            }
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            const nomeHoje = new Date()
              .toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })
              .replace(/\//g, "-");
            a.download = `nfs-titulos-${nomeHoje}.zip`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          } catch (err) {
            setErroAcao(
              `Falha ao baixar NFs: ${err instanceof Error ? err.message : "erro desconhecido"}`,
            );
          } finally {
            setBaixandoNfsSticky(false);
          }
        }}
      />

      {remessaDoSticky && cnabContas && (
        <ExportarRemessaCnabDialog
          key={remessaDoSticky.key}
          contasSantander={cnabContas}
          titulos={remessaDoSticky.titulos}
          canGerar={canGerarRemessa}
          abrirAoMontar
          preMarcarTodos
          semTrigger
          onFechar={() => setRemessaDoSticky(null)}
          empresasDisponiveis={cnabEmpresas}
          regionaisDisponiveis={cnabRegionais}
        />
      )}

      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <Info className="h-3.5 w-3.5" />
        Baixa é feita aqui. A aprovação e a rejeição continuam na aba de
        Pedidos de Produção; antes da baixa, o “Reverter” embaixo da data prevista desfaz a
        aprovação (volta para avaliação ou rejeita). O olho do título pago e o
        ⓘ do parcial abrem as baixas para conferir e, se preciso, estornar ou
        cancelar.
      </p>

      {revertendo && (
        <ReverterAprovacaoDialog
          origem={revertendo.origem as "pp" | "desembolso" | "folha"}
          tituloId={revertendo.id}
          descricao={
            revertendo.origem === "folha" ? revertendo.descricao : `${revertendo.origem_label} · ${revertendo.descricao}`
          }
          valor={revertendo.valor}
          open={revertendo !== null}
          onOpenChange={(o) => {
            if (!o) setRevertendo(null);
          }}
        />
      )}

      <BaixaTituloDialog
        open={baixando !== null}
        onOpenChange={(o) => {
          if (!o) {
            setBaixando(null);
            setErroAcao(null);
          }
        }}
        alvo={alvoBaixa}
        contas={contas}
        tipos={tipos}
        subtipos={subtipos}
        cartoes={cartoes}
        faturas={faturasNaBaixa}
        cartaoPlanejadoId={baixando?.cartao_credito_id ?? baixando?.cartao_previsto_id ?? null}
        pending={pending}
        erro={erroAcao}
        onConfirm={(payload) => {
          const alvo = baixando;
          if (!alvo) return;
          startTransition(async () => {
            const res = await darBaixaTitulo({
              origem: alvo.origem,
              id: alvo.id,
              ...payload,
            });
            if (!res.ok) {
              setErroAcao(res.message);
              return;
            }
            setBaixando(null);
            setErroAcao(null);
            // No cartão nada foi para a conciliação de conta bancária: o
            // item entrou numa fatura, e o toast diz em qual (093 §13). A
            // fatura vem do SERVIDOR — a da data do pagamento pode já ter
            // fechado, e aí o banco rola para a próxima aberta.
            const cartao =
              payload.forma_pagamento === "cartao_credito"
                ? cartoes.find((c) => c.id === payload.cartao_credito_id) ?? null
                : null;
            const competencia = res.fatura
              ? lerCompetencia(res.fatura.competencia_fechamento.slice(0, 7))
              : null;
            const retidoNaBaixa =
              payload.retencoes.reduce((acc, r) => acc + Math.round(r.valor * 100), 0) / 100;
            const liquido = Math.round((payload.valor_baixa - retidoNaBaixa) * 100) / 100;
            // Com desconto do fornecedor (307) o título fica quitado: o que
            // não foi pago é o desconto, não um saldo a pagar.
            const diferenca = Math.round((faltaPagar(alvo) - payload.valor_baixa) * 100) / 100;
            const comDesconto = payload.diferenca_tipo === "desconto";
            const resta = comDesconto ? 0 : diferenca;
            setToast(
              res.fatura
                ? `Confirmado no cartão · ${formatMoney(alvo.valor)} entrou na fatura${competencia ? ` de ${rotuloCurto(competencia)}` : ""}${cartao ? ` do ${cartao.nome}` : ""} (${res.fatura.codigo}).`
                : `Baixa registrada · ${formatMoney(liquido)} enviado para a conciliação.` +
                    (payload.juros > 0
                      ? ` Mais ${formatMoney(payload.juros)} de juros e multa, no centro de custo do título.`
                      : "") +
                    (retidoNaBaixa > 0
                      ? ` ${formatMoney(retidoNaBaixa)} retidos, a recolher.`
                      : "") +
                    (comDesconto && diferenca > 0.004
                      ? alvo.origem === "pp" && alvo.eh_verba
                        ? ` ${formatMoney(diferenca)} pagos a menos: verba quitada.`
                        : ` Desconto de ${formatMoney(diferenca)}: título quitado.`
                      : "") +
                    (resta > 0.004 ? ` Faltam ${formatMoney(resta)}.` : ""),
            );
            router.refresh();
          });
        }}
      />

      <BaixaRegistradaDialog
        open={conferindo !== null}
        onOpenChange={(o) => {
          if (!o) {
            setConferindo(null);
            setErroAcao(null);
          }
        }}
        alvo={alvoConferencia}
        // A página já traz só contas ativas e sem cartão.
        contas={contas.map((c) => ({ id: c.id, nome: c.nome, banco: c.banco }))}
        pending={pending}
        erro={erroAcao}
        onDarBaixaNoRestante={() => {
          const alvo = conferindo;
          if (!alvo) return;
          setConferindo(null);
          setErroAcao(null);
          setBaixando(alvo);
        }}
        onCancelar={(baixa, motivo) => {
          const alvo = conferindo;
          if (!alvo) return;
          // PP, avulso, recorrência e folha cancelam AQUELA baixa (decisão
          // 125); desembolso, devolução de verba e fatura têm uma baixa só
          // e cancelam pelo documento.
          const porBaixa =
            baixa.lancamentoId !== null &&
            (alvo.origem === "pp" ||
              alvo.origem === "avulso" ||
              alvo.origem === "recorrencia" ||
              alvo.origem === "folha");
          startTransition(async () => {
            const res = porBaixa
              ? await cancelarBaixa({ tipo: "baixa", id: baixa.lancamentoId, motivo })
              : await cancelarBaixa({ tipo: alvo.origem, id: alvo.id, motivo });
            if (!res.ok) {
              setErroAcao(res.message);
              return;
            }
            setConferindo(null);
            setErroAcao(null);
            const sobraBaixa = porBaixa && alvo.baixas.length > 1;
            setToast(
              alvo.origem === "fatura_cartao"
                ? `Pagamento cancelado · a fatura ${alvo.origem_label} voltou para Fechada.`
                : `Baixa cancelada · ${formatMoney(baixa.movimentado)}${res.juros > 0 ? ` e ${formatMoney(res.juros)} de juros e multa` : ""} saíram do extrato e o título voltou para ${sobraBaixa ? "Parcial" : "A pagar"}.`,
            );
            router.refresh();
          });
        }}
        onEstornar={(baixa, dados) => {
          const alvo = conferindo;
          if (!alvo || !baixa.lancamentoId) return;
          const lancamentoId = baixa.lancamentoId;
          startTransition(async () => {
            const res = await estornarValorDaBaixa({
              lancamento_id: lancamentoId,
              data: dados.data,
              conta_bancaria_id: dados.contaBancariaId,
              valor: dados.valor,
              motivo: dados.motivo,
            });
            if (!res.ok) {
              setErroAcao(res.message);
              return;
            }
            setConferindo(null);
            setErroAcao(null);
            setToast(
              `Estorno registrado · ${formatMoney(dados.valor)} ${alvo.origem === "pp_devolucao_verba" ? "saiu da" : "voltou para a"} conta em ${formatDate(dados.data)}. A baixa continua como está.`,
            );
            router.refresh();
          });
        }}
      />

      <EditarDataPagamentoDialog
        open={editando !== null}
        onOpenChange={(o) => {
          if (!o) {
            setEditando(null);
            setErroAcao(null);
          }
        }}
        alvo={alvoEdicao}
        pending={pending}
        erro={erroAcao}
        onSalvar={(novaData) => {
          const alvo = editando;
          if (!alvo) return;
          startTransition(async () => {
            const res = await repactuarDataPagamento({
              origem: alvo.origem,
              id: alvo.id,
              data_pagamento: novaData,
            });
            if (!res.ok) {
              setErroAcao(res.message);
              return;
            }
            setEditando(null);
            setErroAcao(null);
            setToast(`Data de pagamento atualizada para ${formatDate(novaData)}.`);
            router.refresh();
          });
        }}
      />

      {/* Data prevista em lote (decisão 329): quem mudou sai da seleção, quem
          falhou continua marcado e no pop-up, com o motivo. */}
      <AlterarDataEmLoteDialog
        open={datasAberto}
        onOpenChange={setDatasAberto}
        linhas={selecionadosRows}
        onConcluido={(alteradas, data, fechar) => {
          if (fechar) {
            setDatasAberto(false);
            selecao.limpar();
            setToast(
              `Data prevista de ${alteradas.length} ${alteradas.length === 1 ? "título" : "títulos"} alterada para ${formatDate(data)}.`,
            );
          } else {
            alteradas.forEach((r) => selecao.alternar(chaveDoLoteAPagar(r)));
          }
          router.refresh();
        }}
      />

      {/* Carregar no Flash (decisão 344): a carga e as baixas de uma vez. */}
      {temCarteiraFlash && (
        <CargaFlashDialog
          open={flashAberto}
          onOpenChange={setFlashAberto}
          linhas={rowsBruto}
          iniciais={flashIniciais}
          nomesDasEmpresas={nomesDasEmpresas}
          tipos={tipos}
          subtipos={subtipos}
          onConcluido={(mensagem) => {
            setFlashAberto(false);
            selecao.limpar();
            setToast(mensagem);
            router.refresh();
          }}
        />
      )}

      {/* Desfazer a baixa em lote (decisão 348): quem foi desfeito sai da
          seleção; quem falhou fica no pop-up, com o motivo. */}
      <DesfazerBaixaEmLoteDialog
        open={desfazendo}
        onOpenChange={setDesfazendo}
        sentido="pagar"
        itens={pagosMarcados.map(itemDoDesfazer)}
        onConcluido={(feitas, total, fechar) => {
          if (fechar) {
            setDesfazendo(false);
            selecao.limpar();
            setToast(`Baixa desfeita em ${total} ${total === 1 ? "título: voltou" : "títulos: voltaram"} para A pagar.`);
          } else feitas.forEach((c) => selecao.alternar(c));
          router.refresh();
        }}
      />

      {/* Baixa em lote: a data e a conta uma vez, uma baixa por título. */}
      <BaixaEmLoteDialog
        open={loteAberto}
        onOpenChange={setLoteAberto}
        itens={selecionados}
        contas={contas}
        tipos={tipos}
        subtipos={subtipos}
        cartoes={cartoes}
        faturas={faturasNaBaixa}
        onConcluido={(mensagem) => {
          selecao.limpar();
          setToast(mensagem);
        }}
      />

      {toast && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 shadow-elevated"
        >
          <CheckCheck className="h-4 w-4 shrink-0 text-emerald-700" />
          <span className="text-sm font-semibold text-emerald-900">{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-emerald-700 hover:text-emerald-900"
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Peças pequenas
// ---------------------------------------------------------------------------

function StatusChip({
  ativo,
  onClick,
  label,
  titulo,
}: {
  ativo: boolean;
  onClick: () => void;
  label: string;
  titulo?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={titulo}
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
        ativo
          ? "border-california-red bg-california-red text-white"
          : "border-border bg-white text-muted-foreground hover:border-california-red/50",
      )}
    >
      {label}
    </button>
  );
}

function Chip({
  ativo,
  onClick,
  label,
  count,
}: {
  ativo: boolean;
  onClick: () => void;
  label: string;
  count: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
        ativo
          ? "border-california-red bg-california-red text-white"
          : "border-border bg-white text-muted-foreground hover:border-california-red/50",
      )}
    >
      {label}
      <span
        className={cn(
          "tabular-nums",
          ativo ? "text-white/85" : "text-muted-foreground/70",
        )}
      >
        {count}
      </span>
    </button>
  );
}

function ResumoItem({
  icone,
  label,
  valor,
}: {
  icone: React.ReactNode;
  label: string;
  valor: number;
}) {
  return (
    <div className="flex items-center gap-2.5">
      {icone}
      <span className="whitespace-nowrap text-xs text-muted-foreground">{label}</span>
      <span className="font-mono text-sm font-bold tabular-nums">
        {formatMoney(valor)}
      </span>
    </div>
  );
}
