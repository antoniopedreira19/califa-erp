import Link from "next/link";
import { carregarComiteDaPP, carregarPedidoEmDecisao } from "@/lib/data/comite";
import { ppCobertaPeloComite } from "@/lib/calculos/limites-orcamento";
import type { PPNoComite } from "./pps/job-pps-section";
import { EnvioAoComite, ModoEmbutido } from "@/app/(app)/comite/_componentes/barra-de-decisao";
import { FaixaDoProjeto } from "@/components/faixa-do-projeto";
import { itensDeJobs } from "@/lib/faixa-do-projeto";
import { notFound, redirect } from "next/navigation";
import { Undo2 } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { nomeVersao } from "@/lib/nome-versao";
import { createClient } from "@/lib/supabase/server";
import { pode } from "@/lib/permissoes";
import { listActiveMembers } from "@/lib/data/members";
import { contatosDeCobrancaDoJob } from "@/lib/data/contatos-cobranca";
import type { Job, JobStatus, Regional } from "@/lib/types";
import {
  nomeDoCartaoCorporativo,
  rotuloDaVerba,
  tipoDaVerba,
} from "@/lib/types";
import { parametrosGravadosDe } from "@/lib/data/parametros-do-job";
import {
  MENSAGEM_PARAMETROS_DEPOIS_DO_ENVIO,
  MENSAGEM_PARAMETROS_DEPOIS_DO_NOVO_FATURAMENTO,
} from "@/lib/calculos/parametros-do-job";
import {
  jobStatusLabel,
  jobStatusExibido,
  AREA_PRODUCAO,
  jobEstaCongelado,
  jobAceitaRealizado,
  jobAceitaAcoesPlanilha,
  PP_STATUS_EM_ABERTO,
  BV_SITUACAO_EM_ABERTO, jobStatusBadgeClasses } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { ResumoResultado } from "@/components/resumo-resultado";
import { cn } from "@/lib/utils";
import { formatDataAsHoraBr } from "@/lib/formatar-data-hora";
import {
  calcularTotaisVersao,
  calcularTotaisPlanejados,
  calcularTotaisRealizado,
} from "@/lib/calculos/versao-totais";
import { BotaoEquipe } from "../_equipe/equipe-dialog";
import { carregarEquipeDoJob } from "@/lib/data/equipe-do-projeto";
import { carregarEquipeDoJobDePagamentos } from "@/lib/data/equipe-do-job-de-pagamentos";
import { BotaoEquipeDoJobDePagamentos } from "../_equipe/equipe-do-job-de-pagamentos";
import { BarraAcoesJob } from "./barra-acoes-job";
import { FichaJob } from "./ficha-job";
import { JobRealizadoSection } from "./realizado/job-realizado-section";
import { CustosDoSocioProvider } from "./realizado/custo-do-socio";
import { jobAceitaEnvioDePP } from "@/lib/types";
import { JobPPsSection } from "./pps/job-pps-section";
import { JobTabs } from "./job-tabs";
import { ErratasCard } from "./erratas-card";
import { ErrataDevolvidaFaixa } from "./errata-devolvida-faixa";
import { AlteracoesFinanceiroCard } from "./alteracoes-financeiro-card";
import { JobChatSection } from "./comunicacao/job-chat-section";
import { carregarDetalheDoJob } from "./carregar-detalhe";
import { pagamentosAtrasadosNaPlanilha } from "@/lib/data/pagamentos-atrasados";
import { jobFechado } from "@/lib/pagamentos-atrasados";
import { cancelamentoDoJob, travaDoCancelamento } from "@/lib/data/cancelamentos";
import { MenuDoJob } from "./cancelamento/menu-do-job";
import type { PPDoPedido } from "./cancelamento/solicitar-cancelamento-dialog";
import {
  FaixaCancelamentoRecusado,
  FaixaCancelamentoSolicitado,
} from "./cancelamento/faixas-do-cancelamento";
import { EnvioRejeitadoFaixa } from "./envio-rejeitado-faixa";

import { montarThreadChat } from "@/lib/data/job-chat";
import { montarThreadChatPPs } from "@/lib/data/job-chat-pps";
import { JobPPsChatFab } from "./pps/job-pps-chat-fab";
import type {
  VersaoOrcamentoGrupo,
  ItemPlanilhaJob,
  JobItemRealizado,
  JobErrataComItens,
  PedidoCompra,
  PedidoCompraNaLista,
  Categoria,
  ItemBv,
} from "@/lib/types";
import { SeloMidiaSystem } from "../_midia-system/midia-system";
import { nomeDaLinhaDoJob } from "@/lib/calculos/midia-off";

export const dynamic = "force-dynamic";

const statusBadgeClasses = jobStatusBadgeClasses;

export default async function JobDetailPage({
  params,
  searchParams,
}: {
  params: { jobId: string };
  /** `comite` e `embutido`: a planilha aberta pela caixa do Comitê de
   *  Aprovações (decisão 223), no pop-up dela. */
  searchParams?: { from?: string; aba?: string; mes?: string; comite?: string; embutido?: string };
}) {
  const session = await requireSession();
  const fromParam = searchParams?.from;
  const jobLinkSuffix =
    fromParam === "jobs" || fromParam === "financeiro"
      ? `?from=${fromParam}`
      : "";

  // Quem chega de fora pode apontar para uma aba específica — a
  // conferência do financeiro manda direto para a Planilha Interna.
  const abaInicial =
    searchParams?.aba === "planilha" ||
    searchParams?.aba === "pps" ||
    searchParams?.aba === "chat"
      ? searchParams.aba
      : "info";

  // O pedido de cancelamento (decisão 169) corre junto do detalhe: são
  // leituras independentes. A trava só interessa a quem pode pedir.
  const supabaseDoPedido = createClient();
  const podePedirCancelamento = pode(session.activeRole, "jobs.solicitar_cancelamento");
  const [detalhe, cancelamento, travaDoPedido, equipe, equipeDePagamentos, comiteDaPP, emDecisao] = await Promise.all([
    carregarDetalheDoJob(session, params.jobId),
    cancelamentoDoJob(supabaseDoPedido, session.activeTenant.id, params.jobId),
    podePedirCancelamento
      ? travaDoCancelamento(supabaseDoPedido, params.jobId)
      : Promise.resolve(null),
    // O botão "Equipe" (decisão 174).
    carregarEquipeDoJob(supabaseDoPedido, session.activeTenant.id, params.jobId),
    // A Equipe do job de pagamentos (decisão 282): null nos outros jobs.
    carregarEquipeDoJobDePagamentos(supabaseDoPedido, session.activeTenant.id, params.jobId),
    // Comitê de Aprovações (decisão 223): as PPs que passam do orçado.
    carregarComiteDaPP(
      supabaseDoPedido,
      session.activeTenant.id,
      params.jobId,
      session.activeRole === "administrador",
    ),
    searchParams?.comite
      ? carregarPedidoEmDecisao(supabaseDoPedido, session.activeTenant.id, searchParams.comite, params.jobId, session.profile.id)
      : Promise.resolve(null),
  ]);
  const embutido = searchParams?.embutido === "1";
  if (!detalhe) notFound();

  // Job cancelado não existe no módulo de Jobs (decisões 113 e 163). Antes
  // da abertura, o orçamento voltou a "aprovado"; depois dela, o orçamento
  // aparece como "Cancelado". Quem chega por link antigo vai para lá.
  if (detalhe.job.status === "cancelado") {
    // O job de pagamentos (decisão 266) não tem orçamento à vista.
    redirect(
      detalhe.pagamentos
        ? "/jobs"
        : `/orcamentos/${detalhe.raw.projeto_id}/${detalhe.raw.orcamento_id}`,
    );
  }

  const {
    raw,
    job,
    grupos,
    itens,
    realizadosMap,
    categoriasMap,
    erratas,
    versaoAprovada,
    versaoLabel,
    responsaveis,
    contatosCobranca,
    ppsDoJob,
    ppsPorItemId,
    aEmitirPorItemId,
    tomadoresDaNf,
    tomadorPorEmpresa,
    cnpjPadraoDaPP,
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
    pagoSoPorSave,
    portaisDoCliente,
    jobsDoProjeto,
    abertoPorNome,
    competencias,
    totaisJob,
    custoPlanejadoJob,
    custoRealizadoJob,
    aberturaMidia,
    bvPlanejadoJob,
    bvRealizadoJob,
    podeEditarRealizado,
    podeAcoesPlanilha,
    podeMexerNoSave,
    podeExportarInterna,
    podeGerarPP,
    podeCadastrarFornecedor,
    podeEditarFornecedor,
    podeEnviarPP,
    papelEnviaPP,
    papelCorrigeNf,
    etapasDoJob,
    podeConfirmarBv,
    podeAnexarDocumentosDaMidia,
    ppsQuePossoPrestarContas,
    papelNaErrata,
    errataPronta,
    devolucoesDaErrata,
    devolucaoPendente,
    savesDaDevolucao,
    pagamentosAtrasados,
    envioRejeicao,
  } = detalhe;

  // Decisão 259: os pagamentos atrasados do job fechado, para a planilha
  // (o selo, o Editar planilha de linha vermelha e o Concluir) e para o
  // formulário da PP (a aba PPs também edita a PP atrasada).
  const pagamentosAtrasadosDaPlanilha = pagamentosAtrasadosNaPlanilha({
    pagamentos: pagamentosAtrasados,
    role: session.activeRole,
    job: { competencia_trimestre: raw.competencia_trimestre ?? null, competencia_ano: raw.competencia_ano ?? null },
    temAR: itens.some((it) => it.tipo_custo === "AR" && !it.cancelada_em),
  });
  const liberacaoAbertaDoJob =
    jobFechado(job.status) && pagamentosAtrasados.atual && !pagamentosAtrasados.atual.conclusaoPedidaEm
      ? pagamentosAtrasados.atual
      : null;

  // Decisão 242: as PPs a emitir que foram ao Comitê entram na aba PPs, com
  // o último pedido de cada uma (os cancelados já ficam de fora). A que foi
  // aprovada e virou PP sai daqui: ela já é uma linha gerada.
  const itemDoRealizado = new Map(
    itens.flatMap((it) => {
      const realizado = realizadosMap.get(it.id);
      return realizado ? [[realizado.id, it] as const] : [];
    }),
  );
  const nomeDoGrupo = new Map(grupos.map((g) => [g.id, g.nome]));
  // Mídia Off: a linha não tem item; vale "praça · veículo".
  const nomeDaOrigem = (id: string, item: string): string => {
    const linha = detalhe.midia?.linhas.find((l) => l.id === id);
    return nomeDaLinhaDoJob(
      {
        item,
        praca: linha?.praca ?? null,
        veiculo: detalhe.midia?.veiculos.find((v) => v.id === linha?.fornecedor_id)?.nome ?? null,
      },
      "—",
    );
  };
  const ppsNoComite: PPNoComite[] = [...aEmitirPorItemId.values()].flat().flatMap((a) => {
    const pedido = comiteDaPP.pedidos[a.id];
    if (!pedido) return [];
    const it = itemDoRealizado.get(a.item_realizado_id);
    return [
      {
        aEmitir: a,
        pedido,
        // Mídia Off: a linha não tem item; vale "praça · veículo".
        itemNome: it ? nomeDaOrigem(it.id, it.item) : "—",
        grupoNome: it?.grupo_id ? (nomeDoGrupo.get(it.grupo_id) ?? null) : null,
        acimaDoAprovado:
          pedido.status === "aprovado" &&
          !ppCobertaPeloComite(comiteDaPP.valorAprovado[a.id] ?? null, a.valor),
      },
    ];
  });

  // Sem "Voltar para aprovações" desde a decisão 099 (22/09/2026): a
  // produção não tem link para o financeiro — os módulos são isolados.
  // Desde a decisão 106 o voltar mora na faixa do projeto, e desde a 108
  // ele leva à página anterior. Isto é só a reserva, para quando não há
  // página anterior (link colado, aba nova): a lista para quem veio com
  // `?from=jobs`, o orçamento para os outros.
  // O job de pagamentos (decisão 266) não tem orçamento à vista: a reserva
  // é sempre a lista.
  const reservaDoVoltar =
    fromParam === "jobs" || detalhe.pagamentos
      ? "/jobs"
      : `/orcamentos/${raw.projeto_id}/${raw.orcamento_id}`;

  // Sem largura própria: tela principal ocupa a largura do layout (decisão 085).
  // O selo do cabeçalho: "Em faturamento" é o aberto com o envio completo
  // (decisão 094). As travas continuam lendo `job.status`.
  // Com o pedido de cancelamento no financeiro (decisão 169) o job fica
  // parado: o selo diz isso, e nada novo nasce nele — as portas abaixo se
  // fecham na tela, e os gatilhos do banco as fecham de novo.
  const jobAberto = job.status === "aberto" || job.status === "em_producao";
  const comPedido = cancelamento.pendente !== null && jobAberto;
  const statusExibido = jobStatusExibido(job.status, job.faturamento_enviado_em, comPedido);
  // O menu "⋯" do pedido: GP e administrador, job já aberto pelo financeiro
  // e sem pedido no ar.
  const mostraMenuDoJob =
    podePedirCancelamento && jobAberto && !comPedido && job.data_abertura_financeiro !== null;
  // O "Renomear job" do mesmo menu (decisão 296): GP e administrador, job
  // aberto (com pedido de cancelamento no ar também), fora o de pagamentos.
  // Muda o nome da produção e o do orçamento; o do financeiro fica.
  const podeRenomear =
    pode(session.activeRole, "jobs.renomear") && jobAberto && !detalhe.pagamentos;
  const ppsDoPedido: PPDoPedido[] = ppsDoJob
    .filter((pp) => pp.status !== "cancelada")
    .map((pp) => ({
      id: pp.id,
      codigo: pp.codigo,
      quem: pp.verba_producao
        ? rotuloDaVerba(tipoDaVerba(pp) ?? "producao")
        : pp.cartao_corporativo
          ? nomeDoCartaoCorporativo(pp.cartao_plataforma)
          : (pp.fornecedor_id ? fornecedoresPorId[pp.fornecedor_id] : null) ?? "—",
      valor: Number(pp.valor ?? 0),
      status: pp.status as PPDoPedido["status"],
    }));

  return (
    <div className="space-y-6">
      {emDecisao && embutido && <ModoEmbutido />}
      {emDecisao?.tipo === "pp" && (
        <EnvioAoComite enviadoPor={emDecisao.enviadoPor} enviadoEm={emDecisao.enviadoEm} motivo={emDecisao.motivo} />
      )}
      <div>
        {/* Faixa do projeto (decisão 106): a agregada e os jobs do projeto,
            os mesmos da agregada — sem os cancelados, menos este. */}
        <FaixaDoProjeto
          modulo="jobs"
          reservaDoVoltar={reservaDoVoltar}
          projeto={{
            nome: raw.projeto?.nome ?? "",
          }}
          agregadaHref={`/jobs/projeto/${raw.projeto_id}`}
          itens={itensDeJobs(
            "/jobs/",
            jobsDoProjeto,
            job.id,
            (status) => status !== "cancelado",
          )}
          ativo={job.id}
        />
        {/* O resumo tem largura fixa e fica ancorado à direita. O título
            cede espaço quebrando dentro da própria coluna, mas nunca abaixo
            de 18rem: sem esse piso (era `min-w-0` com `flex-1`, base 0)
            a linha nunca quebrava e, com a janela estreita, o card cobria
            o nome. Com o piso, quando os dois não cabem, o resumo desce
            para a linha de baixo — como na agregada de Orçamentos. */}
        <div className="mt-5 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-[18rem] flex-1">
            <p className="font-mono text-xs font-semibold text-muted-foreground">{job.codigo}</p>
            <div className="mt-1 flex flex-wrap items-center gap-3">
              <h1 className="text-3xl font-bold tracking-tight">{job.nome}</h1>
              <Badge className={cn("border", statusBadgeClasses(statusExibido))}>
                {jobStatusLabel(statusExibido)}
              </Badge>
              {/* Decisão 216: o job auditado pelo cliente. */}
              <SeloMidiaSystem midia={detalhe.midiaSystem} />
              {/* O "Editar" saiu na decisão 174: depois da abertura, o job
                  não muda — menos o nome da produção, que o "⋯" renomeia
                  (decisão 296). No lugar dele, a Equipe — membros do projeto,
                  responsáveis do job e a chave do envio de PP pelo
                  Produtor Responsável. */}
              {equipeDePagamentos && (
                <BotaoEquipeDoJobDePagamentos
                  equipe={equipeDePagamentos}
                  podeMudar={
                    pode(session.activeRole, "jobs.editar_equipe_de_pagamentos") ||
                    equipeDePagamentos.criadoPor === session.profile.id
                  }
                />
              )}
              {equipe && (
                <BotaoEquipe
                  equipe={equipe}
                  jobId={job.id}
                  podeMudarMembros={pode(session.activeRole, "projetos.editar_equipe")}
                  podeMudarChave={pode(session.activeRole, "jobs.liberar_envio_pp_produtor")}
                  podeTrocarResponsaveis={pode(session.activeRole, "jobs.trocar_responsaveis")}
                />
              )}
              {(mostraMenuDoJob || podeRenomear) && (
                <MenuDoJob
                  jobId={job.id}
                  jobCodigo={job.codigo}
                  pps={ppsDoPedido}
                  travaForaDasPPs={travaDoPedido}
                  podeCancelar={mostraMenuDoJob}
                  renomear={podeRenomear ? { nome: job.nome } : null}
                />
              )}
            </div>
          </div>

          {/* Alinha o topo do resumo com o topo das LETRAS do nome do job,
              não com o topo do bloco: 16px da linha do código + 4px do mt-1
              + 7px de folga entre a caixa de linha do h1 (text-3xl/36px) e
              o topo das maiúsculas da Inter. Medido no navegador. */}
          {itens.length > 0 && (
            <div className="mt-[27px]">
              <ResumoResultado
                valorJob={totaisJob.valorJob}
                deducoes={totaisJob.deducoesDoResultado}
                // Só o valor do job de hoje (volta atrás da decisão 151, em
                // 15/10/2026): o da abertura fica no card de Erratas e no
                // histórico da planilha.
                abertura={aberturaMidia}
                // Na Mídia Off quem muda o valor é a veiculação (decisão 275).
                mudancaDepoisDaAbertura="veiculacao"
                custoPlanejado={custoPlanejadoJob}
                custoRealizado={custoRealizadoJob}
                bvRealizado={bvRealizadoJob}
                moeda={versaoAprovada.moeda}
              />
            </div>
          )}
        </div>
      </div>

      {/* Devolvido pelo financeiro. A revisão e o reenvio acontecem no
          ORÇAMENTO, onde o formulário de abertura mora (decisão 057) — o
          antigo "Reenviar pra aprovação", que só trocava o status daqui,
          saiu em 08/09/2026. */}
      {job.status === "rejeitado_financeiro" && (
        <div className="rounded-2xl border border-california-red/30 bg-california-red/5 p-6 shadow-soft">
          <p className="text-xs font-semibold uppercase tracking-wider text-california-red mb-2">
            Motivo da rejeição pelo financeiro
          </p>
          {/* Quando, sem o nome de quem devolveu (decisão 136, pedido do
              Tiago): a produção fala com o financeiro, não com a pessoa. */}
          {job.devolvido_em && (
            <p className="mb-2 text-[13px] text-muted-foreground">
              Devolvido pelo Financeiro em {formatDataAsHoraBr(job.devolvido_em)}
            </p>
          )}
          <p className="text-sm text-foreground whitespace-pre-wrap">
            {job.motivo_rejeicao?.trim() || "— sem motivo informado"}
          </p>
          <p className="mt-3 text-xs text-muted-foreground">
            A abertura é revisada e reenviada pelo orçamento: o formulário
            abre preenchido com o que foi enviado desta vez.
          </p>
          {pode(session.activeRole, "jobs.enviar_abertura") && (
            <div className="mt-4">
              <Link
                href={`/orcamentos/${job.projeto_id}/${job.orcamento_id}?v=${job.versao_orcamento_aprovada_id}&abertura=revisar`}
                prefetch={false}
                className="inline-flex items-center gap-2 rounded-lg bg-california-red px-4 py-2 text-sm font-semibold text-white hover:bg-california-red-hover transition-colors"
              >
                <Undo2 className="h-4 w-4" />
                Revisar abertura
              </Link>
            </div>
          )}
        </div>
      )}

      {/* O pedido de cancelamento no ar e a recusa ainda não lida (decisão
          169), no mesmo lugar da devolução da abertura. */}
      {comPedido && cancelamento.pendente && (
        <FaixaCancelamentoSolicitado
          pedido={cancelamento.pendente}
          podeRetirar={podePedirCancelamento}
        />
      )}
      {!comPedido && jobAberto && cancelamento.recusaNaoVista && (
        <FaixaCancelamentoRecusado
          pedido={cancelamento.recusaNaoVista}
          podeDispensar={
            session.activeRole === "administrador" ||
            session.activeRole === "gerente_producao" ||
            session.activeRole === "produtor"
          }
        />
      )}

      {/* Decisão 333: a errata que o financeiro devolveu, no mesmo lugar da
          abertura devolvida. Sai quando a correção é enviada. */}
      {devolucaoPendente && (
        <ErrataDevolvidaFaixa
          jobId={job.id}
          devolucao={devolucaoPendente}
          papel={papelNaErrata}
          temPronta={errataPronta !== null}
          savesCancelados={savesDaDevolucao}
        />
      )}

      {/* Decisão 295: faixa de envio para faturamento rejeitado pelo
          financeiro. Visível até o GP dispensar com "Entendi". */}
      {envioRejeicao && (
        <EnvioRejeitadoFaixa
          jobId={params.jobId}
          envioId={envioRejeicao.envioId}
          rejeitadoPorNome={envioRejeicao.rejeitadoPorNome}
          rejeitadoEm={envioRejeicao.rejeitadoEm}
          motivo={envioRejeicao.motivo}
          valorFaturado={envioRejeicao.valorFaturado}
        />
      )}

      <JobTabs
        abaInicial={abaInicial}
        info={
          <div className="space-y-4">
            <FichaJob
              descritivo={job.observacoes}
              etapas={etapasDoJob}
              job={{
                codigo: job.codigo,
                nome: job.nome,
                // O cliente do job (decisão 215): o do orçamento, do
                // cadastro de clientes.
                clienteNome: raw.cliente?.nome_fantasia ?? null,
                // Categoria do job = `jobs.categoria_id`, que só é gravado
                // quando o financeiro abre o job (e a abertura a exige).
                // Na fila, ou devolvido, vale a do orçamento — a mesma
                // regra da aba Informações da abertura (decisão 111). Job
                // aberto nunca cai no fallback: a dele já está gravada.
                categoriaNome:
                  raw.categoria?.nome ?? raw.orcamento?.categoria?.nome ?? null,
                // Serviço do job = `jobs.servico_id` (gravado na abertura,
                // decisão 055), com o do orçamento como fallback. Antes
                // esta ficha lia a categoria do PROJETO, que virou legada
                // em 02/09/2026 e fica vazia em projeto novo.
                servicoNome:
                  raw.servico?.nome ?? raw.orcamento?.servico?.nome ?? null,
                produto: job.produto,
                regionalNome: raw.regional?.nome ?? null,
                cidade: job.cidade,
                competenciaTrimestre: job.competencia_trimestre,
                competenciaAno: job.competencia_ano,
                competencias,
                dataInicio: job.data_inicio_prevista,
                dataFim: job.data_fim_prevista,
                dataAbertura: job.data_abertura_financeiro,
                abertoPorNome,
                dataPrevistaFaturamento: job.data_prevista_faturamento,
                semFaturamento: Number(job.faturamento_previsto ?? 0) <= 0.004,
              }}
              projeto={{
                id: raw.projeto_id,
                nome: raw.projeto?.nome ?? "—",
                dataInicio: raw.projeto?.data_inicio_prevista ?? null,
                dataFim: raw.projeto?.data_fim_prevista ?? null,
                apresentacoes: detalhe.apresentacoesDoProjeto,
              }}
              jobsDoProjeto={
                comPedido
                  ? jobsDoProjeto.map((j) => (j.id === job.id ? { ...j, status: statusExibido } : j))
                  : jobsDoProjeto
              }
              jobAtualId={job.id}
              jobLinkSuffix={jobLinkSuffix}
              gpNome={raw.responsavel?.nome ?? null}
              pagamentos={detalhe.pagamentos}
              produtorNome={raw.produtor?.nome ?? null}
              origem={{
                projetoHref: `/orcamentos/${raw.projeto_id}`,
                // Aponta para a VERSÃO, não para o orçamento: o rótulo é
                // "Orçamento aprovado", e o que foi aprovado é a versão. A
                // tela da versão tem o caminho de volta ao orçamento.
                orcamentoHref: `/orcamentos/${raw.projeto_id}/${raw.orcamento_id}/versoes/${raw.versao_orcamento_aprovada_id}`,
                versaoLabel,
              }}
              contatos={contatosCobranca}
              statusBadgeClasses={statusBadgeClasses}
            />

            {/* Na Mídia Off não há errata (a planilha da mídia não tem o
                "Editar planilha"): a campanha muda pelo card "Planejado e
                realizado", na Planilha Interna, que guarda o registro
                (decisão 275). O card de Erratas ficava vazio e mandava
                usar um botão que não existe — Tiago, 23/11/2026: "Pode
                tirar". */}
            {detalhe.midia === null && (
            <ErratasCard
              erratas={erratas}
              devolucoes={devolucoesDaErrata}
              valorJobAbertura={
                raw.valor_job_abertura !== null &&
                raw.valor_job_abertura !== undefined
                  ? Number(raw.valor_job_abertura)
                  : null
              }
              faturamentoPrevistoAbertura={
                raw.faturamento_previsto_abertura !== null &&
                raw.faturamento_previsto_abertura !== undefined
                  ? Number(raw.faturamento_previsto_abertura)
                  : null
              }
              // Recalculados dos itens, não lidos de `jobs.valor_total`: a
              // coluna é um espelho denormalizado e o card não pode divergir
              // da planilha logo acima.
              valorJobAtual={totaisJob.valorJob}
              faturamentoPrevistoAtual={totaisJob.faturamentoPrevisto}
              moeda={versaoAprovada.moeda}
              // A errata pronta para envio (decisão 159) entra no topo.
              pronta={errataPronta}
            />
            )}

            {/* As edições do orçado feitas pelo financeiro (decisão 115):
                a produção vê o que mudou e quem mudou. O card só existe
                depois da primeira. */}
            <AlteracoesFinanceiroCard
              alteracoes={detalhe.alteracoesFinanceiro}
              moeda={versaoAprovada.moeda}
            />
          </div>
        }
        planilha={
          // Decisão 236: o sócio do job (a Robotech, nos jobs da Ventura) e
          // os custos que ele pagou, para a planilha, a calha e o painel.
          <CustosDoSocioProvider
            value={{
              socio: detalhe.socioDoJob,
              custos: detalhe.custosDoSocio,
              jobAberto: jobAceitaEnvioDePP(job.status as JobStatus),
            }}
          >
          <JobRealizadoSection
            confirmarSaidaParaOrcamento={false}
            // O "Editar orçado" é do financeiro (decisão 115); aqui a
            // produção corrige pela errata.
            edicaoDoFinanceiro={null}
            // Decisão 259: os pagamentos atrasados do job fechado.
            pagamentosAtrasados={pagamentosAtrasadosDaPlanilha}
            // A linha de parâmetros (decisão 224). A produção a muda pelo
            // "Editar planilha", que vira errata (decisão 233), com a trava
            // da errata: sem envio para faturamento (no mensal, de nenhum
            // mês — os parâmetros mexem em todos). O câmbio não segue depois.
            parametrosDoJob={{
              parametros: parametrosGravadosDe(versaoAprovada),
              edicao:
                !comPedido && papelNaErrata !== null && jobAceitaAcoesPlanilha(job.status)
                  ? {
                      naFila: false,
                      travaDosParametros:
                        envioFaturamento !== null ||
                        detalhe.faturamentoMensal.some((m) => m.envio !== null)
                          ? MENSAGEM_PARAMETROS_DEPOIS_DO_ENVIO
                          : detalhe.faturamentoEnvioUnico?.peloFinanceiro ||
                              detalhe.faturamentoMensal.some((m) => m.peloFinanceiro)
                            ? MENSAGEM_PARAMETROS_DEPOIS_DO_NOVO_FATURAMENTO
                            : null,
                      cambioDepoisDaTrava: false,
                    }
                  : null,
            }}
            // O Totais fecha sobre o job de hoje (15/10/2026).
            aberturaDoJob={null}
            // Decisão 159: o GP registra a errata; o produtor a deixa
            // pronta para envio.
            papelNaErrata={comPedido ? null : papelNaErrata}
            errataPronta={errataPronta}
            midia={detalhe.midia}
            // O histórico de versões da planilha (decisão 186).
            comHistorico
            interno={detalhe.interno}
            midiaTradicional={detalhe.midiaTradicional}
            pagamentos={detalhe.pagamentos}
            podeCadastrarFornecedor={podeCadastrarFornecedor}
            podeEditarFornecedor={podeEditarFornecedor}
            savePorItem={detalhe.savePorItem}
            saldosDeSave={detalhe.saldosDeSave}
            clienteNome={detalhe.clienteNome}
            // O destaque é da planilha do financeiro, na aprovação de save
            // (decisão 099): a produção não destaca linha nenhuma.
            destacarItens={[]}
            linhasDaRevisao={[]}
            job={{
              id: job.id,
              codigo: job.codigo,
              nome: job.nome,
              status: job.status,
              projeto_id: job.projeto_id,
              orcamento_id: job.orcamento_id,
              versao_orcamento_aprovada_id: job.versao_orcamento_aprovada_id,
              empresa_id: job.empresa_id,
              responsavel_id: job.responsavel_id,
            }}
            nomeJob={raw.orcamento?.nome ?? job.nome}
            versao={{
              id: versaoAprovada.id,
              numero_versao: versaoAprovada.numero_versao,
              moeda: versaoAprovada.moeda,
              percentual_honorarios: Number(versaoAprovada.percentual_honorarios),
              percentual_imposto: Number(versaoAprovada.percentual_imposto),
              percentual_int_taxes: Number(versaoAprovada.percentual_int_taxes ?? 0),
              int_transaction_costs: Number(
                versaoAprovada.int_transaction_costs ?? 0,
              ),
              moeda_estrangeira: versaoAprovada.moeda_estrangeira ?? null,
              cambio_compra:
                versaoAprovada.cambio_compra === null ||
                versaoAprovada.cambio_compra === undefined
                  ? null
                  : Number(versaoAprovada.cambio_compra),
            }}
            modeloPlanilha={detalhe.modeloPlanilha}
            // Modelo mensal (decisão 078): a régua de meses troca de mês
            // pela URL, sempre na aba da planilha.
            meses={detalhe.meses}
            faturamentoMensal={detalhe.faturamentoMensal}
            mesPedido={searchParams?.mes}
            hrefPlanilha={`/jobs/${job.id}?aba=planilha${
              fromParam === "jobs" || fromParam === "financeiro"
                ? `&from=${fromParam}`
                : ""
            }${
              // Decisão 353: aberta pelo Comitê, trocar de mês na régua não
              // tira a barra de decisão.
              emDecisao ? `&comite=${emDecisao.id}${embutido ? "&embutido=1" : ""}` : ""
            }`}
            grupos={grupos}
            itens={itens}
            realizadosMap={realizadosMap}
            categoriasMap={categoriasMap}
            podeAcoes={podeAcoesPlanilha && !comPedido && !emDecisao}
            podeMexerNoSave={podeMexerNoSave && !comPedido && !emDecisao}
            // Decisão 325: o "+" do save que não abre diz por quê.
            motivoSemSave={
              !podeMexerNoSave
                ? "O save do job é do administrador e dos GPs."
                : comPedido
                  ? "Job com pedido de cancelamento em análise: o save fica parado até o financeiro decidir."
                  : emDecisao
                    ? "Planilha aberta pelo Comitê: só para consulta."
                    : null
            }
            podeExportarInterna={podeExportarInterna}
            podeGerarPP={podeGerarPP && !comPedido && !emDecisao}
            comiteDaPP={comiteDaPP}
            // Aberta pela caixa do Comitê: só leitura, com a barra de decisão.
            emDecisaoPP={emDecisao?.tipo === "pp" ? { ...emDecisao, embutido } : null}
            papelEnviaPP={papelEnviaPP && !comPedido && !emDecisao}
            papelCorrigeNf={papelCorrigeNf}
            ppsQuePossoPrestarContas={ppsQuePossoPrestarContas}
            midiaSystem={detalhe.midiaSystem}
            podeConfirmarBv={podeConfirmarBv && !comPedido && !emDecisao}
            podeAnexarDocumentosDaMidia={podeAnexarDocumentosDaMidia && !comPedido && !emDecisao}
            // Decisão 265: a nota do Novo faturamento trava como o envio.
            jaEnviadoParaFaturamento={
              envioFaturamento !== null
                ? "envio"
                : detalhe.faturamentoEnvioUnico?.peloFinanceiro
                  ? "financeiro"
                  : false
            }
            // Revisão da 337 (21/12/2026): o Novo faturamento que cobre o
            // previsto, no centavo e sem tolerância, fecha como o envio — a
            // mesma régua de `montarErrata` (coluna `faturamento_previsto`).
            novoFaturamentoCompleto={
              envioFaturamento === null &&
              (detalhe.faturamentoEnvioUnico?.peloFinanceiro?.total ?? 0) > 0.005 &&
              Math.round((detalhe.faturamentoEnvioUnico?.peloFinanceiro?.total ?? 0) * 100) >=
                Math.round(Number(job.faturamento_previsto ?? 0) * 100)
            }
            ppsPorItemId={ppsPorItemId}
            aEmitirPorItemId={aEmitirPorItemId}
            tomadoresDaNf={tomadoresDaNf}
            tomadorPorEmpresa={tomadorPorEmpresa}
            cnpjPadraoDaPP={cnpjPadraoDaPP}
            fornecedores={fornecedores}
            empresas={empresas}
            responsaveis={responsaveis}
            bvsPorItem={bvsPorItem}
          />
          </CustosDoSocioProvider>
        }
        ppsCount={ppsDoJob.filter((p) => p.status !== "cancelada").length}
        pps={
          <JobPPsSection
            pps={ppsDoJob}
            fornecedoresPorId={fornecedoresPorId}
            codigoDoJob={job.codigo}
            nomeDoJob={job.nome}
            editable={podeGerarPP && !comPedido && !emDecisao}
            podeEnviar={podeEnviarPP && !comPedido && !emDecisao}
            papelEnviaPP={papelEnviaPP && !comPedido && !emDecisao}
            podePrestarContas={ppsQuePossoPrestarContas}
            noComite={ppsNoComite}
            midiaSystem={detalhe.midiaSystem}
            // Decisão 160: o envio, o formulário e a PP ao lado dos
            // documentos também pela aba — com o que o painel do item usa.
            statusDoJob={job.status}
            // Decisão 259: a PP de pagamento atrasado editada pela aba.
            pagamentoAtrasadoAberto={liberacaoAbertaDoJob}
            podeConcluirPPsAtrasadas={pagamentosAtrasadosDaPlanilha.podeCriarLinha}
            tomadoresDaNf={tomadoresDaNf}
            tomadorPorEmpresa={tomadorPorEmpresa}
            empresas={empresas}
            planejadoPorItem={Object.fromEntries(
              itens.flatMap((it) => {
                const realizado = realizadosMap.get(it.id);
                return realizado ? [[realizado.id, Number(it.total_planejado ?? 0)]] : [];
              }),
            )}
            // Decisão 173: a PP gerada se edita também pela aba, no mesmo
            // formulário do painel do item — com o que o painel recebe.
            edicaoDaPP={
              podeGerarPP && !comPedido && !emDecisao
                ? {
                    comiteDaPP,
                    jobId: job.id,
                    jobEmpresaId: job.empresa_id ?? "",
                    fornecedores,
                    empresas,
                    podeCadastrarFornecedor,
                    podeEditarFornecedor,
                    cnpjPadraoDaPP,
                    // Revisão da 153 (19/10/2026): o "Reemitir PP" da aba
                    // abre o formulário na PP a emitir que voltou.
                    aEmitirReemitidas: [...aEmitirPorItemId.values()]
                      .flat()
                      .filter((a) => a.refaz !== null),
                    itens: Object.fromEntries(
                      itens.flatMap((it) => {
                        const realizado = realizadosMap.get(it.id);
                        return realizado
                          ? [
                              [
                                realizado.id,
                                {
                                  nome: it.item,
                                  orcado: Number(it.total_orcado ?? 0),
                                  linhaVermelha: it.linha_vermelha,
                                  realizado: Number(realizado.total_realizado ?? 0),
                                  planejado: Number(it.total_planejado ?? 0),
                                  unitario: Number(it.valor_unitario_planejado ?? 0),
                                  quantidade: Number(it.quantidade_planejada ?? 0),
                                  diasMeses: Number(it.dias_meses_planejado ?? 0),
                                  concluido: realizado.pps_concluidas_em != null,
                                },
                              ],
                            ]
                          : [];
                      }),
                    ),
                  }
                : null
            }
          />
        }
        ppsChat={
          <JobPPsChatFab
            jobId={job.id}
            jobCodigo={job.codigo}
            itens={threadChatPPs}
            minhaArea={AREA_PRODUCAO}
            naoLidasIniciais={naoLidasPPs}
            podeEnviar={pode(session.activeRole, "chat.enviar")}
          />
        }
        chatCount={naoLidas}
        chat={
          <JobChatSection
            jobId={job.id}
            jobCodigo={job.codigo}
            itens={threadChat}
            naoLidas={naoLidas}
            minhaArea={AREA_PRODUCAO}
            podeEnviar={pode(session.activeRole, "chat.enviar")}
          />
        }
      />

      {/* Fora das abas de propósito: as ações são do job, não da aba de
          Informações. Substitui o card "Status", que vivia no corpo da aba
          — ver <BarraAcoesJob>. Aberta pelo Comitê (decisão 223), a página
          é só para decidir: a barra de faturamento e encerramento sai, e a
          de decisão fica sozinha no rodapé. */}
      {!emDecisao && (
      <BarraAcoesJob
        jobId={job.id}
        jobCodigo={job.codigo}
        status={job.status}
        // Decisão 259: o rodapé do job fechado diz que há pagamentos
        // atrasados liberados.
        pagamentosAtrasadosLiberados={liberacaoAbertaDoJob !== null}
        orcamentoHref={`/orcamentos/${job.projeto_id}/${job.orcamento_id}?v=${job.versao_orcamento_aprovada_id}`}
        podeEnviarFaturamento={podeEnviarFaturamento && !comPedido}
        aberturaEmRevisao={job.abertura_em_revisao}
        // Errata pronta parada trava o envio para faturamento (decisão 159).
        errataProntaParada={errataPronta !== null}
        errataDevolvida={devolucaoPendente !== null}
        faturamentoPrevisto={totaisJob.faturamentoPrevisto}
        // Dos itens, e não da coluna `jobs.faturamento_save_previsto`: a
        // coluna é espelho denormalizado, e o drawer não pode divergir da
        // planilha que está logo acima dele.
        faturamentoSavePrevisto={totaisJob.save.receita}
        pagoSoPorSave={pagoSoPorSave}
        dataPrevistaFaturamento={job.data_prevista_faturamento}
        portais={portaisDoCliente}
        contextoDoEnvio={{
          tenantId: job.tenant_id,
          cnpjCliente: detalhe.cnpjCliente,
          cnpjsDoCliente: detalhe.cnpjsDoCliente,
          contatosCobranca,
        }}
        moeda={versaoAprovada.moeda}
        // Fee, Always On e Mídia Off faturam mês a mês (decisões 078 e 167).
        faturamentoPorMes={
          detalhe.modeloPlanilha === "mensal" || detalhe.modeloPlanilha === "midia_off"
        }
        // Mídia Off (decisão 167): encerra pelo botão de sempre, depois da
        // veiculação e com as PPs do repasse pagas (entrega 3).
        midiaOff={detalhe.midia !== null}
        // Decisão 274: AP, PI e a NF de cada veículo travam o envio do mês.
        faltaParaEnviarDaMidia={detalhe.midia?.faltaPorMes ?? {}}
        faturamentoMensal={detalhe.faturamentoMensal}
        podeEnviarFaturamentoMensal={detalhe.podeEnviarFaturamentoMensal}
        faturamentoEnvioUnico={detalhe.faturamentoEnvioUnico}
        fechamento={detalhe.fechamento}
        podeEncerrar={detalhe.podeEncerrar && !comPedido}
        cancelamentoPendente={comPedido}
        // Os pedidos de save que seguram faturamento e encerramento
        // (decisão 099) saem do mesmo save da Planilha Interna.
        savePorItem={detalhe.savePorItem}
        // O card de Totais do fechamento (decisão 087) usa os mesmos dados
        // da Planilha Interna — nenhuma consulta nova.
        totais={{
          itens,
          realizadosMap,
          bvsPorItem,
          jobAberto:
            job.status !== "aguardando_abertura" &&
            job.status !== "rejeitado_financeiro",
          percentualHonorarios: Number(versaoAprovada.percentual_honorarios),
          percentualImposto: Number(versaoAprovada.percentual_imposto),
          moeda: versaoAprovada.moeda,
          modeloPlanilha: detalhe.modeloPlanilha,
          internacional: detalhe.internacional,
          moedaEstrangeira: detalhe.moedaEstrangeira,
          // Mídia Off: o card de Totais do encerramento é o da mídia.
          midia: detalhe.midia?.params ?? null,
        }}
      />
      )}
    </div>
  );
}
