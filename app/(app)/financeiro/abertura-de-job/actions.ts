"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import {
  aberturaFinanceiraSchema,
  edicaoRegistroAberturaSchema,
  nomeDoProjetoFinanceiroSchema,
  TOLERANCIA_CURVA,
  type AberturaFinanceiraInput,
  type EdicaoRegistroAberturaInput,
  type PrevisaoImpostosLinhaInput,
  type PrevisaoRecebimentoLinhaInput,
} from "@/lib/validations/abertura-financeiro";
import { lerFaturamentoMensalPeloJob } from "@/lib/data/faturamento-mensal";
import { nomeDoMes } from "@/lib/calculos/meses-trimestre";
import { formatCurrency } from "@/lib/utils";
import {
  jobEstaAberto,
  JOB_STATUS_ABERTO,
  ordenarCompetencias,
  rateioLabel,
  type JobCompetencia,
  type JobStatus,
  type TipoCusto,
} from "@/lib/types";
import { tipoGeraDesembolso } from "@/lib/calculos/versao-totais";
import { desembolsoDaMidia, type ItemDaMidia } from "@/lib/calculos/midia-off";
import { lerMidiaDoJob } from "@/lib/data/midia-do-job";
import { gerarCodigoProjetoFinanceiro } from "@/lib/codigos/projetos-financeiro";
import { consumoDasPrevisoes } from "./consumo";
import { registrarFotoDaAbertura } from "./fotos";
import { impostoDoJob } from "./imposto-previsto";
import { ehJanelaDePagamento, emCentavos, somaCurva } from "./curva";
import {
  aprovarSavesNaAbertura,
  custoPrevistoDoFinanceiro,
  enfileirarSavesDoJob,
  espelhosDaAprovacao,
  jobJaFoiDevolvido,
  pedidosDoEnvioDeSave,
} from "./aprovacao-save";
import { nomeDosSaves } from "./liberacao-unica";
import type { SaveAprovacaoMomento, SaveAprovacaoTipo } from "@/lib/types";
import type { EspelhosDoJob } from "@/lib/data/espelhos-do-job";
import { sentidoDaTroca, type SentidoDaTroca } from "@/lib/calculos/troca-do-interno";
import {
  previaDaTrocaDoInterno,
  type PreviaDaTrocaDoInterno,
} from "@/lib/data/troca-do-interno";
import type { FaturamentoDoMes } from "@/lib/calculos/faturamento-por-mes";
import { passarNfsDaPlanilhaAoJob } from "./nfs-da-planilha";

export type ActionResult =
  | {
      ok: true;
      id: string;
      /** `true` quando "Salvar" fechou uma revisão de errata — a tela
       *  volta para a fila, como na abertura (decisão 059). */
      revisao?: boolean;
    }
  | { ok: false; message: string; fieldErrors?: Record<string, string[]> };

/**
 * O serviço do job é uma `categorias_dominio` de escopo 'projeto' (Always
 * On, Ativação, Fee, Interno), do mesmo tenant, ativa. Sem esta
 * conferência um id de CATEGORIA passaria pela FK — as duas listas moram
 * na mesma tabela (decisão 037).
 *
 * A fronteira do Interno (decisão 105, resposta 3-a; revista pela 240): o
 * serviço Interno decide a planilha do job — só custo F · Interno, com o
 * planejado igual ao orçado. Na ABERTURA o job continua do lado do
 * orçamento. No "Editar registro" (`permitirTroca`) o financeiro pode pôr
 * o job no Interno ou tirar dele, e a troca leva o orçamento junto: a
 * função devolve o sentido, e quem grava é `trocar_job_de_lado_do_interno`.
 */
async function conferirServico(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
  servicoId: string,
  orcamentoId: string,
  permitirTroca = false,
): Promise<{ erro: string } | { sentido: SentidoDaTroca | null }> {
  const [{ data: servico }, { data: orc }] = await Promise.all([
    supabase
      .from("categorias_dominio")
      .select("id, escopo, ativo, investimento_interno, job_de_pagamentos")
      .eq("id", servicoId)
      .eq("tenant_id", tenantId)
      .maybeSingle<{
        id: string;
        escopo: string;
        ativo: boolean;
        investimento_interno: boolean;
        job_de_pagamentos: boolean;
      }>(),
    // `!servico_id`: `orcamentos` tem duas FKs para `categorias_dominio`.
    supabase
      .from("orcamentos")
      .select("servico:categorias_dominio!servico_id(investimento_interno, job_de_pagamentos)")
      .eq("id", orcamentoId)
      .eq("tenant_id", tenantId)
      .maybeSingle<{
        servico: { investimento_interno: boolean; job_de_pagamentos: boolean } | null;
      }>(),
  ]);

  if (!servico || servico.escopo !== "projeto") {
    return { erro: "Serviço de job inválido." };
  }
  // Decisão 266: o serviço Pagamentos é só do job de pagamentos, e o job de
  // pagamentos não troca de serviço (o banco recusa o mesmo).
  if (servico.job_de_pagamentos !== (orc?.servico?.job_de_pagamentos === true)) {
    return {
      erro: servico.job_de_pagamentos
        ? "O serviço Pagamentos é só do job de pagamentos, criado pelo financeiro."
        : "O serviço do job de pagamentos não muda.",
    };
  }
  if (!servico.ativo) {
    return { erro: "Este serviço foi inativado. Escolha outro." };
  }
  const orcamentoInterno = orc?.servico?.investimento_interno === true;
  const sentido = sentidoDaTroca(orcamentoInterno, servico.investimento_interno === true);
  if (sentido && !permitirTroca) {
    return {
      erro: orcamentoInterno
        ? "O orçamento deste job é do serviço Interno, que decide a planilha (só custo F · Interno, planejado igual ao orçado). Para tirar o job do Interno, abra o job e troque o serviço pelo Editar registro."
        : "O serviço Interno decide a planilha do job (só custo F · Interno, planejado igual ao orçado). Para pôr o job no Interno, abra o job e troque o serviço pelo Editar registro.",
    };
  }
  return { sentido };
}

/**
 * Marca, empresa e regional do job no registro (decisão 214). A marca é do
 * cliente do job e está ativa (ou é a que o job já tem); a empresa é do
 * tenant e está ativa; a regional é da empresa escolhida, ativa e de
 * projeto. Os gatilhos `ck_empresa_bate_regional` e
 * `ck_regional_disponivel_em_projetos` recusam o mesmo no banco — aqui a
 * mensagem chega inteira. Devolve o nome da marca, que vai para
 * `jobs.produto`.
 */
async function conferirMarcaEmpresaRegional(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
  clienteId: string | null,
  marcaAtualId: string | null,
  escolha: { produto_id: string | null; empresa_id: string; regional_id: string },
  /** Decisão 266: o job de pagamentos não tem marca, e a empresa dele é
   *  também o cliente, que não muda. `null` no job de sempre. */
  dePagamentos: { empresaAtualId: string | null } | null = null,
): Promise<{ ok: true; marcaNome: string | null } | { ok: false; message: string }> {
  if (dePagamentos) {
    if (escolha.produto_id !== null) {
      return { ok: false, message: "O job de pagamentos não tem marca." };
    }
    if (escolha.empresa_id !== dePagamentos.empresaAtualId) {
      return {
        ok: false,
        message: "A empresa do job de pagamentos é também o cliente dele e não muda.",
      };
    }
  } else if (escolha.produto_id === null) {
    return { ok: false, message: "Selecione a marca do job." };
  }
  const [{ data: marca }, { data: empresa }, { data: regional }] = await Promise.all([
    escolha.produto_id === null
      ? Promise.resolve({ data: null })
      : supabase
          .from("cliente_produtos")
          .select("id, nome, cliente_id, ativo")
          .eq("id", escolha.produto_id)
          .eq("tenant_id", tenantId)
          .maybeSingle<{ id: string; nome: string; cliente_id: string; ativo: boolean }>(),
    supabase
      .from("empresas")
      .select("id, ativo")
      .eq("id", escolha.empresa_id)
      .eq("tenant_id", tenantId)
      .maybeSingle<{ id: string; ativo: boolean }>(),
    supabase
      .from("regionais")
      .select("id, empresa_id, ativo, disponivel_em_projetos")
      .eq("id", escolha.regional_id)
      .eq("tenant_id", tenantId)
      .maybeSingle<{
        id: string;
        empresa_id: string;
        ativo: boolean;
        disponivel_em_projetos: boolean;
      }>(),
  ]);

  if (!dePagamentos) {
    if (!marca || marca.cliente_id !== clienteId) {
      return { ok: false, message: "A marca escolhida não é do cliente deste job." };
    }
    if (!marca.ativo && marca.id !== marcaAtualId) {
      return { ok: false, message: "Esta marca foi inativada. Escolha outra." };
    }
  }
  if (!empresa || !empresa.ativo) {
    return { ok: false, message: "Empresa do job inválida. Escolha outra." };
  }
  if (!regional || regional.empresa_id !== escolha.empresa_id) {
    return { ok: false, message: "A regional escolhida não é da empresa do job." };
  }
  if (!regional.ativo || !regional.disponivel_em_projetos) {
    return { ok: false, message: "Esta regional não está disponível para jobs. Escolha outra." };
  }
  return { ok: true, marcaNome: marca?.nome ?? null };
}

/**
 * Confere a categoria escolhida para o job na abertura.
 *
 * Além do escopo e do `ativo`, checa o **modelo de planilha**: ele tem que
 * ser o mesmo do orçamento que originou o job (decisão 072, 11/09/2026).
 *
 * Quem calcula o job é a cadeia do ORÇAMENTO — a categoria do job
 * classifica, não recalcula. Deixar o financeiro abrir um job internacional
 * com categoria nacional (ou o contrário) não quebraria número nenhum, mas
 * deixaria a tela dizendo "Categoria: Internacional" sobre um fechamento
 * nacional. A trava evita a contradição na origem.
 */
async function conferirCategoriaDoJob(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
  categoriaId: string,
  orcamentoId: string,
): Promise<string | null> {
  const { data: categoria } = await supabase
    .from("categorias_dominio")
    .select("id, nome, escopo, ativo, modelo_planilha, em_breve, job_de_pagamentos")
    .eq("id", categoriaId)
    .eq("tenant_id", tenantId)
    .maybeSingle<{
      id: string;
      nome: string;
      escopo: string;
      ativo: boolean;
      modelo_planilha: string;
      em_breve: boolean;
      job_de_pagamentos: boolean;
    }>();

  if (!categoria || categoria.escopo !== "orcamento") {
    return "Categoria de job inválida.";
  }
  if (!categoria.ativo) {
    return "Esta categoria foi inativada. Escolha outra para abrir o job.";
  }
  // Decisão 131: a Mídia Off aparece no combo, travada, até o modelo de
  // planilha dela ficar pronto.
  if (categoria.em_breve) {
    return `A categoria "${categoria.nome}" ainda não está disponível.`;
  }

  // `!categoria_id` é obrigatório: `orcamentos` tem duas FKs para
  // `categorias_dominio`, e o embed ambíguo derruba a query em silêncio.
  const { data: orc } = await supabase
    .from("orcamentos")
    .select("categoria:categorias_dominio!categoria_id(nome, modelo_planilha, job_de_pagamentos)")
    .eq("id", orcamentoId)
    .eq("tenant_id", tenantId)
    .maybeSingle<{
      categoria: { nome: string; modelo_planilha: string; job_de_pagamentos: boolean } | null;
    }>();

  // Decisão 266: a categoria Pagamentos é só do job de pagamentos, que não
  // troca de categoria (o banco recusa o mesmo).
  if (categoria.job_de_pagamentos !== (orc?.categoria?.job_de_pagamentos === true)) {
    return categoria.job_de_pagamentos
      ? "A categoria Pagamentos é só do job de pagamentos, criado pelo financeiro."
      : "A categoria do job de pagamentos não muda.";
  }

  const modeloDoOrcamento = orc?.categoria?.modelo_planilha ?? "nacional";
  if (categoria.modelo_planilha !== modeloDoOrcamento) {
    return `A categoria "${categoria.nome}" usa um modelo de planilha diferente do orçamento, que é "${orc?.categoria?.nome ?? "sem categoria"}". O job fecha pela cadeia do orçamento, então a categoria dele precisa usar o mesmo modelo.`;
  }
  return null;
}

/**
 * Regrava o rateio de competência do job inteiro (`jobs_competencias`,
 * decisão 055): apaga e reinsere, como as previsões. Devolve a mensagem
 * de erro, ou null.
 */
async function gravarRateio(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
  jobId: string,
  linhas: JobCompetencia[],
  userId: string,
): Promise<string | null> {
  const { error: deleteErro } = await supabase
    .from("jobs_competencias")
    .delete()
    .eq("job_id", jobId)
    .eq("tenant_id", tenantId);
  if (deleteErro) {
    console.error("[abertura-job.rateio-delete]", deleteErro.message);
    return deleteErro.message;
  }

  const { error: insertErro } = await supabase.from("jobs_competencias").insert(
    ordenarCompetencias(linhas).map((c) => ({
      tenant_id: tenantId,
      job_id: jobId,
      trimestre: c.trimestre,
      ano: c.ano,
      percentual: Math.round(c.percentual * 100) / 100,
      created_by: userId,
    })),
  );
  if (insertErro) {
    console.error("[abertura-job.rateio-insert]", insertErro.message);
    return insertErro.message;
  }
  return null;
}

interface LinhaDeRecebimento {
  data_prevista: string;
  valor: number;
  mes: string | null;
  valor_save: number | null;
}

/**
 * A previsão de recebimento conferida contra o modelo do job.
 *
 * Job mensal — Fee e Always On (decisão 078, entrega 3): uma linha por mês
 * que tem faturamento, no valor do mês pela planilha, relido do banco. O
 * financeiro informa o dia e revisa a data; o valor não é dele (Tiago,
 * 14/09/2026). A parte de save do mês vai junto, para o fluxo de caixa
 * separar a receita própria.
 *
 * Os outros jobs seguem como sempre, e não aceitam linha com mês.
 */
async function conferirRecebimentoPorMes(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
  jobId: string,
  linhas: PrevisaoRecebimentoLinhaInput[],
  /** Pedidos de save que contam como aprovados: o que a revisão aprova. */
  contarPedidos: string[],
  /** Os meses de depois da troca do Interno (decisão 240), no lugar dos
   *  lidos do banco, que ainda são os de antes. */
  mesesDaTroca: { mensal: boolean; meses: FaturamentoDoMes[] | null } | null = null,
): Promise<{ erro: string } | { mensal: boolean; linhas: LinhaDeRecebimento[] }> {
  const leitura =
    mesesDaTroca ??
    (await lerFaturamentoMensalPeloJob(supabase, tenantId, jobId, contarPedidos));
  if (!leitura) {
    return { erro: "Não foi possível ler o modelo de planilha do job." };
  }
  if (!leitura.mensal) {
    if (linhas.some((l) => l.mes)) {
      return {
        erro: "Só job de Fee, Always On ou Mídia Off tem previsão de recebimento por mês.",
      };
    }
    return {
      mensal: false,
      linhas: linhas.map((l) => ({
        data_prevista: l.data_prevista,
        valor: l.valor,
        mes: null,
        valor_save: null,
      })),
    };
  }
  if (!leitura.meses) {
    return { erro: "Não foi possível ler o faturamento dos meses do job." };
  }

  const comFaturamento = leitura.meses.filter((m) => m.faturamento > 0);
  const porMes = new Map(linhas.map((l) => [l.mes ?? "", l]));
  const casam =
    porMes.size === linhas.length &&
    linhas.length === comFaturamento.length &&
    comFaturamento.every((m) => porMes.has(m.mes));
  if (!casam) {
    return {
      erro: "A previsão de recebimento deste job é uma linha por mês. Recarregue a página e confira os meses.",
    };
  }
  for (const m of comFaturamento) {
    const linha = porMes.get(m.mes)!;
    if (Math.abs(linha.valor - m.faturamento) >= TOLERANCIA_CURVA) {
      return {
        erro: `O recebimento de ${nomeDoMes(m.mes)} precisa ser o faturamento do mês, ${formatCurrency(m.faturamento)}. Recarregue a página: a planilha pode ter mudado.`,
      };
    }
  }
  return {
    mensal: true,
    linhas: comFaturamento.map((m) => ({
      data_prevista: porMes.get(m.mes)!.data_prevista,
      valor: m.faturamento,
      mes: m.mes,
      valor_save: Math.min(m.save, m.faturamento),
    })),
  };
}

/**
 * Abre o job no financeiro: grava o registro contábil (nome financeiro,
 * categoria, competência, custo previsto, curva de desembolso e previsão
 * de recebimento) e só então muda o status para `aberto`.
 *
 * Nenhum dos dois totais vem do formulário — são dinheiro, e o navegador
 * não é fonte confiável para dinheiro:
 *
 *   * o CUSTO previsto é relido de `jobs_itens_orcado` aqui dentro, e
 *     soma SÓ os itens de calha PP (AR, B, C, F, FI): são os únicos em
 *     que a California paga o fornecedor. Itens A e D são pagos direto
 *     pelo cliente e nunca viram previsão de desembolso
 *     (docs/decisions/004). Job 100% A/D abre com custo zero e curva
 *     vazia — é legítimo, não é erro;
 *   * o FATURAMENTO previsto é relido de `jobs.faturamento_previsto`, e
 *     é contra ele que as parcelas de recebimento fecham. Não é o
 *     `valor_total`, que inclui o que o cliente paga direto ao
 *     fornecedor e nunca passa pelo caixa da California.
 */
export async function abrirJobNoFinanceiro(
  jobId: string,
  input: AberturaFinanceiraInput,
  /** As caixas "Aprovar save gerado" e "Aprovar consumo de save" do
   *  formulário (decisão 155). O job que tem save de um tipo só abre com a
   *  caixa daquele tipo marcada — conferido aqui, não só na tela. */
  aprovacaoDosSaves: { gera: boolean; consumo: boolean },
): Promise<ActionResult> {
  const session = await requireSession();

  if (
    session.activeRole !== "administrador" &&
    session.activeRole !== "financeiro"
  ) {
    await logAuditEvent({
      acao: "acao_negada",
      tenantId: session.activeTenant.id,
      entidadeTipo: "job",
      entidadeId: jobId,
      metadata: { action: "job.abrirNoFinanceiro", role: session.activeRole },
    });
    return {
      ok: false,
      message: "Só administrador ou financeiro pode abrir jobs.",
    };
  }

  const parsed = aberturaFinanceiraSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Verifique os campos destacados.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const supabase = createClient();

  // Decisão 155: abrir o job aprova os saves que vieram com ele, e por isso
  // cada tipo presente precisa da caixa marcada. Antes de qualquer escrita:
  // a recusa aqui não pode deixar o job meio aberto. A mesma seleção da
  // conferência (`em_save` ou `save_consumido` > 0).
  const { data: linhasComSave, error: linhasComSaveErro } = await supabase
    .from("jobs_itens_orcado")
    .select("em_save")
    .eq("tenant_id", session.activeTenant.id)
    .eq("job_id", jobId)
    .or("em_save.eq.true,save_consumido.gt.0");
  if (linhasComSaveErro) {
    console.error("[abertura-job.saves-tipos]", linhasComSaveErro.message);
    return { ok: false, message: "Não foi possível conferir os saves do job. Tente de novo." };
  }
  const temSaveGerado = (linhasComSave ?? []).some((l) => l.em_save === true);
  const temConsumo = (linhasComSave ?? []).some((l) => l.em_save !== true);
  const faltaGera = temSaveGerado && !aprovacaoDosSaves.gera;
  const faltaConsumo = temConsumo && !aprovacaoDosSaves.consumo;
  if (faltaGera || faltaConsumo) {
    return {
      ok: false,
      message:
        faltaGera && faltaConsumo
          ? "Marque a aprovação dos saves para abrir o job."
          : faltaGera
            ? "Marque “Aprovar save gerado” para abrir o job."
            : "Marque “Aprovar consumo de save” para abrir o job.",
    };
  }

  const { data: job } = await supabase
    .from("jobs")
    .select(
      "id, status, projeto_id, orcamento_id, faturamento_previsto, valor_total, data_inicio_prevista, produto_id, cliente_id",
    )
    .eq("id", jobId)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle<{
      id: string;
      status: JobStatus;
      projeto_id: string;
      orcamento_id: string;
      faturamento_previsto: number | string | null;
      valor_total: number | string | null;
      data_inicio_prevista: string | null;
      produto_id: string | null;
      cliente_id: string;
    }>();

  if (!job) return { ok: false, message: "Job não encontrado." };
  if (job.status !== "aguardando_abertura") {
    return {
      ok: false,
      message:
        "Este job não está mais aguardando abertura — alguém pode ter aberto ou reprovado enquanto você preenchia.",
    };
  }

  // Escopo, `ativo` e — desde a decisão 072 — o modelo de planilha, que
  // tem que ser o mesmo do orçamento.
  const categoriaErro = await conferirCategoriaDoJob(
    supabase,
    session.activeTenant.id,
    parsed.data.categoria_id,
    job.orcamento_id,
  );
  if (categoriaErro) return { ok: false, message: categoriaErro };

  const servicoConferido = await conferirServico(
    supabase,
    session.activeTenant.id,
    parsed.data.servico_id,
    job.orcamento_id,
  );
  if ("erro" in servicoConferido) return { ok: false, message: servicoConferido.erro };

  // Marca, empresa e regional do job (decisão 214).
  const marcaEmpresaRegional = await conferirMarcaEmpresaRegional(
    supabase,
    session.activeTenant.id,
    job.cliente_id ?? null,
    job.produto_id ?? null,
    parsed.data,
  );
  if (!marcaEmpresaRegional.ok) return marcaEmpresaRegional;

  // A primeira competência do rateio é a que `jobs` guarda (decisão 055).
  const rateio = ordenarCompetencias(parsed.data.competencias);
  const primeiraCompetencia = rateio[0];

  const refsErro = await conferirProjetoEContas(
    supabase,
    session.activeTenant.id,
    jobId,
    job.cliente_id ?? null,
    parsed.data,
  );
  if (refsErro) return { ok: false, message: refsErro };

  // ---------- Custo previsto: relido do banco, não do formulário ----------
  const [itensRes, midiaDoJob] = await Promise.all([
    supabase
      .from("jobs_itens_orcado")
      // Decisão 287: e a conta e o % retido das linhas digitais.
      .select("tipo_custo, total_planejado, total_orcado, conta_midia, percentual_retido")
      .eq("job_id", jobId)
      .eq("tenant_id", session.activeTenant.id),
    lerMidiaDoJob(supabase, session.activeTenant.id, jobId),
  ]);
  const { data: itens, error: itensErro } = itensRes;

  if (itensErro || !midiaDoJob.ok) {
    if (itensErro) console.error("[abertura-job.planejado]", itensErro.message);
    return { ok: false, message: "Não foi possível ler a planilha do job." };
  }

  // Mídia Off (decisão 167): a California desembolsa a nota dos veículos em
  // A · Repasse — o planejado da linha é o negociado, e o veículo só
  // recebe a parte dele.
  const custoPrevisto = midiaDoJob.midia
    ? desembolsoDaMidia(
        (itens ?? []) as ItemDaMidia[],
        midiaDoJob.midia,
      )
    : emCentavos(
        (itens ?? []).reduce(
          (
            s,
            i: { tipo_custo: TipoCusto; total_planejado: number | string | null },
          ) =>
            tipoGeraDesembolso(i.tipo_custo)
              ? s + Number(i.total_planejado ?? 0)
              : s,
          0,
        ),
      );

  const semDesembolso = custoPrevisto <= 0;

  if (semDesembolso && parsed.data.curva.length > 0) {
    return {
      ok: false,
      message:
        "Este job não tem desembolso previsto pela California — a curva precisa ficar vazia.",
    };
  }

  if (!semDesembolso) {
    if (parsed.data.curva.length === 0) {
      return {
        ok: false,
        message: "O cronograma de desembolsos precisa de pelo menos uma data.",
      };
    }

    const soma = somaCurva(parsed.data.curva);
    if (Math.abs(soma - custoPrevisto) >= TOLERANCIA_CURVA) {
      return {
        ok: false,
        message: `O cronograma de desembolsos soma ${soma.toFixed(2)} e o custo previsto é ${custoPrevisto.toFixed(2)}. Ajuste as datas antes de abrir.`,
      };
    }

    // Pagamento só acontece nas janelas (dia 08 e 20, ajustadas para o
    // dia útil seguinte). Regra crítica não depende só do formulário.
    const foraDeJanela = parsed.data.curva.find(
      (l) => !ehJanelaDePagamento(l.data_prevista),
    );
    if (foraDeJanela) {
      return {
        ok: false,
        message: `A data ${foraDeJanela.data_prevista} não é uma janela de pagamento (dias 08 e 20, ou o dia útil seguinte).`,
      };
    }
  }

  // ---------- Faturamento previsto: relido do banco, como o custo ----------
  // As parcelas de recebimento NÃO seguem as janelas de pagamento: elas
  // são entrada de dinheiro, e quem manda na data é o cliente.
  const faturamentoPrevisto = emCentavos(
    Number(job.faturamento_previsto ?? 0),
  );
  const semRecebimento = faturamentoPrevisto <= 0;

  if (semRecebimento && parsed.data.recebimento.length > 0) {
    return {
      ok: false,
      message:
        "Este job não tem faturamento previsto pela California — a previsão de recebimento precisa ficar vazia.",
    };
  }

  const recebimentoConferido = await conferirRecebimentoPorMes(
    supabase,
    session.activeTenant.id,
    jobId,
    parsed.data.recebimento,
    [],
  );
  if ("erro" in recebimentoConferido) {
    return { ok: false, message: recebimentoConferido.erro };
  }

  if (!semRecebimento) {
    if (parsed.data.recebimento.length === 0) {
      return {
        ok: false,
        message: "A previsão de recebimento precisa de pelo menos uma parcela.",
      };
    }

    const somaReceb = somaCurva(parsed.data.recebimento);
    if (
      !recebimentoConferido.mensal &&
      Math.abs(somaReceb - faturamentoPrevisto) >= TOLERANCIA_CURVA
    ) {
      return {
        ok: false,
        message: `As parcelas de recebimento somam ${somaReceb.toFixed(2)} e o faturamento previsto é ${faturamentoPrevisto.toFixed(2)}. Ajuste os valores antes de abrir.`,
      };
    }
  }

  // ---------- Impostos previstos: relidos do banco (decisão 100) ----------
  const imposto = await impostoDoJob(supabase, session.activeTenant.id, jobId);
  if (!imposto) {
    return {
      ok: false,
      message: "Não foi possível calcular os impostos previstos do job.",
    };
  }
  const impostoPrevisto = imposto.impostoPrevisto;
  const semImposto = impostoPrevisto <= 0;
  const impostosErro = conferirImpostos(
    parsed.data.impostos,
    impostoPrevisto,
    "abrir",
  );
  if (impostosErro) return { ok: false, message: impostosErro };

  const contasErro = conferirContasObrigatorias(parsed.data, {
    recebimento: semRecebimento,
    desembolso: semDesembolso,
    imposto: semImposto,
  });
  if (contasErro) return { ok: false, message: contasErro };

  // Projeto novo nasce aqui, junto com o job (decisão 119): tudo acima já
  // foi conferido, e o update logo abaixo é o ponto sem volta.
  const projetoNovo = parsed.data.projeto_financeiro_novo
    ? await criarProjetoDoJob(supabase, {
        tenantId: session.activeTenant.id,
        profileId: session.profile.id,
        // Conferido em `conferirProjetoEContas`: projeto novo exige cliente.
        clienteId: job.cliente_id ?? "",
        nome: parsed.data.projeto_financeiro_novo,
      })
    : null;
  if (projetoNovo && !projetoNovo.ok) {
    return { ok: false, message: projetoNovo.message };
  }
  const projetoFinanceiroId = projetoNovo
    ? projetoNovo.id
    : (parsed.data.projeto_financeiro_id as string);

  const agora = new Date().toISOString();

  const { data: abertos, error: updateErro } = await supabase
    .from("jobs")
    .update({
      status: "aberto",
      motivo_rejeicao: null,
      nome_financeiro: parsed.data.nome_financeiro,
      // Só a arrumação do financeiro. `projeto_id` (produção) fica como
      // está — quem manda nele é o orçamento.
      projeto_financeiro_id: projetoFinanceiroId,
      conta_recebimento_id: parsed.data.conta_recebimento_id,
      conta_pagamento_id: parsed.data.conta_pagamento_id,
      conta_impostos_id: parsed.data.conta_impostos_id,
      categoria_id: parsed.data.categoria_id,
      servico_id: parsed.data.servico_id,
      // Decisão 214: vale para o job inteiro, também na produção.
      produto_id: parsed.data.produto_id,
      produto: marcaEmpresaRegional.marcaNome,
      empresa_id: parsed.data.empresa_id,
      regional_id: parsed.data.regional_id,
      // Decisão 216: o job Mídia System dispensa a NF no envio da PP até o
      // financeiro liberar as notas.
      midia_system: parsed.data.midia_system,
      competencia_trimestre: primeiraCompetencia.trimestre,
      competencia_ano: primeiraCompetencia.ano,
      custo_previsto_total: custoPrevisto,
      data_abertura_financeiro: agora,
      aberto_por: session.profile.id,
    })
    .eq("id", jobId)
    .eq("tenant_id", session.activeTenant.id)
    // Trava de corrida: se outra aba abriu o job entre a leitura acima e
    // este update, o filtro não casa e nada é gravado duas vezes.
    .eq("status", "aguardando_abertura")
    .select("id");

  if (updateErro || !abertos || abertos.length === 0) {
    // O projeto criado para este job não pode ficar sem ele (decisão 119).
    if (projetoNovo?.ok) {
      await desfazerProjetoNovo(supabase, session.activeTenant.id, projetoNovo.id);
    }
    if (updateErro) {
      console.error("[abertura-job.update]", updateErro.message);
      return { ok: false, message: "Não foi possível abrir o job." };
    }
    // Até 28/09/2026 o filtro de corrida não casava e a action seguia
    // gravando rateio, previsões e foto de um job que outra aba já tinha
    // aberto ou reprovado. O `.select` é o que conta as linhas.
    return {
      ok: false,
      message:
        "Este job não está mais aguardando abertura — alguém pode ter aberto ou reprovado enquanto você preenchia.",
    };
  }

  if (projetoNovo?.ok) {
    await logAuditEvent({
      acao: "projeto_financeiro.criado",
      tenantId: session.activeTenant.id,
      entidadeTipo: "projeto_financeiro",
      entidadeId: projetoNovo.id,
      metadata: {
        codigo: projetoNovo.codigo,
        nome: parsed.data.projeto_financeiro_novo,
        job_id: jobId,
        na: "abertura",
      },
    });
  }

  // Os saves e consumos que vieram do orçamento são aprovados agora
  // (decisão 155): o financeiro marcou as caixas conferindo estes números,
  // e a linha já contava para ele. A RPC só aceita job `aberto` — por isso
  // roda depois do update acima, e antes do resto, que pode sair mais cedo
  // com erro. Se a aprovação falhar (nada fica gravado), os pedidos vão
  // para a faixa Saves pelo caminho de antes. Falha aqui não desfaz a
  // abertura: fica guardada e vira a mensagem do fim.
  const momentoDosSaves = (await jobJaFoiDevolvido(
    supabase,
    session.activeTenant.id,
    jobId,
  ))
    ? "reenvio"
    : "abertura";
  const aprovados = await aprovarSavesNaAbertura(
    supabase,
    session.activeTenant.id,
    jobId,
    momentoDosSaves,
  );
  const saves = aprovados.ok
    ? aprovados
    : await enfileirarSavesDoJob(
        supabase,
        session.activeTenant.id,
        jobId,
        momentoDosSaves,
      );
  if (saves.ok && saves.quantidade > 0) {
    await logAuditEvent({
      acao: aprovados.ok ? "save.pedido.aprovado" : "save.pedido.enviado",
      tenantId: session.activeTenant.id,
      entidadeTipo: "job",
      entidadeId: jobId,
      metadata: aprovados.ok
        ? { na: "abertura", momento: momentoDosSaves, quantidade: saves.quantidade }
        : {
            momento: momentoDosSaves,
            quantidade: saves.quantidade,
            aprovacao_na_abertura_falhou: aprovados.message,
          },
    });
  }

  // O rateio de competência, logo depois do registro — o job já está
  // aberto quando isto roda; falha aqui é reportada, não desfaz a
  // abertura (mesmo contrato das previsões, abaixo).
  const rateioErro = await gravarRateio(
    supabase,
    session.activeTenant.id,
    jobId,
    rateio,
    session.profile.id,
  );
  if (rateioErro) {
    await logAuditEvent({
      acao: "job.aberto_no_financeiro",
      tenantId: session.activeTenant.id,
      entidadeTipo: "job",
      entidadeId: jobId,
      metadata: { rateio_falhou: true, erro: rateioErro },
    });
    return {
      ok: false,
      message:
        "O job foi aberto, mas o rateio de competência não foi gravado. Edite o registro na aba Abertura do Job.",
    };
  }

  // As duas previsões são regravadas inteiras: apaga o que houver e
  // insere de novo. Na abertura não há nada para apagar, mas a edição
  // futura usa o mesmo caminho.
  const [deleteCurva, deleteReceb, deleteImp] = await Promise.all([
    supabase
      .from("jobs_previsao_custo")
      .delete()
      .eq("job_id", jobId)
      .eq("tenant_id", session.activeTenant.id),
    supabase
      .from("jobs_previsao_recebimento")
      .delete()
      .eq("job_id", jobId)
      .eq("tenant_id", session.activeTenant.id),
    supabase
      .from("jobs_previsao_impostos")
      .delete()
      .eq("job_id", jobId)
      .eq("tenant_id", session.activeTenant.id),
  ]);
  if (deleteImp.error) {
    console.error("[abertura-job.impostos-delete]", deleteImp.error.message);
  }

  if (deleteCurva.error) {
    console.error("[abertura-job.curva-delete]", deleteCurva.error.message);
  }
  if (deleteReceb.error) {
    console.error(
      "[abertura-job.recebimento-delete]",
      deleteReceb.error.message,
    );
  }

  const linhaPrevisao = (
    linha: { data_prevista: string; valor: number },
    i: number,
  ) => ({
    tenant_id: session.activeTenant.id,
    job_id: jobId,
    ordem: i + 1,
    data_prevista: linha.data_prevista,
    valor: linha.valor,
    created_by: session.profile.id,
  });

  const [curvaRes, recebRes, impRes] = await Promise.all([
    semDesembolso
      ? Promise.resolve({ error: null })
      : supabase
          .from("jobs_previsao_custo")
          .insert(parsed.data.curva.map(linhaPrevisao)),
    semRecebimento
      ? Promise.resolve({ error: null })
      : supabase
          .from("jobs_previsao_recebimento")
          .insert(
            recebimentoConferido.linhas.map((l, i) => ({
              ...linhaPrevisao(l, i),
              mes: l.mes,
              valor_save: l.valor_save,
            })),
          ),
    semImposto
      ? Promise.resolve({ error: null })
      : supabase
          .from("jobs_previsao_impostos")
          .insert(
            parsed.data.impostos.map((l, i) => ({
              ...linhaPrevisao(l, i),
              // Decisão 318: o tributo, a cota, a nota e o mês.
              tributo: l.tributo ?? null,
              cota: l.cota ?? null,
              nota: l.nota ?? null,
              mes_faturamento: l.mes_faturamento ?? null,
            })),
          ),
  ]);

  const curvaErro = curvaRes.error;
  const recebErro = recebRes.error;
  const impErro = impRes.error;

  if (curvaErro || recebErro || impErro) {
    // O job já está aberto e o registro contábil gravado. Voltar o status
    // aqui seria pior: o financeiro veria o job sumir da fila e reaparecer.
    // Melhor abrir sem a previsão e deixar o alerta explícito.
    if (curvaErro) {
      console.error("[abertura-job.curva-insert]", curvaErro.message);
    }
    if (recebErro) {
      console.error("[abertura-job.recebimento-insert]", recebErro.message);
    }
    if (impErro) {
      console.error("[abertura-job.impostos-insert]", impErro.message);
    }
    await logAuditEvent({
      acao: "job.aberto_no_financeiro",
      tenantId: session.activeTenant.id,
      entidadeTipo: "job",
      entidadeId: jobId,
      metadata: {
        curva_falhou: Boolean(curvaErro),
        recebimento_falhou: Boolean(recebErro),
        impostos_falhou: Boolean(impErro),
        erro: (curvaErro ?? recebErro ?? impErro)?.message,
      },
    });
    const falhas = [
      curvaErro && "o cronograma de desembolsos",
      recebErro && "a previsão de recebimento",
      impErro && "o cronograma de impostos",
    ].filter(Boolean) as string[];
    const oQueFalhou =
      falhas.length === 1
        ? `${falhas[0]} não foi gravado`
        : `${falhas.slice(0, -1).join(", ")} e ${falhas[falhas.length - 1]} não foram gravados`;
    return {
      ok: false,
      message: `O job foi aberto, mas ${oQueFalhou}. Registre as datas na página do job.`,
    };
  }

  await logAuditEvent({
    acao: "job.aberto_no_financeiro",
    tenantId: session.activeTenant.id,
    entidadeTipo: "job",
    entidadeId: jobId,
    metadata: {
      nome_financeiro: parsed.data.nome_financeiro,
      projeto_financeiro_id: projetoFinanceiroId,
      conta_recebimento_id: parsed.data.conta_recebimento_id,
      conta_pagamento_id: parsed.data.conta_pagamento_id,
      categoria_id: parsed.data.categoria_id,
      servico_id: parsed.data.servico_id,
      produto_id: parsed.data.produto_id,
      empresa_id: parsed.data.empresa_id,
      regional_id: parsed.data.regional_id,
      midia_system: parsed.data.midia_system,
      competencia: rateioLabel(rateio),
      competencias: rateio,
      custo_previsto_total: custoPrevisto,
      datas_na_curva: parsed.data.curva.length,
      sem_desembolso: semDesembolso,
      faturamento_previsto: faturamentoPrevisto,
      parcelas_de_recebimento: parsed.data.recebimento.length,
      sem_recebimento: semRecebimento,
      conta_impostos_id: parsed.data.conta_impostos_id,
      imposto_previsto: impostoPrevisto,
      datas_de_imposto: parsed.data.impostos.length,
    },
  });

  // A foto nº 1 (decisão 059). O job já está aberto: se a foto falhar, a
  // abertura fica de pé e o erro vai para o log — a aba do job mostra o
  // histórico vazio, e não um job fechado por causa do histórico.
  await registrarFotoDaAbertura(supabase, {
    tenantId: session.activeTenant.id,
    jobId,
    tipo: "abertura",
    errataId: null,
    profileId: session.profile.id,
    registro: {
      nome_financeiro: parsed.data.nome_financeiro,
      projeto_financeiro_id: projetoFinanceiroId,
      conta_recebimento_id: parsed.data.conta_recebimento_id,
      conta_pagamento_id: parsed.data.conta_pagamento_id,
      conta_impostos_id: parsed.data.conta_impostos_id,
      categoria_id: parsed.data.categoria_id,
      servico_id: parsed.data.servico_id,
      produto_id: parsed.data.produto_id,
      empresa_id: parsed.data.empresa_id,
      regional_id: parsed.data.regional_id,
      competencias: rateio,
      curva: parsed.data.curva,
      recebimento: parsed.data.recebimento,
      impostos: parsed.data.impostos,
      valorJob: job.valor_total === null ? null : Number(job.valor_total),
      faturamentoPrevisto,
      custoPrevisto,
      impostoPrevisto,
    },
  });

  // Decisão 276: as NFs presas ao job da planilha com este nome passam para
  // o job, agora que ele está aberto e com as previsões gravadas. A recusa
  // de uma NF não desfaz a abertura: vira o aviso do fim.
  const nfsDaPlanilha = await passarNfsDaPlanilhaAoJob(
    supabase,
    session.activeTenant.id,
    jobId,
    parsed.data.nome_financeiro,
  );
  if (nfsDaPlanilha.passadas.length > 0 || nfsDaPlanilha.recusadas.length > 0) {
    await logAuditEvent({
      acao: "job.nfs_da_planilha_passadas",
      tenantId: session.activeTenant.id,
      entidadeTipo: "job",
      entidadeId: jobId,
      metadata: {
        decisao: 276,
        nome_financeiro: parsed.data.nome_financeiro,
        passadas: nfsDaPlanilha.passadas,
        recusadas: nfsDaPlanilha.recusadas,
      },
    });
    revalidatePath("/financeiro/contas-a-receber");
  }

  revalidatePath("/financeiro");
  revalidatePath("/financeiro/abertura-de-job");
  revalidatePath(`/financeiro/abertura-de-job/${jobId}`);
  revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/jobs");
  revalidatePath(`/orcamentos/${job.projeto_id}/${job.orcamento_id}`);

  if (nfsDaPlanilha.recusadas.length > 0) {
    const lista = nfsDaPlanilha.recusadas.map((r) => `NF ${r.numero_nf} (${r.motivo})`).join("; ");
    return {
      ok: false,
      message: `O job foi aberto, mas ${
        nfsDaPlanilha.recusadas.length === 1 ? "uma NF da planilha não passou" : `${nfsDaPlanilha.recusadas.length} NFs da planilha não passaram`
      } para ele: ${lista}. Elas continuam no Contas a Receber, presas ao job da planilha.`,
    };
  }

  if (!saves.ok) {
    await logAuditEvent({
      acao: "job.aberto_no_financeiro",
      tenantId: session.activeTenant.id,
      entidadeTipo: "job",
      entidadeId: jobId,
      metadata: { saves_falharam: true, momento: momentoDosSaves, erro: saves.message },
    });
    return {
      ok: false,
      message: `O job foi aberto, mas os saves dele não entraram na faixa Saves (${saves.message}). A produção pode enviá-los pelo botão “Enviar saves para aprovação”, acima da planilha do job.`,
    };
  }
  if (!aprovados.ok && saves.quantidade > 0) {
    return {
      ok: false,
      message: `O job foi aberto, mas os saves não puderam ser aprovados junto (${aprovados.message}). Eles foram para a faixa Saves desta página: aprove cada um por lá.`,
    };
  }

  return { ok: true, id: jobId };
}

/**
 * As três contas do job são obrigatórias quando a previsão delas existe
 * (decisão 100, 23/09/2026): recebimento com faturamento previsto,
 * pagamento com custo previsto, impostos com imposto previsto. Job sem
 * faturamento não tem por que ter conta de recebimento — e o mesmo vale
 * para as outras duas.
 */
function conferirContasObrigatorias(
  input: {
    conta_recebimento_id: string | null;
    conta_pagamento_id: string | null;
    conta_impostos_id: string | null;
  },
  sem: { recebimento: boolean; desembolso: boolean; imposto: boolean },
): string | null {
  if (!sem.recebimento && !input.conta_recebimento_id) {
    return "Selecione a conta de recebimento.";
  }
  if (!sem.desembolso && !input.conta_pagamento_id) {
    return "Selecione a conta de pagamento.";
  }
  if (!sem.imposto && !input.conta_impostos_id) {
    return "Selecione a conta dos impostos.";
  }
  return null;
}

/**
 * O cronograma de recolhimento fecha com o imposto previsto, relido do
 * banco (decisão 100). A data é livre — sem a regra de janela da curva de
 * custo. Sem imposto, o cronograma tem que vir vazio.
 */
function conferirImpostos(
  impostos: PrevisaoImpostosLinhaInput[],
  impostoPrevisto: number,
  acao: "abrir" | "salvar",
): string | null {
  if (impostoPrevisto <= 0) {
    return impostos.length > 0
      ? "Este job não tem imposto previsto pela California — o cronograma de impostos precisa ficar vazio."
      : null;
  }
  if (impostos.length === 0) {
    return "O cronograma de recolhimento de impostos precisa de pelo menos uma data.";
  }
  const soma = somaCurva(impostos);
  if (Math.abs(soma - impostoPrevisto) >= TOLERANCIA_CURVA) {
    return `O recolhimento de impostos soma ${soma.toFixed(2)} e os impostos previstos são ${impostoPrevisto.toFixed(2)}. Ajuste os valores antes de ${acao}.`;
  }
  return null;
}

/**
 * Confere as referências que o formulário manda por id: o projeto do
 * financeiro e as três contas bancárias.
 *
 * Id vindo do navegador é palpite até o servidor confirmar — sem esta
 * checagem, um id de projeto de outro tenant passaria pela FK (a FK só
 * garante que a linha existe, não que ela é sua) e uma conta inativada
 * voltaria a receber job.
 *
 * Projeto NOVO (só o nome, decisão 119): confere que o nome está livre. É
 * a mesma pergunta que o índice único faz no insert, feita antes para a
 * mensagem dizer qual projeto já tem o nome — e para nada ser gravado
 * quando o nome não serve.
 *
 * Devolve a mensagem do problema, ou null quando está tudo certo.
 */
async function conferirProjetoEContas(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
  jobId: string,
  clienteDoJob: string | null,
  input: {
    empresa_id: string;
    projeto_financeiro_id: string | null;
    projeto_financeiro_novo: string | null;
    conta_recebimento_id: string | null;
    conta_pagamento_id: string | null;
    conta_impostos_id: string | null;
  },
): Promise<string | null> {
  // Sem `Set` aqui a conferência quebra no caso mais comum da casa:
  // a California tem UMA conta bancária real, então recebimento e
  // pagamento apontam para o mesmo id. A lista vinha com 2 entradas
  // iguais, o `.in()` devolvia 1 linha, e o `length !==` reprovava a
  // abertura com "Conta bancária inválida." mesmo com a conta escolhida
  // e ativa (31/08/2026).
  const contasPedidas = Array.from(
    new Set(
      [
        input.conta_recebimento_id,
        input.conta_pagamento_id,
        input.conta_impostos_id,
      ].filter(
        (c): c is string => Boolean(c),
      ),
    ),
  );

  const [projetoRes, outrosJobsRes, nomeRes, contasRes] = await Promise.all([
    input.projeto_financeiro_id
      ? supabase
          .from("projetos_financeiro")
          .select("id, ativo, cliente_id")
          .eq("id", input.projeto_financeiro_id)
          .eq("tenant_id", tenantId)
          .maybeSingle<{ id: string; ativo: boolean; cliente_id: string }>()
      : Promise.resolve({ data: null }),
    // A empresa do projeto unificado é a dos jobs que já estão nele, fora
    // este (decisão 228, revisão de 30/10/2026).
    input.projeto_financeiro_id
      ? supabase
          .from("jobs")
          .select("empresa_id")
          .eq("tenant_id", tenantId)
          .eq("projeto_financeiro_id", input.projeto_financeiro_id)
          .neq("id", jobId)
          .not("status", "in", "(cancelado,rejeitado_financeiro)")
      : Promise.resolve({ data: [], error: null }),
    input.projeto_financeiro_novo
      ? projetoComONome(supabase, tenantId, input.projeto_financeiro_novo, null)
      : Promise.resolve(null),
    contasPedidas.length > 0
      ? supabase
          .from("contas_bancarias")
          .select("id, ativo")
          .eq("tenant_id", tenantId)
          .in("id", contasPedidas)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (input.projeto_financeiro_novo) {
    if (nomeRes === "erro") return "Não foi possível conferir o nome do projeto.";
    if (nomeRes) return mensagemDeNomeRepetido(nomeRes);
    if (!clienteDoJob) return "O job não tem cliente no projeto de origem.";
  } else {
    const projeto = projetoRes.data;
    if (!projeto) return "Projeto do financeiro inválido.";
    if (!projeto.ativo) {
      return "Este projeto foi inativado. Escolha outro para o job.";
    }
    // Projeto de outro cliente é permitido desde a decisão 228: os
    // parceiros de um mesmo evento são clientes diferentes e o financeiro
    // quer vê-los juntos. Até 29/10/2026 isto recusava.
    //
    // De outra empresa, não (revisão de 30/10/2026): o projeto unificado
    // é sempre de uma empresa só. Para usar o de outra, troca-se antes a
    // empresa do job.
    if (outrosJobsRes.error) {
      console.error("[abertura-job.empresa-do-projeto]", outrosJobsRes.error.message);
      return "Não foi possível conferir a empresa do projeto unificado.";
    }
    const outrosJobs = (outrosJobsRes.data ?? []) as { empresa_id: string | null }[];
    if (outrosJobs.some((j) => j.empresa_id && j.empresa_id !== input.empresa_id)) {
      return "Este projeto unificado é de outra empresa. Troque a empresa do job ou escolha outro projeto.";
    }
  }

  if (contasRes.error) {
    console.error("[abertura-job.contas]", contasRes.error.message);
    return "Não foi possível conferir as contas bancárias.";
  }

  const encontradas = (contasRes.data ?? []) as { id: string; ativo: boolean }[];
  if (encontradas.length !== contasPedidas.length) {
    return "Conta bancária inválida.";
  }
  if (encontradas.some((c) => !c.ativo)) {
    return "Conta bancária inativada. Escolha outra.";
  }

  return null;
}

/** O projeto que já usa um nome, para a mensagem dizer qual é. */
interface ProjetoDeMesmoNome {
  codigo: string;
  nome: string;
  cliente_nome: string | null;
}

/**
 * O projeto do financeiro que já usa este nome, no tenant inteiro — sem
 * distinguir caixa, acento nem espaço (decisão 119). A comparação é a do
 * banco (`nome_de_projeto_normalizado`), a mesma do índice único: uma
 * segunda normalização aqui em TypeScript acabaria divergindo da dele.
 *
 * `excetoId` tira o próprio projeto da conta, no renomear. Devolve
 * "erro" quando a consulta falha — quem chama não pode ler isso como
 * "nome livre".
 */
async function projetoComONome(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
  nome: string,
  excetoId: string | null,
): Promise<ProjetoDeMesmoNome | null | "erro"> {
  const { data, error } = await supabase.rpc("projeto_financeiro_com_o_nome", {
    p_tenant_id: tenantId,
    p_nome: nome,
    p_exceto: excetoId,
  });
  if (error) {
    console.error("[projeto-financeiro.nome]", error.message);
    return "erro";
  }
  const linha = ((data ?? []) as ProjetoDeMesmoNome[])[0];
  return linha ?? null;
}

/** Diz que o nome já existe e como pôr o job nele: desde a decisão 228 o
 *  combo acha projeto de qualquer cliente, então o repetido é para ser
 *  escolhido na lista, não renomeado. */
function mensagemDeNomeRepetido(p: ProjetoDeMesmoNome): string {
  // Sem o código do projeto, que não aparece para o usuário (27/10/2026).
  const cliente = p.cliente_nome ? ` (criado no cliente ${p.cliente_nome})` : "";
  return `Já existe um projeto com este nome${cliente}. Para incluir o job nele, escolha-o na lista do campo Projeto.`;
}

/** O 23505 do insert/update: o nome repetido, ou a corrida do código. */
function ehNomeRepetido(error: { code?: string; message?: string } | null) {
  return (
    error?.code === "23505" &&
    (error.message ?? "").includes("uniq_projetos_financeiro_nome")
  );
}

/**
 * Cria o projeto do financeiro que o job vai usar — chamada pela abertura
 * e pela edição do registro, imediatamente antes do update do job.
 *
 * Até 28/09/2026 o "+" do campo Projeto gravava o projeto na hora, e quem
 * desistia da abertura, errava o nome ou criava de novo deixava um
 * projeto sem job (eram 11 de 17). Agora o "+" só reserva o nome no
 * formulário, e o projeto nasce aqui, junto com o job (decisão 119).
 *
 * O código é gerado pelo sistema e o cliente vem do projeto de produção
 * do job — nenhum dos dois é escolha de quem preenche. O ano do código
 * é o da criação do projeto (decisão 210, 23/10/2026); até então era o do
 * início do job.
 *
 * Quem chama desfaz com `desfazerProjetoNovo` se o update do job falhar.
 */
async function criarProjetoDoJob(
  supabase: ReturnType<typeof createClient>,
  args: {
    tenantId: string;
    profileId: string;
    clienteId: string;
    nome: string;
  },
): Promise<{ ok: true; id: string; codigo: string } | { ok: false; message: string }> {
  let codigo: string;
  try {
    codigo = await gerarCodigoProjetoFinanceiro(supabase, args.tenantId);
  } catch (e) {
    return {
      ok: false,
      message: e instanceof Error ? e.message : "Não foi possível gerar o código do projeto.",
    };
  }

  const { data: criado, error } = await supabase
    .from("projetos_financeiro")
    .insert({
      tenant_id: args.tenantId,
      codigo,
      nome: args.nome,
      cliente_id: args.clienteId,
      created_by: args.profileId,
    })
    .select("id, codigo")
    .maybeSingle<{ id: string; codigo: string }>();

  if (error || !criado) {
    console.error("[projeto-financeiro.criar]", error?.message);
    if (ehNomeRepetido(error)) {
      const outro = await projetoComONome(supabase, args.tenantId, args.nome, null);
      return {
        ok: false,
        message:
          outro && outro !== "erro"
            ? mensagemDeNomeRepetido(outro)
            : "Já existe um projeto com este nome. Use outro nome.",
      };
    }
    // O índice único (tenant_id, codigo) é a rede da race condition do
    // gerador: duas aberturas simultâneas disputam o mesmo sequencial.
    return {
      ok: false,
      message:
        error?.code === "23505"
          ? "Outro projeto acabou de tomar o código deste. Tente de novo."
          : "Não foi possível criar o projeto.",
    };
  }

  return { ok: true, id: criado.id, codigo: criado.codigo };
}

/**
 * Apaga o projeto que `criarProjetoDoJob` acabou de criar, quando o update
 * do job que ia usá-lo não passou. Sem isto, a falha da abertura deixaria
 * exatamente o projeto sem job que a decisão 119 proíbe. A policy de
 * DELETE só deixa sair projeto sem job, e a FK recusa o resto.
 */
async function desfazerProjetoNovo(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
  projetoId: string,
) {
  const { error } = await supabase
    .from("projetos_financeiro")
    .delete()
    .eq("id", projetoId)
    .eq("tenant_id", tenantId);
  if (error) {
    console.error("[projeto-financeiro.desfazer]", error.message);
  }
}

/**
 * Confere, antes de reservar ou renomear, se o nome já é de outro
 * projeto — para a pessoa saber na hora, no próprio "+" ou no lápis, e
 * não só ao abrir o job. Só leitura: nada é gravado aqui.
 */
export async function conferirNomeDeProjetoFinanceiro(
  nome: string,
  excetoId: string | null,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const session = await requireSession();

  const parsed = nomeDoProjetoFinanceiroSchema.safeParse(nome);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Verifique o nome do projeto.",
    };
  }

  const supabase = createClient();
  const outro = await projetoComONome(
    supabase,
    session.activeTenant.id,
    parsed.data,
    excetoId,
  );
  if (outro === "erro") {
    return { ok: false, message: "Não foi possível conferir o nome do projeto." };
  }
  if (outro) return { ok: false, message: mensagemDeNomeRepetido(outro) };
  return { ok: true };
}

/**
 * Renomeia um projeto do financeiro (o lápis do campo Projeto, decisão
 * 119). Grava na hora, como a edição do cadastro de fornecedor: o nome é
 * do projeto, não deste job, e muda para todos os jobs dele. Só o nome —
 * o código e o cliente continuam do sistema.
 */
export async function renomearProjetoFinanceiro(
  projetoId: string,
  nome: string,
): Promise<{ ok: true; nome: string } | { ok: false; message: string }> {
  const session = await requireSession();

  if (
    session.activeRole !== "administrador" &&
    session.activeRole !== "financeiro"
  ) {
    await logAuditEvent({
      acao: "acao_negada",
      tenantId: session.activeTenant.id,
      entidadeTipo: "projeto_financeiro",
      entidadeId: projetoId,
      metadata: {
        action: "projeto_financeiro.renomear",
        role: session.activeRole,
      },
    });
    return {
      ok: false,
      message: "Só administrador ou financeiro pode renomear projeto no financeiro.",
    };
  }

  const parsed = nomeDoProjetoFinanceiroSchema.safeParse(nome);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Verifique o nome do projeto.",
    };
  }

  const supabase = createClient();

  const { data: projeto } = await supabase
    .from("projetos_financeiro")
    .select("id, codigo, nome")
    .eq("id", projetoId)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle<{ id: string; codigo: string; nome: string }>();

  if (!projeto) return { ok: false, message: "Projeto não encontrado." };
  if (projeto.nome === parsed.data) return { ok: true, nome: projeto.nome };

  const outro = await projetoComONome(
    supabase,
    session.activeTenant.id,
    parsed.data,
    projeto.id,
  );
  if (outro === "erro") {
    return { ok: false, message: "Não foi possível conferir o nome do projeto." };
  }
  if (outro) return { ok: false, message: mensagemDeNomeRepetido(outro) };

  const { error } = await supabase
    .from("projetos_financeiro")
    .update({ nome: parsed.data })
    .eq("id", projeto.id)
    .eq("tenant_id", session.activeTenant.id);

  if (error) {
    console.error("[projeto-financeiro.renomear]", error.message);
    return {
      ok: false,
      message: ehNomeRepetido(error)
        ? "Outro projeto acabou de tomar este nome. Use outro nome."
        : "Não foi possível renomear o projeto.",
    };
  }

  await logAuditEvent({
    acao: "projeto_financeiro.renomeado",
    tenantId: session.activeTenant.id,
    entidadeTipo: "projeto_financeiro",
    entidadeId: projeto.id,
    metadata: { codigo: projeto.codigo, de: projeto.nome, para: parsed.data },
  });

  // O nome aparece em todo o módulo: abertura, jobs abertos, página do
  // projeto e a do job.
  revalidatePath("/financeiro", "layout");

  return { ok: true, nome: parsed.data };
}

interface PedidoAAprovar {
  id: string;
  situacao: string;
  tipo: SaveAprovacaoTipo;
  momento: SaveAprovacaoMomento;
  errata_id: string | null;
  item_descricao: string;
  grupo_nome: string | null;
  valor: number | string;
  lote_id: string | null;
}

/**
 * Reescreve o registro da abertura de um job JÁ ABERTO ("Editar
 * registro", do protótipo).
 *
 * O que muda: nome no financeiro, projeto do financeiro, contas,
 * categoria, serviço, rateio de competência e as duas previsões.
 *
 * O que NUNCA muda: `data_abertura_financeiro`, `aberto_por` e `status`.
 * A abertura aconteceu uma vez — reescrever quem conferiu apagaria a
 * única prova de quem conferiu.
 *
 * ---------------------------------------------------------------------
 * As previsões se redistribuem inteiras (Tiago, 08/09/2026 — decisão 061)
 * ---------------------------------------------------------------------
 *
 * Até aqui valia a trava de 20/08/2026: o que PP ou nota emitida já
 * tinha consumido ficava congelado, e só o saldo era editável
 * (`edicaoRespeitaConsumido`). Ela caiu inteira, dos dois lados.
 *
 * O motivo veio de um beco real (JOB-0029): uma PP de R$ 10.000 num
 * item planejado em R$ 8.000 consumia MAIS que a curva inteira, então
 * todas as linhas congelavam — e a comparação da fatia congelada
 * recusava qualquer edição, inclusive acrescentar a data que a errata
 * exigia. Não havia saída pela tela.
 *
 * E a trava já protegia pouco: desde a decisão 052 o abatimento da curva
 * é calculado POR ITEM (planejado menos as PPs que viraram título), não
 * pela ordem cronológica das parcelas — mudar as datas não muda o quanto
 * o fluxo abate. O "antes" também deixou de depender dela: desde a
 * decisão 059 cada registro confirmado deixa uma foto imutável.
 *
 * O total continua fechando com o custo previsto e com o faturamento
 * previsto, exatamente como na abertura: o que a edição libera é a
 * distribuição, não o dinheiro.
 */
export async function editarRegistroDaAbertura(
  jobId: string,
  input: EdicaoRegistroAberturaInput,
  /**
   * Aprovação de save (decisão 099): o pedido que este registro aprova.
   * Aprovar É registrar a revisão da abertura — o formulário mostra e
   * valida os números de depois da aprovação, e só este registro aprova.
   * `null` na edição e na revisão de sempre.
   *
   * Uma lista (decisão 360): a errata de valores e os saves que vieram com
   * ela, aprovados no mesmo registro. Pode trazer mais de um envio (gerar e
   * consumir são dois).
   */
  aprovarSave: string | string[] | null,
  /**
   * A alteração do financeiro que esta revisão acompanha (revisão das
   * decisões 115 e 224, 30/10/2026): o "Editar planilha" grava a alteração
   * e, em seguida, este registro, e a foto sai como "alteração do
   * financeiro". Só `registrarAlteracaoComRevisao` passa; `null` no resto.
   */
  alteracaoDoFinanceiroId: string | null = null,
): Promise<ActionResult> {
  const session = await requireSession();

  if (
    session.activeRole !== "administrador" &&
    session.activeRole !== "financeiro"
  ) {
    await logAuditEvent({
      acao: "acao_negada",
      tenantId: session.activeTenant.id,
      entidadeTipo: "job",
      entidadeId: jobId,
      metadata: {
        action: "job.editarRegistroDaAbertura",
        role: session.activeRole,
      },
    });
    return {
      ok: false,
      message: "Só administrador ou financeiro pode editar o registro.",
    };
  }

  const parsed = edicaoRegistroAberturaSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Verifique os campos destacados.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const supabase = createClient();

  const { data: job } = await supabase
    .from("jobs")
    .select(
      "id, status, projeto_id, orcamento_id, faturamento_previsto, valor_total, " +
        "nome_financeiro, projeto_financeiro_id, conta_recebimento_id, " +
        "conta_pagamento_id, conta_impostos_id, categoria_id, servico_id, competencia_trimestre, " +
        "competencia_ano, abertura_em_revisao, abertura_revisao_errata_id, " +
        "data_inicio_prevista, produto_id, empresa_id, regional_id, cliente_id, " +
        "midia_system, midia_system_liberado_em, de_pagamentos",
    )
    .eq("id", jobId)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle<any>();

  if (!job) return { ok: false, message: "Job não encontrado." };

  // Decisão 216: a Mídia System não volta atrás depois da liberação das
  // NFs, e o job com PP já enviada sem NF só sai da auditoria pelo
  // "Liberar NFs". O gatilho `jobs_guarda_midia_system` confere de novo.
  if (parsed.data.midia_system !== (job.midia_system === true)) {
    if (job.midia_system_liberado_em) {
      return { ok: false, message: "As NFs deste job já foram liberadas: a marcação Mídia System não muda mais." };
    }
    if (!parsed.data.midia_system) {
      const { count: semNf } = await supabase
        .from("pedidos_compra")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", session.activeTenant.id)
        .eq("job_id", jobId)
        .eq("sem_nf_na_auditoria", true)
        .neq("status", "cancelada");
      if ((semNf ?? 0) > 0) {
        return {
          ok: false,
          message: "Este job já tem PP enviada sem NF. Para encerrar a auditoria, use “Liberar NFs”.",
        };
      }
    }
  }
  if (!jobEstaAberto(job.status)) {
    return {
      ok: false,
      message:
        "Só job aberto tem registro de abertura para editar. Este job está em outro estado.",
    };
  }

  // ---- Aprovação de save (decisão 099) ----
  // O pedido precisa ser deste job e ainda aguardar. Os espelhos de
  // depois da aprovação são calculados agora, antes de qualquer gravação:
  // a previsão de recebimento é validada contra eles, e só com tudo
  // conferido a RPC aprova.
  let aprovacao: {
    /** Todos os pedidos que a revisão aprova: um, os do envio em lote
     *  (decisão 325) ou todos os que vieram com a errata (decisão 360). */
    ids: string[];
    lotes: string[];
    /** A errata de valores é aprovada no mesmo registro (decisão 360). */
    comErrata: boolean;
    pedidos: PedidoAAprovar[];
    /** Os espelhos que a RPC grava. `null` fora do `job_aberto`: o
     *  financeiro já contava a linha, e não há o que regravar. */
    totais: EspelhosDoJob | null;
  } | null = null;
  const pedidosDoLink = Array.isArray(aprovarSave) ? aprovarSave : aprovarSave ? [aprovarSave] : [];
  if (pedidosDoLink.length > 0) {
    if (!z.array(z.string().uuid()).max(500).safeParse(pedidosDoLink).success) {
      return { ok: false, message: "Pedido de save não encontrado neste job." };
    }
    // Envio em lote (decisão 325): todos os pedidos dele que aguardam.
    const envios = await Promise.all(
      [...new Set(pedidosDoLink)].map((id) => pedidosDoEnvioDeSave(supabase, session.activeTenant.id, jobId, id)),
    );
    const ids = [...new Set(envios.flatMap((e) => e.ids))];
    const { data: lidos, error: pedidoErr } = await supabase
      .from("saves_aprovacoes")
      .select("id, situacao, tipo, momento, errata_id, item_descricao, grupo_nome, valor, lote_id")
      .in("id", [...new Set([...ids, ...pedidosDoLink])])
      .eq("tenant_id", session.activeTenant.id)
      .eq("job_id", jobId)
      .order("enviado_em", { ascending: true })
      .returns<PedidoAAprovar[]>();
    if (pedidoErr) console.error("[abertura-job.aprovar-save.pedido]", pedidoErr.message);
    const pedidos = lidos ?? [];
    if (pedidosDoLink.some((id) => !pedidos.some((p) => p.id === id))) {
      return { ok: false, message: "Pedido de save não encontrado neste job." };
    }
    if (pedidos.some((p) => p.situacao !== "aguardando")) {
      return {
        ok: false,
        message:
          "Este pedido de save já foi decidido — outra pessoa pode ter aprovado ou recusado enquanto você revisava.",
      };
    }
    const totais = await espelhosDaAprovacao(
      supabase,
      session.activeTenant.id,
      jobId,
      ids,
      pedidos.some((p) => p.momento === "job_aberto") ? "job_aberto" : pedidos[0].momento,
    );
    if (!totais.ok) return { ok: false, message: totais.message };
    aprovacao = {
      ids,
      lotes: [...new Set(pedidos.map((p) => p.lote_id).filter((v): v is string => v !== null))],
      comErrata: Array.isArray(aprovarSave),
      pedidos,
      totais: totais.totais,
    };
  }

  // Lido ANTES do update, que apaga a marca: é o que distingue "Registrar
  // revisão de abertura" de "Editar registro" na foto e na auditoria. A
  // aprovação de save é sempre revisão, com o job em revisão ou não (o
  // pedido que veio da abertura não pôs o job em revisão, e a aprovação
  // passa pelo mesmo formulário).
  const eraRevisao = job.abertura_em_revisao === true || aprovacao !== null;
  const errataDaRevisao = eraRevisao
    ? // Com a errata junto (decisão 360), a da foto é a última do job.
      ((aprovacao?.comErrata ? null : aprovacao?.pedidos[0]?.errata_id) ??
      (job.abertura_revisao_errata_id as string | null) ??
      null)
    : null;

  // Todas as erratas que esta revisão trata (decisão do Tiago, 14/09/2026):
  // as registradas depois da última foto da abertura. `errataDaRevisao`
  // segue sendo a última, que é a que a foto guarda; a lista inteira vai
  // para a auditoria. Lida ANTES de gravar a foto nova, que fecha a janela.
  let erratasDaRevisao: string[] = [];
  if (eraRevisao) {
    const { data: fotoAnterior } = await supabase
      .from("jobs_aberturas")
      .select("registrado_em")
      .eq("tenant_id", session.activeTenant.id)
      .eq("job_id", jobId)
      .order("registrado_em", { ascending: false })
      .limit(1)
      .maybeSingle<{ registrado_em: string }>();
    let pendentes = supabase
      .from("jobs_erratas")
      .select("id")
      .eq("tenant_id", session.activeTenant.id)
      .eq("job_id", jobId)
      .is("desfeita_em", null) // Decisão 338: a desfeita não entra na revisão.
      .order("created_at", { ascending: true });
    if (fotoAnterior?.registrado_em) {
      pendentes = pendentes.gt("created_at", fotoAnterior.registrado_em);
    }
    const { data: ids } = await pendentes;
    erratasDaRevisao = ((ids ?? []) as Array<{ id: string }>).map((e) => e.id);
  }

  // Escopo, `ativo` e — desde a decisão 072 — o modelo de planilha, que
  // tem que ser o mesmo do orçamento.
  const categoriaErro = await conferirCategoriaDoJob(
    supabase,
    session.activeTenant.id,
    parsed.data.categoria_id,
    job.orcamento_id,
  );
  if (categoriaErro) return { ok: false, message: categoriaErro };

  const servicoConferido = await conferirServico(
    supabase,
    session.activeTenant.id,
    parsed.data.servico_id,
    job.orcamento_id,
    true,
  );
  if ("erro" in servicoConferido) return { ok: false, message: servicoConferido.erro };

  // Decisão 240: o job entra no Interno ou sai dele. Os números de depois
  // da troca são calculados agora, sem gravar: as previsões são
  // conferidas contra eles, e só com tudo conferido a RPC troca.
  let troca: PreviaDaTrocaDoInterno | null = null;
  if (servicoConferido.sentido) {
    if (aprovacao || alteracaoDoFinanceiroId) {
      return {
        ok: false,
        message:
          "A troca para dentro ou para fora do Interno é feita numa edição do registro à parte. Termine esta revisão e troque o serviço depois.",
      };
    }
    const lida = await previaDaTrocaDoInterno(
      supabase,
      session.activeTenant.id,
      jobId,
      servicoConferido.sentido,
    );
    if (!lida.ok) return { ok: false, message: lida.message };
    if (lida.previa.bloqueios.length > 0) {
      return {
        ok: false,
        message: `Este job não pode passar para o serviço Interno. ${lida.previa.bloqueios.join(" ")}`,
      };
    }
    troca = lida.previa;
  }

  // Marca, empresa e regional do job (decisão 214).
  const marcaEmpresaRegional = await conferirMarcaEmpresaRegional(
    supabase,
    session.activeTenant.id,
    job.cliente_id ?? null,
    job.produto_id ?? null,
    parsed.data,
    job.de_pagamentos === true ? { empresaAtualId: job.empresa_id ?? null } : null,
  );
  if (!marcaEmpresaRegional.ok) return marcaEmpresaRegional;

  const rateio = ordenarCompetencias(parsed.data.competencias);
  const primeiraCompetencia = rateio[0];

  const refsErro = await conferirProjetoEContas(
    supabase,
    session.activeTenant.id,
    jobId,
    job.cliente_id ?? null,
    parsed.data,
  );
  if (refsErro) return { ok: false, message: refsErro };

  // Os dois totais são relidos do banco, como na abertura: o navegador
  // não é fonte confiável para dinheiro.
  //
  // O custo sai da conta do FINANCEIRO (decisão 099): a linha com pedido
  // de save que ele ainda não conta entra com o planejado de antes do
  // save. Até 22/09/2026 vinha do `total_planejado` cru, e um save
  // aguardando sumia do custo gravado — se depois fosse recusado, a curva
  // de desembolso ficava menor que o custo real, sem aviso.
  const custoLido = await custoPrevistoDoFinanceiro(
    supabase,
    session.activeTenant.id,
    jobId,
    aprovacao?.ids ?? null,
  );
  if (!custoLido.ok) return { ok: false, message: custoLido.message };
  // Na troca do Interno (decisão 240), os três números são os de depois da
  // troca — os que a RPC grava logo abaixo.
  const custoPrevisto = emCentavos(troca ? troca.depois.custoPrevisto : custoLido.custo);
  // Na aprovação de um pedido `job_aberto` o faturamento previsto que vale
  // é o de DEPOIS da aprovação — é ele que a RPC grava logo abaixo.
  const faturamentoPrevisto = emCentavos(
    troca
      ? troca.totais.faturamento_previsto
      : aprovacao?.totais
        ? aprovacao.totais.faturamento_previsto
        : Number(job.faturamento_previsto ?? 0),
  );
  const valorJobDaFoto = troca
    ? troca.totais.valor_total
    : aprovacao?.totais
      ? aprovacao.totais.valor_total
      : job.valor_total === null
        ? null
        : Number(job.valor_total);

  const [consumo, curvaAtualRes, recebAtualRes, rateioAtualRes, impAtualRes] = await Promise.all([
    consumoDasPrevisoes(supabase, session.activeTenant.id, jobId),
    supabase
      .from("jobs_previsao_custo")
      .select("data_prevista, valor")
      .eq("job_id", jobId)
      .eq("tenant_id", session.activeTenant.id)
      .order("data_prevista", { ascending: true }),
    supabase
      .from("jobs_previsao_recebimento")
      .select("data_prevista, valor")
      .eq("job_id", jobId)
      .eq("tenant_id", session.activeTenant.id)
      .order("data_prevista", { ascending: true }),
    // O rateio como estava — só para o de/para da auditoria.
    supabase
      .from("jobs_competencias")
      .select("trimestre, ano, percentual")
      .eq("job_id", jobId)
      .eq("tenant_id", session.activeTenant.id),
    supabase
      .from("jobs_previsao_impostos")
      .select("data_prevista, valor")
      .eq("job_id", jobId)
      .eq("tenant_id", session.activeTenant.id)
      .order("ordem", { ascending: true }),
  ]);

  const rateioGuardado: JobCompetencia[] = (
    (rateioAtualRes.data ?? []) as any[]
  ).map((c) => ({
    trimestre: Number(c.trimestre),
    ano: Number(c.ano),
    percentual: Number(c.percentual ?? 0),
  }));

  const curvaGuardada = ((curvaAtualRes.data ?? []) as any[]).map((l) => ({
    data_prevista: l.data_prevista as string,
    valor: Number(l.valor ?? 0),
  }));
  const recebGuardado = ((recebAtualRes.data ?? []) as any[]).map((l) => ({
    data_prevista: l.data_prevista as string,
    valor: Number(l.valor ?? 0),
  }));
  const impostosGuardados = ((impAtualRes.data ?? []) as any[]).map((l) => ({
    data_prevista: l.data_prevista as string,
    valor: Number(l.valor ?? 0),
  }));

  // ---------- Curva de custo ----------
  // O job de pagamentos não tem curva, com qualquer custo (decisão 266,
  // Tiago 18/11/2026): o custo só entra no fluxo de caixa quando a PP vira
  // título, sem passar por previsão.
  const semDesembolso = custoPrevisto <= 0 || job.de_pagamentos === true;

  if (semDesembolso && parsed.data.curva.length > 0) {
    return {
      ok: false,
      message:
        job.de_pagamentos === true
          ? "O job de pagamentos não tem curva de desembolso: o custo entra no fluxo de caixa quando a PP vira título."
          : "Este job não tem desembolso previsto pela California — a curva precisa ficar vazia.",
    };
  }

  if (!semDesembolso) {
    if (parsed.data.curva.length === 0) {
      return {
        ok: false,
        message: "O cronograma de desembolsos precisa de pelo menos uma data.",
      };
    }

    const soma = somaCurva(parsed.data.curva);
    if (Math.abs(soma - custoPrevisto) >= TOLERANCIA_CURVA) {
      return {
        ok: false,
        message: `O cronograma de desembolsos soma ${soma.toFixed(2)} e o custo previsto é ${custoPrevisto.toFixed(2)}. Ajuste as datas antes de salvar.`,
      };
    }

    const foraDeJanela = parsed.data.curva.find(
      (l) => !ehJanelaDePagamento(l.data_prevista),
    );
    if (foraDeJanela) {
      return {
        ok: false,
        message: `A data ${foraDeJanela.data_prevista} não é uma janela de pagamento (dias 08 e 20, ou o dia útil seguinte).`,
      };
    }
  }

  // ---------- Previsão de recebimento ----------
  const semRecebimento = faturamentoPrevisto <= 0;

  if (semRecebimento && parsed.data.recebimento.length > 0) {
    return {
      ok: false,
      message:
        "Este job não tem faturamento previsto pela California — a previsão de recebimento precisa ficar vazia.",
    };
  }

  const recebimentoConferido = await conferirRecebimentoPorMes(
    supabase,
    session.activeTenant.id,
    jobId,
    parsed.data.recebimento,
    aprovacao?.ids ?? [],
    troca
      ? { mensal: troca.depois.faturamentoPorMes !== null, meses: troca.depois.faturamentoPorMes }
      : null,
  );
  if ("erro" in recebimentoConferido) {
    return { ok: false, message: recebimentoConferido.erro };
  }

  if (!semRecebimento) {
    if (parsed.data.recebimento.length === 0) {
      return {
        ok: false,
        message: "A previsão de recebimento precisa de pelo menos uma parcela.",
      };
    }

    const somaReceb = somaCurva(parsed.data.recebimento);
    if (
      !recebimentoConferido.mensal &&
      Math.abs(somaReceb - faturamentoPrevisto) >= TOLERANCIA_CURVA
    ) {
      return {
        ok: false,
        message: `As parcelas de recebimento somam ${somaReceb.toFixed(2)} e o faturamento previsto é ${faturamentoPrevisto.toFixed(2)}. Ajuste os valores antes de salvar.`,
      };
    }
  }

  // ---------- Impostos previstos: relidos do banco (decisão 100) ----------
  // Na aprovação de save, o imposto já conta o pedido que ela aprova — a
  // mesma conta "como o financeiro vê" do faturamento (decisão 099).
  const imposto = troca
    ? { impostoPrevisto: troca.depois.impostoPrevisto }
    : await impostoDoJob(
        supabase,
        session.activeTenant.id,
        jobId,
        aprovacao?.ids ?? [],
      );
  if (!imposto) {
    return {
      ok: false,
      message: "Não foi possível calcular os impostos previstos do job.",
    };
  }
  const impostoPrevisto = imposto.impostoPrevisto;
  const semImposto = impostoPrevisto <= 0;
  const impostosErro = conferirImpostos(
    parsed.data.impostos,
    impostoPrevisto,
    "salvar",
  );
  if (impostosErro) return { ok: false, message: impostosErro };

  const contasErro = conferirContasObrigatorias(parsed.data, {
    recebimento: semRecebimento,
    desembolso: semDesembolso,
    imposto: semImposto,
  });
  if (contasErro) return { ok: false, message: contasErro };

  // Projeto novo nasce aqui, junto com o registro (decisão 119) — antes da
  // aprovação, para que um nome recusado não deixe um save aprovado sem o
  // registro que o aprova. Se algo abaixo falhar, o projeto é desfeito.
  const projetoNovo = parsed.data.projeto_financeiro_novo
    ? await criarProjetoDoJob(supabase, {
        tenantId: session.activeTenant.id,
        profileId: session.profile.id,
        clienteId: job.cliente_id ?? "",
        nome: parsed.data.projeto_financeiro_novo,
      })
    : null;
  if (projetoNovo && !projetoNovo.ok) {
    return { ok: false, message: projetoNovo.message };
  }
  const projetoFinanceiroId = projetoNovo
    ? projetoNovo.id
    : (parsed.data.projeto_financeiro_id as string);

  // Tudo conferido: agora a aprovação. A RPC confere de novo que a linha
  // continua como o pedido descreve, grava os espelhos (pedido
  // `job_aberto`) e muda a situação — numa transação só. Se ela recusar,
  // nada deste registro foi gravado ainda.
  if (aprovacao) {
    // Todos os envios numa transação só: o lote inteiro (decisão 325) e, com
    // a errata, os de gerar e os de consumir (decisão 360). A revisão fica
    // como está: quem a encerra é o registro logo abaixo.
    const { error: rpcErr } = await supabase.rpc("aprovar_saves_do_job", {
      p_job_id: jobId,
      p_pedidos: aprovacao.ids,
      p_totais: aprovacao.totais,
    });
    if (rpcErr) {
      console.error("[abertura-job.aprovar-save.rpc]", rpcErr.message);
      if (projetoNovo?.ok) {
        await desfazerProjetoNovo(supabase, session.activeTenant.id, projetoNovo.id);
      }
      return { ok: false, message: rpcErr.message };
    }
    await logAuditEvent({
      acao: "save.pedido.aprovado",
      tenantId: session.activeTenant.id,
      entidadeTipo: "job",
      entidadeId: jobId,
      metadata: {
        pedido_id: aprovacao.pedidos[0].id,
        lote_id: aprovacao.lotes[0] ?? null,
        lotes: aprovacao.lotes,
        pedidos: aprovacao.ids,
        tipo: aprovacao.pedidos[0].tipo,
        momento: aprovacao.pedidos[0].momento,
        item: aprovacao.pedidos.map((p) => p.item_descricao).join(" · "),
        grupo: aprovacao.pedidos[0].grupo_nome,
        valor: Math.round(aprovacao.pedidos.reduce((t, p) => t + Number(p.valor ?? 0), 0) * 100) / 100,
        errata_id: aprovacao.pedidos[0].errata_id,
        junto_da_errata: aprovacao.comErrata,
        totais: aprovacao.totais,
      },
    });
  }
  // Decisão 240: a troca do Interno, com tudo conferido. Uma transação só:
  // o orçamento, as versões, as linhas do job e os espelhos. Se ela
  // recusar, nada deste registro foi gravado ainda.
  if (troca) {
    const { error: trocaErr } = await supabase.rpc("trocar_job_de_lado_do_interno", {
      p_job_id: jobId,
      p_servico_id: parsed.data.servico_id,
      p_totais: troca.totais,
    });
    if (trocaErr) {
      console.error("[abertura-job.troca-interno.rpc]", trocaErr.message);
      if (projetoNovo?.ok) {
        await desfazerProjetoNovo(supabase, session.activeTenant.id, projetoNovo.id);
      }
      return { ok: false, message: trocaErr.message };
    }
  }
  // A partir daqui, se algo falhar com a aprovação feita, a mensagem diz.
  // Duas frases, e não um "mas" atrás do outro: o que deu certo vem
  // junto ("o save foi aprovado E o registro foi salvo"), e o "mas" fica
  // só para o que faltou (achado da revisão de 22/09/2026).
  const oAprovado = aprovacao ? nomeDosSaves(aprovacao.pedidos) : null;
  const aprovado = oAprovado
    ? `${oAprovado.comArtigo.replace(/^o/, "O")} ${oAprovado.plural ? "foram aprovados" : "foi aprovado"}`
    : "";
  /** "O save foi aprovado e os dados do registro foram salvos, mas …" —
   *  sem a aprovação, só a segunda metade. */
  const salvoMas = (oQueFaltou: string) =>
    aprovacao
      ? `${aprovado} e os dados do registro foram salvos, mas ${oQueFaltou}`
      : `Os dados do registro foram salvos, mas ${oQueFaltou}`;
  // Trocar o projeto pode deixar o antigo sem job: o gatilho
  // `trg_jobs_projeto_financeiro_sem_job_some` apaga esse projeto no mesmo
  // update (decisão 119). A produção não muda — `projeto_id` é outra coluna.
  const { data: salvos, error: updateErro } = await supabase
    .from("jobs")
    .update({
      nome_financeiro: parsed.data.nome_financeiro,
      projeto_financeiro_id: projetoFinanceiroId,
      conta_recebimento_id: parsed.data.conta_recebimento_id,
      conta_pagamento_id: parsed.data.conta_pagamento_id,
      conta_impostos_id: parsed.data.conta_impostos_id,
      categoria_id: parsed.data.categoria_id,
      servico_id: parsed.data.servico_id,
      // Decisão 214: vale para o job inteiro, também na produção.
      produto_id: parsed.data.produto_id,
      produto: marcaEmpresaRegional.marcaNome,
      empresa_id: parsed.data.empresa_id,
      regional_id: parsed.data.regional_id,
      midia_system: parsed.data.midia_system,
      competencia_trimestre: primeiraCompetencia.trimestre,
      competencia_ano: primeiraCompetencia.ano,
      custo_previsto_total: custoPrevisto,
      // Salvar a abertura É a revisão da errata. O financeiro acabou de
      // reconferir previsão de recebimento, curva de desembolso e
      // competência sobre os números novos — que é exatamente o que a
      // errata pediu ao devolver o job para cá. Some a marca, e o envio
      // para faturamento volta (27/08/2026).
      abertura_em_revisao: false,
      abertura_revisao_desde: null,
      abertura_revisao_errata_id: null,
    })
    .eq("id", jobId)
    .eq("tenant_id", session.activeTenant.id)
    // Trava de corrida: job encerrado em outra aba enquanto esta editava.
    .in("status", JOB_STATUS_ABERTO)
    .select("id");

  if (updateErro || !salvos || salvos.length === 0) {
    if (projetoNovo?.ok) {
      await desfazerProjetoNovo(supabase, session.activeTenant.id, projetoNovo.id);
    }
    if (updateErro) {
      console.error("[abertura-job.editar-update]", updateErro.message);
    }
    return {
      ok: false,
      message: aprovacao
        ? `${aprovado}, mas a revisão da abertura não foi registrada. Registre a revisão de novo na aba Abertura do Job.`
        : troca
          ? "O serviço do job foi trocado, mas o registro não foi salvo. Confira as previsões e salve de novo."
          : updateErro
          ? "Não foi possível salvar as alterações."
          : "O job não está mais aberto — alguém pode tê-lo encerrado enquanto você editava.",
    };
  }

  if (projetoNovo?.ok) {
    await logAuditEvent({
      acao: "projeto_financeiro.criado",
      tenantId: session.activeTenant.id,
      entidadeTipo: "projeto_financeiro",
      entidadeId: projetoNovo.id,
      metadata: {
        codigo: projetoNovo.codigo,
        nome: parsed.data.projeto_financeiro_novo,
        job_id: jobId,
        na: eraRevisao ? "revisao" : "edicao",
      },
    });
  }

  const rateioErro = await gravarRateio(
    supabase,
    session.activeTenant.id,
    jobId,
    rateio,
    session.profile.id,
  );
  if (rateioErro) {
    await logAuditEvent({
      acao: "job.registro_abertura_editado",
      tenantId: session.activeTenant.id,
      entidadeTipo: "job",
      entidadeId: jobId,
      metadata: { rateio_falhou: true, erro: rateioErro },
    });
    return {
      ok: false,
      message: salvoMas(
        "o rateio de competência não foi regravado. Confira a competência na aba Abertura do Job.",
      ),
    };
  }

  // As previsões são regravadas inteiras — mesmo caminho da abertura.
  const [deleteCurva, deleteReceb, deleteImp] = await Promise.all([
    supabase
      .from("jobs_previsao_custo")
      .delete()
      .eq("job_id", jobId)
      .eq("tenant_id", session.activeTenant.id),
    supabase
      .from("jobs_previsao_recebimento")
      .delete()
      .eq("job_id", jobId)
      .eq("tenant_id", session.activeTenant.id),
    supabase
      .from("jobs_previsao_impostos")
      .delete()
      .eq("job_id", jobId)
      .eq("tenant_id", session.activeTenant.id),
  ]);
  if (deleteImp.error) {
    console.error("[abertura-job.impostos-delete]", deleteImp.error.message);
  }

  if (deleteCurva.error) {
    console.error("[abertura-job.editar-curva-delete]", deleteCurva.error.message);
  }
  if (deleteReceb.error) {
    console.error(
      "[abertura-job.editar-receb-delete]",
      deleteReceb.error.message,
    );
  }

  const linhaPrevisao = (
    linha: { data_prevista: string; valor: number },
    i: number,
  ) => ({
    tenant_id: session.activeTenant.id,
    job_id: jobId,
    ordem: i + 1,
    data_prevista: linha.data_prevista,
    valor: linha.valor,
    created_by: session.profile.id,
  });

  const [curvaRes, recebRes, impRes] = await Promise.all([
    semDesembolso
      ? Promise.resolve({ error: null })
      : supabase
          .from("jobs_previsao_custo")
          .insert(parsed.data.curva.map(linhaPrevisao)),
    semRecebimento
      ? Promise.resolve({ error: null })
      : supabase
          .from("jobs_previsao_recebimento")
          .insert(
            recebimentoConferido.linhas.map((l, i) => ({
              ...linhaPrevisao(l, i),
              mes: l.mes,
              valor_save: l.valor_save,
            })),
          ),
    semImposto
      ? Promise.resolve({ error: null })
      : supabase
          .from("jobs_previsao_impostos")
          .insert(
            parsed.data.impostos.map((l, i) => ({
              ...linhaPrevisao(l, i),
              // Decisão 318: o tributo, a cota, a nota e o mês.
              tributo: l.tributo ?? null,
              cota: l.cota ?? null,
              nota: l.nota ?? null,
              mes_faturamento: l.mes_faturamento ?? null,
            })),
          ),
  ]);

  if (curvaRes.error || recebRes.error || impRes.error) {
    if (impRes.error) {
      console.error("[abertura-job.editar-impostos-insert]", impRes.error.message);
    }
    if (curvaRes.error) {
      console.error("[abertura-job.editar-curva-insert]", curvaRes.error.message);
    }
    if (recebRes.error) {
      console.error("[abertura-job.editar-receb-insert]", recebRes.error.message);
    }
    await logAuditEvent({
      acao: "job.registro_abertura_editado",
      tenantId: session.activeTenant.id,
      entidadeTipo: "job",
      entidadeId: jobId,
      metadata: {
        curva_falhou: Boolean(curvaRes.error),
        recebimento_falhou: Boolean(recebRes.error),
        impostos_falhou: Boolean(impRes.error),
        erro: (curvaRes.error ?? recebRes.error ?? impRes.error)?.message,
      },
    });
    return {
      ok: false,
      message: salvoMas(
        "a previsão não foi regravada. Confira as datas na aba Abertura do Job.",
      ),
    };
  }

  // De/para de tudo que mudou: é o registro de quem alterou o quê,
  // decidido em 20/08/2026 para viver só na auditoria (sem bloco de
  // histórico na tela).
  await logAuditEvent({
    acao: eraRevisao ? "job.abertura_revisada" : "job.registro_abertura_editado",
    tenantId: session.activeTenant.id,
    entidadeTipo: "job",
    entidadeId: jobId,
    metadata: {
      errata_id: errataDaRevisao,
      erratas_ids: erratasDaRevisao,
      aprovou_save: aprovacao?.ids[0] ?? null,
      aprovou_saves: aprovacao?.ids ?? [],
      alteracao_do_financeiro_id: alteracaoDoFinanceiroId,
      troca_do_interno: troca?.sentido ?? null,
      de: {
        nome_financeiro: job.nome_financeiro,
        projeto_financeiro_id: job.projeto_financeiro_id,
        conta_recebimento_id: job.conta_recebimento_id,
        conta_pagamento_id: job.conta_pagamento_id,
        categoria_id: job.categoria_id,
        servico_id: job.servico_id,
        produto_id: job.produto_id ?? null,
        empresa_id: job.empresa_id ?? null,
        regional_id: job.regional_id ?? null,
        midia_system: job.midia_system === true,
        competencia: rateioLabel(rateioGuardado),
        competencias: ordenarCompetencias(rateioGuardado),
        curva: curvaGuardada,
        recebimento: recebGuardado,
        conta_impostos_id: job.conta_impostos_id ?? null,
        impostos: impostosGuardados,
      },
      para: {
        nome_financeiro: parsed.data.nome_financeiro,
        projeto_financeiro_id: projetoFinanceiroId,
        conta_recebimento_id: parsed.data.conta_recebimento_id,
        conta_pagamento_id: parsed.data.conta_pagamento_id,
        categoria_id: parsed.data.categoria_id,
        servico_id: parsed.data.servico_id,
        produto_id: parsed.data.produto_id,
        empresa_id: parsed.data.empresa_id,
        regional_id: parsed.data.regional_id,
        midia_system: parsed.data.midia_system,
        competencia: rateioLabel(rateio),
        competencias: rateio,
        curva: parsed.data.curva,
        recebimento: parsed.data.recebimento,
        conta_impostos_id: parsed.data.conta_impostos_id,
        impostos: parsed.data.impostos,
      },
      imposto_previsto: impostoPrevisto,
      consumido_na_edicao: consumo,
    },
  });

  // A foto desta confirmação (decisão 059): revisão de errata, revisão pela
  // alteração do financeiro ou edição livre, com a errata pendurada quando
  // é o caso.
  await registrarFotoDaAbertura(supabase, {
    tenantId: session.activeTenant.id,
    jobId,
    tipo: eraRevisao
      ? "revisao_errata"
      : alteracaoDoFinanceiroId
        ? "revisao_financeiro"
        : "edicao",
    errataId: errataDaRevisao,
    profileId: session.profile.id,
    registro: {
      nome_financeiro: parsed.data.nome_financeiro,
      projeto_financeiro_id: projetoFinanceiroId,
      conta_recebimento_id: parsed.data.conta_recebimento_id,
      conta_pagamento_id: parsed.data.conta_pagamento_id,
      conta_impostos_id: parsed.data.conta_impostos_id,
      categoria_id: parsed.data.categoria_id,
      servico_id: parsed.data.servico_id,
      produto_id: parsed.data.produto_id,
      empresa_id: parsed.data.empresa_id,
      regional_id: parsed.data.regional_id,
      competencias: rateio,
      curva: parsed.data.curva,
      recebimento: parsed.data.recebimento,
      impostos: parsed.data.impostos,
      valorJob: valorJobDaFoto,
      faturamentoPrevisto,
      custoPrevisto,
      impostoPrevisto,
    },
  });

  revalidatePath("/financeiro");
  revalidatePath("/financeiro/abertura-de-job");
  revalidatePath(`/financeiro/jobs/${jobId}`);
  revalidatePath(`/jobs/${jobId}`);
  if (aprovacao) revalidatePath("/jobs");

  return { ok: true, id: jobId, revisao: eraRevisao };
}

/**
 * A prévia da troca do Interno para o pop-up do "Editar registro"
 * (decisão 240): o que impede a troca e os números do job depois dela.
 * `previa: null` quando o serviço escolhido fica do mesmo lado do Interno
 * que o orçamento — aí não há pop-up. Nada é gravado.
 */
export async function carregarTrocaDoInterno(
  jobId: string,
  servicoId: string,
): Promise<
  { ok: true; previa: PreviaDaTrocaDoInterno | null } | { ok: false; message: string }
> {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    return { ok: false, message: "Só administrador ou financeiro pode editar o registro." };
  }
  const supabase = createClient();
  const { data: job } = await supabase
    .from("jobs")
    .select("id, status, orcamento_id")
    .eq("id", jobId)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle<{ id: string; status: JobStatus; orcamento_id: string }>();
  if (!job) return { ok: false, message: "Job não encontrado." };
  if (!jobEstaAberto(job.status)) {
    return { ok: false, message: "Só job aberto tem o serviço trocado pelo registro." };
  }
  const conferido = await conferirServico(
    supabase,
    session.activeTenant.id,
    servicoId,
    job.orcamento_id,
    true,
  );
  if ("erro" in conferido) return { ok: false, message: conferido.erro };
  if (!conferido.sentido) return { ok: true, previa: null };
  const lida = await previaDaTrocaDoInterno(
    supabase,
    session.activeTenant.id,
    jobId,
    conferido.sentido,
  );
  if (!lida.ok) return { ok: false, message: lida.message };
  return { ok: true, previa: lida.previa };
}
