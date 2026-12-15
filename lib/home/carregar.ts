import {
  AlertTriangle,
  BadgeDollarSign,
  Banknote,
  Briefcase,
  CalendarClock,
  Clock,
  CreditCard,
  FileClock,
  FileText,
  Landmark,
  Mail,
  MessageSquare,
  Palmtree,
  Receipt,
  Wallet,
} from "lucide-react";
import { type SessionContext } from "@/lib/types";
import { saldoEmContas } from "@/lib/data/saldo-em-contas";
import { linkDoRecorte } from "@/lib/financeiro/resumo";
import { createClient } from "@/lib/supabase/server";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import {
  impedimentosDosJobs,
  podeEncerrar,
} from "@/lib/data/impedimentos-encerramento";
import type { CardKpi, CardPendencia, DadosHome } from "./tipos";
import { projetoIdsDoUsuario } from "./escopo-meus";
import { projetosNaEquipeDe } from "@/lib/data/equipe-do-projeto";

const formatarBRL = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Data ISO 'YYYY-MM-DD' do primeiro e ultimo dia do mes corrente. */
/**
 * O que falta receber dos títulos em aberto do mês: o valor menos as
 * baixas parciais já feitas (decisão 125), cada uma pelo valor a dar baixa
 * (líquido + retidos). Uma leitura só, pelos títulos que têm saldo, e só
 * quando há título em aberto.
 */
async function faltaReceberDosTitulos(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
  titulos: Array<{ id: string; valor: number | string | null }>,
): Promise<number> {
  const total = titulos.reduce((s, t) => s + Number(t.valor ?? 0), 0);
  if (titulos.length === 0) return total;
  const { data, error } = await supabase
    .from("lancamentos_financeiros")
    .select("valor, retencoes:baixas_retencoes(valor)")
    .eq("tenant_id", tenantId)
    .eq("origem", "titulo_baixa")
    .in(
      "titulo_receber_id",
      titulos.map((t) => t.id),
    );
  if (error) {
    console.error("[home.falta_receber]", error.message);
    return total;
  }
  const baixado = ((data ?? []) as Array<{
    valor: number | string;
    retencoes: Array<{ valor: number | string }> | null;
  }>).reduce(
    (s, l) =>
      s + Number(l.valor) + (l.retencoes ?? []).reduce((r, x) => r + Number(x.valor), 0),
    0,
  );
  return total - baixado;
}

/** O card conta o tenant inteiro. Com o seletor de empresas filtrando, o link
 *  pede todas, para a lista mostrar os mesmos títulos. */
function empresasDoLink(session: SessionContext): string[] {
  return session.activeEmpresas.length > 0 ? session.empresasVisiveis.map((e) => e.id) : [];
}

/**
 * Quantos títulos a pagar estão em atraso, pela data repactuada: os mesmos
 * que o link do card abre em Títulos a Pagar (`casaRecorte`, decisão 315). O
 * que já está numa fatura de cartão fica de fora, e a fatura fechada conta
 * como um título.
 */
async function contarPagamentosVencidos(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
  hoje: string,
): Promise<number> {
  const respostas = await Promise.all([
    supabase
      .from("pedidos_compra_parcelas")
      .select("id, pp:pedidos_compra!inner(status)", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .is("pago_em", null)
      .is("fatura_cartao_id", null)
      .in("pp.status", ["aprovada", "pago"])
      .lt("data_pagamento", hoje),
    supabase
      .from("contas_avulsas")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("status", "aprovada")
      .is("tipo_entrada", null)
      .is("fatura_cartao_id", null)
      .or(`data_pagamento.lt.${hoje},and(data_pagamento.is.null,data_prevista_pagamento.lt.${hoje})`),
    supabase
      .from("desembolsos_parcelas")
      .select("id, desembolso:desembolsos!inner(tenant_id, status)", { count: "exact", head: true })
      .eq("desembolso.tenant_id", tenantId)
      .in("desembolso.status", ["aprovada", "pago"])
      .is("pago_em", null)
      .lt("data_pagamento", hoje),
    supabase
      .from("pp_verba_devolucoes")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .is("pago_em", null)
      .lt("data_pagamento", hoje),
    // O cartão com `!inner`, como na lista: a fatura de um cartão que a RLS
    // não mostra fica fora dos dois lados.
    supabase
      .from("faturas_cartao")
      .select("id, cartao:cartoes_credito!inner(id)", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("status", "fechada")
      .lt("data_vencimento", hoje),
  ]);
  for (const r of respostas) {
    if (r.error) console.error("[home.pagar_vencidas]", r.error.message);
  }
  return respostas.reduce((s, r) => s + (r.count ?? 0), 0);
}

/**
 * Quantos recebimentos estão em atraso, pelo VENCIMENTO: a previsão do título
 * vencido rola sozinha para a frente, e por ela a conta dava sempre zero. São
 * os mesmos títulos que o link do card abre (`casaRecorte`, decisão 315): as
 * notas e os recebimentos avulsos em aberto.
 */
async function contarRecebimentosVencidos(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
  hoje: string,
): Promise<number> {
  const [notas, avulsos] = await Promise.all([
    supabase
      .from("titulos_receber")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("status", "em_aberto")
      .lt("data_vencimento", hoje),
    supabase
      .from("contas_avulsas")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("status", "aprovada")
      .not("tipo_entrada", "is", null)
      .or(
        `data_prevista_pagamento.lt.${hoje},and(data_prevista_pagamento.is.null,data_pagamento.lt.${hoje})`,
      ),
  ]);
  for (const r of [notas, avulsos]) {
    if (r.error) console.error("[home.receber_vencidas]", r.error.message);
  }
  return (notas.count ?? 0) + (avulsos.count ?? 0);
}

/** O saldo atual de todas as contas, em texto; "—" se a leitura falhar. */
async function saldoEmBancos(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
  hoje: string,
): Promise<string> {
  try {
    const { corrente, aplicado } = await saldoEmContas(supabase, tenantId, hoje);
    return formatarBRL(corrente + aplicado);
  } catch (e) {
    console.error("[home.saldo]", e instanceof Error ? e.message : e);
    return "—";
  }
}

/** Data de calendário em ISO, montada em UTC: fuso nenhum muda o dia. */
const isoDoDia = (ano: number, mes: number, dia: number) =>
  new Date(Date.UTC(ano, mes - 1, dia)).toISOString().slice(0, 10);

/**
 * Ano, mês e dia de hoje em Brasília (21/10/2026). Na Vercel (UTC), depois
 * das 21h o "hoje" já seria amanhã, e no último dia do mês, o mês seguinte.
 */
const hojeEmPartes = () => hojeEmSaoPauloIso().split("-").map(Number);

function limitesDoMes(): { primeiro: string; ultimo: string } {
  const [ano, mes] = hojeEmPartes();
  return { primeiro: isoDoDia(ano, mes, 1), ultimo: isoDoDia(ano, mes + 1, 0) };
}

const hojeISO = () => hojeEmSaoPauloIso();

function diasNoFuturo(dias: number): string {
  const [ano, mes, dia] = hojeEmPartes();
  return isoDoDia(ano, mes, dia + dias);
}

/**
 * Subtítulo do card da fila de abertura: com save a aprovar, diz quantos
 * são jobs e quantos são saves; sem, fica o texto de sempre (24/09/2026).
 */
function subtituloDaFila(jobs: number, saves: number, padrao: string): string {
  if (saves === 0) return padrao;
  const j = `${jobs} ${jobs === 1 ? "job" : "jobs"} para abrir`;
  const sv = `${saves} ${saves === 1 ? "save" : "saves"} a aprovar`;
  return jobs === 0 ? sv : `${j} · ${sv}`;
}

/**
 * Home do Administrador: ve o tenant inteiro. Cards de pendencia e KPIs
 * do mes corrente. Todas as contagens em Promise.all — nenhuma query
 * bloqueia a proxima.
 *
 * Substituicoes do adendo (schema real):
 * - titulos_a_pagar → vw_a_pagar (data_prevista, sem data_pagamento)
 * - titulos_a_receber → titulos_receber (data_previsao_recebimento, pago_em)
 * - contas_bancarias.saldo_atual → saldo_inicial (aproximacao V1)
 * - jobs.status inclui "em_producao" (enum existe — ruling anterior errou)
 * - orcamentos.status "enviado_cliente" EXISTE no enum (ruling anterior errou)
 * - Card "Transacoes nao conciliadas" removido (tabela nao existe)
 * Total: 7 pendencias (ADM), 6 (Financeiro)
 */
export async function carregarHomeAdmin(
  session: SessionContext,
): Promise<DadosHome> {
  const supabase = await createClient();
  const tenantId = session.activeTenant.id;
  const { primeiro, ultimo } = limitesDoMes();
  const hoje = hojeISO();
  const ha15dias = diasNoFuturo(-15);

  const [
    contasPagarVencidas,
    contasReceberVencidas,
    jobsAguardandoAbertura,
    savesAguardando,
    ppsEmAvaliacao,
    desembolsosEmAvaliacao,
    jobsPendentesDeEnvio,
    orcamentosParados,
    saldoDosBancos,
    previstoPagarMes,
    previstoReceberMes,
    jobsEmAndamento,
  ] = await Promise.all([
    contarPagamentosVencidos(supabase, tenantId, hoje),
    contarRecebimentosVencidos(supabase, tenantId, hoje),
    supabase
      .from("jobs")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("status", "aguardando_abertura"),
    // Saves a aprovar (decisão 099): a fila da abertura pede os dois ao
    // financeiro, e o card conta os dois, como a aba da fila (24/09/2026).
    supabase
      .from("saves_aprovacoes")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("situacao", "aguardando"),
    supabase
      .from("pedidos_compra")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("status", "em_avaliacao"),
    supabase
      .from("desembolsos")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("status", "em_avaliacao"),
    // Jobs pendentes de envio para faturamento, da empresa inteira (decisão
    // 105): o administrador acompanha tudo. Era "Jobs com faturamento
    // próximo", pela data prevista — que não é uma data planejada de verdade.
    pendentesDeEnvioQuery(supabase, tenantId),
    // orcamentos parados: "em_revisao" + "enviado_cliente" (enum real)
    // rascunho = editing normal, nao abandono; por isso excluido
    supabase
      .from("orcamentos")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .in("status", ["em_revisao", "enviado_cliente"])
      .is("arquivado_em", null)
      .lt("updated_at", ha15dias),
    saldoEmBancos(supabase, tenantId, hoje),
    // vw_a_pagar: previsto a pagar do mes (adendo §1)
    supabase
      .from("vw_a_pagar")
      .select("valor")
      .eq("tenant_id", tenantId)
      .gte("data_prevista", primeiro)
      .lte("data_prevista", ultimo),
    // titulos_receber: previsto a receber do mes (adendo §2)
    supabase
      .from("titulos_receber")
      .select("id, valor")
      .eq("tenant_id", tenantId)
      .gte("data_previsao_recebimento", primeiro)
      .lte("data_previsao_recebimento", ultimo)
      .is("pago_em", null),
    // jobs em andamento: "aberto" + "em_producao" (enum real)
    supabase
      .from("jobs")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .in("status", ["aberto", "em_producao"]),
  ]);

  const totalAPagar = (previstoPagarMes.data ?? []).reduce(
    (s, r) => s + Number(r.valor ?? 0),
    0,
  );
  // O que falta, não o valor cheio: o título pode ter baixa parcial.
  const totalAReceber = await faltaReceberDosTitulos(
    supabase,
    tenantId,
    previstoReceberMes.data ?? [],
  );

  // 7 pendencias (card "Transacoes nao conciliadas" removido — adendo §4)
  const pendencias: CardPendencia[] = [
    {
      titulo: "Contas a pagar vencidas",
      contagem: contasPagarVencidas,
      subtitulo: "Não pagas com vencimento anterior a hoje",
      href: linkDoRecorte("pagar", { vence: "atrasados" }, empresasDoLink(session)),
      icone: AlertTriangle,
    },
    {
      titulo: "Contas a receber vencidas",
      contagem: contasReceberVencidas,
      subtitulo: "Não recebidas com vencimento anterior a hoje",
      href: linkDoRecorte("receber", { vence: "atrasados" }),
      icone: AlertTriangle,
    },
    {
      titulo: "Jobs aguardando abertura",
      contagem: (jobsAguardandoAbertura.count ?? 0) + (savesAguardando.count ?? 0),
      subtitulo: subtituloDaFila(
        jobsAguardandoAbertura.count ?? 0,
        savesAguardando.count ?? 0,
        "Fila do financeiro pra abrir jobs",
      ),
      href: "/financeiro/abertura-de-job",
      icone: Briefcase,
    },
    {
      titulo: "PPs em avaliação",
      contagem: ppsEmAvaliacao.count ?? 0,
      subtitulo: "Aguardando decisão do financeiro",
      href: "/financeiro/contas-a-pagar?filtro=pps_em_avaliacao",
      icone: FileClock,
    },
    {
      titulo: "Desembolsos em avaliação",
      contagem: desembolsosEmAvaliacao.count ?? 0,
      subtitulo: "Solicitações aguardando aprovação",
      href: "/financeiro/contas-a-pagar?tab=desembolsos",
      icone: Wallet,
    },
    {
      titulo: "Jobs pendentes de envio para faturamento",
      contagem: jobsPendentesDeEnvio.count ?? 0,
      subtitulo: "Com faturamento previsto e ainda não enviados",
      href: "/jobs?filtro=faturamento_pendente",
      icone: CalendarClock,
    },
    {
      titulo: "Orçamentos parados há mais de 15 dias",
      contagem: orcamentosParados.count ?? 0,
      subtitulo: "Sem movimentação desde então",
      href: "/orcamentos?filtro=parados",
      icone: Clock,
    },
  ];

  const kpis: CardKpi[] = [
    {
      titulo: "Saldo em bancos",
      valor: saldoDosBancos,
      subtitulo: "Hoje",
      href: "/financeiro/fluxo-caixa",
      icone: Landmark,
    },
    {
      titulo: "Previsto a pagar",
      valor: formatarBRL(totalAPagar),
      subtitulo: "No mês corrente",
      href: "/financeiro/contas-a-pagar",
      icone: Banknote,
    },
    {
      titulo: "Previsto a receber",
      valor: formatarBRL(totalAReceber),
      subtitulo: "No mês corrente",
      href: "/financeiro/contas-a-receber",
      icone: BadgeDollarSign,
    },
    {
      titulo: "Jobs em andamento",
      valor: String(jobsEmAndamento.count ?? 0),
      subtitulo: "Em andamento",
      href: "/jobs",
      icone: Briefcase,
    },
  ];

  return { pendencias, kpis };
}

/**
 * Home do Financeiro: mesma visao de tenant do ADM, mas KPIs diferentes
 * e um card extra de faturas de cartao (nao aparece pro ADM porque nao
 * cabia na visao executiva).
 *
 * 6 pendencias (card "Transacoes nao conciliadas" removido — adendo §4).
 */
export async function carregarHomeFinanceiro(
  session: SessionContext,
): Promise<DadosHome> {
  const supabase = await createClient();
  const tenantId = session.activeTenant.id;
  const { primeiro, ultimo } = limitesDoMes();
  const hoje = hojeISO();

  const [
    contasPagarVencidas,
    contasReceberVencidas,
    jobsAguardandoAbertura,
    savesAguardando,
    ppsEmAvaliacao,
    desembolsosEmAvaliacao,
    faturasCartaoFechadas,
    saldoDosBancos,
    previstoPagarMes,
    previstoReceberMes,
  ] = await Promise.all([
    contarPagamentosVencidos(supabase, tenantId, hoje),
    contarRecebimentosVencidos(supabase, tenantId, hoje),
    supabase
      .from("jobs")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("status", "aguardando_abertura"),
    // Saves a aprovar (decisão 099): a fila da abertura pede os dois ao
    // financeiro, e o card conta os dois, como a aba da fila (24/09/2026).
    supabase
      .from("saves_aprovacoes")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("situacao", "aguardando"),
    supabase
      .from("pedidos_compra")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("status", "em_avaliacao"),
    supabase
      .from("desembolsos")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("status", "em_avaliacao"),
    // faturas_cartao: status "fechada" = aguardando pagamento (adendo §9)
    // sem .is("data_pagamento", null) — coluna nao existe
    supabase
      .from("faturas_cartao")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("status", "fechada"),
    saldoEmBancos(supabase, tenantId, hoje),
    // vw_a_pagar: previsto a pagar do mes (adendo §1)
    supabase
      .from("vw_a_pagar")
      .select("valor")
      .eq("tenant_id", tenantId)
      .gte("data_prevista", primeiro)
      .lte("data_prevista", ultimo),
    // titulos_receber: previsto a receber do mes (adendo §2)
    supabase
      .from("titulos_receber")
      .select("id, valor")
      .eq("tenant_id", tenantId)
      .gte("data_previsao_recebimento", primeiro)
      .lte("data_previsao_recebimento", ultimo)
      .is("pago_em", null),
  ]);

  const totalPagar = (previstoPagarMes.data ?? []).reduce(
    (s, r) => s + Number(r.valor ?? 0),
    0,
  );
  // O que falta, não o valor cheio: o título pode ter baixa parcial.
  const totalReceber = await faltaReceberDosTitulos(
    supabase,
    tenantId,
    previstoReceberMes.data ?? [],
  );

  // 6 pendencias (card "Transacoes nao conciliadas" removido — adendo §4)
  const pendencias: CardPendencia[] = [
    {
      titulo: "Contas a pagar vencidas",
      contagem: contasPagarVencidas,
      subtitulo: "Não pagas com vencimento anterior a hoje",
      href: linkDoRecorte("pagar", { vence: "atrasados" }, empresasDoLink(session)),
      icone: AlertTriangle,
    },
    {
      titulo: "Contas a receber vencidas",
      contagem: contasReceberVencidas,
      subtitulo: "Não recebidas com vencimento anterior a hoje",
      href: linkDoRecorte("receber", { vence: "atrasados" }),
      icone: AlertTriangle,
    },
    {
      titulo: "Jobs aguardando abertura",
      contagem: (jobsAguardandoAbertura.count ?? 0) + (savesAguardando.count ?? 0),
      subtitulo: subtituloDaFila(
        jobsAguardandoAbertura.count ?? 0,
        savesAguardando.count ?? 0,
        "Sua fila principal",
      ),
      href: "/financeiro/abertura-de-job",
      icone: Briefcase,
    },
    {
      titulo: "PPs em avaliação",
      contagem: ppsEmAvaliacao.count ?? 0,
      subtitulo: "Aguardando sua decisão",
      href: "/financeiro/contas-a-pagar?filtro=pps_em_avaliacao",
      icone: FileClock,
    },
    {
      titulo: "Desembolsos em avaliação",
      contagem: desembolsosEmAvaliacao.count ?? 0,
      subtitulo: "Solicitações aguardando aprovação",
      href: "/financeiro/contas-a-pagar?tab=desembolsos",
      icone: Wallet,
    },
    {
      titulo: "Faturas de cartão aguardando pagamento",
      contagem: faturasCartaoFechadas.count ?? 0,
      subtitulo: "Fatura fechada, sem pagamento registrado",
      href: "/financeiro/contas-a-pagar?filtro=faturas_cartao",
      icone: CreditCard,
    },
  ];

  const kpis: CardKpi[] = [
    {
      titulo: "Saldo em bancos",
      valor: saldoDosBancos,
      subtitulo: "Hoje",
      href: "/financeiro/fluxo-caixa",
      icone: Landmark,
    },
    {
      titulo: "Previsto a pagar",
      valor: formatarBRL(totalPagar),
      subtitulo: "No mês corrente",
      href: "/financeiro/contas-a-pagar",
      icone: Banknote,
    },
    {
      titulo: "Previsto a receber",
      valor: formatarBRL(totalReceber),
      subtitulo: "No mês corrente",
      href: "/financeiro/contas-a-receber",
      icone: BadgeDollarSign,
    },
  ];

  return { pendencias, kpis };
}

/**
 * Home do Freelancer: o RLS ja restringe tudo aos projetos onde ele
 * participa (via projeto_responsaveis), entao as queries aqui NAO
 * precisam de filtro adicional de projeto_id.
 *
 * Substituicoes do adendo:
 * - jobs.status inclui "em_producao" (enum real — ruling anterior errou)
 * - jobs_itens_realizado.valor_total_realizado → total_realizado (adendo §8)
 */
export async function carregarHomeFreelancer(
  session: SessionContext,
): Promise<DadosHome> {
  const supabase = await createClient();
  const tenantId = session.activeTenant.id;

  const [meusJobsAtivos, realizadoPendente, mensagensNaoLidas] =
    await Promise.all([
      // jobs ativos: "aberto" + "em_producao" (enum real)
      supabase
        .from("jobs")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId)
        .in("status", ["aberto", "em_producao"]),
      // jobs_itens_realizado.total_realizado (adendo §8)
      supabase
        .from("jobs_itens_realizado")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId)
        .is("total_realizado", null),
      // TODO: migrar pra join com jobs_chat_leituras pra contar so "nao lidas" de verdade
      // Sem o job cancelado, antes ou depois da abertura (decisões 113 e
      // 163): ele não é mais job, e a lista de Jobs não o mostra.
      supabase
        .from("jobs_mensagens")
        .select("id, job:jobs!inner(id)", { count: "exact", head: true })
        .eq("tenant_id", tenantId)
        .neq("autor_id", session.profile.id)
        .neq("job.status", "cancelado"),
    ]);

  const pendencias: CardPendencia[] = [
    {
      titulo: "Realizado a preencher",
      contagem: realizadoPendente.count ?? 0,
      subtitulo: "Itens dos seus jobs sem valor registrado",
      href: "/jobs?filtro=realizado_pendente",
      icone: FileText,
    },
    {
      titulo: "Mensagens no chat",
      contagem: mensagensNaoLidas.count ?? 0,
      subtitulo: "Nos jobs em que você participa",
      href: "/jobs?filtro=chat_pendente",
      icone: MessageSquare,
    },
  ];

  const kpis: CardKpi[] = [
    {
      titulo: "Meus jobs ativos",
      valor: String(meusJobsAtivos.count ?? 0),
      subtitulo: "Em andamento",
      href: "/jobs",
      icone: Briefcase,
    },
  ];

  return { pendencias, kpis };
}

/**
 * Home do Gerente de Producao.
 *
 * Cards de ACAO usam filtro estrito (a acao so pode ser executada por
 * quem e responsavel direto): versoes onde `orcamento.gp_responsavel_id`
 * bate. Os dois cards de JOB ("pendentes de envio para faturamento" e
 * "prontos pra encerrar") contam os jobs dos projetos em cuja Equipe
 * estou — o mesmo "Meus" da lista de Jobs que eles abrem (decisão 036,
 * nota de 16/10/2026). Antes contavam só `responsavel_id`, e o número do
 * card ficava menor que a lista.
 *
 * Cards de CONTEXTO usam o escopo expandido via `projetoIdsDoUsuario`.
 *
 * Notas de schema real (enum completo verificado):
 * - versoes_orcamento.status: "enviada_cliente" EXISTE no enum
 * - jobs_envio_faturamento: sem coluna status → presenca do registro basta (!inner)
 * - jobs.status: "em_producao" EXISTE no enum
 * - orcamentos.status: "enviado_cliente" EXISTE no enum
 */
export async function carregarHomeGerenteProducao(
  session: SessionContext,
): Promise<DadosHome> {
  const supabase = await createClient();
  const tenantId = session.activeTenant.id;
  const userId = session.profile.id;

  // Escopo expandido: rodado uma vez, reusado nos cards de contexto. A
  // Equipe (o "Meus" da lista de Jobs) vai junto, para os cards de job.
  const [projetoIds, equipe] = await Promise.all([
    projetoIdsDoUsuario(session, supabase),
    projetosNaEquipeDe(supabase, tenantId, userId),
  ]);
  const semProjetos = projetoIds.length === 0;
  const projetosDaEquipe = Array.from(equipe);

  const [
    versoesAguardandoMim,
    meusJobsAbertos,
    meusPendentesDeEnvio,
    mensagensNaoLidas,
    meusJobsAndamento,
    meusOrcamentosAbertos,
    feriasAguardandoMim,
  ] = await Promise.all([
    // ESTRITO: versoes aguardando revisao ou enviadas ao cliente, onde eu sou o GP
    // "enviada_cliente" EXISTE no enum — incluido agora
    supabase
      .from("versoes_orcamento")
      // `!orcamento_id`: há duas FKs entre `versoes_orcamento` e
      // `orcamentos` (a `orcamento_id` e a `orcamentos.versao_aprovada_id`).
      // Sem a dica o PostgREST responde 300 por ambiguidade e o card
      // contava nada (corrigido em 14/09/2026).
      .select("id, orcamento:orcamentos!orcamento_id!inner(gp_responsavel_id)", {
        count: "exact",
        head: true,
      })
      .eq("tenant_id", tenantId)
      .in("status", ["em_revisao", "enviada_cliente"])
      .eq("orcamento.gp_responsavel_id", userId),
    // EQUIPE: meus jobs abertos — base do "prontos pra encerrar", que
    // confere as pendências numa segunda onda (`contarProntosPraEncerrar`).
    // "Meus" é o da lista de Jobs: os projetos da minha Equipe (036).
    projetosDaEquipe.length === 0
      ? Promise.resolve({ data: [], error: null })
      : supabase
          .from("jobs")
          .select("id, status")
          .eq("tenant_id", tenantId)
          .in("projeto_id", projetosDaEquipe)
          .in("status", ["aberto", "em_producao"]),
    // EQUIPE: meus jobs pendentes de envio para faturamento (decisão 105).
    // Um card só no lugar de "prontos pra enviar pra faturamento" e de
    // "faturamento próximo" (pedido do Tiago, 25/09/2026). "Meus" é o da
    // lista de Jobs: os projetos da minha Equipe (036, nota de 16/10/2026).
    projetosDaEquipe.length === 0
      ? Promise.resolve({ count: 0 })
      : pendentesDeEnvioQuery(supabase, tenantId, projetosDaEquipe),
    // CONTEXTO: mensagens no chat dos jobs onde participo
    // TODO: migrar pra join com jobs_chat_leituras pra contar so "nao lidas" de verdade
    semProjetos
      ? Promise.resolve({ count: 0 })
      : supabase
          .from("jobs_mensagens")
          .select("id, job:jobs!inner(projeto_id)", {
            count: "exact",
            head: true,
          })
          .eq("tenant_id", tenantId)
          .in("job.projeto_id", projetoIds)
          .neq("autor_id", userId)
          // Sem o job cancelado (decisões 113 e 163).
          .neq("job.status", "cancelado"),
    // CONTEXTO KPI: jobs em andamento nos meus projetos
    // "aberto" + "em_producao" (enum real)
    semProjetos
      ? Promise.resolve({ count: 0 })
      : supabase
          .from("jobs")
          .select("id", { count: "exact", head: true })
          .eq("tenant_id", tenantId)
          .in("projeto_id", projetoIds)
          .in("status", ["aberto", "em_producao"]),
    // CONTEXTO KPI: orcamentos abertos nos meus projetos
    // "enviado_cliente" EXISTE no enum — incluido agora
    semProjetos
      ? Promise.resolve({ count: 0 })
      : supabase
          .from("orcamentos")
          .select("id", { count: "exact", head: true })
          .eq("tenant_id", tenantId)
          .in("projeto_id", projetoIds)
          .in("status", ["rascunho", "em_revisao", "enviado_cliente"])
          // Arquivado (decisão 118) não é orçamento em aberto.
          .is("arquivado_em", null),
    // EQUIPE: solicitações de férias dos liderados aguardando o gerente aprovar.
    // RLS `ferias_lancamentos_lider_select` já restringe aos liderados do caller.
    supabase
      .from("colaboradores_ferias_lancamentos")
      .select("id", { count: "exact", head: true })
      .eq("status", "aguardando_gestor"),
  ]);

  const prontosPraEncerrar = await contarProntosPraEncerrar(
    supabase,
    tenantId,
    meusJobsAbertos,
  );

  const pendencias: CardPendencia[] = [
    {
      titulo: "Versões aguardando sua aprovação",
      contagem: versoesAguardandoMim.count ?? 0,
      subtitulo: "Orçamentos onde você é o GP responsável",
      href: "/orcamentos?filtro=aguardando_aprovacao&meus=1",
      icone: FileClock,
    },
    {
      titulo: "Jobs pendentes de envio para faturamento",
      contagem: meusPendentesDeEnvio.count ?? 0,
      subtitulo: "Seus jobs com faturamento previsto e ainda não enviados",
      href: "/jobs?filtro=faturamento_pendente&meus=1",
      icone: Mail,
    },
    {
      titulo: "Jobs prontos pra encerrar",
      contagem: prontosPraEncerrar,
      subtitulo: "Seus jobs abertos sem nenhuma pendência de produção",
      href: "/jobs?filtro=encerrar_pronto&meus=1",
      icone: Receipt,
    },
    {
      titulo: "Mensagens no chat",
      contagem: mensagensNaoLidas.count ?? 0,
      subtitulo: "Chat dos jobs em que você participa",
      href: "/jobs?filtro=chat_pendente&meus=1",
      icone: MessageSquare,
    },
    {
      titulo: "Férias aguardando sua aprovação",
      contagem: feriasAguardandoMim.count ?? 0,
      subtitulo: "Solicitações dos seus liderados",
      href: "/perfil/equipe",
      icone: Palmtree,
    },
  ];

  const kpis: CardKpi[] = [
    {
      titulo: "Meus jobs em andamento",
      valor: String(meusJobsAndamento.count ?? 0),
      subtitulo: "Time inteiro, aberto ou em produção",
      href: "/jobs?meus=1",
      icone: Briefcase,
    },
    {
      titulo: "Meus orçamentos abertos",
      valor: String(meusOrcamentosAbertos.count ?? 0),
      subtitulo: "Rascunho, em revisão ou enviado ao cliente",
      href: "/orcamentos?meus=1",
      icone: FileText,
    },
  ];

  return { pendencias, kpis };
}

/**
 * Home do Produtor. Cards de acao sobre coisas dele (PPs que ele emitiu,
 * jobs sob sua responsabilidade); contexto no time.
 *
 * Notas de schema real (enum completo verificado):
 * - jobs_itens_realizado.valor_total_realizado → total_realizado (adendo §7)
 * - jobs.status inclui "em_producao" (enum real — ruling anterior errou)
 * - pedidos_compra.emitida_em nao existe → usar created_at (adendo §9)
 */
export async function carregarHomeProdutor(
  session: SessionContext,
): Promise<DadosHome> {
  const supabase = await createClient();
  const tenantId = session.activeTenant.id;
  const userId = session.profile.id;
  const { primeiro, ultimo } = limitesDoMes();

  const projetoIds = await projetoIdsDoUsuario(session, supabase);
  const semProjetos = projetoIds.length === 0;

  const [
    ppsRejeitadas,
    realizadoPendente,
    mensagensNaoLidas,
    meusJobsAndamento,
    ppsEmitidasMes,
  ] = await Promise.all([
    // ESTRITO: PPs que EU emiti e foram rejeitadas
    supabase
      .from("pedidos_compra")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("emitida_por", userId)
      .eq("status", "rejeitada"),
    // ESTRITO: itens sem valor realizado em jobs onde sou responsavel ou produtor
    // Adendo §7: "valor_total_realizado" nao existe → "total_realizado"
    // CRITICAL fix: .or() em coluna de embed EXIGE referencedTable; sem isso PostgREST
    // tenta match top-level e retorna zero silenciosamente.
    // "em_producao" EXISTE no enum — incluido (realizado tambem acontece em producao)
    supabase
      .from("jobs_itens_realizado")
      .select("id, job:jobs!inner(responsavel_id, produtor_id, status)", {
        count: "exact",
        head: true,
      })
      .eq("tenant_id", tenantId)
      .is("total_realizado", null)
      .in("job.status", ["aberto", "em_producao"])
      .or(`responsavel_id.eq.${userId},produtor_id.eq.${userId}`, {
        referencedTable: "job",
      }),
    // CONTEXTO: mensagens no chat dos jobs onde participo
    // TODO: migrar pra join com jobs_chat_leituras pra contar so "nao lidas" de verdade
    semProjetos
      ? Promise.resolve({ count: 0 })
      : supabase
          .from("jobs_mensagens")
          .select("id, job:jobs!inner(projeto_id)", {
            count: "exact",
            head: true,
          })
          .eq("tenant_id", tenantId)
          .in("job.projeto_id", projetoIds)
          .neq("autor_id", userId)
          // Sem o job cancelado (decisões 113 e 163).
          .neq("job.status", "cancelado"),
    // KPI CONTEXTO: jobs em andamento no time
    // "aberto" + "em_producao" (enum real)
    semProjetos
      ? Promise.resolve({ count: 0 })
      : supabase
          .from("jobs")
          .select("id", { count: "exact", head: true })
          .eq("tenant_id", tenantId)
          .in("projeto_id", projetoIds)
          .in("status", ["aberto", "em_producao"]),
    // KPI ESTRITO: PPs que eu emiti este mes
    // Adendo §9: "emitida_em" nao existe → usar "created_at"
    // Sem as PPs do job cancelado (decisões 113 e 163): o job não existe
    // mais na produção, e as PPs dele estão todas canceladas.
    supabase
      .from("pedidos_compra")
      .select("id, job:jobs!inner(id)", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("emitida_por", userId)
      .gte("created_at", primeiro + "T00:00:00")
      .lte("created_at", ultimo + "T23:59:59")
      .neq("job.status", "cancelado"),
  ]);

  const pendencias: CardPendencia[] = [
    {
      titulo: "PPs rejeitadas",
      contagem: ppsRejeitadas.count ?? 0,
      subtitulo: "Suas PPs devolvidas pelo financeiro",
      href: "/jobs?filtro=pps_rejeitadas&meus=1",
      icone: FileClock,
    },
    {
      titulo: "Realizado a preencher",
      contagem: realizadoPendente.count ?? 0,
      subtitulo: "Itens dos seus jobs sem valor registrado",
      href: "/jobs?filtro=realizado_pendente&meus=1",
      icone: FileText,
    },
    {
      titulo: "Mensagens no chat",
      contagem: mensagensNaoLidas.count ?? 0,
      subtitulo: "Chat dos jobs em que você participa",
      href: "/jobs?filtro=chat_pendente&meus=1",
      icone: MessageSquare,
    },
  ];

  const kpis: CardKpi[] = [
    {
      titulo: "Meus jobs em andamento",
      valor: String(meusJobsAndamento.count ?? 0),
      subtitulo: "Time inteiro, aberto ou em produção",
      href: "/jobs?meus=1",
      icone: Briefcase,
    },
    {
      titulo: "PPs emitidas por mim",
      valor: String(ppsEmitidasMes.count ?? 0),
      subtitulo: "No mês corrente",
      href: "/jobs?filtro=minhas_pps&meus=1",
      icone: Receipt,
    },
  ];

  return { pendencias, kpis };
}

// ---------------------------------------------------------------------------
// Cards de faturamento e encerramento (decisão 105)

/** Os jobs que ainda devem o envio para faturamento: abertos ou encerrados
 *  (o encerrado ainda fatura desde a decisão 087), com faturamento previsto
 *  e sem o envio completo — `faturamento_enviado_em` é o carimbo que o
 *  banco grava quando o envio cobre o previsto (decisão 094; no mensal,
 *  com todos os meses enviados). Job sem faturamento nunca entra.
 *
 *  `responsavelId` recorta nos jobs de um GP (o "Meus" da lista de jobs,
 *  decisão 036); sem ele, a empresa inteira. É a mesma régua do filtro
 *  `/jobs?filtro=faturamento_pendente`. Só conta: `head: true`. */
function pendentesDeEnvioQuery(
  supabase: Awaited<ReturnType<typeof createClient>>,
  tenantId: string,
  /** Os projetos da Equipe de quem olha; ausente, a empresa inteira. */
  projetoIds?: string[],
) {
  let q = supabase
    .from("jobs")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantId)
    .in("status", ["aberto", "em_producao", "encerrado"])
    .gt("faturamento_previsto", 0.004)
    .is("faturamento_enviado_em", null);
  if (projetoIds) q = q.in("projeto_id", projetoIds);
  return q;
}

/** O job aberto que o botão "Enviar job para encerramento" liberaria
 *  agora (decisão 105, 25/09/2026): sem PP por pagar, sem verba com
 *  prestação por aprovar, sem BV por receber, com todo item marcado como
 *  "todas as PPs geradas", sem save aguardando ou por enviar e sem revisão
 *  da abertura. A régua é a do próprio encerramento
 *  (`impedimentosDosJobs`), para o card nunca contar o que o botão recusa.
 *
 *  O envio para faturamento NÃO entra: desde a decisão 087 faturamento e
 *  encerramento correm separados.
 *
 *  É uma segunda onda de leituras, depois da primeira: depende dos ids dos
 *  jobs. Sete consultas em paralelo, qualquer que seja o número de jobs. */
async function contarProntosPraEncerrar(
  supabase: Awaited<ReturnType<typeof createClient>>,
  tenantId: string,
  res: { data: unknown; error?: { message: string } | null },
): Promise<number> {
  if (res.error) console.error("[home.gp.jobs_abertos]", res.error.message);
  const abertos = ((res.data ?? []) as { id: string }[]).map((j) => j.id);
  if (abertos.length === 0) return 0;
  const impedimentos = await impedimentosDosJobs(supabase, tenantId, abertos);
  return abertos.filter((id) => {
    const imp = impedimentos.get(id);
    return imp ? podeEncerrar(imp) : false;
  }).length;
}
