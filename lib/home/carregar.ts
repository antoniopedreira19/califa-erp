import {
  Briefcase,
  FileClock,
  FileText,
  Mail,
  MessageSquare,
  Palmtree,
  Receipt,
} from "lucide-react";
import { type SessionContext } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import {
  impedimentosDosJobs,
  podeEncerrar,
} from "@/lib/data/impedimentos-encerramento";
import type { CardKpi, CardPendencia, DadosHome } from "./tipos";
import { projetoIdsDoUsuario } from "./escopo-meus";
import { projetosNaEquipeDe } from "@/lib/data/equipe-do-projeto";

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
