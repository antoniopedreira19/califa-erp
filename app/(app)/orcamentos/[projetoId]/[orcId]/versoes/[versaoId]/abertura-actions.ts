"use server";

import { revalidatePath } from "next/cache";
import type { ItemDaMidia } from "@/lib/calculos/midia-off";
import { modeloEfetivoDaPlanilha } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import { incluirGpNoProjeto } from "@/lib/data/incluir-gp-no-projeto";
import { checarPermissao } from "@/lib/permissoes-server";
import { aberturaJobSchema } from "@/lib/validations/abertura-job";
import { calcularTotaisVersao } from "@/lib/calculos/versao-totais";
import { configDaPlanilha } from "@/app/(app)/_planilha/modelo-planilha";
import type { CategoriaModeloPlanilha } from "@/lib/types";
import { gerarCodigoJob } from "@/lib/codigos/jobs";
import type { VersaoOrcamentoItem } from "@/lib/types";
import {
  espelhosDe,
  faturamentoPorMesDoFinanceiro,
  lerBaseDosEspelhos,
  totaisDoFinanceiro,
  type EspelhosDoJob,
} from "@/lib/data/espelhos-do-job";
import { mesesDaVersaoQuery } from "@/lib/data/meses-versao";
import {
  faturamentoPorMes,
  type FaturamentoDoMes,
  type GrupoComMes,
  type ItemComGrupo,
  type MesDoJob,
} from "@/lib/calculos/faturamento-por-mes";
import {
  comAContaDaMidia,
  fechamentoDosItens,
  parametrosDaVersao,
  planejadoDaLinhaMidia,
} from "@/lib/calculos/midia-off";
import { formatCurrency } from "@/lib/utils";
import { cancelarAprovacaoVersao } from "../actions";
import { recusaDoConsumoDeSaveAvulso } from "@/lib/data/saves";
import { cancelarPedidoCompra } from "@/app/(app)/jobs/[jobId]/realizado/actions-pp";

export type AberturaResult =
  | { ok: true; jobId: string; codigo: string }
  | { ok: false; message: string; fieldErrors?: Record<string, string[]> };

/**
 * Os contatos de cobrança chegam como JSON num campo único do FormData —
 * é o único campo composto do formulário. Payload ilegível vira array
 * vazio de propósito: o schema devolve "Informe ao menos um contato de
 * cobrança.", que é a mensagem certa para quem está na tela.
 */
function parseContatos(raw: string): unknown {
  if (!raw) return [];
  try {
    const valor = JSON.parse(raw);
    return Array.isArray(valor) ? valor : [];
  } catch {
    return [];
  }
}

/** Modelo mensal (decisão 149): a data de cada mês chega como JSON, como os
 *  contatos. Ilegível vira lista vazia, e a conferência dos meses devolve a
 *  mensagem certa. */
function parseRecebimentos(raw: string): unknown {
  if (!raw) return [];
  try {
    const valor = JSON.parse(raw);
    return Array.isArray(valor) ? valor : [];
  } catch {
    return [];
  }
}

function extractInput(formData: FormData) {
  return {
    nome: formData.get("nome")?.toString() ?? "",
    cliente_id: formData.get("cliente_id")?.toString() ?? "",
    produto_id: formData.get("produto_id")?.toString() ?? "",
    cidade_id: formData.get("cidade_id")?.toString() ?? "",
    regional_id: formData.get("regional_id")?.toString() ?? "",
    gp_responsavel_id: formData.get("gp_responsavel_id")?.toString() ?? "",
    produtor_id: formData.get("produtor_id")?.toString() ?? "",
    data_inicio_prevista: formData.get("data_inicio_prevista")?.toString() ?? "",
    data_fim_prevista: formData.get("data_fim_prevista")?.toString() ?? "",
    data_evento: formData.get("data_evento")?.toString() ?? "",
    data_prevista_faturamento:
      formData.get("data_prevista_faturamento")?.toString() ?? "",
    recebimentos_por_mes: parseRecebimentos(
      formData.get("recebimentos_por_mes")?.toString() ?? "",
    ),
    observacoes: formData.get("observacoes")?.toString() ?? "",
    contatos_cobranca: parseContatos(
      formData.get("contatos_cobranca")?.toString() ?? "",
    ),
  };
}

function mapDbError(msg: string): string {
  if (msg.includes("uniq_jobs_codigo_por_tenant")) {
    return "Já existe um job com este código — tente novamente.";
  }
  if (msg.includes("uniq_jobs_por_orcamento_ativo")) {
    return "Este orçamento já tem um job ativo.";
  }
  if (msg.includes("uniq_jobs_principal_por_projeto")) {
    return "Já existe um job principal neste projeto.";
  }
  if (msg.includes("jobs_datas_ordem")) {
    return "A data de fim não pode ser anterior à data de início.";
  }
  if (msg.includes("orcamentos_datas_ordem")) {
    return "As datas não podem ser gravadas no orçamento: fim anterior ao início.";
  }
  return "Não foi possível enviar o job para abertura.";
}

/**
 * O consumo de save deste job cabe no saldo APROVADO de cada origem?
 * (decisão 099, 22/09/2026)
 *
 * Desde a aprovação de save o saldo que um job oferece aos outros é só o
 * save que o financeiro aprovou. A versão revalidou o consumo quando foi
 * aprovada, mas o saldo pode ter mudado depois — outro job consumiu, um
 * save foi recusado ou retirado. Na criação do job o banco recusaria no
 * passo 6b-bis, quando o consumo muda de ponta para a cópia, e o job já
 * estaria criado sem ele. A conferência vem antes de gravar qualquer
 * coisa, com o job de origem e o disponível na mensagem.
 *
 * O consumo da versão aprovada e o da cópia do job devolvido já seguram
 * saldo: estão dentro do `usado` de `vw_saves_por_job`. Por isso o que
 * cabe para ESTE job é `disponivel + o que ele consome`, e a conta fecha
 * quando `disponivel` não fica negativo. Origem fora da view não tem save
 * aprovado nenhum.
 *
 * Não exportada: todo export async de arquivo "use server" vira Server
 * Action.
 */
async function barrarConsumoSemSaldoAprovado(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
  consumos: { job_origem_id: string | null; save_avulso_id: string | null; valor: number | string }[],
  quem: "Esta versão" | "Este job",
): Promise<string | null> {
  // O consumo de save avulso (decisão 247): o da versão aprovada e o da
  // cópia do job devolvido já estão no `usado` do crédito.
  const recusaAvulso = await recusaDoConsumoDeSaveAvulso(supabase, tenantId, consumos, true, quem);
  if (recusaAvulso) return recusaAvulso;
  const porOrigem = new Map<string, number>();
  for (const c of consumos) {
    if (!c.job_origem_id) continue;
    porOrigem.set(c.job_origem_id, (porOrigem.get(c.job_origem_id) ?? 0) + Number(c.valor ?? 0));
  }
  const origens = [...porOrigem.keys()];
  if (origens.length === 0) return null;

  const [saldosRes, jobsRes] = await Promise.all([
    supabase
      .from("vw_saves_por_job")
      .select("job_id, disponivel")
      .eq("tenant_id", tenantId)
      .in("job_id", origens),
    supabase.from("jobs").select("id, codigo").eq("tenant_id", tenantId).in("id", origens),
  ]);
  if (saldosRes.error) {
    console.error("[abertura.saldo_save]", saldosRes.error.message);
    return "Não foi possível conferir o saldo de save aprovado. Tente de novo.";
  }
  const disponivel = new Map<string, number>(
    ((saldosRes.data ?? []) as { job_id: string; disponivel: number | string | null }[]).map(
      (r) => [r.job_id, Number(r.disponivel ?? 0)],
    ),
  );
  const codigo = new Map<string, string>(
    ((jobsRes.data ?? []) as { id: string; codigo: string }[]).map((j) => [j.id, j.codigo]),
  );

  for (const [origem, consome] of porOrigem) {
    if (consome <= 0.004) continue;
    const disp = disponivel.get(origem) ?? -consome;
    if (disp >= -0.005) continue;
    const cabe = Math.max(0, disp + consome);
    const cod = codigo.get(origem) ?? "job de origem";
    return (
      `${quem} consome ${formatCurrency(consome)} do saldo de save do ${cod}, ` +
      `mas só ${formatCurrency(cabe)} dele estão aprovados e disponíveis para este job. ` +
      `Ajuste o consumo, ou espere o financeiro aprovar o save do ${cod}.`
    );
  }
  return null;
}

/**
 * Envia o job para abertura a partir da versão aprovada.
 *
 * Diferenças em relação ao antigo `criarJob`:
 * - não há mais conceito de principal/sub-job: cada orçamento aprovado
 *   vira um job independente dentro do projeto — nenhuma hierarquia é
 *   decidida aqui nem em outro lugar;
 * - `valor_total` é recalculado a partir dos itens da versão, nunca vem
 *   do formulário;
 * - nome, datas, cidade e regional informados no modal são gravados
 *   TAMBÉM no orçamento.
 *
 * A recusa fica na auditoria: sem ela, não há como saber depois o que o
 * servidor respondeu a quem relata que o envio "fica voltando" (30/10/2026).
 */
export async function enviarJobParaAbertura(
  versaoId: string,
  formData: FormData,
): Promise<AberturaResult> {
  const res = await tentarEnviarJobParaAbertura(versaoId, formData);
  if (!res.ok) {
    const session = await requireSession();
    await logAuditEvent({
      acao: "job.envio_para_abertura_recusado",
      tenantId: session.activeTenant.id,
      entidadeTipo: "versao_orcamento",
      entidadeId: versaoId,
      metadata: { mensagem: res.message, campos: res.fieldErrors ?? {} },
    });
  }
  return res;
}

async function tentarEnviarJobParaAbertura(
  versaoId: string,
  formData: FormData,
): Promise<AberturaResult> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "jobs.enviar_abertura", { versaoId });
  if (!gate.ok) return { ok: false, message: gate.message };
  const parsed = aberturaJobSchema.safeParse(extractInput(formData));

  if (!parsed.success) {
    return {
      ok: false,
      message: "Verifique os campos destacados.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const supabase = createClient();

  // 1. Versão precisa estar aprovada e ser a versão aprovada do orçamento.
  const { data: versao } = await supabase
    .from("versoes_orcamento")
    .select(
      // Os quatro últimos são da cadeia internacional (decisão 072). Sem
      // eles o job nasceria com o fechamento NACIONAL — e `valor_total`,
      // `faturamento_previsto` e os dois `_abertura` são GRAVADOS aqui,
      // com os `_abertura` congelados para sempre. Erro de leitura vira
      // erro permanente no banco.
      // Os dois últimos são as condições da Mídia Off (decisão 167): a
      // parte do veículo e a base dos honorários.
      "id, status, orcamento_id, percentual_honorarios, percentual_imposto, percentual_int_taxes, int_transaction_costs, moeda_estrangeira, cambio_compra, percentual_veiculo, base_honorarios, comissao_digital_base",
    )
    .eq("id", versaoId)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle<{
      id: string;
      status: string;
      orcamento_id: string;
      percentual_honorarios: number;
      // Obrigatórios, nunca opcionais: linha estreita montada à mão com
      // campo opcional é como campo novo some em silêncio (CLAUDE.md).
      percentual_int_taxes: number;
      int_transaction_costs: number;
      moeda_estrangeira: string | null;
      cambio_compra: number | null;
      percentual_imposto: number;
      percentual_veiculo: number | string | null;
      base_honorarios: string | null;
      comissao_digital_base?: string | null;
    }>();

  if (!versao) return { ok: false, message: "Versão não encontrada." };
  if (versao.status !== "aprovada") {
    return { ok: false, message: "Só a versão aprovada abre job." };
  }

  const { data: orc } = await supabase
    .from("orcamentos")
    .select(
      // `!categoria_id` é obrigatório: `orcamentos` tem duas FKs para
      // `categorias_dominio` (categoria e serviço), e o embed ambíguo
      // derruba a query inteira em silêncio.
      // `!servico_id` pelo mesmo motivo: o Interno não tem recebimento
      // (decisão 149), e é o serviço que diz se o orçamento é Interno.
      "id, status, versao_aprovada_id, projeto_id, gp_responsavel_id, produtor_id, data_inicio_prevista, data_fim_prevista, cliente_id, produto_id, planilha_midia, categoria:categorias_dominio!categoria_id(modelo_planilha), servico:categorias_dominio!servico_id(investimento_interno)",
    )
    .eq("id", versao.orcamento_id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle<{
      id: string;
      status: string;
      cliente_id: string;
      produto_id: string | null;
      versao_aprovada_id: string | null;
      projeto_id: string;
      gp_responsavel_id: string | null;
      produtor_id: string | null;
      data_inicio_prevista: string | null;
      data_fim_prevista: string | null;
      planilha_midia: string | null;
      categoria: { modelo_planilha: CategoriaModeloPlanilha } | null;
      servico: { investimento_interno: boolean } | null;
    }>();

  if (!orc) return { ok: false, message: "Orçamento não encontrado." };
  // Mídia Off (decisão 167): o job tem a conta da mídia (veículo +
  // honorários) e fatura por mês, como o Fee e o Always On. Gravar aqui o
  // fechamento nacional deixaria `valor_total` e os `_abertura` errados para
  // sempre — por isso a conta troca logo abaixo, no passo 4.
  const midiaOff = modeloEfetivoDaPlanilha(orc.planilha_midia, orc.categoria?.modelo_planilha) === "midia_off";
  const paramsMidia = midiaOff
    ? parametrosDaVersao({
        percentual_honorarios: versao.percentual_honorarios ?? 0,
        percentual_imposto: versao.percentual_imposto ?? 0,
        base_honorarios: versao.base_honorarios,
        percentual_veiculo: versao.percentual_veiculo,
        comissao_digital_base: versao.comissao_digital_base ?? null,
      })
    : null;
  // "Fatura por mês": uma data de recebimento por mês, sem data de evento e
  // com as datas do job travadas no período do orçamento.
  const mensal = modeloEfetivoDaPlanilha(orc.planilha_midia, orc.categoria?.modelo_planilha) === "mensal" || midiaOff;
  const servicoInterno = orc.servico?.investimento_interno === true;
  // Fee, Always On e Mídia Off não têm data de evento (decisões 149 e
  // 167): o que vier do formulário é descartado. Nos outros modelos ela
  // segue obrigatória.
  if (mensal) {
    parsed.data.data_evento = null;
  } else if (!parsed.data.data_evento) {
    return {
      ok: false,
      message: "Verifique os campos destacados.",
      fieldErrors: { data_evento: ["Data do evento é obrigatória."] },
    };
  }
  // Modelo mensal (decisão 078): as datas do job são o período do
  // orçamento, que acompanha os meses — o modal as mostra travadas (Tiago,
  // 14/09/2026). Aceitar outra data aqui desalinharia job, orçamento e
  // meses, porque o passo 5 grava as datas de volta no orçamento. Na Mídia
  // Off o período é o da campanha (decisão 167).
  if (
    mensal &&
    (parsed.data.data_inicio_prevista !== orc.data_inicio_prevista ||
      parsed.data.data_fim_prevista !== orc.data_fim_prevista)
  ) {
    return {
      ok: false,
      message: midiaOff
        ? "Na Mídia Off, as datas de início e fim vêm do período da campanha e não mudam no envio para abertura."
        : "No Fee e no Always On, as datas de início e fim vêm do período do orçamento e não mudam no envio para abertura.",
      fieldErrors: {
        data_inicio_prevista: ["Definida pelo período do orçamento."],
        data_fim_prevista: ["Definida pelo período do orçamento."],
      },
    };
  }
  if (orc.versao_aprovada_id !== versaoId) {
    return {
      ok: false,
      message: "O orçamento não está aprovado nesta versão.",
    };
  }

  // 2. Um job vivo por orçamento (o unique index também barra; aqui é
  //    só pra devolver mensagem boa antes de gastar o resto).
  //
  //    Exceção, desde 08/09/2026 (decisão 057): o job que o financeiro
  //    DEVOLVEU. Reenviar é refazer o formulário sobre o MESMO job — ele
  //    guarda a cópia da planilha, o consumo de save, os BVs e as PPs já
  //    geradas na pré-abertura, e o código não muda para o cliente. Nesse caso o orçamento está em `job_criado`, não
  //    em `aprovado`; fora dele continua valendo `aprovado`.
  const { data: jobVivo } = await supabase
    .from("jobs")
    .select("id, codigo, status")
    .eq("orcamento_id", orc.id)
    .eq("tenant_id", session.activeTenant.id)
    .neq("status", "cancelado")
    .maybeSingle<{ id: string; codigo: string; status: string }>();

  const jobDevolvido =
    jobVivo && jobVivo.status === "rejeitado_financeiro" ? jobVivo : null;

  if (jobVivo && !jobDevolvido) {
    return { ok: false, message: "Este orçamento já tem um job ativo." };
  }
  if (jobDevolvido) {
    if (orc.status !== "job_criado") {
      return {
        ok: false,
        message: "O orçamento e o job devolvido estão em estados diferentes. Avise o suporte.",
      };
    }
  } else if (orc.status !== "aprovado") {
    return {
      ok: false,
      message: "O orçamento não está aprovado nesta versão.",
    };
  }

  // 3. Cliente e marca vêm do formulário (decisão 215): nascem com os do
  //    orçamento e podem ser trocados — e voltam para ele no passo 5,
  //    junto de nome, cidade, regional, GP e produtor. O cliente é do
  //    tenant e está ativo (ou é o que o orçamento já tem); a marca é do
  //    cliente escolhido e está ativa (ou é a que o orçamento já tem).
  const { data: clienteDoEnvio } = await supabase
    .from("clientes")
    .select("id, status")
    .eq("id", parsed.data.cliente_id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle<{ id: string; status: string }>();
  if (
    !clienteDoEnvio ||
    (clienteDoEnvio.status !== "ativo" && clienteDoEnvio.id !== orc.cliente_id)
  ) {
    return {
      ok: false,
      message: "Cliente inválido.",
      fieldErrors: { cliente_id: ["Selecione um cliente ativo do cadastro."] },
    };
  }

  // A regional escolhida precisa estar entre as do projeto — a mesma
  // regra do formulário do orçamento. A lista do modal já filtra, mas
  // quem manda o payload não é obrigado a respeitá-la.
  //
  // GP e produtor (decisão 135) seguem as listas do formulário do
  // orçamento: o GP sai de quem pode ser GP — os do projeto e os outros,
  // que entram no projeto ao enviar (decisão 176, que revisa a 170) —, o
  // produtor de quem tem o papel Produtor (decisão 168). O que já está no
  // orçamento passa sem a conferência da lista de produtor. O PAPEL do GP,
  // não: o GP que não pode ser GP (nem GP nem Administrador) trava o envio,
  // mexido ou não (decisão 170).
  const gpMudou = parsed.data.gp_responsavel_id !== orc.gp_responsavel_id;
  const produtorMudou = parsed.data.produtor_id !== orc.produtor_id;
  const [produtoRes, cidadeRes, regionalDoProjetoRes, gpDoProjetoRes, membrosRes] = await Promise.all([
    supabase
      .from("cliente_produtos")
      .select("id, nome, ativo")
      .eq("id", parsed.data.produto_id)
      .eq("cliente_id", parsed.data.cliente_id)
      .eq("tenant_id", session.activeTenant.id)
      .maybeSingle<{ id: string; nome: string; ativo: boolean }>(),
    supabase
      .from("cidades")
      .select("id, nome")
      .eq("id", parsed.data.cidade_id)
      .eq("tenant_id", session.activeTenant.id)
      .maybeSingle<{ id: string; nome: string }>(),
    supabase
      .from("projeto_regionais")
      .select("regional_id")
      .eq("projeto_id", orc.projeto_id)
      .eq("regional_id", parsed.data.regional_id)
      .eq("tenant_id", session.activeTenant.id)
      .maybeSingle<{ regional_id: string }>(),
    supabase.rpc("gps_ativos_do_tenant", { p_tenant_id: session.activeTenant.id }),
    // A mesma fonte da lista do modal (`listarProdutoresAtivos`, só o
    // papel Produtor desde 13/10/2026): ler `tenant_members` direto
    // mostraria só a própria linha para quem não é administrador.
    produtorMudou
      ? supabase.rpc("produtores_ativos_do_tenant", { p_tenant_id: session.activeTenant.id })
      : Promise.resolve({ data: [{ id: parsed.data.produtor_id }], error: null }),
  ]);

  if (
    !produtoRes.data ||
    (!produtoRes.data.ativo && produtoRes.data.id !== orc.produto_id)
  ) {
    return {
      ok: false,
      message: "Marca inválida para este cliente.",
      fieldErrors: { produto_id: ["Selecione uma marca ativa do cliente."] },
    };
  }
  if (!cidadeRes.data) {
    return {
      ok: false,
      message: "A cidade escolhida não existe mais no cadastro. Selecione outra.",
      fieldErrors: { cidade_id: ["Cidade não encontrada no cadastro."] },
    };
  }
  if (!regionalDoProjetoRes.data) {
    return {
      ok: false,
      message: "A regional escolhida não está cadastrada neste projeto. Selecione outra.",
      fieldErrors: { regional_id: ["Regional não cadastrada no projeto."] },
    };
  }
  if (gpDoProjetoRes.error) {
    console.error("[abertura.gp]", gpDoProjetoRes.error.message);
    return { ok: false, message: "Não foi possível conferir o GP responsável." };
  }
  if (
    !((gpDoProjetoRes.data ?? []) as { id: string }[]).some(
      (g) => g.id === parsed.data.gp_responsavel_id,
    )
  ) {
    if (gpMudou) {
      return {
        ok: false,
        message:
          "O GP escolhido não pode ser GP: no cadastro de usuários, não está ativo com o papel GP. Selecione outro.",
        fieldErrors: { gp_responsavel_id: ["Escolha um GP da lista."] },
      };
    }
    // O GP que veio gravado no orçamento não pode ser GP: a trava que
    // explica, com o nome (decisão 170). O nome só é lido aqui, na recusa.
    const { data: gp } = await supabase
      .from("profiles")
      .select("nome")
      .eq("id", parsed.data.gp_responsavel_id)
      .maybeSingle<{ nome: string }>();
    const quem = gp?.nome ?? "O GP deste orçamento";
    return {
      ok: false,
      message: `${quem} não pode ser o GP do job: no cadastro de usuários, não está ativo com o papel GP. Escolha outro GP para enviar.`,
      fieldErrors: {
        gp_responsavel_id: [`${quem} não está ativo com o papel GP. Escolha outro.`],
      },
    };
  }
  if (membrosRes.error) {
    console.error("[abertura.membros]", membrosRes.error.message);
    return { ok: false, message: "Não foi possível conferir o produtor responsável." };
  }
  if (
    !((membrosRes.data ?? []) as { id: string }[]).some(
      (m) => m.id === parsed.data.produtor_id,
    )
  ) {
    return {
      ok: false,
      message: "O produtor escolhido não tem o papel Produtor. Selecione outro.",
      fieldErrors: { produtor_id: ["Escolha um usuário com o papel Produtor."] },
    };
  }

  // 4. Valor total = VALOR DO JOB, recalculado dos itens. É o compromisso
  //    total do cliente — inclui o que ele paga direto ao fornecedor. O
  //    faturamento previsto (só o que a California emite nota) aparece na
  //    tela, mas não é o que dimensiona o job no financeiro.
  //    No mensal vêm junto os meses e o mês de cada grupo: a data de
  //    recebimento é por mês, e só o mês com faturamento a exige
  //    (decisão 149). As leituras são independentes (docs/PERFORMANCE.md).
  const [itensRes, mesesRes, gruposRes] = await Promise.all([
    supabase
      .from("versoes_orcamento_itens")
      // Decisão 287: e a conta e o % retido das linhas digitais.
      .select("id, grupo_id, tipo_custo, total_orcado, em_save, save_consumido, conta_midia, percentual_retido")
      .eq("versao_orcamento_id", versaoId)
      .eq("tenant_id", session.activeTenant.id),
    mensal
      ? mesesDaVersaoQuery(supabase, session.activeTenant.id, versaoId)
      : Promise.resolve({ data: [] as MesDoJob[], error: null }),
    mensal
      ? supabase
          .from("versoes_orcamento_grupos")
          .select("id, mes_id")
          .eq("versao_orcamento_id", versaoId)
          .eq("tenant_id", session.activeTenant.id)
          .returns<GrupoComMes[]>()
      : Promise.resolve({ data: [] as GrupoComMes[], error: null }),
  ]);
  const { data: itensBrutos, error: itensErr } = itensRes;
  if (mesesRes.error || gruposRes.error) {
    console.error("[abertura.meses]", (mesesRes.error ?? gruposRes.error)?.message);
    return { ok: false, message: "Não foi possível ler os meses do orçamento." };
  }

  if (itensErr) {
    console.error("[abertura.itens]", itensErr.message);
    return { ok: false, message: "Não foi possível calcular o valor do job." };
  }

  // Quem decide a cadeia é a categoria do ORÇAMENTO, não a do job
  // (decisão 072, definida em 11/09/2026). O financeiro escolhe uma
  // categoria para o job na abertura, e ela classifica — não recalcula.
  // Fosse a do job, trocá-la moveria o fechamento vivo por baixo de um
  // `valor_job_abertura` que está congelado, e a tela do financeiro
  // mostraria uma errata que ninguém fez.
  const totaisNacionais = calcularTotaisVersao(
    (itensBrutos ?? []) as unknown as VersaoOrcamentoItem[],
    Number(versao.percentual_honorarios ?? 0),
    Number(versao.percentual_imposto ?? 0),
    configDaPlanilha(modeloEfetivoDaPlanilha(orc.planilha_midia, orc.categoria?.modelo_planilha), versao).internacional,
  );
  // Mídia Off (decisão 167): valor do job = Σ (veículo + honorários) e
  // faturamento = honorários + veículos em A · Repasse. A mídia não tem
  // save: a parte de save fica no zero que a conta nacional já dá.
  const totais = paramsMidia
    ? comAContaDaMidia(
        totaisNacionais,
        fechamentoDosItens(
          (itensBrutos ?? []) as ItemDaMidia[],
          paramsMidia,
        ),
      )
    : totaisNacionais;

  // 4b. Reenvio do job devolvido (decisão 099, §11): os números saem da
  //     CÓPIA do job, e não da versão. Com o job devolvido a produção
  //     edita o save direto na cópia (sem pedido), então a versão aprovada
  //     deixou de ser a foto dos números — e o financeiro vai conferir a
  //     abertura de novo sobre eles. Lido antes de gravar qualquer coisa.
  let espelhosDoReenvio: EspelhosDoJob | null = null;
  let linhasDoJobDevolvido: string[] = [];
  let porMesDoReenvio: FaturamentoDoMes[] | null = null;
  if (jobDevolvido) {
    const lida = await lerBaseDosEspelhos(supabase, session.activeTenant.id, jobDevolvido.id, {
      // Os meses só interessam ao mensal: o reenvio confere a data de
      // recebimento de cada mês pelo faturamento da cópia (decisão 149).
      comMeses: mensal,
    });
    if (!lida.ok) return { ok: false, message: lida.message };
    espelhosDoReenvio = espelhosDe(totaisDoFinanceiro(lida.base.itens, lida.base));
    linhasDoJobDevolvido = lida.base.itens.map((i) => i.id);
    porMesDoReenvio = faturamentoPorMesDoFinanceiro(lida.base.itens, lida.base);
  }

  // 4b'. Recebimento só existe com faturamento (decisão 105). O job sem
  //      faturamento previsto — todo em F · Interno, pago só por save, ou
  //      só com custos que o cliente paga direto sem honorário — não tem o
  //      que receber: a data vai vazia, mande o formulário o que mandar. Com
  //      faturamento, ela continua obrigatória.
  const previstoDoEnvio = espelhosDoReenvio
    ? Number(espelhosDoReenvio.faturamento_previsto ?? 0)
    : totais.faturamentoPrevisto;
  //      O serviço Interno também não tem recebimento, pelo serviço e não
  //      só pelo número (decisão 149) — hoje ele já fatura zero (105).
  const semRecebimento = previstoDoEnvio <= 0.004 || servicoInterno;

  // 4b''. Modelo mensal (decisão 149): uma data por mês COM faturamento, no
  //      lugar da data única. A coluna `data_prevista_faturamento` recebe a
  //      do primeiro mês — é ela que as listas e o "faturamento próximo"
  //      leem. Mês sem faturamento não tem recebimento: a data dele, se
  //      vier, é descartada, como a do job sem faturamento.
  let recebimentoPorMes: Record<string, string> | null = null;
  if (mensal && !semRecebimento) {
    const porMes =
      porMesDoReenvio ??
      faturamentoPorMes(
        mesesRes.data ?? [],
        gruposRes.data ?? [],
        ((itensBrutos ?? []) as unknown as ItemComGrupo[]),
        Number(versao.percentual_honorarios ?? 0),
        Number(versao.percentual_imposto ?? 0),
        null,
        paramsMidia,
      );
    const informadas = new Map(
      parsed.data.recebimentos_por_mes.map((r) => [r.mes, r.data] as const),
    );
    const comFaturamento = porMes.filter((m) => m.faturamento > 0.004);
    if (comFaturamento.some((m) => !informadas.get(m.mes))) {
      return {
        ok: false,
        message: "Verifique os campos destacados.",
        fieldErrors: {
          data_prevista_faturamento: [
            "Informe a data prevista de recebimento de cada mês.",
          ],
        },
      };
    }
    recebimentoPorMes = Object.fromEntries(
      comFaturamento.map((m) => [m.mes, informadas.get(m.mes)!]),
    );
    parsed.data.data_prevista_faturamento =
      comFaturamento.length > 0 ? informadas.get(comFaturamento[0].mes)! : null;
  } else if (!semRecebimento && !parsed.data.data_prevista_faturamento) {
    return {
      ok: false,
      message: "Verifique os campos destacados.",
      fieldErrors: {
        data_prevista_faturamento: ["Data prevista para recebimento é obrigatória."],
      },
    };
  }
  if (semRecebimento) parsed.data.data_prevista_faturamento = null;
  // O contato de cobrança segue a mesma régua: obrigatório com faturamento,
  // opcional sem ele (pedido do Tiago, 25/09/2026).
  if (!semRecebimento && parsed.data.contatos_cobranca.length === 0) {
    return {
      ok: false,
      message: "Verifique os campos destacados.",
      fieldErrors: {
        contatos_cobranca: ["Informe ao menos um contato de cobrança."],
      },
    };
  }

  // 4c. O consumo de save cabe no saldo APROVADO (decisão 099)? Na criação,
  //     o consumo ainda aponta para a versão; no reenvio, para a cópia.
  const idsDaVersaoConsumo = ((itensBrutos ?? []) as { id: string }[]).map((i) => i.id);
  const consumosRes = jobDevolvido
    ? linhasDoJobDevolvido.length > 0
      ? await supabase
          .from("saves_consumos")
          .select("job_origem_id, save_avulso_id, valor")
          .eq("tenant_id", session.activeTenant.id)
          .in("job_item_orcado_id", linhasDoJobDevolvido)
      : { data: [], error: null }
    : idsDaVersaoConsumo.length > 0
      ? await supabase
          .from("saves_consumos")
          .select("job_origem_id, save_avulso_id, valor")
          .eq("tenant_id", session.activeTenant.id)
          .in("item_versao_id", idsDaVersaoConsumo)
          .is("job_item_orcado_id", null)
          .is("substituido_em", null)
      : { data: [], error: null };
  if (consumosRes.error) {
    console.error("[abertura.consumos_save]", consumosRes.error.message);
    return { ok: false, message: "Não foi possível conferir o consumo de save da versão." };
  }
  const semSaldo = await barrarConsumoSemSaldoAprovado(
    supabase,
    session.activeTenant.id,
    (consumosRes.data ?? []) as { job_origem_id: string | null; save_avulso_id: string | null; valor: number }[],
    jobDevolvido ? "Este job" : "Esta versão",
  );
  if (semSaldo) return { ok: false, message: semSaldo };

  let codigo: string;
  try {
    // Sigla do cliente escolhido no envio + ano de hoje (decisões 114 e
    // 215). O reenvio do job devolvido usa este código só se a sigla
    // mudou; com a mesma sigla, mantém o que tem (passo 5b).
    codigo = await gerarCodigoJob(supabase, session.activeTenant.id, parsed.data.cliente_id);
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }

  // 5. Nome, datas, cidade, regional, GP e produtor voltam para o
  //    orçamento, como avisa o modal — orçamento e job nunca divergem
  //    nesses campos.
  const { error: errOrcDados } = await supabase
    .from("orcamentos")
    .update({
      nome: parsed.data.nome,
      // Decisão 215: cliente e marca também voltam para o orçamento. O
      // banco leva o cliente para o job que ainda não abriu.
      cliente_id: parsed.data.cliente_id,
      produto_id: parsed.data.produto_id,
      cidade_id: parsed.data.cidade_id,
      regional_id: parsed.data.regional_id,
      gp_responsavel_id: parsed.data.gp_responsavel_id,
      produtor_id: parsed.data.produtor_id,
      data_inicio_prevista: parsed.data.data_inicio_prevista,
      data_fim_prevista: parsed.data.data_fim_prevista,
    })
    .eq("id", orc.id)
    .eq("tenant_id", session.activeTenant.id);

  if (errOrcDados) {
    console.error("[abertura.orcamento_dados]", errOrcDados.message);
    return { ok: false, message: mapDbError(errOrcDados.message) };
  }

  // 5b. Reenvio do job devolvido (decisão 057): atualiza o que o
  //     formulário decide e devolve o job à fila. Cópia da planilha,
  //     saves, BVs, PPs e realizado ficam como estão — a versão aprovada
  //     não mudou (errata só existe depois da abertura), e o que a
  //     produção já registrou na pré-abertura é dela.
  //
  //     ⚠️ Desde 22/09/2026 (decisão 099) o VALOR não fica: os espelhos e
  //     os `*_abertura` são refeitos pela cópia (passo 4b), porque o save
  //     do job devolvido se edita direto nela.
  if (jobDevolvido) {
    // O código segue o cliente (Tiago, revisão da decisão 215): com outra
    // sigla, o job devolvido ganha o código novo, e o antigo fica queimado
    // no registro de códigos usados.
    const codigoDoReenvio = codigo.startsWith(`${jobDevolvido.codigo.split("-")[0]}-`)
      ? jobDevolvido.codigo
      : codigo;
    // Sempre preenchido no passo 4b; a guarda é para o tipo.
    if (!espelhosDoReenvio) {
      return { ok: false, message: "Não foi possível recalcular os números do job." };
    }

    // Contatos de cobrança PRIMEIRO: o formulário é a fonte inteira —
    // apaga os do envio anterior e grava o que está na tela. Se isso
    // falhar, o job continua devolvido e o usuário refaz; a ordem inversa
    // deixaria um job na fila sem contato (foi o que aconteceu no
    // primeiro teste, quando `jobs_contatos` ainda não aceitava DELETE).
    const { error: errApagaContatos } = await supabase
      .from("jobs_contatos")
      .delete()
      .eq("job_id", jobDevolvido.id)
      .eq("tenant_id", session.activeTenant.id)
      .eq("tipo", "cobranca");

    if (errApagaContatos) {
      console.error("[abertura.reenvio_contatos_delete]", errApagaContatos.message);
      return {
        ok: false,
        message: "Não foi possível atualizar os contatos de cobrança. Avise o suporte.",
      };
    }

    // Sem faturamento a lista pode vir vazia (decisão 105): os antigos
    // saem e nada entra.
    const { error: errNovosContatos } =
      parsed.data.contatos_cobranca.length === 0
        ? { error: null }
        : await supabase.from("jobs_contatos").insert(
            parsed.data.contatos_cobranca.map((c, i) => ({
              tenant_id: session.activeTenant.id,
              job_id: jobDevolvido.id,
              tipo: "cobranca",
              nome: c.nome,
              numero: c.numero,
              email: c.email,
              ordem: i + 1,
              created_by: session.profile.id,
            })),
          );

    if (errNovosContatos) {
      console.error("[abertura.reenvio_contatos_insert]", errNovosContatos.message);
      return {
        ok: false,
        message: "Não foi possível gravar os contatos de cobrança. Avise o suporte.",
      };
    }

    const { error: errReenvio } = await supabase
      .from("jobs")
      .update({
        codigo: codigoDoReenvio,
        nome: parsed.data.nome,
        produto: produtoRes.data.nome,
        // A marca do job (decisões 214 e 215): a escolhida no envio.
        produto_id: parsed.data.produto_id,
        regional_id: parsed.data.regional_id,
        cidade: cidadeRes.data.nome,
        data_inicio_prevista: parsed.data.data_inicio_prevista,
        data_fim_prevista: parsed.data.data_fim_prevista,
        data_evento: parsed.data.data_evento,
        data_prevista_faturamento: parsed.data.data_prevista_faturamento,
        recebimento_previsto_por_mes: recebimentoPorMes,
        observacoes: parsed.data.observacoes,
        responsavel_id: parsed.data.gp_responsavel_id,
        produtor_id: parsed.data.produtor_id,
        status: "aguardando_abertura",
        // Quem reenviou e quando (decisão 136). A justificativa da devolução
        // (`motivo_rejeicao`) e `devolvido_em` ficam: é o que a conferência
        // do reenvio mostra ao financeiro. Até 01/10/2026 o motivo era
        // apagado aqui.
        enviado_abertura_por: session.profile.id,
        enviado_abertura_em: new Date().toISOString(),
        // Os números do financeiro pela cópia (decisão 099, §11), e a base
        // de comparação do card de Erratas junto: o job ainda não foi
        // aberto, então a abertura que vale é esta.
        ...espelhosDoReenvio,
        valor_job_abertura: espelhosDoReenvio.valor_total,
        faturamento_previsto_abertura: espelhosDoReenvio.faturamento_previsto,
      })
      .eq("id", jobDevolvido.id)
      .eq("tenant_id", session.activeTenant.id)
      .eq("status", "rejeitado_financeiro");

    if (errReenvio) {
      console.error("[abertura.reenvio]", errReenvio.message);
      return { ok: false, message: mapDbError(errReenvio.message) };
    }

    if (codigoDoReenvio !== jobDevolvido.codigo) {
      await logAuditEvent({
        acao: "job.codigo_trocado",
        tenantId: session.activeTenant.id,
        entidadeTipo: "job",
        entidadeId: jobDevolvido.id,
        metadata: {
          de: jobDevolvido.codigo,
          para: codigoDoReenvio,
          cliente_id: parsed.data.cliente_id,
          motivo: "cliente_trocado_no_reenvio",
          decisao: "215",
        },
      });
    }

    await logAuditEvent({
      acao: "job.reenviado_para_aprovacao",
      tenantId: session.activeTenant.id,
      entidadeTipo: "job",
      entidadeId: jobDevolvido.id,
      metadata: {
        codigo: codigoDoReenvio,
        orcamento_id: orc.id,
        versao_id: versaoId,
        cidade_id: parsed.data.cidade_id,
        regional_id: parsed.data.regional_id,
        gp_responsavel_id: parsed.data.gp_responsavel_id,
        produtor_id: parsed.data.produtor_id,
        // Decisão 215: cliente e marca escolhidos no envio.
        cliente_id: parsed.data.cliente_id,
        produto_id: parsed.data.produto_id,
        data_evento: parsed.data.data_evento,
        data_prevista_faturamento: parsed.data.data_prevista_faturamento,
        recebimento_previsto_por_mes: recebimentoPorMes,
        qtd_contatos_cobranca: parsed.data.contatos_cobranca.length,
        valor_total: espelhosDoReenvio.valor_total,
        faturamento_previsto: espelhosDoReenvio.faturamento_previsto,
        faturamento_save_previsto: espelhosDoReenvio.faturamento_save_previsto,
      },
    });

    // O GP de fora entra nos GPs Responsáveis do projeto (decisão 176). O
    // job já foi reenviado: uma falha aqui fica no log.
    await incluirGpNoProjeto(supabase, {
      tenantId: session.activeTenant.id,
      projetoId: orc.projeto_id,
      gpId: parsed.data.gp_responsavel_id,
      origem: "envio_para_abertura",
      orcamentoId: orc.id,
    });

    revalidatePath(`/orcamentos/${orc.projeto_id}/${orc.id}/versoes/${versaoId}`);
    revalidatePath(`/orcamentos/${orc.projeto_id}/${orc.id}`);
    revalidatePath(`/orcamentos/${orc.projeto_id}`);
    revalidatePath(`/jobs/${jobDevolvido.id}`);
    revalidatePath("/jobs");
    revalidatePath("/financeiro");
    revalidatePath("/financeiro/abertura-de-job");

    return { ok: true, jobId: jobDevolvido.id, codigo: codigoDoReenvio };
  }

  // 6. Cria o job. `cidade` é texto no schema de jobs — gravamos o nome
  //    escolhido no cadastro, que já vem no formato "Salvador-BA".
  const { data: novo, error: errIns } = await supabase
    .from("jobs")
    .insert({
      tenant_id: session.activeTenant.id,
      codigo,
      projeto_id: orc.projeto_id,
      orcamento_id: orc.id,
      versao_orcamento_aprovada_id: versaoId,
      nome: parsed.data.nome,
      produto: produtoRes.data.nome,
      // A marca do job (decisões 214 e 215): a escolhida no envio.
      produto_id: parsed.data.produto_id,
      regional_id: parsed.data.regional_id,
      cidade: cidadeRes.data.nome,
      data_inicio_prevista: parsed.data.data_inicio_prevista,
      data_fim_prevista: parsed.data.data_fim_prevista,
      // Só no job: `orcamentos` não tem data de evento (27/08/2026).
      data_evento: parsed.data.data_evento,
      data_prevista_faturamento: parsed.data.data_prevista_faturamento,
      // Modelo mensal: a data de cada mês (decisão 149). Nula nos outros.
      recebimento_previsto_por_mes: recebimentoPorMes,
      // Na tela chama "Descritivo do Job" desde 17/08/2026; a coluna
      // segue `observacoes`. O financeiro lê no diálogo de conferência da
      // fila de abertura e no detalhe do job.
      observacoes: parsed.data.observacoes,
      // Os dois responsáveis vêm do orçamento desde 06/08/2026 — antes o
      // job herdava `projetos.responsavel_id`. Desde a decisão 135 o
      // modal deixa trocá-los, e o passo 5 já levou a troca ao orçamento.
      responsavel_id: parsed.data.gp_responsavel_id,
      produtor_id: parsed.data.produtor_id,
      valor_total: Number(totais.valorJob.toFixed(2)),
      // A coluna VIVA do faturamento previsto — sem ela o job nasceria
      // nulo e a listagem do financeiro leria "—" até a primeira errata.
      faturamento_previsto: Number(totais.faturamentoPrevisto.toFixed(2)),
      // Quanto desse faturamento é saldo em save. Anda colado ao de cima:
      // é a `vw_fluxo_caixa` que precisa dele para dividir a previsão de
      // recebimento entre job e save (decisão 028).
      faturamento_save_previsto: Number(totais.save.receita.toFixed(2)),
      // Congelado aqui e nunca mais alterado: é a base de comparação do
      // card de Erratas ("faturamento na abertura" x "atual").
      valor_job_abertura: Number(totais.valorJob.toFixed(2)),
      faturamento_previsto_abertura: Number(
        totais.faturamentoPrevisto.toFixed(2),
      ),
      // status default do banco = 'aguardando_abertura' — não sobrescreva
      created_by: session.profile.id,
      // O último envio (decisão 136): aqui é o primeiro, igual a
      // `created_by`; o reenvio do job devolvido sobrescreve.
      enviado_abertura_por: session.profile.id,
      enviado_abertura_em: new Date().toISOString(),
    })
    .select("id")
    .single();

  if (errIns) {
    console.error("[abertura.job_insert]", errIns.message);
    return { ok: false, message: mapDbError(errIns.message) };
  }

  // 6a. O código do job devolvido volta (decisão 128). O job cancelado pelo
  //     "Cancelar aprovação" da devolução guardou o código; o job novo
  //     nasceu com um código novo e válido, e a RPC troca os dois numa
  //     transação só — o cancelado ganha o sufixo "-C1". Se ela recusar
  //     (o cliente do job mudou de sigla: o código segue o cliente), o job segue com
  //     o código com que nasceu: nada fica pela metade.
  const { data: reservado } = await supabase
    .from("jobs")
    .select("id, codigo")
    .eq("orcamento_id", orc.id)
    .eq("tenant_id", session.activeTenant.id)
    .eq("status", "cancelado")
    .eq("codigo_reservado", true)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ id: string; codigo: string }>();

  if (reservado) {
    const { data: codigoDeVolta, error: errCodigo } = await supabase.rpc(
      "reaproveitar_codigo_do_job_devolvido",
      { p_job_novo: novo.id, p_job_reservado: reservado.id },
    );
    if (errCodigo || typeof codigoDeVolta !== "string") {
      console.error("[abertura.codigo_reservado]", errCodigo?.message);
    } else {
      await logAuditEvent({
        acao: "job.codigo_reaproveitado",
        tenantId: session.activeTenant.id,
        entidadeTipo: "job",
        entidadeId: novo.id,
        metadata: {
          codigo: codigoDeVolta,
          codigo_gerado: codigo,
          job_cancelado_id: reservado.id,
          decisao: "128",
        },
      });
      codigo = codigoDeVolta;
    }
  }

  // 6b. Cópia do orçado que pertence ao job. A partir daqui a Planilha
  //     Interna lê daqui, e é isso que a errata altera — a versão
  //     aprovada continua sendo o registro do que o cliente aprovou.
  const { data: itensDaVersao, error: errItensCopia } = await supabase
    .from("versoes_orcamento_itens")
    .select(
      "id, grupo_id, ordem, item, tipo_custo, categoria_id, valor_unitario_orcado, quantidade_orcada, dias_meses_orcado, valor_unitario_planejado, quantidade_planejada, dias_meses_planejado, bv_liquido_planejado, em_save, save_consumido, save_marcado_por, save_marcado_em, planejado_antes_save, " +
        // As colunas da Mídia Off (decisões 147 e 167): o veículo, a praça,
        // a grade e o período da linha. Nulas nos outros modelos.
        // Decisão 287: e a conta, o % retido, o CPM e o CTR do digital.
        "fornecedor_id, praca, peca, formato, insercoes_por_dia, data_inicio, data_fim, unidade_periodo, valor_unitario_tabela, percentual_desconto, detalhe, conta_midia, percentual_retido, cpm, ctr",
    )
    .eq("versao_orcamento_id", versaoId)
    .eq("tenant_id", session.activeTenant.id);

  if (errItensCopia) {
    console.error("[abertura.copia_itens_select]", errItensCopia.message);
    return {
      ok: false,
      message: "Job criado, mas a planilha interna não foi montada. Avise o suporte.",
    };
  }

  // 6b-zero. Os agrupamentos do job (decisão 162): a cópia dos da versão,
  //          inclusive os vazios — é o que a Planilha Interna mostra, e é
  //          o que a errata renomeia, cria e tira. A versão aprovada não
  //          muda. Cada linha copiada logo abaixo cai no agrupamento do
  //          job que copia o dela (gatilho `jio_grupo_do_job`).
  const { data: gruposDaVersao, error: errGruposVersao } = await supabase
    .from("versoes_orcamento_grupos")
    .select("id, nome, ordem, mes_id")
    .eq("versao_orcamento_id", versaoId)
    .eq("tenant_id", session.activeTenant.id);
  if (errGruposVersao) {
    console.error("[abertura.copia_grupos_select]", errGruposVersao.message);
    return {
      ok: false,
      message: "Job criado, mas a planilha interna não foi montada. Avise o suporte.",
    };
  }
  if ((gruposDaVersao ?? []).length > 0) {
    const { error: errGruposCopia } = await supabase.from("jobs_grupos").insert(
      (gruposDaVersao ?? []).map((g: any) => ({
        tenant_id: session.activeTenant.id,
        job_id: novo.id,
        grupo_versao_id: g.id,
        mes_id: g.mes_id ?? null,
        nome: g.nome,
        ordem: g.ordem,
      })),
    );
    if (errGruposCopia) {
      console.error("[abertura.copia_grupos_insert]", errGruposCopia.message);
      return {
        ok: false,
        message: "Job criado, mas a planilha interna não foi montada. Avise o suporte.",
      };
    }
  }

  if ((itensDaVersao ?? []).length > 0) {
    const { data: copiaCriada, error: errCopia } = await supabase.from("jobs_itens_orcado").insert(
      (itensDaVersao ?? []).map((i: any) => ({
        tenant_id: session.activeTenant.id,
        job_id: novo.id,
        item_versao_id: i.id,
        grupo_id: i.grupo_id,
        ordem: i.ordem,
        item: i.item,
        tipo_custo: i.tipo_custo,
        categoria_id: i.categoria_id,
        valor_unitario_orcado: i.valor_unitario_orcado,
        quantidade_orcada: i.quantidade_orcada,
        dias_meses_orcado: i.dias_meses_orcado,
        valor_unitario_planejado: i.valor_unitario_planejado,
        quantidade_planejada: i.quantidade_planejada,
        dias_meses_planejado: i.dias_meses_planejado,
        // Mídia Off (decisão 167, entrega 3): a versão não tem planejado
        // (resposta 9 da planilha); no job ele é a nota do veículo, que é o
        // que a PP do repasse paga.
        ...(paramsMidia ? planejadoDaLinhaMidia(i, paramsMidia) : {}),
        // O BV que o planejado deduz vem CONGELADO da aprovação. Editar o
        // BV depois, na planilha do job, não mexe aqui — o compromisso do
        // planejado fecha neste ponto (docs/decisions/022).
        bv_liquido_planejado: i.bv_liquido_planejado,
        // A marca de save atravessa junto. Sem ela a cópia do job nasceria
        // "normal": o crédito não existiria, o planejado do tipo `A`
        // voltaria a espelhar o orçado pelo trigger, e a Planilha Interna
        // discordaria da versão aprovada logo na abertura (decisão 028).
        em_save: i.em_save === true,
        save_consumido: Number(i.save_consumido ?? 0),
        // Quem marcou o save e o planejado que ele zerou (decisão 099). O
        // trigger `save_marca_autor_e_planejado` já herda da versão como
        // reserva; aqui vai explícito, para a cópia não depender dele. Na
        // linha sem save o trigger zera os três.
        save_marcado_por: i.save_marcado_por ?? null,
        save_marcado_em: i.save_marcado_em ?? null,
        planejado_antes_save: i.planejado_antes_save ?? null,
        // Mídia Off (decisão 167): o job guarda o veículo e a veiculação da
        // linha — a Planilha Interna mostra a grade, e o envio de cada mês
        // libera pela última veiculação dele.
        fornecedor_id: i.fornecedor_id ?? null,
        praca: i.praca ?? null,
        peca: i.peca ?? null,
        formato: i.formato ?? null,
        // Decisão 287: o % retido, o CPM e o CTR da linha digital.
        percentual_retido: i.percentual_retido ?? null,
        cpm: i.cpm ?? null,
        ctr: i.ctr ?? null,
        insercoes_por_dia: i.insercoes_por_dia ?? null,
        data_inicio: i.data_inicio ?? null,
        data_fim: i.data_fim ?? null,
        unidade_periodo: i.unidade_periodo ?? null,
        valor_unitario_tabela: i.valor_unitario_tabela ?? null,
        percentual_desconto: i.percentual_desconto ?? null,
        detalhe: i.detalhe ?? null,
      })),
    ).select("id, item_versao_id");

    if (errCopia) {
      console.error("[abertura.copia_itens_insert]", errCopia.message);
      return {
        ok: false,
        message: "Job criado, mas a planilha interna não foi montada. Avise o suporte.",
      };
    }

    // 6b-bis. O consumo de save MUDA DE PONTA: sai da linha da versão e
    //         passa a apontar para a cópia do job.
    //
    // `saves_consumos` nasce na versão (`item_versao_id`) enquanto o
    // orçamento é rascunho, e ali ele é RESERVA: aparece na planilha e não
    // move dinheiro no fluxo de ninguém. É aqui que ele vira consumo de um
    // job de verdade — e é `job_item_orcado_id` que a `vw_fluxo_caixa` usa
    // para migrar o dinheiro em save para quem o gastou, na data em que ele
    // entrou (decisão 028, nota de 26/08/2026).
    //
    // As duas pontas nunca convivem (`chk_save_consumo_uma_ponta`), e é de
    // propósito: a errata do job apaga e recria os consumos por
    // `job_item_orcado_id`, e uma linha órfã do lado da versão seria
    // contada duas vezes no saldo do job de origem. O `save_consumido` da
    // versão aprovada não some junto — o trigger congela nela desde
    // 27/08/2026.
    const copiaPorItemVersao = new Map<string, string>(
      ((copiaCriada ?? []) as any[]).map((c) => [c.item_versao_id, c.id]),
    );
    const idsDaVersao = (itensDaVersao ?? []).map((i: any) => i.id);
    if (idsDaVersao.length > 0 && copiaPorItemVersao.size > 0) {
      const { data: consumos, error: errConsumosLer } = await supabase
        .from("saves_consumos")
        .select("id, item_versao_id")
        .eq("tenant_id", session.activeTenant.id)
        .in("item_versao_id", idsDaVersao)
        .is("job_item_orcado_id", null);

      if (errConsumosLer) {
        console.error("[abertura.saves_consumos_select]", errConsumosLer.message);
      }

      for (const c of (consumos ?? []) as any[]) {
        const copiaId = copiaPorItemVersao.get(c.item_versao_id);
        if (!copiaId) continue;
        const { error: errConsumo } = await supabase
          .from("saves_consumos")
          .update({ job_item_orcado_id: copiaId, item_versao_id: null })
          .eq("id", c.id)
          .eq("tenant_id", session.activeTenant.id);
        if (errConsumo) {
          console.error("[abertura.saves_consumos_update]", errConsumo.message);
          return {
            ok: false,
            message:
              "Job criado, mas o consumo de save não foi transferido para a planilha do job. Avise o suporte.",
          };
        }
      }
    }

    // 6c. Âncora do realizado, uma linha por item, zerada.
    //
    // A PP referencia `jobs_itens_realizado.id`. Até 21/08/2026 a linha
    // nascia no primeiro lançamento manual do realizado; sem lançamento
    // manual ela precisa existir desde já, senão a calha não teria em que
    // pendurar o "Gerar PP" e o item ficaria sem como pedir nada.
    //
    // Zerada de propósito: o realizado começa em zero e sobe a cada PP.
    // Item `A` e `D` também ganha a linha — ela não é usada (eles leem o
    // orçado), mas uma exceção aqui só criaria um caso a mais para quem
    // for ler isto depois.
    //
    // Desde 27/08/2026 a âncora nasce apontando para a CÓPIA
    // (`job_item_orcado_id`), que é a chave que a planilha do job usa —
    // `item_id` continua preenchido como rede. A linha criada por errata
    // só tem a chave nova, e é por isso que ela virou a principal.
    const { error: errAncora } = await supabase
      .from("jobs_itens_realizado")
      .upsert(
        (itensDaVersao ?? [])
          .map((i: any) => ({
            tenant_id: session.activeTenant.id,
            job_id: novo.id,
            item_id: i.id,
            job_item_orcado_id: copiaPorItemVersao.get(i.id) ?? null,
            valor_unitario_realizado: 0,
            quantidade_realizada: 0,
            dias_meses_realizado: 0,
            created_by: session.profile.id,
          }))
          .filter((a: any) => a.job_item_orcado_id !== null),
        { onConflict: "job_id,item_id", ignoreDuplicates: true },
      );

    if (errAncora) {
      console.error("[abertura.ancora_realizado]", errAncora.message);
      return {
        ok: false,
        message:
          "Job criado, mas a planilha interna não foi montada. Avise o suporte.",
      };
    }

    // 6d. O BV lançado ainda no orçamento aponta para a linha da VERSÃO.
    //     A planilha do job lê BV pela cópia desde 27/08/2026 — sem esta
    //     ligação o BV existiria no banco e sumiria da tela do job.
    //
    //     Não é falha fatal: o BV continua íntegro do lado do orçamento e
    //     a próxima gravação dele reencontra a cópia. Loga e segue, para
    //     não derrubar uma abertura que já criou o job.
    //
    //     Uma leitura primeiro, e só então os updates: o normal é a versão
    //     ter dezenas de itens e nenhum ou dois BVs. Sem este filtro
    //     seriam dezenas de updates a cada abertura, para nada
    //     (docs/PERFORMANCE.md, anti-padrão I).
    const { data: bvsDaVersao } = await supabase
      .from("itens_bv")
      .select("id, item_versao_id")
      .eq("tenant_id", session.activeTenant.id)
      .in("item_versao_id", idsDaVersao)
      .is("job_item_orcado_id", null);

    for (const bv of (bvsDaVersao ?? []) as any[]) {
      const copiaId = copiaPorItemVersao.get(bv.item_versao_id);
      if (!copiaId) continue;

      const { error: errBvCopia } = await supabase
        .from("itens_bv")
        .update({ job_item_orcado_id: copiaId })
        .eq("id", bv.id)
        .eq("tenant_id", session.activeTenant.id);

      if (errBvCopia) {
        console.error("[abertura.bv_copia]", bv.id, errBvCopia.message);
      }
    }
  }

  // 6c. Contatos de cobrança — quem o financeiro procura para cobrar. Com
  //     faturamento há ao menos um (conferido no passo 4b'); sem
  //     faturamento a lista pode vir vazia e não há o que gravar (decisão
  //     105). Em bulk, não um por vez (docs/PERFORMANCE.md, anti-padrão I).
  const { error: errContatos } =
    parsed.data.contatos_cobranca.length === 0
      ? { error: null }
      : await supabase.from("jobs_contatos").insert(
          parsed.data.contatos_cobranca.map((c, i) => ({
            tenant_id: session.activeTenant.id,
            job_id: novo.id,
            tipo: "cobranca",
            nome: c.nome,
            numero: c.numero,
            email: c.email,
            // Posição no formulário: o primeiro é o contato principal na prática.
            ordem: i + 1,
            created_by: session.profile.id,
          })),
        );

  if (errContatos) {
    console.error("[abertura.contatos_insert]", errContatos.message);
    return {
      ok: false,
      message:
        "Job criado, mas os contatos não foram gravados. Avise o suporte.",
    };
  }

  // 7. Orçamento passa a 'job_criado'.
  const { error: errOrcStatus } = await supabase
    .from("orcamentos")
    .update({ status: "job_criado" })
    .eq("id", orc.id)
    .eq("tenant_id", session.activeTenant.id);

  if (errOrcStatus) {
    console.error("[abertura.orcamento_status]", errOrcStatus.message);
    return {
      ok: false,
      message:
        "Job criado, mas o status do orçamento não atualizou. Verifique manualmente.",
    };
  }

  await logAuditEvent({
    acao: "job.enviado_para_abertura",
    tenantId: session.activeTenant.id,
    entidadeTipo: "job",
    entidadeId: novo.id,
    metadata: {
      codigo,
      orcamento_id: orc.id,
      versao_id: versaoId,
      // Editáveis no modal desde 12/08/2026 — registrar o que foi escolhido.
      cidade_id: parsed.data.cidade_id,
      regional_id: parsed.data.regional_id,
      // Editáveis desde a decisão 135.
      gp_responsavel_id: parsed.data.gp_responsavel_id,
      produtor_id: parsed.data.produtor_id,
      // Editáveis desde a decisão 215.
      cliente_id: parsed.data.cliente_id,
      produto_id: parsed.data.produto_id,
      valor_total: Number(totais.valorJob.toFixed(2)),
      faturamento_previsto: Number(totais.faturamentoPrevisto.toFixed(2)),
      data_evento: parsed.data.data_evento,
      data_prevista_faturamento: parsed.data.data_prevista_faturamento,
      recebimento_previsto_por_mes: recebimentoPorMes,
      // Quantos contatos de cobrança foram gravados (obrigatório ≥ 1
      // desde 17/08/2026). Sem e-mail nem nome no audit: dado pessoal do
      // cliente não precisa ser duplicado no log.
      qtd_contatos_cobranca: parsed.data.contatos_cobranca.length,
    },
  });

  // O GP de fora entra nos GPs Responsáveis do projeto (decisão 176). O
  // job já foi criado: uma falha aqui fica no log.
  await incluirGpNoProjeto(supabase, {
    tenantId: session.activeTenant.id,
    projetoId: orc.projeto_id,
    gpId: parsed.data.gp_responsavel_id,
    origem: "envio_para_abertura",
    orcamentoId: orc.id,
  });

  revalidatePath(`/orcamentos/${orc.projeto_id}/${orc.id}/versoes/${versaoId}`);
  revalidatePath(`/orcamentos/${orc.projeto_id}/${orc.id}`);
  revalidatePath(`/orcamentos/${orc.projeto_id}`);
  revalidatePath("/jobs");
  revalidatePath("/financeiro/abertura-de-job");

  return { ok: true, jobId: novo.id, codigo };
}

export type CancelarEnvioResult =
  | { ok: true }
  | { ok: false; message: string };

/**
 * Cancela o envio à abertura, enquanto o financeiro ainda não abriu o job
 * (decisão 057). É o inverso exato de `enviarJobParaAbertura`:
 *
 * - o job vai a `cancelado` — a linha fica, com auditoria, e o código
 *   do job fica queimado como em qualquer job cancelado;
 * - o consumo de save e os BVs voltam a apontar para a VERSÃO, de onde o
 *   envio os tinha movido para a cópia do job;
 * - o orçamento volta a `aprovado`, e a barra volta a oferecer o envio.
 *
 * Vale nos dois status de pré-abertura. O job devolvido pelo financeiro
 * também precisa de uma saída além do reenvio — e o "Cancelar job" da
 * página do job saiu de cena junto com esta action.
 *
 * Bloqueia, sem cascata, se a produção já registrou coisa no job: PP fora
 * de `cancelada` (a gerada é contratação fechada com fornecedor) ou
 * realizado lançado à mão. Quem desfaz isso é o próprio usuário, na aba
 * de PPs e na planilha, uma por uma — cancelar o envio nunca apaga PP.
 */
export async function cancelarEnvioParaAbertura(
  jobId: string,
): Promise<CancelarEnvioResult> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "jobs.editar_metadata");
  if (!gate.ok) return { ok: false, message: gate.message };

  return cancelarEnvio(session, createClient(), jobId, { reservarCodigo: false });
}

/**
 * "Cancelar aprovação" com o job devolvido pelo financeiro (decisão 128).
 *
 * Correção no formulário, nos dados do orçamento ou no planejado se faz com
 * o job devolvido vivo, e o reenvio é o de sempre (decisão 057). O que muda
 * o ORÇADO — valor, linha nova ou removida, entrada ou saída do Interno ou
 * do internacional — é outro acordo com o cliente e passa por aqui:
 *
 * 1. o envio é cancelado como no "Cancelar envio" (mesmas travas: PP
 *    gerada barra), mas o job fica com `codigo_reservado` — o código dele
 *    volta no próximo envio deste orçamento (`enviarJobParaAbertura`, 6a);
 * 2. a aprovação da versão é cancelada como no botão de sempre.
 *
 * Se o passo 2 falhar, o estado é o mesmo de um "Cancelar envio" comum,
 * com o código guardado: o "Cancelar aprovação" da versão termina o
 * trabalho.
 */
export async function cancelarAprovacaoDoJobDevolvido(
  versaoId: string,
): Promise<CancelarEnvioResult> {
  const session = await requireSession();
  const gateAprovar = await checarPermissao(session, "orcamentos.aprovar");
  if (!gateAprovar.ok) return { ok: false, message: gateAprovar.message };
  const gateJob = await checarPermissao(session, "jobs.editar_metadata");
  if (!gateJob.ok) return { ok: false, message: gateJob.message };

  const supabase = createClient();

  const { data: versao } = await supabase
    .from("versoes_orcamento")
    .select("id, status, orcamento_id")
    .eq("id", versaoId)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle<{ id: string; status: string; orcamento_id: string }>();

  if (!versao) return { ok: false, message: "Versão não encontrada." };
  if (versao.status !== "aprovada") {
    return { ok: false, message: "Esta versão não está aprovada." };
  }

  const { data: job } = await supabase
    .from("jobs")
    .select("id, status")
    .eq("orcamento_id", versao.orcamento_id)
    .eq("versao_orcamento_aprovada_id", versaoId)
    .eq("tenant_id", session.activeTenant.id)
    .neq("status", "cancelado")
    .maybeSingle<{ id: string; status: string }>();

  if (!job || job.status !== "rejeitado_financeiro") {
    return {
      ok: false,
      message: "Esta ação vale só para o job devolvido pelo financeiro.",
    };
  }

  const cancelado = await cancelarEnvio(session, supabase, job.id, {
    reservarCodigo: true,
  });
  if (!cancelado.ok) return cancelado;

  const desaprovada = await cancelarAprovacaoVersao(versaoId);
  if (!desaprovada.ok) {
    return {
      ok: false,
      message: `O job foi cancelado e o código ficou guardado, mas a aprovação não foi cancelada (${desaprovada.message}). Use o “Cancelar aprovação” da versão.`,
    };
  }

  return { ok: true };
}

/**
 * Cancela, de dentro do pop-up, as PPs que travam o "Cancelar aprovação"
 * do job devolvido (128) e o "Cancelar envio à abertura" (057) — decisão
 * 143. Até 03/10/2026 a pessoa tinha de ir à aba de PPs do job e cancelar
 * uma a uma.
 *
 * A trava continua em `cancelarEnvio`: aqui só se encurta o caminho. Cada
 * PP passa por `cancelarPedidoCompra`, com as regras, as permissões e a
 * auditoria de sempre — não há segundo jeito de cancelar PP.
 *
 * `ppIds` é a lista que a pessoa viu e confirmou. Se as PPs do job mudaram
 * desde que o pop-up abriu (uma gerada, outra cancelada noutra aba), nada
 * é cancelado: confirmar uma lista e cancelar outra é o que não pode.
 */
export async function cancelarPPsQueTravamOEnvio(
  jobId: string,
  ppIds: string[],
): Promise<CancelarEnvioResult> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "jobs.cancelar_pp");
  if (!gate.ok) return { ok: false, message: gate.message };

  const supabase = createClient();

  const { data: job } = await supabase
    .from("jobs")
    .select("id, codigo, status, projeto_id, orcamento_id")
    .eq("id", jobId)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle<{
      id: string;
      codigo: string;
      status: string;
      projeto_id: string;
      orcamento_id: string;
    }>();

  if (!job) return { ok: false, message: "Job não encontrado." };
  if (
    job.status !== "aguardando_abertura" &&
    job.status !== "rejeitado_financeiro"
  ) {
    return {
      ok: false,
      message:
        "O financeiro já abriu este job. As PPs se cancelam pela aba de Pedidos de Produção do job.",
    };
  }

  const { data: pps, error: errPps } = await supabase
    .from("pedidos_compra")
    .select("id, codigo")
    .eq("job_id", job.id)
    .eq("tenant_id", session.activeTenant.id)
    .neq("status", "cancelada")
    .order("codigo", { ascending: true })
    .returns<{ id: string; codigo: string }[]>();

  if (errPps) {
    console.error("[cancelar_pps_do_envio.select]", errPps.message);
    return { ok: false, message: "Não foi possível ler as PPs do job." };
  }

  const atuais = pps ?? [];
  const confirmadas = new Set(ppIds);
  const mesmaLista =
    atuais.length === confirmadas.size &&
    atuais.every((pp) => confirmadas.has(pp.id));
  if (!mesmaLista) {
    return {
      ok: false,
      message:
        // O pop-up recarrega a lista depois da recusa: a pessoa confere a
        // lista nova e confirma de novo, sem fechar nada.
        "As PPs do job mudaram desde que o pop-up abriu, e nenhuma foi cancelada. Confira a lista atualizada e confirme de novo.",
    };
  }
  if (atuais.length === 0) return { ok: true };

  // Uma por vez: são poucas (o normal é uma ou duas), e a mensagem de
  // falha diz exatamente qual ficou.
  const canceladas: string[] = [];
  const falhas: string[] = [];
  for (const pp of atuais) {
    const res = await cancelarPedidoCompra(pp.id);
    if (res.ok) canceladas.push(pp.codigo);
    else falhas.push(`${pp.codigo}: ${res.message}`);
  }

  if (canceladas.length > 0) {
    await logAuditEvent({
      acao: "job.pps_canceladas_no_cancelamento_do_envio",
      tenantId: session.activeTenant.id,
      entidadeTipo: "job",
      entidadeId: job.id,
      metadata: { codigo: job.codigo, pps: canceladas, decisao: "143" },
    });
  }

  revalidatePath(`/orcamentos/${job.projeto_id}/${job.orcamento_id}`);

  if (falhas.length > 0) {
    return {
      ok: false,
      message:
        canceladas.length > 0
          ? `Canceladas: ${canceladas.join(", ")}. Não canceladas — ${falhas.join("; ")}`
          : `Nenhuma PP foi cancelada — ${falhas.join("; ")}`,
    };
  }
  return { ok: true };
}

/**
 * O cancelamento em si, sem o portão de permissão (quem chama confere).
 * Não exportada: todo export async de arquivo "use server" vira Server
 * Action.
 */
async function cancelarEnvio(
  session: Awaited<ReturnType<typeof requireSession>>,
  supabase: ReturnType<typeof createClient>,
  jobId: string,
  opcoes: { reservarCodigo: boolean },
): Promise<CancelarEnvioResult> {
  const { data: job } = await supabase
    .from("jobs")
    .select("id, codigo, status, projeto_id, orcamento_id, versao_orcamento_aprovada_id")
    .eq("id", jobId)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle<{
      id: string;
      codigo: string;
      status: string;
      projeto_id: string;
      orcamento_id: string;
      versao_orcamento_aprovada_id: string;
    }>();

  if (!job) return { ok: false, message: "Job não encontrado." };
  if (
    job.status !== "aguardando_abertura" &&
    job.status !== "rejeitado_financeiro"
  ) {
    return {
      ok: false,
      message:
        "O financeiro já abriu este job. O cancelamento depois da abertura é ação do financeiro.",
    };
  }

  // 1. O que a produção já registrou no job barra o cancelamento.
  //
  //    A conta é só de PP, e é suficiente: o realizado NÃO é digitado
  //    desde 21/08/2026 (`jobs/[jobId]/actions-realizado.ts` guarda o
  //    aviso) — ele é derivado das PPs pelo trigger
  //    `recalcular_realizado_do_item`, que soma as não canceladas. Somar
  //    o realizado aqui seria contar a mesma PP duas vezes e, pior,
  //    mandar o usuário "zerar o realizado" numa tela onde ele não é
  //    editável. Em job de pré-abertura o realizado é sempre zero: a PP
  //    só pode estar `gerada`, e o trigger ignora essa.
  const [ppsRes, copiasRes] = await Promise.all([
    supabase
      .from("pedidos_compra")
      .select("id", { count: "exact", head: true })
      .eq("job_id", job.id)
      .eq("tenant_id", session.activeTenant.id)
      .neq("status", "cancelada"),
    supabase
      .from("jobs_itens_orcado")
      .select("id, item_versao_id")
      .eq("job_id", job.id)
      .eq("tenant_id", session.activeTenant.id),
  ]);

  const qtdPps = ppsRes.count ?? 0;
  if (qtdPps > 0) {
    return {
      ok: false,
      message:
        qtdPps === 1
          ? "Antes de cancelar o envio, cancele a PP gerada na aba de Pedidos de Produção do job."
          : `Antes de cancelar o envio, cancele as ${qtdPps} PPs geradas na aba de Pedidos de Produção do job.`,
    };
  }

  if (copiasRes.error) {
    console.error("[cancelar_envio.copias]", copiasRes.error.message);
    return { ok: false, message: "Não foi possível ler a planilha do job." };
  }

  const copias = (copiasRes.data ?? []) as { id: string; item_versao_id: string | null }[];
  const idsCopias = copias.map((c) => c.id);
  let savesDevolvidos = 0;

  // 2. O consumo de save volta para a linha da versão. As duas pontas
  //    nunca convivem (`chk_save_consumo_uma_ponta`), então o update troca
  //    uma pela outra numa tacada. Poucas linhas: o normal é nenhuma.
  if (idsCopias.length > 0) {
    const { data: consumos, error: errConsumosLer } = await supabase
      .from("saves_consumos")
      .select("id, job_item_orcado_id")
      .eq("tenant_id", session.activeTenant.id)
      .in("job_item_orcado_id", idsCopias);

    if (errConsumosLer) {
      console.error("[cancelar_envio.saves_select]", errConsumosLer.message);
      return { ok: false, message: "Não foi possível ler o consumo de save do job." };
    }

    const versaoPorCopia = new Map(copias.map((c) => [c.id, c.item_versao_id]));
    savesDevolvidos = (consumos ?? []).length;
    for (const c of (consumos ?? []) as { id: string; job_item_orcado_id: string }[]) {
      const itemVersaoId = versaoPorCopia.get(c.job_item_orcado_id) ?? null;
      if (!itemVersaoId) {
        console.error("[cancelar_envio.saves_sem_versao]", c.id);
        return {
          ok: false,
          message:
            "Um consumo de save do job não tem linha correspondente na versão. Avise o suporte.",
        };
      }
      const { error: errConsumo } = await supabase
        .from("saves_consumos")
        .update({ item_versao_id: itemVersaoId, job_item_orcado_id: null })
        .eq("id", c.id)
        .eq("tenant_id", session.activeTenant.id);
      if (errConsumo) {
        console.error("[cancelar_envio.saves_update]", errConsumo.message);
        return {
          ok: false,
          message: "Não foi possível devolver o consumo de save à versão. Avise o suporte.",
        };
      }
    }

    // 3. Os BVs continuam com `item_versao_id` — o envio só acrescentou a
    //    ponta da cópia. Basta soltá-la.
    const { error: errBv } = await supabase
      .from("itens_bv")
      .update({ job_item_orcado_id: null })
      .eq("tenant_id", session.activeTenant.id)
      .in("job_item_orcado_id", idsCopias)
      .not("item_versao_id", "is", null);

    if (errBv) {
      console.error("[cancelar_envio.bv]", errBv.message);
      return { ok: false, message: "Não foi possível devolver os BVs à versão. Avise o suporte." };
    }
  }

  // 4. Job cancelado. O motivo da rejeição, se houver, fica — é histórico.
  //    Pelo "Cancelar aprovação" da devolução (decisão 128), o código fica
  //    reservado para o próximo envio, no mesmo update.
  const { error: errJob } = await supabase
    .from("jobs")
    .update(
      opcoes.reservarCodigo
        ? { status: "cancelado", codigo_reservado: true }
        : { status: "cancelado" },
    )
    .eq("id", job.id)
    .eq("tenant_id", session.activeTenant.id)
    .in("status", ["aguardando_abertura", "rejeitado_financeiro"]);

  if (errJob) {
    console.error("[cancelar_envio.job]", errJob.message);
    return { ok: false, message: "Não foi possível cancelar o envio." };
  }

  // 5. Orçamento volta a `aprovado`. Só de `job_criado`: se alguém já
  //    mexeu no status por outro caminho, não sobrescreve.
  const { error: errOrc } = await supabase
    .from("orcamentos")
    .update({ status: "aprovado" })
    .eq("id", job.orcamento_id)
    .eq("tenant_id", session.activeTenant.id)
    .eq("status", "job_criado");

  if (errOrc) {
    console.error("[cancelar_envio.orcamento]", errOrc.message);
    return {
      ok: false,
      message:
        "Envio cancelado, mas o orçamento não voltou a aprovado. Verifique manualmente.",
    };
  }

  await logAuditEvent({
    acao: "job.envio_abertura_cancelado",
    tenantId: session.activeTenant.id,
    entidadeTipo: "job",
    entidadeId: job.id,
    metadata: {
      codigo: job.codigo,
      status_anterior: job.status,
      orcamento_id: job.orcamento_id,
      versao_id: job.versao_orcamento_aprovada_id,
      qtd_saves_devolvidos: savesDevolvidos,
      codigo_reservado: opcoes.reservarCodigo,
    },
  });

  revalidatePath(
    `/orcamentos/${job.projeto_id}/${job.orcamento_id}/versoes/${job.versao_orcamento_aprovada_id}`,
  );
  revalidatePath(`/orcamentos/${job.projeto_id}/${job.orcamento_id}`);
  revalidatePath(`/orcamentos/${job.projeto_id}`);
  revalidatePath(`/jobs/${job.id}`);
  revalidatePath("/jobs");
  revalidatePath("/financeiro");
  revalidatePath("/financeiro/abertura-de-job");

  return { ok: true };
}
