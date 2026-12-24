/**
 * O save definido com o "Editar planilha" aberto (decisão 359): vai junto
 * com a errata, na mesma transação (`registrar_errata_com_saves`).
 *
 * Aqui só se confere e monta — quem grava é `registrarErrata`. As contas são
 * as do FINANCEIRO depois da errata (`totaisDoFinanceiro`), como no save em
 * lote (decisão 325): o pedido mostra o que muda se ele for aprovado.
 */
import type { createClient } from "@/lib/supabase/server";
import {
  type LinhaDoEspelho,
  type BaseDosEspelhos,
  totaisDoFinanceiro,
} from "@/lib/data/espelhos-do-job";
import { origensParaOBanco } from "@/lib/data/saves";
import {
  type ErrataDeSave,
  type NumerosDoPedido,
  conferirOrigensDoCliente,
  errataDe,
  numerosDe,
  portaDoConsumo,
} from "@/lib/data/save-do-job";
import { chaveDaNovaNaErrata } from "@/lib/calculos/linha-vermelha-fora-da-errata";
import type { OrigemDeSave } from "@/lib/types";

type Supabase = ReturnType<typeof createClient>;

/** O save de uma linha, como a tela manda. `linha` é o id dela, ou `nova:N`
 *  (a N-ésima linha nova do pedido da errata). */
export type SaveDaErrata =
  | { linha: string; tipo: "gera" }
  | { linha: string; tipo: "consome"; origens: Array<{ jobOrigemId: string; valor: number }> };

interface PedidoDeSave {
  linha: string;
  tipo: "gera" | "consome";
  origens: OrigemDeSave[];
  efeito_valor_job: number;
  efeito_faturamento_previsto: number;
}

/** Um `save_pedir_lote`: os pedidos de um tipo só. */
export interface LoteDaErrata {
  pedidos: PedidoDeSave[];
  numeros: NumerosDoPedido;
  errata: ErrataDeSave;
}

const dinheiro = (n: number) => Number(n.toFixed(2));

export async function montarSavesDaErrata(
  supabase: Supabase,
  tenantId: string,
  jobId: string,
  saves: readonly SaveDaErrata[],
  /** As linhas como a errata as deixa (as novas com a chave `nova-K`). */
  itens: LinhaDoEspelho[],
  base: BaseDosEspelhos,
  canceladas: ReadonlySet<string>,
  vermelhasQueSairam: readonly string[],
): Promise<{ ok: true; lotes: LoteDaErrata[] } | { ok: false; message: string }> {
  const porId = new Map(itens.map((i) => [i.id, i]));
  const alvos: Array<{ item: LinhaDoEspelho; save: SaveDaErrata; origens: OrigemDeSave[] }> = [];
  const vistas = new Set<string>();
  for (const save of saves) {
    const id = chaveDaNovaNaErrata(save.linha, vermelhasQueSairam);
    const item = id ? porId.get(id) : undefined;
    if (!item) return { ok: false, message: "Uma das linhas com save não é deste job. Recarregue a página." };
    if (vistas.has(item.id)) return { ok: false, message: `"${item.item}" veio duas vezes no save.` };
    vistas.add(item.id);
    if (canceladas.has(item.id)) {
      return { ok: false, message: `"${item.item}" está sendo cancelada: não gera nem consome save.` };
    }
    if (item.total_orcado <= 0.005) {
      return { ok: false, message: `"${item.item}" está sem orçado: não gera nem consome save.` };
    }
    let origens: OrigemDeSave[] = [];
    if (save.tipo === "consome") {
      try {
        origens = await origensParaOBanco(supabase, tenantId, save.origens);
      } catch (e) {
        console.error("[errata.saves.origens]", (e as Error).message);
        return { ok: false, message: "Não foi possível conferir as origens do consumo. Tente de novo." };
      }
      const total = origens.reduce((s, o) => s + Number(o.valor), 0);
      if (origens.length === 0) {
        return { ok: false, message: `Informe de qual saldo sai o consumo de "${item.item}".` };
      }
      if (origens.some((o) => o.job_origem_id === jobId)) {
        return { ok: false, message: "Um job não pode consumir o próprio saldo de save." };
      }
      if (total > item.total_orcado + 0.005) {
        return { ok: false, message: `O consumo de "${item.item}" não pode passar do orçado da linha.` };
      }
    }
    alvos.push({ item, save, origens });
  }

  const recusa = await conferirOrigensDoCliente(supabase, tenantId, jobId, alvos.flatMap((a) => a.origens));
  if (recusa) return { ok: false, message: recusa };
  for (const a of alvos) {
    if (a.save.tipo !== "consome") continue;
    // O consumo fecha depois do envio para faturamento (decisão 099, §14).
    const barrado = await portaDoConsumo(supabase, tenantId, jobId, base, a.item.grupo_id);
    if (barrado) return { ok: false, message: `"${a.item.item}": ${barrado}` };
  }

  const antes = totaisDoFinanceiro(itens, base);
  const com = (grupo: typeof alvos) => {
    const mudadas = new Map(
      grupo.map((a): [string, LinhaDoEspelho] => [
        a.item.id,
        a.save.tipo === "gera"
          ? { ...a.item, em_save: true }
          : { ...a.item, save_consumido: a.origens.reduce((s, o) => s + Number(o.valor), 0) },
      ]),
    );
    return totaisDoFinanceiro(itens.map((i) => mudadas.get(i.id) ?? i), base);
  };

  const lotes: LoteDaErrata[] = [];
  for (const tipo of ["gera", "consome"] as const) {
    const grupo = alvos.filter((a) => a.save.tipo === tipo);
    if (grupo.length === 0) continue;
    const depois = com(grupo);
    const n = grupo.length === 1 ? "1 linha" : `${grupo.length} linhas`;
    const comAvulso = grupo.some((a) => a.origens.some((o) => !!o.save_avulso_id));
    lotes.push({
      pedidos: grupo.map((a) => {
        const sozinha = com([a]);
        return {
          linha: a.item.id,
          tipo,
          origens: a.origens,
          efeito_valor_job: dinheiro(sozinha.valorJob - antes.valorJob),
          efeito_faturamento_previsto: dinheiro(sozinha.faturamentoPrevisto - antes.faturamentoPrevisto),
        };
      }),
      numeros: numerosDe(antes, depois),
      errata: errataDe(
        tipo === "gera"
          ? `Save junto da errata: ${n} ${grupo.length === 1 ? "vira" : "viram"} crédito`
          : `Save junto da errata: ${n} ${grupo.length === 1 ? "passa" : "passam"} a ser ${grupo.length === 1 ? "paga" : "pagas"} por saldo de ${comAvulso ? "save" : "outro job"}`,
        antes,
        depois,
      ),
    });
  }
  return { ok: true, lotes };
}
