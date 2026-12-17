import type { SessionContext, TipoVerba } from "@/lib/types";
import { nomeDeQuemRecebeAVerba, rotuloDaVerba, tipoDaVerba } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { todasAsLinhas } from "@/lib/supabase/todas-as-linhas";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import { prestacaoDaVerba } from "@/lib/data/prestacao-da-verba";
import { impedimentosDosJobs, podeEncerrar } from "@/lib/data/impedimentos-encerramento";
import {
  caminhoDasPPs,
  jobsNaLista,
  mensagensNovas,
  pendenciasDasPPs,
  pendenciasDasVersoes,
  pendenciasDosJobs,
  type DadosDaProducao,
  type JobDaPessoa,
  type MensagemDoJob,
  type PapelDaProducao,
  type PPDoJob,
} from "@/lib/home/producao";
import { contagem, linhas } from "../_comum/leitura";

/**
 * Os dados da Home do GP e do produtor (decisão 332), em duas ondas: primeiro
 * quais são os jobs da pessoa, depois o que há neles. O número de consultas
 * não cresce com o de jobs.
 *
 * Leitura que falha derruba o painel: uma lista vazia por erro diria "Tudo em
 * dia".
 */

/** Os jobs que ainda pedem alguma coisa. O encerrado ainda fatura (087). */
const VIVOS = ["aguardando_abertura", "rejeitado_financeiro", "aberto", "em_producao", "encerrado"];

type Nome = { nome: string | null } | null;

export async function carregarHomeDaProducao(session: SessionContext, papel: PapelDaProducao): Promise<DadosDaProducao> {
  const supabase = createClient();
  const tenantId = session.activeTenant.id;
  const eu = session.profile.id;
  const hoje = hojeEmSaoPauloIso();
  const primeiroDoMes = `${hoje.slice(0, 8)}01`;

  // --- 1ª onda: os jobs da pessoa -------------------------------------------
  const [responsavelRes, ppsMinhasRes, minhasMensagensRes, chavesRes, pagamentosRes] = await Promise.all([
    supabase
      .from("jobs")
      .select("id, status, responsavel_id")
      .eq("tenant_id", tenantId)
      .or(`responsavel_id.eq.${eu},produtor_id.eq.${eu}`)
      .in("status", VIVOS),
    todasAsLinhas((de, ate) =>
      supabase
        .from("pedidos_compra")
        .select("job_id, job:jobs!inner(status)")
        .eq("tenant_id", tenantId)
        .or(`emitida_por.eq.${eu},enviada_financeiro_por.eq.${eu}`)
        .in("job.status", VIVOS)
        .order("id")
        .range(de, ate),
    ),
    todasAsLinhas((de, ate) =>
      supabase
        .from("jobs_mensagens")
        .select("job_id, job:jobs!inner(status)")
        .eq("tenant_id", tenantId)
        .eq("autor_id", eu)
        .in("job.status", VIVOS)
        .order("id")
        .range(de, ate),
    ),
    // As chaves de enviar PP: no job comum (319) e no de pagamentos (282).
    supabase.from("jobs_produtores_que_enviam_pp").select("job_id").eq("tenant_id", tenantId).eq("profile_id", eu),
    supabase
      .from("jobs_equipe_de_pagamentos")
      .select("job_id")
      .eq("tenant_id", tenantId)
      .eq("profile_id", eu)
      .eq("envia_pp", true),
  ]);
  type DoJob = { job_id: string };
  const responsavel = linhas<{ id: string; status: string; responsavel_id: string | null }>("jobs", responsavelRes);
  const comChave = new Set(
    [...linhas<DoJob>("chaves", chavesRes), ...linhas<DoJob>("pagamentos", pagamentosRes)].map((l) => l.job_id),
  );
  const ids = [
    ...new Set([
      ...responsavel.map((j) => j.id),
      ...linhas<DoJob>("pps_minhas", ppsMinhasRes).map((l) => l.job_id),
      ...linhas<DoJob>("mensagens_minhas", minhasMensagensRes).map((l) => l.job_id),
      ...comChave,
    ]),
  ];
  const abertosDoGp =
    papel === "gp"
      ? responsavel.filter((j) => j.responsavel_id === eu && (j.status === "aberto" || j.status === "em_producao")).map((j) => j.id)
      : [];
  const vazio = Promise.resolve({ data: [], error: null });
  const semContagem = Promise.resolve({ count: 0, error: null });
  const temJob = ids.length > 0;

  // --- 2ª onda: o que há nos jobs -------------------------------------------
  const [jobsRes, ppsRes, parcelasRes, mensagensRes, leiturasRes, impedimentos, versoesRes, orcamentosRes, emitidasRes, feriasRes] =
    await Promise.all([
      temJob
        ? supabase
            .from("jobs")
            .select(
              "id, codigo, nome, status, responsavel_id, produtor_id, produtor_envia_pp, data_inicio_prevista, data_fim_prevista, " +
                "valor_total, faturamento_previsto, faturamento_enviado_em, motivo_rejeicao, devolvido_em, " +
                "cliente:clientes!jobs_cliente_id_fkey(nome_fantasia)",
            )
            .eq("tenant_id", tenantId)
            .in("id", ids)
            .in("status", VIVOS)
        : vazio,
      temJob
        ? todasAsLinhas((de, ate) =>
            supabase
              .from("pedidos_compra")
              .select(
                "id, codigo, job_id, status, valor, emitida_por, enviada_financeiro_por, responsavel_verba_id, created_at, " +
                  "pronta_para_envio_em, motivo_rejeicao, rejeitada_em, pago_em, verba_producao, tipo_verba, verba_titular_nome, " +
                  "pronta_por:profiles!pronta_para_envio_por(nome), responsavel:profiles!responsavel_verba_id(nome), " +
                  "fornecedor:fornecedores(nome, razao_social), " +
                  // As dicas de FK são as de `SELECT_PRESTACAO_DA_VERBA`.
                  "prestacao:pp_verba_prestacoes!pp_verba_prestacoes_pedido_compra_id_fkey(status, valor_devolvido, motivo_reprovacao)",
              )
              .eq("tenant_id", tenantId)
              .in("job_id", ids)
              // Da paga, só a do mês (o caminho das PPs) e a verba (a prestação).
              .or(
                `status.in.(gerada,em_avaliacao,aprovada,rejeitada),and(status.eq.pago,pago_em.gte.${primeiroDoMes}),and(status.eq.pago,verba_producao.eq.true)`,
              )
              .order("id")
              .range(de, ate),
          )
        : vazio,
      temJob
        ? todasAsLinhas((de, ate) =>
            supabase
              .from("pedidos_compra_parcelas")
              .select("valor, data_pagamento, pp:pedidos_compra!inner(id, job_id, status)")
              .eq("tenant_id", tenantId)
              .is("pago_em", null)
              .eq("pp.status", "aprovada")
              .in("pp.job_id", ids)
              .order("id")
              .range(de, ate),
          )
        : vazio,
      temJob
        ? todasAsLinhas((de, ate) =>
            supabase
              .from("jobs_mensagens")
              .select("id, job_id, escopo, texto, created_at, autor:profiles!autor_id(nome)")
              .eq("tenant_id", tenantId)
              .in("job_id", ids)
              .neq("autor_id", eu)
              .order("created_at", { ascending: false })
              .order("id")
              .range(de, ate),
          )
        : vazio,
      supabase.from("jobs_chat_leituras").select("job_id, escopo, lida_ate").eq("tenant_id", tenantId).eq("profile_id", eu),
      impedimentosDosJobs(supabase, tenantId, abertosDoGp),
      papel === "gp"
        ? supabase
            .from("versoes_orcamento")
            // `!orcamento_id`: há duas FKs entre as tabelas.
            .select(
              "id, numero_versao, status, updated_at, orcamento:orcamentos!orcamento_id!inner(id, nome, projeto_id, gp_responsavel_id, arquivado_em, projeto:projetos(nome))",
            )
            .eq("tenant_id", tenantId)
            .in("status", ["em_revisao", "enviada_cliente"])
            .eq("orcamento.gp_responsavel_id", eu)
            .is("orcamento.arquivado_em", null)
        : vazio,
      papel === "gp"
        ? supabase
            .from("orcamentos")
            .select("id", { count: "exact", head: true })
            .eq("tenant_id", tenantId)
            .eq("gp_responsavel_id", eu)
            .in("status", ["rascunho", "em_revisao", "enviado_cliente"])
            .is("arquivado_em", null)
        : semContagem,
      papel === "produtor"
        ? supabase
            .from("pedidos_compra")
            .select("id, job:jobs!inner(status)", { count: "exact", head: true })
            .eq("tenant_id", tenantId)
            .eq("emitida_por", eu)
            // Meia-noite de Brasília.
            .gte("created_at", `${primeiroDoMes}T00:00:00-03:00`)
            .neq("job.status", "cancelado")
        : semContagem,
      // A RLS já restringe aos liderados de quem lê.
      papel === "gp"
        ? supabase
            .from("colaboradores_ferias_lancamentos")
            .select("id", { count: "exact", head: true })
            .eq("status", "aguardando_gestor")
        : semContagem,
    ]);

  const jobs: JobDaPessoa[] = linhas<any>("jobs_da_pessoa", jobsRes).map((j) => ({
    id: j.id,
    codigo: j.codigo,
    nome: j.nome,
    cliente: j.cliente?.nome_fantasia ?? "Sem cliente",
    status: j.status,
    responsavelId: j.responsavel_id,
    produtorId: j.produtor_id,
    inicio: j.data_inicio_prevista,
    fim: j.data_fim_prevista,
    valorTotal: Number(j.valor_total ?? 0),
    faturamentoPrevisto: Number(j.faturamento_previsto ?? 0),
    faturamentoEnviado: j.faturamento_enviado_em !== null,
    motivoRejeicao: j.motivo_rejeicao,
    devolvidoEm: j.devolvido_em,
    temChaveDePP: comChave.has(j.id) || (j.produtor_envia_pp === true && j.produtor_id === eu),
  }));
  const porId = new Map(jobs.map((j) => [j.id, j]));

  const pps: PPDoJob[] = linhas<any>("pps", ppsRes).map((p) => {
    const verba = tipoDaVerba(p as { verba_producao: boolean; tipo_verba: TipoVerba | null });
    const titular = verba ? nomeDeQuemRecebeAVerba(p) : null;
    return {
      id: p.id,
      codigo: p.codigo,
      jobId: p.job_id,
      status: p.status,
      valor: Number(p.valor ?? 0),
      favorecido: verba
        ? [rotuloDaVerba(verba), titular].filter(Boolean).join(", ")
        : (p.fornecedor?.razao_social ?? p.fornecedor?.nome ?? "Sem fornecedor"),
      emitidaPor: p.emitida_por,
      enviadaPor: p.enviada_financeiro_por,
      responsavelDaVerba: p.responsavel_verba_id,
      criadaEm: p.created_at,
      prontaEm: p.pronta_para_envio_em,
      prontaPor: (p.pronta_por as Nome)?.nome ?? null,
      motivoRejeicao: p.motivo_rejeicao,
      rejeitadaEm: p.rejeitada_em,
      pagoEm: p.pago_em,
      ehVerba: p.verba_producao === true,
      tipoVerba: p.tipo_verba ?? null,
      prestacao: prestacaoDaVerba(p.prestacao),
    };
  });

  const mensagens: MensagemDoJob[] = linhas<any>("mensagens", mensagensRes).map((m) => ({
    id: m.id,
    jobId: m.job_id,
    escopo: m.escopo,
    texto: m.texto ?? "",
    autor: (m.autor as Nome)?.nome?.split(" ")[0] ?? "Alguém",
    criadaEm: m.created_at,
  }));
  const andamento = jobs.filter((j) => j.status === "aberto" || j.status === "em_producao");
  const prontos = new Set([...impedimentos].filter(([, imp]) => podeEncerrar(imp)).map(([id]) => id));

  return {
    hoje,
    jobs: jobsNaLista(jobs, pps),
    andamento: { quantidade: andamento.length, valor: andamento.reduce((s, j) => s + j.valorTotal, 0) },
    itens: [
      ...pendenciasDasPPs({ pps, jobs: porId, eu, papel, hoje }),
      ...(papel === "gp" ? pendenciasDosJobs({ jobs, prontosParaEncerrar: prontos, eu, hoje }) : []),
      ...pendenciasDasVersoes(
        linhas<any>("versoes", versoesRes).map((v) => ({
          id: v.id,
          numero: v.numero_versao,
          enviadaAoCliente: v.status === "enviada_cliente",
          atualizadaEm: v.updated_at,
          orcamentoId: v.orcamento.id,
          orcamento: v.orcamento.nome,
          projetoId: v.orcamento.projeto_id,
          projeto: v.orcamento.projeto?.nome ?? "",
        })),
        hoje,
      ),
      ...mensagensNovas({
        mensagens,
        leituras: linhas<any>("leituras", leiturasRes).map((l) => ({ jobId: l.job_id, escopo: l.escopo, lidaAte: l.lida_ate })),
        jobs: porId,
        hoje,
      }),
    ],
    pps: caminhoDasPPs({
      pps,
      parcelasAPagar: linhas<any>("parcelas", parcelasRes).map((p) => ({ ppId: p.pp.id, valor: Number(p.valor ?? 0), data: p.data_pagamento })),
      hoje,
    }),
    orcamentosAbertos: contagem("orcamentos", orcamentosRes),
    ppsEmitidasNoMes: contagem("pps_do_mes", emitidasRes),
    ferias: contagem("ferias", feriasRes),
  };
}
