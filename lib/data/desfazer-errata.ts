/**
 * A leitura do "devolver desfazendo" (decisão 338): as erratas da revisão,
 * as linhas, os agrupamentos e os meses do job, o plano do que volta
 * (`planoDoDesfazer`) e os números do job antes e depois — a mesma conta dos
 * espelhos de todo escritor (`lib/data/espelhos-do-job.ts`).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  motivoParaNaoDesfazer,
  planoDoDesfazer,
  prontaTemConteudo,
  type ErrataParaDesfazer,
  type GrupoParaDesfazer,
  type LinhaParaDesfazer,
  type MesParaDesfazer,
  type PlanoDoDesfazer,
} from "@/lib/calculos/desfazer-errata";
import {
  SELECT_JOB_DOS_ESPELHOS,
  espelhosDe,
  montarBaseDosEspelhos,
  totaisDoFinanceiro,
  type EspelhosDoJob,
  type JobDosEspelhos,
  type LinhaDoEspelho,
} from "@/lib/data/espelhos-do-job";
import { pedidosParaFinanceiroDoJob } from "@/lib/data/saves";
import type { ParametrosGravadosDoJob } from "@/lib/data/parametros-do-job";
import type { TipoCusto } from "@/lib/types";
import {
  linhasSemOsSaves,
  type DivisaoDoSave,
  type LinhaComSave,
} from "@/lib/calculos/desfazer-errata-com-saves";

const SELECT_LINHAS =
  "id, item, job_grupo_id, grupo_id, tipo_custo, total_orcado, valor_unitario_orcado, quantidade_orcada, dias_meses_orcado, " +
  "valor_unitario_planejado, quantidade_planejada, dias_meses_planejado, linha_vermelha, errata_origem_id, cancelada_errata_id, " +
  "em_save, save_consumido, conta_midia, percentual_retido, planejado_antes_save, save_divisao";

interface LinhaLida {
  id: string;
  item: string;
  job_grupo_id: string;
  grupo_id: string | null;
  tipo_custo: TipoCusto;
  total_orcado: number;
  valor_unitario_orcado: number;
  quantidade_orcada: number;
  dias_meses_orcado: number;
  valor_unitario_planejado: number;
  quantidade_planejada: number;
  dias_meses_planejado: number;
  linha_vermelha: boolean;
  errata_origem_id: string | null;
  cancelada_errata_id: string | null;
  em_save: boolean;
  save_consumido: number;
  conta_midia: string | null;
  percentual_retido: number | null;
  planejado_antes_save: LinhaComSave["planejado_antes_save"];
  save_divisao: DivisaoDoSave | null;
}

export interface PreviaDoDesfazer {
  /** A última errata da revisão: a função do banco confere que é a mesma. */
  ultimaErrataId: string;
  plano: PlanoDoDesfazer;
  antes: EspelhosDoJob & { custo: number };
  depois: EspelhosDoJob & { custo: number };
  /** O job com a errata pronta aplicada de novo (sem a linha que virou
   *  vermelha): o "depois" da faixa da pronta. */
  comPronta: EspelhosDoJob & { custo: number };
  /** A descrição da última errata: volta na pronta, para o GP ajustar. */
  descricao: string | null;
  /** Os saves que aguardam e voltam com a errata (decisão 360): a função do
   *  banco confere que são os mesmos. */
  saves: string[];
}

const n = (v: unknown) => Number(v ?? 0);
const r2 = (v: number) => Math.round(v * 100) / 100;

/** O plano e os números, ou o motivo de não dar para desfazer. */
export async function lerPreviaDoDesfazer(
  supabase: SupabaseClient,
  tenantId: string,
  jobId: string,
): Promise<{ ok: true; previa: PreviaDoDesfazer } | { ok: false; message: string }> {
  const [jobRes, fotosRes, erratasRes, savesRes, linhasRes, gruposRes, pedidos] = await Promise.all([
    supabase
      .from("jobs")
      .select(`${SELECT_JOB_DOS_ESPELHOS}, data_abertura_financeiro, abertura_em_revisao`)
      .eq("id", jobId)
      .eq("tenant_id", tenantId)
      .maybeSingle<JobDosEspelhos & { data_abertura_financeiro: string | null; abertura_em_revisao: boolean | null }>(),
    supabase.from("jobs_aberturas").select("registrado_em").eq("job_id", jobId).eq("tenant_id", tenantId),
    supabase
      .from("jobs_erratas")
      .select(
        "id, titulo, created_at, estrutura, parametros, com_importacao, desfeita_em, itens:jobs_erratas_itens(errata_id, job_item_orcado_id, acao, linha_vermelha, item_nome, grupo_nome, tipo_custo_de, valor_unitario_de, quantidade_de, dias_meses_de, valor_unitario_planejado_de, quantidade_planejada_de, dias_meses_planejado_de, total_de, total_para)",
      )
      .eq("job_id", jobId)
      .eq("tenant_id", tenantId)
      .is("desfeita_em", null),
    supabase.from("saves_aprovacoes").select("id, errata_id").eq("job_id", jobId).eq("tenant_id", tenantId).not("errata_id", "is", null),
    supabase
      .from("jobs_itens_orcado")
      .select(SELECT_LINHAS)
      .eq("job_id", jobId)
      .eq("tenant_id", tenantId)
      .order("ordem", { ascending: true })
      .returns<LinhaLida[]>(),
    supabase
      .from("jobs_grupos")
      .select("id, nome, mes_id, criado_na_errata_id, removido_em, removido_na_errata_id")
      .eq("job_id", jobId)
      .eq("tenant_id", tenantId)
      .returns<GrupoParaDesfazer[]>(),
    pedidosParaFinanceiroDoJob(supabase, tenantId, jobId).catch((e: Error) => e),
  ]);
  for (const r of [jobRes, fotosRes, erratasRes, savesRes, linhasRes, gruposRes]) {
    if (r.error) {
      console.error("[desfazer-errata.ler]", r.error.message);
      return { ok: false, message: "Não foi possível ler o job. Tente de novo." };
    }
  }
  if (pedidos instanceof Error) {
    console.error("[desfazer-errata.pedidos]", pedidos.message);
    return { ok: false, message: "Não foi possível ler os pedidos de save do job." };
  }
  const job = jobRes.data;
  if (!job) return { ok: false, message: "Job não encontrado." };
  if (job.abertura_em_revisao !== true) return { ok: false, message: "Este job não tem errata esperando revisão." };

  // A janela da revisão, como na 333.
  const fotos = (fotosRes.data ?? []).map((f) => new Date(f.registrado_em as string).getTime());
  const marco = fotos.length > 0 ? Math.max(...fotos) : job.data_abertura_financeiro ? new Date(job.data_abertura_financeiro).getTime() : null;
  const deSave = new Set((savesRes.data ?? []).map((s) => s.errata_id as string));
  const erratas: ErrataParaDesfazer[] = ((erratasRes.data ?? []) as any[])
    .filter((e) => !deSave.has(e.id) && (marco === null || new Date(e.created_at).getTime() > marco))
    .map((e) => ({
      id: e.id,
      created_at: e.created_at,
      estrutura: Array.isArray(e.estrutura) ? e.estrutura : null,
      parametros: e.parametros && typeof e.parametros === "object" ? e.parametros : null,
      com_importacao: e.com_importacao === true,
      itens: (e.itens ?? []).map((i: any) => ({
        ...i,
        valor_unitario_de: n(i.valor_unitario_de),
        quantidade_de: n(i.quantidade_de),
        dias_meses_de: n(i.dias_meses_de),
        valor_unitario_planejado_de: n(i.valor_unitario_planejado_de),
        quantidade_planejada_de: n(i.quantidade_planejada_de),
        dias_meses_planejado_de: n(i.dias_meses_planejado_de),
        total_de: n(i.total_de),
        total_para: n(i.total_para),
      })),
    }))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  const motivo = motivoParaNaoDesfazer(erratas);
  if (motivo) return { ok: false, message: motivo };
  const ids = erratas.map((e) => e.id);

  // PP das linhas (para a vermelha, o nome da 252 e a prévia) e os meses
  // incluídos pelas erratas.
  const [ppRes, mesesRes] = await Promise.all([
    supabase
      .from("jobs_itens_realizado")
      .select(
        "job_item_orcado_id, pps:pedidos_compra!pedidos_compra_item_realizado_id_fkey(status, valor), a_emitir:pedidos_compra_a_emitir(id), comite:comite_pedidos(id), socio:jobs_custos_do_socio(id)",
      )
      .eq("job_id", jobId)
      .eq("tenant_id", tenantId),
    job.versao_orcamento_aprovada_id
      ? supabase
          .from("versoes_orcamento_meses")
          .select("id, mes, incluido_na_errata_id")
          .eq("versao_orcamento_id", job.versao_orcamento_aprovada_id)
          .in("incluido_na_errata_id", ids)
          .returns<MesParaDesfazer[]>()
      : Promise.resolve({ data: [] as MesParaDesfazer[], error: null }),
  ]);
  if (ppRes.error || mesesRes.error) {
    console.error("[desfazer-errata.pps]", ppRes.error?.message ?? mesesRes.error?.message);
    return { ok: false, message: "Não foi possível ler as PPs do job. Tente de novo." };
  }
  const pp = new Map<string, { tem: boolean; noFinanceiro: boolean; realizado: number }>();
  const comPPQueVale = new Set<string>();
  for (const r of (ppRes.data ?? []) as any[]) {
    const atual = pp.get(r.job_item_orcado_id) ?? { tem: false, noFinanceiro: false, realizado: 0 };
    const pps = (r.pps ?? []) as Array<{ status: string; valor: number }>;
    atual.tem ||= pps.length > 0 || (r.a_emitir ?? []).length > 0 || (r.comite ?? []).length > 0 || (r.socio ?? []).length > 0;
    if (pps.some((p) => p.status !== "cancelada")) comPPQueVale.add(r.job_item_orcado_id);
    atual.noFinanceiro ||= pps.some((p) => p.status !== "gerada" && p.status !== "cancelada");
    atual.realizado += pps.filter((p) => p.status !== "cancelada").reduce((t, p) => t + n(p.valor), 0);
    pp.set(r.job_item_orcado_id, atual);
  }

  // Decisão 360: os saves do job aberto que aguardam voltam junto, antes da
  // errata. O plano e os números saem das linhas já sem eles.
  const voltam = pedidos.filter((p) => p.momento === "job_aberto");
  const errataDoPedido = new Map((savesRes.data ?? []).map((s) => [s.id as string, s.errata_id as string]));
  const criadaEm = new Map(((erratasRes.data ?? []) as any[]).map((e) => [e.id as string, e.created_at as string]));
  const semSaves = linhasSemOsSaves({
    linhas: linhasRes.data ?? [],
    pedidos: voltam.map((p) => ({
      id: p.id,
      jobItemOrcadoId: p.jobItemOrcadoId,
      tipo: p.tipo,
      consumidoAntes: r2(p.origensAntes.reduce((t, o) => t + n(o.valor), 0)),
      errataEm: criadaEm.get(errataDoPedido.get(p.id) ?? "") ?? null,
    })),
    erratas: erratas.map((e) => ({ created_at: e.created_at, linhas: e.itens.map((i) => i.job_item_orcado_id) })),
    comPP: comPPQueVale,
  });
  if (!semSaves.ok) return semSaves;
  const linhasLidas = semSaves.linhas;
  const pedidosQueFicam = pedidos.filter((p) => p.momento !== "job_aberto");

  const linhas: LinhaParaDesfazer[] = linhasLidas.map((l) => ({
    id: l.id,
    item: l.item,
    job_grupo_id: l.job_grupo_id,
    tipo_custo: l.tipo_custo,
    valor_unitario_orcado: n(l.valor_unitario_orcado),
    quantidade_orcada: n(l.quantidade_orcada),
    dias_meses_orcado: n(l.dias_meses_orcado),
    valor_unitario_planejado: n(l.valor_unitario_planejado),
    quantidade_planejada: n(l.quantidade_planejada),
    dias_meses_planejado: n(l.dias_meses_planejado),
    linha_vermelha: l.linha_vermelha === true,
    errata_origem_id: l.errata_origem_id,
    cancelada_errata_id: l.cancelada_errata_id,
    temPP: pp.get(l.id)?.tem ?? false,
    temPPNoFinanceiro: pp.get(l.id)?.noFinanceiro ?? false,
    realizado: r2(pp.get(l.id)?.realizado ?? 0),
  }));

  const plano = planoDoDesfazer({ erratas, linhas, grupos: gruposRes.data ?? [], meses: mesesRes.data ?? [] });

  // Os números: hoje, e com as linhas e os parâmetros de antes.
  const lidaPorId = new Map(linhasLidas.map((l) => [l.id, l]));
  const paraEspelho = (l: LinhaParaDesfazer): LinhaDoEspelho => {
    const lida = lidaPorId.get(l.id)!;
    return {
      id: l.id,
      item: l.item,
      grupo_id: lida.grupo_id,
      tipo_custo: l.tipo_custo,
      total_orcado: r2(l.valor_unitario_orcado * l.quantidade_orcada * l.dias_meses_orcado),
      valor_unitario_orcado: l.valor_unitario_orcado,
      em_save: lida.em_save === true,
      save_consumido: n(lida.save_consumido),
      conta_midia: lida.conta_midia ?? null,
      percentual_retido: lida.percentual_retido === null ? null : n(lida.percentual_retido),
    };
  };
  const baseHoje = montarBaseDosEspelhos(job, linhasLidas as any[], pedidosQueFicam);
  const totaisHoje = totaisDoFinanceiro(linhas.map(paraEspelho), baseHoje);
  const baseDepois = plano.parametros
    ? montarBaseDosEspelhos({ ...job, parametros: plano.parametros as unknown as ParametrosGravadosDoJob }, linhasLidas as any[], pedidosQueFicam)
    : baseHoje;
  const totaisDepois = totaisDoFinanceiro(plano.linhasDepois.map(paraEspelho), baseDepois);
  const totaisDaPronta = totaisDoFinanceiro(plano.linhasDaPronta.map(paraEspelho), baseHoje);
  const ultima = ids[ids.length - 1];
  const titulo = ((erratasRes.data ?? []) as Array<{ id: string; titulo: string | null }>).find((e) => e.id === ultima)?.titulo;

  return {
    ok: true,
    previa: {
      ultimaErrataId: ultima,
      plano,
      antes: { ...espelhosDe(totaisHoje), custo: r2(totaisHoje.subtotalGeral) },
      depois: { ...espelhosDe(totaisDepois), custo: r2(totaisDepois.subtotalGeral) },
      comPronta: { ...espelhosDe(totaisDaPronta), custo: r2(totaisDaPronta.subtotalGeral) },
      descricao: titulo?.trim().slice(0, 500) || null,
      saves: voltam.map((p) => p.id),
    },
  };
}

/** O resumo curto da pronta que volta ("2 linhas alteradas, 1 nova"). */
export function resumoDaPronta(p: PlanoDoDesfazer): string {
  const c = p.pronta;
  const partes: string[] = [];
  const conta = (q: number, um: string, varios: string) => q > 0 && partes.push(`${q} ${q === 1 ? um : varios}`);
  conta(c.alteracoes.length, "linha alterada", "linhas alteradas");
  conta(c.novas.length, "linha nova", "linhas novas");
  conta(c.cancelamentos.length, "linha cancelada", "linhas canceladas");
  conta(c.meses_novos.length, "mês novo", "meses novos");
  if (c.estrutura) partes.push("organização");
  if (c.parametros) partes.push("parâmetros");
  return partes.join(", ");
}

export { prontaTemConteudo };
