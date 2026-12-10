// A carga de um título avulso (conta avulsa), no servidor: o documento com os
// nomes ligados, o rateio, os anexos, o histórico e as baixas. Serve à página
// do título (`/avulsa/[id]`) e ao pop-up do título na aba Recorrências
// (10/12/2026), que abre o título sem sair da lista. Leituras em paralelo
// (regra de performance). Devolve só dado serializável: o pop-up recebe isto
// de uma Server Action.
import type { createClient } from "@/lib/supabase/server";
import type {
  ContaAvulsa,
  ContaAvulsaAnexo,
  ContaAvulsaHistorico,
  ContaAvulsaStatus,
  FormaPagamento,
  NaturezaLancamento,
} from "@/lib/types";
import {
  SELECT_BAIXA_DO_DOCUMENTO,
  agruparBaixasPorDocumento,
  totalBaixado,
  totalRetido,
} from "@/lib/data/baixas-do-documento";
import type { BaixaDoTitulo } from "@/components/financeiro/baixa-registrada-dialog";

type Supabase = ReturnType<typeof createClient>;

export type HistoricoDoTitulo = ContaAvulsaHistorico & {
  alterado_por_profile: { nome: string } | null;
};

export interface DadosDoTitulo {
  /** O documento no formato do `ContaAvulsaDrawer` (editar). */
  conta: ContaAvulsa;
  empresaNome: string | null;
  fornecedorNome: string | null;
  clienteNome: string | null;
  tipo: { codigo: string; nome: string } | null;
  subtipoNome: string | null;
  pagoPorNome: string | null;
  anexos: ContaAvulsaAnexo[];
  historico: HistoricoDoTitulo[];
  /** Regionais do tenant: o nome no card de rateio e o editor do drawer. */
  regionais: Array<{ id: string; nome: string; ativo: boolean; empresa_id: string }>;
  rateio: Array<{ regional_id: string; percentual: number }>;
  /** Uma ou mais (decisão 125), da mais antiga para a mais nova. */
  baixas: BaixaDoTitulo[];
  baixado: number;
  retido: number;
  falta: number;
  /** Com baixa e ainda faltando: segue "aprovada", mas não se edita nem se
   *  exclui — o que sobra é baixar o restante ou cancelar as baixas. */
  parcial: boolean;
}

export async function carregarTitulo(
  supabase: Supabase,
  tenantId: string,
  id: string,
): Promise<DadosDoTitulo | null> {
  const [contaRes, anexosRes, historicoRes, regionaisRes, rateioRes, baixasRes] = await Promise.all([
    supabase
      .from("contas_avulsas")
      .select(`
        *,
        empresa:empresas(razao_social, nome_fantasia),
        fornecedor:fornecedores(nome, razao_social),
        cliente:clientes(nome_fantasia, razao_social),
        tipo:plano_contas_tipos(codigo, nome),
        subtipo:plano_contas_subtipos(nome),
        pago_por_profile:profiles!pago_por(nome)
      `)
      .eq("id", id)
      .eq("tenant_id", tenantId)
      .maybeSingle(),
    supabase.from("contas_avulsas_anexos").select("*").eq("conta_avulsa_id", id),
    supabase
      .from("contas_avulsas_historico")
      .select("*, alterado_por_profile:profiles!alterado_por(nome)")
      .eq("conta_avulsa_id", id)
      .order("alterado_em", { ascending: false }),
    supabase
      .from("regionais")
      .select("id, nome, ativo, empresa_id")
      .eq("tenant_id", tenantId)
      .order("nome"),
    supabase
      .from("contas_avulsas_regionais")
      .select("regional_id, percentual")
      .eq("conta_avulsa_id", id)
      .eq("tenant_id", tenantId),
    supabase
      .from("lancamentos_financeiros")
      .select(`conta_avulsa_id, ${SELECT_BAIXA_DO_DOCUMENTO}`)
      .eq("conta_avulsa_id", id)
      .eq("origem", "avulsa_baixa"),
  ]);

  if (contaRes.error || !contaRes.data) return null;

  // A conta vem com embeds — cast amplo para acessar os joins.
  const c = contaRes.data as Record<string, unknown> & {
    id: string;
    tenant_id: string;
    empresa_id: string;
    descricao: string;
    valor: string;
    natureza: NaturezaLancamento;
    data_prevista_pagamento: string | null;
    data_pagamento: string | null;
    data_pagamento_primeira: string | null;
    status: ContaAvulsaStatus;
    fornecedor_id: string | null;
    cliente_id: string | null;
    plano_conta_tipo_id: string;
    plano_conta_subtipo_id: string;
    pago_em: string | null;
    pago_por: string | null;
    conta_bancaria_baixa_id: string | null;
    criado_por: string;
    created_at: string;
    updated_at: string;
    empresa: { razao_social: string | null; nome_fantasia: string | null } | null;
    fornecedor: { nome: string; razao_social: string | null } | null;
    cliente: { nome_fantasia: string; razao_social: string | null } | null;
    tipo: { codigo: string; nome: string } | null;
    subtipo: { nome: string } | null;
    pago_por_profile: { nome: string } | null;
  };

  const conta: ContaAvulsa = {
    id: c.id,
    tenant_id: c.tenant_id,
    codigo: (c.codigo as string | null) ?? null,
    empresa_id: c.empresa_id,
    regional_id: c.regional_id as string,
    descricao: c.descricao,
    valor: c.valor,
    natureza: c.natureza,
    data_prevista_pagamento: c.data_prevista_pagamento,
    data_pagamento: c.data_pagamento,
    data_pagamento_primeira: c.data_pagamento_primeira,
    status: c.status,
    fornecedor_id: c.fornecedor_id,
    cliente_id: c.cliente_id,
    colaborador_id: (c.colaborador_id as string | null) ?? null,
    folha_id: (c.folha_id as string | null) ?? null,
    codigo_barras: (c.codigo_barras as string | null) ?? null,
    plano_conta_tipo_id: c.plano_conta_tipo_id,
    plano_conta_subtipo_id: c.plano_conta_subtipo_id,
    pago_em: c.pago_em,
    pago_por: c.pago_por,
    conta_bancaria_baixa_id: c.conta_bancaria_baixa_id,
    recorrente_id: (c.recorrente_id as string | null) ?? null,
    valor_estimado: Boolean((c as { valor_estimado?: boolean }).valor_estimado),
    conta_lancada_em: ((c as { conta_lancada_em?: string | null }).conta_lancada_em as string | null) ?? null,
    forma_pagamento: (c.forma_pagamento as FormaPagamento | null) ?? null,
    cartao_credito_id: (c.cartao_credito_id as string | null) ?? null,
    data_compra: (c.data_compra as string | null) ?? null,
    estorno_de_avulsa_id: (c.estorno_de_avulsa_id as string | null) ?? null,
    parcela_numero: (c.parcela_numero as number | null) ?? 1,
    parcela_total: (c.parcela_total as number | null) ?? 1,
    parcela_de_avulsa_id: (c.parcela_de_avulsa_id as string | null) ?? null,
    tipo_entrada: (c.tipo_entrada as ContaAvulsa["tipo_entrada"]) ?? null,
    conta_bancaria_prevista_id: (c.conta_bancaria_prevista_id as string | null) ?? null,
    competencia: (c.competencia as string | null) ?? null,
    numero_nf: (c.numero_nf as string | null) ?? null,
    criado_por: c.criado_por,
    created_at: c.created_at,
    updated_at: c.updated_at,
  };

  const baixas = agruparBaixasPorDocumento(baixasRes.data, "conta_avulsa_id", new Map()).get(c.id) ?? [];
  const baixado = totalBaixado(baixas);
  const falta = Math.max(0, Math.round((Number(c.valor) - baixado) * 100) / 100);

  return {
    conta,
    empresaNome: c.empresa?.razao_social ?? c.empresa?.nome_fantasia ?? null,
    fornecedorNome: c.fornecedor?.razao_social ?? c.fornecedor?.nome ?? null,
    clienteNome: c.cliente?.razao_social ?? c.cliente?.nome_fantasia ?? null,
    tipo: c.tipo,
    subtipoNome: c.subtipo?.nome ?? null,
    pagoPorNome: c.pago_por_profile?.nome ?? null,
    anexos: (anexosRes.data ?? []) as ContaAvulsaAnexo[],
    historico: (historicoRes.data ?? []) as HistoricoDoTitulo[],
    regionais: (regionaisRes.data ?? []).map((r: { id: string; nome: string; ativo: boolean; empresa_id: string }) => ({
      id: r.id,
      nome: r.nome,
      ativo: r.ativo,
      empresa_id: r.empresa_id,
    })),
    rateio: (rateioRes.data ?? []).map((r: { regional_id: string; percentual: number | string }) => ({
      regional_id: r.regional_id,
      percentual: Number(r.percentual),
    })),
    baixas,
    baixado,
    retido: totalRetido(baixas),
    falta,
    parcial: c.status === "aprovada" && baixas.length > 0 && falta > 0.004,
  };
}
