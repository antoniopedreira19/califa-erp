"use client";

/** ⚠️ Client component desde 21/08/2026, por causa de UMA coisa: a chave
 *  Bruto ⇄ Líquido. Ela vale para a planilha inteira — todos os grupos e
 *  o card de Totais —, então o estado tem que morar no ancestral comum
 *  dos três. Uma chave por grupo, como o design 3b desenha, deixaria o
 *  Totais sem bater com nenhum dos grupos.
 *
 *  Esta seção é a MESMA nas duas telas de job: a do GP (`/jobs/[jobId]`)
 *  e a do financeiro (`/financeiro/jobs/[jobId]`). Mexer aqui muda as
 *  duas, que é o que se quer — elas mostram a mesma planilha. */

import { COMITE_DA_PP_SEM_ACAO, type ComiteDaPP, type PedidoEmDecisao } from "@/lib/data/comite";
import * as React from "react";
import type { MidiaSystemDoJob } from "@/lib/calculos/midia-system";
import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Clock,
  ClipboardList,
  PiggyBank,
  Scale,
  Send,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { SAVE } from "@/app/(app)/_planilha/blocos";
import { cn, formatCurrency } from "@/lib/utils";
import { nomeVersao } from "@/lib/nome-versao";
import type {
  Job,
  VersaoOrcamento,
  VersaoOrcamentoGrupo,
  ItemPlanilhaJob,
  JobItemRealizado,
  PedidoCompraNaLista,
  PPAEmitir,
  Fornecedor,
  Empresa,
  ItemBv,
  CategoriaModeloPlanilha,
  VersaoOrcamentoMes,
} from "@/lib/types";
import { VISAO_BV_PADRAO, type VisaoBv } from "@/lib/calculos/bv-planilha";
import { useRouter } from "next/navigation";
import { ChaveBrutoLiquido } from "@/app/(app)/_planilha/chave-bruto-liquido";
import { MenuExibirColunas } from "@/app/(app)/_planilha/exibir-colunas";
import { DicasDeTeclado } from "@/app/(app)/_planilha/selecao";
import {
  SAVE_VAZIO,
  linhaTocaSave,
  situacaoDoSave,
  type EstadoSaveDaLinha,
} from "@/app/(app)/_planilha/save-coluna";
import {
  SaveDialog,
  type AcoesDoSaveNoJob,
  type LinhaDoSave,
  type MudancaNaLinha,
  type PortaDoConsumo,
} from "@/app/(app)/_planilha/save-dialog";
import type { SaldoDeSave } from "@/lib/data/saves";
import type { TomadorDaNf } from "./anexos-da-pp";
import {
  cancelarPedidoDeSave,
  enviarSavesParaAprovacao,
  registrarErrataDeSave,
  retirarSave,
  type ActionResult as ResultadoDaAcaoDeSave,
  aplicarSaveEmLoteNoJob,
} from "./save-errata-actions";
import {
  MenuSaveDoJob,
  RodapeDoSaveEmLote,
  desligarSaveEmLote,
  useSaveEmLoteAtivo,
} from "@/app/(app)/_planilha/save-em-lote";
import { itensComMudancas, type LinhaDoLote, type MudancaDoLote, type PedidoDoLote } from "@/lib/calculos/save-em-lote";
import {
  BotaoRecolherTodos,
  useGruposRecolhiveis,
} from "@/app/(app)/_planilha/recolher-grupos";
import {
  JobItemRealizadoTable,
  motivoDeNaoRemover,
  type GrupoDoJob,
} from "./job-item-realizado-table";
import { JobTotaisCard } from "./job-totais-card";
import { AlterarOrcadoButton } from "./alterar-orcado-button";
import { jobFechado, type PagamentosAtrasadosNaPlanilha } from "@/lib/pagamentos-atrasados";
import {
  BarraPagamentosAtrasados,
  BotaoConcluirPagamentosAtrasados,
  PagamentosAtrasadosNoFinanceiro,
  SeloPagamentosAtrasadosNaProducao,
} from "@/app/(app)/_pagamentos-atrasados/componentes";
import { EditarOrcadoButton } from "./editar-orcado-button";
import { EdicaoFinanceiroBarra } from "./edicao-financeiro-barra";
import {
  EdicaoFinanceiroConfirmarDialog,
  type ParcelaQueAcompanha,
  type RecebimentoSemPrevisao,
} from "./edicao-financeiro-confirmar-dialog";
import {
  preverAlteracaoComRevisao,
  registrarAlteracaoComRevisao,
  registrarAlteracaoDoFinanceiro,
  type MudancaDoFinanceiro,
} from "./actions-alteracao-financeiro";
import { useRevisaoPelaPlanilha } from "@/app/(app)/financeiro/jobs/[jobId]/revisao-pela-planilha";
import type { EdicaoRegistroAberturaInput } from "@/lib/validations/abertura-financeiro";
import {
  distribuirDelta,
  emReais,
  linhasAlteradasPeloFinanceiro,
} from "@/lib/calculos/alteracao-financeiro";
import { ExportarInternaButton } from "./exportar-interna-button";
import {
  ConcluirPPsButton,
  type ItemEmAberto,
} from "./concluir-pps-button";
import {
  exigeSomaIgualAoOrcado,
  faltaParaFecharOOrcado,
  itemPrecisaDeConclusao,
  somaDasPPsNaoCanceladas,
} from "@/lib/calculos/pps-item";
import { paraEdicao, useRascunhoErrata } from "./errata-rascunho";
import {
  FecharSaldoDialog,
  NOME_DA_LINHA_DE_SALDO,
  type ContaDoSaldo,
} from "./fechar-saldo-dialog";
import {
  estadoDaMarca,
  pontasDasOrigens,
  saldosComAsMarcas,
  somaDasOrigens,
  type MarcasDeSave,
} from "./saves-na-edicao";
import { partesDoTotal } from "@/lib/calculos/fechar-saldo";
import { AvisoDoMesEnviado } from "./aviso-do-mes-enviado";
import { MesesQueFaltam } from "./meses-que-faltam";
import { ErrataProntaFaixa, quandoDaPronta } from "./errata-pronta-faixa";
import type { FechamentoDaAbertura } from "@/lib/calculos/abertura-do-job";
import type { PortaDoFaturamento } from "@/lib/data/envio-faturamento";
import { ErrataBarra } from "./errata-barra";
import { ImportarNaEdicaoButton } from "./importar-na-edicao";
import { NadaMudou, SeloDaMudanca, VisoesDaErrata } from "./visoes-da-errata";
import { useCustosDoSocio } from "./custo-do-socio";
import {
  gruposDaVista,
  linhasQueMudaram,
  posicaoNaPlanilhaInteira,
  type VistaDaErrata,
} from "@/lib/calculos/visoes-da-errata";
import { salvarPlanilhaDoJobDePagamentos } from "./actions-job-de-pagamentos";
import { ErrataConfirmarDialog } from "./errata-confirmar-dialog";
import {
  registrarErrata,
  salvarErrataPronta,
  salvarLinhasVermelhas,
  descartarErrataPronta,
} from "./actions-errata";
import {
  calcularResultadoOperacional,
  calcularTotaisVersao,
} from "@/lib/calculos/versao-totais";
import { configDaPlanilha } from "@/app/(app)/_planilha/modelo-planilha";
import { jobAceitaAcoesPlanilha, type ErrataPronta, type JobStatus } from "@/lib/types";
import { definirModoErrata } from "../modo-errata";
import {
  mesesDoTrimestre,
  nomeDoMes,
  rotuloMes,
  rotuloMesCurto,
  rotuloTrimestre,
  trimestreDe,
} from "@/lib/calculos/meses-trimestre";
import { ReguaMeses } from "@/app/(app)/orcamentos/[projetoId]/[orcId]/versoes/[versaoId]/regua-meses";
import { TrimestreEmpilhado } from "@/app/(app)/orcamentos/[projetoId]/[orcId]/versoes/[versaoId]/trimestre-empilhado";
import type {
  MesDeFaturamento,
  SituacaoDoMes,
} from "@/lib/calculos/faturamento-por-mes";
import { LinkSaidaDeModulo } from "@/components/financeiro/link-saida-de-modulo";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { PlanilhaMidiaDoJob } from "./planilha-midia-do-job";
import { VeiculosDoMes, type BvDoVeiculo } from "./veiculos-do-mes";
import {
  alvoDoRepasse,
  contaMidiaDe,
  decomposicaoDoRepasse,
  linhaComRepasse,
  fechamentoDosItens,
  nomeDoMesMidia,
  notaDoVeiculo,
  ultimaVeiculacaoDaCampanha,
} from "@/lib/calculos/midia-off";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import { RealizadoDaMidia, type LinhaDoRealizado } from "./realizado-da-midia";
import type { SugestaoDaPP } from "./gerar-pp-drawer";
import type { MidiaDoDetalhe } from "../carregar-detalhe";
import { useProtegerSaida } from "@/components/voltar/estado";
import {
  montarHistorico,
  type DadosDoHistorico,
  type MudancaNaLinha as MudancaDoHistorico,
  type VersaoDaPlanilha,
} from "@/lib/calculos/historico-da-planilha";
import { carregarHistoricoDaPlanilha } from "./actions-historico";
import { BotaoHistorico, FaixaDaVersao, SeloDaLinha } from "./historico-da-planilha";
import {
  ParametrosDoJob,
  type RascunhoDosParametros,
} from "./parametros-do-job";
import type { ParametrosDoJobGravados } from "@/lib/types";
import type { ParametrosPedidos } from "@/lib/calculos/parametros-do-job";

/** A linha de parâmetros do job no financeiro (decisão 224): os que valem
 *  hoje, quem edita e o que já mudou. */
export interface ParametrosDoJobNaPlanilha {
  parametros: ParametrosDoJobGravados;
  /** `null` = só leitura. `travaDosParametros`: por que honorários,
   *  impostos e taxas não mudam mais (a primeira nota); o câmbio segue. */
  edicao: { naFila: boolean; travaDosParametros: string | null; cambioDepoisDaTrava: boolean } | null;
}

const SEM_FATURAMENTO_MENSAL: MesDeFaturamento[] = [];

/** O "Editar orçado" do financeiro (decisão 115): o que a tela precisa saber
 *  além da planilha. A página do financeiro monta; a da produção manda
 *  `null`. */
export interface EdicaoDoFinanceiro {
  /** Por que o botão não abre: o job já tem nota emitida (P4). */
  travadoPor: string | null;
  /** Modelo mensal: ids dos meses com nota — as linhas deles não abrem. */
  mesesComNota: string[];
  /** A previsão de recebimento gravada, na ordem de `previsoesGravadas`
   *  (a mesma da action): o pop-up mostra cada parcela antes e depois. */
  recebimento: Array<{ data: string; valor: number; mes: string | null }>;
  /** Os envios para faturamento ainda SEM nota: as parcelas deles
   *  acompanham a alteração. */
  envios: Array<{
    id: string;
    mes: string | null;
    parcelas: Array<{ id: string; data_vencimento: string; valor: number }>;
  }>;
}

/** O planejado na edição do financeiro: nunca abre (decisão 115, P1). */
const MOTIVO_PLANEJADO_DO_FINANCEIRO =
  "O financeiro só edita o planejado com o job na fila da abertura. Depois dela, o planejado muda pela errata.";

function dataBr(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

/** O texto da situação do mês na régua — o mesmo da barra do rodapé. */
const ROTULO_DA_SITUACAO: Record<SituacaoDoMes, string> = {
  em_veiculacao: "Em veiculação",
  a_enviar: "A enviar",
  na_fila: "Na fila do financeiro",
  faturado_parcial: "Faturado parcial",
  faturado: "Faturado",
  sem_faturamento: "Sem faturamento",
};

/** Referência estável para o default: um `[]` novo a cada render mudaria
 *  as dependências dos `useMemo` abaixo. */
const SEM_MESES: VersaoOrcamentoMes[] = [];

/** A chave do mês que a errata inclui (decisão 219): `mes-novo:2026-11`.
 *  É o `mes_id` dos agrupamentos novos dele até a errata ser registrada. */
function chaveDoMesNovo(mes: string): string {
  return `mes-novo:${mes.slice(0, 7)}`;
}

interface Props {
  job: Pick<
    Job,
    | "id"
    | "codigo"
    | "nome"
    | "status"
    | "projeto_id"
    | "orcamento_id"
    | "versao_orcamento_aprovada_id"
    | "empresa_id"
    | "responsavel_id"
  >;
  versao: Pick<
    VersaoOrcamento,
    | "id"
    | "numero_versao"
    | "moeda"
    | "percentual_honorarios"
    | "percentual_imposto"
    // Da cadeia internacional (decisão 072). Vêm do `Pick`, e não escritos
    // à mão, para o tipo acompanhar `VersaoOrcamento` sozinho.
    | "percentual_int_taxes"
    | "int_transaction_costs"
    | "moeda_estrangeira"
    | "cambio_compra"
  >;
  /** Qual fechamento este job usa — da categoria do ORÇAMENTO que o
   *  originou, nunca da do job (decisão 072). */
  modeloPlanilha: CategoriaModeloPlanilha;
  // ---- MODELO MENSAL (decisão 078)
  /** Os meses da versão aprovada. Vazio fora do modelo mensal. */
  meses?: VersaoOrcamentoMes[];
  /** `?mes=` da URL: `trimestre`, `2026-07` ou ausente (primeiro mês). */
  mesPedido?: string;
  /** Link da própria página já na aba da planilha, sem o `mes` — a régua
   *  acrescenta `&mes=`. Sem ele a régua não tem para onde navegar, e o
   *  job mensal aparece na planilha inteira. */
  hrefPlanilha?: string;
  /** O envio e as notas de cada mês (entrega 3). Mês enviado trava errata
   *  e save só nele. */
  faturamentoMensal?: MesDeFaturamento[];
  /** "Nome do Job" do orçamento — base do nome da versão. */
  nomeJob: string;
  grupos: VersaoOrcamentoGrupo[];
  itens: ItemPlanilhaJob[];
  realizadosMap: Map<string, JobItemRealizado>;
  categoriasMap: Map<string, string>;
  /** Errata, BV e Pedido de Produção — só com o job aberto. */
  podeAcoes: boolean;
  /** Save do job (decisão 099, revista em 24/09/2026): administrador ou
   *  qualquer GP (`jobs.consumir_save`), responsável pelo job ou não. O
   *  status do job decide o modo (pedido ou direto); telas de leitura
   *  mandam `false`. */
  podeMexerNoSave: boolean;
  /** Por que `podeMexerNoSave` veio falso na tela do job (o papel, o pedido
   *  de cancelamento, a decisão do Comitê). Com ele, a linha sem save mostra
   *  o "+" cinza com o motivo (decisão 325), em vez do "+" que não fazia
   *  nada. Ausente nas telas de leitura. */
  motivoSemSave?: string | null;
  /** GERAR, editar e cancelar PP. Separado de `podeAcoes` desde
   *  08/09/2026 (decisão 056): a PP passou a nascer na pré-abertura,
   *  enquanto errata e BV continuam esperando a abertura. O envio ao
   *  financeiro é a outra metade, e ela mora no painel do item. */
  podeGerarPP?: boolean;
  /** O papel envia PP ao financeiro (`jobs.enviar_pp`, decisão 136)?
   *  Obrigatório: é ele que tira do produtor o "Enviar" e o cancelamento
   *  de PP já enviada. Repassado à tabela. */
  papelEnviaPP: boolean;
  /** Comitê de Aprovações (decisão 223): as regras, quem aprova direto e o
   *  que ele já aprovou, por PP a emitir. Repassado ao formulário da PP. */
  comiteDaPP: ComiteDaPP;
  /** A planilha aberta pela caixa do Comitê (decisão 223). Repassado à
   *  tabela; nulo fora dela. */
  emDecisaoPP: (PedidoEmDecisao & { embutido: boolean }) | null;
  /** Corrige a NF da PP em avaliação sem aprovar (`jobs.corrigir_nf_pp`,
   *  revisão da decisão 152). Repassado à tabela e ao painel do item. */
  papelCorrigeNf: boolean;
  /** `cadastros.fornecedores.editar` — repassado à tabela. */
  podeCadastrarFornecedor?: boolean;
  podeEditarFornecedor?: boolean;
  /** Confirmar o BV — `jobs.confirmar_bv`, administrador e GP (decisão
   *  080). Telas de leitura mandam `false`. */
  podeConfirmarBv: boolean;
  /** Mídia Off (decisão 274): anexar, trocar e remover AP, PI e a NF do
   *  veículo — administrador, GP e produtor, com o job aberto. As telas de
   *  leitura (financeiro) não mandam: o card abre em consulta. */
  podeAnexarDocumentosDaMidia?: boolean;
  /** Job já enviado para faturamento: o valor da nota está congelado em
   *  `jobs_envio_faturamento` e nem errata nem save podem mexer nele
   *  (decisão 028, nota de 27/08/2026). O servidor já recusava — sem
   *  isto a tela deixava montar a errata inteira antes de reprovar.
   *  Decisão 265: `"financeiro"` quando quem fechou foi a nota do Novo
   *  faturamento. */
  jaEnviadoParaFaturamento?: PortaDoFaturamento;
  /** Revisão da 337: o Novo faturamento do job inteiro já cobre o previsto
   *  (no centavo) — o job fecha como o enviado: só remanejamento. */
  novoFaturamentoCompleto?: boolean;
  /** Todas as PPs ativas de cada item realizado (PPs parciais). */
  ppsPorItemId: Map<string, PedidoCompraNaLista[]>;
  /** Decisão 153: as PPs a emitir de cada item, fora do realizado. */
  aEmitirPorItemId: Map<string, PPAEmitir[]>;
  /** Decisão 152: os CNPJs tomadores da NF e o de cada empresa emissora. */
  tomadoresDaNf: TomadorDaNf[];
  tomadorPorEmpresa: Record<string, string>;
  /** Decisão 189: as verbas de que o usuário presta contas — o botão do
   *  cartão da verba no painel do item. Telas de leitura não mandam. */
  ppsQuePossoPrestarContas?: string[];
  /** Decisão 216: o job Mídia System (`null` = não é). Na auditoria a PP
   *  vai sem NF; depois da liberação, a que foi sem nota presta contas. */
  midiaSystem: MidiaSystemDoJob | null;
  /** Decisão 156: o CNPJ que a PP nova já traz escolhido (regional do job →
   *  empresa gerencial → principal). Repassado à tabela. */
  cnpjPadraoDaPP: string | null;
  fornecedores: Array<Pick<Fornecedor, "id" | "nome" | "razao_social" | "status" | "cpf_cnpj">>;
  empresas: Array<Pick<Empresa, "id" | "razao_social" | "nome_fantasia" | "ativo" | "principal">>;
  /** Membros ativos do tenant — o nome de quem concluiu as PPs do item e
   *  do responsável da verba de produção anterior à decisão 171. */
  responsaveis: Array<{ id: string; nome: string }>;
  /** BV por id do item da versão. Só existe em item tipo A, AR ou D. */
  bvsPorItem: Record<string, ItemBv[]>;
  /** Estado do save por id do item da VERSÃO, como o BV. */
  savePorItem: Record<string, EstadoSaveDaLinha>;
  /** Saldos de save que o cliente deste job tem para gastar. */
  saldosDeSave: SaldoDeSave[];
  /** Nome do cliente — aparece no texto do formulário de save. */
  clienteNome: string;
  /** Linhas (`jobs_itens_orcado.id`) em destaque na planilha: a do pedido
   *  de save que o financeiro está aprovando, quando a planilha do job no
   *  financeiro abre a partir da aprovação (decisão 099, 22/09/2026).
   *  Obrigatória: quem não destaca manda `[]`. */
  destacarItens: string[];
  /** As linhas que uma errata ainda não revisada mudou (decisão 185), com
   *  a borda vermelha da revisão da abertura (revisão da 185, 19/10/2026):
   *  o financeiro vê onde a errata mexeu ao reconferir a abertura. Só a
   *  planilha do job no financeiro manda; obrigatória pelo motivo de
   *  `destacarItens`. */
  linhasDaRevisao: string[];
  /** Exportar a planilha interna do job (decisão 088). Quem vê a tela
   *  exporta; o freelancer, que só tem a visão restrita, não. */
  podeExportarInterna?: boolean;
  /** Job de serviço Interno (decisão 105): a errata trava tipo e
   *  planejado, e o save não existe — nem coluna, nem pedido. Obrigatória:
   *  prop opcional esconde a fronteira em que o campo some. */
  interno: boolean;
  /** Decisão 287: o job da planilha tradicional da mídia — o planejado
   *  acompanha o orçado (como no Interno) e os tipos são A, A · Repasse, B
   *  e D. Obrigatória pelo mesmo motivo de `interno`. */
  midiaTradicional: boolean;
  /** Job de pagamentos (decisão 266): o planejado não acompanha o orçado,
   *  o orçado fica em zero e linha nova, linha vermelha e planejado entram
   *  no "Salvar", sem errata. Não há versão aprovada para ver nem "Editar
   *  planilha" do financeiro. Obrigatória pelo mesmo motivo de `interno`. */
  pagamentos: boolean;
  /** Na tela do job no financeiro, "Ver versão aprovada" sai do módulo e
   *  pede confirmação, como o "Orçamento aprovado" da ficha (decisões 021
   *  e 108). Obrigatória pelo mesmo motivo de `interno`. */
  confirmarSaidaParaOrcamento: boolean;
  /** "Editar orçado" do financeiro (decisão 115). `null` na tela da
   *  produção e onde ninguém edita. Obrigatória pelo mesmo motivo de
   *  `interno`. */
  edicaoDoFinanceiro: EdicaoDoFinanceiro | null;
  /** Decisão 288: a alteração do financeiro foi gravada — a planilha aberta
   *  pelo Faturamento avisa quem a abriu. `seguir`: a pessoa escolheu
   *  "Confirmar e faturar". */
  onAlteracaoGravada?: (seguir: boolean) => void;
  /** Decisão 288: a planilha aberta pelo Faturamento — o pop-up de
   *  confirmação ganha o "Confirmar e faturar"; `so`: aberta de dentro do
   *  Faturar, é o único botão. */
  seguirParaFaturamento?: { so: boolean };
  /** Decisão 288: o "Ajustar na linha mais rentável" põe este R$ unitário na
   *  linha (`jobs_itens_orcado.id`) do rascunho do "Editar planilha" — que
   *  liga se estiver desligado. `pedido` muda a cada clique. */
  ajusteNoRascunho?: { linhaId: string; unitario: number; pedido: number } | null;
  /** Decisão 259: os pagamentos atrasados do job fechado — a liberação do
   *  financeiro e o que ela permite na planilha. Nulo fora da página do job
   *  (abertura). */
  pagamentosAtrasados?: PagamentosAtrasadosNaPlanilha | null;
  /** A linha de parâmetros do job, embaixo do rótulo da planilha (decisão
   *  224). Nas telas do financeiro e, desde a decisão 233, na da produção,
   *  que os muda pela errata; `null` na conferência em leitura. Obrigatória
   *  pelo mesmo motivo de `interno`. */
  parametrosDoJob: ParametrosDoJobNaPlanilha | null;
  /** O job como foi aberto (decisão 151, entrega 2): o card de Totais do
   *  job inteiro fecha a ótica Planejada sobre ele quando o valor do job
   *  mudou. `null` antes da abertura. Obrigatória pelo mesmo motivo de
   *  `interno`. */
  aberturaDoJob: FechamentoDaAbertura | null;
  /** A ótica com que o Resultado dos Totais abre. As planilhas em pop-up
   *  da abertura do job abrem em "Planejada" (Tiago, 08/10/2026); sem ela,
   *  "Realizada", como sempre. */
  resultadoInicial?: "planejada" | "realizada";
  /** A planilha em pop-up da abertura do job (19/10/2026): no modelo
   *  mensal (e na Mídia Off) a régua troca de mês aqui mesmo, sem navegar —
   *  navegar sairia da abertura e perderia o que foi preenchido. Abre na
   *  visão do Trimestre (na mídia, da Campanha), com todos os meses. */
  mesNoLugar?: boolean;
  /** Quem faz o quê na errata (decisão 159): o GP e o administrador
   *  REGISTRAM — a errata vai ao financeiro na hora; o produtor PREPARA —
   *  deixa a errata pronta para um GP enviar. `null` = não faz errata
   *  (financeiro, freelancer, telas de leitura). O status do job é
   *  conferido aqui. Obrigatória pelo mesmo motivo de `interno`. */
  papelNaErrata: "registra" | "prepara" | null;
  /** A errata pronta para envio do job, se houver (uma por job). `null`
   *  onde ela não se vê (financeiro). Obrigatória pelo mesmo motivo de
   *  `interno`. */
  errataPronta: ErrataPronta | null;
  /** Mídia Off (decisão 167): a planilha do job é a de mídia, só leitura.
   *  `null` nos outros modelos. Obrigatória pelo mesmo motivo de
   *  `interno`. */
  midia: MidiaDoDetalhe | null;
  /** O "Histórico" da barra (decisão 186): as versões da planilha, de cada
   *  momento do job, em leitura. Nas duas telas do job e na Abertura de Job
   *  do financeiro; fora da planilha da origem do save, que é só consulta.
   *  A Mídia Off não tem. Obrigatória pelo mesmo motivo de `interno`. */
  comHistorico: boolean;
}

/** O histórico na planilha (decisão 186): o botão da barra e, na versão
 *  antiga, a faixa de cima e o selo de cada linha que o momento mudou. */
interface HistoricoNaPlanilha {
  botao: React.ReactNode;
  antiga: {
    faixa: React.ReactNode;
    /** Ausente com o "Destacar o que mudou" desligado. */
    selo: ((itemId: string) => React.ReactNode) | undefined;
  } | null;
}

type PropsDaPlanilha = Omit<Props, "comHistorico"> & {
  historico: HistoricoNaPlanilha | null;
};

// A versão antiga não traz o realizado, as PPs, o BV nem o save: eles andam
// com a planilha atual. Referências estáveis, como `SEM_MESES`.
const SEM_REALIZADOS = new Map<string, JobItemRealizado>();
const SEM_PPS = new Map<string, PedidoCompraNaLista[]>();
const SEM_A_EMITIR = new Map<string, PPAEmitir[]>();
const SEM_BVS: Record<string, ItemBv[]> = {};
const SEM_SAVES: Record<string, EstadoSaveDaLinha> = {};
const SEM_LINHAS: string[] = [];

const ERRO_DO_HISTORICO = "Não foi possível carregar o histórico da planilha. Tente de novo.";

/** O que a planilha de hoje é, num texto: muda quando uma errata, uma
 *  alteração do financeiro ou um save mexem nela, e só aí. */
function assinaturaDaPlanilha(itens: ItemPlanilhaJob[], grupos: VersaoOrcamentoGrupo[]): string {
  return JSON.stringify([
    itens.map((i) => [
      i.id,
      i.grupo_id,
      i.ordem,
      i.item,
      i.tipo_custo,
      i.linha_vermelha,
      i.valor_unitario_orcado,
      i.quantidade_orcada,
      i.dias_meses_orcado,
      i.valor_unitario_planejado,
      i.quantidade_planejada,
      i.dias_meses_planejado,
      i.em_save,
      i.save_consumido,
      i.cancelada_em,
    ]),
    grupos.map((g) => [g.id, g.nome, g.ordem, g.mes_id]),
  ]);
}

/**
 * A planilha do job com o histórico de versões (decisão 186, 17/10/2026).
 * Guarda a versão escolhida e, quando ela não é a atual, entrega à mesma
 * planilha as linhas e os agrupamentos daquele momento, em leitura: sem
 * realizado, PP, BV, save, errata ou edição. O histórico só é lido quando
 * alguém abre o "Histórico" (a página não paga por ele) e a conta das
 * versões roda aqui (`montarHistorico`).
 */
export function JobRealizadoSection({ comHistorico, ...props }: Props) {
  const { job, versao, modeloPlanilha, itens, grupos, midia } = props;
  const [dados, setDados] = React.useState<DadosDoHistorico | null>(null);
  const [carregando, setCarregando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);
  const [chave, setChave] = React.useState("atual");
  const [destacar, setDestacar] = React.useState(true);
  const pedido = React.useRef(0);

  // A planilha mudou de verdade (errata, alteração, save): o histórico lido
  // ficou velho, e a tela volta para a planilha atual. Pelo CONTEÚDO, e não
  // pela referência: a troca de mês da régua no mensal (`?mes=`) recarrega
  // a página e entrega uma lista nova com as mesmas linhas — e a versão
  // escolhida tem de ficar (revisão da decisão 186, 26/10/2026).
  const assinatura = React.useMemo(() => assinaturaDaPlanilha(itens, grupos), [itens, grupos]);
  React.useEffect(() => {
    pedido.current += 1;
    setDados(null);
    setErro(null);
    setCarregando(false);
    setChave("atual");
  }, [assinatura]);

  const versoes = React.useMemo(() => (dados ? montarHistorico(dados) : null), [dados]);
  // O valor do job de cada versão, pela mesma conta do cabeçalho e da barra
  // da errata — com os parâmetros que valiam nela (decisão 233).
  const valores = React.useMemo(
    () =>
      new Map(
        (versoes ?? []).map((v) => [
          v.chave,
          calcularTotaisVersao(
            v.itens.map((i) => ({
              tipo_custo: i.tipo_custo,
              total_orcado: Number(i.total_orcado ?? 0),
              em_save: i.em_save,
              save_consumido: Number(i.save_consumido ?? 0),
            })),
            v.parametros.percentual_honorarios,
            v.parametros.percentual_imposto,
            configDaPlanilha(modeloPlanilha, { ...versao, ...v.parametros }).internacional,
          ).valorJob,
        ]),
      ),
    [versoes, versao, modeloPlanilha],
  );
  const valorDe = React.useCallback((v: VersaoDaPlanilha) => valores.get(v.chave) ?? 0, [valores]);

  const carregar = React.useCallback(() => {
    if (dados || carregando) return;
    const este = ++pedido.current;
    setCarregando(true);
    setErro(null);
    carregarHistoricoDaPlanilha(job.id)
      .then((r) => {
        if (este !== pedido.current) return;
        if (r.ok) setDados(r.dados);
        else setErro(r.message);
      })
      .catch(() => {
        if (este === pedido.current) setErro(ERRO_DO_HISTORICO);
      })
      .finally(() => {
        if (este === pedido.current) setCarregando(false);
      });
  }, [dados, carregando, job.id]);

  if (!comHistorico || midia) return <PlanilhaDoJob {...props} historico={null} />;

  const indice = versoes ? versoes.findIndex((v) => v.chave === chave) : -1;
  const antiga = versoes && indice > 0 ? versoes[indice] : null;
  const botao = (
    <BotaoHistorico
      versoes={versoes}
      carregando={carregando}
      erro={erro}
      selecionada={antiga ? antiga.chave : "atual"}
      valorDe={valorDe}
      moeda={versao.moeda}
      onAbrir={carregar}
      onEscolher={setChave}
    />
  );
  if (!versoes || !antiga) return <PlanilhaDoJob {...props} historico={{ botao, antiga: null }} />;

  const mudancaPorLinha = new Map<string, MudancaDoHistorico>();
  for (const m of antiga.mudancas) if (m.itemId) mudancaPorLinha.set(m.itemId, m);
  const anterior = versoes[indice + 1] ?? null;
  const faixa = (
    <FaixaDaVersao
      versao={antiga}
      valorJob={{ antes: anterior ? valorDe(anterior) : null, depois: valorDe(antiga) }}
      moeda={versao.moeda}
      temAnterior={anterior !== null}
      temProxima
      onAnterior={() => anterior && setChave(anterior.chave)}
      onProxima={() => setChave(versoes[indice - 1].chave)}
      onAtual={() => setChave("atual")}
      destacar={destacar}
      onDestacar={setDestacar}
    />
  );
  return (
    <PlanilhaDoJob
      // Outra versão é outra planilha: o rascunho e os recolhidos começam de
      // novo, e "Voltar para a atual" remonta a de hoje.
      key={antiga.chave}
      {...props}
      // Os parâmetros que valiam na versão (decisão 233): a planilha, os
      // Totais e a linha de parâmetros mostram os dela, só leitura.
      versao={{ ...versao, ...antiga.parametros }}
      parametrosDoJob={
        props.parametrosDoJob
          ? { ...props.parametrosDoJob, parametros: antiga.parametros, edicao: null }
          : null
      }
      itens={antiga.itens}
      grupos={antiga.grupos}
      realizadosMap={SEM_REALIZADOS}
      ppsPorItemId={SEM_PPS}
      aEmitirPorItemId={SEM_A_EMITIR}
      bvsPorItem={SEM_BVS}
      savePorItem={SEM_SAVES}
      destacarItens={destacar ? [...mudancaPorLinha.keys()] : SEM_LINHAS}
      // A versão antiga não é a que a revisão confere.
      linhasDaRevisao={SEM_LINHAS}
      podeAcoes={false}
      podeMexerNoSave={false}
      podeGerarPP={false}
      papelEnviaPP={false}
      comiteDaPP={COMITE_DA_PP_SEM_ACAO}
      emDecisaoPP={null}
      papelCorrigeNf={false}
      podeCadastrarFornecedor={false}
      podeEditarFornecedor={false}
      podeConfirmarBv={false}
      podeExportarInterna={false}
      edicaoDoFinanceiro={null}
      aberturaDoJob={null}
      papelNaErrata={null}
      errataPronta={null}
      historico={{
        botao,
        antiga: {
          faixa,
          selo: destacar
            ? (id) => {
                const m = mudancaPorLinha.get(id);
                return m ? <SeloDaLinha mudanca={m} moeda={versao.moeda} /> : null;
              }
            : undefined,
        },
      }}
    />
  );
}

function PlanilhaDoJob({
  job,
  versao,
  nomeJob,
  grupos,
  itens,
  realizadosMap,
  categoriasMap,
  podeAcoes,
  podeMexerNoSave,
  motivoSemSave = null,
  podeExportarInterna = false,
  podeGerarPP = false,
  papelEnviaPP,
  comiteDaPP,
  emDecisaoPP,
  papelCorrigeNf,
  podeCadastrarFornecedor = false,
  podeEditarFornecedor = false,
  podeConfirmarBv,
  podeAnexarDocumentosDaMidia = false,
  jaEnviadoParaFaturamento = false,
  novoFaturamentoCompleto = false,
  ppsPorItemId,
  aEmitirPorItemId,
  tomadoresDaNf,
  tomadorPorEmpresa,
  ppsQuePossoPrestarContas = [],
  midiaSystem,
  cnpjPadraoDaPP,
  fornecedores,
  empresas,
  responsaveis,
  bvsPorItem,
  savePorItem,
  saldosDeSave,
  clienteNome,
  destacarItens,
  linhasDaRevisao,
  modeloPlanilha,
  meses: mesesSalvos = SEM_MESES,
  mesPedido,
  hrefPlanilha,
  faturamentoMensal = SEM_FATURAMENTO_MENSAL,
  interno,
  midiaTradicional,
  pagamentos,
  confirmarSaidaParaOrcamento,
  edicaoDoFinanceiro,
  onAlteracaoGravada,
  seguirParaFaturamento,
  ajusteNoRascunho = null,
  pagamentosAtrasados = null,
  parametrosDoJob,
  aberturaDoJob,
  resultadoInicial,
  mesNoLugar = false,
  papelNaErrata,
  errataPronta,
  midia,
  historico,
}: PropsDaPlanilha) {
  const router = useRouter();

  // Um só lugar decide como este job fecha — o mesmo objeto vai para a
  // barra de errata e para o card de Totais, que não podem discordar.
  const planilha = React.useMemo(
    () => configDaPlanilha(modeloPlanilha, versao),
    [modeloPlanilha, versao],
  );
  // Uma chave para a página inteira. Abre em Bruto: é a tela de sempre,
  // e quem não lida com BV nunca precisa saber que a outra existe.
  const [visao, setVisao] = React.useState<VisaoBv>(VISAO_BV_PADRAO);

  // MODO ERRATA — mesma razão da chave acima, levada ao extremo: a errata
  // muda a planilha, o card de Totais e a barra do rodapé ao mesmo tempo,
  // então o rascunho tem que morar no ancestral comum dos três. Antes de
  // 27/08/2026 isto era um drawer com uma segunda tabela, e o problema não
  // existia porque nada da tela reagia.
  // Os agrupamentos entram no rascunho desde 09/10/2026: a errata também
  // organiza a planilha (ordem, agrupamento novo, renomeado e removido).
  // O "Editar orçado" do financeiro (decisão 115) é o MESMO rascunho, com o
  // escopo dele. Na errata o planejado abre desde 15/10/2026 (volta atrás
  // da decisão 151); no financeiro, só com o job na fila da abertura
  // (revisão de 14/10/2026). Tipo, linha nova e a trava de PP ficam com a
  // tabela (`modoDaEdicao`).
  const modoFinanceiro = edicaoDoFinanceiro !== null;
  // Decisão 259: os pagamentos atrasados do job fechado. Na produção, com a
  // liberação aberta, o "Editar planilha" volta só para linha vermelha nova
  // (`modoAtrasado`): as linhas que já existem não abrem.
  const jobFechadoPA = jobFechado(job.status);
  const liberacaoAtual = jobFechadoPA ? (pagamentosAtrasados?.atual ?? null) : null;
  const liberacaoAberta =
    liberacaoAtual && !liberacaoAtual.conclusaoPedidaEm ? liberacaoAtual : null;
  const [atrasadoAtivo, setAtrasadoAtivo] = React.useState(false);
  const podeAbrirAtrasado =
    !modoFinanceiro && liberacaoAberta !== null && pagamentosAtrasados?.podeCriarLinha === true;
  const modoAtrasado = podeAbrirAtrasado && atrasadoAtivo;
  const planejadoNaFila = modoFinanceiro && job.status === "aguardando_abertura";
  const rascunho = useRascunhoErrata(itens, interno, grupos, pagamentos, midiaTradicional);
  // Interno (decisão 105) e tradicional da mídia (decisão 287): o planejado
  // acompanha o orçado — o banco grava assim.
  const planejadoEspelha = (interno && !pagamentos) || midiaTradicional;
  const errata = React.useMemo(
    () =>
      modoFinanceiro && !planejadoNaFila
        ? {
            ...rascunho,
            planejadoLiberado: () => false,
            // No Interno o planejado acompanha o orçado (decisão 105): vale o
            // texto do rascunho, que diz isso.
            motivoPlanejadoTravado: (chave: string) =>
              planejadoEspelha
                ? rascunho.motivoPlanejadoTravado(chave)
                : MOTIVO_PLANEJADO_DO_FINANCEIRO,
          }
        : rascunho,
    [modoFinanceiro, planejadoNaFila, rascunho, planejadoEspelha],
  );

  // Os parâmetros do job abrem junto com o "Editar planilha" (revisão de
  // 30/10/2026): o rascunho deles vem da linha de parâmetros, e enquanto a
  // edição está no ar a planilha, os Totais e a barra fazem a conta com ele.
  // Na produção é a errata que os leva (decisão 233).
  const [rascunhoDosParametros, setRascunhoDosParametros] =
    React.useState<RascunhoDosParametros | null>(null);
  const paramsDoRascunho =
    errata.ativo &&
    rascunhoDosParametros &&
    rascunhoDosParametros.erro === null &&
    rascunhoDosParametros.campos.length > 0
      ? rascunhoDosParametros.para
      : null;
  const camposDosParametros = paramsDoRascunho ? rascunhoDosParametros!.campos : [];
  const versaoDoRascunho = React.useMemo(
    () => (paramsDoRascunho ? { ...versao, ...paramsDoRascunho } : versao),
    [versao, paramsDoRascunho],
  );
  const planilhaDoRascunho = React.useMemo(
    () => (paramsDoRascunho ? configDaPlanilha(modeloPlanilha, versaoDoRascunho) : planilha),
    [paramsDoRascunho, modeloPlanilha, versaoDoRascunho, planilha],
  );
  // A barra de ações do job é irmã das abas e precisa sair de cena
  // enquanto a barra da errata está no ar — as duas grudam no mesmo pé de
  // janela. Nas telas que não têm barra de ações (financeiro, conferência
  // de abertura) ninguém escuta, e o sinal se perde sem efeito.
  React.useEffect(() => {
    definirModoErrata(errata.ativo);
    return () => definirModoErrata(false);
  }, [errata.ativo]);

  // Decisão 219: os meses do trimestre que esta errata inclui no job (o
  // mês que o GP esqueceu no orçamento). Vivem no rascunho: entram na tela
  // como meses do job e só existem no banco quando a errata é registrada.
  const [mesesNovos, setMesesNovos] = React.useState<string[]>([]);
  React.useEffect(() => {
    if (!errata.ativo) setMesesNovos([]);
  }, [errata.ativo]);
  const meses = React.useMemo(
    () =>
      mesesNovos.length === 0
        ? mesesSalvos
        : [
            ...mesesSalvos,
            ...mesesNovos.map(
              (mes): VersaoOrcamentoMes => ({
                id: chaveDoMesNovo(mes),
                tenant_id: "",
                versao_orcamento_id: versao.id,
                mes,
                incluido_na_errata_id: null,
                created_by: null,
                created_at: "",
                updated_at: "",
              }),
            ),
          ].sort((a, b) => a.mes.localeCompare(b.mes)),
    [mesesSalvos, mesesNovos, versao.id],
  );
  // Os meses do trimestre que o job não tem. Só no Fee e no Always On: a
  // Mídia Off tem a régua da campanha.
  const doTrimestre = React.useMemo(
    () =>
      modeloPlanilha === "mensal" && !midia && mesesSalvos.length > 0
        ? mesesDoTrimestre(trimestreDe(mesesSalvos[0].mes))
        : [],
    [modeloPlanilha, midia, mesesSalvos],
  );
  const faltamNoJob = doTrimestre.filter(
    (m) => !mesesSalvos.some((x) => x.mes.slice(0, 10) === m),
  );
  const faltamNaErrata = faltamNoJob.filter((m) => !mesesNovos.includes(m));

  // Errata com alteração ainda não registrada: o voltar e as abas da faixa
  // do projeto perguntam antes de descartar (decisão 108). O rascunho só
  // existe na memória da tela.
  const [saidaDaErrata, setSaidaDaErrata] = React.useState<string | null>(null);
  // Decisão 159: o produtor PREPARA a errata (deixa pronta para envio) e o
  // GP a REGISTRA. `abertaDaPronta` diz que o modo errata no ar é a errata
  // pronta reaberta — o envio a consome, e "Fechar" não a apaga.
  const prepara = papelNaErrata === "prepara";
  const [abertaDaPronta, setAbertaDaPronta] = React.useState(false);
  const [descartandoPronta, setDescartandoPronta] = React.useState(false);
  const [descartePendente, setDescartePendente] = React.useState(false);
  const [erroDescarte, setErroDescarte] = React.useState<string | null>(null);
  const prontaAberta = abertaDaPronta ? errataPronta : null;
  // Decisão 359: o save definido com o "Editar planilha" aberto, por linha do
  // rascunho. Vai ao financeiro com a errata e some quando a edição fecha.
  const [marcasDeSave, setMarcasDeSave] = React.useState<MarcasDeSave>({});
  /** O pop-up "Fechar saldo": a linha dele, ou o mês da linha nova. */
  const [fechandoSaldo, setFechandoSaldo] = React.useState<
    { linha: string } | { mesId: string | null } | null
  >(null);
  React.useEffect(() => {
    if (errata.ativo) return;
    setMarcasDeSave((m) => (Object.keys(m).length === 0 ? m : {}));
    setFechandoSaldo(null);
  }, [errata.ativo]);
  useProtegerSaida(
    errata.ativo &&
      (errata.temMudanca || camposDosParametros.length > 0 || Object.keys(marcasDeSave).length > 0),
    (href) => setSaidaDaErrata(href),
  );

  // Quem ainda não disse se sai mais PP (decisão 052) — o alcance do
  // botão "Concluir PPs" da barra. O servidor refaz esta lista antes de
  // gravar; aqui ela serve para contar, listar no aviso e apagar o botão
  // quando não sobrou ninguém.
  // Decisão 167, entrega 3: a linha de mídia não tem "item" — o nome dela
  // no painel de PPs, no formulário e no Comitê é praça e veículo (o meio
  // já vai no grupo). `null` fora da Mídia Off.
  const nomeDaLinhaMidia = React.useMemo(() => {
    if (!midia) return null;
    const veiculo = new Map(midia.veiculos.map((v) => [v.id, v.nome]));
    const nomes = new Map(
      midia.linhas.map((l) => [
        l.id,
        [l.item?.trim() || null, l.praca, l.fornecedor_id ? veiculo.get(l.fornecedor_id) : null]
          .filter(Boolean)
          .join(" · ") || "Linha de mídia",
      ]),
    );
    return (id: string) => nomes.get(id) ?? "Linha de mídia";
  }, [midia]);

  const itensEmAberto: ItemEmAberto[] = React.useMemo(() => {
    const lista: ItemEmAberto[] = [];
    for (const item of itens) {
      if (!itemPrecisaDeConclusao(item.tipo_custo, item.em_save === true)) {
        continue;
      }
      const realizado = realizadosMap.get(item.id);
      if (!realizado || realizado.pps_concluidas_em != null) continue;

      const pps = ppsPorItemId.get(realizado.id) ?? [];
      const emPPs = somaDasPPsNaoCanceladas(pps);
      // `A · Repasse` só fecha com as PPs cobrindo o orçado (decisão 062) —
      // na Mídia Off, a nota do veículo (decisão 167, entrega 3): o botão
      // mostra quanto falta e o deixa de fora do lote.
      const faltaAR = exigeSomaIgualAoOrcado(item.tipo_custo, item.em_save === true)
        ? faltaParaFecharOOrcado(emPPs, alvoDoRepasse(item.total_orcado, midia?.params ?? null))
        : 0;
      lista.push({
        itemRealizadoId: realizado.id,
        nome: nomeDaLinhaMidia ? nomeDaLinhaMidia(item.id) : item.item,
        situacao:
          pps.length === 0
            ? "nenhuma PP"
            : `${pps.length} ${pps.length === 1 ? "PP" : "PPs"} · ${formatCurrency(emPPs, versao.moeda)}`,
        faltaAR,
        faltaARTexto: formatCurrency(faltaAR, versao.moeda),
      });
    }
    return lista;
  }, [itens, realizadosMap, ppsPorItemId, versao.moeda, midia, nomeDaLinhaMidia]);

  const [confirmando, setConfirmando] = React.useState(false);
  const [salvando, setSalvando] = React.useState(false);
  const [erroErrata, setErroErrata] = React.useState<string | null>(null);
  // O mês enviado em que alguém clicou com a errata ligada: o aviso de por
  // que a linha não abre aparece acima da planilha dele (27/10/2026).
  const [tentouNoMes, setTentouNoMes] = React.useState<string | null>(null);

  // Os dois lados da conta, pela MESMA função que o card de Totais e o
  // servidor usam. Reimplementar aqui faria a barra mostrar um número e a
  // gravação outro.
  // `paraTotaisSalvos` usa os parâmetros gravados — o "antes"; `paraTotais`,
  // os do rascunho quando o "Editar planilha" mexe neles.
  const paraTotaisSalvos = React.useCallback(
    (lista: ItemPlanilhaJob[]) =>
      calcularTotaisVersao(
        lista.map((i) => ({
          tipo_custo: i.tipo_custo,
          total_orcado: Number(i.total_orcado ?? 0),
          em_save: i.em_save,
          save_consumido: Number(i.save_consumido ?? 0),
        })),
        versao.percentual_honorarios,
        versao.percentual_imposto,
        planilha.internacional,
      ),
    [
      versao.percentual_honorarios,
      versao.percentual_imposto,
      planilha.internacional,
    ],
  );
  const paraTotais = React.useCallback(
    (lista: ItemPlanilhaJob[]) =>
      calcularTotaisVersao(
        lista.map((i) => ({
          tipo_custo: i.tipo_custo,
          total_orcado: Number(i.total_orcado ?? 0),
          em_save: i.em_save,
          save_consumido: Number(i.save_consumido ?? 0),
        })),
        versaoDoRascunho.percentual_honorarios,
        versaoDoRascunho.percentual_imposto,
        planilhaDoRascunho.internacional,
      ),
    [
      versaoDoRascunho.percentual_honorarios,
      versaoDoRascunho.percentual_imposto,
      planilhaDoRascunho.internacional,
    ],
  );

  const totaisAntes = React.useMemo(() => paraTotaisSalvos(itens), [paraTotaisSalvos, itens]);
  const totaisDepois = React.useMemo(
    () => paraTotais(errata.itens),
    [paraTotais, errata.itens],
  );

  // ---- "Editar orçado" do financeiro (decisão 115) ----------------------
  // As linhas mexidas (os valores do orçado e o tipo) e o que acompanha:
  // o envio ainda sem nota e a previsão de recebimento, parcela a parcela,
  // pela MESMA conta que a action grava (`distribuirDelta`).
  const linhasDoFinanceiro = React.useMemo(
    () =>
      modoFinanceiro && errata.ativo
        ? linhasAlteradasPeloFinanceiro(itens, errata.itens)
        : [],
    [modoFinanceiro, errata.ativo, errata.itens, itens],
  );
  const resumoDasLinhas =
    linhasDoFinanceiro.length === 0
      ? "nenhuma linha alterada ainda"
      : `${linhasDoFinanceiro.length} ${
          linhasDoFinanceiro.length === 1 ? "linha alterada" : "linhas alteradas"
        }`;

  const resumoDoFinanceiro =
    camposDosParametros.length === 0
      ? resumoDasLinhas
      : [
          linhasDoFinanceiro.length > 0 ? resumoDasLinhas : null,
          camposDosParametros.length === 1
            ? "1 parâmetro alterado"
            : `${camposDosParametros.length} parâmetros alterados`,
        ]
          .filter(Boolean)
          .join(" · ");
  const temMudancaDoFinanceiro =
    linhasDoFinanceiro.length > 0 || camposDosParametros.length > 0;

  // Decisão 233: na errata, os parâmetros entram no resumo e tiram a
  // edição do "só linha vermelha" (que não é errata, decisão 226).
  const rotuloDosParametros =
    camposDosParametros.length === 1
      ? "1 parâmetro alterado"
      : `${camposDosParametros.length} parâmetros alterados`;
  const resumoDaErrata =
    camposDosParametros.length === 0
      ? errata.resumo
      : errata.temMudanca
        ? `${errata.resumo} · ${rotuloDosParametros}`
        : rotuloDosParametros;
  const soVermelhas = errata.soVermelhas && camposDosParametros.length === 0;

  /** As linhas e os parâmetros do rascunho, no formato das actions. */
  function mudancaDoFinanceiro(): MudancaDoFinanceiro {
    return {
      linhas: linhasDoFinanceiro.map((l) => ({
        job_item_orcado_id: l.id,
        valor_unitario: l.valorUnitarioPara,
        quantidade: l.quantidadePara,
        dias_meses: l.diasMesesPara,
        tipo_custo: l.tipoCustoPara,
        // Só com o job na fila e fora do Interno, em que o banco faz o
        // planejado seguir o orçado (revisão de 14/10/2026).
        ...(planejadoNaFila && !interno && !midiaTradicional
          ? {
              valor_unitario_planejado: l.planUnitarioPara,
              quantidade_planejada: l.planQuantidadePara,
              dias_meses_planejado: l.planDiasMesesPara,
            }
          : {}),
      })),
      parametros: parametrosDoPedido(),
    };
  }

  /** Os parâmetros do rascunho no formato das actions — do financeiro e,
   *  desde a decisão 233, da errata. `null` quando nada mudou. */
  function parametrosDoPedido(): ParametrosPedidos | null {
    if (!paramsDoRascunho) return null;
    return {
      percentual_honorarios: paramsDoRascunho.percentual_honorarios,
      percentual_imposto: paramsDoRascunho.percentual_imposto,
      percentual_int_taxes: paramsDoRascunho.percentual_int_taxes,
      int_transaction_costs: paramsDoRascunho.int_transaction_costs,
      moeda_estrangeira: paramsDoRascunho.moeda_estrangeira,
      cambio_cotacao: paramsDoRascunho.cambio_cotacao,
      cambio_data: paramsDoRascunho.cambio_data,
      percentual_veiculo: paramsDoRascunho.percentual_veiculo,
      base_honorarios: paramsDoRascunho.base_honorarios === "liquido" ? "liquido" : "negociado",
    };
  }

  // ---- A revisão da abertura pelo "Editar planilha" (opção C, 30/10/2026) --
  // Com o job aberto, a barra não grava: "Continuar para a abertura" leva o
  // rascunho até a aba Abertura do Job, que revisa as previsões sobre os
  // números novos; o rodapé de lá abre este pop-up, que grava as duas
  // juntas. Na fila (e fora das abas do financeiro) é o "Confirmar" de
  // sempre.
  const revisaoPelaPlanilha = useRevisaoPelaPlanilha();
  const comRevisao =
    modoFinanceiro && job.status !== "aguardando_abertura" && revisaoPelaPlanilha !== null;
  const emRevisao = comRevisao && revisaoPelaPlanilha!.rascunho !== null;
  const registroDaRevisao = React.useRef<EdicaoRegistroAberturaInput | null>(null);
  const [continuando, setContinuando] = React.useState(false);
  const [avisoDaRevisao, setAvisoDaRevisao] = React.useState<string | null>(null);

  async function continuarParaAbertura() {
    if (!revisaoPelaPlanilha) return;
    setErroErrata(null);
    setContinuando(true);
    const r = await preverAlteracaoComRevisao(job.id, mudancaDoFinanceiro());
    setContinuando(false);
    if (!r.ok) {
      setErroErrata(r.message);
      return;
    }
    revisaoPelaPlanilha.definirRascunho({
      numeros: r.numeros,
      linhas: linhasDoFinanceiro.length,
      campos: camposDosParametros,
      atualizando: false,
      erro: null,
    });
    revisaoPelaPlanilha.irPara("abertura");
  }

  // O rascunho mudou com a revisão no ar (a pessoa voltou à planilha): os
  // números da aba Abertura do Job se refazem pela conta do servidor. Sem
  // mudança nenhuma, a revisão sai de cena.
  const chaveDaMudanca = JSON.stringify(emRevisao ? mudancaDoFinanceiro() : null);
  React.useEffect(() => {
    if (!emRevisao || !revisaoPelaPlanilha) return;
    if (!temMudancaDoFinanceiro) {
      revisaoPelaPlanilha.definirRascunho(null);
      return;
    }
    const atual = revisaoPelaPlanilha.rascunho;
    if (atual) revisaoPelaPlanilha.definirRascunho({ ...atual, atualizando: true });
    let vale = true;
    const t = setTimeout(async () => {
      const r = await preverAlteracaoComRevisao(job.id, JSON.parse(chaveDaMudanca));
      if (!vale) return;
      revisaoPelaPlanilha.definirRascunho(
        r.ok
          ? {
              numeros: r.numeros,
              linhas: linhasDoFinanceiro.length,
              campos: camposDosParametros,
              atualizando: false,
              erro: null,
            }
          : { ...(atual as NonNullable<typeof atual>), atualizando: false, erro: r.message },
      );
    }, 400);
    return () => {
      vale = false;
      clearTimeout(t);
    };
    // Só a mudança do rascunho refaz a conta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveDaMudanca]);

  // A edição fechou (Descartar, ou gravou): a revisão sai junto.
  React.useEffect(() => {
    if (!errata.ativo && revisaoPelaPlanilha?.rascunho) revisaoPelaPlanilha.definirRascunho(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [errata.ativo]);

  // O rodapé da aba Abertura do Job abre este pop-up com o registro.
  React.useEffect(() => {
    if (!revisaoPelaPlanilha || !comRevisao) return;
    revisaoPelaPlanilha.definirRegistrar((registro) => {
      registroDaRevisao.current = registro;
      setErroErrata(null);
      setConfirmando(true);
    });
    return () => revisaoPelaPlanilha.definirRegistrar(null);
  }, [revisaoPelaPlanilha, comRevisao]);

  async function confirmarEdicaoDoFinanceiro(
    motivo: string,
    recebimentosNovos: Array<{ mes: string | null; data_prevista: string }>,
    seguir = false,
  ) {
    setSalvando(true);
    setErroErrata(null);
    const registro = emRevisao ? registroDaRevisao.current : null;
    if (registro) {
      const r = await registrarAlteracaoComRevisao(
        job.id,
        { ...mudancaDoFinanceiro(), motivo },
        registro,
      );
      setSalvando(false);
      if (!r.ok && !r.alteracaoGravada) {
        setErroErrata(r.message);
        return;
      }
      setConfirmando(false);
      registroDaRevisao.current = null;
      revisaoPelaPlanilha?.definirRascunho(null);
      errata.descartar();
      router.refresh();
      // A alteração entrou e a revisão não: o aviso diz o que fazer.
      if (!r.ok) setAvisoDaRevisao(r.message);
      return;
    }
    const r = await registrarAlteracaoDoFinanceiro(job.id, {
      ...mudancaDoFinanceiro(),
      motivo,
      recebimentos_novos: recebimentosNovos,
    });
    setSalvando(false);
    if (!r.ok) {
      setErroErrata(r.message);
      return;
    }
    setConfirmando(false);
    errata.descartar();
    router.refresh();
    onAlteracaoGravada?.(seguir);
  }

  async function confirmarErrata(descricao: string) {
    setSalvando(true);
    setErroErrata(null);
    const { descricao: _descricao, ...doRascunho } = errata.payload(descricao);
    void _descricao;
    const conteudo = {
      ...doRascunho,
      meses_novos: mesesNovosDoPayload(),
      // Decisão 233: os parâmetros do job, quando a errata mexe neles.
      parametros: parametrosDoPedido(),
    };
    // Quem prepara grava a errata pronta para envio (decisão 159); quem
    // registra envia ao financeiro — e, se a errata veio da pronta, a
    // consome no mesmo passo.
    const r = prepara
      ? await salvarErrataPronta(job.id, {
          errataProntaId: errataPronta?.id ?? null,
          descricao: descricao === "" ? null : descricao,
          ...conteudo,
        })
      : await registrarErrata(job.id, {
          descricao,
          ...conteudo,
          errataProntaId: prontaAberta?.id ?? null,
          // Decisão 338: a errata feita do zero com uma pronta parada a
          // substitui (a pronta sai do job na mesma transação).
          substituiPronta: prontaAberta === null && errataPronta !== null,
          // Decisão 359: o save definido nesta edição, na mesma transação.
          saves: savesDaEdicao.map(({ chave, marca }) =>
            marca.tipo === "gera"
              ? { linha: errata.linhaNoPedido(chave), tipo: "gera" as const }
              : {
                  linha: errata.linhaNoPedido(chave),
                  tipo: "consome" as const,
                  origens: marca.origens.map((o) => ({ jobOrigemId: o.jobId, valor: o.valor })),
                },
          ),
        });
    setSalvando(false);
    if (!r.ok) {
      // Decisão 226: a linha vermelha entra antes da errata. Se a errata
      // falhou depois, a vermelha já está gravada e sai do rascunho — o
      // reenvio não a cria de novo.
      const gravadas = "vermelhasGravadas" in r ? (r.vermelhasGravadas ?? []) : [];
      if (gravadas.length > 0) {
        const chaves = gravadas.map((c) => errata.chaveDaNovaDoPedido(c));
        for (const chave of chaves) if (chave) errata.remover(chave);
        router.refresh();
      }
      setErroErrata(r.message);
      return;
    }
    setConfirmando(false);
    setAbertaDaPronta(false);
    errata.descartar();
    router.refresh();
  }

  /** Decisão 226: só linha vermelha no rascunho. Não é errata — sem pop-up
   *  e sem descrição, para o GP e para o produtor. */
  async function salvarSoVermelhas() {
    if (errata.faltaNomear) {
      setErroErrata("Preencha o nome da linha vermelha antes de salvar.");
      return;
    }
    setSalvando(true);
    setErroErrata(null);
    // Decisão 359: o save desta edição vai antes. Se ele não passa, nada foi
    // gravado e o rascunho continua inteiro na tela.
    if (savesDaEdicao.length > 0 && !(await enviarSavesDaEdicao())) {
      setSalvando(false);
      return;
    }
    const { descricao: _descricao, ...doRascunho } = errata.payload("");
    void _descricao;
    const r = await salvarLinhasVermelhas(job.id, { ...doRascunho, meses_novos: [] });
    setSalvando(false);
    if (!r.ok) {
      setErroErrata(r.message);
      return;
    }
    errata.descartar();
    // Decisão 259: no job fechado e liberado, salvar fecha a edição.
    setAtrasadoAtivo(false);
    router.refresh();
  }

  /** Decisão 359: os saves da edição sem errata junto — um envio por tipo,
   *  pelo lote (decisão 325). Devolve se todos foram; o que já foi sai do
   *  rascunho, para tentar de novo não o mandar duas vezes. */
  async function enviarSavesDaEdicao(): Promise<boolean> {
    const gera = savesDaEdicao.filter((s) => s.marca.tipo === "gera").map((s) => s.chave);
    const consome = savesDaEdicao.flatMap(({ chave, marca }) =>
      marca.tipo === "consome"
        ? [{ id: chave, origens: marca.origens.map((o) => ({ jobOrigemId: o.jobId, valor: o.valor })) }]
        : [],
    );
    const pedidos: PedidoDoLote[] = [
      ...(gera.length > 0 ? [{ acao: "gera" as const, linhas: gera, dedicar: false }] : []),
      ...(consome.length > 0 ? [{ acao: "consome" as const, linhas: consome, dedicarA: null }] : []),
    ];
    for (const pedido of pedidos) {
      const r = await aplicarSaveEmLoteNoJob(job.id, pedido);
      if (!r.ok) {
        setErroErrata(r.message);
        return false;
      }
      desmarcarSave(pedido.acao === "consome" ? pedido.linhas.map((l) => l.id) : pedido.linhas);
    }
    return true;
  }

  /** A edição só definiu save: não há errata a confirmar. */
  async function enviarSoOSave() {
    setSalvando(true);
    setErroErrata(null);
    const foi = await enviarSavesDaEdicao();
    setSalvando(false);
    router.refresh();
    if (foi) errata.descartar();
  }

  /** Decisão 266: o "Salvar" do job de pagamentos — linha nova, linha
   *  vermelha, agrupamento novo e planejado, sem errata e sem pop-up. */
  async function salvarPlanilhaDePagamentos() {
    if (errata.faltaNomear) {
      setErroErrata("Preencha o nome da linha antes de salvar.");
      return;
    }
    setSalvando(true);
    setErroErrata(null);
    const { descricao: _descricao, ...doRascunho } = errata.payload("");
    void _descricao;
    const r = await salvarPlanilhaDoJobDePagamentos(job.id, doRascunho);
    setSalvando(false);
    if (!r.ok) {
      setErroErrata(r.message);
      return;
    }
    errata.descartar();
    router.refresh();
  }

  async function confirmarDescarteDaPronta() {
    if (!errataPronta) return;
    setDescartePendente(true);
    setErroDescarte(null);
    const r = await descartarErrataPronta(job.id, errataPronta.id);
    setDescartePendente(false);
    if (!r.ok) {
      setErroDescarte(r.message);
      return;
    }
    setDescartandoPronta(false);
    router.refresh();
  }

  /** Liga o modo errata — com a errata pronta, se o job tiver uma (decisão
   *  159): só existe uma por vez, e quem abre pela faixa dela continua dela.
   *  Decisão 338: o "Editar planilha" abre a errata do ZERO (`doZero`), e a
   *  nova, quando gravada, substitui a pronta. */
  function abrirErrata(doZero = false) {
    const pronta = doZero ? null : errataPronta;
    // A errata é edição do Orçado: o bloco volta à tela junto com ela,
    // esteja escondido ou não.
    setOrcadoVisivel(true);
    setErroErrata(null);
    setAbertaDaPronta(pronta !== null);
    // Decisão 219: a pronta que inclui mês volta com ele.
    setMesesNovos((pronta?.conteudo?.meses_novos ?? []).map((m) => m.mes));
    errata.ligar(pronta?.conteudo ?? null);
  }

  /** Decisão 219: o mês que falta entra no rascunho — com os itens do
   *  último mês do job, copiados como linhas novas, ou vazio — e a tela vai
   *  para ele. */
  function adicionarMes(mes: string, copiarItens: boolean) {
    const chave = chaveDoMesNovo(mes);
    setMesesNovos((atual) => (atual.includes(mes) ? atual : [...atual, mes]));
    const fonte = mesesSalvos[mesesSalvos.length - 1];
    if (copiarItens && fonte) {
      for (const g of errata.grupos.filter((x) => x.mes_id === fonte.id)) {
        const r = errata.criarGrupo(g.nome, chave);
        if (!r.ok) continue;
        for (const it of errata.itens.filter((i) => i.grupo_id === g.id && !i.cancelada_em)) {
          const k = errata.adicionar(r.id, it.linha_vermelha);
          errata.editarNome(k, it.item);
          errata.editarTipo(k, it.tipo_custo);
          if (it.linha_vermelha) continue;
          errata.editarCampo(k, "unitario", paraEdicao(Number(it.valor_unitario_orcado ?? 0)));
          errata.editarCampo(k, "quantidade", paraEdicao(Number(it.quantidade_orcada ?? 0)));
          errata.editarCampo(k, "diasMeses", paraEdicao(Number(it.dias_meses_orcado ?? 0)));
          errata.editarCampo(k, "planUnitario", paraEdicao(Number(it.valor_unitario_planejado ?? 0)));
          errata.editarCampo(k, "planQuantidade", paraEdicao(Number(it.quantidade_planejada ?? 0)));
          errata.editarCampo(k, "planDiasMeses", paraEdicao(Number(it.dias_meses_planejado ?? 0)));
        }
      }
    }
    if (hrefPlanilha && !mesNoLugar) {
      router.push(`${hrefPlanilha}&mes=${mes.slice(0, 7)}`, { scroll: false });
    }
  }

  /** Os meses novos que a errata leva: o deixado vazio não entra. */
  function mesesNovosDoPayload() {
    const mesDoGrupo = new Map(errata.grupos.map((g) => [g.id, g.mes_id ?? null]));
    return mesesNovos
      .map((mes) => ({ chave: chaveDoMesNovo(mes), mes }))
      .filter((m) => errata.itens.some((i) => mesDoGrupo.get(i.grupo_id) === m.chave));
  }

  /** Sai do modo errata sem gravar. A errata pronta, se havia, fica como
   *  estava: descartá-la é pela faixa. */
  function fecharErrata() {
    setAbertaDaPronta(false);
    errata.descartar();
  }

  // Recolher agrupamento, igual à planilha do orçamento: o subtotal e a
  // rentabilidade continuam à vista, que é o que justifica recolher.
  // Os do rascunho: o agrupamento criado na errata também recolhe.
  const gruposIds = React.useMemo(() => errata.grupos.map((g) => g.id), [errata.grupos]);
  const recolher = useGruposRecolhiveis(gruposIds);

  // SAVE — a coluna nasce recolhida na alça lateral e só abre sozinha
  // quando ESTE job já gera ou consome save (decisão 107). O saldo que o
  // cliente tem em outros jobs não abre mais a coluna. Quem nunca usou
  // liga pela alça ou pelo menu "Exibir" para criar o primeiro save.
  const [saveLigado, setSaveLigado] = React.useState(
    Object.keys(savePorItem).length > 0,
  );
  // O Interno não tem save (decisão 105).
  const temSave = saveLigado && !interno;
  const [linhaSave, setLinhaSave] = React.useState<ItemPlanilhaJob | null>(
    null,
  );

  // MENU "EXIBIR" (decisão 045). Estado de tela: não vai para o banco nem
  // para a URL. Orçado liga/desliga; Planejado e Realizado nunca saem —
  // o realizado é por onde se acompanham as PPs, e o planejado é o custo
  // com que ele se compara. As duas rentabilidades nascem fechadas: com
  // elas desligadas a planilha é a de sempre.
  const [orcadoVisivel, setOrcadoVisivel] = React.useState(true);
  const [rentabPlanejada, setRentabPlanejada] = React.useState(false);
  const [rentabRealizada, setRentabRealizada] = React.useState(false);
  // A linha cancelada por errata fica na planilha, zerada (decisão 151;
  // 15/10/2026). Desde a decisão 359 ela nasce ESCONDIDA na planilha do job:
  // o "Exibir" a mostra. Na errata ela volta à vista, para quem corrige ver o
  // que já saiu; no financeiro e na versão antiga do histórico, também — é
  // onde se confere o que mudou.
  const [canceladasLigadas, setCanceladasLigadas] = React.useState(
    modoFinanceiro || linhasDaRevisao.length > 0,
  );
  const canceladasVisiveis = canceladasLigadas || historico?.antiga != null;
  const temCancelada = itens.some((i) => i.cancelada_em);
  // A linha com PP abre em sublinhas, uma por PP (decisão 208): a seta ao
  // lado do nome abre um item; o "Exibir" abre todos. Nasce fechado, como a
  // planilha de sempre.
  const [ppsNasLinhas, setPpsNasLinhas] = React.useState(false);
  const temPP = React.useMemo(
    () => [...ppsPorItemId.values()].some((pps) => pps.some((pp) => pp.status !== "cancelada")),
    [ppsPorItemId],
  );
  // A errata exige job aberto, a porta de `AlterarOrcadoButton`, e fecha
  // com o envio para faturamento. O financeiro chega aqui com `podeAcoes`
  // falso e não faz errata: desde a decisão 115 (28/09/2026) ele edita os
  // valores do orçado pelo "Editar orçado" (`edicaoDoFinanceiro`), que é
  // outra porta — fecha na primeira nota, não no envio.
  //
  // Modelo mensal (decisão 078): a porta fecha por MÊS. Só as tabelas dos
  // meses já enviados perdem a errata; o botão da errata só trava quando
  // todos os meses foram enviados.
  //
  // O SAVE deixou de seguir a porta da errata na decisão 099 (22/09/2026):
  // gerar save vale até o envio para ENCERRAMENTO, e só consumir e retirar
  // consumo fecham com o envio para faturamento (no mensal, pelo mês da
  // linha). Ver `modoDoSave` e `portaDoConsumo`, logo abaixo.
  // Decisão 265: o mês faturado pelo financeiro (Novo faturamento) fecha
  // como o mês enviado.
  const mesesEnviados = React.useMemo(
    () => new Set(faturamentoMensal.filter((m) => m.envio !== null || m.peloFinanceiro).map((m) => m.mesId)),
    [faturamentoMensal],
  );
  // Com mês faltando no trimestre, a errata segue aberta mesmo com todos os
  // meses do job enviados: é por ela que o mês entra (decisão 219).
  const todosOsMesesEnviados =
    faturamentoMensal.length > 0 &&
    mesesEnviados.size === faturamentoMensal.length &&
    faltamNoJob.length === 0;
  // Decisão 159: a errata deixou de seguir `podeAcoes` (que continua
  // valendo para o BV) — o produtor também a faz, deixando-a pronta para
  // envio. Continua exigindo o job aberto.
  const errataLiberada =
    papelNaErrata !== null && jobAceitaAcoesPlanilha(job.status as JobStatus);
  // Decisão 279: a nota do Novo faturamento (porta "financeiro") deixou de
  // ser trava dura da errata — ela vira trava por valor no servidor. Aqui
  // a UI só tranca em "envio" (definitivo) e nos meses mensais enviados.
  const envioFechouOJob = jaEnviadoParaFaturamento === "envio" || novoFaturamentoCompleto;
  const podeErrata = errataLiberada && !envioFechouOJob && !todosOsMesesEnviados;
  // Decisão 335: depois do envio para faturamento não há errata (orçado e
  // planejado só mudam por ela), mas a linha vermelha nova continua: ela
  // nasce com orçado e planejado zerados e não muda a nota. O "Editar
  // planilha" volta só para ela — o mesmo modo do pagamento atrasado
  // (decisão 259), com o mesmo estado (`atrasadoAtivo`).
  const soVermelhaPeloEnvio =
    errataLiberada && !modoFinanceiro && (envioFechouOJob || todosOsMesesEnviados);
  // Decisão 337: a errata volta depois do envio, com custo orçado,
  // faturamento e valor iguais aos de antes (o servidor confere). Desde a
  // 359 é a única condição: linha, tipo e organização mudam livres. No envio
  // único, a conta é do job; no mensal, de cada mês enviado
  // (`motivoDoMesEnviado`).
  const remanejarPeloEnvio = soVermelhaPeloEnvio;
  const modoSoVermelha =
    modoAtrasado || (soVermelhaPeloEnvio && !remanejarPeloEnvio && atrasadoAtivo);
  const modoRemanejar = remanejarPeloEnvio && errata.ativo;
  // Decisão 363: a errata mostra a planilha como ela vai ficar, ou só o que
  // mudou. A importação volta para a planilha final.
  const [vistaEscolhida, setVistaEscolhida] = React.useState<VistaDaErrata>("final");
  React.useEffect(() => {
    setVistaEscolhida("final");
  }, [errata.ativo, errata.importou]);
  const vista: VistaDaErrata | null =
    errata.ativo && !modoFinanceiro && !modoSoVermelha && !midia && !pagamentos ? vistaEscolhida : null;
  const mudaram = vista
    ? linhasQueMudaram(errata.mudancas, errata.itens, itens, (id) => errata.nomeSalvoDe(id) !== null)
    : null;
  // Decisão 363: "Importar planilha" toma o lugar do "Exportar" na edição.
  // Fee, Always On e Mídia Off ainda não: ali cada linha é de um mês.
  const podeImportar =
    vista !== null &&
    !midiaTradicional &&
    (modeloPlanilha === "nacional" || modeloPlanilha === "internacional");
  const { custos: custosDoSocio } = useCustosDoSocio();
  /** As travas de `barrarCancelamento`, no servidor. */
  const motivoDeNaoSair = (i: ItemPlanilhaJob) => {
    const realizado = realizadosMap.get(i.id);
    const pps = (realizado ? (ppsPorItemId.get(realizado.id) ?? []) : []).filter(
      (p) => p.status !== "cancelada",
    );
    if (pps.length > 0) return { porPP: true, motivo: `Tem ${pps.map((p) => p.codigo).join(", ")}` };
    if ((bvsPorItem[i.id]?.length ?? 0) > 0) return { porPP: false, motivo: "Tem BV lançado" };
    const doSocio = realizado && custosDoSocio.find((c) => c.item_realizado_id === realizado.id);
    if (doSocio) return { porPP: false, motivo: `Tem custo pago pela ${doSocio.socio}` };
    if (motivoDeNaoRemover(i, savePorItemNaTela[i.id])) return { porPP: false, motivo: "Tem save" };
    return null;
  };

  // "Editar orçado" do financeiro (decisão 115): até a primeira nota ou o
  // encerramento — o encerrado chega com `travadoPor`, montado pela página.
  // No mensal a trava da nota é por mês — só o mês com nota fica de fora
  // (P4 do Tiago, 28/09/2026).
  const mesesComNota = React.useMemo(
    () => new Set(edicaoDoFinanceiro?.mesesComNota ?? []),
    [edicaoDoFinanceiro],
  );
  const todosOsMesesComNota =
    faturamentoMensal.length > 0 &&
    faturamentoMensal.every((m) => mesesComNota.has(m.mesId));
  const motivoEdicaoTravada =
    edicaoDoFinanceiro?.travadoPor ??
    (todosOsMesesComNota
      ? "Todos os meses do job já têm nota emitida: o orçado não muda mais pelo financeiro."
      : null);
  const podeEditarOrcado = modoFinanceiro && motivoEdicaoTravada === null;

  // Decisão 288: o ajuste ao valor a faturar entra no rascunho do "Editar
  // planilha", como se a pessoa digitasse o R$ unitário na linha. Liga a
  // edição primeiro (os campos do rascunho nascem no `ligar`) e põe o valor
  // no render seguinte. Cada pedido entra uma vez só.
  const ajusteAplicado = React.useRef<number | null>(null);
  React.useEffect(() => {
    if (!ajusteNoRascunho || ajusteAplicado.current === ajusteNoRascunho.pedido) return;
    if (!modoFinanceiro || pagamentos || motivoEdicaoTravada !== null) return;
    if (!errata.ativo) {
      setOrcadoVisivel(true);
      errata.ligar();
      return;
    }
    ajusteAplicado.current = ajusteNoRascunho.pedido;
    errata.editarCampo(ajusteNoRascunho.linhaId, "unitario", paraEdicao(ajusteNoRascunho.unitario));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ajusteNoRascunho, errata.ativo]);

  /** O mês que fecha para quem edita nesta tela: na errata, o mês enviado;
   *  na edição do financeiro, o mês com nota. */
  const mesTravado = (mesId: string) =>
    modoFinanceiro ? mesesComNota.has(mesId) : mesesEnviados.has(mesId);

  // SAVE NO JOB (decisão 099). Três modos:
  //  - `pedido`: job aberto — cada mudança é errata de save, vira pedido ao
  //    financeiro e passa pelo "Prosseguir com envio" do pop-up;
  //  - `direto`: job devolvido pelo financeiro — o save volta a editar
  //    direto na cópia, sem pedido (§11);
  //  - leitura (`null`): pré-abertura, job encerrado, a planilha do
  //    financeiro — o pop-up só abre nas linhas com save (§18).
  // Quem age nos dois primeiros é o administrador ou qualquer GP
  // (`podeMexerNoSave`, 24/09/2026) — não a regra "admin ou responsável"
  // de errata e PP.
  const modoDoSave: "pedido" | "direto" | null = !podeMexerNoSave || interno
    ? null
    : jobAceitaAcoesPlanilha(job.status)
      ? "pedido"
      : job.status === "rejeitado_financeiro"
        ? "direto"
        : null;
  // Decisão 359: com a edição aberta, quem envia a errata define também o
  // save. O produtor (que só deixa a errata pronta) não mexe no save.
  const saveNaEdicao =
    errata.ativo &&
    modoDoSave === "pedido" &&
    !prepara &&
    !midia &&
    !modoFinanceiro &&
    !modoSoVermelha &&
    !pagamentos;
  const marcarSave = (novas: MarcasDeSave) => setMarcasDeSave((m) => ({ ...m, ...novas }));
  const desmarcarSave = (chaves: string[]) =>
    setMarcasDeSave((m) => Object.fromEntries(Object.entries(m).filter(([k]) => !chaves.includes(k))));
  /** As marcas que valem: a linha ainda está no rascunho e não foi cancelada. */
  const savesDaEdicao = !saveNaEdicao
    ? []
    : errata.itens.flatMap((i) => {
        const marca = marcasDeSave[i.id];
        if (!marca || i.cancelada_em) return [];
        return [
          {
            chave: i.id,
            item: i.item,
            marca,
            valor: marca.tipo === "gera" ? Number(i.total_orcado ?? 0) : somaDasOrigens(marca.origens),
          },
        ];
      });
  const savePorItemNaTela = React.useMemo(
    () =>
      saveNaEdicao
        ? {
            ...savePorItem,
            ...Object.fromEntries(Object.entries(marcasDeSave).map(([k, m]) => [k, estadoDaMarca(m)])),
          }
        : savePorItem,
    [saveNaEdicao, savePorItem, marcasDeSave],
  );
  const selecionandoSave = useSaveEmLoteAtivo();
  // Decisão 279: a mensagem só fala em trava DURA. Com nota do Novo
  // faturamento parcial, a errata segue — o servidor confere se o valor do
  // job novo ficaria abaixo do já emitido e recusa só nesse caso.
  // ADR 349 (addendum da 279 pro mensal): o ramo `todosOsMesesEnviados`
  // saiu — a errata segue em modo remanejamento (ADR 337) com trava por
  // valor por mês no servidor (`notasEmitidasPorMesDoJob`). O mês pode
  // crescer; só é recusado se o faturamento do mês cai abaixo da NF
  // emitida daquele mês.
  const motivoErrataTravada = envioFechouOJob
    ? "Job já enviado para faturamento: o valor da nota está congelado e não há mais errata. Fale com o financeiro antes da emissão da nota."
    : null;

  // Cmd+Z / Ctrl+Z desfaz um passo do rascunho da errata.
  //
  // O listener é da janela porque a edição acontece em dezenas de inputs
  // da planilha, e o alvo do atalho é o RASCUNHO, não o campo focado —
  // esses inputs são controlados pelo React, então o desfazer nativo do
  // navegador não voltaria nada de qualquer jeito.
  //
  // O `textarea` fica de fora: é a descrição da errata, no pop-up de
  // confirmação, e lá o desfazer nativo é o certo.
  React.useEffect(() => {
    if (!errata.ativo) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey) return;
      if (e.key.toLowerCase() !== "z") return;
      const alvo = document.activeElement;
      if (alvo instanceof HTMLTextAreaElement) return;
      e.preventDefault();
      errata.desfazer();
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [errata]);

  // ---- save: as portas e os números de cada linha (decisão 099) ----------
  const mesDoGrupo = React.useMemo(
    () => new Map(grupos.map((g) => [g.id, g.mes_id ?? null])),
    [grupos],
  );

  /** O consumo desta linha já não muda: o job foi enviado para faturamento
   *  ou, no modelo mensal, o mês dela foi (§14). */
  function portaDoConsumo(item: ItemPlanilhaJob): PortaDoConsumo | null {
    if (jaEnviadoParaFaturamento) {
      return { motivo: "faturamento", peloFinanceiro: jaEnviadoParaFaturamento === "financeiro" };
    }
    const mesId = mesDoGrupo.get(item.grupo_id) ?? null;
    if (mesId && mesesEnviados.has(mesId)) {
      const mes = meses.find((m) => m.id === mesId);
      return { motivo: "mes", mes: mes ? nomeDoMes(mes.mes) : "este mês" };
    }
    return null;
  }

  /** Gerar save exige a linha sem PP e sem BV ativos (§16) — o banco
   *  recusa; o pop-up avisa antes. As duas listas já vêm sem os cancelados. */
  function gerarTravadoPor(item: ItemPlanilhaJob): string | null {
    const realizadoId = realizadosMap.get(item.id)?.id;
    const temPP = realizadoId
      ? (ppsPorItemId.get(realizadoId)?.length ?? 0) > 0
      : false;
    const temBv = (bvsPorItem[item.id]?.length ?? 0) > 0;
    return temPP || temBv
      ? "O save só poderá ser gerado depois de PPs e BV serem cancelados."
      : null;
  }

  /** Os números do job antes e depois de uma mudança na linha, como a
   *  PRODUÇÃO vê — pela mesma conta do card de Totais (§5). */
  function simularSave(item: ItemPlanilhaJob, m: MudancaNaLinha) {
    const depois = paraTotais(
      itens.map((i) =>
        i.id !== item.id
          ? i
          : {
              ...i,
              em_save: m.tipo === "marcar" ? m.emSave : i.em_save,
              save_consumido:
                m.tipo === "consumo"
                  ? m.totalConsumido
                  : m.emSave
                    ? 0
                    : i.save_consumido,
            },
      ),
    );
    return {
      antes: {
        valorJob: totaisAntes.valorJob,
        faturamentoPrevisto: totaisAntes.faturamentoPrevisto,
      },
      depois: {
        valorJob: depois.valorJob,
        faturamentoPrevisto: depois.faturamentoPrevisto,
      },
    };
  }

  const depoisDaAcao = (r: ResultadoDaAcaoDeSave) => {
    if (r.ok) router.refresh();
    return r;
  };

  /** O save se define com a edição aberta (decisão 359): só quem envia a
   *  errata, e só na linha sem save gravado — a que já tem pedido ou save
   *  muda pela coluna, com a edição fechada. */
  const linhaComSaveGravado = (id: string) => linhaTocaSave(savePorItem[id] ?? SAVE_VAZIO);
  const acoesDoSave: AcoesDoSaveNoJob | null =
    linhaSave && saveNaEdicao
      ? linhaComSaveGravado(linhaSave.id)
        ? null
        : {
            modo: "edicao",
            gerarTravadoPor: gerarTravadoPor(linhaSave),
            portaDoConsumo: portaDoConsumo(linhaSave),
            simular: (m) => simularSave(linhaSave, m),
            onMarcarSave: async (marcar) => {
              if (marcar) marcarSave({ [linhaSave.id]: { tipo: "gera" } });
              else desmarcarSave([linhaSave.id]);
              return { ok: true };
            },
            onSalvarConsumo: async (origens) => {
              const pontas = pontasDasOrigens(origens, saldosDeSave);
              if (pontas.length > 0) marcarSave({ [linhaSave.id]: { tipo: "consome", origens: pontas } });
              else desmarcarSave([linhaSave.id]);
              return { ok: true };
            },
            onCancelarPedido: async () => ({ ok: true }),
            onRetirar: async () => {
              desmarcarSave([linhaSave.id]);
              return { ok: true };
            },
          }
      : linhaSave && modoDoSave
      ? {
          modo: modoDoSave,
          gerarTravadoPor: gerarTravadoPor(linhaSave),
          portaDoConsumo: portaDoConsumo(linhaSave),
          simular: (m) => simularSave(linhaSave, m),
          onMarcarSave: async (marcar) =>
            depoisDaAcao(
              await registrarErrataDeSave(job.id, linhaSave.orcado_id, {
                tipo: "marcar",
                emSave: marcar,
              }),
            ),
          onSalvarConsumo: async (origens) =>
            depoisDaAcao(
              await registrarErrataDeSave(job.id, linhaSave.orcado_id, {
                tipo: "consumo",
                origens,
              }),
            ),
          onCancelarPedido: async (pedidoId) =>
            depoisDaAcao(await cancelarPedidoDeSave(job.id, pedidoId)),
          onRetirar: async (alvo) => depoisDaAcao(await retirarSave(job.id, alvo)),
        }
      : null;

  // Job aberto antes do fluxo: linhas com save ou consumo que nunca foram
  // ao financeiro. Elas saem pelo botão "Enviar N saves para aprovação"
  // (§3, `momento = 'legado_botao'`).
  const linhasNaoEnviadas = React.useMemo(
    () =>
      itens.flatMap((it) => {
        const e = savePorItem[it.id];
        if (!e) return [];
        const gera = situacaoDoSave(e, "gera") === "nao_enviado";
        const consome = situacaoDoSave(e, "consome") === "nao_enviado";
        if (!gera && !consome) return [];
        return [
          {
            id: it.id,
            item: it.item,
            grupo: grupos.find((g) => g.id === it.grupo_id)?.nome ?? "—",
            tipo: gera ? ("gera" as const) : ("consome" as const),
            codigo: e.origens[0]?.codigo ?? "",
            valor: gera
              ? Number(it.total_orcado ?? 0)
              : Number(it.save_consumido ?? 0),
          },
        ];
      }),
    [itens, savePorItem, grupos],
  );
  const [enviandoLegado, setEnviandoLegado] = React.useState(false);

  const linhaDoDialog: LinhaDoSave | null = linhaSave
    ? {
        id: linhaSave.orcado_id,
        nome: linhaSave.item,
        grupoNome: grupos.find((g) => g.id === linhaSave.grupo_id)?.nome ?? "—",
        tipoCusto: linhaSave.tipo_custo,
        totalOrcado: Number(linhaSave.total_orcado ?? 0),
      }
    : null;

  // Antes da abertura a planilha aparece inteira — o que fica de fora são
  // as ações que geram documento. O aviso substitui o antigo bloco
  // "Realizado indisponível", que escondia a planilha toda.
  // A versão antiga do histórico (decisão 186) fica em leitura, sem o
  // realizado: a mesma chave que zera o realizado antes da abertura, sem a
  // faixa de "aguardando abertura".
  const vendoAntiga = historico?.antiga != null;
  const preAbertura =
    vendoAntiga ||
    job.status === "aguardando_abertura" ||
    job.status === "rejeitado_financeiro";

  // A planilha inteira numa tabela só desde 24/08/2026: os pares
  // grupo → itens são montados aqui e vão de uma vez para a tabela.
  //
  // A lista vem do RASCUNHO, não das props: com o modo errata desligado
  // ela é idêntica aos itens salvos, e com ele ligado já traz as linhas
  // novas e sem as removidas. É o que faz a planilha, o card de Totais e a
  // barra do rodapé mostrarem o mesmo número enquanto se digita.
  const gruposDaPlanilha = React.useMemo<GrupoDoJob[]>(() => {
    // Os agrupamentos também vêm do rascunho: renomeados, criados e sem
    // os removidos na errata. Fora dela são os do job.
    const porGrupo = new Map<string, ItemPlanilhaJob[]>();
    for (const g of errata.grupos) porGrupo.set(g.id, []);
    for (const it of errata.itens) porGrupo.get(it.grupo_id)?.push(it);
    return errata.grupos.map((g) => ({
      id: g.id,
      nome: g.nome,
      itens: porGrupo.get(g.id) ?? [],
    }));
  }, [errata.grupos, errata.itens]);

  // MODELO MENSAL (decisão 078): a planilha do job se reparte nos meses da
  // versão aprovada. O mês mora no GRUPO da versão, e o item do job aponta
  // para ele — nada de mês foi copiado para o job. As contas saem do
  // rascunho da errata, como o resto da tela, para a régua acompanhar o que
  // se digita.
  const mensal =
    modeloPlanilha === "mensal" &&
    meses.length > 0 &&
    (hrefPlanilha !== undefined || mesNoLugar);
  // Decisão 337 + ADR 349 no mensal: no mês enviado a errata só remaneja;
  // o motivo abaixo trava o "Confirmar errata" e o servidor (`montarErrata`)
  // confere de novo. A regra depende de ter NF emitida naquele mês:
  //  - Mês com NF emitida (envio virou NF ou NF do Novo faturamento,
  //    `m.faturado > 0`): ADR 349 — trava POR VALOR. O faturamento do mês
  //    depois pode crescer; só é recusado se cai abaixo da soma das NFs
  //    daquele mês.
  //  - Mês enviado SEM NF ainda: ADR 337 — equality. Custo, faturamento e
  //    valor do mês fecham iguais ao antes, para o envio não divergir da
  //    planilha antes do financeiro emitir a NF.
  const motivoDoMesEnviado = React.useMemo(() => {
    if (!mensal || !errata.ativo || modoFinanceiro || modoSoVermelha || mesesEnviados.size === 0) {
      return null;
    }
    const mesDoGrupo = new Map(errata.grupos.map((g) => [g.id, g.mes_id ?? null]));
    const centavos = (n: number) => Math.round(n * 100);
    const nfPorMesId = new Map(faturamentoMensal.map((m) => [m.mesId, m.faturado]));
    for (const m of meses) {
      if (!mesesEnviados.has(m.id)) continue;
      const doMes = (i: { grupo_id: string }) => mesDoGrupo.get(i.grupo_id) === m.id;
      const d = paraTotais(errata.itens.filter(doMes));
      const nome = nomeDoMes(m.mes);
      const mes = nome.charAt(0).toUpperCase() + nome.slice(1);
      const nf = nfPorMesId.get(m.id) ?? 0;
      if (nf > 0.005) {
        // ADR 349: mês com NF emitida — trava por valor. Comparação em
        // centavos (inteiros) sem tolerância, equivalente ao `< nf - 0.005`
        // do servidor em floats.
        if (centavos(d.faturamentoPrevisto) < centavos(nf)) {
          return `${mes} já tem nota emitida somando ${formatCurrency(nf, versao.moeda)}. Esta errata faria o faturamento desse mês cair para ${formatCurrency(d.faturamentoPrevisto, versao.moeda)}, abaixo do já emitido. Ajuste para o mês não valer menos do que já foi cobrado, ou peça o cancelamento da nota antes.`;
        }
      } else {
        // ADR 337: envio enviado sem NF ainda — equality dos três números.
        const a = paraTotaisSalvos(itens.filter(doMes));
        const dCusto = (centavos(d.subtotalGeral) - centavos(a.subtotalGeral)) / 100;
        if (dCusto !== 0) {
          return `${mes} já foi enviado para faturamento: o custo do mês ficou ${formatCurrency(Math.abs(dCusto), versao.moeda)} ${dCusto > 0 ? "acima" : "abaixo"} do de antes. ${dCusto > 0 ? "Baixe ou cancele linhas do mês" : "Use “Fechar saldo” no mês"} para ele voltar ao mesmo valor.`;
        }
        if (
          centavos(d.faturamentoPrevisto) !== centavos(a.faturamentoPrevisto) ||
          centavos(d.valorJob) !== centavos(a.valorJob)
        ) {
          return `${mes} já foi enviado para faturamento: o custo do mês fecha igual, mas o faturamento ou o valor do mês mudou. Confira o tipo de custo das linhas.`;
        }
      }
    }
    return null;
  }, [
    mensal,
    errata.ativo,
    errata.grupos,
    errata.itens,
    modoFinanceiro,
    modoSoVermelha,
    mesesEnviados,
    meses,
    itens,
    paraTotais,
    paraTotaisSalvos,
    versao.moeda,
    faturamentoMensal,
  ]);
  // No pop-up (`mesNoLugar`) o mês mora aqui, não na URL: abre no Trimestre.
  const [mesNoPopUp, setMesNoPopUp] = React.useState("trimestre");
  // Decisão 353: aberta pelo Comitê sem `?mes=`, a planilha abre no mês do
  // item da PP em decisão — no Total só o primeiro mês vem aberto, e o item
  // de dezembro ficava fora da tela.
  const mesDoComite = React.useMemo(() => {
    if (!mensal || !emDecisaoPP?.itemRealizadoId) return undefined;
    const grupo = gruposDaPlanilha.find((g) =>
      g.itens.some((i) => realizadosMap.get(i.id)?.id === emDecisaoPP.itemRealizadoId),
    );
    const mesId = grupo ? errata.grupos.find((g) => g.id === grupo.id)?.mes_id : null;
    return meses.find((m) => m.id === mesId)?.mes.slice(0, 7);
  }, [mensal, emDecisaoPP, gruposDaPlanilha, realizadosMap, errata.grupos, meses]);
  const mesDaTela = mesNoLugar ? mesNoPopUp : (mesPedido ?? mesDoComite);
  const itensDoJobParaComite = React.useMemo(
    () => (emDecisaoPP ? gruposDaPlanilha.flatMap((g) => g.itens) : undefined),
    [emDecisaoPP, gruposDaPlanilha],
  );
  const dadosDosMeses = React.useMemo(() => {
    if (!mensal) return [];
    const mesDoGrupo = new Map(errata.grupos.map((g) => [g.id, g.mes_id]));
    return meses.map((m) => {
      const gruposDoMes = gruposDaPlanilha.filter(
        (g) => mesDoGrupo.get(g.id) === m.id,
      );
      const itensDoMes = gruposDoMes.flatMap((g) => g.itens);
      const totais = paraTotais(itensDoMes);
      const custoPlanejado = itensDoMes.reduce(
        (s, it) => s + Number(it.total_planejado ?? 0),
        0,
      );
      const resultado = calcularResultadoOperacional(
        totais.valorJob,
        totais.deducoesDoResultado,
        custoPlanejado,
      );
      return {
        mes: m,
        chave: m.mes.slice(0, 7),
        grupos: gruposDoMes,
        itens: itensDoMes,
        faturamento: totais.faturamentoPrevisto,
        custoPlanejado,
        resultadoOperacional: resultado.resultadoOperacional,
        resultadoGeral: resultado.resultadoGeral,
      };
    });
  }, [mensal, meses, errata.grupos, gruposDaPlanilha, paraTotais]);
  // Sem `?mes=`, abre no Total, como a planilha do orçamento: o mês só abre
  // sozinho quando é escolhido na régua (Tiago, 27/10/2026).
  const mesSelecionado =
    !mensal || mesDaTela === undefined || mesDaTela === "trimestre"
      ? null
      : (dadosDosMeses.find((d) => d.chave === mesDaTela) ??
        dadosDosMeses[0] ??
        null);
  // ---- SAVE EM LOTE (decisão 325) -----------------------------------------
  // Só no job aberto (o modo "pedido"): o lote vai ao financeiro num envio
  // só. O job devolvido continua linha a linha, pelo pop-up. A planilha da
  // Mídia Off e a versão antiga do histórico ficam de fora.
  const loteNoJob = modoDoSave === "pedido" && !midia && !vendoAntiga;
  // O "+" que não abre (o defeito de 17/12/2026): com o "Editar planilha"
  // aberto, ou sem permissão, a linha sem save mostra o motivo.
  // Vale para toda tela em que o "+" de uma linha sem save não abre.
  const motivoDoSaveTravado: string | null = interno
    ? null
    : vendoAntiga
      ? "Versão antiga do histórico: só para consulta."
      : modoFinanceiro
        ? "Na planilha do financeiro o save é só para consulta: quem mexe é o administrador ou o GP, na planilha do job."
        : errata.ativo && modoDoSave !== null && !saveNaEdicao
          ? prepara
            ? "Com a edição aberta, só o GP e o administrador definem o save. Conclua ou feche a edição para mexer nele."
            : "Com o “Editar planilha” aberto, o save desta planilha fica parado. Conclua ou feche a edição para mexer nele."
          : modoDoSave !== null
            ? null
            : jobAceitaAcoesPlanilha(job.status as JobStatus) || job.status === "rejeitado_financeiro"
              ? motivoSemSave
              : job.status === "aguardando_abertura"
                ? "O save deste job só muda depois que o financeiro abrir o job. Até lá, vale o save do orçamento."
                : job.status === "encerrado" || job.status === "finalizado"
                  ? "Job enviado para encerramento: o save está congelado."
                  : job.status === "cancelado"
                    ? "Job cancelado não muda o save."
                    : null;
  // Uma seleção por tela: no mensal, a do mês aberto, ou o trimestre todo.
  const escopoDoLote = `job:${job.id}:${mesSelecionado?.mes.id ?? "todas"}`;
  const linhasDoLote = React.useMemo<LinhaDoLote[]>(() => {
    if (!loteNoJob) return [];
    const nomeDoGrupo = new Map(grupos.map((g) => [g.id, g.nome]));
    // No Total do mensal a seleção cruza os meses: o agrupamento leva o mês
    // ("Novembro · EQUIPE"), como no orçamento, para as linhas de nome igual
    // não se confundirem no pop-up (18/12/2026).
    if (mensal && !mesSelecionado) {
      for (const d of dadosDosMeses) {
        for (const g of d.grupos) {
          nomeDoGrupo.set(g.id, `${rotuloMesCurto(d.mes.mes)} · ${nomeDoGrupo.get(g.id) ?? g.nome}`);
        }
      }
    }
    const gruposDaTela = mesSelecionado ? mesSelecionado.grupos : gruposDaPlanilha;
    return gruposDaTela.flatMap((g) =>
      g.itens
        // As mesmas linhas da tabela: a cancelada só aparece com o "Exibir".
        .filter((it) => canceladasVisiveis || !it.cancelada_em)
        .map((it) => {
          const e = savePorItemNaTela[it.id] ?? SAVE_VAZIO;
          const porta = portaDoConsumo(it);
          return {
            id: it.id,
            grupoId: g.id,
            grupoNome: nomeDoGrupo.get(g.id) ?? g.nome,
            nome: it.item,
            orcado: Number(it.total_orcado ?? 0),
            emSave: it.em_save === true || e.emSave,
            origens: e.origens.map((o) => ({ id: o.jobId, codigo: o.codigo, valor: o.valor, avulso: o.avulso })),
            situacaoGera: situacaoDoSave(e, "gera"),
            situacaoConsumo: situacaoDoSave(e, "consome"),
            cancelada: !!it.cancelada_em,
            travaGera: gerarTravadoPor(it)
              ? "tem PP ou BV ativos: o save só é gerado depois de cancelá-los"
              : null,
            travaConsumo: porta
              ? porta.motivo === "mes"
                ? `o mês dela (${porta.mes}) já foi enviado para faturamento`
                : porta.peloFinanceiro
                  ? "o job já foi faturado pelo financeiro"
                  : "o job já foi enviado para faturamento"
              : null,
            destinos: e.destinos.map((d) => d.codigo),
          };
        }),
    );
    // As funções de porta leem o mesmo estado que já está nas dependências.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loteNoJob, mensal, dadosDosMeses, mesSelecionado, gruposDaPlanilha, grupos, savePorItemNaTela, canceladasVisiveis, ppsPorItemId, bvsPorItem, realizadosMap, mesesEnviados, jaEnviadoParaFaturamento]);
  const simularLote = React.useCallback(
    (mudancas: Record<string, MudancaDoLote>) => {
      // O save parcial divide a linha na conta, como o banco divide.
      const depois = paraTotais(itensComMudancas(saveNaEdicao ? errata.itens : itens, mudancas));
      const antes = saveNaEdicao ? totaisDepois : totaisAntes;
      return {
        antes: { valorJob: antes.valorJob, faturamentoPrevisto: antes.faturamentoPrevisto },
        depois: { valorJob: depois.valorJob, faturamentoPrevisto: depois.faturamentoPrevisto },
      };
    },
    [itens, errata.itens, saveNaEdicao, paraTotais, totaisAntes, totaisDepois],
  );
  const aplicarLote = React.useCallback(
    async (pedido: PedidoDoLote) => {
      const r = await aplicarSaveEmLoteNoJob(job.id, pedido);
      if (r.ok) router.refresh();
      return r;
    },
    [job.id, router],
  );
  /** Decisão 359: o "Save em várias linhas" com a edição aberta — fica no
   *  rascunho, como o de uma linha. O parcial divide a linha como o banco
   *  divide: ela fica com o resto, e nasce "<item> · em save". */
  async function aplicarLoteNaEdicao(pedido: PedidoDoLote) {
    const ids = pedido.acao === "consome" ? pedido.linhas.map((l) => l.id) : pedido.linhas;
    const gravada = errata.itens.find((i) => ids.includes(i.id) && linhaComSaveGravado(i.id));
    if (gravada) {
      return {
        ok: false as const,
        message: `“${gravada.item.split("\n")[0]}” já tem save no job. Feche a edição para mexer nele.`,
      };
    }
    if (pedido.acao === "retira") desmarcarSave(pedido.linhas);
    else if (pedido.acao === "consome") {
      marcarSave(
        Object.fromEntries(
          pedido.linhas.map((l) => [l.id, { tipo: "consome" as const, origens: pontasDasOrigens(l.origens, saldosDeSave) }]),
        ),
      );
    } else {
      const novas: MarcasDeSave = {};
      for (const id of pedido.linhas) {
        const it = errata.itens.find((i) => i.id === id);
        const parte = pedido.parciais?.[id];
        const total = Number(it?.total_orcado ?? 0);
        if (!it || parte === undefined || parte >= total - 0.005) {
          novas[id] = { tipo: "gera" };
          continue;
        }
        const k = errata.adicionar(it.grupo_id, false);
        errata.editarNome(k, `${it.item.split("\n")[0].trim().slice(0, 189)} · em save`);
        errata.editarTipo(k, it.tipo_custo);
        errata.editarCampo(k, "unitario", paraEdicao(parte));
        definirTotalDaLinha(id, Math.round((total - parte) * 100) / 100);
        novas[k] = { tipo: "gera" };
      }
      marcarSave(novas);
    }
    return { ok: true as const };
  }

  // ---- "FECHAR SALDO" (decisão 359) ---------------------------------------
  // Na errata do job com faturamento: fora do Interno, do job de pagamentos e
  // da mídia, que não têm o que fechar.
  const fechaSaldo =
    errata.ativo && !modoFinanceiro && !modoSoVermelha && !interno && !pagamentos && !midia;
  const mesDoGrupoNoRascunho = new Map(errata.grupos.map((g) => [g.id, g.mes_id ?? null]));
  /** O último agrupamento de pé do mês (ou do job): é onde a linha de saldo
   *  nasce, e onde fica o botão. */
  const ultimoGrupoDe = (mesId: string | null) =>
    errata.grupos
      .filter((g) => (!mensal || (g.mes_id ?? null) === mesId) && !errata.gruposQueSaem.includes(g.id))
      .at(-1)?.id ?? null;

  function definirTotalDaLinha(chave: string, total: number) {
    const it = errata.itens.find((i) => i.id === chave);
    if (!it) return;
    const partes = partesDoTotal(total, Number(it.quantidade_orcada ?? 0), Number(it.dias_meses_orcado ?? 0));
    errata.editarCampo(chave, "unitario", paraEdicao(partes.unitario));
    errata.editarCampo(chave, "quantidade", paraEdicao(partes.quantidade));
    errata.editarCampo(chave, "diasMeses", paraEdicao(partes.diasMeses));
  }

  /** A conta que o pop-up fecha: a do job ou, no mensal, a do mês. */
  function contaDoSaldo(mesId: string | null): ContaDoSaldo {
    const daConta = (i: { grupo_id: string }) =>
      !mensal || (mesDoGrupoNoRascunho.get(i.grupo_id) ?? null) === mesId;
    const agora = errata.itens.filter(daConta);
    const antes = paraTotaisSalvos(itens.filter(daConta));
    const mes = mensal ? meses.find((m) => m.id === mesId) : undefined;
    const nomeMes = mes ? nomeDoMes(mes.mes) : null;
    const jaTemNota = (faturamentoMensal.find((m) => m.mesId === mesId)?.faturado ?? 0) > 0.005;
    const faturamentoTravadoPor = nomeMes
      ? // Mês com nota pode crescer (decisão 349); o só enviado, não.
        mesId !== null && mesesEnviados.has(mesId) && !jaTemNota
        ? `${nomeMes.charAt(0).toUpperCase()}${nomeMes.slice(1)} já foi enviado para faturamento: o faturamento previsto dele não muda mais.`
        : null
      : modoRemanejar
        ? `${novoFaturamentoCompleto ? "Job já faturado por inteiro" : "Job já enviado para faturamento"}: o faturamento previsto não muda mais.`
        : null;
    const nova = { tipo_custo: "B", total_orcado: 0, em_save: false, save_consumido: 0 } as ItemPlanilhaJob;
    return {
      custoAntes: antes.subtotalGeral,
      custoAgora: paraTotais(agora).subtotalGeral,
      faturamentoAntes: antes.faturamentoPrevisto,
      faturamentoCom: (linha, total) =>
        paraTotais(
          linha === null
            ? [...agora, { ...nova, total_orcado: total }]
            : agora.map((i) => (i.id === linha ? { ...i, total_orcado: total } : i)),
        ).faturamentoPrevisto,
      faturamentoTravadoPor,
      deQuem: nomeMes ? `de ${nomeMes}` : "do job",
    };
  }

  // O "Editar planilha" e a seleção mexem nas mesmas linhas: abrir a errata
  // encerra a seleção.
  React.useEffect(() => {
    if (errata.ativo) desligarSaveEmLote();
  }, [errata.ativo]);

  // O que acompanha a alteração do financeiro (decisão 115): o pop-up mostra
  // o antes → depois de cada parcela que muda. No mensal só andam os meses
  // mexidos; no job normal, o faturamento do job inteiro.
  const acompanhamDoFinanceiro = React.useMemo(() => {
    const envio: ParcelaQueAcompanha[] = [];
    const recebimento: ParcelaQueAcompanha[] = [];
    // O valor que entra num faturamento sem previsão para acompanhar — o job
    // que abriu sem faturamento, ou o mês do mensal sem parcela (revisão de
    // 28/10/2026): o pop-up pede a data. Na fila não — lá a previsão é do
    // formulário da abertura.
    const semPrevisao: RecebimentoSemPrevisao[] = [];
    if (!edicaoDoFinanceiro || !temMudancaDoFinanceiro) {
      return { envio, recebimento, semPrevisao };
    }
    const deltaTotal = emReais(
      emReais(totaisDepois.faturamentoPrevisto) - emReais(totaisAntes.faturamentoPrevisto),
    );
    const deltaDoMes = new Map<string, number>();
    if (mensal) {
      const mesDoGrupo = new Map(grupos.map((g) => [g.id, g.mes_id]));
      for (const d of dadosDosMeses) {
        const salvosDoMes = itens.filter((it) => mesDoGrupo.get(it.grupo_id) === d.mes.id);
        const antes = emReais(paraTotaisSalvos(salvosDoMes).faturamentoPrevisto);
        const delta = emReais(emReais(d.faturamento) - antes);
        if (Math.abs(delta) >= 0.005) deltaDoMes.set(d.mes.mes.slice(0, 7), delta);
      }
    }
    const blocosDoRecebimento = mensal
      ? [...deltaDoMes.entries()].map(([chave, delta]) => ({
          chave: chave as string | null,
          delta,
          linhas: edicaoDoFinanceiro.recebimento.filter((r) => r.mes?.slice(0, 7) === chave),
        }))
      : [{ chave: null, delta: deltaTotal, linhas: edicaoDoFinanceiro.recebimento }];
    const naFila = job.status === "aguardando_abertura";
    for (const bloco of blocosDoRecebimento) {
      if (!naFila && bloco.linhas.length === 0 && bloco.delta >= 0.005) {
        semPrevisao.push({
          mes: bloco.chave ? `${bloco.chave}-01` : null,
          rotulo: bloco.chave ? nomeDoMes(`${bloco.chave}-01`) : "Faturamento do job",
          valor: bloco.delta,
        });
        continue;
      }
      const depois = distribuirDelta(bloco.linhas, bloco.delta);
      bloco.linhas.forEach((l, k) => {
        if (depois[k].valor === l.valor) return;
        recebimento.push({
          chave: `recebimento-${l.mes ?? ""}-${l.data}-${k}`,
          rotulo: `${l.mes ? `${nomeDoMes(l.mes)} · ` : ""}${dataBr(l.data)}`,
          antes: l.valor,
          depois: depois[k].valor,
        });
      });
    }
    for (const e of edicaoDoFinanceiro.envios) {
      const delta = e.mes ? (deltaDoMes.get(e.mes.slice(0, 7)) ?? 0) : mensal ? 0 : deltaTotal;
      const depois = distribuirDelta(e.parcelas, delta);
      e.parcelas.forEach((parcela, k) => {
        if (depois[k].valor === parcela.valor) return;
        envio.push({
          chave: parcela.id,
          rotulo: `${e.mes ? `${nomeDoMes(e.mes)} · ` : ""}Parcela ${k + 1} · ${dataBr(parcela.data_vencimento)}`,
          antes: parcela.valor,
          depois: depois[k].valor,
        });
      });
    }
    return { envio, recebimento, semPrevisao };
  }, [
    job.status,
    edicaoDoFinanceiro,
    temMudancaDoFinanceiro,
    totaisAntes,
    totaisDepois,
    mensal,
    grupos,
    dadosDosMeses,
    itens,
    paraTotaisSalvos,
  ]);

  const faturamentoDoMes = new Map(faturamentoMensal.map((m) => [m.mesId, m]));
  const faturadosNoTrimestre = faturamentoMensal.filter(
    (m) => m.situacao === "faturado",
  ).length;
  const descricaoDosMeses =
    dadosDosMeses.length === 1
      ? rotuloMes(dadosDosMeses[0].mes.mes)
      : dadosDosMeses.length > 1
        ? `${rotuloMesCurto(dadosDosMeses[0].mes.mes)} a ${nomeDoMes(
            dadosDosMeses[dadosDosMeses.length - 1].mes.mes,
          )} de ${dadosDosMeses[0].mes.mes.slice(0, 4)}`
        : "";

  // A trilha lateral aparece quando há ação (BV/PP) OU quando há BV
  // lançado para consultar num job sem ação — é a mesma condição que a
  // tabela usa para desenhá-la, e a reserva tem que acompanhar as duas.
  //
  // A exceção do BV para consulta foi escrita para o job ENCERRADO, que
  // é histórico. Na pré-abertura ela não vale: ali o BV ainda é ação
  // futura, o job pode ser devolvido, e a trilha tem que sumir por
  // inteiro — como o critério da Tela 2.1 pede (18/08/2026).
  const temBvLancado = itens.some((it) => bvsPorItem[it.id]);
  // `podeGerarPP` entra na conta desde 08/09/2026: na pré-abertura a
  // calha some para o BV e fica para a PP, então a reserva de 116px
  // precisa acompanhar as duas condições, não só `podeAcoes`.
  const temCalha = podeAcoes || podeGerarPP || (temBvLancado && !preAbertura);

  /** Uma tabela da planilha — a inteira, ou os grupos de um mês no modelo
   *  mensal. A errata é a MESMA em todos os recortes: o rascunho mora nesta
   *  seção, e cada tabela mostra só os grupos que recebe. */
  function tabela(
    gruposRecebidos: GrupoDoJob[],
    rotuloTotal?: string,
    mesFechado = false,
    /** Mês do trecho no mensal: é nele que o grupo novo da errata nasce. */
    mesId: string | null = null,
    /** Na vista Total a linha do mês fecha o topo do card (decisão 219,
     *  revista em 30/10/2026): o card perde os cantos e a borda de cima. */
    colada = false,
    /** Mídia Off (decisão 167, entrega 3): a planilha da mídia no lugar da
     *  tabela, sem o card — ela tem os dela. */
    corpoDaMidia: ((calhaDaLinha: (itemId: string) => React.ReactNode) => React.ReactNode) | null = null,
  ) {
    // Só a tabela esconde as canceladas: as contas (meses, Totais) seguem
    // com a lista inteira — a cancelada é zero dos dois lados.
    // Nas visões da errata a tabela recebe o recorte, e a conta a planilha
    // inteira (`gruposDaConta`).
    const gruposDoTrecho =
      vista && mudaram
        ? gruposDaVista(gruposRecebidos, vista, {
            mudaram,
            salvos: itens,
            gruposNovos: new Set(errata.grupos.filter((g) => g.nomeSalvo === null).map((g) => g.id)),
            gruposQueSaem: errata.gruposQueSaem,
            comCanceladas: canceladasLigadas,
          })
        : canceladasVisiveis || errata.ativo
        ? gruposRecebidos
        : gruposRecebidos.map((g) => ({ ...g, itens: g.itens.filter((i) => !i.cancelada_em) }));
    // Um card para a planilha inteira — antes era um por grupo. Sem
    // `overflow-hidden`: a calha de ações precisa escapar do frame, e são
    // os filhos que arredondam os cantos.
    const tentativaNoMesEnviado =
      errata.ativo && !modoFinanceiro && !modoSoVermelha && mesFechado && mesId !== null;
    // Decisões 337 e 359: no mensal, o mês enviado entra na errata inteiro,
    // com os números dele fechando iguais.
    const remanejarNoMesEnviado = tentativaNoMesEnviado && (podeErrata || modoRemanejar);
    const mesDoAviso =
      tentativaNoMesEnviado && tentouNoMes === mesId
        ? meses.find((m) => m.id === mesId)
        : undefined;
    if (vista === "mudou" && gruposDoTrecho.length === 0) {
      return <NadaMudou noMes={mensal && (mudaram?.size ?? 0) > 0} />;
    }
    const elemento = (
        <JobItemRealizadoTable
          jobId={job.id}
          ppsNasLinhas={ppsNasLinhas}
          grupos={gruposDoTrecho}
          gruposDaConta={vista ? gruposRecebidos : undefined}
          semSeloDeNome={vista === "final"}
          linhaRiscada={
            vista === "mudou" ? (id) => mudaram?.get(id) === "cancelada" : undefined
          }
          rotuloTotal={rotuloTotal}
          realizadosMap={realizadosMap}
          categoriasMap={categoriasMap}
          moeda={versao.moeda}
          moedaEstrangeira={planilha.moedaEstrangeira}
          percentualImposto={versaoDoRascunho.percentual_imposto}
          visao={visao}
          estaAberto={recolher.estaAberto}
          onAlternarGrupo={recolher.alternar}
          // No mensal cada mês é uma tabela, e o "Recolher grupos" do
          // cabeçalho dela recolhe só os grupos daquele mês.
          recolherNoCabecalho={
            mesId !== null && gruposRecebidos.length > 0
              ? {
                  algumAberto: recolher.algumAbertoEm(gruposRecebidos.map((g) => g.id)),
                  onAlternarTodos: () =>
                    recolher.alternarEstes(gruposRecebidos.map((g) => g.id)),
                }
              : undefined
          }
          podeAcoes={podeAcoes}
          podeGerarPP={podeGerarPP}
          papelEnviaPP={papelEnviaPP}
          comiteDaPP={comiteDaPP}
          // Decisão 353: no mensal, a barra do Comitê vai para UMA tabela (a
          // do mês aberto; no Total, a do primeiro mês) e acha o item no
          // job inteiro, não só nos grupos deste recorte.
          emDecisaoPP={
            !mensal || mesSelecionado || mesId === dadosDosMeses[0]?.mes.id ? emDecisaoPP : null
          }
          itensDoComite={itensDoJobParaComite}
          papelCorrigeNf={papelCorrigeNf}
          podeCadastrarFornecedor={podeCadastrarFornecedor}
          podeEditarFornecedor={podeEditarFornecedor}
          podeConfirmarBv={podeConfirmarBv}
          preAbertura={preAbertura}
          ppsPorItemId={ppsPorItemId}
          aEmitirPorItemId={aEmitirPorItemId}
          statusDoJob={job.status}
          tomadoresDaNf={tomadoresDaNf}
          tomadorPorEmpresa={tomadorPorEmpresa}
          ppsQuePossoPrestarContas={ppsQuePossoPrestarContas}
          midiaSystem={midiaSystem}
          cnpjPadraoDaPP={cnpjPadraoDaPP}
          fornecedores={fornecedores}
          empresas={empresas}
          responsaveis={responsaveis}
          jobEmpresaId={job.empresa_id ?? ""}
          jobResponsavelId={job.responsavel_id ?? ""}
          bvsPorItem={bvsPorItem}
          versaoLabel={`v${versao.numero_versao}`}
          saveVisivel={temSave}
          onAlternarSave={interno ? undefined : () => setSaveLigado((v) => !v)}
          savePorItem={savePorItem}
          savePorItemNaTela={savePorItemNaTela}
          fecharSaldo={
            fechaSaldo && corpoDaMidia === null
              ? {
                  grupoDoBotao:
                    mensal && mesId === null
                      ? null
                      : vista
                        ? (gruposDoTrecho.at(-1)?.id ?? null)
                        : ultimoGrupoDe(mesId),
                  onLinhaNova: () => setFechandoSaldo({ mesId }),
                  onLinha: (item) => setFechandoSaldo({ linha: item.id }),
                }
              : undefined
          }
          // O pop-up de save abre em toda tela do job — em leitura onde não
          // se edita (decisão 099 §18). Com a errata ligada, o save vai junto
          // com ela (decisão 359).
          onAbrirSave={(!errata.ativo || saveNaEdicao) && !interno && !vendoAntiga ? setLinhaSave : undefined}
          abrirSaveSoComSave={modoDoSave === null}
          escopoDoLote={loteNoJob ? escopoDoLote : undefined}
          motivoDoSaveTravado={motivoDoSaveTravado}
          destacarItens={destacarItens}
          destaque={vendoAntiga ? "historico" : "save"}
          linhasDaRevisao={linhasDaRevisao}
          seloDaLinha={
            vista
              ? (id) => <SeloDaMudanca tipo={mudaram?.get(id)} vista={vista} />
              : historico?.antiga?.selo
          }
          errata={
            modoSoVermelha ||
            remanejarNoMesEnviado ||
            modoRemanejar ||
            ((modoFinanceiro ? podeEditarOrcado : podeErrata) && !mesFechado)
              ? vista
                ? {
                    ...errata,
                    moverItem: (chave, grupoId, indice) =>
                      errata.moverItem(
                        chave,
                        grupoId,
                        posicaoNaPlanilhaInteira(chave, grupoId, indice, gruposRecebidos, gruposDoTrecho),
                      ),
                  }
                : errata
              : undefined
          }
          modoDaEdicao={modoFinanceiro ? "financeiro" : "errata"}
          mesDoTrecho={mesId}
          // Decisão 359: depois do envio a errata muda tudo; a única condição
          // são os números fechando iguais (a barra e o servidor conferem).
          podeEditarLinhas={!modoFinanceiro && !modoSoVermelha}
          soLinhaVermelha={modoSoVermelha}
          pagamentosAtrasados={pagamentosAtrasados}
          orcadoVisivel={orcadoVisivel}
          rentabPlanejadaVisivel={rentabPlanejada}
          rentabRealizadaVisivel={rentabRealizada}
          corpoDaMidia={corpoDaMidia}
          nomeDaLinhaMidia={nomeDaLinhaMidia}
          sugestaoDaPP={midia ? sugestaoDaPPDoRepasse : null}
        />
    );
    if (corpoDaMidia) return elemento;
    return (
      <>
      {mesDoAviso && (
        <AvisoDoMesEnviado mes={mesDoAviso.mes} onFechar={() => setTentouNoMes(null)} />
      )}
      <div
        className={cn(
          "rounded-2xl border border-border bg-card shadow-soft",
          colada && "rounded-t-none border-t-0",
        )}
        onClickCapture={
          tentativaNoMesEnviado
            ? (e) => {
                // Recolher um grupo não é tentativa de errata; mexer na linha
                // vermelha nova do mês enviado (decisão 335) também não.
                if (!(e.target as HTMLElement).closest("button, input, select, textarea, [role=combobox]"))
                  setTentouNoMes(mesId);
              }
            : undefined
        }
      >
        {elemento}
      </div>
      </>
    );
  }

  /** Decisão 167, entrega 3: a PP NOVA do repasse já vem com o veículo da
   *  linha, o serviço e o que falta para a nota do veículo — a nota inteira
   *  na primeira PP, decomposta na quantidade e nos períodos da linha. Só
   *  na linha A · Repasse que ainda não fechou a nota. */
  function sugestaoDaPPDoRepasse(itemId: string): SugestaoDaPP | null {
    if (!midia) return null;
    const l = midia.linhas.find((x) => x.id === itemId);
    // Decisão 287 (decisão 7 do Tiago): o B das plataformas também tem a
    // PP do repasse.
    if (!l || !linhaComRepasse(l.tipo_custo, l.conta_midia)) return null;
    const grupo = grupos.find((g) => g.id === l.grupo_id);
    const mes = grupo?.mes_id ? meses.find((m) => m.id === grupo.mes_id)?.mes : undefined;
    const servico = [
      `Veiculação${mes ? ` de ${nomeDoMesMidia(mes).toLowerCase()}` : ""}`,
      grupo?.nome,
      l.praca,
    ]
      .filter(Boolean)
      .join(" · ");
    // No B o valor é negociado com o veículo e não se destrincha na nota:
    // a PP nasce sem valor e sem trava (Tiago, 30/11/2026). Vêm só o
    // veículo e o serviço.
    if (contaMidiaDe(l.conta_midia) !== null) {
      return { fornecedorId: l.fornecedor_id ?? null, servico, unitario: null, quantidade: null, dm: null };
    }
    const realizado = realizadosMap.get(itemId);
    const pps = realizado ? (ppsPorItemId.get(realizado.id) ?? []) : [];
    const falta = faltaParaFecharOOrcado(
      somaDasPPsNaoCanceladas(pps),
      alvoDoRepasse(l.total_orcado, midia.params, l.conta_midia),
    );
    if (falta <= 0) return null;
    const primeira = pps.length === 0;
    const partes = decomposicaoDoRepasse(
      falta,
      primeira ? Number(l.quantidade_orcada ?? 0) : 1,
      primeira ? Number(l.dias_meses_orcado ?? 0) : 1,
    );
    return { fornecedorId: l.fornecedor_id ?? null, servico, ...partes };
  }

  function cardDeTotais(
    itensDoTrecho: ItemPlanilhaJob[],
    /** O trecho é o job inteiro? Só aí a foto da abertura vale (decisão
     *  151): o card de um mês do modelo mensal fica com a conta de sempre. */
    jobInteiro: boolean,
    titulo?: string,
    subtitulo?: string,
  ) {
    return (
      <JobTotaisCard
        itens={itensDoTrecho}
        realizadosMap={realizadosMap}
        bvsPorItem={bvsPorItem}
        jobAberto={!preAbertura}
        percentualHonorarios={versaoDoRascunho.percentual_honorarios}
        percentualImposto={versaoDoRascunho.percentual_imposto}
        moeda={versao.moeda}
        modeloPlanilha={modeloPlanilha}
        internacional={planilhaDoRascunho.internacional}
        moedaEstrangeira={planilha.moedaEstrangeira}
        titulo={titulo}
        subtitulo={subtitulo}
        abertura={jobInteiro ? aberturaDoJob : null}
        // A versão antiga fecha só no planejado: o realizado é da atual.
        somentePlanejada={vendoAntiga}
        resultadoInicial={resultadoInicial}
      />
    );
  }

  // Mídia Off (decisão 167, entrega 2): a planilha do job é a de mídia, só
  // leitura. Depois de todos os hooks — o resto do componente não roda para
  // ela. A régua diz a situação do faturamento de cada mês.
  // A linha de parâmetros do job no financeiro (decisão 224): embaixo do
  // rótulo da planilha; na Mídia Off, acima da planilha de mídia.
  const linhaDeParametros = parametrosDoJob ? (
    <ParametrosDoJob
      jobId={job.id}
      jobCodigo={job.codigo}
      jobNome={nomeJob}
      moeda={versao.moeda}
      modelo={modeloPlanilha}
      parametros={parametrosDoJob.parametros}
      edicao={parametrosDoJob.edicao}
      // Onde há "Editar planilha" os parâmetros abrem com ele (30/10/2026).
      // Na Mídia Off, e com a planilha travada pela nota, a linha segue com
      // os botões próprios — o câmbio do internacional edita até o fim.
      // Na produção, só pela errata (decisão 233): sem botão próprio, e a
      // errata pronta reabre com os parâmetros que ela guardou.
      pelaPlanilha={
        midia
          ? null
          : modoFinanceiro
            ? motivoEdicaoTravada === null
              ? { ativa: errata.ativo, onRascunho: setRascunhoDosParametros, inicial: null }
              : null
            : {
                // Só linha vermelha (decisões 259 e 335): os parâmetros não abrem.
                ativa: errata.ativo && !modoSoVermelha && !modoRemanejar,
                onRascunho: setRascunhoDosParametros,
                inicial: prontaAberta?.conteudo?.parametros ?? null,
              }
      }
      itens={itens.map((i) => ({
        tipo_custo: i.tipo_custo,
        total_orcado: Number(i.total_orcado ?? 0),
        conta_midia: i.conta_midia,
        percentual_retido: i.percentual_retido,
        em_save: i.em_save,
        save_consumido: Number(i.save_consumido ?? 0),
      }))}
    />
  ) : null;

  if (midia) {
    // Os veículos de um mês (decisão 274): AP, PI, NF e o BV de cada um.
    const nomeDoVeiculoDaMidia = (id: string) =>
      midia.veiculos.find((v) => v.id === id)?.nome ??
      fornecedores.find((f) => f.id === id)?.nome ??
      "Veículo";
    const bvDoVeiculo = (v: { linhaIds: string[] }): BvDoVeiculo | null => {
      // O BV do veículo no mês mora numa linha do job: a que já tem BV, ou
      // a primeira do veículo no mês.
      const comBv = v.linhaIds.find((id) => (bvsPorItem[id] ?? []).length > 0);
      const ancora = itens.find((i) => i.id === (comBv ?? v.linhaIds[0]));
      return ancora ? { ancora, bvs: bvsPorItem[ancora.id] ?? [] } : null;
    };
    const veiculosDoMesDaMidia = (mes: string) => {
      const doMes = faturamentoMensal.find((m) => m.mes.slice(0, 10) === mes);
      return (
        <VeiculosDoMes
          jobId={job.id}
          mes={mes}
          veiculos={midia.veiculosPorMes[mes] ?? []}
          nomeDoVeiculo={nomeDoVeiculoDaMidia}
          enviado={
            doMes?.envio
              ? { em: doMes.envio.enviado_em }
              : doMes?.peloFinanceiro
                ? { em: null }
                : null
          }
          leituraFalhou={midia.documentosFalharam}
          notaPlanejada={(v) =>
            v.linhaIds.reduce((s, id) => {
              const plan = midia.realizado.info[id]?.contaPlanejada;
              const conta = midia.linhas.find((x) => x.id === id)?.conta_midia ?? null;
              return s + (plan ? notaDoVeiculo(plan.totalNegociado, midia.params, conta) : 0);
            }, 0)
          }
          podeAnexar={podeAnexarDocumentosDaMidia}
          bv={{
            doVeiculo: bvDoVeiculo,
            fornecedores: fornecedores.map((f) => ({
              id: f.id,
              nome: f.razao_social ?? f.nome,
              cpf_cnpj: f.cpf_cnpj,
            })),
            percentualImposto: Number(versaoDoRascunho.percentual_imposto ?? 0),
            versaoLabel: `v${versao.numero_versao}`,
            podeLancar: podeAcoes,
            podeConfirmar: podeConfirmarBv,
          }}
        />
      );
    };
    // Planejado e realizado (decisão 275): o card acima da planilha.
    const mesDoGrupoMidia = new Map(
      grupos.map((g) => [g.id, meses.find((m) => m.id === g.mes_id)?.mes?.slice(0, 10) ?? null]),
    );
    const meioDoGrupoMidia = new Map(grupos.map((g) => [g.id, g.meio ?? g.nome]));
    const linhasDoRealizado: LinhaDoRealizado[] = midia.linhas.flatMap((l) => {
      const mes = mesDoGrupoMidia.get(l.grupo_id);
      if (!mes) return [];
      return [
        {
          id: l.id,
          nome: nomeDaLinhaMidia ? nomeDaLinhaMidia(l.id) : l.item,
          meio: meioDoGrupoMidia.get(l.grupo_id) ?? "",
          mes,
          tipo: l.tipo_custo,
          extensao: !!midia.realizado.extensaoEm[l.id],
          emPPs: (() => {
            const r = realizadosMap.get(l.id);
            return r ? somaDasPPsNaoCanceladas(ppsPorItemId.get(r.id) ?? []) : 0;
          })(),
          valor_unitario_orcado: Number(l.valor_unitario_orcado ?? 0),
          quantidade_orcada: Number(l.quantidade_orcada ?? 0),
          dias_meses_orcado: Number(l.dias_meses_orcado ?? 0),
          total_orcado: Number(l.total_orcado ?? 0),
          insercoes_por_dia: (l.insercoes_por_dia as Record<string, number> | null) ?? null,
          data_inicio: l.data_inicio ?? null,
          data_fim: l.data_fim ?? null,
          conta_midia: l.conta_midia,
          percentual_retido: l.percentual_retido,
        },
      ];
    });
    const fecharMidia = (
      ls: Array<{ tipo: string; total_orcado: number; conta_midia: string | null; percentual_retido: number | null }>,
    ) =>
      fechamentoDosItens(
        ls.map((l) => ({
          tipo_custo: l.tipo,
          total_orcado: l.total_orcado,
          conta_midia: l.conta_midia,
          percentual_retido: l.percentual_retido,
        })),
        midia.params,
      );
    const mesesEnviadosMidia = faturamentoMensal
      .filter((m) => m.envio !== null || m.peloFinanceiro)
      .map((m) => m.mes.slice(0, 10));
    const cardDoRealizado = (
      <RealizadoDaMidia
        jobId={job.id}
        jobCodigo={job.codigo}
        linhas={linhasDoRealizado}
        registros={midia.realizado.registros}
        inicial={fechamentoDosItens(midia.realizado.iniciais, midia.params)}
        atual={fecharMidia(linhasDoRealizado)}
        fechar={fecharMidia}
        meses={meses.map((m) => m.mes.slice(0, 10))}
        mesesEnviados={mesesEnviadosMidia}
        fimDaVeiculacao={ultimaVeiculacaoDaCampanha(faturamentoMensal.map((m) => m.ultimaVeiculacao))}
        hoje={hojeEmSaoPauloIso()}
        travadoPor={
          job.status === "aberto" || job.status === "em_producao"
            ? null
            : "A veiculação só muda com o job aberto."
        }
        podeMexer={podeAcoes}
      />
    );
    const enviados = faturamentoMensal.filter((m) => m.envio !== null).length;
    const comFaturamento = faturamentoMensal.filter((m) => m.faturamento > 0.004).length;
    // Decisão 256: o mês do Novo faturamento fecha sem envio da produção.
    const peloFinanceiro = faturamentoMensal.filter((m) => m.envio === null && m.peloFinanceiro).length;
    const textoPeloFinanceiro =
      peloFinanceiro > 0 ? ` · ${peloFinanceiro} faturado${peloFinanceiro === 1 ? "" : "s"} pelo financeiro` : "";
    // A planilha da mídia entra pela tabela do job (entrega 3): ela segue
    // dona do painel de PPs, do formulário e do Comitê, e entrega a calha
    // de cada linha.
    return (
      <div className="flex flex-col gap-4">
      {linhaDeParametros}
      {tabela(gruposDaPlanilha, undefined, false, null, false, (calhaDaLinha) => (
      <PlanilhaMidiaDoJob
        calha={(l) => calhaDaLinha(l.id)}
        veiculosDoMes={(mes) => veiculosDoMesDaMidia(mes)}
        realizado={(id) => midia.realizado.info[id] ?? null}
        cardDoRealizado={cardDoRealizado}
        job={job}
        nomeJob={nomeJob}
        versao={versao}
        meses={meses}
        grupos={grupos}
        midia={midia}
        mesPedido={mesPedido}
        hrefPlanilha={hrefPlanilha ?? `/jobs/${job.id}?aba=planilha`}
        noLugar={mesNoLugar}
        linkDaVersao={
          confirmarSaidaParaOrcamento ? (
            <LinkSaidaDeModulo
              href={`/orcamentos/${job.projeto_id}/${job.orcamento_id}/versoes/${versao.id}`}
              modulo="Orçamentos"
              descricao="A versão aprovada mora no módulo de Orçamentos — não existe cópia dela no financeiro. Você sai desta tela para abri-la."
              className="text-xs text-california-red hover:underline"
            >
              Ver versão aprovada
            </LinkSaidaDeModulo>
          ) : (
            <Link
              href={`/orcamentos/${job.projeto_id}/${job.orcamento_id}/versoes/${versao.id}`}
              prefetch={false}
              className="text-xs text-california-red hover:underline"
            >
              Ver versão aprovada →
            </Link>
          )
        }
        detalheDoMes={Object.fromEntries(
          faturamentoMensal.map((m) => [
            m.mes.slice(0, 7),
            m.situacao === "em_veiculacao" && m.ultimaVeiculacao
              ? `Em veiculação até ${dataBr(m.ultimaVeiculacao).slice(0, 5)}`
              : m.situacao === "a_enviar" &&
                  (midia.veiculosPorMes[m.mes.slice(0, 10)] ?? []).some((v) => v.falta.length > 0)
                ? "Falta AP, PI ou NF"
                : ROTULO_DA_SITUACAO[m.situacao],
          ]),
        )}
        detalheCampanha={
          job.status === "aguardando_abertura" || job.status === "rejeitado_financeiro"
            ? "Job aguardando abertura"
            : enviados === 0
              ? `Nenhum mês enviado${textoPeloFinanceiro}`
              : `${enviados} de ${comFaturamento} ${comFaturamento === 1 ? "mês enviado" : "meses enviados"}${textoPeloFinanceiro}`
        }
      />
      ))}
      </div>
    );
  }

  // Decisão 359: o que a barra da edição oferece além dos números.
  const saldoDaBarra = !fechaSaldo
    ? null
    : !mensal
      ? { mesId: null as string | null }
      : mesSelecionado
        ? { mesId: mesSelecionado.mes.id as string | null }
        : null;
  const contaDaBarra = saldoDaBarra ? contaDoSaldo(saldoDaBarra.mesId) : null;
  const temDiferenca =
    contaDaBarra !== null &&
    Math.round(contaDaBarra.custoAntes * 100) !== Math.round(contaDaBarra.custoAgora * 100);
  const soSave = savesDaEdicao.length > 0 && !errata.temMudanca && camposDosParametros.length === 0;
  const acoesDaBarra =
    temDiferenca || savesDaEdicao.length > 0 ? (
      <>
        {temDiferenca && saldoDaBarra && (
          <button
            type="button"
            onClick={() => setFechandoSaldo({ mesId: saldoDaBarra.mesId })}
            className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-foreground/40"
          >
            <Scale className="h-3.5 w-3.5" />
            Fechar saldo
          </button>
        )}
        {savesDaEdicao.length > 0 && (
          <p className="mt-1 flex items-start gap-1.5 text-[11.5px] leading-relaxed text-[#047857]">
            <PiggyBank className="mt-0.5 h-3.5 w-3.5 flex-none" />
            <span>
              {savesDaEdicao.length === 1
                ? "1 linha com save definido"
                : `${savesDaEdicao.length} linhas com save definido`}
              {soSave ? "" : `, ${savesDaEdicao.length === 1 ? "enviada" : "enviadas"} ao confirmar a errata`}:{" "}
              {formatCurrency(
                savesDaEdicao.reduce((t, v) => t + v.valor, 0),
                versao.moeda,
              )}
              .
            </span>
          </p>
        )}
        {soSave && (
          <button
            type="button"
            disabled={salvando}
            onClick={() => void enviarSoOSave()}
            className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg border border-[#a7f3d0] bg-white px-3 py-1.5 text-xs font-semibold text-[#047857] transition-colors hover:bg-[#ecfdf5] disabled:opacity-50"
          >
            <PiggyBank className="h-3.5 w-3.5" />
            {salvando
              ? "Enviando…"
              : `Enviar ${savesDaEdicao.length === 1 ? "o save" : "os saves"} ao financeiro`}
          </button>
        )}
      </>
    ) : null;

  return (
    // Quando dá pra gerar PP, reserva a calha da direita: a trilha de
    // "Adicionar BV" / "Abrir BV" / "Gerar PP" / "Ver PP" é posicionada
    // fora do card, e sem esse espaço ela era cortada na borda da página.
    //
    // 116px e não 126: a trilha tem 116px de botão ("Adicionar BV" é o
    // rótulo mais longo) + 10px de respiro, e esses 10px podem invadir o
    // padding do layout (32px) sem encostar na borda. Devolver os 10px ao
    // card é o que faz a tabela caber inteira — as bordas de 2px entre os
    // blocos somam ~5px que as porcentagens das colunas não preveem.
    // Os 12px a mais que a calha antiga foram devolvidos à página (o
    // max-w de JobDetalhe cresceu junto): a planilha não encolheu.
    <div className={cn("space-y-4", temCalha && "pr-[116px]")}>
      {historico?.antiga?.faixa}

      {preAbertura && !vendoAntiga && (
        <div className="flex items-start gap-2 rounded-xl border border-border bg-muted/30 px-4 py-2.5 text-xs text-muted-foreground">
          <Clock className="mt-0.5 h-3.5 w-3.5 flex-none" />
          <span>
            {job.status === "aguardando_abertura"
              ? "Job aguardando abertura pelo financeiro — erratas e BVs ficam disponíveis após a abertura."
              : "Job devolvido pelo financeiro — erratas e BVs ficam disponíveis após a abertura."}{" "}
            Por enquanto, só <strong>PPs a emitir</strong>: gerar e enviar a PP
            voltam com a abertura.
          </span>
        </div>
      )}

      {/* A errata pronta para envio (decisão 159): some enquanto a errata
          está aberta — quem fala no rodapé é a barra dela. */}
      {errataPronta && errataLiberada && !errata.ativo && (
        <ErrataProntaFaixa
          pronta={errataPronta}
          modo={prepara ? "prepara" : "registra"}
          moeda={versao.moeda}
          // Decisões 337 e 363: depois do envio a errata continua, com o
          // valor igual; a pronta também precisa abrir.
          travadoPor={remanejarPeloEnvio ? null : motivoErrataTravada}
          onAbrir={() => abrirErrata(false)}
          onDescartar={() => {
            setErroDescarte(null);
            setDescartandoPronta(true);
          }}
        />
      )}

      {/* A barra em duas linhas (decisão 186, pedido do Tiago no protótipo
          de 14/10/2026): o rótulo em cima; embaixo, o "Recolher todos" no
          canto esquerdo e o "Histórico" ao lado do Bruto/Líquido. Some na
          errata e na edição do financeiro: quem edita está na atual. */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <ClipboardList className="h-4 w-4 text-california-red" />
          <span>
            Planilha do job · {nomeVersao(nomeJob, versao.numero_versao)}
          </span>
        </div>
        {linhaDeParametros}
        <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {/* No mensal ele mora no cabeçalho de cada mês (decisão 219,
              revista em 30/10/2026). */}
          {grupos.length > 0 && !mensal && (
            <BotaoRecolherTodos
              algumAberto={recolher.algumAberto}
              onAlternarTodos={recolher.alternarTodos}
            />
          )}
        </div>
        <div className="flex items-center gap-3">
          {historico && !errata.ativo && historico.botao}
          <ChaveBrutoLiquido visao={visao} onChange={setVisao} />
          {loteNoJob && !interno && (
            <MenuSaveDoJob
              escopo={escopoDoLote}
              linhas={linhasDoLote}
              travadoPor={errata.ativo ? motivoDoSaveTravado : null}
              // A seleção mora na coluna Save: ela abre junto (decisão 107).
              onSelecionar={() => setSaveLigado(true)}
            />
          )}
          <MenuExibirColunas
            titulo="Colunas"
            blocos={[
              {
                chave: "save",
                rotulo: "Save",
                visivel: saveLigado,
                onAlternar: () => setSaveLigado((v) => !v),
              },
              // A errata edita o Orçado: enquanto ela está ligada o bloco
              // não pode sair da tela, e o item explica por quê.
              {
                chave: "orcado",
                rotulo: "Orçado",
                visivel: orcadoVisivel,
                onAlternar: errata.ativo
                  ? undefined
                  : () => setOrcadoVisivel((v) => !v),
                dica: errata.ativo
                  ? modoFinanceiro
                    ? "Na edição do orçado o bloco fica sempre aberto."
                    : "Na errata o Orçado fica sempre aberto."
                  : undefined,
              },
              {
                chave: "planejado",
                rotulo: "Planejado",
                visivel: true,
                dica: "O Planejado é sempre exibido.",
              },
              {
                chave: "realizado",
                rotulo: "Realizado",
                visivel: true,
                dica: "O Realizado é sempre exibido — é por ele que se acompanham as PPs.",
              },
            ]}
            secoes={[
              ...(temCancelada
                ? [
                    {
                      titulo: "Linhas",
                      itens: [
                        {
                          chave: "canceladas",
                          rotulo: "Linhas canceladas",
                          visivel: canceladasVisiveis || (errata.ativo && !vista),
                          onAlternar: errata.ativo && !vista
                            ? undefined
                            : () => setCanceladasLigadas((v) => !v),
                          dica: errata.ativo && !vista
                            ? "Na errata as linhas canceladas ficam à vista."
                            : undefined,
                        },
                      ],
                      dica: "A linha cancelada por errata fica zerada no orçado e no planejado.",
                    },
                  ]
                : []),
              // Decisão 208: as PPs embaixo de cada linha, como na planilha
              // exportada. Na errata a linha está sendo reescrita: fechadas.
              ...(temPP
                ? [
                    {
                      titulo: "PPs",
                      itens: [
                        {
                          chave: "pps_nas_linhas",
                          rotulo: "PPs abertas em todas as linhas",
                          visivel: ppsNasLinhas && !errata.ativo,
                          onAlternar: errata.ativo
                            ? undefined
                            : () => setPpsNasLinhas((v) => !v),
                          dica: errata.ativo
                            ? "Na errata as PPs ficam fechadas."
                            : undefined,
                        },
                      ],
                      dica: "Cada PP numa linha abaixo do item, como na planilha exportada. A seta ao lado do nome abre um item só.",
                    },
                  ]
                : []),
              {
                titulo: "Rentabilidade",
                itens: [
                  {
                    chave: "rentab_planejada",
                    rotulo: "Rentabilidade planejada",
                    visivel: rentabPlanejada,
                    onAlternar: () => setRentabPlanejada((v) => !v),
                  },
                  {
                    chave: "rentab_realizada",
                    rotulo: "Rentabilidade realizada",
                    visivel: rentabRealizada,
                    onAlternar: () => setRentabRealizada((v) => !v),
                  },
                ],
                dica: "Cada uma entra logo depois do bloco que a gera.",
              },
            ]}
          />
          {podeImportar && (
            <ImportarNaEdicaoButton
              jobId={job.id}
              errata={errata}
              modelo={modeloPlanilha}
              moeda={versao.moeda}
              jaEnviado={remanejarPeloEnvio}
              motivoDeNaoSair={motivoDeNaoSair}
              realizadoDe={(i) => {
                const r = realizadosMap.get(i.id);
                return r && Number(r.total_realizado) > 0
                  ? {
                      unitario: Number(r.valor_unitario_realizado),
                      quantidade: Number(r.quantidade_realizada),
                      diasMeses: Number(r.dias_meses_realizado),
                      total: Number(r.total_realizado),
                    }
                  : null;
              }}
              totais={(lista) => cardDeTotais(lista, true)}
            />
          )}
          {podeExportarInterna && !podeImportar && (
            <ExportarInternaButton
              jobId={job.id}
              codigo={job.codigo}
              nome={job.nome}
              qtdGrupos={grupos.length}
              qtdItens={itens.length}
            />
          )}
          {/* Só no job aberto antes da aprovação de save existir: as linhas
              que nunca foram ao financeiro saem daqui (decisão 099). */}
          {modoDoSave === "pedido" &&
            linhasNaoEnviadas.length > 0 &&
            !errata.ativo && (
              <button
                type="button"
                onClick={() => setEnviandoLegado(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-california-red/30 hover:bg-california-red/[0.06]"
              >
                <Send className="h-3.5 w-3.5 text-california-red" />
                Enviar {linhasNaoEnviadas.length}{" "}
                {linhasNaoEnviadas.length === 1 ? "save" : "saves"} para aprovação
              </button>
            )}
          {errataLiberada && !soVermelhaPeloEnvio && (
            <AlterarOrcadoButton
              ativo={errata.ativo}
              travadoPor={motivoErrataTravada}
              // Decisão 338: o botão é sempre "Editar planilha" e abre a
              // errata do zero; a pronta abre pela faixa dela.
              rotuloDaPronta={null}
              onAlternar={() => {
                if (errata.ativo) {
                  fecharErrata();
                  return;
                }
                abrirErrata(true);
              }}
            />
          )}
          {/* Decisão 335: o job enviado para faturamento abre o "Editar
              planilha" só para linha vermelha nova. */}
          {soVermelhaPeloEnvio && (
            <AlterarOrcadoButton
              ativo={errata.ativo && (modoSoVermelha || modoRemanejar)}
              travadoPor={null}
              rotuloDaPronta={null}
              onAlternar={() => {
                if (errata.ativo) {
                  errata.descartar();
                  setAtrasadoAtivo(false);
                  return;
                }
                if (remanejarPeloEnvio) {
                  // Decisão 337: a errata de remanejamento. Decisão 338: do
                  // zero, como no "Editar planilha" de sempre; a pronta abre
                  // pela faixa dela.
                  abrirErrata(true);
                  return;
                }
                setOrcadoVisivel(true);
                setErroErrata(null);
                setAtrasadoAtivo(true);
                errata.ligar(null);
              }}
            />
          )}
          {/* Decisão 259: na produção, o job fechado e liberado mostra o
              selo com a competência; o "Editar planilha" de sempre volta só
              para linha vermelha nova; à direita dele, o "Concluir
              pagamentos atrasados". */}
          {!modoFinanceiro && liberacaoAtual && (
            <SeloPagamentosAtrasadosNaProducao
              jobId={job.id}
              liberacao={liberacaoAtual}
              podeConcluir={pagamentosAtrasados?.podeCriarLinha === true}
            />
          )}
          {podeAbrirAtrasado && (
            <AlterarOrcadoButton
              ativo={errata.ativo && modoAtrasado}
              travadoPor={null}
              rotuloDaPronta={null}
              onAlternar={() => {
                if (errata.ativo) {
                  errata.descartar();
                  setAtrasadoAtivo(false);
                  return;
                }
                setOrcadoVisivel(true);
                setErroErrata(null);
                setAtrasadoAtivo(true);
                errata.ligar(null);
              }}
            />
          )}
          {!modoFinanceiro &&
            liberacaoAberta &&
            pagamentosAtrasados?.podeCriarLinha === true &&
            !errata.ativo && <BotaoConcluirPagamentosAtrasados jobId={job.id} liberacao={liberacaoAberta} />}
          {/* O "Editar orçado" do financeiro (decisão 115), no mesmo lugar
              em que a produção tem o "Realizar errata". */}
          {/* Decisão 266: no job de pagamentos quem mexe na planilha é a
              produção (orçado zero, planejado direto): o financeiro não tem
              o que editar nela. */}
          {modoFinanceiro && !pagamentos && (
            <EditarOrcadoButton
              ativo={errata.ativo}
              travadoPor={motivoEdicaoTravada}
              onAlternar={() => {
                if (errata.ativo) {
                  errata.descartar();
                  return;
                }
                setOrcadoVisivel(true);
                errata.ligar();
              }}
            />
          )}
          {/* Decisão 259: no financeiro, o job fechado tem "Liberar
              pagamentos atrasados" (ou o selo e o concluir), depois do
              "Editar planilha" travado. */}
          {modoFinanceiro && jobFechadoPA && pagamentosAtrasados?.podeLiberar && (
            <PagamentosAtrasadosNoFinanceiro
              jobId={job.id}
              liberacao={liberacaoAtual}
              competencias={pagamentosAtrasados.competencias}
              competenciaPadrao={pagamentosAtrasados.competenciaPadrao}
              competenciaDoJob={pagamentosAtrasados.competenciaDoJob}
              avisoAR={pagamentosAtrasados.temAR && pagamentosAtrasados.jaFaturado}
            />
          )}
          {/* Segue a GERAÇÃO, e não a errata: "todas as PPs deste item já
              foram geradas" é afirmação sobre gerar, e o formulário de PP
              já faz a mesma pergunta na pré-abertura (decisão 056).
              Decisão 259: no job fechado não volta — para encerrar, todas
              as pendências já foram atendidas. */}
          {podeGerarPP && !jobFechadoPA && (
            <ConcluirPPsButton
              jobId={job.id}
              itensEmAberto={itensEmAberto}
            />
          )}
          {/* Decisão 266: o job de pagamentos não tem orçamento à vista —
              o que existe por baixo fica fora de Orçamentos. */}
          {pagamentos ? null : confirmarSaidaParaOrcamento ? (
            <LinkSaidaDeModulo
              href={`/orcamentos/${job.projeto_id}/${job.orcamento_id}/versoes/${versao.id}`}
              modulo="Orçamentos"
              descricao="A versão aprovada mora no módulo de Orçamentos — não existe cópia dela no financeiro. Você sai desta tela para abri-la."
              className="text-xs text-california-red hover:underline"
            >
              Ver versão aprovada
            </LinkSaidaDeModulo>
          ) : (
            <Link
              href={`/orcamentos/${job.projeto_id}/${job.orcamento_id}/versoes/${versao.id}`}
              prefetch={false}
              className="text-xs text-california-red hover:underline"
            >
              Ver versão aprovada →
            </Link>
          )}
        </div>
        </div>
      </div>

      {vista && mudaram && (
        <VisoesDaErrata vista={vista} onChange={setVistaEscolhida} mudaram={mudaram} itens={errata.itens} />
      )}

      {grupos.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-muted/20 p-12 text-center">
          <p className="text-sm text-muted-foreground">
            A versão aprovada não tem grupos.
          </p>
        </div>
      ) : mensal ? (
        <>
          <ReguaMeses
            titulo="Meses do job"
            moeda={versao.moeda}
            descricao={descricaoDosMeses}
            trimestre={{
              chave: "trimestre",
              // "Total" desde 27/10/2026; a chave na URL continua `trimestre`.
              rotulo: "Total",
              faturamento: dadosDosMeses.reduce((s, d) => s + d.faturamento, 0),
              resultadoGeral: null,
              detalhe:
                faturadosNoTrimestre === 0
                  ? "Nenhum mês faturado"
                  : `${faturadosNoTrimestre} de ${dadosDosMeses.length} ${
                      dadosDosMeses.length === 1 ? "mês faturado" : "meses faturados"
                    }`,
              href: `${hrefPlanilha}&mes=trimestre`,
            }}
            meses={dadosDosMeses.map((d) => ({
              chave: d.mes.id,
              rotulo: rotuloMesCurto(d.mes.mes),
              faturamento: d.faturamento,
              resultadoGeral: d.resultadoGeral,
              detalhe:
                ROTULO_DA_SITUACAO[
                  faturamentoDoMes.get(d.mes.id)?.situacao ?? "a_enviar"
                ],
              href: `${hrefPlanilha}&mes=${d.chave}`,
            }))}
            selecionado={mesSelecionado?.mes.id ?? "trimestre"}
            editar={null}
            acao={
              // Decisão 219: o mês que falta no trimestre, só na errata.
              errata.ativo && !modoFinanceiro && !modoSoVermelha && !modoRemanejar && faltamNaErrata.length > 0 && mesesSalvos.length > 0 ? (
                <MesesQueFaltam
                  faltam={faltamNaErrata}
                  fonte={mesesSalvos[mesesSalvos.length - 1].mes}
                  onAdicionar={adicionarMes}
                />
              ) : undefined
            }
            onSelecionar={
              mesNoLugar
                ? (chave) =>
                    setMesNoPopUp(
                      dadosDosMeses.find((d) => d.mes.id === chave)?.chave ?? "trimestre",
                    )
                : undefined
            }
          />
          {mesSelecionado ? (
            <>
              {tabela(
                mesSelecionado.grupos,
                `Total de ${nomeDoMes(mesSelecionado.mes.mes)}`,
                mesTravado(mesSelecionado.mes.id),
                mesSelecionado.mes.id,
              )}
              <DicasDeTeclado editavel={errata.ativo} moverLinha={errata.ativo && !modoFinanceiro} />
              {cardDeTotais(
                mesSelecionado.itens,
                false,
                `Totais de ${nomeDoMes(mesSelecionado.mes.mes)}`,
                "Orçado × Planejado × Realizado · valores calculados a partir dos itens do mês.",
              )}
            </>
          ) : (
            <>
              <TrimestreEmpilhado
                linhaColada
                titulo={
                  <div className="flex items-baseline gap-2.5">
                    <h2 className="text-xl font-semibold tracking-tight">
                      {rotuloTrimestre(trimestreDe(dadosDosMeses[0].mes.mes))}
                    </h2>
                    <span className="text-[13px] text-muted-foreground">
                      {dadosDosMeses.length === 1 ? "1 mês" : `${dadosDosMeses.length} meses`}
                    </span>
                  </div>
                }
                moeda={versao.moeda}
                onAbrir={
                  mesNoLugar
                    ? (id) =>
                        setMesNoPopUp(
                          dadosDosMeses.find((d) => d.mes.id === id)?.chave ?? "trimestre",
                        )
                    : undefined
                }
                meses={dadosDosMeses.map((d) => ({
                  id: d.mes.id,
                  titulo: rotuloMes(d.mes.mes),
                  nome: nomeDoMes(d.mes.mes),
                  resumo: `${d.grupos.length} ${
                    d.grupos.length === 1 ? "grupo" : "grupos"
                  } · ${d.itens.length} ${d.itens.length === 1 ? "item" : "itens"}`,
                  faturamento: d.faturamento,
                  custoPlanejado: d.custoPlanejado,
                  resultadoOperacional: d.resultadoOperacional,
                  resultadoGeral: d.resultadoGeral,
                  href: `${hrefPlanilha}&mes=${d.chave}`,
                  conteudo: tabela(
                    d.grupos,
                    `Total de ${nomeDoMes(d.mes.mes)}`,
                    mesTravado(d.mes.id),
                    d.mes.id,
                    true,
                  ),
                }))}
              />
              <DicasDeTeclado editavel={errata.ativo} moverLinha={errata.ativo && !modoFinanceiro} />
              {cardDeTotais(
                dadosDosMeses.flatMap((d) => d.itens),
                true,
                "Totais do trimestre",
                "Orçado × Planejado × Realizado · soma dos meses.",
              )}
            </>
          )}
        </>
      ) : (
        <>
          {tabela(gruposDaPlanilha)}
          {/* Fora do card, como na planilha do orçamento. Fora da errata a
              planilha é só leitura: só as setas. */}
          <DicasDeTeclado editavel={errata.ativo} moverLinha={errata.ativo && !modoFinanceiro} />
          {cardDeTotais(errata.itens, true)}
        </>
      )}
      <SaveDialog
        contexto="job"
        job={{ status: job.status, acoes: acoesDoSave }}
        open={linhaSave !== null}
        onOpenChange={(aberto) => !aberto && setLinhaSave(null)}
        linha={linhaDoDialog}
        estado={
          linhaSave ? (savePorItemNaTela[linhaSave.id] ?? SAVE_VAZIO) : SAVE_VAZIO
        }
        saldos={
          saveNaEdicao ? saldosComAsMarcas(saldosDeSave, marcasDeSave, linhaSave?.id ?? null) : saldosDeSave
        }
        moeda={versao.moeda}
        percentualHonorarios={versaoDoRascunho.percentual_honorarios}
        percentualImposto={versaoDoRascunho.percentual_imposto}
        internacional={planilhaDoRascunho.internacional}
        clienteNome={clienteNome}
      />

      <ConfirmDialog
        open={saidaDaErrata !== null}
        onOpenChange={(aberto) => !aberto && setSaidaDaErrata(null)}
        title={
          modoFinanceiro
            ? "Sair sem gravar a alteração?"
            : prepara
              ? "Sair sem salvar a errata?"
              : "Sair sem registrar a errata?"
        }
        description={
          modoFinanceiro
            ? "A edição do orçado ainda não foi confirmada e será descartada."
            : prepara
              ? "As alterações da errata ainda não foram salvas e serão descartadas."
              : "As alterações da errata ainda não foram registradas e serão descartadas."
        }
        confirmLabel="Sair e descartar"
        cancelLabel={modoFinanceiro ? "Continuar editando" : "Continuar na errata"}
        variant="destructive"
        onConfirm={() => {
          const destino = saidaDaErrata;
          setSaidaDaErrata(null);
          fecharErrata();
          if (destino) router.push(destino);
        }}
      />

      <EnviarSavesDialog
        open={enviandoLegado}
        onOpenChange={setEnviandoLegado}
        jobId={job.id}
        jobCodigo={job.codigo}
        linhas={linhasNaoEnviadas}
        moeda={versao.moeda}
        onEnviado={() => router.refresh()}
      />

      {errata.ativo && modoFinanceiro && (
        <EdicaoFinanceiroBarra
          resumo={resumoDoFinanceiro}
          temMudanca={temMudancaDoFinanceiro}
          faturamento={{
            antes: totaisAntes.faturamentoPrevisto,
            depois: totaisDepois.faturamentoPrevisto,
          }}
          valorJob={{
            antes: totaisAntes.valorJob,
            depois: totaisDepois.valorJob,
          }}
          moeda={versao.moeda}
          onDescartar={errata.descartar}
          onDesfazer={errata.desfazer}
          podeDesfazer={errata.podeDesfazer}
          onConfirmar={() => {
            if (comRevisao) {
              void continuarParaAbertura();
              return;
            }
            setErroErrata(null);
            setConfirmando(true);
          }}
          naAbertura={job.status === "aguardando_abertura"}
          comRevisao={comRevisao}
          continuando={continuando}
          acimaDoRodape={emRevisao}
          erro={comRevisao && !confirmando ? erroErrata : null}
        />
      )}

      {/* Decisão 259: a barra do "Editar planilha" no job fechado e
          liberado — só linha vermelha nova, sem errata. */}
      {errata.ativo && modoAtrasado && liberacaoAberta && (
        <BarraPagamentosAtrasados
          liberacao={liberacaoAberta}
          linhas={errata.vermelhasForaDaErrata.length}
          faltaNomear={errata.faltaNomear}
          salvando={salvando}
          erro={erroErrata}
          semAR={pagamentosAtrasados?.jaFaturado === true}
          onDescartar={() => {
            errata.descartar();
            setAtrasadoAtivo(false);
          }}
          onDesfazer={errata.desfazer}
          podeDesfazer={errata.podeDesfazer}
          onSalvar={() => void salvarSoVermelhas()}
        />
      )}

      {loteNoJob && !interno && (
        <RodapeDoSaveEmLote
          escopo={escopoDoLote}
          contexto="job"
          modoNoJob={saveNaEdicao ? "edicao" : "pedido"}
          linhas={linhasDoLote}
          saldos={saveNaEdicao ? saldosComAsMarcas(saldosDeSave, marcasDeSave, null) : saldosDeSave}
          moeda={versao.moeda}
          simular={simularLote}
          aplicar={saveNaEdicao ? aplicarLoteNaEdicao : aplicarLote}
        />
      )}

      {/* Decisão 335: a barra do "Editar planilha" no job enviado para
          faturamento — só linha vermelha nova, salva direto. */}
      {errata.ativo && soVermelhaPeloEnvio && modoSoVermelha && (
        <ErrataBarra
          depoisDoEnvio
          resumo={resumoDaErrata}
          soOrganizacao={false}
          temMudanca={errata.temMudanca}
          faturamento={{
            antes: totaisAntes.faturamentoPrevisto,
            depois: totaisAntes.faturamentoPrevisto,
          }}
          valorJob={{ antes: totaisAntes.valorJob, depois: totaisAntes.valorJob }}
          moeda={versao.moeda}
          onDescartar={() => {
            errata.descartar();
            setAtrasadoAtivo(false);
          }}
          onDesfazer={errata.desfazer}
          podeDesfazer={errata.podeDesfazer}
          onConfirmar={() => void salvarSoVermelhas()}
          modo="registra"
          pronta={null}
          pagamentos={false}
          vermelhas={errata.temMudanca ? "so" : "nenhuma"}
          salvando={salvando}
          erro={erroErrata}
        />
      )}

      {/* A seleção de linhas do save usa o mesmo pé de tela: uma por vez. */}
      {errata.ativo && !modoFinanceiro && !modoSoVermelha && !(saveNaEdicao && selecionandoSave) && (
        <ErrataBarra
          acoes={acoesDaBarra}
          remanejamento={modoRemanejar}
          mensalPorMes={mensal}
          fechadoPeloFinanceiro={novoFaturamentoCompleto}
          motivoDoRemanejamento={motivoDoMesEnviado}
          custoOrcado={{ antes: totaisAntes.subtotalGeral, depois: totaisDepois.subtotalGeral }}
          resumo={resumoDaErrata}
          soOrganizacao={
            errata.mudancas.length === 0 &&
            errata.estrutura.length > 0 &&
            camposDosParametros.length === 0
          }
          temMudanca={errata.temMudanca || camposDosParametros.length > 0}
          faturamento={{
            antes: totaisAntes.faturamentoPrevisto,
            depois: totaisDepois.faturamentoPrevisto,
          }}
          valorJob={{
            antes: totaisAntes.valorJob,
            depois: totaisDepois.valorJob,
          }}
          moeda={versao.moeda}
          onDescartar={fecharErrata}
          onDesfazer={errata.desfazer}
          podeDesfazer={errata.podeDesfazer}
          onConfirmar={() => {
            setErroErrata(null);
            // Decisão 226: só linha vermelha salva direto, sem pop-up. No job
            // de pagamentos (decisão 266), também a linha nova e o planejado.
            if (soVermelhas && !prontaAberta) {
              void (pagamentos ? salvarPlanilhaDePagamentos() : salvarSoVermelhas());
              return;
            }
            setConfirmando(true);
          }}
          modo={prepara ? "prepara" : "registra"}
          pronta={
            prontaAberta
              ? {
                  autorNome: prontaAberta.preparadaPorNome,
                  quando: quandoDaPronta(prontaAberta.preparadaEm),
                }
              : null
          }
          pagamentos={pagamentos}
          vermelhas={
            soVermelhas && !prontaAberta
              ? "so"
              : errata.vermelhasForaDaErrata.length > 0
                ? "junto"
                : "nenhuma"
          }
          salvando={salvando && !confirmando}
          erro={confirmando ? null : erroErrata}
        />
      )}

      <ConfirmDialog
        open={descartandoPronta}
        onOpenChange={(aberto) => {
          if (!descartePendente) setDescartandoPronta(aberto);
        }}
        title="Descartar a errata pronta?"
        description={
          <>
            <p>
              {errataPronta && !prepara
                ? `A errata preparada por ${errataPronta.preparadaPorNome} sai do job sem ir ao financeiro.`
                : "A errata pronta para envio sai do job. Nada foi enviado ao financeiro."}
            </p>
            {erroDescarte && (
              <p role="alert" className="mt-2 text-california-red">
                {erroDescarte}
              </p>
            )}
          </>
        }
        confirmLabel="Descartar errata"
        cancelLabel="Voltar"
        variant="destructive"
        pending={descartePendente}
        onConfirm={confirmarDescarteDaPronta}
      />

      <EdicaoFinanceiroConfirmarDialog
        open={confirmando && modoFinanceiro}
        onOpenChange={(aberto) => {
          if (!salvando) setConfirmando(aberto);
        }}
        jobCodigo={job.codigo}
        jobNome={nomeJob}
        resumo={resumoDoFinanceiro}
        mudancas={linhasDoFinanceiro}
        orcado={{
          antes: totaisAntes.subtotalGeral,
          depois: totaisDepois.subtotalGeral,
        }}
        faturamento={{
          antes: totaisAntes.faturamentoPrevisto,
          depois: totaisDepois.faturamentoPrevisto,
        }}
        valorJob={{
          antes: totaisAntes.valorJob,
          depois: totaisDepois.valorJob,
        }}
        moeda={versao.moeda}
        envio={acompanhamDoFinanceiro.envio}
        recebimento={emRevisao ? [] : acompanhamDoFinanceiro.recebimento}
        recebimentoSemPrevisao={emRevisao ? [] : acompanhamDoFinanceiro.semPrevisao}
        parametros={camposDosParametros}
        revisao={emRevisao ? registroDaRevisao.current : null}
        planejadoAcompanha={planejadoEspelha}
        salvando={salvando}
        erro={erroErrata}
        onConfirmar={confirmarEdicaoDoFinanceiro}
        seguir={emRevisao ? undefined : seguirParaFaturamento}
      />

      {/* A alteração entrou e a revisão da abertura não (opção C): raro —
          o registro é conferido antes de gravar —, mas a pessoa precisa
          saber o que ficou para trás. */}
      <ConfirmDialog
        open={avisoDaRevisao !== null}
        onOpenChange={(aberto) => {
          if (!aberto) setAvisoDaRevisao(null);
        }}
        title="A revisão da abertura não foi gravada"
        description={avisoDaRevisao ?? ""}
        confirmLabel="Entendi"
        onConfirm={() => setAvisoDaRevisao(null)}
      />

      {fechandoSaldo !== null && fechaSaldo && (() => {
        const it =
          "linha" in fechandoSaldo ? errata.itens.find((i) => i.id === fechandoSaldo.linha) : undefined;
        if ("linha" in fechandoSaldo && !it) return null;
        const mesId =
          "linha" in fechandoSaldo ? (mesDoGrupoNoRascunho.get(it!.grupo_id) ?? null) : fechandoSaldo.mesId;
        const realizadoId = it ? realizadosMap.get(it.id)?.id : undefined;
        return (
          <FecharSaldoDialog
            conta={contaDoSaldo(mensal ? mesId : null)}
            linha={
              it
                ? {
                    id: it.id,
                    nome: it.item || "Linha nova",
                    total: Number(it.total_orcado ?? 0),
                    emPPs: realizadoId ? somaDasPPsNaoCanceladas(ppsPorItemId.get(realizadoId) ?? []) : 0,
                    saveTravadoPor: marcasDeSave[it.id]?.tipo === "consome"
                      ? "Esta linha consome saldo de save. Desfaça o consumo antes."
                      : gerarTravadoPor(it),
                  }
                : null
            }
            moeda={versao.moeda}
            naoFicaAbaixoDasPPs={comiteDaPP.regras.ppLigado}
            save={saveNaEdicao ? { marcado: it ? marcasDeSave[it.id]?.tipo === "gera" : false } : null}
            onFechar={() => setFechandoSaldo(null)}
            onAplicar={(total, gerarSave) => {
              let chave = it?.id ?? null;
              if (chave) definirTotalDaLinha(chave, total);
              else {
                const grupoId = ultimoGrupoDe(mesId);
                if (!grupoId) return;
                chave = errata.adicionar(grupoId, false);
                errata.editarNome(chave, NOME_DA_LINHA_DE_SALDO);
                errata.editarCampo(chave, "unitario", paraEdicao(total));
              }
              if (saveNaEdicao) {
                if (gerarSave) marcarSave({ [chave]: { tipo: "gera" } });
                else if (marcasDeSave[chave]?.tipo === "gera") desmarcarSave([chave]);
              }
              setFechandoSaldo(null);
            }}
          />
        );
      })()}

      <ErrataConfirmarDialog
        open={confirmando && !modoFinanceiro}
        onOpenChange={(aberto) => {
          if (!salvando) setConfirmando(aberto);
        }}
        jobCodigo={job.codigo}
        jobNome={job.nome}
        depoisDoEnvio={modoRemanejar}
        fechadoPeloFinanceiro={novoFaturamentoCompleto}
        resumo={resumoDaErrata}
        mudancas={errata.mudancas}
        estrutura={errata.estrutura}
        mesesNovos={mesesNovos.map((mes) => {
          const chave = chaveDoMesNovo(mes);
          const doMes = new Set(errata.grupos.filter((g) => g.mes_id === chave).map((g) => g.id));
          return { mes, itens: errata.itens.filter((i) => doMes.has(i.grupo_id)).length };
        })}
        orcado={{
          antes: totaisAntes.subtotalGeral,
          depois: totaisDepois.subtotalGeral,
        }}
        faturamento={{
          antes: totaisAntes.faturamentoPrevisto,
          depois: totaisDepois.faturamentoPrevisto,
        }}
        valorJob={{
          antes: totaisAntes.valorJob,
          depois: totaisDepois.valorJob,
        }}
        moeda={versao.moeda}
        faltaNomear={errata.faltaNomear}
        salvando={salvando}
        erro={erroErrata}
        onConfirmar={confirmarErrata}
        modo={prepara ? "prepara" : "registra"}
        pronta={
          prontaAberta
            ? {
                autorNome: prontaAberta.preparadaPorNome,
                quando: quandoDaPronta(prontaAberta.preparadaEm),
                descricao: prontaAberta.descricao,
              }
            : null
        }
        saves={savesDaEdicao.map(({ chave, item, marca, valor }) => ({ chave, item, tipo: marca.tipo, valor }))}
        vermelhasForaDaErrata={errata.vermelhasForaDaErrata.map((chave) => {
          const grupoId = errata.itens.find((i) => i.id === chave)?.grupo_id;
          return { chave, grupo: errata.grupos.find((g) => g.id === grupoId)?.nome ?? "—" };
        })}
        gruposForaDaErrata={errata.gruposForaDaErrata}
        parametros={camposDosParametros}
      />
    </div>
  );
}

/** "Enviar N saves para aprovação?" — o job aberto antes da aprovação de
 *  save existir manda ao financeiro as linhas que nunca foram (decisão 099,
 *  `momento = 'legado_botao'`). Do protótipo aprovado, com o texto da spec. */
function EnviarSavesDialog({
  open,
  onOpenChange,
  jobId,
  jobCodigo,
  linhas,
  moeda,
  onEnviado,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  jobId: string;
  jobCodigo: string;
  linhas: {
    id: string;
    item: string;
    grupo: string;
    tipo: "gera" | "consome";
    /** Código do job de origem do consumo; vazio na linha que gera. */
    codigo: string;
    valor: number;
  }[];
  moeda: string;
  onEnviado: () => void;
}) {
  const [enviando, setEnviando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (open) setErro(null);
  }, [open]);

  async function enviar() {
    setEnviando(true);
    setErro(null);
    const r = await enviarSavesParaAprovacao(jobId);
    setEnviando(false);
    if (!r.ok) {
      setErro(r.message);
      return;
    }
    onOpenChange(false);
    onEnviado();
  }

  const n = linhas.length;
  return (
    <Dialog
      open={open}
      onOpenChange={(aberto) => {
        if (!enviando) onOpenChange(aberto);
      }}
    >
      <DialogContent className="max-w-[500px]">
        <DialogHeader>
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-california-red/10 text-california-red">
            <Send className="h-[21px] w-[21px]" />
          </div>
          <DialogTitle className="pt-4 text-xl leading-snug">
            Enviar {n} {n === 1 ? "save" : "saves"} para aprovação?
          </DialogTitle>
          <DialogDescription className="pt-1 leading-relaxed">
            O {jobCodigo} foi aberto antes de existir a aprovação de save, e
            estas linhas nunca foram enviadas ao financeiro. Os números do job
            já contam estas linhas como save; o crédito só fica disponível
            depois da aprovação.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2 rounded-xl border border-border px-4 py-3.5">
          {linhas.map((l) => (
            <div key={l.id} className="flex items-baseline justify-between gap-3">
              <span className="inline-flex items-center gap-2 text-[13px] text-muted-foreground">
                {l.tipo === "gera" ? (
                  <span className={SAVE.botaoGera}>
                    <ArrowUpRight className="h-[11px] w-[11px]" />
                  </span>
                ) : (
                  <span className={SAVE.botaoCodigo}>
                    <ArrowDownLeft
                      className={cn("h-[9px] w-[9px] flex-none", SAVE.icone)}
                    />
                    {l.codigo}
                  </span>
                )}
                {l.grupo} · {l.item}
              </span>
              <span className="font-mono text-[13px] font-semibold">
                {formatCurrency(l.valor, moeda)}
              </span>
            </div>
          ))}
        </div>
        {erro && (
          <p className="rounded-lg border border-california-red/30 bg-california-red/5 px-3 py-2 text-xs text-california-red">
            {erro}
          </p>
        )}
        <div className="flex items-center justify-end gap-2.5">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={enviando}
          >
            Cancelar
          </Button>
          <Button type="button" onClick={() => void enviar()} disabled={enviando}>
            <Check className="h-4 w-4" />
            {enviando ? "Enviando…" : "Sim, enviar"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
