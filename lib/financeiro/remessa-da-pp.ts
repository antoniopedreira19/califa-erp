/**
 * A trava da remessa na reversão da PP (decisão 314): as remessas não
 * canceladas em que as parcelas de cada PP estão. O sistema não sabe se o
 * arquivo foi ao banco, então quem reverte confirma que não foi nem será.
 *
 * Testes: node --import tsx --test lib/financeiro/remessa-da-pp.test.ts
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatDiaBr } from "@/lib/formatar-data-hora";

export interface RemessaDaPP {
  /** "PE000044". */
  arquivo: string;
  /** "07/12/2026". */
  gerada_em: string;
}
export type RemessasPorPP = Record<string, RemessaDaPP[]>;

export const codigoDaRemessa = (sequencial: number): string => `PE${String(sequencial).padStart(6, "0")}`;

/** "PE000032 e PE000044". */
export function nomesDosArquivos(remessas: readonly RemessaDaPP[]): string {
  return new Intl.ListFormat("pt-BR", { type: "conjunction" }).format(remessas.map((r) => r.arquivo));
}

/** O motivo da reversão com a confirmação junto: é o que o histórico mostra. */
export function motivoComAConfirmacao(motivo: string, remessas: readonly RemessaDaPP[]): string {
  if (remessas.length === 0) return motivo;
  return `${motivo} (Remessa ${nomesDosArquivos(remessas)}: confirmado que o arquivo não foi nem será enviado ao banco.)`;
}

/** Por PP, da mais antiga para a mais nova; PP fora de remessa não aparece.
 *  Null quando a leitura falha: quem chama não reverte sem saber. */
export async function remessasDasPPs(
  supabase: SupabaseClient,
  tenantId: string,
  ppIds: readonly string[],
): Promise<RemessasPorPP | null> {
  if (ppIds.length === 0) return {};
  const { data: parcelas, error: erroParcelas } = await supabase
    .from("pedidos_compra_parcelas")
    .select("id, pedido_compra_id")
    .eq("tenant_id", tenantId)
    .in("pedido_compra_id", [...ppIds]);
  if (erroParcelas) {
    console.error("[remessa_da_pp.parcelas]", erroParcelas.message);
    return null;
  }
  const ppDaParcela = new Map((parcelas ?? []).map((p) => [p.id as string, p.pedido_compra_id as string]));
  if (ppDaParcela.size === 0) return {};
  const { data: itens, error } = await supabase
    .from("cnab_remessas_itens")
    .select("origem_id, remessa:cnab_remessas!inner(sequencial_arquivo, data_geracao, status)")
    .eq("tenant_id", tenantId)
    .eq("origem_tipo", "pp")
    .in("origem_id", [...ppDaParcela.keys()])
    .neq("remessa.status", "cancelado");
  if (error) {
    console.error("[remessa_da_pp.itens]", error.message);
    return null;
  }
  return agruparPorPP(
    (itens ?? []) as unknown as ItemEmRemessa[],
    ppDaParcela,
  );
}

export interface ItemEmRemessa {
  origem_id: string;
  remessa: { sequencial_arquivo: number; data_geracao: string } | null;
}

export function agruparPorPP(itens: readonly ItemEmRemessa[], ppDaParcela: ReadonlyMap<string, string>): RemessasPorPP {
  const porPP: RemessasPorPP = {};
  const emOrdem = itens
    .filter((i) => i.remessa)
    .sort((a, b) => a.remessa!.sequencial_arquivo - b.remessa!.sequencial_arquivo);
  for (const i of emOrdem) {
    const pp = ppDaParcela.get(i.origem_id);
    if (!pp) continue;
    const arquivo = codigoDaRemessa(i.remessa!.sequencial_arquivo);
    const lista = (porPP[pp] ??= []);
    // Duas parcelas da mesma PP no mesmo arquivo: um aviso só.
    if (!lista.some((r) => r.arquivo === arquivo)) {
      lista.push({ arquivo, gerada_em: formatDiaBr(i.remessa!.data_geracao) });
    }
  }
  return porPP;
}
