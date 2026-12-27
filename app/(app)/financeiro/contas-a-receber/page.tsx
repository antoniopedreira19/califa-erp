import { redirect } from "next/navigation";
import { Receipt } from "lucide-react";
import { modeloDoOrcamentoEmbutido } from "@/lib/types";
import { PageHeader } from "@/components/ui/page-header";
import { requireSession } from "@/lib/auth/session";
import { pode } from "@/lib/permissoes";
import { createClient } from "@/lib/supabase/server";
import { Suspense } from "react";
import { ContasReceberTabs } from "./tabs";
import { CreditosDeSave } from "./creditos-de-save";
import { lerCreditosDeSave } from "./dados-creditos-de-save";
import {
  FaturamentoList,
  type FaturamentoPendenteRow,
  type FaturadoRow,
  type NotaDoLote,
} from "./faturamento-list";
import { TitulosList, type TituloRow } from "./titulos-list";
import { recebimentoDaNota } from "./situacao-da-nota";
import { cnpjsDoCliente, type OutroCnpjLido } from "@/lib/clientes/cnpjs";
import type { CnpjsDoCliente, InfoJob, JobDoFaturar } from "./faturar-drawer";
import {
  contatosDeCobrancaPorJob,
  type ContatoCobranca,
} from "@/lib/data/contatos-cobranca";
import type {
  ContaBancaria,
  PlanoContaTipo,
  PlanoContaSubtipo,
} from "@/lib/types";
import { nomeDoJobNoFinanceiro } from "@/lib/types";
import { chaveDaLinhaDaFila, chaveDoRecebidoAntes, chaveInfoDoEnvio } from "./chave-info";
import { SELECT_RECEBIDO_ANTES, recebidosAntesPorChave } from "./dados-do-recebido-antes";
import type { CambioDoJob, RecebidoAntesDaNf } from "./recebimento-antes-nf-dialog";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";
import { SELECT_ESTORNO_DE_BAIXA } from "@/lib/data/estornos-de-baixa";
import { mapearUltimasRetencoes } from "@/lib/data/baixas-do-documento";
import {
  ORIGENS_DO_ESTORNO_A_RECEBER,
  SELECT_AVULSA_A_RECEBER,
  SELECT_BAIXA_DA_AVULSA_A_RECEBER,
  SELECT_BAIXA_DA_NOTA,
  SELECT_TITULO_A_RECEBER,
  SELECT_TRANSFERENCIA,
  consultarJobsDasNotas,
  listaDeClientes,
  listaDeFornecedores,
  montarTitulosAReceber,
  parcelasDasNotas,
} from "./dados-dos-titulos";
import { carregarCadastroFiscal } from "@/lib/fiscal/cadastro";
import { montarFiscalDoFaturar } from "@/lib/fiscal/faturar";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import { carregarExtrasDaPlanilha } from "@/lib/data/planilha-de-titulos";
import { idsDaPlanilha } from "../conciliacao/linhas-da-aba";
import { todasAsLinhas } from "@/lib/supabase/todas-as-linhas";
import { lerMesesDoNovoFaturamento } from "./meses-do-novo-faturamento";
import { ehNotasDeSocio } from "@/lib/financeiro/notas-de-socio";
import { lerRecorte } from "@/lib/financeiro/resumo";

export const dynamic = "force-dynamic";

export default async function ContasReceberPage({
  searchParams,
}: {
  searchParams?: {
    filtro?: string;
    /** O recorte de um número do Resumo da Central (decisão 315). */
    vence?: string;
    grupo?: string;
    titulo?: string;
  };
}) {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    redirect("/home?reason=sem_permissao_financeira");
  }

  const supabase = createClient();
  const tenantId = session.activeTenant.id;
  const hoje = hojeEmSaoPauloIso();

  // Todas as leituras em paralelo — regra de performance do projeto.
  const [
    pendentesRes,
    faturadosRes,
    titulosRes,
    baixasRes,
    estornosRes,
    avulsasReceberRes,
    baixasAvulsasRes,
    transferenciasRes,
    contasRes,
    tiposRes,
    subtiposRes,
    empresasRes,
    clientesRes,
    fornecedoresRes,
    jobsRes,
    enviosRes,
    regionaisRes,
    ultimasRetencoesRes,
    recebidosAntesRes,
    cadastroFiscal,
    pjsRes,
    jobsDoFaturarRes,
  ] = await Promise.all([
    supabase
      .from("vw_faturamento_pendente")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("data_prevista", { ascending: true, nullsFirst: false }),
    // Notas já emitidas: continuam na aba Faturamento, em verde.
    supabase
      .from("faturamentos")
      .select(`
        id, numero_nf, data_emissao, valor_total, descricao, cnae, anexo_nf_path,
        cnpj_tomador, tomador_nao_informado, estabelecimento_id, fiscal_cnae_id,
        empresa_id, origem_tipo, cliente_id, fornecedor_id, faturado_pelo_financeiro, mes_novo_faturamento,
        plano_conta_tipo_id, plano_conta_subtipo_id,
        itens:faturamento_itens(id, origem_tipo, origem_id, envio_parcela_id, valor, job_planilha_nome, mes_referencia),
        rateio:faturamentos_regionais(percentual, regional:regionais(nome))
      `)
      .eq("tenant_id", tenantId)
      .eq("status", "emitido")
      .order("data_emissao", { ascending: false }),
    // Todos os títulos: a situação de cada nota emitida na aba Faturamento
    // sai deles (decisão 260). O atalho "vencidas" da Home corta só a aba
    // Títulos a Receber, na montagem (`apenasVencidas`).
    supabase
      .from("titulos_receber")
      .select(SELECT_TITULO_A_RECEBER)
      .eq("tenant_id", tenantId)
      .order("data_vencimento", { ascending: true }),
    // As baixas dos títulos das notas (decisão 125: pode haver várias por
    // título), com conta, centro de custo e impostos retidos — o popup do
    // olho e o "falta R$ X" da linha.
    supabase
      .from("lancamentos_financeiros")
      .select(SELECT_BAIXA_DA_NOTA)
      .eq("tenant_id", tenantId)
      .eq("origem", "titulo_baixa")
      .not("titulo_receber_id", "is", null),
    // Estornos das baixas (decisão 120): o popup do olho lista, e a linha
    // mostra "estornado R$ X".
    supabase
      .from("lancamentos_financeiros")
      .select(SELECT_ESTORNO_DE_BAIXA)
      .eq("tenant_id", tenantId)
      .in("origem", ORIGENS_DO_ESTORNO_A_RECEBER)
      .not("estorno_de_lancamento_id", "is", null),
    // Recebimento avulso e rendimento (decisão 124): contas avulsas de
    // natureza entrada, marcadas por `tipo_entrada`. Entram na mesma lista
    // dos títulos das notas.
    supabase
      .from("contas_avulsas")
      .select(SELECT_AVULSA_A_RECEBER)
      .eq("tenant_id", tenantId)
      .not("tipo_entrada", "is", null)
      .order("data_pagamento", { ascending: true }),
    // As baixas desses títulos, do mesmo jeito que as das notas.
    supabase
      .from("lancamentos_financeiros")
      .select(SELECT_BAIXA_DA_AVULSA_A_RECEBER)
      .eq("tenant_id", tenantId)
      .eq("origem", "avulsa_baixa")
      .eq("natureza", "entrada")
      .not("conta_avulsa_id", "is", null),
    // Transferências entre contas (decisão 124). Duas FKs para
    // contas_bancarias: o embed precisa dizer qual é qual.
    supabase
      .from("transferencias_contas")
      .select(SELECT_TRANSFERENCIA)
      .eq("tenant_id", tenantId)
      .order("data_prevista", { ascending: true }),
    supabase
      .from("contas_bancarias")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("ativo", true)
      .neq("tipo", "cartao_credito")
      .returns<ContaBancaria[]>(),
    supabase
      .from("plano_contas_tipos")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("ativo", true)
      .order("codigo")
      .returns<PlanoContaTipo[]>(),
    supabase
      .from("plano_contas_subtipos")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("ativo", true)
      .order("codigo")
      .returns<PlanoContaSubtipo[]>(),
    supabase
      .from("empresas")
      // `cnpj`: a empresa gerencial que é a PJ de um CNPJ só (a Hitlab) já
      // traz o CNPJ emissor dela no Faturar (módulo fiscal, 02/10/2026).
      .select("id, razao_social, nome_fantasia, cnpj")
      .eq("tenant_id", tenantId)
      .eq("ativo", true)
      .order("razao_social"),
    supabase
      .from("clientes")
      .select("id, nome_fantasia, razao_social, cnpj, percentual_honorarios_padrao, outros_cnpjs:cliente_cnpjs(cnpj, nome, ativo)")
      .eq("tenant_id", tenantId)
      .eq("status", "ativo")
      .order("nome_fantasia"),
    // Decisão 255: sem o corte de 1.000 linhas do PostgREST.
    todasAsLinhas((de, ate) =>
      supabase
        .from("fornecedores")
        .select("id, nome, razao_social")
        .eq("tenant_id", tenantId)
        .eq("status", "ativo")
        .order("nome")
        .order("id")
        .range(de, ate),
    ),
    // Códigos dos jobs cobertos pelas notas. Limite alto o bastante para o
    // histórico e baixo o bastante para não virar varredura.
    consultarJobsDasNotas(supabase, tenantId),
    // O que a produção mandou no envio para faturamento: a PO e a instrução
    // do GP sobre como a nota deve ser descrita. É o conteúdo do botão `i`
    // (31/08/2026). Um registro por job, tabela pequena — entra na mesma
    // onda paralela, sem custo de ida e volta extra.
    // Desde a decisão 123 o envio também traz os anexos da PO — pela FK do
    // envio, que a parcela (junção envio × nota) tornaria ambígua.
    // ADR 295 (B): sem filtro rejeitado_em — a NF já foi emitida com base neste envio;
    // exibir PO/instrução original no botão "i" independe de o envio ter sido rejeitado depois.
    supabase
      .from("jobs_envio_faturamento")
      .select(
        "id, job_id, mes, rejeitado_em, numero_po, descricao_nf, enviado_por, enviado_em, anexos:jobs_envio_faturamento_anexos!jobs_envio_faturamento_anexos_envio_id_fkey(id, nome_arquivo, path, mime_type, tamanho_bytes)",
      )
      .eq("tenant_id", tenantId),
    // As regionais do rateio da nota avulsa (decisão 086). O drawer oferece
    // só as da empresa emissora; inativas vêm para a nota antiga ler certo.
    supabase
      .from("regionais")
      .select("id, nome, ativo, empresa_id")
      .eq("tenant_id", tenantId)
      .order("nome"),
    // As alíquotas da última retenção de cada cliente, para o "Repetir as
    // alíquotas" da baixa (decisão 125, D6 2a).
    supabase
      .from("vw_retencao_mais_recente")
      .select("natureza, parte_id, referencia, data_movimento, aliquotas")
      .eq("tenant_id", tenantId)
      .eq("natureza", "entrada"),
    // O recebido antes da NF que ainda espera a nota (decisão 130): o selo
    // da linha da aba Faturamento e a parcela 1 travada do Faturar.
    supabase
      .from("recebimentos_antes_nf")
      .select(SELECT_RECEBIDO_ANTES)
      .eq("tenant_id", tenantId)
      .eq("status", "aguardando")
      .order("data", { ascending: true })
      .order("created_at", { ascending: true }),
    // Módulo fiscal (02/10/2026): o cadastro de impostos — CNPJs emissores,
    // CNAEs de cada um, regimes e feriados — para o CNPJ emissor, a lista
    // de CNAEs e o bloco "Impostos desta nota" do Faturar.
    carregarCadastroFiscal(supabase, tenantId),
    // O nome curto de cada PJ ("DARF da California pela matriz").
    supabase
      .from("empresas_contabeis")
      .select("id, nome_fantasia, razao_social")
      .eq("tenant_id", tenantId),
    // Decisão 184: de onde o Faturar tira empresa (gerencial), regional e
    // cliente — da nota de job e da avulsa referente a um job, que é
    // escolhido nesta mesma lista.
    supabase
      .from("jobs")
      // Decisão 229: o modelo da planilha e a moeda e a cotação de compra
      // da versão aprovada — o job internacional recebe pelo câmbio fechado.
      .select(
        "id, codigo, nome, nome_financeiro, status, empresa_id, regional_id, cliente_id, faturamento_previsto, faturamento_save_previsto, " +
          "orcamento:orcamentos(planilha_midia, categoria:categorias_dominio!categoria_id(modelo_planilha)), " +
          "versao:versoes_orcamento!versao_orcamento_aprovada_id(moeda_estrangeira, cambio_compra)",
      )
      .eq("tenant_id", tenantId)
      .in("status", ["aberto", "em_producao", "encerrado", "finalizado"])
      .order("codigo", { ascending: false }),
  ]);

  for (const [nome, res] of [
    ["pendentes", pendentesRes],
    ["faturados", faturadosRes],
    ["titulos", titulosRes],
    ["envios", enviosRes],
    ["regionais", regionaisRes],
    ["avulsas_receber", avulsasReceberRes],
    ["baixas_avulsas", baixasAvulsasRes],
    ["transferencias", transferenciasRes],
    ["estornos", estornosRes],
    ["baixas", baixasRes],
    ["ultimas_retencoes", ultimasRetencoesRes],
    ["recebidos_antes", recebidosAntesRes],
    ["pjs", pjsRes],
    ["jobs_do_faturar", jobsDoFaturarRes],
  ] as const) {
    if (res.error) console.error(`[cr.${nome}]`, res.error.message);
  }

  const clientesList = listaDeClientes(clientesRes.data);
  const fornecedoresList = listaDeFornecedores(fornecedoresRes.data);
  const empresasList = (empresasRes.data ?? []).map(
    (e: { id: string; razao_social: string | null; nome_fantasia: string | null }) => ({
      id: e.id,
      nome: e.razao_social ?? e.nome_fantasia ?? "",
    }),
  );
  const jobsList = (jobsRes.data ?? []) as Array<{
    id: string;
    codigo: string;
    nome: string;
    nome_financeiro: string | null;
  }>;

  const nomeCliente = new Map(clientesList.map((c) => [c.id, c.nome]));
  const nomeFornecedor = new Map(fornecedoresList.map((f) => [f.id, f.nome]));
  const jobPorId = new Map(jobsList.map((j) => [j.id, j]));
  // Decisão 260 (regra do Tiago, 16/11/2026): no financeiro, o nome do job é
  // sempre o que o financeiro deu na abertura (decisão 243), nunca o da
  // produção. A fila (`vw_faturamento_pendente`) e o cadastro trazem o da
  // produção em `nome`.
  const nomeDoJob = new Map<string, string>();
  for (const j of [
    ...jobsList,
    ...((jobsDoFaturarRes.data ?? []) as unknown as Array<{ id: string; nome: string; nome_financeiro: string | null }>),
  ])
    nomeDoJob.set(j.id, nomeDoJobNoFinanceiro(j));
  const regionaisList = (regionaisRes.data ?? []) as Array<{
    id: string;
    nome: string;
    ativo: boolean;
    empresa_id: string;
  }>;

  // A segunda onda, em paralelo: o que depende da primeira.
  // - Quem cobrar, por job (docs/decisions/012). Uma query só para a tela
  //   inteira — depende de `jobsList`. Job anterior a 17/08/2026 não
  //   aparece no mapa.
  // - A nota do envio em lote (decisão 188, entrega 2) de cada nota de job
  //   que espera faturamento: a fila junta as partes dos jobs numa linha só.
  //   Depende das notas pendentes, para não ler o histórico inteiro.
  const idsNotasPendentes = [
    ...new Set(
      (pendentesRes.data ?? [])
        .map((r) => r.envio_nota_id as string | null)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const [contatosPorJob, notasDoLoteRes] = await Promise.all([
    contatosDeCobrancaPorJob(
      jobsList.map((j) => j.id),
      session.activeTenant.id,
    ),
    idsNotasPendentes.length
      ? supabase
          .from("jobs_envio_faturamento_notas")
          .select(
            "id, lote_nota:envios_faturamento_lote_notas!jobs_envio_faturamento_notas_lote_nota_id_fkey(id, ordem, tomador_nome, valor, lote:envios_faturamento_lote!envios_faturamento_lote_notas_lote_id_fkey(id, observacao, enviado_em, notas:envios_faturamento_lote_notas!envios_faturamento_lote_notas_lote_id_fkey(id)))",
          )
          .eq("tenant_id", tenantId)
          .in("id", idsNotasPendentes)
          .not("lote_nota_id", "is", null)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (notasDoLoteRes.error) console.error("[cr.notas_do_lote]", notasDoLoteRes.error.message);
  const notaDoLotePorEnvioNota = new Map<string, NotaDoLote>();
  for (const n of (notasDoLoteRes.data ?? []) as unknown as Array<{
    id: string;
    lote_nota: {
      id: string;
      ordem: number;
      tomador_nome: string | null;
      valor: string | number;
      lote: {
        id: string;
        observacao: string | null;
        enviado_em: string | null;
        notas: Array<{ id: string }> | null;
      } | null;
    } | null;
  }>) {
    if (!n.lote_nota?.lote) continue;
    notaDoLotePorEnvioNota.set(n.id, {
      lote_nota_id: n.lote_nota.id,
      lote_id: n.lote_nota.lote.id,
      ordem: Number(n.lote_nota.ordem),
      total: n.lote_nota.lote.notas?.length ?? 1,
      tomador_nome: n.lote_nota.tomador_nome,
      valor: Number(n.lote_nota.valor),
      observacao: n.lote_nota.lote.observacao?.trim() || null,
    });
  }

  /**
   * O que o botão `i` mostra de cada job: PO, a instrução do GP sobre a
   * descrição da nota e a quem cobrar.
   *
   * Só entra job que TEM envio para faturamento — BV não tem, e é por isso
   * que a chave é o `job_id` e não a linha da tabela. Job sem entrada aqui
   * cai nos vazios do modal, que são estado legítimo e não erro.
   */
  const infoPorJob: Record<string, InfoJob> = {};
  const envios = (enviosRes.data ?? []) as unknown as Array<{
    id: string;
    job_id: string;
    mes: string | null;
    rejeitado_em: string | null;
    numero_po: string | null;
    descricao_nf: string | null;
    enviado_por: string | null;
    enviado_em: string | null;
    anexos: Array<{
      id: string;
      nome_arquivo: string;
      path: string;
      mime_type: string;
      tamanho_bytes: number | string;
    }> | null;
  }>;
  const anexosDoEnvio = (e: (typeof envios)[number]) =>
    (e.anexos ?? []).map((a) => ({ ...a, tamanho_bytes: Number(a.tamanho_bytes) }));
  // Job mensal (decisão 078): cada mês na chave dele. A chave só do job,
  // que a nota já emitida consulta, junta as POs dos meses.
  // ADR 295: prefere envio não-rejeitado quando ambos coexistem (rejeitou +
  // reenviou). Isso é importante porque infoPorJob alimenta o botão "i" tanto
  // de pendentes quanto de NFs já emitidas — não podemos simplesmente ignorar
  // rejeitados (a NF pode ter sido emitida com base naquele envio antes da
  // rejeição). Preferir não-rejeitado garante que o estado atual vence.
  const posDosMesesPorJob = new Map<string, Set<string>>();
  // Rastreia se a entrada atual no mapa veio de um envio rejeitado.
  const infoPorJobEhRejeitado: Record<string, boolean> = {};
  for (const e of envios) {
    const chave = chaveInfoDoEnvio(e.job_id, e.mes);
    const eRejeitado = e.rejeitado_em != null;
    // Só sobrescreve se: ainda não há entrada, OU a entrada existente é de
    // envio rejeitado e este não é (não-rejeitado vence rejeitado).
    if (!infoPorJob[chave] || (infoPorJobEhRejeitado[chave] && !eRejeitado)) {
      infoPorJob[chave] = {
        po: e.numero_po,
        descricaoNf: e.descricao_nf,
        contatos: contatosPorJob.get(e.job_id) ?? [],
        anexos: anexosDoEnvio(e),
      };
      infoPorJobEhRejeitado[chave] = eRejeitado;
    }
    if (e.mes && !eRejeitado) {
      const pos = posDosMesesPorJob.get(e.job_id) ?? new Set<string>();
      if (e.numero_po) pos.add(e.numero_po);
      posDosMesesPorJob.set(e.job_id, pos);
    }
  }
  for (const [jobId, pos] of posDosMesesPorJob) {
    if (!infoPorJob[jobId]) {
      infoPorJob[jobId] = {
        po: pos.size > 0 ? [...pos].join(" · ") : null,
        descricaoNf: null,
        contatos: contatosPorJob.get(jobId) ?? [],
        anexos: envios.filter((e) => e.job_id === jobId && e.rejeitado_em == null).flatMap(anexosDoEnvio),
      };
    }
  }
  // Job com contato mas sem envio ainda não aparece na fila de faturamento,
  // então não precisa de entrada — mas a nota já emitida pode reabrir em
  // leitura apontando para um job cujo envio foi apagado. Completa o mapa
  // para o modal não ficar sem os contatos nesse caso.
  for (const [jobId, contatos] of contatosPorJob) {
    if (!infoPorJob[jobId]) {
      infoPorJob[jobId] = { po: null, descricaoNf: null, contatos, anexos: [] };
    }
  }

  // --- Aba Faturamento: pendentes -----------------------------------------

  const pendentes: FaturamentoPendenteRow[] = (pendentesRes.data ?? []).map((r) => {
    const clienteId = (r.cliente_id as string | null) ?? null;
    const fornecedorId = (r.fornecedor_id as string | null) ?? null;
    return {
      origem_tipo: r.origem_tipo as FaturamentoPendenteRow["origem_tipo"],
      origem_id: r.origem_id as string,
      // No BV o job é OUTRO id: `origem_id` é o BV, `job_id` é o job de
      // onde ele saiu (view revista em 31/08/2026).
      job_id: (r.job_id as string | null) ?? null,
      envio_parcela_id: (r.envio_parcela_id as string | null) ?? null,
      // Mês do envio no job mensal (decisão 078); nulo nos outros.
      mes_referencia: (r.mes_referencia as string | null) ?? null,
      empresa_id: (r.empresa_id as string | null) ?? "",
      codigo: (r.codigo as string | null) ?? null,
      // O nome do financeiro na linha de job; no BV, o item ("BV — ...").
      descricao:
        (r.origem_tipo === "job" ? nomeDoJob.get(((r.job_id ?? r.origem_id) as string) ?? "") : undefined) ??
        (r.descricao as string),
      cliente_id: clienteId,
      fornecedor_id: fornecedorId,
      contraparte_nome:
        (fornecedorId ? nomeFornecedor.get(fornecedorId) : nomeCliente.get(clienteId ?? "")) ??
        "—",
      valor_previsto: Number(r.valor_previsto),
      valor_ja_faturado: Number(r.valor_ja_faturado),
      saldo: Number(r.saldo),
      saldo_job: Number(r.saldo_job ?? r.saldo),
      // Sem save, `saldo_proprio` é o próprio saldo — o `??` cobre a
      // janela entre o deploy do código e o da view.
      saldo_proprio: Number(r.saldo_proprio ?? r.saldo),
      saldo_save: Number(r.saldo_save ?? 0),
      parcela_numero: Number(r.parcela_numero ?? 1),
      parcela_total: Number(r.parcela_total ?? 1),
      data_prevista: (r.data_prevista as string | null) ?? null,
      // A nota do envio a que a parcela pertence (decisão 123). Nulo no BV.
      envio_nota_id: (r.envio_nota_id as string | null) ?? null,
      nota_ordem: r.nota_ordem == null ? null : Number(r.nota_ordem),
      nota_total: r.nota_total == null ? null : Number(r.nota_total),
      cnpj_tomador: (r.cnpj_tomador as string | null) ?? null,
      // Decisão 184: o GP marcou o tomador no exterior, sem CNPJ.
      tomador_exterior: r.tomador_exterior === true,
      cnae_sugerido: (r.cnae_sugerido as string | null) ?? null,
      descritivo_nota: (r.descritivo_nota as string | null) ?? null,
      autor_nome: (r.autor_nome as string | null) ?? null,
      autor_em: (r.autor_em as string | null) ?? null,
      // Decisão 229: a variação cambial da nota, já somada ao saldo. Zero
      // fora do câmbio (e na janela entre o deploy do código e o da view).
      variacao_cambial: Number(r.variacao_cambial ?? 0),
      // Decisão 188: a nota do envio em lote de que esta parte é. Nula no
      // envio de um job só e no BV.
      lote: r.envio_nota_id ? (notaDoLotePorEnvioNota.get(r.envio_nota_id as string) ?? null) : null,
      saldo_do_novo_faturamento: false,
    };
  });

  // O recebido antes da NF, pela chave da linha da fila (nota, BV ou, desde
  // a decisão 256, o job sem envio).
  const recebidosAntes: Record<string, RecebidoAntesDaNf[]> = recebidosAntesPorChave(recebidosAntesRes.data);

  // --- Aba Faturamento: notas já emitidas ---------------------------------

  type FaturamentoBruto = {
    id: string;
    numero_nf: string;
    data_emissao: string;
    valor_total: string | number;
    descricao: string;
    cnae: string;
    anexo_nf_path: string;
    cnpj_tomador: string | null;
    tomador_nao_informado: boolean | null;
    estabelecimento_id: string | null;
    fiscal_cnae_id: string | null;
    empresa_id: string;
    origem_tipo: "job" | "bv" | "avulso";
    cliente_id: string | null;
    fornecedor_id: string | null;
    plano_conta_tipo_id: string | null;
    plano_conta_subtipo_id: string | null;
    faturado_pelo_financeiro: boolean | null;
    mes_novo_faturamento: string | null;
    rateio: Array<{ percentual: string | number; regional: { nome: string } | null }>;
    itens: Array<{
      id: string;
      origem_tipo: "job" | "bv" | "avulso" | "save";
      origem_id: string | null;
      envio_parcela_id: string | null;
      valor: string | number;
      /** Decisão 276: o job da planilha a que a NF está presa (nota avulsa). */
      job_planilha_nome: string | null;
      /** Decisão 292: o mês do item do Novo faturamento. */
      mes_referencia: string | null;
    }>;
  };

  const faturadosBrutos = (faturadosRes.data ?? []) as unknown as FaturamentoBruto[];

  // Quantas parcelas de recebimento cada nota tem, e qual a 1ª a vencer —
  // as duas colunas que a linha verde mostra (e a lista das parcelas, para
  // o formulário em modo leitura). Em `dados-dos-titulos.ts`: os títulos
  // a receber usam a mesma contagem.
  const parcelasPorNota = parcelasDasNotas(titulosRes.data);

  // Quem mandou o que a nota cobre (decisão 136): o envio para faturamento
  // mais recente de cada job, e quem confirmou cada BV. Os envios já vieram
  // acima; os BVs e os nomes saem daqui (dependem das notas).
  const ultimoEnvioPorJob = new Map<string, { por: string | null; em: string | null }>();
  for (const e of envios) {
    const atual = ultimoEnvioPorJob.get(e.job_id);
    if (!atual || String(e.enviado_em ?? "") > String(atual.em ?? "")) {
      ultimoEnvioPorJob.set(e.job_id, { por: e.enviado_por, em: e.enviado_em });
    }
  }
  const idsBvFaturados = [
    ...new Set(
      faturadosBrutos.flatMap((f) =>
        f.itens.filter((i) => i.origem_tipo === "bv" && i.origem_id).map((i) => i.origem_id as string),
      ),
    ),
  ];
  const bvsFaturadosRes = idsBvFaturados.length
    ? await supabase.from("itens_bv").select("id, confirmado_por, confirmado_em").in("id", idsBvFaturados)
    : { data: [] as Array<{ id: string; confirmado_por: string | null; confirmado_em: string | null }> };
  const confirmacaoPorBv = new Map(
    ((bvsFaturadosRes.data ?? []) as Array<{ id: string; confirmado_por: string | null; confirmado_em: string | null }>).map(
      (b) => [b.id, { por: b.confirmado_por, em: b.confirmado_em }],
    ),
  );
  const idsAutores = [
    ...new Set(
      [...ultimoEnvioPorJob.values(), ...confirmacaoPorBv.values()]
        .map((x) => x.por)
        .filter((x): x is string => Boolean(x)),
    ),
  ];
  const nomesAutoresRes = idsAutores.length
    ? await supabase.from("profiles").select("id, nome").in("id", idsAutores)
    : { data: [] as Array<{ id: string; nome: string | null }> };
  const nomeDoAutor = new Map(
    ((nomesAutoresRes.data ?? []) as Array<{ id: string; nome: string | null }>).map((p) => [p.id, p.nome ?? "—"]),
  );

  // --- Títulos -------------------------------------------------------------
  // Nota, recebimento avulso, rendimento e transferência, por vencimento.
  // A montagem mora em `dados-dos-titulos.ts` desde 02/10/2026: a aba
  // Títulos da conciliação monta os mesmos títulos com ela. Vem antes das
  // notas emitidas: a situação de recebimento de cada nota sai dos títulos
  // dela, todos (decisão 260); o atalho "vencidas" da Home corta só a aba
  // Títulos a Receber.
  const entradaDosTitulos = {
    titulos: titulosRes.data,
    parcelasPorNota,
    baixas: baixasRes.data,
    estornos: estornosRes.data,
    avulsas: avulsasReceberRes.data,
    baixasAvulsas: baixasAvulsasRes.data,
    transferencias: transferenciasRes.data,
    contas: contasRes.data ?? [],
    clientes: clientesList,
    fornecedores: fornecedoresList,
    jobs: jobsList,
    apenasVencidas: false,
    hoje,
  };
  const todosOsTitulos = montarTitulosAReceber(entradaDosTitulos);
  const linhasTitulos =
    searchParams?.filtro === "vencidas"
      ? montarTitulosAReceber({ ...entradaDosTitulos, apenasVencidas: true })
      : todosOsTitulos;
  const titulosPorNota = new Map<string, TituloRow[]>();
  for (const t of todosOsTitulos) {
    if (t.origem !== "nf") continue;
    titulosPorNota.set(t.faturamento_id, [...(titulosPorNota.get(t.faturamento_id) ?? []), t]);
  }

  const faturados: FaturadoRow[] = faturadosBrutos.map((f) => {
    const parc = parcelasPorNota.get(f.id);
    return {
      faturamento_id: f.id,
      numero_nf: f.numero_nf,
      data_emissao: f.data_emissao,
      valor_total: Number(f.valor_total),
      descricao: f.descricao,
      anexo_nf_path: f.anexo_nf_path,
      empresa_id: f.empresa_id,
      origem_tipo: f.origem_tipo,
      contraparte_nome:
        (f.fornecedor_id
          ? nomeFornecedor.get(f.fornecedor_id)
          : nomeCliente.get(f.cliente_id ?? "")) ?? "—",
      cliente_id: f.cliente_id,
      qtd_parcelas: parc?.qtd ?? 1,
      primeiro_vencimento: parc?.primeiroVenc ?? null,
      parcelas: parc?.parcelas ?? [],
      rateio: (f.rateio ?? [])
        .map((r) => ({
          regional_nome: r.regional?.nome ?? "—",
          percentual: Number(r.percentual),
        }))
        .sort((a, b) => b.percentual - a.percentual),
      cnae: f.cnae,
      pelo_financeiro: f.faturado_pelo_financeiro === true,
      // Decisão 260: a situação de recebimento e os pedaços da nota.
      recebimento: recebimentoDaNota(titulosPorNota.get(f.id) ?? [], hoje, Number(f.valor_total)),
      cnpj_tomador: f.cnpj_tomador,
      tomador_nao_informado: f.tomador_nao_informado === true,
      // Decisão 292 (231, D4): a nota de sócio é TD, sem rateio.
      nota_de_socio: ehNotasDeSocio(
        (tiposRes.data ?? []) as Array<{ id: string; codigo: string }>,
        (subtiposRes.data ?? []) as Array<{ id: string; tipo_id: string; codigo: string }>,
        f.plano_conta_subtipo_id,
      ),
      estabelecimento_id: f.estabelecimento_id ?? null,
      fiscal_cnae_id: f.fiscal_cnae_id ?? null,
      // Jobs DISTINTOS da nota, na ordem dos itens. O item de save aponta o
      // mesmo job do item próprio, então o Set é o que impede a PO de
      // aparecer duas vezes no botão `i`.
      jobs_cobertos: (() => {
        const vistos = new Set<string>();
        const lista: Array<{ job_id: string; codigo: string }> = [];
        for (const i of f.itens) {
          if (!i.origem_id || vistos.has(i.origem_id)) continue;
          const job = jobPorId.get(i.origem_id);
          if (!job) continue;
          vistos.add(i.origem_id);
          lista.push({ job_id: i.origem_id, codigo: job.codigo });
        }
        return lista;
      })(),
      autores: (() => {
        const vistos = new Set<string>();
        const lista: Array<{ codigo: string; nome: string; em: string | null; bv: boolean }> = [];
        for (const i of f.itens) {
          if (!i.origem_id || i.origem_tipo === "save" || i.origem_tipo === "avulso") continue;
          const bv = i.origem_tipo === "bv";
          const chave = `${i.origem_tipo}:${i.origem_id}`;
          if (vistos.has(chave)) continue;
          vistos.add(chave);
          const quem = bv ? confirmacaoPorBv.get(i.origem_id) : ultimoEnvioPorJob.get(i.origem_id);
          if (!quem?.por) continue;
          lista.push({
            codigo: bv ? "BV" : (jobPorId.get(i.origem_id)?.codigo ?? ""),
            nome: nomeDoAutor.get(quem.por) ?? "—",
            em: quem.em,
            bv,
          });
        }
        return lista;
      })(),
      itens: f.itens.map((i) => {
        const job = i.origem_id ? jobPorId.get(i.origem_id) : undefined;
        return {
          origem_tipo: i.origem_tipo,
          origem_id: i.origem_id,
          // Decisão 276: a NF presa ao job da planilha mostra o nome dele,
          // até o job ser aberto no sistema com esse nome.
          codigo:
            job?.codigo ??
            (i.origem_tipo === "bv" ? "BV" : i.origem_tipo === "avulso" && i.job_planilha_nome ? "Job da planilha" : "Avulso"),
          // Item de save aponta para o mesmo job do item próprio; o que
          // os separa é o tipo. Sem isto a nota mostra o job duas vezes.
          descricao:
            i.origem_tipo === "save"
              ? "Saldo em save — crédito do cliente"
              : i.origem_id && nomeDoJob.has(i.origem_id)
                ? (nomeDoJob.get(i.origem_id) as string)
                : i.origem_tipo === "avulso" && i.job_planilha_nome
                  ? i.job_planilha_nome
                  : f.descricao,
          valor: Number(i.valor),
        };
      }),
    };
  });

  // --- Aba Títulos a Receber ----------------------------------------------

  const ultimasRetencoes = mapearUltimasRetencoes(ultimasRetencoesRes.data);
  // A planilha de títulos (decisão 195): regional e centro da nota, lidos
  // à parte, só dos títulos que a lista tem.
  const extrasDaPlanilha = await carregarExtrasDaPlanilha(
    supabase,
    session.activeTenant.id,
    idsDaPlanilha([], linhasTitulos),
  );
  // Um rendimento por conta e por mês: o diálogo avisa antes de o banco
  // recusar.
  const rendimentosLancados = ((avulsasReceberRes.data ?? []) as unknown as Array<{
    codigo: string | null;
    valor: string | number;
    tipo_entrada: "recebimento_avulso" | "rendimento";
    conta_bancaria_prevista_id: string | null;
    competencia: string | null;
  }>)
    .filter((a) => a.tipo_entrada === "rendimento" && a.conta_bancaria_prevista_id && a.competencia)
    .map((a) => ({
      conta_bancaria_id: a.conta_bancaria_prevista_id as string,
      competencia: (a.competencia as string).slice(0, 7),
      valor: Number(a.valor),
      codigo: a.codigo,
    }));

  // Próximo número sugerido: o maior já emitido + 1. Quem decide é o
  // usuário — o campo vem preenchido, e é editável.
  const maiorNf = faturadosBrutos.reduce((max, f) => {
    const n = Number(f.numero_nf.replace(/\D/g, ""));
    return Number.isFinite(n) && n > max ? n : max;
  }, 0);
  const proximoNf = maiorNf > 0 ? String(maiorNf + 1) : "";

  // Módulo fiscal (02/10/2026): com o CNPJ emissor, a numeração passa a ser
  // de cada CNPJ, e o Faturar já traz escolhido o CNPJ da Hitlab (job da
  // empresa gerencial Hitlab) ou o último usado para o CNPJ do cliente. Sai
  // das notas emitidas que a tela já leu — nenhuma consulta a mais.
  const fiscal = montarFiscalDoFaturar({
    cadastro: cadastroFiscal,
    pjs: (pjsRes.data ?? []) as Array<{
      id: string;
      nome_fantasia: string | null;
      razao_social: string | null;
    }>,
    empresas: (empresasRes.data ?? []) as Array<{
      id: string;
      cnpj: string | null;
      nome_fantasia: string | null;
      razao_social: string | null;
    }>,
    notas: faturadosBrutos,
  });

  // Decisão 184: empresa (gerencial), regional e cliente de cada job — a
  // nota de job sai neles, e a avulsa referente a um job também.
  // Decisão 256 (Novo faturamento): o que o envio do GP ainda espera de
  // nota, por job, e o que as notas de job emitidas já faturaram dele (pelo
  // envio ou pelo financeiro) — o resumo da linha do job no Faturar.
  const r2 = (n: number) => Math.round(n * 100) / 100;
  type JobDaLista = {
    id: string;
    codigo: string | null;
    nome: string;
    nome_financeiro: string | null;
    status: string;
    empresa_id: string | null;
    regional_id: string | null;
    cliente_id: string | null;
    faturamento_previsto: string | number | null;
    faturamento_save_previsto: string | number | null;
    orcamento: { planilha_midia: string | null; categoria: { modelo_planilha: string } | null } | null;
    versao: { moeda_estrangeira: string | null; cambio_compra: string | number | null } | null;
  };
  const jobsDaLista = (jobsDoFaturarRes.data ?? []) as unknown as JobDaLista[];
  const ehMensal = (j: JobDaLista) =>
    modeloDoOrcamentoEmbutido(j.orcamento) === "mensal" || modeloDoOrcamentoEmbutido(j.orcamento) === "midia_off";

  const aFaturarNoEnvio = new Map<string, number>();
  for (const r of pendentes) {
    if (r.origem_tipo !== "job") continue;
    const jobId = r.job_id ?? r.origem_id;
    aFaturarNoEnvio.set(jobId, (aFaturarNoEnvio.get(jobId) ?? 0) + r.saldo);
  }
  const jaFaturadoDoJob = new Map<string, number>();
  const jaFaturadoSave = new Map<string, number>();
  for (const f of faturadosBrutos)
    for (const i of f.itens) {
      if ((i.origem_tipo !== "job" && i.origem_tipo !== "save") || !i.origem_id) continue;
      jaFaturadoDoJob.set(i.origem_id, (jaFaturadoDoJob.get(i.origem_id) ?? 0) + Number(i.valor));
      if (i.origem_tipo === "save") jaFaturadoSave.set(i.origem_id, (jaFaturadoSave.get(i.origem_id) ?? 0) + Number(i.valor));
    }

  // Os jobs com Novo faturamento: o job inteiro (envio fechado) ou os meses.
  // Decisão 292: cada item do Novo faturamento (sem parcela do envio) é do
  // job dele, com o mês dele — a nota pode ter vários jobs e o mesmo job em
  // dois meses. O item do envio do GP numa nota mista fica de fora.
  const novoNoJob = new Set<string>();
  const novoPorMes = new Set<string>();
  for (const f of faturadosBrutos) {
    if (f.faturado_pelo_financeiro !== true) continue;
    for (const i of f.itens) {
      if ((i.origem_tipo !== "job" && i.origem_tipo !== "save") || !i.origem_id || i.envio_parcela_id) continue;
      if (i.mes_referencia ?? f.mes_novo_faturamento) novoPorMes.add(i.origem_id);
      else novoNoJob.add(i.origem_id);
    }
  }

  // --- ADR 295: rejeição de envio -----------------------------------------
  // `podeRejeitar`: mesma regra do gate do Server Action — admin ou financeiro.
  const podeRejeitar =
    session.activeRole === "administrador" || session.activeRole === "financeiro";

  // `novoFaturamentoAbertoPorJob`: true quando o job tem NF do Novo Faturamento.
  // Os conjuntos `novoNoJob` e `novoPorMes` já foram calculados acima a partir
  // das notas faturadas pelo financeiro — reutilizamos sem nova query.
  const novoFaturamentoAbertoPorJob: Record<string, boolean> = {};
  for (const jobId of novoNoJob) novoFaturamentoAbertoPorJob[jobId] = true;
  for (const jobId of novoPorMes) novoFaturamentoAbertoPorJob[jobId] = true;

  // `envioIdPorChave`: mapeia chaveInfoDoEnvio(job_id, mes) → id do envio,
  // para o botão de rejeitar passar ao Server Action o UUID correto.
  // ADR 295: ignora envios rejeitados — só o envio ativo (não-rejeitado) pode
  // ser rejeitado novamente; o unique parcial do schema garante no máximo um
  // ativo por (tenant_id, job_id, mes).
  // Decisão 345: só o envio que ainda pode ser devolvido entra no mapa, com a
  // regra do banco, que vale para o envio INTEIRO e não para a linha: nenhuma
  // nota dele já emitida (lido logo abaixo) nem recebida antes da NF.
  const envioIdPorChave: Record<string, string> = {};
  const chavesNaFila = new Set<string>();
  const chavesComRecebido = new Set<string>();
  for (const p of pendentes) {
    if (p.origem_tipo !== "job" || p.envio_parcela_id == null) continue;
    const chave = chaveInfoDoEnvio(p.job_id ?? p.origem_id, p.mes_referencia);
    chavesNaFila.add(chave);
    const chaveDaNota = chaveDoRecebidoAntes(p.envio_nota_id, null);
    if (chaveDaNota && (recebidosAntes[chaveDaNota] ?? []).length > 0) chavesComRecebido.add(chave);
  }
  for (const e of envios) {
    if (e.rejeitado_em != null) continue;
    const chave = chaveInfoDoEnvio(e.job_id, e.mes);
    if (!chavesNaFila.has(chave) || chavesComRecebido.has(chave)) continue;
    envioIdPorChave[chave] = e.id;
  }
  const idsDosEnvios = podeRejeitar ? Object.values(envioIdPorChave) : [];

  // O custo AR (repasse) de cada job — a sugestão das deduções no Faturar —
  // e os meses dos jobs mensais que já têm Novo faturamento por mês (a linha
  // do saldo do mês). Os meses dos outros jobs mensais o Faturar lê quando
  // o job é escolhido (`carregarMesesDoNovoFaturamento`).
  const idsDosJobs = jobsDaLista.map((j) => j.id);
  const [arRes, mesesDosJobs, enviosComNotaRes] = await Promise.all([
    idsDosJobs.length
      ? supabase
          .from("jobs_itens_orcado")
          .select("job_id, total_orcado")
          .eq("tenant_id", tenantId)
          .eq("tipo_custo", "AR")
          .in("job_id", idsDosJobs)
      : Promise.resolve({ data: [] as Array<{ job_id: string; total_orcado: number | string | null }>, error: null }),
    Promise.all(
      [...novoPorMes].map(async (id) => [id, await lerMesesDoNovoFaturamento(supabase, tenantId, id)] as const),
    ),
    // Os envios da fila com alguma nota já emitida (decisão 345), inclusive a
    // cancelada: é o que a `rejeitar_envio_faturamento` olha.
    idsDosEnvios.length
      ? supabase
          .from("jobs_envio_faturamento_parcelas")
          .select("envio_id, itens:faturamento_itens!inner(id)")
          .eq("tenant_id", tenantId)
          .in("envio_id", idsDosEnvios)
      : Promise.resolve({ data: [] as Array<{ envio_id: string }>, error: null }),
  ]);
  if (enviosComNotaRes.error) console.error("[contas-a-receber.envios_com_nota]", enviosComNotaRes.error.message);
  const enviosComNota = new Set(((enviosComNotaRes.data ?? []) as Array<{ envio_id: string }>).map((l) => l.envio_id));
  for (const [chave, id] of Object.entries(envioIdPorChave)) if (enviosComNota.has(id)) delete envioIdPorChave[chave];
  if (arRes.error) console.error("[contas-a-receber.repasse_ar]", arRes.error.message);
  const repasseDoJob = new Map<string, number>();
  for (const l of (arRes.data ?? []) as Array<{ job_id: string; total_orcado: number | string | null }>)
    repasseDoJob.set(l.job_id, (repasseDoJob.get(l.job_id) ?? 0) + Number(l.total_orcado ?? 0));

  // A linha do saldo do Novo faturamento: o job faturado pelo financeiro
  // abaixo do previsto fica com o resto na fila. O envio da produção está
  // fechado; o Faturar desta linha abre o Novo faturamento com o saldo.
  const cnpjDoCliente = new Map(
    ((clientesRes.data ?? []) as Array<{ id: string; cnpj: string | null }>).map((c) => [
      c.id,
      (c.cnpj ?? "").replace(/\D/g, "") || null,
    ]),
  );
  const linhaDoSaldo = (j: JobDaLista, mes: string | null, previsto: number, faturado: number): FaturamentoPendenteRow => {
    const saldo = r2(previsto - faturado);
    return {
      origem_tipo: "job",
      origem_id: j.id,
      job_id: j.id,
      envio_parcela_id: null,
      mes_referencia: mes,
      empresa_id: j.empresa_id ?? "",
      codigo: j.codigo,
      descricao: nomeDoJobNoFinanceiro(j),
      cliente_id: j.cliente_id,
      fornecedor_id: null,
      contraparte_nome: nomeCliente.get(j.cliente_id ?? "") ?? "—",
      valor_previsto: previsto,
      valor_ja_faturado: faturado,
      saldo,
      saldo_job: saldo,
      saldo_proprio: saldo,
      saldo_save: 0,
      parcela_numero: 1,
      parcela_total: 1,
      data_prevista: null,
      envio_nota_id: null,
      nota_ordem: null,
      nota_total: null,
      cnpj_tomador: cnpjDoCliente.get(j.cliente_id ?? "") ?? null,
      tomador_exterior: false,
      cnae_sugerido: null,
      descritivo_nota: null,
      autor_nome: null,
      autor_em: null,
      lote: null,
      variacao_cambial: 0,
      saldo_do_novo_faturamento: true,
    };
  };
  const mesesPorJob = new Map(mesesDosJobs.map(([id, meses]) => [id, meses ?? []]));
  for (const j of jobsDaLista) {
    if (novoNoJob.has(j.id) && !aFaturarNoEnvio.has(j.id) && !ehMensal(j)) {
      const previsto = r2(Number(j.faturamento_previsto ?? 0));
      const faturado = r2(jaFaturadoDoJob.get(j.id) ?? 0);
      if (previsto - faturado > 0.05) pendentes.push(linhaDoSaldo(j, null, previsto, faturado));
    }
    // No mensal, o saldo é do mês faturado pelo financeiro abaixo do previsto dele.
    for (const m of mesesPorJob.get(j.id) ?? []) {
      if (m.pelo_financeiro <= 0.004 || m.tem_envio || m.faturamento - m.ja_faturado <= 0.05) continue;
      pendentes.push(linhaDoSaldo(j, m.mes, m.faturamento, m.ja_faturado));
    }
  }

  const jobsDoFaturar: JobDoFaturar[] = jobsDaLista.map((j) => ({
    id: j.id,
    codigo: j.codigo ?? "",
    nome: nomeDoJobNoFinanceiro(j),
    encerrado: j.status === "encerrado" || j.status === "finalizado",
    empresa_id: j.empresa_id,
    regional_id: j.regional_id,
    cliente_id: j.cliente_id ?? null,
    a_faturar_no_envio: r2(aFaturarNoEnvio.get(j.id) ?? 0),
    faturamento_previsto: r2(Number(j.faturamento_previsto ?? 0)),
    ja_faturado: r2(jaFaturadoDoJob.get(j.id) ?? 0),
    save_previsto: r2(Number(j.faturamento_save_previsto ?? 0)),
    ja_faturado_save: r2(jaFaturadoSave.get(j.id) ?? 0),
    repasse_ar: r2(repasseDoJob.get(j.id) ?? 0),
    mensal: ehMensal(j),
  }));

  // Decisão 229: o job internacional recebe pelo câmbio fechado, com a
  // moeda e a cotação de compra da versão aprovada para preencher o
  // formulário. Sem moeda estrangeira ou cotação na versão, fica no
  // recebimento em reais de sempre.
  const cambioPorJob: Record<string, CambioDoJob> = {};
  for (const j of (jobsDoFaturarRes.data ?? []) as unknown as Array<{
    id: string;
    orcamento: { planilha_midia: string | null; categoria: { modelo_planilha: string } | null } | null;
    versao: { moeda_estrangeira: string | null; cambio_compra: string | number | null } | null;
  }>) {
    const moeda = j.versao?.moeda_estrangeira?.trim() ?? "";
    const cotacao = Number(j.versao?.cambio_compra ?? 0);
    if (modeloDoOrcamentoEmbutido(j.orcamento) === "internacional" && moeda && cotacao > 0) {
      cambioPorJob[j.id] = { moeda, cotacaoDaVersao: cotacao };
    }
  }

  // O CNPJ do tomador da avulsa nasce com o do cadastro do cliente; os já
  // usados em nota ou no envio viram atalhos debaixo do campo.
  // Decisão 247: os honorários do save avulso nascem com os do cliente.
  const honorariosPorCliente: Record<string, number> = Object.fromEntries(
    ((clientesRes.data ?? []) as Array<{ id: string; percentual_honorarios_padrao: number | string | null }>).map(
      (c) => [c.id, Number(c.percentual_honorarios_padrao ?? 0)],
    ),
  );
  const cnpjsPorCliente: Record<string, CnpjsDoCliente> = {};
  const soDigitos14 = (v: string | null | undefined) => {
    const d = (v ?? "").replace(/\D/g, "");
    return d.length === 14 ? d : null;
  };
  for (const c of (clientesRes.data ?? []) as Array<{
    id: string;
    nome_fantasia: string;
    cnpj: string | null;
    outros_cnpjs: OutroCnpjLido[];
  }>) {
    const cadastro = soDigitos14(c.cnpj);
    cnpjsPorCliente[c.id] = {
      cadastro,
      todos: cnpjsDoCliente({ nome: c.nome_fantasia, cnpj: cadastro }, c.outros_cnpjs),
      usados: cadastro ? [cadastro] : [],
    };
  }
  for (const u of [
    ...faturadosBrutos.map((f) => ({ cliente: f.cliente_id, cnpj: f.cnpj_tomador })),
    ...pendentes.map((p) => ({ cliente: p.cliente_id, cnpj: p.cnpj_tomador })),
  ]) {
    const cnpj = soDigitos14(u.cnpj);
    const doCliente = u.cliente ? cnpjsPorCliente[u.cliente] : undefined;
    if (cnpj && doCliente && !doCliente.usados.includes(cnpj)) doCliente.usados.push(cnpj);
  }

  // Sem largura própria: tela principal ocupa a largura do layout (decisão 085).
  // A tabela de Titulos a Receber pede 1426px e a de Faturamento 1371px:
  // as duas cabem inteiras a partir de ~1570px de viewport. Abaixo disso
  // elas rolam DENTRO da propria caixa (`overflow-x-auto`) — a pagina nunca
  // rola na horizontal.
  return (
    <div className="space-y-8">
      <div>
        <BotaoVoltar reserva="/financeiro" />
      </div>
      <PageHeader
        eyebrow="FINANCEIRO"
        title="Contas a Receber"
        description="Jobs e BVs aguardando nota fiscal, e os títulos já faturados. Fature um job por vez ou use o Faturamento Agrupado para emitir uma única NF cobrindo vários jobs do mesmo cliente."
        icon={Receipt}
      />

      <ContasReceberTabs
        faturamento={
          <FaturamentoList
            pendentes={pendentes}
            faturados={faturados}
            tipos={tiposRes.data ?? []}
            subtipos={subtiposRes.data ?? []}
            empresas={empresasList}
            clientes={clientesList}
            fornecedores={fornecedoresList}
            regionais={regionaisList}
            proximoNf={proximoNf}
            infoPorJob={infoPorJob}
            contas={contasRes.data ?? []}
            recebidosAntes={recebidosAntes}
            cambioPorJob={cambioPorJob}
            fiscal={fiscal}
            jobs={jobsDoFaturar}
            cnpjsPorCliente={cnpjsPorCliente}
            honorariosPorCliente={honorariosPorCliente}
            podeEditarPlanilha={pode(session.activeRole, "jobs.editar_orcado_financeiro")}
            podeRejeitar={podeRejeitar}
            novoFaturamentoAbertoPorJob={novoFaturamentoAbertoPorJob}
            envioIdPorChave={envioIdPorChave}
            ultimasRetencoes={mapearUltimasRetencoes(ultimasRetencoesRes.data)}
          />
        }
        // As linhas da fila, não as parcelas: a nota do lote é uma linha só.
        faturamentoCount={new Set(pendentes.map(chaveDaLinhaDaFila)).size}
        titulos={
          <TitulosList
            rows={linhasTitulos}
            recorteInicial={lerRecorte(searchParams)}
            empresas={empresasList}
            regionais={regionaisList}
            clientes={clientesList}
            fornecedores={fornecedoresList}
            rendimentosLancados={rendimentosLancados}
            ultimasRetencoes={ultimasRetencoes}
            contas={contasRes.data ?? []}
            tipos={tiposRes.data ?? []}
            subtipos={subtiposRes.data ?? []}
            infoPorJob={infoPorJob}
            hoje={hoje}
            nomesDasEmpresas={Object.fromEntries(
              ((empresasRes.data ?? []) as Array<{ id: string; razao_social: string | null; nome_fantasia: string | null }>).map(
                (e) => [e.id, e.nome_fantasia ?? e.razao_social ?? "—"],
              ),
            )}
            extras={extrasDaPlanilha}
          />
        }
        titulosCount={linhasTitulos.filter((t) => t.status === "em_aberto").length}
        // Decisão 247: por streaming, para não somar ao tempo das outras abas.
        creditos={
          <Suspense
            fallback={<p className="py-10 text-center text-sm text-muted-foreground">Carregando os créditos de save…</p>}
          >
            <SecaoCreditosDeSave tenantId={tenantId} />
          </Suspense>
        }
      />
    </div>
  );
}

/** A aba "Créditos de save" (decisão 247), lida à parte por streaming. */
async function SecaoCreditosDeSave({ tenantId }: { tenantId: string }) {
  const clientes = await lerCreditosDeSave(createClient(), tenantId);
  return <CreditosDeSave clientes={clientes} />;
}
