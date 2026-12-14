"use server";

/**
 * Decisão 311 (14/12/2026): o que a revisão da linha da folha carrega para
 * a aprovação ficar como a da PP — o cartão de quem recebe, a NF do
 * colaborador lida pela IA e a conferência (data, forma, centro de custo e
 * retenção na fonte).
 *
 * Carregado quando a revisão abre (uma linha por vez), e não na lista: a
 * aba People continua leve (docs/PERFORMANCE.md).
 */
import { requireSession } from "@/lib/auth/session";
import { checarPermissao } from "@/lib/permissoes-server";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/auth/audit";
import { resolverEscopoDaFolha } from "@/lib/nf/escopo-da-folha";
import {
  dataDePagamentoDaFolha,
  oQueEstaSendoPago,
  subtipoCodigoParaContratacao,
} from "@/lib/financeiro/retencao-da-folha";
import { lerDocumentoPorIA } from "@/app/(app)/jobs/[jobId]/realizado/actions-ler-nf";
import type { FolhaOrigem, ImpostoRetido, RegimeTributarioFornecedor, TipoContratacao } from "@/lib/types";

type Falha = { ok: false; message: string };

export interface TomadorDaNf {
  id: string;
  nome: string;
  cnpj: string;
}

export interface AprovacaoDaFolhaContexto {
  area: string | null;
  data_admissao: string | null;
  data_encerramento: string | null;
  regime_tributario: RegimeTributarioFornecedor | null;
  regime_consultado_em: string | null;
  /** O que está sendo pago ("13° salário · 1ª parcela de 2026"). */
  o_que_esta_sendo_pago: string;
  /** O último pagamento da mesma pessoa que já saiu do banco. */
  ultimo_pagamento: { valor: number; data: string; rotulo: string } | null;
  /** A data de pagamento da folha (o padrão da conferência). */
  data_pagamento_padrao: string;
  /** "Despesa com Pessoal · 13° Salário". */
  centro_de_custo: string;
  /** Os CNPJs tomadores ativos e o padrão pela regional da linha. */
  tomadores: TomadorDaNf[];
  tomador_padrao: string | null;
}

export async function carregarAprovacaoDaFolha(
  folhaId: string,
): Promise<({ ok: true } & AprovacaoDaFolhaContexto) | Falha> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.folhas.aprovar_financeiro");
  if (!gate.ok) return gate;
  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  const { data: folha } = await supabase
    .from("folhas_pagamento")
    .select("id, colaborador_id, competencia_ano, competencia_mes, origem, tipo, tipo_folha_ferias, data_pagamento_prevista")
    .eq("id", folhaId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (!folha) return { ok: false, message: "Linha da folha não encontrada." };

  const [resumoRes, folhasRes, alocRes, estabRes, porRegionalRes, tipoRes, colabRes] = await Promise.all([
    supabase.rpc("colaboradores_resumo_da_folha", { p_tenant_id: tenantId, p_ids: [folha.colaborador_id] }),
    supabase
      .from("folhas_pagamento")
      .select("id, salario_base, competencia_ano, competencia_mes, tipo, tipo_folha_ferias")
      .eq("tenant_id", tenantId)
      .eq("colaborador_id", folha.colaborador_id)
      .neq("id", folhaId)
      .in("status", ["aprovada", "paga"]),
    supabase.from("folhas_pagamento_alocacoes").select("regional_id, percentual").eq("folha_id", folhaId),
    supabase
      .from("fiscal_estabelecimentos")
      .select("id, nome, cnpj, ordem")
      .eq("tenant_id", tenantId)
      .eq("ativo", true)
      .order("ordem")
      .order("nome"),
    supabase.from("fiscal_cnpj_da_pp_por_regional").select("regional_id, estabelecimento_id").eq("tenant_id", tenantId),
    supabase.from("plano_contas_tipos").select("id").eq("tenant_id", tenantId).eq("nome", "Despesa com Pessoal").maybeSingle(),
    supabase.rpc("colaboradores_pagamento", { p_tenant_id: tenantId, p_ids: [folha.colaborador_id] }),
  ]);

  const resumo = ((resumoRes.data ?? []) as Array<{
    area: string | null;
    data_admissao: string | null;
    data_encerramento: string | null;
    regime_tributario: RegimeTributarioFornecedor | null;
    regime_consultado_em: string | null;
  }>)[0];
  const colab = ((colabRes.data ?? []) as Array<{ tipo_contratacao: TipoContratacao }>)[0];

  // O último pagamento: a linha mais recente com título baixado.
  type FolhaAnterior = { id: string; salario_base: number | string; competencia_ano: number; competencia_mes: number; tipo: string; tipo_folha_ferias: string | null };
  const anteriores = (folhasRes.data ?? []) as FolhaAnterior[];
  let ultimo: AprovacaoDaFolhaContexto["ultimo_pagamento"] = null;
  if (anteriores.length > 0) {
    const { data: pagas } = await supabase
      .from("contas_avulsas")
      .select("folha_id, pago_em")
      .eq("tenant_id", tenantId)
      .eq("status", "baixada")
      .in("folha_id", anteriores.map((f) => f.id))
      .not("pago_em", "is", null)
      .order("pago_em", { ascending: false })
      .limit(1);
    const paga = (pagas ?? [])[0] as { folha_id: string; pago_em: string } | undefined;
    const f = paga ? anteriores.find((x) => x.id === paga.folha_id) : undefined;
    if (paga && f) {
      ultimo = {
        valor: Number(f.salario_base),
        data: paga.pago_em,
        rotulo: oQueEstaSendoPago(f.tipo, f.competencia_ano, f.competencia_mes, f.tipo_folha_ferias),
      };
    }
  }

  // O centro de custo do título, como a aprovação vai gravar.
  let centro = "Despesa com Pessoal";
  if (colab && tipoRes.data) {
    try {
      const codigo = subtipoCodigoParaContratacao(colab.tipo_contratacao, folha.origem as FolhaOrigem, folha.tipo);
      const { data: sub } = await supabase
        .from("plano_contas_subtipos")
        .select("nome")
        .eq("tipo_id", (tipoRes.data as { id: string }).id)
        .eq("codigo", codigo)
        .maybeSingle();
      if (sub?.nome) centro = `Despesa com Pessoal · ${sub.nome}`;
    } catch {
      // Contratação incompatível com a origem: a aprovação recusa com a mensagem dela.
    }
  }

  const tomadores = ((estabRes.data ?? []) as Array<{ id: string; nome: string; cnpj: string | null }>).map((e) => ({
    id: e.id,
    nome: e.nome,
    cnpj: e.cnpj ?? "",
  }));
  const alocs = ((alocRes.data ?? []) as Array<{ regional_id: string; percentual: number | string }>).sort(
    (a, b) => Number(b.percentual) - Number(a.percentual),
  );
  const porRegional = (porRegionalRes.data ?? []) as Array<{ regional_id: string; estabelecimento_id: string }>;
  const padrao = alocs.length
    ? porRegional.find((p) => p.regional_id === alocs[0].regional_id)?.estabelecimento_id ?? null
    : null;

  return {
    ok: true,
    area: resumo?.area ?? null,
    data_admissao: resumo?.data_admissao ?? null,
    data_encerramento: resumo?.data_encerramento ?? null,
    regime_tributario: resumo?.regime_tributario ?? null,
    regime_consultado_em: resumo?.regime_consultado_em ?? null,
    o_que_esta_sendo_pago: oQueEstaSendoPago(folha.tipo, folha.competencia_ano, folha.competencia_mes, folha.tipo_folha_ferias),
    ultimo_pagamento: ultimo,
    data_pagamento_padrao: dataDePagamentoDaFolha(
      folha.competencia_ano,
      folha.competencia_mes,
      folha.data_pagamento_prevista as string | null,
    ),
    centro_de_custo: centro,
    tomadores,
    tomador_padrao: padrao && tomadores.some((t) => t.id === padrao) ? padrao : tomadores[0]?.id ?? null,
  };
}

export interface NfLidaDaFolha {
  numero: string | null;
  emissao: string | null;
  valor: number | null;
  tomador_estabelecimento_id: string | null;
  retidas: Partial<Record<ImpostoRetido, number>>;
  confianca_baixa: boolean;
}

/** A NF anexada da linha, lida pela IA (a mesma leitura do anexo da PP e do
 *  avulso, com cache pelo arquivo). Só PDF. */
export async function lerNfDaFolhaPorIA(folhaId: string): Promise<({ ok: true } & NfLidaDaFolha) | Falha> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.folhas.aprovar_financeiro");
  if (!gate.ok) return gate;
  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  const { data: folha } = await supabase
    .from("folhas_pagamento")
    .select("id, colaborador_id, origem, tipo, tipo_folha_ferias, lancamento_ferias_id, decimo_terceiro_linha_id, decimo_terceiro_adiantamento_id, rescisao_id")
    .eq("id", folhaId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (!folha) return { ok: false, message: "Linha da folha não encontrada." };

  const escopo =
    folha.tipo === "rescisao"
      ? folha.rescisao_id
        ? { escopo_tipo: "rescisao" as const, escopo_id: folha.rescisao_id as string }
        : null
      : resolverEscopoDaFolha({
          id: folha.id,
          tipo: folha.tipo,
          tipo_folha_ferias: folha.tipo_folha_ferias,
          lancamento_ferias_id: folha.lancamento_ferias_id,
          decimo_terceiro_linha_id: folha.decimo_terceiro_linha_id,
          decimo_terceiro_adiantamento_id: folha.decimo_terceiro_adiantamento_id,
        });
  if (!escopo) return { ok: false, message: "Esta linha não tem NF." };
  const { data: anexo } = await supabase
    .from("colaboradores_nf_anexos")
    .select("arquivo_path, arquivo_nome")
    .eq("tenant_id", tenantId)
    .eq("colaborador_id", folha.colaborador_id)
    .eq("escopo_tipo", escopo.escopo_tipo)
    .eq("escopo_id", escopo.escopo_id)
    .maybeSingle();
  if (!anexo) return { ok: false, message: "Esta linha não tem NF anexada." };
  if (!/\.pdf$/i.test(anexo.arquivo_nome ?? anexo.arquivo_path)) {
    return { ok: false, message: "A leitura automática só lê PDF: preencha os dados da NF." };
  }

  const { data: estab } = await supabase
    .from("fiscal_estabelecimentos")
    .select("id, cnpj")
    .eq("tenant_id", tenantId)
    .eq("ativo", true);
  const r = await lerDocumentoPorIA({
    anexo_path: anexo.arquivo_path,
    mimetype: "application/pdf",
    tomadores: ((estab ?? []) as Array<{ id: string; cnpj: string | null }>)
      .filter((e) => e.cnpj)
      .map((e) => ({ id: e.id, cnpj: e.cnpj as string })),
    bucket: "colaboradores-nf",
  });
  // A mensagem da leitura é a da PP ("Escolha o tipo"): aqui, a da folha.
  if (!r.ok) return { ok: false, message: "A leitura automática da NF não respondeu agora." };
  const d = r.dados;
  const retidas: Partial<Record<ImpostoRetido, number>> = {};
  for (const x of d.retencoes ?? []) {
    if (x.aliquota && x.aliquota > 0) retidas[x.imposto] = x.aliquota;
  }
  return {
    ok: true,
    numero: d.tipo === "nota_fiscal" ? d.numero : null,
    emissao: d.data_emissao,
    valor: d.valor_total,
    tomador_estabelecimento_id: d.tomador_estabelecimento_id,
    retidas,
    confianca_baixa: d.confianca_baixa,
  };
}

/** A consulta do CNPJ (feita no navegador, como no cadastro de fornecedor)
 *  grava o regime no colaborador. */
export async function gravarRegimeDoColaborador(input: {
  colaborador_id: string;
  regime: RegimeTributarioFornecedor;
  desde: string | null;
}): Promise<{ ok: true } | Falha> {
  const session = await requireSession();
  const supabase = createClient();
  const { error } = await supabase.rpc("gravar_regime_do_colaborador", {
    p_colaborador_id: input.colaborador_id,
    p_regime: input.regime,
    p_desde: input.desde,
  });
  if (error) {
    console.error("[colaborador.regime]", error.message);
    return { ok: false, message: error.message || "Não foi possível gravar o regime." };
  }
  await logAuditEvent({
    acao: "colaborador.regime_consultado",
    tenantId: session.activeTenant.id,
    entidadeTipo: "colaborador",
    entidadeId: input.colaborador_id,
    metadata: { regime: input.regime, desde: input.desde },
  });
  return { ok: true };
}
