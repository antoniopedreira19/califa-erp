import { configDaPlanilha } from "@/app/(app)/_planilha/modelo-planilha";
import { notFound, redirect } from "next/navigation";
import { Lock, Table2 } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type {
  Categoria,
  ItemBv,
  ItemPlanilhaJob,
  JobGrupo,
  JobItemRealizado,
  VersaoOrcamentoGrupo,
} from "@/lib/types";
import { saveDoJob } from "@/lib/data/saves";
import { PlanilhaConferencia } from "./planilha-conferencia";
import { mesesDaVersaoQuery } from "@/lib/data/meses-versao";
import { rotuloMesCurto } from "@/lib/calculos/meses-trimestre";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";
import { SELECT_PARAMETROS_DO_JOB, comParametrosDoJob } from "@/lib/data/parametros-do-job";
import { modeloDoOrcamentoEmbutido } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * Item 03 do protótipo "Abertura de Job — Financeiro": a planilha interna
 * do job, em leitura, DENTRO do fluxo de abertura — quem confere volta
 * para o formulário sem perder o caminho.
 *
 * É a mesma planilha da aba Planilha Interna do job (mesmos componentes,
 * mesmos agrupamentos, tipos, colunas e totais), com as ações desligadas
 * (`podeAcoes` em `false`) — e, desde 21/08/2026, com a chave Bruto ⇄
 * Líquido, porque é AQUI que o planejado congela: o financeiro precisa
 * ver o custo sem a comissão antes de assinar embaixo.
 */
export default async function PlanilhaDaAberturaPage({
  params,
}: {
  params: { jobId: string };
}) {
  const session = await requireSession();
  if (
    session.activeRole !== "administrador" &&
    session.activeRole !== "financeiro"
  ) {
    redirect("/home?reason=sem_permissao_financeira");
  }

  const supabase = createClient();

  const { data: raw, error } = await supabase
    .from("jobs")
    .select(
      "id, codigo, nome, status, empresa_id, responsavel_id, versao_orcamento_aprovada_id, " +
        // Os quatro últimos e o embed da categoria do ORÇAMENTO são da cadeia
      // internacional (decisão 072): é a categoria do orçamento, e não a do
      // job, que decide como este fechamento soma.
      "versao:versoes_orcamento!versao_orcamento_aprovada_id(id, numero_versao, moeda, percentual_honorarios, percentual_imposto, percentual_int_taxes, int_transaction_costs, moeda_estrangeira, cambio_compra), " +
        // O serviço do orçamento diz se o job é Interno, que não tem
        // coluna Save nem alça (decisão 105).
        "orcamento:orcamentos(planilha_midia, categoria:categorias_dominio!categoria_id(modelo_planilha), servico:categorias_dominio!servico_id(investimento_interno)), " +
        // O nome do cliente é do pop-up de save: os textos dele falam do
        // crédito "de {cliente}", e sem o nome diziam "do cliente"
        // (decisão 099, revisão de 22/09/2026).
        "cliente_id, cliente:clientes!jobs_cliente_id_fkey(nome_fantasia), " +
        // Os parâmetros do job, quando o financeiro os alterou (decisão 224).
        SELECT_PARAMETROS_DO_JOB,
    )
    .eq("id", params.jobId)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();

  if (error) console.error("[abertura-job.planilha]", error.message);
  if (!raw) notFound();

  // Job que já saiu da fila tem a planilha na página dele — esta rota
  // existe só como passo do fluxo de abertura. A página dele é a do
  // FINANCEIRO (decisão 099, item 20): até 22/09/2026 o desvio ia para
  // `/jobs`, e tirava quem conferia do módulo. Devolvido e cancelado não
  // têm página no financeiro: voltam para a fila.
  const statusDoJob = (raw as any).status as string;
  if (statusDoJob !== "aguardando_abertura") {
    redirect(
      statusDoJob === "rejeitado_financeiro" || statusDoJob === "cancelado"
        ? "/financeiro/abertura-de-job?aba=aguardando"
        : `/financeiro/jobs/${params.jobId}?aba=planilha`,
    );
  }

  const versao = comParametrosDoJob((raw as any).versao, (raw as any).parametros);
  // Qual fechamento este job usa. Sai da categoria do ORÇAMENTO, nunca da
  // do job (decisão 072) — e é a MESMA função que a tela da versão e a
  // abertura usam, para as três não se lerem diferente.
  // Decisão 300: o modelo efetivo — a planilha escolhida na Mídia conta.
  const planilha = configDaPlanilha(
    modeloDoOrcamentoEmbutido((raw as any).orcamento),
    versao ?? {},
  );
  const versaoAprovadaId = (raw as any).versao_orcamento_aprovada_id as string;

  const [gruposRes, itensRes, realizadosRes, categoriasRes, bvsRes, mesesRes] =
    await Promise.all([
    // Os agrupamentos do JOB (decisão 162), como na aba do job: a errata
    // renomeia, cria e tira agrupamento. O removido não aparece.
    supabase
      .from("jobs_grupos")
      .select("*")
      .eq("job_id", params.jobId)
      .eq("tenant_id", session.activeTenant.id)
      .is("removido_em", null)
      .order("ordem", { ascending: true })
      .returns<JobGrupo[]>(),
    // Orçado vem da CÓPIA do job, como na aba do job: a errata altera a
    // cópia e a versão aprovada continua sendo o que o cliente aprovou.
    supabase
      .from("jobs_itens_orcado")
      .select("*")
      .eq("job_id", params.jobId)
      .eq("tenant_id", session.activeTenant.id)
      .order("ordem", { ascending: true }),
    // O realizado já pode ter sido lançado antes da abertura desde
    // 17/08/2026 — se houver, o financeiro precisa vê-lo aqui.
    supabase
      .from("jobs_itens_realizado")
      .select("*")
      .eq("job_id", params.jobId)
      .eq("tenant_id", session.activeTenant.id)
      .returns<JobItemRealizado[]>(),
    supabase
      .from("categorias")
      .select("id, nome")
      .eq("tenant_id", session.activeTenant.id)
      .returns<Pick<Categoria, "id" | "nome">[]>(),
    // O BV nasce no ORÇAMENTO, antes da aprovação — então um job na fila
    // de abertura já pode ter BV lançado. Esta tela o ignorava, e com
    // isso mostrava ao financeiro um planejado com a comissão embutida.
    supabase
      .from("itens_bv")
      .select(
        "id, tenant_id, item_versao_id, job_item_orcado_id, fornecedor_id, valor, prazo_repasse, " +
          "percentual_imposto, situacao, created_by, created_at, updated_at, " +
          "copia:jobs_itens_orcado!inner(job_id)",
      )
      .eq("copia.job_id", params.jobId)
      .eq("tenant_id", session.activeTenant.id)
      .neq("situacao", "cancelado"),
    // Meses da versão aprovada — só o modelo mensal tem (decisão 078).
    mesesDaVersaoQuery(supabase, session.activeTenant.id, versaoAprovadaId),
  ]);

  for (const [rotulo, res] of [
    ["grupos", gruposRes],
    ["itens", itensRes],
    ["realizado", realizadosRes],
    ["categorias", categoriasRes],
    ["bvs", bvsRes],
    ["meses", mesesRes],
  ] as const) {
    if (res.error) {
      console.error(`[abertura-job.planilha.${rotulo}]`, res.error.message);
    }
  }

  // Modelo mensal (decisão 078): a conferência mostra a planilha inteira
  // do trimestre, então cada grupo leva o mês no nome e os grupos seguem a
  // ordem dos meses — como na visão agregada do orçamento.
  const meses = mesesRes.data ?? [];
  const mesDoId = new Map(meses.map((m) => [m.id, m.mes]));
  // No formato que a planilha já conhecia (decisão 162).
  const gruposDoJob: VersaoOrcamentoGrupo[] = (gruposRes.data ?? []).map((g) => ({
    id: g.id,
    tenant_id: g.tenant_id,
    versao_orcamento_id: versaoAprovadaId,
    nome: g.nome,
    ordem: g.ordem,
    mes_id: g.mes_id ?? null,
    meio: null,
    forma_compra: null,
    formato: null,
    created_at: g.created_at,
    updated_at: g.updated_at,
  }));
  const grupos =
    planilha.modeloPlanilha === "mensal" && meses.length > 0
      ? [...gruposDoJob]
          .sort((a, b) => {
            const ma = (a.mes_id && mesDoId.get(a.mes_id)) || "";
            const mb = (b.mes_id && mesDoId.get(b.mes_id)) || "";
            return ma === mb ? a.ordem - b.ordem : ma.localeCompare(mb);
          })
          .map((g) => {
            const mes = g.mes_id ? mesDoId.get(g.mes_id) : undefined;
            return mes ? { ...g, nome: `${g.nome} · ${rotuloMesCurto(mes)}` } : g;
          })
      : gruposDoJob;

  const itens: ItemPlanilhaJob[] = (itensRes.data ?? []).map((it: any) => ({
    id: it.id,
    orcado_id: it.id,
    item_versao_id: it.item_versao_id ?? null,
    linha_vermelha: it.linha_vermelha === true,
    // A abertura vem antes do encerramento: não há pagamento atrasado.
    pagamento_atrasado_id: null,
    // O agrupamento do job (decisão 162), o mesmo da aba do job.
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
    // `null` preservado de propósito: significa "ainda não congelado", e
    // é o que manda a conta calcular a dedução a partir do BV vigente.
    em_save: it.em_save === true,
    save_consumido: Number(it.save_consumido ?? 0),
    // Linha cancelada por errata (decisão 151): fica na planilha com o
    // orçado zerado e o planejado da abertura.
    cancelada_em: it.cancelada_em ?? null,
    // A conferência é da abertura: o orçado de hoje É o da abertura.
    orcado_abertura: null,
    save_depois_da_abertura: false,
    // Decisão 287: a conta e o % retido da linha digital.
    conta_midia: it.conta_midia ?? null,
    percentual_retido: it.percentual_retido === null || it.percentual_retido === undefined ? null : Number(it.percentual_retido),
    bv_liquido_planejado:
      it.bv_liquido_planejado === null || it.bv_liquido_planejado === undefined
        ? null
        : Number(it.bv_liquido_planejado),
  }));

  const realizadosMap = new Map<string, JobItemRealizado>();
  for (const r of (realizadosRes.data ?? []) as any[]) {
    if (!r.job_item_orcado_id) continue;
    realizadosMap.set(r.job_item_orcado_id, {
      ...r,
      valor_unitario_realizado: Number(r.valor_unitario_realizado ?? 0),
      quantidade_realizada: Number(r.quantidade_realizada ?? 0),
      dias_meses_realizado: Number(r.dias_meses_realizado ?? 0),
      total_realizado: Number(r.total_realizado ?? 0),
    } as JobItemRealizado);
  }

  const categoriasMap = new Map<string, string>();
  for (const c of categoriasRes.data ?? []) categoriasMap.set(c.id, c.nome);

  // Objeto, e não Map: só objeto atravessa a fronteira server → client
  // sem cerimônia, e é o formato que a planilha do job já espera.
  const bvsPorItem: Record<string, ItemBv[]> = {};
  for (const linha of (bvsRes.data ?? []) as any[]) {
    const { copia: _joinFiltro, ...bv } = linha;
    if (!bv.job_item_orcado_id) continue;
    (bvsPorItem[bv.job_item_orcado_id] ??= []).push({
      ...bv,
      valor: Number(bv.valor ?? 0),
    });
  }

  const itensPorGrupo = new Map<string, ItemPlanilhaJob[]>();
  for (const g of grupos) itensPorGrupo.set(g.id, []);
  for (const it of itens) itensPorGrupo.get(it.grupo_id)?.push(it);

  // O save da conferência: é aqui que o financeiro entende por que o
  // faturamento previsto e o valor do job vieram diferentes, e por que
  // três linhas estão sem planejado (decisão 028).
  const savePorItem = await saveDoJob(
    supabase,
    session.activeTenant.id,
    (raw as any).id,
    itens.map((i) => ({
      id: i.id,
      orcado_id: i.orcado_id,
      em_save: i.em_save,
      save_consumido: i.save_consumido,
    })),
  );

  return (
    <div className="flex flex-col gap-4 pb-6">
      <div className="flex flex-wrap items-center gap-3">
        <BotaoVoltar reserva={`/financeiro/abertura-de-job/${params.jobId}`} />
        <div className="flex flex-wrap items-center gap-2.5">
          <Table2 className="h-4 w-4 text-california-red" />
          <h1 className="text-base font-bold tracking-tight">
            Planilha interna
          </h1>
          <span className="rounded-md border border-border bg-muted px-2 py-0.5 font-mono text-xs font-bold">
            {(raw as any).codigo}
          </span>
          <span className="text-[13px] text-muted-foreground">
            {(raw as any).nome}
          </span>
        </div>
        <span className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-border bg-white px-3 py-1 text-[11px] font-semibold text-muted-foreground">
          <Lock className="h-3 w-3" />
          Somente leitura
        </span>
      </div>

      <PlanilhaConferencia
        jobId={(raw as any).id}
        jobEmpresaId={(raw as any).empresa_id ?? ""}
        jobResponsavelId={(raw as any).responsavel_id ?? ""}
        grupos={grupos}
        itens={itens}
        itensPorGrupo={itensPorGrupo}
        realizadosMap={realizadosMap}
        categoriasMap={categoriasMap}
        bvsPorItem={bvsPorItem}
        savePorItem={savePorItem}
        interno={
          (raw as any).orcamento?.servico?.investimento_interno === true
        }
        clienteNome={(raw as any).cliente?.nome_fantasia ?? null}
        versaoLabel={`v${versao?.numero_versao ?? 1}`}
        moeda={versao?.moeda ?? "BRL"}
        percentualHonorarios={Number(versao?.percentual_honorarios ?? 0)}
        percentualImposto={Number(versao?.percentual_imposto ?? 0)}
        modeloPlanilha={planilha.modeloPlanilha}
        internacional={planilha.internacional}
        moedaEstrangeira={planilha.moedaEstrangeira}
      />
    </div>
  );
}
