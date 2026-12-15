import { createClient } from "@/lib/supabase/server";
import { todasAsLinhas } from "@/lib/supabase/todas-as-linhas";
import { saldoEmContas } from "@/lib/data/saldo-em-contas";
import { totalBaixado } from "@/lib/data/baixas-do-documento";
import { montarResumo, type ResumoDoFinanceiro, type TituloDoResumo } from "@/lib/financeiro/resumo";
import { nomeDoJobNoFinanceiro } from "@/lib/types";
import { GRUPO_DA_FATURA, SEM_GRUPO } from "./titulos-da-lista";

/**
 * Os dados do Resumo da Central (decisão 315): só o que está em aberto, pelo
 * que falta. Os mesmos títulos das abas Títulos a Pagar (`montarTitulosAPagar`,
 * sem o que já está numa fatura de cartão) e Títulos a Receber
 * (`montarTitulosAReceber`, sem as transferências). Se uma dessas listas
 * ganhar uma origem nova, ela entra aqui também.
 *
 * Qualquer leitura que falhe derruba o Resumo inteiro: um total sem uma das
 * partes pareceria certo.
 */

/** As baixas do documento, embutidas, para o "falta". */
const BAIXAS = (coluna: string) =>
  `baixas:lancamentos_financeiros!${coluna}(valor, ajuste_valor, origem, retencoes:baixas_retencoes(valor))`;

type BaixaLida = {
  valor: number | string;
  ajuste_valor: number | string | null;
  retencoes: Array<{ valor: number | string }> | null;
};

function falta(valor: number | string, baixas: BaixaLida[] | null): number {
  const baixado = totalBaixado(
    (baixas ?? []).map((b) => ({
      movimentado: Number(b.valor),
      ajuste: Number(b.ajuste_valor ?? 0),
      retencoes: (b.retencoes ?? []).map((r) => ({ valor: Number(r.valor) })),
    })),
  );
  return Math.max(0, Math.round((Number(valor) - baixado) * 100) / 100);
}

/** As linhas da resposta, ou o erro com o nome da leitura. */
function linhas<T>(nome: string, res: { data: unknown; error: { message: string } | null }): T[] {
  if (res.error) throw new Error(`${nome}: ${res.error.message}`);
  return (res.data ?? []) as T[];
}

type Plano = { plano_conta_tipo_id: string | null };
type Parcela = { id: string; valor: number | string; data_pagamento: string | null };
type Pessoa = { nome?: string | null; nome_fantasia?: string | null; razao_social: string | null } | null;

export async function carregarResumo(tenantId: string, hoje: string): Promise<ResumoDoFinanceiro> {
  const supabase = createClient();

  const [
    saldo,
    tiposRes,
    ppsRes,
    avulsasRes,
    desembolsosRes,
    devolucoesRes,
    faturasRes,
    notasRes,
    entradasRes,
  ] = await Promise.all([
    saldoEmContas(supabase, tenantId, hoje),
    supabase.from("plano_contas_tipos").select("id, codigo, nome").eq("tenant_id", tenantId),
    todasAsLinhas((de, ate) =>
      supabase
        .from("pedidos_compra_parcelas")
        .select(
          `id, valor, data_pagamento, pp:pedidos_compra!inner(status, plano_conta_tipo_id), ${BAIXAS("pedido_compra_parcela_id")}`,
        )
        .eq("tenant_id", tenantId)
        .is("pago_em", null)
        .is("fatura_cartao_id", null)
        .in("pp.status", ["aprovada", "pago"])
        .eq("baixas.origem", "pp_baixa")
        .order("id")
        .range(de, ate),
    ),
    todasAsLinhas((de, ate) =>
      supabase
        .from("contas_avulsas")
        .select(
          `id, valor, data_pagamento, data_prevista_pagamento, plano_conta_tipo_id, ${BAIXAS("conta_avulsa_id")}`,
        )
        .eq("tenant_id", tenantId)
        .eq("status", "aprovada")
        .is("tipo_entrada", null)
        .is("fatura_cartao_id", null)
        .eq("baixas.origem", "avulsa_baixa")
        .order("id")
        .range(de, ate),
    ),
    supabase
      .from("desembolsos_parcelas")
      .select("id, valor, data_pagamento, desembolso:desembolsos!inner(tenant_id, status)")
      .eq("desembolso.tenant_id", tenantId)
      .in("desembolso.status", ["aprovada", "pago"])
      .is("pago_em", null),
    supabase
      .from("pp_verba_devolucoes")
      .select("id, valor, data_pagamento, pp:pedidos_compra!pedido_compra_id(plano_conta_tipo_id)")
      .eq("tenant_id", tenantId)
      .is("pago_em", null),
    supabase
      .from("faturas_cartao")
      // O cartão embutido com `!inner`, como na lista: a fatura de um cartão
      // que a RLS não mostra fica fora dos dois lados.
      .select("id, valor_cobrado, data_vencimento, cartao:cartoes_credito!inner(id)")
      .eq("tenant_id", tenantId)
      .eq("status", "fechada"),
    todasAsLinhas((de, ate) =>
      supabase
        .from("titulos_receber")
        .select(
          `id, valor, data_vencimento, data_previsao_recebimento,
           faturamento:faturamentos!inner(numero_nf, descricao, cliente_id, fornecedor_id,
             cliente:clientes(nome_fantasia, razao_social), fornecedor:fornecedores(nome, razao_social),
             itens:faturamento_itens(origem_id)),
           ${BAIXAS("titulo_receber_id")}`,
        )
        .eq("tenant_id", tenantId)
        .eq("status", "em_aberto")
        .eq("baixas.origem", "titulo_baixa")
        .order("id")
        .range(de, ate),
    ),
    supabase
      .from("contas_avulsas")
      .select(
        `id, codigo, descricao, valor, data_pagamento, data_prevista_pagamento, cliente_id, fornecedor_id,
         cliente:clientes(nome_fantasia, razao_social), fornecedor:fornecedores(nome, razao_social),
         ${BAIXAS("conta_avulsa_id")}`,
      )
      .eq("tenant_id", tenantId)
      .eq("status", "aprovada")
      .not("tipo_entrada", "is", null)
      .eq("baixas.origem", "avulsa_baixa"),
  ]);

  // --- A pagar -------------------------------------------------------------
  const tipos = linhas<{ id: string; codigo: string; nome: string }>("plano", tiposRes);
  const nomeDoTipo = new Map(tipos.map((t) => [t.id, `${t.codigo} · ${t.nome}`]));
  // Custo de job sem centro gravado é Custo Operacional, como na lista.
  const custoOperacional = tipos.find((t) => t.codigo === "02")?.id ?? null;
  const pagar: TituloDoResumo[] = [];
  function aPagar(id: string, grupoId: string | null, data: string | null, valor: number) {
    if (!data) return;
    pagar.push({
      id,
      grupoId: grupoId ?? SEM_GRUPO,
      grupo:
        grupoId === GRUPO_DA_FATURA
          ? "Fatura de cartão"
          : ((grupoId && nomeDoTipo.get(grupoId)) || "Sem centro de custo"),
      referencia: "",
      vencimento: data,
      previsao: data,
      valor,
    });
  }
  for (const p of linhas<Parcela & { pp: Plano; baixas: BaixaLida[] }>("pps", ppsRes)) {
    aPagar(p.id, p.pp.plano_conta_tipo_id ?? custoOperacional, p.data_pagamento, falta(p.valor, p.baixas));
  }
  for (const a of linhas<Parcela & Plano & { data_prevista_pagamento: string | null; baixas: BaixaLida[] }>(
    "avulsas",
    avulsasRes,
  )) {
    aPagar(a.id, a.plano_conta_tipo_id, a.data_pagamento ?? a.data_prevista_pagamento, falta(a.valor, a.baixas));
  }
  for (const d of linhas<Parcela>("desembolsos", desembolsosRes)) {
    aPagar(d.id, null, d.data_pagamento, Number(d.valor));
  }
  for (const d of linhas<Parcela & { pp: Plano | null }>("devolucoes", devolucoesRes)) {
    aPagar(d.id, d.pp?.plano_conta_tipo_id ?? custoOperacional, d.data_pagamento, -Number(d.valor));
  }
  for (const f of linhas<{ id: string; valor_cobrado: number | string | null; data_vencimento: string }>(
    "faturas",
    faturasRes,
  )) {
    aPagar(f.id, GRUPO_DA_FATURA, f.data_vencimento, Number(f.valor_cobrado ?? 0));
  }

  // --- A receber -----------------------------------------------------------
  const nomeDe = (fornecedor: Pessoa, cliente: Pessoa) =>
    fornecedor?.razao_social ?? fornecedor?.nome ?? cliente?.razao_social ?? cliente?.nome_fantasia ?? "Sem cliente";
  const notas = linhas<{
    id: string;
    valor: number | string;
    data_vencimento: string;
    data_previsao_recebimento: string | null;
    faturamento: {
      numero_nf: string;
      descricao: string;
      cliente_id: string | null;
      fornecedor_id: string | null;
      cliente: Pessoa;
      fornecedor: Pessoa;
      itens: Array<{ origem_id: string | null }> | null;
    };
    baixas: BaixaLida[];
  }>("notas", notasRes);

  // O job só aparece nos atrasos: a segunda leitura é só dos deles.
  const jobsDosAtrasos = [
    ...new Set(
      notas
        .filter((t) => t.data_vencimento < hoje)
        .flatMap((t) => (t.faturamento.itens ?? []).map((i) => i.origem_id))
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const jobsRes = jobsDosAtrasos.length
    ? await supabase
        .from("jobs")
        .select("id, codigo, nome, nome_financeiro")
        .eq("tenant_id", tenantId)
        .in("id", jobsDosAtrasos)
    : { data: [], error: null };
  const nomeDoJob = new Map(
    linhas<{ id: string; codigo: string; nome: string; nome_financeiro: string | null }>("jobs", jobsRes).map((j) => [
      j.id,
      `${j.codigo} ${nomeDoJobNoFinanceiro(j)}`,
    ]),
  );

  const receber: TituloDoResumo[] = notas.map((t) => {
    const f = t.faturamento;
    const jobs = [
      ...new Set(
        (f.itens ?? [])
          .map((i) => (i.origem_id ? nomeDoJob.get(i.origem_id) : undefined))
          .filter((j): j is string => Boolean(j)),
      ),
    ];
    return {
      id: t.id,
      grupoId: f.cliente_id ?? f.fornecedor_id ?? SEM_GRUPO,
      grupo: nomeDe(f.fornecedor, f.cliente),
      referencia: `${jobs.length > 0 ? jobs.join(", ") : f.descricao} · NF ${f.numero_nf}`,
      vencimento: t.data_vencimento,
      previsao: t.data_previsao_recebimento ?? t.data_vencimento,
      valor: falta(t.valor, t.baixas),
    };
  });
  for (const a of linhas<{
    id: string;
    codigo: string | null;
    descricao: string;
    valor: number | string;
    data_pagamento: string | null;
    data_prevista_pagamento: string | null;
    cliente_id: string | null;
    fornecedor_id: string | null;
    cliente: Pessoa;
    fornecedor: Pessoa;
    baixas: BaixaLida[];
  }>("entradas", entradasRes)) {
    const data = a.data_pagamento ?? a.data_prevista_pagamento;
    // O valor a recuperar sem previsão não vence nunca (decisão 290).
    if (!data) continue;
    receber.push({
      id: a.id,
      grupoId: a.cliente_id ?? a.fornecedor_id ?? SEM_GRUPO,
      grupo: nomeDe(a.fornecedor, a.cliente),
      referencia: [a.descricao, a.codigo].filter(Boolean).join(" · "),
      vencimento: a.data_prevista_pagamento ?? data,
      previsao: data,
      valor: falta(a.valor, a.baixas),
    });
  }

  return montarResumo({
    hoje,
    saldoCorrente: saldo.corrente,
    saldoAplicado: saldo.aplicado,
    pagar,
    receber,
  });
}
