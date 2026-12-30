/**
 * Decisão 370: a leitura da entrada da Conciliação. As contas e os saldos são
 * os do hub (decisões 091 e 290); o que falta conciliar, o saldo informado e o
 * fechamento vêm somados do banco (`conciliacao_entrada_das_contas`), uma linha
 * por conta.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { carregarHub } from "./hub-dados";
import type { ContaDaEntrada } from "./entrada-regras";

type Cru = {
  conta_id: string;
  fechada_ate: string | null;
  a_conciliar: number;
  informado_data: string | null;
  informado_valor: number | string | null;
  informado_sistema: number | string | null;
  informado_a_conciliar: number | null;
  aplicacao_no_extrato: { ate: string; banco: number | string; sistema: number | string } | null;
};

export async function carregarEntrada(supabase: SupabaseClient, tenantId: string): Promise<{ contas: ContaDaEntrada[]; erro: string | null }> {
  const [hub, resumoRes, principais, pontesRes] = await Promise.all([
    carregarHub(supabase, tenantId, "mes"),
    supabase.rpc("conciliacao_entrada_das_contas", { p_tenant_id: tenantId }),
    carregarPrincipais(supabase, tenantId),
    supabase.from("contas_bancarias").select("id").eq("tenant_id", tenantId).eq("controla_por_carga", true),
  ]);
  if (resumoRes.error) console.error("[conciliacao.entrada]", resumoRes.error.message);
  if (pontesRes.error) console.error("[conciliacao.entrada.pontes]", pontesRes.error.message);
  const porConta = new Map(((resumoRes.data ?? []) as Cru[]).map((r) => [r.conta_id, r]));
  const pontes = new Set(((pontesRes.data ?? []) as Array<{ id: string }>).map((c) => c.id));

  return {
    contas: hub.contas.map((c) => {
      const r = porConta.get(c.id);
      const x = r?.aplicacao_no_extrato;
      return {
        ...c,
        fechadaAte: r?.fechada_ate ?? null,
        aConciliar: r?.a_conciliar ?? 0,
        informado: r?.informado_data
          ? {
              data: r.informado_data,
              valor: Number(r.informado_valor),
              sistema: Number(r.informado_sistema),
              aConciliar: r.informado_a_conciliar ?? 0,
            }
          : null,
        aplicacaoNoExtrato: x ? { ate: x.ate, banco: Number(x.banco), sistema: Number(x.sistema) } : null,
        principal: principais.get(c.id) ?? null,
        ponte: pontes.has(c.id),
      };
    }),
    // Sem esta leitura, toda conta pareceria em dia.
    erro: resumoRes.error ? "Não foi possível ler as pendências das contas. Recarregue a página." : null,
  };
}

/** As contas mais usadas: a de pagamentos e a de recebimentos do grupo. */
export async function carregarPrincipais(supabase: SupabaseClient, tenantId: string): Promise<Map<string, number>> {
  const { data, error } = await supabase
    .from("movimentacao_contas_padrao")
    .select("conta_saida_id, conta_entrada_id")
    .eq("tenant_id", tenantId)
    .maybeSingle<{ conta_saida_id: string | null; conta_entrada_id: string | null }>();
  if (error) console.error("[conciliacao.principais]", error.message);
  const mapa = new Map<string, number>();
  if (data?.conta_entrada_id) mapa.set(data.conta_entrada_id, 2);
  if (data?.conta_saida_id) mapa.set(data.conta_saida_id, 1);
  return mapa;
}
