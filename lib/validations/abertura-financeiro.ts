import { z } from "zod";
import { TRIBUTOS_DA_PREVISAO } from "@/lib/calculos/impostos-por-tributo";

/**
 * Registro financeiro da abertura do job.
 *
 * Não confundir com `abertura-job.ts`: lá é o ENVIO do job pela produção
 * (nome, datas, observações). Aqui é o outro lado do balcão — o que o
 * financeiro preenche ao receber esse job e efetivamente abri-lo.
 */

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Tolerância ao comparar a soma de uma previsão (curva de desembolso ou
 * parcelas de recebimento) com o total dela. Existe por causa do centavo
 * de arredondamento ao dividir um total por 3 — não é folga de negócio.
 */
export const TOLERANCIA_CURVA = 0.02;

/**
 * Pode ser vazia: job sem custo de calha PP (100% pago direto pelo
 * cliente) abre sem desembolso previsto. Quando o custo previsto é maior
 * que zero, a action exige que a curva exista e some o total — essa
 * amarração cruzada é dela, não do schema.
 */
export const curvaDesembolsoSchema = z
  .array(
    z.object({
      data_prevista: z.string().regex(dateRegex, "Informe a data prevista."),
      valor: z
        .number({ invalid_type_error: "Informe o valor da data." })
        .positive("Cada data da curva precisa de um valor maior que zero."),
    }),
  )
  .max(60, "Máximo de 60 datas na curva.");

/**
 * Parcelas de recebimento: em que datas o faturamento previsto entra no
 * caixa. Pode ser vazia pelo mesmo motivo da curva — job cujo
 * faturamento previsto é zero (tudo pago direto pelo cliente ao
 * fornecedor) abre sem previsão de entrada. Quando o faturamento previsto
 * é maior que zero, a action exige que as parcelas existam e fechem com
 * ele.
 */
export const previsaoRecebimentoSchema = z
  .array(
    z.object({
      data_prevista: z.string().regex(dateRegex, "Informe a data prevista."),
      valor: z
        .number({ invalid_type_error: "Informe o valor da parcela." })
        .positive("Cada parcela de recebimento precisa de um valor maior que zero."),
      /** Só no job mensal — Fee e Always On (decisão 078): o mês de
       *  referência da linha, `yyyy-mm-01`. A action confere contra os
       *  meses do job e regrava o valor pelo faturamento do mês. */
      mes: z
        .string()
        .regex(/^\d{4}-\d{2}-01$/, "Mês de referência inválido.")
        .nullable()
        .optional(),
    }),
  )
  .max(60, "Máximo de 60 parcelas de recebimento.");

/**
 * Cronograma de recolhimento dos impostos (decisão 100): em que datas o
 * imposto embutido no faturamento previsto sai do caixa. A data é livre —
 * não segue as janelas de pagamento. Pode ser vazio: job sem faturamento
 * pela California não tem nota, nem imposto a recolher. Quando há imposto,
 * a action exige que as linhas existam e fechem com ele.
 */
export const previsaoImpostosSchema = z
  .array(
    z.object({
      data_prevista: z.string().regex(dateRegex, "Informe a data do recolhimento."),
      valor: z
        .number({ invalid_type_error: "Informe o valor do recolhimento." })
        .positive("Cada recolhimento de impostos precisa de um valor maior que zero."),
      // Decisão 318: o tributo, a cota do IRPJ/CSLL, a nota de onde a
      // linha nasceu e o mês de faturamento previsto. Opcionais: linha
      // incluída à mão, ou de job anterior a 15/12/2026, vem sem eles.
      tributo: z.enum(TRIBUTOS_DA_PREVISAO).nullable().optional(),
      cota: z.number().int().min(1).max(3).nullable().optional(),
      nota: z.number().int().min(1).max(60).nullable().optional(),
      mes_faturamento: z
        .string()
        .regex(/^\d{4}-\d{2}-01$/, "Mês de faturamento inválido.")
        .nullable()
        .optional(),
    }),
  )
  .max(120, "Máximo de 120 datas de recolhimento.");

/**
 * Tolerância da soma do rateio de competência. Existe pelo centésimo de
 * arredondamento ao dividir 100 por 3 (33,33 + 33,33 + 33,33 = 99,99) —
 * a tela "Igualar" devolve 33,34 numa das linhas, mas quem digita à mão
 * merece a mesma folga.
 */
export const TOLERANCIA_RATEIO = 0.011;

/**
 * Rateio da competência do job entre trimestres (decisão 055): de 1 a N
 * linhas (trimestre, ano, percentual) que somam 100%. O caso simples é
 * uma linha só, de 100%.
 *
 * Só percentual, sem valor: receita e custo têm bases diferentes e quem
 * consome o rateio aplica o percentual sobre a base que lhe interessa.
 */
export const rateioCompetenciasSchema = z
  .array(
    z.object({
      trimestre: z
        .number()
        .int()
        .min(1, "Trimestre inválido.")
        .max(4, "Trimestre inválido."),
      ano: z
        .number()
        .int()
        .min(2000, "Ano inválido.")
        .max(2100, "Ano inválido."),
      percentual: z
        .number({ invalid_type_error: "Informe o percentual da competência." })
        .gt(0, "Cada competência precisa de um percentual maior que zero.")
        .max(100, "Nenhuma competência pode passar de 100%."),
    }),
  )
  .min(1, "Informe ao menos uma competência.")
  .max(12, "Máximo de 12 competências no rateio.")
  .refine(
    (linhas) =>
      new Set(linhas.map((l) => `${l.ano}-${l.trimestre}`)).size ===
      linhas.length,
    { message: "Cada trimestre entra uma vez só no rateio." },
  )
  .refine(
    (linhas) =>
      Math.abs(linhas.reduce((s, l) => s + l.percentual, 0) - 100) <=
      TOLERANCIA_RATEIO,
    { message: "O rateio de competências precisa somar 100%." },
  );

export type RateioCompetenciaLinhaInput = z.infer<
  typeof rateioCompetenciasSchema
>[number];

/**
 * Nome de projeto do financeiro — o do "+" do campo Projeto e o do lápis
 * que renomeia. Só o nome vem da tela: o código é gerado pelo sistema
 * (`lib/codigos/projetos-financeiro.ts`) e o cliente vem do orçamento de
 * origem do job — nenhum dos dois é escolha de quem preenche.
 *
 * Único no sistema inteiro, sem distinguir caixa, acento nem espaço
 * (decisão 119): quem confere é o banco (`uniq_projetos_financeiro_nome`),
 * não este schema.
 */
export const nomeDoProjetoFinanceiroSchema = z
  .string()
  .trim()
  .min(2, "Informe o nome do projeto (mín. 2 caracteres).")
  .max(200, "Máximo 200 caracteres.");

const camposDaAbertura = z.object({
  /**
   * Nome do job NO FINANCEIRO. Não sobrescreve o nome da produção — quem
   * abre pode renomear para o uso do financeiro sem que o GP perca o nome
   * pelo qual acha o job.
   */
  nome_financeiro: z
    .string()
    .trim()
    .min(2, "Informe o nome do job (mín. 2 caracteres).")
    .max(200, "Máximo 200 caracteres."),
  /**
   * Projeto do job NA VISÃO DO FINANCEIRO (`projetos_financeiro`). Não
   * mexe em `jobs.projeto_id`, que é o da produção e continua vindo do
   * orçamento — mesmo contrato de `nome_financeiro` vs `nome`.
   * Obrigatório: o protótipo marca o campo com asterisco — um projeto que
   * já existe (`projeto_financeiro_id`) OU o nome de um novo
   * (`projeto_financeiro_novo`), nunca os dois.
   *
   * O projeto novo nasce na própria gravação, junto com o job (decisão
   * 119): todo projeto do financeiro tem pelo menos um job. Até 28/09/2026
   * o "+" gravava o projeto na hora, e quem desistia da abertura deixava
   * um projeto solto — eram 11 de 17.
   */
  projeto_financeiro_id: z.string().uuid("Selecione o projeto do job.").nullable(),
  projeto_financeiro_novo: nomeDoProjetoFinanceiroSchema.nullable(),
  /**
   * Contas bancárias do job: a da entrada, a dos custos e a dos impostos.
   * Nulas no schema porque a obrigação depende do dinheiro, que só a action
   * conhece: cada conta é obrigatória quando a previsão dela existe —
   * recebimento com faturamento previsto, pagamento com custo previsto,
   * impostos com imposto previsto (Tiago, 23/09/2026, decisão 100). Job sem
   * faturamento não tem por que ter conta de recebimento.
   *
   * ⚠️ Até 23/09/2026 as contas de recebimento e de pagamento eram
   * opcionais sempre — o protótipo original não as marcava com asterisco.
   */
  conta_recebimento_id: z.string().uuid().nullable(),
  conta_pagamento_id: z.string().uuid().nullable(),
  conta_impostos_id: z.string().uuid().nullable(),
  categoria_id: z.string().uuid("Selecione a categoria do job."),
  /**
   * Serviço do job (categorias_dominio, escopo 'projeto'). Obrigatório
   * como no design: vem pré-preenchido pelo orçamento de origem e pode
   * ser trocado aqui sem alterar o orçamento (decisão 055).
   */
  servico_id: z.string().uuid("Selecione o serviço do job."),
  // Decisão 214: marca, empresa e regional do job, que o financeiro confere
  // e pode trocar no registro. Valem para o job inteiro. Nula só no job de
  // pagamentos (decisão 266), que não tem marca: a server action exige a
  // marca de todo outro job.
  produto_id: z.string().uuid("Selecione a marca do job.").nullable(),
  empresa_id: z.string().uuid("Selecione a empresa do job."),
  regional_id: z.string().uuid("Selecione a regional do job."),
  // Decisão 216: o job auditado pelo cliente pela Mídia System. A PP vai
  // ao financeiro sem NF até a liberação das notas.
  midia_system: z.boolean(),
  competencias: rateioCompetenciasSchema,
  curva: curvaDesembolsoSchema,
  recebimento: previsaoRecebimentoSchema,
  impostos: previsaoImpostosSchema,
});

export const aberturaFinanceiraSchema = camposDaAbertura.refine(
  (d) =>
    (d.projeto_financeiro_id === null) !== (d.projeto_financeiro_novo === null),
  { message: "Selecione o projeto do job.", path: ["projeto_financeiro_id"] },
);

export type CurvaDesembolsoLinhaInput = z.infer<
  typeof curvaDesembolsoSchema
>[number];
export type PrevisaoRecebimentoLinhaInput = z.infer<
  typeof previsaoRecebimentoSchema
>[number];
export type PrevisaoImpostosLinhaInput = z.infer<
  typeof previsaoImpostosSchema
>[number];
export type AberturaFinanceiraInput = z.infer<typeof aberturaFinanceiraSchema>;

/**
 * Edição do registro da abertura de um job JÁ ABERTO ("Editar registro",
 * do protótipo). Mesmos campos da abertura: o formulário é o mesmo, só
 * muda o que a action aceita reescrever.
 *
 * O que NUNCA muda na edição, e por isso não está aqui:
 * `data_abertura_financeiro` e `aberto_por` — a abertura aconteceu uma
 * vez, e reescrever quem abriu apagaria a única prova de quem conferiu.
 */
export const edicaoRegistroAberturaSchema = aberturaFinanceiraSchema;

export type EdicaoRegistroAberturaInput = z.infer<
  typeof edicaoRegistroAberturaSchema
>;
