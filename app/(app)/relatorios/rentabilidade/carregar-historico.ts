import type { SupabaseClient } from "@supabase/supabase-js";
import type { LinhaJobRentabilidade } from "@/lib/types";
import { contasDoJob, type JobDoHistorico } from "@/lib/historico-financeiro/rentabilidade";
import { normalizarTexto } from "@/lib/historico-financeiro/regras";
import { carregarJobsDoAno } from "../rentabilidade-historico/dados";
import type { FiltrosRentabilidade, Trimestre } from "./parse-filtros";

/**
 * Os jobs do histórico na Rentabilidade (08/12/2026): a tela junta os jobs
 * do sistema e os das abas Res. Jobs da planilha, cada job uma vez só. Job
 * da planilha ligado a um job do sistema (`historico_jobs.job_id`) fica de
 * fora: valem os números do sistema. Os outros entram como linhas da mesma
 * forma, com as contas da planilha (`contasDoJob`): a receita, o imposto das
 * notas, o custo e o FEE LÍQUIDO como honorário. No histórico tudo é
 * realizado: o previsto e o realizado são o mesmo número.
 *
 * Só para admin e financeiro, como os relatórios do histórico: a função do
 * banco não devolve nada para os outros papéis.
 */

type Supabase = SupabaseClient;

const TRIMESTRE_DA_PLANILHA: Record<Trimestre, string> = { Q1: "1T", Q2: "2T", Q3: "3T", Q4: "4T" };
const MES_DO_TRIMESTRE: Record<string, string> = { "1T": "01", "2T": "04", "3T": "07", "4T": "10" };

/** O grupo de um job da planilha sem cadastro no sistema: a chave pelo texto. */
export const chaveDoTexto = (tipo: "cliente" | "marca", texto: string) => `planilha-${tipo}:${normalizarTexto(texto)}`;

type Ligacao = {
  chave: string;
  job_id: string | null;
  empresa_id: string | null;
  regional_id: string | null;
  historico_cargas: { created_at: string };
};

async function todas<T>(consulta: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const out: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await consulta(de, de + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

export type HistoricoDaRentabilidade = {
  linhas: LinhaJobRentabilidade[];
  /** O nome de cada chave de grupo que não é cadastro do sistema (cliente ou marca só da planilha). */
  rotulos: Map<string, string>;
};

/**
 * Os jobs do histórico de um ano que não estão no sistema, com os filtros da
 * tela (trimestre pela coluna T da aba, empresa, regional, cliente e marca).
 * `null` quando a leitura falha.
 */
export async function carregarLinhasDoHistorico(
  supabase: Supabase,
  tenantId: string,
  ano: number,
  filtros: Pick<FiltrosRentabilidade, "trimestres" | "empresasIds" | "regionaisIds" | "clientesIds" | "marcasIds">,
  /** As empresas do tenant, para achar a do job pelo nome quando a carga não a ligou. */
  empresas: readonly { id: string; nome_fantasia: string | null; razao_social: string }[],
): Promise<HistoricoDaRentabilidade | null> {
  const porNome = new Map<string, string>();
  for (const e of empresas) {
    for (const n of [e.nome_fantasia, e.razao_social]) if (n) porNome.set(normalizarTexto(n), e.id);
  }
  try {
    const [dados, ligacoes, doSistema] = await Promise.all([
      carregarJobsDoAno(supabase as never, tenantId, ano),
      todas<Ligacao>((de, ate) =>
        supabase
          .from("historico_jobs")
          .select("chave, job_id, empresa_id, regional_id, historico_cargas!inner(created_at, situacao, tipo)")
          .eq("tenant_id", tenantId)
          .eq("ano", ano)
          .eq("historico_cargas.situacao", "ativa")
          .neq("historico_cargas.tipo", "previsao")
          .range(de, ate) as never,
      ),
      // Os jobs que a Rentabilidade do sistema conta (a mesma regra da view), em qualquer período.
      todas<{ id: string }>((de, ate) =>
        supabase
          .from("jobs")
          .select("id")
          .eq("tenant_id", tenantId)
          .not("data_abertura_financeiro", "is", null)
          .not("status", "in", "(cancelado,aguardando_abertura,rejeitado_financeiro)")
          .range(de, ate) as never,
      ),
    ]);
    if (!dados) return null;

    // A ligação de cada chave na carga mais nova, como a função do banco escolhe o job.
    const ligacao = new Map<string, Ligacao>();
    for (const l of [...ligacoes].sort((a, b) => a.historico_cargas.created_at.localeCompare(b.historico_cargas.created_at))) {
      ligacao.set(l.chave, l);
    }
    const noSistema = new Set(doSistema.map((j) => j.id));
    const trimestres = filtros.trimestres.map((t) => TRIMESTRE_DA_PLANILHA[t]);

    const rotulos = new Map<string, string>();
    const linhas: LinhaJobRentabilidade[] = [];
    for (const j of dados.jobs as JobDoHistorico[]) {
      const lig = ligacao.get(j.chave);
      if (lig?.job_id && noSistema.has(lig.job_id)) continue;
      if (trimestres.length > 0 && (!j.trimestre || !trimestres.includes(j.trimestre))) continue;
      const empresaId = lig?.empresa_id ?? porNome.get(normalizarTexto(j.empresa)) ?? null;
      const regionalId = lig?.regional_id ?? null;
      if (filtros.empresasIds.length > 0 && (!empresaId || !filtros.empresasIds.includes(empresaId))) continue;
      if (filtros.regionaisIds.length > 0 && (!regionalId || !filtros.regionaisIds.includes(regionalId))) continue;
      if (filtros.clientesIds.length > 0 && (!j.clienteId || !filtros.clientesIds.includes(j.clienteId))) continue;
      if (filtros.marcasIds.length > 0 && (!j.marcaId || !filtros.marcasIds.includes(j.marcaId))) continue;

      const clienteId = j.clienteId ?? chaveDoTexto("cliente", j.cliente ?? "(sem cliente)");
      if (!j.clienteId) rotulos.set(clienteId, j.cliente ?? "(sem cliente)");
      const marcaId = j.marcaId ?? (j.marca ? chaveDoTexto("marca", j.marca) : null);
      if (marcaId && !j.marcaId) rotulos.set(marcaId, j.marca ?? "(sem marca)");

      const c = contasDoJob(j);
      linhas.push({
        job_id: `historico:${j.chave}`,
        tenant_id: tenantId,
        empresa_id: empresaId ?? "",
        regional_id: regionalId,
        cliente_id: clienteId,
        marca_id: marcaId,
        job_codigo: "",
        job_nome: j.nome,
        data_abertura_financeiro: `${ano}-${MES_DO_TRIMESTRE[j.trimestre ?? "1T"] ?? "01"}-01`,
        faturamento_previsto: c.receita,
        imposto_previsto: c.imposto,
        faturamento_realizado: c.receita,
        imposto_realizado: c.imposto,
        custo_realizado: c.custo,
        bv_realizado: 0,
        // O resultado do histórico é a conta da planilha, com ou sem custo.
        resultado_sem_custo: true,
        save_a_consumir_previsto: 0,
        save_a_consumir_realizado: 0,
        faturamento_previsto_bruto: c.receita,
        faturamento_realizado_bruto: c.receita,
        honorarios_previstos: c.fee,
        origem: "historico",
      });
    }
    return { linhas, rotulos };
  } catch (e) {
    console.error("[relatorios.rentabilidade.historico]", e instanceof Error ? e.message : e);
    return null;
  }
}
