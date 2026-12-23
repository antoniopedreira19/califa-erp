"use server";

/**
 * A Base Completa (decisão 355): todos os lançamentos a pagar, de todos os
 * status, lidos só quando a aba abre. Contas a Pagar já é a página mais pesada
 * do sistema; trazer a base inteira junto, a cada visita, pesaria em quem só
 * usa Títulos a Pagar.
 *
 * As mesmas consultas da página, sem o corte dos 90 dias dos pagos e com os
 * pedidos que ainda não viraram título ou saíram dele. Só leitura.
 */

import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { todasAsLinhas } from "@/lib/supabase/todas-as-linhas";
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

type Resultado = { ok: true; titulos: TituloRow[]; extras: ExtrasDaPlanilha } | { ok: false; message: string };

const FALHOU = { ok: false as const, message: "Não foi possível carregar a Base Completa. Tente de novo em instantes." };

export async function carregarBaseCompleta(empresaIdsBrutos: string[]): Promise<Resultado> {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    return { ok: false, message: "Você não tem permissão para ver o Contas a Pagar." };
  }
  const ids = z.array(z.string().uuid()).max(200).safeParse(empresaIdsBrutos);
  if (!ids.success) return FALHOU;
  // Só as empresas que a pessoa enxerga; vazio = todas, como na página.
  const visiveis = new Set(session.empresasVisiveis.map((e) => e.id));
  const empresas = ids.data.filter((id) => visiveis.has(id));
  const tenant = session.activeTenant.id;
  const supabase = createClient();
  // O construtor de consulta do supabase-js não tem um tipo simples de passar adiante.
  const daEmpresa = (q: any) => (empresas.length > 0 ? q.in("empresa_id", empresas) : q);

  const [pps, avulsas, baixas, estornos, desembolsos, devolucoes, faturas, remessas, tipos, subtipos, juros] = await Promise.all([
    todasAsLinhas((de, ate) =>
      daEmpresa(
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
        .range(de, ate),
    ),
    todasAsLinhas((de, ate) =>
      daEmpresa(supabase.from("contas_avulsas").select(SELECT_AVULSA_A_PAGAR).eq("tenant_id", tenant).is("tipo_entrada", null))
        .order("created_at", { ascending: false })
        .order("id")
        .range(de, ate),
    ),
    todasAsLinhas((de, ate) =>
      supabase
        .from("lancamentos_financeiros")
        .select(SELECT_BAIXA_A_PAGAR)
        .eq("tenant_id", tenant)
        .in("origem", ORIGENS_DA_BAIXA_A_PAGAR)
        .order("data_movimento", { ascending: true })
        .order("created_at", { ascending: true })
        .order("id")
        .range(de, ate),
    ),
    todasAsLinhas((de, ate) =>
      supabase
        .from("lancamentos_financeiros")
        .select(SELECT_ESTORNO_DE_BAIXA)
        .eq("tenant_id", tenant)
        .in("origem", ORIGENS_DO_ESTORNO_A_PAGAR)
        .not("estorno_de_lancamento_id", "is", null)
        .order("created_at")
        .order("id")
        .range(de, ate),
    ),
    todasAsLinhas((de, ate) =>
      daEmpresa(supabase.from("desembolsos").select(SELECT_DESEMBOLSO_FORA_DO_TITULO).eq("tenant_id", tenant))
        .order("created_at", { ascending: false })
        .order("id")
        .range(de, ate),
    ),
    supabase.from("pp_verba_devolucoes").select(SELECT_DEVOLUCAO_DE_VERBA).eq("tenant_id", tenant),
    supabase.from("faturas_cartao").select(SELECT_FATURA_DO_TITULO).eq("tenant_id", tenant).in("status", ["fechada", "paga"]),
    supabase.from("cnab_remessas_itens").select(SELECT_ITEM_EM_REMESSA).eq("tenant_id", tenant).neq("remessa.status", "cancelado"),
    supabase.from("plano_contas_tipos").select("id, codigo").eq("tenant_id", tenant),
    supabase.from("plano_contas_subtipos").select("id, tipo_id, ativo, uso_especifico").eq("tenant_id", tenant).eq("ativo", true),
    todasAsLinhas((de, ate) =>
      supabase
        .from("lancamentos_financeiros")
        .select("id, valor, juros_de_lancamento_id")
        .eq("tenant_id", tenant)
        .not("juros_de_lancamento_id", "is", null)
        .order("id")
        .range(de, ate),
    ),
  ]);
  const erro = [pps, avulsas, baixas, estornos, desembolsos, devolucoes, faturas, remessas, tipos, subtipos, juros].find((r) => r.error)?.error;
  if (erro) {
    console.error("[contas-a-pagar.base-completa]", erro.message);
    return FALHOU;
  }

  // Sem o cadastro de pagamento dos fornecedores: o asterisco da 067 é da
  // aprovação, e a Base não aprova nada.
  const ppsMapeadas = mapearPPsDoFinanceiro(pps.data, null);
  const desembolsosDoTitulo = (desembolsos.data as Array<{ status: string }>).filter((d) => d.status === "aprovada" || d.status === "pago");
  const faturasDaEmpresa = empresas.length > 0
    ? ((faturas.data ?? []) as unknown as Array<{ cartao: { empresa_id: string } | null }>).filter((f) => f.cartao && empresas.includes(f.cartao.empresa_id))
    : faturas.data;
  const comuns = { tipos: tipos.data, subtipos: subtipos.data };
  const titulos = [
    ...montarTitulosAPagar({
      pps: ppsMapeadas,
      avulsas: avulsas.data,
      baixas: baixas.data,
      estornos: estornos.data,
      desembolsos: desembolsosDoTitulo,
      devolucoes: empresas.length > 0
        ? ((devolucoes.data ?? []) as Array<{ empresa_id: string }>).filter((d) => empresas.includes(d.empresa_id))
        : devolucoes.data,
      faturas: faturasDaEmpresa as unknown[] | null,
      remessasItens: remessas.data,
      juros: juros.data,
      ...comuns,
    }),
    ...montarPedidosForaDoTitulo({ pps: ppsMapeadas, desembolsos: desembolsos.data, ...comuns }),
  ];

  const idsDaLista = idsDaPlanilha(titulos, []);
  // A Base não abre os itens da fatura: só a regional e a retenção.
  idsDaLista.faturas = [];
  idsDaLista.faturasDosItens = [];
  const extras = await carregarExtrasDaPlanilha(supabase, tenant, idsDaLista);
  return { ok: true, titulos, extras };
}
