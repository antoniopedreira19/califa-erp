/**
 * A leitura da Base Completa (decisão 355), em partes.
 *
 * A base inteira da Agência California passa de 7 MB (3.831 lançamentos em
 * 23/12/2026), e a Vercel corta toda resposta acima de 4,5 MB: a aba quebrava
 * na produção. Agora a tela pede em partes: a primeira traz o resto
 * (desembolsos, estornos de verba e faturas) e diz quais partes faltam — os
 * avulsos de 500 em 500 e as PPs de 300 em 300 —, que a tela pede de 4 em 4.
 * Cada parte lê só as baixas, estornos, juros e remessas dos documentos dela, e
 * nenhuma passa de ~1 MB (3.831 lançamentos em 13 partes, 23/12/2026).
 *
 * Sem sessão: a ação confere quem pede e chama esta. Módulo do servidor.
 */

import type { createClient } from "@/lib/supabase/server";
import { carregarExtrasDaPlanilha, type ExtrasDaPlanilha } from "@/lib/data/planilha-de-titulos";
import { SELECT_ESTORNO_DE_BAIXA } from "@/lib/data/estornos-de-baixa";
import { idsDaPlanilha } from "../conciliacao/linhas-da-aba";
import {
  ORIGENS_DA_BAIXA_A_PAGAR,
  ORIGENS_DO_ESTORNO_A_PAGAR,
  SELECT_AVULSA_A_PAGAR,
  SELECT_BAIXA_A_PAGAR,
  SELECT_DESEMBOLSO_FORA_DO_TITULO,
  SELECT_DEVOLUCAO_DE_VERBA,
  SELECT_FATURA_DO_TITULO,
  SELECT_ITEM_EM_REMESSA,
  SELECT_PP_DO_FINANCEIRO,
  mapearPPsDoFinanceiro,
  montarPedidosForaDoTitulo,
  montarTitulosAPagar,
} from "./dados-dos-titulos";
import type { TituloRow } from "./titulos-pagar-list";

type Supabase = ReturnType<typeof createClient>;

/** Uma parte da Base. A primeira é `{ fonte: "outros", pagina: 0 }`. */
export interface ParteDaBase {
  fonte: "outros" | "avulsas" | "pps";
  pagina: number;
}

/** PPs por parte: cada uma leva a PP inteira (parcelas, anexos, eventos). */
const PPS_POR_PARTE = 300;
const AVULSAS_POR_PARTE = 500;
/** Ids por pedido: 150 uuids cabem folgados na URL do PostgREST. */
const LOTE = 150;

export type ResultadoDaParte =
  | {
      titulos: TituloRow[];
      extras: ExtrasDaPlanilha;
      /** Só na primeira: as partes que faltam. */
      partes: ParteDaBase[];
      /** Só na primeira: quantas linhas virão, para o "Carregando X de Y". */
      previsto: number | null;
    }
  | { erro: string };

type Resposta = { data: unknown; error: { message: string } | null };

/** A mesma consulta, de 150 em 150 ids, juntando o resultado. */
async function emLotes(ids: string[], pedido: (lote: string[]) => PromiseLike<Resposta>): Promise<{ data: unknown[]; error: string | null }> {
  const lotes: string[][] = [];
  for (let i = 0; i < ids.length; i += LOTE) lotes.push(ids.slice(i, i + LOTE));
  const respostas = await Promise.all(lotes.map(pedido));
  const erro = respostas.find((r) => r.error)?.error;
  return { data: respostas.flatMap((r) => (r.data ?? []) as unknown[]), error: erro ? erro.message : null };
}

/** As baixas dos documentos, os estornos e os juros delas e as remessas dos documentos. */
async function doDinheiro(supabase: Supabase, tenant: string, coluna: string, docIds: string[]) {
  const baixas = await emLotes(docIds, (lote) =>
    supabase
      .from("lancamentos_financeiros")
      .select(SELECT_BAIXA_A_PAGAR)
      .eq("tenant_id", tenant)
      .in("origem", ORIGENS_DA_BAIXA_A_PAGAR)
      .in(coluna, lote)
      .order("data_movimento", { ascending: true })
      .order("created_at", { ascending: true })
      .order("id"),
  );
  const idsDasBaixas = (baixas.data as Array<{ id: string }>).map((b) => b.id);
  const [estornos, juros, remessas] = await Promise.all([
    emLotes(idsDasBaixas, (lote) =>
      supabase
        .from("lancamentos_financeiros")
        .select(SELECT_ESTORNO_DE_BAIXA)
        .eq("tenant_id", tenant)
        .in("origem", ORIGENS_DO_ESTORNO_A_PAGAR)
        .in("estorno_de_lancamento_id", lote),
    ),
    emLotes(idsDasBaixas, (lote) =>
      supabase.from("lancamentos_financeiros").select("id, valor, juros_de_lancamento_id").eq("tenant_id", tenant).in("juros_de_lancamento_id", lote),
    ),
    emLotes(docIds, (lote) =>
      supabase.from("cnab_remessas_itens").select(SELECT_ITEM_EM_REMESSA).eq("tenant_id", tenant).neq("remessa.status", "cancelado").in("origem_id", lote),
    ),
  ]);
  return {
    baixas: baixas.data,
    estornos: estornos.data,
    juros: juros.data as Array<{ valor: number | string; juros_de_lancamento_id: string | null }>,
    remessas: remessas.data,
    erro: baixas.error ?? estornos.error ?? juros.error ?? remessas.error,
  };
}

export async function lerParteDaBase(supabase: Supabase, tenant: string, empresas: string[], parte: ParteDaBase): Promise<ResultadoDaParte> {
  // O construtor de consulta do supabase-js não tem um tipo simples de passar adiante.
  const daEmpresa = (q: any) => (empresas.length > 0 ? q.in("empresa_id", empresas) : q);
  const [tipos, subtipos] = await Promise.all([
    supabase.from("plano_contas_tipos").select("id, codigo").eq("tenant_id", tenant),
    supabase.from("plano_contas_subtipos").select("id, tipo_id, ativo, uso_especifico").eq("tenant_id", tenant).eq("ativo", true),
  ]);
  if (tipos.error || subtipos.error) return { erro: (tipos.error ?? subtipos.error)!.message };
  const plano = { tipos: tipos.data, subtipos: subtipos.data };

  let titulos: TituloRow[] = [];
  let partes: ParteDaBase[] = [];
  let previsto: number | null = null;
  let erro: string | null = null;

  if (parte.fonte === "outros") {
    // A primeira parte também conta o que vem depois.
    const [desembolsos, devolucoes, faturas, contaParcelas, contaAvulsas, contaPps] = await Promise.all([
      daEmpresa(supabase.from("desembolsos").select(SELECT_DESEMBOLSO_FORA_DO_TITULO).eq("tenant_id", tenant)).order("created_at", { ascending: false }).order("id"),
      daEmpresa(supabase.from("pp_verba_devolucoes").select(SELECT_DEVOLUCAO_DE_VERBA).eq("tenant_id", tenant)),
      supabase.from("faturas_cartao").select(SELECT_FATURA_DO_TITULO).eq("tenant_id", tenant).in("status", ["fechada", "paga"]),
      // As parcelas das PPs que viram linha: o "X de Y" conta linhas.
      (() => {
        let q = supabase
          .from("pedidos_compra_parcelas")
          .select("id, pp:pedidos_compra!inner(id)", { count: "exact", head: true })
          .eq("tenant_id", tenant)
          .neq("pp.status", "gerada")
          .not("pp.enviada_financeiro_em", "is", null);
        if (empresas.length > 0) q = q.in("pp.empresa_id", empresas);
        return q;
      })(),
      daEmpresa(supabase.from("contas_avulsas").select("id", { count: "exact", head: true }).eq("tenant_id", tenant).is("tipo_entrada", null)),
      daEmpresa(
        supabase.from("pedidos_compra").select("id", { count: "exact", head: true }).eq("tenant_id", tenant).neq("status", "gerada").not("enviada_financeiro_em", "is", null),
      ),
    ]);
    erro = [desembolsos, devolucoes, faturas, contaParcelas, contaAvulsas, contaPps].find((r) => r.error)?.error?.message ?? null;
    if (erro) return { erro };
    const listaDesembolsos = (desembolsos.data ?? []) as Array<{ status: string; parcelas: Array<{ id: string }> }>;
    const listaDevolucoes = (devolucoes.data ?? []) as Array<{ id: string }>;
    const listaFaturas = ((faturas.data ?? []) as unknown as Array<{ cartao: { empresa_id: string } | null }>).filter(
      (f) => empresas.length === 0 || (f.cartao && empresas.includes(f.cartao.empresa_id)),
    );
    const [dosDesembolsos, dasDevolucoes] = await Promise.all([
      doDinheiro(supabase, tenant, "desembolso_parcela_id", listaDesembolsos.flatMap((d) => d.parcelas.map((p) => p.id))),
      doDinheiro(supabase, tenant, "pp_verba_devolucao_id", listaDevolucoes.map((d) => d.id)),
    ]);
    erro = dosDesembolsos.erro ?? dasDevolucoes.erro;
    titulos = [
      ...montarTitulosAPagar({
        pps: [],
        avulsas: null,
        baixas: [...dosDesembolsos.baixas, ...dasDevolucoes.baixas],
        estornos: [...dosDesembolsos.estornos, ...dasDevolucoes.estornos],
        desembolsos: listaDesembolsos.filter((d) => d.status === "aprovada" || d.status === "pago"),
        devolucoes: listaDevolucoes,
        faturas: listaFaturas,
        remessasItens: dosDesembolsos.remessas,
        juros: [...dosDesembolsos.juros, ...dasDevolucoes.juros],
        ...plano,
      }),
      ...montarPedidosForaDoTitulo({ pps: [], desembolsos: listaDesembolsos, ...plano }),
    ];
    previsto = titulos.length + (contaParcelas.count ?? 0) + (contaAvulsas.count ?? 0);
    const paginas = (n: number | null, por: number) => Array.from({ length: Math.ceil((n ?? 0) / por) }, (_, pagina) => pagina);
    partes = [
      ...paginas(contaAvulsas.count, AVULSAS_POR_PARTE).map((pagina): ParteDaBase => ({ fonte: "avulsas", pagina })),
      ...paginas(contaPps.count, PPS_POR_PARTE).map((pagina): ParteDaBase => ({ fonte: "pps", pagina })),
    ];
  } else if (parte.fonte === "avulsas") {
    const de = parte.pagina * AVULSAS_POR_PARTE;
    const avulsas = await daEmpresa(supabase.from("contas_avulsas").select(SELECT_AVULSA_A_PAGAR).eq("tenant_id", tenant).is("tipo_entrada", null))
      .order("created_at", { ascending: false })
      .order("id")
      .range(de, de + AVULSAS_POR_PARTE - 1);
    if (avulsas.error) return { erro: avulsas.error.message };
    const lista = (avulsas.data ?? []) as Array<{ id: string }>;
    const dinheiro = await doDinheiro(supabase, tenant, "conta_avulsa_id", lista.map((a) => a.id));
    erro = dinheiro.erro;
    titulos = montarTitulosAPagar({
      pps: [],
      avulsas: lista,
      baixas: dinheiro.baixas,
      estornos: dinheiro.estornos,
      desembolsos: null,
      devolucoes: null,
      faturas: null,
      remessasItens: dinheiro.remessas,
      juros: dinheiro.juros,
      ...plano,
    });
  } else {
    const de = parte.pagina * PPS_POR_PARTE;
    const pps = await daEmpresa(
      supabase
        .from("pedidos_compra")
        .select(SELECT_PP_DO_FINANCEIRO)
        .eq("tenant_id", tenant)
        // A PP ainda no job não é do financeiro (decisão 039).
        .neq("status", "gerada")
        .not("enviada_financeiro_em", "is", null),
    )
      .order("created_at", { ascending: false })
      .order("id")
      .range(de, de + PPS_POR_PARTE - 1);
    if (pps.error) return { erro: pps.error.message };
    // Sem o cadastro de pagamento dos fornecedores: o asterisco da 067 é da
    // aprovação, e a Base não aprova nada.
    const mapeadas = mapearPPsDoFinanceiro(pps.data, null);
    const dinheiro = await doDinheiro(supabase, tenant, "pedido_compra_parcela_id", mapeadas.flatMap((p) => p.parcelas.map((x) => x.id)));
    erro = dinheiro.erro;
    titulos = [
      ...montarTitulosAPagar({
        pps: mapeadas,
        avulsas: null,
        baixas: dinheiro.baixas,
        estornos: dinheiro.estornos,
        desembolsos: null,
        devolucoes: null,
        faturas: null,
        remessasItens: dinheiro.remessas,
        juros: dinheiro.juros,
        ...plano,
      }),
      ...montarPedidosForaDoTitulo({ pps: mapeadas, desembolsos: null, ...plano }),
    ];
  }
  if (erro) return { erro };

  const ids = idsDaPlanilha(titulos, []);
  // A Base não abre os itens da fatura: só a regional e a retenção.
  ids.faturas = [];
  ids.faturasDosItens = [];
  const extras = await carregarExtrasDaPlanilha(supabase, tenant, ids);
  return { titulos, extras, partes, previsto };
}
