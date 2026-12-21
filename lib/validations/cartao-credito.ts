import { z } from "zod";

const bandeiraEnum = z.enum([
  "visa",
  "master",
  "elo",
  "amex",
  "hipercard",
  "outra",
]);

export const criarCartaoSchema = z.object({
  nome: z
    .string()
    .trim()
    .min(2, "Nome muito curto.")
    .max(80, "Nome muito longo."),
  banco: z.string().trim().min(2, "Informe o banco.").max(80),
  bandeira: bandeiraEnum,
  ultimos_4_digitos: z
    .string()
    .regex(/^\d{4}$/, "Digite exatamente 4 números."),
  // Os finais que este cartão substituiu (decisão 334). Opcional: sem o campo,
  // a edição não mexe no que está gravado.
  finais_anteriores: z
    .array(z.string().regex(/^\d{4}$/, "Cada final tem 4 números."))
    .max(20, "São finais demais para um cartão.")
    .transform((v) => [...new Set(v)])
    .optional(),
  dono: z.string().trim().min(2, "Informe o dono do cartão.").max(80),
  // Informativo, não restritivo (28/08/2026). As contas bancárias da
  // California pagam despesa de mais de uma empresa, e o cartão segue a
  // mesma lógica — a empresa de cada despesa vem do ITEM, não do cartão.
  //
  // Obrigatória desde 21/12/2026: as policies da tabela só aceitam o cartão
  // de uma empresa a que a pessoa tem acesso, e o cartão sem empresa era
  // recusado pelo banco com um erro de RLS, mesmo para o administrador.
  empresa_id: z
    .string({ required_error: "Escolha a empresa do cartão.", invalid_type_error: "Escolha a empresa do cartão." })
    .uuid("Escolha a empresa do cartão."),
  dia_vencimento_fatura: z
    .number({ invalid_type_error: "Informe o dia do vencimento." })
    .int("Deve ser um número inteiro.")
    .min(1, "Dia entre 1 e 31.")
    .max(31, "Dia entre 1 e 31."),
  // FECHAMENTO decide em qual fatura a compra cai; VENCIMENTO decide
  // quando ela é paga. Obrigatório desde 28/08/2026: sem ele a conta usa
  // o vencimento como fronteira e joga compra para a fatura errada em
  // todo cartão que fecha e vence em dias distantes (28/08/2026).
  dia_fechamento_fatura: z
    .number({ invalid_type_error: "Informe o dia do fechamento." })
    .int("Deve ser um número inteiro.")
    .min(1, "Dia entre 1 e 31.")
    .max(31, "Dia entre 1 e 31."),
});

export const atualizarCartaoSchema = criarCartaoSchema.extend({
  id: z.string().uuid(),
});

export type CriarCartaoInput = z.infer<typeof criarCartaoSchema>;
export type AtualizarCartaoInput = z.infer<typeof atualizarCartaoSchema>;
