import { z } from "zod";
import { problemaDaChavePix } from "@/lib/pix";
import { getBancoByCodigo } from "@/lib/dados/bancos-febraban";

/**
 * Schemas do módulo RH — colaborador, alocação, salário.
 *
 * Ver docs/modulos/rh/03-modelo-de-dados.md.
 */

export const TIPOS_CONTRATACAO_PJ = ["pj", "mei", "clt_recibo"] as const;
export const TIPOS_CONTRATACAO_PF = ["clt", "estagio"] as const;

const tipoContratacaoEnum = z.enum([
  ...TIPOS_CONTRATACAO_PJ,
  ...TIPOS_CONTRATACAO_PF,
]);

/**
 * Schema base do colaborador — dados fixos que não mudam com alocação
 * nem com folha. Decisão 2026-09-25:
 *   - CPF sempre obrigatório no cadastro novo (mesmo pra PJ; é do sócio).
 *   - CNPJ obrigatório quando o tipo é PJ (pj ou clt_recibo).
 *   - Telefone opcional. Formato BR: 10 dígitos (fixo) ou 11 (celular).
 */
export const colaboradorSchema = z
  .object({
    nome: z
      .string()
      .trim()
      .min(2, "Nome precisa ter ao menos 2 caracteres.")
      .max(200, "Máximo 200 caracteres."),
    email: z
      .string()
      .trim()
      .max(200, "Máximo 200 caracteres.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null))
      .refine(
        (v) => v === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
        "E-mail inválido.",
      ),
    telefone: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ?? "").replace(/\D/g, ""))
      .transform((v) => (v.length > 0 ? v : null))
      .refine(
        (v) => v === null || v.length === 10 || v.length === 11,
        "Telefone precisa ter 10 dígitos (fixo) ou 11 (celular).",
      ),
    tipo_contratacao: tipoContratacaoEnum,
    cpf: z
      .string()
      .trim()
      .transform((v) => (v ?? "").replace(/\D/g, "")),
    cnpj: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ?? "").replace(/\D/g, ""))
      .transform((v) => (v.length > 0 ? v : null)),
    funcao: z
      .string()
      .trim()
      .min(1, "Informe a função.")
      .max(200, "Máximo 200 caracteres."),
    nivel_id: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    // A lista fixa (decisão 330) é conferida nas actions: na edição, a grafia
    // antiga já gravada ainda passa.
    area: z
      .string()
      .trim()
      .max(80, "Máximo 80 caracteres.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    lider_id: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    // Lista N:N (Passo 1 da entrega de 21/11). `lider_id` acima fica como
    // legado — se vier só `lider_id`, as actions convertem pra array.
    lider_ids: z.array(z.string().uuid()).default([]),
    data_admissao: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
    // Campos vindos da planilha "NOVAS INFORMAÇÕES" do RH (25/11/2026).
    // Todos opcionais — o RH preenche no cadastro ou depois na edição.
    email_pessoal: z
      .string()
      .trim()
      .max(200, "Máximo 200 caracteres.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null))
      .refine(
        (v) => v === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
        "E-mail pessoal inválido.",
      ),
    localizacao: z
      .enum(["SP", "NE", "NO", "RJ", "SC", "BH", "SSB"])
      .nullable()
      .optional()
      .transform((v) => v ?? null),
    possui_filhos: z
      .enum(["sim", "nao", ""])
      .optional()
      .transform((v) =>
        v === "sim" ? true : v === "nao" ? false : null,
      ),
    quantidade_filhos: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v && v.length > 0 ? Number(v) : null))
      .refine(
        (v) => v === null || (Number.isInteger(v) && v >= 1 && v <= 20),
        "Quantidade de filhos precisa ser entre 1 e 20.",
      ),
  })
  .superRefine((val, ctx) => {
    // CPF sempre obrigatório, 11 dígitos
    if (val.cpf.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["cpf"],
        message: "Informe o CPF.",
      });
    } else if (val.cpf.length !== 11) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["cpf"],
        message: "CPF precisa ter 11 dígitos.",
      });
    }
    // CNPJ obrigatório se PJ (pj ou clt_recibo)
    const isPJ = (TIPOS_CONTRATACAO_PJ as readonly string[]).includes(
      val.tipo_contratacao,
    );
    if (isPJ) {
      if (val.cnpj === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["cnpj"],
          message: "Informe o CNPJ.",
        });
      } else if (val.cnpj.length !== 14) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["cnpj"],
          message: "CNPJ precisa ter 14 dígitos.",
        });
      }
    } else if (val.cnpj !== null && val.cnpj.length !== 14) {
      // Se não é PJ mas colocaram CNPJ, ainda validamos formato
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["cnpj"],
        message: "CNPJ precisa ter 14 dígitos.",
      });
    }
  });

export type ColaboradorInput = z.infer<typeof colaboradorSchema>;

/**
 * Schema da alocação inicial no cadastro do colaborador. Uma única
 * alocação de 100% em uma empresa. Duas formas:
 *   - Regional específica: `usa_rateio_empresa=false` + `regional_id` obrigatório.
 *   - Hub (rateio da empresa): `usa_rateio_empresa=true` + `regional_id` vazio.
 * Rateio entre múltiplas empresas é feito na página de detalhe.
 */
export const alocacaoInicialSchema = z
  .object({
    empresa_id: z
      .string()
      .trim()
      .min(1, "Selecione uma empresa."),
    regional_id: z.string().trim().optional().default(""),
    usa_rateio_empresa: z.boolean().default(false),
    data_inicio: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
  })
  .superRefine((data, ctx) => {
    if (!data.usa_rateio_empresa && data.regional_id.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["regional_id"],
        message: "Selecione uma regional.",
      });
    }
  });

/**
 * Schema da alocação vigente do colaborador (Camada 1). Novo modelo
 * (2026-09-23): 1 vigente por vez, com toggle "todas as regionais".
 *
 * Regras:
 *   - Se `usa_rateio_empresa = true` → `regional_id` deve ser null (o
 *     custo é expandido pelo rateio da empresa no snapshot da folha).
 *   - Se `usa_rateio_empresa = false` → `regional_id` obrigatório
 *     (100% do custo naquela regional).
 *
 * O toggle só é oferecido na UI quando a empresa tem rateio configurado
 * pra o ano corrente (empresas_rateios_regionais).
 */
export const alocacaoSchema = z
  .object({
    empresa_id: z.string().trim().min(1, "Selecione uma empresa."),
    usa_rateio_empresa: z.boolean().default(false),
    regional_id: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    data_inicio: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
    motivo: z
      .string()
      .trim()
      .max(500, "Máximo 500 caracteres.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
  })
  .superRefine((v, ctx) => {
    if (v.usa_rateio_empresa && v.regional_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["regional_id"],
        message:
          'Não escolha regional quando "Todas as regionais" está ligado.',
      });
    }
    if (!v.usa_rateio_empresa && !v.regional_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["regional_id"],
        message: "Selecione uma regional.",
      });
    }
  });

export type AlocacaoInput = z.infer<typeof alocacaoSchema>;

/**
 * Schema do salário inicial no cadastro (ou registrado como mudança
 * depois). Valor > 0.
 */
export const salarioSchema = z.object({
  valor: z
    .string()
    .trim()
    .min(1, "Informe o valor do salário.")
    .transform((v, ctx) => {
      // Aceita "3000", "3000,00", "3000.00", "3.000,00"
      const norm = v.replace(/\./g, "").replace(",", ".");
      const n = Number(norm);
      if (!Number.isFinite(n) || n <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Valor precisa ser maior que zero.",
        });
        return z.NEVER;
      }
      return (Math.round(n * 100) / 100).toFixed(2);
    }),
  /** Parcela RPA do híbrido (clt_recibo). NULL/omitido para outros tipos.
   *  Validado contra o total pelo trigger do banco. */
  valor_recibo: z
    .string()
    .trim()
    .optional()
    .transform((v, ctx) => {
      if (!v || v.length === 0) return null;
      const norm = v.replace(/\./g, "").replace(",", ".");
      const n = Number(norm);
      if (!Number.isFinite(n) || n < 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Parte Recibo precisa ser maior ou igual a zero.",
        });
        return z.NEVER;
      }
      return (Math.round(n * 100) / 100).toFixed(2);
    }),
  data_inicio: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
  motivo: z
    .string()
    .trim()
    .max(500, "Máximo 500 caracteres.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export type SalarioInput = z.infer<typeof salarioSchema>;

/**
 * Dados bancários do colaborador para pagamento por remessa CNAB.
 * Conta e PIX são opcionais, cada um; mas o que for preenchido tem de
 * estar completo e no formato do arquivo de remessa (23/09/2026 — ver o
 * superRefine). Módulo pgto-remessa.
 */
export const TIPOS_CONTA_BANCARIA = ["corrente", "poupanca", "pagamento"] as const;
export const TIPOS_CHAVE_PIX = [
  "cpf",
  "cnpj",
  "email",
  "telefone",
  "aleatoria",
] as const;

const somenteDigitos = (v: string | undefined) =>
  (v ?? "").replace(/\D/g, "");

export const dadosBancariosColaboradorSchema = z
  .object({
    banco_codigo: z
      .string()
      .trim()
      .optional()
      .transform((v) => somenteDigitos(v))
      .transform((v) => (v.length > 0 ? v : null))
      .refine(
        (v) => v === null || v.length === 3,
        "Código do banco precisa ter 3 dígitos.",
      ),
    banco_nome: z
      .string()
      .trim()
      .max(200, "Máximo 200 caracteres.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    agencia: z
      .string()
      .trim()
      .optional()
      .transform((v) => somenteDigitos(v))
      .transform((v) => (v.length > 0 ? v : null))
      .refine(
        (v) => v === null || (v.length >= 1 && v.length <= 5),
        "Agência precisa ter até 5 dígitos.",
      ),
    agencia_dv: z
      .string()
      .trim()
      .max(1, "Máximo 1 caractere.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v.toUpperCase() : null)),
    conta: z
      .string()
      .trim()
      .optional()
      .transform((v) => somenteDigitos(v))
      .transform((v) => (v.length > 0 ? v : null))
      .refine(
        (v) => v === null || (v.length >= 1 && v.length <= 12),
        "Conta precisa ter até 12 dígitos.",
      ),
    conta_dv: z
      .string()
      .trim()
      .max(1, "Máximo 1 caractere.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v.toUpperCase() : null)),
    tipo_conta: z
      .enum(TIPOS_CONTA_BANCARIA)
      .optional()
      .transform((v) => v ?? null),
    pix_tipo: z
      .enum(TIPOS_CHAVE_PIX)
      .optional()
      .transform((v) => v ?? null),
    pix_chave: z
      .string()
      .trim()
      .max(200, "Máximo 200 caracteres.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
  })
  .superRefine((val, ctx) => {
    // Os dados daqui saem no arquivo de remessa CNAB. Desde 23/09/2026 a
    // régua é a mesma do cadastro de fornecedor: bloco bancário começado
    // tem de estar completo, e a chave PIX tem de estar no formato que o
    // Santander aceita — o que não sair certo no arquivo não se grava.
    const bancoParcial =
      val.banco_codigo || val.agencia || val.agencia_dv || val.conta || val.conta_dv || val.tipo_conta;
    const bancoCompleto =
      val.banco_codigo && val.agencia && val.conta && val.conta_dv && val.tipo_conta;
    if (bancoParcial && !bancoCompleto) {
      const faltam: Array<[keyof typeof val, string]> = [
        ["banco_codigo", "Informe o banco."],
        ["agencia", "Agência obrigatória."],
        ["conta", "Conta obrigatória."],
        ["conta_dv", "Dígito da conta obrigatório."],
        ["tipo_conta", "Tipo de conta obrigatório."],
      ];
      for (const [campo, message] of faltam) {
        if (!val[campo])
          ctx.addIssue({ code: z.ZodIssueCode.custom, message, path: [campo] });
      }
    }
    if (val.banco_codigo && !getBancoByCodigo(val.banco_codigo)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Banco inválido.",
        path: ["banco_codigo"],
      });
    }
    if (val.agencia_dv && !/^[0-9X]$/.test(val.agencia_dv)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Dígito da agência inválido.",
        path: ["agencia_dv"],
      });
    }
    if (val.conta_dv && !/^[0-9X]$/.test(val.conta_dv)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Dígito da conta inválido.",
        path: ["conta_dv"],
      });
    }

    const problemaPix = problemaDaChavePix(val.pix_tipo, val.pix_chave);
    if (problemaPix) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: problemaPix,
        path: [val.pix_tipo ? "pix_chave" : "pix_tipo"],
      });
    }
  });

export type DadosBancariosColaboradorInput = z.infer<
  typeof dadosBancariosColaboradorSchema
>;

/**
 * Schema das "informações pessoais" do colaborador — tudo que o wizard de
 * boas-vindas coleta nos passos 1, 2, 3 (identificação+endereço), 6 e 7,
 * para o RH poder editar pelo detalhe do colaborador em vez de depender
 * do próprio colaborador abrir o modal.
 *
 * Todos os campos são opcionais individualmente: o RH pode preencher o
 * que tem em mãos e deixar o resto em branco. Validações presentes aqui
 * batem com as do wizard (perfilRascunhoSchema) para manter consistência.
 */
export const informacoesPessoaisColaboradorSchema = z
  .object({
    // --- Passo 1 + 2 (apresentação + pessoais) -----------------------
    nome_preferido: z
      .string()
      .trim()
      .max(120, "Máximo 120 caracteres.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    data_nascimento: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null))
      .refine(
        (v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v),
        "Data inválida.",
      ),
    cidade_origem: z
      .string()
      .trim()
      .max(120, "Máximo 120 caracteres.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    estado_civil: z
      .enum([
        "solteiro",
        "casado",
        "uniao_estavel",
        "divorciado",
        "viuvo",
        "separado",
      ])
      .optional()
      .nullable()
      .transform((v) => v ?? null),
    tamanho_camiseta: z
      .enum(["pp", "p", "m", "g", "gg", "xg", "xxg"])
      .optional()
      .nullable()
      .transform((v) => v ?? null),
    // --- Passo 3 (documentos + contato + endereço) --------------------
    rg: z
      .string()
      .trim()
      .max(30, "Máximo 30 caracteres.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    cep: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ?? "").replace(/\D/g, ""))
      .transform((v) => (v.length > 0 ? v : null))
      .refine(
        (v) => v === null || v.length === 8,
        "CEP precisa ter 8 dígitos.",
      ),
    logradouro: z
      .string()
      .trim()
      .max(200, "Máximo 200 caracteres.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    numero: z
      .string()
      .trim()
      .max(20, "Máximo 20 caracteres.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    complemento: z
      .string()
      .trim()
      .max(100, "Máximo 100 caracteres.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    bairro: z
      .string()
      .trim()
      .max(100, "Máximo 100 caracteres.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    cidade: z
      .string()
      .trim()
      .max(120, "Máximo 120 caracteres.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    uf: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ? v.toUpperCase() : ""))
      .transform((v) => (v.length > 0 ? v : null))
      .refine(
        (v) => v === null || /^[A-Z]{2}$/.test(v),
        "UF precisa ter 2 letras.",
      ),
    // --- Passo 6 (diversidade + saúde) --------------------------------
    etnia: z
      .enum([
        "branca",
        "preta",
        "parda",
        "amarela",
        "indigena",
        "prefiro_nao_informar",
      ])
      .optional()
      .nullable()
      .transform((v) => v ?? null),
    genero_identidade: z
      .enum([
        "mulher_cis",
        "mulher_trans",
        "homem_cis",
        "homem_trans",
        "nao_binario",
        "outro",
        "prefiro_nao_informar",
      ])
      .optional()
      .nullable()
      .transform((v) => v ?? null),
    orientacao_sexual: z
      .enum([
        "heterossexual",
        "homossexual",
        "bissexual",
        "assexual",
        "pansexual",
        "outro",
        "prefiro_nao_informar",
      ])
      .optional()
      .nullable()
      .transform((v) => v ?? null),
    pcd: z
      .enum(["nao", "sim", "prefiro_nao_informar"])
      .optional()
      .nullable()
      .transform((v) => v ?? null),
    pcd_descricao: z
      .string()
      .trim()
      .max(500, "Máximo 500 caracteres.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    vegetariano: z
      .enum(["sim", "nao", ""])
      .optional()
      .transform((v) =>
        v === "sim" ? true : v === "nao" ? false : null,
      ),
    restricao_alimentar: z
      .string()
      .trim()
      .max(200, "Máximo 200 caracteres.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    observacao_saude: z
      .string()
      .trim()
      .max(1000, "Máximo 1000 caracteres.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    // --- Passo 7 (emergência + sobre) ---------------------------------
    emergencia_nome: z
      .string()
      .trim()
      .max(120, "Máximo 120 caracteres.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    emergencia_parentesco: z
      .string()
      .trim()
      .max(60, "Máximo 60 caracteres.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    emergencia_telefone: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ?? "").replace(/\D/g, ""))
      .transform((v) => (v.length > 0 ? v : null))
      .refine(
        (v) => v === null || v.length === 10 || v.length === 11,
        "Telefone precisa ter 10 (fixo) ou 11 (celular).",
      ),
    hobbies: z
      .string()
      .trim()
      .max(500, "Máximo 500 caracteres.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    curiosidade: z
      .string()
      .trim()
      .max(500, "Máximo 500 caracteres.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
  })
  .superRefine((val, ctx) => {
    // PCD='sim' sem descrição: aceita, mas sinaliza como opcional. O
    // CHECK no banco não exige descrição — mantém coerência com o wizard.
    if (val.pcd !== "sim" && val.pcd_descricao !== null) {
      // Se PCD não é "sim", a descrição não faz sentido — limpa pra
      // não ficar lixo salvo. Isto não é erro de validação, mas o
      // tratamento é feito no caller antes do UPDATE.
    }
  });

export type InformacoesPessoaisColaboradorInput = z.infer<
  typeof informacoesPessoaisColaboradorSchema
>;
