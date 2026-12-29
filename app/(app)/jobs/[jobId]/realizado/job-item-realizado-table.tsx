"use client";

import { nomeDoArquivoDaPP, quemVaiNoNomeDoArquivo } from "@/lib/nome-do-arquivo-da-pp";
import type { ComiteDaPP, PedidoEmDecisao } from "@/lib/data/comite";
import { BarraDeDecisaoDoComite } from "@/app/(app)/comite/_componentes/barra-de-decisao";
import { linhasDoMotivoDaPP } from "@/app/(app)/comite/_componentes/motivo-do-caso";
import { ConsultaDaPP } from "@/app/(app)/comite/_componentes/consulta-da-pp";
import * as React from "react";
import { usePathname } from "next/navigation";
import { usePagoDasPPs } from "@/components/financeiro/pago-da-pp";
import { textoDoAjusteDaPP, type PagoDaPP } from "@/lib/financeiro/diferenca-na-baixa";
import { situacaoMidiaDaPP, type MidiaSystemDoJob } from "@/lib/calculos/midia-system";
import { ChevronDown, ChevronRight, Lock, Plus, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import { cn, formatCurrency } from "@/lib/utils";
import { isoParaBr } from "@/lib/calculos/janelas-pagamento";
import { acimaDoOrcado } from "@/lib/calculos/limites-orcamento";
import { calcularRentabilidade } from "@/lib/calculos/versao-totais";
import type {
  ChaveBvNoDialog,
  ItemPlanilhaJob,
  JobItemRealizado,
  PedidoCompra,
  PedidoCompraNaLista,
  PPAEmitir,
  Fornecedor,
  Empresa,
  ItemBv,
} from "@/lib/types";
import type { TomadorDaNf } from "./anexos-da-pp";
import {
  textoAguardaAbertura,
} from "./pp-a-emitir-ui";
import {
  meioPeloAnexo,
  nomeContraparteBRPP,
  nomeDoCartaoCorporativo,
  ppChegouAoFinanceiro,
  ppStatusLabel,
  situacaoDaVerba,
} from "@/lib/types";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { erroDoNomeDoItem } from "@/lib/calculos/organizacao-errata";
import { CalhaLinha } from "./calha-linha";
import {
  NomeDoGrupoNaErrata,
  NovoGrupoNaErrata,
} from "@/app/(app)/jobs/[jobId]/realizado/grupo-da-errata";
import {
  AlcaDaLinha,
  LinhaDeInsercao,
  REALCE_ALVO_DO_ARRASTO,
  useArrastoDeLinhas,
} from "@/app/(app)/_planilha/arrastar-linha";
import { destinoPorTecla } from "@/lib/calculos/ordem-itens";
import { GerarPPDrawer, type SugestaoDaPP } from "./gerar-pp-drawer";
import { useCustosDoSocio } from "./custo-do-socio";
import { LINHA_RISCADA } from "./visoes-da-errata";
import {
  MSG_AR_JOB_FATURADO,
  competenciaLonga,
  jobFechado,
  type PagamentosAtrasadosNaPlanilha,
} from "@/lib/pagamentos-atrasados";
import { formatDiaBr } from "@/lib/formatar-data-hora";
import { RelogioDaLinhaAtrasada, SeloDaPPAtrasada } from "@/app/(app)/_pagamentos-atrasados/componentes";
import type { CustoDoSocio } from "@/lib/types";
import { PainelPPsItem } from "./painel-pps-item";
import { PrestarContasDrawer } from "../pps/prestar-contas-drawer";
import { VerPPDrawer } from "../pps/ver-pp-drawer";
import {
  somaDasPPsNaoCanceladas,
  contarPendentes,
} from "@/lib/calculos/pps-item";
import {
  lancamentosDaLinha,
  motivoDoTipoSoComPP,
  motivoDoTipoTravado,
  travaDoTipo,
  type TravaDoTipo,
} from "@/lib/calculos/alteracao-financeiro";
import { BvDialog } from "@/app/(app)/_bv/bv-dialog";
import { acaoBv } from "@/app/(app)/_bv/bv-action-button";
import { AcoesDaLinha } from "./acoes-da-linha";
import { LARGURA_CALHA } from "@/app/(app)/_planilha/calha-acoes";
import { ERRATA, HISTORICO, LINHA_NOVO_GRUPO, SAVE } from "@/app/(app)/_planilha/blocos";
import { BotaoRecolherTodos } from "@/app/(app)/_planilha/recolher-grupos";
import { usePlanilhaColada } from "@/app/(app)/_planilha/lugar-da-barra";
import { TIPOS_CALHA_PP, TIPOS_CUSTO, TIPOS_DA_MIDIA_TRADICIONAL } from "@/lib/calculos/versao-totais";
import {
  parseNumero,
  type CampoErrata,
  type RascunhoErrata,
} from "./errata-rascunho";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { direcaoNoCampo, type Direcao } from "@/app/(app)/_planilha/navegacao";
import {
  Miolo,
  useSelecaoPlanilha,
  type CelulaSelecionada,
  type ColunaDaGrade,
  type Selecao,
  type TipoEditor,
} from "@/app/(app)/_planilha/selecao";
import {
  Calha,
  LinhaDaCalha,
  usePosicoesDaCalha,
} from "@/app/(app)/_planilha/calha";
import { RentabilidadeNoVao } from "@/app/(app)/_planilha/rentabilidade-inline";
import { SubLinhaBv } from "@/app/(app)/_planilha/chave-bruto-liquido";
import {
  NUMEROS_PLANILHA,
  ORCADO,
  PLANEJADO,
  REALIZADO,
  FAIXA_ROTULO,
  FAIXA_GRUPO,
  LINHA_GRUPO_NOME,
  LINHA_TOTAL_ROTULO,
  RENTAB_VALOR,
  type Bloco,
} from "@/app/(app)/_planilha/blocos";
import {
  ColunasJob,
  colunasDoRotuloJob,
  larguraMinimaJob,
  totalDeColunasJob,
  type ColunasJobVisiveis,
} from "@/app/(app)/_planilha/grade-job";
import {
  CabecalhoSaveColuna,
  CabecalhoSaveFaixa,
  CelulaSave,
  SAVE_VAZIO,
  classesDaLinhaComSave,
  linhaTocaSave,
  type EstadoSaveDaLinha,
} from "@/app/(app)/_planilha/save-coluna";
import { CaixaDoGrupoDoSave } from "@/app/(app)/_planilha/save-em-lote";
import { AlcaDaColunaSave } from "@/app/(app)/_planilha/exibir-colunas";
import {
  formatarTaxa,
  naMoedaEstrangeira,
  type MoedaEstrangeira,
} from "@/app/(app)/_planilha/moeda-estrangeira";
import { aceitaBV, tipoGeraDesembolso } from "@/lib/calculos/versao-totais";
import {
  BLOCO_ZERO,
  blocosDoItem,
  realizadoVemDasPPs,
  rotuloColunaTotal,
  somarBlocosDosItens,
  valorNaVisao,
  type ValoresDoBloco,
  type VisaoBv,
} from "@/lib/calculos/bv-planilha";

/** Um agrupamento da planilha do job, com os itens já separados. */
export interface GrupoDoJob {
  id: string;
  nome: string;
  itens: ItemPlanilhaJob[];
}

interface Props {
  jobId: string;
  /** TODOS os agrupamentos da planilha, na ordem.
   *
   *  Até 24/08/2026 esta tabela desenhava UM grupo e a tela empilhava um
   *  card por grupo. O handoff "Planilha Interna - Grupos Unificados"
   *  juntou tudo numa tabela só — um cabeçalho de colunas, uma calha de
   *  números — e o grupo virou uma linha que carrega o próprio subtotal e
   *  a própria rentabilidade. */
  grupos: GrupoDoJob[];
  realizadosMap: Map<string, JobItemRealizado>;
  /** id da categoria -> nome. Itens sem categoria caem no travessão. */
  categoriasMap: Map<string, string>;
  moeda: string;
  /** A coluna na moeda estrangeira do job internacional (decisão 072):
   *  o total orçado ÷ a taxa de compra, no ORÇADO, entre D/M e Total —
   *  como na planilha da versão. `null` no nacional e no internacional
   *  sem câmbio. Obrigatória de propósito: quem renderiza a tabela diz
   *  explicitamente que não tem moeda. */
  moedaEstrangeira: MoedaEstrangeira | null;
  /** Alíquota do job — vira o BV líquido, que é o que a vista Líquido
   *  desconta. */
  percentualImposto: number;
  /** Bruto (padrão) ou Líquido (− BV). Decidida uma vez por página, em
   *  `JobRealizadoSection`: dois grupos em modos diferentes deixariam o
   *  card de Totais sem bater com nenhum deles. */
  visao: VisaoBv;
  /** Grupo recolhido esconde as LINHAS e a calha de ações. A linha do
   *  grupo — subtotal e rentabilidade — continua visível: é o dado que
   *  justifica recolher, mesma regra da planilha do orçamento. */
  estaAberto: (grupoId: string) => boolean;
  onAlternarGrupo: (grupoId: string) => void;
  /** "Recolher grupos" na célula vazia do cabeçalho, acima de "Grupo ·
   *  Item" — o job mensal, em que cada mês tem a sua tabela (decisão 219,
   *  revista em 30/10/2026). Ausente ⇒ a célula fica vazia. */
  recolherNoCabecalho?: { algumAberto: boolean; onAlternarTodos: () => void };
  /** Trilha lateral de BV e Pedido de Produção — só com o job aberto.
   *  Antes da abertura a planilha é visível e o realizado é editável,
   *  mas nada que vire documento pode ser criado. */
  podeAcoes: boolean;
  /** GERAR, editar e cancelar PP — a metade da PP que desde 08/09/2026
   *  vale também na pré-abertura (decisão 056). Errata e BV continuam em
   *  `podeAcoes`; o ENVIO ao financeiro é a outra metade, e ela aparece
   *  como `envioBloqueadoPor` no painel do item. */
  podeGerarPP?: boolean;
  /** O papel envia PP ao financeiro (`jobs.enviar_pp`, decisão 136). Sem
   *  ele o painel do item fecha o envio com o motivo, e o "Ver PP" só
   *  cancela a PP ainda não enviada. */
  papelEnviaPP: boolean;
  /** Comitê de Aprovações (decisão 223): as regras, quem aprova direto e o
   *  que ele já aprovou, por PP a emitir. Repassado ao formulário da PP. */
  comiteDaPP: ComiteDaPP;
  /** A planilha aberta pela caixa do Comitê, por quem decide: a barra de
   *  decisão embaixo e a PP do pedido em consulta. Nulo fora dela. */
  emDecisaoPP: (PedidoEmDecisao & { embutido: boolean }) | null;
  /** Decisão 353: no mensal cada mês é uma tabela, e o item da PP em
   *  decisão pode estar em outro mês. A barra do Comitê procura nesta lista
   *  (o job inteiro); sem ela, só nos grupos desta tabela. */
  itensDoComite?: ItemPlanilhaJob[];
  /** Corrige a NF da PP em avaliação sem aprovar (`jobs.corrigir_nf_pp`,
   *  revisão da decisão 152): o botão no painel do item. */
  papelCorrigeNf: boolean;
  /** O "+" e o lápis do campo Fornecedor da PP (decisão 177). */
  podeCadastrarFornecedor?: boolean;
  podeEditarFornecedor?: boolean;
  /** Confirmar o BV — `jobs.confirmar_bv`, administrador e GP (decisão
   *  080). Só vale junto de `podeAcoes`; telas de leitura mandam `false`. */
  podeConfirmarBv: boolean;
  /** Job ainda não aberto pelo financeiro (`aguardando_abertura` ou
   *  `rejeitado_financeiro`). Distingue-se do job ENCERRADO, que também
   *  tem `podeAcoes` falso mas conserva os BVs lançados para consulta. */
  preAbertura: boolean;
  /** "Exibir › PPs abertas em todas as linhas" (decisão 208): cada linha
   *  com PP já abre com as sublinhas das PPs. A seta ao lado do nome abre
   *  ou fecha um item só. */
  ppsNasLinhas?: boolean;
  // PP rail — várias PPs por item desde 17/08/2026 (PPs parciais).
  ppsPorItemId: Map<string, PedidoCompraNaLista[]>;
  /** Decisão 153: as PPs a emitir de cada item, fora do realizado. */
  aEmitirPorItemId: Map<string, PPAEmitir[]>;
  /** O status do job: aguardando abertura e devolvido só aceitam PP a emitir. */
  statusDoJob: string;
  /** Decisão 152: os CNPJs tomadores da NF e o de cada empresa emissora. */
  tomadoresDaNf: TomadorDaNf[];
  tomadorPorEmpresa: Record<string, string>;
  /** Decisão 189: as verbas de que o usuário presta contas, pelo cartão da
   *  verba no painel do item. Telas de leitura não mandam. */
  ppsQuePossoPrestarContas?: string[];
  /** Decisão 216: o job Mídia System (`null` = não é). Na auditoria a PP
   *  vai sem NF; depois da liberação, a que foi sem nota presta contas. */
  midiaSystem: MidiaSystemDoJob | null;
  /** Decisão 156: o CNPJ que a PP nova já traz escolhido. */
  cnpjPadraoDaPP: string | null;
  fornecedores: Array<Pick<Fornecedor, "id" | "nome" | "razao_social" | "status" | "cpf_cnpj">>;
  empresas: Array<Pick<Empresa, "id" | "razao_social" | "nome_fantasia" | "ativo" | "principal">>;
  /** Membros ativos do tenant — o nome de quem concluiu as PPs do item e
   *  do responsável da verba de produção anterior à decisão 171. */
  responsaveis: Array<{ id: string; nome: string }>;
  jobEmpresaId: string;
  jobResponsavelId: string;
  /** BV por id do item da versão. Só existe em item tipo A, AR ou D. */
  bvsPorItem: Record<string, ItemBv[]>;
  /** "v5" — aparece no subtítulo do formulário de BV. */
  versaoLabel: string;
  /** BASE do rótulo do pé da tabela. A vista Líquido acrescenta o sufixo
   *  sozinha. Default: "Total da planilha". */
  rotuloTotal?: string;
  /** Liga a coluna SAVE. Mesma coluna da planilha do orçamento — no job
   *  ela é só leitura até a Errata, que é quem pode mexer no orçado
   *  depois da abertura (decisão 028, nota de 26/08/2026). */
  saveVisivel?: boolean;
  /** Liga e desliga a coluna Save pela alça na borda esquerda da
   *  planilha. Ausente ⇒ a alça não aparece. */
  onAlternarSave?: () => void;
  savePorItem?: Record<string, EstadoSaveDaLinha>;
  onAbrirSave?: (item: ItemPlanilhaJob) => void;
  /** Telas de LEITURA do save (decisão 099 §18 — pré-abertura, job
   *  encerrado, financeiro, conferência): o pop-up só abre nas linhas que
   *  têm save, consumo ou pedido; a linha sem save não tem o que mostrar.
   *  `false` onde o save se edita: abre em todas. */
  abrirSaveSoComSave: boolean;
  /** Save em lote (decisão 325): a planilha desta tabela na seleção de
   *  linhas. Ausente ⇒ a coluna Save nunca vira caixa de marcar. */
  escopoDoLote?: string;
  /** Por que o save não abre agora (o "Editar planilha" aberto, ou o papel
   *  sem permissão). A linha sem save mostra o "+" cinza com o motivo. */
  motivoDoSaveTravado?: string | null;
  /** Ids das linhas (`jobs_itens_orcado.id`) em destaque — a linha do
   *  pedido de save que o financeiro está aprovando, quando a planilha do
   *  job no financeiro abre a partir da aprovação (decisão 099,
   *  22/09/2026). Obrigatória de propósito: quem não destaca manda `[]`. */
  destacarItens: string[];
  /** A cor do destaque das `destacarItens`: o âmbar da aprovação de save
   *  ou, na versão antiga do histórico (decisão 186), o vermelho da errata.
   *  Default: o do save. */
  destaque?: "save" | "historico";
  /** As linhas que uma errata ainda não revisada mudou (decisão 185), com
   *  a borda vermelha da revisão da abertura (revisão da 185, 19/10/2026).
   *  Só a planilha do job no financeiro manda; as outras telas mandam `[]`.
   *  A linha que também está em `destacarItens` fica com aquele destaque. */
  linhasDaRevisao: string[];
  /** Histórico (decisão 186): o selo da linha que mudou na versão antiga,
   *  ao lado do nome do item. Ausente fora do histórico. */
  seloDaLinha?: (itemId: string) => React.ReactNode;
  /** A planilha inteira, quando `grupos` é um recorte (as visões da errata,
   *  decisão 363): é dela que saem os subtotais e o total. */
  gruposDaConta?: GrupoDoJob[];
  /** A linha cancelada em "Só o que mudou": os valores de antes, riscados. */
  linhaRiscada?: (itemId: string) => boolean;
  /** Na "Planilha final" o selo "renomeado" não aparece. */
  semSeloDeNome?: boolean;
  /** Decisão 359: o save como a coluna o mostra, com o que foi definido na
   *  edição aberta. As travas (valor, cancelar, PP) seguem pelo `savePorItem`,
   *  que é o gravado. Ausente = o gravado. */
  savePorItemNaTela?: Record<string, EstadoSaveDaLinha>;
  /** Decisão 359: "Fechar saldo". `travadoPor` diz por que a linha não entra;
   *  `onLinhaNova` é o botão do último agrupamento. Ausente = a planilha não
   *  fecha saldo (Interno, pagamentos, mídia, financeiro). */
  fecharSaldo?: {
    grupoDoBotao: string | null;
    onLinhaNova: () => void;
    onLinha: (item: ItemPlanilhaJob) => void;
  };
  /** O rascunho do modo errata. Ausente = planilha só de leitura, que é
   *  como as outras telas que reusam esta tabela a consomem. */
  errata?: RascunhoErrata;
  /** Criar item normal e apagar linha ficam atrás de acesso; criar LINHA
   *  VERMELHA, não. Hoje todo mundo passa — a separação existe para o dia
   *  em que os papéis entrarem, e para o gate nascer num lugar só. */
  podeEditarLinhas?: boolean;
  /** Decisão 259: o "Editar planilha" do job fechado e liberado — só entra
   *  linha vermelha nova; as linhas que já existem não abrem. */
  soLinhaVermelha?: boolean;
  /** Decisão 259: os pagamentos atrasados do job (a liberação, as marcas
   *  das linhas vermelhas criadas nela, a trava do AR no job faturado). */
  pagamentosAtrasados?: PagamentosAtrasadosNaPlanilha | null;
  /** Quem está editando o orçado (decisão 115). `financeiro` é o "Editar
   *  orçado" da tela do job no financeiro: abrem os valores do orçado (P1)
   *  e, desde 08/10/2026, o tipo de custo da linha sem nada lançado (sem
   *  PP, PP a emitir ou BV); não há linha nova nem vermelha. Os valores da
   *  linha com PP já no financeiro também abrem (P2), ao contrário da
   *  errata. */
  modoDaEdicao?: "errata" | "financeiro";
  /** O mês desta tabela no modelo mensal — é nele que o grupo criado na
   *  errata nasce. `null` fora do mensal. */
  mesDoTrecho?: string | null;
  /** Menu "Exibir" (decisão 045). Default: a planilha de sempre — os
   *  três blocos, sem colunas de rentabilidade. Escondido, o ORÇADO sai
   *  da grade inteira; ligada, cada rentabilidade entra como as duas
   *  últimas colunas do bloco que a gera (Rentab. R$ · Rentab. %), e o
   *  "rentab." que morava no vão da linha de grupo e do total sai —
   *  a informação passa a ter um lugar só. */
  orcadoVisivel?: boolean;
  rentabPlanejadaVisivel?: boolean;
  rentabRealizadaVisivel?: boolean;
  /** Decisão 167, entrega 3: no job de Mídia Off a planilha é a da mídia.
   *  A tabela não se desenha — no lugar dela vai o que `corpoDaMidia`
   *  devolver —, mas segue dona do painel de PPs, do formulário, da ficha,
   *  da prestação e do Comitê: a planilha da mídia recebe a calha de cada
   *  linha (`calhaDaLinha`, pelo id da cópia) e a PP do repasse é a mesma
   *  PP do nacional. */
  corpoDaMidia?: ((calhaDaLinha: (itemId: string) => React.ReactNode) => React.ReactNode) | null;
  /** O nome da linha de mídia no painel e no formulário: a linha não tem
   *  "item" — é praça, veículo e meio. */
  nomeDaLinhaMidia?: ((itemId: string) => string) | null;
  /** O que a PP NOVA do repasse já traz preenchido (`null`: nada). */
  sugestaoDaPP?: ((itemId: string) => SugestaoDaPP | null) | null;
}

/** Quem decide o conteúdo da calha é a coluna Tipo:
 *
 *   - `A` e `D` — o cliente paga o fornecedor direto. Só BV.
 *   - `B`, `C`, `F`, `FI` — o custo sai do caixa da California. Só PP.
 *   - `AR` (A · Repasse) — as duas coisas na mesma linha: o principal
 *     passa pela California e vira PP, e ainda há comissão a negociar com
 *     o fornecedor, que é o BV. Desde 13/08/2026 é o único tipo assim, e
 *     é ele que a pílula dividida atende.
 *
 *  A pílula dividida cabe na MESMA calha de sempre (116px), então a
 *  reserva da página não muda e a tabela não perde um pixel. */

/** ⚠️ Nenhuma célula desta planilha é editável desde 21/08/2026 — fora
 *  do modo errata, que abre o Orçado (decisão 030) e, desde 07/09/2026,
 *  o Planejado da linha cujo orçado mudou (decisão 054).
 *
 *  O Orçado e o Planejado sempre vieram da versão aprovada e da errata. O
 *  REALIZADO era o único bloco digitável — e deixou de ser: ele nasce
 *  zerado e é montado pelas PPs emitidas no item (trigger
 *  `trg_pp_recalcula_realizado`). Em `A` e `D`, que não geram PP, o
 *  realizado é o próprio orçado.
 *
 *  Por isso saíram daqui a navegação por Tab, os overrides otimistas e a
 *  chamada a `upsertItemRealizado`: não há mais o que gravar a partir
 *  desta tabela. Mexer no realizado agora é emitir ou cancelar PP. */
const ALTURA_LINHA = "h-[34px]";
/** A sublinha da PP (decisão 208) é mais baixa que a do item. */
const ALTURA_SUBLINHA_PP = "h-[28px]";

/** Linha com PP entra na errata (decisão 238, 05/11/2026: saiu a trava da
 *  040 §1, e o orçado não fica abaixo das PPs com a regra do Comitê
 *  ligada — `barrarErrataEmLinhaComPP`, no servidor), mas não pode
 *  ser cancelada enquanto tiver PP que não foi cancelada:
 *  `barrarCancelamento`, no servidor, recusa. Com todas as PPs canceladas a
 *  linha se cancela (Tiago, 29/10/2026) — e `ppsPorItemId` já deixa a
 *  cancelada de fora. Até 28/10/2026 a calha oferecia o "Cancelar" e o erro
 *  só vinha na confirmação. */
const MOTIVO_CANCELAR_COM_PP =
  "Linha com Pedido de Produção não pode ser cancelada. Cancele as PPs dela antes.";

/** Linha cancelada por errata (decisão 151): fica na planilha com o
 *  orçado e, desde 15/10/2026, o planejado zerados, e não entra mais em
 *  errata. É o `title` do cadeado, do selo e da calha. */
const MOTIVO_CANCELADA =
  "Linha cancelada por errata: o orçado e o planejado ficam zerados. Não recebe PP nem BV.";

const MOTIVO_SAVE_DA_CANCELADA = "Linha cancelada não gera nem consome save.";

/** Por que a linha com save não entra na errata (decisão 099 §15): save
 *  gerado, consumo, pedido aguardando ou recusa ainda não retirada. O mesmo
 *  cadeado do PP, com o motivo no `title`. Mudar o save é pelo pop-up da
 *  coluna, que é a errata de save. */
function motivoDaTravaDeSave(
  item: ItemPlanilhaJob,
  estado: EstadoSaveDaLinha | undefined,
  /** A mesma trava vale na edição do orçado pelo financeiro (decisão 115);
   *  só o nome de onde a linha não entra muda. */
  modo: "errata" | "financeiro" = "errata",
): string | null {
  const naoEntra =
    modo === "financeiro" ? "não entra na edição do orçado" : "não entra em errata";
  if (estado?.pedidos?.aguardando) {
    return `Linha com pedido de save aguardando o financeiro ${naoEntra}. Para mudar esta linha, cancele o pedido antes, pelo pop-up da coluna Save.`;
  }
  if (estado?.pedidos?.recusado) {
    return `Linha com save recusado pelo financeiro ${naoEntra}. Para mudar esta linha, retire a recusa antes, pelo pop-up da coluna Save.`;
  }
  if (item.em_save === true || estado?.emSave) {
    return `Linha com save ${naoEntra}. Para mudar esta linha, retire o save antes, pelo pop-up da coluna Save.`;
  }
  if (Number(item.save_consumido ?? 0) > 0 || (estado?.origens.length ?? 0) > 0) {
    return `Linha paga com saldo de save de outro job ${naoEntra}. Para mudar esta linha, desfaça o consumo antes, pelo pop-up da coluna Save.`;
  }
  return null;
}

/** O mesmo recorte, no "Remover" da calha da errata — com o texto curto
 *  que o botão já usava. */
export function motivoDeNaoRemover(
  item: ItemPlanilhaJob,
  estado: EstadoSaveDaLinha | undefined,
): string | null {
  if (estado?.pedidos?.aguardando) {
    return "Linha com pedido de save aguardando o financeiro: cancele o pedido antes de remover.";
  }
  if (estado?.pedidos?.recusado) {
    return "Linha com save recusado pelo financeiro: retire a recusa antes de remover.";
  }
  if (item.em_save === true || estado?.emSave) {
    return "Linha marcada como save: tire a marca antes de remover.";
  }
  if (Number(item.save_consumido ?? 0) > 0 || (estado?.origens.length ?? 0) > 0) {
    return "Linha paga com saldo de save de outro job: desfaça o consumo antes de remover.";
  }
  return null;
}

/** Por que a linha que GERA save não recebe PP nem BV (decisão 028 §9 e
 *  099 §9): o serviço não acontece neste job — e a recusa trava a linha até
 *  ser retirada. A calha não oferece os dois nessas linhas; o motivo fica
 *  aqui para quem precisar dizê-lo. A linha que CONSOME segue aceitando PP
 *  e BV. */
function motivoSemPPeBV(
  item: ItemPlanilhaJob,
  estado: EstadoSaveDaLinha | undefined,
): string | null {
  if (estado?.pedidos?.recusado?.tipo === "gera") {
    return "O financeiro recusou o save desta linha. Ela fica travada para PP e BV até a recusa ser retirada, pelo pop-up da coluna Save.";
  }
  if (!(item.em_save === true || estado?.emSave)) return null;
  if (estado?.pedidos?.aguardando?.tipo === "gera") {
    return "Linha com save aguardando o financeiro não recebe PP nem BV: o serviço não acontece neste job. Para usar a linha, cancele o pedido pelo pop-up da coluna Save.";
  }
  return "Linha em save não recebe PP nem BV: o serviço não acontece neste job. Para usar a linha, retire o save pelo pop-up da coluna Save.";
}

const GRADE_NEUTRA = "border-r border-r-[#f1f1f1]";

/** Razão social quando existe — é o nome que o PDF da PP usa. */
function nomeDoFornecedor(
  fornecedores: Array<Pick<Fornecedor, "id" | "nome" | "razao_social">>,
  id: string,
): string {
  const f = fornecedores.find((x) => x.id === id);
  return f?.razao_social ?? f?.nome ?? "Fornecedor";
}

function formatarPercentual(p: number): string {
  return `${p.toFixed(1).replace(".", ",")}%`;
}

type NavDaCelula = ReturnType<Selecao["celulaProps"]>;

/** Mesma forma do campo da planilha do orçamento — o teclado é um só. */
const CAMPO_LISTA =
  "h-[26px] w-full rounded-md border border-california-red/40 bg-white px-2 text-xs outline-none focus:border-california-red";

/** As colunas que a seleção percorre, na ordem da tela. */
const COLUNAS_NEUTRAS: ColunaDaGrade[] = [
  { chave: "item", rotulo: "Item" },
  { chave: "tipo_custo", rotulo: "Tipo" },
  { chave: "categoria_id", rotulo: "Categoria" },
];
const COLUNAS_ORCADO: ColunaDaGrade[] = [
  { chave: "valor_unitario_orcado", rotulo: "R$ Unit.", bloco: "Orçado" },
  { chave: "quantidade_orcada", rotulo: "QT", bloco: "Orçado" },
  { chave: "dias_meses_orcado", rotulo: "D/M", bloco: "Orçado" },
  { chave: "total_orcado", rotulo: "Total", bloco: "Orçado" },
];
/** A coluna da moeda estrangeira: selecionável pelas setas, nunca
 *  editável — `editorDe` devolve `null` para chave que não conhece. */
const COLUNA_MOEDA = "total_orcado_moeda";

/** O ORÇADO com a coluna da moeda colada antes do Total. */
function colunasOrcadoCom(moeda: MoedaEstrangeira | null): ColunaDaGrade[] {
  if (!moeda) return COLUNAS_ORCADO;
  const i = COLUNAS_ORCADO.findIndex((c) => c.chave === "total_orcado");
  return [
    ...COLUNAS_ORCADO.slice(0, i),
    { chave: COLUNA_MOEDA, rotulo: moeda.codigo, bloco: "Orçado" },
    ...COLUNAS_ORCADO.slice(i),
  ];
}
const COLUNAS_PLANEJADO: ColunaDaGrade[] = [
  { chave: "valor_unitario_planejado", rotulo: "R$ Unit.", bloco: "Planejado" },
  { chave: "quantidade_planejada", rotulo: "QT", bloco: "Planejado" },
  { chave: "dias_meses_planejado", rotulo: "D/M", bloco: "Planejado" },
  { chave: "total_planejado", rotulo: "Total", bloco: "Planejado" },
];
const COLUNAS_RENTAB_PLAN: ColunaDaGrade[] = [
  { chave: "rentab_plan_valor", rotulo: "Rentab. R$", bloco: "Planejado" },
  { chave: "rentab_plan_pct", rotulo: "Rentab. %", bloco: "Planejado" },
];
const COLUNAS_REALIZADO: ColunaDaGrade[] = [
  { chave: "valor_unitario_realizado", rotulo: "R$ Unit.", bloco: "Realizado" },
  { chave: "quantidade_realizada", rotulo: "QT", bloco: "Realizado" },
  { chave: "dias_meses_realizado", rotulo: "D/M", bloco: "Realizado" },
  { chave: "total_realizado", rotulo: "Total", bloco: "Realizado" },
];
const COLUNAS_RENTAB_REAL: ColunaDaGrade[] = [
  { chave: "rentab_real_valor", rotulo: "Rentab. R$", bloco: "Realizado" },
  { chave: "rentab_real_pct", rotulo: "Rentab. %", bloco: "Realizado" },
];

/** Uma célula do job com moldura de seleção: `<td>` + miolo. */
function CelulaJob({
  nav,
  moldura,
  className,
  title,
  alca,
  children,
}: {
  nav: NavDaCelula;
  moldura: string;
  className?: string;
  title?: string;
  /** A alça de arrastar do item, no recuo de 30px (decisão 104) — só na
   *  errata, que é onde a planilha do job se reorganiza. */
  alca?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { className: navClasse, ...handlers } = nav;
  return (
    <td
      className={cn("px-3 text-xs align-middle", alca && "relative", className, navClasse)}
      title={title}
      // A linha de inserção do arrasto começa aqui, no recuo do item.
      data-arrasto-inicio={alca ? "" : undefined}
      {...handlers}
    >
      {alca}
      <Miolo moldura={moldura}>{children}</Miolo>
    </td>
  );
}

/** Foco no campo recém-aberto: por Enter, o conteúdo inteiro selecionado;
 *  por um caractere digitado, o cursor no fim dele. */
function focarCampo(el: HTMLInputElement, semente?: string) {
  if (semente === undefined) {
    el.select();
    return;
  }
  const fim = el.value.length;
  el.setSelectionRange(fim, fim);
}

/** O campo aberto numa célula da errata (descrição da linha nova, ou
 *  R$ Unit. / QT / D/M do Orçado). Tab, Enter e setas confirmam e andam;
 *  Esc cancela; sair pelo clique confirma. */
function CampoDaErrata({
  valor,
  semente,
  numerico,
  onConfirmar,
  onCancelar,
  className,
  ariaLabel,
}: {
  valor: string;
  semente?: string;
  numerico?: boolean;
  onConfirmar: (raw: string, destino?: Direcao) => void;
  onCancelar: () => void;
  className: string;
  ariaLabel: string;
}) {
  const finalizado = React.useRef(false);
  return (
    <input
      autoFocus
      defaultValue={semente ?? valor}
      inputMode={numerico ? "decimal" : undefined}
      onFocus={(e) => focarCampo(e.currentTarget, semente)}
      onKeyDown={(e) => {
        const destino = direcaoNoCampo(e, e.currentTarget);
        if (destino) {
          e.preventDefault();
          finalizado.current = true;
          onConfirmar(e.currentTarget.value, destino);
          return;
        }
        if (e.key === "Escape") {
          e.preventDefault();
          finalizado.current = true;
          onCancelar();
        }
      }}
      onBlur={(e) => {
        if (!finalizado.current) onConfirmar(e.currentTarget.value);
      }}
      aria-label={ariaLabel}
      className={className}
    />
  );
}

/**
 * Célula do bloco ORÇADO — a que a errata abre — e, desde 07/09/2026, do
 * bloco PLANEJADO (campos `plan*`, decisão 054).
 *
 * Fora da errata é leitura. Na errata, mostra o que está no rascunho e
 * abre pelo mesmo caminho da planilha do orçamento (Enter, digitar,
 * duplo clique — decisão 046); o input guarda TEXTO, não número: com
 * número, digitar "1," volta a "1" e o cursor pula. A conversão acontece
 * uma vez só, em `useRascunhoErrata`, e é de lá que sai o total da linha.
 *
 * No Planejado a célula só abre quando `errata.planejadoLiberado` diz que
 * sim: na errata, desde 15/10/2026 (volta atrás da decisão 151), na linha
 * nova e na existente; no "Editar orçado" do financeiro, só na fila da
 * abertura. Travada, a célula mostra o motivo no `title` e continua de
 * leitura, com a forma de sempre (zero vira travessão, como em
 * `CelulaLeitura`).
 */
function CelulaOrcadoErrata({
  item,
  campo,
  editando,
  errata,
  moeda,
  className,
  motivoDaTrava,
  aberta,
  semente,
  nav,
  moldura,
  onConfirmar,
  onCancelar,
}: {
  item: ItemPlanilhaJob;
  campo: CampoErrata;
  editando: boolean;
  errata?: RascunhoErrata;
  moeda: string;
  className: string;
  /** Linha com PP já no financeiro (decisão 040) ou com save (decisão 099
   *  §15) não entra em errata: a célula fica de leitura mesmo com o modo
   *  ligado, e o motivo vai no `title`. `null` = célula livre. */
  motivoDaTrava: string | null;
  aberta: boolean;
  semente?: string;
  nav: NavDaCelula;
  moldura: string;
  onConfirmar: (raw: string, destino?: Direcao) => void;
  onCancelar: () => void;
}) {
  const doPlanejado = campo.startsWith("plan");
  const unitario = campo === "unitario" || campo === "planUnitario";
  const travada = motivoDaTrava !== null;

  // A linha vermelha nasce sem orçado nem planejado e nunca ganha um:
  // mostrar travessão é mais honesto do que mostrar zeros que ninguém
  // pode mexer.
  if (item.linha_vermelha) {
    return (
      <CelulaJob
        nav={nav}
        moldura={moldura}
        className={cn("text-right font-mono", ERRATA.celulaVermelhaApagada)}
      >
        —
      </CelulaJob>
    );
  }

  // `item` já é a linha do RASCUNHO (a seção monta os grupos a partir de
  // `errata.itens`): no Planejado este é o número que vale, digitado ou
  // não. No Orçado o texto do rascunho é lido abaixo, como sempre foi.
  const valorSalvo =
    campo === "unitario"
      ? Number(item.valor_unitario_orcado ?? 0)
      : campo === "quantidade"
        ? Number(item.quantidade_orcada ?? 0)
        : campo === "diasMeses"
          ? Number(item.dias_meses_orcado ?? 0)
          : campo === "planUnitario"
            ? Number(item.valor_unitario_planejado ?? 0)
            : campo === "planQuantidade"
              ? Number(item.quantidade_planejada ?? 0)
              : Number(item.dias_meses_planejado ?? 0);
  const liberado = doPlanejado ? !!errata && errata.planejadoLiberado(item.id) : true;
  const podeEditar = editando && !!errata && !travada && liberado;
  const rotulo = unitario
    ? "R$ unitário"
    : campo === "quantidade" || campo === "planQuantidade"
      ? "QT"
      : "D/M";
  const bloco = doPlanejado ? "planejado" : "orçado";

  if (podeEditar && aberta) {
    const edicao = errata.edicaoDe(item.id);
    return (
      <td
        className={cn(
          "px-1.5 align-middle",
          className,
          doPlanejado ? ERRATA.celulaEditavelPlanejado : ERRATA.celulaEditavel,
        )}
      >
        <CampoDaErrata
          valor={edicao ? edicao[campo] : String(valorSalvo)}
          semente={semente}
          numerico
          onConfirmar={onConfirmar}
          onCancelar={onCancelar}
          className={doPlanejado ? ERRATA.inputPlanejado : ERRATA.input}
          ariaLabel={`${rotulo} ${bloco} de ${item.item || "item novo"}`}
        />
      </td>
    );
  }

  // Na errata o número mostrado é o do RASCUNHO — o que foi digitado.
  const texto =
    podeEditar && !doPlanejado ? errata.edicaoDe(item.id)?.[campo] : undefined;
  const numero = texto !== undefined ? (parseNumero(texto) ?? 0) : valorSalvo;
  // Planejado de leitura: zero vira travessão, a forma de sempre da
  // planilha. Aberto para edição, o zero aparece — é um campo.
  const vazio = doPlanejado && !podeEditar && numero <= 0;
  const motivoPlanejado =
    editando && doPlanejado && !travada && !liberado && errata
      ? errata.motivoPlanejadoTravado(item.id)
      : null;
  return (
    <CelulaJob
      nav={nav}
      moldura={moldura}
      title={
        editando && travada
          ? (motivoDaTrava ?? undefined)
          : (motivoPlanejado ?? undefined)
      }
      className={cn(
        "text-right whitespace-nowrap",
        unitario && "font-mono",
        editando && travada && "text-muted-foreground",
        vazio && "text-muted-foreground",
        className,
        podeEditar &&
          (doPlanejado ? ERRATA.celulaEditavelPlanejado : ERRATA.celulaEditavel),
      )}
    >
      {vazio ? "—" : unitario ? formatCurrency(numero, moeda) : numero}
    </CelulaJob>
  );
}

export function JobItemRealizadoTable({
  jobId,
  grupos,
  realizadosMap,
  categoriasMap,
  moeda,
  moedaEstrangeira,
  percentualImposto,
  visao,
  estaAberto,
  onAlternarGrupo,
  recolherNoCabecalho,
  podeAcoes,
  podeGerarPP = false,
  papelEnviaPP,
  comiteDaPP,
  emDecisaoPP,
  itensDoComite,
  papelCorrigeNf,
  podeCadastrarFornecedor = false,
  podeEditarFornecedor = false,
  podeConfirmarBv,
  preAbertura,
  ppsNasLinhas = false,
  ppsPorItemId,
  aEmitirPorItemId,
  statusDoJob,
  tomadoresDaNf,
  tomadorPorEmpresa,
  ppsQuePossoPrestarContas = [],
  midiaSystem,
  cnpjPadraoDaPP,
  fornecedores,
  empresas,
  responsaveis,
  jobEmpresaId,
  jobResponsavelId: _jobResponsavelId,
  bvsPorItem,
  versaoLabel,
  rotuloTotal,
  saveVisivel = false,
  onAlternarSave,
  savePorItem,
  savePorItemNaTela = savePorItem,
  fecharSaldo,
  onAbrirSave,
  abrirSaveSoComSave,
  escopoDoLote,
  motivoDoSaveTravado = null,
  destacarItens,
  destaque = "save",
  linhasDaRevisao,
  seloDaLinha,
  gruposDaConta,
  linhaRiscada,
  semSeloDeNome = false,
  errata,
  podeEditarLinhas = true,
  soLinhaVermelha = false,
  pagamentosAtrasados = null,
  modoDaEdicao = "errata",
  mesDoTrecho = null,
  orcadoVisivel = true,
  rentabPlanejadaVisivel = false,
  rentabRealizadaVisivel = false,
  corpoDaMidia = null,
  nomeDaLinhaMidia = null,
  sugestaoDaPP = null,
}: Props) {
  // Decisão 307: o pago das PPs com baixa — a sublinha mostra quanto a PP pesa no
  // Realizado (regra B) e a marca da diferença. O financeiro (a planilha na
  // abertura do job) vê a conta inteira; a produção, só o pago e o desconto.
  const vistaDoFinanceiro = (usePathname() ?? "").startsWith("/financeiro");
  const idsComBaixa = React.useMemo(
    () => [...ppsPorItemId.values()].flat().filter((p) => p.status === "pago" || p.status === "aprovada").map((p) => p.id),
    [ppsPorItemId],
  );
  const pagosDasPPs = usePagoDasPPs(idsComBaixa);
  // Decisão 236: os custos pagos pelo sócio (a Robotech, nos jobs da
  // Ventura) abrem nas sublinhas da linha, depois das PPs.
  const { custos: custosDoSocio, socio: socioDoJob } = useCustosDoSocio();
  // Na vista Total do job mensal a linha do mês fecha o topo do card.
  const colada = usePlanilhaColada();
  const editando = errata?.ativo === true;
  /** A errata organiza a planilha (09/10/2026): mover item, renomear,
   *  criar e remover agrupamento. Só na errata — o "Editar orçado" do
   *  financeiro mexe em valor, não em organização. */
  const organizando = editando && modoDaEdicao === "errata" && !soLinhaVermelha;
  // Decisão 259: os pagamentos atrasados do job fechado.
  const jobFechadoPA = jobFechado(statusDoJob);
  const liberacaoAbertaPA =
    jobFechadoPA && pagamentosAtrasados?.atual && !pagamentosAtrasados.atual.conclusaoPedidaEm
      ? pagamentosAtrasados.atual
      : null;
  /** A liberação de cada id: nomeia a competência das linhas vermelhas
   *  criadas nela (e das PPs, que já trazem a própria). */
  const liberacoesPorId = React.useMemo(
    () => new Map((pagamentosAtrasados?.todas ?? []).map((l) => [l.id, l])),
    [pagamentosAtrasados],
  );
  /** Por que a linha do job fechado e liberado não recebe PP: hoje, só o
   *  custo AR no job já faturado. Nulo: recebe. */
  const motivoSemPPAtrasada = (tipo: string | null | undefined): string | null =>
    liberacaoAbertaPA && tipo === "AR" && pagamentosAtrasados?.jaFaturado ? MSG_AR_JOB_FATURADO : null;
  /** A dica do relógio da linha: as PPs de pagamento atrasado dela (ou a
   *  linha vermelha criada na liberação, ainda sem PP), a competência e
   *  quem liberou. Nulo: a linha não tem pagamento atrasado. */
  const tituloDoAtrasoDaLinha = (
    item: { pagamento_atrasado_id?: string | null },
    pps: PedidoCompraNaLista[],
  ): string | null => {
    const atrasadas = pps.filter((pp) => pp.pagamento_atrasado && pp.status !== "cancelada");
    const daLinha = item.pagamento_atrasado_id ? (liberacoesPorId.get(item.pagamento_atrasado_id) ?? null) : null;
    const lib = atrasadas[0]?.pagamento_atrasado ?? daLinha;
    if (!lib) return null;
    const quais = atrasadas.length
      ? `${atrasadas.length === 1 ? "PP" : "PPs"} de pagamento atrasado: ${atrasadas
          .map((pp) => `${pp.codigo} (${formatCurrency(Number(pp.valor), "BRL")})`)
          .join(", ")}`
      : "linha vermelha criada na liberação, ainda sem PP";
    return `${quais} · competência ${competenciaLonga(lib.trimestre, lib.ano)} · liberado${lib.liberadoPorNome ? ` por ${lib.liberadoPorNome}` : ""} em ${formatDiaBr(lib.liberadoEm)}`;
  };
  /** Quais colunas a grade desenha. Vai para o `colgroup`, para o piso
   *  de largura e para todos os `colSpan` de linha inteira — os três têm
   *  que sair da MESMA fonte, senão a tabela desalinha sem erro. */
  const colunas: ColunasJobVisiveis = {
    save: saveVisivel,
    orcado: orcadoVisivel,
    rentabPlanejada: rentabPlanejadaVisivel,
    rentabRealizada: rentabRealizadaVisivel,
    moedaEstrangeira: moedaEstrangeira !== null,
  };
  const temRentab = rentabPlanejadaVisivel || rentabRealizadaVisivel;
  // Rail lateral PP
  const wrapperRef = React.useRef<HTMLDivElement>(null);
  const [painelOpen, setPainelOpen] = React.useState(false);
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  /** PP a emitir aberta no formulário para edição. Null = nova. */
  const [aEmitirEditando, setAEmitirEditando] = React.useState<PPAEmitir | null>(null);
  /** Decisão 173: a PP gerada aberta no formulário, para editar no lugar
   *  (a 153 a tinha congelado). Exclusiva com a PP a emitir em edição. */
  const [ppGeradaEditando, setPpGeradaEditando] = React.useState<PedidoCompraNaLista | null>(null);
  /** O "Gerar PP" do formulário: o painel abre a revisão desta PP a emitir
   *  assim que ela chega pelo refresh. */
  const [pedidoDeRevisao, setPedidoDeRevisao] = React.useState<{
    id: string;
    vez: number;
    depoisDe: string | null;
  } | null>(null);
  /** "Cancelar e refazer": o formulário abre na PP a emitir que voltou,
   *  assim que ela chega pelo refresh. */
  const [editarQuandoChegar, setEditarQuandoChegar] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!editarQuandoChegar) return;
    for (const lista of aEmitirPorItemId.values()) {
      const alvo = lista.find((a) => a.id === editarQuandoChegar);
      if (!alvo) continue;
      setEditarQuandoChegar(null);
      setItemIdAtual(alvo.item_realizado_id);
      setAEmitirEditando(alvo);
      setPainelOpen(false);
      setDrawerOpen(true);
      return;
    }
  }, [editarQuandoChegar, aEmitirPorItemId]);
  /** PP aberta em LEITURA — a que já foi ao financeiro e não é mais
   *  editável por ninguém (08/09/2026). */
  const [ppVendo, setPpVendo] = React.useState<PedidoCompraNaLista | null>(
    null,
  );
  /** Decisão 189: a verba cuja prestação está aberta, pelo cartão do painel. */
  const [ppPrestando, setPpPrestando] = React.useState<PedidoCompraNaLista | null>(null);
  const [itemIdAtual, setItemIdAtual] = React.useState<string | null>(null);
  const [bvAberto, setBvAberto] = React.useState<ItemPlanilhaJob | null>(null);
  const [toast, setToast] = React.useState<string | null>(null);
  // Estado otimista: quando finalizar PP OK, adiciona {itemRealizadoId: codigo}
  // pra trilha lateral mostrar os ícones Ver/Cancelar IMEDIATAMENTE, sem
  // esperar o router.refresh() completar. Quando a PP real chega via prop
  // (ppsPorItemId do server), este state fica redundante mas não conflita.
  const [ppsOtimistas, setPpsOtimistas] = React.useState<
    Map<string, { codigo: string }>
  >(new Map());

  // Auto-dismiss do toast após 4s — ou 12s quando a frase é longa: a de
  // um envio que não saiu traz o motivo, e em 4s não dá para ler (visto no
  // teste da decisão 077, 14/09/2026).
  React.useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.length > 120 ? 12000 : 4000);
    return () => clearTimeout(t);
  }, [toast]);

  // O placeholder otimista morre quando a PP real chega via prop. Sem
  // isto ele ficava no mapa para sempre e, com o cancelar dentro do
  // próprio painel (02/09/2026), ressuscitava: cancelada a única PP do
  // item, `ppsDoItem` voltava a vazio e o chip mostrava "PPs · 1" de uma
  // PP que já não existia.
  React.useEffect(() => {
    setPpsOtimistas((prev) => {
      let mudou = false;
      const next = new Map(prev);
      for (const realizadoId of prev.keys()) {
        if ((ppsPorItemId.get(realizadoId) ?? []).length > 0) {
          next.delete(realizadoId);
          mudou = true;
        }
      }
      return mudou ? next : prev;
    });
  }, [ppsPorItemId]);

  /** Todos os itens da planilha, achatados — as contas e as buscas por
   *  id atravessam os grupos e não podem depender de qual card era. */
  const todosOsItens = React.useMemo(
    () => grupos.flatMap((g) => g.itens),
    [grupos],
  );

  // A calha vive fora do frame da tabela e agora acompanha linhas de
  // alturas diferentes (grupo e item). Medir é a única forma de acertar —
  // ver o cabeçalho de `_planilha/calha`.
  // Remede só quando as LINHAS mudam (decisão 105, §6): o array de grupos
  // chega novo a cada render da tela, e editar um valor não move linha.
  // Altura que muda sem mudar linha chega pelo ResizeObserver do wrapper.
  const assinaturaDasLinhas = React.useMemo(
    () =>
      grupos
        .map(
          (g) =>
            `${g.id}${estaAberto(g.id) ? "+" : "-"}:${g.itens.map((i) => i.id).join(",")}`,
        )
        .join("|"),
    [grupos, estaAberto],
  );
  // A linha com PP abre em sublinhas, uma por PP (decisão 208). A seta abre
  // ou fecha UM item e vale até o "Exibir" mudar, que zera as escolhas. Na
  // errata e no "Editar orçado" do financeiro as PPs ficam fechadas: ali a
  // linha está sendo reescrita, e a errata arrasta linhas.
  const [ppsAbertasNaLinha, setPpsAbertasNaLinha] = React.useState<Record<string, boolean>>({});
  React.useEffect(() => setPpsAbertasNaLinha({}), [ppsNasLinhas]);
  const ppsAbertasAqui = (itemId: string) =>
    !editando && (ppsAbertasNaLinha[itemId] ?? ppsNasLinhas);
  // As sublinhas empurram as linhas de baixo: a calha precisa remedir.
  const assinaturaDasPPs = `${editando}:${ppsNasLinhas}:${Object.entries(ppsAbertasNaLinha)
    .map(([id, aberta]) => `${id}${aberta ? "+" : "-"}`)
    .join(",")}`;
  const posicoesCalha = usePosicoesDaCalha(wrapperRef, [
    assinaturaDasLinhas,
    assinaturaDasPPs,
    ppsPorItemId,
    visao,
    podeAcoes,
    preAbertura,
  ]);

  /** O chip da calha abre o painel; o formulário só se chega por ele. */
  function abrirPainel(itemRealizadoId: string) {
    setItemIdAtual(itemRealizadoId);
    setPainelOpen(true);
  }

  // ---- Comitê de Aprovações (decisão 223): a PP em decisão ----
  const [consultaDoComite, setConsultaDoComite] = React.useState(false);
  const itemDoComite = emDecisaoPP
    ? ((itensDoComite ?? todosOsItens).find((i) => realizadosMap.get(i.id)?.id === emDecisaoPP.itemRealizadoId) ??
      null)
    : null;
  const aEmitirDoComite = emDecisaoPP
    ? ([...aEmitirPorItemId.values()].flat().find((a) => a.id === emDecisaoPP.ppAEmitirId) ?? null)
    : null;
  // A linha do item fica à vista quando a planilha abre.
  React.useEffect(() => {
    if (!itemDoComite) return;
    const t = setTimeout(() => {
      wrapperRef.current
        ?.querySelector(`tr[data-calha="i:${itemDoComite.id}"]`)
        ?.scrollIntoView({ block: "center" });
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemDoComite?.id]);

  /**
   * Os três blocos de UMA linha, já com a dedução de BV separada.
   *
   * - **Orçado** nunca recebeu BV: é idêntico nas duas vistas.
   * - **Planejado** também não recebe mais, desde 08/09/2026 (decisão
   *   062). Ele é o custo que o GP registrou, e só isso — a comissão
   *   entra onde ela acontece, que é no realizado. Com isso caiu o
   *   congelamento do BV na aprovação: não havia mais o que congelar.
   * - **Realizado** deduz a SOMA dos BVs `confirmado` e `recebido` da
   *   linha, pelo valor BRUTO. Havendo BV ainda `a_negociar`, a linha diz
   *   "BV não emitido" em vez de deduzir zero — que pareceria "não tem
   *   BV".
   */
  const blocosPorItem = React.useMemo(() => {
    const mapa = new Map<string, ReturnType<typeof blocosDoItem>>();
    for (const it of todosOsItens) {
      mapa.set(
        it.id,
        blocosDoItem(
          it,
          bvsPorItem[it.id] ?? [],
          Number(realizadosMap.get(it.id)?.total_realizado ?? 0),
          !preAbertura,
        ),
      );
    }
    return mapa;
  }, [todosOsItens, bvsPorItem, realizadosMap, preAbertura]);

  // Com um recorte na tela (as visões da errata), a conta segue com a
  // planilha inteira.
  const conta = gruposDaConta ?? grupos;
  const itensDaConta = React.useMemo(() => conta.flatMap((g) => g.itens), [conta]);
  const blocosDaConta = React.useMemo(
    () =>
      gruposDaConta
        ? new Map(
            itensDaConta.map((it) => [
              it.id,
              blocosDoItem(
                it,
                bvsPorItem[it.id] ?? [],
                Number(realizadosMap.get(it.id)?.total_realizado ?? 0),
                !preAbertura,
              ),
            ]),
          )
        : blocosPorItem,
    [gruposDaConta, itensDaConta, blocosPorItem, bvsPorItem, realizadosMap, preAbertura],
  );
  const itensPorGrupoDaConta = React.useMemo(
    () => new Map(conta.map((g) => [g.id, g.itens])),
    [conta],
  );

  const BLOCO_VAZIO = {
    orcado: 0,
    orcadoRentabilidade: 0,
    orcadoRentabilidadePlanejada: 0,
    planejado: BLOCO_ZERO,
    realizado: BLOCO_ZERO,
  };

  /** Subtotais de cada grupo e o fechamento da planilha inteira — a
   *  mesma conta, aplicada a recortes diferentes da mesma lista. */
  const subtotaisPorGrupo = React.useMemo(() => {
    const mapa = new Map<string, ReturnType<typeof somarBlocosDosItens>>();
    for (const g of conta) {
      mapa.set(
        g.id,
        somarBlocosDosItens(
          g.itens.map((it) => blocosDaConta.get(it.id) ?? BLOCO_VAZIO),
        ),
      );
    }
    return mapa;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conta, blocosDaConta]);

  const totais = React.useMemo(
    () =>
      somarBlocosDosItens(
        itensDaConta.map((it) => blocosDaConta.get(it.id) ?? BLOCO_VAZIO),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [itensDaConta, blocosDaConta],
  );
  /** A rentabilidade realizada do total só sobre os itens com PP. */
  const realizadaDaPlanilha = React.useMemo(
    () =>
      rentabilidadeRealizadaDe(
        itensDaConta.map((it) => blocosDaConta.get(it.id) ?? BLOCO_VAZIO),
        visao,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [itensDaConta, blocosDaConta, visao],
  );

  /** O grupo a que um item pertence — o formulário de BV e o painel de
   *  PPs mostram o nome dele no subtítulo. */
  const grupoDoItem = React.useMemo(() => {
    const mapa = new Map<string, string>();
    for (const g of grupos) for (const it of g.itens) mapa.set(it.id, g.nome);
    return mapa;
  }, [grupos]);

  const rotuloDoTotal = `${rotuloTotal ?? "Total da planilha"}${
    visao === "liquido" ? " · líquido (− BV)" : ""
  }`;

  /** Até onde o tipo de custo abre (Tiago, 08/10/2026 e 28/10/2026): livre
   *  sem nada lançado, só entre os tipos com PP na linha com PP ou PP a
   *  emitir, fechado com BV. Pelo mesmo recorte que o servidor confere
   *  (`travas_do_tipo_nas_linhas_do_job`). Desde a decisão 238 vale também
   *  na errata, que passou a abrir a linha com PP — ali o BV segue com a
   *  trava própria (`barrarTrocaDeTipo`) e fica fora da conta. Só entram no
   *  mapa as linhas que não são livres. */
  const travaDoTipoPorLinha = React.useMemo(() => {
    const mapa = new Map<string, Exclude<TravaDoTipo, { tipo: "livre" }>>();
    const financeiro = modoDaEdicao === "financeiro";
    for (const it of todosOsItens) {
      const realizadoId = realizadosMap.get(it.id)?.id;
      const trava = travaDoTipo(
        it.tipo_custo,
        lancamentosDaLinha({
          pps: realizadoId ? (ppsPorItemId.get(realizadoId) ?? []) : [],
          aEmitir: realizadoId ? (aEmitirPorItemId.get(realizadoId)?.length ?? 0) : 0,
          bvs: financeiro ? (bvsPorItem[it.id] ?? []) : [],
        }),
      );
      if (trava.tipo !== "livre") mapa.set(it.id, trava);
    }
    return mapa;
  }, [modoDaEdicao, todosOsItens, realizadosMap, ppsPorItemId, aEmitirPorItemId, bvsPorItem]);

  /** Decisão 252: as PPs que contam para o nome da linha. Com PP que já
   *  chegou ao financeiro o nome não abre; com PP só gerada ele abre, e o
   *  pop-up avisa que o "Item" dela muda junto. O servidor confere de novo. */
  const ppsDoNomePorLinha = React.useMemo(() => {
    const mapa = new Map<string, { enviadas: string[]; geradas: string[] }>();
    for (const it of todosOsItens) {
      const realizadoId = realizadosMap.get(it.id)?.id;
      const pps = realizadoId ? (ppsPorItemId.get(realizadoId) ?? []) : [];
      const enviadas = pps.filter((pp) => ppChegouAoFinanceiro(pp.status)).map((pp) => pp.codigo);
      const geradas = pps.filter((pp) => pp.status === "gerada").map((pp) => pp.codigo);
      if (enviadas.length > 0 || geradas.length > 0) mapa.set(it.id, { enviadas, geradas });
    }
    return mapa;
  }, [todosOsItens, realizadosMap, ppsPorItemId]);

  /** O nome novo de uma linha com PP gerada, esperando o "Renomear" do
   *  pop-up (decisão 252). */
  const [nomeComPP, setNomeComPP] = React.useState<{
    itemId: string;
    de: string;
    para: string;
    geradas: string[];
  } | null>(null);

  /** O nome recusado na célula (vazio não chega aqui; longo, sim). Some
   *  sozinho, como o aviso do nome repetido do agrupamento. */
  const [erroDoNome, setErroDoNome] = React.useState<{ itemId: string; texto: string } | null>(null);
  React.useEffect(() => {
    if (!erroDoNome) return;
    const t = window.setTimeout(() => setErroDoNome(null), 4000);
    return () => window.clearTimeout(t);
  }, [erroDoNome]);

  /** Linhas que a errata não toca por causa do save (decisão 099 §15),
   *  com o motivo de cada uma. O servidor tem a mesma trava. */
  const travadasPorSave = React.useMemo(() => {
    const travadas = new Map<string, string>();
    for (const it of todosOsItens) {
      const motivo = motivoDaTravaDeSave(it, savePorItem?.[it.id], modoDaEdicao);
      if (motivo) travadas.set(it.id, motivo);
    }
    return travadas;
  }, [todosOsItens, savePorItem, modoDaEdicao]);

  const fmt = (v: number) => formatCurrency(v, moeda);

  // ---- SELEÇÃO E TECLADO (decisão 046) --------------------------------
  /** A célula ABERTA — só existe na errata. */
  const [aberta, setAberta] = React.useState<{
    rowId: string;
    campo: string;
    semente?: string;
  } | null>(null);

  const colunasDaGrade = React.useMemo<ColunaDaGrade[]>(
    () => [
      ...COLUNAS_NEUTRAS,
      ...(orcadoVisivel ? colunasOrcadoCom(moedaEstrangeira) : []),
      ...COLUNAS_PLANEJADO,
      ...(rentabPlanejadaVisivel ? COLUNAS_RENTAB_PLAN : []),
      ...COLUNAS_REALIZADO,
      ...(rentabRealizadaVisivel ? COLUNAS_RENTAB_REAL : []),
    ],
    [orcadoVisivel, rentabPlanejadaVisivel, rentabRealizadaVisivel, moedaEstrangeira],
  );

  /** As linhas na ordem da tela; grupo recolhido fica fora. */
  const linhasNavegaveis = React.useMemo(() => {
    const ids: string[] = [];
    for (const g of grupos) {
      if (!estaAberto(g.id)) continue;
      for (const it of g.itens) ids.push(it.id);
    }
    return ids;
  }, [grupos, estaAberto]);

  /** Último item visível de cada grupo → id do grupo. É por aqui que o ↓
   *  da última linha abre o "Novo item" DESTE grupo na errata. */
  const grupoDoUltimoItem = React.useMemo(() => {
    const mapa = new Map<string, string>();
    for (const g of grupos) {
      if (!estaAberto(g.id)) continue;
      const ultimo = g.itens[g.itens.length - 1];
      if (ultimo) mapa.set(ultimo.id, g.id);
    }
    return mapa;
  }, [grupos, estaAberto]);

  const itemPorId = React.useMemo(
    () => new Map(todosOsItens.map((it) => [it.id, it])),
    [todosOsItens],
  );

  /** O que cada célula abre — só na errata. Fora dela tudo é leitura:
   *  seleciona, mas não abre. */
  const editorDe = React.useCallback(
    (rowId: string, coluna: string): TipoEditor | null => {
      if (!editando || !errata) return null;
      const item = itemPorId.get(rowId);
      if (
        !item ||
        item.cancelada_em ||
        travadasPorSave.has(rowId)
      ) {
        return null;
      }
      // Decisão 259: no job fechado e liberado, só a linha vermelha nova
      // abre — as que já existem não mudam (no job encerrado não há errata).
      if (soLinhaVermelha && !errata.ehNova(rowId)) return null;
      // O nome: o da linha nova sempre; o da linha que já existia só na
      // errata (decisão 252), e não com PP que já chegou ao financeiro.
      if (coluna === "item") {
        if (errata.ehNova(rowId)) return "texto";
        if (modoDaEdicao !== "errata") return null;
        if ((ppsDoNomePorLinha.get(rowId)?.enviadas.length ?? 0) > 0) return null;
        return "texto";
      }
      // No Interno o tipo é sempre F · Interno (decisão 105). Na edição do
      // financeiro, nunca na vermelha, que é da errata, nem na linha com BV.
      // Na com PP, a lista só traz os tipos com PP (revisão da decisão 115,
      // 08/10/2026 e 28/10/2026) — na errata também, desde a 238.
      if (coluna === "tipo_custo") {
        if (errata.interno) return null;
        if (travaDoTipoPorLinha.get(rowId)?.tipo === "travado") return null;
        if (modoDaEdicao === "financeiro" && item.linha_vermelha) return null;
        return "lista";
      }
      if (
        coluna === "valor_unitario_orcado" ||
        coluna === "quantidade_orcada" ||
        coluna === "dias_meses_orcado"
      ) {
        // O orçado do job de pagamentos fica sempre em zero: não há cliente
        // (decisão 266).
        return item.linha_vermelha || errata.pagamentos ? null : "numero";
      }
      // O Planejado não abre na errata desde a decisão 151 (07/10/2026);
      // a regra mora no rascunho, e a edição do financeiro também fecha.
      if (
        coluna === "valor_unitario_planejado" ||
        coluna === "quantidade_planejada" ||
        coluna === "dias_meses_planejado"
      ) {
        return errata.planejadoLiberado(rowId) ? "numero" : null;
      }
      return null;
    },
    [
      editando,
      errata,
      itemPorId,
      travadasPorSave,
      modoDaEdicao,
      travaDoTipoPorLinha,
      ppsDoNomePorLinha,
      soLinhaVermelha,
    ],
  );

  /** Cria a linha nova e já abre a descrição dela — é o que o input
   *  sempre aberto fazia antes de a errata ganhar o mesmo teclado da
   *  planilha do orçamento. */
  function abrirLinhaNova(grupoId: string, vermelha: boolean) {
    if (!errata) return;
    const chave = errata.adicionar(grupoId, vermelha);
    selecao.selecionar({ linhaId: chave, coluna: "item" });
    setAberta({ rowId: chave, campo: "item" });
  }

  const selecao: Selecao = useSelecaoPlanilha({
    linhas: linhasNavegaveis,
    colunas: colunasDaGrade,
    editorDe,
    onAbrir: (c, semente) => setAberta({ rowId: c.linhaId, campo: c.coluna, semente }),
    // ↓ na última linha do grupo, na errata, abre o "Novo item" dele —
    // menos quando a última linha é uma nova ainda sem nome.
    aoDescer: (rowId) => {
      if (!editando || !errata || !podeEditarLinhas) return false;
      const grupoId = grupoDoUltimoItem.get(rowId);
      if (!grupoId) return false;
      const item = itemPorId.get(rowId);
      if (item && errata.ehNova(rowId) && item.item.trim() === "") return false;
      abrirLinhaNova(grupoId, false);
      return true;
    },
    editando: aberta !== null,
    wrapperRef,
  });
  const selecaoRef = React.useRef(selecao.celula);
  selecaoRef.current = selecao.celula;

  // Campo fechou: o foco volta ao card, para as setas continuarem.
  const abertaAnterior = React.useRef(aberta);
  React.useEffect(() => {
    if (abertaAnterior.current !== null && aberta === null && selecaoRef.current) {
      selecao.focar();
    }
    abertaAnterior.current = aberta;
  }, [aberta, selecao]);

  // Errata desligada: nenhuma célula fica aberta.
  React.useEffect(() => {
    if (!editando) setAberta(null);
  }, [editando]);

  function fecharEMover(de: CelulaSelecionada, destino?: Direcao) {
    setAberta(null);
    if (destino) selecao.mover(destino, de);
  }

  /** Fecha a lista SE ela ainda for a aberta — o Radix avisa que fechou
   *  também quando é desmontado pela navegação. */
  const fecharCelula = React.useCallback((rowId: string, campo: string) => {
    setAberta((atual) =>
      atual && atual.rowId === rowId && atual.campo === campo ? null : atual,
    );
  }, []);

  // ---- ORGANIZAR NA ERRATA (09/10/2026) -------------------------------
  // O mesmo gesto da planilha do orçamento (decisão 104): a alça no recuo
  // do item, a linha vermelha de inserção, o fantasma, Alt + ↑ ↓. A
  // diferença é o destino — aqui o movimento vai para o RASCUNHO da
  // errata, e não ao banco: o Desfazer é o da errata.
  const [recemMovido, setRecemMovido] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!recemMovido) return;
    const t = setTimeout(() => setRecemMovido(null), 1600);
    return () => clearTimeout(t);
  }, [recemMovido]);

  function moverItemPara(itemId: string, grupoId: string, indice: number) {
    if (!organizando || !errata) return;
    errata.moverItem(itemId, grupoId, indice);
    setRecemMovido(itemId);
  }

  const arrasto = useArrastoDeLinhas({
    container: wrapperRef,
    onSoltar: (itemId, alvo) => moverItemPara(itemId, alvo.grupoId, alvo.indice),
    // Clique na alça, sem arrastar: seleciona o item — de onde o Alt + ↑ ↓
    // já anda.
    onClicar: (itemId) => {
      selecao.selecionar({ linhaId: itemId, coluna: "item" });
      selecao.focar();
    },
  });

  /** Alt + ↑ ↓ muda o item selecionado de lugar; o resto é da seleção. Na
   *  ponta do grupo ele passa para o vizinho, que abre se estava recolhido. */
  function aoTeclar(e: React.KeyboardEvent) {
    const vertical = e.key === "ArrowUp" || e.key === "ArrowDown";
    const emCampo =
      e.target instanceof Element &&
      e.target.closest("input, textarea, select, [contenteditable]") !== null;
    if (organizando && errata && vertical && e.altKey && !e.ctrlKey && !e.metaKey && !emCampo && aberta === null) {
      const cel = selecao.celula;
      if (cel && itemPorId.has(cel.linhaId)) {
        e.preventDefault();
        const alvo = destinoPorTecla(grupos, cel.linhaId, e.key === "ArrowUp" ? -1 : 1);
        if (alvo) {
          if (!estaAberto(alvo.grupoId)) onAlternarGrupo(alvo.grupoId);
          moverItemPara(cel.linhaId, alvo.grupoId, alvo.indice);
        }
        return;
      }
    }
    selecao.onKeyDown(e);
  }

  /** Decisão 167, entrega 3: a calha de uma linha da planilha da mídia — só
   *  a PP, e só no A · Repasse (o A · Direto o veículo fatura ao cliente).
   *  A mesma pílula do nacional: "Gerar PP" / "PPs · N", o ✓ da conclusão,
   *  o círculo das pendentes de envio. O BV da mídia é por veículo e mês, e
   *  chega na entrega 4: não mora na linha. */
  function calhaDaLinhaMidia(itemId: string): React.ReactNode {
    if (!podeGerarPP) return null;
    const item = todosOsItens.find((i) => i.id === itemId);
    if (!item || item.cancelada_em || item.em_save || !tipoGeraDesembolso(item.tipo_custo)) return null;
    const realizado = realizadosMap.get(item.id);
    const realizadoId = realizado?.id ?? "";
    if (!realizadoId) return null;
    const ppsDoItem = ppsPorItemId.get(realizadoId) ?? [];
    return (
      <CalhaLinha
        altura="h-full"
        bv={null}
        pp={{
          itemRealizadoId: realizadoId,
          pedidos: ppsDoItem,
          pendentes: contarPendentes(ppsDoItem),
          concluido: realizado?.pps_concluidas_em != null,
          otimista: ppsDoItem.length > 0 ? null : ppsOtimistas.get(realizadoId) ?? null,
          onAbrirPainel: abrirPainel,
          travadaPor: motivoSemPPAtrasada(item.tipo_custo),
        }}
      />
    );
  }

  return (
    <>
      {/* Decisão 252: o nome novo de uma linha com PP só gerada. A PP lê o
          item da linha, então o "Item" dela muda junto — e o PDF é refeito
          quando a errata for enviada. */}
      <ConfirmDialog
        open={nomeComPP !== null}
        onOpenChange={(o) => {
          if (o || !nomeComPP) return;
          setNomeComPP(null);
          selecao.focar();
        }}
        title="Este item já tem PP"
        description={
          nomeComPP && (
            <>
              {nomeComPP.geradas.length === 1
                ? `A ${nomeComPP.geradas[0]} já foi gerada neste item. `
                : `As PPs ${nomeComPP.geradas.join(", ")} já foram geradas neste item. `}
              Quando a errata for enviada, o campo “Item” {nomeComPP.geradas.length === 1 ? "dela" : "delas"} passa
              de “{nomeComPP.de}” para “{nomeComPP.para}”, e o PDF é refeito com o nome novo.
            </>
          )
        }
        confirmLabel="Renomear"
        cancelLabel="Voltar"
        variant="primary"
        onConfirm={() => {
          if (!nomeComPP || !errata) return;
          const { itemId, para } = nomeComPP;
          errata.editarNome(itemId, para);
          setNomeComPP(null);
          // A seleção fica no item: depois do pop-up, andar (e, na última
          // linha do grupo, abrir um "Novo item") surpreende quem só
          // confirmou o nome.
          selecao.selecionar({ linhaId: itemId, coluna: "item" });
          selecao.focar();
        }}
      />
      {/* A faixa de erro que ficava aqui era do lançamento inline do
          realizado, que deixou de existir em 21/08/2026. Erro de PP e de
          BV vive no drawer que o produziu, junto do campo que o causou. */}
      {corpoDaMidia ? (
        corpoDaMidia(calhaDaLinhaMidia)
      ) : (
      <>
      <div
        ref={wrapperRef}
        // O card recebe as teclas da seleção; sem anel — a moldura da
        // célula é o foco visível.
        tabIndex={0}
        onKeyDown={aoTeclar}
        className="relative outline-none"
      >
      {organizando && <LinhaDeInsercao ref={arrasto.linhaRef} />}
      {/* A alça da coluna Save — mesma da planilha do orçamento, no
          lado oposto ao da calha de BV e PP. */}
      {onAlternarSave && (
        <div className="absolute right-full top-0 flex h-full items-start">
          <AlcaDaColunaSave visivel={saveVisivel} onAlternar={onAlternarSave} />
        </div>
      )}
      {/* Com o nome do grupo na faixa, a tabela abre e fecha o card. */}
      {/* A tabela abre e fecha o card: a planilha inteira é uma só. */}
      <div className={cn("overflow-x-auto rounded-b-2xl", !colada && "rounded-t-2xl")}>
        <table
          className="w-full table-fixed text-sm border-collapse"
          style={{ minWidth: larguraMinimaJob(colunas) }}
        >
          <ColunasJob {...colunas} />
          <thead className="text-[10px] uppercase tracking-wider text-muted-foreground">
            {/* Linha 1 — a faixa dos blocos. Ela é UMA para a planilha
                inteira: era esta repetição, um cabeçalho por grupo, que o
                handoff "Grupos Unificados" veio eliminar. */}
            <tr>
              {saveVisivel && <CabecalhoSaveFaixa />}
              <th colSpan={3} className={FAIXA_GRUPO}>
                {recolherNoCabecalho && (
                  <BotaoRecolherTodos
                    algumAberto={recolherNoCabecalho.algumAberto}
                    onAlternarTodos={recolherNoCabecalho.onAlternarTodos}
                    rotulos={["Recolher grupos", "Expandir grupos"]}
                    className="-ml-2 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-semibold tracking-normal text-muted-foreground transition-colors hover:bg-accent hover:text-california-red"
                  />
                )}
              </th>
              {orcadoVisivel && (
                <th
                  colSpan={moedaEstrangeira ? 5 : 4}
                  className={cn(FAIXA_ROTULO, ORCADO.faixa)}
                >
                  ORÇADO
                </th>
              )}
              {/* A faixa cobre a rentabilidade do bloco quando ela está
                  ligada: são as duas últimas colunas DELE, não um quarto
                  bloco. */}
              <th
                colSpan={rentabPlanejadaVisivel ? 6 : 4}
                className={cn(FAIXA_ROTULO, PLANEJADO.faixa)}
              >
                PLANEJADO
              </th>
              <th
                colSpan={rentabRealizadaVisivel ? 6 : 4}
                className={cn(FAIXA_ROTULO, REALIZADO.faixa)}
              >
                REALIZADO
              </th>
            </tr>
            <tr className="bg-muted/40">
              {saveVisivel && <CabecalhoSaveColuna escopo={escopoDoLote} />}
              <th className="text-left font-semibold px-3 py-2 border-r border-r-border">Grupo · Item</th>
              <th className="text-left font-semibold px-3 py-2 border-r border-r-border">Tipo</th>
              <th className="text-left font-semibold px-3 py-2 border-r border-r-border">Categoria</th>
              {/* Orcado */}
              {orcadoVisivel && (
                <>
                  <th className={cn("text-right font-semibold px-3 py-2", ORCADO.cabecalhoAbre)}>R$ Unit.</th>
                  <th className={cn("text-right font-semibold px-3 py-2", ORCADO.cabecalhoMeio)}>QT</th>
                  <th className={cn("text-right font-semibold px-3 py-2", ORCADO.cabecalhoMeio)}>D/M</th>
                  {moedaEstrangeira && (
                    <th
                      title={`Calculada: total em ${moeda} ÷ taxa de compra (${formatarTaxa(moedaEstrangeira.compra)})`}
                      className={cn("text-right font-semibold px-3 py-2", ORCADO.cabecalhoMeio)}
                    >
                      <span className="inline-flex items-center gap-1">
                        {moedaEstrangeira.codigo}
                        <Lock className="h-2.5 w-2.5 opacity-60" aria-hidden />
                      </span>
                    </th>
                  )}
                  <th className={cn("text-right font-semibold px-3 py-2", ORCADO.cabecalhoFim)}>
                    {moedaEstrangeira ? `Total ${moeda}` : "Total"}
                  </th>
                </>
              )}
              {/* Planejado — com a rentabilidade ligada, o Total deixa de
                  ser a última coluna do bloco e ganha o fio de 1px. */}
              <th className={cn("text-right font-semibold px-3 py-2", PLANEJADO.cabecalhoAbre)}>R$ Unit.</th>
              <th className={cn("text-right font-semibold px-3 py-2", PLANEJADO.cabecalhoMeio)}>QT</th>
              <th className={cn("text-right font-semibold px-3 py-2", PLANEJADO.cabecalhoMeio)}>D/M</th>
              <th className={cn("text-right font-semibold px-3 py-2", rentabPlanejadaVisivel ? PLANEJADO.cabecalhoMeio : PLANEJADO.cabecalhoFim)}>{rotuloColunaTotal(visao)}</th>
              {rentabPlanejadaVisivel && <CabecalhosRentabilidade bloco={PLANEJADO} />}
              {/* Realizado */}
              <th className={cn("text-right font-semibold px-3 py-2", REALIZADO.cabecalhoAbre)}>R$ Unit.</th>
              <th className={cn("text-right font-semibold px-3 py-2", REALIZADO.cabecalhoMeio)}>QT</th>
              <th className={cn("text-right font-semibold px-3 py-2", REALIZADO.cabecalhoMeio)}>D/M</th>
              <th className={cn("text-right font-semibold px-3 py-2", rentabRealizadaVisivel ? REALIZADO.cabecalhoMeio : REALIZADO.cabecalhoFim)}>{rotuloColunaTotal(visao)}</th>
              {rentabRealizadaVisivel && <CabecalhosRentabilidade bloco={REALIZADO} />}
            </tr>
          </thead>

          <tbody>
            {grupos.map((grupo) => {
              const abertoAqui = estaAberto(grupo.id);
              const sub =
                subtotaisPorGrupo.get(grupo.id) ??
                somarBlocosDosItens([]);
              const subPlanejado = valorNaVisao(sub.planejado, visao);
              const subRealizado = valorNaVisao(sub.realizado, visao);
              // A realizada do grupo conta só os itens que já têm PP
              // (decisão 045): somar o orçado de quem ainda não pediu
              // nada inflaria a margem como se o custo não fosse
              // acontecer.
              const realizadaDoGrupo = rentabilidadeRealizadaDe(
                (itensPorGrupoDaConta.get(grupo.id) ?? grupo.itens).map(
                  (it) => blocosDaConta.get(it.id) ?? BLOCO_VAZIO,
                ),
                visao,
              );

              return (
                <React.Fragment key={grupo.id}>
                  {/* A LINHA DO GRUPO: nome à esquerda, subtotal já
                      alinhado à coluna Total de cada bloco, e a
                      rentabilidade ocupando o vão vazio de PLANEJADO e
                      REALIZADO. Era um `tfoot` de duas linhas por card;
                      agora é uma linha só. */}
                  <tr
                    data-calha={`g:${grupo.id}`}
                    // Área de soltura do arrasto na errata: da linha deste
                    // grupo até a do próximo. Recolhido ou vazio, o item
                    // vai para o fim dele.
                    data-arrasto-cab={organizando ? grupo.id : undefined}
                    data-arrasto-qtd={organizando ? grupo.itens.length : undefined}
                    data-arrasto-nome={organizando ? grupo.nome : undefined}
                    className={cn("h-10", organizando && REALCE_ALVO_DO_ARRASTO)}
                  >
                    <td
                      colSpan={colunasDoRotuloJob(colunas)}
                      className={LINHA_GRUPO_NOME}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {saveVisivel && <CaixaDoGrupoDoSave escopo={escopoDoLote} grupoId={grupo.id} />}
                        <button
                          type="button"
                          onClick={() => onAlternarGrupo(grupo.id)}
                          title={
                            abertoAqui
                              ? "Ocultar itens do grupo"
                              : "Mostrar itens do grupo"
                          }
                          aria-expanded={abertoAqui}
                          className="inline-flex h-5 w-5 flex-none items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-white hover:text-california-red"
                        >
                          <ChevronDown
                            className={cn(
                              "h-3.5 w-3.5 transition-transform duration-150",
                              !abertoAqui && "-rotate-90",
                            )}
                          />
                        </button>
                        {organizando && errata ? (
                          <NomeDoGrupoNaErrata
                            nome={grupo.nome}
                            nomeSalvo={
                              errata.grupos.find((g) => g.id === grupo.id)?.nomeSalvo ?? null
                            }
                            onRenomear={(nome) => errata.renomearGrupo(grupo.id, nome)}
                          />
                        ) : (
                          <TruncateTooltip
                            text={grupo.nome}
                            className="text-[13.5px] font-bold tracking-[-0.01em] text-foreground"
                          />
                        )}
                        <span className="flex-none whitespace-nowrap text-[11px] text-muted-foreground">
                          {grupo.itens.length}{" "}
                          {grupo.itens.length === 1 ? "item" : "itens"}
                          {!abertoAqui && grupo.itens.length > 0 && " ocultos"}
                        </span>
                      </div>
                    </td>

                    {orcadoVisivel && (
                      <>
                        <td colSpan={3} className={ORCADO.grupoVazio} />
                        {moedaEstrangeira && (
                          <td
                            className={cn(
                              "px-3 text-right whitespace-nowrap font-mono text-[13px] font-bold",
                              ORCADO.grupoValor,
                            )}
                          >
                            {naMoedaEstrangeira(sub.orcado, moedaEstrangeira)}
                          </td>
                        )}
                        <td
                          className={cn(
                            "px-3 text-right whitespace-nowrap font-mono text-[13px] font-bold",
                            ORCADO.grupoValor,
                          )}
                        >
                          {formatCurrency(sub.orcado, moeda)}
                        </td>
                      </>
                    )}

                    {/* O "rentab." no vão só existe enquanto a
                        rentabilidade não tem colunas próprias. */}
                    <td
                      colSpan={3}
                      className={cn("overflow-hidden px-3 text-right", PLANEJADO.grupoVazio)}
                    >
                      {!rentabPlanejadaVisivel && (
                        <RentabilidadeNoVao
                          orcado={sub.orcadoRentabilidadePlanejada}
                          custo={subPlanejado}
                          moeda={moeda}
                          corRotulo={PLANEJADO.textoSuave}
                        />
                      )}
                    </td>
                    <td
                      className={cn(
                        "px-3 text-right whitespace-nowrap",
                        PLANEJADO.grupoValor,
                      )}
                    >
                      <div className="flex flex-col items-end">
                        <span className={cn("font-mono text-[13px] font-bold leading-[1.2]", acimaDoOrcado(sub.planejado.bruto, sub.orcado) && NUMEROS_PLANILHA.excedente)}>
                          {formatCurrency(subPlanejado, moeda)}
                        </span>
                        {visao === "liquido" && (
                          <SubLinhaBv
                            deducao={sub.planejado.deducaoBv}
                            formatar={fmt}
                            cor={NUMEROS_PLANILHA.detalhe}
                            corRotulo={NUMEROS_PLANILHA.detalhe}
                          />
                        )}
                      </div>
                    </td>
                    {rentabPlanejadaVisivel && (
                      <CelulasRentabilidade
                        bloco={PLANEJADO}
                        linha="grupo"
                        orcado={sub.orcadoRentabilidadePlanejada}
                        custo={subPlanejado}
                        temCusto={sub.planejado.bruto > 0}
                        moeda={moeda}
                      />
                    )}

                    <td
                      colSpan={3}
                      className={cn("overflow-hidden px-3 text-right", REALIZADO.grupoVazio)}
                    >
                      {!rentabRealizadaVisivel && (
                        <RentabilidadeNoVao
                          orcado={sub.orcadoRentabilidade}
                          custo={subRealizado}
                          moeda={moeda}
                          corRotulo={REALIZADO.textoSuave}
                        />
                      )}
                    </td>
                    <td
                      className={cn(
                        "px-3 text-right whitespace-nowrap",
                        REALIZADO.grupoValor,
                      )}
                    >
                      <div className="flex flex-col items-end">
                        <span className={cn("font-mono text-[13px] font-bold leading-[1.2]", acimaDoOrcado(sub.realizado.bruto, sub.orcado) && NUMEROS_PLANILHA.excedente)}>
                          {sub.realizado.bruto > 0
                            ? formatCurrency(subRealizado, moeda)
                            : "—"}
                        </span>
                        {visao === "liquido" && (
                          <SubLinhaBv
                            deducao={sub.realizado.deducaoBv}
                            formatar={fmt}
                            cor={NUMEROS_PLANILHA.detalhe}
                            corRotulo={NUMEROS_PLANILHA.detalhe}
                          />
                        )}
                      </div>
                    </td>
                    {rentabRealizadaVisivel && (
                      <CelulasRentabilidade
                        bloco={REALIZADO}
                        linha="grupo"
                        orcado={realizadaDoGrupo.orcado}
                        custo={realizadaDoGrupo.custo}
                        temCusto={realizadaDoGrupo.temCusto}
                        parcial={realizadaDoGrupo.parcial}
                        moeda={moeda}
                      />
                    )}
                  </tr>

                  {abertoAqui && grupo.itens.length === 0 && (
                    <tr className="border-b border-border">
                      <td
                        colSpan={totalDeColunasJob(colunas)}
                        className="py-5 pl-[30px] pr-3 text-xs text-muted-foreground"
                      >
                        Sem itens neste grupo.
                        {/* Decisão 162: o grupo que ficou vazio na errata
                            sai quando ela for confirmada. */}
                        {organizando && errata?.gruposQueSaem.includes(grupo.id) && (
                          <span className="font-semibold text-foreground">
                            {" "}Ele sai quando a errata for confirmada.
                          </span>
                        )}
                      </td>
                    </tr>
                  )}

                  {abertoAqui && grupo.itens.map((item) => {
                    const blocos = blocosPorItem.get(item.id) ?? BLOCO_VAZIO;
                    const realizadoDoItem = realizadosMap.get(item.id);
                    // As PPs da linha (decisão 208): as mesmas que somam o
                    // realizado — toda PP não cancelada, a gerada inclusive.
                    const ppsDaLinha = (ppsPorItemId.get(realizadoDoItem?.id ?? "") ?? []).filter(
                      (pp) => pp.status !== "cancelada",
                    );
                    const socioDaLinha = custosDoSocio.filter(
                      (c) => c.item_realizado_id === realizadoDoItem?.id,
                    );
                    const lancamentosDaLinha = ppsDaLinha.length + socioDaLinha.length;
                    const ppsAbertas = lancamentosDaLinha > 0 && ppsAbertasAqui(item.id);
                    // A quebra do realizado espelha o orçado só em `A`/`D`
                    // COM o job aberto. Na pré-abertura ela vem da linha
                    // de realizado, que está zerada — e zero vira
                    // travessão, igual ao Total.
                    const quebraDasPPs =
                      realizadoVemDasPPs(item.tipo_custo) || preAbertura;
                    const categoria = item.categoria_id
                      ? categoriasMap.get(item.categoria_id)
                      : null;
                    // Cancelada fala primeiro (decisão 151): a linha já saiu
                    // da conta do orçado. Depois, o save. A PP não trava mais
                    // a linha na errata (decisão 238).
                    const motivoDaTrava = item.cancelada_em
                      ? MOTIVO_CANCELADA
                      : (travadasPorSave.get(item.id) ?? null);
                    const travada = motivoDaTrava !== null;
                    // Até onde o TIPO abre, na errata e na edição do financeiro.
                    const travaDoTipoDaLinha = travaDoTipoPorLinha.get(item.id);
                    const abertaAqui = (campo: string) =>
                      aberta?.rowId === item.id && aberta.campo === campo;
                    const sementeDe = (campo: string) =>
                      abertaAqui(campo) ? aberta?.semente : undefined;
                    const nav = (coluna: string) => selecao.celulaProps(item.id, coluna);
                    const moldura = (coluna: string) => selecao.moldura(item.id, coluna);
                    const classeNeutra = item.linha_vermelha
                      ? ERRATA.celulaVermelha
                      : GRADE_NEUTRA;
                    const celulaOrcado = (
                      campo: CampoErrata,
                      coluna: string,
                      classe: string,
                    ) => (
                      <CelulaOrcadoErrata
                        item={item}
                        campo={campo}
                        editando={editando}
                        errata={errata}
                        moeda={moeda}
                        className={classe}
                        motivoDaTrava={motivoDaTrava}
                        aberta={abertaAqui(coluna)}
                        semente={sementeDe(coluna)}
                        nav={nav(coluna)}
                        moldura={moldura(coluna)}
                        onConfirmar={(raw, d) => {
                          errata?.editarCampo(item.id, campo, raw);
                          fecharEMover({ linhaId: item.id, coluna }, d);
                        }}
                        onCancelar={() => setAberta(null)}
                      />
                    );

                    return (
                      <React.Fragment key={item.id}>
                      <tr
                        data-calha={`i:${item.id}`}
                        // Na errata toda linha muda de lugar — a cancelada,
                        // a vermelha e a que tem PP no financeiro também:
                        // mudar de lugar não mexe em valor.
                        data-arrasto-item={organizando ? item.id : undefined}
                        data-arrasto-grupo={organizando ? grupo.id : undefined}
                        className={cn(
                          ALTURA_LINHA,
                          "group/linha border-b border-border",
                          "[&>td]:transition-shadow [&>td]:duration-700",
                          organizando && arrasto.arrastando === item.id && "opacity-40",
                          recemMovido === item.id &&
                            "[&>td]:shadow-[inset_0_0_0_999px_rgba(231,75,86,0.14)]",
                          // A linha da PP em decisão no Comitê (decisão 223),
                          // como no protótipo aprovado: fundo e contorno
                          // vermelhos.
                          itemDoComite?.id === item.id &&
                            "[&>td]:shadow-[inset_0_0_0_999px_rgba(231,75,86,0.10)] outline outline-2 -outline-offset-2 outline-california-red",
                          item.linha_vermelha && ERRATA.linhaVermelha,
                          linhaRiscada?.(item.id) && LINHA_RISCADA,
                          saveVisivel &&
                            classesDaLinhaComSave(
                              savePorItemNaTela?.[item.id] ?? SAVE_VAZIO,
                            ),
                          destacarItens.includes(item.id)
                            ? destaque === "historico"
                              ? HISTORICO.linhaQueMudou
                              : SAVE.linhaEmAprovacao
                            : linhasDaRevisao.includes(item.id) &&
                                ERRATA.linhaEmRevisao,
                        )}
                      >
                        {saveVisivel && (
                          <CelulaSave
                            lote={escopoDoLote ? { escopo: escopoDoLote, linhaId: item.id } : undefined}
                            motivoTravado={item.cancelada_em ? MOTIVO_SAVE_DA_CANCELADA : motivoDoSaveTravado}
                            estado={savePorItemNaTela?.[item.id] ?? SAVE_VAZIO}
                            moeda={moeda}
                            totalOrcado={Number(item.total_orcado ?? 0)}
                            onAbrir={
                              onAbrirSave &&
                              ((!abrirSaveSoComSave && !item.cancelada_em) ||
                                linhaTocaSave(savePorItemNaTela?.[item.id] ?? SAVE_VAZIO))
                                ? () => onAbrirSave(item)
                                : undefined
                            }
                          />
                        )}

                        {/* Item — a linha NOVA da errata tem nome editável;
                            desde a decisão 252 a que já existia também, só
                            na errata e sem PP enviada ao financeiro. */}
                        {abertaAqui("item") && errata ? (
                          <td className={cn("px-1.5 pl-[18px] align-middle", classeNeutra)}>
                            <CampoDaErrata
                              valor={item.item}
                              semente={sementeDe("item")}
                              onConfirmar={(v, d) => {
                                const celula = { linhaId: item.id, coluna: "item" };
                                if (errata.ehNova(item.id)) {
                                  errata.editarNome(item.id, v);
                                  fecharEMover(celula, d);
                                  return;
                                }
                                const para = v.trim();
                                // Vazio ou igual ao de agora: nada muda.
                                if (para === "" || para === item.item.trim()) {
                                  fecharEMover(celula, d);
                                  return;
                                }
                                const erro = erroDoNomeDoItem(para);
                                if (erro) {
                                  setErroDoNome({ itemId: item.id, texto: erro });
                                  fecharEMover(celula, d);
                                  return;
                                }
                                const gravado = errata.nomeSalvoDe(item.id) ?? item.item;
                                const geradas = ppsDoNomePorLinha.get(item.id)?.geradas ?? [];
                                if (geradas.length > 0 && para !== gravado.trim()) {
                                  setAberta(null);
                                  setNomeComPP({ itemId: item.id, de: gravado, para, geradas });
                                  return;
                                }
                                errata.editarNome(item.id, para);
                                fecharEMover(celula, d);
                              }}
                              onCancelar={() => setAberta(null)}
                              className={ERRATA.inputNome}
                              ariaLabel={errata.ehNova(item.id) ? "Descrição do item novo" : "Nome do item"}
                            />
                          </td>
                        ) : (
                          <CelulaJob
                            nav={nav("item")}
                            moldura={moldura("item")}
                            className={cn("pl-[30px]", classeNeutra)}
                            alca={
                              organizando ? (
                                <AlcaDaLinha
                                  rotulo={item.item || "o item"}
                                  onPointerDown={(e) =>
                                    arrasto.iniciar(e, {
                                      id: item.id,
                                      grupoId: grupo.id,
                                      rotulo: item.item || "Item sem nome",
                                      tipo: item.tipo_custo,
                                      detalhe: formatCurrency(Number(item.total_orcado ?? 0), moeda),
                                    })
                                  }
                                />
                              ) : undefined
                            }
                          >
                            <div className="flex min-w-0 items-center gap-1.5">
                              {/* A seta da linha com PP (decisão 208): fica no
                                  recuo à esquerda do nome, onde a alça da
                                  errata mora — e na errata ela some. */}
                              {!editando && lancamentosDaLinha > 0 && (
                                <button
                                  type="button"
                                  aria-expanded={ppsAbertas}
                                  aria-label={`${ppsAbertas ? "Fechar" : "Abrir"} as PPs de ${item.item || "o item"}`}
                                  title={`${ppsAbertas ? "Fechar" : "Abrir"} ${
                                    socioDaLinha.length > 0
                                      ? "os custos"
                                      : ppsDaLinha.length === 1 ? "a PP" : `as ${ppsDaLinha.length} PPs`
                                  } desta linha`}
                                  // A célula seleciona no mousedown: a seta
                                  // não pode virar seleção.
                                  onMouseDown={(e) => e.stopPropagation()}
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setPpsAbertasNaLinha((m) => ({ ...m, [item.id]: !ppsAbertas }));
                                  }}
                                  className="-ml-[24px] flex h-5 w-5 flex-none items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
                                >
                                  <ChevronRight
                                    className={cn("h-3.5 w-3.5 transition-transform motion-reduce:transition-none", ppsAbertas && "rotate-90")}
                                  />
                                </button>
                              )}
                              {editando && motivoDaTrava && (
                                <Lock
                                  className="h-3 w-3 flex-none text-muted-foreground"
                                  aria-label={motivoDaTrava}
                                >
                                  <title>{motivoDaTrava}</title>
                                </Lock>
                              )}
                              {item.item ? (
                                <TruncateTooltip text={item.item} />
                              ) : (
                                <span className="text-muted-foreground">
                                  {editando && errata?.ehNova(item.id)
                                    ? "Descrição do item"
                                    : "—"}
                                </span>
                              )}
                              {/* Decisão 252: o nome novo da errata, com o
                                  gravado na dica. */}
                              {editando && !semSeloDeNome && errata?.nomeSalvoDe(item.id) != null && (
                                <span
                                  title={`Era ${errata.nomeSalvoDe(item.id)}`}
                                  className={cn(ERRATA.tagAlterada, "flex-none")}
                                >
                                  renomeado
                                </span>
                              )}
                              {editando &&
                                modoDaEdicao === "errata" &&
                                !item.cancelada_em &&
                                (ppsDoNomePorLinha.get(item.id)?.enviadas.length ?? 0) > 0 &&
                                aberta === null &&
                                selecao.estaSelecionada(item.id, "item") && (
                                  <span
                                    title="O nome não muda: a linha tem PP enviada ao financeiro."
                                    className="flex flex-none items-center gap-1 text-[11px] text-muted-foreground"
                                  >
                                    <Lock className="h-3 w-3" aria-hidden />
                                    nome travado
                                  </span>
                                )}
                              {erroDoNome?.itemId === item.id && (
                                <span className="flex-none text-[11px] font-medium text-california-red">
                                  {erroDoNome.texto}
                                </span>
                              )}
                              {/* Decisão 259: a pastilha "só realizado" só
                                  na edição — na leitura, o vermelho da linha
                                  basta. Vale para toda Planilha Interna. */}
                              {item.linha_vermelha && editando && (
                                <span className={cn(ERRATA.tagVermelha, "flex-none")}>
                                  só realizado
                                </span>
                              )}
                              {(() => {
                                // Decisão 259: o relógio vermelho da linha com
                                // PP de pagamento atrasado (ou da linha
                                // vermelha criada na liberação). A linha não
                                // fica vermelha.
                                const titulo =
                                  soLinhaVermelha && editando && errata?.ehNova(item.id) && liberacaoAbertaPA
                                    ? `Linha vermelha do pagamento atrasado · competência ${competenciaLonga(liberacaoAbertaPA.trimestre, liberacaoAbertaPA.ano)}`
                                    : tituloDoAtrasoDaLinha(item, ppsDaLinha);
                                return titulo ? <RelogioDaLinhaAtrasada titulo={titulo} /> : null;
                              })()}
                              {item.cancelada_em && (
                                <span
                                  title={MOTIVO_CANCELADA}
                                  className={cn(ERRATA.tagCancelada, "flex-none")}
                                >
                                  cancelada
                                </span>
                              )}
                              {seloDaLinha?.(item.id)}
                            </div>
                          </CelulaJob>
                        )}

                        {/* Tipo — lista, como na planilha do orçamento:
                            escolher grava e FICA na célula. */}
                        {abertaAqui("tipo_custo") && errata ? (
                          <td className={cn("px-1.5 align-middle", classeNeutra)}>
                            <Select
                              value={item.tipo_custo}
                              defaultOpen
                              onValueChange={(v) =>
                                errata.editarTipo(
                                  item.id,
                                  v as ItemPlanilhaJob["tipo_custo"],
                                )
                              }
                              onOpenChange={(o) => {
                                if (!o) fecharCelula(item.id, "tipo_custo");
                              }}
                            >
                              <SelectTrigger
                                className={cn(CAMPO_LISTA, "justify-between gap-1 py-0")}
                                aria-label={`Tipo de custo de ${item.item || "item novo"}`}
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent
                                onKeyDown={(e) => {
                                  if (e.key !== "Tab") return;
                                  e.preventDefault();
                                  fecharEMover(
                                    { linhaId: item.id, coluna: "tipo_custo" },
                                    e.shiftKey ? "anterior" : "proxima",
                                  );
                                }}
                              >
                                {/* Na linha com PP, só os tipos com PP
                                    (revisão da decisão 115, 28/10/2026). */}
                                {(travaDoTipoDaLinha?.tipo === "so_com_pp"
                                  ? TIPOS_CALHA_PP
                                  : TIPOS_CUSTO
                                )
                                  // Decisão 259: a linha vermelha nova do job
                                  // fechado e já faturado não aceita AR.
                                  // Decisão 335: nem a do job enviado para
                                  // faturamento (sem liberação aberta).
                                  .filter(
                                    (t) =>
                                      !(
                                        soLinhaVermelha &&
                                        (!liberacaoAbertaPA || pagamentosAtrasados?.jaFaturado) &&
                                        t === "AR"
                                      ),
                                  )
                                  // Decisão 287: na tradicional da mídia,
                                  // só A, A · Repasse, B e D.
                                  .filter((t) => !errata?.midiaTradicional || TIPOS_DA_MIDIA_TRADICIONAL.includes(t))
                                  .map((t) => (
                                    <SelectItem key={t} value={t}>
                                      {t}
                                    </SelectItem>
                                  ))}
                              </SelectContent>
                            </Select>
                          </td>
                        ) : (
                          <CelulaJob
                            nav={nav("tipo_custo")}
                            moldura={moldura("tipo_custo")}
                            className={classeNeutra}
                            // Por que o tipo desta linha não abre, ou abre só
                            // entre os tipos com PP (revisão da decisão 115;
                            // na errata desde a 238).
                            title={
                              editando
                                ? (motivoDaTrava ??
                                  (travaDoTipoDaLinha?.tipo === "travado"
                                    ? motivoDoTipoTravado(travaDoTipoDaLinha.lancamento)
                                    : travaDoTipoDaLinha?.tipo === "so_com_pp"
                                      ? motivoDoTipoSoComPP(travaDoTipoDaLinha.lancamento)
                                      : undefined))
                                : undefined
                            }
                          >
                            <Badge variant="outline">{item.tipo_custo}</Badge>
                          </CelulaJob>
                        )}

                        <CelulaJob
                          nav={nav("categoria_id")}
                          moldura={moldura("categoria_id")}
                          className={classeNeutra}
                        >
                          {categoria ? (
                            <span className="inline-flex max-w-full items-center truncate rounded-full border border-border bg-muted px-2 py-0.5 text-[10.5px] font-medium text-foreground">
                              {categoria}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </CelulaJob>

                        {/* ORÇADO — o único bloco que o modo errata abre.
                            Escondido pelo menu, sai inteiro — a errata
                            liga o bloco de volta ao entrar. */}
                        {orcadoVisivel && (
                          <>
                            {celulaOrcado("unitario", "valor_unitario_orcado", ORCADO.celulaAbre)}
                            {celulaOrcado("quantidade", "quantidade_orcada", ORCADO.celulaMeio)}
                            {celulaOrcado("diasMeses", "dias_meses_orcado", ORCADO.celulaMeio)}
                            {moedaEstrangeira && (
                              <CelulaJob
                                nav={nav(COLUNA_MOEDA)}
                                moldura={moldura(COLUNA_MOEDA)}
                                className={cn(
                                  "text-right font-mono whitespace-nowrap",
                                  item.linha_vermelha
                                    ? ERRATA.celulaVermelhaApagada
                                    : ORCADO.celulaMeio,
                                )}
                              >
                                {naMoedaEstrangeira(
                                  Number(item.total_orcado ?? 0),
                                  moedaEstrangeira,
                                )}
                              </CelulaJob>
                            )}
                            <CelulaJob
                              nav={nav("total_orcado")}
                              moldura={moldura("total_orcado")}
                              className={cn(
                                "text-right font-mono font-semibold whitespace-nowrap",
                                item.linha_vermelha
                                  ? ERRATA.celulaVermelhaApagada
                                  : ORCADO.celulaTotal,
                              )}
                            >
                              {formatCurrency(Number(item.total_orcado ?? 0), moeda)}
                            </CelulaJob>
                          </>
                        )}

                        {/* Planejado — leitura, salvo na errata, em que
                            ele abre para a linha cujo orçado mudou
                            (decisão 054). */}
                        {celulaOrcado("planUnitario", "valor_unitario_planejado", PLANEJADO.celulaAbre)}
                        {celulaOrcado("planQuantidade", "quantidade_planejada", PLANEJADO.celulaMeio)}
                        {celulaOrcado("planDiasMeses", "dias_meses_planejado", PLANEJADO.celulaMeio)}
                        <CelulaTotalComBv
                          acimaDoOrcado={acimaDoOrcado(blocos.planejado.bruto, Number(item.total_orcado))}
                          corAlerta={NUMEROS_PLANILHA.excedente}
                          bloco={blocos.planejado}
                          visao={visao}
                          moeda={moeda}
                          // Com a rentabilidade ligada o Total ganha o fio
                          // de 1px à direita: ele deixou de fechar o bloco.
                          className={cn(
                            rentabPlanejadaVisivel && PLANEJADO.celulaMeio,
                            PLANEJADO.celulaTotal,
                          )}
                          cor={NUMEROS_PLANILHA.detalhe}
                          corRotulo={NUMEROS_PLANILHA.detalhe}
                          nav={nav("total_planejado")}
                          moldura={moldura("total_planejado")}
                        />
                        {rentabPlanejadaVisivel && (
                          <CelulasRentabilidade
                            bloco={PLANEJADO}
                            linha="item"
                            orcado={blocos.orcadoRentabilidadePlanejada}
                            custo={valorNaVisao(blocos.planejado, visao)}
                            temCusto={blocos.planejado.bruto > 0}
                            moeda={moeda}
                            selecao={selecao}
                            linhaId={item.id}
                            colunas={["rentab_plan_valor", "rentab_plan_pct"]}
                          />
                        )}

                        {/* Realizado — leitura. Em item que gera PP, a
                            quebra descreve as PPs emitidas; em A e D, que
                            não geram PP, ela espelha o orçado. */}
                        <CelulaLeitura
                          valor={
                            quebraDasPPs
                              ? Number(realizadoDoItem?.valor_unitario_realizado ?? 0)
                              : Number(item.valor_unitario_orcado ?? 0)
                          }
                          formato="moeda"
                          moeda={moeda}
                          className={cn("font-mono", REALIZADO.celulaAbre)}
                          nav={nav("valor_unitario_realizado")}
                          moldura={moldura("valor_unitario_realizado")}
                        />
                        <CelulaLeitura
                          valor={
                            quebraDasPPs
                              ? Number(realizadoDoItem?.quantidade_realizada ?? 0)
                              : Number(item.quantidade_orcada ?? 0)
                          }
                          className={REALIZADO.celulaMeio}
                          nav={nav("quantidade_realizada")}
                          moldura={moldura("quantidade_realizada")}
                        />
                        <CelulaLeitura
                          valor={
                            quebraDasPPs
                              ? Number(realizadoDoItem?.dias_meses_realizado ?? 0)
                              : Number(item.dias_meses_orcado ?? 0)
                          }
                          className={REALIZADO.celulaMeio}
                          nav={nav("dias_meses_realizado")}
                          moldura={moldura("dias_meses_realizado")}
                        />
                        <CelulaTotalComBv
                          acimaDoOrcado={acimaDoOrcado(blocos.realizado.bruto, Number(item.total_orcado))}
                          bloco={blocos.realizado}
                          visao={visao}
                          moeda={moeda}
                          className={cn(
                            rentabRealizadaVisivel && REALIZADO.celulaMeio,
                            REALIZADO.celulaTotal,
                          )}
                          cor={NUMEROS_PLANILHA.detalhe}
                          corRotulo={NUMEROS_PLANILHA.detalhe}
                          nav={nav("total_realizado")}
                          moldura={moldura("total_realizado")}
                        />
                        {/* Item sem PP emitida ainda não tem rentabilidade
                            realizada: travessão, e não zero. */}
                        {rentabRealizadaVisivel && (
                          <CelulasRentabilidade
                            bloco={REALIZADO}
                            linha="item"
                            orcado={blocos.orcadoRentabilidade}
                            custo={valorNaVisao(blocos.realizado, visao)}
                            temCusto={blocos.realizado.bruto > 0}
                            moeda={moeda}
                            selecao={selecao}
                            linhaId={item.id}
                            colunas={["rentab_real_valor", "rentab_real_pct"]}
                          />
                        )}
                      </tr>
                      {ppsAbertas && (
                        <SublinhasDasPPs
                          pps={ppsDaLinha}
                          pagos={pagosDasPPs}
                          producao={!vistaDoFinanceiro}
                          doSocio={socioDaLinha}
                          moeda={moeda}
                          colunas={colunas}
                          // O painel das PPs é o da calha: só onde ela o
                          // oferece. No financeiro a sublinha é só leitura.
                          onAbrirPainel={
                            podeGerarPP &&
                            realizadoDoItem &&
                            !item.em_save &&
                            tipoGeraDesembolso(item.tipo_custo)
                              ? () => abrirPainel(realizadoDoItem.id)
                              : null
                          }
                        />
                      )}
                      </React.Fragment>
                    );
                  })}

                  {/* Os dois jeitos de criar linha, no pé do grupo.
                      "Novo item" é a linha de sempre: tem orçado e
                      planejado e entra na conta (o planejado abre desde
                      15/10/2026, volta atrás da decisão 151). "Linha vermelha" é a
                      outra coisa — ela nasce sem orçado e sem planejado e
                      só recebe realizado, por PP. É o custo que o
                      orçamento não previu e que alguém precisa pedir
                      mesmo assim.

                      Criar item normal fica atrás de acesso; criar linha
                      vermelha, não. */}
                  {abertoAqui && editando && errata && modoDaEdicao === "errata" && (
                    <tr className="border-b border-border">
                      <td
                        colSpan={totalDeColunasJob(colunas)}
                        className={ERRATA.linhaAcao}
                      >
                        <div className="flex flex-wrap items-center gap-2 pl-[18px]">
                          {podeEditarLinhas && (
                            <button
                              type="button"
                              onClick={() => abrirLinhaNova(grupo.id, false)}
                              className={ERRATA.botaoNovoItem}
                            >
                              <Plus className="h-3.5 w-3.5" />
                              Novo item
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => abrirLinhaNova(grupo.id, true)}
                            className={ERRATA.botaoLinhaVermelha}
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Linha vermelha
                          </button>
                          {fecharSaldo?.grupoDoBotao === grupo.id && (
                            <button
                              type="button"
                              title="Cria uma linha com a diferença para o orçado voltar ao de antes, ou para chegar a um novo faturamento previsto."
                              onClick={fecharSaldo.onLinhaNova}
                              className={ERRATA.botaoFecharSaldo}
                            >
                              <Plus className="h-3.5 w-3.5" />
                              Fechar saldo
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}

            {/* "Novo grupo" na errata — depois do último grupo e antes do
                total, que é onde o grupo novo vai nascer. Mesma linha
                tracejada da planilha do orçamento. */}
            {organizando && errata && (
              <tr>
                <td colSpan={totalDeColunasJob(colunas)} className={LINHA_NOVO_GRUPO}>
                  <div className="flex items-center gap-2.5">
                    <NovoGrupoNaErrata
                      onCriar={(nome) => {
                        const r = errata.criarGrupo(nome, mesDoTrecho);
                        return r.ok ? null : r.erro;
                      }}
                    />
                    <span className="text-[11px] text-muted-foreground">
                      o grupo novo entra aqui, no fim da ordem
                    </span>
                  </div>
                </td>
              </tr>
            )}
          </tbody>

          <tfoot>
            {/* O pé da tabela repete a forma da linha de grupo: subtotal
                alinhado à coluna Total e a rentabilidade no vão. Antes
                eram DUAS linhas por card — uma de subtotal e outra só de
                "Rentabilidade" —, e elas viravam quatro na tela com dois
                agrupamentos. */}
            <tr>
              <td
                colSpan={colunasDoRotuloJob(colunas)}
                className={LINHA_TOTAL_ROTULO}
              >
                {rotuloDoTotal}
              </td>

              {orcadoVisivel && (
                <>
                  <td colSpan={3} className={ORCADO.subtotalVazio} />
                  {moedaEstrangeira && (
                    <td
                      className={cn(
                        "px-3 py-2 text-right whitespace-nowrap font-mono text-[13px] font-bold",
                        ORCADO.subtotalValor,
                      )}
                    >
                      {naMoedaEstrangeira(totais.orcado, moedaEstrangeira)}
                    </td>
                  )}
                  <td
                    className={cn(
                      "px-3 py-2 text-right whitespace-nowrap font-mono text-[13px] font-bold",
                      ORCADO.subtotalValor,
                    )}
                  >
                    {formatCurrency(totais.orcado, moeda)}
                  </td>
                </>
              )}

              <td
                colSpan={3}
                className={cn("overflow-hidden px-3 py-2 text-right", PLANEJADO.subtotalVazio)}
              >
                {!rentabPlanejadaVisivel && (
                  <RentabilidadeNoVao
                    orcado={totais.orcadoRentabilidadePlanejada}
                    custo={valorNaVisao(totais.planejado, visao)}
                    moeda={moeda}
                    corRotulo={PLANEJADO.textoSuave}
                  />
                )}
              </td>
              <td
                className={cn(
                  "px-3 py-2 text-right whitespace-nowrap",
                  PLANEJADO.subtotalValor,
                )}
              >
                <div className="flex flex-col items-end">
                  <span className={cn("font-mono text-[13px] font-bold", acimaDoOrcado(totais.planejado.bruto, totais.orcado) && NUMEROS_PLANILHA.excedente)}>
                    {formatCurrency(valorNaVisao(totais.planejado, visao), moeda)}
                  </span>
                  {/* A soma dos BVs de todos os itens da planilha — foi o
                      que substituiu as pílulas de "BV do grupo" do design
                      3b. */}
                  {visao === "liquido" && (
                    <SubLinhaBv
                      deducao={totais.planejado.deducaoBv}
                      formatar={fmt}
                      cor={NUMEROS_PLANILHA.detalhe}
                      corRotulo={NUMEROS_PLANILHA.detalhe}
                    />
                  )}
                </div>
              </td>
              {rentabPlanejadaVisivel && (
                <CelulasRentabilidade
                  bloco={PLANEJADO}
                  linha="total"
                  orcado={totais.orcadoRentabilidadePlanejada}
                  custo={valorNaVisao(totais.planejado, visao)}
                  temCusto={totais.planejado.bruto > 0}
                  moeda={moeda}
                />
              )}

              <td
                colSpan={3}
                className={cn("overflow-hidden px-3 py-2 text-right", REALIZADO.subtotalVazio)}
              >
                {!rentabRealizadaVisivel && (
                  <RentabilidadeNoVao
                    orcado={totais.orcadoRentabilidade}
                    custo={valorNaVisao(totais.realizado, visao)}
                    moeda={moeda}
                    corRotulo={REALIZADO.textoSuave}
                  />
                )}
              </td>
              <td
                className={cn(
                  "px-3 py-2 text-right whitespace-nowrap",
                  REALIZADO.subtotalValor,
                )}
              >
                <div className="flex flex-col items-end">
                  <span className={cn("font-mono text-[13px] font-bold", acimaDoOrcado(totais.realizado.bruto, totais.orcado) && NUMEROS_PLANILHA.excedente)}>
                    {totais.realizado.bruto > 0
                      ? formatCurrency(valorNaVisao(totais.realizado, visao), moeda)
                      : "—"}
                  </span>
                  {visao === "liquido" && (
                    <SubLinhaBv
                      deducao={totais.realizado.deducaoBv}
                      formatar={fmt}
                      cor={NUMEROS_PLANILHA.detalhe}
                      corRotulo={NUMEROS_PLANILHA.detalhe}
                    />
                  )}
                </div>
              </td>
              {rentabRealizadaVisivel && (
                <CelulasRentabilidade
                  bloco={REALIZADO}
                  linha="total"
                  orcado={realizadaDaPlanilha.orcado}
                  custo={realizadaDaPlanilha.custo}
                  temCusto={realizadaDaPlanilha.temCusto}
                  parcial={realizadaDaPlanilha.parcial}
                  moeda={moeda}
                />
              )}
            </tr>
          </tfoot>
        </table>
      </div>

      {/* A calha — fora do frame da tabela, ao lado das linhas. Cada
          pílula é presa à posição MEDIDA da linha que ela acompanha:
          numa tabela só, as linhas têm alturas diferentes e altura
          chutada acumularia erro a cada grupo.

          Job encerrado não some com a calha: os BVs já lançados seguem
          consultáveis, como na tela de Orçamentos. Só o que é ação
          (gerar PP, lançar BV novo) é que desaparece. */}
      {(editando ||
        podeAcoes ||
        podeGerarPP ||
        (!preAbertura && todosOsItens.some((i) => bvsPorItem[i.id]))) && (
        <Calha className={cn("pointer-events-none absolute left-full top-0 ml-2.5", LARGURA_CALHA)}>
          {grupos.map((grupo) =>
            estaAberto(grupo.id)
              ? grupo.itens.map((item) => {
                  // No modo errata a calha troca de assunto: BV e PP são
                  // ações sobre a linha como ela está, e ela está sendo
                  // reescrita. O que cabe ali é cancelar (decisão 151 — a
                  // linha nova desta errata, que ainda não existe, sai).
                  if (editando) {
                    // Decisão 259: no job fechado e liberado, a linha vermelha
                    // nova tem o remover, como na errata; as outras, nada.
                    if (!errata || (!podeEditarLinhas && !(soLinhaVermelha && errata.ehNova(item.id)))) return null;
                    // Cancelada numa errata anterior: não volta, e não há
                    // o que oferecer além de dizer que ela está fora.
                    if (item.cancelada_em && !errata.estaCancelada(item.id)) {
                      return (
                        <LinhaDaCalha
                          key={item.id}
                          posicao={posicoesCalha[`i:${item.id}`]}
                        >
                          <div
                            title={MOTIVO_CANCELADA}
                            className={cn(
                              "pointer-events-auto flex items-center text-[11px] font-medium text-muted-foreground",
                              ALTURA_LINHA,
                            )}
                          >
                            Cancelada
                          </div>
                        </LinhaDaCalha>
                      );
                    }
                    // Linha com save não se remove — `barrarRemocao`, em
                    // `actions-errata.ts`, recusa no servidor porque o
                    // `on delete cascade` de `saves_consumos` devolveria
                    // crédito ao job de origem em silêncio. Oferecer o
                    // botão fazia o usuário montar a errata inteira,
                    // escrever a descrição e só então tomar o erro — com
                    // a linha já sumida da tabela e sem desfazer
                    // (31/08/2026). O gate é o mesmo dos dois lados.
                    //
                    // Desde a decisão 099 o pedido aguardando e a recusa
                    // ainda não retirada também travam.
                    const motivoSave = motivoDeNaoRemover(
                      item,
                      savePorItem?.[item.id],
                    );
                    const travadaPorSave = motivoSave !== null;
                    // Linha com PP, de qualquer situação fora de cancelada,
                    // não se cancela (`barrarCancelamento`, no servidor;
                    // 28/10/2026). A trava da linha inteira (decisão 040
                    // §1) saiu com a 238: a PP não impede mais corrigir.
                    const comPPGerada =
                      (ppsPorItemId.get(realizadosMap.get(item.id)?.id ?? "") ?? []).length > 0;
                    const motivoDaTrava = comPPGerada
                      ? MOTIVO_CANCELAR_COM_PP
                      : motivoSave;
                    const nova = errata.ehNova(item.id);
                    const cancelada = errata.estaCancelada(item.id);
                    return (
                      <LinhaDaCalha
                        key={item.id}
                        posicao={posicoesCalha[`i:${item.id}`]}
                      >
                        <div
                          className={cn(
                            "pointer-events-auto flex items-center",
                            ALTURA_LINHA,
                          )}
                        >
                          <AcoesDaLinha
                            nome={item.item || "linha nova"}
                            nova={nova}
                            cancelada={cancelada}
                            cancelarTravadoPor={travadaPorSave || comPPGerada ? motivoDaTrava : null}
                            fecharSaldo={
                              fecharSaldo
                                ? {
                                    travadoPor: item.linha_vermelha
                                      ? "Linha vermelha não tem orçado para ajustar."
                                      : travadaPorSave
                                        ? "Linha com save não muda de valor."
                                        : null,
                                    onAbrir: () => fecharSaldo.onLinha(item),
                                  }
                                : null
                            }
                            save={
                              onAbrirSave && !item.linha_vermelha
                                ? {
                                    definido: linhaTocaSave(savePorItemNaTela?.[item.id] ?? SAVE_VAZIO),
                                    onAbrir: () => onAbrirSave(item),
                                  }
                                : null
                            }
                            onRemover={() => errata.remover(item.id)}
                            onReativar={() => errata.reativar(item.id)}
                          />
                        </div>
                      </LinhaDaCalha>
                    );
                  }

                  // Linha cancelada (decisão 151): sem PP nem BV.
                  if (item.cancelada_em) {
                    return (
                      <LinhaDaCalha
                        key={item.id}
                        posicao={posicoesCalha[`i:${item.id}`]}
                      >
                        <div
                          title={MOTIVO_CANCELADA}
                          className={cn(
                            "pointer-events-auto flex items-center text-[11px] font-medium text-muted-foreground",
                            ALTURA_LINHA,
                          )}
                        >
                          Cancelada
                        </div>
                      </LinhaDaCalha>
                    );
                  }

                  // ---- BV: tipos A, AR e D ----
                  const bvsDaLinha = bvsPorItem[item.id] ?? [];
                  // Sem BV num job congelado não há o que consultar — a
                  // vaga fica vazia para não desalinhar as de baixo.
                  // Linha em save não tem fornecedor neste job: sem BV a
                  // negociar e sem PP a emitir (decisão 028 §9). Os dois
                  // lados já são recusados no banco — aqui a calha nem
                  // oferece (e, desde a decisão 099, nem na linha com save
                  // aguardando ou recusado: ver mais abaixo).
                  const emSave = item.em_save === true;
                  // Linha nascida de errata não tem item na versão
                  // aprovada — e, desde a decisão 073, isso deixou de
                  // importar: ela se endereça pela própria cópia. Quem
                  // decide continua sendo o TIPO DE CUSTO, que é o que
                  // define haver comissão a negociar.
                  const mostraBv =
                    !emSave &&
                    aceitaBV(item.tipo_custo) &&
                    (podeAcoes || (!preAbertura && bvsDaLinha.length > 0));
                  // Com vários BVs na linha (decisão 062), um confirmado
                  // não fecha a porta: o que trava a calha é o job não
                  // aceitar ações. Cada BV se defende sozinho lá dentro.
                  const travado = !podeAcoes;

                  // ---- PP: tipos de calha PP (AR, B, C, F, FI) ----
                  // Job congelado não gera nem consulta PP na planilha: a
                  // aba de Pedidos de Produção é quem guarda o histórico.
                  const realizado = realizadosMap.get(item.id);
                  const realizadoId = realizado?.id ?? "";
                  const ppsDoItem = ppsPorItemId.get(realizadoId) ?? [];

                  // Linha que GERA save — inclusive a que aguarda o
                  // financeiro e a recusada ainda não retirada (decisão
                  // 099): sem BV e sem PP na calha, como a linha em save
                  // sempre foi (e como o protótipo aprovado mostra). O banco
                  // recusa os dois de qualquer jeito.
                  if (motivoSemPPeBV(item, savePorItem?.[item.id])) return null;

                  return (
                    <LinhaDaCalha
                      key={item.id}
                      posicao={posicoesCalha[`i:${item.id}`]}
                    >
                      <CalhaLinha
                        altura={ALTURA_LINHA}
                        bv={
                          mostraBv
                            ? acaoBv({
                                temBv: bvsDaLinha.length > 0,
                                itemNome: item.item,
                                somenteLeitura: travado,
                                onClick: () => setBvAberto(item),
                              })
                            : null
                        }
                        pp={
                          podeGerarPP && !emSave && tipoGeraDesembolso(item.tipo_custo)
                            ? {
                                itemRealizadoId: realizadoId,
                                pedidos: ppsDoItem,
                                // PPs geradas e não enviadas: o círculo
                                // vermelho do chip (02/09/2026).
                                pendentes: contarPendentes(ppsDoItem),
                                // ✓ verde: ninguém gera mais PP daqui
                                // (decisão 052). Convive com o círculo
                                // vermelho das pendências de envio.
                                concluido:
                                  realizado?.pps_concluidas_em != null,
                                otimista:
                                  ppsDoItem.length > 0
                                    ? null
                                    : ppsOtimistas.get(realizadoId) ?? null,
                                onAbrirPainel: abrirPainel,
                                // Decisão 259: o AR do job fechado e já
                                // faturado não recebe pagamento atrasado —
                                // o "Gerar PP" fica travado, com o motivo.
                                travadaPor: motivoSemPPAtrasada(item.tipo_custo),
                              }
                            : null
                        }
                      />
                    </LinhaDaCalha>
                  );
                })
              : null,
          )}
        </Calha>
      )}
      </div>

      {(podeAcoes || podeGerarPP || temRentab) && grupos.some((g) => estaAberto(g.id)) && (
        <div className="flex flex-col gap-1 rounded-b-2xl border-t border-border bg-muted/40 px-6 py-3">
          {(podeAcoes || podeGerarPP) && (
            <span className="text-[11px] text-muted-foreground">
              O Realizado não é digitado: ele é a soma dos Pedidos de Produção
              do item, da geração ao pagamento — só a PP cancelada sai da conta.
              {socioDoJob && ` Neste job, soma também os custos pagos pela ${socioDoJob}.`}
              {" "}Em custo <strong>A</strong> e <strong>D</strong>, que não geram
              PP, ele espelha o Orçado.
            </span>
          )}
          {temRentab && (
            <span className="text-[11px] text-muted-foreground">
              Rentabilidade = Orçado − custo, em R$ e % do orçado. Item sem PP
              emitida ainda não tem rentabilidade realizada; no grupo e no
              total, a realizada marcada com <strong>*</strong> conta só os
              itens que já têm PP.
            </span>
          )}
        </div>
      )}
      </>
      )}

      {(() => {
        const itemAtual = todosOsItens.find(
          (i) => (realizadosMap.get(i.id)?.id ?? "") === itemIdAtual,
        );
        // A linha de mídia não tem "item": o nome vem de quem a desenha.
        const nomeDoItemAtual =
          itemAtual && nomeDaLinhaMidia ? nomeDaLinhaMidia(itemAtual.id) : (itemAtual?.item ?? "");
        // A referência do painel e do formulário é o PLANEJADO do item
        // (02/09/2026, decisão 039). Era o orçado; antes disso, o
        // realizado — que É a soma das PPs e se limitaria sozinho.
        const planejadoAtual = itemAtual
          ? Number(itemAtual.total_planejado ?? 0)
          : 0;
        // Decomposição do planejado — referência do cartão do formulário
        // de PP, que mostra "R$ Unit. × QT × D/M" de onde os campos vêm.
        const unitarioPlanejado = itemAtual
          ? Number(itemAtual.valor_unitario_planejado ?? 0)
          : 0;
        const quantidadePlanejada = itemAtual
          ? Number(itemAtual.quantidade_planejada ?? 0)
          : 0;
        const dmPlanejado = itemAtual
          ? Number(itemAtual.dias_meses_planejado ?? 0)
          : 0;
        const ppsDoItem = itemIdAtual
          ? (ppsPorItemId.get(itemIdAtual) ?? [])
          : [];
        // Decisão 153: as PPs a emitir do item, fora do realizado.
        const aEmitirDoItem = itemIdAtual ? (aEmitirPorItemId.get(itemIdAtual) ?? []) : [];
        // Toda PP do item que não foi cancelada — a gerada inclusive
        // (decisão 074). É o mesmo número que o realizado da linha.
        const emPPs = somaDasPPsNaoCanceladas(ppsDoItem);
        // O marco "todas as PPs deste item já foram geradas" mora na
        // âncora do realizado (decisão 052).
        const realizadoAtual = itemAtual
          ? realizadosMap.get(itemAtual.id)
          : undefined;
        const itemConcluido = realizadoAtual?.pps_concluidas_em != null;
        const concluidoPorNome =
          responsaveis.find((r) => r.id === realizadoAtual?.pps_concluidas_por)
            ?.nome ?? null;
        const concluidoEmLabel = realizadoAtual?.pps_concluidas_em
          ? new Date(realizadoAtual.pps_concluidas_em).toLocaleDateString(
              "pt-BR",
            )
          : null;

        // As portas do ENVIO num texto só, para o painel do item: a
        // pré-abertura (decisão 153: ali só PP a emitir) e o papel. A errata
        // não trava mais o envio (decisão 238).
        const envioBloqueadoPor = preAbertura
          ? textoAguardaAbertura(statusDoJob) ??
            "O financeiro ainda não abriu este job: por enquanto, só PPs a emitir."
          : !papelEnviaPP
            ? "Só o GP envia PP ao financeiro. Confira os documentos e deixe a PP pronta para envio: o GP a envia pela aba Pedidos de Produção."
            : null;

        return (
          <>
            <PainelPPsItem
              open={painelOpen}
              onOpenChange={setPainelOpen}
              itemNome={nomeDoItemAtual}
              grupoNome={
                itemAtual ? grupoDoItem.get(itemAtual.id) ?? "" : ""
              }
              moeda={moeda}
              totalPlanejado={planejadoAtual}
              unitarioPlanejado={unitarioPlanejado}
              quantidadePlanejada={quantidadePlanejada}
              dmPlanejado={dmPlanejado}
              pps={ppsDoItem.map((pp) => ({
                id: pp.id,
                codigo: pp.codigo,
                status: pp.status,
                fornecedorNome: nomeContraparteBRPP({
                  verba_producao: pp.verba_producao,
                  tipo_verba: pp.tipo_verba,
                  verba_titular_nome: pp.verba_titular_nome,
                  fornecedor: pp.fornecedor_id ? { nome: nomeDoFornecedor(fornecedores, pp.fornecedor_id) } : null,
                  cartao_corporativo: pp.cartao_corporativo,
                  cartao_plataforma: pp.cartao_plataforma,
                  responsavel: pp.responsavel,
                }) || nomeDoFornecedor(fornecedores, pp.fornecedor_id ?? ""),
                nomeDoArquivo: nomeDoArquivoDaPP(
                  pp.codigo,
                  quemVaiNoNomeDoArquivo({
                    ...pp,
                    fornecedor_nome: pp.fornecedor_id ? nomeDoFornecedor(fornecedores, pp.fornecedor_id) : null,
                  }),
                ),
                valorUnitario: Number(pp.valor_unitario ?? 0),
                quantidade: Number(pp.quantidade ?? 0),
                diasMeses: Number(pp.dias_meses ?? 0),
                valor: Number(pp.valor ?? 0),
                verbaProducao: pp.verba_producao === true,
                reembolsoTipo: pp.tipo_verba === "reembolso" ? (pp.reembolso_tipo ?? "despesas") : null,
                temAnexo: (pp.anexos ?? []).length > 0,
                situacaoVerba: situacaoDaVerba(pp),
                // Decisão 257: o dia do pagamento, embaixo do selo.
                pagoEm: pp.status === "pago" ? (pp.pago_em ?? null) : null,
                prestacao: pp.prestacao,
                devolucao: pp.devolucao,
                podePrestarContas: ppsQuePossoPrestarContas.includes(pp.id),
                situacaoMidia: situacaoMidiaDaPP(pp, midiaSystem),
                fornecedorId: pp.fornecedor_id ?? null,
                empresaId: pp.empresa_id,
                estabelecimentoId: pp.estabelecimento_id ?? null,
                prazoPagamento: pp.prazo_pagamento,
                geradaEm: pp.created_at,
                urgente: pp.urgente === true,
                condicaoNegociada: pp.condicao_negociada === true,
                servico: pp.servico,
                anexos: pp.anexos,
                substitui: pp.substitui,
                motivoRejeicao: pp.motivo_rejeicao ?? null,
                prontaParaEnvioEm: pp.pronta_para_envio_em,
                prontaParaEnvioPorNome: pp.pronta_para_envio_por_nome,
                pagaPeloAnexo: meioPeloAnexo(pp.pagamento_fora_do_cadastro?.meio),
                foraDoCadastro: Boolean(pp.pagamento_fora_do_cadastro?.meio),
                cartaoCorporativo: pp.cartao_corporativo === true,
                // Decisão 259: a marca da PP de pagamento atrasado.
                pagamentoAtrasado: pp.pagamento_atrasado,
              }))}
              // Decisão 259: o job fechado com os pagamentos atrasados
              // liberados — o "Nova PP de pagamento atrasado", sem o Marcar
              // e sem reabrir o item.
              pagamentoAtrasado={liberacaoAbertaPA}
              aEmitir={aEmitirDoItem}
              comiteDaPP={comiteDaPP}
              totalOrcado={Number(itemAtual?.total_orcado ?? 0)}
              linhaVermelha={itemAtual?.linha_vermelha === true}
              realizadoDoItem={Number(realizadoAtual?.total_realizado ?? emPPs)}
              statusDoJob={statusDoJob}
              pedidoDeRevisao={pedidoDeRevisao}
              onEditarAEmitir={
                podeGerarPP && !motivoSemPPAtrasada(itemAtual?.tipo_custo)
                  ? (a) => {
                      setPpGeradaEditando(null);
                      setAEmitirEditando(a);
                      setPainelOpen(false);
                      setDrawerOpen(true);
                    }
                  : null
              }
              // Decisão 173: o lápis da PP gerada abre o mesmo formulário.
              onEditarPP={
                podeGerarPP && !motivoSemPPAtrasada(itemAtual?.tipo_custo)
                  ? (pp) => {
                      const completa = ppsDoItem.find((x) => x.id === pp.id);
                      if (!completa) return;
                      setAEmitirEditando(null);
                      setPpGeradaEditando(completa);
                      setPainelOpen(false);
                      setDrawerOpen(true);
                    }
                  : null
              }
              onRefeita={(id) => setEditarQuandoChegar(id)}
              // Decisão 160: sem o papel, o envio vira "Deixar pronta para envio".
              papelEnviaPP={papelEnviaPP}
              nomeDoFornecedor={(id) => (id ? nomeDoFornecedor(fornecedores, id) : "—")}
              nomeDoResponsavel={(id) => responsaveis.find((r) => r.id === id)?.nome ?? "—"}
              nomeDaEmpresa={(id) => {
                const e = empresas.find((x) => x.id === id);
                return e ? (e.nome_fantasia ?? e.razao_social) : "—";
              }}
              tomadores={tomadoresDaNf}
              tomadorPorEmpresa={tomadorPorEmpresa}
              cnpjPadraoDaPP={cnpjPadraoDaPP}
              podeCorrigirNf={papelCorrigeNf}
              midiaSystem={midiaSystem}
              // Decisão 189: a prestação de contas também pelo cartão da
              // verba — a gaveta abre por cima do painel, que fica aberto.
              onPrestarContas={
                ppsQuePossoPrestarContas.length > 0
                  ? (pp) => {
                      const completa = ppsDoItem.find((x) => x.id === pp.id);
                      if (!completa) return;
                      setPainelOpen(false);
                      setPpPrestando(completa);
                    }
                  : null
              }
              emPPs={emPPs}
              envioBloqueadoPor={envioBloqueadoPor}
              itemRealizadoId={itemIdAtual ?? ""}
              concluido={itemConcluido}
              concluidoPorNome={concluidoPorNome}
              concluidoEmLabel={concluidoEmLabel}
              onNovaPP={
                podeGerarPP && !motivoSemPPAtrasada(itemAtual?.tipo_custo)
                  ? () => {
                      // O painel some enquanto o formulário está aberto:
                      // dois drawers empilhados na direita brigariam pelo
                      // mesmo espaço.
                      setAEmitirEditando(null);
                      setPpGeradaEditando(null);
                      setPainelOpen(false);
                      setDrawerOpen(true);
                    }
                  : null
              }
              // A ficha em leitura não depende de permissão: ela não
              // grava nada, e quem só lê o job (o financeiro, o job
              // encerrado) também precisa do formulário da PP.
              onVerFormulario={(pp) => {
                const completa = ppsDoItem.find((x) => x.id === pp.id);
                if (!completa) return;
                setPpVendo(completa);
                setPainelOpen(false);
              }}
              onMensagem={setToast}
            />

            <GerarPPDrawer
              podeCadastrarFornecedor={podeCadastrarFornecedor}
              podeEditarFornecedor={podeEditarFornecedor}
              open={drawerOpen}
              onOpenChange={(aberto) => {
                setDrawerOpen(aberto);
                if (!aberto) {
                  setAEmitirEditando(null);
                  setPpGeradaEditando(null);
                  // O formulário nunca fecha tudo (04/09/2026): Gerar PP,
                  // Salvar alterações e Cancelar devolvem para o painel
                  // do item, que é de onde ele foi aberto — a PP nova
                  // aparece lá assim que o refresh chega.
                  setPainelOpen(true);
                }
              }}
              itemRealizadoId={itemIdAtual}
              jobId={jobId}
              fornecedores={fornecedores}
              empresas={empresas}
              defaultEmpresaId={jobEmpresaId}
              itemDescricao={nomeDoItemAtual}
              valorPlanejado={planejadoAtual}
              valorOrcado={Number(itemAtual?.total_orcado ?? 0)}
              comiteDaPP={comiteDaPP}
              linhaVermelha={itemAtual?.linha_vermelha === true}
              unitarioPlanejado={unitarioPlanejado}
              quantidadePlanejada={quantidadePlanejada}
              dmPlanejado={dmPlanejado}
              emPPsEmitidas={Number(realizadoAtual?.total_realizado ?? emPPs)}
              aEmitirEditando={aEmitirEditando}
              ppGeradaEditando={ppGeradaEditando}
              itemConcluido={itemConcluido}
              statusDoJob={statusDoJob}
              // Decisão 259: a PP de pagamento atrasado (job fechado e
              // liberado) — o aviso, sem Verba, sem a pergunta do item e
              // com a do job.
              pagamentoAtrasado={liberacaoAbertaPA}
              podeConcluirPPsAtrasadas={pagamentosAtrasados?.podeCriarLinha === true}
              tomadores={tomadoresDaNf}
              tomadorPorEmpresa={tomadorPorEmpresa}
              cnpjPadraoDaPP={cnpjPadraoDaPP}
              midiaSystem={midiaSystem}
              sugestao={itemAtual && sugestaoDaPP ? sugestaoDaPP(itemAtual.id) : null}
              onSuccess={(modo, id) => {
                if (modo === "editada") {
                  setToast(`${id} atualizada. O PDF foi refeito com os dados novos.`);
                  return;
                }
                if (modo === "salva") {
                  setToast("PP a emitir salva. Gere a PP pelo painel do item quando quiser.");
                  return;
                }
                // "Gerar PP": a PP a emitir foi salva e o painel abre a
                // revisão dela antes de gerar (decisão 153).
                // A PP a emitir que já existia está na lista com os dados de
                // antes de salvar: `depoisDe` faz a revisão esperar a nova.
                setPedidoDeRevisao((antes) => ({
                  id,
                  vez: (antes?.vez ?? 0) + 1,
                  depoisDe: aEmitirEditando?.id === id ? aEmitirEditando.updated_at : null,
                }));
              }}
            />

            {/* Como o formulário de PP, a ficha fecha devolvendo para o
                painel: os dois drawers brigariam pelo mesmo lado da tela
                se ficassem abertos juntos. */}
            <VerPPDrawer
              open={ppVendo !== null}
              onOpenChange={(aberto) => {
                if (!aberto) {
                  setPpVendo(null);
                  setPainelOpen(true);
                }
              }}
              pp={ppVendo}
              contraparteNome={
                ppVendo
                  ? nomeContraparteBRPP({
                      verba_producao: ppVendo.verba_producao,
                      tipo_verba: ppVendo.tipo_verba,
                      verba_titular_nome: ppVendo.verba_titular_nome,
                      fornecedor: ppVendo.fornecedor_id
                        ? {
                            nome: nomeDoFornecedor(
                              fornecedores,
                              ppVendo.fornecedor_id,
                            ),
                          }
                        : null,
                      responsavel: ppVendo.responsavel,
                      cartao_corporativo: ppVendo.cartao_corporativo,
                      cartao_plataforma: ppVendo.cartao_plataforma,
                    }) ||
                    nomeDoFornecedor(fornecedores, ppVendo.fornecedor_id ?? "")
                  : ""
              }
              // Decisão 156: a "Empresa emissora" da PP é o CNPJ dela.
              empresaNome={(() => {
                const t = tomadoresDaNf.find((x) => x.id === ppVendo?.estabelecimento_id);
                if (t) return `${t.nome} · ${t.cnpj}`;
                return empresas.find((e) => e.id === ppVendo?.empresa_id)?.razao_social ?? "—";
              })()}
              itemDescricao={nomeDoItemAtual}
              valorPlanejado={planejadoAtual}
              emPPsEmitidas={emPPs}
              tomadores={tomadoresDaNf}
              // Cancelar daqui segue o mesmo gate de gerar e enviar: o
              // servidor confere de novo, mas o botão não aparece para
              // quem só lê o job.
              // A PP em avaliação só quem envia cancela; a gerada e a
              // rejeitada, também o produtor (`cancelaPPNoPapel`, revisão
              // de 16/11/2026 da 136). Aprovada e paga ficam com o botão
              // apagado e o motivo, pela regra da própria gaveta.
              podeCancelar={
                podeGerarPP && (papelEnviaPP || ppVendo?.status !== "em_avaliacao")
              }
              onMensagem={setToast}
            />

            {/* Decisão 189: a prestação de contas da verba, a mesma gaveta
                da aba de PPs. Fecha devolvendo para o painel, como a ficha. */}
            <PrestarContasDrawer
              open={ppPrestando !== null}
              onOpenChange={(aberto) => {
                if (!aberto) {
                  setPpPrestando(null);
                  setPainelOpen(true);
                }
              }}
              pp={ppPrestando}
              tomadores={tomadoresDaNf}
              podeEditar={ppPrestando !== null && ppsQuePossoPrestarContas.includes(ppPrestando.id)}
              onSuccess={setToast}
              fornecedor={(() => {
                const f = ppPrestando?.fornecedor_id
                  ? fornecedores.find((x) => x.id === ppPrestando.fornecedor_id)
                  : null;
                return f ? { nome: f.nome, razao_social: f.razao_social ?? null, cpf_cnpj: f.cpf_cnpj ?? null } : null;
              })()}
            />
          </>
        );
      })()}

      {/* Mesmo formulário da tela de Orçamentos, na variante do job: o
          terceiro bloco é o Realizado e o rodapé ganha o Confirmar. */}
      {bvAberto &&
        (() => {
          // O `id` desta linha é o da CÓPIA (`jobs_itens_orcado`) — é ele
          // que indexa o realizado, a PP e a própria lista de BVs.
          // Mandá-lo cru para a action era o bug da decisão 071; agora a
          // chave vai marcada com o espaço a que pertence. A linha vinda
          // da versão continua endereçando por lá, que é onde os BVs
          // antigos moram; só a nascida de errata usa a cópia (073).
          const chaveDoItem: ChaveBvNoDialog = bvAberto.item_versao_id
            ? { espaco: "versao", id: bvAberto.item_versao_id }
            : { espaco: "job", id: bvAberto.id };
          const realizado = realizadosMap.get(bvAberto.id);
          const daPP = realizadoVemDasPPs(bvAberto.tipo_custo) || preAbertura;
          return (
            <BvDialog
              open
              onOpenChange={(o) => !o && setBvAberto(null)}
              item={bvAberto}
              chaveDoItem={chaveDoItem}
              grupoNome={grupoDoItem.get(bvAberto.id) ?? ""}
              versaoLabel={versaoLabel}
              categoriaNome={
                bvAberto.categoria_id
                  ? categoriasMap.get(bvAberto.categoria_id) ?? null
                  : null
              }
              moeda={moeda}
              bvs={bvsPorItem[bvAberto.id] ?? []}
              fornecedores={fornecedores.map((f) => ({
                id: f.id,
                nome: f.razao_social ?? f.nome,
                cpf_cnpj: f.cpf_cnpj,
              }))}
              percentualImposto={percentualImposto}
              origem="job"
              realizado={{
                valorUnitario: daPP
                  ? Number(realizado?.valor_unitario_realizado ?? 0)
                  : Number(bvAberto.valor_unitario_orcado ?? 0),
                quantidade: daPP
                  ? Number(realizado?.quantidade_realizada ?? 0)
                  : Number(bvAberto.quantidade_orcada ?? 0),
                diasMeses: daPP
                  ? Number(realizado?.dias_meses_realizado ?? 0)
                  : Number(bvAberto.dias_meses_orcado ?? 0),
                total: blocosPorItem.get(bvAberto.id)?.realizado.bruto ?? 0,
              }}
              readOnly={!podeAcoes}
              podeConfirmar={podeAcoes && podeConfirmarBv}
            />
          );
        })()}

      {emDecisaoPP &&
        (() => {
          const realizado = itemDoComite ? Number(realizadosMap.get(itemDoComite.id)?.total_realizado ?? 0) : 0;
          const orcado = Number(itemDoComite?.total_orcado ?? 0);
          const valor = aEmitirDoComite?.valor ?? 0;
          const comAPP = Math.round((realizado + valor) * 100) / 100;
          const a = aEmitirDoComite;
          // Decisão 366: o pedido de condição negociada com o fornecedor.
          const negociadaNoComite = !!a?.dados.condicao_negociada;
          const fornecedor = !a
            ? "—"
            : a.cartao_corporativo
              ? nomeDoCartaoCorporativo(a.cartao_plataforma)
              : a.verba_producao
                ? (a.verba_titular_nome ?? "—")
                : nomeDoFornecedor(fornecedores, a.fornecedor_id ?? "");
          const tomador = a
            ? tomadoresDaNf.find((t) => t.id === (a.dados.estabelecimento_id ?? cnpjPadraoDaPP))
            : undefined;
          const nomeDoItem =
            (itemDoComite && nomeDaLinhaMidia ? nomeDaLinhaMidia(itemDoComite.id) : itemDoComite?.item) || "—";
          return (
            <>
              <BarraDeDecisaoDoComite
                pedido={emDecisaoPP}
                versaoLabel={null}
                embutido={emDecisaoPP.embutido}
                // Decisão 354: a PP de Pagamentos Atrasados pede duas aprovações.
                dupla={emDecisaoPP.dupla}
                // Decisão 366: a PP negociada só a lista decide.
                negociada={emDecisaoPP.negociada}
                eu={emDecisaoPP.eu}
                ppAberta={consultaDoComite}
                onAbrirMenu={
                  emDecisaoPP.itemRealizadoId
                    ? () => {
                        setConsultaDoComite(false);
                        abrirPainel(emDecisaoPP.itemRealizadoId!);
                      }
                    : null
                }
                onAbrirPP={
                  a
                    ? () => {
                        setPainelOpen(false);
                        setConsultaDoComite(true);
                      }
                    : null
                }
                resumo={
                  <>
                    Comitê · PP de <span className="font-mono font-semibold text-foreground">{formatCurrency(valor, "BRL")}</span> ·{" "}
                    <strong className="text-foreground">{nomeDoItem}</strong> · {fornecedor}
                  </>
                }
                motivoDaRegra={
                  negociadaNoComite && comAPP - orcado <= 0
                    ? "a PP tem condição negociada com o fornecedor"
                    : `o realizado do item com esta PP fica em ${formatCurrency(comAPP, "BRL")}, ${formatCurrency(
                        comAPP - orcado,
                        "BRL",
                      )} acima do orçado de ${formatCurrency(orcado, "BRL")}${negociadaNoComite ? " e tem condição negociada com o fornecedor" : ""}`
                }
                linhas={[
                  ...(negociadaNoComite && comAPP - orcado <= 0
                    ? []
                    : linhasDoMotivoDaPP({
                        item: nomeDoItem,
                        linhaVermelha: itemDoComite?.linha_vermelha === true,
                        orcado,
                        realizadoComAPP: comAPP,
                      })),
                  ...(negociadaNoComite && a
                    ? [
                        {
                          rotulo: `Condição negociada com o fornecedor · ${a.dados.parcelas.length} parcelas`,
                          valor: <>{a.dados.parcelas.map((p) => isoParaBr(p.data_vencimento.slice(0, 10))).join(" · ")}</>,
                        },
                      ]
                    : []),
                ]}
              />
              {a && itemDoComite && (
                <ConsultaDaPP
                  open={consultaDoComite}
                  onOpenChange={setConsultaDoComite}
                  aEmitir={a}
                  item={{
                    nome: nomeDoItem,
                    linhaVermelha: itemDoComite.linha_vermelha === true,
                    orcado,
                    planejado: Number(itemDoComite.total_planejado ?? 0),
                    jaEmPPs: realizado,
                  }}
                  enviadoPor={emDecisaoPP.enviadoPor}
                  enviadoEm={emDecisaoPP.enviadoEm}
                  motivo={emDecisaoPP.motivo}
                  fornecedor={fornecedor}
                  empresaEmissora={tomador ? `${tomador.nome} · ${tomador.cnpj}` : "—"}
                />
              )}
            </>
          );
        })()}

      {toast && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 shadow-elevated animate-in fade-in slide-in-from-bottom-2"
        >
          <span className="text-sm font-medium text-emerald-800">{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-emerald-700 hover:text-emerald-900"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </>
  );
}

/**
 * As PPs de uma linha, uma por sublinha (decisão 208), como a planilha
 * exportada (decisão 088): código, situação e serviço no rótulo, e
 * R$ Unit. · QT · D/M · Total no Realizado. Quem recebe (fornecedor ou
 * titular da verba) fica no painel do item — pedido do Tiago, 22/10/2026.
 *
 * É a quebra que a linha perde com duas PPs ou mais: aí o realizado do item
 * guarda só o total (`recalcular_realizado_do_item`). As células seguem as
 * mesmas colunas da linha do item, então a grade não desalinha.
 */
/** Decisão 307: o unitário da PP no Realizado — com ajuste na baixa, o total dividido por QT × D/M. */
function unitarioNoRealizado(pp: PedidoCompraNaLista, pago: PagoDaPP | undefined): number {
  const unitario = Number(pp.valor_unitario ?? 0);
  const fator = Number(pp.quantidade ?? 0) * Number(pp.dias_meses ?? 0);
  if (!pago || Math.abs(pago.noRealizado - Number(pp.valor ?? 0)) < 0.005 || fator <= 0) return unitario;
  return Math.round((pago.noRealizado / fator) * 100) / 100;
}

function SublinhasDasPPs({
  pps,
  pagos,
  producao,
  doSocio,
  moeda,
  colunas,
  onAbrirPainel,
}: {
  pps: PedidoCompraNaLista[];
  /** Decisão 307: o pago das PPs (o que mexeu no Realizado). */
  pagos: Map<string, PagoDaPP>;
  producao: boolean;
  /** Decisão 236: os custos pagos pelo sócio, depois das PPs. */
  doSocio: CustoDoSocio[];
  moeda: string;
  colunas: ColunasJobVisiveis;
  /** Nulo onde a calha não abre o painel (financeiro): só leitura. */
  onAbrirPainel: (() => void) | null;
}) {
  const vazia = (classe: string) => <td className={classe} />;
  const numero = (v: number, emMoeda = false) =>
    v > 0 ? (emMoeda ? formatCurrency(v, moeda) : v.toLocaleString("pt-BR")) : "—";
  const valor = (texto: string) => (
    <span className={cn("font-mono text-[11px] italic", NUMEROS_PLANILHA.detalhe)}>{texto}</span>
  );
  const celulaDoValor = "px-3 align-middle whitespace-nowrap text-right";
  // A PP e o custo do sócio (decisão 236) na mesma forma: o código (ou o
  // nome do sócio), a situação, o que é e o trio.
  const linhas = [
    ...pps.map((pp) => ({
      id: pp.id,
      codigo: pp.codigo,
      situacao: ppStatusLabel(pp.status),
      descricao: pp.servico,
      // Decisão 307: com desconto ou arredondamento, o unitário acompanha o total (como no banco).
      unitario: unitarioNoRealizado(pp, pagos.get(pp.id)),
      quantidade: Number(pp.quantidade ?? 0),
      diasMeses: Number(pp.dias_meses ?? 0),
      // Decisão 307: o quanto a PP pesa no Realizado (a PP menos o desconto e o arredondamento).
      valor: pagos.get(pp.id)?.noRealizado ?? Number(pp.valor ?? 0),
      ajuste: (() => {
        const x = pagos.get(pp.id);
        return x ? textoDoAjusteDaPP(x, producao) : null;
      })(),
      // Decisão 259: a marca da PP de pagamento atrasado.
      pagamentoAtrasado: pp.pagamento_atrasado,
    })),
    ...doSocio.map((c) => ({
      id: c.id,
      codigo: c.socio,
      situacao: `Pago pela ${c.socio}`,
      descricao: c.descricao,
      unitario: c.valor_unitario,
      quantidade: c.quantidade,
      diasMeses: c.dias_meses,
      valor: c.valor,
      ajuste: null,
      pagamentoAtrasado: null,
    })),
  ];
  return (
    <>
      {linhas.map((pp) => {
        const rotulo = `${pp.codigo} · ${pp.situacao}${pp.descricao ? ` — ${pp.descricao}` : ""}`;
        return (
          <tr
            key={pp.id}
            onClick={onAbrirPainel ?? undefined}
            className={cn(
              ALTURA_SUBLINHA_PP,
              "border-b border-dashed border-border/80",
              onAbrirPainel && "cursor-pointer hover:[&>td]:bg-muted/50",
            )}
          >
            {colunas.save && vazia(GRADE_NEUTRA)}
            <td
              colSpan={3}
              title={rotulo}
              className={cn("max-w-0 px-3 pl-[30px] align-middle text-[11.5px] italic text-muted-foreground", GRADE_NEUTRA)}
            >
              <div className="flex min-w-0 items-baseline gap-1.5">
                <span aria-hidden className="flex-none not-italic text-muted-foreground/70">
                  ↳
                </span>
                <span className="truncate">
                  <span className="font-mono text-[11px] not-italic text-foreground/70">{pp.codigo}</span>
                  {" · "}
                  {pp.situacao}
                  {pp.ajuste ? <span className="not-italic font-semibold text-foreground/80"> · {pp.ajuste}</span> : null}
                  {pp.descricao ? ` — ${pp.descricao}` : null}
                </span>
                {pp.pagamentoAtrasado && <SeloDaPPAtrasada liberacao={pp.pagamentoAtrasado} className="flex-none" />}
              </div>
            </td>
            {colunas.orcado && (
              <>
                {vazia(ORCADO.celulaAbre)}
                {vazia(ORCADO.celulaMeio)}
                {vazia(ORCADO.celulaMeio)}
                {colunas.moedaEstrangeira && vazia(ORCADO.celulaMeio)}
                {vazia(ORCADO.celulaTotal)}
              </>
            )}
            {vazia(PLANEJADO.celulaAbre)}
            {vazia(PLANEJADO.celulaMeio)}
            {vazia(PLANEJADO.celulaMeio)}
            {vazia(cn(colunas.rentabPlanejada && PLANEJADO.celulaMeio, PLANEJADO.celulaTotal))}
            {/* A rentabilidade mora dentro do bloco que a gera, com as
                classes dele — como em `CelulasRentabilidade`. */}
            {colunas.rentabPlanejada && (
              <>
                {vazia(PLANEJADO.celulaMeio)}
                {vazia(PLANEJADO.celulaTotal)}
              </>
            )}
            <td className={cn(REALIZADO.celulaAbre, celulaDoValor)}>
              {valor(numero(pp.unitario, true))}
            </td>
            <td className={cn(REALIZADO.celulaMeio, celulaDoValor)}>
              {valor(numero(pp.quantidade))}
            </td>
            <td className={cn(REALIZADO.celulaMeio, celulaDoValor)}>
              {valor(numero(pp.diasMeses))}
            </td>
            <td
              className={cn(
                colunas.rentabRealizada && REALIZADO.celulaMeio,
                REALIZADO.celulaTotal,
                celulaDoValor,
              )}
            >
              {valor(formatCurrency(pp.valor, moeda))}
            </td>
            {colunas.rentabRealizada && (
              <>
                {vazia(REALIZADO.celulaMeio)}
                {vazia(REALIZADO.celulaTotal)}
              </>
            )}
          </tr>
        );
      })}
    </>
  );
}

/** Célula de leitura dos blocos Planejado e Realizado.
 *
 *  Substituiu a `CelulaRealNum`, que era um input disfarçado de célula.
 *  Zero vira travessão: "R$ 0,00" numa linha sem PP diria "custou zero",
 *  quando o que houve foi "ainda não se pediu nada". Seleciona, mas não
 *  abre — é o que "só leitura" quer dizer. */
function CelulaLeitura({
  valor,
  formato,
  moeda,
  className,
  nav,
  moldura,
}: {
  valor: number;
  formato?: "moeda";
  moeda?: string;
  className?: string;
  nav: NavDaCelula;
  moldura: string;
}) {
  const vazio = valor <= 0;
  return (
    <CelulaJob
      nav={nav}
      moldura={moldura}
      className={cn(
        "whitespace-nowrap text-right",
        className,
        vazio && "text-muted-foreground",
      )}
    >
      {vazio ? "—" : formato === "moeda" ? formatCurrency(valor, moeda) : valor}
    </CelulaJob>
  );
}

/** Célula de Total dos blocos que recebem BV.
 *
 *  Na vista Bruto é o Total de sempre. Na Líquido mostra o valor já
 *  descontado E a sub-linha que diz de quanto foi o desconto — é ela que
 *  torna a dedução auditável sem abrir o formulário do BV. */
function CelulaTotalComBv({
  acimaDoOrcado: excedido = false,
  corAlerta = NUMEROS_PLANILHA.excedente,
  bloco,
  visao,
  moeda,
  className,
  cor,
  corRotulo,
  nav,
  moldura,
}: {
  acimaDoOrcado?: boolean;
  corAlerta?: string;
  bloco: ValoresDoBloco;
  visao: VisaoBv;
  moeda: string;
  className?: string;
  cor: string;
  corRotulo: string;
  nav: NavDaCelula;
  moldura: string;
}) {
  const valor = valorNaVisao(bloco, visao);
  return (
    <CelulaJob
      nav={nav}
      moldura={moldura}
      className={cn("whitespace-nowrap text-right", className)}
    >
      <div className="flex flex-col items-end">
        <span
          className={cn(
            "font-mono text-xs font-semibold leading-[1.2]",
            bloco.bruto <= 0 && "text-muted-foreground",
            excedido && corAlerta,
          )}
        >
          {bloco.bruto > 0 ? formatCurrency(valor, moeda) : "—"}
        </span>
        {visao === "liquido" && bloco.bruto > 0 && (
          <SubLinhaBv
            deducao={bloco.deducaoBv}
            pendente={bloco.bvPendente}
            formatar={(v) => formatCurrency(v, moeda)}
            cor={cor}
            corRotulo={corRotulo}
          />
        )}
      </div>
    </CelulaJob>
  );
}

/** Os dois cabeçalhos da rentabilidade de um bloco — as últimas colunas
 *  dele, na cor do bloco como as outras. */
function CabecalhosRentabilidade({ bloco }: { bloco: Bloco }) {
  // Sem `whitespace-nowrap`, de propósito: com ele "RENTAB. %" vazava
  // para a coluna vizinha em produção (04/09/2026). Quebrando, vira duas
  // linhas — como "Total líquido" já faz — e cabe na coluna estreita.
  return (
    <>
      <th className={cn("text-right font-semibold px-2 py-2 leading-tight", bloco.cabecalhoMeio)}>
        Rentab. R$
      </th>
      <th className={cn("text-right font-semibold px-2 py-2 leading-tight", bloco.cabecalhoFim)}>
        Rentab. %
      </th>
    </>
  );
}

/** As duas células de rentabilidade de um bloco (R$ · %), numa linha de
 *  item, de grupo ou de total. As classes de fundo e fio vêm do bloco; os
 *  dois valores são grafite (`RENTAB_VALOR`), positivos ou negativos — a
 *  cor do bloco fica no cabeçalho, na faixa e no Total.
 *
 *  `temCusto` falso é "ainda não há custo lançado": travessão, e não
 *  "R$ 0,00 · 0%", que diria que a margem é zero. `parcial` marca a
 *  realizada de grupo/total que deixou item sem PP fora da conta. */
function CelulasRentabilidade({
  bloco,
  linha,
  orcado,
  custo,
  temCusto,
  parcial = false,
  moeda,
  selecao,
  linhaId,
  colunas,
}: {
  bloco: Bloco;
  linha: "item" | "grupo" | "total";
  orcado: number;
  custo: number;
  temCusto: boolean;
  parcial?: boolean;
  moeda: string;
  /** Só a linha de ITEM é navegável: grupo e total ficam fora da seleção. */
  selecao?: Selecao;
  linhaId?: string;
  colunas?: [string, string];
}) {
  const { rentabilidade, percentual } = calcularRentabilidade(orcado, custo);
  const classes =
    linha === "item"
      ? { valor: bloco.celulaMeio, pct: bloco.celulaTotal, texto: "text-xs font-semibold" }
      : linha === "grupo"
        ? { valor: bloco.grupoValor, pct: bloco.grupoValor, texto: "text-[13px] font-bold" }
        : { valor: bloco.subtotalValor, pct: bloco.subtotalValor, texto: "py-2 text-[13px] font-bold" };
  const base = cn(
    "px-3 text-right align-middle whitespace-nowrap font-mono",
    classes.texto,
  );
  const titulo = parcial
    ? "Rentabilidade parcial: há item sem PP emitida, fora desta conta."
    : undefined;
  const valorNode = temCusto ? (
    formatCurrency(rentabilidade, moeda)
  ) : (
    <span className="text-muted-foreground">—</span>
  );
  const pctNode =
    temCusto && percentual !== null ? (
      <>
        {formatarPercentual(percentual)}
        {parcial && " *"}
      </>
    ) : (
      <span className="text-muted-foreground">—</span>
    );
  if (selecao && linhaId && colunas) {
    return (
      <>
        <CelulaJob
          nav={selecao.celulaProps(linhaId, colunas[0])}
          moldura={selecao.moldura(linhaId, colunas[0])}
          className={cn(base, classes.valor, RENTAB_VALOR)}
          title={titulo}
        >
          {valorNode}
        </CelulaJob>
        <CelulaJob
          nav={selecao.celulaProps(linhaId, colunas[1])}
          moldura={selecao.moldura(linhaId, colunas[1])}
          className={cn(base, classes.pct, RENTAB_VALOR)}
          title={titulo}
        >
          {pctNode}
        </CelulaJob>
      </>
    );
  }
  return (
    <>
      <td className={cn(base, classes.valor, RENTAB_VALOR)} title={titulo}>
        {valorNode}
      </td>
      <td className={cn(base, classes.pct, RENTAB_VALOR)} title={titulo}>
        {pctNode}
      </td>
    </>
  );
}

/** A rentabilidade REALIZADA de um recorte (grupo ou planilha), contando
 *  só os itens que já têm realizado — decisão 045. Item com orçado e sem
 *  PP fica fora da base e marca a conta como parcial; a linha vermelha
 *  (sem orçado, só realizado) entra pelo custo, como o imprevisto que é;
 *  a linha em save (sem base e sem custo) não conta para nada. */
function rentabilidadeRealizadaDe(
  blocos: Array<{ orcadoRentabilidade: number; realizado: ValoresDoBloco }>,
  visao: VisaoBv,
): { orcado: number; custo: number; temCusto: boolean; parcial: boolean } {
  let orcado = 0;
  let custo = 0;
  let comRealizado = 0;
  let esperandoPP = 0;
  for (const b of blocos) {
    if (b.realizado.bruto > 0) {
      orcado += b.orcadoRentabilidade;
      custo += valorNaVisao(b.realizado, visao);
      comRealizado += 1;
    } else if (b.orcadoRentabilidade > 0) {
      esperandoPP += 1;
    }
  }
  return {
    orcado,
    custo,
    temCusto: comRealizado > 0,
    parcial: comRealizado > 0 && esperandoPP > 0,
  };
}
