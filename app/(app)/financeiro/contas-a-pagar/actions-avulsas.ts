"use server";

// A Conciliação automática relê a página sozinha, uma vez por gesto (`lib/releitura.ts`);
// para as outras telas, é o `revalidatePath` de sempre.
import { revalidarCaminho as revalidatePath } from "@/lib/releitura";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/auth/audit";
import { rateioDaRegional } from "@/lib/financeiro/rateio-da-regional";
import { retencaoForaDoRegime } from "@/lib/fiscal/nf-da-pp";
import { NAO_DESTRINCHADO, type RegimeTributarioFornecedor } from "@/lib/types";
import {
  criarContaAvulsaSchema,
  editarContaAvulsaSchema,
  baixaAvulsaSchema,
  estornoAvulsaComRecorrenciaSchema,
  type CriarContaAvulsaInput,
} from "@/lib/validations/conta-avulsa";

type Ok<T = { id: string }> = { ok: true } & Partial<T>;
type Err = { ok: false; message: string; fieldErrors?: Record<string, string[]> };
type Result<T = { id: string }> = Ok<T> | Err;

/**
 * Gate: apenas admin ou financeiro.
 * Duplicado de actions.ts para evitar acoplamento entre módulos.
 * Adaptado para `entidadeTipo: "conta_avulsa"`.
 */
async function checarGateFinanceiro(
  contaAvulsaId: string | null,
  acaoTentada: string,
): Promise<
  | {
      ok: true;
      session: Awaited<ReturnType<typeof requireSession>>;
      supabase: ReturnType<typeof createClient>;
    }
  | Err
> {
  const session = await requireSession();
  const supabase = createClient();

  if (
    session.activeRole !== "administrador" &&
    session.activeRole !== "financeiro"
  ) {
    await logAuditEvent({
      acao: "acao_negada",
      tenantId: session.activeTenant.id,
      entidadeTipo: "conta_avulsa",
      entidadeId: contaAvulsaId,
      metadata: {
        acao_tentada: acaoTentada,
        motivo: "sem_permissao_financeira",
      },
    });
    return {
      ok: false,
      message: "Apenas admin ou financeiro pode executar esta ação.",
    };
  }

  return { ok: true, session, supabase };
}


/**
 * O que as baixas já quitaram da conta avulsa (decisão 125): cada baixa
 * pelo valor a dar baixa, líquido + retidos. Com baixa parcial a conta
 * continua "aprovada", e editar ou excluir precisa saber disso.
 */
async function baixadoDaAvulsa(
  supabase: ReturnType<typeof createClient>,
  id: string,
): Promise<number> {
  const { data } = await supabase
    .from("lancamentos_financeiros")
    .select("valor, retencoes:baixas_retencoes(valor)")
    .eq("conta_avulsa_id", id)
    .eq("origem", "avulsa_baixa");
  const centavos = ((data ?? []) as Array<{
    valor: number | string;
    retencoes: Array<{ valor: number | string }> | null;
  }>).reduce(
    (acc, l) =>
      acc +
      Math.round(Number(l.valor) * 100) +
      (l.retencoes ?? []).reduce((r, x) => r + Math.round(Number(x.valor) * 100), 0),
    0,
  );
  return centavos / 100;
}

function reais(n: number): string {
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

type AnexoDoForm = CriarContaAvulsaInput["anexos"][number];
type RetencaoDoForm = NonNullable<CriarContaAvulsaInput["retencoes"]>[number];

/** Decisão 285: o documento no formato de `salvar_documentos_da_conta_avulsa`. */
function anexoParaOBanco(a: AnexoDoForm) {
  const ehNf = a.documento_tipo === "nota_fiscal";
  return {
    id: a.id,
    path: a.path,
    nome: a.nome,
    tamanho: a.tamanho,
    mimetype: a.mimetype,
    documento_tipo: a.documento_tipo,
    documento_numero: a.documento_tipo ? a.documento_numero : null,
    nf_data_emissao: ehNf ? a.nf_data_emissao : null,
    nf_valor: ehNf ? a.nf_valor : null,
    nf_tomador_estabelecimento_id: a.nf_tomador_estabelecimento_id,
    nf_valor_na_conta: ehNf ? a.nf_valor_na_conta : null,
  };
}

/**
 * Decisão 285: a retenção na fonte do avulso segue as travas da PP — MEI
 * sem retenção; optante do Simples, só o ISS (decisão 180). O banco confere
 * a NF e o cartão.
 */
async function conferirRetencoes(
  supabase: ReturnType<typeof createClient>,
  fornecedorId: string | null,
  retencoes: RetencaoDoForm[] | null,
): Promise<string | null> {
  if (!retencoes || retencoes.length === 0) return null;
  // Decisão 286: o ajuste sem NF (um valor só, com motivo) não precisa de
  // fornecedor; o MEI continua sem retenção.
  const ajuste = retencoes.some((r) => r.imposto === NAO_DESTRINCHADO);
  if (ajuste && retencoes.length > 1) return "O ajuste sem NF é um valor só, sem destrinchar.";
  if (ajuste && (retencoes[0].motivo ?? "").trim().length < 10) return "Registre o motivo do ajuste sem NF (pelo menos 10 caracteres).";
  if (!fornecedorId) return ajuste ? null : "A retenção na fonte precisa do fornecedor e da NF.";
  const { data } = await supabase
    .from("fornecedores")
    .select("regime_tributario")
    .eq("id", fornecedorId)
    .maybeSingle<{ regime_tributario: RegimeTributarioFornecedor | null }>();
  const regime = data?.regime_tributario ?? null;
  if (ajuste) return regime === "mei" ? "MEI: sem retenção na fonte." : null;
  return retencaoForaDoRegime(
    regime,
    retencoes.flatMap((r) => (r.imposto === NAO_DESTRINCHADO ? [] : [r.imposto])),
  );
}

/** O que volta ao criar: o código (para o aviso na tela) e as NFs que entraram no cadastro. */
export type AvulsaCriada = { id: string; codigo: string | null; notas: string[] };

export async function criarContaAvulsa(input: unknown): Promise<Result<AvulsaCriada>> {
  const parsed = criarContaAvulsaSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Verifique os campos destacados.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }
  const gate = await checarGateFinanceiro(null, "conta_avulsa.criada");
  if (!gate.ok) return gate;
  const { session, supabase } = gate;

  const d = parsed.data;

  // Valida subtipo pertence ao tipo
  const { data: subtipo } = await supabase
    .from("plano_contas_subtipos")
    .select("tipo_id, ativo")
    .eq("id", d.plano_conta_subtipo_id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();

  if (!subtipo || subtipo.tipo_id !== d.plano_conta_tipo_id || !subtipo.ativo) {
    return {
      ok: false,
      message: "Subtipo inválido ou não pertence ao tipo escolhido.",
    };
  }

  // Decisão 285: a regional é uma regional ou o TD (a tabela da empresa); o
  // rateio livre ficou para o que já existia ("manter", só na edição).
  let rateio = d.sem_rateio ? [] : d.rateio;
  if (!d.sem_rateio && d.regional && d.regional !== "manter") {
    const r = await rateioDaRegional(supabase, session.activeTenant.id, d.empresa_id, d.regional, null);
    if (!r.ok) return r;
    rateio = r.rateio ?? [];
  }
  const foraDoRegime = await conferirRetencoes(supabase, d.fornecedor_id, d.retencoes);
  if (foraDoRegime) return { ok: false, message: foraDoRegime };

  // Código próprio, como PP e desembolso já tinham. É ele que identifica a
  // avulsa na coluna Origem da Conciliação — a descrição é texto livre e
  // não serve de identificador (28/08/2026).
  //
  // Falha aqui não derruba a criação: a avulsa sem código continua íntegra
  // e a coluna mostra travessão. Perder um lançamento por causa de um
  // rótulo seria pior do que ficar sem o rótulo.
  const { data: codigo, error: errCodigo } = await supabase.rpc(
    "gerar_codigo_avulsa",
    { p_tenant_id: session.activeTenant.id },
  );
  if (errCodigo) {
    console.error("[avulsa.codigo]", errCodigo.message);
  }

  // A conta e o rateio nascem juntos, numa transação só (decisão 069,
  // revisão de 15/09/2026). O banco recusa conta avulsa sem rateio — e só
  // consegue recusar se as duas coisas chegarem na mesma transação. Antes
  // eram duas requisições, com a conta apagada à mão se o rateio falhasse.
  const { data: contaId, error } = await supabase.rpc("criar_conta_avulsa", {
    p_dados: {
      tenant_id: session.activeTenant.id,
      codigo: (codigo as string | null) ?? null,
      empresa_id: d.empresa_id,
      descricao: d.descricao,
      valor: d.valor,
      natureza: d.natureza,
      // Tela 3.2: a avulsa nasce com as três datas iguais. A prevista é o
      // "venc. original" da aba Títulos a Pagar; a de pagamento é a que o
      // lápis repactua; a primeira fica congelada por trigger no banco.
      data_prevista_pagamento: d.data_prevista_pagamento,
      data_pagamento: d.data_prevista_pagamento,
      data_pagamento_primeira: d.data_prevista_pagamento,
      fornecedor_id: d.fornecedor_id,
      cliente_id: d.cliente_id,
      plano_conta_tipo_id: d.plano_conta_tipo_id,
      plano_conta_subtipo_id: d.plano_conta_subtipo_id,
      forma_pagamento: d.forma_pagamento,
      cartao_credito_id: d.cartao_credito_id,
      // O dia da compra escolhe a fatura; o estorno diz qual compra ele
      // desfaz. Do estorno, o gatilho `avulsa_estorno_herda_da_compra`
      // sobrescreve natureza, empresa, plano de contas, fornecedor e
      // cliente com os da compra — mandar aqui é conveniência de tela, a
      // palavra final é do banco (29/08/2026).
      data_compra: d.data_compra,
      estorno_de_avulsa_id: d.estorno_de_avulsa_id,
      criado_por: session.profile.id,
      // A avulsa nasce aprovada — o status default do banco diz isso, e
      // `chk_avulsa_aprovada_consistente` EXIGE os dois carimbos em toda
      // linha. Sem eles nenhuma avulsa entrava: a tabela estava vazia
      // desde 12/08/2026, quando a constraint chegou (28/08/2026).
      //
      // Quem aprova é quem cria: o gate acima só deixa passar admin ou
      // financeiro, que é exatamente quem aprovaria depois.
      aprovada_em: new Date().toISOString(),
      aprovada_por: session.profile.id,
    },
    p_rateio: rateio,
  });

  if (error || !contaId) {
    console.error("[avulsa.criar]", error?.message);
    return { ok: false, message: error?.message ?? "Falha ao criar conta avulsa." };
  }
  const conta = { id: contaId as string };

  // Decisão 285: os documentos, as NFs no cadastro único de notas e as
  // retenções numa transação só, pela função do banco. Falhou, a conta sai:
  // um avulso sem a NF que o financeiro anexou (ou com a nota estourando o
  // saldo) seria pior que o erro na tela.
  if (d.anexos.length > 0 || (d.retencoes?.length ?? 0) > 0) {
    const { error: docErr } = await supabase.rpc("salvar_documentos_da_conta_avulsa", {
      p_conta_avulsa_id: conta.id,
      p_anexos: d.anexos.map(anexoParaOBanco),
      p_retencoes: d.retencoes ?? [],
    });
    if (docErr) {
      await supabase.from("contas_avulsas").delete().eq("id", conta.id);
      console.error("[avulsa.criar.documentos]", docErr.message);
      return { ok: false, message: docErr.message };
    }
  }

  // Compra parcelada no cartão: o valor que veio é o TOTAL, e a RPC
  // reparte. As N linhas nascem numa transação só — três parcelas com a
  // segunda faltando seria pior do que nenhuma.
  //
  // ⚠️ Tem que vir DEPOIS do rateio: a RPC copia o rateio da cabeça para
  // as irmãs, e rodando antes ela não achava nada para copiar — as
  // parcelas nasciam sem regional enquanto a primeira tinha (29/08/2026).
  if (d.parcelas > 1 && d.forma_pagamento === "cartao_credito") {
    const { error: errParcelas } = await supabase.rpc(
      "parcelar_compra_cartao",
      { p_cabeca_id: conta.id, p_parcelas: d.parcelas },
    );
    if (errParcelas) {
      // Aqui SIM desfaz: uma compra que devia ser em 3x e ficou em 1x
      // com o valor cheio na primeira fatura é pior que erro na tela.
      await supabase.from("contas_avulsas").delete().eq("id", conta.id);
      console.error("[avulsa.parcelar]", errParcelas.message);
      return {
        ok: false,
        message: errParcelas.message ?? "Falha ao parcelar a compra.",
      };
    }
  }

  await logAuditEvent({
    acao: "conta_avulsa.criada",
    tenantId: session.activeTenant.id,
    entidadeTipo: "conta_avulsa",
    entidadeId: conta.id,
    metadata: {
      descricao: d.descricao,
      valor: Number(d.valor),
      natureza: d.natureza,
      empresa_id: d.empresa_id,
      forma_pagamento: d.forma_pagamento,
      cartao_credito_id: d.cartao_credito_id,
      anexos_count: d.anexos.length,
      nfs_count: d.anexos.filter((a) => a.documento_tipo === "nota_fiscal").length,
      retencoes: d.retencoes ?? [],
      regional: d.regional,
    },
  });

  const { data: criada } = await supabase.from("contas_avulsas").select("codigo").eq("id", conta.id).maybeSingle<{ codigo: string | null }>();

  revalidatePath("/financeiro/contas-a-pagar");
  revalidatePath("/financeiro/notas-fiscais");
  return {
    ok: true,
    id: conta.id,
    codigo: criada?.codigo ?? null,
    notas: d.anexos.filter((a) => a.documento_tipo === "nota_fiscal" && a.documento_numero).map((a) => String(a.documento_numero)),
  };
}

export async function editarContaAvulsa(
  id: string,
  input: unknown,
): Promise<Result> {
  const parsed = editarContaAvulsaSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Verifique os campos destacados.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }
  const gate = await checarGateFinanceiro(id, "conta_avulsa.editada");
  if (!gate.ok) return gate;
  const { session, supabase } = gate;

  const { data: atual } = await supabase
    .from("contas_avulsas")
    .select("*")
    .eq("id", id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();

  if (!atual) return { ok: false, message: "Conta avulsa não encontrada." };
  if (atual.status !== "aprovada") {
    return {
      ok: false,
      message:
        "Só conta aprovada pode ser editada. Para alterar uma baixada, cancele a baixa antes.",
    };
  }

  // No cartão, o formulário não tem data prevista (é o vencimento da fatura,
  // que o banco calcula ao criar) e manda nula. Ao editar, fica a que está:
  // gravar o nulo apagava a data e a de pagamento (30/11/2026).
  const d = {
    ...parsed.data,
    data_prevista_pagamento:
      parsed.data.forma_pagamento === "cartao_credito" && parsed.data.data_prevista_pagamento == null
        ? (atual.data_prevista_pagamento as string | null)
        : parsed.data.data_prevista_pagamento,
  };

  // Com baixa parcial (decisão 125), o valor não desce ao que já foi pago:
  // igual, a conta ficaria quitada sem virar baixada; abaixo, pago a mais.
  const baixado = await baixadoDaAvulsa(supabase, id);
  if (baixado > 0 && Number(d.valor) <= baixado + 0.004) {
    return {
      ok: false,
      message: `O valor precisa ficar acima do que já foi baixado (${reais(baixado)}). Para reduzir mais, cancele as baixas antes.`,
    };
  }

  // Valida subtipo pertence ao tipo
  const { data: subtipo } = await supabase
    .from("plano_contas_subtipos")
    .select("tipo_id, ativo")
    .eq("id", d.plano_conta_subtipo_id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();

  if (!subtipo || subtipo.tipo_id !== d.plano_conta_tipo_id || !subtipo.ativo) {
    return {
      ok: false,
      message: "Subtipo inválido ou não pertence ao tipo escolhido.",
    };
  }

  // Compara campo a campo pra montar histórico
  const camposComparaveis = [
    "descricao",
    "valor",
    "natureza",
    "data_prevista_pagamento",
    "fornecedor_id",
    "cliente_id",
    "plano_conta_tipo_id",
    "plano_conta_subtipo_id",
    "forma_pagamento",
    "cartao_credito_id",
  ] as const;

  const historicoRows: Array<{
    tenant_id: string;
    conta_avulsa_id: string;
    campo_alterado: string;
    valor_anterior: string | null;
    valor_novo: string | null;
    alterado_por: string;
  }> = [];

  const camposAlterados: string[] = [];

  for (const campo of camposComparaveis) {
    const antes = atual[campo as keyof typeof atual] as unknown;
    const depois = d[campo as keyof typeof d] as unknown;
    // Normaliza null vs undefined vs "" pra comparação estável
    const antesStr = antes == null ? null : String(antes);
    const depoisStr = depois == null ? null : String(depois);
    if (antesStr !== depoisStr) {
      camposAlterados.push(campo);
      historicoRows.push({
        tenant_id: session.activeTenant.id,
        conta_avulsa_id: id,
        campo_alterado: campo,
        valor_anterior: antesStr,
        valor_novo: depoisStr,
        alterado_por: session.profile.id,
      });
    }
  }

  // Carrega rateio atual pra comparar (independente de outros campos terem mudado)
  const { data: rateioAtual } = await supabase
    .from("contas_avulsas_regionais")
    .select("regional_id, percentual")
    .eq("conta_avulsa_id", id)
    .eq("tenant_id", session.activeTenant.id);

  // Decisão 285: a regional (uma ou o TD) vira o rateio; "manter" deixa o
  // rateio livre de antes como está.
  const rateioDeAgora = (rateioAtual ?? []).map((x) => ({ regional_id: x.regional_id, percentual: Number(x.percentual) }));
  let rateioNovo = d.sem_rateio ? [] : d.rateio;
  if (!d.sem_rateio && d.regional === "manter") {
    rateioNovo = rateioDeAgora;
  } else if (!d.sem_rateio && d.regional) {
    const r = await rateioDaRegional(supabase, session.activeTenant.id, atual.empresa_id, d.regional, rateioDeAgora);
    if (!r.ok) return r;
    rateioNovo = r.rateio ?? rateioDeAgora;
  }
  const foraDoRegime = await conferirRetencoes(supabase, d.fornecedor_id, d.retencoes);
  if (foraDoRegime) return { ok: false, message: foraDoRegime };
  const mexeNosDocumentos = d.anexos !== null || d.retencoes !== null;

  // Normaliza pra comparar
  function normalizar(
    rows: Array<{ regional_id: string; percentual: number | string }>,
  ) {
    return rows
      .map((r) => `${r.regional_id}:${Number(r.percentual).toFixed(2)}`)
      .sort()
      .join("|");
  }
  const antesStr = normalizar(rateioAtual ?? []);
  const depoisStr = normalizar(rateioNovo);
  const rateioMudou = antesStr !== depoisStr;

  if (camposAlterados.length === 0 && !rateioMudou && !mexeNosDocumentos) {
    // Nada mudou, retorna OK sem tocar em nada.
    return { ok: true, id };
  }

  // UPDATE dos campos da conta (apenas se algum campo mudou)
  if (camposAlterados.length > 0) {
    const { error: updErr } = await supabase
      .from("contas_avulsas")
      .update({
        descricao: d.descricao,
        valor: d.valor,
        natureza: d.natureza,
        data_prevista_pagamento: d.data_prevista_pagamento,
        // A data de pagamento só acompanha a correção da prevista enquanto
        // ninguém a repactuou (Tela 3.2). Se já divergiu, a escolha do
        // financeiro no lápis vale mais que a correção feita aqui — e a
        // primeira data é congelada por trigger de qualquer jeito.
        ...(atual.data_pagamento == null ||
        atual.data_pagamento === atual.data_prevista_pagamento
          ? { data_pagamento: d.data_prevista_pagamento }
          : {}),
        fornecedor_id: d.fornecedor_id,
        cliente_id: d.cliente_id,
        plano_conta_tipo_id: d.plano_conta_tipo_id,
        plano_conta_subtipo_id: d.plano_conta_subtipo_id,
        forma_pagamento: d.forma_pagamento,
        cartao_credito_id: d.cartao_credito_id,
      })
      .eq("id", id)
      .eq("tenant_id", session.activeTenant.id);

    if (updErr) {
      return { ok: false, message: `Falha ao atualizar: ${updErr.message}` };
    }

    // INSERT histórico dos campos escalares
    // Não é transacional entre chamadas do supabase-js — em caso de falha do
    // histórico, o UPDATE persiste. Aceitável: histórico é audit, não afeta lógica.
    if (historicoRows.length > 0) {
      const { error: histErr } = await supabase
        .from("contas_avulsas_historico")
        .insert(historicoRows);
      if (histErr) console.error("[avulsa.editar.historico]", histErr.message);
    }

    await logAuditEvent({
      acao: "conta_avulsa.editada",
      tenantId: session.activeTenant.id,
      entidadeTipo: "conta_avulsa",
      entidadeId: id,
      metadata: { campos_alterados: camposAlterados },
    });
  }

  // Rateio regional: delete-all + insert-all se mudou
  if (rateioMudou) {
    // Apaga e grava numa transação só: a conta nunca fica sem rateio no
    // meio da troca — e o banco recusaria se ficasse (15/09/2026).
    const { error: rateioErr } = await supabase.rpc(
      "substituir_rateio_conta_avulsa",
      { p_conta_avulsa_id: id, p_rateio: rateioNovo },
    );
    if (rateioErr) {
      return {
        ok: false,
        message: `Falha ao salvar rateio: ${rateioErr.message}`,
      };
    }

    // Histórico: 1 row consolidada pro rateio
    await supabase.from("contas_avulsas_historico").insert({
      tenant_id: session.activeTenant.id,
      conta_avulsa_id: id,
      campo_alterado: "rateio",
      valor_anterior: JSON.stringify(rateioAtual ?? []),
      valor_novo: JSON.stringify(rateioNovo),
      alterado_por: session.profile.id,
    });

    await logAuditEvent({
      acao: "conta_avulsa.rateio_alterado",
      tenantId: session.activeTenant.id,
      entidadeTipo: "conta_avulsa",
      entidadeId: id,
      metadata: {
        linhas_anteriores: (rateioAtual ?? []).length,
        linhas_novas: rateioNovo.length,
      },
    });
  }

  // Decisão 285: os documentos e as retenções, pela mesma função da criação.
  // O arquivo que saiu da lista sai do bucket depois que o banco aceitou.
  if (mexeNosDocumentos) {
    let removidos: string[] = [];
    if (d.anexos !== null) {
      const { data: gravados } = await supabase
        .from("contas_avulsas_anexos")
        .select("id, arquivo_path")
        .eq("conta_avulsa_id", id)
        .eq("tenant_id", session.activeTenant.id);
      const ficam = new Set(d.anexos.map((a) => a.id).filter(Boolean));
      removidos = ((gravados ?? []) as Array<{ id: string; arquivo_path: string }>)
        .filter((g) => !ficam.has(g.id))
        .map((g) => g.arquivo_path);
    }
    const { error: docErr } = await supabase.rpc("salvar_documentos_da_conta_avulsa", {
      p_conta_avulsa_id: id,
      p_anexos:
        d.anexos === null
          ? await anexosGravadosParaOBanco(supabase, id, session.activeTenant.id)
          : d.anexos.map(anexoParaOBanco),
      p_retencoes: d.retencoes,
    });
    if (docErr) {
      console.error("[avulsa.editar.documentos]", docErr.message);
      return { ok: false, message: docErr.message };
    }
    if (removidos.length > 0) {
      const { error: rmErr } = await supabase.storage.from("contas-avulsas").remove(removidos);
      if (rmErr) console.error("[avulsa.editar.storage]", rmErr.message);
    }
    await logAuditEvent({
      acao: "conta_avulsa.documentos_salvos",
      tenantId: session.activeTenant.id,
      entidadeTipo: "conta_avulsa",
      entidadeId: id,
      metadata: {
        anexos_count: d.anexos?.length ?? null,
        anexos_removidos: removidos.length,
        retencoes: d.retencoes,
      },
    });
  }

  revalidatePath("/financeiro/contas-a-pagar");
  revalidatePath(`/financeiro/contas-a-pagar/avulsa/${id}`);
  revalidatePath("/financeiro/notas-fiscais");
  return { ok: true, id };
}

/** Os documentos já gravados, no formato da função — para salvar só as
 *  retenções sem mexer nos arquivos. */
async function anexosGravadosParaOBanco(supabase: ReturnType<typeof createClient>, contaId: string, tenantId: string) {
  const { data } = await supabase
    .from("contas_avulsas_anexos")
    .select(
      "id, arquivo_path, arquivo_nome_original, arquivo_tamanho_bytes, arquivo_mimetype, documento_tipo, documento_numero, nf_data_emissao, nf_valor, nf_tomador_estabelecimento_id, nf_valor_na_conta",
    )
    .eq("conta_avulsa_id", contaId)
    .eq("tenant_id", tenantId);
  return ((data ?? []) as Array<Record<string, unknown>>).map((a) => ({
    id: a.id,
    path: a.arquivo_path,
    nome: a.arquivo_nome_original,
    tamanho: Number(a.arquivo_tamanho_bytes),
    mimetype: a.arquivo_mimetype,
    documento_tipo: a.documento_tipo,
    documento_numero: a.documento_numero,
    nf_data_emissao: a.nf_data_emissao,
    nf_valor: a.nf_valor == null ? null : Number(a.nf_valor),
    nf_tomador_estabelecimento_id: a.nf_tomador_estabelecimento_id,
    nf_valor_na_conta: a.nf_valor_na_conta == null ? null : Number(a.nf_valor_na_conta),
  }));
}

export async function excluirContaAvulsa(
  id: string,
  opts?: { parar_recorrencia?: boolean },
): Promise<Result> {
  const gate = await checarGateFinanceiro(id, "conta_avulsa.excluida");
  if (!gate.ok) return gate;
  const { session, supabase } = gate;

  const { data: atual } = await supabase
    .from("contas_avulsas")
    .select("id, status, descricao, valor, natureza, recorrente_id")
    .eq("id", id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();

  if (!atual) return { ok: false, message: "Conta avulsa não encontrada." };
  if (atual.status !== "aprovada") {
    return {
      ok: false,
      message:
        "Baixa registrada. Para excluir, cancele a baixa antes.",
    };
  }
  // Baixa parcial (decisão 125): a conta segue "aprovada", mas tem
  // lançamento. Barra ANTES de apagar os anexos do Storage.
  if ((await baixadoDaAvulsa(supabase, id)) > 0) {
    return {
      ok: false,
      message: "Esta conta já tem baixa parcial. Para excluir, cancele as baixas antes.",
    };
  }

  // Carrega anexos pra deletar do storage antes do row cascade
  const { data: anexos } = await supabase
    .from("contas_avulsas_anexos")
    .select("arquivo_path")
    .eq("conta_avulsa_id", id);

  if (anexos && anexos.length > 0) {
    const paths = anexos.map((a) => a.arquivo_path);
    const { error: rmErr } = await supabase.storage
      .from("contas-avulsas")
      .remove(paths);
    if (rmErr) console.error("[avulsa.excluir.storage]", rmErr.message);
  }

  const { error } = await supabase
    .from("contas_avulsas")
    .delete()
    .eq("id", id)
    .eq("tenant_id", session.activeTenant.id);

  if (error) return { ok: false, message: `Falha ao excluir: ${error.message}` };

  await logAuditEvent({
    acao: "conta_avulsa.excluida",
    tenantId: session.activeTenant.id,
    entidadeTipo: "conta_avulsa",
    entidadeId: id,
    metadata: {
      descricao: atual.descricao,
      valor: Number(atual.valor),
      natureza: atual.natureza,
    },
  });

  // Pausa template recorrente se solicitado e a conta era gerada por um.
  if (opts?.parar_recorrencia && atual.recorrente_id) {
    const { error: pauseErr } = await supabase
      .from("contas_avulsas_recorrentes")
      .update({ ativo: false })
      .eq("id", atual.recorrente_id)
      .eq("tenant_id", session.activeTenant.id);

    if (!pauseErr) {
      await logAuditEvent({
        acao: "conta_recorrente.pausada",
        tenantId: session.activeTenant.id,
        entidadeTipo: "conta_recorrente",
        entidadeId: atual.recorrente_id,
        metadata: {
          origem: "excluir_ocorrencia_avulsa",
          avulsa_id: id,
        },
      });
      revalidatePath(
        `/financeiro/contas-a-pagar/recorrente/${atual.recorrente_id}`,
      );
    } else {
      console.error("[avulsa.excluir.pausar_recorrente]", pauseErr.message);
    }
  }

  revalidatePath("/financeiro/contas-a-pagar");
  return { ok: true, id };
}

export async function darBaixaAvulsa(input: unknown): Promise<Result> {
  const parsed = baixaAvulsaSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Entrada inválida.",
    };
  }
  const gate = await checarGateFinanceiro(
    parsed.data.conta_avulsa_id,
    "conta_avulsa.baixada",
  );
  if (!gate.ok) return gate;
  const { session, supabase } = gate;

  const { data: atual } = await supabase
    .from("contas_avulsas")
    .select("id, status, descricao, valor, natureza")
    .eq("id", parsed.data.conta_avulsa_id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();

  if (!atual) return { ok: false, message: "Conta avulsa não encontrada." };
  if (atual.status !== "aprovada") {
    return { ok: false, message: "Só avulsa aprovada pode ser baixada." };
  }
  // Decisão 285: a conta com retenção na fonte paga o líquido e lança o
  // retido; esta baixa rápida paga o valor cheio. A de Títulos a Pagar abre
  // com a retenção do lançamento.
  const { count: comRetencao } = await supabase
    .from("contas_avulsas_retencoes")
    .select("id", { count: "exact", head: true })
    .eq("conta_avulsa_id", parsed.data.conta_avulsa_id);
  if ((comRetencao ?? 0) > 0) {
    return {
      ok: false,
      message: "Esta conta tem retenção na fonte. Dê baixa em Títulos a Pagar: a baixa abre com a retenção e paga o líquido.",
    };
  }

  const { data: lancId, error } = await supabase.rpc("dar_baixa_avulsa", {
    p_conta_avulsa_id: parsed.data.conta_avulsa_id,
    p_pago_em: parsed.data.pago_em,
    p_conta_bancaria_id: parsed.data.conta_bancaria_id,
  });

  if (error) return { ok: false, message: `Falha ao dar baixa: ${error.message}` };

  await logAuditEvent({
    acao: "conta_avulsa.baixada",
    tenantId: session.activeTenant.id,
    entidadeTipo: "conta_avulsa",
    entidadeId: parsed.data.conta_avulsa_id,
    metadata: {
      descricao: atual.descricao,
      valor: Number(atual.valor),
      pago_em: parsed.data.pago_em,
      conta_bancaria_id: parsed.data.conta_bancaria_id,
      lancamento_id: lancId,
    },
  });
  await logAuditEvent({
    acao: "lancamento_financeiro.criado",
    tenantId: session.activeTenant.id,
    entidadeTipo: "lancamento_financeiro",
    entidadeId: lancId as string,
    metadata: {
      origem: "avulsa_baixa",
      conta_avulsa_id: parsed.data.conta_avulsa_id,
      valor: Number(atual.valor),
      natureza: atual.natureza,
    },
  });

  revalidatePath("/financeiro/contas-a-pagar");
  revalidatePath("/financeiro/conciliacao");
  revalidatePath(
    `/financeiro/contas-a-pagar/avulsa/${parsed.data.conta_avulsa_id}`,
  );
  return { ok: true, id: parsed.data.conta_avulsa_id };
}

/**
 * Cancela a baixa de uma conta avulsa, pela tela de detalhe dela
 * (decisão 120, 29/09/2026). O lançamento sai do extrato, sem linha nova, e
 * a conta volta para aprovada; o log de auditoria é gravado pela função do
 * banco, na mesma transação. Até aqui esta action chamava
 * `estornar_baixa_avulsa`, que desfazia com um lançamento reverso datado
 * de hoje.
 *
 * O que só existe aqui, e não no popup de Títulos a Pagar: pausar a
 * recorrência que gerou a conta.
 */
export async function cancelarBaixaAvulsa(input: unknown): Promise<Result> {
  const parsed = estornoAvulsaComRecorrenciaSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Entrada inválida.",
    };
  }
  const gate = await checarGateFinanceiro(
    parsed.data.conta_avulsa_id,
    "conta_avulsa.baixa_cancelada",
  );
  if (!gate.ok) return gate;
  const { session, supabase } = gate;

  const { data: atual } = await supabase
    .from("contas_avulsas")
    .select("id, status, descricao, recorrente_id")
    .eq("id", parsed.data.conta_avulsa_id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();

  if (!atual) return { ok: false, message: "Conta avulsa não encontrada." };
  // Paga, ou parcial (decisão 125): a parcial segue "aprovada", mas tem
  // baixa. O banco cancela a mais recente.
  if (atual.status !== "baixada" && (await baixadoDaAvulsa(supabase, atual.id)) <= 0) {
    return {
      ok: false,
      message: "Esta conta não tem baixa para cancelar.",
    };
  }

  const { error } = await supabase.rpc("cancelar_baixa_avulsa", {
    p_conta_avulsa_id: parsed.data.conta_avulsa_id,
    p_motivo: parsed.data.motivo,
  });

  if (error) {
    console.error("[avulsa.cancelar_baixa]", error.message);
    const limpa = error.message.replace(/^.*?(?:ERROR|erro):\s*/i, "").trim();
    return {
      ok: false,
      message:
        limpa && !/["]|\b[a-z]+_[a-z_]+\b/.test(limpa)
          ? limpa
          : "Não foi possível cancelar a baixa. Tente novamente.",
    };
  }

  // Pausa template recorrente se solicitado e a conta era gerada por um.
  if (parsed.data.parar_recorrencia && atual.recorrente_id) {
    const { error: pauseErr } = await supabase
      .from("contas_avulsas_recorrentes")
      .update({ ativo: false })
      .eq("id", atual.recorrente_id)
      .eq("tenant_id", session.activeTenant.id);

    if (!pauseErr) {
      await logAuditEvent({
        acao: "conta_recorrente.pausada",
        tenantId: session.activeTenant.id,
        entidadeTipo: "conta_recorrente",
        entidadeId: atual.recorrente_id,
        metadata: {
          origem: "cancelar_baixa_avulsa",
          avulsa_id: parsed.data.conta_avulsa_id,
        },
      });
      revalidatePath(
        `/financeiro/contas-a-pagar/recorrente/${atual.recorrente_id}`,
      );
    } else {
      console.error("[avulsa.cancelar_baixa.pausar_recorrente]", pauseErr.message);
    }
  }

  revalidatePath("/financeiro/contas-a-pagar");
  revalidatePath("/financeiro/conciliacao");
  revalidatePath(
    `/financeiro/contas-a-pagar/avulsa/${parsed.data.conta_avulsa_id}`,
  );
  return { ok: true, id: parsed.data.conta_avulsa_id };
}

export async function signedUrlAnexoAvulsa(
  anexoId: string,
): Promise<{ ok: true; url: string } | Err> {
  const gate = await checarGateFinanceiro(null, "conta_avulsa_anexo.signed_url");
  if (!gate.ok) return gate;
  const { session, supabase } = gate;

  const { data: anexo } = await supabase
    .from("contas_avulsas_anexos")
    .select("arquivo_path, tenant_id")
    .eq("id", anexoId)
    .maybeSingle();

  if (!anexo || anexo.tenant_id !== session.activeTenant.id) {
    return { ok: false, message: "Anexo não encontrado." };
  }

  const { data, error } = await supabase.storage
    .from("contas-avulsas")
    .createSignedUrl(anexo.arquivo_path, 60);

  if (error || !data) return { ok: false, message: "Falha ao gerar URL." };
  return { ok: true, url: data.signedUrl };
}
