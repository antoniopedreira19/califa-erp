"use server";

/**
 * Tela 3.2 — aba "Títulos a Pagar".
 *
 * Três verbos, e só três: APROVAR uma PP definindo a data de pagamento,
 * DAR BAIXA num título, e REPACTUAR a data de pagamento. Aprovação e
 * rejeição de PP continuam em `actions.ts`, na aba de Pedidos de
 * Produção — é a regra que o próprio protótipo escreve no rodapé da aba:
 * "Nesta aba só é possível dar baixa."
 *
 * "Título" aqui não é tabela: é a parcela de uma PP aprovada ou uma
 * `contas_avulsas` (que é onde a recorrência materializa suas
 * ocorrências). Por isso toda action recebe a `origem` junto do id — é
 * ela que decide em qual das duas fontes a escrita cai.
 */

import { z } from "zod";
import { formaAceitaJuros } from "@/lib/financeiro/juros-na-baixa";
import { valorDaBaixaSchema } from "@/lib/validations/baixa-parcial";
// A Conciliação automática relê a página sozinha, uma vez por gesto (`lib/releitura.ts`);
// para as outras telas, é o `revalidatePath` de sempre.
import { revalidarCaminho as revalidatePath } from "@/lib/releitura";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/auth/audit";
import { notasDaPPSchema } from "@/lib/validations/nf-da-pp";
import { regimeDoFornecedorDaPP, retencaoForaDoRegime } from "@/lib/fiscal/nf-da-pp";

type Ok = { ok: true };
type Err = { ok: false; message: string };
type Result = Ok | Err;

/**
 * A fatura em que o item da baixa entrou DE FATO (093 §13). Não é a da
 * data do pagamento quando aquela competência já fechou: o banco rola para
 * a próxima aberta, e só ele sabe qual foi. `null` = baixa fora do cartão.
 * Obrigatório no retorno (não opcional) para nenhum ramo esquecer de dizer.
 */
export type FaturaDaBaixa = { codigo: string; competencia_fechamento: string };
type ResultBaixa = { ok: true; fatura: FaturaDaBaixa | null } | Err;

async function faturaDoLancamento(
  supabase: ReturnType<typeof createClient>,
  lancamentoId: unknown,
): Promise<FaturaDaBaixa | null> {
  if (typeof lancamentoId !== "string") return null;
  const { data } = await supabase
    .from("lancamentos_financeiros")
    .select("fatura:faturas_cartao!fatura_cartao_id(codigo, competencia_fechamento)")
    .eq("id", lancamentoId)
    .maybeSingle();
  const f = (data as { fatura: FaturaDaBaixa | FaturaDaBaixa[] | null } | null)?.fatura ?? null;
  return Array.isArray(f) ? f[0] ?? null : f;
}

const dataSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Data deve estar em YYYY-MM-DD.");

/**
 * Origem do título — ver `OrigemTitulo` em `lib/types.ts`. As duas listas
 * andam juntas: de 21/09 a 01/10/2026 a tela já mostrava "folha" e esta
 * não, e o "Baixar" e o lápis da folha devolviam a mensagem do zod, em
 * inglês (revisão da decisão 125).
 */
const origemSchema = z.enum(
  [
    "pp",
    "avulso",
    "folha",
    "recorrencia",
    "desembolso",
    "pp_devolucao_verba",
    "fatura_cartao",
  ],
  {
    errorMap: () => ({
      message:
        "Não foi possível identificar o tipo deste título. Recarregue a página e tente de novo.",
    }),
  },
);

/**
 * A mensagem do Postgres não é para o usuário.
 *
 * As RPCs de baixa falam português quando são elas que barram, mas uma
 * violação de constraint sobe crua — foi o que apareceu na verificação
 * de 18/08/2026, com o índice de baixa por parcela chegando à tela como
 * `duplicate key value violates unique constraint`. Erro que não
 * reconhecemos vira uma frase genérica, e o original fica no log do
 * servidor para quem for investigar.
 */
function mensagemDeBaixa(msg: string): string {
  if (msg.includes("uniq_baixa_ativa_por_parcela")) {
    return "Esta parcela já tem uma baixa registrada.";
  }
  if (msg.includes("uniq_baixa_ativa_por_pp_sem_parcela")) {
    return "Este pedido de produção já tem uma baixa registrada.";
  }
  if (msg.includes("uniq_baixa_ativa_por_avulsa")) {
    return "Este lançamento já tem uma baixa registrada.";
  }
  if (msg.includes("uniq_baixa_ativa_por_desembolso_parcela")) {
    return "Esta parcela de desembolso já tem uma baixa registrada.";
  }
  // As RPCs levantam exceção com texto já pronto para a tela; o
  // prefixo do Postgres é o que precisa sair.
  const limpa = msg.replace(/^.*?(?:ERROR|erro):\s*/i, "").trim();
  if (limpa && !/[_"]/.test(limpa)) return limpa;
  return "Não foi possível dar baixa. Tente novamente.";
}

/**
 * Gate: apenas admin ou financeiro, com `acao_negada` no audit.
 * Mesmo formato do `checarGateFinanceiro` de `actions.ts` e
 * `actions-avulsas.ts` — repetido de propósito para cada arquivo
 * carregar o seu `entidadeTipo`.
 */
async function checarGateFinanceiro(
  entidadeTipo: string,
  entidadeId: string | null,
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
      entidadeTipo,
      entidadeId,
      metadata: { acao_tentada: acaoTentada, motivo: "sem_permissao_financeira" },
    });
    return {
      ok: false,
      message: "Apenas admin ou financeiro pode executar esta ação.",
    };
  }

  return { ok: true, session, supabase };
}

/** Revalida tudo que enxerga dinheiro a sair. */
function revalidarFinanceiro(jobId?: string | null) {
  revalidatePath("/financeiro/contas-a-pagar");
  revalidatePath("/financeiro/fluxo-caixa");
  revalidatePath("/financeiro/conciliacao");
  revalidatePath("/financeiro");
  if (jobId) revalidatePath(`/jobs/${jobId}`);
}

// ---------------------------------------------------------------------
// Aprovar PP definindo a data de pagamento
// ---------------------------------------------------------------------

const aprovarSchema = z
  .object({
    pp_id: z.string().uuid(),
    data_pagamento: dataSchema,
    /**
     * Por onde a PP vai ser paga. Escolhida AQUI, na aprovação, pelo
     * financeiro — quem abre a PP é a produção, que não decide por onde o
     * dinheiro sai (28/08/2026). Null mantém o comportamento antigo: a
     * forma é escolhida na baixa, uma parcela por vez.
     */
    forma_pagamento: z
      .enum(["pix", "transferencia", "boleto", "cartao_credito", "debito_automatico"])
      .nullable()
      .default(null),
    cartao_credito_id: z
      .string()
      .uuid()
      .nullable()
      .or(z.literal("").transform(() => null))
      .default(null),
    /**
     * Só no cartão. Na PP normal o plano de contas é escolhido na baixa;
     * no cartão não existe baixa individual — ela sai na baixa da fatura
     * inteira —, então ele tem que vir agora, senão o fechamento não teria
     * como classificar o lançamento (29/08/2026).
     */
    plano_conta_tipo_id: z
      .string()
      .uuid()
      .nullable()
      .or(z.literal("").transform(() => null))
      .default(null),
    plano_conta_subtipo_id: z
      .string()
      .uuid()
      .nullable()
      .or(z.literal("").transform(() => null))
      .default(null),
    /**
     * Decisão 127: a marcação "Aprovar pagamento fora do cadastro". Só
     * conta quando a PP paga por outra chave ou conta — e aí é obrigatória.
     */
    aprovar_pagamento_fora_do_cadastro: z.boolean().default(false),
    /**
     * Decisão 364: na PP com condição negociada, a data de pagamento de cada
     * parcela, na ordem (a 1ª repete `data_pagamento`). Null na PP de
     * sempre, que aprova com a data única.
     */
    datas_das_parcelas: z.array(dataSchema).min(2).max(24).nullable().default(null),
  })
  .superRefine((d, ctx) => {
    if (d.forma_pagamento === "cartao_credito") {
      if (!d.cartao_credito_id) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Escolha o cartão.",
          path: ["cartao_credito_id"],
        });
      }
      if (!d.plano_conta_tipo_id || !d.plano_conta_subtipo_id) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "No cartão, escolha o centro de custo agora: ele pré-preenche a baixa.",
          path: ["plano_conta_subtipo_id"],
        });
      }
    } else if (d.cartao_credito_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Cartão só pode ser informado quando a forma é cartão de crédito.",
        path: ["cartao_credito_id"],
      });
    }
  });

/**
 * Aprova a PP e transforma as parcelas dela em títulos a pagar.
 *
 * A data escolhida desloca TODAS as parcelas pelo mesmo delta em relação
 * ao vencimento da 1ª — o espaçamento negociado pela produção é
 * preservado, só o ponto de partida muda. A conta mora na RPC
 * `aprovar_pp_com_data`, não aqui: é regra crítica e não pode depender
 * do frontend nem desta camada.
 */
export async function aprovarPPComData(input: unknown): Promise<Result> {
  const parsed = aprovarSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ??
        "Escolha a data de pagamento antes de aprovar.",
    };
  }

  const gate = await checarGateFinanceiro(
    "pedido_compra",
    parsed.data.pp_id,
    "pedido_compra.aprovada",
  );
  if (!gate.ok) return gate;
  const { session, supabase } = gate;

  const { data: pp } = await supabase
    .from("pedidos_compra")
    .select(
      "id, status, codigo, valor, job_id, pagamento_fora_do_cadastro_meio, verba_producao, nf_registrada_em, cartao_corporativo, forma_pagamento, cartao_credito_id, plano_conta_tipo_id, plano_conta_subtipo_id, condicao_negociada",
    )
    .eq("id", parsed.data.pp_id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle<{
      id: string;
      status: string;
      codigo: string;
      valor: string | number;
      job_id: string | null;
      pagamento_fora_do_cadastro_meio: string | null;
      verba_producao: boolean | null;
      nf_registrada_em: string | null;
      cartao_corporativo: boolean;
      forma_pagamento: string | null;
      cartao_credito_id: string | null;
      plano_conta_tipo_id: string | null;
      plano_conta_subtipo_id: string | null;
      condicao_negociada: boolean;
    }>();

  if (!pp) return { ok: false, message: "PP não encontrada." };
  // Decisão 364: a PP com condição negociada aprova parcela a parcela — a
  // data única deslocaria todas e desfaria o que o fornecedor aceitou. A
  // aprovação em lote cai aqui e é recusada; a RPC repete a trava.
  if (pp.condicao_negociada && !parsed.data.datas_das_parcelas) {
    return {
      ok: false,
      message: `A ${pp.codigo} tem condição negociada com o fornecedor: aprove pela tela da PP, parcela a parcela.`,
    };
  }
  // Decisão 209: a PP do cartão corporativo não tem fornecedor — só se paga
  // no cartão de crédito da empresa. A CHECK `pp_cartao_corporativo_aprovada`
  // repete a regra no banco.
  if (pp.cartao_corporativo && parsed.data.forma_pagamento !== "cartao_credito") {
    return { ok: false, message: "A PP no cartão corporativo é paga no cartão de crédito: escolha o cartão." };
  }
  if (pp.status !== "em_avaliacao") {
    return {
      ok: false,
      message:
        pp.status === "aprovada"
          ? "PP já está aprovada."
          : "Só PP em avaliação pode ser aprovada.",
    };
  }

  /**
   * A foto dos documentos conferidos (11/09/2026).
   *
   * Lida ANTES de aprovar, para registrar o que estava na tela na hora da
   * decisão. Lista vazia é informação, não ausência dela: significa
   * "aprovada sem documento nenhum" — o único registro que nenhuma outra
   * tabela guarda, já que PP aprovada trava e o anexo não muda mais.
   *
   * Falha aqui não impede a aprovação: perder o registro de auditoria é
   * ruim, travar o financeiro por causa dele é pior. O `null` que sobra
   * fica visível na tela como "não registrado".
   */
  const { data: anexosAgora } = await supabase
    .from("pedidos_compra_anexos")
    // Uma string só: concatenada, a tipagem do Supabase não lê as colunas.
    .select(
      "id, arquivo_nome_original, arquivo_tamanho_bytes, created_at, documento_tipo, nf_valor_na_pp, nota:notas_fiscais_fornecedor(numero, data_emissao, valor, tomador_estabelecimento_id, credito_pis_cofins_retirado, credito_pis_cofins_motivo)",
    )
    .eq("pedido_compra_id", parsed.data.pp_id)
    .eq("tenant_id", session.activeTenant.id)
    .order("created_at", { ascending: true });

  const anexosNaAprovacao = (anexosAgora ?? []).map((a) => ({
    id: a.id,
    nome: a.arquivo_nome_original,
    tamanho_bytes: Number(a.arquivo_tamanho_bytes),
  }));

  /**
   * Módulo fiscal (02/10/2026): PP com NF anexada só se aprova com a NF
   * registrada pelo financeiro — data de emissão e valor, conferidos na
   * coluna "Dados da PP". O pop-up já cobra, e `aprovarPPComNotaFiscal`
   * registra antes de chamar esta; aqui é a trava do servidor, antes de
   * qualquer escrita.
   */
  const temNotaFiscal =
    !pp.verba_producao &&
    !pp.cartao_corporativo &&
    (anexosAgora ?? []).some((a) => a.documento_tipo === "nota_fiscal");
  if (temNotaFiscal && !pp.nf_registrada_em) {
    return {
      ok: false,
      message:
        "Preencha a nota fiscal do fornecedor em “Dados da PP”, olhando a nota ao lado: número, data de emissão e valor são obrigatórios para aprovar.",
    };
  }

  /**
   * Pagamento fora do cadastro (decisão 127): a PP paga por uma chave ou
   * conta que não é a do cadastro do fornecedor, e aprovar exige a
   * marcação explícita. Ela é gravada ANTES da RPC, porque a CHECK
   * `pp_fora_do_cadastro_aprovado` não deixa a PP virar `aprovada` sem
   * ela — e a RPC não foi tocada. Se a RPC falhar, a marcação sai junto.
   */
  const foraDoCadastro = Boolean(pp.pagamento_fora_do_cadastro_meio);
  if (foraDoCadastro) {
    if (!parsed.data.aprovar_pagamento_fora_do_cadastro) {
      return {
        ok: false,
        message: "Marque “Aprovar pagamento fora do cadastro” antes de aprovar.",
      };
    }
    const { error: errMarcacao } = await supabase
      .from("pedidos_compra")
      .update({
        pagamento_fora_do_cadastro_aprovado_por: session.profile.id,
        pagamento_fora_do_cadastro_aprovado_em: new Date().toISOString(),
      })
      .eq("id", parsed.data.pp_id)
      .eq("tenant_id", session.activeTenant.id)
      .eq("status", "em_avaliacao");
    if (errMarcacao) {
      return { ok: false, message: `Falha ao aprovar: ${errMarcacao.message}` };
    }
  }

  // Decisão 209: no cartão corporativo, a forma vai ANTES da RPC — a CHECK
  // `pp_cartao_corporativo_aprovada` não deixa a PP virar aprovada sem ela.
  // Se a RPC falhar, a intenção sai junto.
  const intencaoDoCartao = {
    forma_pagamento: parsed.data.forma_pagamento,
    cartao_credito_id: parsed.data.cartao_credito_id,
    plano_conta_tipo_id: parsed.data.plano_conta_tipo_id,
    plano_conta_subtipo_id: parsed.data.plano_conta_subtipo_id,
  };
  if (pp.cartao_corporativo) {
    const { error: errCartao } = await supabase
      .from("pedidos_compra")
      .update(intencaoDoCartao)
      .eq("id", parsed.data.pp_id)
      .eq("tenant_id", session.activeTenant.id)
      .eq("status", "em_avaliacao");
    if (errCartao) {
      return { ok: false, message: `Falha ao aprovar: ${errCartao.message}` };
    }
  }

  const { error } = pp.condicao_negociada && parsed.data.datas_das_parcelas
    ? await supabase.rpc("aprovar_pp_negociada", {
        p_pp_id: parsed.data.pp_id,
        p_datas: parsed.data.datas_das_parcelas,
      })
    : await supabase.rpc("aprovar_pp_com_data", {
        p_pp_id: parsed.data.pp_id,
        p_data_pagamento: parsed.data.data_pagamento,
      });
  if (error) {
    if (pp.cartao_corporativo) {
      await supabase
        .from("pedidos_compra")
        // Volta ao que estava antes desta tentativa.
        .update({
          forma_pagamento: pp.forma_pagamento,
          cartao_credito_id: pp.cartao_credito_id,
          plano_conta_tipo_id: pp.plano_conta_tipo_id,
          plano_conta_subtipo_id: pp.plano_conta_subtipo_id,
        })
        .eq("id", parsed.data.pp_id)
        .eq("tenant_id", session.activeTenant.id)
        .eq("status", "em_avaliacao");
    }
    if (foraDoCadastro) {
      await supabase
        .from("pedidos_compra")
        .update({
          pagamento_fora_do_cadastro_aprovado_por: null,
          pagamento_fora_do_cadastro_aprovado_em: null,
        })
        .eq("id", parsed.data.pp_id)
        .eq("tenant_id", session.activeTenant.id)
        .eq("status", "em_avaliacao");
    }
    return { ok: false, message: `Falha ao aprovar: ${error.message}` };
  }

  // Depois do RPC: a aprovação é o que não pode falhar. Se este update
  // falhar, a PP segue aprovada e a coluna fica nula — que a tela lê como
  // "não registrado", e não como "aprovada sem documento".
  await supabase
    .from("pedidos_compra")
    .update({ anexos_na_aprovacao: anexosNaAprovacao })
    .eq("id", parsed.data.pp_id)
    .eq("tenant_id", session.activeTenant.id);

  // Intenção de pagamento (decisão 093): fica na PP para a baixa
  // pré-preencher e para a previsão de caixa projetar pela fatura. NÃO
  // roteia mais parcela para fatura — o item só entra no cartão quando o
  // financeiro confirma o pagamento, na baixa, e ali ainda pode trocar.
  if (parsed.data.forma_pagamento && !pp.cartao_corporativo) {
    const { error: errIntencao } = await supabase
      .from("pedidos_compra")
      .update({
        forma_pagamento: parsed.data.forma_pagamento,
        cartao_credito_id: parsed.data.cartao_credito_id,
        ...(parsed.data.forma_pagamento === "cartao_credito"
          ? {
              plano_conta_tipo_id: parsed.data.plano_conta_tipo_id,
              plano_conta_subtipo_id: parsed.data.plano_conta_subtipo_id,
            }
          : {}),
      })
      .eq("id", parsed.data.pp_id)
      .eq("tenant_id", session.activeTenant.id);
    if (errIntencao) {
      // A PP já está aprovada neste ponto. Não desfaço a aprovação: ela é
      // válida, só ficou sem a forma registrada — e a mensagem diz isso.
      console.error("[pp.intencao_pagamento]", errIntencao.message);
      return {
        ok: false,
        message: `PP aprovada, mas a forma de pagamento não foi registrada: ${errIntencao.message}`,
      };
    }
  }

  await logAuditEvent({
    acao: "pedido_compra.aprovada",
    tenantId: session.activeTenant.id,
    entidadeTipo: "pedido_compra",
    entidadeId: parsed.data.pp_id,
    metadata: {
      pp_codigo: pp.codigo,
      valor: Number(pp.valor),
      job_id: pp.job_id,
      data_pagamento: parsed.data.data_pagamento,
      forma_pagamento: parsed.data.forma_pagamento,
      cartao_credito_id: parsed.data.cartao_credito_id,
      // Com o que foi conferido. `0` aqui é o registro que interessa:
      // liberou dinheiro sem documento anexado.
      anexos_qtd: anexosNaAprovacao.length,
      anexos: anexosNaAprovacao,
      // Decisão 127: aprovou pagamento para fora do cadastro do fornecedor.
      pagamento_fora_do_cadastro: pp.pagamento_fora_do_cadastro_meio ?? null,
      // Módulo fiscal: as NFs do fornecedor com que a PP foi aprovada —
      // uma por anexo do tipo NF, com a parte desta PP (decisão 152). As
      // retenções previstas ficam em `pedidos_compra_retencoes`.
      notas_fiscais: pp.nf_registrada_em
        ? (anexosAgora ?? [])
            .filter((a) => a.documento_tipo === "nota_fiscal" && a.nota)
            .map((a) => {
              const n = a.nota as unknown as {
                numero: string;
                data_emissao: string;
                valor: string | number;
                tomador_estabelecimento_id: string;
                credito_pis_cofins_retirado: boolean | null;
                credito_pis_cofins_motivo: string | null;
              };
              return {
                numero: n.numero,
                data_emissao: n.data_emissao,
                valor: Number(n.valor),
                valor_na_pp: a.nf_valor_na_pp === null ? null : Number(a.nf_valor_na_pp),
                tomador_estabelecimento_id: n.tomador_estabelecimento_id,
                credito_pis_cofins_retirado: n.credito_pis_cofins_retirado === true,
                credito_pis_cofins_motivo: n.credito_pis_cofins_motivo,
              };
            })
        : null,
    },
  });

  revalidarFinanceiro(pp.job_id);
  return { ok: true };
}

// ---------------------------------------------------------------------
// Aprovar PP com a NF do fornecedor (módulo fiscal, 02/10/2026)
// ---------------------------------------------------------------------

/**
 * As exceções de `registrar_nf_da_pp` já falam português; violação de
 * constraint sobe crua e vira uma frase genérica (o original vai ao log).
 */
function mensagemDaNotaFiscal(msg: string): string {
  const limpa = msg.replace(/^.*?(?:ERROR|erro):\s*/i, "").trim();
  if (limpa && !/[_"]/.test(limpa)) return limpa;
  return "Não foi possível registrar a nota fiscal do fornecedor. Tente novamente.";
}

/**
 * Aprova a PP que tem NF anexada: registra as NFs do fornecedor —
 * `registrar_notas_fiscais_da_pp`, uma por anexo do tipo NF, com número,
 * emissão, valor total, CNPJ tomador, a parte desta PP e o crédito de
 * PIS/COFINS, mais as retenções previstas da PP — e, só se der certo,
 * aprova pela `aprovarPPComData` de sempre. Mesmo gate da aprovação.
 *
 * Decisão 152: cada nota é do cadastro (`notas_fiscais_fornecedor`); a
 * correção do financeiro vale para todas as PPs ligadas a ela, e a nota é
 * registrada (entra na Apuração) na primeira aprovação.
 *
 * As travas que dependem só do pedido (status, pagamento fora do cadastro,
 * a NF anexada) vêm antes de gravar as notas. Se a aprovação ainda assim
 * falhar, a PP continua em avaliação com as notas registradas: a próxima
 * tentativa grava de novo por cima, e a coluna "Dados da PP" abre com elas.
 */
export async function aprovarPPComNotaFiscal(input: unknown): Promise<Result> {
  const { nf, ...aprovacao } = (input ?? {}) as { nf?: unknown } & Record<string, unknown>;

  const parsedAprovacao = aprovarSchema.safeParse(aprovacao);
  if (!parsedAprovacao.success) {
    return {
      ok: false,
      message:
        parsedAprovacao.error.issues[0]?.message ??
        "Escolha a data de pagamento antes de aprovar.",
    };
  }
  const parsedNf = notasDaPPSchema.safeParse(nf);
  if (!parsedNf.success) {
    return {
      ok: false,
      message:
        parsedNf.error.issues[0]?.message ??
        "Preencha as notas fiscais do fornecedor em “Dados da PP” antes de aprovar.",
    };
  }

  const ppId = parsedAprovacao.data.pp_id;
  const gate = await checarGateFinanceiro("pedido_compra", ppId, "pedido_compra.aprovada");
  if (!gate.ok) return gate;
  const { session, supabase } = gate;

  const [{ data: pp }, { data: anexosNf }] = await Promise.all([
    supabase
      .from("pedidos_compra")
      .select(
        "id, status, verba_producao, pagamento_fora_do_cadastro_meio, fornecedor:fornecedores(regime_tributario, regime_consulta, regime_consultado_em, declaracao_simples_recebida)",
      )
      .eq("id", ppId)
      .eq("tenant_id", session.activeTenant.id)
      .maybeSingle<{
        id: string;
        status: string;
        verba_producao: boolean | null;
        pagamento_fora_do_cadastro_meio: string | null;
        fornecedor: {
          regime_tributario: string | null;
          regime_consulta: string | null;
          regime_consultado_em: string | null;
          declaracao_simples_recebida: boolean | null;
        } | null;
      }>(),
    supabase
      .from("pedidos_compra_anexos")
      .select("id")
      .eq("pedido_compra_id", ppId)
      .eq("tenant_id", session.activeTenant.id)
      .eq("documento_tipo", "nota_fiscal")
      .limit(1),
  ]);

  if (!pp) return { ok: false, message: "PP não encontrada." };
  if (pp.status !== "em_avaliacao") {
    return {
      ok: false,
      message:
        pp.status === "aprovada"
          ? "PP já está aprovada."
          : "Só PP em avaliação pode ser aprovada.",
    };
  }
  if (pp.verba_producao || (anexosNf ?? []).length === 0) {
    return {
      ok: false,
      message: "Esta PP não tem nota fiscal anexada. Recarregue a página e tente de novo.",
    };
  }
  if (pp.pagamento_fora_do_cadastro_meio && !parsedAprovacao.data.aprovar_pagamento_fora_do_cadastro) {
    return {
      ok: false,
      message: "Marque “Aprovar pagamento fora do cadastro” antes de aprovar.",
    };
  }

  const d = parsedNf.data;
  // Decisão 180: a trava do regime também no servidor — o optante do
  // Simples só retém o ISS, e o MEI nada. O pop-up já não deixa mandar.
  const foraDoRegime = retencaoForaDoRegime(
    regimeDoFornecedorDaPP(false, pp.fornecedor)?.regime ?? null,
    d.retencoes.map((r) => r.imposto),
  );
  if (foraDoRegime) return { ok: false, message: foraDoRegime };

  const { error } = await supabase.rpc("registrar_notas_fiscais_da_pp", {
    p_pp_id: ppId,
    p_notas: d.notas.map((n) => ({
      ...n,
      credito_motivo: n.credito_retirado ? n.credito_motivo : null,
    })),
    p_retencoes: d.retencoes,
  });
  if (error) {
    console.error("[pp.registrar_nf]", error.message);
    return { ok: false, message: mensagemDaNotaFiscal(error.message) };
  }

  return aprovarPPComData(parsedAprovacao.data);
}

// ---------------------------------------------------------------------
// Dar baixa num título
// ---------------------------------------------------------------------

const baixaSchema = z
  .object({
    origem: origemSchema,
    /** Id da parcela (origem `pp`) ou da conta avulsa (demais origens). */
    id: z.string().uuid(),
    pago_em: dataSchema,
    // Nula quando a forma é cartão (decisão 093): o item entra na fatura e
    // nada sai de conta bancária nenhuma. Nas demais formas, obrigatória —
    // o superRefine abaixo cobra.
    conta_bancaria_id: z
      .string()
      .uuid("Selecione a conta que realizará o pagamento.")
      .nullable()
      .or(z.literal("").transform(() => null)),
    plano_conta_tipo_id: z.string().uuid("Selecione o centro de custo do pagamento."),
    plano_conta_subtipo_id: z
      .string()
      .uuid("Selecione o centro de custo do pagamento."),
    // Nullable pra devolução de verba: a RPC de devolução não recebe forma
    // e o dialog esconde o campo. Para as demais origens, superRefine
    // abaixo exige que venha preenchido.
    forma_pagamento: z
      .enum(["pix", "transferencia", "boleto", "cartao_credito", "debito_automatico"])
      .nullable(),
    cartao_credito_id: z
      .string()
      .uuid()
      .nullable()
      .or(z.literal("").transform(() => null)),
    // Baixa parcial e impostos retidos (decisão 125). Só PP, avulso,
    // recorrência e folha levam isto ao banco; as demais origens baixam
    // sempre o valor inteiro, e quem recusa o que não cabe é o banco.
    ...valorDaBaixaSchema,
    // Juros e multa (decisão 196): um lançamento à parte, no centro do título
    // (decisão 309), que não o quita. Só em PP, avulso e recorrência, em
    // toda forma menos o cartão (decisão 373).
    juros: z.number().min(0, "Juros e multa não podem ser negativos.").default(0),
    // A fatura escolhida na baixa no cartão (decisão 197): o dia 1 da
    // competência. Nula, vale a da data do pagamento.
    fatura_competencia: z
      .string()
      .regex(/^\d{4}-\d{2}-01$/, "Fatura inválida.")
      .nullable()
      .default(null),
    // Decisão 307: o desconto do fornecedor (quita o título com menos) ou o
    // motivo da baixa parcial. A diferença mora na baixa; o título não muda.
    diferenca_tipo: z.enum(["desconto", "combinado", "erro", "outro"]).nullable().default(null),
    diferenca_motivo: z.string().trim().max(500).nullable().default(null),
  })
  .superRefine((data, ctx) => {
    if (data.diferenca_tipo !== null) {
      if (!["pp", "avulso", "recorrencia"].includes(data.origem)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "O desconto e o motivo da parcial valem só no pagamento de PP, avulso ou recorrência.",
          path: ["diferenca_tipo"],
        });
      } else if (data.forma_pagamento === "cartao_credito") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "No cartão, a baixa é sempre do valor inteiro: o item entra inteiro na fatura.",
          path: ["diferenca_tipo"],
        });
      } else if (data.juros > 0 && data.diferenca_tipo === "desconto") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Juros e desconto não vão na mesma baixa: tire um dos dois.",
          path: ["diferenca_tipo"],
        });
      } else if (data.valor_baixa == null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Informe quanto foi pago.",
          path: ["valor_baixa"],
        });
      }
    }
    if (data.juros > 0) {
      if (!["pp", "avulso", "recorrencia"].includes(data.origem)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Juros e multa só na baixa de PP, avulso ou recorrência.",
          path: ["juros"],
        });
      } else if (!formaAceitaJuros(data.forma_pagamento)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "No cartão não há juros e multa na baixa: a fatura cobra o atraso.",
          path: ["juros"],
        });
      }
    }
    if (data.fatura_competencia !== null && data.forma_pagamento !== "cartao_credito") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "A fatura só se escolhe na baixa no cartão.",
        path: ["fatura_competencia"],
      });
    }
    if (data.forma_pagamento !== "cartao_credito" && !data.conta_bancaria_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Selecione a conta que realizará o pagamento.",
        path: ["conta_bancaria_id"],
      });
    }
    // Devolução de verba: forma_pagamento vem null e cartão também. Não
    // exige nada.
    // Fatura de cartão: quem paga é o banco, e o que ela quita é o próprio
    // cartão. Não aceita cartão como forma — seria pagar cartão com cartão.
    if (data.origem === "fatura_cartao") {
      if (data.cartao_credito_id !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Fatura de cartão não se paga com outro cartão.",
          path: ["cartao_credito_id"],
        });
      }
      return;
    }
    if (data.origem === "pp_devolucao_verba") {
      if (data.forma_pagamento !== null || data.cartao_credito_id !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "Devolução de verba não aceita forma de pagamento nem cartão.",
          path: ["forma_pagamento"],
        });
      }
      return;
    }
    if (data.forma_pagamento === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Selecione a forma de pagamento.",
        path: ["forma_pagamento"],
      });
      return;
    }
    if (data.forma_pagamento === "cartao_credito" && !data.cartao_credito_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Selecione o cartão de crédito.",
        path: ["cartao_credito_id"],
      });
    } else if (data.forma_pagamento !== "cartao_credito" && data.cartao_credito_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Cartão só pode ser informado quando a forma é cartão de crédito.",
        path: ["cartao_credito_id"],
      });
    }
  });

/**
 * Baixa um título e o envia para a conciliação.
 *
 * Origem `pp` baixa UMA parcela (a PP só vira paga quando a última cai);
 * `avulso`, `recorrencia` e `folha` baixam a `contas_avulsas`. Nos dois
 * casos o centro de custo — o par tipo/subtipo do plano de contas — é
 * obrigatório e vai gravado no lançamento.
 */
export async function darBaixaTitulo(input: unknown): Promise<ResultBaixa> {
  const parsed = baixaSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Entrada inválida.",
    };
  }
  const d = parsed.data;
  // Decisão 286: o ajuste sem NF (não destrinchado) é só do lançamento avulso.
  if (d.origem !== "avulso" && d.retencoes.some((r) => r.imposto === "NAO_DESTRINCHADO")) {
    return { ok: false, message: "O ajuste sem NF só vale no lançamento avulso." };
  }

  const gate = await checarGateFinanceiro(
    d.origem === "pp"
      ? "pedido_compra"
      : d.origem === "pp_devolucao_verba"
        ? "pp_verba_devolucao"
        : d.origem === "desembolso"
          ? "desembolso"
          : d.origem === "fatura_cartao"
            ? "fatura_cartao"
            : "conta_avulsa",
    d.id,
    d.origem === "pp"
      ? "pedido_compra.parcela_paga"
      : d.origem === "pp_devolucao_verba"
        ? "pp_verba_devolucao.baixada"
        : d.origem === "desembolso"
          ? "desembolso.parcela_paga"
          : d.origem === "fatura_cartao"
            ? "fatura_cartao.paga"
            : "conta_avulsa.baixada",
  );
  if (!gate.ok) return gate;
  const { session, supabase } = gate;

  if (d.origem === "pp") {
    const { data: parcela } = await supabase
      .from("pedidos_compra_parcelas")
      .select(
        "id, numero, valor, pago_em, pedido:pedidos_compra!inner(id, codigo, status, job_id)",
      )
      .eq("id", d.id)
      .eq("tenant_id", session.activeTenant.id)
      .maybeSingle<{
        id: string;
        numero: number;
        valor: string | number;
        pago_em: string | null;
        pedido: {
          id: string;
          codigo: string;
          status: string;
          job_id: string;
        } | null;
      }>();

    if (!parcela) return { ok: false, message: "Parcela não encontrada." };
    if (parcela.pago_em) return { ok: false, message: "Esta parcela já está paga." };
    if (parcela.pedido?.status !== "aprovada") {
      return {
        ok: false,
        message: "A PP precisa estar aprovada antes da baixa.",
      };
    }

    // O banco confere o que falta, os retidos e onde só cabe o valor
    // inteiro — PP de verba, cartão, remessa (decisão 125). Com a diferença
    // (decisão 307), a baixa e o desconto ou o motivo vão numa função só.
    const { data: lancId, error } = d.diferenca_tipo
      ? await supabase.rpc("baixar_titulo_com_diferenca", {
          p_origem: "pp",
          p_documento_id: d.id,
          p_pago_em: d.pago_em,
          p_conta_bancaria_id: d.conta_bancaria_id ?? null,
          p_tipo_id: d.plano_conta_tipo_id,
          p_subtipo_id: d.plano_conta_subtipo_id,
          p_forma_pagamento: d.forma_pagamento,
          p_valor_baixa: d.valor_baixa ?? null,
          p_retencoes: d.retencoes,
          p_diferenca_tipo: d.diferenca_tipo,
          p_motivo: d.diferenca_motivo,
        })
      : await supabase.rpc("baixar_parcela_pp", {
      p_parcela_id: d.id,
      p_pago_em: d.pago_em,
      p_conta_bancaria_id: d.conta_bancaria_id ?? null,
      p_tipo_id: d.plano_conta_tipo_id,
      p_subtipo_id: d.plano_conta_subtipo_id,
      p_forma_pagamento: d.forma_pagamento,
      p_cartao_credito_id: d.cartao_credito_id,
      p_valor_baixa: d.valor_baixa ?? null,
      p_retencoes: d.retencoes,
      p_juros: d.juros,
      p_fatura_competencia: d.fatura_competencia,
    });
    if (error) {
      console.error("[titulos.baixa.pp]", error.message);
      return { ok: false, message: mensagemDeBaixa(error.message) };
    }

    await logAuditEvent({
      acao: "pedido_compra.parcela_paga",
      tenantId: session.activeTenant.id,
      entidadeTipo: "pedido_compra",
      entidadeId: parcela.pedido.id,
      metadata: {
        pp_codigo: parcela.pedido.codigo,
        parcela_id: parcela.id,
        parcela_numero: parcela.numero,
        valor: Number(parcela.valor),
        valor_baixa: d.valor_baixa ?? null,
        retencoes: d.retencoes,
        juros: d.juros,
        fatura_competencia: d.fatura_competencia,
        diferenca_tipo: d.diferenca_tipo,
        diferenca_motivo: d.diferenca_motivo,
        pago_em: d.pago_em,
        job_id: parcela.pedido.job_id,
        conta_bancaria_id: d.conta_bancaria_id,
        lancamento_id: lancId,
        forma_pagamento: d.forma_pagamento,
        cartao_credito_id: d.cartao_credito_id,
      },
    });

    revalidarFinanceiro(parcela.pedido.job_id);
    return { ok: true, fatura: await faturaDoLancamento(supabase, lancId) };
  }

  if (d.origem === "desembolso") {
    const { data: parcela } = await supabase
      .from("desembolsos_parcelas")
      .select(
        "id, numero, valor, pago_em, desembolso:desembolsos!inner(id, codigo, status)",
      )
      .eq("id", d.id)
      .eq("tenant_id", session.activeTenant.id)
      .maybeSingle<{
        id: string;
        numero: number;
        valor: string | number;
        pago_em: string | null;
        desembolso: { id: string; codigo: string; status: string } | null;
      }>();

    if (!parcela) return { ok: false, message: "Parcela não encontrada." };
    if (parcela.pago_em) return { ok: false, message: "Esta parcela já está paga." };
    if (parcela.desembolso?.status !== "aprovada") {
      return { ok: false, message: "O desembolso precisa estar aprovado antes da baixa." };
    }

    const { data: lancId, error } = await supabase.rpc("dar_baixa_desembolso_parcela", {
      p_parcela_id: d.id,
      p_pago_em: d.pago_em,
      p_conta_bancaria_id: d.conta_bancaria_id ?? null,
      p_plano_conta_tipo_id: d.plano_conta_tipo_id,
      p_plano_conta_subtipo_id: d.plano_conta_subtipo_id,
      p_criado_por: session.profile.id,
      p_forma_pagamento: d.forma_pagamento,
      p_cartao_credito_id: d.cartao_credito_id,
      p_fatura_competencia: d.fatura_competencia,
    });
    if (error) {
      console.error("[titulos.baixa.desembolso]", error.message);
      return { ok: false, message: mensagemDeBaixa(error.message) };
    }

    await logAuditEvent({
      acao: "desembolso.parcela_paga",
      tenantId: session.activeTenant.id,
      entidadeTipo: "desembolso",
      entidadeId: parcela.desembolso!.id,
      metadata: {
        codigo: parcela.desembolso!.codigo,
        parcela_id: parcela.id,
        parcela_numero: parcela.numero,
        valor: Number(parcela.valor),
        pago_em: d.pago_em,
        conta_bancaria_id: d.conta_bancaria_id,
        lancamento_id: lancId,
        forma_pagamento: d.forma_pagamento,
        cartao_credito_id: d.cartao_credito_id,
        fatura_competencia: d.fatura_competencia,
      },
    });

    revalidarFinanceiro();
    return { ok: true, fatura: await faturaDoLancamento(supabase, lancId) };
  }

  // ---- Fatura de cartão: a transferência banco -> cartão ----
  // Dois lançamentos, não um: a saída no banco (que bate com o extrato) e a
  // entrada no cartão (que quita o que ele acumulou).
  if (d.origem === "fatura_cartao") {
    const { data: fatura } = await supabase
      .from("faturas_cartao")
      .select("id, codigo, status, valor_cobrado")
      .eq("id", d.id)
      .eq("tenant_id", session.activeTenant.id)
      .maybeSingle();

    if (!fatura) return { ok: false, message: "Fatura não encontrada." };

    const { data: ids, error } = await supabase.rpc("dar_baixa_fatura_cartao", {
      p_fatura_id: d.id,
      p_pago_em: d.pago_em,
      p_conta_bancaria_id: d.conta_bancaria_id ?? null,
      p_plano_conta_tipo_id: d.plano_conta_tipo_id,
      p_plano_conta_subtipo_id: d.plano_conta_subtipo_id,
    });

    if (error) {
      console.error("[titulos.baixa.fatura_cartao]", error.message);
      return { ok: false, message: mensagemDeBaixa(error.message) };
    }

    await logAuditEvent({
      acao: "fatura_cartao.paga",
      tenantId: session.activeTenant.id,
      entidadeTipo: "fatura_cartao",
      entidadeId: d.id,
      metadata: {
        codigo: fatura.codigo,
        valor: Number(fatura.valor_cobrado ?? 0),
        pago_em: d.pago_em,
        conta_bancaria_id: d.conta_bancaria_id,
        lancamentos: ids,
      },
    });

    revalidarFinanceiro(null);
    return { ok: true, fatura: null };
  }

  if (d.origem === "pp_devolucao_verba") {
    const { data: devolucao } = await supabase
      .from("pp_verba_devolucoes")
      .select("id, valor, pago_em, pedido_compra_id, pp:pedidos_compra!pedido_compra_id(codigo, job_id)")
      .eq("id", d.id)
      .eq("tenant_id", session.activeTenant.id)
      .maybeSingle<{
        id: string;
        valor: string | number;
        pago_em: string | null;
        pedido_compra_id: string;
        pp: { codigo: string; job_id: string | null } | null;
      }>();

    if (!devolucao) return { ok: false, message: "Devolução não encontrada." };
    if (devolucao.pago_em) return { ok: false, message: "Esta devolução já foi baixada." };

    const { data: lancId, error } = await supabase.rpc("dar_baixa_devolucao_verba", {
      p_devolucao_id: d.id,
      p_pago_em: d.pago_em,
      p_conta_bancaria_id: d.conta_bancaria_id ?? null,
      p_plano_conta_tipo_id: d.plano_conta_tipo_id,
      p_plano_conta_subtipo_id: d.plano_conta_subtipo_id,
      p_criado_por: session.profile.id,
    });
    if (error) {
      console.error("[titulos.baixa.devolucao_verba]", error.message);
      return { ok: false, message: mensagemDeBaixa(error.message) };
    }

    await logAuditEvent({
      acao: "pp_verba_devolucao.baixada",
      tenantId: session.activeTenant.id,
      entidadeTipo: "pp_verba_devolucao",
      entidadeId: d.id,
      metadata: {
        pp_codigo: devolucao.pp?.codigo,
        pedido_compra_id: devolucao.pedido_compra_id,
        valor: Number(devolucao.valor),
        pago_em: d.pago_em,
        conta_bancaria_id: d.conta_bancaria_id,
        lancamento_id: lancId,
      },
    });

    revalidarFinanceiro(devolucao.pp?.job_id);
    return { ok: true, fatura: null };
  }

  const { data: avulsa } = await supabase
    .from("contas_avulsas")
    .select("id, status, descricao, valor, recorrente_id, folha_id")
    .eq("id", d.id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();

  if (!avulsa) return { ok: false, message: "Lançamento não encontrado." };
  if (avulsa.status !== "aprovada") {
    return {
      ok: false,
      message: avulsa.status === "baixada" ? "Já está baixado." : "Não pode ser baixado.",
    };
  }

  // O banco confere o que falta, os retidos e onde só cabe o valor
  // inteiro — folha, cartão, remessa (decisão 125) — e recusa a folha no
  // cartão (revisão de 01/10/2026). Com a diferença (decisão 307), a baixa
  // e o desconto ou o motivo vão numa função só.
  if (d.diferenca_tipo && avulsa.folha_id) {
    return { ok: false, message: "A folha só aceita a baixa do valor inteiro." };
  }
  const { data: lancId, error } = d.diferenca_tipo
    ? await supabase.rpc("baixar_titulo_com_diferenca", {
        p_origem: "avulsa",
        p_documento_id: d.id,
        p_pago_em: d.pago_em,
        p_conta_bancaria_id: d.conta_bancaria_id ?? null,
        p_tipo_id: d.plano_conta_tipo_id,
        p_subtipo_id: d.plano_conta_subtipo_id,
        p_forma_pagamento: d.forma_pagamento,
        p_valor_baixa: d.valor_baixa ?? null,
        p_retencoes: d.retencoes,
        p_diferenca_tipo: d.diferenca_tipo,
        p_motivo: d.diferenca_motivo,
      })
    : await supabase.rpc("baixar_conta_avulsa", {
    p_conta_avulsa_id: d.id,
    p_pago_em: d.pago_em,
    p_conta_bancaria_id: d.conta_bancaria_id,
    p_tipo_id: d.plano_conta_tipo_id,
    p_subtipo_id: d.plano_conta_subtipo_id,
    p_forma_pagamento: d.forma_pagamento,
    p_cartao_credito_id: d.cartao_credito_id,
    p_valor_baixa: d.valor_baixa ?? null,
    p_retencoes: d.retencoes,
    p_juros: d.juros,
    p_fatura_competencia: d.fatura_competencia,
  });
  if (error) {
    console.error("[titulos.baixa.avulsa]", error.message);
    return { ok: false, message: mensagemDeBaixa(error.message) };
  }

  await logAuditEvent({
    acao: "conta_avulsa.baixada",
    tenantId: session.activeTenant.id,
    entidadeTipo: "conta_avulsa",
    entidadeId: d.id,
    metadata: {
      descricao: avulsa.descricao,
      valor: Number(avulsa.valor),
      valor_baixa: d.valor_baixa ?? null,
      retencoes: d.retencoes,
      juros: d.juros,
      fatura_competencia: d.fatura_competencia,
      diferenca_tipo: d.diferenca_tipo,
      diferenca_motivo: d.diferenca_motivo,
      pago_em: d.pago_em,
      // Lida do título, não da `origem` que a tela mandou.
      origem: avulsa.folha_id ? "folha" : avulsa.recorrente_id ? "recorrencia" : "avulso",
      conta_bancaria_id: d.conta_bancaria_id,
      lancamento_id: lancId,
      forma_pagamento: d.forma_pagamento,
      cartao_credito_id: d.cartao_credito_id,
    },
  });

  revalidarFinanceiro();
  return { ok: true, fatura: await faturaDoLancamento(supabase, lancId) };
}

// ---------------------------------------------------------------------
// Baixa da parcela paga antes de a conta começar no sistema (decisão 261)
// ---------------------------------------------------------------------

const baixaPeloHistoricoSchema = z.object({
  parcela_id: z.string().uuid(),
  movimento_ids: z
    .array(z.string().uuid())
    .min(1, "Escolha as linhas do histórico que pagaram esta parcela."),
  plano_conta_tipo_id: z.string().uuid({ message: "Escolha o centro de custo." }),
  plano_conta_subtipo_id: z.string().uuid({ message: "Escolha o centro de custo." }),
  forma_pagamento: z.enum(["pix", "transferencia", "boleto"], {
    errorMap: () => ({ message: "Escolha a forma do pagamento." }),
  }),
});

/**
 * Baixa da parcela de PP paga por fora antes de a conta começar no sistema
 * (decisão 261, 16/11/2026).
 *
 * A baixa comum recusa data anterior ao saldo inicial da conta. Aqui a data
 * e a conta vêm das linhas do histórico da planilha que registram o
 * pagamento (mesma conta, mesmo dia, soma igual ao que falta da parcela), e
 * as linhas ficam ligadas à baixa — o Extrato mostra a PP na linha do
 * histórico e não repete a baixa. O saldo e a conciliação contam a partir do
 * saldo inicial, então não se movem. As travas moram na RPC
 * `baixar_parcela_pp_pelo_historico`.
 */
export async function baixarParcelaPeloHistorico(input: unknown): Promise<Result> {
  const parsed = baixaPeloHistoricoSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const d = parsed.data;

  const gate = await checarGateFinanceiro(
    "pedido_compra",
    null,
    "pedido_compra.parcela_paga_pelo_historico",
  );
  if (!gate.ok) return gate;
  const { session, supabase } = gate;

  const { data: parcela } = await supabase
    .from("pedidos_compra_parcelas")
    .select("id, numero, valor, pago_em, pedido:pedidos_compra!inner(id, codigo, status, job_id)")
    .eq("id", d.parcela_id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle<{
      id: string;
      numero: number;
      valor: string | number;
      pago_em: string | null;
      pedido: { id: string; codigo: string; status: string; job_id: string } | null;
    }>();
  if (!parcela?.pedido) return { ok: false, message: "Parcela não encontrada." };
  if (parcela.pago_em) return { ok: false, message: "Esta parcela já está paga." };
  if (parcela.pedido.status !== "aprovada") {
    return { ok: false, message: "A PP precisa estar aprovada antes da baixa." };
  }

  const { data: lancId, error } = await supabase.rpc("baixar_parcela_pp_pelo_historico", {
    p_parcela_id: d.parcela_id,
    p_movimento_ids: d.movimento_ids,
    p_tipo_id: d.plano_conta_tipo_id,
    p_subtipo_id: d.plano_conta_subtipo_id,
    p_forma_pagamento: d.forma_pagamento,
  });
  if (error) {
    console.error("[titulos.baixa.historico]", error.message);
    return { ok: false, message: mensagemDeBaixa(error.message) };
  }

  const { data: lanc } = await supabase
    .from("lancamentos_financeiros")
    .select("data_movimento, conta_bancaria_id, valor")
    .eq("id", lancId as string)
    .maybeSingle<{ data_movimento: string; conta_bancaria_id: string; valor: string | number }>();

  await logAuditEvent({
    acao: "pedido_compra.parcela_paga_pelo_historico",
    tenantId: session.activeTenant.id,
    entidadeTipo: "pedido_compra",
    entidadeId: parcela.pedido.id,
    metadata: {
      pp_codigo: parcela.pedido.codigo,
      parcela_id: parcela.id,
      parcela_numero: parcela.numero,
      valor: Number(parcela.valor),
      valor_baixa: lanc ? Number(lanc.valor) : null,
      pago_em: lanc?.data_movimento ?? null,
      conta_bancaria_id: lanc?.conta_bancaria_id ?? null,
      lancamento_id: lancId,
      forma_pagamento: d.forma_pagamento,
      historico_movimento_ids: d.movimento_ids,
      job_id: parcela.pedido.job_id,
    },
  });

  revalidarFinanceiro(parcela.pedido.job_id);
  return { ok: true };
}

// ---------------------------------------------------------------------
// Repactuar a data de pagamento
// ---------------------------------------------------------------------

const repactuarSchema = z.object({
  origem: origemSchema,
  id: z.string().uuid(),
  data_pagamento: dataSchema,
});

/**
 * Move a data de pagamento de um título já existente.
 *
 * O vencimento original e a primeira data de pagamento não se tocam: o
 * primeiro porque ninguém escreve nele depois da emissão, a segunda
 * porque um trigger no banco a congela. Título já pago não repactua —
 * a data dele virou fato no lançamento.
 */
export async function repactuarDataPagamento(input: unknown): Promise<Result> {
  const parsed = repactuarSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Entrada inválida.",
    };
  }
  const d = parsed.data;

  const gate = await checarGateFinanceiro(
    d.origem === "pp" ? "pedido_compra" : "conta_avulsa",
    d.id,
    "titulo_pagar.data_repactuada",
  );
  if (!gate.ok) return gate;
  const { session, supabase } = gate;

  if (d.origem === "pp") {
    const { data: parcela } = await supabase
      .from("pedidos_compra_parcelas")
      .select("id, numero, data_pagamento, pago_em, pedido_compra_id")
      .eq("id", d.id)
      .eq("tenant_id", session.activeTenant.id)
      .maybeSingle();

    if (!parcela) return { ok: false, message: "Parcela não encontrada." };
    if (parcela.pago_em) {
      return {
        ok: false,
        message: "Parcela já paga — a data do pagamento não muda mais.",
      };
    }

    const { error } = await supabase
      .from("pedidos_compra_parcelas")
      .update({ data_pagamento: d.data_pagamento })
      .eq("id", d.id)
      .eq("tenant_id", session.activeTenant.id);
    if (error) {
      return { ok: false, message: `Falha ao salvar a data: ${error.message}` };
    }

    await logAuditEvent({
      acao: "titulo_pagar.data_repactuada",
      tenantId: session.activeTenant.id,
      entidadeTipo: "pedido_compra",
      entidadeId: parcela.pedido_compra_id,
      metadata: {
        parcela_id: parcela.id,
        parcela_numero: parcela.numero,
        data_anterior: parcela.data_pagamento,
        data_nova: d.data_pagamento,
      },
    });

    revalidarFinanceiro();
    return { ok: true };
  }

  const { data: avulsa } = await supabase
    .from("contas_avulsas")
    .select("id, descricao, data_pagamento, status")
    .eq("id", d.id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();

  if (!avulsa) return { ok: false, message: "Lançamento não encontrado." };
  if (avulsa.status !== "aprovada") {
    return {
      ok: false,
      message: "Lançamento já baixado — a data do pagamento não muda mais.",
    };
  }

  const { error } = await supabase
    .from("contas_avulsas")
    .update({ data_pagamento: d.data_pagamento })
    .eq("id", d.id)
    .eq("tenant_id", session.activeTenant.id);
  if (error) {
    return { ok: false, message: `Falha ao salvar a data: ${error.message}` };
  }

  await logAuditEvent({
    acao: "titulo_pagar.data_repactuada",
    tenantId: session.activeTenant.id,
    entidadeTipo: "conta_avulsa",
    entidadeId: d.id,
    metadata: {
      descricao: avulsa.descricao,
      data_anterior: avulsa.data_pagamento,
      data_nova: d.data_pagamento,
    },
  });

  revalidarFinanceiro();
  return { ok: true };
}

// ---------------------------------------------------------------------
// Cancelar e estornar a baixa
// ---------------------------------------------------------------------
//
// Moraram aqui até 29/09/2026: `estornarBaixaTitulo` e as três irmãs
// (parcela de PP, desembolso, estorno de verba), que desfaziam a baixa
// com um lançamento reverso datado de hoje. A decisão 120 separou
// cancelar (o lançamento sai do extrato) de estornar (transação nova com
// valor escolhido), e as duas ações das duas pontas estão em
// `../actions-baixa-registrada.ts`.
