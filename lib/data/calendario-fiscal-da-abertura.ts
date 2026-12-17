/**
 * O calendário fiscal da abertura do job (decisão 318): o dia do ISS, o dia
 * do PIS/COFINS e os feriados, para a tela dar o vencimento de cada imposto
 * previsto.
 *
 * A previsão não se liga a CNPJ nenhum (Tiago, 15/12/2026): ela só serve ao
 * fluxo de caixa e é substituída pelo título no Faturar, que é quem tem o
 * CNPJ e vai para a apuração. Por isso o ISS usa sempre o dia da matriz em
 * Salvador (dia 5 no cadastro de hoje), lido do cadastro fiscal — se o dia
 * de Salvador mudar lá, a previsão acompanha.
 *
 * Os dias de ISS dos outros CNPJs ativos vêm junto (16/12/2026): são as
 * datas que o financeiro pode escolher para o ISS à mão.
 *
 * Leituras pequenas e em paralelo (docs/PERFORMANCE.md), sem carregar o
 * cadastro fiscal inteiro.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CalendarioFiscal } from "@/lib/calculos/impostos-por-tributo";
import type { RegraDoVencimento } from "@/lib/fiscal/datas";

/** Sem cadastro, o dia de Salvador de hoje. */
const ISS_PADRAO = { dia: 5, regra: "prorroga" as RegraDoVencimento, municipio: "Salvador" };

export async function carregarCalendarioFiscalDaAbertura(
  supabase: SupabaseClient,
  tenantId: string,
  hojeIso: string,
): Promise<CalendarioFiscal> {
  const [estabRes, feriadosRes, paramRes] = await Promise.all([
    supabase
      .from("fiscal_estabelecimentos")
      .select("municipio, papel, iss_dia, iss_regra")
      .eq("tenant_id", tenantId)
      .eq("ativo", true)
      .order("ordem"),
    supabase
      .from("fiscal_feriados")
      .select("data, nome, municipio")
      .eq("tenant_id", tenantId)
      .gte("data", `${hojeIso.slice(0, 4)}-01-01`),
    supabase
      .from("fiscal_parametros")
      .select("valor")
      .eq("tenant_id", tenantId)
      .eq("chave", "pis_cofins_dia")
      .lte("vigencia_inicio", hojeIso)
      .order("vigencia_inicio", { ascending: false })
      .limit(1),
  ]);
  for (const r of [estabRes, feriadosRes, paramRes]) {
    if (r.error) console.error("[abertura.calendario-fiscal]", r.error.message);
  }
  type Estab = { municipio: string; papel: string; iss_dia: number | null; iss_regra: RegraDoVencimento | null };
  const estabs = ((estabRes.data ?? []) as Estab[]).filter((e) => Number(e.iss_dia) > 0);
  const matriz =
    estabs.find((e) => e.papel === "matriz" && e.municipio === ISS_PADRAO.municipio) ?? null;
  const issPossiveis: CalendarioFiscal["issPossiveis"] = [];
  for (const e of estabs) {
    const o = { dia: Number(e.iss_dia), regra: e.iss_regra ?? ("prorroga" as RegraDoVencimento), municipio: e.municipio };
    if (!issPossiveis.some((x) => x.dia === o.dia && x.regra === o.regra && x.municipio === o.municipio)) {
      issPossiveis.push(o);
    }
  }
  const diaPisCofins = Number((paramRes.data?.[0] as { valor: number | string } | undefined)?.valor ?? 25);
  const iss = matriz
    ? { dia: Number(matriz.iss_dia) || ISS_PADRAO.dia, regra: matriz.iss_regra ?? ISS_PADRAO.regra, municipio: matriz.municipio }
    : ISS_PADRAO;
  if (!issPossiveis.some((x) => x.dia === iss.dia && x.municipio === iss.municipio)) issPossiveis.unshift(iss);
  return {
    iss,
    issPossiveis,
    pisCofins: { dia: Number.isFinite(diaPisCofins) && diaPisCofins > 0 ? diaPisCofins : 25, municipio: iss.municipio },
    feriados: ((feriadosRes.data ?? []) as Array<{ data: string; nome: string; municipio: string | null }>).map((f) => ({
      data: f.data,
      nome: f.nome,
      municipio: f.municipio,
    })),
  };
}
