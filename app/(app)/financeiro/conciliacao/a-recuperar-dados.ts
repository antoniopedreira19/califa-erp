/**
 * Decisão 290, parte 2: os valores a recuperar em aberto (o pagamento a maior
 * por erro, `pagamentos_a_maior`), para a tabela do dia a dia:
 *
 * - o título a receber de cada um ganha o selo "a recuperar" e a ação
 *   "Encerrar" em Só no sistema;
 * - o título pago a menos de um fornecedor que tem valor a recuperar oferece
 *   "Abater do valor a recuperar";
 * - o título único de uma entrada que é valor a recuperar oferece
 *   "Devolução parcial".
 */

import type { createClient } from "@/lib/supabase/server";

type Supabase = ReturnType<typeof createClient>;

export interface ValorARecuperar {
  /** O recebimento avulso que espera a devolução. */
  avulsaId: string;
  codigo: string | null;
  /** O título pago a mais ("PP-00830"). */
  tituloRef: string;
  origem: "pago_a_mais" | "juros_reclassificados";
  motivo: string;
  /** Quando foi registrado (o dia, em Brasília). */
  em: string;
  valorOriginal: number;
  /** O que ainda falta voltar. */
  saldo: number;
  fornecedorId: string | null;
  fornecedor: string | null;
  /** O fornecedor como o título o mostra (a razão social) e o documento, só dígitos: o abatimento acha o crédito por eles. */
  fornecedorRazao: string | null;
  fornecedorDoc: string | null;
  previsto: string | null;
}

type Linha = {
  recuperar_avulsa_id: string;
  titulo_ref: string;
  origem: "pago_a_mais" | "juros_reclassificados";
  motivo: string;
  valor: number | string;
  created_at: string;
  fornecedor_id: string | null;
  fornecedor: { nome: string | null; razao_social: string | null; cpf_cnpj: string | null } | null;
  recuperar: { codigo: string | null; valor: number | string; status: string; data_prevista_pagamento: string | null } | null;
};

const r2 = (v: number) => Math.round(v * 100) / 100;

export async function carregarValoresARecuperar(supabase: Supabase, tenantId: string): Promise<ValorARecuperar[]> {
  const { data, error } = await supabase
    .from("pagamentos_a_maior")
    .select(
      "recuperar_avulsa_id, titulo_ref, origem, motivo, valor, created_at, fornecedor_id, " +
        "fornecedor:fornecedores(nome, razao_social, cpf_cnpj), " +
        "recuperar:contas_avulsas!pagamentos_a_maior_recuperar_avulsa_id_fkey(codigo, valor, status, data_prevista_pagamento)",
    )
    .eq("tenant_id", tenantId)
    .is("encerrado_em", null)
    .not("recuperar_avulsa_id", "is", null)
    .returns<Linha[]>();
  if (error) {
    console.error("[conciliacao.a_recuperar]", error.message);
    return [];
  }
  const abertos = (data ?? []).filter((l) => l.recuperar && l.recuperar.status === "aprovada");
  if (!abertos.length) return [];
  // O que já voltou: as baixas (devolução ou abatimento) de cada recebimento.
  const { data: baixas, error: erroDasBaixas } = await supabase
    .from("lancamentos_financeiros")
    .select("conta_avulsa_id, valor")
    .eq("tenant_id", tenantId)
    .eq("origem", "avulsa_baixa")
    .in(
      "conta_avulsa_id",
      abertos.map((l) => l.recuperar_avulsa_id),
    )
    .returns<Array<{ conta_avulsa_id: string; valor: number | string }>>();
  if (erroDasBaixas) console.error("[conciliacao.a_recuperar.baixas]", erroDasBaixas.message);
  const voltou = new Map<string, number>();
  for (const b of baixas ?? []) voltou.set(b.conta_avulsa_id, (voltou.get(b.conta_avulsa_id) ?? 0) + Number(b.valor));

  return abertos.map((l) => ({
    avulsaId: l.recuperar_avulsa_id,
    codigo: l.recuperar?.codigo ?? null,
    tituloRef: l.titulo_ref,
    origem: l.origem,
    motivo: l.motivo,
    em: new Date(l.created_at).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }),
    valorOriginal: Number(l.valor),
    saldo: r2(Number(l.recuperar?.valor ?? 0) - (voltou.get(l.recuperar_avulsa_id) ?? 0)),
    fornecedorId: l.fornecedor_id,
    fornecedor: l.fornecedor?.nome ?? null,
    fornecedorRazao: l.fornecedor?.razao_social ?? null,
    fornecedorDoc: (l.fornecedor?.cpf_cnpj ?? "").replace(/\D/g, "") || null,
    previsto: l.recuperar?.data_prevista_pagamento ?? null,
  }));
}
