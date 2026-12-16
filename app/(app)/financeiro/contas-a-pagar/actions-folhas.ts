"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import { checarPermissao } from "@/lib/permissoes-server";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { linhaFolhaSchema } from "@/lib/validations/rh-folhas";
import {
  dadosBancariosColaboradorSchema,
  TIPOS_CHAVE_PIX,
  TIPOS_CONTA_BANCARIA,
} from "@/lib/validations/rh-colaboradores";
import { normalizarChavePix } from "@/lib/pix";
import { carregarColaboradoresPagamento } from "@/lib/financeiro/colaboradores-pagamento";
import type { DocumentoTipo, FolhaOrigem, TipoContratacao } from "@/lib/types";
import { escopoDaLinhaDaFolha } from "@/lib/nf/escopo-da-folha";
import { precisaConferirCnpj } from "@/lib/nf/emissor-da-nf";
import {
  dataDePagamentoDaFolha,
  descricaoDoTituloDeFolha,
  linhaComNfDePj,
  subtipoCodigoParaContratacao,
  type FolhaTipoParaDescricao,
  type RetencaoDaNota,
  type RetencaoParaGravar,
} from "@/lib/financeiro/retencao-da-folha";

type ActionResult<T = Record<string, unknown>> =
  | ({ ok: true } & T)
  | { ok: false; message: string; fieldErrors?: Record<string, string[]> };

/** Decisão 311: o que a conferência da aprovação manda (o pop-up "Aprovar"
 *  da PP, para a folha). A aprovação em lote não manda nada disso. */
export type AprovacaoDaFolhaInput = {
  data_pagamento: string;
  forma_pagamento: "pix" | "transferencia";
  nf: {
    numero: string;
    emissao: string;
    valor: number;
    tomador_estabelecimento_id: string;
  } | null;
  retencoes: RetencaoParaGravar[];
  /** Decisão 322: a linha com mais de um arquivo. Cada um com o tipo e, se for
   *  NF, os dados e a retenção dela; `nf` e `retencoes` ficam vazios. Null na
   *  linha com um arquivo só, que segue a 311. */
  documentos: DocumentoDaAprovacao[] | null;
};

export type DocumentoDaAprovacao = {
  anexo_id: string;
  tipo: DocumentoTipo;
  nf: NonNullable<AprovacaoDaFolhaInput["nf"]> | null;
  retencoes: RetencaoDaNota[];
};

type AnexoDaLinha = {
  id: string;
  arquivo_path: string;
  arquivo_nome: string;
  arquivo_tamanho_bytes: number;
  documento_tipo: DocumentoTipo | null;
  emissor_cnpj: string | null;
  emissor_lido_em: string | null;
};

function validarAprovacao(
  a: AprovacaoDaFolhaInput,
): ({ ok: true } & AprovacaoDaFolhaInput) | { ok: false; message: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a?.data_pagamento ?? "")) {
    return { ok: false, message: "Informe a data de pagamento." };
  }
  if (a.forma_pagamento !== "pix" && a.forma_pagamento !== "transferencia") {
    return { ok: false, message: "Escolha como vai ser pago." };
  }
  if (!Array.isArray(a.retencoes)) return { ok: false, message: "Retenções inválidas." };
  if (a.nf) {
    if (!a.nf.numero?.trim()) return { ok: false, message: "Informe o número da NF." };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(a.nf.emissao ?? "")) return { ok: false, message: "Informe a data de emissão da NF." };
    if (!(Number(a.nf.valor) > 0)) return { ok: false, message: "Informe o valor da NF." };
    if (!a.nf.tomador_estabelecimento_id) return { ok: false, message: "Escolha o CNPJ tomador da NF." };
  }
  for (const d of a.documentos ?? []) {
    if (d.tipo !== "nota_fiscal") continue;
    if (
      !d.nf?.numero?.trim() ||
      !/^\d{4}-\d{2}-\d{2}$/.test(d.nf.emissao ?? "") ||
      !(Number(d.nf.valor) > 0) ||
      !d.nf.tomador_estabelecimento_id
    ) {
      return { ok: false, message: "Complete cada NF: número, emissão, valor e CNPJ tomador." };
    }
  }
  const destrinchada = a.retencoes.some((r) => r.imposto !== "NAO_DESTRINCHADO");
  if (destrinchada && !a.nf) {
    return { ok: false, message: "A retenção destrinchada precisa dos dados da NF (número, emissão, valor e CNPJ tomador)." };
  }
  return { ok: true, ...a };
}

/**
 * Valor em centavos inteiros. Compara-se valor como número, nunca como
 * texto: o banco devolve `12000` e o formulário manda `"12000.00"`, e a
 * comparação de texto via edição onde não houve nenhuma (decisão 132).
 */
function centavos(v: string | number): number {
  return Math.round(Number(v) * 100);
}

/** A mesma alocação, venha do banco (`100`) ou da tela (`"100.00"`). */
function chaveAlocacao(a: {
  empresa_id: string;
  regional_id: string;
  percentual: string | number;
}): string {
  return `${a.empresa_id}|${a.regional_id}|${centavos(a.percentual)}`;
}

function competenciaLabel(ano: number, mes: number): string {
  return `${String(mes).padStart(2, "0")}/${ano}`;
}

function chaveCompetencia(ano: number, mes: number): string {
  return `${ano}-${String(mes).padStart(2, "0")}`;
}

function revalidarFolha(ano: number, mes: number) {
  revalidatePath("/rh");
  revalidatePath("/rh/folhas");
  revalidatePath(`/rh/folhas/${chaveCompetencia(ano, mes)}`);
  revalidatePath("/financeiro/contas-a-pagar");
}

// ---------------------------------------------------------------------
// Pagamento do colaborador, informado na aprovação (decisão 132)
// ---------------------------------------------------------------------

/** O que a tela manda: os campos do card de dados bancários do RH. */
export type PagamentoDaFolhaInput = {
  banco_codigo: string;
  banco_nome: string;
  agencia: string;
  agencia_dv: string;
  conta: string;
  conta_dv: string;
  tipo_conta: string;
  pix_tipo: string;
  pix_chave: string;
};

type PagamentoValidado = {
  banco_codigo: string | null;
  banco_nome: string | null;
  agencia: string | null;
  agencia_dv: string | null;
  conta: string | null;
  conta_dv: string | null;
  tipo_conta: string | null;
  pix_tipo: string | null;
  pix_chave: string | null;
};

/**
 * A mesma régua do cadastro do RH (`dadosBancariosColaboradorSchema`,
 * decisão 101): chave no formato do banco e conta começada tem de estar
 * completa. O que não sairia certo no arquivo não se grava.
 */
function validarPagamento(
  p: PagamentoDaFolhaInput,
):
  | { ok: true; data: PagamentoValidado }
  | { ok: false; fieldErrors: Record<string, string[]> } {
  const tipoConta = (TIPOS_CONTA_BANCARIA as readonly string[]).includes(p.tipo_conta)
    ? (p.tipo_conta as (typeof TIPOS_CONTA_BANCARIA)[number])
    : undefined;
  const pixTipo = (TIPOS_CHAVE_PIX as readonly string[]).includes(p.pix_tipo)
    ? (p.pix_tipo as (typeof TIPOS_CHAVE_PIX)[number])
    : undefined;
  const parsed = dadosBancariosColaboradorSchema.safeParse({
    banco_codigo: p.banco_codigo ?? "",
    banco_nome: p.banco_nome ?? "",
    agencia: p.agencia ?? "",
    agencia_dv: p.agencia_dv ?? "",
    conta: p.conta ?? "",
    conta_dv: p.conta_dv ?? "",
    tipo_conta: tipoConta,
    pix_tipo: pixTipo,
    pix_chave: p.pix_chave ?? "",
  });
  if (!parsed.success) {
    return { ok: false, fieldErrors: parsed.error.flatten().fieldErrors };
  }
  return {
    ok: true,
    data: {
      ...parsed.data,
      // A chave grava no formato do banco (decisão 090), como no RH.
      pix_chave:
        normalizarChavePix(parsed.data.pix_tipo, parsed.data.pix_chave) ?? null,
    },
  };
}

/** Grava pelo RPC (o financeiro não escreve direto em `colaboradores`). */
async function gravarPagamento(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
  colaboradorId: string,
  folhaId: string,
  dados: PagamentoValidado,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const { error } = await supabase.rpc("atualizar_pagamento_colaborador", {
    p_colaborador_id: colaboradorId,
    p_dados: dados,
  });
  if (error) {
    console.error("[folha.pagamento]", error.message);
    return {
      ok: false,
      message: error.message.includes("check constraint")
        ? "Dados de pagamento fora do formato da remessa. Confira a chave e a conta."
        : "Não foi possível gravar os dados de pagamento.",
    };
  }
  await logAuditEvent({
    acao: "colaborador.dados_bancarios_editados",
    tenantId,
    entidadeTipo: "colaborador",
    entidadeId: colaboradorId,
    metadata: {
      origem: "aprovacao_folha",
      folha_id: folhaId,
      tem_banco: dados.banco_codigo !== null,
      tem_pix: dados.pix_chave !== null,
    },
  });
  return { ok: true };
}

/**
 * Grava só o pagamento do colaborador, sem aprovar a linha — para quem
 * quer deixar a chave certa antes de decidir o valor.
 */
export async function salvarPagamentoDaFolha(
  folhaId: string,
  pagamento: PagamentoDaFolhaInput,
): Promise<ActionResult> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.folhas.aprovar_financeiro");
  if (!gate.ok) return gate;

  const supabase = createClient();
  const tenantId = session.activeTenant.id;

  const { data: folha } = await supabase
    .from("folhas_pagamento")
    .select("id, colaborador_id, competencia_ano, competencia_mes")
    .eq("id", folhaId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (!folha) return { ok: false, message: "Linha da folha não encontrada." };

  const validado = validarPagamento(pagamento);
  if (!validado.ok) {
    return {
      ok: false,
      message: "Verifique os dados de pagamento.",
      fieldErrors: validado.fieldErrors,
    };
  }

  const gravado = await gravarPagamento(
    supabase,
    tenantId,
    folha.colaborador_id,
    folhaId,
    validado.data,
  );
  if (!gravado.ok) return gravado;

  revalidarFolha(folha.competencia_ano, folha.competencia_mes);
  return { ok: true, id: folhaId };
}

/**
 * Reprova uma linha de folha. Devolve pro RH com motivo.
 * Status: enviada → pendente_correcao.
 */
export async function reprovarLinhaFolha(
  folhaId: string,
  motivo: string,
): Promise<ActionResult> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.folhas.aprovar_financeiro");
  if (!gate.ok) return gate;

  const motivoLimpo = (motivo ?? "").trim();
  if (motivoLimpo.length < 3) {
    return {
      ok: false,
      message: "Escreva o motivo da pendência (mínimo 3 caracteres).",
    };
  }

  const supabase = createClient();
  const tenantId = session.activeTenant.id;

  const { data: folha, error: folhaError } = await supabase
    .from("folhas_pagamento")
    .select("id, status, competencia_ano, competencia_mes, colaborador_id")
    .eq("id", folhaId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (folhaError || !folha) {
    return { ok: false, message: "Linha da folha não encontrada." };
  }
  if (folha.status !== "enviada") {
    return {
      ok: false,
      message: `Linha em status "${folha.status}" não pode ser reprovada agora.`,
    };
  }

  const { error: upError } = await supabase
    .from("folhas_pagamento")
    .update({
      status: "pendente_correcao",
      motivo_pendencia: motivoLimpo,
      reprovada_em: new Date().toISOString(),
      reprovada_por: session.profile.id,
    })
    .eq("id", folhaId);
  if (upError) {
    console.error("[folha.reprovar]", upError.message);
    return { ok: false, message: "Não foi possível reprovar." };
  }

  await logAuditEvent({
    acao: "folha.linha.reprovada",
    tenantId,
    entidadeTipo: "folha",
    entidadeId: folhaId,
    metadata: {
      colaborador_id: folha.colaborador_id,
      competencia: chaveCompetencia(folha.competencia_ano, folha.competencia_mes),
      motivo: motivoLimpo,
    },
  });

  revalidarFolha(folha.competencia_ano, folha.competencia_mes);
  return { ok: true, id: folhaId };
}

/**
 * Aprova uma linha de folha. O financeiro pode ajustar, antes de aprovar,
 * o valor a pagar e a alocação (no snapshot da folha) e o pagamento do
 * colaborador. Ao aprovar:
 *
 *   1. Aplica as edições na linha (valor e alocação)
 *   2. Grava o pagamento no cadastro do colaborador, se veio
 *   3. Cria UM título por empresa da alocação — na folha de hoje, um por
 *      pessoa —, com o rateio de regional dentro (decisão 132). Antes era
 *      um título por regional: quem tinha rateio recebia 2 ou 4 PIX.
 *   4. Muda o status para 'aprovada'
 *
 * O salário do cadastro não muda mais aqui (decisão 132, que revoga a D5
 * da decisão 097): o valor da folha é o que se paga no mês — líquido,
 * proporcional, com ISS descontado —, e salário é assunto do RH, na tela
 * do colaborador.
 */
export async function aprovarLinhaFolha(
  folhaId: string,
  edicoes?: {
    salario_base: string;
    alocacoes: {
      empresa_id: string;
      regional_id: string;
      percentual: string;
    }[];
  },
  pagamento?: PagamentoDaFolhaInput,
  aprovacao?: AprovacaoDaFolhaInput,
): Promise<ActionResult<{ contas_criadas: number }>> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.folhas.aprovar_financeiro");
  if (!gate.ok) return gate;

  const supabase = createClient();
  const tenantId = session.activeTenant.id;

  // 1) Confirma linha em status=enviada
  const { data: folha, error: folhaError } = await supabase
    .from("folhas_pagamento")
    .select(
      "id, status, salario_base, colaborador_id, competencia_ano, competencia_mes, origem, tipo, tipo_folha_ferias, lancamento_ferias_id, decimo_terceiro_linha_id, decimo_terceiro_adiantamento_id, rescisao_id, data_pagamento_prevista",
    )
    .eq("id", folhaId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (folhaError || !folha) {
    return { ok: false, message: "Linha da folha não encontrada." };
  }
  if (folha.status !== "enviada") {
    return {
      ok: false,
      message: `Linha em status "${folha.status}" não pode ser aprovada agora.`,
    };
  }

  // Decisão 311: a conferência da aprovação (data, forma, NF e retenções).
  // Sem ela (aprovação em lote), tudo segue como antes, sem retenção.
  const conferida = aprovacao ? validarAprovacao(aprovacao) : null;
  if (conferida && !conferida.ok) return conferida;

  // Captura o valor original logo após o SELECT, antes de qualquer edição,
  // para que um refactor que adicione refresh do objeto não silenciosamente
  // iguale valor_original a valor_aprovado no audit.
  const valorOriginal = (centavos(folha.salario_base) / 100).toFixed(2);

  // 2) Valida tudo antes de gravar qualquer coisa
  const parsedEdicoes = edicoes ? linhaFolhaSchema.safeParse(edicoes) : null;
  if (parsedEdicoes && !parsedEdicoes.success) {
    return {
      ok: false,
      message: "Edições inválidas.",
      fieldErrors: parsedEdicoes.error.flatten().fieldErrors,
    };
  }
  const pagamentoValidado = pagamento ? validarPagamento(pagamento) : null;
  if (pagamentoValidado && !pagamentoValidado.ok) {
    return {
      ok: false,
      message: "Verifique os dados de pagamento.",
      fieldErrors: pagamentoValidado.fieldErrors,
    };
  }

  const colaboradores = await carregarColaboradoresPagamento(supabase, tenantId, [
    folha.colaborador_id,
  ]);
  const colab = colaboradores.get(folha.colaborador_id);
  if (!colab) {
    return { ok: false, message: "Colaborador não encontrado." };
  }

  // 3) Alocações atuais do snapshot
  const { data: alocAtuaisRaw } = await supabase
    .from("folhas_pagamento_alocacoes")
    .select("empresa_id, regional_id, percentual")
    .eq("folha_id", folhaId);
  const alocAtuais = ((alocAtuaisRaw ?? []) as {
    empresa_id: string;
    regional_id: string;
    percentual: string | number;
  }[]).map((a) => ({
    empresa_id: a.empresa_id,
    regional_id: a.regional_id,
    percentual: (centavos(a.percentual) / 100).toFixed(2),
  }));

  let salarioFinal = (centavos(folha.salario_base) / 100).toFixed(2);
  let alocacoesFinal = alocAtuais;

  // Toda folha (salario, ferias, 13º parcelas e adiantamento) tem rateio
  // regional: a RPC `replicar_alocacao_para_folha` espelha o pacote
  // vigente do colaborador no snapshot (ADR em aberto 18/11/2026). A aba
  // People do financeiro mostra a alocação e permite editar antes da
  // aprovação pros 4 tipos.
  const exigeAlocacao = true;

  // 4) Aplica edições (se houve de verdade — comparação numérica)
  if (parsedEdicoes?.success) {
    const novo = parsedEdicoes.data;
    const valorMudou = centavos(novo.salario_base) !== centavos(folha.salario_base);
    const setAtual = new Set(alocAtuais.map(chaveAlocacao));
    const setNovo = new Set(novo.alocacoes.map(chaveAlocacao));
    const alocMudou =
      exigeAlocacao &&
      (setAtual.size !== setNovo.size || [...setAtual].some((k) => !setNovo.has(k)));

    if (valorMudou) {
      const { error: upFolhaError } = await supabase
        .from("folhas_pagamento")
        .update({ salario_base: novo.salario_base })
        .eq("id", folhaId);
      if (upFolhaError) {
        console.error("[folha.aprovar.up_folha]", upFolhaError.message);
        return { ok: false, message: "Falha ao aplicar o valor." };
      }
      salarioFinal = novo.salario_base;
    }

    if (alocMudou) {
      const { error: delAlocError } = await supabase
        .from("folhas_pagamento_alocacoes")
        .delete()
        .eq("folha_id", folhaId);
      if (delAlocError) {
        console.error("[folha.aprovar.del_aloc]", delAlocError.message);
        return { ok: false, message: "Falha ao substituir alocações." };
      }
      const { error: insAlocError } = await supabase
        .from("folhas_pagamento_alocacoes")
        .insert(
          novo.alocacoes.map((a) => ({
            tenant_id: tenantId,
            folha_id: folhaId,
            empresa_id: a.empresa_id,
            regional_id: a.regional_id,
            percentual: a.percentual,
          })),
        );
      if (insAlocError) {
        console.error("[folha.aprovar.ins_aloc]", insAlocError.message);
        if (insAlocError.message.includes("Rateio de alocacoes")) {
          return {
            ok: false,
            message: "A soma dos percentuais das alocações precisa dar 100.",
          };
        }
        return { ok: false, message: "Falha ao gravar alocações." };
      }
      alocacoesFinal = novo.alocacoes;
    }

    if (valorMudou || alocMudou) {
      await logAuditEvent({
        acao: "folha.linha.editada_financeiro",
        tenantId,
        entidadeTipo: "folha",
        entidadeId: folhaId,
        metadata: {
          colaborador_id: folha.colaborador_id,
          salario_anterior: (centavos(folha.salario_base) / 100).toFixed(2),
          salario_novo: salarioFinal,
          ...(alocMudou ? { alocacoes_novas: novo.alocacoes } : {}),
        },
      });
    }
  }

  if (exigeAlocacao && alocacoesFinal.length === 0) {
    return { ok: false, message: "A linha está sem alocação." };
  }

  // 5) Pagamento do colaborador, se veio
  if (pagamentoValidado?.ok) {
    const gravado = await gravarPagamento(
      supabase,
      tenantId,
      colab.id,
      folhaId,
      pagamentoValidado.data,
    );
    if (!gravado.ok) return gravado;
  }

  // 5.5) NF: tenta localizar o anexo pra registrar o nf_anexo_id no audit
  // log, mas NÃO bloqueia a aprovação. O financeiro pode aprovar sem NF —
  // o badge "Pendente" na aba People e o aviso amarelo no drawer deixam
  // claro o que falta, e cobrar o anexo vira trabalho de follow-up em vez
  // de travar o pagamento.
  let nfAnexoId: string | null = null;
  let nfAnexoPath: string | null = null;
  let nfAnexoNome: string | null = null;
  let nfAnexoTamanho = 0;
  let anexosDaLinha: AnexoDaLinha[] = [];
  // Decisão 311: o Híbrido também (a parte PJ dele tem NF).
  const temEscopoNf = linhaComNfDePj(folha.origem as FolhaOrigem, colab.tipo_contratacao);
  if (temEscopoNf) {
    const escopo = escopoDaLinhaDaFolha(folha);
    if (escopo) {
      const { data: anexos, error: anexosErr } = await supabase
        .from("colaboradores_nf_anexos")
        .select("id, arquivo_path, arquivo_nome, arquivo_tamanho_bytes, documento_tipo, emissor_cnpj, emissor_lido_em")
        .eq("tenant_id", tenantId)
        .eq("colaborador_id", folha.colaborador_id)
        .eq("escopo_tipo", escopo.escopo_tipo)
        .eq("escopo_id", escopo.escopo_id)
        .order("uploaded_at")
        .order("id");
      if (anexosErr) return { ok: false, message: "Não foi possível ler os arquivos da linha. Tente de novo." };
      anexosDaLinha = (anexos ?? []) as AnexoDaLinha[];
      const nf = anexosDaLinha[0];
      nfAnexoId = (nf?.id as string | null) ?? null;
      nfAnexoPath = (nf?.arquivo_path as string | null) ?? null;
      nfAnexoNome = (nf?.arquivo_nome as string | null) ?? null;
      nfAnexoTamanho = Number(nf?.arquivo_tamanho_bytes ?? 0);
    }
  }

  // Decisão 322: com mais de um arquivo, ou com o CNPJ do emissor não lido, a
  // linha é conferida e aprovada uma a uma.
  const documentos = conferida?.ok ? conferida.documentos : null;
  if (anexosDaLinha.length > 1 && !documentos) {
    return { ok: false, message: "Esta linha tem mais de um arquivo: abra a linha para conferir cada NF e aprovar." };
  }
  if (!conferida && anexosDaLinha.some(precisaConferirCnpj)) {
    return { ok: false, message: "A IA não leu o CNPJ de quem emitiu a NF: abra a linha para conferir e aprovar." };
  }
  if (documentos) {
    const enviados = new Set(documentos.map((d) => d.anexo_id));
    if (enviados.size !== anexosDaLinha.length || anexosDaLinha.some((a) => !enviados.has(a.id))) {
      return { ok: false, message: "Os arquivos desta linha mudaram enquanto ela estava aberta. Feche e abra de novo." };
    }
  }

  // Decisão 311: a NF e a retenção só na linha de PJ, e só com NF anexada.
  const querNfOuRetencao =
    conferida?.ok === true && (conferida.nf !== null || conferida.retencoes.length > 0);
  if (querNfOuRetencao && !temEscopoNf) {
    return { ok: false, message: "A NF e a retenção na fonte valem só para a linha de PJ, MEI e a parte PJ do Híbrido." };
  }
  if (querNfOuRetencao && (!nfAnexoId || !nfAnexoPath)) {
    return { ok: false, message: "A retenção vem da NF: esta linha não tem NF anexada." };
  }

  // 6) Plano de contas — depende do tipo do colaborador, da origem da linha
  //    e do tipo da folha. 13º (1ª ou 2ª parcela) força 05.004 "13° Salário".
  //    Caso contrário: Fluxo PJ (california) → 05.015 Serviços de Terceiros;
  //    Fluxo CLT (contabilidade) → 05.001 Salário / 05.005 Estagiário / 05.011 ProLabore.
  const codigoSubtipo = subtipoCodigoParaContratacao(
    colab.tipo_contratacao,
    folha.origem,
    folha.tipo,
  );
  const { data: tipoRow } = await supabase
    .from("plano_contas_tipos")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("nome", "Despesa com Pessoal")
    .maybeSingle();
  if (!tipoRow) {
    return {
      ok: false,
      message: "Plano de contas 'Despesa com Pessoal' não configurado.",
    };
  }
  const { data: subtipoRow } = await supabase
    .from("plano_contas_subtipos")
    .select("id, nome")
    .eq("tipo_id", tipoRow.id)
    .eq("codigo", codigoSubtipo)
    .maybeSingle();
  if (!subtipoRow) {
    return {
      ok: false,
      message: `Subtipo ${codigoSubtipo} de 'Despesa com Pessoal' não está cadastrado no plano de contas. Crie em /financeiro/cadastros/plano-de-contas antes de aprovar.`,
    };
  }

  // 7) Idempotência: se já existem contas_avulsas pra essa folha, não recria
  const { data: contasExistentes } = await supabase
    .from("contas_avulsas")
    .select("id")
    .eq("folha_id", folhaId);
  if ((contasExistentes ?? []).length > 0) {
    return {
      ok: false,
      message:
        "Esta linha já tem título em Títulos a Pagar. Devolva o título para a aprovação antes de aprovar de novo.",
    };
  }

  // 8) Um título por empresa, com o rateio de regional dentro.
  //
  // A conta e o rateio nascem juntos pela RPC do lançamento avulso
  // (decisão 069): o banco recusa conta avulsa sem rateio e exige que o
  // rateio some 100. Os centavos que o arredondamento deixa sobram no
  // último título e na última regional, para o total fechar exato.
  //
  // Adiantamento de 13° (e parcelas 1ª/2ª): folhas desses tipos não
  // carregam alocações no snapshot (fecharParcela / lancarAdiantamento não
  // inserem em folhas_pagamento_alocacoes). Quando alocacoesFinal está vazia,
  // descobrimos empresa+regional a partir da alocação vigente do colaborador
  // (pacote com data_fim IS NULL → item com maior percentual_empresa).
  let alocacoesParaGrupo = alocacoesFinal;
  if (alocacoesParaGrupo.length === 0) {
    // Busca pacote vigente do colaborador
    const { data: pacoteVig } = await supabase
      .from("colaboradores_alocacoes")
      .select("id")
      .eq("tenant_id", tenantId)
      .eq("colaborador_id", folha.colaborador_id)
      .is("data_fim", null)
      .limit(1);
    const pacoteId = pacoteVig?.[0]?.id ?? null;
    if (pacoteId) {
      const { data: itensVig } = await supabase
        .from("colaboradores_alocacoes_itens")
        .select("empresa_id, percentual_empresa")
        .eq("alocacao_id", pacoteId)
        .order("percentual_empresa", { ascending: false })
        .limit(1);
      const itemPrimario = itensVig?.[0];
      if (itemPrimario?.empresa_id) {
        // Busca a primeira regional deste item como destino do rateio
        const { data: regionaisVig } = await supabase
          .from("colaboradores_alocacoes_itens")
          .select("id")
          .eq("alocacao_id", pacoteId)
          .eq("empresa_id", itemPrimario.empresa_id)
          .limit(1);
        const itemId = regionaisVig?.[0]?.id ?? null;
        let regionalId: string | null = null;
        if (itemId) {
          const { data: regsVig } = await supabase
            .from("colaboradores_alocacoes_itens_regionais")
            .select("regional_id")
            .eq("alocacao_item_id", itemId)
            .order("percentual_regional", { ascending: false })
            .limit(1);
          regionalId = regsVig?.[0]?.regional_id ?? null;
        }
        if (regionalId) {
          alocacoesParaGrupo = [{
            empresa_id: itemPrimario.empresa_id,
            regional_id: regionalId,
            percentual: "100",
          }];
        }
      }
    }
    if (alocacoesParaGrupo.length === 0) {
      return {
        ok: false,
        message: "Colaborador sem alocação vigente. Configure a alocação antes de aprovar.",
      };
    }
  }

  // Contexto da descrição tipada (decisão 14/12/2026): cada tipo de folha
  // ganha um texto próprio em contas_avulsas.descricao, montado pela função
  // pura `descricaoDoTituloDeFolha`. Antes, todo título saía como
  // "Folha {competência} · {nome} · {subtipo}" e rescisão/férias/abono
  // ficavam indistinguíveis do salário mensal.
  let diasFerias: number | null = null;
  let periodoAquisitivo: string | null = null;
  if (folha.tipo === "ferias" && folha.lancamento_ferias_id) {
    const { data: lanc } = await supabase
      .from("colaboradores_ferias_lancamentos")
      .select("dias, dias_abono, periodo:colaboradores_ferias_periodos!periodo_id(aquisitivo_inicio, aquisitivo_fim)")
      .eq("id", folha.lancamento_ferias_id)
      .maybeSingle();
    if (lanc) {
      // O embed PostgREST devolve o lado "um" como objeto quando o FK é
      // single-FK (periodo_id), mas o gerador de tipos amplo da tabela faz
      // isso virar unknown aqui — cast via unknown.
      const row = lanc as unknown as {
        dias: number | null;
        dias_abono: number | null;
        periodo: { aquisitivo_inicio: string | null; aquisitivo_fim: string | null } | null;
      };
      diasFerias = folha.tipo_folha_ferias === "abono" ? row.dias_abono : row.dias;
      if (row.periodo?.aquisitivo_inicio && row.periodo.aquisitivo_fim) {
        periodoAquisitivo = `${row.periodo.aquisitivo_inicio.slice(0, 4)}/${row.periodo.aquisitivo_fim.slice(0, 4)}`;
      }
    }
  }

  let dataAdiantamento: string | null = null;
  if (folha.tipo === "decimo_terceiro_adiantamento" && folha.decimo_terceiro_adiantamento_id) {
    const { data: adiantRow } = await supabase
      .from("decimo_terceiro_adiantamentos")
      .select("data")
      .eq("id", folha.decimo_terceiro_adiantamento_id)
      .eq("tenant_id", tenantId)
      .maybeSingle();
    dataAdiantamento = (adiantRow?.data as string | null) ?? null;
  }

  let dataRescisao: string | null = null;
  if (folha.tipo === "rescisao" && folha.rescisao_id) {
    const { data: rescRow } = await supabase
      .from("rescisoes")
      .select("data_rescisao")
      .eq("id", folha.rescisao_id)
      .maybeSingle();
    dataRescisao = (rescRow?.data_rescisao as string | null) ?? null;
  }

  const porEmpresa = new Map<string, { regional_id: string; percentual: number }[]>();
  for (const a of alocacoesParaGrupo) {
    const lista = porEmpresa.get(a.empresa_id) ?? [];
    lista.push({ regional_id: a.regional_id, percentual: Number(a.percentual) });
    porEmpresa.set(a.empresa_id, lista);
  }
  const grupos = [...porEmpresa.entries()];
  const totalCentavos = centavos(salarioFinal);
  // Decisão 311: a data vem da folha; a conferência pode trocar só para
  // este título.
  const dataPrevistaPagamento =
    (conferida?.ok ? conferida.data_pagamento : null) ??
    dataDePagamentoDaFolha(
      folha.competencia_ano,
      folha.competencia_mes,
      folha.data_pagamento_prevista as string | null,
    );
  const { data: empresasRows } = grupos.length > 1
    ? await supabase
        .from("empresas")
        .select("id, nome_fantasia")
        .in("id", grupos.map(([id]) => id))
    : { data: [] as { id: string; nome_fantasia: string | null }[] };
  const nomeEmpresa = new Map(
    ((empresasRows ?? []) as { id: string; nome_fantasia: string | null }[]).map(
      (e) => [e.id, e.nome_fantasia ?? ""],
    ),
  );

  const contasCriadas: string[] = [];
  let restanteCentavos = totalCentavos;
  for (let i = 0; i < grupos.length; i++) {
    const [empresaId, regionais] = grupos[i];
    const ultimoGrupo = i === grupos.length - 1;
    const pctEmpresa = regionais.reduce((acc, r) => acc + r.percentual, 0);
    const valorCentavos = ultimoGrupo
      ? restanteCentavos
      : Math.round((totalCentavos * pctEmpresa) / 100);
    restanteCentavos -= valorCentavos;

    // Rateio dentro da empresa, reescalado para somar 100.
    let restantePct = 10000;
    const rateio = regionais.map((r, j) => {
      const pct =
        j === regionais.length - 1
          ? restantePct
          : Math.round((r.percentual * 10000) / pctEmpresa);
      restantePct -= pct;
      return { regional_id: r.regional_id, percentual: pct / 100 };
    });

    const { data: codigo, error: errCodigo } = await supabase.rpc(
      "gerar_codigo_avulsa",
      { p_tenant_id: tenantId },
    );
    if (errCodigo) {
      console.error("[folha.aprovar.codigo]", errCodigo.message);
    }

    // Decisão 14/12/2026: a descrição é derivada por tipo de folha via função pura.
    const descricaoConta = descricaoDoTituloDeFolha({
      tipo: folha.tipo as FolhaTipoParaDescricao,
      tipo_folha_ferias: (folha.tipo_folha_ferias as "usufruto" | "abono" | null) ?? null,
      competencia_ano: folha.competencia_ano,
      competencia_mes: folha.competencia_mes,
      colaborador_nome: colab.nome,
      colaborador_tipo_contratacao: colab.tipo_contratacao,
      origem: folha.origem as FolhaOrigem,
      dias_ferias: diasFerias,
      periodo_aquisitivo: periodoAquisitivo,
      data_adiantamento: dataAdiantamento,
      data_rescisao: dataRescisao,
      rateio_tem_multiplas_empresas: grupos.length > 1,
      nome_fantasia_empresa: grupos.length > 1 ? (nomeEmpresa.get(empresaId) ?? null) : null,
    });

    const { data: contaCriadaId, error: insContaError } = await supabase.rpc(
      "criar_conta_avulsa",
      {
        p_dados: {
          tenant_id: tenantId,
          empresa_id: empresaId,
          // Com uma regional só, o título fica com ela, como antes. Com
          // rateio, quem diz as regionais é contas_avulsas_regionais.
          regional_id: rateio.length === 1 ? rateio[0].regional_id : null,
          codigo: (codigo as string | null) ?? null,
          descricao: descricaoConta,
          valor: (valorCentavos / 100).toFixed(2),
          natureza: "saida",
          status: "aprovada",
          data_prevista_pagamento: dataPrevistaPagamento,
          data_pagamento: dataPrevistaPagamento,
          data_pagamento_primeira: dataPrevistaPagamento,
          plano_conta_tipo_id: tipoRow.id,
          plano_conta_subtipo_id: subtipoRow.id,
          colaborador_id: colab.id,
          folha_id: folhaId,
          parcela_numero: 1,
          parcela_total: 1,
          aprovada_em: new Date().toISOString(),
          aprovada_por: session.profile.id,
          criado_por: session.profile.id,
          ...(conferida?.ok ? { forma_pagamento: conferida.forma_pagamento } : {}),
        },
        p_rateio: rateio,
      },
    );
    if (insContaError || !contaCriadaId) {
      console.error(
        "[folha.aprovar.ins_conta]",
        insContaError?.message ?? "sem retorno",
      );
      if (contasCriadas.length > 0) {
        const service = createServiceClient();
        await service.from("contas_avulsas").delete().in("id", contasCriadas);
      }
      // A RLS de contas_avulsas pede acesso à empresa do título: em 30/09
      // ninguém do financeiro tinha acesso à Ventura.
      if (insContaError?.code === "42501") {
        return {
          ok: false,
          message:
            "Você não tem acesso a uma das empresas desta linha. Peça a um administrador para aprovar ou para liberar o acesso.",
        };
      }
      return { ok: false, message: "Falha ao criar título a pagar." };
    }
    contasCriadas.push(contaCriadaId as string);
  }

  // Decisão 311: a NF no cadastro fiscal (pelo fornecedor de mesmo CNPJ) e
  // as retenções nos títulos. O PDF vai para o bucket dos títulos, onde a
  // tela do avulso e o cadastro de notas o procuram; o caminho não leva o
  // nome do arquivo (que costuma ter o nome da pessoa).
  if (querNfOuRetencao && conferida?.ok) {
    let caminhoCopiado: string | null = null;
    const desfazer = async () => {
      const service = createServiceClient();
      await service.from("contas_avulsas").delete().in("id", contasCriadas);
      if (caminhoCopiado) await service.storage.from("contas-avulsas").remove([caminhoCopiado]);
    };
    let nfParaGravar: Record<string, unknown> | null = null;
    if (conferida.nf) {
      const { data: blob, error: errBaixar } = await supabase.storage
        .from("colaboradores-nf")
        .download(nfAnexoPath!);
      if (errBaixar || !blob) {
        await desfazer();
        return { ok: false, message: "Não consegui copiar a NF anexada para o título. Tente de novo." };
      }
      const nomeArquivo = nfAnexoNome ?? "nf.pdf";
      const ehPdf = /\.pdf$/i.test(nomeArquivo);
      caminhoCopiado = `${tenantId}/${crypto.randomUUID()}${ehPdf ? ".pdf" : ""}`;
      const { error: errSubir } = await supabase.storage
        .from("contas-avulsas")
        .upload(caminhoCopiado, blob, { upsert: false, contentType: ehPdf ? "application/pdf" : blob.type || undefined });
      if (errSubir) {
        caminhoCopiado = null;
        await desfazer();
        return { ok: false, message: "Não consegui copiar a NF anexada para o título. Tente de novo." };
      }
      nfParaGravar = {
        ...conferida.nf,
        arquivo_path: caminhoCopiado,
        arquivo_nome: nomeArquivo,
        arquivo_tamanho: nfAnexoTamanho || blob.size,
        arquivo_mimetype: ehPdf ? "application/pdf" : blob.type || "application/octet-stream",
      };
    }
    const { error: errNf } = await supabase.rpc("registrar_nf_e_retencoes_da_folha", {
      p_folha_id: folhaId,
      p_nf: nfParaGravar,
      p_retencoes: conferida.retencoes,
    });
    if (errNf) {
      console.error("[folha.aprovar.nf_retencoes]", errNf.message);
      await desfazer();
      return { ok: false, message: errNf.message || "Falha ao gravar a NF e a retenção." };
    }
  }

  // Decisão 322: todas as NFs da linha, cada uma com a sua retenção, e os
  // outros arquivos como anexo do título.
  if (documentos) {
    const copiados: string[] = [];
    const desfazer = async (message: string): Promise<{ ok: false; message: string }> => {
      const service = createServiceClient();
      await service.from("contas_avulsas").delete().in("id", contasCriadas);
      if (copiados.length > 0) await service.storage.from("contas-avulsas").remove(copiados);
      return { ok: false, message };
    };
    const nfs: Record<string, unknown>[] = [];
    const outros: Record<string, unknown>[] = [];
    for (const d of documentos) {
      const anexo = anexosDaLinha.find((a) => a.id === d.anexo_id)!;
      const { data: blob, error: errBaixar } = await supabase.storage.from("colaboradores-nf").download(anexo.arquivo_path);
      if (errBaixar || !blob) return desfazer(`Não consegui copiar "${anexo.arquivo_nome}" para o título. Tente de novo.`);
      const caminho = `${tenantId}/${crypto.randomUUID()}.pdf`;
      const { error: errSubir } = await supabase.storage
        .from("contas-avulsas")
        .upload(caminho, blob, { upsert: false, contentType: "application/pdf" });
      if (errSubir) return desfazer(`Não consegui copiar "${anexo.arquivo_nome}" para o título. Tente de novo.`);
      copiados.push(caminho);
      const arquivo = {
        arquivo_path: caminho,
        arquivo_nome: anexo.arquivo_nome,
        arquivo_tamanho: Number(anexo.arquivo_tamanho_bytes) || blob.size,
        arquivo_mimetype: "application/pdf",
      };
      if (d.tipo === "nota_fiscal") nfs.push({ ...d.nf, ...arquivo, retencoes: d.retencoes });
      else outros.push({ ...arquivo, documento_tipo: d.tipo });
    }
    const { error: errNfs } = await supabase.rpc("registrar_nfs_e_retencoes_da_folha", {
      p_folha_id: folhaId,
      p_nfs: nfs,
      p_outros: outros,
    });
    if (errNfs) {
      console.error("[folha.aprovar.nfs_retencoes]", errNfs.message);
      return desfazer(errNfs.message || "Falha ao gravar as NFs e as retenções.");
    }
  }

  // Back-fill: se é adiantamento de 13°, grava conta_avulsa_id no registro
  // de adiantamento para que o quadro de NF e a tela de adiantamentos possam
  // exibir o link direto. Falha aqui não desfaz o título já criado — apenas
  // loga um warning para investigação posterior.
  const adiantamentoId = folha.decimo_terceiro_adiantamento_id ?? null;
  if (folha.tipo === "decimo_terceiro_adiantamento" && adiantamentoId && contasCriadas.length > 0) {
    const { error: errBackfill } = await supabase
      .from("decimo_terceiro_adiantamentos")
      .update({ conta_avulsa_id: contasCriadas[0] })
      .eq("id", adiantamentoId)
      .eq("tenant_id", tenantId);
    if (errBackfill) {
      console.warn(
        "[folha.aprovar.backfill_adiantamento]",
        errBackfill.message,
        "conta_avulsa_id não gravado em decimo_terceiro_adiantamentos id=", adiantamentoId,
      );
    }
  }

  // 9) Marca folha como aprovada
  const { error: upAprovada } = await supabase
    .from("folhas_pagamento")
    .update({
      status: "aprovada",
      aprovada_em: new Date().toISOString(),
      aprovada_por: session.profile.id,
      data_pagamento: dataPrevistaPagamento,
    })
    .eq("id", folhaId);
  if (upAprovada) {
    console.error("[folha.aprovar.up_status]", upAprovada.message);
    return { ok: false, message: "Falha ao marcar como aprovada." };
  }

  const valorEditado = centavos(salarioFinal) !== centavos(folha.salario_base);

  await logAuditEvent({
    acao: "folha.linha.aprovada",
    tenantId,
    entidadeTipo: "folha",
    entidadeId: folhaId,
    metadata: {
      colaborador_id: colab.id,
      competencia: chaveCompetencia(folha.competencia_ano, folha.competencia_mes),
      valor_original: valorOriginal,
      valor_aprovado: salarioFinal,
      valor_editado: valorEditado,
      nf_anexo_id: nfAnexoId,
      contas_criadas: contasCriadas.length,
      ...(conferida?.ok
        ? {
            conferencia: {
              data_pagamento: dataPrevistaPagamento,
              forma_pagamento: conferida.forma_pagamento,
              nf_registrada: conferida.nf ? conferida.nf.numero : null,
              retencoes: conferida.retencoes,
              documentos: conferida.documentos?.map((d) => ({
                anexo_id: d.anexo_id,
                tipo: d.tipo,
                numero: d.nf?.numero ?? null,
                retencoes: d.retencoes,
              })) ?? null,
            },
          }
        : {}),
      regionais: alocacoesParaGrupo.length,
      pagamento_informado: !!pagamentoValidado?.ok,
      ...(folha.tipo === "decimo_terceiro_adiantamento" && contasCriadas.length > 0
        ? { conta_avulsa_id: contasCriadas[0], decimo_terceiro_adiantamento_id: adiantamentoId }
        : {}),
    },
  });

  revalidarFolha(folha.competencia_ano, folha.competencia_mes);
  return { ok: true, contas_criadas: contasCriadas.length };
}

/**
 * Aprova um lote de linhas de folha em sequência, usando o valor, alocação,
 * dados bancários e anexo que já estão no snapshot — nenhuma edição é feita.
 *
 * É a trilha da tabela People de contas-a-pagar, onde o financeiro marca
 * várias caixas e manda aprovar. Cada linha passa pelo mesmo
 * `aprovarLinhaFolha`, então valida NF obrigatória, dados bancários do
 * colaborador e cria contas_avulsas do mesmo jeito que a aprovação
 * individual. Falhas em uma linha não interrompem o lote — a linha fica
 * como está e entra no resumo de erros.
 */
export async function aprovarLinhasFolhaEmLote(
  folhaIds: string[],
): Promise<ActionResult<{
  aprovadas: number;
  falhas: { folhaId: string; message: string }[];
}>> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.folhas.aprovar_financeiro");
  if (!gate.ok) return gate;

  const ids = Array.from(new Set((folhaIds ?? []).filter((x) => typeof x === "string" && x.length > 0)));
  if (ids.length === 0) {
    return { ok: false, message: "Nenhuma linha selecionada." };
  }

  let aprovadas = 0;
  const falhas: { folhaId: string; message: string }[] = [];
  for (const id of ids) {
    const res = await aprovarLinhaFolha(id);
    if (res.ok) {
      aprovadas += 1;
    } else {
      falhas.push({ folhaId: id, message: res.message });
    }
  }

  return { ok: true, aprovadas, falhas };
}

/**
 * Devolve uma linha aprovada para "Aguardando aprovação" (decisão 132):
 * apaga o(s) título(s) que a aprovação criou e reabre a linha para o
 * financeiro corrigir o valor, a alocação ou o pagamento e aprovar de novo.
 * É o caminho para erro de digitação como o do AV-00005 — editar o valor
 * direto no título deixaria a folha dizendo uma coisa e o título outra.
 *
 * Só vale enquanto nenhum título tem baixa e nenhum está num arquivo de
 * remessa que não foi cancelado.
 */
export async function devolverFolhaParaAprovacao(input: {
  contaAvulsaId?: string;
  folhaId?: string;
  motivo: string;
  /** Decisão 253: "avaliacao" (o padrão) volta a linha para "Aguardando
   *  aprovação"; "rejeitar" devolve ao RH como pendente de correção, com o
   *  motivo — o mesmo estado da reprovação de uma linha enviada. */
  destino?: "avaliacao" | "rejeitar";
}): Promise<ActionResult> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.folhas.aprovar_financeiro");
  if (!gate.ok) return gate;

  const motivo = (input.motivo ?? "").trim();
  if (motivo.length < 3) {
    return {
      ok: false,
      message: "Escreva o motivo da devolução (mínimo 3 caracteres).",
    };
  }

  const supabase = createClient();
  const tenantId = session.activeTenant.id;

  let folhaId = input.folhaId ?? null;
  if (!folhaId && input.contaAvulsaId) {
    const { data: conta } = await supabase
      .from("contas_avulsas")
      .select("folha_id")
      .eq("id", input.contaAvulsaId)
      .eq("tenant_id", tenantId)
      .maybeSingle();
    folhaId = (conta?.folha_id as string | null) ?? null;
  }
  if (!folhaId) {
    return { ok: false, message: "Este título não veio da folha de pagamento." };
  }

  const { data: folha } = await supabase
    .from("folhas_pagamento")
    .select("id, status, colaborador_id, competencia_ano, competencia_mes, salario_base")
    .eq("id", folhaId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (!folha) return { ok: false, message: "Linha da folha não encontrada." };
  if (folha.status !== "aprovada") {
    return {
      ok: false,
      message: `Linha em status "${folha.status}" não pode ser devolvida.`,
    };
  }

  const { data: contasRaw } = await supabase
    .from("contas_avulsas")
    .select("id, codigo, valor, status")
    .eq("folha_id", folhaId)
    .eq("tenant_id", tenantId);
  const contas = (contasRaw ?? []) as {
    id: string;
    codigo: string | null;
    valor: string | number;
    status: string;
  }[];
  const ids = contas.map((c) => c.id);

  if (contas.some((c) => c.status !== "aprovada")) {
    return {
      ok: false,
      message: "O título já foi baixado. Cancele a baixa antes de devolver.",
    };
  }
  if (ids.length > 0) {
    const { data: baixas } = await supabase
      .from("lancamentos_financeiros")
      .select("id")
      .in("conta_avulsa_id", ids)
      .limit(1);
    if ((baixas ?? []).length > 0) {
      return {
        ok: false,
        message: "O título já tem baixa. Cancele a baixa antes de devolver.",
      };
    }

    const { data: itensRemessa } = await supabase
      .from("cnab_remessas_itens")
      .select("origem_id, remessa:cnab_remessas!inner(sequencial_arquivo, status)")
      .in("origem_id", ids)
      .neq("remessa.status", "cancelado");
    const naRemessa = ((itensRemessa ?? []) as unknown as {
      remessa: { sequencial_arquivo: number; status: string } | null;
    }[]).find((i) => i.remessa);
    if (naRemessa?.remessa) {
      const arquivo = `PE${String(naRemessa.remessa.sequencial_arquivo).padStart(6, "0")}`;
      return {
        ok: false,
        message: `O título está no arquivo de remessa ${arquivo}. Se o arquivo não foi para o banco, ele precisa ser cancelado antes da devolução.`,
      };
    }

    const { error: delError } = await supabase
      .from("contas_avulsas")
      .delete()
      .in("id", ids)
      .eq("tenant_id", tenantId);
    if (delError) {
      console.error("[folha.devolver.del_contas]", delError.message);
      return { ok: false, message: "Não foi possível tirar o título de Títulos a Pagar." };
    }
  }

  const rejeitar = input.destino === "rejeitar";
  const { error: upError } = await supabase
    .from("folhas_pagamento")
    .update(
      rejeitar
        ? {
            status: "pendente_correcao",
            motivo_pendencia: motivo,
            reprovada_em: new Date().toISOString(),
            reprovada_por: session.profile.id,
            aprovada_em: null,
            aprovada_por: null,
            data_pagamento: null,
          }
        : {
            status: "enviada",
            aprovada_em: null,
            aprovada_por: null,
            data_pagamento: null,
          },
    )
    .eq("id", folhaId);
  if (upError) {
    console.error("[folha.devolver.up_folha]", upError.message);
    return { ok: false, message: "Não foi possível devolver a linha para a aprovação." };
  }

  await logAuditEvent({
    acao: "folha.linha.aprovacao_desfeita",
    tenantId,
    entidadeTipo: "folha",
    entidadeId: folhaId,
    metadata: {
      colaborador_id: folha.colaborador_id,
      competencia: chaveCompetencia(folha.competencia_ano, folha.competencia_mes),
      motivo,
      destino: rejeitar ? "rejeitar" : "avaliacao",
      titulos_removidos: contas.map((c) => ({
        codigo: c.codigo,
        valor: (centavos(c.valor) / 100).toFixed(2),
      })),
    },
  });

  revalidarFolha(folha.competencia_ano, folha.competencia_mes);
  return { ok: true, id: folhaId };
}

/**
 * Baixa o recibo da contabilidade de férias CLT para o drawer de revisão
 * do financeiro. O recibo vive em `folhas_pagamento.anexo_url` (bucket
 * `recibos-ferias`), não em `colaboradores_nf_anexos` — a action em
 * /rh/ferias (`baixarReciboContabilFolhaFerias`) é restrita a RH, então
 * o financeiro precisa do seu próprio caminho com o mesmo gate de
 * permissão que o resto da aba People usa.
 */
export async function baixarReciboFeriasFinanceiro(
  folhaId: string,
): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "rh.folhas.aprovar_financeiro");
  if (!gate.ok) return { ok: false, message: gate.message };

  const supabase = createClient();
  const tenantId = session.activeTenant.id;

  const { data: folha } = await supabase
    .from("folhas_pagamento")
    .select("id, tipo, origem, anexo_url")
    .eq("id", folhaId)
    .eq("tenant_id", tenantId)
    .maybeSingle();

  if (!folha) return { ok: false, message: "Linha da folha não encontrada." };
  if (folha.tipo !== "ferias" || folha.origem !== "contabilidade") {
    return {
      ok: false,
      message: "Essa linha não tem recibo da contabilidade.",
    };
  }
  if (!folha.anexo_url) {
    return { ok: false, message: "Nenhum recibo anexado." };
  }

  const { data, error } = await supabase.storage
    .from("recibos-ferias")
    .createSignedUrl(folha.anexo_url as string, 600);

  if (error || !data?.signedUrl) {
    console.error(
      "[financeiro.folhas.baixarReciboFerias]",
      error?.message ?? "sem url",
    );
    return { ok: false, message: "Falha ao gerar URL de download." };
  }
  return { ok: true, url: data.signedUrl };
}
