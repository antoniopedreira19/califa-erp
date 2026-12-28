import { numerosDaRevisao, sobreOJobDeHoje } from "./liberacao-unica";
import { createClient } from "@/lib/supabase/server";
import { notasEmitidasDosJobs } from "@/lib/data/faturamento-por-job";
import {
  calcularTotaisVersao,
  tipoGeraDesembolso,
} from "@/lib/calculos/versao-totais";
import { modeloDoOrcamentoEmbutido } from "@/lib/types";
import { configDaPlanilha } from "@/app/(app)/_planilha/modelo-planilha";
import {
  foraDoPadrao,
  type ExcecaoDoFechamento,
  type TaxasDoFechamento,
} from "@/lib/calculos/excecao-fechamento";
import type {
  DevolucaoDaErrata,
  CategoriaModeloPlanilha,
  MudancaDeEstrutura,
  OrigemDeSave,
  SaveAprovacaoMomento,
  SaveAprovacaoTipo,
  TipoCusto,
} from "@/lib/types";
import {
  contatosDeCobrancaPorJob,
  type ContatoCobranca,
} from "@/lib/data/contatos-cobranca";
import { detalheDoSaveAvulso, grupoDoPedido, idDaOrigem, rotulosDasOrigens } from "@/lib/data/saves";
import { SELECT_PARAMETROS_DO_JOB, comParametrosDoJob } from "@/lib/data/parametros-do-job";
import { SELECT_DEVOLUCAO } from "@/lib/data/devolucoes-da-errata";
import {
  desfeitasPendentesPorJob,
  devolucaoPendente,
  numerarDevolucoes,
  ultimaErrataDevolvivel,
  type DesfeitaNaFila,
  type DevolucaoGravada,
} from "@/lib/calculos/devolucao-da-errata";

/**
 * Um job na fila de abertura, com tudo que a conferência do financeiro
 * precisa mostrar antes de abrir. Os campos de planilha vêm agregados de
 * `jobs_itens_orcado` — a query da lista NÃO faz embed dos itens, que em
 * job grande passa de 40 linhas por job só para exibir um total.
 */
export interface JobNaFila {
  id: string;
  codigo: string;
  /** O nome da PRODUÇÃO — o do painel "Dados da produção". */
  nome: string;
  /**
   * O nome gravado pelo financeiro na abertura (`jobs.nome_financeiro`).
   * Nulo até o job abrir. Quem mostra o nome do financeiro usa
   * `nomeDoJobNoFinanceiro(job)`. Até 16/10/2026 este campo não era lido:
   * a página do job mostrava o nome da produção no título e no formulário,
   * e salvar uma edição ou revisão gravava o nome da produção por cima do
   * do financeiro.
   */
  nome_financeiro: string | null;
  valor_total: number | null;
  /** O que a California emite nota — difere do valor total pelos custos
   *  que o cliente paga direto ao fornecedor (A, D, F). */
  faturamento_previsto: number | null;
  data_inicio_prevista: string | null;
  data_fim_prevista: string | null;
  data_prevista_faturamento: string | null;
  /** Fee e Always On (decisão 149): a data de recebimento de cada mês que a
   *  produção enviou — `{ "AAAA-MM-01": "AAAA-MM-DD" }`. Pré-preenche as
   *  parcelas da abertura. Nula fora do mensal. */
  recebimento_previsto_por_mes: Record<string, string> | null;
  observacoes: string | null;
  created_at: string;
  produto: string | null;
  /** A marca do job (`jobs.produto_id`, decisão 214): nasce com a do
   *  projeto e o financeiro pode trocar no registro. `produto` é o nome. */
  produto_id: string | null;
  /** A empresa e a regional do job, que o registro também edita. */
  empresa_id: string | null;
  regional_id: string | null;
  cidade: string | null;
  projeto_id: string;
  projeto_codigo: string | null;
  projeto_nome: string | null;
  /** A empresa do job (`jobs.empresa_id`, que o gatilho
   *  `enforce_empresa_from_projeto` copia do projeto): nome fantasia, ou a
   *  razão social. O painel "Dados da produção" e a conferência a mostram
   *  logo abaixo do Projeto (Tiago, 19/10/2026). */
  empresa_nome: string | null;
  /** Cliente do projeto de produção. Filtra o combo de projeto do
   *  financeiro e vira o `cliente_id` do projeto criado ali. */
  cliente_id: string | null;
  cliente_nome: string | null;
  /**
   * Projeto na visão do financeiro (`projetos_financeiro`). Independente
   * de `projeto_id`, que é o da produção — o financeiro reagrupa sem que
   * a produção enxergue (migration 20260820000011).
   */
  projeto_financeiro_id: string | null;
  projeto_financeiro_codigo: string | null;
  projeto_financeiro_nome: string | null;
  /** Conta em que o faturamento deste job entra. Uma para o job todo. */
  conta_recebimento_id: string | null;
  /** Conta de onde os custos deste job saem. Uma para o job todo. */
  conta_pagamento_id: string | null;
  /** Conta de onde sai o recolhimento dos impostos (decisão 100). */
  conta_impostos_id: string | null;
  regional_nome: string | null;
  responsavel_nome: string | null;
  produtor_nome: string | null;
  /** Nome do orçamento de origem. Era o código até 29/09/2026: o código do
   *  orçamento é só da base de dados e não serve ao controle interno. */
  orcamento_nome: string | null;
  /**
   * Categoria do job, herdada do orçamento de origem (categorias_dominio,
   * escopo 'orcamento'). Na fila, `jobs.categoria_id` ainda é null — quem
   * grava é a abertura, e é este valor que ela chega pré-selecionando.
   */
  categoria_id: string | null;
  categoria_nome: string | null;
  /** Modelo de planilha da categoria do ORÇAMENTO de origem — é ele que
   *  decide a cadeia de cálculo do job (decisão 072). A categoria que o
   *  financeiro escolher precisa usar o mesmo modelo; a lista da tela já
   *  vem filtrada por ele, e a server action recusa o resto. */
  modelo_planilha_orcamento: CategoriaModeloPlanilha;
  /** Decisão 287: o modelo EFETIVO do orçamento — a planilha escolhida no
   *  serviço Mídia e, sem ela, a da categoria. É ele que decide a conta (a
   *  da mídia, os meses); o de cima segue para o filtro de categorias. */
  modelo_efetivo_orcamento: CategoriaModeloPlanilha;
  /**
   * Serviço do job (categorias_dominio, escopo 'projeto'). Na fila vem do
   * orçamento de origem (`orcamentos.servico_id`); no job já aberto vem
   * de `jobs.servico_id`, que a abertura gravou — com o do orçamento como
   * fallback para job aberto antes da decisão 055 (07/09/2026).
   */
  servico_id: string | null;
  servico_nome: string | null;
  /** O serviço que a PRODUÇÃO mandou — o do orçamento, fixo. É o que o
   *  painel "Dados da produção" mostra, ao lado da categoria. */
  servico_producao_nome: string | null;
  /** O serviço do ORÇAMENTO é o Interno (decisão 105)? O combo de serviço
   *  do financeiro só oferece os do mesmo lado: o Interno decide a
   *  planilha do job e não entra nem sai na abertura. */
  servico_orcamento_interno: boolean;
  /** Agregados da planilha interna do job. */
  planilha_grupos: number;
  planilha_itens: number;
  planilha_orcado: number;
  /** Planejado de TODOS os tipos — controle interno da planilha. */
  planilha_planejado: number;
  /** Planejado só dos tipos de calha PP (AR, B, C, F, FI) — o que a
   *  California de fato desembolsa. Vira o custo previsto na abertura
   *  (docs/decisions/004). */
  planilha_desembolso: number;
  /**
   * Quem fez o ÚLTIMO envio para abertura e quando (decisão 136): o primeiro
   * envio ou o reenvio depois da devolução. Qualquer GP pode enviar, então
   * pode não ser o GP responsável.
   */
  enviado_por_nome: string | null;
  enviado_em: string;
  /** O primeiro envio (`jobs.created_by`/`created_at`). Só difere do
   *  último quando o job foi devolvido e reenviado — `reenviado`. */
  primeiro_envio_por_nome: string | null;
  primeiro_envio_em: string;
  reenviado: boolean;
  /** Quando o financeiro devolveu o job e com qual justificativa. A
   *  justificativa não é mais apagada no reenvio (decisão 136): é o que a
   *  conferência do reenvio mostra. */
  devolvido_em: string | null;
  motivo_devolucao: string | null;
  /** Quem o financeiro procura para receber. A produção informa no envio
   *  (docs/decisions/012); job anterior a 17/08/2026 vem com lista
   *  vazia, que é estado legítimo. */
  contatos: ContatoCobranca[];
  /** Preenchido só quando o job está no mural por causa de uma errata. */
  revisao: RevisaoDeErrata | null;
  /**
   * Decisão 339: a errata muda o faturamento de um job que o financeiro já
   * faturou em parte — nota emitida (sem as canceladas), abaixo do previsto
   * de antes da errata. O selo "Faturado parcialmente" da faixa Erratas.
   * `null` fora desse caso (e sempre fora da fila).
   */
  faturadoParcialmente: { total: number; notas: number } | null;
  /**
   * Decisão 342: a errata que o financeiro devolveu desfazendo (338) e que
   * ainda espera a correção da Produção. O job não está em revisão: ele
   * entra na fila só pela faixa das devolvidas, até a errata nova chegar.
   * `null` fora desse caso (e sempre fora da fila).
   */
  devolucaoDesfeita: DesfeitaNaFila | null;
  /**
   * As linhas com save (gerado ou consumido) da planilha — o bloco "Saves
   * deste job" da conferência (decisão 099). Só vem preenchido para o job
   * que aguarda abertura; nos outros é `[]`, que é o valor neutro: a
   * conferência só existe antes de abrir.
   */
  saves: SaveDaConferencia[];
  /** A exceção no fechamento da versão aprovada do internacional (decisão
   *  206): a fila põe o selo e a abertura, a faixa. `null` no padrão e fora
   *  do internacional. Obrigatório: é o aviso que o financeiro não pode
   *  deixar de ver. */
  excecao_fechamento: { excecao: ExcecaoDoFechamento; taxas: TaxasDoFechamento } | null;
  /** Decisão 216: o job Mídia System (auditoria do cliente), a liberação
   *  das NFs e quem liberou. Na fila o job ainda não é (só o financeiro
   *  marca, na abertura). */
  midia_system: boolean;
  midia_system_liberado_em: string | null;
  midia_system_liberado_por_nome: string | null;
  /** Decisão 266: o job de pagamentos, criado direto pelo financeiro. Não
   *  tem marca, GP nem produtor, o cliente é a própria empresa, e serviço,
   *  categoria e empresa não mudam no registro. */
  de_pagamentos: boolean;
}

/**
 * Uma linha do job com save, como a conferência mostra (decisão 099).
 * Não é pedido: na pré-abertura o save ainda não foi enviado — ele entra
 * na faixa Saves quando o financeiro registra a abertura.
 */
export interface SaveDaConferencia {
  /** `jobs_itens_orcado.id`. */
  id: string;
  tipo: SaveAprovacaoTipo;
  grupoNome: string | null;
  item: string;
  /** Gera: o orçado da linha (o crédito). Consome: o consumido. */
  valor: number;
  /** Consome: de qual job vem o saldo, maior primeiro. Gera: `[]`. */
  origens: { jobId: string; codigo: string; valor: number }[];
}

/**
 * Um pedido de save que aguarda o financeiro — uma linha da faixa Saves
 * da fila (decisão 099, 22/09/2026). Traz o que o pop-up "Aprovar save" e
 * a recusa mostram, para nenhum dos dois precisar de query própria.
 */
export interface SaveNaFila {
  /** `saves_aprovacoes.id`. */
  id: string;
  jobId: string;
  jobCodigo: string;
  /** Nome do job, o mesmo que a fila mostra nas outras faixas. */
  jobNome: string;
  projetoCodigo: string | null;
  projetoNome: string | null;
  /** A empresa do job, como na conferência da fila (`JobNaFila.empresa_nome`). */
  empresaNome: string | null;
  clienteNome: string | null;
  produto: string | null;
  responsavelNome: string | null;
  produtorNome: string | null;
  tipo: SaveAprovacaoTipo;
  momento: SaveAprovacaoMomento;
  itemDescricao: string;
  grupoNome: string | null;
  /** Tipo de custo da linha. `null` quando a linha foi removida. */
  tipoCusto: TipoCusto | null;
  /** Gera: o crédito pedido. Consome: a soma das origens. */
  valor: number;
  /**
   * Gera: o FATURAMENTO desta linha — o que a nota cobra por causa dela
   * (orçado + honorários + impostos, pela cadeia do job). É o segundo
   * número do save: o crédito é `valor`, e este é o que o cliente paga
   * agora. `null` no consumo e na linha removida (sem tipo de custo não
   * há como fechar).
   */
  faturamentoDaLinha: number | null;
  /**
   * Saldo de save APROVADO que o cliente deste job já tem, somando os
   * jobs dele (`vw_saves_por_job.disponivel`, que já desconta o que está
   * reservado por pedido). No `gera`, aprovar soma `valor` a ele.
   */
  saldoDoCliente: number;
  /** Consome: as origens pedidas, com o código e o nome do job, e o saldo
   *  livre de cada uma (com este consumo já reservado). */
  origens: {
    jobId: string;
    codigo: string;
    nome: string;
    valor: number;
    /** `vw_saves_por_job.disponivel` da origem: o que ainda cabe consumir
     *  dela. A reserva deste pedido já saiu daqui. */
    disponivel: number;
    /** A origem é um save avulso (decisão 247), não um job. */
    avulso: boolean;
  }[];
  enviadoEm: string;
  enviadoPorNome: string | null;
  /** A errata de save que o pedido gerou (só `job_aberto`). */
  errataId: string | null;
  /** O número do job hoje e como fica com este save. Só exibição. */
  valorJobAntes: number | null;
  valorJobDepois: number | null;
  faturamentoPrevistoAntes: number | null;
  faturamentoPrevistoDepois: number | null;
  /**
   * Envio de save em lote (decisão 325): os pedidos que a produção mandou
   * juntos viram UMA linha da faixa, aprovada ou recusada inteira. O `id`
   * acima é o do primeiro pedido (é ele que vai no link da aprovação), e
   * os campos de valor somam o envio. `null` no pedido de uma linha.
   */
  lote: {
    id: string;
    linhas: Array<{
      pedidoId: string;
      grupoNome: string | null;
      itemDescricao: string;
      valor: number;
      faturamentoDaLinha: number | null;
      origens: { codigo: string; valor: number; avulso: boolean }[];
    }>;
  } | null;
}

/**
 * A errata que devolveu um job JÁ ABERTO ao mural.
 *
 * O job não voltou para a fila de aberturas novas — ele continua aberto e
 * a produção continua trabalhando nele. O que voltou é a conferência: a
 * errata mexeu no orçado, e previsão de recebimento, curva de desembolso e
 * competência foram calculadas sobre os números antigos (27/08/2026).
 */
/** Uma errata que a revisão da abertura trata. */
export interface ErrataDaRevisao {
  errataId: string;
  /** A descrição escrita no pop-up de confirmação da errata. */
  descricao: string;
  autorNome: string | null;
  em: string;
  faturamentoAntes: number | null;
  faturamentoDepois: number | null;
  valorJobAntes: number;
  valorJobDepois: number;
  linhasAlteradas: number;
  linhasNovas: number;
  /** Só no histórico: desde a decisão 151 a errata cancela, não remove. */
  linhasRemovidas: number;
  /** Linhas canceladas (decisão 151): ficam com o orçado zerado. */
  linhasCanceladas: number;
  /** A errata nasceu de um pedido de save (`saves_aprovacoes.errata_id`,
   *  decisão 099) — a "errata de save" do job aberto. */
  deSave: boolean;
  /** O pedido de save desta errata já não vale (24/09/2026): `cancelado`
   *  pela produção antes da decisão, ou `recusado` pelo financeiro. A
   *  errata fica no histórico, e a revisão mostra que ela não conta.
   *  `null` na errata comum e no pedido que ainda vale. */
  pedidoQueNaoVale: "cancelado" | "recusado" | null;
  /** Decisão 363: a errata foi feita com "Importar planilha". */
  comImportacao: boolean;
  /** Decisão 162: o que a errata mudou na organização da planilha (item
   *  movido, agrupamento novo, renomeado, removido), com os nomes. */
  organizacao: MudancaDeEstrutura[];
  /** A errata só reorganizou a planilha: nenhum valor mudou. */
  soOrganizacao: boolean;
  /** Decisão 233: os parâmetros do job que a errata mudou (rótulos de →
   *  para, como o pop-up da errata mostrou). Vazio quando não mexeu. */
  parametros: Array<{ rotulo: string; de: string; para: string }>;
}

/**
 * O que a revisão da abertura trata: TODAS as erratas registradas depois
 * da última foto da abertura (a abertura ou a revisão anterior), da mais
 * antiga à mais recente.
 *
 * Decisão do Tiago em 14/09/2026. Até ali o mural e a revisão mostravam só
 * a última errata (`jobs.abertura_revisao_errata_id`): com duas erratas
 * antes da revisão, a primeira sumia da conferência do financeiro — no
 * teste do JOB-0009, a errata de três linhas desapareceu atrás da de save.
 *
 * Os totais vão da PRIMEIRA errata ("antes", o número que a abertura
 * anterior conhecia) à ÚLTIMA ("depois", o número que a revisão confere).
 */
export interface RevisaoDeErrata {
  erratas: ErrataDaRevisao[];
  /**
   * A revisão existe SÓ por pedidos de save (decisão 099): toda errata
   * pendente nasceu de um pedido, e algum deles ainda aguarda. O job então
   * aparece só na faixa Saves da fila — aprovar o save É registrar a
   * revisão. Mesma regra de `revisaoPendenteDoJob` (`lib/data/saves.ts`),
   * em lote.
   */
  soDeSave: boolean;
  faturamentoAntes: number | null;
  faturamentoDepois: number | null;
  valorJobAntes: number | null;
  valorJobDepois: number | null;
  linhasAlteradas: number;
  linhasNovas: number;
  /** Só no histórico: desde a decisão 151 a errata cancela, não remove. */
  linhasRemovidas: number;
  /** Linhas canceladas (decisão 151): ficam com o orçado zerado. */
  linhasCanceladas: number;
  /** Decisão 162: a organização da planilha que as erratas mudaram. */
  organizacao: MudancaDeEstrutura[];
  /** Todas as erratas da revisão só reorganizaram a planilha: nenhum valor
   *  mudou. O financeiro vê isso no mural e na revisão. */
  soOrganizacao: boolean;
  /** Decisão 233: os parâmetros do job que as erratas mudaram, do "de" da
   *  primeira que mexeu em cada um ao "para" da última. */
  parametros: Array<{ rotulo: string; de: string; para: string }>;
  /** Decisão 333: as devoluções desta revisão, da 1ª à última. */
  devolucoes: DevolucaoDaErrata[];
  /** A que ainda espera a correção da produção. `null` sem devolução ou
   *  com a errata já reenviada. */
  devolucaoPendente: DevolucaoDaErrata | null;
  /** Há errata para devolver: fora a de save, que tem a recusa própria, e
   *  fora a que já foi devolvida. */
  podeDevolver: boolean;
}

export interface TotaisPlanilhaJob {
  grupos: number;
  itens: number;
  orcado: number;
  planejado: number;
  desembolso: number;
}

const SELECT_JOB_FILA =
  "id, codigo, nome, nome_financeiro, valor_total, faturamento_previsto, data_inicio_prevista, data_fim_prevista, " +
  "data_prevista_faturamento, recebimento_previsto_por_mes, observacoes, created_at, produto, cidade, projeto_id, " +
  // Marca, empresa e regional do job, que o registro do financeiro edita
  // (decisão 214).
  "produto_id, empresa_id, regional_id, de_pagamentos, " +
  // Quem enviou (decisão 136). `created_by` aponta para `auth.users`, e o
  // nome dele sai em query própria; `enviado_abertura_por` aponta para
  // `profiles` e vem no embed.
  "created_by, enviado_abertura_em, devolvido_em, motivo_rejeicao, " +
  "enviado_abertura:profiles!enviado_abertura_por(nome), " +
  "projeto_financeiro_id, conta_recebimento_id, conta_pagamento_id, conta_impostos_id, " +
  // Decisão 216: a Mídia System do job e quem liberou as NFs.
  "midia_system, midia_system_liberado_em, midia_system_liberado:profiles!midia_system_liberado_por(nome), " +
  // `servico_id` do JOB (decisão 055). A dica `!servico_id` é obrigatória:
  // `jobs` tem duas FKs para `categorias_dominio` desde 07/09/2026.
  "servico_id, servico:categorias_dominio!servico_id(nome), " +
  "cliente_id, cliente:clientes!jobs_cliente_id_fkey(nome_fantasia), projeto:projetos(codigo, nome), " +
  // A empresa do job. Dica de FK por segurança: `jobs` tem uma FK só para
  // `empresas` hoje, mas uma segunda deixaria o embed ambíguo (HTTP 300).
  "empresa:empresas!jobs_empresa_id_fkey(nome_fantasia, razao_social), " +
  "projeto_financeiro:projetos_financeiro(codigo, nome), " +
  "regional:regionais(nome), " +
  "responsavel:profiles!responsavel_id(nome), " +
  "produtor:profiles!produtor_id(nome), " +
  // `!categoria_id`: `orcamentos` tem duas FKs para `categorias_dominio`
  // desde 02/09/2026 (categoria e servico).
  "orcamento:orcamentos(nome, categoria_id, servico_id, planilha_midia, " +
  "categoria:categorias_dominio!categoria_id(nome, modelo_planilha), " +
  "servico:categorias_dominio!servico_id(nome, investimento_interno)), " +
  // A exceção no fechamento da versão aprovada (decisão 206).
  "versao_excecao:versoes_orcamento!jobs_versao_orcamento_aprovada_id_fkey(" +
  "percentual_int_taxes, percentual_imposto, int_transaction_costs, " +
  "excecao_fechamento_motivo, excecao_fechamento_em, " +
  "excecao_por:profiles!excecao_fechamento_por(nome))";

/**
 * Soma o orçado e o planejado da planilha interna de vários jobs numa
 * query só. Chave do mapa é o job_id.
 */
export async function totaisDasPlanilhas(
  jobIds: string[],
): Promise<Map<string, TotaisPlanilhaJob>> {
  const mapa = new Map<string, TotaisPlanilhaJob>();
  if (jobIds.length === 0) return mapa;

  const supabase = createClient();
  const { data, error } = await supabase
    .from("jobs_itens_orcado")
    .select("job_id, grupo_id, tipo_custo, total_orcado, total_planejado")
    .in("job_id", jobIds);

  if (error) {
    console.error("[abertura-job.totais-planilha]", error.message);
    return mapa;
  }

  const gruposPorJob = new Map<string, Set<string>>();

  for (const linha of (data ?? []) as {
    job_id: string;
    grupo_id: string | null;
    tipo_custo: TipoCusto;
    total_orcado: number | string | null;
    total_planejado: number | string | null;
  }[]) {
    const atual = mapa.get(linha.job_id) ?? {
      grupos: 0,
      itens: 0,
      orcado: 0,
      planejado: 0,
      desembolso: 0,
    };
    atual.itens += 1;
    atual.orcado += Number(linha.total_orcado ?? 0);
    atual.planejado += Number(linha.total_planejado ?? 0);
    if (tipoGeraDesembolso(linha.tipo_custo)) {
      atual.desembolso += Number(linha.total_planejado ?? 0);
    }
    mapa.set(linha.job_id, atual);

    if (linha.grupo_id) {
      const vistos = gruposPorJob.get(linha.job_id) ?? new Set<string>();
      vistos.add(linha.grupo_id);
      gruposPorJob.set(linha.job_id, vistos);
    }
  }

  for (const [jobId, vistos] of gruposPorJob) {
    const atual = mapa.get(jobId);
    if (atual) atual.grupos = vistos.size;
  }

  return mapa;
}

function montarJobNaFila(
  j: any,
  totais: TotaisPlanilhaJob | undefined,
  contatos: ContatoCobranca[] | undefined,
  revisao: RevisaoDeErrata | null,
  /** As linhas com save da conferência. Obrigatório, e `[]` onde a tela
   *  não mostra o bloco: opcional, ele já tinha sumido de uma chamada sem
   *  ninguém notar (decisão 099, revisão de 22/09/2026). */
  saves: SaveDaConferencia[],
  /** Nome de quem fez o PRIMEIRO envio (`jobs.created_by`), lido à parte
   *  porque a coluna aponta para `auth.users`. */
  primeiroEnvioPorNome: string | null,
): JobNaFila {
  const enviadoEm: string = j.enviado_abertura_em ?? j.created_at;
  return {
    id: j.id,
    codigo: j.codigo,
    nome: j.nome,
    nome_financeiro: j.nome_financeiro ?? null,
    valor_total: j.valor_total !== null ? Number(j.valor_total) : null,
    faturamento_previsto:
      j.faturamento_previsto !== null && j.faturamento_previsto !== undefined
        ? Number(j.faturamento_previsto)
        : null,
    data_inicio_prevista: j.data_inicio_prevista,
    data_fim_prevista: j.data_fim_prevista,
    data_prevista_faturamento: j.data_prevista_faturamento,
    recebimento_previsto_por_mes: j.recebimento_previsto_por_mes ?? null,
    observacoes: j.observacoes,
    created_at: j.created_at,
    produto: j.produto,
    produto_id: j.produto_id ?? null,
    empresa_id: j.empresa_id ?? null,
    regional_id: j.regional_id ?? null,
    cidade: j.cidade,
    projeto_id: j.projeto_id,
    projeto_codigo: j.projeto?.codigo ?? null,
    projeto_nome: j.projeto?.nome ?? null,
    empresa_nome: j.empresa?.nome_fantasia ?? j.empresa?.razao_social ?? null,
    cliente_id: j.cliente_id ?? null,
    cliente_nome: j.cliente?.nome_fantasia ?? null,
    projeto_financeiro_id: j.projeto_financeiro_id ?? null,
    projeto_financeiro_codigo: j.projeto_financeiro?.codigo ?? null,
    projeto_financeiro_nome: j.projeto_financeiro?.nome ?? null,
    conta_recebimento_id: j.conta_recebimento_id ?? null,
    conta_pagamento_id: j.conta_pagamento_id ?? null,
    conta_impostos_id: j.conta_impostos_id ?? null,
    regional_nome: j.regional?.nome ?? null,
    responsavel_nome: j.responsavel?.nome ?? null,
    produtor_nome: j.produtor?.nome ?? null,
    orcamento_nome: j.orcamento?.nome ?? null,
    categoria_id: j.orcamento?.categoria_id ?? null,
    categoria_nome: j.orcamento?.categoria?.nome ?? null,
    // Orçamento antigo, sem categoria, fecha como nacional — que é o que
    // ele sempre fez.
    modelo_planilha_orcamento:
      (j.orcamento?.categoria?.modelo_planilha as
        | CategoriaModeloPlanilha
        | undefined) ?? "nacional",
    modelo_efetivo_orcamento: modeloDoOrcamentoEmbutido(j.orcamento),
    servico_id: j.servico_id ?? j.orcamento?.servico_id ?? null,
    servico_nome: j.servico_id
      ? (j.servico?.nome ?? null)
      : (j.orcamento?.servico?.nome ?? null),
    servico_producao_nome: j.orcamento?.servico?.nome ?? null,
    servico_orcamento_interno:
      j.orcamento?.servico?.investimento_interno === true,
    planilha_grupos: totais?.grupos ?? 0,
    planilha_itens: totais?.itens ?? 0,
    planilha_orcado: totais?.orcado ?? 0,
    planilha_planejado: totais?.planejado ?? 0,
    planilha_desembolso: totais?.desembolso ?? 0,
    enviado_por_nome: j.enviado_abertura?.nome ?? primeiroEnvioPorNome,
    enviado_em: enviadoEm,
    primeiro_envio_por_nome: primeiroEnvioPorNome,
    primeiro_envio_em: j.created_at,
    // Com folga de um minuto: no primeiro envio as duas datas nascem no
    // mesmo instante, mas uma vem do servidor da aplicação e a outra do
    // banco. Um reenvio de verdade exige a devolução no meio.
    reenviado:
      new Date(enviadoEm).getTime() - new Date(j.created_at).getTime() > 60_000,
    devolvido_em: j.devolvido_em ?? null,
    motivo_devolucao: j.motivo_rejeicao ?? null,
    contatos: contatos ?? [],
    revisao,
    // Só a fila lê as notas (`listarFilaDeAbertura`); aqui, o neutro.
    faturadoParcialmente: null,
    // Só a fila lê as devoluções desfeitas (decisão 342); aqui, o neutro.
    devolucaoDesfeita: null,
    saves,
    excecao_fechamento: excecaoDaVersao(j.versao_excecao),
    midia_system: j.midia_system === true,
    midia_system_liberado_em: j.midia_system_liberado_em ?? null,
    midia_system_liberado_por_nome: j.midia_system_liberado?.nome ?? null,
    de_pagamentos: j.de_pagamentos === true,
  };
}

/** A exceção registrada na versão aprovada, como a fila e a abertura a
 *  mostram. Sem motivo, ou com as taxas no padrão, não há o que avisar. */
function excecaoDaVersao(v: any): JobNaFila["excecao_fechamento"] {
  if (!v?.excecao_fechamento_motivo || !v.excecao_fechamento_em) return null;
  const taxas: TaxasDoFechamento = {
    intTaxes: Number(v.percentual_int_taxes ?? 0),
    imposto: Number(v.percentual_imposto ?? 0),
    itc: Number(v.int_transaction_costs ?? 0),
  };
  if (!foraDoPadrao(taxas)) return null;
  return {
    taxas,
    excecao: {
      motivo: v.excecao_fechamento_motivo,
      porNome: v.excecao_por?.nome ?? null,
      em: v.excecao_fechamento_em,
    },
  };
}

/** Nome das pessoas por id, numa query só — para colunas que apontam para
 *  `auth.users` e não têm embed de `profiles`. */
async function nomesDasPessoas(ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const unicos = [...new Set(ids.filter((x): x is string => Boolean(x)))];
  const mapa = new Map<string, string>();
  if (unicos.length === 0) return mapa;
  const { data, error } = await createClient().from("profiles").select("id, nome").in("id", unicos);
  if (error) {
    console.error("[abertura-job.nomes]", error.message);
    return mapa;
  }
  for (const p of (data ?? []) as { id: string; nome: string | null }[]) {
    if (p.nome) mapa.set(p.id, p.nome);
  }
  return mapa;
}

/**
 * Um job específico para a tela de abertura. Devolve também o status
 * cru, porque a página precisa desviar quem chegou num job que já foi
 * aberto ou reprovado por outra pessoa, e o nome de quem enviou o job
 * para abertura — o `created_by` do job, que é quem clicou em "Enviar
 * job para abertura" na tela da versão.
 *
 * O nome sai em query própria, e não em embed: `jobs.created_by` aponta
 * para `auth.users`, não para `profiles`, então o PostgREST não faz o
 * join sozinho. `profiles.id` É o id do usuário de auth.
 */
export async function carregarJobParaAbertura(
  tenantId: string,
  jobId: string,
): Promise<{
  job: JobNaFila;
  status: string;
  enviadoPorNome: string | null;
} | null> {
  const supabase = createClient();

  const { data, error } = await supabase
    .from("jobs")
    .select(`${SELECT_JOB_FILA}, status`)
    .eq("id", jobId)
    .eq("tenant_id", tenantId)
    .maybeSingle();

  if (error) {
    console.error("[abertura-job.carregar]", error.message);
    return null;
  }
  if (!data) return null;

  const criadoPor = (data as any).created_by as string | null;

  const [totais, contatos, autorRes] = await Promise.all([
    totaisDasPlanilhas([jobId]),
    contatosDeCobrancaPorJob([jobId], tenantId),
    criadoPor
      ? supabase
          .from("profiles")
          .select("nome")
          .eq("id", criadoPor)
          .maybeSingle<{ nome: string | null }>()
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (autorRes.error) {
    console.error("[abertura-job.enviado-por]", autorRes.error.message);
  }

  return {
    // Sem revisão e sem o bloco "Saves deste job": os dois são da FILA —
    // a revisão pendente a página do job lê por conta própria, e o bloco
    // de saves mora no pop-up de conferência (decisão 099).
    job: montarJobNaFila(
      data,
      totais.get(jobId),
      contatos.get(jobId),
      null,
      [],
      autorRes.data?.nome ?? null,
    ),
    status: (data as any).status,
    // Quem fez o ÚLTIMO envio (decisão 136) — no reenvio, quem reenviou.
    enviadoPorNome:
      ((data as any).enviado_abertura?.nome as string | undefined) ??
      autorRes.data?.nome ??
      null,
  };
}

/** A fila inteira: jobs aguardando abertura, mais antigos primeiro. */
export async function listarFilaDeAbertura(
  tenantId: string,
): Promise<JobNaFila[]> {
  const supabase = createClient();

  // Decisão 342: a errata devolvida desfazendo (338) tira o job da revisão,
  // mas ele fica na fila, na faixa das devolvidas, até a correção. A busca
  // vem antes porque diz quais jobs entram no `.or` abaixo; a tabela das
  // devoluções é pequena, e o filtro `desfez` a deixa menor.
  const desfeitas = await devolucoesDesfeitasPendentes(tenantId);
  const idsDesfeitas = [...desfeitas.keys()];

  // Duas coortes na mesma fila desde 27/08/2026: os jobs que nunca foram
  // abertos e os que uma errata devolveu para reconferência. O `.or` é o
  // que evita uma segunda query — e `abertura_em_revisao` tem índice
  // parcial próprio (`idx_jobs_abertura_em_revisao`).
  const { data, error } = await supabase
    .from("jobs")
    // `status` separa quem aguarda abertura (e ganha o bloco "Saves deste
    // job") de quem está em revisão. Sem ele o filtro abaixo nunca casava e
    // o bloco não aparecia — a linha é `any`, e nada acusava.
    .select(`${SELECT_JOB_FILA}, status, abertura_em_revisao, abertura_revisao_desde, abertura_revisao_errata_id, data_abertura_financeiro`)
    .eq("tenant_id", tenantId)
    .or(
      [
        "status.eq.aguardando_abertura",
        "abertura_em_revisao.is.true",
        ...(idsDesfeitas.length > 0 ? [`id.in.(${idsDesfeitas.join(",")})`] : []),
      ].join(","),
    )
    .order("created_at", { ascending: true });

  if (error) {
    console.error("[abertura-job.fila]", error.message);
    return [];
  }

  // O job da devolução desfeita só entra aberto e fora da revisão: com a
  // correção ele já está em revisão, e cancelado não volta à fila.
  const linhas = ((data ?? []) as any[]).filter(
    (j) =>
      j.status === "aguardando_abertura" ||
      j.abertura_em_revisao === true ||
      (j.status === "aberto" || j.status === "em_producao"),
  );
  const ids = linhas.map((j) => j.id as string);
  // O bloco "Saves deste job" da conferência (decisão 099) só existe para
  // quem ainda aguarda abertura: no job em revisão o save já é pedido, e
  // aparece na faixa Saves.
  const idsAguardando = linhas
    .filter((j) => j.status === "aguardando_abertura")
    .map((j) => j.id as string);
  const idsEmRevisao = linhas
    .filter((j) => j.abertura_em_revisao === true)
    .map((j) => j.id as string);
  const [totais, contatos, revisoes, saves, primeiros, notas] = await Promise.all([
    totaisDasPlanilhas(ids),
    contatosDeCobrancaPorJob(ids, tenantId),
    revisoesPendentes(
      linhas
        .filter((j) => j.abertura_em_revisao === true)
        .map((j) => ({
          id: j.id as string,
          data_abertura_financeiro:
            (j.data_abertura_financeiro as string | null) ?? null,
        })),
      tenantId,
    ),
    savesDaConferencia(idsAguardando, tenantId),
    nomesDasPessoas(linhas.map((j) => j.created_by as string | null)),
    // Decisão 339: as notas emitidas só dos jobs em revisão (a faixa
    // Erratas), numa leitura só. Falhou, a fila segue sem o selo.
    notasEmitidasDosJobs(tenantId, idsEmRevisao).catch((e: Error) => {
      console.error("[abertura-job.fila.notas]", e.message);
      return new Map<string, Array<{ parte_do_job: number }>>();
    }),
  ]);

  return linhas.map((j) => {
    const job = montarJobNaFila(
      j,
      totais.get(j.id),
      contatos.get(j.id),
      // Em revisão o job fica na faixa "Erratas" mesmo que a leitura das
      // erratas falhe — cair em "Aberturas novas" mandaria abrir de novo
      // um job que já está aberto.
      j.abertura_em_revisao === true
        ? (revisoes.get(j.id) ?? resumirRevisao([], false, []))
        : null,
      saves.get(j.id) ?? [],
      primeiros.get(j.created_by) ?? null,
    );
    return {
      ...job,
      faturadoParcialmente: faturadoParcialmenteDaErrata(
        job.revisao,
        notas.get(j.id) ?? [],
      ),
      devolucaoDesfeita:
        j.status !== "aguardando_abertura" && j.abertura_em_revisao !== true
          ? (desfeitas.get(j.id) ?? null)
          : null,
    };
  });
}

/**
 * Decisão 342: as erratas devolvidas desfazendo que ainda esperam a
 * correção, por job. Três leituras pequenas, só quando há devolução que
 * desfez: a maior parte das vezes a primeira volta vazia.
 */
async function devolucoesDesfeitasPendentes(
  tenantId: string,
): Promise<Map<string, DesfeitaNaFila>> {
  const supabase = createClient();
  const { data: devolucoes, error } = await supabase
    .from("jobs_erratas_devolucoes")
    .select(SELECT_DEVOLUCAO)
    .eq("tenant_id", tenantId)
    .eq("desfez", true)
    .returns<Array<DevolucaoGravada & { job_id: string }>>();
  if (error) {
    // Sem a leitura, a fila fica como antes da 342: a desfeita fora dela.
    console.error("[abertura-job.fila.desfeitas]", error.message);
    return new Map();
  }
  if (!devolucoes || devolucoes.length === 0) return new Map();

  const jobIds = [...new Set(devolucoes.map((d) => d.job_id))];
  const [fotosRes, erratasRes] = await Promise.all([
    supabase
      .from("jobs_aberturas")
      .select("job_id, registrado_em")
      .eq("tenant_id", tenantId)
      .in("job_id", jobIds)
      .returns<Array<{ job_id: string; registrado_em: string }>>(),
    supabase
      .from("jobs_erratas")
      .select("id, job_id, created_at, desfeita_em, autor:profiles!created_by(nome)")
      .eq("tenant_id", tenantId)
      .in("job_id", jobIds)
      .returns<
        Array<{ id: string; job_id: string; created_at: string; desfeita_em: string | null; autor: { nome: string | null } | null }>
      >(),
  ]);
  if (fotosRes.error) console.error("[abertura-job.fila.desfeitas.fotos]", fotosRes.error.message);
  if (erratasRes.error) {
    console.error("[abertura-job.fila.desfeitas.erratas]", erratasRes.error.message);
    return new Map();
  }
  return desfeitasPendentesPorJob(
    devolucoes,
    fotosRes.data ?? [],
    (erratasRes.data ?? []).map((e) => ({ ...e, autorNome: e.autor?.nome ?? null })),
  );
}

/**
 * Decisão 339: o job da errata que muda o faturamento já foi faturado em
 * parte — há nota emitida e a soma dela fica abaixo do faturamento
 * previsto de antes da errata (o da primeira errata da revisão). Faturado
 * por inteiro não entra: lá a errata só remaneja (337).
 */
export function faturadoParcialmenteDaErrata(
  revisao: RevisaoDeErrata | null,
  notas: Array<{ parte_do_job: number }>,
): { total: number; notas: number } | null {
  if (!revisao || revisao.soOrganizacao || revisao.soDeSave) return null;
  const centavos = (n: number) => Math.round(n * 100);
  const antes = revisao.faturamentoAntes;
  const depois = revisao.faturamentoDepois;
  if (antes === null || depois === null || centavos(antes) === centavos(depois)) return null;
  const total = notas.reduce((t, n) => t + Number(n.parte_do_job ?? 0), 0);
  if (centavos(total) <= 0 || centavos(total) >= centavos(antes)) return null;
  return { total: centavos(total) / 100, notas: notas.length };
}

/** A revisão pendente de UM job — a página do job no financeiro usa no
 *  modo de revisão (decisão 059). */
export async function revisaoPendenteDoJob(
  jobId: string,
  dataAberturaFinanceiro: string | null,
  tenantId: string,
): Promise<RevisaoDeErrata> {
  const mapa = await revisoesPendentes(
    [{ id: jobId, data_abertura_financeiro: dataAberturaFinanceiro }],
    tenantId,
  );
  return mapa.get(jobId) ?? resumirRevisao([], false, []);
}

function resumirRevisao(
  erratas: ErrataDaRevisao[],
  soDeSave: boolean,
  /** As devoluções desta revisão (decisão 333). */
  devolucoes: DevolucaoDaErrata[],
): RevisaoDeErrata {
  const pendente = devolucaoPendente(erratas, devolucoes);
  const soma = (
    campo: "linhasAlteradas" | "linhasNovas" | "linhasRemovidas" | "linhasCanceladas",
  ) => erratas.reduce((t, e) => t + e[campo], 0);
  return {
    erratas,
    soDeSave,
    ...numerosDaRevisao(erratas),
    linhasAlteradas: soma("linhasAlteradas"),
    linhasNovas: soma("linhasNovas"),
    linhasRemovidas: soma("linhasRemovidas"),
    linhasCanceladas: soma("linhasCanceladas"),
    organizacao: erratas.flatMap((e) => e.organizacao),
    soOrganizacao: erratas.length > 0 && erratas.every((e) => e.soOrganizacao),
    parametros: parametrosDasErratas(erratas),
    devolucoes,
    devolucaoPendente: pendente,
    podeDevolver: pendente === null && ultimaErrataDevolvivel(erratas) !== null,
  };
}

/** Decisão 233: cada parâmetro uma vez, do "de" da primeira errata que o
 *  mudou ao "para" da última. O que voltou ao valor de antes sai. */
function parametrosDasErratas(
  erratas: ErrataDaRevisao[],
): Array<{ rotulo: string; de: string; para: string }> {
  const porRotulo = new Map<string, { rotulo: string; de: string; para: string }>();
  for (const e of erratas) {
    for (const c of e.parametros) {
      const antes = porRotulo.get(c.rotulo);
      porRotulo.set(c.rotulo, { rotulo: c.rotulo, de: antes?.de ?? c.de, para: c.para });
    }
  }
  return Array.from(porRotulo.values()).filter((c) => c.de !== c.para);
}

/**
 * As erratas pendentes de revisão de vários jobs, em duas queries — o
 * mural é a tela mais movimentada do financeiro, e uma query por job seria
 * N+1 (docs/PERFORMANCE.md, anti-padrão I).
 *
 * "Pendente" = registrada depois da última foto da abertura do job. Toda
 * errata em job aberto devolve o job ao mural, e toda gravação do registro
 * com o job em revisão É a revisão (`editarRegistroDaAbertura`), então a
 * janela entre a última foto e agora contém exatamente as erratas que
 * ninguém conferiu ainda. Sem foto, vale a data de abertura.
 */
async function revisoesPendentes(
  jobs: Array<{ id: string; data_abertura_financeiro: string | null }>,
  tenantId: string,
): Promise<Map<string, RevisaoDeErrata>> {
  const mapa = new Map<string, RevisaoDeErrata>();
  if (jobs.length === 0) return mapa;

  const supabase = createClient();
  const ids = jobs.map((j) => j.id);

  const [fotosRes, erratasRes, pedidosRes, devolucoesRes] = await Promise.all([
    supabase
      .from("jobs_aberturas")
      .select("job_id, registrado_em")
      .eq("tenant_id", tenantId)
      .in("job_id", ids),
    supabase
      .from("jobs_erratas")
      .select(
        "id, job_id, titulo, created_at, valor_job_antes, valor_job_depois, " +
          "faturamento_previsto_antes, faturamento_previsto_depois, estrutura, parametros, com_importacao, " +
          "autor:profiles!created_by(nome), itens:jobs_erratas_itens(acao)",
      )
      .eq("tenant_id", tenantId)
      .in("job_id", ids)
      // Decisão 338: a errata desfeita na devolução não se revisa mais.
      .is("desfeita_em", null)
      .order("created_at", { ascending: true }),
    // Os pedidos de save que nasceram com uma errata (decisão 099): é por
    // eles que a fila separa a revisão causada só por save. Pelos jobs, e
    // não pelas erratas, para rodar junto das outras duas.
    supabase
      .from("saves_aprovacoes")
      .select("id, job_id, errata_id, situacao, decidido_em")
      .eq("tenant_id", tenantId)
      .in("job_id", ids)
      .not("errata_id", "is", null),
    // As devoluções (decisão 333). Sem elas a errata só deixa de aparecer
    // como devolvida.
    supabase
      .from("jobs_erratas_devolucoes")
      .select(SELECT_DEVOLUCAO)
      .eq("tenant_id", tenantId)
      .in("job_id", ids)
      .returns<Array<DevolucaoGravada & { job_id: string }>>(),
  ]);

  if (devolucoesRes.error) {
    console.error("[abertura-job.revisoes.devolucoes]", devolucoesRes.error.message);
  }

  if (pedidosRes.error) {
    // Sem os pedidos, toda errata conta como errata de valores: o job fica
    // na faixa Erratas, que é o caminho que sempre funcionou.
    console.error("[abertura-job.revisoes.pedidos]", pedidosRes.error.message);
  }
  const pedidosPorErrata = new Map<string, string[]>();
  // Pedido que já não vale: retirado sem decisão = cancelado pela produção;
  // recusado (ou recusado e depois arquivado) = recusado pelo financeiro.
  const naoVale = new Map<string, "cancelado" | "recusado">();
  for (const p of (pedidosRes.data ?? []) as Array<{
    errata_id: string;
    situacao: string;
    decidido_em: string | null;
  }>) {
    const lista = pedidosPorErrata.get(p.errata_id) ?? [];
    lista.push(p.situacao);
    pedidosPorErrata.set(p.errata_id, lista);
    if (p.situacao === "retirado" && p.decidido_em === null) {
      naoVale.set(p.errata_id, "cancelado");
    } else if (
      p.situacao === "recusado" ||
      (p.situacao === "retirado" && p.decidido_em !== null)
    ) {
      naoVale.set(p.errata_id, "recusado");
    }
  }
  // Envio em lote (decisão 325): uma errata, vários pedidos. Ela só "não
  // vale" quando nenhum pedido dela segue vivo — cancelar uma linha do
  // envio não derruba as outras.
  for (const [errataId, situacoes] of pedidosPorErrata) {
    if (situacoes.some((s) => s === "aguardando" || s === "aprovado" || s === "substituido")) {
      naoVale.delete(errataId);
    }
  }

  if (fotosRes.error) {
    console.error("[abertura-job.revisoes.fotos]", fotosRes.error.message);
  }
  if (erratasRes.error) {
    console.error("[abertura-job.revisoes]", erratasRes.error.message);
    return mapa;
  }

  // O limite de cada job: a foto mais recente, ou a data de abertura.
  const limite = new Map<string, number>();
  for (const j of jobs) {
    if (j.data_abertura_financeiro) {
      limite.set(j.id, new Date(j.data_abertura_financeiro).getTime());
    }
  }
  for (const f of (fotosRes.data ?? []) as Array<{
    job_id: string;
    registrado_em: string;
  }>) {
    const t = new Date(f.registrado_em).getTime();
    if (t > (limite.get(f.job_id) ?? -Infinity)) limite.set(f.job_id, t);
  }

  const porJob = new Map<string, ErrataDaRevisao[]>();
  for (const e of (erratasRes.data ?? []) as any[]) {
    const desde = limite.get(e.job_id);
    if (desde !== undefined && new Date(e.created_at).getTime() <= desde) {
      continue;
    }
    const itens = (e.itens ?? []) as Array<{ acao: string }>;
    const conta = (a: string) => itens.filter((i) => i.acao === a).length;
    const lista = porJob.get(e.job_id) ?? [];
    lista.push({
      errataId: e.id,
      descricao: e.titulo,
      autorNome: e.autor?.nome ?? null,
      em: e.created_at,
      faturamentoAntes:
        e.faturamento_previsto_antes === null
          ? null
          : Number(e.faturamento_previsto_antes),
      faturamentoDepois:
        e.faturamento_previsto_depois === null
          ? null
          : Number(e.faturamento_previsto_depois),
      valorJobAntes: Number(e.valor_job_antes ?? 0),
      valorJobDepois: Number(e.valor_job_depois ?? 0),
      linhasAlteradas: conta("alterada"),
      linhasNovas: conta("nova"),
      linhasRemovidas: conta("removida"),
      linhasCanceladas: conta("cancelada"),
      deSave: pedidosPorErrata.has(e.id),
      comImportacao: e.com_importacao === true,
      pedidoQueNaoVale: naoVale.get(e.id) ?? null,
      // Decisão 162: errata sem linha de valor e com organização é a que
      // só reorganizou a planilha — o mural diz que nenhum valor mudou.
      organizacao: (e.estrutura ?? []) as MudancaDeEstrutura[],
      soOrganizacao:
        itens.length === 0 && (e.estrutura ?? []).length > 0 && !e.parametros,
      // Decisão 233: os rótulos que a errata congelou.
      parametros: e.parametros?.campos ?? [],
    });
    porJob.set(e.job_id, lista);
  }

  for (const j of jobs) {
    const erratas = porJob.get(j.id) ?? [];
    // Só de save: toda errata pendente nasceu de um pedido, e algum pedido
    // dessas erratas ainda aguarda. Sem nada aguardando a revisão não se
    // resolve pela faixa Saves — fica em Erratas, para poder ser fechada.
    const soDeSave =
      erratas.length > 0 &&
      erratas.every((e) => e.deSave) &&
      erratas.some((e) =>
        (pedidosPorErrata.get(e.errataId) ?? []).includes("aguardando"),
      );
    const desde = limite.get(j.id);
    const devolucoes = numerarDevolucoes(
      (devolucoesRes.data ?? []).filter(
        (d) =>
          d.job_id === j.id &&
          (desde === undefined || new Date(d.devolvida_em).getTime() > desde),
      ),
      [],
    );
    mapa.set(j.id, resumirRevisao(erratas, soDeSave, devolucoes));
  }
  return mapa;
}

/**
 * As linhas com save de vários jobs que aguardam abertura — o bloco
 * "Saves deste job" da conferência (decisão 099). Duas queries em lote:
 * as linhas, e depois as origens dos consumos com o código do job.
 */
export async function savesDaConferencia(
  jobIds: string[],
  tenantId: string,
): Promise<Map<string, SaveDaConferencia[]>> {
  const mapa = new Map<string, SaveDaConferencia[]>();
  if (jobIds.length === 0) return mapa;

  const supabase = createClient();
  // ⚠️ Dica de FK obrigatória: `jobs_erratas_itens` tem FK para as duas
  // tabelas (linha do job e agrupamento) e o PostgREST a enxerga como
  // tabela de junção — sem a dica o embed fica ambíguo (HTTP 300) e o
  // dado some calado.
  const { data, error } = await supabase
    .from("jobs_itens_orcado")
    .select(
      // O agrupamento do JOB (decisão 162): o nome e a ordem que as erratas
      // deram. As dicas de FK seguem obrigatórias pelo mesmo motivo acima.
      "id, job_id, item, total_orcado, em_save, save_consumido, ordem, grupo:jobs_grupos!jobs_itens_orcado_job_grupo_id_fkey(nome, ordem, mes:versoes_orcamento_meses!jobs_grupos_mes_id_fkey(mes))",
    )
    .eq("tenant_id", tenantId)
    .in("job_id", jobIds)
    .or("em_save.eq.true,save_consumido.gt.0");
  if (error) {
    console.error("[abertura-job.saves-conferencia]", error.message);
    return mapa;
  }
  const linhas = (data ?? []) as any[];
  if (linhas.length === 0) return mapa;

  const consumidoras = linhas.filter((l) => l.em_save !== true).map((l) => l.id as string);
  const origensPorLinha = new Map<string, { jobId: string; valor: number }[]>();
  const codigos = new Map<string, string>();
  if (consumidoras.length > 0) {
    const { data: consumos, error: consumosErr } = await supabase
      .from("saves_consumos")
      .select("job_item_orcado_id, job_origem_id, save_avulso_id, valor")
      .eq("tenant_id", tenantId)
      .in("job_item_orcado_id", consumidoras);
    if (consumosErr) {
      console.error("[abertura-job.saves-conferencia.consumos]", consumosErr.message);
    }
    // A origem é o job que gerou o save ou o save avulso (decisão 247).
    const origensLidas: OrigemDeSave[] = [];
    for (const c of (consumos ?? []) as any[]) {
      const origem = (c.save_avulso_id ?? c.job_origem_id) as string;
      origensLidas.push({ job_origem_id: c.job_origem_id ?? undefined, save_avulso_id: c.save_avulso_id ?? undefined, valor: 0 });
      const lista = origensPorLinha.get(c.job_item_orcado_id) ?? [];
      const ja = lista.find((o) => o.jobId === origem);
      if (ja) ja.valor += Number(c.valor ?? 0);
      else lista.push({ jobId: origem, valor: Number(c.valor ?? 0) });
      origensPorLinha.set(c.job_item_orcado_id, lista);
    }
    if (origensLidas.length > 0) {
      const rotulos = await rotulosDasOrigens(supabase, origensLidas);
      for (const [id, r] of rotulos) codigos.set(id, r.avulso ? `save “${r.codigo}”` : r.codigo);
    }
  }

  // Na ordem da planilha: mês (no mensal), agrupamento, depois item.
  linhas.sort(
    (a, b) =>
      String(a.grupo?.mes?.mes ?? "").localeCompare(String(b.grupo?.mes?.mes ?? "")) ||
      Number(a.grupo?.ordem ?? 0) - Number(b.grupo?.ordem ?? 0) ||
      Number(a.ordem ?? 0) - Number(b.ordem ?? 0),
  );
  for (const l of linhas) {
    const gera = l.em_save === true;
    const lista = mapa.get(l.job_id) ?? [];
    lista.push({
      id: l.id,
      tipo: gera ? "gera" : "consome",
      // No mensal, com o mês na frente (24/09/2026).
      grupoNome: grupoDoPedido(l.grupo?.nome ?? null, l.grupo?.mes?.mes ?? null),
      item: l.item,
      valor: gera ? Number(l.total_orcado ?? 0) : Number(l.save_consumido ?? 0),
      origens: gera
        ? []
        : (origensPorLinha.get(l.id) ?? [])
            .map((o) => ({ ...o, codigo: codigos.get(o.jobId) ?? "—" }))
            .sort((a, b) => b.valor - a.valor),
    });
    mapa.set(l.job_id, lista);
  }
  return mapa;
}

/**
 * O FATURAMENTO de uma linha em save: o que a nota cobra por causa dela
 * (decisão 028 §4 — o crédito é o orçado; isto é orçado + honorários +
 * impostos). É o mesmo fechamento do job, rodado sobre a base do save
 * sozinha — a mesma conta de `save.receita`, e não uma fórmula nova.
 *
 * `null` sem tipo de custo (linha removida depois do pedido): sem ele não
 * há alavanca para fechar, e um número inventado seria pior que nenhum.
 */
export function faturamentoDaLinhaEmSave(
  valor: number,
  tipoCusto: TipoCusto | null,
  versao: {
    percentual_honorarios: number | string | null;
    percentual_imposto: number | string | null;
    percentual_int_taxes: number | string | null;
    int_transaction_costs: number | string | null;
    moeda_estrangeira: string | null;
    cambio_compra: number | string | null;
  } | null,
  modelo: CategoriaModeloPlanilha | null,
): number | null {
  if (!tipoCusto || !versao) return null;
  const planilha = configDaPlanilha(modelo, {
    percentual_int_taxes: Number(versao.percentual_int_taxes ?? 0),
    int_transaction_costs: Number(versao.int_transaction_costs ?? 0),
    moeda_estrangeira: versao.moeda_estrangeira ?? null,
    cambio_compra:
      versao.cambio_compra === null || versao.cambio_compra === undefined
        ? null
        : Number(versao.cambio_compra),
  });
  const totais = calcularTotaisVersao(
    [{ tipo_custo: tipoCusto, total_orcado: valor, em_save: true }],
    Number(versao.percentual_honorarios ?? 0),
    Number(versao.percentual_imposto ?? 0),
    planilha.internacional,
  );
  return Math.round(totais.save.receita * 100) / 100;
}

/**
 * A faixa Saves da fila: todo pedido de save que aguarda o financeiro,
 * mais antigos primeiro (decisão 099, 22/09/2026).
 *
 * `saves_aprovacoes` tem quatro FKs para `profiles`: nada de embed a
 * partir dela. Os nomes, os jobs e as linhas saem em consultas próprias,
 * em paralelo. A policy de SELECT do pedido já exige que quem consulta
 * enxergue o job — a faixa não mostra save de job fora do escopo.
 */
export async function listarSavesNaFila(tenantId: string): Promise<SaveNaFila[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("saves_aprovacoes")
    .select(
      "id, job_id, job_item_orcado_id, item_descricao, grupo_nome, mes_do_pedido, tipo, momento, valor, origens, enviado_por, enviado_em, errata_id, lote_id, valor_job_antes, valor_job_depois, faturamento_previsto_antes, faturamento_previsto_depois",
    )
    .eq("tenant_id", tenantId)
    .eq("situacao", "aguardando")
    .order("enviado_em", { ascending: true });
  if (error) {
    console.error("[abertura-job.saves-fila]", error.message);
    return [];
  }
  const pedidos = (data ?? []) as any[];
  if (pedidos.length === 0) return [];

  const idsJobs = [...new Set(pedidos.map((p) => p.job_id as string))];
  const todasAsOrigens = pedidos.flatMap((p) => (p.origens ?? []) as OrigemDeSave[]);
  const idsOrigem = [
    ...new Set(todasAsOrigens.map((o) => o.job_origem_id).filter((v): v is string => Boolean(v))),
  ];
  // Decisão 247: o consumo de um save avulso.
  const idsAvulsos = [
    ...new Set(todasAsOrigens.map((o) => o.save_avulso_id).filter((v): v is string => Boolean(v))),
  ];
  const idsPessoas = [
    ...new Set(pedidos.map((p) => p.enviado_por as string | null).filter(Boolean)),
  ] as string[];
  const idsLinhas = [
    ...new Set(
      pedidos.map((p) => p.job_item_orcado_id as string | null).filter(Boolean),
    ),
  ] as string[];

  const [jobsRes, origensRes, pessoasRes, linhasRes, avulsosRes] = await Promise.all([
    supabase
      .from("jobs")
      .select(
        "id, codigo, nome, produto, valor_total, faturamento_previsto, " +
          "cliente_id, cliente:clientes!jobs_cliente_id_fkey(nome_fantasia), projeto:projetos(codigo, nome), " +
          "empresa:empresas!jobs_empresa_id_fkey(nome_fantasia, razao_social), " +
          "responsavel:profiles!responsavel_id(nome), " +
          "produtor:profiles!produtor_id(nome), " +
          // A cadeia do fechamento, para o "Faturamento desta linha" do
          // pop-up de aprovação. ⚠️ Dicas de FK obrigatórias: há duas FKs
          // entre `jobs` e `versoes_orcamento`, e o modelo de planilha vem
          // da categoria do ORÇAMENTO, nunca da do job (decisão 072).
          "versao:versoes_orcamento!jobs_versao_orcamento_aprovada_id_fkey(percentual_honorarios, percentual_imposto, percentual_int_taxes, int_transaction_costs, moeda_estrangeira, cambio_compra), " +
          "orcamento:orcamentos(planilha_midia, categoria:categorias_dominio!categoria_id(modelo_planilha)), " +
          // Os parâmetros do job, quando o financeiro os alterou (decisão 224).
          SELECT_PARAMETROS_DO_JOB,
      )
      .eq("tenant_id", tenantId)
      .in("id", idsJobs),
    idsOrigem.length
      ? supabase.from("jobs").select("id, codigo, nome").in("id", idsOrigem)
      : Promise.resolve({ data: [] as any[], error: null }),
    idsPessoas.length
      ? supabase.from("profiles").select("id, nome").in("id", idsPessoas)
      : Promise.resolve({ data: [] as any[], error: null }),
    idsLinhas.length
      ? supabase
          .from("jobs_itens_orcado")
          .select("id, tipo_custo")
          .eq("tenant_id", tenantId)
          .in("id", idsLinhas)
      : Promise.resolve({ data: [] as any[], error: null }),
    idsAvulsos.length
      ? supabase.from("vw_saves_avulsos").select("id, nome, numero_nf, data_emissao, disponivel").in("id", idsAvulsos)
      : Promise.resolve({ data: [] as any[], error: null }),
  ]);
  for (const [rotulo, r] of [
    ["jobs", jobsRes],
    ["origens", origensRes],
    ["pessoas", pessoasRes],
    ["linhas", linhasRes],
    ["avulsos", avulsosRes],
  ] as const) {
    if (r.error) console.error(`[abertura-job.saves-fila.${rotulo}]`, r.error.message);
  }

  const jobs = new Map<string, any>(
    ((jobsRes.data ?? []) as any[]).map((j) => [j.id, j]),
  );
  const origens = new Map<string, { codigo: string; nome: string }>(
    ((origensRes.data ?? []) as any[]).map((j) => [
      j.id,
      { codigo: j.codigo ?? "—", nome: j.nome ?? "" },
    ]),
  );
  for (const a of (avulsosRes.data ?? []) as any[]) {
    origens.set(a.id, { codigo: `save “${a.nome ?? ""}”`, nome: detalheDoSaveAvulso(a.numero_nf, a.data_emissao) });
  }
  const pessoas = new Map<string, string | null>(
    ((pessoasRes.data ?? []) as any[]).map((p) => [p.id, p.nome ?? null]),
  );
  const tipos = new Map<string, TipoCusto>(
    ((linhasRes.data ?? []) as any[]).map((l) => [l.id, l.tipo_custo as TipoCusto]),
  );
  const numOuNulo = (v: unknown) =>
    v === null || v === undefined ? null : Number(v);

  // ---- Saldo de save aprovado (decisão 099) ----
  // O pop-up de aprovação mostra o saldo do CLIENTE antes → depois no
  // `gera`, e o saldo livre de cada origem no `consome`. Os dois saem da
  // mesma view (`disponivel` já desconta o que está reservado por pedido
  // aguardando, este inclusive). Depende dos jobs lidos acima — daí a
  // consulta ficar fora do `Promise.all`; é uma só, e os filtros usam os
  // ids que já estão em mãos.
  const clientesDosPedidos = [
    ...new Set(
      [...jobs.values()]
        .map((j) => j.cliente_id as string | null)
        .filter(Boolean),
    ),
  ] as string[];
  const disponivelPorJob = new Map<string, number>();
  const disponivelPorCliente = new Map<string, number>();
  if (clientesDosPedidos.length > 0 || idsOrigem.length > 0) {
    let saldos = supabase
      .from("vw_saves_por_job")
      .select("job_id, cliente_id, disponivel")
      .eq("tenant_id", tenantId);
    // As origens são jobs do mesmo cliente (o crédito é dele), mas o
    // filtro leva as duas listas: dado antigo não precisa obedecer à
    // regra de hoje para o número aparecer certo.
    const filtros = [
      clientesDosPedidos.length > 0
        ? `cliente_id.in.(${clientesDosPedidos.join(",")})`
        : null,
      idsOrigem.length > 0 ? `job_id.in.(${idsOrigem.join(",")})` : null,
    ].filter(Boolean);
    saldos = saldos.or(filtros.join(","));
    const { data: saldosData, error: saldosErr } = await saldos;
    if (saldosErr) {
      console.error("[abertura-job.saves-fila.saldos]", saldosErr.message);
    }
    for (const linha of (saldosData ?? []) as any[]) {
      const valor = Number(linha.disponivel ?? 0);
      disponivelPorJob.set(linha.job_id, valor);
      if (linha.cliente_id) {
        disponivelPorCliente.set(
          linha.cliente_id,
          (disponivelPorCliente.get(linha.cliente_id) ?? 0) + valor,
        );
      }
    }
  }
  // O saldo de cada save avulso que um pedido consome (decisão 247), e o
  // dos saves avulsos do cliente, que entram no "saldo do cliente".
  for (const a of (avulsosRes.data ?? []) as any[]) {
    disponivelPorJob.set(a.id, Number(a.disponivel ?? 0));
  }
  if (clientesDosPedidos.length > 0) {
    const { data: avulsosDoCliente, error: avulsosErr } = await supabase
      .from("vw_saves_avulsos")
      .select("cliente_id, disponivel")
      .eq("tenant_id", tenantId)
      .in("cliente_id", clientesDosPedidos);
    if (avulsosErr) console.error("[abertura-job.saves-fila.avulsos_cliente]", avulsosErr.message);
    for (const a of (avulsosDoCliente ?? []) as any[]) {
      disponivelPorCliente.set(a.cliente_id, (disponivelPorCliente.get(a.cliente_id) ?? 0) + Number(a.disponivel ?? 0));
    }
  }

  const saida: SaveNaFila[] = [];
  for (const p of pedidos) {
    const j = jobs.get(p.job_id);
    // Sem o job (fora do escopo de quem consulta), a linha não teria o que
    // mostrar — e a policy do pedido já o esconderia.
    if (!j) continue;
    const valorDoJob = sobreOJobDeHoje(
      numOuNulo(p.valor_job_antes),
      numOuNulo(p.valor_job_depois),
      numOuNulo(j.valor_total),
    );
    const faturamento = sobreOJobDeHoje(
      numOuNulo(p.faturamento_previsto_antes),
      numOuNulo(p.faturamento_previsto_depois),
      numOuNulo(j.faturamento_previsto),
    );
    saida.push({
      id: p.id,
      jobId: p.job_id,
      jobCodigo: j.codigo,
      jobNome: j.nome,
      projetoCodigo: j.projeto?.codigo ?? null,
      projetoNome: j.projeto?.nome ?? null,
      empresaNome: j.empresa?.nome_fantasia ?? j.empresa?.razao_social ?? null,
      clienteNome: j.cliente?.nome_fantasia ?? null,
      produto: j.produto ?? null,
      responsavelNome: j.responsavel?.nome ?? null,
      produtorNome: j.produtor?.nome ?? null,
      tipo: p.tipo as SaveAprovacaoTipo,
      momento: p.momento as SaveAprovacaoMomento,
      itemDescricao: p.item_descricao,
      // No mensal, com o mês na frente (24/09/2026).
      grupoNome: grupoDoPedido(p.grupo_nome ?? null, p.mes_do_pedido ?? null),
      tipoCusto: p.job_item_orcado_id
        ? (tipos.get(p.job_item_orcado_id) ?? null)
        : null,
      valor: Number(p.valor ?? 0),
      faturamentoDaLinha:
        p.tipo === "gera"
          ? faturamentoDaLinhaEmSave(
              Number(p.valor ?? 0),
              p.job_item_orcado_id
                ? (tipos.get(p.job_item_orcado_id) ?? null)
                : null,
              comParametrosDoJob(j.versao ?? null, j.parametros),
              // Decisão 300: o modelo efetivo (a tradicional da Mídia é mensal).
              j.orcamento ? modeloDoOrcamentoEmbutido(j.orcamento) : null,
            )
          : null,
      saldoDoCliente: j.cliente_id
        ? (disponivelPorCliente.get(j.cliente_id) ?? 0)
        : 0,
      origens: ((p.origens ?? []) as OrigemDeSave[])
        .map((o) => ({
          jobId: idDaOrigem(o),
          codigo: origens.get(idDaOrigem(o))?.codigo ?? "—",
          nome: origens.get(idDaOrigem(o))?.nome ?? "",
          valor: Number(o.valor ?? 0),
          disponivel: disponivelPorJob.get(idDaOrigem(o)) ?? 0,
          avulso: !!o.save_avulso_id,
        }))
        .sort((a, b) => b.valor - a.valor),
      enviadoEm: p.enviado_em,
      enviadoPorNome: p.enviado_por ? (pessoas.get(p.enviado_por) ?? null) : null,
      errataId: p.errata_id ?? null,
      valorJobAntes: valorDoJob.antes,
      valorJobDepois: valorDoJob.depois,
      faturamentoPrevistoAntes: faturamento.antes,
      faturamentoPrevistoDepois: faturamento.depois,
      lote: p.lote_id ? { id: p.lote_id as string, linhas: [] } : null,
    });
  }
  return juntarEnviosEmLote(saida);
}

/**
 * Os pedidos de um envio em lote (decisão 325) numa linha só da faixa: o
 * financeiro aprova ou recusa o envio inteiro. A linha fica na posição do
 * primeiro pedido, com o valor e as origens somados; cada pedido vira uma
 * entrada em `lote.linhas`, para o pop-up mostrar o que está sendo
 * aprovado. Pedido sem lote passa como está.
 */
export function juntarEnviosEmLote(pedidos: SaveNaFila[]): SaveNaFila[] {
  const saida: SaveNaFila[] = [];
  const doLote = new Map<string, SaveNaFila>();
  for (const s of pedidos) {
    const linha = {
      pedidoId: s.id,
      grupoNome: s.grupoNome,
      itemDescricao: s.itemDescricao,
      valor: s.valor,
      faturamentoDaLinha: s.faturamentoDaLinha,
      origens: s.origens.map((o) => ({ codigo: o.codigo, valor: o.valor, avulso: o.avulso })),
    };
    if (!s.lote) {
      saida.push(s);
      continue;
    }
    const ja = doLote.get(s.lote.id);
    if (!ja) {
      const novo: SaveNaFila = { ...s, lote: { id: s.lote.id, linhas: [linha] } };
      doLote.set(s.lote.id, novo);
      saida.push(novo);
      continue;
    }
    ja.lote!.linhas.push(linha);
    ja.valor = Math.round((ja.valor + s.valor) * 100) / 100;
    ja.faturamentoDaLinha =
      ja.faturamentoDaLinha === null || s.faturamentoDaLinha === null
        ? null
        : Math.round((ja.faturamentoDaLinha + s.faturamentoDaLinha) * 100) / 100;
    for (const o of s.origens) {
      const igual = ja.origens.find((x) => x.jobId === o.jobId);
      if (igual) igual.valor = Math.round((igual.valor + o.valor) * 100) / 100;
      else ja.origens.push({ ...o });
    }
    ja.origens.sort((a, b) => b.valor - a.valor);
  }
  for (const s of doLote.values()) {
    const n = s.lote!.linhas.length;
    s.itemDescricao = `Envio de ${n} ${n === 1 ? "linha" : "linhas"}`;
    s.grupoNome = null;
    s.tipoCusto = null;
  }
  return saida;
}

/**
 * As linhas do job contadas pelo save (decisão 028), para o formulário da
 * abertura explicar um custo previsto zero: a linha em save não tem custo
 * aqui (o serviço acontece no job que consumir o saldo), e a que está fora
 * do save, sem gerar PP, é paga pelo cliente direto ao fornecedor. A linha
 * cancelada por errata (decisão 151) não conta. Uma conta só para a página
 * da abertura e a do job aberto (07/10/2026).
 */
export function linhasDoSave(
  itens: { em_save: boolean; cancelada_em: string | null }[],
): { emSave: number; foraDoSave: number } {
  const vivas = itens.filter((i) => !i.cancelada_em);
  const emSave = vivas.filter((i) => i.em_save).length;
  return { emSave, foraDoSave: vivas.length - emSave };
}

/**
 * O crédito que as linhas do job em save geram para o cliente: o orçado
 * das linhas vivas em save. É o "Total gerado em save" que a produção vê no
 * envio para abertura (`totais.save.totalSaveGerado`), sobre a cópia do
 * job — e o cartão "Dados da produção" da abertura mostra o mesmo número
 * abaixo do valor total (Tiago, 17/10/2026). Mesma coluna e mesma regra de
 * linha cancelada de `linhasDoSave`.
 */
export function totalGeradoEmSave(
  itens: { em_save: boolean; cancelada_em: string | null; total_orcado: number | string | null }[],
): number {
  const total = itens
    .filter((i) => !i.cancelada_em && i.em_save)
    .reduce((s, i) => s + Number(i.total_orcado ?? 0), 0);
  return Math.round(total * 100) / 100;
}
