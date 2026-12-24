/**
 * Os saves que a visita à página do job aprova (decisão 360). Módulo comum,
 * sem `"use server"`, como `aprovacao-save.ts`.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { SaveAprovacaoMomento, SaveAprovacaoTipo } from "@/lib/types";
import { pedidosDoEnvioDeSave } from "./aprovacao-save";
import { revisaoPendenteDoJob, type RevisaoDeErrata } from "./dados";
import { escolhaDoLink, type SaveJunto } from "./liberacao-unica";

export interface SavesDaVisita {
  /** O pedido que dá o nome à aprovação. `null`: a visita não aprova save. */
  pedidoId: string | null;
  /** Todos os pedidos que a revisão aprova. */
  ids: string[];
  /** Todos os saves que aguardam, quando o job também tem errata de valores
   *  pendente: os dois se revisam juntos, por qualquer caminho que se entre.
   *  Vazio fora disso. */
  juntos: SaveJunto[];
  /** A revisão, quando já foi lida aqui (a página não lê de novo). */
  revisao: RevisaoDeErrata | null;
}

/**
 * Sem errata pendente vale o link, como sempre foi: `?aprovarSave=<id>`
 * aprova o envio dele. Com errata de valores pendente, todos os saves que
 * aguardam entram na mesma revisão, a menos que o link deixe algum de fora
 * (`nao`, `gera` ou `consome`: a caixa desmarcada no bloco "Saves deste
 * job"). A errata devolvida não junta: ela espera a correção.
 */
export async function lerSavesDaVisita(
  supabase: SupabaseClient,
  tenantId: string,
  jobId: string,
  param: string | undefined,
): Promise<SavesDaVisita> {
  const escolha = escolhaDoLink(param);
  const { data, error } = await supabase
    .from("saves_aprovacoes")
    .select("id, tipo, momento, job:jobs!saves_aprovacoes_job_id_fkey(abertura_em_revisao, data_abertura_financeiro)")
    .eq("job_id", jobId)
    .eq("tenant_id", tenantId)
    .eq("situacao", "aguardando")
    .order("enviado_em", { ascending: true });
  if (error) console.error("[abertura-job.saves-da-visita]", error.message);
  const aguardando = (data ?? []) as unknown as Array<{
    id: string;
    tipo: SaveAprovacaoTipo;
    momento: SaveAprovacaoMomento;
    job: { abertura_em_revisao: boolean | null; data_abertura_financeiro: string | null } | null;
  }>;

  const job = aguardando[0]?.job ?? null;
  const revisao =
    job?.abertura_em_revisao === true
      ? await revisaoPendenteDoJob(jobId, job.data_abertura_financeiro, tenantId)
      : null;
  if (revisao?.podeDevolver) {
    const ids = aguardando
      .filter((p) => escolha === null || p.tipo === escolha)
      .map((p) => p.id);
    const juntos = aguardando.map((p) => ({ pedidoId: p.id, tipo: p.tipo, momento: p.momento }));
    return { pedidoId: ids[0] ?? null, ids, juntos, revisao };
  }

  if (!param || escolha !== null) return { pedidoId: null, ids: [], juntos: [], revisao };
  const envio = await pedidosDoEnvioDeSave(supabase, tenantId, jobId, param);
  return { pedidoId: param, ids: envio.ids, juntos: [], revisao };
}
