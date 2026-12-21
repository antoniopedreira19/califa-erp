import type { SupabaseClient } from "@supabase/supabase-js";
import {
  devolucaoDesfeitaPendente,
  devolucaoPendente,
  numerarDevolucoes,
  type DevolucaoGravada,
} from "@/lib/calculos/devolucao-da-errata";
import type { DevolucaoDaErrata } from "@/lib/types";

/** As colunas da devolução, com o nome de quem devolveu. */
export const SELECT_DEVOLUCAO =
  "id, job_id, errata_id, motivo, devolvida_em, desfez, pronta_id, tirada_do_destaque_em, por:profiles!devolvida_por(nome)";

/**
 * As devoluções de errata de um job (decisão 333): todas, para o card de
 * Erratas, e a que ainda espera a correção, para a faixa da produção.
 *
 * Quase nenhum job tem devolução: a primeira consulta volta vazia e as
 * outras nem saem.
 */
export async function devolucoesDoJob(
  supabase: SupabaseClient,
  tenantId: string,
  jobId: string,
): Promise<{ todas: DevolucaoDaErrata[]; pendente: DevolucaoDaErrata | null }> {
  const { data, error } = await supabase
    .from("jobs_erratas_devolucoes")
    .select(SELECT_DEVOLUCAO)
    .eq("job_id", jobId)
    .eq("tenant_id", tenantId)
    .returns<DevolucaoGravada[]>();
  if (error) console.error("[job.devolucoes]", error.message);
  if (!data || data.length === 0) return { todas: [], pendente: null };

  const [jobRes, fotosRes, erratasRes, savesRes] = await Promise.all([
    supabase
      .from("jobs")
      .select("abertura_em_revisao, data_abertura_financeiro")
      .eq("id", jobId)
      .eq("tenant_id", tenantId)
      .maybeSingle<{ abertura_em_revisao: boolean; data_abertura_financeiro: string | null }>(),
    supabase
      .from("jobs_aberturas")
      .select("registrado_em")
      .eq("job_id", jobId)
      .eq("tenant_id", tenantId)
      .returns<{ registrado_em: string }[]>(),
    supabase
      .from("jobs_erratas")
      .select("id, created_at, desfeita_em")
      .eq("job_id", jobId)
      .eq("tenant_id", tenantId)
      .returns<{ id: string; created_at: string; desfeita_em: string | null }[]>(),
    supabase
      .from("saves_aprovacoes")
      .select("errata_id")
      .eq("job_id", jobId)
      .eq("tenant_id", tenantId)
      .not("errata_id", "is", null)
      .returns<{ errata_id: string }[]>(),
  ]);
  for (const r of [jobRes, fotosRes, erratasRes, savesRes]) {
    if (r.error) console.error("[job.devolucoes.revisao]", r.error.message);
  }

  const fotos = (fotosRes.data ?? []).map((f) => f.registrado_em);
  const todas = numerarDevolucoes(data, fotos);

  // Decisão 338: a devolução que desfez as erratas fica pendente até a
  // Produção registrar a correção (uma errata nova), com o job fora da
  // revisão. Tirada do destaque, sai da faixa (o motivo segue no card).
  const queValem = (erratasRes.data ?? []).filter((e) => e.desfeita_em === null);
  const desfeita = devolucaoDesfeitaPendente(todas, queValem.map((e) => ({ em: e.created_at })));
  if (desfeita) return { todas, pendente: desfeita.tiradaDoDestaqueEm ? null : desfeita };

  if (jobRes.data?.abertura_em_revisao !== true) return { todas, pendente: null };

  // A janela da revisão, como em `revisoesPendentes`: depois da última
  // foto da abertura ou, sem foto, da data de abertura.
  const marcos = (fotos.length > 0 ? fotos : [jobRes.data.data_abertura_financeiro])
    .filter((x): x is string => Boolean(x))
    .map((x) => new Date(x).getTime());
  const desde = marcos.length > 0 ? Math.max(...marcos) : null;
  const deSave = new Set((savesRes.data ?? []).map((s) => s.errata_id));
  const erratas = queValem
    .filter((e) => desde === null || new Date(e.created_at).getTime() > desde)
    .map((e) => ({ errataId: e.id, em: e.created_at, deSave: deSave.has(e.id) }));
  const pendente = devolucaoPendente(erratas, todas);
  return { todas, pendente: pendente?.tiradaDoDestaqueEm ? null : pendente };
}
