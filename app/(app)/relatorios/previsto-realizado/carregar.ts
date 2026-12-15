import type { createClient } from "@/lib/supabase/server";
import type { OrcamentoFinanceiroVersao, PlanoNovoSubtipo, PlanoNovoTipo } from "@/lib/types";
import { montarPlano, montarRateio, type LinhaDoAno, type Plano, type Rateio, type ValorDoOrcamento } from "@/lib/relatorios/previsto-realizado";

export type VersaoDaTela = Pick<OrcamentoFinanceiroVersao, "id" | "numero" | "status">;

/**
 * As linhas do ano em colunas: cada texto que se repete (categoria, empresa,
 * regional) vai uma vez só, e a linha leva a posição dele. São umas 2.600
 * linhas por ano; com os uuids por extenso, a página pesaria seis vezes mais.
 */
export type LinhasCompactas = {
  chaves: (string | null)[];
  /** mes, subtipo, tipo, lado (0 entrada, 1 saída), empresa, regional, realizado, realizar, atraso */
  linhas: number[][];
};

export type DadosDoAno = {
  plano: Plano;
  compactas: LinhasCompactas;
  orcamento: ValorDoOrcamento[];
  versoes: VersaoDaTela[];
  versaoId: string | null;
  regionais: { id: string; nome: string; empresa_id: string | null }[];
  rateio: Rateio;
  justificativas: Record<string, string>;
};

function compactar(linhas: LinhaDoAno[]): LinhasCompactas {
  const chaves: (string | null)[] = [];
  const posicao = new Map<string | null, number>();
  const p = (v: string | null) => {
    let i = posicao.get(v);
    if (i === undefined) posicao.set(v, (i = chaves.push(v) - 1));
    return i;
  };
  return {
    chaves,
    linhas: linhas.map((l) => [
      p(l.mes), p(l.subtipo_id), p(l.tipo_id), l.lado === "entrada" ? 0 : 1, p(l.empresa_id), p(l.regional_id),
      l.realizado, l.realizar, l.atraso,
    ]),
  };
}

export async function carregarAno(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
  ano: number,
  versaoPedida: string | null,
): Promise<DadosDoAno | null> {
  const [versoesRes, tiposRes, subtiposRes, regionaisRes, rateiosRes, justificativasRes] = await Promise.all([
    supabase
      .from("orcamento_financeiro_versoes")
      .select("id, numero, status")
      .eq("tenant_id", tenantId)
      .eq("ano", ano)
      .order("numero", { ascending: false })
      .returns<VersaoDaTela[]>(),
    supabase.from("plano_novo_tipos").select("id, codigo, nome").eq("tenant_id", tenantId).returns<Pick<PlanoNovoTipo, "id" | "codigo" | "nome">[]>(),
    supabase
      .from("plano_novo_subtipos")
      .select("id, tipo_id, codigo, nome, subgrupo, natureza")
      .eq("tenant_id", tenantId)
      .eq("ativo", true)
      .returns<Pick<PlanoNovoSubtipo, "id" | "tipo_id" | "codigo" | "nome" | "subgrupo" | "natureza">[]>(),
    supabase.from("regionais").select("id, nome, empresa_id").eq("tenant_id", tenantId).eq("ativo", true).order("nome"),
    supabase.from("empresas_rateios_regionais").select("empresa_id, regional_id, ano_vigencia, percentual").eq("tenant_id", tenantId),
    supabase
      .from("orcamento_financeiro_justificativas")
      .select("mes, subtipo_id, natureza, texto")
      .eq("tenant_id", tenantId)
      .gte("mes", `${ano}-01-01`)
      .lte("mes", `${ano}-12-01`),
  ]);

  const versoes = versoesRes.data ?? [];
  const versaoId = (versoes.find((v) => v.id === versaoPedida) ?? versoes[0])?.id ?? null;
  const { data, error } = await supabase.rpc("previsto_realizado_do_ano", { p_tenant_id: tenantId, p_ano: ano, p_versao_id: versaoId });

  const falha = error ?? versoesRes.error ?? tiposRes.error ?? subtiposRes.error ?? regionaisRes.error ?? rateiosRes.error ?? justificativasRes.error;
  if (falha || !data) {
    console.error("[relatorios.previsto_realizado]", falha?.message ?? "sem dados");
    return null;
  }
  const doAno = data as { linhas: LinhaDoAno[]; valores: ValorDoOrcamento[] };
  const regionais = regionaisRes.data ?? [];
  return {
    plano: montarPlano(tiposRes.data ?? [], subtiposRes.data ?? []),
    compactas: compactar(doAno.linhas),
    orcamento: doAno.valores,
    versoes,
    versaoId,
    regionais,
    rateio: montarRateio(
      (rateiosRes.data ?? []).map((r) => ({ ...r, percentual: Number(r.percentual) })),
      regionais,
      ano,
    ),
    justificativas: Object.fromEntries((justificativasRes.data ?? []).map((j) => [`${j.subtipo_id}|${j.natureza}|${j.mes}`, j.texto as string])),
  };
}
