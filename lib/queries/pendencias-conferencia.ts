/**
 * Pendências da tela de conferência pré-envio de folha mensal.
 *
 * O resumo numérico de PJ/CLT/benefícios já vem de `obterResumoCardsFolha`.
 * Aqui montamos o que FALTA pro RH fechar: NFs pendentes, colaboradores sem
 * dados de pagamento, divergência entre o totalizador do PDF da contabilidade
 * e a soma das linhas efetivamente importadas, e vínculos de benefício ativos
 * sem fechamento aplicado.
 *
 * Nenhuma dessas pendências trava o envio por regra de banco — são avisos
 * operacionais pro RH decidir antes de enviar.
 */

import { createClient } from "@/lib/supabase/server";

export interface PendenciaColaborador {
  colaborador_id: string;
  nome: string;
  tipo_contratacao: string;
  origem: "california" | "contabilidade";
}

export interface DivergenciaImportacao {
  arquivo_nome: string;
  uploaded_at: string;
  soma_linhas: number;
  totalizador_pdf: number;
  delta: number;
}

export interface PendenciasConferencia {
  /** Linhas PJ (origem california, tipos pj/mei/clt_recibo) em rascunho/pendente/enviada
   *  cujo colaborador ainda não anexou NF pra essa folha mensal. */
  semNf: {
    qtd: number;
    exemplos: PendenciaColaborador[]; // até 10
  };
  /** Colaboradores com linha na competência sem PIX NEM conta bancária completa. */
  semDadosPagamento: {
    qtd: number;
    exemplos: PendenciaColaborador[]; // até 10
  };
  /** Snapshot vigente de benefícios existe? Quantos vínculos ativos seriam cobertos. */
  beneficios: {
    aplicado: boolean;
    qtdVinculosAtivosNaoCobertos: number;
  };
  /** Importação da contabilidade mais recente, se houver, com delta. Null se nunca importou. */
  importacao: DivergenciaImportacao | null;
}

type ColabInfo = {
  id: string;
  nome: string;
  tipo_contratacao: string;
  pix_chave: string | null;
  banco_codigo: string | null;
  agencia: string | null;
  conta: string | null;
};

function temDadosPagamento(c: ColabInfo): boolean {
  if (c.pix_chave && c.pix_chave.trim().length > 0) return true;
  const temBanco =
    c.banco_codigo &&
    c.banco_codigo.trim().length > 0 &&
    c.agencia &&
    c.agencia.trim().length > 0 &&
    c.conta &&
    c.conta.trim().length > 0;
  return !!temBanco;
}

export async function obterPendenciasConferencia(args: {
  tenantId: string;
  ano: number;
  mes: number;
}): Promise<PendenciasConferencia> {
  const { tenantId, ano, mes } = args;
  const supabase = createClient();

  // 1. Linhas de folha mensal da competência (PJ + CLT)
  const { data: linhasRaw } = await supabase
    .from("folhas_pagamento")
    .select("id, colaborador_id, salario_base, origem, status")
    .eq("tenant_id", tenantId)
    .eq("competencia_ano", ano)
    .eq("competencia_mes", mes)
    .eq("tipo", "salario")
    .in("status", ["rascunho", "pendente_correcao", "enviada"]);

  const linhas = linhasRaw ?? [];
  const idsFolhasPJ = linhas
    .filter((l) => l.origem === "california")
    .map((l) => l.id);
  const colabIds = Array.from(
    new Set(linhas.map((l) => l.colaborador_id).filter(Boolean)),
  );

  // 2. Info dos colaboradores (nome, tipo, dados bancários)
  const { data: colabsRaw } = colabIds.length
    ? await supabase
        .from("colaboradores")
        .select(
          "id, nome, tipo_contratacao, pix_chave, banco_codigo, agencia, conta",
        )
        .in("id", colabIds)
    : { data: [] as ColabInfo[] };
  const colabs: ColabInfo[] = (colabsRaw ?? []) as ColabInfo[];
  const colabPorId = new Map(colabs.map((c) => [c.id, c]));

  // 3. NFs já anexadas pras folhas PJ desta competência
  const { data: anexosRaw } = idsFolhasPJ.length
    ? await supabase
        .from("colaboradores_nf_anexos")
        .select("escopo_id")
        .eq("tenant_id", tenantId)
        .eq("escopo_tipo", "folha_mensal")
        .in("escopo_id", idsFolhasPJ)
    : { data: [] as { escopo_id: string }[] };
  const folhasComNf = new Set((anexosRaw ?? []).map((a) => a.escopo_id));

  // 4. Montar listas de pendências
  const semNfLista: PendenciaColaborador[] = [];
  const semPagLista: PendenciaColaborador[] = [];
  const jaContadoPag = new Set<string>();

  for (const l of linhas) {
    const c = colabPorId.get(l.colaborador_id);
    if (!c) continue;

    // Sem NF: só PJ/MEI/clt_recibo, origem california
    const emiteNf = ["pj", "mei", "clt_recibo"].includes(c.tipo_contratacao);
    if (l.origem === "california" && emiteNf && !folhasComNf.has(l.id)) {
      semNfLista.push({
        colaborador_id: c.id,
        nome: c.nome,
        tipo_contratacao: c.tipo_contratacao,
        origem: "california",
      });
    }

    // Sem dados de pagamento: dedup por colaborador (uma linha pai PJ+CLT)
    if (!jaContadoPag.has(c.id) && !temDadosPagamento(c)) {
      jaContadoPag.add(c.id);
      semPagLista.push({
        colaborador_id: c.id,
        nome: c.nome,
        tipo_contratacao: c.tipo_contratacao,
        origem: l.origem as "california" | "contabilidade",
      });
    }
  }

  // 5. Benefícios vigentes + vínculos ativos
  const primeiroDia = `${ano}-${String(mes).padStart(2, "0")}-01`;
  const ultimoDia = new Date(ano, mes, 0).toISOString().slice(0, 10);

  const { data: fechamentoVigente } = await supabase
    .from("beneficio_fechamento_mensal")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("ano", ano)
    .eq("mes", mes)
    .is("reaberto_em", null)
    .maybeSingle();

  let qtdVinculosAtivos = 0;
  if (!fechamentoVigente) {
    const { count } = await supabase
      .from("colaborador_beneficio")
      .select("id", { count: "exact", head: true })
      .lte("data_inicio", ultimoDia)
      .or(`data_fim.is.null,data_fim.gt.${primeiroDia}`);
    qtdVinculosAtivos = count ?? 0;
  }

  // 6. Importação mais recente da contabilidade + divergência
  const { data: importacaoRaw } = await supabase
    .from("folha_importacoes")
    .select("arquivo_nome, uploaded_at, totalizadores_pdf")
    .eq("tenant_id", tenantId)
    .eq("competencia_ano", ano)
    .eq("competencia_mes", mes)
    .order("uploaded_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  let importacao: DivergenciaImportacao | null = null;
  if (importacaoRaw) {
    const totalCLTAtual = linhas
      .filter((l) => l.origem === "contabilidade")
      .reduce((acc, l) => acc + Number(l.salario_base), 0);
    const tot = importacaoRaw.totalizadores_pdf as Record<string, unknown> | null;
    const totalizadorPdf =
      tot && typeof tot === "object"
        ? Object.values(tot).reduce<number>((acc, v) => {
            const n = typeof v === "number" ? v : Number(v);
            return Number.isFinite(n) ? acc + n : acc;
          }, 0)
        : 0;
    importacao = {
      arquivo_nome: importacaoRaw.arquivo_nome,
      uploaded_at: importacaoRaw.uploaded_at,
      soma_linhas: totalCLTAtual,
      totalizador_pdf: totalizadorPdf,
      delta: totalCLTAtual - totalizadorPdf,
    };
  }

  return {
    semNf: {
      qtd: semNfLista.length,
      exemplos: semNfLista.slice(0, 10),
    },
    semDadosPagamento: {
      qtd: semPagLista.length,
      exemplos: semPagLista.slice(0, 10),
    },
    beneficios: {
      aplicado: !!fechamentoVigente,
      qtdVinculosAtivosNaoCobertos: qtdVinculosAtivos,
    },
    importacao,
  };
}
