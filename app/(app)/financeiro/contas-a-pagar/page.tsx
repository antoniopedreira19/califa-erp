import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import { redirect } from "next/navigation";
import { Wallet } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { PageHeader } from "@/components/ui/page-header";
import { createClient } from "@/lib/supabase/server";
import { pode } from "@/lib/permissoes";
import { listarConversasPPs } from "@/lib/data/chat-pps-conversas";
import { COLUNAS_DE_PAGAMENTO } from "@/lib/data/foto-pagamento-da-pp";
import { carregarFiscalDaAprovacaoPP } from "@/lib/fiscal/aprovacao-da-pp";
import { ChatPPsProvider } from "./chat/chat-pps-provider";
import { PedidosCompraList, type PPRow, type PPParaContagem } from "./pedidos-compra-list";
import { ContagemNosSeletoresProvider } from "@/components/ui/contagem-nos-seletores";
import { ContasPagarTabs } from "./contas-pagar-tabs";
import { lerTab } from "./contas-pagar-tab-url";
import { TitulosPagarList } from "./titulos-pagar-list";
import { carregarVisoes } from "./visao/carregar";
import { TELA_BASE, TELA_TITULOS } from "./visao/modelo";
import { BaseCompletaList } from "./base-completa-list";
import { montarDadosDaRemessa } from "./titulos-da-remessa";
import { carregarExtrasDaPlanilha } from "@/lib/data/planilha-de-titulos";
import { carregarFaturasNaBaixa } from "@/lib/data/faturas-na-baixa";
import { somaDias } from "@/lib/financeiro/planilha-de-titulos";
import { idsDaPlanilha } from "../conciliacao/linhas-da-aba";
import {
  ORIGENS_DA_BAIXA_A_PAGAR,
  ORIGENS_DO_ESTORNO_A_PAGAR,
  SELECT_AVULSA_A_PAGAR,
  SELECT_BAIXA_A_PAGAR,
  SELECT_DESEMBOLSO_DO_TITULO,
  SELECT_DEVOLUCAO_DE_VERBA,
  SELECT_FATURA_DO_TITULO,
  SELECT_ITEM_EM_REMESSA,
  SELECT_PP_DO_FINANCEIRO,
  mapearPPsDoFinanceiro,
  montarTitulosAPagar,
} from "./dados-dos-titulos";
import { SELECT_ESTORNO_DE_BAIXA } from "@/lib/data/estornos-de-baixa";
import { mapearUltimasRetencoes } from "@/lib/data/baixas-do-documento";
import { CartaoTab, type CartaoDaCapa, type FaturaTela } from "./cartao-tab";
import {
  carregarExtratoDaFatura,
  type StatusFatura,
} from "@/lib/data/fatura-cartao-extrato";
import {
  chaveCompetencia,
  competenciaAtual,
  competenciaDaData,
  lerCompetencia,
} from "@/lib/cartoes/competencia";
import type { FaturaDoHistorico } from "@/lib/historico-cartoes/lancamento";
import { historicoPorCartao } from "@/lib/historico-cartoes/no-cartao";
import type { FaturaDoCartao } from "./fechar-fatura-dialog";
import { RecorrentesList } from "./recorrentes-list";
import { carregarRecorrencias } from "./recorrencias/carregar";
import { DesembolsosContasPagarList } from "./desembolsos-list";
import { carregarPedidosDeDesembolso, carregarTomadores } from "@/app/(app)/financeiro/desembolsos/dados";
import { PeopleList } from "./people-list";
import type { PeopleAprovarItem } from "@/lib/types";
import { carregarColaboradoresPagamento } from "@/lib/financeiro/colaboradores-pagamento";
import { ExportarRemessaCnabDialog } from "./remessa-cnab-dialog";
import type {
  PlanoContaTipo,
  PlanoContaSubtipo,
  ContaBancaria,
  BandeiraCartao,
} from "@/lib/types";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";
import { lerRecorte } from "@/lib/financeiro/resumo";
import { todasAsLinhas } from "@/lib/supabase/todas-as-linhas";
import { faturamentoPorJob } from "@/lib/data/faturamento-por-job";

export const dynamic = "force-dynamic";
// A IA lê as NFs da folha quando a revisão abre (decisões 311 e 322).
export const maxDuration = 60;

// TODO: filtro=pps_em_avaliacao — join com pedidos_compra ainda nao implementado
// TODO: filtro=faturas_cartao — precisa distinguir origem; implementar em fase 2

export default async function PedidosCompraFinanceiroPage({
  searchParams,
}: {
  searchParams?: {
    filtro?: string;
    empresa?: string;
    /** Aba Cartão (decisão 093, entrega 2): `tab=cartao`, o cartão e a
     *  competência `AAAA-MM` da fatura em tela. */
    tab?: string;
    cartao?: string;
    competencia?: string;
    /** `historico=1`: a aba Cartão no histórico da planilha (decisão 316). */
    historico?: string;
    /** O pedido de desembolso que a aba Desembolsos abre (decisão 264). */
    abrir?: string;
    /** A recorrência que a aba Recorrências abre no pop-up (decisão 272). */
    rec?: string;
    /** O recorte de um número do Resumo da Central (decisão 315). */
    vence?: string;
    grupo?: string;
    titulo?: string;
  };
}) {
  const session = await requireSession();

  const empresaFiltroIds: string[] =
    typeof searchParams?.empresa === "string" && searchParams.empresa.length > 0
      ? searchParams.empresa.split(",").filter((id) => id.length > 0)
      : session.activeEmpresas.map((e) => e.id);

  const activeEmpresasEfetivas =
    empresaFiltroIds.length > 0
      ? session.empresas.filter((e) => empresaFiltroIds.includes(e.id))
      : [];
  /** As empresas do seletor que a página não carrega (as não marcadas). */
  const empresasDeFora =
    empresaFiltroIds.length > 0
      ? session.empresasVisiveis.filter((e) => !empresaFiltroIds.includes(e.id)).map((e) => e.id)
      : [];

  if (
    session.activeRole !== "administrador" &&
    session.activeRole !== "financeiro"
  ) {
    redirect("/home?reason=sem_permissao_financeira");
  }

  const supabase = createClient();

  // A aba Cartão com um cartão escolhido (decisão 093, entrega 2). O id é
  // conferido antes de entrar na consulta: `?cartao=qualquer-coisa` faria
  // o PostgREST recusar a query, e a tela abriria vazia sem dizer por quê.
  // Vale com qualquer `?tab=`: ao sair da aba Cartão os parâmetros ficam
  // na URL (093 §13), e um recarregamento devolve a fatura que estava
  // aberta. A consulta do extrato só roda quando eles existem.
  const cartaoSelId =
    searchParams?.cartao &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      searchParams.cartao,
    )
      ? searchParams.cartao
      : null;

  const [
    { data, error },
    contasRes,
    tiposRes,
    subtiposRes,
    ppsPendentesCountRes,
    avulsasRes,
    baixasRes,
    estornosRes,
    empresasRes,
    fornecedoresRes,
    clientesRes,
    recorrentesRes,
    recorrentesAtivasCountRes,
    regionaisRes,
    cartoesRes,
    desembolsosRes,
    desembolsosTitulosRes,
    devolucoesRes,
    conversasChatPPs,
    folhasRes,
    faturasDoCartaoSelRes,
    cnabAPagarRes,
    cnabColaboradoresRes,
    remessasItensRes,
    ultimasRetencoesRes,
    retencoesDaAprovacaoRes,
    retencoesDoAvulsoRes,
    faturasNaBaixa,
    faturamentoDosJobs,
    ppsDeOutrasEmpresasRes,
    tomadoresDosDesembolsos,
    // Paralelizadas no Promise.all principal (antes rodavam em série depois
    // do `await Promise.all`, somando 2 round-trips desnecessários).
    faturasAbertasRes,
    faturasFechadasPagasRes,
    jurosRes,
    visoesSalvas,
    historicoFaturasRes,
    visoesDaBase,
  ] = await Promise.all([
    // Página a página (15/11/2026): o PostgREST corta em 1.000 linhas sem
    // aviso, e com 1.045 PPs enviadas as 45 mais antigas sumiam da lista —
    // e os títulos delas, de Títulos a Pagar. Ver `todasAsLinhas`.
    todasAsLinhas((de, ate) => {
      let q = supabase
        .from("pedidos_compra")
        .select(SELECT_PP_DO_FINANCEIRO)
        .eq("tenant_id", session.activeTenant.id)
        // PP gerada ainda está no job, sem envio: o financeiro não a vê —
        // nem no chip "Todas" (02/09/2026, decisão 039).
        .neq("status", "gerada")
        // Nem a cancelada que nunca foi enviada (decisão 113): cancelar
        // tira a PP de `gerada`, e até 28/09/2026 ela aparecia em
        // "Canceladas". Cobre também a PP de job não aberto, que não pode
        // ser enviada.
        .not("enviada_financeiro_em", "is", null);
      if (empresaFiltroIds.length > 0) q = q.in("empresa_id", empresaFiltroIds);
      return q.order("created_at", { ascending: false }).order("id").range(de, ate);
    }),
    supabase
      .from("contas_bancarias")
      .select("*")
      .eq("tenant_id", session.activeTenant.id)
      .eq("ativo", true)
      .neq("tipo", "cartao_credito")
      .returns<ContaBancaria[]>(),
    supabase
      .from("plano_contas_tipos")
      .select("*")
      .eq("tenant_id", session.activeTenant.id)
      .eq("ativo", true)
      .order("codigo")
      .returns<PlanoContaTipo[]>(),
    supabase
      .from("plano_contas_subtipos")
      .select("*")
      .eq("tenant_id", session.activeTenant.id)
      .eq("ativo", true)
      .order("codigo")
      .returns<PlanoContaSubtipo[]>(),
    supabase
      .from("pedidos_compra")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", session.activeTenant.id)
      .eq("status", "em_avaliacao"),
    // Contas avulsas (todos os status) — viram títulos de origem AVULSO ou
    // RECORRÊNCIA na aba unificada, conforme `recorrente_id`.
    // Página a página (28/12/2026, decisão 255): com 1.352 avulsas, a leitura
    // única parava na milésima, em 23/12, e todo título a pagar de 2027
    // sumia da tela sem aviso. O `id` no fim desempata as páginas.
    todasAsLinhas((de, ate) => {
      const hoje = hojeEmSaoPauloIso();
      let q = supabase
        .from("contas_avulsas")
        .select(SELECT_AVULSA_A_PAGAR)
        .eq("tenant_id", session.activeTenant.id)
        // Recebimento avulso e rendimento também são contas avulsas, mas
        // são de Títulos a Receber (decisão 124).
        .is("tipo_entrada", null);
      // Filtro de aterrissagem: vencidas = data prevista passada e ainda não baixadas
      if (searchParams?.filtro === "vencidas") {
        q = q
          .lt("data_prevista_pagamento", hoje)
          .neq("status", "baixada");
      }
      if (empresaFiltroIds.length > 0) q = q.in("empresa_id", empresaFiltroIds);
      return q
        .order("data_prevista_pagamento", { ascending: true })
        .order("created_at", { ascending: false })
        .order("id")
        .range(de, ate);
    }),
    // As baixas registradas (decisão 125: parcela de PP e avulsa podem ter
    // várias), com conta, centro de custo e impostos retidos — o popup do
    // olho e o "falta R$ X" da linha. Da mais antiga para a mais nova: a
    // última de cada documento é a que a linha paga mostra. Página a página
    // (decisão 255, 15/11/2026): as baixas crescem com as PPs, e a que
    // ficasse depois da milésima deixaria o título pago como "a pagar".
    todasAsLinhas((de, ate) =>
      supabase
        .from("lancamentos_financeiros")
        .select(SELECT_BAIXA_A_PAGAR)
        .eq("tenant_id", session.activeTenant.id)
        .in("origem", ORIGENS_DA_BAIXA_A_PAGAR)
        .order("data_movimento", { ascending: true })
        .order("created_at", { ascending: true })
        .order("id")
        .range(de, ate),
    ),
    // Estornos das baixas (decisão 120): o popup do olho lista, e a linha
    // mostra "estornado R$ X". Página a página, pelo mesmo motivo.
    todasAsLinhas((de, ate) =>
      supabase
        .from("lancamentos_financeiros")
        .select(SELECT_ESTORNO_DE_BAIXA)
        .eq("tenant_id", session.activeTenant.id)
        .in("origem", ORIGENS_DO_ESTORNO_A_PAGAR)
        .not("estorno_de_lancamento_id", "is", null)
        .order("created_at")
        .order("id")
        .range(de, ate),
    ),
    // Empresas ativas (dropdown do drawer)
    supabase
      .from("empresas")
      .select("id, razao_social, nome_fantasia")
      .eq("tenant_id", session.activeTenant.id)
      .eq("ativo", true)
      .order("razao_social"),
    // Fornecedores ativos (dropdown)
    // Decisão 255: sem o corte de 1.000 linhas do PostgREST.
    todasAsLinhas((de, ate) =>
      supabase
        .from("fornecedores")
        // Os nove campos de pagamento entram para o asterisco da decisão
        // 067 (comparar a foto da PP com o cadastro de hoje) e, desde a
        // decisão 137, para a coluna "Dados de pagamento" da remessa — o
        // único lugar em que chave e conta vão ao cliente.
        .select(`id, nome, razao_social, cpf_cnpj, ${COLUNAS_DE_PAGAMENTO}`)
        .eq("tenant_id", session.activeTenant.id)
        .eq("status", "ativo")
        .order("nome")
        .order("id")
        .range(de, ate),
    ),
    // Clientes ativos (dropdown)
    supabase
      .from("clientes")
      .select("id, nome_fantasia, razao_social")
      .eq("tenant_id", session.activeTenant.id)
      .eq("status", "ativo")
      .order("nome_fantasia"),
    // Recorrências (todos os status), com os títulos, os documentos e o
    // status de cada título (decisão 272).
    carregarRecorrencias(supabase, session.activeTenant.id, empresaFiltroIds, hojeEmSaoPauloIso()),
    // Contagem de recorrências ativas
    (async () => {
      let q = supabase
        .from("contas_avulsas_recorrentes")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", session.activeTenant.id)
        .eq("ativo", true);
      if (empresaFiltroIds.length > 0) q = q.in("empresa_id", empresaFiltroIds);
      return q;
    })(),
    // Regionais (para o editor de rateio no drawer da avulsa)
    supabase
      .from("regionais")
      .select("id, nome, ativo, empresa_id")
      .eq("tenant_id", session.activeTenant.id)
      .order("nome"),
    // Cartões de crédito (para o drawer de conta avulsa e Task 10). Os inativos
    // vêm junto só para o histórico saber que o final é de um cartão encerrado.
    supabase
      .from("cartoes_credito")
      .select("id, nome, banco, bandeira, ultimos_4_digitos, dia_vencimento_fatura, dia_fechamento_fatura, finais_anteriores, ativo")
      .eq("tenant_id", session.activeTenant.id)
      .order("nome"),
    // Desembolsos — todos os pedidos para a aba de conferência (decisão
    // 264), com parcelas, rateio e comprovantes.
    carregarPedidosDeDesembolso(supabase, session.activeTenant.id, { empresaIds: empresaFiltroIds }),
    // Desembolsos para Títulos a Pagar — apenas aprovada|pago, com parcelas
    // embed. Query separada da de aprovação (Task 9) para não misturar filtros.
    (() => {
      let q = supabase
        .from("desembolsos")
        .select(SELECT_DESEMBOLSO_DO_TITULO)
        .eq("tenant_id", session.activeTenant.id)
        .in("status", ["aprovada", "pago"]);
      if (empresaFiltroIds.length > 0) q = q.in("empresa_id", empresaFiltroIds);
      return q.order("created_at", { ascending: false });
    })(),
    // Devoluções de verba de produção — todas (a_pagar + pagas), para a
    // aba Títulos a Pagar (Task 11). Fetch direto na tabela, sem view.
    supabase
      .from("pp_verba_devolucoes")
      .select(SELECT_DEVOLUCAO_DE_VERBA)
      .eq("tenant_id", session.activeTenant.id),
    // Caixa de entrada do chat de PPs (decisão 058): uma linha por job que
    // já mandou PP ao financeiro, com a última mensagem e as não lidas.
    // Entra no mesmo `Promise.all` de propósito — em série ela somaria
    // dois round-trips ao carregamento da tela mais pesada do sistema.
    listarConversasPPs(supabase, session.activeTenant.id),
    // Aba People: todos os pagamentos aguardando ação do financeiro
    // (folha mensal, férias, abono, 13°) com status=enviada a partir de 202610.
    // A view já filtra e inclui o status da NF — fonte única da aba.
    (() => {
      let q = supabase
        .from("vw_people_aprovar_financeiro")
        .select("*")
        .order("competencia_ano", { ascending: false })
        .order("competencia_mes", { ascending: false });
      if (empresaFiltroIds.length > 0) {
        // A view não tem empresa_id diretamente; filtramos por tenant apenas.
        // Filtro de empresa é visual na aba quando necessário.
      }
      return q.eq("tenant_id", session.activeTenant.id);
    })(),
    // Aba Cartão com cartão escolhido: TODAS as faturas dele, de qualquer
    // status, para o calendário e as setas de competência. Fora dela, a
    // consulta nem sai.
    cartaoSelId
      ? supabase
          .from("faturas_cartao")
          .select("id, codigo, competencia_fechamento, data_vencimento, status, valor_cobrado")
          .eq("tenant_id", session.activeTenant.id)
          .eq("cartao_credito_id", cartaoSelId)
          .order("competencia_fechamento", { ascending: true })
      : Promise.resolve({ data: null, error: null }),
    // CNAB: títulos a pagar (saída) via vw_a_pagar — pra o Dialog de remessa.
    // Página a página (decisão 255, 15/11/2026): o título depois do milésimo
    // sumiria da remessa sem aviso. `origem_tipo` + `origem_id` é a chave.
    todasAsLinhas((de, ate) =>
      supabase
        .from("vw_a_pagar")
        .select("origem_tipo, origem_id, descricao, valor, fornecedor_id, colaborador_id")
        .eq("tenant_id", session.activeTenant.id)
        .eq("natureza", "saida")
        .order("origem_tipo")
        .order("origem_id")
        .range(de, ate),
    ),
    // Colaboradores como o financeiro enxerga (decisão 132): nome,
    // contratação e pagamento, pelo RPC — serve à aba de folha e ao
    // diálogo da remessa. Inclui inativos: a última folha de quem saiu
    // também se paga.
    carregarColaboradoresPagamento(supabase, session.activeTenant.id),
    // O que já foi para uma remessa CNAB: só aceita a baixa do que falta,
    // sem retenção (interino da D15, decisão 125). Tabela pequena.
    supabase
      .from("cnab_remessas_itens")
      // Remessa cancelada não trava mais o título (01/10/2026, como a
      // `_documento_em_remessa` do banco).
      .select(SELECT_ITEM_EM_REMESSA)
      .eq("tenant_id", session.activeTenant.id)
      .neq("remessa.status", "cancelado"),
    // As alíquotas da última retenção de cada fornecedor, para o "Repetir
    // as alíquotas" da baixa (decisão 125, D6 2a).
    supabase
      .from("vw_retencao_mais_recente")
      .select("natureza, parte_id, referencia, data_movimento, aliquotas")
      .eq("tenant_id", session.activeTenant.id)
      .eq("natureza", "saida"),
    // As retenções da aprovação das PPs (decisão 145): o diálogo da remessa
    // mostra o líquido que o arquivo paga. Tabela pequena.
    supabase
      .from("pedidos_compra_retencoes")
      .select("pedido_compra_id, imposto, aliquota")
      .eq("tenant_id", session.activeTenant.id),
    // Decisão 286: a do lançamento avulso (com o ajuste sem NF). Tabela pequena.
    supabase
      .from("contas_avulsas_retencoes")
      .select("conta_avulsa_id, imposto, aliquota")
      .eq("tenant_id", session.activeTenant.id),
    // As faturas recentes dos cartões, para o campo Fatura da baixa no
    // cartão (decisão 197).
    carregarFaturasNaBaixa(supabase, session.activeTenant.id, hojeEmSaoPauloIso()),
    // Decisão 257: onde o job de cada PP está na esteira do faturamento — a
    // mesma leitura de Visualizar Jobs. Leituras rasas do tenant inteiro, no
    // mesmo `Promise.all` (pelos jobs das PPs seria uma rodada a mais). Se
    // falhar, a coluna mostra "—" e a tela abre.
    faturamentoPorJob(session.activeTenant.id, hojeEmSaoPauloIso()).catch((e: Error) => {
      console.error("[financeiro.pp.faturamento_do_job]", e.message);
      return null;
    }),
    // O seletor de empresas mostra quantas PPs cada empresa tem no chip
    // escolhido (16/11/2026). A página só carrega as PPs das empresas
    // marcadas; das outras, só o que a contagem precisa (status, regional e
    // a prestação em avaliação), com os mesmos filtros da lista. Com todas
    // marcadas, nada a ler.
    empresasDeFora.length === 0
      ? Promise.resolve({ data: [] as unknown[], error: null })
      : todasAsLinhas((de, ate) =>
          supabase
            .from("pedidos_compra")
            .select("id, empresa_id, status, job:jobs(regional_id), prestacao:pp_verba_prestacoes!pp_verba_prestacoes_pedido_compra_id_fkey(status)")
            .eq("tenant_id", session.activeTenant.id)
            .neq("status", "gerada")
            .not("enviada_financeiro_em", "is", null)
            .in("empresa_id", empresasDeFora)
            .order("id")
            .range(de, ate),
        ),
    // Os CNPJs tomadores, para a tela do desembolso mostrar o da NF (decisão 264).
    carregarTomadores(supabase, session.activeTenant.id),
    // Faturas abertas+fechadas: entram no Promise.all principal pra sair da
    // fila sequencial. Embed é pesado (3 tabelas aninhadas) mas o tenant
    // tem poucas faturas vivas — a dor estava no serial, não no volume.
    supabase
      .from("faturas_cartao")
      .select(
        "id, codigo, cartao_credito_id, competencia_fechamento, data_vencimento, " +
          "status, valor_cobrado, itens:contas_avulsas(valor, status, natureza), " +
          "cartao:cartoes_credito!inner(empresa_id), " +
          "parcelas_pp:pedidos_compra_parcelas(valor, pago_em), " +
          "lancamentos:lancamentos_financeiros!fatura_cartao_id(valor, natureza, papel_na_fatura)",
      )
      .eq("tenant_id", session.activeTenant.id)
      .in("status", ["aberta", "fechada"])
      .order("competencia_fechamento", { ascending: true }),
    // Faturas fechadas+pagas: viram títulos em Títulos a Pagar.
    supabase
      .from("faturas_cartao")
      .select(SELECT_FATURA_DO_TITULO)
      .eq("tenant_id", session.activeTenant.id)
      .in("status", ["fechada", "paga"]),
    // Os juros e multa pendurados nas baixas (decisão 290), para a coluna da
    // visão. São poucos: só a baixa paga com atraso tem.
    todasAsLinhas((de, ate) =>
      supabase
        .from("lancamentos_financeiros")
        .select("id, valor, juros_de_lancamento_id")
        .eq("tenant_id", session.activeTenant.id)
        .not("juros_de_lancamento_id", "is", null)
        .order("id")
        .range(de, ate),
    ),
    // As visões salvas de quem está na tela (decisão 328).
    carregarVisoes(supabase, session.activeTenant.id, session.profile.id, TELA_TITULOS),
    // As faturas da planilha de cartões, só os totais por mês (decisão 334):
    // umas 230 linhas somadas no banco. Os lançamentos vêm pela rota.
    supabase.rpc("historico_cartoes_faturas", { p_tenant_id: session.activeTenant.id }),
    // As visões da Base Completa (decisão 355): os lançamentos dela só vêm
    // quando a aba abre (`carregarBaseCompleta`).
    carregarVisoes(supabase, session.activeTenant.id, session.profile.id, TELA_BASE),
  ]);

  if (error) console.error("[financeiro.pp.list]", error.message);
  if (avulsasRes.error) console.error("[financeiro.avulsas.list]", avulsasRes.error.message);
  if (baixasRes.error) console.error("[financeiro.baixas.list]", baixasRes.error.message);
  if (remessasItensRes.error) console.error("[financeiro.remessas_itens]", remessasItensRes.error.message);
  if (ultimasRetencoesRes.error) console.error("[financeiro.ultimas_retencoes]", ultimasRetencoesRes.error.message);
  if (retencoesDaAprovacaoRes.error) console.error("[financeiro.retencoes_da_aprovacao]", retencoesDaAprovacaoRes.error.message);
  if (retencoesDoAvulsoRes.error) console.error("[financeiro.retencoes_do_avulso]", retencoesDoAvulsoRes.error.message);
  if (recorrentesRes.erro) console.error("[financeiro.recorrentes.list]", recorrentesRes.erro);
  if (cartoesRes.error) console.error("[financeiro.cartoes.list]", cartoesRes.error.message);
  if (desembolsosTitulosRes.error) console.error("[financeiro.desembolsos_titulos.list]", desembolsosTitulosRes.error.message);
  if (jurosRes.error) console.error("[financeiro.juros.list]", jurosRes.error.message);
  if (devolucoesRes.error) console.error("[financeiro.devolucoes.list]", devolucoesRes.error.message);
  if (ppsDeOutrasEmpresasRes.error) console.error("[financeiro.pp.contagem_outras_empresas]", ppsDeOutrasEmpresasRes.error.message);


  // As PPs na forma da tela. O mapeamento (com o asterisco da decisão 067)
  // mora em `dados-dos-titulos.ts` desde 02/10/2026, junto com a montagem
  // dos títulos, que parte dele.
  // Decisão 257: o faturamento do job entra aqui, só na lista de PPs. Job
  // que não aparece na esteira não tem entrada e é "Aguardando envio" (a
  // regra escrita em `faturamentoPorJob`).
  // As PPs das empresas não marcadas, só para as contagens do seletor.
  const um = <T,>(x: T | T[] | null | undefined): T | null => (Array.isArray(x) ? (x[0] ?? null) : (x ?? null));
  const ppsDeOutrasEmpresas: PPParaContagem[] = (
    (ppsDeOutrasEmpresasRes.data ?? []) as Array<{
      empresa_id: string;
      status: PPParaContagem["status"];
      job: { regional_id: string | null } | Array<{ regional_id: string | null }> | null;
      prestacao: { status: string } | Array<{ status: string }> | null;
    }>
  ).map((r) => ({
    empresa_id: r.empresa_id,
    status: r.status,
    regional_id: um(r.job)?.regional_id ?? null,
    prestacao_em_avaliacao: um(r.prestacao)?.status === "em_avaliacao",
  }));

  const rows: PPRow[] = mapearPPsDoFinanceiro(data, fornecedoresRes.data).map((r) => ({
    ...r,
    job_faturamento: faturamentoDosJobs
      ? (faturamentoDosJobs.get(r.job_id)?.situacao ?? "aguardando_envio")
      : null,
  }));

  // As PPs em avaliação com NF anexada abrem as seções novas da aprovação
  // (módulo fiscal). O que elas leem — cadastro de impostos e última
  // retenção do fornecedor — sai agora e corre junto das leituras do
  // cartão abaixo; a página só espera no fim.
  const fiscalDaAprovacaoPromise = carregarFiscalDaAprovacaoPP(
    supabase,
    session.activeTenant.id,
    rows.filter((r) => r.status === "em_avaliacao" && r.notas_fiscais !== null),
  );

  // As alíquotas da última retenção de cada fornecedor, para o "Repetir
  // as alíquotas" da baixa (decisão 125, D6 2a).
  const ultimasRetencoes = mapearUltimasRetencoes(ultimasRetencoesRes.data);

  // ---- Faturas ABERTAS, para o fechamento na aba Cartão ----
  //
  // A soma vem dos ITENS que apontam para a fatura, e não de uma coluna
  // guardada: enquanto a fatura está aberta o time ainda lança e remaneja,
  // e um total gravado envelheceria a cada mexida. A query entrou no
  // Promise.all principal — só montamos o shape aqui.
  const faturasDoCartao: FaturaDoCartao[] = (
    (faturasAbertasRes.data ?? []) as any[]
  ).map((f) => {
    const todos = (f.itens ?? []) as Array<{
      valor: number;
      status: string;
      natureza: "entrada" | "saida";
    }>;
    const ppTodas = (f.parcelas_pp ?? []) as Array<{
      valor: number;
      pago_em: string | null;
    }>;
    // Os itens que já são lançamento (confirmados na baixa, estornos de
    // compra, ajustes de um fechamento anterior). Assinados: estorno é
    // entrada e abate.
    const lancs = ((f.lancamentos ?? []) as Array<{
      valor: number;
      natureza: "entrada" | "saida";
      papel_na_fatura: string | null;
    }>).filter((l) => l.papel_na_fatura === "item" || l.papel_na_fatura === "ajuste");
    const somaLancs = lancs.reduce(
      (s, l) => s + (l.natureza === "entrada" ? -Number(l.valor ?? 0) : Number(l.valor ?? 0)),
      0,
    );
    // Na aberta os itens estão em "aprovada" (e a parcela de PP com
    // pago_em nulo); na fechada os dois já viraram lançamento. Contar só
    // os abertos numa fatura fechada daria zero itens e zero reais.
    const fechada = f.status === "fechada";
    const itens = fechada
      ? todos
      : todos.filter((i) => i.status === "aprovada");
    const parcelasPP = fechada
      ? ppTodas
      : ppTodas.filter((p) => p.pago_em === null);
    return {
      id: f.id,
      codigo: f.codigo,
      cartao_credito_id: f.cartao_credito_id,
      empresa_id: f.cartao?.empresa_id ?? null,
      competencia_fechamento: f.competencia_fechamento,
      data_vencimento: f.data_vencimento,
      // Com sinal: o estorno é 'entrada' e ABATE a fatura. Somar tudo
      // como positivo inflaria o total e faria o fechamento pedir um
      // ajuste que não existe (29/08/2026). Na fechada quem manda é o
      // valor cobrado, que já embute o ajuste.
      // Aberta: o que já é lançamento + o legado ainda pendente (avulsa
      // aprovada e parcela sem pago_em, roteadas antes da 093). Fechada:
      // o valor cobrado, que já embute o ajuste.
      soma_itens: fechada
        ? Number(f.valor_cobrado ?? 0)
        : somaLancs +
          itens.reduce(
            (s, i) =>
              s +
              (i.natureza === "entrada"
                ? -Number(i.valor ?? 0)
                : Number(i.valor ?? 0)),
            0,
          ) +
          // Parcela de PP é sempre saída: não há estorno de PP no cartão
          // (decidido em 29/08/2026).
          parcelasPP.reduce((s, p) => s + Number(p.valor ?? 0), 0),
      qtd_itens: (fechada ? 0 : lancs.length) + itens.length + parcelasPP.length,
      status: f.status as "aberta" | "fechada",
    };
  });

  // ---- Faturas de cartão FECHADAS ----
  //
  // A fatura desce para Títulos a Pagar como UM título. Os itens de dentro
  // dela nunca aparecem aqui: seriam dezenas de linhas para uma única
  // baixa, e é exatamente isso que a aba Cartão existe para evitar
  // (28/08/2026).
  //
  // Só fechada e paga: a fatura ABERTA ainda recebe compra, e não faz
  // sentido oferecer baixa de um valor que ainda vai mudar. A query
  // entrou no Promise.all principal.
  const faturasRes = { data: faturasFechadasPagasRes.data };
  if (faturasFechadasPagasRes.error) {
    console.error("[contas-a-pagar.faturas-cartao]", faturasFechadasPagasRes.error.message);
  }

  // Títulos a pagar — a visão unificada (PP, avulso, recorrência, folha,
  // desembolso, estorno de verba e fatura de cartão). A montagem mora em
  // `dados-dos-titulos.ts` desde 02/10/2026: a aba Títulos da conciliação
  // monta os mesmos títulos com ela.
  const titulos = montarTitulosAPagar({
    pps: rows,
    avulsas: avulsasRes.data,
    baixas: baixasRes.data,
    estornos: estornosRes.data,
    desembolsos: desembolsosTitulosRes.data,
    devolucoes: devolucoesRes.data,
    faturas: faturasRes.data,
    remessasItens: remessasItensRes.data,
    tipos: tiposRes.data,
    subtipos: subtiposRes.data,
    juros: jurosRes.data,
  });

  // Aba "Cartão" — TODOS os títulos de cartão (a pagar + pagos). O filtro
  // de status é interno na lista, padrão "a pagar".
  const titulosCartao = titulos.filter(
    (t) => t.forma_pagamento === "cartao_credito",
  );
  // Badge da aba (093 §13): o que espera o financeiro no cartão é FECHAR a
  // fatura cujo dia de fechamento já passou — não o legado "a pagar", que
  // tende a zero desde a 093. Mesmo critério dos outros badges: pendência
  // de ação, não volume.
  // Fuso da casa: o servidor roda em UTC e, depois das 21h, o "hoje" dele
  // já é amanhã — a fatura que fecha hoje contaria como vencida.
  const hojeISO = hojeEmSaoPauloIso();
  const titulosCartaoCount = faturasDoCartao.filter(
    (f) => f.status === "aberta" && f.competencia_fechamento < hojeISO,
  ).length;

  // Aba "Títulos a Pagar" — os não-cartão (a pagar + pagos recentes). Filtro
  // de status também é interno, padrão "a pagar".
  //
  // 18/12/2026 (perf fase 2.2): a aba só carrega pagos dos últimos 90 dias.
  // O histórico antigo vai pra rota /financeiro/contas-a-pagar/historico (a
  // criar). O filtro "Pagos" da planilha continua funcionando, mas sobre o
  // recorte recente — que é o que o conciliador usa no dia a dia.
  // `titulosNaoCartao` (dataset inteiro) segue alimentando `idsDaLista` abaixo
  // porque o rateio/retenção/items precisam dos pagos antigos presentes em
  // `titulosNaoCartao` (ex: fatura de cartão paga há 180 dias que ainda é
  // lida na planilha de títulos).
  const titulosNaoCartao = titulos.filter(
    (t) => t.forma_pagamento !== "cartao_credito",
  );
  const titulosAPagarCount = titulosNaoCartao.filter((t) => t.status === "a_pagar").length;
  const cortePagosRecentes = somaDias(hojeISO, -90);
  const titulosNaoCartaoVisiveis = titulosNaoCartao.filter(
    (t) => t.status !== "pago" || !t.pago_em || t.pago_em >= cortePagosRecentes,
  );

  // A planilha de títulos (decisão 195): o pago no cartão fica na lista como
  // "No cartão", e a regional, a retenção da aprovação e os itens da fatura
  // são lidos à parte — a leitura começa já e corre junto das que vêm abaixo.
  const pagosNoCartao = titulosCartao.filter((t) => t.status === "pago");
  const idsDaLista = idsDaPlanilha([...titulosNaoCartao, ...pagosNoCartao], []);
  // Os itens da fatura: das que esperam baixa e das pagas há até 180 dias.
  const corteDasFaturas = somaDias(hojeISO, -180);
  idsDaLista.faturas = titulosNaoCartao
    .filter((t) => t.origem === "fatura_cartao" && (t.status === "a_pagar" || (t.data_pagamento ?? "") >= corteDasFaturas))
    .map((t) => t.id);
  const extrasDaPlanilha = carregarExtrasDaPlanilha(supabase, session.activeTenant.id, idsDaLista);

  // Listas para os dropdowns do drawer de conta avulsa
  const empresasList = (empresasRes.data ?? []).map((e: { id: string; razao_social: string | null; nome_fantasia: string | null }) => ({
    id: e.id,
    nome: e.razao_social ?? e.nome_fantasia ?? "",
  }));
  // `cpf_cnpj` vai para a tela (é a segunda linha da opção e a chave de
  // busca do campo, decisão 067). Os nove campos de pagamento NÃO vão —
  // eles ficam no servidor, alimentando só o cálculo do asterisco.
  const fornecedoresList = (fornecedoresRes.data ?? []).map((f: { id: string; nome: string; razao_social: string | null; cpf_cnpj: string | null }) => ({
    id: f.id,
    nome: f.razao_social ?? f.nome,
    cpf_cnpj: f.cpf_cnpj,
  }));
  const clientesList = (clientesRes.data ?? []).map((c: { id: string; nome_fantasia: string | null; razao_social: string | null }) => ({
    id: c.id,
    nome: c.razao_social ?? c.nome_fantasia ?? "",
  }));

  const regionaisList = (regionaisRes.data ?? []).map(
    (r: { id: string; nome: string; ativo: boolean; empresa_id: string }) => ({
      id: r.id,
      nome: r.nome,
      ativo: r.ativo,
      empresa_id: r.empresa_id,
    }),
  );

  // -------------------------------------------------------------------
  // Desembolsos — os pedidos já montados (decisão 264)
  // -------------------------------------------------------------------

  const desembolsosRows = desembolsosRes;

  const desembolsosPendentesCount = desembolsosRows.filter(
    (d) => d.status === "em_avaliacao",
  ).length;

  const cartoesAtivos = (cartoesRes.data ?? []).filter((c: { ativo: boolean }) => c.ativo);
  const cartoesList = cartoesAtivos.map(
    (c: {
      id: string;
      nome: string;
      banco: string;
      bandeira: string;
      ultimos_4_digitos: string;
      dia_vencimento_fatura: number;
      dia_fechamento_fatura: number | null;
    }) => ({
      id: c.id,
      nome: c.nome,
      banco: c.banco,
      // O PostgREST retorna o enum como string — a coluna é do tipo
      // `bandeira_cartao` que corresponde a `BandeiraCartao` no TS.
      bandeira: c.bandeira as BandeiraCartao,
      ultimos_4_digitos: c.ultimos_4_digitos,
      dia_vencimento_fatura: c.dia_vencimento_fatura,
      dia_fechamento_fatura: c.dia_fechamento_fatura ?? null,
    }),
  );

  // -------------------------------------------------------------------
  // Aba People — mapeamento da view vw_people_aprovar_financeiro
  // -------------------------------------------------------------------
  const peopleItems = ((folhasRes.data ?? []) as PeopleAprovarItem[]);

  // Alocações de todas as linhas da aba People: o drawer precisa delas para
  // o editor de rateio. Linhas sem alocação (férias sem região) ficam com [].
  const peopleLineIds = peopleItems.map((i) => i.linha_id);

  let alocacoesPorFolha = new Map<
    string,
    {
      id: string;
      empresa_id: string;
      regional_id: string;
      percentual: string;
      empresa_nome: string;
      regional_nome: string;
      usa_rateio_empresa: boolean;
    }[]
  >();
  if (peopleLineIds.length > 0) {
    // Busca o pacote vigente de cada colaborador pra saber quais (colab,
    // empresa) estão em "rateio da empresa" (Hub). Isso enriquece cada
    // linha de folhas_pagamento_alocacoes com a flag correspondente, pra
    // a aba People colapsar N regionais numa pílula "Hub".
    const peopleColabIds = Array.from(
      new Set(peopleItems.map((i) => i.colaborador_id)),
    );
    // As duas queries de People (pacote vigente + alocações da folha)
    // rodam em paralelo — são independentes.
    const [pacotesRes, alocRes] = await Promise.all([
      peopleColabIds.length > 0
        ? supabase
            .from("colaboradores_alocacoes")
            .select(
              "colaborador_id, itens:colaboradores_alocacoes_itens(empresa_id, usa_rateio_empresa)",
            )
            .eq("tenant_id", session.activeTenant.id)
            .in("colaborador_id", peopleColabIds)
            .is("data_fim", null)
        : Promise.resolve({ data: [] as any[] | null }),
      // Sem embed de empresas/regionais: a lista completa dos dois ja vem
      // em empresasRes e regionaisRes no Promise.all principal. Resolvo o
      // nome em memoria depois com dois Maps — payload do PostgREST fica
      // bem menor e sem dois joins extras.
      supabase
        .from("folhas_pagamento_alocacoes")
        .select("id, folha_id, empresa_id, regional_id, percentual")
        .eq("tenant_id", session.activeTenant.id)
        .in("folha_id", peopleLineIds),
    ]);
    const rateioEmpresaKeys = new Set<string>();
    for (const p of ((pacotesRes.data ?? []) as any[])) {
      for (const i of (p.itens ?? []) as { empresa_id: string; usa_rateio_empresa: boolean }[]) {
        if (i.usa_rateio_empresa) {
          rateioEmpresaKeys.add(`${p.colaborador_id}|${i.empresa_id}`);
        }
      }
    }
    // Index auxiliar: folha_id → colaborador_id. Precisamos pra cruzar
    // a alocação (que só sabe empresa_id) com o pacote do colaborador.
    const colabPorFolha = new Map<string, string>();
    for (const i of peopleItems) {
      colabPorFolha.set(i.linha_id, i.colaborador_id);
    }
    // Lookup de nome por id — substitui os embeds removidos acima.
    const empresaNomePorId = new Map<string, string>();
    for (const e of (empresasRes.data ?? []) as Array<{
      id: string;
      nome_fantasia: string | null;
      razao_social: string | null;
    }>) {
      empresaNomePorId.set(e.id, e.nome_fantasia ?? e.razao_social ?? "");
    }
    const regionalNomePorId = new Map<string, string>();
    for (const r of (regionaisRes.data ?? []) as Array<{
      id: string;
      nome: string;
    }>) {
      regionalNomePorId.set(r.id, r.nome);
    }

    for (const a of ((alocRes.data ?? []) as any[])) {
      const colabId = colabPorFolha.get(a.folha_id);
      const usaRateio = colabId
        ? rateioEmpresaKeys.has(`${colabId}|${a.empresa_id}`)
        : false;
      const lista = alocacoesPorFolha.get(a.folha_id) ?? [];
      lista.push({
        id: a.id,
        empresa_id: a.empresa_id,
        regional_id: a.regional_id,
        percentual: String(a.percentual),
        empresa_nome: empresaNomePorId.get(a.empresa_id) ?? "",
        regional_nome: regionalNomePorId.get(a.regional_id) ?? "",
        usa_rateio_empresa: usaRateio,
      });
      alocacoesPorFolha.set(a.folha_id, lista);
    }
  }

  const empresasParaPeople = (empresasRes.data ?? []).map(
    (e: { id: string; nome_fantasia: string | null; razao_social: string | null }) => ({
      id: e.id,
      nome_fantasia: e.nome_fantasia ?? e.razao_social ?? "",
    }),
  );
  const regionaisParaPeople = (regionaisRes.data ?? []).map(
    (r: { id: string; nome: string; empresa_id: string }) => ({
      id: r.id,
      nome: r.nome,
      empresa_id: r.empresa_id,
    }),
  );
  // ---- Aba Cartão (decisão 093, entrega 2) ----
  //
  // A capa: um card por cartão ativo com a fatura EM CURSO — a aberta mais
  // antiga (é a que o financeiro fecha primeiro; `faturasDoCartao` já vem
  // nessa ordem), senão a fechada que espera baixa. A soma é a mesma da
  // faixa que o fechamento usa.
  const capa: CartaoDaCapa[] = cartoesList.map((cartao) => {
    const minhas = faturasDoCartao.filter((f) => f.cartao_credito_id === cartao.id);
    const emCurso =
      minhas.find((f) => f.status === "aberta") ??
      minhas.find((f) => f.status === "fechada") ??
      null;
    return {
      cartao,
      emCurso: emCurso
        ? {
            id: emCurso.id,
            codigo: emCurso.codigo,
            competencia: chaveCompetencia(competenciaDaData(emCurso.competencia_fechamento)),
            status: emCurso.status,
            total: emCurso.soma_itens,
            qtd_itens: emCurso.qtd_itens,
            fecha: emCurso.competencia_fechamento,
            vence: emCurso.data_vencimento,
          }
        : null,
    };
  });

  if (historicoFaturasRes.error) console.error("[contas-a-pagar.historico-cartoes]", historicoFaturasRes.error.message);
  const historicoDosCartoes = historicoPorCartao(
    cartoesAtivos as Array<{ id: string; ultimos_4_digitos: string; finais_anteriores: string[] }>,
    (historicoFaturasRes.data ?? []) as FaturaDoHistorico[],
    (cartoesRes.data ?? [])
      .filter((c: { ativo: boolean }) => !c.ativo)
      .flatMap((c: { ultimos_4_digitos: string; finais_anteriores: string[] }) => [c.ultimos_4_digitos, ...c.finais_anteriores]),
  );

  // Dentro do cartão: a fatura da competência pedida, como extrato. Sem
  // competência na URL, a da fatura em curso; sem ela, a última da
  // planilha; sem fatura nenhuma, o mês de hoje. A leitura do extrato é a única ida ao banco fora do
  // `Promise.all` — depende de saber QUAL fatura tem aquela competência.
  let tela: FaturaTela | null = null;
  if (cartaoSelId && cartoesList.some((c) => c.id === cartaoSelId)) {
    if (faturasDoCartaoSelRes.error) {
      console.error("[contas-a-pagar.faturas-do-cartao]", faturasDoCartaoSelRes.error.message);
    }
    const somaAberta = new Map(faturasDoCartao.map((f) => [f.id, f.soma_itens]));
    const faturasSel = (
      (faturasDoCartaoSelRes.data ?? []) as Array<{
        id: string;
        codigo: string;
        competencia_fechamento: string;
        data_vencimento: string;
        status: string;
        valor_cobrado: number | string | null;
      }>
    ).map((f) => ({
      id: f.id,
      codigo: f.codigo,
      competencia: chaveCompetencia(competenciaDaData(f.competencia_fechamento)),
      status: f.status as StatusFatura,
      // Aberta: a soma viva dos itens. Fechada ou paga: o que o banco cobrou.
      total: f.status === "aberta" ? somaAberta.get(f.id) ?? 0 : Number(f.valor_cobrado ?? 0),
    }));
    const emCursoDoCartao = capa.find((c) => c.cartao.id === cartaoSelId)?.emCurso ?? null;
    const competencia =
      lerCompetencia(searchParams?.competencia) ??
      (emCursoDoCartao ? lerCompetencia(emCursoDoCartao.competencia) : null) ??
      lerCompetencia(historicoDosCartoes.porCartao[cartaoSelId]?.[0]?.competencia) ??
      competenciaAtual();
    const chave = chaveCompetencia(competencia);
    const faturaSel = faturasSel.find((f) => f.competencia === chave) ?? null;
    const extrato = faturaSel
      ? await carregarExtratoDaFatura(supabase, session.activeTenant.id, faturaSel.id)
      : null;
    tela = { cartaoId: cartaoSelId, competencia: chave, extrato, faturas: faturasSel };
  }

  // Disparadas antes (ver acima): correram junto das leituras do meio.
  const [fiscalDaAprovacao, extrasProntos] = await Promise.all([fiscalDaAprovacaoPromise, extrasDaPlanilha]);

  // -------------------------------------------------------------------
  // CNAB: dados pra o Dialog de "Exportar remessa Santander" — a montagem
  // mora em `titulos-da-remessa.ts` desde 21/10/2026 (decisão 195): a aba
  // Títulos da conciliação abre o mesmo diálogo.
  // -------------------------------------------------------------------
  // Mapa `${origemCnab}:${id}` → { empresaId, regionais[] } que alimenta
  // os filtros (empresa / regional) do diálogo. Puxamos `empresa_id` do
  // próprio título e as regionais do `extras.rateio` já carregado pra a
  // planilha. Origem do título na baixa em lote (`pp|avulso|recorrencia|
  // folha|desembolso`) traduz pra origem CNAB abaixo.
  const PAGAR_PARA_CNAB_TOPO: Record<string, string> = {
    pp: "pp",
    avulso: "avulsa",
    recorrencia: "recorrente",
    folha: "folha",
    desembolso: "desembolso",
  };
  const extrasPorTituloCnab: Record<
    string,
    { empresaId: string | null; regionais: string[] }
  > = {};
  for (const t of titulosNaoCartao) {
    const origemCnab = PAGAR_PARA_CNAB_TOPO[t.origem];
    if (!origemCnab) continue;
    const chaveCnab = `${origemCnab}:${t.id}`;
    const chaveExtras = `pagar|${t.origem}|${t.id}`;
    const rateio = extrasProntos.rateio[chaveExtras] ?? [];
    extrasPorTituloCnab[chaveCnab] = {
      empresaId: t.empresa_id,
      regionais: rateio.map((r) => r.regional),
    };
  }
  const nomesDeEmpresaCnab = Object.fromEntries(
    empresasList.map((e) => [e.id, e.nome]),
  );
  const { contasSantander, titulosCnab } = montarDadosDaRemessa({
    contas: (contasRes.data ?? []) as ContaBancaria[],
    fornecedores: fornecedoresRes.data,
    colaboradores: cnabColaboradoresRes,
    pps: rows,
    retencoesDaAprovacao: retencoesDaAprovacaoRes.data,
    retencoesDoAvulso: retencoesDoAvulsoRes.data,
    aPagar: cnabAPagarRes.data,
    extrasPorTitulo: extrasPorTituloCnab,
    nomesDeEmpresa: nomesDeEmpresaCnab,
  });

  // Catálogos dos filtros: só as empresas e regionais que aparecem em
  // algum título a pagar — nada de "escolha regional que não tem nada".
  const empresasPresentesNaRemessa = (() => {
    const ids = new Set(titulosCnab.map((t) => t.empresaId).filter((x): x is string => !!x));
    return empresasList.filter((e) => ids.has(e.id));
  })();
  const regionaisPresentesNaRemessa = (() => {
    const nomes = new Set<string>();
    for (const t of titulosCnab) for (const r of t.regionais) nomes.add(r);
    return [...nomes].sort((a, b) => a.localeCompare(b, "pt-BR")).map((nome) => ({ nome }));
  })();

  const canGerarRemessa = pode(session.activeRole, "financeiro.contas_pagar");

  return (
    // O provider liga a lista de PPs ao seletor de empresas do cabeçalho:
    // quantas PPs do chip escolhido cada empresa tem (16/11/2026).
    <ContagemNosSeletoresProvider>
    <div className="space-y-8">
      <BotaoVoltar reserva="/financeiro" />
      <PageHeader
        eyebrow="FINANCEIRO"
        title="Contas a Pagar"
        description="Pedidos de Produção, títulos a pagar e recorrências que envolvem dinheiro a sair. Aprove e rejeite os PPs; dê baixa nos títulos para enviá-los à conciliação."
        icon={Wallet}
        showEmpresaFilter
        empresas={session.empresasVisiveis}
        activeEmpresas={activeEmpresasEfetivas}
      />

      <ChatPPsProvider
        conversasIniciais={conversasChatPPs}
        podeEnviar={pode(session.activeRole, "chat.enviar_financeiro")}
      >
        <ContasPagarTabs
          pps={
            <PedidosCompraList
              rows={rows}
              tenantId={session.activeTenant.id}
              regionais={regionaisList}
              cartoes={cartoesList}
              tipos={tiposRes.data ?? []}
              subtipos={subtiposRes.data ?? []}
              fiscal={fiscalDaAprovacao}
              ppsDeOutrasEmpresas={ppsDeOutrasEmpresas}
            />
          }
          ppsPendentesCount={ppsPendentesCountRes.count ?? 0}
          desembolsos={
            <DesembolsosContasPagarList
              rows={desembolsosRows}
              cartoes={cartoesList}
              tomadores={tomadoresDosDesembolsos}
              abrirInicial={searchParams?.abrir ?? null}
            />
          }
          desembolsosPendentesCount={desembolsosPendentesCount}
          titulos={
            <TitulosPagarList
              rows={titulosNaoCartaoVisiveis}
              pagosNoCartao={pagosNoCartao}
              recorteInicial={lerRecorte(searchParams)}
              visoesSalvas={visoesSalvas}
              hoje={hojeISO}
              nomesDasEmpresas={Object.fromEntries(
                ((empresasRes.data ?? []) as Array<{ id: string; razao_social: string | null; nome_fantasia: string | null }>).map(
                  (e) => [e.id, e.nome_fantasia ?? e.razao_social ?? "—"],
                ),
              )}
              extras={extrasProntos}
              tenantId={session.activeTenant.id}
              contas={contasRes.data ?? []}
              tipos={tiposRes.data ?? []}
              subtipos={subtiposRes.data ?? []}
              empresas={empresasList}
              fornecedores={fornecedoresList}
              clientes={clientesList}
              regionais={regionaisList}
              cartoes={cartoesList}
              faturasNaBaixa={faturasNaBaixa}
              ultimasRetencoes={ultimasRetencoes}
              podeDevolverFolha={pode(session.activeRole, "rh.folhas.aprovar_financeiro")}
              exportarRemessaBotao={
                <ExportarRemessaCnabDialog
                  contasSantander={contasSantander}
                  titulos={titulosCnab}
                  canGerar={canGerarRemessa}
                  empresasDisponiveis={empresasPresentesNaRemessa}
                  regionaisDisponiveis={regionaisPresentesNaRemessa}
                />
              }
              cnabContas={contasSantander}
              cnabTitulos={titulosCnab}
              canGerarRemessa={canGerarRemessa}
              cnabEmpresas={empresasPresentesNaRemessa}
              cnabRegionais={regionaisPresentesNaRemessa}
              empresasDoFiltro={
                // O seletor do cabeçalho em texto, para o resumo do
                // Exportar XLSX (decisão 298).
                empresasDeFora.length === 0 || activeEmpresasEfetivas.length === 0
                  ? "Todas as empresas"
                  : activeEmpresasEfetivas.map((e) => e.nome_fantasia ?? e.razao_social).join(", ")
              }
            />
          }
          titulosAPagarCount={titulosAPagarCount}
          recorrentes={
            <RecorrentesList
              recs={recorrentesRes.recs}
              hoje={hojeEmSaoPauloIso()}
              abrir={searchParams?.rec ?? null}
              erro={recorrentesRes.erro}
              tenantId={session.activeTenant.id}
              empresas={empresasList}
              tipos={tiposRes.data ?? []}
              subtipos={subtiposRes.data ?? []}
              fornecedores={fornecedoresList}
              clientes={clientesList}
              regionais={regionaisList}
              cartoes={cartoesList}
            />
          }
          recorrentesAtivasCount={recorrentesAtivasCountRes.count ?? 0}
          folhas={
            <PeopleList
              items={peopleItems}
              colaboradores={Object.fromEntries(cnabColaboradoresRes)}
              alocacoesPorFolha={Object.fromEntries(alocacoesPorFolha)}
              empresas={empresasParaPeople}
              regionais={regionaisParaPeople}
            />
          }
          folhasPendentesCount={peopleItems.length}
          titulosCartao={
            <CartaoTab
              cartoes={cartoesList}
              capa={capa}
              tela={tela}
              faturasDoCartao={faturasDoCartao}
              titulos={titulosCartao}
              abrirHistorico={searchParams?.historico === "1"}
              historicoPorCartao={historicoDosCartoes.porCartao}
              semCadastro={historicoDosCartoes.semCadastro}
              tipos={tiposRes.data ?? []}
              subtipos={subtiposRes.data ?? []}
              tenantId={session.activeTenant.id}
              empresas={empresasList}
              fornecedores={fornecedoresList}
              clientes={clientesList}
              regionais={regionaisList}
            />
          }
          titulosCartaoCount={titulosCartaoCount}
          base={
            <BaseCompletaList
              empresaIds={empresaFiltroIds}
              hoje={hojeISO}
              nomesDasEmpresas={Object.fromEntries(
                ((empresasRes.data ?? []) as Array<{ id: string; razao_social: string | null; nome_fantasia: string | null }>).map(
                  (e) => [e.id, e.nome_fantasia ?? e.razao_social ?? "—"],
                ),
              )}
              tipos={tiposRes.data ?? []}
              subtipos={subtiposRes.data ?? []}
              contas={contasRes.data ?? []}
              cartoes={cartoesList}
              visoesSalvas={visoesDaBase}
              empresasDoFiltro={
                empresasDeFora.length === 0 || activeEmpresasEfetivas.length === 0
                  ? "Todas as empresas"
                  : activeEmpresasEfetivas.map((e) => e.nome_fantasia ?? e.razao_social).join(", ")
              }
            />
          }
          tabInicial={lerTab(searchParams?.tab)}
        />
      </ChatPPsProvider>
    </div>
    </ContagemNosSeletoresProvider>
  );
}
