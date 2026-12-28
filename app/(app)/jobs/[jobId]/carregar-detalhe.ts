import { createClient } from "@/lib/supabase/server";
import { nomeVersao } from "@/lib/nome-versao";
import { corrigeNfNoJob, enviaPPNoJob, pode } from "@/lib/permissoes";
import { listActiveMembers } from "@/lib/data/members";
import { contatosDeCobrancaDoJob } from "@/lib/data/contatos-cobranca";
import {
  lerRecusasDeSaveDoJob,
  lerTrocasDeResponsavelDoJob,
  montarThreadChat,
  recusasDeSaveNaoLidas,
  trocasDeResponsavelNaoLidas,
} from "@/lib/data/job-chat";
import { montarThreadChatPPs } from "@/lib/data/job-chat-pps";
import { SELECT_EVENTOS_DA_PP, eventosDaPP } from "@/lib/data/eventos-da-pp";
import {
  SELECT_LIBERACAO_PAGAMENTOS_ATRASADOS,
  jobFechado,
  liberacaoDaLinha,
  type LiberacaoPagamentosAtrasados,
  type PagamentosAtrasadosDoJob,
} from "@/lib/pagamentos-atrasados";
import {
  SELECT_PRESTACAO_DA_VERBA,
  devolucaoDaVerba,
  prestacaoDaVerba,
} from "@/lib/data/prestacao-da-verba";
import { configDaPlanilha } from "@/app/(app)/_planilha/modelo-planilha";
import {
  calcularTotaisVersao,
} from "@/lib/calculos/versao-totais";
import { itemPrecisaDeConclusao } from "@/lib/calculos/pps-item";
import { saldosDeSaveDoCliente, saveDoJob } from "@/lib/data/saves";
import { devolucoesDoJob } from "@/lib/data/devolucoes-da-errata";
import { blocosDoItem, somarBlocosDosItens } from "@/lib/calculos/bv-planilha";
import {
  jobAceitaRealizado,
  jobAceitaEnvioParaFaturamento,
  jobAceitaAcoesPlanilha,
  jobAceitaGerarPP,
  jobAceitaEnvioDePP,
  jobStatusExibido,
  PP_STATUS_EM_ABERTO,
  travaDaPPNoEncerramento,
  situacaoDaVerba,
  verbaPendenteNoEncerramento,
  BV_SITUACAO_EM_ABERTO,
  modeloDoOrcamentoEmbutido,
} from "@/lib/types";
import { midiaPendenteNoEncerramento, midiaSystemDoJob } from "@/lib/calculos/midia-system";
import type {
  SessionContext,
  Job,
  JobStatus,
  VersaoOrcamentoGrupo,
  JobGrupo,
  ItemPlanilhaJob,
  JobItemRealizado,
  JobErrataComItens,
  ErrataPronta,
  JobAlteracaoFinanceiroComItens,
  PrevisaoDaAlteracao,
  EnvioDaAlteracao,
  JobCompetencia,
  PedidoCompra,
  PedidoCompraNaLista,
  Categoria,
  ItemBv,
  CategoriaModeloPlanilha,
} from "@/lib/types";
import type { FechamentoDoJob } from "./enviar-encerramento-dialog";
import { saldoAFaturarDoJob, variacoesCambiaisDoJob } from "@/lib/data/saldo-a-faturar";
import {
  COLUNAS_DE_PAGAMENTO,
  cadastroMudouDepoisDaFoto,
  lerPagamentoForaDoCadastro,
  type DadosDePagamento,
} from "@/lib/data/foto-pagamento-da-pp";
import { mesesDaVersaoQuery } from "@/lib/data/meses-versao";
import { nomeDoMes } from "@/lib/calculos/meses-trimestre";
import {
  montarFaturamentoDoEnvioUnico,
  montarFaturamentoMensal,
  type NotaDoFinanceiro,
  type EnvioDoJobComParcelas,
  type FaturamentoDoEnvioUnico,
  type ItemDeNotaDaParcela,
  type MesDeFaturamento,
} from "@/lib/calculos/faturamento-por-mes";
import type { EtapasDaFicha } from "./ficha-job";
import { formatarCnpj } from "@/lib/fiscal/cadastro";
import { listarApresentacoesDoProjeto } from "@/lib/data/apresentacoes-do-projeto";
import { tomadoresPadrao } from "@/lib/fiscal/nf-da-pp";
import { cnpjsDoCliente, type OutroCnpjLido } from "@/lib/clientes/cnpjs";
import { cnpjPadraoDaPP } from "@/lib/fiscal/cnpj-da-pp";
import type { AnexoDaPPNaLista, CustoDoSocio, PPAEmitir } from "@/lib/types";
import {
  comAContaDaMidia,
  fechamentoDosItens,
  realizadoDaLinhaMidia,
  parametrosDaVersao,
  infoDoRealizado,
  linhaComRepasse,
  listaDoQueFalta,
  nomeDaLinhaDoJob,
  situacaoDoRepasse,
  type InfoDoRealizado,
  type ItemDaMidia,
  ultimaVeiculacaoDaCampanha,
  veiculosNoMes,
  type ParametrosMidia,
  type VeiculoNoMes,
} from "@/lib/calculos/midia-off";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import { categoriaDaMidia, type CategoriaDaMidia } from "@/lib/midia/meios";
import type { VersaoOrcamentoItem } from "@/lib/types";
import { SELECT_PARAMETROS_DO_JOB, comParametrosDoJob } from "@/lib/data/parametros-do-job";
import { lerDocumentosDaMidia } from "@/lib/data/midia-do-job";
import type { RegistroDoRealizado } from "./realizado/realizado-da-midia";
import type { DocumentoDaMidia } from "@/lib/midia/documentos";

/** Mídia Off (decisão 167): o que a planilha de mídia do job precisa — as
 *  condições da versão, as linhas da cópia no formato de linha da planilha
 *  e o nome de cada veículo. `null` nos outros modelos. */
export interface MidiaDoDetalhe {
  params: ParametrosMidia;
  linhas: VersaoOrcamentoItem[];
  veiculos: { id: string; nome: string; meios: string[]; retido: number | null }[];
  /** Decisão 287: Mídia On ou Mídia Off (a categoria do orçamento). */
  categoria: CategoriaDaMidia;
  /** Os veículos de cada mês (decisão 274), pela chave `YYYY-MM-01`: as
   *  linhas, AP, PI e NF do veículo, a PP do repasse e o que falta para o
   *  envio do mês. Vazio quando a leitura dos documentos falhou — e aí
   *  `documentosFalharam` trava o envio na tela, como o servidor. */
  veiculosPorMes: Record<string, Array<VeiculoNoMes<DocumentoDaMidia>>>;
  documentosFalharam: boolean;
  /** O que trava o envio de cada mês, por veículo: "Veículo (AP, PI e
   *  NF)". A barra de faturamento lê daqui; o servidor refaz a conta. */
  faltaPorMes: Record<string, string[]>;
  /** Planejado e realizado (decisão 275): o que mudou em cada linha, o
   *  planejado inicial (as linhas da versão aprovada) e o registro. */
  realizado: {
    info: Record<string, InfoDoRealizado>;
    iniciais: ItemDaMidia[];
    registros: RegistroDoRealizado[];
    /** Quando cada linha de extensão nasceu (AP e PI de antes não a
     *  cobrem). */
    extensaoEm: Record<string, string>;
  };
}

/**
 * Todo o detalhe de um job, carregado uma vez e servido às duas telas
 * que o mostram.
 *
 * Existe porque o protótipo "Abertura de Job — Financeiro" transformou a
 * tela do job aberto no financeiro numa casca de abas que REUSA
 * Informações, Planilha Interna e Comunicação da página de Jobs
 * (`/jobs/[jobId]`). Reimplementar essas três no financeiro seria manter
 * duas versões da mesma planilha — que foi justamente o que a decisão
 * anterior evitava. Com o carregamento aqui, as duas telas mostram os
 * mesmos números pela mesma conta, e cada uma monta só o cabeçalho e as
 * abas que são dela.
 *
 * O que NÃO mora aqui: o que depende de `searchParams` (aba inicial, link
 * de volta) e o layout. São de cada página.
 */
export type DetalheDoJob = NonNullable<
  Awaited<ReturnType<typeof carregarDetalheDoJob>>
>;

/** Devolve null quando o job não existe no tenant — o 404 é da página. */
export async function carregarDetalheDoJob(
  session: SessionContext,
  jobId: string,
) {
  const supabase = createClient();
  const [jobRes, responsaveis, contatosCobranca] =
    await Promise.all([
    // O Serviço vem do JOB (`jobs.servico_id`, gravado na abertura —
    // decisão 055, 07/09/2026), com o do ORÇAMENTO (`orcamentos.servico_id`)
    // como fallback para job ainda na fila. Não vem mais da categoria do
    // projeto: desde 02/09/2026 (migration `20260902110001`) o Serviço
    // desceu do projeto para o orçamento e `projetos.categoria_id` ficou
    // legada. A Categoria segue a mesma regra: `jobs.categoria_id` também
    // só é gravado na abertura, e a do orçamento (o `nome` no embed de
    // `orcamento`) cobre o job ainda na fila. As dicas `!categoria_id` /
    // `!servico_id` são obrigatórias:
    // `jobs` e `orcamentos` têm duas FKs cada para `categorias_dominio`,
    // e sem elas o embed fica ambíguo.
    supabase
      .from("jobs")
      .select(
        "id, tenant_id, empresa_id, codigo, nome, produto, cidade, de_pagamentos, data_inicio_prevista, data_fim_prevista, data_evento, data_prevista_faturamento, recebimento_previsto_por_mes, observacoes, responsavel_id, produtor_id, produtor_envia_pp, produtor_envia_pp_por, produtor_envia_pp_em, valor_total, faturamento_previsto, faturamento_save_previsto, valor_job_abertura, faturamento_previsto_abertura, abertura_em_revisao, abertura_revisao_desde, abertura_revisao_errata_id, midia_system, midia_system_liberado_em, midia_system_liberado_por, status, encerrado_em, encerrado_por, finalizado_em, faturamento_enviado_em, motivo_rejeicao, devolvido_em, enviado_abertura_por, enviado_abertura_em, codigo_reservado, projeto_id, orcamento_id, versao_orcamento_aprovada_id, regional_id, categoria_id, servico_id, competencia_trimestre, competencia_ano, custo_previsto_total, nome_financeiro, data_abertura_financeiro, aberto_por, created_at, updated_at, responsavel:profiles!responsavel_id(id, nome), produtor:profiles!produtor_id(id, nome), encerrado_por_perfil:profiles!encerrado_por(nome), enviado_abertura_perfil:profiles!enviado_abertura_por(nome), regional:regionais(id, nome), categoria:categorias_dominio!categoria_id(id, nome), servico:categorias_dominio!servico_id(id, nome), orcamento:orcamentos(id, codigo, nome, projeto_id, planilha_midia, servico:categorias_dominio!servico_id(id, nome, investimento_interno), categoria:categorias_dominio!categoria_id(nome, modelo_planilha)), versao:versoes_orcamento!versao_orcamento_aprovada_id(id, numero_versao, nome, moeda, percentual_honorarios, percentual_imposto, percentual_int_taxes, int_transaction_costs, moeda_estrangeira, cambio_compra, cambio_cotacao, cambio_venda, cambio_data, percentual_veiculo, base_honorarios, comissao_digital_base), cliente_id, cliente:clientes!jobs_cliente_id_fkey(id, nome_fantasia, cnpj, outros_cnpjs:cliente_cnpjs(cnpj, nome, ativo)), projeto:projetos(id, codigo, nome, data_inicio_prevista, data_fim_prevista), " +
          // Os parâmetros do job, quando o financeiro os alterou (decisão 224).
          SELECT_PARAMETROS_DO_JOB,
      )
      .eq("id", jobId)
      .eq("tenant_id", session.activeTenant.id)
      .maybeSingle(),
    // A lista de regionais servia ao "Editar" do job, que saiu na decisão
    // 174: depois da abertura o job não muda.
    listActiveMembers(session.activeTenant.id),
    // Contatos que a produção informou no envio para abertura. Uma query
    // só, coberta pelo índice `idx_jobs_contatos_job`.
    contatosDeCobrancaDoJob(jobId, session.activeTenant.id),
  ]);

  if (jobRes.error) console.error("[job.detail]", jobRes.error.message);
  const raw = jobRes.data as any;
  if (!raw) return null;
  // Daqui em diante a "versão" do job já traz os parâmetros do job
  // (decisão 224). A versão aprovada continua no banco como o cliente a
  // aprovou; quem quer o de → para lê o histórico das alterações.
  raw.versao = comParametrosDoJob(raw.versao, raw.parametros);

  // Queries de Realizado (paralelas, dependem de raw ja carregado)
  const versaoAprovadaId = raw.versao_orcamento_aprovada_id as string;
  // Mídia Off (decisão 167): a planilha do job é a de mídia, e ela precisa
  // do meio de cada agrupamento (na versão) e do nome de cada veículo.
  // Decisão 287: o modelo efetivo do orçamento (a planilha escolhida no
  // serviço Mídia e, sem ela, a da categoria).
  const ehMidiaOff = modeloDoOrcamentoEmbutido(raw.orcamento as any) === "midia_off";

  const [
    gruposRes,
    itensRes,
    realizadosRes,
    ppsRes,
    empresasRes,
    categoriasRes,
    erratasRes,
    mensagensRes,
    leituraRes,
    bvsRes,
    mensagensPPsRes,
    leituraPPsRes,
    envioFaturamentoRes,
    portaisRes,
    jobsIrmaosRes,
    abertoPorRes,
    competenciasRes,
    mesesRes,
    recusasDeSave,
    trocasDeResponsavel,
    consumosComPedidoRes,
    alteracoesFinanceiroRes,
    aEmitirRes,
    tomadoresRes,
    cnpjDaRegionalRes,
    errataProntaRes,
    meiosDaVersaoRes,
    veiculosRes,
    documentosDaMidia,
    iniciaisDaMidiaRes,
    alteracoesDaMidiaRes,
    apresentacoesDoProjeto,
    custosDoSocioRes,
    socioDaEmpresaRes,
    liberacoesRes,
    jaFaturadoRes,
    enviamPelaEquipeRes,
  ] = await Promise.all([
    // Os agrupamentos do JOB (decisão 162): a cópia dos da versão, com o
    // que as erratas renomearam, criaram e tiraram. O removido não aparece.
    supabase
      .from("jobs_grupos")
      .select("*")
      .eq("job_id", jobId)
      .eq("tenant_id", session.activeTenant.id)
      .is("removido_em", null)
      .order("ordem", { ascending: true })
      .returns<JobGrupo[]>(),
    // Orçado vem da CÓPIA do job, não da versão: a errata altera a cópia e
    // a versão aprovada continua sendo o que o cliente aprovou.
    supabase
      .from("jobs_itens_orcado")
      .select("*")
      .eq("job_id", jobId)
      .eq("tenant_id", session.activeTenant.id)
      .order("ordem", { ascending: true }),
    supabase
      .from("jobs_itens_realizado")
      .select("*")
      .eq("job_id", raw.id)
      .eq("tenant_id", session.activeTenant.id)
      .returns<JobItemRealizado[]>(),
    // Sem filtro de status: a trilha da Planilha Interna usa só as ativas,
    // mas a aba de Pedidos de Produção lista as canceladas também. Uma
    // query só em vez de duas.
    // O embed de parcelas é leve de propósito: uma PP tem 1 a 3 parcelas
    // na prática, e a aba de PPs precisa de TODAS elas (uma linha por
    // vencimento). Query separada aqui só somaria round-trip.
    // `data_pagamento` entrou em 08/09/2026 para a ficha da PP em leitura
    // mostrar quando o financeiro programou cada parcela — é o que a
    // produção pergunta depois do envio.
    supabase
      .from("pedidos_compra")
      .select(
        "*, emitido:profiles!emitida_por(nome), enviado:profiles!enviada_financeiro_por(nome), pronto:profiles!pronta_para_envio_por(nome), responsavel:profiles!responsavel_verba_id(nome), " +
          // O tipo, o número e a NF de cada anexo (decisões 152 e 153): o
          // envio ao financeiro abre com eles.
          "anexos:pedidos_compra_anexos(id, arquivo_path, arquivo_nome_original, arquivo_tamanho_bytes, arquivo_mimetype, created_at, documento_tipo, documento_numero, nota_fiscal_id, nf_data_emissao, nf_valor, nf_tomador_estabelecimento_id, nf_valor_na_pp), " +
          "parcelas:pedidos_compra_parcelas(id, tenant_id, pedido_compra_id, numero, data_vencimento, data_pagamento, valor, pdf_path, pago_em, pago_por, created_at, updated_at, created_by), " +
          // Prestação de contas da verba e estorno do saldo (decisão 081).
          SELECT_PRESTACAO_DA_VERBA +
          // Histórico de eventos (decisão 136): a linha do tempo do "Ver PP".
          ", " +
          SELECT_EVENTOS_DA_PP +
          // Decisão 259: a liberação da PP de pagamento atrasado.
          ", pagamento_atrasado:jobs_pagamentos_atrasados(" +
          SELECT_LIBERACAO_PAGAMENTOS_ATRASADOS +
          ")",
      )
      .eq("job_id", raw.id)
      .eq("tenant_id", session.activeTenant.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("empresas")
      // `cnpj` entrou em 07/10/2026 (decisão 152): a NF da PP sugere o CNPJ
      // tomador da empresa emissora.
      .select("id, razao_social, nome_fantasia, ativo, principal, cnpj")
      .eq("tenant_id", session.activeTenant.id)
      .eq("ativo", true)
      .order("principal", { ascending: false })
      .order("razao_social"),
    supabase
      .from("categorias")
      .select("id, nome")
      .eq("tenant_id", session.activeTenant.id)
      .returns<Pick<Categoria, "id" | "nome">[]>(),
    supabase
      .from("jobs_erratas")
      .select(
        // `preparador`: quem preparou a errata que o GP enviou (decisão 159).
        // As duas FKs para `profiles` pedem a dica da coluna.
        "*, autor:profiles!created_by(nome), preparador:profiles!preparada_por(nome), itens:jobs_erratas_itens(*)",
      )
      .eq("job_id", jobId)
      .eq("tenant_id", session.activeTenant.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("jobs_mensagens")
      .select("*, autor:profiles!autor_id(nome)")
      .eq("job_id", jobId)
      .eq("tenant_id", session.activeTenant.id)
      .eq("escopo", "geral")
      .order("created_at", { ascending: true }),
    supabase
      .from("jobs_chat_leituras")
      .select("lida_ate")
      .eq("job_id", jobId)
      .eq("profile_id", session.profile.id)
      .eq("escopo", "geral")
      .maybeSingle(),
    // BVs ATIVOS deste job. O filtro passou a ser pela CÓPIA do job em
    // 27/08/2026, não mais pela versão: a linha criada por errata não tem
    // item de versão, e pelo caminho antigo (`!inner` em
    // `versoes_orcamento_itens`) ela sumiria da lista em silêncio.
    //
    // Continua sendo o mesmo registro que a tela de Orçamentos abre — quem
    // veio da versão tem as duas chaves preenchidas. O `!inner` é filtro,
    // não embed.
    //
    // `percentual_imposto` entrou em 16/09/2026: sem ela o diálogo do BV
    // abria a alíquota salva vazia, o "Confirmar" pedia de novo, e salvar
    // o BV sem redigitar gravava a alíquota como nula.
    supabase
      .from("itens_bv")
      .select(
        "id, tenant_id, item_versao_id, job_item_orcado_id, fornecedor_id, valor, prazo_repasse, " +
          "percentual_imposto, situacao, created_by, created_at, updated_at, " +
          "copia:jobs_itens_orcado!inner(job_id)",
      )
      .eq("copia.job_id", jobId)
      .eq("tenant_id", session.activeTenant.id)
      .neq("situacao", "cancelado"),
    // Mensagens do chat de PPs (escopo='pps'), separadas do chat geral.
    supabase
      .from("jobs_mensagens")
      .select("*, autor:profiles!autor_id(nome)")
      .eq("job_id", jobId)
      .eq("tenant_id", session.activeTenant.id)
      .eq("escopo", "pps")
      .order("created_at", { ascending: true }),
    // Leitura do usuário no chat de PPs.
    supabase
      .from("jobs_chat_leituras")
      .select("lida_ate")
      .eq("job_id", jobId)
      .eq("profile_id", session.profile.id)
      .eq("escopo", "pps")
      .maybeSingle(),
    // Envios para faturamento: um por job — ou um por MÊS nos jobs do
    // modelo mensal (Fee e Always On, decisão 078). O envio único (sem
    // mês) decide entre mostrar "Enviar para faturamento" e liberar o
    // encerramento; os mensais alimentam a barra de faturamento por mês.
    supabase
      .from("jobs_envio_faturamento")
      .select(
        // Notas e anexos pela FK do envio (decisão 123): a parcela é uma
        // tabela de junção entre envio e nota, e sem o hint o PostgREST
        // acharia dois caminhos e recusaria a consulta.
        "id, mes, valor_faturado, valor_save, data_faturamento, numero_po, descricao_nf, portal_url, enviado_em, enviado_por, parcelas:jobs_envio_faturamento_parcelas(id, ordem, valor, data_vencimento, nota_id), notas:jobs_envio_faturamento_notas!jobs_envio_faturamento_notas_envio_id_fkey(id, ordem, cnpj, tomador_exterior, cnae_sugerido, descritivo), anexos:jobs_envio_faturamento_anexos!jobs_envio_faturamento_anexos_envio_id_fkey(id, nome_arquivo, path, mime_type, tamanho_bytes)",
      )
      .eq("job_id", jobId)
      .eq("tenant_id", session.activeTenant.id)
      .is("rejeitado_em", null)
      .order("mes", { ascending: true, nullsFirst: true }),
    // Portais do cliente, para o formulário de envio.
    supabase
      .from("cliente_portais")
      .select("id, nome, url, cliente:clientes!inner(id)")
      .eq("tenant_id", session.activeTenant.id)
      .eq("ativo", true)
      .order("nome"),
    // Irmãos do job na ficha: o projeto é o guarda-chuva, e quem abre um
    // job quer ver de relance o que mais corre debaixo dele. Coberta pelo
    // índice `idx_jobs_projeto`; quatro colunas, sem embed. Job cancelado,
    // antes ou depois da abertura, não é mais job (decisões 113 e 163) e
    // fica de fora.
    supabase
      .from("jobs")
      .select("id, codigo, nome, status, faturamento_enviado_em")
      .eq("projeto_id", raw.projeto_id)
      .eq("tenant_id", session.activeTenant.id)
      .neq("status", "cancelado")
      // Ordem de criação, e não a do código: desde a decisão 114 o código
      // começa pela sigla do cliente, e o texto não diz mais a ordem.
      .order("created_at", { ascending: true }),
    // `aberto_por` NÃO entra como embed: a FK aponta para `auth.users`, e
    // o nome mora em `profiles`. Query própria, e só quando há alguém.
    raw.aberto_por
      ? supabase
          .from("profiles")
          .select("nome")
          .eq("id", raw.aberto_por)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    // O rateio de competência do job (`jobs_competencias`, decisão 055),
    // para a ficha listar cada trimestre com o seu percentual.
    supabase
      .from("jobs_competencias")
      .select("trimestre, ano, percentual")
      .eq("job_id", raw.id)
      .eq("tenant_id", session.activeTenant.id)
      .order("ano", { ascending: true })
      .order("trimestre", { ascending: true }),
    // Meses da versão aprovada (decisão 078). Só o modelo mensal tem; nos
    // outros a lista vem vazia, e a planilha é a de sempre.
    mesesDaVersaoQuery(supabase, session.activeTenant.id, versaoAprovadaId),
    // As recusas de save viram card na Comunicação (decisão 099).
    lerRecusasDeSaveDoJob(supabase, session.activeTenant.id, raw.id),
    // As trocas do GP e do produtor viram card na Comunicação (decisão 176).
    lerTrocasDeResponsavelDoJob(supabase, session.activeTenant.id, raw.id),
    // Situação dos pedidos de CONSUMO das linhas do job: "pago só por save"
    // só vale com o consumo aprovado (decisão 099).
    supabase
      .from("saves_aprovacoes")
      .select("job_item_orcado_id, situacao")
      .eq("job_id", raw.id)
      .eq("tenant_id", session.activeTenant.id)
      .eq("tipo", "consome")
      .in("situacao", ["aprovado", "aguardando"]),
    // As edições do orçado feitas pelo financeiro (decisão 115): o card
    // "Alterações do Financeiro" da aba Informações e o aviso na
    // Comunicação, nas duas telas do job.
    supabase
      .from("jobs_alteracoes_financeiro")
      .select(
        "*, autor:profiles!created_by(nome), itens:jobs_alteracoes_financeiro_itens(*)",
      )
      .eq("job_id", jobId)
      .eq("tenant_id", session.activeTenant.id)
      .order("created_at", { ascending: false }),
    // As PPs a emitir do job (decisão 153): as abertas vão para o painel de
    // cada item; as já geradas que refazem uma rejeitada dizem a PP nova
    // "Substitui a PP-…". Duas chaves para `pedidos_compra` e quatro para
    // `profiles`: os embeds vão com o nome da coluna.
    supabase
      .from("pedidos_compra_a_emitir")
      .select(
        "id, job_id, item_realizado_id, empresa_id, verba_producao, fornecedor_id, responsavel_verba_id, " +
          "tipo_verba, verba_titular_tipo, verba_titular_nome, cartao_corporativo, cartao_plataforma, " +
          "servico, valor, dados, ultima_pp_do_item, pp_id, created_at, updated_at, " +
          "criada:profiles!criada_por(nome), refaz:pedidos_compra!refaz_pp_id(id, codigo, motivo_rejeicao), " +
          "anexos:pedidos_compra_a_emitir_anexos(id, arquivo_path, arquivo_nome_original, arquivo_tamanho_bytes, arquivo_mimetype, " +
          "documento_tipo, documento_numero, nf_data_emissao, nf_valor, nf_tomador_estabelecimento_id, nf_valor_na_pp, created_at)",
      )
      .eq("job_id", jobId)
      .eq("tenant_id", session.activeTenant.id)
      .is("excluida_em", null)
      .order("created_at", { ascending: true }),
    // Os CNPJs tomadores da NF da PP (decisão 152): os ativos com CNPJ do
    // cadastro de impostos — a mesma lista do financeiro.
    supabase
      .from("fiscal_estabelecimentos")
      .select("id, nome, cnpj, ativo, papel, ordem")
      .eq("tenant_id", session.activeTenant.id)
      .eq("ativo", true)
      .order("ordem")
      .order("nome"),
    // O CNPJ que a PP já traz escolhido para a regional do job (decisão 156).
    raw.regional_id
      ? supabase
          .from("fiscal_cnpj_da_pp_por_regional")
          .select("estabelecimento_id")
          .eq("tenant_id", session.activeTenant.id)
          .eq("regional_id", raw.regional_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    // A errata pronta para envio (decisão 159): no máximo uma por job — o
    // índice único parcial garante. A RLS só a mostra a quem faz errata
    // (administrador, GP e produtor); o financeiro recebe nada.
    supabase
      .from("jobs_erratas_prontas")
      .select(
        "id, conteudo, descricao, resumo, valor_job_antes, valor_job_depois, " +
          "faturamento_previsto_antes, faturamento_previsto_depois, preparada_em, " +
          "preparador:profiles!preparada_por(nome), " +
          // Decisão 338: a pronta que voltou da devolução desfeita.
          "devolucao:jobs_erratas_devolucoes!jobs_erratas_devolucoes_pronta_id_fkey(motivo, por:profiles!devolvida_por(nome))",
      )
      .eq("job_id", jobId)
      .eq("tenant_id", session.activeTenant.id)
      .eq("situacao", "pronta")
      .maybeSingle(),
    // Mídia Off (decisão 167): o meio, a forma de compra e o formato de cada
    // agrupamento da versão — os do job (decisão 162) apontam para eles.
    ehMidiaOff
      ? supabase
          .from("versoes_orcamento_grupos")
          .select("id, meio, forma_compra, formato")
          .eq("versao_orcamento_id", versaoAprovadaId)
          .eq("tenant_id", session.activeTenant.id)
          .returns<{ id: string; meio: string | null; forma_compra: string | null; formato: string | null }[]>()
      : Promise.resolve({ data: [], error: null }),
    // E o nome dos veículos das linhas: o veículo é um fornecedor marcado
    // (`veiculos_midia`). Inner, por embed: um job tem poucos veículos.
    ehMidiaOff
      ? supabase
          .from("jobs_itens_orcado")
          .select("fornecedor_id, veiculo:fornecedores!fornecedor_id(id, nome)")
          .eq("job_id", jobId)
          .eq("tenant_id", session.activeTenant.id)
          .not("fornecedor_id", "is", null)
          .returns<{ fornecedor_id: string; veiculo: { id: string; nome: string } | null }[]>()
      : Promise.resolve({ data: [], error: null }),
    // AP, PI e NF do veículo no mês (decisão 274).
    ehMidiaOff ? lerDocumentosDaMidia(supabase, session.activeTenant.id, jobId) : Promise.resolve([]),
    // O planejado inicial da mídia (decisão 275): as linhas da versão
    // aprovada — a cópia do job é a campanha como está.
    ehMidiaOff
      ? supabase
          .from("versoes_orcamento_itens")
          .select("id, tipo_custo, valor_unitario_orcado, quantidade_orcada, dias_meses_orcado, total_orcado, insercoes_por_dia, data_inicio, data_fim, conta_midia, percentual_retido")
          .eq("versao_orcamento_id", raw.versao_orcamento_aprovada_id)
          .eq("tenant_id", session.activeTenant.id)
      : Promise.resolve({ data: [], error: null }),
    // E o registro: cada encerramento e cada extensão.
    ehMidiaOff
      ? supabase
          .from("jobs_midia_alteracoes")
          .select(
            "id, tipo, data, motivo, created_at, autor:profiles!created_by(nome), linhas:jobs_midia_alteracoes_linhas(job_item_orcado_id, depois, negociado_antes, negociado_depois)",
          )
          .eq("job_id", jobId)
          .eq("tenant_id", session.activeTenant.id)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    // As apresentações do projeto, no card PROJETO da ficha (decisão 213).
    listarApresentacoesDoProjeto(supabase, session.activeTenant.id, raw.projeto_id),
    // Decisão 236: os custos pagos pelo sócio (a Robotech, nos jobs da
    // Ventura), que entram no realizado ao lado das PPs.
    supabase
      .from("jobs_custos_do_socio")
      .select(
        "id, job_id, item_realizado_id, socio, descricao, fornecedor_nome, valor_unitario, quantidade, dias_meses, valor, data_gasto, comprovante_path, comprovante_nome, observacao, created_at, registrado:profiles!created_by(nome)",
      )
      .eq("job_id", raw.id)
      .eq("tenant_id", session.activeTenant.id)
      .order("created_at", { ascending: true }),
    raw.empresa_id
      ? supabase
          .from("empresas_socio_de_custos")
          .select("socio")
          .eq("empresa_id", raw.empresa_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    // Decisão 259: as liberações de pagamentos atrasados do job (todas: as
    // encerradas ainda nomeiam a competência das PPs e linhas marcadas).
    supabase
      .from("jobs_pagamentos_atrasados")
      .select(SELECT_LIBERACAO_PAGAMENTOS_ATRASADOS)
      .eq("job_id", raw.id)
      .eq("tenant_id", session.activeTenant.id)
      .order("liberado_em", { ascending: true }),
    // O AR do job fechado só recebe pagamento atrasado sem faturamento.
    jobFechado(raw.status)
      ? supabase.rpc("job_ja_faturado", { p_job_id: raw.id })
      : Promise.resolve({ data: false, error: null }),
    // Os produtores da equipe com a chave — enviam como o GP: no job de
    // pagamentos, os da equipe dele com "Envia PP" (decisão 282); no job
    // comum, os da equipe do projeto com a chave do Equipe (decisão 319).
    raw.de_pagamentos === true
      ? supabase
          .from("jobs_equipe_de_pagamentos")
          .select("profile_id")
          .eq("job_id", raw.id)
          .eq("tenant_id", session.activeTenant.id)
          .eq("envia_pp", true)
      : supabase
          .from("jobs_produtores_que_enviam_pp")
          .select("profile_id")
          .eq("job_id", raw.id)
          .eq("tenant_id", session.activeTenant.id),
  ]);

  if (enviamPelaEquipeRes.error) console.error("[job.enviam_pela_equipe]", enviamPelaEquipeRes.error.message);
  const enviamPelaEquipe = ((enviamPelaEquipeRes.data ?? []) as Array<{ profile_id: string }>).map(
    (l) => l.profile_id,
  );
  if (custosDoSocioRes.error) console.error("[job.custos_do_socio]", custosDoSocioRes.error.message);
  if (liberacoesRes.error) console.error("[job.pagamentos_atrasados]", liberacoesRes.error.message);
  if (jaFaturadoRes.error) console.error("[job.job_ja_faturado]", jaFaturadoRes.error.message);
  const liberacoesDoJob: LiberacaoPagamentosAtrasados[] = ((liberacoesRes.data ?? []) as any[]).map(liberacaoDaLinha);
  // A não encerrada (aberta ou com a conclusão pedida pela produção).
  const liberacaoAtual = liberacoesDoJob.find((l) => !l.encerradoEm) ?? null;
  const liberacaoAberta = liberacaoAtual && !liberacaoAtual.conclusaoPedidaEm ? liberacaoAtual : null;
  const pagamentosAtrasados: PagamentosAtrasadosDoJob = {
    atual: liberacaoAtual,
    todas: liberacoesDoJob,
    jaFaturado: jaFaturadoRes.data === true,
  };
  const custosDoSocio: CustoDoSocio[] = (custosDoSocioRes.data ?? []).map((c: any) => ({
    id: c.id,
    job_id: c.job_id,
    item_realizado_id: c.item_realizado_id,
    socio: c.socio,
    descricao: c.descricao,
    fornecedor_nome: c.fornecedor_nome ?? null,
    valor_unitario: Number(c.valor_unitario),
    quantidade: Number(c.quantidade),
    dias_meses: Number(c.dias_meses),
    valor: Number(c.valor),
    data_gasto: c.data_gasto,
    comprovante_path: c.comprovante_path ?? null,
    comprovante_nome: c.comprovante_nome ?? null,
    observacao: c.observacao ?? null,
    registrado_por: c.registrado?.nome ?? null,
    created_at: c.created_at,
  }));
  const socioDoJob = ((socioDaEmpresaRes.data as { socio: string } | null)?.socio ?? null) as string | null;

  if (mesesRes.error) console.error("[job.meses]", mesesRes.error.message);
  const meses = mesesRes.data ?? [];

  // A planilha do job agrupa pelos agrupamentos do JOB (decisão 162), no
  // formato que a tela já conhecia. `versao_orcamento_id` é o da versão
  // aprovada; o mês vem do agrupamento do job (o mesmo da âncora).
  // Na Mídia Off (decisão 167) o meio, a forma de compra e o formato vêm
  // da âncora na versão; nos outros modelos a leitura volta vazia e eles
  // ficam nulos, como sempre.
  if (meiosDaVersaoRes.error) console.error("[job.meios]", meiosDaVersaoRes.error.message);
  const meioDaVersao = new Map((meiosDaVersaoRes.data ?? []).map((g) => [g.id, g]));
  const grupos: VersaoOrcamentoGrupo[] = (gruposRes.data ?? []).map((g) => {
    const ancora = meioDaVersao.get(g.grupo_versao_id);
    return {
      id: g.id,
      tenant_id: g.tenant_id,
      versao_orcamento_id: versaoAprovadaId,
      nome: g.nome,
      ordem: g.ordem,
      mes_id: g.mes_id ?? null,
      meio: ancora?.meio ?? null,
      forma_compra:
        ancora?.forma_compra === "grade" || ancora?.forma_compra === "periodo"
          ? ancora.forma_compra
          : null,
      formato: ancora?.formato ?? null,
      created_at: g.created_at,
      updated_at: g.updated_at,
    };
  });
  if (gruposRes.error) console.error("[job.grupos]", gruposRes.error.message);
  if (itensRes.error) console.error("[job.orcado]", itensRes.error.message);
  if (bvsRes.error) console.error("[job.bvs]", bvsRes.error.message);
  if (envioFaturamentoRes.error) {
    console.error("[job.envio-faturamento]", envioFaturamentoRes.error.message);
  }

  const envios: EnvioDoJobComParcelas[] = (
    (envioFaturamentoRes.data ?? []) as any[]
  ).map((e) => ({
    ...e,
    valor_faturado: Number(e.valor_faturado ?? 0),
    valor_save: e.valor_save === null ? null : Number(e.valor_save),
    parcelas: ((e.parcelas ?? []) as any[])
      .map((par) => ({ ...par, valor: Number(par.valor ?? 0) }))
      .sort((a, b) => a.ordem - b.ordem),
    notas: ((e.notas ?? []) as any[]).sort((a, b) => a.ordem - b.ordem),
    anexos: ((e.anexos ?? []) as any[]).map((a) => ({
      ...a,
      tamanho_bytes: Number(a.tamanho_bytes ?? 0),
    })),
  }));
  // O envio único dos jobs que não são mensais — o de sempre.
  const envioFaturamento = envios.find((e) => e.mes === null) ?? null;
  const enviosMensais = envios.filter((e) => e.mes !== null);
  // Só os portais do cliente DESTE job — a consulta traz os do tenant e o
  // filtro por cliente é feito aqui, com o id que já veio no `raw`.
  const portaisDoCliente = ((portaisRes.data ?? []) as any[])
    .filter((p) => p.cliente?.id === raw.cliente_id)
    .map((p) => ({ id: p.id, nome: p.nome, url: p.url }));

  // Indexado pela CÓPIA do job: a calha consulta uma chave por linha, e
  // desde 27/08/2026 essa chave é a única que existe em toda linha.
  // Objeto, e não Map, porque só objeto atravessa a fronteira server →
  // client.
  const bvsPorItem: Record<string, ItemBv[]> = {};
  for (const raw of (bvsRes.data ?? []) as any[]) {
    const { copia: _joinFiltro, ...bv } = raw;
    if (!bv.job_item_orcado_id) continue;
    (bvsPorItem[bv.job_item_orcado_id] ??= []).push({
      ...bv,
      valor: Number(bv.valor ?? 0),
    });
  }
  // `id` é o id da CÓPIA do job — a chave que o realizado, o BV, a PP e o
  // save usam. `orcado_id` carrega o mesmo valor e fica por compatibilidade;
  // `item_versao_id` é `null` na linha que nasceu de uma errata.
  const itens: ItemPlanilhaJob[] = (itensRes.data ?? []).map((it: any) => {
    return {
    id: it.id,
    orcado_id: it.id,
    item_versao_id: it.item_versao_id ?? null,
    linha_vermelha: it.linha_vermelha === true,
    // Decisão 259: a linha vermelha criada na liberação de pagamentos
    // atrasados (o relógio no nome, antes mesmo de ter PP).
    pagamento_atrasado_id: it.pagamento_atrasado_id ?? null,
    // O agrupamento do JOB (decisão 162) — o que a tela mostra. O da
    // versão (`grupo_id` no banco) é só a âncora do mês.
    grupo_id: it.job_grupo_id ?? it.grupo_id,
    ordem: Number(it.ordem ?? 0),
    item: it.item,
    tipo_custo: it.tipo_custo,
    categoria_id: it.categoria_id ?? null,
    valor_unitario_orcado: Number(it.valor_unitario_orcado ?? 0),
    quantidade_orcada: Number(it.quantidade_orcada ?? 1),
    dias_meses_orcado: Number(it.dias_meses_orcado ?? 1),
    total_orcado: Number(it.total_orcado ?? 0),
    valor_unitario_planejado: Number(it.valor_unitario_planejado ?? 0),
    quantidade_planejada: Number(it.quantidade_planejada ?? 0),
    dias_meses_planejado: Number(it.dias_meses_planejado ?? 0),
    total_planejado: Number(it.total_planejado ?? 0),
    // Desde 15/10/2026 (volta atrás da decisão 151) o resultado planejado é
    // o de hoje: a linha que vira save sai do planejado como sai do orçado.
    save_depois_da_abertura: false,
    // Decisão 287: a conta e o % retido da linha digital.
    conta_midia: it.conta_midia ?? null,
    percentual_retido: it.percentual_retido === null || it.percentual_retido === undefined ? null : Number(it.percentual_retido),
    // `null` preservado de propósito: significa "ainda não congelado", e
    // é o que manda a conta calcular a dedução a partir do BV vigente.
    em_save: it.em_save === true,
    save_consumido: Number(it.save_consumido ?? 0),
    // Linha cancelada por errata (decisão 151): fica na planilha com o
    // orçado e, desde 15/10/2026, o planejado zerados.
    cancelada_em: it.cancelada_em ?? null,
    // `null`: a rentabilidade planejada usa o orçado de hoje (volta atrás
    // da decisão 151, entrega 2, em 15/10/2026).
    orcado_abertura: null,
    bv_liquido_planejado:
      it.bv_liquido_planejado === null || it.bv_liquido_planejado === undefined
        ? null
        : Number(it.bv_liquido_planejado),
    };
  });
  const realizados = (realizadosRes.data ?? []).map((r: any) => ({
    ...r,
    valor_unitario_realizado: Number(r.valor_unitario_realizado ?? 0),
    quantidade_realizada: Number(r.quantidade_realizada ?? 0),
    dias_meses_realizado: Number(r.dias_meses_realizado ?? 0),
    total_realizado: Number(r.total_realizado ?? 0),
  })) as JobItemRealizado[];

  // Chaveado pela cópia do job desde 27/08/2026. A âncora da linha criada
  // por errata não tem `item_id` — a chave antiga seria `null` nela.
  const realizadosMap = new Map<string, JobItemRealizado>();
  for (const r of realizados) {
    if (r.job_item_orcado_id) realizadosMap.set(r.job_item_orcado_id, r);
  }

  if (ppsRes.error) console.error("[job.pps]", ppsRes.error.message);

  // A ORIGEM da PP no job: o realizado aponta pra linha da planilha, que
  // aponta pro grupo. A aba de PPs mostra os dois juntos numa coluna
  // desde 09/09/2026 — o item em negrito, o grupo na etiqueta abaixo.
  const grupoNomePorId = new Map(grupos.map((g) => [g.id, g.nome]));
  const itemPorId = new Map(itens.map((i) => [i.id, i]));
  // Mídia Off: a linha não tem item; a origem é "praça · veículo".
  const nomeDoVeiculo = new Map<string, string>(
    ((veiculosRes.data ?? []) as any[])
      .filter((v) => v.veiculo?.nome)
      .map((v) => [v.fornecedor_id as string, v.veiculo.nome as string]),
  );
  const linhaCruaPorId = new Map<string, { praca: string | null; fornecedor_id: string | null }>(
    ((itensRes.data ?? []) as any[]).map((it) => [it.id as string, it]),
  );
  const grupoPorItemRealizadoId = new Map<string, string>();
  const itemPorItemRealizadoId = new Map<string, string>();
  // Decisão 343: as âncoras das linhas com repasse no job de Mídia Off —
  // a PP delas só libera o encerramento paga (273).
  const realizadosDeRepasse = new Set<string>();
  const realizadosComLinha = new Set<string>();
  for (const r of realizados) {
    const item = r.job_item_orcado_id
      ? itemPorId.get(r.job_item_orcado_id)
      : undefined;
    if (!item) continue;
    realizadosComLinha.add(r.id);
    if (ehMidiaOff && linhaComRepasse(item.tipo_custo, item.conta_midia)) {
      realizadosDeRepasse.add(r.id);
    }
    const nome = grupoNomePorId.get(item.grupo_id);
    if (nome) grupoPorItemRealizadoId.set(r.id, nome);
    // `ItemPlanilhaJob` não traz praça nem veículo: a linha crua traz.
    const crua = linhaCruaPorId.get(item.id);
    const origem = nomeDaLinhaDoJob(
      {
        item: item.item,
        praca: crua?.praca ?? null,
        veiculo: crua?.fornecedor_id ? nomeDoVeiculo.get(crua.fornecedor_id) : null,
      },
      "",
    );
    if (origem) itemPorItemRealizadoId.set(r.id, origem);
  }

  // O asterisco da decisão 067: quais fornecedores mudaram de conta
  // depois que uma PP deles tirou a foto.
  //
  // Uma consulta só, e SÓ dos fornecedores que aparecem nas PPs com foto
  // — quase sempre um punhado. Os dados bancários morrem aqui: o que sai
  // desta função é um booleano por PP, não a conta de ninguém.
  const idsComFoto = Array.from(
    new Set(
      ((ppsRes.data ?? []) as any[])
        .filter((pp) => pp.dados_pagamento_congelados_em && pp.fornecedor_id)
        .map((pp) => pp.fornecedor_id as string),
    ),
  );
  // Decisão 255: a tela não carrega mais o cadastro inteiro de fornecedores
  // (o PostgREST corta em 1.000, e o cadastro passou de 3 mil com a carga
  // da planilha de 12/11/2026). Vêm só os que aparecem no job — nas PPs,
  // nas PPs a emitir e nos BVs —, que dão nome às linhas e abrem o combo; o
  // combo da PP e o do BV buscam o resto no servidor enquanto se digita.
  // Na Mídia Off, também os veículos das linhas: a PP do repasse nasce com
  // o veículo escolhido (decisão 167, entrega 3), e o combo precisa dele.
  const idsDoJob = Array.from(
    new Set(
      [
        ...((ppsRes.data ?? []) as any[]),
        ...((aEmitirRes.data ?? []) as any[]),
        ...((bvsRes.data ?? []) as any[]),
        ...((veiculosRes.data ?? []) as any[]),
      ]
        .map((r) => r.fornecedor_id as string | null)
        .filter((id): id is string => Boolean(id)),
    ),
  );
  /** `.in()` em lotes: a lista de ids vai na URL. */
  const emLotes = (ids: string[]) => {
    const lotes: string[][] = [];
    for (let i = 0; i < ids.length; i += 100) lotes.push(ids.slice(i, i + 100));
    return lotes;
  };
  const [cadastrosComFoto, cadastrosDoJob] = await Promise.all([
    Promise.all(
      emLotes(idsComFoto).map((lote) =>
        supabase
          .from("fornecedores")
          .select(`id, ${COLUNAS_DE_PAGAMENTO}`)
          .eq("tenant_id", session.activeTenant.id)
          .in("id", lote),
      ),
    ),
    Promise.all(
      emLotes(idsDoJob).map((lote) =>
        supabase
          .from("fornecedores")
          // `cpf_cnpj` entrou em 09/09/2026: o campo de fornecedor da PP
          // virou um combo com busca, e o documento é o que separa
          // homônimos — a busca olha nome E documento, e a opção mostra os
          // dois.
          .select("id, nome, razao_social, status, cpf_cnpj")
          .eq("tenant_id", session.activeTenant.id)
          .eq("status", "ativo")
          .in("id", lote),
      ),
    ),
  ]);
  const pagamentoAtualPorFornecedor = new Map<string, DadosDePagamento>();
  for (const res of cadastrosComFoto) {
    for (const f of (res.data ?? []) as any[]) {
      pagamentoAtualPorFornecedor.set(f.id as string, f as DadosDePagamento);
    }
  }
  for (const res of cadastrosDoJob) {
    if (res.error) console.error("[job.fornecedores]", res.error.message);
  }
  const fornecedoresDoJob = cadastrosDoJob
    .flatMap((res) => (res.data ?? []) as any[])
    .sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"));

  // A PP a emitir (decisão 153): as abertas, por item; e, das que já
  // viraram PP, a que cada PP nova substitui.
  if (aEmitirRes.error) console.error("[job.pp_a_emitir]", aEmitirRes.error.message);
  const numOuNull = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
  const aEmitirPorItemId = new Map<string, PPAEmitir[]>();
  const substituiPorPP = new Map<string, string>();
  for (const r of (aEmitirRes.data ?? []) as any[]) {
    if (r.pp_id) {
      if (r.refaz?.codigo) substituiPorPP.set(r.pp_id as string, r.refaz.codigo as string);
      continue;
    }
    const linha: PPAEmitir = {
      id: r.id,
      job_id: r.job_id,
      item_realizado_id: r.item_realizado_id,
      empresa_id: r.empresa_id,
      verba_producao: r.verba_producao === true,
      fornecedor_id: r.fornecedor_id ?? null,
      responsavel_verba_id: r.responsavel_verba_id ?? null,
      tipo_verba: r.verba_producao === true ? (r.tipo_verba ?? "producao") : null,
      verba_titular_tipo: r.verba_titular_tipo ?? null,
      verba_titular_nome: r.verba_titular_nome ?? null,
      cartao_corporativo: r.cartao_corporativo === true,
      cartao_plataforma: r.cartao_plataforma ?? null,
      servico: r.servico,
      valor: Number(r.valor ?? 0),
      dados: r.dados,
      ultima_pp_do_item: typeof r.ultima_pp_do_item === "boolean" ? r.ultima_pp_do_item : null,
      refaz: r.refaz
        ? { id: r.refaz.id, codigo: r.refaz.codigo, motivo_rejeicao: r.refaz.motivo_rejeicao ?? null }
        : null,
      criada_por_nome: r.criada?.nome ?? null,
      created_at: r.created_at,
      updated_at: r.updated_at,
      anexos: ((r.anexos ?? []) as any[])
        .map((a) => ({
          id: a.id,
          arquivo_path: a.arquivo_path,
          arquivo_nome_original: a.arquivo_nome_original,
          arquivo_tamanho_bytes: Number(a.arquivo_tamanho_bytes ?? 0),
          arquivo_mimetype: a.arquivo_mimetype,
          documento_tipo: a.documento_tipo ?? null,
          documento_numero: a.documento_numero ?? null,
          nf_data_emissao: a.nf_data_emissao ?? null,
          nf_valor: numOuNull(a.nf_valor),
          nf_tomador_estabelecimento_id: a.nf_tomador_estabelecimento_id ?? null,
          nf_valor_na_pp: numOuNull(a.nf_valor_na_pp),
          created_at: a.created_at,
        }))
        .sort((a, b) => a.created_at.localeCompare(b.created_at)),
    };
    const atuais = aEmitirPorItemId.get(linha.item_realizado_id) ?? [];
    atuais.push(linha);
    aEmitirPorItemId.set(linha.item_realizado_id, atuais);
  }

  // Os CNPJs tomadores da NF e o de cada empresa emissora (a mesma
  // sugestão do financeiro: `tomadoresPadrao`).
  if (tomadoresRes.error) console.error("[job.tomadores]", tomadoresRes.error.message);
  const estabelecimentosAtivos = ((tomadoresRes.data ?? []) as any[]).filter(
    (e) => typeof e.cnpj === "string" && e.cnpj.replace(/\D/g, "").length === 14,
  );
  const tomadoresDaNf = estabelecimentosAtivos.map((e) => ({
    id: e.id as string,
    nome: e.nome as string,
    cnpj: formatarCnpj(e.cnpj as string),
  }));
  const padraoDosTomadores = tomadoresPadrao(
    estabelecimentosAtivos.map((e) => ({
      id: e.id as string,
      cnpj: e.cnpj as string | null,
      ativo: e.ativo === true,
      papel: e.papel as string,
      ordem: Number(e.ordem ?? 0),
    })),
    ((empresasRes.data ?? []) as any[]).map((e) => ({
      id: e.id as string,
      cnpj: (e.cnpj as string | null) ?? null,
      principal: e.principal === true,
    })),
  );
  const tomadorPorEmpresa = padraoDosTomadores.porEmpresa;
  // Decisão 156: o CNPJ que a PP nova já traz escolhido — o da regional do
  // job; senão, o da empresa gerencial; senão, o da principal.
  if (cnpjDaRegionalRes.error) console.error("[job.cnpj_da_regional]", cnpjDaRegionalRes.error.message);
  const daRegional = (cnpjDaRegionalRes.data as { estabelecimento_id: string } | null)?.estabelecimento_id;
  const cnpjPadraoDaPPDoJob = cnpjPadraoDaPP(
    { regional_id: raw.regional_id ?? null, empresa_id: raw.empresa_id ?? null },
    {
      porRegional: raw.regional_id && daRegional ? { [raw.regional_id]: daRegional } : {},
      porEmpresa: padraoDosTomadores.porEmpresa,
      geral: padraoDosTomadores.geral,
      ativos: new Set(tomadoresDaNf.map((t) => t.id)),
    },
  );

  const ppsDoJob: PedidoCompraNaLista[] = (ppsRes.data ?? []).map((pp: any) => ({
    ...pp,
    // numeric do Postgres chega como string: sem o Number, o formulário
    // de correção abriria com "1.000" no D/M e "2500.00" no unitário.
    valor_unitario: Number(pp.valor_unitario ?? 0),
    quantidade: Number(pp.quantidade),
    dias_meses: Number(pp.dias_meses ?? 0),
    valor: Number(pp.valor),
    // Decisão 259: a liberação da PP de pagamento atrasado (nula na PP de
    // sempre).
    pagamento_atrasado: pp.pagamento_atrasado ? liberacaoDaLinha(pp.pagamento_atrasado) : null,
    emitida_por_nome: pp.emitido?.nome ?? null,
    enviada_financeiro_por_nome: pp.enviado?.nome ?? null,
    // Decisão 160: quem deixou a PP pronta para o GP enviar.
    pronta_para_envio_por_nome: pp.pronto?.nome ?? null,
    item_nome: itemPorItemRealizadoId.get(pp.item_realizado_id) ?? null,
    grupo_nome: grupoPorItemRealizadoId.get(pp.item_realizado_id) ?? null,
    parcelas: (pp.parcelas ?? [])
      .map((p: any) => ({ ...p, valor: Number(p.valor ?? 0) }))
      .sort((a: any, b: any) => a.numero - b.numero),
    anexos: ((pp.anexos ?? []) as any[])
      .map(
        (a): AnexoDaPPNaLista => ({
          id: a.id,
          arquivo_path: a.arquivo_path,
          arquivo_nome_original: a.arquivo_nome_original,
          arquivo_tamanho_bytes: Number(a.arquivo_tamanho_bytes ?? 0),
          arquivo_mimetype: a.arquivo_mimetype,
          created_at: a.created_at,
          documento_tipo: a.documento_tipo ?? null,
          documento_numero: a.documento_numero ?? null,
          nota_fiscal_id: a.nota_fiscal_id ?? null,
          nf_data_emissao: a.nf_data_emissao ?? null,
          nf_valor: numOuNull(a.nf_valor),
          nf_tomador_estabelecimento_id: a.nf_tomador_estabelecimento_id ?? null,
          nf_valor_na_pp: numOuNull(a.nf_valor_na_pp),
        }),
      )
      .sort((a, b) => a.created_at.localeCompare(b.created_at)),
    substitui: substituiPorPP.get(pp.id) ?? null,
    prestacao: prestacaoDaVerba(pp.prestacao),
    devolucao: devolucaoDaVerba(pp.devolucao),
    cadastro_do_fornecedor_mudou: cadastroMudouDepoisDaFoto(
      pp,
      pp.fornecedor_id
        ? (pagamentoAtualPorFornecedor.get(pp.fornecedor_id) ?? null)
        : null,
    ),
    // Decisão 127: só o meio trocado, lido da foto. A ficha mostra; o
    // formulário de edição volta preenchido com ele.
    pagamento_fora_do_cadastro: lerPagamentoForaDoCadastro(pp),
    eventos: eventosDaPP(pp.eventos),
  }));

  // Um item pode ter VÁRIAS PPs desde 17/08/2026 (PPs parciais), então o
  // mapa guarda lista. A cancelada fica de fora: ela devolveu saldo ao
  // item e não conta nem no chip nem na conta do painel.
  const ppsPorItemId = new Map<string, PedidoCompraNaLista[]>();
  for (const pp of ppsDoJob) {
    if (pp.status === "cancelada") continue;
    const atuais = ppsPorItemId.get(pp.item_realizado_id) ?? [];
    atuais.push(pp);
    ppsPorItemId.set(pp.item_realizado_id, atuais);
  }

  const fornecedores = fornecedoresDoJob;
  const empresas = (empresasRes.data ?? []) as any[];

  if (categoriasRes.error)
    console.error("[job.categorias]", categoriasRes.error.message);
  const categoriasMap = new Map<string, string>();
  for (const c of categoriasRes.data ?? []) categoriasMap.set(c.id, c.nome);

  if (erratasRes.error) console.error("[job.erratas]", erratasRes.error.message);
  if (errataProntaRes.error) {
    console.error("[job.errata_pronta]", errataProntaRes.error.message);
  }
  const prontaRaw = errataProntaRes.data as any;
  const errataPronta: ErrataPronta | null = prontaRaw
    ? {
        id: prontaRaw.id,
        conteudo: {
          alteracoes: prontaRaw.conteudo?.alteracoes ?? [],
          novas: prontaRaw.conteudo?.novas ?? [],
          cancelamentos: prontaRaw.conteudo?.cancelamentos ?? [],
          // A organização da planilha (decisão 162); nula na pronta antiga.
          estrutura: prontaRaw.conteudo?.estrutura ?? null,
          // Decisão 219: os meses do trimestre que a pronta inclui. Sem eles
          // o GP reabre a errata sem os meses novos e o envio é recusado
          // ("O mês do agrupamento novo não é deste job."); a pronta de
          // antes de 27/10/2026 não tem o campo.
          meses_novos: prontaRaw.conteudo?.meses_novos ?? [],
          // Decisão 233: os parâmetros do job que a pronta muda.
          parametros: prontaRaw.conteudo?.parametros ?? null,
          // Decisão 363: a pronta foi feita com "Importar planilha".
          com_importacao: prontaRaw.conteudo?.com_importacao ?? false,
        },
        descricao: prontaRaw.descricao ?? null,
        resumo: prontaRaw.resumo,
        preparadaPorNome: prontaRaw.preparador?.nome ?? "—",
        preparadaEm: prontaRaw.preparada_em,
        valorJob: {
          antes: Number(prontaRaw.valor_job_antes),
          depois: Number(prontaRaw.valor_job_depois),
        },
        faturamento: {
          antes: Number(prontaRaw.faturamento_previsto_antes),
          depois: Number(prontaRaw.faturamento_previsto_depois),
        },
        daDevolucao: (() => {
          const d = Array.isArray(prontaRaw.devolucao) ? prontaRaw.devolucao[0] : prontaRaw.devolucao;
          return d ? { motivo: d.motivo as string, porNome: (d.por?.nome as string | undefined) ?? "—" } : null;
        })(),
      }
    : null;
  const erratas: JobErrataComItens[] = (erratasRes.data ?? []).map((e: any) => ({
    ...e,
    custo_orcado_antes: Number(e.custo_orcado_antes ?? 0),
    custo_orcado_depois: Number(e.custo_orcado_depois ?? 0),
    valor_job_antes: Number(e.valor_job_antes ?? 0),
    valor_job_depois: Number(e.valor_job_depois ?? 0),
    faturamento_previsto_antes:
      e.faturamento_previsto_antes !== null &&
      e.faturamento_previsto_antes !== undefined
        ? Number(e.faturamento_previsto_antes)
        : null,
    faturamento_previsto_depois:
      e.faturamento_previsto_depois !== null &&
      e.faturamento_previsto_depois !== undefined
        ? Number(e.faturamento_previsto_depois)
        : null,
    autor_nome: e.autor?.nome ?? null,
    preparada_por_nome: e.preparador?.nome ?? null,
    itens: (e.itens ?? []).map((i: any) => ({
      ...i,
      valor_unitario_de: Number(i.valor_unitario_de ?? 0),
      valor_unitario_para: Number(i.valor_unitario_para ?? 0),
      total_de: Number(i.total_de ?? 0),
      total_para: Number(i.total_para ?? 0),
      efeito_valor_job: Number(i.efeito_valor_job ?? 0),
      efeito_faturamento_previsto:
        i.efeito_faturamento_previsto !== null &&
        i.efeito_faturamento_previsto !== undefined
          ? Number(i.efeito_faturamento_previsto)
          : null,
    })),
  }));

  // numeric do Postgres chega como texto: tudo que é dinheiro passa por
  // Number, senão o card somaria strings.
  if (alteracoesFinanceiroRes.error) {
    console.error("[job.alteracoes-financeiro]", alteracoesFinanceiroRes.error.message);
  }
  const numero = (v: unknown) => Number(v ?? 0);
  const numeroOuNulo = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  const previsoesDaFoto = (ls: unknown): PrevisaoDaAlteracao[] =>
    ((ls ?? []) as any[]).map((l) => ({
      data_prevista: String(l.data_prevista ?? ""),
      valor: numero(l.valor),
    }));
  const enviosDaFoto = (ls: unknown): EnvioDaAlteracao[] =>
    ((ls ?? []) as any[]).map((e) => ({
      mes: e.mes ?? null,
      valor_faturado: numero(e.valor_faturado),
      parcelas: ((e.parcelas ?? []) as any[]).map((p) => ({
        data_vencimento: String(p.data_vencimento ?? ""),
        valor: numero(p.valor),
      })),
    }));
  const alteracoesFinanceiro: JobAlteracaoFinanceiroComItens[] = (
    (alteracoesFinanceiroRes.data ?? []) as any[]
  ).map((a) => ({
    ...a,
    custo_orcado_antes: numero(a.custo_orcado_antes),
    custo_orcado_depois: numero(a.custo_orcado_depois),
    valor_job_antes: numero(a.valor_job_antes),
    valor_job_depois: numero(a.valor_job_depois),
    faturamento_previsto_antes: numero(a.faturamento_previsto_antes),
    faturamento_previsto_depois: numero(a.faturamento_previsto_depois),
    recebimento_antes: previsoesDaFoto(a.recebimento_antes),
    recebimento_depois: previsoesDaFoto(a.recebimento_depois),
    impostos_antes: previsoesDaFoto(a.impostos_antes),
    impostos_depois: previsoesDaFoto(a.impostos_depois),
    envio_antes: enviosDaFoto(a.envio_antes),
    envio_depois: enviosDaFoto(a.envio_depois),
    autor_nome: a.autor?.nome ?? null,
    parametros: a.parametros ?? null,
    itens: ((a.itens ?? []) as any[]).map((i) => ({
      ...i,
      valor_unitario_de: numero(i.valor_unitario_de),
      valor_unitario_para: numero(i.valor_unitario_para),
      quantidade_de: numero(i.quantidade_de),
      quantidade_para: numero(i.quantidade_para),
      dias_meses_de: numero(i.dias_meses_de),
      dias_meses_para: numero(i.dias_meses_para),
      total_de: numero(i.total_de),
      total_para: numero(i.total_para),
      // O planejado entrou no histórico em 14/10/2026: nas linhas de antes
      // fica nulo, e não zero — zero diria que o planejado era zero.
      valor_unitario_planejado_de: numeroOuNulo(i.valor_unitario_planejado_de),
      valor_unitario_planejado_para: numeroOuNulo(i.valor_unitario_planejado_para),
      quantidade_planejada_de: numeroOuNulo(i.quantidade_planejada_de),
      quantidade_planejada_para: numeroOuNulo(i.quantidade_planejada_para),
      dias_meses_planejado_de: numeroOuNulo(i.dias_meses_planejado_de),
      dias_meses_planejado_para: numeroOuNulo(i.dias_meses_planejado_para),
      total_planejado_de: numeroOuNulo(i.total_planejado_de),
      total_planejado_para: numeroOuNulo(i.total_planejado_para),
      efeito_valor_job: numero(i.efeito_valor_job),
      efeito_faturamento_previsto: numero(i.efeito_faturamento_previsto),
    })),
  }));

  const versaoAprovada = raw.versao as {
    id: string;
    numero_versao: number;
    nome: string | null;
    moeda: string;
    percentual_honorarios: number;
    percentual_imposto: number;
    // Obrigatórios, nunca opcionais: tipo de linha estreito com campo
    // opcional é como campo novo do servidor some calado (CLAUDE.md).
    percentual_int_taxes: number;
    int_transaction_costs: number;
    moeda_estrangeira: string | null;
    cambio_compra: number | null;
    // A linha do câmbio da Planilha Interna do financeiro (decisão 224).
    cambio_cotacao: number | null;
    cambio_venda: number | null;
    cambio_data: string | null;
    // Só Mídia Off (decisão 147); nos outros ficam no padrão.
    percentual_veiculo: number | string | null;
    base_honorarios: string | null;
  };

  // Qual fechamento este job usa. Sai da categoria do ORÇAMENTO que o
  // originou, nunca da do job (decisão 072): a do job classifica para o
  // financeiro, e mexer nela não pode mover um `valor_job_abertura` que
  // está congelado.
  const planilha = configDaPlanilha(modeloDoOrcamentoEmbutido(raw.orcamento as any), versaoAprovada);
  // Mídia Off (decisão 167): a conta é a da mídia — `calcularTotaisVersao`
  // somaria honorários e imposto POR CIMA do negociado.
  const paramsMidia: ParametrosMidia | null =
    planilha.modeloPlanilha === "midia_off" ? parametrosDaVersao(versaoAprovada) : null;

  const job: Job = {
    faturamento_save_previsto: Number(raw.faturamento_save_previsto ?? 0),
    abertura_em_revisao: raw.abertura_em_revisao === true,
    abertura_revisao_desde: raw.abertura_revisao_desde ?? null,
    abertura_revisao_errata_id: raw.abertura_revisao_errata_id ?? null,
    // Decisão 266: o job de pagamentos.
    de_pagamentos: raw.de_pagamentos === true,
    // Decisão 216: o job Mídia System.
    midia_system: raw.midia_system === true,
    midia_system_liberado_em: raw.midia_system_liberado_em ?? null,
    midia_system_liberado_por: raw.midia_system_liberado_por ?? null,
    id: raw.id,
    tenant_id: raw.tenant_id,
    empresa_id: raw.empresa_id,
    codigo: raw.codigo,
    projeto_id: raw.projeto_id,
    orcamento_id: raw.orcamento_id,
    versao_orcamento_aprovada_id: raw.versao_orcamento_aprovada_id,
    nome: raw.nome,
    produto: raw.produto,
    regional_id: raw.regional_id,
    cidade: raw.cidade,
    data_inicio_prevista: raw.data_inicio_prevista,
    data_fim_prevista: raw.data_fim_prevista,
    responsavel_id: raw.responsavel_id,
    produtor_id: raw.produtor_id,
    produtor_envia_pp: raw.produtor_envia_pp === true,
    produtor_envia_pp_por: raw.produtor_envia_pp_por ?? null,
    produtor_envia_pp_em: raw.produtor_envia_pp_em ?? null,
    valor_total: raw.valor_total !== null ? Number(raw.valor_total) : null,
    faturamento_previsto:
      raw.faturamento_previsto !== undefined &&
      raw.faturamento_previsto !== null
        ? Number(raw.faturamento_previsto)
        : null,
    valor_job_abertura:
      raw.valor_job_abertura !== undefined && raw.valor_job_abertura !== null
        ? Number(raw.valor_job_abertura)
        : null,
    faturamento_previsto_abertura:
      raw.faturamento_previsto_abertura !== undefined &&
      raw.faturamento_previsto_abertura !== null
        ? Number(raw.faturamento_previsto_abertura)
        : null,
    data_evento: raw.data_evento ?? null,
    data_prevista_faturamento: raw.data_prevista_faturamento ?? null,
    // Modelo mensal (decisão 149): a data de cada mês que a produção enviou.
    recebimento_previsto_por_mes: raw.recebimento_previsto_por_mes ?? null,
    observacoes: raw.observacoes ?? null,
    status: raw.status,
    encerrado_em: raw.encerrado_em ?? null,
    encerrado_por: raw.encerrado_por ?? null,
    finalizado_em: raw.finalizado_em ?? null,
    faturamento_enviado_em: raw.faturamento_enviado_em ?? null,
    motivo_rejeicao: raw.motivo_rejeicao ?? null,
    devolvido_em: raw.devolvido_em ?? null,
    enviado_abertura_por: raw.enviado_abertura_por ?? null,
    enviado_abertura_em: raw.enviado_abertura_em ?? null,
    codigo_reservado: raw.codigo_reservado === true,
    // Registro financeiro da abertura. A página de Jobs não exibe estes
    // campos, mas a tela do job no financeiro exibe — e o formulário de
    // abertura em leitura decide pela curva de desembolso a partir de
    // `custo_previsto_total`. Sem eles no select, o job aparecia lá como
    // "sem desembolso previsto" mesmo tendo curva gravada.
    nome_financeiro: raw.nome_financeiro ?? null,
    categoria_id: raw.categoria_id ?? null,
    servico_id: raw.servico_id ?? null,
    competencia_trimestre: raw.competencia_trimestre ?? null,
    competencia_ano: raw.competencia_ano ?? null,
    custo_previsto_total:
      raw.custo_previsto_total !== undefined &&
      raw.custo_previsto_total !== null
        ? Number(raw.custo_previsto_total)
        : null,
    data_abertura_financeiro: raw.data_abertura_financeiro ?? null,
    aberto_por: raw.aberto_por ?? null,
    created_by: null,
    created_at: raw.created_at,
    updated_at: raw.updated_at,
  };

  // ---- Comunicação: thread e contador de não lidas ----
  if (mensagensRes.error)
    console.error("[job.mensagens]", mensagensRes.error.message);

  const mensagens = (mensagensRes.data ?? []).map((m: any) => ({
    ...m,
    autor_nome: m.autor?.nome ?? null,
  }));

  const totalOrcadoJob = itens.reduce(
    (s, i) => s + Number(i.total_orcado ?? 0),
    0,
  );

  // Resumo do cabeçalho: mesmas funções do card de Totais da Planilha
  // Interna, pra header e rodapé nunca divergirem.
  const totaisNacionais = calcularTotaisVersao(
    itens,
    Number(versaoAprovada.percentual_honorarios),
    Number(versaoAprovada.percentual_imposto),
    planilha.internacional,
  );
  // Mídia Off (decisão 167): os números do job saem da conta da mídia — o
  // cabeçalho, as Erratas, a barra de faturamento e o financeiro leem estes
  // campos planos. A quebra por tipo não vale na mídia e ninguém a lê lá.
  const fechamentoMidiaJob = paramsMidia ? fechamentoDosItens(itens, paramsMidia) : null;
  const totaisJob = fechamentoMidiaJob
    ? comAContaDaMidia(totaisNacionais, fechamentoMidiaJob)
    : totaisNacionais;
  // Passa pelos blocos com BV, e não pela soma crua das colunas: em `A` e
  // `D` o realizado é o ORÇADO (eles não geram PP e ficam em zero na
  // tabela), e o resumo do cabeçalho precisa bater com o card de Totais
  // da Planilha Interna (docs/decisions/022).
  // "Já aberto" e não "aceita ações": job ENCERRADO continua mostrando o
  // realizado — ele é histórico. O que zera o bloco é a pré-abertura.
  const jobJaAberto =
    raw.status !== "aguardando_abertura" &&
    raw.status !== "rejeitado_financeiro";

  const blocosDoJob = somarBlocosDosItens(
    itens.map((it) =>
      blocosDoItem(
        it,
        bvsPorItem[it.id] ?? [],
        Number(realizadosMap.get(it.id)?.total_realizado ?? 0),
        jobJaAberto,
      ),
    ),
  );
  // Mídia Off (decisão 167): o custo planejado são as notas dos veículos; o
  // realizado é a nota no A · Direto e as PPs do repasse no A · Repasse
  // (Tiago, 13/10/2026). Desde a entrega 5 (decisão 275) o planejado é o
  // INICIAL — as notas da versão aprovada —, e o cabeçalho se divide como
  // na errata quando a veiculação mudou.
  const realizadoMidia = paramsMidia ? realizadoDaMidia(paramsMidia) : null;
  const inicialMidia =
    realizadoMidia && paramsMidia ? fechamentoDosItens(realizadoMidia.iniciais, paramsMidia) : null;
  const aberturaMidia =
    inicialMidia && realizadoMidia && realizadoMidia.registros.length > 0
      ? { valorJob: inicialMidia.valorJob, deducoes: inicialMidia.imposto }
      : null;
  const custoPlanejadoJob = inicialMidia
    ? inicialMidia.custoPlanejado
    : fechamentoMidiaJob
      ? fechamentoMidiaJob.custoPlanejado
      : blocosDoJob.planejado.bruto;
  const custoRealizadoJob = paramsMidia
    ? itens.reduce(
        (s, it) =>
          s +
          realizadoDaLinhaMidia(
            it.tipo_custo,
            it.total_orcado,
            Number(realizadosMap.get(it.id)?.total_realizado ?? 0),
            paramsMidia,
            jobJaAberto,
            it.conta_midia,
          ),
        0,
      )
    : blocosDoJob.realizado.bruto;
  const bvPlanejadoJob = fechamentoMidiaJob ? 0 : blocosDoJob.planejado.deducaoBv;
  // Mídia Off (decisão 274): o BV do veículo entra no realizado quando é
  // recebido, líquido do imposto dele (o protótipo aprovado).
  const bvRealizadoJob = fechamentoMidiaJob
    ? Object.values(bvsPorItem)
        .flat()
        .filter((b) => b.situacao === "recebido")
        .reduce((s, b) => s + Number(b.valor ?? 0) * (1 - Number(b.percentual_imposto ?? 0) / 100), 0)
    : blocosDoJob.realizado.deducaoBv;

  const threadChat = montarThreadChat(
    {
      criadoEm: raw.created_at,
      aberturaFinanceiroEm: raw.data_abertura_financeiro ?? null,
      orcamentoNome: raw.orcamento?.nome ?? null,
      versaoNumero: raw.versao?.numero_versao ?? null,
      versaoNome: raw.versao?.nome ?? null,
      valorJobAbertura:
        raw.valor_job_abertura !== null && raw.valor_job_abertura !== undefined
          ? Number(raw.valor_job_abertura)
          : null,
      totalOrcado: totalOrcadoJob,
      qtdItens: itens.length,
      qtdGrupos: grupos.length,
      responsavelNome: raw.responsavel?.nome ?? null,
      dataInicio: raw.data_inicio_prevista,
      dataFim: raw.data_fim_prevista,
    },
    erratas,
    mensagens,
    versaoAprovada.moeda,
    recusasDeSave,
    alteracoesFinanceiro,
    trocasDeResponsavel,
  );

  // Não lidas = o que chegou de outra pessoa depois da última leitura.
  // Errata conta junto: é o evento que o outro time mais precisa ver.
  const lidaAte = (leituraRes.data as { lida_ate: string } | null)?.lida_ate ?? null;
  const naoLidas =
    mensagens.filter(
      (m: any) =>
        m.autor_id !== session.profile.id &&
        (!lidaAte || m.created_at > lidaAte),
    ).length +
    erratas.filter(
      (e) => e.created_by !== session.profile.id && (!lidaAte || e.created_at > lidaAte),
    ).length +
    // A alteração do financeiro conta como a errata: é o aviso que a
    // produção mais precisa ver (decisão 115).
    alteracoesFinanceiro.filter(
      (a) => a.created_by !== session.profile.id && (!lidaAte || a.created_at > lidaAte),
    ).length +
    recusasDeSaveNaoLidas(recusasDeSave, session.profile.id, lidaAte) +
    // A troca do GP ou do produtor também: quem entra precisa ver (176).
    trocasDeResponsavelNaoLidas(trocasDeResponsavel, session.profile.id, lidaAte);

  // ---- Chat de PPs: thread e contador de não lidas ----
  if (mensagensPPsRes.error)
    console.error("[job.mensagens_pps]", mensagensPPsRes.error.message);

  const mensagensPPs = (mensagensPPsRes.data ?? []).map((m: any) => ({
    ...m,
    autor_nome: m.autor?.nome ?? null,
  }));

  const fornecedoresPorId: Record<string, string> = Object.fromEntries(
    fornecedores.map((f) => [f.id, f.razao_social ?? f.nome]),
  );

  const threadChatPPs = montarThreadChatPPs(
    ppsDoJob,
    mensagensPPs,
    versaoAprovada.moeda,
    fornecedoresPorId,
  );

  const lidaAtePPs =
    (leituraPPsRes.data as { lida_ate: string } | null)?.lida_ate ?? null;
  const naoLidasPPs = mensagensPPs.filter(
    (m: any) =>
      m.autor_id !== session.profile.id &&
      (!lidaAtePPs || m.created_at > lidaAtePPs),
  ).length;

  // Envio para faturamento: quem produz e quem libera, porque PO, CNAE e
  // portal sao informacao da producao. So Admin e Gerente de Producao
  // podem enviar/aprovar (matriz `jobs.enviar_faturamento`); os demais
  // papeis nao veem o botao.
  //
  // Fee e Always On (modelo mensal, decisão 078) faturam mês a mês: o
  // envio único não vale para eles, e a action também recusa.
  //
  // O job encerrado ainda não faturado continua enviando (decisão 087):
  // faturamento e encerramento correm separados desde 16/09/2026.
  //
  // A Mídia Off também fatura mês a mês (decisão 167), pela conta dela.
  const faturaPorMes =
    planilha.modeloPlanilha === "mensal" || planilha.modeloPlanilha === "midia_off";
  const podeEnviarFaturamento =
    pode(session.activeRole, "jobs.enviar_faturamento") &&
    jobAceitaEnvioParaFaturamento(job.status) &&
    envioFaturamento === null &&
    totaisJob.faturamentoPrevisto > 0 &&
    !faturaPorMes;
  // O envio de cada mês (modelo mensal e Mídia Off): mesma matriz e job
  // aberto. Qual mês pode ir sai da barra, pela situação de cada um.
  const podeEnviarFaturamentoMensal =
    pode(session.activeRole, "jobs.enviar_faturamento") &&
    jobAceitaEnvioParaFaturamento(job.status) &&
    faturaPorMes;

  // Job pago INTEIRAMENTE por saldo de save: faturamento previsto zero e
  // consumo registrado. Ele pula a etapa de faturamento e se comporta
  // como já faturado — a nota dele saiu no job que gerou o crédito
  // (decisão do Tiago em 27/08/2026, decisão 028 §11). Sem isto ele
  // travava dos dois lados: não dá para enviar (valor zero) e o
  // encerramento só aparecia depois do envio.
  //
  // A condição é DUPLA só para escolher a FRASE da trilha: o job zerado
  // sem save — todo em F · Interno, ou só com custo que o cliente paga
  // direto — também não tem faturamento e também finaliza só com o
  // encerramento (`jobs_finaliza_ao_encerrar`, decisão 105); a trilha dele
  // diz "não há nota a emitir". Mesma régua de
  // `lib/data/faturamento-por-job.ts`.
  const saveConsumidoNoJob = itens.reduce(
    (soma, it) => soma + Number(it.save_consumido ?? 0),
    0,
  );
  // E só com o consumo APROVADO (decisão 099): consumo que aguarda o
  // financeiro pode ser recusado, e aí o faturamento volta a existir. Mesma
  // régua de `lib/data/faturamento-por-job.ts`.
  if (consumosComPedidoRes.error)
    console.error("[job.consumos_pedido]", consumosComPedidoRes.error.message);
  const pedidosDeConsumo = (consumosComPedidoRes.data ?? []) as {
    job_item_orcado_id: string | null;
    situacao: string;
  }[];
  const consumoTodoAprovado = itens
    .filter((it) => Number(it.save_consumido ?? 0) > 0)
    .every(
      (it) =>
        pedidosDeConsumo.some(
          (p) => p.job_item_orcado_id === it.orcado_id && p.situacao === "aprovado",
        ) &&
        !pedidosDeConsumo.some(
          (p) => p.job_item_orcado_id === it.orcado_id && p.situacao === "aguardando",
        ),
    );
  const pagoSoPorSave =
    totaisJob.faturamentoPrevisto <= 0.004 &&
    saveConsumidoNoJob > 0 &&
    !consumosComPedidoRes.error &&
    consumoTodoAprovado;

  if (jobsIrmaosRes.error)
    console.error("[job.irmaos]", jobsIrmaosRes.error.message);

  const jobsDoProjeto = ((jobsIrmaosRes.data ?? []) as any[]).map((j) => ({
    id: j.id as string,
    codigo: j.codigo as string,
    nome: j.nome as string,
    // Só vira selo: "Em faturamento" é o aberto com o envio completo (094).
    status: jobStatusExibido(
      j.status as JobStatus,
      (j.faturamento_enviado_em as string | null) ?? null,
    ),
  }));

  const abertoPorNome =
    (abertoPorRes.data as { nome: string } | null)?.nome ?? null;

  // As etapas da ficha com quando e quem (decisão 136). O envio para
  // faturamento mais recente — no mensal há um por mês. `enviado_por`
  // aponta para `auth.users`: o nome sai em query própria, e só quando há
  // envio (depende da leitura dos envios, por isso não entra no lote acima).
  const ultimoEnvioFat =
    [...envios].sort((a, b) =>
      String((b as any).enviado_em ?? "").localeCompare(String((a as any).enviado_em ?? "")),
    )[0] ?? null;
  const idAutorEnvioFat = ((ultimoEnvioFat as any)?.enviado_por as string | null) ?? null;
  const autorEnvioFatRes = idAutorEnvioFat
    ? await supabase
        .from("profiles")
        .select("nome")
        .eq("id", idAutorEnvioFat)
        .maybeSingle<{ nome: string | null }>()
    : { data: null };
  // Decisão 265: as etapas (`etapasDoJob`) saem mais abaixo, depois das
  // notas do Novo faturamento — sem envio, a etapa é a nota do financeiro.

  if (competenciasRes.error) {
    console.error("[job.competencias]", competenciasRes.error.message);
  }
  const competencias: JobCompetencia[] = (
    (competenciasRes.data ?? []) as any[]
  ).map((c) => ({
    trimestre: Number(c.trimestre),
    ano: Number(c.ano),
    percentual: Number(c.percentual ?? 0),
  }));

  const versaoLabel = raw.versao
    ? nomeVersao(raw.orcamento?.nome ?? job.nome, raw.versao.numero_versao)
    : "—";

  // Saldo a faturar: as parcelas do envio que ainda não viraram nota
  // emitida. Desde 16/09/2026 (decisão 087) ele NÃO trava o encerramento —
  // aparece no fechamento como aviso, e o job encerrado continua na fila de
  // faturamento. Só é lido quando existe envio: sem envio não há parcela.
  const saldoAFaturar =
    envios.length > 0
      ? await saldoAFaturarDoJob(session.activeTenant.id, jobId)
      : 0;

  // As notas emitidas sobre as parcelas de TODOS os envios — do mensal, por
  // mês, e do envio único do job normal, que ganhou o mesmo "Ver envio" na
  // decisão 087. Uma leitura só, e só quando há envio.
  const idsParcelas = envios.flatMap((e) => e.parcelas.map((par) => par.id));
  // Decisão 229: a variação cambial do câmbio fechado, junto (a do envio
  // único é a soma das notas dele).
  // Decisão 256: as notas do Novo faturamento do job (o financeiro faturou
  // sem o envio da produção): fecham o envio (no mensal, o mês).
  const [notasDasParcelasRes, variacoesPorNota, notasDoFinanceiroRes] = await Promise.all([
    idsParcelas.length > 0
      ? supabase
          .from("faturamento_itens")
          .select(
            "envio_parcela_id, valor, faturamento:faturamentos!inner(numero_nf, data_emissao, status)",
          )
          .eq("tenant_id", session.activeTenant.id)
          .eq("faturamento.status", "emitido")
          .in("envio_parcela_id", idsParcelas)
      : Promise.resolve({ data: [], error: null }),
    envios.length > 0 && !faturaPorMes
      ? variacoesCambiaisDoJob(supabase, session.activeTenant.id, jobId)
      : Promise.resolve(new Map<string, number>()),
    supabase
      .from("faturamentos")
      .select(
        "numero_nf, data_emissao, valor_total, mes_novo_faturamento, " +
          // Decisão 265: quem emitiu e quando, para a etapa da ficha sem
          // envio. `faturamentos` tem duas FKs para `profiles` (emissão e
          // cancelamento): o hint é obrigatório.
          "emitido_em, emissor:profiles!emitido_por(nome), " +
          "itens:faturamento_itens!inner(origem_id, origem_tipo, valor, mes_referencia, envio_parcela_id)",
      )
      .eq("tenant_id", session.activeTenant.id)
      .eq("status", "emitido")
      .eq("faturado_pelo_financeiro", true)
      .eq("itens.origem_id", jobId),
  ]);
  if (notasDoFinanceiroRes.error) {
    console.error("[job.notas-do-financeiro]", notasDoFinanceiroRes.error.message);
  }
  const notasDoFinanceiroBrutas = (notasDoFinanceiroRes.data ?? []) as unknown as Array<{
    numero_nf: string;
    data_emissao: string;
    valor_total: number | string;
    mes_novo_faturamento: string | null;
    emitido_em: string;
    emissor: { nome: string | null } | null;
    itens: Array<{
      origem_id: string | null;
      origem_tipo: string;
      valor: number | string;
      mes_referencia: string | null;
      envio_parcela_id: string | null;
    }>;
  }>;
  // Decisão 292: a nota pode ter vários jobs (e o mesmo job em dois meses):
  // conta a parte deste job, por mês, sem o item que veio do envio do GP.
  const notasDoFinanceiro: NotaDoFinanceiro[] = notasDoFinanceiroBrutas.flatMap((n) => {
    const porMes = new Map<string, number>();
    for (const i of n.itens ?? []) {
      if (i.origem_id !== jobId || i.envio_parcela_id || (i.origem_tipo !== "job" && i.origem_tipo !== "save")) continue;
      const mes = i.mes_referencia ?? n.mes_novo_faturamento ?? "";
      porMes.set(mes, (porMes.get(mes) ?? 0) + Number(i.valor));
    }
    return [...porMes].map(([mes, valor]) => ({
      numero: n.numero_nf,
      dataEmissao: n.data_emissao,
      valor: Math.round(valor * 100) / 100,
      mes: mes || null,
    }));
  });

  // As etapas da ficha com quando e quem (decisão 136).
  // Decisão 265: o Novo faturamento substitui o envio. Sem envio nenhum e
  // com nota do financeiro, a etapa é a primeira nota do Novo faturamento:
  // quem emitiu e quando. Com envio, fica o envio mais recente, como antes
  // (no mensal, os meses do Novo seguem na barra de faturamento).
  const primeiraNotaDoFinanceiro =
    envios.length === 0
      ? ([...notasDoFinanceiroBrutas].sort((a, b) =>
          String(a.emitido_em ?? "").localeCompare(String(b.emitido_em ?? "")),
        )[0] ?? null)
      : null;
  const etapasDoJob: EtapasDaFicha = {
    enviadoAberturaEm: raw.enviado_abertura_em ?? raw.created_at ?? null,
    enviadoAberturaPorNome:
      (raw.enviado_abertura_perfil as { nome: string } | null)?.nome ?? null,
    envioFaturamentoEm: primeiraNotaDoFinanceiro
      ? primeiraNotaDoFinanceiro.emitido_em
      : (((ultimoEnvioFat as any)?.enviado_em as string | null) ?? null),
    envioFaturamentoPorNome: primeiraNotaDoFinanceiro
      ? (primeiraNotaDoFinanceiro.emissor?.nome ?? null)
      : (autorEnvioFatRes.data?.nome ?? null),
    faturadoPeloFinanceiro: primeiraNotaDoFinanceiro !== null,
    encerradoEm: raw.encerrado_em ?? null,
    encerradoPorNome:
      (raw.encerrado_por_perfil as { nome: string } | null)?.nome ?? null,
  };
  if (notasDasParcelasRes.error) {
    console.error("[job.notas-das-parcelas]", notasDasParcelasRes.error.message);
  }
  const faturamentoMensal: MesDeFaturamento[] = faturaPorMes
    ? montarFaturamentoMensal({
        meses,
        grupos,
        itens,
        percentualHonorarios: Number(versaoAprovada.percentual_honorarios),
        percentualImposto: Number(versaoAprovada.percentual_imposto),
        envios: enviosMensais,
        itensDeNota: (notasDasParcelasRes.data ?? []) as unknown as ItemDeNotaDaParcela[],
        notasDoFinanceiro,
        // Mídia Off (decisão 167): a conta da mídia, e o mês só libera
        // depois da última veiculação dele (as datas vêm da cópia do job).
        midia: paramsMidia
          ? {
              params: paramsMidia,
              hoje: hojeEmSaoPauloIso(),
              datas: ((itensRes.data ?? []) as any[]).map((it) => ({
                id: it.id as string,
                insercoes_por_dia: (it.insercoes_por_dia ?? null) as Record<string, number> | null,
                data_fim: (it.data_fim ?? null) as string | null,
              })),
            }
          : null,
      })
    : [];
  const todosOsMesesEnviados =
    faturamentoMensal.length > 0 &&
    faturamentoMensal.every((m) => m.envio !== null || m.peloFinanceiro || m.situacao === "sem_faturamento");

  // O faturamento do job que não é mensal: o envio único, as notas e a
  // situação — a trilha "Faturamento" da barra e o "Ver envio" (decisão 087).
  const faturamentoEnvioUnico: FaturamentoDoEnvioUnico | null =
    faturaPorMes
      ? null
      : montarFaturamentoDoEnvioUnico({
          envio: envioFaturamento,
          itensDeNota: (notasDasParcelasRes.data ?? []) as unknown as ItemDeNotaDaParcela[],
          semFaturamento: totaisJob.faturamentoPrevisto <= 0.004,
          notasDoFinanceiro,
          faturamentoPrevisto: totaisJob.faturamentoPrevisto,
          variacaoCambial:
            Math.round([...variacoesPorNota.values()].reduce((t, v) => t + v, 0) * 100) / 100,
        });

  // Todo o faturamento do job já saiu em nota. ⚠️ Desde 20/09/2026 (decisão
  // 094) isto NÃO decide mais o status: o `finalizado` vale pelo envio
  // (`jobs.faturamento_enviado_em`). Fica para o "Aguardando encerramento"
  // do cabeçalho do job no financeiro, que é quem controla a nota.
  const faturamentoCompleto =
    faturaPorMes
      ? todosOsMesesEnviados &&
        saldoAFaturar <= 0.01 &&
        // Decisão 265: o mês do Novo faturamento abaixo do previsto deixa
        // saldo com o financeiro, como o envio com parcela ainda sem nota.
        faturamentoMensal.every((m) => !m.peloFinanceiro || m.situacao === "faturado")
      : faturamentoEnvioUnico !== null &&
        (faturamentoEnvioUnico.situacao === "sem_faturamento" ||
          (envioFaturamento !== null && saldoAFaturar <= 0.01) ||
          // Decisão 265: o Novo faturamento substitui o envio. Completo só
          // quando cobre o previsto; abaixo dele sobra saldo com o
          // financeiro, como o envio com parcela ainda sem nota.
          faturamentoEnvioUnico.peloFinanceiro?.coberto === true);

  // A mesma régua de `impedimentosDosJobs`: a aprovada com nota não trava,
  // menos o repasse da Mídia Off (decisão 343). Sem a linha, a PP do job de
  // mídia trava a mais, como lá.
  const ehRepasse = (pp: PedidoCompraNaLista) =>
    ehMidiaOff &&
    (realizadosDeRepasse.has(pp.item_realizado_id) || !realizadosComLinha.has(pp.item_realizado_id));
  const travaDe = new Map(ppsDoJob.map((pp) => [pp.id, travaDaPPNoEncerramento(pp, ehRepasse(pp))]));
  const ppsEmAberto = ppsDoJob
    .filter((pp) => travaDe.get(pp.id) !== null)
    .map((pp) => ({ codigo: pp.codigo, status: pp.status, semNota: travaDe.get(pp.id) === "sem_nota" }));
  // As aprovadas com nota que seguem a pagar: não travam, e o rodapé e o
  // pop-up do encerramento as citam (decisão 343).
  const ppsAPagarComNota = ppsDoJob
    .filter((pp) => PP_STATUS_EM_ABERTO.includes(pp.status) && travaDe.get(pp.id) === null)
    .map((pp) => pp.codigo);
  // Verba paga sem prestação aprovada — por enviar, em avaliação ou
  // reprovada — também trava (decisão 081, pergunta 10a; o estorno por
  // baixar deixou de travar em 22/09/2026). A verba ainda sem baixa já está
  // em `ppsEmAberto`.
  const verbasEmAberto = ppsDoJob.flatMap((pp) => {
    const situacao = situacaoDaVerba(pp);
    return verbaPendenteNoEncerramento(situacao) ? [{ codigo: pp.codigo, situacao }] : [];
  });
  // Decisão 216: a PP que foi sem NF trava até a prestação da nota aprovada.
  const nfsDaAuditoria = ppsDoJob
    .filter((pp) => midiaPendenteNoEncerramento(pp))
    .map((pp) => ({ codigo: pp.codigo }));
  const nomeDoItem = new Map(itens.map((it) => [it.id, it.item]));
  // Um item pode ter vários BVs (decisão 062): cada um em aberto vira uma
  // pendência própria no diálogo de encerramento, com o nome do item
  // repetido — é o BV que trava, não o item.
  const bvsEmAberto = Object.entries(bvsPorItem).flatMap(([orcadoId, bvs]) =>
    bvs
      .filter((bv) => BV_SITUACAO_EM_ABERTO.includes(bv.situacao))
      .map((bv) => ({
        // A linha de Mídia Off não tem "item": o BV é do veículo no mês
        // (decisão 274), e o nome é o dele.
        item:
          nomeDoItem.get(orcadoId) ||
          (bv.fornecedor_id ? (veiculosRes.data ?? []).find((v) => v.fornecedor_id === bv.fornecedor_id)?.veiculo?.nome : null) ||
          "Item da planilha",
        situacao: bv.situacao,
      })),
  );

  // PPs a emitir que ninguém gerou nem excluiu (decisão 153): travam o
  // encerramento, pelo nome do item.
  // A linha de Mídia Off não tem "item" (decisão 167): vale a praça.
  const pracaDaLinha = new Map(
    ((itensRes.data ?? []) as any[]).map((it) => [it.id as string, (it.praca as string | null) ?? null]),
  );
  const nomeDaLinha = (it: ItemPlanilhaJob) =>
    it.item?.trim() || pracaDaLinha.get(it.id) || "Linha de mídia";
  const itemDoRealizado = new Map(
    itens.map((it) => [realizadosMap.get(it.id)?.id ?? "", nomeDaLinha(it)]),
  );
  const ppsAEmitir = [...aEmitirPorItemId.entries()].flatMap(([realizadoId, lista]) =>
    lista.map(() => ({ item: itemDoRealizado.get(realizadoId) ?? "Item da planilha" })),
  );

  // Itens de custo que ainda não disseram se sai mais PP (decisão 052).
  // Sai dos dados já carregados: a linha da planilha diz o tipo, e a
  // âncora do realizado guarda o marco. A e D ficam de fora — eles pagam
  // por BV e não têm o que marcar.
  const itensSemMarcacao = itens
    .filter(
      (it) =>
        // Mesmo recorte da trava do encerramento e do botão "Concluir
        // PPs" — aqui em memória, porque a página já carregou tudo.
        itemPrecisaDeConclusao(it.tipo_custo, it.em_save === true) &&
        realizadosMap.get(it.id)?.pps_concluidas_em == null,
    )
    .map((it) => ({ item: nomeDaLinha(it) }));

  // O fechamento do job (decisão 087): o que ainda trava o envio para
  // encerramento, o que falta faturar (aviso, não trava) e, depois de
  // encerrado, quem enviou e quando. Existe para todo job que já passou pela
  // abertura — o encerramento não espera mais o envio para faturamento.
  // Mídia Off (decisão 167, entrega 3): o job não encerra com a campanha no
  // ar — a mesma conta de `impedimentosDosJobs`, pelas datas dos meses.
  const fimDaCampanha = paramsMidia
    ? ultimaVeiculacaoDaCampanha(faturamentoMensal.map((m) => m.ultimaVeiculacao))
    : null;
  const veiculacaoAte =
    fimDaCampanha && hojeEmSaoPauloIso() <= fimDaCampanha ? fimDaCampanha : null;
  const fechamento: FechamentoDoJob | null =
    job.status === "aberto" ||
    job.status === "em_producao" ||
    job.status === "encerrado" ||
    job.status === "finalizado"
      ? {
          ppsEmAberto,
          ppsAPagarComNota,
          ppsAEmitir,
          verbasEmAberto,
          nfsDaAuditoria,
          bvsEmAberto,
          itensSemMarcacao,
          veiculacaoAte,
          semEnvio:
            !faturaPorMes &&
            envioFaturamento === null &&
            faturamentoEnvioUnico?.situacao !== "sem_faturamento",
          mesesSemEnvio: faturamentoMensal
            .filter((m) => m.situacao === "a_enviar" || m.situacao === "em_veiculacao")
            .map((m) => nomeDoMes(m.mes)),
          // O carimbo é do banco (decisão 094). Job sem faturamento previsto
          // nunca é carimbado, mas finaliza direto no encerramento.
          faturamentoTodoEnviado:
            job.faturamento_enviado_em !== null ||
            totaisJob.faturamentoPrevisto <= 0.004,
          encerradoEm: job.encerrado_em,
          encerradoPorNome:
            (raw.encerrado_por_perfil as { nome: string } | null)?.nome ?? null,
          finalizadoEm: job.finalizado_em,
        }
      : null;

  // Mesmo perfil de permissao nos dois flags — o que muda e o status.
  // O realizado passou a valer antes da abertura (17/08/2026); errata,
  // BV e PP continuam presos ao job ja aberto pelo financeiro. As duas
  // regras moram em `lib/types.ts`, que e de onde as server actions leem.
  //
  // Desde a decisão 136 (01/10/2026) qualquer GP age em qualquer job — um
  // GP de férias passa os jobs a outro, e quem fez cada envio fica gravado.
  // Até ali valia "administrador OU o GP responsável deste job". Errata e
  // BV continuam fora do produtor, como já eram na prática (a regra de dono
  // o deixava de fora, porque ele nunca é o `responsavel_id`).
  const quemPodeMexer =
    pode(session.activeRole, "jobs.editar") &&
    (session.activeRole === "administrador" ||
      session.activeRole === "gerente_producao");

  const podeEditarRealizado = quemPodeMexer && jobAceitaRealizado(job.status);
  const podeAcoesPlanilha = quemPodeMexer && jobAceitaAcoesPlanilha(job.status);
  // Mídia Off (decisão 274): AP, PI e a NF do veículo são também do
  // produtor (Tiago, 23/11/2026) — `jobs.editar`, com o job aberto.
  const podeAnexarDocumentosDaMidia =
    paramsMidia !== null && pode(session.activeRole, "jobs.editar") && jobAceitaAcoesPlanilha(job.status);
  // A PP se partiu em dois desde 08/09/2026 (decisão 056): GERAR vale na
  // pré-abertura, ENVIAR ao financeiro continua esperando a abertura — e
  // a marca `abertura_em_revisao` fecha o envio da linha que a errata
  // mudou, sem mexer no status (decisões 040 e 185). Errata e BV seguem em
  // `podeAcoesPlanilha`.
  // Gerar PP também é do produtor (decisão 136); enviar não — ver
  // `podeEnviarPP`.
  // Decisão 259: o job encerrado ou finalizado volta a gerar PP enquanto o
  // financeiro mantém os pagamentos atrasados liberados.
  const podeGerarPP =
    pode(session.activeRole, "jobs.emitir_pp") &&
    (jobAceitaGerarPP(job.status) || (jobFechado(job.status) && liberacaoAberta !== null));
  /**
   * O "+" e o lápis do campo Fornecedor da PP:
   *
   *  * criar pelo drawer é `cadastros.fornecedores.inline` — o gate mais
   *    largo da decisão 048, que existe justamente para a produção
   *    cadastrar sem sair da PP;
   *  * abrir o cadastro para editar é o mesmo `.inline` desde a decisão
   *    177 (15/10/2026: o produtor e o freela também corrigem o cadastro),
   *    ou `.editar`, do administrador e do financeiro, que é a tela.
   *
   * A action confere de novo (`checarCadastroDeFornecedor`). Aqui é para a
   * pessoa não preencher o cadastro inteiro e só então ler "Você não tem
   * permissão para essa ação".
   */
  const podeCadastrarFornecedor = pode(
    session.activeRole,
    "cadastros.fornecedores.inline",
  );
  const podeEditarFornecedor =
    podeCadastrarFornecedor || pode(session.activeRole, "cadastros.fornecedores.editar");
  // Quem presta contas da verba (decisões 164 e 171, as três verbas): o
  // titular pode nem ter acesso ao sistema, então presta contas o
  // administrador, o GP, o produtor ou o freela do job (quem vê o job é do
  // projeto). O responsável da verba de produção anterior à 171 segue
  // prestando a dele. A função do banco checa de novo; aqui é só para
  // mostrar o botão a quem pode.
  // Decisão 216: a PP que foi sem NF na auditoria da Mídia System presta
  // contas da nota com as mesmas pessoas (a função do banco confere a
  // liberação das NFs).
  const ppsQuePossoPrestarContas = ppsDoJob
    .filter(
      (pp) =>
        (pp.verba_producao || (pp.sem_nf_na_auditoria && job.midia_system_liberado_em !== null)) &&
        (session.activeRole === "administrador" ||
          session.activeRole === "gerente_producao" ||
          session.activeRole === "produtor" ||
          session.activeRole === "freelancer" ||
          pp.responsavel_verba_id === session.profile.id),
    )
    .map((pp) => pp.id);
  // Confirmar o BV é do GP e do administrador (decisão 080). Lançar e
  // negociar seguem em `podeAcoesPlanilha`, para quem pode mexer no job.
  const podeConfirmarBv =
    podeAcoesPlanilha && pode(session.activeRole, "jobs.confirmar_bv");
  // Quem envia PP deste job: o papel (decisão 136), o Produtor Responsável
  // com a chave do GP (decisão 174) ou, no job de pagamentos, o produtor da
  // equipe com a chave "Envia PP" (decisão 282).
  const enviaPP = enviaPPNoJob(session.activeRole, session.profile.id, {
    produtor_id: job.produtor_id,
    produtor_envia_pp: job.produtor_envia_pp,
    enviam_pela_equipe: enviamPelaEquipe,
  });
  // A errata não trava mais o envio de PP (decisão 238, 05/11/2026): saíram
  // a linha alterada com a abertura em revisão (185) e a linha da errata
  // pronta (237). Fica a abertura do job.
  const podeEnviarPP =
    enviaPP &&
    (jobAceitaEnvioDePP(job.status) || (jobFechado(job.status) && liberacaoAberta !== null));
  // SAVE — o crédito entre jobs. As duas leituras vão juntas: uma em
  // série apareceria no TTFB da tela mais pesada do job.
  const clienteIdDoJob: string = raw.cliente_id ?? "";
  const [savePorItem, saldosDeSave, devolucoesDaErrata] = await Promise.all([
    saveDoJob(supabase, session.activeTenant.id, jobId, itens),
    clienteIdDoJob
      ? saldosDeSaveDoCliente(
          supabase,
          session.activeTenant.id,
          clienteIdDoJob,
          // Ninguém consome o próprio saldo.
          jobId,
        )
      : Promise.resolve([]),
    // Decisão 333: as devoluções de errata, e a que espera a correção.
    devolucoesDoJob(supabase, session.activeTenant.id, jobId),
  ]);

  // Decisão 295: a faixa de rejeição do envio para faturamento. Busca o
  // envio rejeitado mais recente e verifica se o usuário atual já dispensou.
  let envioRejeicao: {
    envioId: string;
    rejeitadoEm: string;
    rejeitadoPorNome: string;
    motivo: string;
    valorFaturado: number;
  } | null = null;
  {
    const { data: rejeicaoRow } = await supabase
      .from("jobs_envio_faturamento")
      .select("id, rejeitado_em, rejeitado_por, motivo_rejeicao, valor_faturado")
      .eq("job_id", jobId)
      .eq("tenant_id", session.activeTenant.id)
      .not("rejeitado_em", "is", null)
      .order("rejeitado_em", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (rejeicaoRow) {
      // Verificar se o usuário atual já dispensou este envio.
      const { data: dismissRow } = await supabase
        .from("jobs_envio_rejeicao_dismiss")
        .select("envio_id")
        .eq("envio_id", rejeicaoRow.id as string)
        .eq("user_id", session.profile.id)
        .maybeSingle();

      if (!dismissRow) {
        // Buscar o nome de quem rejeitou.
        const rejeitadoPorId = (rejeicaoRow as any).rejeitado_por as string | null;
        let rejeitadoPorNome = "—";
        if (rejeitadoPorId) {
          const { data: perfilRow } = await supabase
            .from("profiles")
            .select("nome")
            .eq("id", rejeitadoPorId)
            .maybeSingle<{ nome: string | null }>();
          rejeitadoPorNome = perfilRow?.nome ?? "—";
        }

        envioRejeicao = {
          envioId: rejeicaoRow.id as string,
          rejeitadoEm: (rejeicaoRow as any).rejeitado_em as string,
          rejeitadoPorNome,
          motivo: ((rejeicaoRow as any).motivo_rejeicao as string | null) ?? "— sem motivo informado",
          valorFaturado: Number((rejeicaoRow as any).valor_faturado ?? 0),
        };
      }
    }
  }

  // Mídia Off (decisão 167): a planilha do job é a de mídia, só leitura —
  // as linhas da CÓPIA com as colunas da mídia (no formato de linha que a
  // planilha lê), no agrupamento do job, e o nome de cada veículo.
  if (veiculosRes.error) console.error("[job.veiculos]", veiculosRes.error.message);
  // Os veículos de cada mês (decisão 274): as linhas vivas do mês, pelo
  // agrupamento do job, com a PP do repasse de cada A · Repasse.
  function veiculosDaMidiaPorMes(p: ParametrosMidia): MidiaDoDetalhe["veiculosPorMes"] {
    const mesDoGrupo = new Map(
      grupos.map((g) => [g.id, meses.find((m: any) => m.id === g.mes_id)?.mes as string | undefined]),
    );
    const meioDoGrupo = new Map(grupos.map((g) => [g.id, g.meio ?? null]));
    const porMes: MidiaDoDetalhe["veiculosPorMes"] = {};
    const linhasPorMes = new Map<string, any[]>();
    for (const it of (itensRes.data ?? []) as any[]) {
      if (it.cancelada_em) continue;
      const grupoId = it.job_grupo_id ?? it.grupo_id;
      const mes = mesDoGrupo.get(grupoId);
      if (!mes) continue;
      const chave = String(mes).slice(0, 10);
      linhasPorMes.set(chave, [...(linhasPorMes.get(chave) ?? []), { ...it, _grupo: grupoId }]);
    }
    for (const [mes, linhas] of linhasPorMes) {
      porMes[mes] = veiculosNoMes(
        mes,
        linhas.map((it) => {
          const r = realizadosMap.get(it.id);
          return {
            id: it.id as string,
            fornecedorId: (it.fornecedor_id as string | null) ?? null,
            tipo: it.tipo_custo as string,
            negociado: Number(it.total_orcado ?? 0),
            meio: meioDoGrupo.get(it._grupo) ?? null,
            conta: (it.conta_midia as string | null) ?? null,
            extensaoEm: it.midia_extensao_id ? (it.created_at as string) : null,
            // Decisão 287: o B das plataformas também tem PP do repasse.
            repasse:
              linhaComRepasse(it.tipo_custo as string, it.conta_midia as string | null)
                ? situacaoDoRepasse(r ? (ppsPorItemId.get(r.id) ?? []) : [], r?.pps_concluidas_em != null)
                : null,
          };
        }),
        documentosDaMidia ?? [],
        p,
      );
    }
    return porMes;
  }
  const veiculosPorMesDaMidia = paramsMidia ? veiculosDaMidiaPorMes(paramsMidia) : {};

  // Planejado e realizado (decisão 275): a linha de hoje contra a dela na
  // versão aprovada; a extensão não tem planejado inicial.
  if (iniciaisDaMidiaRes.error) console.error("[job.midia.iniciais]", iniciaisDaMidiaRes.error.message);
  if (alteracoesDaMidiaRes.error) console.error("[job.midia.alteracoes]", alteracoesDaMidiaRes.error.message);
  function realizadoDaMidia(p: ParametrosMidia): MidiaDoDetalhe["realizado"] {
    const inicialDe = new Map(((iniciaisDaMidiaRes.data ?? []) as any[]).map((i) => [i.id as string, i]));
    const alteracoes = (alteracoesDaMidiaRes.data ?? []) as any[];
    const veiculoDe = new Map(
      (veiculosRes.data ?? []).filter((v) => v.veiculo).map((v) => [v.fornecedor_id, v.veiculo!.nome]),
    );
    const linhasDoJob = (itensRes.data ?? []) as any[];
    const nomeDaLinha = (id: string) => {
      const l = linhasDoJob.find((x) => x.id === id);
      if (!l) return "Linha";
      return [l.item?.trim() || null, l.praca, l.fornecedor_id ? veiculoDe.get(l.fornecedor_id) : null]
        .filter(Boolean)
        .join(" · ") || "Linha de mídia";
    };
    // O encerramento mais recente que alcançou cada linha (o rótulo da grade).
    const encerradaEm = new Map<string, string>();
    for (const a of [...alteracoes].reverse()) {
      if (a.tipo !== "encerramento") continue;
      for (const l of a.linhas ?? []) encerradaEm.set(l.job_item_orcado_id, String(a.data).slice(0, 10));
    }
    const info: Record<string, InfoDoRealizado> = {};
    const iniciais: ItemDaMidia[] = [];
    const extensaoEm: Record<string, string> = {};
    for (const l of linhasDoJob) {
      if (l.midia_extensao_id) {
        extensaoEm[l.id] = l.created_at;
        info[l.id] = infoDoRealizado(l, null, null, p);
        continue;
      }
      const ini = l.item_versao_id ? inicialDe.get(l.item_versao_id) : null;
      const inicial = ini ?? l;
      iniciais.push({
        tipo_custo: inicial.tipo_custo,
        total_orcado: Number(inicial.total_orcado ?? 0),
        conta_midia: inicial.conta_midia ?? null,
        percentual_retido: inicial.percentual_retido ?? null,
      });
      info[l.id] = infoDoRealizado(l, inicial, encerradaEm.get(l.id) ?? null, p);
    }
    const dataBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
    const registros: RegistroDoRealizado[] = alteracoes.map((a) => {
      const linhas = (a.linhas ?? []) as any[];
      const autor = Array.isArray(a.autor) ? a.autor[0] : a.autor;
      const soma = (k: string) => linhas.reduce((s2, l) => s2 + Number(l[k] ?? 0), 0);
      let detalhe = linhas.map((l) => nomeDaLinha(l.job_item_orcado_id)).join("; ");
      if (a.tipo === "extensao" && linhas[0]) {
        const d = linhas[0].depois ?? {};
        const qt = d.insercoes_por_dia
          ? Object.values(d.insercoes_por_dia as Record<string, number>).reduce((x: number, n) => x + Number(n), 0)
          : 0;
        detalhe += d.insercoes_por_dia
          ? ` · +${qt} ${qt === 1 ? "inserção" : "inserções"}`
          : d.data_inicio && d.data_fim
            ? ` · ${dataBr(d.data_inicio)} a ${dataBr(d.data_fim)}`
            : "";
      }
      return {
        id: a.id,
        tipo: a.tipo,
        data: String(a.data).slice(0, 10),
        detalhe,
        motivo: a.motivo ?? null,
        de: a.tipo === "extensao" ? null : Math.round(soma("negociado_antes") * 100) / 100,
        para: Math.round(soma("negociado_depois") * 100) / 100,
        em: String(a.created_at).slice(0, 10),
        porNome: autor?.nome ?? null,
      };
    });
    return { info, iniciais, registros, extensaoEm };
  }
  const midia: MidiaDoDetalhe | null = paramsMidia
    ? {
        params: paramsMidia,
        linhas: ((itensRes.data ?? []) as any[]).map(
          (it): VersaoOrcamentoItem => ({
            id: it.id,
            tenant_id: it.tenant_id,
            versao_orcamento_id: versaoAprovadaId,
            grupo_id: it.job_grupo_id ?? it.grupo_id,
            ordem: Number(it.ordem ?? 0),
            planilha_origem: null,
            item: it.item,
            tipo_custo: it.tipo_custo,
            valor_unitario_orcado: Number(it.valor_unitario_orcado ?? 0),
            quantidade_orcada: Number(it.quantidade_orcada ?? 0),
            dias_meses_orcado: Number(it.dias_meses_orcado ?? 0),
            total_orcado: Number(it.total_orcado ?? 0),
            categoria_id: it.categoria_id ?? null,
            valor_unitario_planejado: Number(it.valor_unitario_planejado ?? 0),
            quantidade_planejada: Number(it.quantidade_planejada ?? 0),
            dias_meses_planejado: Number(it.dias_meses_planejado ?? 0),
            total_planejado: Number(it.total_planejado ?? 0),
            bv_liquido_planejado: null,
            em_save: false,
            save_consumido: 0,
            save_marcado_por: null,
            save_marcado_em: null,
            planejado_antes_save: null,
            fornecedor_id: it.fornecedor_id ?? null,
            observacoes: null,
            praca: it.praca ?? null,
            peca: it.peca ?? null,
            formato: it.formato ?? null,
            insercoes_por_dia: it.insercoes_por_dia ?? null,
            data_inicio: it.data_inicio ?? null,
            data_fim: it.data_fim ?? null,
            unidade_periodo: it.unidade_periodo ?? null,
            valor_unitario_tabela:
              it.valor_unitario_tabela === null ? null : Number(it.valor_unitario_tabela),
            percentual_desconto:
              it.percentual_desconto === null ? null : Number(it.percentual_desconto),
            detalhe: it.detalhe ?? null,
            conta_midia: it.conta_midia ?? null,
            percentual_retido: it.percentual_retido === null || it.percentual_retido === undefined ? null : Number(it.percentual_retido),
            cpm: it.cpm === null || it.cpm === undefined ? null : Number(it.cpm),
            ctr: it.ctr === null || it.ctr === undefined ? null : Number(it.ctr),
            created_at: it.created_at,
            updated_at: it.updated_at,
          }),
        ),
        veiculos: [
          ...new Map(
            (veiculosRes.data ?? [])
              .filter((v) => v.veiculo)
              .map((v) => [v.fornecedor_id, { id: v.fornecedor_id, nome: v.veiculo!.nome, meios: [], retido: null }]),
          ).values(),
        ],
        veiculosPorMes: veiculosPorMesDaMidia,
        categoria: categoriaDaMidia(
          (raw.orcamento as { categoria?: { modelo_planilha?: string } } | null)?.categoria?.modelo_planilha,
        ),
        documentosFalharam: documentosDaMidia === undefined,
        realizado: realizadoMidia!,
        faltaPorMes: Object.fromEntries(
          Object.entries(veiculosPorMesDaMidia).map(([mes, vs]) => [
            mes,
            documentosDaMidia === undefined
              ? ["não foi possível ler os documentos dos veículos"]
              : vs
                  .filter((v) => v.falta.length > 0)
                  .map(
                    (v) =>
                      `${(veiculosRes.data ?? []).find((x) => x.fornecedor_id === v.veiculoId)?.veiculo?.nome ?? "Veículo"} (${listaDoQueFalta(v.falta)})`,
                  ),
          ]),
        ),
      }
    : null;

  return {
    raw,
    midia,
    // Decisão 216: o job Mídia System, para o selo, o envio e a aba PPs.
    midiaSystem: midiaSystemDoJob(job),
    savePorItem,
    saldosDeSave,
    clienteNome: raw.cliente?.nome_fantasia ?? "—",
    // O CNPJ do cadastro do cliente: cada nota do envio para faturamento
    // nasce com ele (decisão 123).
    cnpjCliente: (raw.cliente as { cnpj?: string | null } | null)?.cnpj ?? null,
    // Todos os CNPJs do cliente, para a nota sair em outro (decisão 362).
    cnpjsDoCliente: cnpjsDoCliente(
      { nome: raw.cliente?.nome_fantasia ?? "—", cnpj: raw.cliente?.cnpj ?? null },
      (raw.cliente?.outros_cnpjs ?? []) as OutroCnpjLido[],
    ),
    job,
    grupos,
    itens,
    realizadosMap,
    categoriasMap,
    erratas,
    alteracoesFinanceiro,
    versaoAprovada,
    versaoLabel,
    responsaveis,
    contatosCobranca,
    ppsDoJob,
    ppsPorItemId,
    // Decisão 259: as liberações de pagamentos atrasados do job.
    pagamentosAtrasados,
    // Decisão 236: o sócio que paga custos neste job (null fora da Ventura)
    // e os custos que ele pagou.
    socioDoJob,
    custosDoSocio,
    // Decisão 153: as PPs a emitir de cada item, fora do realizado.
    aEmitirPorItemId,
    // Decisão 152: os CNPJs tomadores da NF e o de cada empresa emissora.
    tomadoresDaNf,
    tomadorPorEmpresa,
    cnpjPadraoDaPP: cnpjPadraoDaPPDoJob,
    fornecedores,
    fornecedoresPorId,
    empresas,
    bvsPorItem,
    threadChat,
    naoLidas,
    threadChatPPs,
    naoLidasPPs,
    envioFaturamento,
    podeEnviarFaturamento,
    podeEnviarFaturamentoMensal,
    pagoSoPorSave,
    // Serviço Interno (decisão 105): lido do ORÇAMENTO, que é quem decide a
    // planilha — o financeiro não troca o job para dentro ou para fora dele
    // (`job_servico_e_categoria_seguem_a_planilha`).
    interno:
      (raw.orcamento as { servico?: { investimento_interno?: boolean } | null } | null)
        ?.servico?.investimento_interno === true,
    // Decisão 266: o job de pagamentos (do Interno, só o "não fatura").
    pagamentos: (raw as { de_pagamentos?: boolean }).de_pagamentos === true,
    // Decisão 287: a planilha tradicional da mídia — o planejado acompanha o
    // orçado (como no Interno) e os tipos são A, A · Repasse, B e D.
    midiaTradicional:
      (raw.orcamento as { planilha_midia?: string | null } | null)?.planilha_midia === "tradicional",
    portaisDoCliente,
    jobsDoProjeto,
    apresentacoesDoProjeto,
    abertoPorNome,
    etapasDoJob,
    competencias,
    // Qual fechamento este job usa — as telas que montam `versao` à mão
    // precisam dele para o card de Totais e para a barra de errata
    // (decisão 072).
    modeloPlanilha: planilha.modeloPlanilha,
    meses,
    envios,
    faturamentoMensal,
    totaisJob,
    custoPlanejadoJob,
    // A abertura da mídia, para o cabeçalho se dividir (decisão 275).
    aberturaMidia,
    custoRealizadoJob,
    bvPlanejadoJob,
    bvRealizadoJob,
    fechamento,
    // Quem pode enviar para encerramento (matriz `jobs.encerrar`). O
    // servidor confere de novo em `encerrarJob`.
    podeEncerrar: pode(session.activeRole, "jobs.encerrar"),
    // Exportar a planilha interna do job (decisão 088): quem vê a tela
    // exporta. O freelancer, que só tem `jobs.ver_restrito`, fica de fora,
    // e a rota confere de novo.
    podeExportarInterna: pode(session.activeRole, "jobs.ver"),
    faturamentoEnvioUnico,
    faturamentoCompleto,
    internacional: planilha.internacional,
    moedaEstrangeira: planilha.moedaEstrangeira,
    podeEditarRealizado,
    podeAcoesPlanilha,
    // Save (decisão 099, revista em 24/09/2026): gerar, consumir, retirar e
    // cancelar pedido é do administrador ou de QUALQUER GP, e o produtor
    // fica de fora. O banco confere de novo (`save_pode_mexer_no_job`).
    podeMexerNoSave: pode(session.activeRole, "jobs.consumir_save"),
    podeGerarPP,
    podeCadastrarFornecedor,
    podeEditarFornecedor,
    podeEnviarPP,
    // O PAPEL que envia PP (decisão 136), sem olhar o estado do job: é o
    // que separa o produtor (gera, não envia, cancela só a não enviada) do
    // GP. `podeEnviarPP` acima soma a isso a abertura do job.
    papelEnviaPP: enviaPP,
    // Corrigir a NF da PP em avaliação sem aprovar (revisão da decisão 152);
    // com a chave, o Produtor Responsável também (decisão 174).
    papelCorrigeNf: corrigeNfNoJob(session.activeRole, session.profile.id, {
      produtor_id: job.produtor_id,
      produtor_envia_pp: job.produtor_envia_pp,
      enviam_pela_equipe: enviamPelaEquipe,
    }),
    podeConfirmarBv,
    podeAnexarDocumentosDaMidia,
    ppsQuePossoPrestarContas,
    // Errata (decisão 159): o GP e o administrador registram — mandam ao
    // financeiro; o produtor prepara e deixa a errata pronta para envio. O
    // status do job a seção confere (`jobAceitaAcoesPlanilha`).
    papelNaErrata: pode(session.activeRole, "jobs.criar_errata")
      ? ("registra" as const)
      : pode(session.activeRole, "jobs.preparar_errata")
        ? ("prepara" as const)
        : null,
    errataPronta,
    // Decisão 333: as devoluções de errata, e a que espera a correção.
    devolucoesDaErrata: devolucoesDaErrata.todas,
    devolucaoPendente: devolucoesDaErrata.pendente,
    savesDaDevolucao: devolucoesDaErrata.savesCancelados,
    // Decisão 295: a rejeição do envio para faturamento ainda não dispensada
    // pelo usuário atual. `null` quando não há rejeição ou já foi dispensada.
    envioRejeicao,
  };
}
