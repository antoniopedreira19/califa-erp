"use client";

import { NUMEROS_PLANILHA } from "@/app/(app)/_planilha/blocos";

/**
 * O formulário da PP (decisão 153, 07/10/2026): ele salva a PP A EMITIR.
 *
 * O caminho passou a ser PP a emitir → PP gerada → enviada. O formulário
 * é inteiro e editável, e o rodapé tem "Salvar" (guarda a PP a emitir para
 * depois) e "Gerar PP" (salva, fecha e o painel do item abre a revisão
 * antes de gerar). A PP gerada não se edita mais; o envio ao financeiro,
 * com os documentos, fica no painel. Job aguardando abertura ou devolvido
 * pelo financeiro só salva.
 *
 * Os anexos (decisão 152): área de arrastar, cartões brancos com o mais
 * novo em cima, tipo obrigatório que nasce vazio e, na NF, os dados dela
 * logo abaixo do arquivo. Aqui são opcionais; o envio cobra todos.
 *
 * Decisão 166 (09/10/2026): fornecedor PJ sem regime tributário ou sem
 * CNAE não gera PP. O aviso
 * vermelho embaixo do campo diz o que falta e aponta o lápis; "Gerar PP"
 * trava, e "Salvar" continua — a PP a emitir espera o cadastro. Quem não
 * edita fornecedor (GP, produtor, freelancer) ganha o lápis só nesse caso, e
 * ele abre o cadastro inteiro, todo editável (Tiago, 10/10/2026).
 *
 * Decisão 173 (13/10/2026, revê a 153): o mesmo formulário edita a PP
 * GERADA, no lugar (`ppGeradaEditando`). Abre com os dados e os anexos da
 * PP; o rodapé tem só "Salvar alterações", que abre a revisão antes de
 * gravar. O código fica, o PDF é refeito e a marca "Pronta para envio" cai.
 */

import * as React from "react";
import {
  acimaDoOrcado,
  ppCobertaPeloComite,
  ppPassaDoOrcadoNoComite,
} from "@/lib/calculos/limites-orcamento";
import type { ComiteDaPP } from "@/lib/data/comite";
import { negociadaCobertaPeloComite } from "@/lib/comite-negociada";
import {
  SolicitarAprovacaoDialog,
  linhasDoMotivoDaPP,
} from "@/app/(app)/comite/_componentes/motivo-do-caso";
import { useRouter } from "next/navigation";
import {
  X,
  AlertTriangle,
  ShieldAlert,
  Columns2,
  Gavel,
  Lock,
  Pencil,
  Plus,
} from "lucide-react";
import { Dialog, DrawerContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { format } from "date-fns";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Combobox, COMBOBOX_COMO_SELECT } from "@/components/ui/combobox";
import { cn, formatCurrency, formatDocumento } from "@/lib/utils";
import {
  PP_URGENTE_JUSTIFICATIVA_MIN,
  rotuloDaVerbaMinusculo,
  type DadosDaPPAEmitir,
  type DocumentoTipo,
  type Fornecedor,
  type PedidoCompraNaLista,
  type PPAEmitir,
  type TipoVerba,
  type TitularDaVerbaTipo,
} from "@/lib/types";
import {
  valorDaPPPorUnidade,
  parcelasFecham,
  passaDoPlanejado,
} from "@/lib/calculos/pps-item";
import {
  ParcelasDaPPField,
  montarParcelas,
  parcelasDaPPGravada,
  problemaDasParcelas,
  redividirParcelas,
  acomodarParcelas,
  mudarDataDaParcela,
  acomodarNegociadas,
  mudarDataNegociada,
  datasNegociadasPara,
  type ParcelaLocal,
} from "./parcelas-da-pp";
import {
  ehJanelaDePagamento,
  ehQuarta,
  hojeEmSaoPauloIso,
  isoParaBr,
  ppAceitaQuarta,
  ppDispensaPrazoDeEnvio,
  primeiraDataPossivelDoPrazo,
  primeiraJanelaComEnvioAberto,
  vencimentoAceitaEnvio,
  vencimentosNasJanelas,
} from "@/lib/calculos/janelas-pagamento";
import {
  NEGOCIACAO_JUSTIFICATIVA_MIN,
  limiteDeEnvioNegociado,
  primeiraDataNegociadaPossivel,
  primeiraNegociadaAceita,
  problemaDasDatasNegociadas,
} from "@/lib/calculos/condicao-negociada";
import { CondicaoNegociadaField } from "./condicao-negociada-field";
import {
  carregarFornecedor,
  pendenciasDoCadastroDoFornecedor,
} from "@/app/(app)/fornecedores/actions";
import { listarPendencias } from "@/lib/fiscal/regime-do-fornecedor";
import {
  desgastePorKmDoReembolso,
  editarPPGerada,
  listarPessoasParaVerba,
  prefixoAnexosPedidoCompra,
  pagamentoDigitadoDaPP,
  previaDoPdfDaPP,
  reservarPedidoCompra,
  salvarPPAEmitir,
  solicitarAprovacaoDaPP,
  prefixoAnexosPPAEmitir,
  signedUrlAnexo,
  signedUrlAnexoAEmitir,
} from "./actions-pp";
import type { PessoaParaVerba } from "@/lib/data/pessoas-para-verba";
import {
  CaixaTerceiro,
  TipoDaPPField,
  TitularDaVerbaField,
  itensDasPessoas,
} from "./titular-da-verba-field";
import { CamposDoComprovante, ResumoDosComprovantes } from "./comprovantes-do-reembolso";
import {
  DeslocamentosDoReembolsoField,
  deslocamentosEmEdicao,
  deslocamentosParaGravar,
  deslocamentosVazios,
  type DeslocamentosEmEdicao,
} from "./deslocamentos-do-reembolso";
import {
  DESGASTE_POR_KM_PADRAO,
  TIPOS_DE_COMPROVANTE,
  faltaNosDeslocamentos,
  type ReembolsoTipo,
} from "@/lib/calculos/reembolso";
import { ConferenciaDosDocumentos } from "./conferencia-dos-documentos";
import {
  DOCUMENTOS_EM_CNPJS_DIFERENTES,
  documentoTemCnpj,
  emissoraDosDocumentos,
} from "@/lib/fiscal/cnpj-da-pp";
import {
  CnpjDoDocumento,
  ExigidosNoEnvio,
  ListaDeAnexos,
  NfDoAnexo,
  ResumoDasNfs,
  ZonaDeAnexos,
  anexoEmEdicao,
  anexoParaEnvio,
  comprovanteDoReembolsoParaEnvio,
  itensDaLista,
  notaExistenteDe,
  parteDaNf,
  useAnexosEmEdicao,
  useNotasExistentes,
  type AnexoEmEdicao,
  type TomadorDaNf,
} from "./anexos-da-pp";
import { RevisaoDialog, textoAguardaAbertura } from "./pp-a-emitir-ui";
import {
  AvisoPrazoDeEnvioPerdido,
  AvisoPrazoForaDaJanela,
  AvisoQuartaSemUrgencia,
  LegendaDaQuarta,
  UrgenciaPPField,
  diaForaDaJanela,
  quartaMarcada,
} from "./prazo-e-urgencia-pp";
import { EnvioAte, useFeriadosNacionais } from "./prazo-de-envio-pp";
import {
  CARTAO_VAZIO,
  CartaoCorporativoField,
  problemaDoCartao,
  type CartaoCorporativoEstado,
} from "./cartao-corporativo-field";
import { NovoFornecedorDialog } from "@/app/(app)/fornecedores/novo-fornecedor-dialog";
import { envioDispensaNf, type MidiaSystemDoJob } from "@/lib/calculos/midia-system";
import type { FornecedorResumo } from "@/app/(app)/fornecedores/actions";
import type { LiberacaoPagamentosAtrasados } from "@/lib/pagamentos-atrasados";
import {
  FaixaDoFormularioAtrasado,
  PerguntaConcluirPPsAtrasadas,
} from "@/app/(app)/_pagamentos-atrasados/componentes";
import {
  juntarFornecedores,
  useBuscaDeFornecedores,
} from "@/app/(app)/fornecedores/use-busca-de-fornecedores";
import {
  PAGAMENTO_PELO_CADASTRO,
  PagamentoDaPPField,
  estadoDoPagamento,
  pagamentoParaEnvio,
  problemaDoPagamento,
  type PagamentoDaPPEstado,
} from "./pagamento-da-pp-field";
import {
  PAGAMENTO_DO_TITULAR_VAZIO,
  PagamentoDoTitularField,
  PagamentoPeloCadastro,
  estadoDoPagamentoDoTitular,
  pagamentoDoTitularParaEnvio,
  problemaDoPagamentoDoTitular,
  type PagamentoDoTitularEstado,
} from "./pagamento-do-titular-field";

/** A opção do combo de fornecedor: nome em cima, documento embaixo — e a
 *  busca olha os dois (09/09/2026). */
function opcaoDoFornecedor(f: {
  id: string;
  nome: string;
  razao_social: string | null;
  cpf_cnpj?: string | null;
}) {
  return {
    value: f.id,
    label: f.razao_social ?? f.nome,
    descricao: f.cpf_cnpj ? formatDocumento(f.cpf_cnpj) : undefined,
  };
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  itemRealizadoId: string | null;
  jobId: string;
  fornecedores: Array<{
    id: string;
    nome: string;
    razao_social: string | null;
    /** Segunda linha da opção e chave de busca (09/09/2026). */
    cpf_cnpj?: string | null;
  }>;
  /** As empresas gerenciais: só o nome da do job aparece (decisão 156). */
  empresas: Array<{ id: string; razao_social: string; nome_fantasia: string | null; principal: boolean }>;
  /** O "+" (`cadastros.fornecedores.inline`) e o lápis (`.inline` ou
   *  `.editar`, decisão 177). Sem eles, os botões somem: a action já
   *  barrava, mas o GP preenchia o cadastro inteiro para só então ler
   *  "Você não tem permissão para essa ação" (18/09/2026). */
  podeCadastrarFornecedor?: boolean;
  podeEditarFornecedor?: boolean;
  defaultEmpresaId: string;
  itemDescricao: string;
  /** PLANEJADO do item — a referência da PP desde 02/09/2026 (era o
   *  orçado). Continua sendo referência do alerta de planejado. */
  valorPlanejado: number;
  valorOrcado: number;
  /** Comitê de Aprovações (decisão 223): as regras, quem aprova direto e o
   *  que ele já aprovou. No lugar do "só o administrador" da 204. */
  comiteDaPP: ComiteDaPP;
  /** Linha vermelha: orçado zero por definição; só vai ao Comitê com a
   *  regra dela ligada (27/10/2026, decisão 223). */
  linhaVermelha: boolean;
  /** Decomposição do planejado — R$ Unit. × QT × D/M, para o cartão
   *  mostrar de onde os três campos vêm. São referência apenas: os
   *  campos da PP nascem vazios (decisão do Tiago, 01/09/2026). */
  unitarioPlanejado: number;
  quantidadePlanejada: number;
  dmPlanejado: number;
  /** O que o item já tem em PPs — todas menos as canceladas, a gerada
   *  inclusive (decisão 074). Na GERAÇÃO a prévia do cartão soma esta PP
   *  por cima; na EDIÇÃO ela já está aqui dentro e o valor antigo é
   *  descontado antes. Devoluções aprovadas já são abatidas. Passar do
   *  orçado exige administrador; passar só do planejado mantém o envio. */
  emPPsEmitidas: number;
  /** PP a emitir sendo editada. Null = uma nova. */
  aEmitirEditando: PPAEmitir | null;
  /** Decisão 173: a PP GERADA sendo editada, no lugar. Exclusiva com
   *  `aEmitirEditando`. */
  ppGeradaEditando?: PedidoCompraNaLista | null;
  /** O item já está marcado como "todas as PPs geradas"? */
  itemConcluido: boolean;
  /** O status do job: aguardando abertura e devolvido só salvam. */
  statusDoJob: string;
  /** Decisão 259: a liberação aberta do job fechado — a PP sai como
   *  pagamento atrasado. Troca a pergunta do item pela do job, tira a Verba
   *  e põe o aviso no topo. Nulo na PP de sempre. */
  pagamentoAtrasado?: LiberacaoPagamentosAtrasados | null;
  /** Decisão 259: a pessoa conclui os pagamentos atrasados pela produção
   *  (a pergunta "Esta é a última PP atrasada deste job?" só aparece com
   *  ela). */
  podeConcluirPPsAtrasadas?: boolean;
  /** Decisão 152: os CNPJs tomadores da NF e o de cada empresa emissora. */
  tomadores: TomadorDaNf[];
  tomadorPorEmpresa: Record<string, string>;
  /** Decisão 156: o CNPJ que a PP nova já traz escolhido (regional do job →
   *  empresa gerencial → principal). A lista de "Empresa emissora" são os
   *  CNPJs (`tomadores`); a empresa gerencial é a do job. */
  cnpjPadraoDaPP: string | null;
  /** Decisão 216: com o job Mídia System em auditoria, os anexos não são
   *  exigidos no envio. */
  midiaSystem: MidiaSystemDoJob | null;
  /** Decisão 167, entrega 3: a PP NOVA do repasse da Mídia Off já vem com o
   *  veículo da linha, o serviço e o que falta para a nota do veículo — e
   *  marcada como a última do item. Tudo editável. Só vale para a PP nova:
   *  a PP a emitir e a PP gerada abrem como foram salvas. */
  sugestao?: SugestaoDaPP | null;
  /** "salva": guardou a PP a emitir. "revisar": guardou e o painel abre a
   *  revisão antes de gerar (o "Gerar PP"). "editada": salvou a edição da
   *  PP gerada — o segundo argumento é o código dela. */
  onSuccess?: (modo: "salva" | "revisar" | "editada", idOuCodigo: string) => void;
}

/** O que a PP nova traz preenchido (decisão 167, entrega 3). */
export interface SugestaoDaPP {
  fornecedorId: string | null;
  servico: string;
  /** Nulos: o valor vem vazio — a PP do B das plataformas (decisão 287),
   *  negociada com o veículo, nasce sem valor. */
  unitario: number | null;
  quantidade: number | null;
  dm: number | null;
}

/** O teto do servidor (decisão 077, pergunta 7a): 1 a 6 nos botões e
 *  "Mais de 6…" até 24. */
const MAX_PARCELAS = 24;

/** A primeira janela de pagamento que ainda aceita envio hoje (decisão
 *  157): até 07/10/2026 era a primeira janela depois de hoje (decisão
 *  077), e antes disso hoje + 15 dias. */
function defaultPrazoPagamento(feriados: string[] = []): string {
  return primeiraJanelaComEnvioAberto(hojeEmSaoPauloIso(), feriados);
}

/**
 * A PP gerada no formato da PP a emitir (decisão 173): o formulário abre as
 * duas pelo mesmo caminho. Os anexos da PP têm os mesmos campos (e mais a
 * ligação com a nota, que só o envio grava).
 */
function ppGeradaComoAEmitir(pp: PedidoCompraNaLista): PPAEmitir {
  const parcelas = (pp.parcelas ?? [])
    .slice()
    .sort((a, b) => a.numero - b.numero)
    .map((p) => ({ data_vencimento: String(p.data_vencimento).slice(0, 10), valor: Number(p.valor) }));
  const fora = pp.pagamento_fora_do_cadastro;
  const prazo = parcelas[0]?.data_vencimento ?? String(pp.prazo_pagamento).slice(0, 10);
  return {
    id: pp.id,
    job_id: pp.job_id,
    item_realizado_id: pp.item_realizado_id,
    empresa_id: pp.empresa_id,
    verba_producao: pp.verba_producao,
    fornecedor_id: pp.fornecedor_id,
    responsavel_verba_id: pp.responsavel_verba_id,
    tipo_verba: pp.tipo_verba,
    verba_titular_tipo: pp.verba_titular_tipo,
    verba_titular_nome: pp.verba_titular_nome,
    cartao_corporativo: pp.cartao_corporativo === true,
    cartao_plataforma: pp.cartao_plataforma,
    servico: pp.servico,
    valor: Number(pp.valor),
    dados: {
      empresa_id: pp.empresa_id,
      estabelecimento_id: pp.estabelecimento_id,
      prazo_pagamento: prazo,
      servico: pp.servico,
      valor_unitario: Number(pp.valor_unitario),
      quantidade: Number(pp.quantidade),
      dias_meses: Number(pp.dias_meses),
      especificacoes: pp.especificacoes,
      urgente: pp.urgente === true,
      urgente_justificativa: pp.urgente_justificativa,
      // Decisão 364.
      condicao_negociada: pp.condicao_negociada
        ? { justificativa: pp.condicao_negociada_justificativa ?? "" }
        : null,
      parcelas: parcelas.length > 0 ? parcelas : [{ data_vencimento: prazo, valor: Number(pp.valor) }],
      verba_producao: pp.verba_producao,
      fornecedor_id: pp.fornecedor_id,
      responsavel_verba_id: pp.responsavel_verba_id,
      tipo_verba: pp.tipo_verba,
      verba_titular_tipo: pp.verba_titular_tipo,
      verba_titular_id: pp.verba_colaborador_id ?? pp.verba_freela_id ?? null,
      reembolso_tipo: pp.reembolso_tipo,
      deslocamentos: pp.reembolso_deslocamentos,
      // Decisão 209.
      cartao_corporativo: pp.cartao_corporativo
        ? { plataforma: pp.cartao_plataforma ?? "", link: pp.cartao_link ?? "" }
        : null,
      pagamento_fora_do_cadastro: fora
        ? {
            meio: fora.meio,
            motivo: fora.motivo,
            pix_tipo: fora.pix_tipo,
            pix_chave: fora.pix_chave,
            banco_codigo: fora.banco_codigo,
            agencia: fora.agencia,
            agencia_dv: fora.agencia_dv,
            conta: fora.conta,
            conta_dv: fora.conta_dv,
            tipo_conta: fora.tipo_conta,
            pagamento_link: fora.pagamento_link,
          }
        : null,
    },
    ultima_pp_do_item: null,
    refaz: null,
    criada_por_nome: pp.emitida_por_nome,
    created_at: pp.created_at,
    updated_at: pp.updated_at,
    anexos: pp.anexos,
  };
}

/** "NF 123", "fatura 1907", "recibo 42": o documento que definiu a empresa
 *  emissora (revisão da 156). */
function rotuloDoDocumento(a: AnexoEmEdicao): string {
  const numero = (a.tipo === "nota_fiscal" ? a.nf.numero : (a.numero ?? "")).trim();
  const tipo = a.tipo === "nota_fiscal" ? "NF" : a.tipo === "fatura" ? "fatura" : "recibo";
  return numero ? `${tipo} ${numero}` : `${tipo} “${a.nome}”`;
}

function dateToIso(date: Date | null): string {
  return date ? format(date, "yyyy-MM-dd") : "";
}

/** Fator (QT, D/M) sem zeros à direita: "2", não "2,000". */
function formatFator(n: number): string {
  return n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
}

/** Dinheiro sem o "R$" — a moeda já está no rótulo da coluna. */
function formatUnitario(n: number): string {
  return n.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** Aceita "1.234,56" e "1234.56", como o resto das grades do sistema. */
function parseNumeroLocal(bruto: string): number {
  const s = bruto.trim();
  if (s === "") return 0;
  const normalizado = s.includes(",")
    ? s.replace(/\./g, "").replace(",", ".")
    : s;
  const n = Number(normalizado);
  return Number.isFinite(n) ? n : 0;
}

export function GerarPPDrawer({
  open,
  onOpenChange,
  itemRealizadoId,
  jobId,
  fornecedores,
  empresas,
  podeCadastrarFornecedor = false,
  podeEditarFornecedor = false,
  defaultEmpresaId,
  itemDescricao,
  valorPlanejado,
  valorOrcado,
  comiteDaPP,
  linhaVermelha,
  unitarioPlanejado,
  quantidadePlanejada,
  dmPlanejado,
  emPPsEmitidas,
  itemConcluido,
  aEmitirEditando,
  ppGeradaEditando = null,
  statusDoJob,
  pagamentoAtrasado = null,
  podeConcluirPPsAtrasadas = false,
  tomadores,
  cnpjPadraoDaPP,
  midiaSystem,
  sugestao = null,
  onSuccess,
}: Props) {
  const editando = aEmitirEditando !== null;
  /** Decisão 173: editando a PP gerada, no lugar. */
  const editandoGerada = ppGeradaEditando !== null;
  /** O valor que a PP gerada tem hoje: ela já está em "Em PPs emitidas". */
  const valorAntesDaEdicao = ppGeradaEditando ? Number(ppGeradaEditando.valor) : 0;
  const router = useRouter();
  const [transitionPending, startTransition] = React.useTransition();
  // React 18 não mantém a transição pendente depois do await da action.
  const [salvando, setSalvando] = React.useState(false);
  const pending = transitionPending || salvando;

  const [ppId, setPpId] = React.useState<string | null>(null);
  const [uploadPrefix, setUploadPrefix] = React.useState<string | null>(null);
  const [erro, setErro] = React.useState<string | null>(null);

  // Switch "Verba" (decisão 164): desligado (padrão) → fornecedor
  // obrigatório; ligado → verba de produção, de alimentação ou de
  // transporte, as três com titular (decisão 171): colaborador, freela ou
  // um terceiro com cadastro de fornecedor. `verbaProducao` segue valendo
  // "é verba", de qualquer tipo, como no resto do formulário e no banco.
  const [tipoVerba, setTipoVerba] = React.useState<TipoVerba | null>(null);
  const verbaProducao = tipoVerba !== null;
  /** Decisão 187: o reembolso mora no campo da verba — despesas (com os
   *  comprovantes, obrigatórios no envio) ou veículo próprio (com a conta
   *  dos deslocamentos). */
  const [reembolsoTipo, setReembolsoTipo] = React.useState<ReembolsoTipo | null>(null);
  const reembolso = tipoVerba === "reembolso";
  const veiculo = reembolso && reembolsoTipo === "veiculo_proprio";
  const [deslocamentos, setDeslocamentos] = React.useState<DeslocamentosEmEdicao>(deslocamentosVazios);
  const [faltaDeslocamento, setFaltaDeslocamento] = React.useState(false);
  /** O desgaste por km: o que a PP já guardava, ou o do financeiro, pedido
   *  quando a pessoa escolhe "Veículo próprio". */
  const [desgastePorKm, setDesgastePorKm] = React.useState<number | null>(null);
  React.useEffect(() => {
    if (!veiculo || desgastePorKm !== null) return;
    let vivo = true;
    desgastePorKmDoReembolso()
      .then((v) => vivo && setDesgastePorKm(v))
      .catch(() => vivo && setDesgastePorKm(DESGASTE_POR_KM_PADRAO));
    return () => {
      vivo = false;
    };
  }, [veiculo, desgastePorKm]);
  /** O colaborador ou o freela escolhido, e de onde ele veio. */
  const [titularId, setTitularId] = React.useState("");
  const [titularOrigem, setTitularOrigem] = React.useState<TitularDaVerbaTipo | null>(null);
  /** "Terceiro (fornecedor)": a verba vai para um fornecedor, com o
   *  pagamento do fornecedor (não é o padrão). */
  const [titularTerceiro, setTitularTerceiro] = React.useState(false);
  /** Decisão 209: a PP do cartão corporativo — sem fornecedor, com a
   *  plataforma e o link da compra no lugar dele. */
  const [cartao, setCartao] = React.useState(false);
  const [cartaoDados, setCartaoDados] = React.useState<CartaoCorporativoEstado>(CARTAO_VAZIO);
  const [faltaCartao, setFaltaCartao] = React.useState(false);
  /** A PP paga um fornecedor: a PP comum e a verba de um terceiro. */
  const usaFornecedor = (!verbaProducao || titularTerceiro) && !cartao;
  /** A lista de colaboradores e freelas, pedida na primeira verba. */
  const [pessoas, setPessoas] = React.useState<PessoaParaVerba[] | null>(null);
  const pedindoPessoas = React.useRef(false);
  const [fornecedorId, setFornecedorId] = React.useState<string>("");
  // Pagamento fora do cadastro (decisão 127). Trocar de fornecedor volta
  // para o cadastro: a chave ou a conta digitada era do anterior.
  const [pagamento, setPagamento] =
    React.useState<PagamentoDaPPEstado>(PAGAMENTO_PELO_CADASTRO);
  const [faltaPagamento, setFaltaPagamento] = React.useState(false);
  // Decisão 193: o titular escolhido, da lista. Quem não paga pelo cadastro
  // (freela sem PIX completo, colaborador sem conta no RH) digita o PIX ou a
  // conta; quem paga não vê campo — a foto é do banco.
  const pessoaDoTitular =
    verbaProducao && !titularTerceiro && titularId ? (pessoas?.find((p) => p.id === titularId) ?? null) : null;
  const pedePagTitular = pessoaDoTitular !== null && !pessoaDoTitular.pagaPeloCadastro;
  const [pagTitular, setPagTitular] = React.useState<PagamentoDoTitularEstado>(PAGAMENTO_DO_TITULAR_VAZIO);
  const [faltaPagTitular, setFaltaPagTitular] = React.useState(false);
  /** Remonta o campo quando o pagamento chega depois (PP gerada em edição):
   *  as caixas da chave guardam o valor de quando montaram. */
  const [vezPagTitular, setVezPagTitular] = React.useState(0);
  // Decisões 166 e 255: o que falta no cadastro do fornecedor escolhido —
  // e-mail e telefone sempre, a conta ou o PIX quando a PP paga pelo
  // cadastro, o regime e o CNAE da pessoa jurídica — na PP comum e na verba
  // de um terceiro, que pagam um fornecedor. Relido depois de cada edição
  // do cadastro; a conta entra ou sai conforme o pagamento escolhido.
  const [pendenciasDoCadastro, setPendenciasDoCadastro] = React.useState<{
    falta: string[];
    faltaPagandoPeloCadastro: string[];
  }>({ falta: [], faltaPagandoPeloCadastro: [] });
  const [versaoDoCadastro, setVersaoDoCadastro] = React.useState(0);
  React.useEffect(() => {
    const nada = { falta: [], faltaPagandoPeloCadastro: [] };
    if (!fornecedorId || !usaFornecedor) {
      setPendenciasDoCadastro(nada);
      return;
    }
    let vivo = true;
    pendenciasDoCadastroDoFornecedor(fornecedorId).then((r) => {
      if (vivo) setPendenciasDoCadastro(r.ok ? r : nada);
    });
    return () => {
      vivo = false;
    };
  }, [fornecedorId, usaFornecedor, versaoDoCadastro]);
  const faltaNoCadastro =
    pagamento.escolha === "cadastro"
      ? pendenciasDoCadastro.faltaPagandoPeloCadastro
      : pendenciasDoCadastro.falta;
  const cadastroIncompleto = usaFornecedor && Boolean(fornecedorId) && faltaNoCadastro.length > 0;
  // O lápis abre o cadastro inteiro, todo editável. Desde a decisão 177 a
  // produção o tem sempre, e não só com o cadastro pendente (166).
  const travaDoCadastro = cadastroIncompleto
    ? podeEditarFornecedor
      ? "Complete o cadastro do fornecedor para gerar a PP."
      : "O financeiro precisa completar o cadastro do fornecedor para a PP ser gerada."
    : null;
  // Cadastro rápido de fornecedor (04/09/2026, decisão 048). O combo vem
  // do server component, então o fornecedor que acabou de nascer só
  // chegaria nele depois do `router.refresh()`; enquanto isso ele mora
  // aqui, mesclado à lista — igual ao projeto novo da abertura.
  const [novoFornecedorOpen, setNovoFornecedorOpen] = React.useState(false);
  /** Id do fornecedor que o LÁPIS abriu para revisão. Null = cadastro novo. */
  const [fornecedorEditando, setFornecedorEditando] = React.useState<
    string | null
  >(null);
  /** O que foi digitado na busca quando ela não achou ninguém — o cadastro
   *  abre com o nome já preenchido. */
  const [nomeSugerido, setNomeSugerido] = React.useState("");
  const [fornecedorNovo, setFornecedorNovo] =
    React.useState<FornecedorResumo | null>(null);
  // Decisão 255: a página manda só os fornecedores que já aparecem no job; o
  // combo busca o resto no servidor, e o que a busca trouxe entra aqui para
  // a PP achar o escolhido pelo id (revisão, NF, lápis).
  const { achados: fornecedoresAchados, buscar: buscarFornecedores } = useBuscaDeFornecedores();
  const fornecedoresVisiveis = React.useMemo(() => {
    const juntos = juntarFornecedores(fornecedores, fornecedoresAchados);
    if (!fornecedorNovo || juntos.some((f) => f.id === fornecedorNovo.id)) {
      return juntos;
    }
    return [...juntos, fornecedorNovo].sort((a, b) =>
      (a.razao_social ?? a.nome).localeCompare(b.razao_social ?? b.nome),
    );
  }, [fornecedores, fornecedoresAchados, fornecedorNovo]);

  const itensFornecedor = React.useMemo(
    () => fornecedoresVisiveis.map(opcaoDoFornecedor),
    [fornecedoresVisiveis],
  );
  const buscarItensFornecedor = React.useCallback(
    async (termo: string) => (await buscarFornecedores(termo)).map(opcaoDoFornecedor),
    [buscarFornecedores],
  );

  /** O cadastro completo que o lápis abre. Carregado sob demanda: a lista
   *  do drawer traz só o necessário para escolher. */
  const [fornecedorParaEditar, setFornecedorParaEditar] =
    React.useState<Fornecedor | null>(null);
  React.useEffect(() => {
    if (!fornecedorEditando) {
      setFornecedorParaEditar(null);
      return;
    }
    let vivo = true;
    carregarFornecedor(fornecedorEditando).then((res) => {
      if (!vivo) return;
      if (res.ok) setFornecedorParaEditar(res.fornecedor);
      else {
        setErro(res.message);
        setNovoFornecedorOpen(false);
        setFornecedorEditando(null);
      }
    });
    return () => {
      vivo = false;
    };
  }, [fornecedorEditando]);

  // A seleção entra em dois tempos, de propósito. O Select do Radix
  // espelha o valor num <select> nativo escondido, e se o valor e a
  // <option> nova chegam na mesma renderização o nativo ainda não tem a
  // opção: ele volta pra "" e dispara `onValueChange("")`, apagando a
  // escolha (visto em 04/09/2026). Então primeiro o fornecedor entra na
  // lista, e só quando ele já está lá o efeito abaixo seleciona.
  const [fornecedorPendenteId, setFornecedorPendenteId] =
    React.useState<string | null>(null);
  React.useEffect(() => {
    if (!fornecedorPendenteId) return;
    if (fornecedoresVisiveis.some((f) => f.id === fornecedorPendenteId)) {
      setFornecedorId(fornecedorPendenteId);
      setPagamento(PAGAMENTO_PELO_CADASTRO);
      setFornecedorPendenteId(null);
    }
  }, [fornecedorPendenteId, fornecedoresVisiveis]);

  /** Selecionar um fornecedor que pode não estar na lista do server
   *  ainda (o recém-criado, ou o existente achado pelo documento). */
  function adotarFornecedor(f: FornecedorResumo) {
    if (!fornecedores.some((x) => x.id === f.id)) setFornecedorNovo(f);
    setFornecedorPendenteId(f.id);
    // Sem `router.refresh()` aqui, de propósito: o refresh no meio do
    // preenchimento re-renderiza a página inteira e zerava o formulário
    // (visto em 04/09/2026). A lista mesclada segura o fornecedor novo
    // até o drawer fechar — e o fechamento já dispara o refresh.
  }
  // "Esta é a última PP deste item?" — obrigatória (decisão 052). Null é
  // "ainda não respondeu", e é o que segura o botão de gerar.
  const [ultimaPP, setUltimaPP] = React.useState<boolean | null>(null);
  // Decisão 259: "Esta é a última PP atrasada deste job?" — na PP de
  // pagamento atrasado, no lugar da pergunta do item (o item continua
  // completo). Só para quem conclui os pagamentos atrasados.
  const perguntaDoJob = pagamentoAtrasado !== null && podeConcluirPPsAtrasadas;
  const [concluirAtrasados, setConcluirAtrasados] = React.useState<boolean | null>(null);
  const [faltaConcluir, setFaltaConcluir] = React.useState(false);
  const refConcluirAtrasados = React.useRef<HTMLDivElement>(null);
  const [faltaResposta, setFaltaResposta] = React.useState(false);
  /** A pergunta agora rola com o formulário: quem tenta gerar sem
   *  responder precisa ser levado até ela (17/09/2026). */
  const refUltimaPP = React.useRef<HTMLDivElement>(null);
  // A empresa GERENCIAL é a do job (decisão 156): não se escolhe aqui.
  const [empresaId, setEmpresaId] = React.useState<string>(defaultEmpresaId);
  // O CNPJ da PP — a "Empresa emissora" do formulário (decisão 156).
  const [cnpjId, setCnpjId] = React.useState<string>(cnpjPadraoDaPP ?? "");
  const [prazoPagamento, setPrazoPagamento] = React.useState<string>(defaultPrazoPagamento());
  // Prazo de envio (decisão 157): os feriados nacionais chegam depois do
  // primeiro render. O ref deixa a abertura do formulário usar a lista
  // sem refazer o formulário quando ela chega.
  const feriados = useFeriadosNacionais();
  const feriadosRef = React.useRef(feriados);
  feriadosRef.current = feriados;
  // Descrição e quantidade abrem VAZIAS desde 17/08/2026: com PPs
  // parciais, herdar o nome e a quantidade do item induzia a pedir o item
  // inteiro para um fornecedor só, que é o oposto do que a tela faz.
  const [servico, setServico] = React.useState<string>("");
  const [especificacoes, setEspecificacoes] = React.useState<string>("");
  // O trio que define o valor da PP, espelhando as colunas do item na
  // planilha (01/09/2026). Nascem VAZIOS de propósito: preenchidos com o
  // orçado, induziriam a pedir o item inteiro a um fornecedor só, que é o
  // oposto do que a tela de PPs parciais faz. A decomposição do orçado
  // fica no cartão de cima, como referência do que digitar.
  const [unitario, setUnitario] = React.useState<string>("");
  const [quantidade, setQuantidade] = React.useState<string>("");
  const [dm, setDm] = React.useState<string>("");
  // Parcelas: sempre ao menos uma, e a primeira acompanha o "Prazo de
  // pagamento" — ela É o prazo, não uma linha extra.
  const [parcelas, setParcelas] = React.useState<ParcelaLocal[]>([]);
  // Decisão 364: a condição negociada com o fornecedor (só com 2+ parcelas).
  // O comprovante é o anexo do tipo `negociacao`.
  const [negociada, setNegociada] = React.useState(false);
  const [justNegociacao, setJustNegociacao] = React.useState("");
  const [faltaNegociacao, setFaltaNegociacao] = React.useState(false);
  /** "Mais de 6…" escolhido: o número passa a ser digitado (7 a 24). */
  const [maisDeSeis, setMaisDeSeis] = React.useState(false);
  // Decisão 209: no cartão as parcelas são as da fatura, que o financeiro
  // define — a PP sai com uma só.
  React.useEffect(() => {
    if (!cartao) return;
    setParcelas([]);
    setMaisDeSeis(false);
  }, [cartao]);
  const [parcelasTexto, setParcelasTexto] = React.useState("7");
  /** Prazo gravado da PP em edição: a data anterior à regra das janelas
   *  pode continuar como está (decisão 077, pergunta 6a). */
  const [prazoOriginal, setPrazoOriginal] = React.useState<string | null>(null);
  // Pagamento urgente (decisão 077).
  const [urgente, setUrgente] = React.useState(false);
  /** A PP pode cair numa quarta de exceções: a urgente (decisão 172) e,
   *  desde 16/10/2026, a verba, urgente ou não. */
  const quartaLiberada = ppAceitaQuarta({ urgente, verba: verbaProducao });
  /** A verba dispensa a data-limite de envio (decisão 291): o calendário
   *  acende qualquer janela/quarta até a do próprio dia do vencimento. */
  const semPrazoDeEnvio = ppDispensaPrazoDeEnvio({ verba: verbaProducao });
  const [justificativa, setJustificativa] = React.useState("");
  const [faltaJustificativa, setFaltaJustificativa] = React.useState(false);
  // Decisão 152: os anexos com tipo, número e, na NF, os dados dela. O
  // CNPJ tomador sugerido é o CNPJ da PP (decisão 156).
  const tomadorPadrao = cnpjId || null;
  const {
    anexos,
    setAnexos,
    subir,
    remover,
    mudar,
    mudarNf,
    aviso: avisoDosAnexos,
    setAviso: setAvisoDosAnexos,
    // Decisão 192: a IA lê o PDF ao anexar só na PP comum. A verba não tem
    // anexo, e o reembolso tem comprovantes com tipos e campos próprios.
  } = useAnexosEmEdicao(uploadPrefix, tomadorPadrao, tipoVerba ? undefined : tomadores);
  /** Decisão 364: o comprovante da condição negociada. */
  const comprovante = anexos.find((a) => a.tipo === "negociacao") ?? null;
  // Revisão da 156 (16/10/2026): com nota, fatura ou recibo que diga o CNPJ,
  // a empresa emissora é a do documento — o seletor trava e diz qual
  // documento a definiu. Sem documento, vale o seletor (pré-seleção pela
  // regional ou a escolha de quem preenche).
  const pelosDocumentos = emissoraDosDocumentos(
    verbaProducao ? [] : anexos.filter((a) => a.status === "ok").map(anexoParaEnvio),
  );
  const emissoraEfetiva = pelosDocumentos.tipo === "documento" ? pelosDocumentos.estabelecimentoId : cnpjId;
  const documentoDaEmissora =
    pelosDocumentos.tipo === "documento"
      ? anexos.find((a) => a.status === "ok" && documentoTemCnpj(a.tipo) && a.nf.tomador === emissoraEfetiva)
      : undefined;
  const nomeDoCnpj = tomadores.find((t) => t.id === emissoraEfetiva)?.nome ?? "o CNPJ da PP";
  const existentes = useNotasExistentes(
    verbaProducao ? null : fornecedorId || null,
    anexos.filter((a) => a.tipo === "nota_fiscal").map((a) => a.nf.numero),
    ppId,
  );
  /** Os documentos lado a lado (decisão 153, entrega 3), abertos num
   *  documento. Sem o PDF da PP: a PP a emitir ainda não tem. */
  const [ladoALado, setLadoALado] = React.useState<{ foco: string | null } | null>(null);
  React.useEffect(() => {
    if (!open) setLadoALado(null);
  }, [open]);
  /** A PP rejeitada que esta PP a emitir refaz, com o motivo (decisão 153). */
  const refaz = aEmitirEditando?.refaz ?? null;
  const travaDaAbertura = textoAguardaAbertura(statusDoJob);
  const abortedRef = React.useRef(false);
  // Lock sincrono contra double-submit: `pending` do useTransition ativa
  // 1 render depois, então dois cliques rápidos passam pelo disabled=pending.
  // Ref é setado ANTES do await → segundo click no mesmo tick é bloqueado.
  const submittingRef = React.useRef(false);

  // Chave para forcar remontagem do DatePicker ao reabrir o drawer
  const [drawerKey, setDrawerKey] = React.useState(0);
  // Decisão 172: desligar a urgência tira a quarta do prazo. O calendário
  // (não controlado) remonta com a janela nova, e o aviso diz o que mudou.
  const [prazoVez, setPrazoVez] = React.useState(0);
  const [avisoQuarta, setAvisoQuarta] = React.useState<{ de: string; para: string } | null>(null);

  // Reset ao abrir — e SÓ ao abrir. A chave diz qual sessão do
  // formulário está de pé (item + gerar/editar); enquanto ela não muda,
  // nenhum re-render do pai mexe no que a pessoa digitou. Antes o
  // efeito dependia de props que trocam de identidade num
  // `router.refresh()`, e o formulário zerava no meio do caminho
  // (04/09/2026).
  const chaveSessao = open
    ? `${itemRealizadoId ?? ""}|${aEmitirEditando?.id ?? (ppGeradaEditando ? `pp:${ppGeradaEditando.id}` : "nova")}`
    : null;
  const sessaoRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!open || !itemRealizadoId) {
      sessaoRef.current = null;
      return;
    }
    if (sessaoRef.current === chaveSessao) return;
    sessaoRef.current = chaveSessao;
    abortedRef.current = false;
    setErro(null);
    setPpId(null);
    setFornecedorPendenteId(null);
    setFaltaResposta(false);
    setFaltaPagamento(false);
    // A PP a emitir volta com a resposta que foi salva (a que reemite uma
    // rejeitada, com a resposta da primeira vez, desde 19/10/2026); a nova
    // pergunta do zero. A PP gerada em edição volta com o que o item diz
    // hoje (decisão 173).
    // Decisão 259: na PP de pagamento atrasado a pergunta do item não
    // aparece e a resposta é sempre sim — no job encerrado, o item fica
    // completo. A do job volta com o que foi salvo.
    setUltimaPP(
      pagamentoAtrasado
        ? true
        : (aEmitirEditando?.ultima_pp_do_item ?? (ppGeradaEditando ? itemConcluido : null)),
    );
    setConcluirAtrasados(
      ppGeradaEditando
        ? ppGeradaEditando.conclui_pagamentos_atrasados === true
        : ((aEmitirEditando?.dados as { concluir_pagamentos_atrasados?: boolean } | undefined)
            ?.concluir_pagamentos_atrasados ?? null),
    );
    setFaltaConcluir(false);
    setUploadPrefix(null);
    setAnexos([]);
    setAvisoDosAnexos(null);
    setDrawerKey((k) => k + 1);
    setFaltaJustificativa(false);
    setAvisoQuarta(null);

    // A PP gerada em edição (decisão 173) abre pelo mesmo caminho da PP a
    // emitir, no formato dela.
    const fonte = aEmitirEditando ?? (ppGeradaEditando ? ppGeradaComoAEmitir(ppGeradaEditando) : null);
    if (fonte) {
      // A PP a emitir abre inteira, como foi salva (decisão 153).
      const d = fonte.dados;
      // A PP a emitir de antes da decisão 164 não tem o tipo: é produção.
      setTipoVerba(d.verba_producao ? (d.tipo_verba ?? fonte.tipo_verba ?? "producao") : null);
      // Decisão 187: o tipo do reembolso e os deslocamentos, com o desgaste
      // que a PP guardou.
      const tipoAberto = d.verba_producao ? (d.tipo_verba ?? fonte.tipo_verba ?? null) : null;
      setReembolsoTipo(tipoAberto === "reembolso" ? (d.reembolso_tipo ?? "despesas") : null);
      setDeslocamentos(d.deslocamentos ? deslocamentosEmEdicao(d.deslocamentos) : deslocamentosVazios());
      setDesgastePorKm(d.deslocamentos ? d.deslocamentos.desgaste_por_km : null);
      setFaltaDeslocamento(false);
      setTitularTerceiro(d.verba_titular_tipo === "fornecedor");
      setTitularOrigem(
        d.verba_titular_tipo === "colaborador" || d.verba_titular_tipo === "freela" ? d.verba_titular_tipo : null,
      );
      setTitularId(
        d.verba_titular_tipo === "colaborador" || d.verba_titular_tipo === "freela" ? (d.verba_titular_id ?? "") : "",
      );
      setFornecedorId(d.fornecedor_id ?? "");
      // Decisão 209: o cartão volta com a plataforma e o link.
      setCartao(!!d.cartao_corporativo);
      setCartaoDados(
        d.cartao_corporativo
          ? { plataforma: d.cartao_corporativo.plataforma, link: d.cartao_corporativo.link }
          : CARTAO_VAZIO,
      );
      setFaltaCartao(false);
      setPagamento(
        estadoDoPagamento(
          d.pagamento_fora_do_cadastro ? { ...d.pagamento_fora_do_cadastro, banco_nome: null } : null,
        ),
      );
      // Decisão 193: o pagamento digitado volta como foi salvo. Na PP gerada
      // ele vem do servidor, e só o digitado: o do cadastro não vem à tela.
      setPagTitular(estadoDoPagamentoDoTitular(d.pagamento_do_titular));
      setFaltaPagTitular(false);
      setVezPagTitular((v) => v + 1);
      if (
        ppGeradaEditando &&
        d.verba_producao &&
        (d.verba_titular_tipo === "colaborador" || d.verba_titular_tipo === "freela")
      ) {
        const sessao = chaveSessao;
        void pagamentoDigitadoDaPP(fonte.id).then((r) => {
          if (sessaoRef.current !== sessao || !r.ok || !r.pagamento) return;
          setPagTitular(estadoDoPagamentoDoTitular(r.pagamento));
          setVezPagTitular((v) => v + 1);
        });
      }
      // A verba de produção de antes da decisão 171 (PP a emitir ou PP
      // gerada) guarda um responsável (usuário): abre sem titular, que
      // agora é obrigatório.
      setEmpresaId(d.empresa_id);
      setCnpjId(d.estabelecimento_id ?? cnpjPadraoDaPP ?? "");
      setPrazoPagamento(d.prazo_pagamento.slice(0, 10));
      setPrazoOriginal(d.prazo_pagamento.slice(0, 10));
      setUrgente(d.urgente === true);
      setJustificativa(d.urgente_justificativa ?? "");
      const parcelasSalvas = Math.max(d.parcelas.length, 1);
      setMaisDeSeis(parcelasSalvas > 6);
      setParcelasTexto(String(Math.max(parcelasSalvas, 7)));
      setServico(d.servico);
      setUnitario(formatUnitario(Number(d.valor_unitario)));
      setQuantidade(formatFator(Number(d.quantidade)));
      setDm(formatFator(Number(d.dias_meses)));
      setEspecificacoes(d.especificacoes ?? "");
      setNegociada(!!d.condicao_negociada);
      setJustNegociacao(d.condicao_negociada?.justificativa ?? "");
      setFaltaNegociacao(false);
      // O % de cada parcela se refaz do R$ salvo (decisão 138).
      setParcelas(
        d.parcelas.length > 1
          ? parcelasDaPPGravada(d.parcelas, fonte.valor)
          : [],
      );
      setAnexos(
        fonte.anexos.map((a) =>
          anexoEmEdicao(a, d.estabelecimento_id ?? cnpjPadraoDaPP ?? null),
        ),
      );
      setPpId(fonte.id);
      (async () => {
        // A PP gerada guarda os anexos no lugar dela (o mesmo do envio).
        const res = ppGeradaEditando
          ? await prefixoAnexosPedidoCompra(fonte.id)
          : await prefixoAnexosPPAEmitir(fonte.id);
        if (!res.ok) {
          setErro(res.message);
          return;
        }
        setUploadPrefix(res.upload_prefix);
      })();
      return;
    }

    setTipoVerba(null);
    setReembolsoTipo(null);
    setDeslocamentos(deslocamentosVazios());
    setDesgastePorKm(null);
    setFaltaDeslocamento(false);
    setTitularId("");
    setTitularOrigem(null);
    setTitularTerceiro(false);
    setFornecedorId("");
    setPagamento(PAGAMENTO_PELO_CADASTRO);
    setCartao(false);
    setCartaoDados(CARTAO_VAZIO);
    setFaltaCartao(false);
    setPagTitular(PAGAMENTO_DO_TITULAR_VAZIO);
    setFaltaPagTitular(false);
    setEmpresaId(defaultEmpresaId);
    setCnpjId(cnpjPadraoDaPP ?? "");
    setPrazoPagamento(defaultPrazoPagamento(feriadosRef.current));
    setPrazoOriginal(null);
    setUrgente(false);
    setJustificativa("");
    setMaisDeSeis(false);
    setParcelasTexto("7");
    setServico("");
    setUnitario("");
    setQuantidade("");
    setDm("");
    setEspecificacoes("");
    setParcelas([]);
    setNegociada(false);
    setJustNegociacao("");
    setFaltaNegociacao(false);
    // Decisão 167, entrega 3: a PP do repasse da Mídia Off nasce com o
    // veículo, o serviço e o valor da nota. O mesmo efeito zerou a
    // resposta da última PP lá em cima; aqui ela vem "sim".
    if (sugestao) {
      setFornecedorId(sugestao.fornecedorId ?? "");
      setServico(sugestao.servico);
      if (sugestao.unitario !== null && sugestao.quantidade !== null && sugestao.dm !== null) {
        setUnitario(formatUnitario(sugestao.unitario));
        setQuantidade(formatFator(sugestao.quantidade));
        setDm(formatFator(sugestao.dm));
        setUltimaPP(true);
      }
    }

    // Reserva pp_id + upload_prefix
    (async () => {
      const res = await reservarPedidoCompra(itemRealizadoId);
      if (!res.ok) {
        setErro(res.message);
        return;
      }
      setPpId(res.pp_id);
      setUploadPrefix(res.upload_prefix);
    })();
    // A chave resume as deps que importam; as demais (defaultEmpresaId,
    // a PP a emitir inteira) só seriam relidas numa sessão nova.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, itemRealizadoId, chaveSessao]);

  // A lista de colaboradores e freelas (decisão 164) vem quando a verba
  // aparece no formulário, uma vez só: ela não viaja com a página.
  React.useEffect(() => {
    if (!open || !verbaProducao || pessoas !== null || pedindoPessoas.current) return;
    pedindoPessoas.current = true;
    listarPessoasParaVerba().then((res) => {
      pedindoPessoas.current = false;
      if (res.ok) setPessoas(res.pessoas);
      else setErro(res.message);
    });
  }, [open, verbaProducao, pessoas]);
  const itensDoTitular = React.useMemo(
    () =>
      itensDasPessoas(
        pessoas,
        titularId
          ? { id: titularId, nome: (aEmitirEditando ?? ppGeradaEditando)?.verba_titular_nome ?? null }
          : null,
      ),
    [pessoas, titularId, aEmitirEditando, ppGeradaEditando],
  );

  // DESABILITADO — o cleanup automatico estava disparando entre upload e
  // finalizar (quando ppId mudava por qualquer re-render), apagando os
  // anexos que o user acabou de subir. Arquivos orfaos ficam no bucket ate
  // cancelamento explicito. Aceitavel no MVP; job de limpeza noturno futuro.
  //
  // React.useEffect(() => {
  //   return () => {
  //     if (!ppId || abortedRef.current) return;
  //     abortarReserva(ppId, jobId).catch(() => {});
  //   };
  // }, [ppId, jobId]);

  // ---- Valor da PP: R$ Unit. × QT × D/M ----
  // A PP é montada como a linha da planilha. Os três fatores são do GP —
  // nenhum é derivado do planejado, então o unitário pode ser o desconto
  // que o fornecedor deu. Nada limita o valor (02/09/2026): o teto por PP
  // saiu. Passar do planejado não impede gerar — no envio, pede o
  // responsável do job ou administrador, com confirmação.
  const unitNum = parseNumeroLocal(unitario);
  const qtdNum = parseNumeroLocal(quantidade);
  const dmNum = parseNumeroLocal(dm);
  const valorPP = valorDaPPPorUnidade(unitNum, qtdNum, dmNum);
  // Prévia de "Em PPs emitidas" com esta PP. A PP a emitir não está na
  // base (decisão 153): ela só conta no item quando for gerada. A PP gerada
  // em edição já está, e o valor dela sai antes (decisão 173).
  const previaEmPPs = Math.round((emPPsEmitidas - valorAntesDaEdicao + valorPP) * 100) / 100;
  const passaPlanejado = passaDoPlanejado(previaEmPPs, valorPlanejado);
  const passaOrcado = !linhaVermelha && acimaDoOrcado(previaEmPPs, valorOrcado);
  // Comitê de Aprovações (decisão 223): passar do orçado leva a PP a emitir
  // ao Comitê — "Gerar PP" vira "Solicitar aprovação". A aprovação dele
  // (ou da PP que esta refaz) vale enquanto a PP não ficar mais cara.
  const idDaPPNoComite = aEmitirEditando?.id ?? ppGeradaEditando?.id ?? null;
  const valorAprovadoNoComite = idDaPPNoComite ? (comiteDaPP.valorAprovado[idDaPPNoComite] ?? null) : null;
  const vaiPeloOrcado =
    ppPassaDoOrcadoNoComite(comiteDaPP.regras, previaEmPPs, valorOrcado, linhaVermelha) &&
    !ppCobertaPeloComite(valorAprovadoNoComite, valorPP);
  // Decisão 366: a condição negociada também vai a Aprovações antes de gerar.
  // Aprovada com estas parcelas (ou na PP que esta refaz), gera; mudou data,
  // valor ou número de parcelas, pede de novo. Na PP gerada, só barra a que
  // já tinha passado por Aprovações (a do administrador, o servidor decide).
  const negociadasAprovadas = idDaPPNoComite ? comiteDaPP.negociada.aprovadas[idDaPPNoComite] : undefined;
  const vaiPelaNegociacao =
    negociada &&
    parcelas.length >= 2 &&
    comiteDaPP.negociada.vale &&
    (!editandoGerada || negociadasAprovadas !== undefined) &&
    !negociadaCobertaPeloComite(negociadasAprovadas, parcelasParaEnvio());
  const vaiAoComite = !comiteDaPP.aprovaDireto && (vaiPeloOrcado || vaiPelaNegociacao);
  const pedidoNoComite = aEmitirEditando ? (comiteDaPP.pedidos[aEmitirEditando.id] ?? null) : null;
  // A PP gerada não vai ao Comitê (o pedido nasce da PP a emitir): a
  // edição que passaria por ele fica barrada.
  const bloqueioLimite = editandoGerada && vaiAoComite
    ? vaiPeloOrcado
      ? "Esta edição leva a PP acima do orçado do item sem passar por Aprovações (ou acima do valor aprovado). Para solicitar a aprovação, cancele a PP e refaça-a como PP a emitir."
      : "Mudar as datas ou os valores da condição negociada pede Aprovações de novo: cancele a PP e refaça-a como PP a emitir."
    : null;
  const [pedindoComite, setPedindoComite] = React.useState(false);

  const numeroDeParcelas = Math.max(parcelas.length, 1);

  /**
   * Trocar o número de parcelas refaz a divisão igual. As datas saem da
   * regra da decisão 172 — cada parcela pula ao menos uma janela depois da
   * anterior —, e as que já tinham sido adiadas à mão ficam onde estão.
   */
  function mudarNumeroDeParcelas(bruto: number) {
    const n = Math.max(1, Math.min(MAX_PARCELAS, Math.floor(bruto) || 1));
    if (n === 1) {
      setParcelas([]);
      if (negociada) mudarNegociada(false);
      return;
    }
    // Mesmo número: nada muda, e os valores já ajustados ficam.
    if (n === parcelas.length) return;
    // Decisão 364: na condição negociada, as datas que já existem ficam; a
    // parcela nova vem um mês depois da anterior.
    if (negociada) {
      setParcelas(montarParcelas(datasNegociadasPara(n, prazoPagamento, parcelas.map((p) => p.data_vencimento)), valorPP));
      return;
    }
    const novas = montarParcelas(vencimentosNasJanelas(prazoPagamento, n), valorPP).map((p, i) =>
      parcelas[i]?.ajustada
        ? { ...p, data_vencimento: parcelas[i].data_vencimento, ajustada: true }
        : p,
    );
    setParcelas(acomodarParcelas(prazoPagamento, novas));
  }

  function mudarPrazo(iso: string) {
    setPrazoPagamento(iso);
    setAvisoQuarta(null);
    if (parcelas.length > 0) {
      // Mover a 1ª data reconstrói a escada: as seguintes acompanham, menos
      // a adiada à mão que ainda couber (decisão 172). A divisão fica
      // (decisão 138) — antes ela voltava a ser igual.
      setParcelas((prev) => (negociada ? acomodarNegociadas(iso, prev) : acomodarParcelas(iso, prev)));
    }
  }

  /** Adiar uma parcela, ou devolvê-la à data padrão com `null` (172). */
  function mudarDataDeUmaParcela(indice: number, iso: string | null) {
    setParcelas((prev) =>
      negociada ? mudarDataNegociada(prazoPagamento, prev, indice, iso) : mudarDataDaParcela(prazoPagamento, prev, indice, iso),
    );
  }

  /**
   * Decisão 364: ligar a condição negociada mantém as datas de agora (as
   * janelas já valem como negociadas); desligar volta às janelas — o prazo
   * fora delas vai para a primeira aberta — e tira o comprovante.
   */
  function mudarNegociada(ligada: boolean) {
    setNegociada(ligada);
    setFaltaNegociacao(false);
    if (ligada) return;
    const comp = anexos.find((a) => a.tipo === "negociacao");
    if (comp) void remover(comp.id);
    const prazo =
      prazoPagamento && (ehJanelaDePagamento(prazoPagamento) || (quartaLiberada && ehQuarta(prazoPagamento)))
        ? prazoPagamento
        : primeiraJanelaComEnvioAberto(hojeEmSaoPauloIso(), feriados);
    setPrazoPagamento(prazo);
    setPrazoVez((v) => v + 1);
    setParcelas((prev) => acomodarParcelas(prazo, prev.map((p) => ({ ...p, ajustada: false }))));
  }

  /**
   * Ligar ou desligar o pagamento urgente (decisão 172).
   *
   * Ligado, o prazo fica vazio (pedido do Tiago, 14/10/2026): a pessoa abre
   * o calendário de novo e vê que as quartas de exceções ficaram
   * disponíveis. As parcelas padrão ficam vazias até o prazo voltar; a
   * adiada à mão fica.
   *
   * Desligado com uma quarta de exceções no prazo, o prazo volta para a
   * primeira janela aberta, com o aviso — a quarta só vale com urgência.
   * Desligado com o prazo vazio, volta para a primeira janela, como numa PP
   * nova.
   *
   * Na verba as quartas já estão liberadas (revisão da 172, 16/10/2026): a
   * urgência só avisa o financeiro, e o prazo escolhido fica como está.
   */
  function mudarUrgencia(ligado: boolean) {
    setUrgente(ligado);
    if (!ligado) setFaltaJustificativa(false);
    // Decisão 364: na condição negociada a data já é livre; a urgência só avisa.
    if (negociada) return;
    if (ligado) {
      if (verbaProducao) return;
      setAvisoQuarta(null);
      mudarPrazo("");
      setPrazoVez((v) => v + 1);
      return;
    }
    if (!prazoPagamento) {
      mudarPrazo(primeiraJanelaComEnvioAberto(hojeEmSaoPauloIso(), feriados));
      setPrazoVez((v) => v + 1);
      return;
    }
    if (!verbaProducao) tirarAQuartaDoPrazo();
  }

  /** O prazo numa quarta de exceções que deixou de valer (a urgência ou a
   *  verba saiu) volta para a primeira janela aberta, com o aviso. */
  function tirarAQuartaDoPrazo() {
    if (ehQuarta(prazoPagamento) && !ehJanelaDePagamento(prazoPagamento)) {
      const de = prazoPagamento;
      const para = primeiraJanelaComEnvioAberto(hojeEmSaoPauloIso(), feriados);
      mudarPrazo(para);
      setAvisoQuarta({ de, para });
      setPrazoVez((v) => v + 1);
    }
  }

  // Um handler por campo do trio: cada um refaz a conta com o valor novo
  // do seu campo e os dois já digitados nos outros. `unitNum`/`qtdNum`/
  // `dmNum` são do render atual, então não há estado atrasado aqui. As
  // parcelas mantêm o % de cada uma (decisão 138); `valorPP` ainda é o
  // valor de antes da mudança.
  function mudarUnitario(bruto: string) {
    setUnitario(bruto);
    const novo = valorDaPPPorUnidade(parseNumeroLocal(bruto), qtdNum, dmNum);
    setParcelas((prev) => redividirParcelas(prev, valorPP, novo));
  }

  function mudarQuantidade(bruto: string) {
    setQuantidade(bruto);
    const novo = valorDaPPPorUnidade(unitNum, parseNumeroLocal(bruto), dmNum);
    setParcelas((prev) => redividirParcelas(prev, valorPP, novo));
  }

  function mudarDm(bruto: string) {
    setDm(bruto);
    const novo = valorDaPPPorUnidade(unitNum, qtdNum, parseNumeroLocal(bruto));
    setParcelas((prev) => redividirParcelas(prev, valorPP, novo));
  }

  /** O que vai para a action: PP sem parcelamento manda 1 parcela. */
  function parcelasParaEnvio(): Array<{ data_vencimento: string; valor: number }> {
    if (parcelas.length === 0) {
      return [{ data_vencimento: prazoPagamento, valor: valorPP }];
    }
    return parcelas.map((p) => ({
      data_vencimento: p.data_vencimento,
      valor: parseNumeroLocal(p.valor),
    }));
  }

  const hoje = hojeEmSaoPauloIso();

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Dois botões no mesmo formulário: quem diz qual foi é o `submitter`.
    // Enter num campo usa o primeiro, "Salvar" — o seguro.
    const submitter = (e.nativeEvent as SubmitEvent).submitter;
    // Decisão 173: a PP gerada em edição tem um botão só, e ele abre a
    // revisão antes de gravar — as mesmas portas do "Gerar PP".
    if (editandoGerada) {
      if (bloqueioLimite) {
        setErro(bloqueioLimite);
        return;
      }
      if (travaDaAbertura) {
        setErro(travaDaAbertura);
        return;
      }
      if (travaDoCadastro) {
        setErro(travaDoCadastro);
        return;
      }
      if (!validar()) return;
      abrirRevisaoDaEdicao();
      return;
    }
    const acao = submitter?.getAttribute("data-acao");
    // "Solicitar aprovação" passa pelas mesmas portas do "Gerar PP": o
    // Comitê não aprova uma PP que não se gera.
    const gerar = acao === "gerar" || acao === "comite";
    if (gerar && travaDaAbertura) {
      setErro(travaDaAbertura);
      return;
    }
    if (gerar && travaDoCadastro) {
      setErro(travaDoCadastro);
      return;
    }
    // A data salva que perdeu o prazo de envio ainda se salva, mas não gera
    // PP (decisão 157) — o servidor diria o mesmo na revisão. Verba dispensa
    // a data-limite (decisão 291).
    if (
      gerar &&
      prazoPagamento &&
      (negociada
        ? !primeiraNegociadaAceita(prazoPagamento, hoje, feriados)
        : !vencimentoAceitaEnvio(prazoPagamento, hoje, feriados, semPrazoDeEnvio))
    ) {
      setErro(
        `O prazo de envio do vencimento ${isoParaBr(prazoPagamento)} já passou. Escolha outra data para gerar a PP.`,
      );
      return;
    }
    // Decisão 187: no veículo próprio, os deslocamentos se conferem antes
    // do trio (que sai da conta deles).
    if (veiculo) {
      const falta = faltaNosDeslocamentos(deslocamentosParaGravar(deslocamentos, desgastePorKm ?? 0));
      if (falta) {
        setFaltaDeslocamento(true);
        setErro(falta);
        return;
      }
      if (desgastePorKm === null) {
        setErro("Aguarde o desgaste por km carregar e tente de novo.");
        return;
      }
    }
    if (!validar()) return;
    if (acao === "comite") {
      setPedindoComite(true);
      return;
    }
    salvar(gerar);
  }

  /** Salva a PP a emitir e a envia ao Comitê com o motivo (decisão 223). */
  async function salvarESolicitarAprovacao(motivo: string): Promise<string | null> {
    if (!ppId || !itemRealizadoId || ultimaPP === null) {
      return "Não foi possível preparar a PP. Feche o formulário e tente novamente.";
    }
    if (submittingRef.current) return null;
    submittingRef.current = true;
    setSalvando(true);
    try {
      const salvo = await salvarPPAEmitir(ppId, itemRealizadoId, montarDados(), anexosParaAction(), ultimaPP);
      if (!salvo.ok) return salvo.message;
      const pedido = await solicitarAprovacaoDaPP(salvo.id, motivo);
      if (!pedido.ok) return `A PP a emitir foi salva, mas não foi ao Comitê: ${pedido.message}`;
      setPedindoComite(false);
      abortedRef.current = true;
      onSuccess?.("salva", salvo.id);
      onOpenChange(false);
      return null;
    } catch {
      return "Não foi possível confirmar o envio. Confira sua conexão e tente novamente.";
    } finally {
      submittingRef.current = false;
      setSalvando(false);
    }
  }

  /** As checagens do formulário. Devolve false e escreve o erro. */
  function validar(): boolean {
    setErro(null);
    if (!ppId || !itemRealizadoId) {
      setErro("Não foi possível preparar a PP. Feche o formulário e tente novamente.");
      return false;
    }
    if (verbaProducao && !titularTerceiro && !titularId) {
      setErro(reembolso ? "Escolha o titular do reembolso." : "Escolha o titular da verba.");
      return false;
    }
    // Decisão 193: quem não paga pelo cadastro precisa do PIX ou da conta.
    if (pedePagTitular) {
      const problema = problemaDoPagamentoDoTitular(pagTitular, reembolso);
      if (problema) {
        setFaltaPagTitular(true);
        setErro(problema);
        return false;
      }
    }
    // Decisão 259: a pergunta do job, obrigatória como a do item.
    if (perguntaDoJob && concluirAtrasados === null) {
      setFaltaConcluir(true);
      setErro("Responda se esta é a última PP atrasada deste job.");
      refConcluirAtrasados.current?.scrollIntoView({ block: "center" });
      return false;
    }
    if (ultimaPP === null) {
      setFaltaResposta(true);
      setErro("Responda se esta é a última PP deste item.");
      // `behavior` padrão (instantâneo): o suave depende de animação, e
      // animação não roda em aba fora do primeiro plano — o campo ficava
      // fora de vista com o erro na tela.
      refUltimaPP.current?.scrollIntoView({ block: "center" });
      return false;
    }
    if (cartao) {
      const problema = problemaDoCartao(cartaoDados);
      if (problema) {
        setFaltaCartao(true);
        setErro(problema);
        return false;
      }
    }
    if (usaFornecedor && !fornecedorId) {
      setErro("Escolha um fornecedor.");
      return false;
    }
    if (usaFornecedor) {
      const problema = problemaDoPagamento(pagamento);
      if (problema) {
        setFaltaPagamento(true);
        setErro(problema);
        return false;
      }
    }
    if (pelosDocumentos.tipo === "divergente") {
      setErro(DOCUMENTOS_EM_CNPJS_DIFERENTES);
      return false;
    }
    if (!emissoraEfetiva) {
      setErro("Escolha a empresa emissora (o CNPJ da PP).");
      return false;
    }
    if (!prazoPagamento) {
      setErro("Prazo de pagamento é obrigatório.");
      return false;
    }
    if (!servico.trim()) {
      setErro("Serviço é obrigatório.");
      return false;
    }
    if (unitNum <= 0) {
      setErro("R$ Unit. deve ser um número positivo.");
      return false;
    }
    if (qtdNum <= 0) {
      setErro("QT deve ser um número positivo.");
      return false;
    }
    if (dmNum <= 0) {
      setErro("D/M deve ser um número positivo.");
      return false;
    }
    if (valorPP <= 0) {
      setErro("O valor desta PP ficaria zerado. Confira R$ Unit., QT e D/M.");
      return false;
    }
    const parcelasEnvio = parcelasParaEnvio();
    if (parcelasEnvio.some((p) => !p.data_vencimento)) {
      setErro("Toda parcela precisa de uma data de vencimento.");
      return false;
    }
    const problemaParcelas = problemaDasParcelas(parcelas, valorPP);
    if (problemaParcelas) {
      setErro(problemaParcelas);
      return false;
    }
    if (!parcelasFecham(parcelasEnvio.map((p) => p.valor), valorPP)) {
      setErro(
        `A soma das parcelas precisa fechar com o valor da PP (${formatCurrency(valorPP, "BRL")}).`,
      );
      return false;
    }
    // O anexo deixou de travar a geração (02/09/2026): a PP pode nascer
    // sem nota e ficar no job. Quem exige a NF é o envio ao financeiro,
    // no painel do item. Verba de Produção segue sem anexo nos dois
    // momentos — é adiantamento, e as notas entram na prestação de contas.
    // Decisão 364: datas em ordem, justificativa e comprovante.
    if (negociada) {
      const problemaDatas = problemaDasDatasNegociadas(parcelasEnvio.map((p) => p.data_vencimento));
      if (problemaDatas) {
        setErro(problemaDatas);
        return false;
      }
      if (justNegociacao.trim().length < NEGOCIACAO_JUSTIFICATIVA_MIN) {
        setFaltaNegociacao(true);
        setErro(`Justifique a condição negociada (mín. ${NEGOCIACAO_JUSTIFICATIVA_MIN} caracteres).`);
        return false;
      }
      if (!comprovante || comprovante.status === "erro" || comprovante.status === "rejeitado") {
        setFaltaNegociacao(true);
        setErro("Anexe o comprovante da negociação com o fornecedor.");
        return false;
      }
    }
    if (anexos.some((a) => a.status === "uploading" || a.status === "selecionado")) {
      setErro("Aguarde os uploads terminarem antes de continuar.");
      return false;
    }

    if (urgente && justificativa.trim().length < PP_URGENTE_JUSTIFICATIVA_MIN) {
      setFaltaJustificativa(true);
      setErro(
        `Justifique o pagamento urgente (mín. ${PP_URGENTE_JUSTIFICATIVA_MIN} caracteres).`,
      );
      return false;
    }
    if (negociada) {
      if (prazoPagamento !== prazoOriginal && !primeiraNegociadaAceita(prazoPagamento, hoje, feriados)) {
        setErro(
          `O financeiro recebe a PP até 15 dias antes da 1ª parcela: para ${isoParaBr(prazoPagamento)}, o envio teria de ser até ${isoParaBr(limiteDeEnvioNegociado(prazoPagamento, feriados) ?? prazoPagamento)}. A primeira data possível hoje é ${isoParaBr(primeiraDataNegociadaPossivel(hoje, feriados))}.`,
        );
        return false;
      }
      return true;
    }
    // O calendário já só acende janelas (e, na urgência e na verba, as
    // quartas de exceções); isto cobre a data digitada por outro caminho. O
    // servidor checa de novo.
    const quartaFora = !quartaLiberada && ehQuarta(prazoPagamento) && !ehJanelaDePagamento(prazoPagamento);
    if (quartaFora) {
      setErro(
        `A quarta de exceções só vale para verba ou pagamento urgente. Ligue "Pagamento urgente" ou escolha uma janela: a primeira possível hoje é ${isoParaBr(primeiraJanelaComEnvioAberto(hoje, feriados))}.`,
      );
      return false;
    }
    if (
      prazoPagamento !== prazoOriginal &&
      (prazoPagamento < hoje ||
        (!ehJanelaDePagamento(prazoPagamento) && !(quartaLiberada && ehQuarta(prazoPagamento))))
    ) {
      setErro(
        quartaLiberada
          ? "O prazo de pagamento precisa ser, a partir de hoje, uma janela (dia 08 ou 20 — caindo em fim de semana, na segunda-feira seguinte) ou uma quarta de exceções."
          : "O prazo de pagamento precisa ser uma janela a partir de hoje: dia 08 ou 20 — caindo em fim de semana, na segunda-feira seguinte.",
      );
      return false;
    }
    if (prazoPagamento !== prazoOriginal && !vencimentoAceitaEnvio(prazoPagamento, hoje, feriados, semPrazoDeEnvio)) {
      setErro(
        ehJanelaDePagamento(prazoPagamento)
          ? `O prazo de envio do vencimento ${isoParaBr(prazoPagamento)} já passou: o financeiro recebe a PP até 15 dias antes da janela. A primeira data possível hoje é ${isoParaBr(primeiraDataPossivelDoPrazo(hoje, feriados, quartaLiberada, semPrazoDeEnvio))}.`
          : `A quarta ${isoParaBr(prazoPagamento)} só podia ser escolhida até a sexta anterior. A primeira data possível hoje é ${isoParaBr(primeiraDataPossivelDoPrazo(hoje, feriados, quartaLiberada, semPrazoDeEnvio))}.`,
      );
      return false;
    }
    return true;
  }

  /** Os dados do formulário no formato das actions (PP a emitir e edição
   *  da PP gerada). */
  function montarDados() {
    const parcelasEnvio = parcelasParaEnvio();
        const dadosBase = {
          empresa_id: empresaId,
          estabelecimento_id: emissoraEfetiva || null,
          prazo_pagamento: prazoPagamento,
          servico: servico.trim(),
          valor_unitario: unitNum,
          quantidade: qtdNum,
          dias_meses: dmNum,
          especificacoes: especificacoes.trim() || null,
          urgente,
          urgente_justificativa: urgente ? justificativa.trim() : null,
          parcelas: parcelasEnvio,
          // Decisão 364.
          condicao_negociada: negociada ? { justificativa: justNegociacao.trim() } : null,
        };
        const dados = !tipoVerba
          ? {
              ...dadosBase,
              verba_producao: false as const,
              fornecedor_id: cartao ? null : fornecedorId,
              responsavel_verba_id: null,
              pagamento_fora_do_cadastro: cartao ? null : pagamentoParaEnvio(pagamento),
              // Decisão 209.
              cartao_corporativo: cartao
                ? { plataforma: cartaoDados.plataforma.trim(), link: cartaoDados.link.trim() }
                : null,
            }
          : titularTerceiro
            ? {
                // Decisão 164: o terceiro é um fornecedor, com o pagamento dele.
                ...dadosBase,
                verba_producao: true as const,
                tipo_verba: tipoVerba,
                verba_titular_tipo: "fornecedor" as const,
                fornecedor_id: fornecedorId,
                verba_titular_id: null,
                responsavel_verba_id: null,
                pagamento_fora_do_cadastro: pagamentoParaEnvio(pagamento),
              }
            : {
                ...dadosBase,
                verba_producao: true as const,
                tipo_verba: tipoVerba,
                verba_titular_tipo: titularOrigem,
                verba_titular_id: titularId,
                fornecedor_id: null,
                responsavel_verba_id: null,
                // Decisão 193: só de quem não paga pelo cadastro.
                pagamento_do_titular: pedePagTitular ? pagamentoDoTitularParaEnvio(pagTitular) : null,
                // Decisão 187: o tipo do reembolso e, no veículo próprio, a conta.
                ...(reembolso
                  ? {
                      reembolso_tipo: reembolsoTipo ?? ("despesas" as const),
                      deslocamentos: veiculo
                        ? deslocamentosParaGravar(deslocamentos, desgastePorKm ?? DESGASTE_POR_KM_PADRAO)
                        : null,
                    }
                  : {}),
              };
    // Decisão 259: a resposta "Sim, concluir PPs atrasadas" — só quando a
    // pergunta aparece (sem ela, a edição não mexe na resposta gravada).
    return perguntaDoJob ? { ...dados, concluir_pagamentos_atrasados: concluirAtrasados === true } : dados;
  }

  /** Os anexos que vão para as actions: só os que já subiram. Verba não
   *  leva anexo — as notas vão na prestação de contas. */
  function anexosParaAction() {
    // Decisão 187: o reembolso leva os comprovantes, com a data e o valor.
    if (reembolso) return anexos.filter((a) => a.status === "ok").map(comprovanteDoReembolsoParaEnvio);
    return verbaProducao ? [] : anexos.filter((a) => a.status === "ok").map(anexoParaEnvio);
  }

  /** Salva a PP a emitir. Com `gerar`, o painel abre a revisão dela. */
  function salvar(gerar: boolean) {
    if (!ppId || !itemRealizadoId || ultimaPP === null) return;

    // Lock síncrono contra double-submit (pending do useTransition ativa 1
    // render depois — clique duplo rápido passa pelo disabled=pending).
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSalvando(true);

    startTransition(async () => {
      try {
        const dados = montarDados();
        const res = await salvarPPAEmitir(
          ppId,
          itemRealizadoId,
          dados,
          anexosParaAction(),
          ultimaPP,
        );
        if (!res.ok) {
          setErro(res.message);
          return;
        }
        // Sucesso: fecha e o efeito abaixo pede o refresh fora da transição.
        abortedRef.current = true;
        onSuccess?.(gerar ? "revisar" : "salva", res.id);
        onOpenChange(false);
      } catch {
        setErro("Não foi possível confirmar o salvamento da PP. Confira sua conexão e tente novamente. Os dados preenchidos continuam neste formulário.");
      } finally {
        submittingRef.current = false;
        setSalvando(false);
      }
    });
  }

  // Detecta sucesso e dispara refresh FORA do startTransition principal
  // (via ref pra evitar dep instável no useEffect).
  React.useEffect(() => {
    if (!open) {
      // Se drawer fechou por sucesso (abortedRef=true), refresh a página
      // pra pegar a nova PP e os ícones Ver/Cancelar aparecerem na trilha.
      if (abortedRef.current) {
        router.refresh();
      }
    }
  }, [open, router]);

  // ---- Decisão 173: a revisão antes de salvar a edição da PP gerada ----
  const [revisaoDaEdicao, setRevisaoDaEdicao] = React.useState<PPAEmitir | null>(null);
  const [erroDaRevisao, setErroDaRevisao] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!open) setRevisaoDaEdicao(null);
  }, [open]);

  /** A PP como vai ficar, no formato que a revisão lê. */
  function abrirRevisaoDaEdicao() {
    if (!ppGeradaEditando) return;
    const dados = montarDados();
    const base = ppGeradaComoAEmitir(ppGeradaEditando);
    setErroDaRevisao(null);
    setRevisaoDaEdicao({
      ...base,
      verba_producao: dados.verba_producao,
      fornecedor_id: dados.fornecedor_id ?? null,
      responsavel_verba_id: dados.responsavel_verba_id ?? null,
      tipo_verba: "tipo_verba" in dados ? (dados.tipo_verba ?? null) : null,
      verba_titular_tipo: "verba_titular_tipo" in dados ? (dados.verba_titular_tipo ?? null) : null,
      servico: dados.servico,
      valor: valorPP,
      dados: dados as DadosDaPPAEmitir,
      anexos: anexosParaAction().map((a) => ({
        id: a.anexo_id,
        arquivo_path: a.path,
        arquivo_nome_original: a.nome_original,
        arquivo_tamanho_bytes: a.tamanho_bytes,
        arquivo_mimetype: a.mimetype,
        documento_tipo: a.documento_tipo,
        documento_numero: a.documento_numero,
        nf_data_emissao: a.nf_data_emissao,
        nf_valor: a.nf_valor,
        nf_tomador_estabelecimento_id: a.nf_tomador_estabelecimento_id,
        nf_valor_na_pp: a.nf_valor_na_pp,
        created_at: "",
      })),
    });
  }

  /** O "Salvar alterações" da revisão: grava a PP gerada no lugar. */
  function salvarEdicao() {
    if (!ppGeradaEditando || !revisaoDaEdicao || ultimaPP === null) return;
    if (submittingRef.current) return;
    submittingRef.current = true;
    const alvo = ppGeradaEditando;
    // O formulário não muda com a revisão aberta: os dados são os dela.
    const dados = montarDados();
    startTransition(async () => {
      try {
        const res = await editarPPGerada(alvo.id, dados, anexosParaAction(), ultimaPP);
        if (!res.ok) {
          setErroDaRevisao(res.message);
          return;
        }
        abortedRef.current = true;
        setRevisaoDaEdicao(null);
        onSuccess?.("editada", res.codigo);
        onOpenChange(false);
      } finally {
        submittingRef.current = false;
      }
    });
  }

  /** Quem recebe, pelo nome — a primeira linha da revisão. */
  const nomeDeQuemRecebe =
    verbaProducao && !titularTerceiro
      ? (itensDoTitular.find((i) => i.value === titularId)?.label ?? "—")
      : (() => {
          const f = fornecedoresVisiveis.find((x) => x.id === fornecedorId);
          return f ? (f.razao_social ?? f.nome) : "—";
        })();

  /** Falta escolher quem recebe: o fornecedor ou o titular. */
  const faltaQuemRecebe = cartao ? false : verbaProducao && !titularTerceiro ? !titularId : !fornecedorId;
  // O motivo precisa aparecer mesmo sem submit: um botão disabled não
  // dispara validação, e a escolha do pagamento pode estar fora da tela.
  const pendenciaParaSalvar = faltaQuemRecebe
    ? verbaProducao && !titularTerceiro
      ? reembolso ? "Escolha o titular do reembolso." : "Escolha o titular da verba."
      : "Escolha um fornecedor."
    : usaFornecedor && pagamento.semCadastro && (pagamento.escolha === null || pagamento.escolha === "cadastro")
      ? problemaDoPagamento(pagamento)
      : null;
  const avisoDeEspera = !ppId
    ? "Preparando a PP. Aguarde para salvar ou gerar."
    : anexos.some((a) => a.status === "uploading" || a.status === "selecionado")
      ? "Aguarde os uploads terminarem antes de salvar ou gerar a PP."
      : null;
  const avisoDoFormulario = erro ?? avisoDeEspera ?? pendenciaParaSalvar;

  if (!open || !itemRealizadoId) return null;

  /** Os campos da NF de um arquivo — na lista e, `compacta`, na coluna da
   *  tela lado a lado. */
  /** O tipo do documento. O arquivo que passa a dizer o CNPJ (NF, fatura ou
   *  recibo) nasce com a empresa emissora de agora — a que outro documento
   *  já definiu, ou a do seletor (revisão da 156). */
  function mudarTipo(id: string, t: DocumentoTipo) {
    const a = anexos.find((x) => x.id === id);
    const passaADizer = !!a && documentoTemCnpj(t) && !documentoTemCnpj(a.tipo);
    mudar(id, passaADizer && a ? { tipo: t, nf: { ...a.nf, tomador: emissoraEfetiva || a.nf.tomador } } : { tipo: t });
  }

  /** "Contra qual CNPJ" da fatura e do recibo (revisão da 156). */
  function cnpjDoDocumento(id: string) {
    const a = anexos.find((x) => x.id === id);
    if (!a) return null;
    return (
      <CnpjDoDocumento
        valor={a.nf.tomador}
        onChange={(v) => mudarNf(id, { tomador: v })}
        tomadores={tomadores}
        tomadorEsperado={emissoraEfetiva || null}
        empresaNome={nomeDoCnpj}
        idBase={`pp-doc-${id}`}
        disabled={pending}
        lidoPelaIA={a.leitura?.estado === "lido" && a.leitura.campos.includes("tomador")}
      />
    );
  }

  /** Decisão 187: número, data e valor do comprovante de despesa — opcionais
   *  aqui, cobrados no envio ao financeiro. */
  function camposDoComprovante(id: string) {
    const a = anexos.find((x) => x.id === id);
    if (!a) return null;
    return (
      <CamposDoComprovante
        anexo={a}
        onNumero={(n) => (a.tipo === "nota_fiscal" ? mudarNf(id, { numero: n }) : mudar(id, { numero: n }))}
        onData={(iso) => mudarNf(id, { emissao: iso })}
        onValor={(v) => mudarNf(id, { valor: v })}
        hoje={hoje}
        destacarFaltas={false}
        disabled={pending}
      />
    );
  }

  function camposDaNf(id: string, compacta: boolean) {
    const a = anexos.find((x) => x.id === id);
    if (!a) return null;
    return (
      <NfDoAnexo
        nf={a.nf}
        onMudar={(parte) => mudarNf(id, parte)}
        faltas={[]}
        idBase={`${compacta ? "conferencia" : "pp-nf"}-${id}`}
        tomadores={tomadores}
        tomadorEsperado={emissoraEfetiva || null}
        empresaNome={nomeDoCnpj}
        existente={notaExistenteDe(existentes, a.nf.numero)}
        valorPP={valorPP}
        compacta={compacta}
        disabled={pending}
        anexoPath={a.path || null}
        anexoMimetype={a.mime}
        fornecedores={fornecedoresVisiveis}
        fornecedorAtualId={fornecedorId || null}
        fornecedorAtualNome={fornecedoresVisiveis.find((f) => f.id === fornecedorId)?.nome ?? null}
        servicoAtual={servico}
        onUsarDescricao={(d) => setServico(d)}
        leitura={a.leitura}
      />
    );
  }

  /** O campo Fornecedor (combo, +/lápis e Pagamento). A verba de um
   *  terceiro (decisão 164) usa o mesmo, com a caixa no canto do rótulo. */
  function campoFornecedor(noRotulo: React.ReactNode) {
    return (
                <div className={noRotulo ? "relative" : undefined}>
                  <label className="text-xs font-medium">Fornecedor *</label>
                  {noRotulo}
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      {/* Combo com busca desde 09/09/2026 (desenho "PP -
                          Campo Fornecedor"): a lista passou de dezenas de
                          nomes, e rolar um Select para achar um deles
                          custava mais que digitar. Procura por nome E por
                          documento, que é o que separa homônimos. */}
                      <Combobox
                        items={itensFornecedor}
                        buscar={buscarItensFornecedor}
                        value={fornecedorId || null}
                        onChange={(v) => {
                          setFornecedorId(v ?? "");
                          setPagamento(PAGAMENTO_PELO_CADASTRO);
                          setFaltaPagamento(false);
                        }}
                        placeholder="Escolha o fornecedor"
                        buscaPlaceholder="Escreva o nome ou o documento"
                        limpavel
                        acaoSemResultado={
                          podeCadastrarFornecedor
                            ? {
                                rotulo: (busca) =>
                                  `Cadastrar “${busca}” como novo fornecedor`,
                                onClick: (busca) => {
                                  setNomeSugerido(busca);
                                  setFornecedorEditando(null);
                                  setNovoFornecedorOpen(true);
                                },
                              }
                            : undefined
                        }
                      />
                    </div>
                    {/* O MESMO botão, dois papéis: "+" cadastra sem sair
                        da PP (decisão 048); com um fornecedor escolhido
                        ele vira o lápis e abre o cadastro dele para
                        revisão. O ✕ de dentro do campo é o caminho de
                        volta para o "+".

                        Criar aqui é `cadastros.fornecedores.inline`, que o
                        GP, o produtor e o freela têm porque a PP é o fluxo
                        deles; editar é o mesmo `.inline` desde a decisão
                        177, ou `.editar` (administrador e financeiro). O
                        gate segue o papel do botão, e não o botão. */}
                    {(fornecedorId ? podeEditarFornecedor : podeCadastrarFornecedor) && (
                    <button
                      type="button"
                      onClick={() => {
                        setNomeSugerido("");
                        setFornecedorEditando(
                          fornecedorId ? fornecedorId : null,
                        );
                        setNovoFornecedorOpen(true);
                      }}
                      disabled={pending}
                      title={
                        fornecedorId
                          ? "Editar cadastro do fornecedor"
                          : "Cadastrar fornecedor"
                      }
                      aria-label={
                        fornecedorId
                          ? "Editar cadastro do fornecedor"
                          : "Cadastrar fornecedor"
                      }
                      className={cn(
                        "inline-flex h-10 w-10 flex-none items-center justify-center rounded-lg border border-border bg-white text-california-red transition-colors hover:border-california-red/40 hover:bg-california-red/[0.06] disabled:opacity-50",
                        cadastroIncompleto && "border-california-red/60 ring-[3px] ring-california-red/15",
                      )}
                    >
                      {fornecedorId ? (
                        <Pencil className="h-4 w-4" />
                      ) : (
                        <Plus className="h-[17px] w-[17px]" />
                      )}
                    </button>
                    )}
                  </div>
                  {cadastroIncompleto ? (
                    <div
                      role="status"
                      className="mt-2 flex items-start gap-2 rounded-lg border border-california-red/30 bg-california-red/[0.06] px-3 py-2 text-[12px] leading-snug text-california-red"
                    >
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-none" />
                      <span>
                        <b className="font-semibold">Cadastro incompleto:</b> falta{" "}
                        {listarPendencias(faltaNoCadastro)}.{" "}
                        {podeEditarFornecedor ? (
                          <>
                            Clique no lápis <Pencil className="mb-0.5 inline h-3 w-3" aria-label="lápis" /> ao
                            lado para completar e gerar a PP.
                          </>
                        ) : (
                          <>Peça ao financeiro para completar; até lá a PP não é gerada.</>
                        )}
                      </span>
                    </div>
                  ) : (
                  <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">
                    {fornecedorId
                      ? podeEditarFornecedor
                        ? "O lápis abre o cadastro deste fornecedor. O ✕ limpa o campo e traz o + de volta."
                        : "O ✕ limpa o campo. Revisar o cadastro de um fornecedor é com o financeiro."
                      : podeCadastrarFornecedor
                      ? "Escreva para buscar na lista. O + cadastra um fornecedor novo sem sair da PP."
                      : "Escreva para buscar na lista. Cadastro de fornecedor é com o financeiro."}
                  </p>
                  )}
                  {fornecedorId && (
                    <div className="mt-3">
                      <PagamentoDaPPField
                        fornecedorId={fornecedorId}
                        valor={pagamento}
                        onChange={setPagamento}
                        destacarFalta={faltaPagamento}
                        disabled={pending}
                      />
                    </div>
                  )}
                </div>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="sm:max-w-2xl">
        <DialogHeader className="px-6 pt-6 pb-4 border-b border-border">
          <DialogTitle>
            {ppGeradaEditando
              ? `Editar ${ppGeradaEditando.codigo}`
              : editando
                ? refaz
                  ? `Editar e reemitir a ${refaz.codigo}`
                  : "Editar PP a emitir"
                : "Novo Pedido de Produção"}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-col flex-1 overflow-hidden" aria-busy={salvando}>
          <div className="flex-1 space-y-4 p-6 overflow-y-auto">
            {/* Decisão 259: a PP de pagamento atrasado, com a competência e
                o motivo da liberação. */}
            {pagamentoAtrasado && <FaixaDoFormularioAtrasado liberacao={pagamentoAtrasado} />}
            {/* Reemitindo uma PP rejeitada: o motivo no topo (decisão 153;
                "Editar e Reemitir PP" desde 19/10/2026). */}
            {refaz && (
              <div className="rounded-xl border border-california-red/30 bg-california-red/5 px-4 py-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-california-red">
                  Reemitindo a <span className="font-mono">{refaz.codigo}</span>, rejeitada pelo financeiro
                </p>
                <p className="mt-1 text-[12.5px] leading-snug text-foreground">
                  {refaz.motivo_rejeicao || "— sem motivo informado"}
                </p>
                <p className="mt-1.5 text-[11.5px] leading-snug text-muted-foreground">
                  Os dados e os anexos da <span className="font-mono">{refaz.codigo}</span> já estão aqui. Ajuste o que
                  o financeiro apontou e gere a PP nova, com outro código.
                </p>
              </div>
            )}
            {/* Decisão 173: a PP pronta para envio perde a marca ao salvar. */}
            {ppGeradaEditando?.pronta_para_envio_em && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[12px] leading-snug text-amber-800">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-none" />
                Esta PP está pronta para envio. Ao salvar, a marca sai e os documentos precisam ser conferidos de novo.
              </div>
            )}
            <div className="rounded-lg border border-border bg-muted/30 p-3">
              <p className="text-xs text-muted-foreground">Item</p>
              <p className="font-medium">{itemDescricao}</p>
              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <p className="text-xs text-muted-foreground">Orçado do item</p>
                  <p className="font-mono font-semibold">{formatCurrency(valorOrcado, "BRL")}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Planejado do item</p>
                  <p className={cn("font-mono font-semibold", acimaDoOrcado(valorPlanejado, valorOrcado) && NUMEROS_PLANILHA.excedente)}>
                    {formatCurrency(valorPlanejado, "BRL")}
                  </p>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    {formatUnitario(unitarioPlanejado)} ×{" "}
                    {formatFator(quantidadePlanejada)} ×{" "}
                    {formatFator(dmPlanejado)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Em PPs emitidas</p>
                  <p
                    className={cn(
                      "flex items-center gap-1.5 font-mono font-semibold",
                      (passaPlanejado || passaOrcado) && "text-california-red",
                    )}
                  >
                    {formatCurrency(previaEmPPs, "BRL")}
                    {passaOrcado ? (
                      <span title="Acima do orçado"><ShieldAlert aria-label="Acima do orçado" className="h-3.5 w-3.5 text-california-red" /></span>
                    ) : passaPlanejado ? (
                      <span title="Acima do planejado"><AlertTriangle aria-label="Acima do planejado" className="h-3.5 w-3.5 text-amber-700" /></span>
                    ) : null}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    com esta PP · sem teto por PP
                  </p>
                </div>
              </div>
            </div>

            {/* Fornecedor & Empresa */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Fornecedor & Empresa
              </h3>

              {/* O switch "Verba" e qual verba (decisão 164). Trocar de tipo
                  limpa quem recebe, como o switch fazia. */}
              <TipoDaPPField
                // Decisão 259: a PP de pagamento atrasado nunca é verba de
                // produção (o reembolso e o cartão continuam).
                semVerba={pagamentoAtrasado !== null}
                tipo={tipoVerba}
                reembolsoTipo={reembolsoTipo}
                cartao={cartao}
                onCartao={() => {
                  // Decisão 209: o cartão não tem fornecedor nem titular.
                  setCartao(true);
                  setFornecedorId("");
                  setTitularId("");
                  setTitularOrigem(null);
                  setTitularTerceiro(false);
                  setPagamento(PAGAMENTO_PELO_CADASTRO);
                  setFaltaPagamento(false);
                  if (tipoVerba !== null) {
                    setTipoVerba(null);
                    setReembolsoTipo(null);
                    if (!urgente) tirarAQuartaDoPrazo();
                  }
                }}
                onChange={(t, r) => {
                  if (cartao) {
                    setCartao(false);
                    setCartaoDados(CARTAO_VAZIO);
                    setFaltaCartao(false);
                  }
                  if (t === tipoVerba && r === reembolsoTipo) return;
                  if (t !== tipoVerba) {
                    setFornecedorId("");
                    setTitularId("");
                    setTitularOrigem(null);
                    setTitularTerceiro(false);
                    setPagamento(PAGAMENTO_PELO_CADASTRO);
                    setFaltaPagamento(false);
                    setTipoVerba(t);
                    // Fora da verba (e do reembolso), a quarta só vale com
                    // urgência (172).
                    if (t === null && !urgente) tirarAQuartaDoPrazo();
                  }
                  // Decisão 187: despesas ou veículo próprio. Trocar entre
                  // os dois mantém o titular.
                  setReembolsoTipo(r);
                  setFaltaDeslocamento(false);
                }}
                disabled={pending}
              />

              {/* Valor desta PP — as mesmas colunas do item na planilha.
                  Fica logo abaixo do switch porque primeiro se decide se é
                  verba de produção, depois quanto vale a PP: quando o prazo
                  de pagamento é escolhido, o dinheiro já está definido.
                  No reembolso de veículo próprio (decisão 187), o valor é a
                  conta dos deslocamentos, e o trio fica total × 1 × 1. */}
              {veiculo && (
                <DeslocamentosDoReembolsoField
                  valor={deslocamentos}
                  onChange={setDeslocamentos}
                  onTotal={(total) => {
                    const texto = total > 0 ? total.toFixed(2).replace(".", ",") : "";
                    setUnitario(texto);
                    setQuantidade(texto ? "1" : "");
                    setDm(texto ? "1" : "");
                    setParcelas((prev) => redividirParcelas(prev, valorPP, total));
                  }}
                  desgastePorKm={desgastePorKm}
                  destacarFaltas={faltaDeslocamento}
                  hoje={hoje}
                  disabled={pending}
                />
              )}
              <div
                className={cn("space-y-3 rounded-lg border border-border bg-muted/20 p-3", veiculo && "hidden")}
              >
                <div className="flex items-baseline justify-between gap-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Valor desta PP
                  </h4>
                  <span className="text-[11px] text-muted-foreground">
                    mesmas colunas do item na planilha
                  </span>
                </div>

                <div className="grid grid-cols-[1.5fr_0.75fr_0.75fr] gap-2.5">
                  <div>
                    <label className="text-xs font-medium">R$ Unit. *</label>
                    <Input
                      value={unitario}
                      onChange={(e) => mudarUnitario(e.target.value)}
                      className="no-spinner text-right font-mono font-semibold"
                      inputMode="decimal"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium">QT *</label>
                    <Input
                      value={quantidade}
                      onChange={(e) => mudarQuantidade(e.target.value)}
                      className="no-spinner text-right font-mono font-semibold"
                      inputMode="decimal"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium">D/M *</label>
                    <Input
                      value={dm}
                      onChange={(e) => mudarDm(e.target.value)}
                      className="no-spinner text-right font-mono font-semibold"
                      inputMode="decimal"
                    />
                  </div>
                </div>

                <div className="flex items-end justify-between gap-4 border-t border-border pt-3">
                  <div>
                    <p className="text-[11px] text-muted-foreground">
                      Valor desta PP
                    </p>
                    <p className="font-mono text-[11px] text-muted-foreground">
                      {valorPP > 0
                        ? `${formatUnitario(unitNum)} × ${formatFator(qtdNum)} × ${formatFator(dmNum)}`
                        : "preencha os três campos"}
                    </p>
                  </div>
                  <span className="font-mono text-[22px] font-bold leading-none">
                    {valorPP > 0 ? formatCurrency(valorPP, "BRL") : "—"}
                  </span>
                </div>

                {(passaOrcado || passaPlanejado) && (
                  <div role="status" className={cn("flex items-center gap-2 rounded-lg border px-3 py-2.5", passaOrcado ? "border-california-red/30 bg-california-red/5 text-california-red" : "border-amber-300/70 bg-amber-50 text-amber-900")}>
                    {passaOrcado ? <ShieldAlert className="h-3.5 w-3.5 flex-none" /> : <AlertTriangle className="h-3.5 w-3.5 flex-none text-amber-700" />}
                    <span className="text-[11px] font-semibold leading-relaxed">
                      {passaOrcado ? "O acumulado deste item ultrapassa o orçado" : "O acumulado está acima do planejado"}
                    </span>
                  </div>
                )}
              </div>

              {/* Decisão 156: a "Empresa emissora" é o CNPJ da PP — sai no
                  PDF e é contra ele que o fornecedor emite a nota. A empresa
                  gerencial vem do job e não se escolhe. Desde a decisão 161
                  ela vem ANTES do fornecedor (pedido do Tiago, 09/10/2026):
                  primeiro quem contrata, depois quem recebe. */}
              <div>
                <label className="text-xs font-medium">Empresa emissora *</label>
                {/* Revisão da 156 (16/10/2026): o documento com CNPJ define
                    a empresa emissora e o seletor trava; sem documento, vale
                    a escolha daqui. */}
                <Select
                  value={emissoraEfetiva || undefined}
                  onValueChange={setCnpjId}
                  disabled={pelosDocumentos.tipo === "documento"}
                >
                  <SelectTrigger aria-label="Empresa emissora">
                    <SelectValue placeholder="Escolha o CNPJ" />
                  </SelectTrigger>
                  <SelectContent>
                    {tomadores.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.nome} · <span className="font-mono">{t.cnpj}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {pelosDocumentos.tipo === "divergente" ? (
                  <p className="mt-1 text-[11px] font-semibold text-california-red">{DOCUMENTOS_EM_CNPJS_DIFERENTES}</p>
                ) : (
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {documentoDaEmissora ? (
                      <>
                        <Lock className="mr-1 inline h-3 w-3 align-[-1px]" />
                        Definida pelo documento: {rotuloDoDocumento(documentoDaEmissora)}. Para mudar, corrija o CNPJ no
                        documento.{" "}
                      </>
                    ) : (
                      reembolso
                        ? "Quem paga o reembolso. "
                        : "Quem paga a PP. Com nota, fatura ou recibo anexado, vale o CNPJ do documento. "
                    )}
                    Empresa gerencial do job:{" "}
                    {(() => {
                      const g = empresas.find((e) => e.id === empresaId);
                      return g ? (g.nome_fantasia ?? g.razao_social) : "—";
                    })()}
                    .
                  </p>
                )}
              </div>

              {/* Fornecedor (modo normal) ou Titular da verba (modo verba,
                  as três desde a decisão 171) */}
              {cartao ? (
                <CartaoCorporativoField
                  valor={cartaoDados}
                  onChange={setCartaoDados}
                  destacarFalta={faltaCartao}
                  disabled={pending}
                />
              ) : verbaProducao && !titularTerceiro ? (
                <div>
                  <TitularDaVerbaField
                    rotulo={reembolso ? "Titular do reembolso *" : undefined}
                    semTerceiro={reembolso}
                    itens={itensDoTitular}
                    carregando={pessoas === null}
                    titularId={titularId}
                    onTitular={(id) => {
                      // Decisão 193: o pagamento era de outra pessoa.
                      setPagTitular(PAGAMENTO_DO_TITULAR_VAZIO);
                      setFaltaPagTitular(false);
                      setTitularId(id);
                      setTitularOrigem(pessoas?.find((p) => p.id === id)?.origem ?? null);
                    }}
                    terceiro={false}
                    onTerceiro={(v) => {
                      setTitularTerceiro(v);
                      setTitularId("");
                      setTitularOrigem(null);
                      setFornecedorId("");
                      setPagamento(PAGAMENTO_PELO_CADASTRO);
                      setFaltaPagamento(false);
                    }}
                    disabled={pending}
                  />
                  {/* Decisão 193: de onde sai o pagamento do titular. */}
                  {pessoaDoTitular && pessoaDoTitular.pagaPeloCadastro && (
                    <PagamentoPeloCadastro origem={pessoaDoTitular.origem} />
                  )}
                  {pessoaDoTitular && !pessoaDoTitular.pagaPeloCadastro && (
                    <div className="mt-3">
                      <PagamentoDoTitularField
                        key={`${drawerKey}-${titularId}-${vezPagTitular}`}
                        origem={pessoaDoTitular.origem}
                        valor={pagTitular}
                        onChange={setPagTitular}
                        destacarFalta={faltaPagTitular}
                        disabled={pending}
                      />
                    </div>
                  )}
                </div>
              ) : verbaProducao ? (
                campoFornecedor(
                  <CaixaTerceiro
                    marcado
                    onChange={(v) => {
                      setTitularTerceiro(v);
                      setFornecedorId("");
                      setPagamento(PAGAMENTO_PELO_CADASTRO);
                      setFaltaPagamento(false);
                    }}
                    disabled={pending}
                  />,
                )
              ) : (
                campoFornecedor(null)
              )}

              {/* Prazo e Parcelas dividem a linha: o prazo é o vencimento
                  da 1ª parcela, e o seletor ao lado diz em quantas vezes o
                  fornecedor recebe. Desde 14/09/2026 os dois obedecem às
                  janelas de pagamento (decisão 077). */}
              <div className="grid grid-cols-[190px_1fr] gap-3">
                <div>
                  <label className="text-xs font-medium">Prazo de pagamento *</label>
                  <DatePicker
                    key={`prazo-${drawerKey}-${prazoVez}`}
                    name="prazo_pagamento"
                    defaultValue={prazoPagamento}
                    onDateChange={(date) => mudarPrazo(dateToIso(date))}
                    dateDisabled={
                      negociada
                        ? (d: Date) => dateToIso(d) !== prazoOriginal && !primeiraNegociadaAceita(dateToIso(d), hoje, feriados)
                        : diaForaDaJanela(hoje, prazoOriginal, feriados, quartaLiberada, semPrazoDeEnvio)
                    }
                    diasMarcados={negociada ? undefined : quartaMarcada(hoje, feriados, quartaLiberada, semPrazoDeEnvio)}
                    legenda={negociada ? undefined : quartaLiberada ? <LegendaDaQuarta /> : undefined}
                  />
                  {/* Decisão 364: na negociada, até 15 dias antes da 1ª parcela. */}
                  {negociada ? (
                    prazoPagamento && (
                      <p className="text-[11px] leading-snug text-muted-foreground">
                        Envio ao financeiro até {isoParaBr(limiteDeEnvioNegociado(prazoPagamento, feriados) ?? prazoPagamento)}.
                      </p>
                    )
                  ) : (
                    <EnvioAte vencimento={prazoPagamento} feriados={feriados} semPrazoDeEnvio={semPrazoDeEnvio} />
                  )}
                  {urgente && !prazoPagamento && (
                    <p className="text-[11px] leading-snug text-california-red">
                      Escolha o prazo de novo: as quartas de exceções estão liberadas.
                    </p>
                  )}
                </div>
                {cartao ? (
                  <div>
                    <span className="text-xs font-medium">Parcelas</span>
                    <p className="flex h-11 items-center text-[12.5px] text-muted-foreground">
                      Na fatura do cartão, pelo financeiro.
                    </p>
                  </div>
                ) : (
                <div>
                  <span className="text-xs font-medium">Parcelas</span>
                  <div
                    role="radiogroup"
                    aria-label="Parcelas"
                    className="flex h-11 items-center gap-1.5"
                  >
                    {[1, 2, 3, 4, 5, 6].map((n) => {
                      const ativo = !maisDeSeis && numeroDeParcelas === n;
                      return (
                        <button
                          key={n}
                          type="button"
                          role="radio"
                          aria-checked={ativo}
                          onClick={() => {
                            setMaisDeSeis(false);
                            mudarNumeroDeParcelas(n);
                          }}
                          disabled={pending}
                          className={cn(
                            "h-9 w-9 flex-none rounded-lg border font-mono text-[13px] font-semibold transition-colors disabled:opacity-50",
                            ativo
                              ? "border-foreground bg-foreground text-white"
                              : "border-border bg-white hover:bg-muted/60",
                          )}
                        >
                          {n}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      role="radio"
                      aria-checked={maisDeSeis}
                      onClick={() => {
                        setMaisDeSeis(true);
                        if (numeroDeParcelas < 7) {
                          setParcelasTexto("7");
                          mudarNumeroDeParcelas(7);
                        } else {
                          setParcelasTexto(String(numeroDeParcelas));
                        }
                      }}
                      disabled={pending}
                      className={cn(
                        "h-9 flex-none rounded-lg border px-2.5 text-[12.5px] font-semibold transition-colors disabled:opacity-50",
                        maisDeSeis
                          ? "border-foreground bg-foreground text-white"
                          : "border-border bg-white hover:bg-muted/60",
                      )}
                    >
                      Mais de 6…
                    </button>
                    {maisDeSeis && (
                      <Input
                        aria-label={`Número de parcelas (7 a ${MAX_PARCELAS})`}
                        value={parcelasTexto}
                        onChange={(e) => {
                          const texto = e.target.value.replace(/\D/g, "").slice(0, 2);
                          setParcelasTexto(texto);
                          const n = Number(texto);
                          if (n >= 7 && n <= MAX_PARCELAS) mudarNumeroDeParcelas(n);
                        }}
                        onBlur={() => {
                          const n = Math.max(
                            7,
                            Math.min(MAX_PARCELAS, Number(parcelasTexto) || 7),
                          );
                          setParcelasTexto(String(n));
                          mudarNumeroDeParcelas(n);
                        }}
                        className="no-spinner h-9 w-14 text-center font-mono"
                        inputMode="numeric"
                      />
                    )}
                  </div>
                  {maisDeSeis && (
                    <p className="text-[11px] text-muted-foreground">
                      De 7 a {MAX_PARCELAS} parcelas.
                    </p>
                  )}
                </div>
                )}
              </div>
              {!negociada && (
                <>
                  <AvisoPrazoForaDaJanela
                    prazo={prazoPagamento}
                    original={prazoOriginal}
                    quartaLiberada={quartaLiberada}
                  />
                  <AvisoPrazoDeEnvioPerdido
                    prazo={prazoPagamento}
                    hojeIso={hoje}
                    feriados={feriados}
                    quartaLiberada={quartaLiberada}
                    semPrazoDeEnvio={semPrazoDeEnvio}
                  />
                </>
              )}
              {avisoQuarta && <AvisoQuartaSemUrgencia de={avisoQuarta.de} para={avisoQuarta.para} />}

              {parcelas.length > 1 && (
                <CondicaoNegociadaField
                  passaPorAprovacoes={comiteDaPP.negociada.vale && !comiteDaPP.aprovaDireto}
                  ligada={negociada}
                  onLigar={mudarNegociada}
                  justificativa={justNegociacao}
                  onJustificativa={setJustNegociacao}
                  comprovante={
                    comprovante
                      ? { nome: comprovante.nome, status: comprovante.status, mensagem: comprovante.mensagem }
                      : null
                  }
                  onArquivo={(arquivo) => {
                    // Um comprovante só: o novo substitui o anterior.
                    if (comprovante) void remover(comprovante.id);
                    void subir([arquivo], "negociacao");
                    setErro(null);
                  }}
                  onRemover={() => comprovante && void remover(comprovante.id)}
                  destacarFalta={faltaNegociacao}
                  disabled={pending}
                />
              )}
              {parcelas.length > 1 && (
                <ParcelasDaPPField
                  negociada={negociada}
                  feriados={feriados}
                  parcelas={parcelas}
                  setParcelas={setParcelas}
                  valorPP={valorPP}
                  disabled={pending}
                  onMudarData={mudarDataDeUmaParcela}
                />
              )}

              <UrgenciaPPField
                liberaQuartas={!verbaProducao}
                urgente={urgente}
                justificativa={justificativa}
                onUrgenteChange={mudarUrgencia}
                onJustificativaChange={setJustificativa}
                destacarFalta={faltaJustificativa}
                disabled={pending}
              />
            </div>

            {/* Servico */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Serviço
              </h3>

              <div>
                <label className="text-xs font-medium">Descrição do serviço *</label>
                <Input
                  value={servico}
                  onChange={(e) => setServico(e.target.value)}
                  maxLength={500}
                />
              </div>

              {/* QT saiu daqui: era o mesmo número do bloco de valor, em
                  dois campos distantes um do outro. Serviço fica só com
                  descrição e especificações. */}
              <div>
                <label className="text-xs font-medium">Especificações (opcional)</label>
                <textarea
                  value={especificacoes}
                  onChange={(e) => setEspecificacoes(e.target.value)}
                  maxLength={2000}
                  rows={3}
                  className="w-full rounded border border-border p-2 text-sm"
                />
              </div>
            </div>

            {/* Anexos (decisões 152 e 153): opcionais para salvar e gerar,
                obrigatórios no envio ao financeiro. Verba de produção segue
                sem anexo: as notas entram na prestação de contas. */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {reembolso
                  ? veiculo
                    ? "Comprovantes do deslocamento (obrigatórios para o envio ao financeiro)"
                    : "Comprovantes da despesa (obrigatórios para o envio ao financeiro)"
                  : tipoVerba
                  ? `Anexos (não exigidos na ${rotuloDaVerbaMinusculo(tipoVerba)})`
                  : cartao
                  ? "Anexos (não exigidos no cartão corporativo)"
                  : envioDispensaNf(midiaSystem)
                  ? "Anexos (opcionais na auditoria da Mídia System)"
                  : "Anexos (obrigatórios para o envio ao financeiro)"}
              </h3>
              {tipoVerba && !reembolso ? (
                <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                  {rotuloDaVerbaMinusculo(tipoVerba).replace(/^v/, "V")} é adiantamento: a PP sai antes de existir nota
                  e as notas entram na prestação de contas.
                </p>
              ) : (
                <>
                  {/* Decisão 153, entrega 3: os documentos lado a lado, como
                      no Contas a Pagar. */}
                  {reembolso && (
                    <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                      {veiculo
                        ? "A foto da quilometragem, o print do mapa ou o que comprovar o deslocamento — agora ou no envio."
                        : "O cupom, a nota ou o recibo de cada gasto, com número, data e valor — agora ou no envio."}
                    </p>
                  )}
                  {itensDaLista(anexos).length > 0 && !reembolso && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => setLadoALado({ foco: itensDaLista(anexos)[0]?.id ?? null })}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-california-red/40 hover:text-california-red"
                      >
                        <Columns2 className="h-3.5 w-3.5" />
                        Ver documentos lado a lado
                      </button>
                    </div>
                  )}
                  {/* Decisão 161: paga por boleto, o envio exige o boleto e a nota;
                      decisão 227: paga por guia, só a guia. */}
                  {(pagamento.escolha === "boleto" || pagamento.escolha === "guia") && (
                    <ExigidosNoEnvio anexos={anexos} meio={pagamento.escolha} />
                  )}
                  <ZonaDeAnexos id="pp-arquivos" pronto={!!uploadPrefix} onArquivos={subir} />
                  {avisoDosAnexos && (
                    <p className="text-[11.5px] font-semibold text-california-red">{avisoDosAnexos}</p>
                  )}
                  <ListaDeAnexos
                    itens={itensDaLista(anexos)}
                    onTipo={mudarTipo}
                    onNumero={(id, numero) => mudar(id, { numero })}
                    onRemover={remover}
                    tipoInvalido={() => false}
                    disabled={pending}
                    onVer={reembolso ? undefined : (id) => setLadoALado({ foco: id })}
                    tipos={reembolso ? TIPOS_DE_COMPROVANTE : undefined}
                    semTipo={veiculo}
                    renderComprovante={reembolso && !veiculo ? camposDoComprovante : undefined}
                    renderNf={(id) => camposDaNf(id, false)}
                    renderCnpj={cnpjDoDocumento}
                  />
                  {reembolso ? (
                    !veiculo && <ResumoDosComprovantes anexos={anexos} valorPP={valorPP} />
                  ) : (
                    <ResumoDasNfs
                      valores={anexos
                        .filter((a) => a.status === "ok" && a.tipo === "nota_fiscal")
                        .map((a) => parteDaNf(a.nf))}
                      valorPP={valorPP}
                    />
                  )}
                </>
              )}
            </div>
            {/* A pergunta que fecha (ou mantém aberto) o item. Ela não é
                sobre esta PP: é sobre o ITEM, e é o que troca a base da
                previsão de custo dele no fluxo de caixa (decisão 052).

                Desde 17/09/2026 ela ROLA com o resto do formulário em vez
                de ficar presa acima dos botões: continua obrigatória, com
                as mesmas regras, e quem tenta gerar sem responder é levado
                até ela. */}
            <div
              ref={refUltimaPP}
              // Decisão 259: na PP de pagamento atrasado a pergunta do item
              // não aparece (a resposta é sempre sim; o item fica completo).
              className={cn(
                "flex scroll-mt-4 flex-col gap-2 border-t border-border pt-4",
                pagamentoAtrasado && "hidden",
              )}
            >
              <span className="text-xs font-medium">
                Esta é a última PP deste item? *
              </span>
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { valor: false, rotulo: "Não, ainda faltam PPs" },
                  { valor: true, rotulo: "Sim, é a última" },
                ].map((opcao) => {
                  const escolhida = ultimaPP === opcao.valor;
                  return (
                    <button
                      key={opcao.rotulo}
                      type="button"
                      role="radio"
                      aria-checked={escolhida}
                      onClick={() => {
                        setUltimaPP(opcao.valor);
                        setFaltaResposta(false);
                      }}
                      disabled={pending}
                      className={cn(
                        "flex items-center gap-2.5 rounded-[10px] border px-3 py-2.5 text-left text-[13px] font-semibold transition-colors disabled:opacity-50",
                        escolhida && opcao.valor
                          ? "border-emerald-600 bg-emerald-50"
                          : escolhida
                            ? "border-foreground bg-muted"
                            : faltaResposta
                              ? "border-california-red bg-white"
                              : "border-border bg-white hover:bg-muted/60",
                      )}
                    >
                      <span
                        className={cn(
                          "inline-flex h-[15px] w-[15px] flex-none items-center justify-center rounded-full border-[1.5px]",
                          escolhida
                            ? opcao.valor
                              ? "border-emerald-700"
                              : "border-foreground"
                            : "border-[#C9C4B8]",
                        )}
                      >
                        <span
                          className={cn(
                            "h-[7px] w-[7px] rounded-full",
                            escolhida
                              ? opcao.valor
                                ? "bg-emerald-700"
                                : "bg-foreground"
                              : "bg-transparent",
                          )}
                        />
                      </span>
                      {opcao.rotulo}
                    </button>
                  );
                })}
              </div>
              {/* O aviso local acompanha a pergunta; o erro geral fica
                  sempre visível junto dos botões, fora da rolagem. */}
              {faltaResposta && (
                <span className="text-[11.5px] font-semibold text-california-red">
                  Responda se esta é a última PP deste item.
                </span>
              )}
              <span className="text-[11px] leading-snug text-muted-foreground">
                {ultimaPP === true
                  ? `A previsão de custo deste item deixa de usar o planejado (${formatCurrency(valorPlanejado, "BRL")}) e passa a valer o que as PPs dizem (${formatCurrency(previaEmPPs, "BRL")}).`
                  : "Enquanto houver PP por vir, a previsão de custo do item segue pelo planejado."}
              </span>
            </div>
            {/* Decisão 259: no lugar da pergunta do item, a do job inteiro. */}
            {perguntaDoJob && (
              <PerguntaConcluirPPsAtrasadas
                ref={refConcluirAtrasados}
                valor={concluirAtrasados}
                onChange={(v) => {
                  setConcluirAtrasados(v);
                  setFaltaConcluir(false);
                  setErro(null);
                }}
                falta={faltaConcluir}
                disabled={pending}
              />
            )}

          </div>

          {/* Fora da rolagem: uma validação não pode parecer um clique
              sem resposta quando a pessoa já chegou ao fim do formulário. */}
          {avisoDoFormulario && (
            <div
              role={erro || !avisoDeEspera ? "alert" : "status"}
              className={cn(
                "mx-6 mt-3 flex max-h-[25vh] shrink-0 items-start justify-between gap-2 overflow-y-auto rounded border p-3 text-sm",
                erro || !avisoDeEspera
                  ? "border-california-red/40 bg-california-red/5 text-california-red"
                  : "border-border bg-muted/30 text-muted-foreground",
              )}
            >
              <span>{avisoDoFormulario}</span>
              {erro && (
                <button type="button" aria-label="Dispensar aviso" onClick={() => setErro(null)} className="shrink-0">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          )}

          {/* Salvar guarda a PP a emitir; Gerar PP salva e o painel abre a
              revisão antes de gerar (Tiago, 06/10/2026). Os dois são de
              todos que abrem o formulário; com o job na pré-abertura, só
              Salvar, e a frase diz por quê. */}
          {ppGeradaEditando ? (
          // Decisão 173: a PP gerada tem um botão só; ele abre a revisão.
          <div className="flex flex-col gap-2 border-t border-border px-6 py-4">
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                disabled={pending}
                className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-accent disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                data-acao="editar"
                disabled={
                  pending ||
                  !ppId ||
                  travaDaAbertura !== null ||
                  bloqueioLimite !== null ||
                  cadastroIncompleto ||
                  anexos.some((a) => a.status === "uploading") ||
                  faltaQuemRecebe
                }
                title={travaDaAbertura ?? travaDoCadastro ?? bloqueioLimite ?? undefined}
                className="rounded-lg bg-california-red px-4 py-2 text-sm font-semibold text-white hover:bg-california-red-hover disabled:opacity-50"
              >
                Salvar alterações
              </button>
            </div>
            <p className="flex items-start justify-end gap-1.5 text-right text-[11px] leading-snug text-muted-foreground">
              {(travaDaAbertura || travaDoCadastro) && (
                <AlertTriangle className="mt-0.5 h-3 w-3 flex-none text-california-red" />
              )}
              {travaDaAbertura ??
                travaDoCadastro ??
                `“Salvar alterações” mostra a revisão antes de gravar. A PP continua ${ppGeradaEditando.codigo}, e o PDF é refeito.`}
            </p>
          </div>
          ) : (
          <div className="flex flex-col gap-2 border-t border-border px-6 py-4">
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                disabled={pending}
                className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-accent disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                data-acao="salvar"
                disabled={
                  pending ||
                  !ppId ||
                  anexos.some((a) => a.status === "uploading") ||
                  faltaQuemRecebe
                }
                className={cn(
                  "rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50",
                  travaDaAbertura
                    ? "bg-california-red text-white hover:bg-california-red-hover"
                    : "border border-border bg-white hover:bg-accent",
                )}
              >
                {pending ? "Salvando..." : "Salvar"}
              </button>
              <button
                type="submit"
                data-acao={vaiAoComite ? "comite" : "gerar"}
                disabled={
                  pending ||
                  !ppId ||
                  travaDaAbertura !== null ||
                  cadastroIncompleto ||
                  anexos.some((a) => a.status === "uploading") ||
                  faltaQuemRecebe
                }
                title={travaDaAbertura ?? travaDoCadastro ?? undefined}
                className={cn(
                  "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold",
                  travaDaAbertura
                    ? "cursor-not-allowed border border-border bg-muted text-muted-foreground/70"
                    : "bg-california-red text-white hover:bg-california-red-hover disabled:opacity-50",
                )}
              >
                {vaiAoComite && !salvando && <Gavel className="h-4 w-4" />}
                {salvando ? "Salvando..." : vaiAoComite ? "Solicitar aprovação" : "Gerar PP"}
              </button>
            </div>
            <p className="flex items-start justify-end gap-1.5 text-right text-[11px] leading-snug text-muted-foreground">
              {(travaDaAbertura || travaDoCadastro) && (
                <AlertTriangle
                  className={cn(
                    "mt-0.5 h-3 w-3 flex-none",
                    travaDaAbertura ? "text-amber-600" : "text-california-red",
                  )}
                />
              )}
              {travaDaAbertura ??
                (travaDoCadastro ? `${travaDoCadastro} “Salvar” guarda a PP a emitir enquanto isso.` : null) ??
                (vaiAoComite
                  ? pedidoNoComite?.status === "aprovado"
                    ? vaiPeloOrcado
                      ? "A PP ficou mais cara que o valor aprovado: “Solicitar aprovação” salva a PP a emitir e a envia de novo."
                      : "A condição negociada mudou depois da aprovação: “Solicitar aprovação” salva a PP a emitir e a envia de novo."
                    : vaiPeloOrcado
                      ? "O realizado do item com esta PP passa do orçado: “Solicitar aprovação” salva a PP a emitir e a envia para Aprovações. Aprovada, ela fica liberada para gerar."
                      : "Condição negociada com o fornecedor: “Solicitar aprovação” salva a PP a emitir e a envia para Aprovações. Aprovada, ela fica liberada para gerar."
                  : "“Salvar” guarda a PP a emitir para editar depois; “Gerar PP” salva e mostra a revisão antes de gerar. O envio ao financeiro é no painel do item.")}
            </p>
          </div>
          )}
        </form>

        {/* Comitê de Aprovações (decisão 223): o pedido, com o motivo. */}
        <SolicitarAprovacaoDialog
          aberto={pedindoComite}
          titulo={vaiPeloOrcado ? "Solicitar a aprovação da PP?" : "Solicitar a aprovação da condição negociada?"}
          descricao={
            vaiPeloOrcado
              ? "O realizado do item com esta PP passa do orçado. A PP fica guardada; aprovada em Aprovações, ela fica liberada para gerar."
              : "As datas negociadas com o fornecedor passam por Aprovações. A PP fica guardada; aprovada, ela fica liberada para gerar."
          }
          linhas={[
            ...(vaiPeloOrcado
              ? linhasDoMotivoDaPP({
                  item: itemDescricao,
                  linhaVermelha,
                  orcado: valorOrcado,
                  realizadoComAPP: previaEmPPs,
                })
              : []),
            ...(vaiPelaNegociacao
              ? [
                  {
                    rotulo: `Condição negociada com o fornecedor · ${parcelas.length} parcelas`,
                    valor: <>{parcelas.map((p) => isoParaBr(p.data_vencimento)).join(" · ")}</>,
                  },
                ]
              : []),
          ]}
          motivoInicial={
            pedidoNoComite?.status === "devolvido"
              ? pedidoNoComite.motivo
              : vaiPelaNegociacao && !vaiPeloOrcado
                ? justNegociacao
                : ""
          }
          placeholder="Ex.: o cliente pediu um painel a mais no palco na reunião de ontem."
          onFechar={() => setPedindoComite(false)}
          onEnviar={salvarESolicitarAprovacao}
        />

        <NovoFornecedorDialog
          // Só abre a edição quando o cadastro completo chegou: dialog
          // vazio piscando é pior que meio segundo de espera.
          open={
            novoFornecedorOpen &&
            (!fornecedorEditando || fornecedorParaEditar !== null)
          }
          onOpenChange={(aberto) => {
            setNovoFornecedorOpen(aberto);
            if (!aberto) {
              setFornecedorEditando(null);
              setNomeSugerido("");
            }
          }}
          fornecedor={fornecedorParaEditar ?? undefined}
          nomeInicial={nomeSugerido || undefined}
          // Boleto, chave aleatória ou guia (ADR 255) não pedem conta nem
          // PIX. Pré-marca "Sem conta nem PIX" no cadastro que vem da
          // planilha vazio: preencher e-mail, telefone, regime e CNAE já
          // acende o "Salvar alterações" sem a pessoa ter que achar o
          // checkbox lá embaixo.
          preMarcarSemConta={pagamento.escolha !== "cadastro"}
          onCriado={adotarFornecedor}
          onSelecionarExistente={adotarFornecedor}
          // A edição não mexe na escolha: o fornecedor continua o mesmo,
          // com o cadastro atualizado. O refresh do form já recarrega a
          // lista do servidor.
          onSalvo={() => {
            setFornecedorEditando(null);
            setVersaoDoCadastro((v) => v + 1);
            router.refresh();
          }}
        />
        {/* Decisão 153, entrega 3: os documentos e os dados lado a lado. O
            estado é o deste formulário. */}
        {!verbaProducao && (
          <ConferenciaDosDocumentos
            open={ladoALado !== null}
            onOpenChange={(o) => !o && setLadoALado(null)}
            codigo={ppGeradaEditando?.codigo ?? "PP a emitir"}
            // A prévia não se baixa (decisão 178): o nome só vale de rótulo.
            nomeDoArquivoDoPdf={`${ppGeradaEditando?.codigo ?? "PP a emitir"}.pdf`}
            selo={editando || editandoGerada ? "Em edição" : "Nova"}
            descricao={
              ppGeradaEditando
                ? "Prévia da PP e documentos lado a lado. O PDF da PP é refeito ao salvar."
                : "Prévia da PP e documentos lado a lado. O PDF da PP sai ao gerar."
            }
            ppIdDoPdf={null}
            // Decisão 178: a prévia com os dados do formulário de agora.
            previaDoPdf={() =>
              itemRealizadoId
                ? previaDoPdfDaPP(itemRealizadoId, montarDados())
                : Promise.resolve({ ok: false as const, message: "Prévia indisponível." })
            }
            anexos={anexos}
            focar={ladoALado?.foco ?? null}
            // Os anexos da PP gerada moram nela; os da PP a emitir, na tabela dela.
            urlDoGravado={ppGeradaEditando ? signedUrlAnexo : signedUrlAnexoAEmitir}
            prontoParaAnexar={!!uploadPrefix}
            onArquivos={subir}
            onTipo={mudarTipo}
            onNumero={(id, numero) => mudar(id, { numero })}
            onRemover={remover}
            renderNf={(id) => camposDaNf(id, true)}
            renderCnpj={cnpjDoDocumento}
            mostrarFaltas={false}
            obrigatorio={false}
            valorPP={valorPP}
            moeda="BRL"
            aviso={avisoDosAnexos}
            onFecharAviso={() => setAvisoDosAnexos(null)}
            rodapeEsquerda={
              ppGeradaEditando
                ? "Para salvar, os anexos são opcionais; no envio ao financeiro, todos os campos são obrigatórios."
                : "Para salvar e gerar, os anexos são opcionais; no envio ao financeiro, todos os campos são obrigatórios."
            }
            rodape={
              <button
                type="button"
                onClick={() => setLadoALado(null)}
                className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-foreground hover:bg-white/90"
              >
                Voltar ao formulário
              </button>
            }
            disabled={pending}
          />
        )}
        {/* Decisão 173: a revisão da edição da PP gerada, a mesma do "Gerar PP". */}
        {ppGeradaEditando && (
          <RevisaoDialog
            open={revisaoDaEdicao !== null}
            onOpenChange={(o) => {
              if (!o && !pending) setRevisaoDaEdicao(null);
            }}
            aEmitir={revisaoDaEdicao}
            nomeDoFornecedor={nomeDeQuemRecebe}
            nomeDaEmpresa={tomadores.find((t) => t.id === emissoraEfetiva)?.nome ?? "—"}
            tomadores={tomadores}
            planejado={valorPlanejado}
            emitidasAntes={Math.round((emPPsEmitidas - valorAntesDaEdicao) * 100) / 100}
            moeda="BRL"
            pending={pending}
            erro={erroDaRevisao}
            onFecharErro={() => setErroDaRevisao(null)}
            onGerar={salvarEdicao}
            onEditar={() => setRevisaoDaEdicao(null)}
            edicao={{
              codigo: ppGeradaEditando.codigo,
              valorAntes: valorAntesDaEdicao,
              prontaCai: ppGeradaEditando.pronta_para_envio_em !== null,
            }}
          />
        )}
      </DrawerContent>
    </Dialog>
  );
}
