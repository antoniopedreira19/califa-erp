import type { createClient } from "@/lib/supabase/server";

export interface SaldoEmContas {
  corrente: number;
  aplicado: number;
}

/**
 * O saldo das contas do tenant no fim do dia `data`, separado em corrente e
 * aplicado, sem as contas de cartão. Vem de `fc_saldos_por_conta`, a função
 * do Fluxo de Caixa: a Home e o Resumo da Central (decisão 315) mostram o
 * mesmo número. Lança o erro em vez de devolver zero, que pareceria certo.
 */
export async function saldoEmContas(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
  data: string,
): Promise<SaldoEmContas> {
  const [contasRes, saldosRes] = await Promise.all([
    supabase
      .from("contas_bancarias")
      .select("id, tipo")
      .eq("tenant_id", tenantId)
      .eq("ativo", true)
      .neq("tipo", "cartao_credito"),
    supabase.rpc("fc_saldos_por_conta", { p_data: data }),
  ]);
  if (contasRes.error) throw new Error(`contas: ${contasRes.error.message}`);
  if (saldosRes.error) throw new Error(`saldos: ${saldosRes.error.message}`);

  const tipoDaConta = new Map(
    ((contasRes.data ?? []) as Array<{ id: string; tipo: string }>).map((c) => [c.id, c.tipo]),
  );
  let corrente = 0;
  let aplicado = 0;
  for (const s of (saldosRes.data ?? []) as Array<{ conta_bancaria_id: string; saldo: number | string }>) {
    const tipo = tipoDaConta.get(s.conta_bancaria_id);
    if (!tipo) continue;
    const centavos = Math.round(Number(s.saldo) * 100);
    if (tipo === "investimento") aplicado += centavos;
    else corrente += centavos;
  }
  return { corrente: corrente / 100, aplicado: aplicado / 100 };
}
