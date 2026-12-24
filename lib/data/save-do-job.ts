/**
 * As peças do save de um job que servem a mais de uma gravação: o pop-up e o
 * lote da coluna Save (`save-errata-actions.ts`) e, desde a decisão 359, a
 * errata que leva o save definido na mesma edição (`actions-errata.ts`).
 *
 * Saíram de `save-errata-actions.ts` sem mudança: arquivo `"use server"` só
 * exporta Server Action, e estas funções não são.
 */

import type { createClient } from "@/lib/supabase/server";
import {
  MENSAGEM_CONSUMO_JA_ENVIADO,
  MENSAGEM_CONSUMO_JA_FATURADO_PELO_FINANCEIRO,
  jobJaEnviadoParaFaturamento,
  mensagemConsumoMesJaEnviado,
  mesesEnviadosDoJob,
} from "@/lib/data/envio-faturamento";
import type { BaseDosEspelhos } from "@/lib/data/espelhos-do-job";
import { nomeDoMes } from "@/lib/calculos/meses-trimestre";
import type { VersaoTotais } from "@/lib/calculos/versao-totais";
import type { JobStatus, OrigemDeSave } from "@/lib/types";

type Supabase = ReturnType<typeof createClient>;

const dinheiro = (n: number) => Number(n.toFixed(2));

/** Os números antes → depois que o pop-up de aprovação mostra (`p_numeros`
 *  das RPCs). */
export interface NumerosDoPedido {
  valor_job_antes: number;
  valor_job_depois: number;
  faturamento_previsto_antes: number;
  faturamento_previsto_depois: number;
}

/** A errata de save que as RPCs gravam (`p_errata`). */
export interface ErrataDeSave extends NumerosDoPedido {
  titulo: string;
  custo_orcado_antes: number;
  custo_orcado_depois: number;
}

export function numerosDe(antes: VersaoTotais, depois: VersaoTotais): NumerosDoPedido {
  return {
    valor_job_antes: dinheiro(antes.valorJob),
    valor_job_depois: dinheiro(depois.valorJob),
    faturamento_previsto_antes: dinheiro(antes.faturamentoPrevisto),
    faturamento_previsto_depois: dinheiro(depois.faturamentoPrevisto),
  };
}

export function errataDe(
  titulo: string,
  antes: VersaoTotais,
  depois: VersaoTotais,
): ErrataDeSave {
  return {
    titulo,
    custo_orcado_antes: dinheiro(antes.subtotalGeral),
    custo_orcado_depois: dinheiro(depois.subtotalGeral),
    ...numerosDe(antes, depois),
  };
}

/** O save só muda com o job aberto (decisão 099): gerar até o envio para
 *  encerramento, consumir até o envio para faturamento (porta abaixo). */
export function jobAceitaSave(status: JobStatus): boolean {
  return status === "aberto" || status === "em_producao";
}

export function mensagemJobNaoMudaSave(status: JobStatus): string {
  switch (status) {
    case "encerrado":
    case "finalizado":
      return "Job enviado para encerramento não muda o save: os números dele estão congelados.";
    case "cancelado":
      return "Job cancelado não muda o save.";
    default:
      // Pré-abertura: o pop-up de save é só leitura até o financeiro abrir
      // o job (decisão 099, §18); o save do orçamento segue com a abertura.
      return "O save deste job só muda depois que o financeiro abrir o job. Até lá, o pop-up de save é só leitura.";
  }
}

/**
 * A porta do CONSUMO (decisão 099, §14): consumir, editar o consumo e
 * retirá-lo ficam fechados depois do envio para faturamento — no modelo
 * mensal, só no mês da linha. Gerar save não passa por aqui: vale até o
 * envio para encerramento. Devolve a mensagem de recusa, ou `null`.
 */
export async function portaDoConsumo(
  supabase: Supabase,
  tenantId: string,
  jobId: string,
  base: BaseDosEspelhos,
  grupoId: string | null,
): Promise<string | null> {
  if (base.modeloPlanilha !== "mensal") {
    // Decisão 265: a nota do Novo faturamento fecha a porta como o envio.
    const porta = await jobJaEnviadoParaFaturamento(supabase, jobId, tenantId);
    return porta === "financeiro"
      ? MENSAGEM_CONSUMO_JA_FATURADO_PELO_FINANCEIRO
      : porta
        ? MENSAGEM_CONSUMO_JA_ENVIADO
        : null;
  }

  const falhou =
    "Não foi possível conferir os meses enviados para faturamento. Tente de novo.";
  let enviados: Set<string>;
  try {
    enviados = await mesesEnviadosDoJob(supabase, jobId, tenantId);
  } catch {
    return falhou;
  }
  if (enviados.size === 0 || !grupoId) return null;

  const { data: grupo, error: grupoErr } = await supabase
    .from("versoes_orcamento_grupos")
    .select("mes_id")
    .eq("id", grupoId)
    .eq("tenant_id", tenantId)
    .maybeSingle<{ mes_id: string | null }>();
  // Sem saber o mês da linha, trava: é o lado seguro da porta.
  if (grupoErr) return falhou;
  if (!grupo?.mes_id) return null;

  const { data: mes, error: mesErr } = await supabase
    .from("versoes_orcamento_meses")
    .select("mes")
    .eq("id", grupo.mes_id)
    .eq("tenant_id", tenantId)
    .maybeSingle<{ mes: string }>();
  if (mesErr) return falhou;
  if (mes && enviados.has(mes.mes)) {
    return mensagemConsumoMesJaEnviado([nomeDoMes(mes.mes)]);
  }
  return null;
}

/**
 * As origens de um consumo têm de ser jobs do MESMO TENANT e do MESMO
 * CLIENTE (`jobs.cliente_id`, decisão 215) do job que consome (decisão 099,
 * 22/09/2026). A tela só oferece os saldos do cliente, mas a action chamada
 * direto aceitava qualquer origem — e o banco confere o saldo, não o
 * cliente. Uma consulta só: o job e as origens, com o cliente de cada um.
 * A leitura de `jobs` passa pela mesma RLS da lista de saldos
 * (`vw_saves_por_job` é `security_invoker`): origem que o usuário não
 * enxerga não estava na lista e é recusada. Devolve a mensagem de recusa,
 * ou `null`.
 */
export async function conferirOrigensDoCliente(
  supabase: Supabase,
  tenantId: string,
  jobId: string,
  origens: OrigemDeSave[],
): Promise<string | null> {
  if (origens.length === 0) return null;
  const idsJobs = origens.map((o) => o.job_origem_id).filter((v): v is string => Boolean(v));
  const idsAvulsos = origens.map((o) => o.save_avulso_id).filter((v): v is string => Boolean(v));
  const ids = [...new Set([jobId, ...idsJobs])];
  // O save avulso (decisão 247) também é do cliente: a mesma conferência.
  const [{ data, error }, avulsosRes] = await Promise.all([
    supabase.from("jobs").select("id, cliente_id").eq("tenant_id", tenantId).in("id", ids),
    idsAvulsos.length
      ? supabase.from("saves_avulsos").select("id, cliente_id").eq("tenant_id", tenantId).in("id", idsAvulsos)
      : Promise.resolve({ data: [] as { id: string; cliente_id: string | null }[], error: null }),
  ]);
  if (error || avulsosRes.error) {
    console.error("[save.origens.cliente]", (error ?? avulsosRes.error)?.message);
    return "Não foi possível conferir os jobs de origem do consumo. Tente de novo.";
  }
  const clienteDe = new Map<string, string | null>();
  for (const j of (data ?? []) as unknown as {
    id: string;
    cliente_id: string | null;
  }[]) {
    clienteDe.set(j.id, j.cliente_id ?? null);
  }
  const clienteDoJob = clienteDe.get(jobId) ?? null;
  if (!clienteDoJob) {
    return "Não foi possível conferir o cliente deste job. Tente de novo.";
  }
  for (const a of (avulsosRes.data ?? []) as { id: string; cliente_id: string | null }[]) {
    clienteDe.set(a.id, a.cliente_id ?? null);
  }
  for (const o of origens) {
    const id = o.save_avulso_id ?? o.job_origem_id ?? "";
    if (!clienteDe.has(id)) {
      return o.save_avulso_id
        ? "O save avulso do consumo não foi encontrado."
        : "Um dos jobs de origem do consumo não foi encontrado.";
    }
    if (clienteDe.get(id) !== clienteDoJob) {
      return "O consumo de save só pode usar saldo do mesmo cliente deste job.";
    }
  }
  return null;
}
