import { createClient } from "@/lib/supabase/server";
import { todasAsLinhas } from "@/lib/supabase/todas-as-linhas";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import { fimDoMes, somaDias } from "@/lib/financeiro/planilha-de-titulos";
import type { ResumoDoFinanceiro } from "@/lib/financeiro/resumo";
import { carregarResumo } from "../../financeiro/_resumo/carregar";

/**
 * Os números da Home do Financeiro e do administrador (decisão 320).
 *
 * Saldo, atrasos, previsto do mês e próximos dias saem do Resumo da Central
 * (decisão 315): as duas telas mostram o mesmo número, e a lista que cada
 * card abre soma igual.
 *
 * Leitura que falha derruba o painel inteiro: um card zerado por erro diria
 * "Nada vencido".
 */
export interface DadosDoPainel {
  resumo: ResumoDoFinanceiro;
  pps: { quantidade: number; emLote: number; urgentes: number };
  abertura: { jobs: number; saves: number };
  desembolsos: number;
  faturasDeCartao: number;
  extrato: { pendentes: number; contas: number; ultimaImportacao: string | null };
  faturadoNoMes: { valor: number; notas: number };
  aFaturar: { valor: number; itens: number };
  jobs: { andamento: number; devolvidos: number };
  impostos: { vencendo: number; vencidos: number };
}

/** Os avisos que só o administrador vê: são da operação, não do financeiro. */
export interface AvisosDaOperacao {
  jobsSemEnvio: { quantidade: number; valor: number };
  orcamentosParados: number;
}

type Erro = { message: string } | null;

function contagem(nome: string, res: { count: number | null; error: Erro }): number {
  if (res.error) throw new Error(`${nome}: ${res.error.message}`);
  return res.count ?? 0;
}

function linhas<T>(nome: string, res: { data: unknown; error: Erro }): T[] {
  if (res.error) throw new Error(`${nome}: ${res.error.message}`);
  return (res.data ?? []) as T[];
}

const somar = (valores: Array<number | string | null>) =>
  valores.reduce<number>((s, v) => s + Math.round(Number(v ?? 0) * 100), 0) / 100;

export async function carregarAvisosDaOperacao(tenantId: string): Promise<AvisosDaOperacao> {
  const supabase = createClient();
  const [jobsRes, parados] = await Promise.all([
    // A mesma régua de `pendentesDeEnvioQuery` (Home do GP) e do filtro
    // `/jobs?filtro=faturamento_pendente` que o card abre (decisão 105).
    todasAsLinhas((de, ate) =>
      supabase
        .from("jobs")
        .select("faturamento_previsto")
        .eq("tenant_id", tenantId)
        .in("status", ["aberto", "em_producao", "encerrado"])
        .gt("faturamento_previsto", 0.004)
        .is("faturamento_enviado_em", null)
        .order("id")
        .range(de, ate),
    ),
    // O rascunho fica fora: é edição normal, não abandono.
    supabase
      .from("orcamentos")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .in("status", ["em_revisao", "enviado_cliente"])
      .is("arquivado_em", null)
      .lt("updated_at", somaDias(hojeEmSaoPauloIso(), -15)),
  ]);
  const jobs = linhas<{ faturamento_previsto: number | string }>("jobs_sem_envio", jobsRes);
  return {
    jobsSemEnvio: { quantidade: jobs.length, valor: somar(jobs.map((j) => j.faturamento_previsto)) },
    orcamentosParados: contagem("orcamentos_parados", parados),
  };
}

export async function carregarPainelFinanceiro(tenantId: string): Promise<DadosDoPainel> {
  const supabase = createClient();
  const hoje = hojeEmSaoPauloIso();

  const contar = (tabela: string) =>
    supabase.from(tabela).select("id", { count: "exact", head: true }).eq("tenant_id", tenantId);

  const [
    resumo,
    pps,
    ppsEmLote,
    ppsUrgentes,
    jobsParaAbrir,
    saves,
    desembolsos,
    faturas,
    contasRes,
    pendentesRes,
    importacaoRes,
    faturadoRes,
    aFaturarRes,
    jobsEmAndamento,
    jobsDevolvidos,
    impostosVencendo,
    impostosVencidos,
  ] = await Promise.all([
    carregarResumo(tenantId, hoje),
    contar("pedidos_compra").eq("status", "em_avaliacao"),
    // Os dois motivos que tiram a PP do lote (decisão 313) e se leem sem
    // abrir as notas. A nota com dado faltando, rara, só a confirmação do
    // lote aponta: ler centenas de PPs com anexos só para contar pesaria.
    contar("pedidos_compra")
      .eq("status", "em_avaliacao")
      .eq("cartao_corporativo", false)
      .is("pagamento_fora_do_cadastro_meio", null),
    contar("pedidos_compra").eq("status", "em_avaliacao").eq("urgente", true),
    contar("jobs").eq("status", "aguardando_abertura"),
    contar("saves_aprovacoes").eq("situacao", "aguardando"),
    contar("desembolsos").eq("status", "em_avaliacao"),
    contar("faturas_cartao").eq("status", "fechada"),
    supabase
      .from("contas_bancarias")
      .select("id, saldo_inicial_data")
      .eq("tenant_id", tenantId)
      .eq("ativo", true)
      .neq("tipo", "cartao_credito"),
    todasAsLinhas((de, ate) =>
      supabase
        .from("vw_extrato_linhas")
        .select("conta_bancaria_id, data")
        .eq("tenant_id", tenantId)
        .eq("conciliada", false)
        .is("ignorada_em", null)
        .order("id")
        .range(de, ate),
    ),
    supabase
      .from("extrato_importacoes")
      .select("created_at")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false })
      .limit(1),
    todasAsLinhas((de, ate) =>
      supabase
        .from("faturamentos")
        .select("valor_total")
        .eq("tenant_id", tenantId)
        .eq("status", "emitido")
        .gte("data_emissao", `${hoje.slice(0, 8)}01`)
        .lte("data_emissao", fimDoMes(hoje))
        .order("id")
        .range(de, ate),
    ),
    supabase.from("vw_faturamento_pendente").select("saldo").eq("tenant_id", tenantId),
    contar("jobs").in("status", ["aberto", "em_producao"]),
    contar("jobs").eq("status", "rejeitado_financeiro"),
    contar("impostos_a_pagar").eq("status", "a_pagar").gte("vencimento", hoje).lte("vencimento", somaDias(hoje, 7)),
    contar("impostos_a_pagar").eq("status", "a_pagar").lt("vencimento", hoje),
  ]);

  // A linha de antes do início da conta é histórico (decisão 211): a mesma
  // conta do selo da Conciliação (`contarPendentesDoBanco`).
  const inicioDaConta = new Map(
    linhas<{ id: string; saldo_inicial_data: string | null }>("contas", contasRes).map((c) => [
      c.id,
      c.saldo_inicial_data ?? "",
    ]),
  );
  const pendentes = linhas<{ conta_bancaria_id: string; data: string }>("extrato", pendentesRes).filter((l) => {
    const inicio = inicioDaConta.get(l.conta_bancaria_id);
    return inicio !== undefined && l.data >= inicio;
  });
  const [importacao] = linhas<{ created_at: string }>("importacao", importacaoRes);
  const faturado = linhas<{ valor_total: number | string }>("faturado", faturadoRes);
  const aFaturar = linhas<{ saldo: number | string | null }>("a_faturar", aFaturarRes);

  return {
    resumo,
    pps: {
      quantidade: contagem("pps", pps),
      emLote: contagem("pps_em_lote", ppsEmLote),
      urgentes: contagem("pps_urgentes", ppsUrgentes),
    },
    abertura: { jobs: contagem("abertura", jobsParaAbrir), saves: contagem("saves", saves) },
    desembolsos: contagem("desembolsos", desembolsos),
    faturasDeCartao: contagem("faturas", faturas),
    extrato: {
      pendentes: pendentes.length,
      contas: new Set(pendentes.map((l) => l.conta_bancaria_id)).size,
      ultimaImportacao: importacao
        ? new Date(importacao.created_at).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })
        : null,
    },
    faturadoNoMes: { valor: somar(faturado.map((f) => f.valor_total)), notas: faturado.length },
    aFaturar: { valor: somar(aFaturar.map((f) => f.saldo)), itens: aFaturar.length },
    jobs: { andamento: contagem("jobs", jobsEmAndamento), devolvidos: contagem("devolvidos", jobsDevolvidos) },
    impostos: {
      vencendo: contagem("impostos_vencendo", impostosVencendo),
      vencidos: contagem("impostos_vencidos", impostosVencidos),
    },
  };
}
