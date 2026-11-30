import { createClient } from "@/lib/supabase/server";
import { calcularTotaisVersao } from "@/lib/calculos/versao-totais";
import { modeloDoOrcamentoEmbutido } from "@/lib/types";
import { configDaPlanilha } from "@/app/(app)/_planilha/modelo-planilha";
import {
  comAContaDaMidia,
  fechamentoDosItens,
  notaDoVeiculo,
  parametrosDaVersao,
  realizadoDaLinhaMidia,
} from "@/lib/calculos/midia-off";
import {
  blocosDoItem,
  realizadoVemDasPPs,
  somarBlocosDosItens,
  type BvParaConta,
} from "@/lib/calculos/bv-planilha";
import {
  jobStatusExibido,
  nomeDoJobNoFinanceiro,
  type CategoriaModeloPlanilha,
  type JobStatus,
  type TipoCusto,
} from "@/lib/types";
import { saveDosJobs } from "@/lib/data/saves";
import type {
  GrupoPlanilhaProjeto,
  ItemPlanilhaProjeto,
  JobPlanilhaProjeto,
} from "./tipos";
import { rotuloMesCurto } from "@/lib/calculos/meses-trimestre";
import { SELECT_PARAMETROS_DO_JOB, comParametrosDoJob } from "@/lib/data/parametros-do-job";

/**
 * Monta a planilha consolidada de um conjunto de jobs — um bloco por job,
 * com Orçado × Planejado × Realizado, pronto para `PlanilhaJobCard` e
 * `ProjetoTotaisCard`.
 *
 * Módulo próprio desde 21/08/2026, quando a visão agregada do projeto
 * ganhou uma versão no financeiro. As duas telas mostram a MESMA planilha
 * — o que muda é o recorte:
 *
 *   produção  — jobs de `jobs.projeto_id`, nome da produção
 *   financeiro — jobs de `jobs.projeto_financeiro_id`, nome do financeiro
 *
 * Quem decide o recorte é quem chama; aqui só chegam os ids. Duas cópias
 * desta montagem divergiriam na primeira errata.
 */
export async function carregarPlanilhasDosJobs(
  tenantId: string,
  jobIds: string[],
  opts: { usarNomeFinanceiro?: boolean } = {},
): Promise<JobPlanilhaProjeto[]> {
  if (jobIds.length === 0) return [];

  const supabase = createClient();

  const { data: jobsRaw, error: jobsErro } = await supabase
    .from("jobs")
    .select(
      "id, codigo, nome, nome_financeiro, status, faturamento_enviado_em, versao_orcamento_aprovada_id, " +
        "responsavel:profiles!responsavel_id(nome), " +
        // Os quatro da cadeia internacional e o modelo da categoria do
        // ORÇAMENTO (decisão 072): cada job do projeto fecha pela sua
        // cadeia, e o consolidado soma os fechamentos.
        // Os dois últimos são as condições da Mídia Off (decisão 167).
        "versao:versoes_orcamento!versao_orcamento_aprovada_id(moeda, percentual_honorarios, percentual_imposto, percentual_int_taxes, int_transaction_costs, moeda_estrangeira, cambio_compra, percentual_veiculo, base_honorarios, comissao_digital_base), " +
          "orcamento:orcamentos(planilha_midia, categoria:categorias_dominio!categoria_id(modelo_planilha)), " +
          // Os parâmetros do job, quando o financeiro os alterou (decisão 224).
          SELECT_PARAMETROS_DO_JOB,
    )
    .eq("tenant_id", tenantId)
    .in("id", jobIds)
    // Ordem de criação, e não a do código: desde a decisão 114 o código
    // começa pela sigla do cliente, e o texto não diz mais a ordem.
    .order("created_at", { ascending: true });

  if (jobsErro) {
    console.error("[planilhas-do-projeto.jobs]", jobsErro.message);
    return [];
  }

  const jobs = ((jobsRaw ?? []) as any[]).map(({ parametros, ...j }) => ({
    ...j,
    versao: comParametrosDoJob(j.versao, parametros),
  }));
  if (jobs.length === 0) return [];

  const versaoIds = jobs.map((j) => j.versao_orcamento_aprovada_id);

  // Orçado vem da CÓPIA de cada job (`jobs_itens_orcado`), não da versão:
  // a errata altera a cópia, e a visão agregada precisa bater com a
  // Planilha Interna do job — a versão aprovada segue congelada.
  const [gruposRes, itensRes, realizadosRes, categoriasRes, bvsRes, mesesRes] =
    await Promise.all([
    // Os agrupamentos de cada JOB (decisão 162): a errata renomeia, cria
    // e tira agrupamento, e a visão agregada mostra o mesmo que a Planilha
    // Interna de cada job.
    supabase
      .from("jobs_grupos")
      .select("id, nome, job_id, ordem, mes_id")
      .eq("tenant_id", tenantId)
      .in("job_id", jobIds)
      .is("removido_em", null)
      .order("ordem", { ascending: true }),
    supabase
      .from("jobs_itens_orcado")
      .select(
        "id, job_id, item_versao_id, grupo_id, job_grupo_id, ordem, item, tipo_custo, categoria_id, " +
          "valor_unitario_orcado, quantidade_orcada, dias_meses_orcado, total_orcado, " +
          "valor_unitario_planejado, quantidade_planejada, dias_meses_planejado, total_planejado, " +
          "bv_liquido_planejado, em_save, save_consumido, conta_midia, percentual_retido",
      )
      .eq("tenant_id", tenantId)
      .in("job_id", jobIds)
      .order("ordem", { ascending: true }),
    supabase
      .from("jobs_itens_realizado")
      .select(
        "job_id, item_id, job_item_orcado_id, valor_unitario_realizado, quantidade_realizada, dias_meses_realizado, total_realizado",
      )
      .eq("tenant_id", tenantId)
      .in("job_id", jobIds),
    supabase.from("categorias").select("id, nome").eq("tenant_id", tenantId),
    // O BV entra na conta desde 21/08/2026. Desde 08/09/2026 (decisão
    // 062) ele desconta o BRUTO e SÓ do realizado, e um item pode ter
    // vários. Chaveado pela CÓPIA do job desde 27/08/2026 — pelo caminho
    // antigo (`!inner` na versão) a linha criada por errata sumia da
    // conta em silêncio.
    supabase
      .from("itens_bv")
      .select(
        "job_item_orcado_id, valor, situacao, copia:jobs_itens_orcado!inner(job_id)",
      )
      .eq("tenant_id", tenantId)
      .in("copia.job_id", jobIds)
      .neq("situacao", "cancelado"),
    // Meses das versões aprovadas (modelo mensal, decisão 078). Vazio
    // quando nenhum job do recorte é de Fee ou Always On.
    supabase
      .from("versoes_orcamento_meses")
      .select("id, mes")
      .eq("tenant_id", tenantId)
      .in("versao_orcamento_id", versaoIds),
  ]);

  if (gruposRes.error) {
    console.error("[planilhas-do-projeto.grupos]", gruposRes.error.message);
  }
  if (itensRes.error) {
    console.error("[planilhas-do-projeto.orcado]", itensRes.error.message);
  }
  if (bvsRes.error) {
    console.error("[planilhas-do-projeto.bvs]", bvsRes.error.message);
  }

  // Lista por cópia: vários BVs no mesmo item somam (decisão 062).
  const bvPorCopia = new Map<string, BvParaConta[]>();
  for (const b of (bvsRes.data ?? []) as any[]) {
    if (!b.job_item_orcado_id) continue;
    const chave = b.job_item_orcado_id as string;
    const lista = bvPorCopia.get(chave);
    const bv = { valor: b.valor, situacao: b.situacao };
    if (lista) lista.push(bv);
    else bvPorCopia.set(chave, [bv]);
  }

  const categoriasMap = new Map<string, string>();
  for (const c of (categoriasRes.data ?? []) as any[]) {
    categoriasMap.set(c.id, c.nome);
  }

  if (mesesRes.error) {
    console.error("[planilhas-do-projeto.meses]", mesesRes.error.message);
  }
  const mesDoId = new Map<string, string>(
    ((mesesRes.data ?? []) as { id: string; mes: string }[]).map((m) => [m.id, m.mes]),
  );

  // Modelo mensal (decisão 078): o bloco do job mostra o trimestre inteiro,
  // então o grupo leva o mês no nome e os grupos seguem a ordem dos meses.
  // Grupo sem mês (os outros modelos) fica como sempre foi.
  const gruposPorJob = new Map<
    string,
    { id: string; nome: string; mes: string; ordem: number }[]
  >();
  for (const g of (gruposRes.data ?? []) as any[]) {
    const mes = g.mes_id ? mesDoId.get(g.mes_id) : undefined;
    const arr = gruposPorJob.get(g.job_id) ?? [];
    arr.push({
      id: g.id,
      nome: mes ? `${g.nome} · ${rotuloMesCurto(mes)}` : g.nome,
      mes: mes ?? "",
      ordem: Number(g.ordem ?? 0),
    });
    gruposPorJob.set(g.job_id, arr);
  }
  for (const arr of gruposPorJob.values()) {
    arr.sort((a, b) =>
      a.mes === b.mes ? a.ordem - b.ordem : a.mes.localeCompare(b.mes),
    );
  }

  const itensPorJob = new Map<string, any[]>();
  for (const it of (itensRes.data ?? []) as any[]) {
    const arr = itensPorJob.get(it.job_id) ?? [];
    arr.push(it);
    itensPorJob.set(it.job_id, arr);
  }

  // Chave pela CÓPIA do job (`jobs_itens_realizado.job_item_orcado_id`),
  // que é única por si — a chave antiga era o item da versão, e por isso
  // precisava do job_id junto para não cruzar jobs de versões diferentes.
  const realizadosPorCopia = new Map<
    string,
    { unit: number; qt: number; dm: number; total: number }
  >();
  for (const r of (realizadosRes.data ?? []) as any[]) {
    if (!r.job_item_orcado_id) continue;
    realizadosPorCopia.set(r.job_item_orcado_id, {
      unit: num(r.valor_unitario_realizado),
      qt: num(r.quantidade_realizada),
      dm: num(r.dias_meses_realizado),
      total: num(r.total_realizado),
    });
  }

  // O save de TODAS as linhas de TODOS os jobs, em três consultas. Em
  // lote de propósito: um `saveDoJob` por bloco custaria três consultas
  // para cada job desta tela, que é justamente a que já custou uma
  // regressão de navegação (`docs/PERFORMANCE.md`).
  const savePorItem = await saveDosJobs(
    supabase,
    tenantId,
    ((itensRes.data ?? []) as any[]).map((it) => ({
      // A tela chaveia a linha pelo id da CÓPIA no job, que é o mesmo id
      // por onde `saves_consumos` aponta — aqui os dois coincidem.
      id: it.id,
      orcado_id: it.id,
      jobId: it.job_id,
      em_save: it.em_save === true,
      save_consumido: num(it.save_consumido),
    })),
  );

  return jobs.map((j) => {
    const itensDoJob = itensPorJob.get(j.id) ?? [];
    // Lida ANTES dos grupos: é ela que transforma o valor do BV em
    // líquido, e cada job tem a sua (a do orçamento aprovado dele).
    const aliquotaDoJob = num(j.versao?.percentual_imposto);
    // Job na fila de abertura não tem realizado nenhum — nem o do orçado
    // nas linhas `A` e `D`. Mesma regra da Planilha Interna.
    const jobAberto =
      j.status !== "aguardando_abertura" && j.status !== "rejeitado_financeiro";
    const gruposDoJob = gruposPorJob.get(j.id) ?? [];
    // O modelo é o do ORÇAMENTO que originou o job (decisão 072): a planilha
    // escolhida no serviço Mídia e, sem ela, a da categoria (decisão 287).
    const modeloPlanilha: CategoriaModeloPlanilha = modeloDoOrcamentoEmbutido(
      (j as { orcamento?: { planilha_midia?: string | null; categoria?: { modelo_planilha?: string } } })
        .orcamento,
    );
    // Mídia Off (decisão 167): na linha, o planejado é a nota do veículo, e
    // o realizado é a nota no A · Direto e as PPs no A · Repasse (Tiago,
    // 13/10/2026). A mídia ainda não tem BV.
    const paramsMidia =
      modeloPlanilha === "midia_off" && j.versao
        ? parametrosDaVersao({
            percentual_honorarios: j.versao.percentual_honorarios ?? 0,
            percentual_imposto: j.versao.percentual_imposto ?? 0,
            base_honorarios: j.versao.base_honorarios ?? null,
            percentual_veiculo: j.versao.percentual_veiculo ?? null,
            comissao_digital_base: j.versao.comissao_digital_base ?? null,
          })
        : null;
    const blocoDe = (bruto: number) => ({
      bruto,
      deducaoBv: 0,
      liquido: bruto,
      bvPendente: false,
    });

    const grupos: GrupoPlanilhaProjeto[] = gruposDoJob.map((g) => {
      const itens: ItemPlanilhaProjeto[] = itensDoJob
        .filter((it) => it.job_grupo_id === g.id)
        .map((it) => {
          const real = realizadosPorCopia.get(it.id);
          const tipo = it.tipo_custo as TipoCusto;
          // Mesma função da Planilha Interna do job: a visão agregada não
          // pode ter uma segunda implementação da conta, ou ela e a tela
          // do job começam a divergir. Em `A` e `D` o realizado é o
          // ORÇADO — eles não geram PP.
          const nacional = blocosDoItem(
            {
              tipo_custo: tipo,
              total_orcado: it.total_orcado,
              total_planejado: it.total_planejado,
              // Sem isto a visão agregada contaria a linha em save na
              // rentabilidade e discordaria da Planilha Interna do job.
              em_save: it.em_save,
            },
            bvPorCopia.get(it.id) ?? [],
            real?.total ?? 0,
            jobAberto,
          );
          const blocos = paramsMidia
            ? {
                ...nacional,
                planejado: blocoDe(notaDoVeiculo(it.total_orcado, paramsMidia)),
                realizado: blocoDe(
                  realizadoDaLinhaMidia(tipo, it.total_orcado, real?.total ?? 0, paramsMidia, jobAberto),
                ),
              }
            : nacional;
          // Linha em save não tem custo: nem PP, nem espelho do orçado.
          const emSave = it.em_save === true;
          const daPP = emSave || realizadoVemDasPPs(tipo) || !jobAberto;
          // Na mídia, a quebra do planejado (e do realizado no A · Direto)
          // é a da nota: o unitário negociado × a parte do veículo.
          const unitNota = paramsMidia
            ? (num(it.valor_unitario_orcado) * paramsMidia.veiculo) / 100
            : 0;
          return {
            id: it.id,
            nome: it.item,
            tipo,
            categoria: it.categoria_id
              ? (categoriasMap.get(it.categoria_id) ?? null)
              : null,
            orcUnit: num(it.valor_unitario_orcado),
            orcQt: num(it.quantidade_orcada),
            orcDm: num(it.dias_meses_orcado),
            orcTotal: num(it.total_orcado),
            orcRentabilidade: blocos.orcadoRentabilidade,
            planUnit: paramsMidia ? unitNota : num(it.valor_unitario_planejado),
            planQt: paramsMidia ? num(it.quantidade_orcada) : num(it.quantidade_planejada),
            planDm: paramsMidia ? num(it.dias_meses_orcado) : num(it.dias_meses_planejado),
            // A quebra do realizado descreve as PPs; em `A` e `D`, que não
            // têm PP, ela espelha o orçado, como na planilha do job.
            realUnit: emSave
              ? 0
              : daPP
                ? (real?.unit ?? 0)
                : paramsMidia
                  ? unitNota
                  : num(it.valor_unitario_orcado),
            realQt: emSave ? 0 : daPP ? (real?.qt ?? 0) : num(it.quantidade_orcada),
            realDm: emSave ? 0 : daPP ? (real?.dm ?? 0) : num(it.dias_meses_orcado),
            planejado: blocos.planejado,
            realizado: blocos.realizado,
            save: savePorItem[it.id],
          };
        });

      const somaDoGrupo = somarBlocosDosItens(
        itens.map((i) => ({
          orcado: i.orcTotal,
          orcadoRentabilidade: i.orcRentabilidade,
          planejado: i.planejado,
          realizado: i.realizado,
        })),
      );

      return {
        id: g.id,
        nome: g.nome,
        itens,
        orcado: somaDoGrupo.orcado,
        orcadoRentabilidade: somaDoGrupo.orcadoRentabilidade,
        planejado: somaDoGrupo.planejado,
        realizado: somaDoGrupo.realizado,
      };
    });

    const percentualHonorarios = num(j.versao?.percentual_honorarios);
    const percentualImposto = num(j.versao?.percentual_imposto);

    // Mesma função da tela da versão e do card de Totais do job: o
    // fechamento do projeto é a soma dos fechamentos, não uma conta nova.
    const totaisNacionais = calcularTotaisVersao(
      itensDoJob.map((it) => ({
        tipo_custo: it.tipo_custo as TipoCusto,
        total_orcado: num(it.total_orcado),
        // Sem os dois campos o fechamento voltaria a ser o de antes do
        // save: `valorJob` cheio e `faturamentoPrevisto` sem o crédito.
        em_save: it.em_save === true,
        save_consumido: num(it.save_consumido),
      })),
      percentualHonorarios,
      percentualImposto,
      configDaPlanilha(modeloPlanilha, j.versao ?? {}).internacional,
    );
    // Mídia Off (decisão 167): o job fecha pela conta da mídia, como no
    // cabeçalho dele.
    const fechamentoMidia = paramsMidia
      ? fechamentoDosItens(
          itensDoJob.map((it) => ({
            tipo_custo: it.tipo_custo,
            total_orcado: it.total_orcado,
            conta_midia: it.conta_midia ?? null,
            percentual_retido: it.percentual_retido ?? null,
          })),
          paramsMidia,
        )
      : null;
    const {
      subtotaisPorTipo,
      subtotalGeral,
      honorarios,
      imposto,
      intTaxes,
      intTransactionCosts,
      faturamentoPrevisto,
      valorJob,
      save: quebraSave,
    } = fechamentoMidia ? comAContaDaMidia(totaisNacionais, fechamentoMidia) : totaisNacionais;

    return {
      id: j.id,
      codigo: j.codigo,
      // No financeiro o bloco leva o nome do financeiro; na produção, o
      // dela. Mesmo contrato de `nome_financeiro` vs `nome`.
      nome: opts.usarNomeFinanceiro ? nomeDoJobNoFinanceiro(j) : j.nome,
      // Só vira selo no card: "Em faturamento" é o aberto com o envio
      // completo (decisão 094).
      status: jobStatusExibido(
        j.status as JobStatus,
        (j.faturamento_enviado_em as string | null) ?? null,
      ),
      modeloPlanilha,
      responsavel: j.responsavel?.nome ?? null,
      moeda: j.versao?.moeda ?? "BRL",
      percentualHonorarios,
      percentualImposto,
      grupos,
      orcado: subtotalGeral,
      ...(() => {
        const soma = somarBlocosDosItens(
          grupos.map((g) => ({
            orcado: g.orcado,
            orcadoRentabilidade: g.orcadoRentabilidade,
            planejado: g.planejado,
            realizado: g.realizado,
          })),
        );
        return {
          orcadoRentabilidade: soma.orcadoRentabilidade,
          planejado: soma.planejado,
          realizado: soma.realizado,
        };
      })(),
      subtotaisPorTipo,
      honorarios,
      imposto,
      intTaxes,
      intTransactionCosts,
      faturamentoPrevisto,
      valorJob,
      save: quebraSave,
      // Uma linha "toca" save quando gera crédito ou é paga por saldo de
      // fora — a mesma regra do `linhaTocaSave` da coluna.
      temSave: itensDoJob.some(
        (it) =>
          it.em_save === true ||
          (savePorItem[it.id]?.origens.length ?? 0) > 0,
      ),
    };
  });
}

function num(v: number | string | null | undefined): number {
  if (v === null || v === undefined) return 0;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}
