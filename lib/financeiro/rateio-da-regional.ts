/**
 * A regional do lançamento avulso vira o rateio que o banco grava (decisão
 * 285; a mesma regra da recorrência, decisão 272).
 *
 * - "td" = Todas, pelo rateio da tabela da empresa (`empresas_rateios_regionais`,
 *   Admin › Rateios regionais — a mesma dos colaboradores com "Usar rateio da
 *   empresa"), no ano vigente ou no último antes dele.
 * - um id = aquela regional, a 100%; precisa ser desta empresa.
 *
 * Devolve `rateio: null` quando nada muda. Diferente da recorrência, o TD
 * escolhido grava sempre a tabela atual: no avulso, o rateio antigo (livre,
 * de antes desta regra) só fica quando o formulário manda "manter".
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";

export type Rateio = Array<{ regional_id: string; percentual: number }>;

export type RateioDaRegional =
  | { ok: true; rateio: Rateio | null }
  | { ok: false; message: string; fieldErrors: { regional: string[] } };

export async function rateioDaRegional(
  supabase: SupabaseClient,
  tenantId: string,
  empresaId: string,
  regional: string,
  atual: Rateio | null,
): Promise<RateioDaRegional> {
  const erro = (message: string): RateioDaRegional => ({ ok: false, message, fieldErrors: { regional: [message] } });
  if (regional === "td") {
    const tabela = await tabelaDoTd(supabase, tenantId, empresaId);
    if (!tabela.ok) return erro(tabela.message);
    if (atual && mesmoRateio(tabela.rateio, atual)) return { ok: true, rateio: null };
    return { ok: true, rateio: tabela.rateio };
  }
  const { data: reg } = await supabase
    .from("regionais")
    .select("id, empresa_id, ativo")
    .eq("id", regional)
    .eq("tenant_id", tenantId)
    .maybeSingle<{ id: string; empresa_id: string; ativo: boolean }>();
  if (!reg || reg.empresa_id !== empresaId) return erro("Escolha uma regional desta empresa.");
  if (atual && atual.length === 1 && atual[0].regional_id === regional) return { ok: true, rateio: null };
  return { ok: true, rateio: [{ regional_id: regional, percentual: 100 }] };
}

/** A tabela de TD vigente da empresa, já conferida (soma 100%). */
export async function tabelaDoTd(
  supabase: SupabaseClient,
  tenantId: string,
  empresaId: string,
): Promise<{ ok: true; rateio: Rateio } | { ok: false; message: string }> {
  const ano = Number(hojeEmSaoPauloIso().slice(0, 4));
  const { data, error } = await supabase
    .from("empresas_rateios_regionais")
    .select("ano_vigencia, regional_id, percentual")
    .eq("tenant_id", tenantId)
    .eq("empresa_id", empresaId)
    .lte("ano_vigencia", ano)
    .order("ano_vigencia", { ascending: false });
  if (error) return { ok: false, message: `Falha ao ler a tabela de rateio: ${error.message}` };
  const linhas = (data ?? []) as Array<{ ano_vigencia: number; regional_id: string; percentual: string | number }>;
  const doAno = linhas.filter((l) => l.ano_vigencia === linhas[0]?.ano_vigencia);
  const soma = doAno.reduce((t, l) => t + Number(l.percentual), 0);
  if (!doAno.length || Math.abs(soma - 100) > 0.01) {
    return { ok: false, message: "Esta empresa não tem a tabela de rateio (TD) completa. Escolha uma regional." };
  }
  return { ok: true, rateio: doAno.map((l) => ({ regional_id: l.regional_id, percentual: Number(l.percentual) })) };
}

/** O mesmo conjunto de regionais com os mesmos percentuais (ordem não importa). */
export function mesmoRateio(a: Rateio, b: Rateio): boolean {
  if (a.length !== b.length) return false;
  return a.every((x) => b.some((y) => y.regional_id === x.regional_id && Math.abs(Number(y.percentual) - Number(x.percentual)) < 0.01));
}

/** A tabela de TD vigente de uma empresa, com o nome de cada regional. */
export interface TabelaDoTdComNomes {
  ano: number;
  partes: Array<{ regional_id: string; nome: string; percentual: number }>;
}

/**
 * As tabelas de TD vigentes de todas as empresas do tenant (o ano atual, ou
 * o último antes dele), só as completas (soma 100%). Para o formulário que
 * mostra a opção "Todas (TD)" e o rateio que ela grava.
 */
export async function tabelasDoTd(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<{ ok: true; td: Record<string, TabelaDoTdComNomes> } | { ok: false; message: string }> {
  const ano = Number(hojeEmSaoPauloIso().slice(0, 4));
  const { data, error } = await supabase
    .from("empresas_rateios_regionais")
    .select("empresa_id, ano_vigencia, regional_id, percentual, regional:regionais(nome)")
    .eq("tenant_id", tenantId)
    .lte("ano_vigencia", ano);
  if (error) return { ok: false, message: `Falha ao ler a tabela de rateio: ${error.message}` };
  const td: Record<string, TabelaDoTdComNomes> = {};
  for (const l of (data ?? []) as unknown as Array<{
    empresa_id: string;
    ano_vigencia: number;
    regional_id: string;
    percentual: number | string;
    regional: { nome: string } | null;
  }>) {
    const atual = td[l.empresa_id];
    if (atual && atual.ano > l.ano_vigencia) continue;
    if (!atual || atual.ano < l.ano_vigencia) td[l.empresa_id] = { ano: l.ano_vigencia, partes: [] };
    td[l.empresa_id].partes.push({ regional_id: l.regional_id, nome: l.regional?.nome ?? "—", percentual: Number(l.percentual) });
  }
  for (const [empresa, t] of Object.entries(td)) {
    t.partes.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    if (Math.abs(t.partes.reduce((s, p) => s + p.percentual, 0) - 100) > 0.01) delete td[empresa];
  }
  return { ok: true, td };
}
