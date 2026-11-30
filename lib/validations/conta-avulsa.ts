import { z } from "zod";
import { DOCUMENTO_TIPOS } from "@/lib/types";

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const formaPagamentoEnum = z.enum([
  "pix",
  "transferencia",
  "boleto",
  "cartao_credito",
  "debito_automatico",
]);

const linhasDoRateio = z.array(
  z.object({
    regional_id: z.string().uuid("Selecione a regional."),
    percentual: z
      .number({ invalid_type_error: "Informe o percentual." })
      .min(0.01, "Percentual mínimo 0,01.")
      .max(100, "Percentual máximo 100."),
  }),
);

const REGIONAL_REPETIDA = { message: "Cada regional só pode aparecer uma vez.", path: ["_dup"] };
const SOMA_ERRADA = { message: "A soma dos percentuais deve ser 100,00.", path: ["_sum"] };
const somaCem = (a: Array<{ percentual: number }>) => Math.abs(a.reduce((s, r) => s + r.percentual, 0) - 100) < 0.01;
const semRepetir = (a: Array<{ regional_id: string }>) => new Set(a.map((r) => r.regional_id)).size === a.length;

/**
 * O rateio da conta avulsa. Vazio só com `sem_rateio`, nas notas de sócio
 * (decisão 231): a regional é TD. O banco recusa o vazio em qualquer outro
 * subtipo.
 */
const rateioDaAvulsa = linhasDoRateio
  .refine((a) => a.length === 0 || somaCem(a), SOMA_ERRADA)
  .refine(semRepetir, REGIONAL_REPETIDA);

function aplicarRefinementRateio(
  d: { rateio: unknown[]; sem_rateio: boolean; regional?: string | null },
  ctx: z.RefinementCtx,
) {
  // Decisão 285: com a regional escolhida ("td" ou uma), o servidor monta o
  // rateio; só o "manter" (rateio de antes da regra) vem com as linhas.
  if (d.regional && d.regional !== "manter") return;
  if (d.rateio.length === 0 && !d.sem_rateio) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Adicione pelo menos uma regional.",
      path: ["rateio"],
    });
  }
}

/**
 * Decisão 285: a regional do lançamento avulso — uma regional (id), "td"
 * (Todas, pelo rateio da tabela da empresa) ou "manter" (o rateio livre de
 * antes desta regra, na edição). Nula = o formulário antigo, com `rateio`.
 */
const regionalDoAvulso = z
  .union([z.literal("td"), z.literal("manter"), z.string().uuid("Selecione a regional.")])
  .nullable()
  .default(null);

const numeroOuNulo = z.number().positive().nullable().default(null);
const dataOuNula = z.string().regex(dateRegex, "Data em YYYY-MM-DD.").nullable().default(null);

/**
 * Decisão 285: um documento do lançamento avulso, como o formulário o tem.
 * O já gravado vem com `id`; o novo, com o caminho no bucket. Na NF, os
 * quatro dados e a parte desta conta (nula = a nota inteira).
 */
const anexoDoAvulso = z.object({
  id: z.string().uuid().nullable().default(null),
  path: z.string().min(1),
  nome: z.string().min(1),
  tamanho: z.number().int().positive(),
  mimetype: z.string().min(1),
  documento_tipo: z.enum(DOCUMENTO_TIPOS).nullable().default(null),
  documento_numero: z.string().trim().max(60).nullable().default(null),
  nf_data_emissao: dataOuNula,
  nf_valor: numeroOuNulo,
  nf_tomador_estabelecimento_id: z.string().uuid().nullable().default(null),
  nf_valor_na_conta: numeroOuNulo,
});

/** Decisão 285: as retenções na fonte decididas no lançamento (como na PP).
 *  Nulo = não mexe nas que existem. */
const retencoesDoAvulso = z
  .array(
    z.object({
      // Decisão 286: NAO_DESTRINCHADO é o ajuste sem NF (com motivo).
      imposto: z.enum(["ISS", "PIS", "COFINS", "CSLL", "IRRF", "NAO_DESTRINCHADO"]),
      motivo: z.string().trim().max(500).nullable().optional(),
      aliquota: z.number().positive().lt(100),
    }),
  )
  .nullable()
  .default(null);

export const rateioSchema = linhasDoRateio
  .min(1, "Adicione pelo menos uma regional.")
  .refine(somaCem, SOMA_ERRADA)
  .refine(semRepetir, REGIONAL_REPETIDA);

/**
 * Refinement compartilhado: cartão de crédito exige cartao_credito_id e
 * data_prevista_pagamento futura; outras formas exigem a
 * data_prevista_pagamento (revisão da 082, 26/10/2026) e proíbem
 * cartao_credito_id. No cartão a data pode vir vazia: o gatilho
 * `avulsa_entra_na_fatura` a preenche com o vencimento da fatura (093).
 * Extraído como função para reusar em criar e editar sem duplicar o body.
 */
function aplicarRefinementFormaPagamento<
  T extends {
    forma_pagamento:
      | "pix"
      | "transferencia"
      | "boleto"
      | "cartao_credito"
      | "debito_automatico";
    cartao_credito_id: string | null;
    data_prevista_pagamento: string | null;
  },
>(data: T, ctx: z.RefinementCtx) {
  if (data.forma_pagamento === "cartao_credito") {
    if (!data.cartao_credito_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Selecione o cartão de crédito.",
        path: ["cartao_credito_id"],
      });
    }
    if (data.data_prevista_pagamento) {
      const hoje = new Date().toISOString().slice(0, 10);
      if (data.data_prevista_pagamento < hoje) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Cartão exige data de pagamento futura (data da fatura).",
          path: ["data_prevista_pagamento"],
        });
      }
    }
  } else {
    // Sem data, o título não tem dia: ia para o fim da lista e caía em
    // "hoje" na Conciliação › Títulos (revisão da 195, 26/10/2026).
    if (!data.data_prevista_pagamento) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Informe a data prevista de pagamento.",
        path: ["data_prevista_pagamento"],
      });
    }
    if (data.cartao_credito_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Cartão só pode ser informado quando a forma é cartão de crédito.",
        path: ["cartao_credito_id"],
      });
    }
  }
}

export const criarContaAvulsaSchema = z
  .object({
    empresa_id: z.string().uuid("Selecione a empresa."),
    descricao: z.string().trim().min(3, "Descrição muito curta.").max(500),
    valor: z
      .string()
      .refine(
        (v) => !Number.isNaN(Number(v)) && Number(v) > 0,
        "Valor deve ser positivo.",
      ),
    natureza: z.enum(["entrada", "saida"]),
    data_prevista_pagamento: z
      .string()
      .regex(dateRegex, "Data em YYYY-MM-DD.")
      .nullable()
      .or(z.literal("").transform(() => null)),
    // O dia em que a compra aconteceu — é ele que escolhe a fatura do
    // cartão. Vazio = hoje (29/08/2026).
    data_compra: z
      .string()
      .regex(dateRegex, "Data em YYYY-MM-DD.")
      .nullable()
      .or(z.literal("").transform(() => null))
      .default(null),
    // Em quantas vezes a compra foi feita no cartão. 1 = à vista. O valor
    // informado é sempre o TOTAL da compra; o banco divide (29/08/2026).
    parcelas: z.coerce
      .number()
      .int()
      .min(1, "Mínimo 1 parcela.")
      .max(36, "No máximo 36 parcelas.")
      .default(1),
    // A compra que este lançamento estorna. Aponta para a COMPRA, nunca
    // para a parcela: uma compra em 3x estornada por inteiro é UM estorno
    // do valor cheio, com as parcelas já pagas seguindo pagas.
    estorno_de_avulsa_id: z
      .string()
      .uuid()
      .nullable()
      .or(z.literal("").transform(() => null))
      .default(null),
    // Fornecedor = destinatário do pagamento; Cliente = rastreabilidade de
    // custo (a qual cliente esse gasto pertence). Podem coexistir.
    // Job não existe aqui desde 15/09/2026 (decisão 069): tudo do job entra
    // pela planilha dele, e a avulsa é despesa sem job, com rateio.
    fornecedor_id: z
      .string()
      .uuid()
      .nullable()
      .or(z.literal("").transform(() => null)),
    cliente_id: z
      .string()
      .uuid()
      .nullable()
      .or(z.literal("").transform(() => null)),
    plano_conta_tipo_id: z.string().uuid("Selecione o tipo."),
    plano_conta_subtipo_id: z.string().uuid("Selecione o subtipo."),
    forma_pagamento: formaPagamentoEnum,
    cartao_credito_id: z
      .string()
      .uuid()
      .nullable()
      .or(z.literal("").transform(() => null)),
    // Que documento é cada arquivo (28/08/2026) e, desde a decisão 285, os
    // dados da NF. O par tipo/número anda junto: número sem tipo não
    // identifica nada.
    anexos: z.array(anexoDoAvulso).default([]),
    rateio: rateioDaAvulsa.default([]),
    sem_rateio: z.boolean().default(false),
    regional: regionalDoAvulso,
    retencoes: retencoesDoAvulso,
  })
  .superRefine(aplicarRefinementFormaPagamento)
  .superRefine(aplicarRefinementRateio);

/**
 * Editar não aceita empresa_id (imutável). Desde a decisão 285 (23/11/2026)
 * o editar é o mesmo formulário da criação e leva os documentos junto
 * (`anexos` nulo = não mexe neles).
 *
 * Usa `z.object(baseShape).superRefine(...)` em vez de `criarContaAvulsaSchema
 * .innerType().omit()` porque `.innerType()` não existe em `ZodEffects` — o
 * `.superRefine` já envolve o objeto base num `ZodEffects`.
 */
const baseFields = {
  empresa_id: z.string().uuid("Selecione a empresa."),
  descricao: z.string().trim().min(3, "Descrição muito curta.").max(500),
  valor: z
    .string()
    .refine(
      (v) => !Number.isNaN(Number(v)) && Number(v) > 0,
      "Valor deve ser positivo.",
    ),
  natureza: z.enum(["entrada", "saida"]),
  data_prevista_pagamento: z
    .string()
    .regex(dateRegex, "Data em YYYY-MM-DD.")
    .nullable()
    .or(z.literal("").transform(() => null)),
  fornecedor_id: z
    .string()
    .uuid()
    .nullable()
    .or(z.literal("").transform(() => null)),
  cliente_id: z
    .string()
    .uuid()
    .nullable()
    .or(z.literal("").transform(() => null)),
  plano_conta_tipo_id: z.string().uuid("Selecione o tipo."),
  plano_conta_subtipo_id: z.string().uuid("Selecione o subtipo."),
  forma_pagamento: formaPagamentoEnum,
  cartao_credito_id: z
    .string()
    .uuid()
    .nullable()
    .or(z.literal("").transform(() => null)),
  rateio: rateioDaAvulsa.default([]),
  sem_rateio: z.boolean().default(false),
  // Decisão 285: a regional, os documentos (nulo = não mexe) e as retenções.
  regional: regionalDoAvulso,
  anexos: z.array(anexoDoAvulso).nullable().default(null),
  retencoes: retencoesDoAvulso,
} as const;

export const editarContaAvulsaSchema = z
  .object(baseFields)
  .superRefine(aplicarRefinementFormaPagamento)
  .superRefine(aplicarRefinementRateio);

export type RateioLinhaInput = z.infer<typeof rateioSchema>[number];
export type CriarContaAvulsaInput = z.infer<typeof criarContaAvulsaSchema>;
export type EditarContaAvulsaInput = z.infer<typeof editarContaAvulsaSchema>;

export const baixaAvulsaSchema = z.object({
  conta_avulsa_id: z.string().uuid(),
  pago_em: z.string().regex(dateRegex, "Data em YYYY-MM-DD."),
  conta_bancaria_id: z.string().uuid("Selecione a conta bancária."),
});

export const estornoAvulsaSchema = z.object({
  conta_avulsa_id: z.string().uuid(),
  motivo: z
    .string()
    .trim()
    .min(10, "Motivo precisa ter pelo menos 10 caracteres.")
    .max(500, "Motivo passa de 500 caracteres."),
});

/** Estendido com parar_recorrencia — usado quando o usuário quer estornar e
 *  também pausar o template recorrente que gerou esta conta. */
export const estornoAvulsaComRecorrenciaSchema = estornoAvulsaSchema.extend({
  parar_recorrencia: z.boolean().optional(),
});
