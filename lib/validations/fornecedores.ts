import { z } from "zod";
import { isValidCnpj, isValidCpf, onlyDigits } from "@/lib/utils";
import { problemaDaChavePix } from "@/lib/pix";
import { getBancoByCodigo } from "@/lib/dados/bancos-febraban";
import { cnaeExiste } from "@/lib/fiscal/cnaes";

/**
 * Schema de fornecedor (PF ou PJ).
 *
 * O que o cadastro EXIGE (decisões do Tiago em 09/09/2026, junto do
 * desenho novo do formulário — "Fornecedores - Novo Cadastro"):
 *
 *   1. **nome**, **documento** (CPF ou CNPJ), **e-mail** e **telefone**.
 *      Os três últimos eram exigidos só no cadastro rápido de dentro da
 *      PP (decisão 048) e agora valem para os dois caminhos: o documento
 *      é a chave que impede cadastro repetido, e e-mail e telefone são o
 *      que o financeiro usa para cobrar a nota.
 *   2. **Um bloco de pagamento completo**, banco OU PIX. Bloco começado e
 *      não terminado continua inválido, nos dois casos. Desde a decisão
 *      161 (09/10/2026), a marcação **"Sem conta nem PIX"** dispensa os
 *      dois: o fornecedor manda boleto ou chave aleatória a cada PP, e o
 *      cadastro grava conta e PIX vazios.
 *
 * O que ficou OPCIONAL: o **endereço** inteiro. Ele era obrigatório e
 * travava o cadastro de quem só tinha os dados de pagamento à mão; segue
 * validado quando preenchido (CEP com 8 dígitos, UF da lista), e o
 * formulário o mantém recolhido até alguém pedir.
 *
 * Módulo fiscal (02/10/2026): o **regime tributário** da pessoa jurídica
 * (normal, Simples ou MEI), opcional, com a data da consulta do CNPJ que o
 * deu e, no Simples, a declaração de optante (IN SRF 459). Pessoa física
 * não tem regime; a declaração só vale no Simples; a data da consulta só
 * acompanha um regime — o `transform` do fim acerta isso no servidor,
 * venha o que vier da tela.
 *
 * Decisão 142 (02/10/2026): a consulta do CNPJ vai inteira — o regime que
 * ela indicou, desde quando (Simples e MEI) e o dia —, valha ou não o
 * regime escolhido. E o arquivo da declaração: o caminho no bucket
 * `fornecedores`, que a action confere ser da pasta do tenant. Trocar o
 * regime não tira o arquivo do cadastro; só o ✕ do formulário tira.
 *
 * Decisão 166 (09/10/2026): na pessoa jurídica, o **regime** e o **CNAE**
 * passam a ser obrigatórios. O CNAE é uma subclasse do CNAE 2.3
 * (`lib/fiscal/cnaes.ts`), em 7 dígitos.
 *
 * Decisão 179 (15/10/2026): Lucro Real e Lucro Presumido voltam a ser uma
 * opção só, "Lucro Presumido ou Real" (`normal`) — a Receita não diz qual
 * dos dois, e a consulta do CNPJ passa a preencher o regime nos três casos.
 */

const UFS_BRASIL = [
  "AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG",
  "PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO",
] as const;

const nullIfEmpty = (v: unknown) =>
  typeof v === "string" && v.trim().length === 0 ? null : v;

/**
 * O schema do cadastro. `exigirPagamento` é a única diferença entre o
 * fornecedor de sempre e o veículo de mídia (decisão 147): o veículo nasce
 * sem conta, que só vai ser exigida para gerar a PP do repasse. Os dois
 * schemas exportados estão no fim do arquivo.
 *
 * `exigirContato` (decisão 312): o cadastro só pelo CNPJ, da recorrência,
 * deixa e-mail e telefone opcionais — vêm da Receita quando ela tem. O
 * formato continua valendo para o que vier preenchido.
 */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const emailObrigatorio = z
  .string({ required_error: "E-mail obrigatório." })
  .trim()
  .min(1, "E-mail obrigatório.")
  .max(200)
  .refine((v) => EMAIL_RE.test(v), "E-mail inválido.");

const emailOpcional = z.preprocess(
  nullIfEmpty,
  z.string().trim().max(200).refine((v) => EMAIL_RE.test(v), "E-mail inválido.").nullable().optional(),
);

const telefoneObrigatorio = z.preprocess(
  (v) => (typeof v === "string" ? onlyDigits(v) : v),
  z.string().min(1, "Telefone obrigatório."),
).refine(
  (v) => v.length === 10 || v.length === 11,
  "Telefone deve ter 10 ou 11 dígitos.",
);

const telefoneOpcional = z.preprocess(
  (v) => (typeof v === "string" ? nullIfEmpty(onlyDigits(v)) : v),
  z
    .string()
    .refine((v) => v.length === 10 || v.length === 11, "Telefone deve ter 10 ou 11 dígitos.")
    .nullable()
    .optional(),
);

function montarFornecedorSchema(exigirPagamento: boolean, exigirContato = true) {
  return z
  .object({
    // === campos existentes ===
    tipo_pessoa: z.enum(["fisica", "juridica", "estrangeira"]),
    nome: z.string().trim().min(2, "Informe o nome (mín. 2 caracteres).").max(200),
    razao_social: z.preprocess(nullIfEmpty, z.string().trim().max(200).nullable().optional()),
    // Documento: obrigatório para fisica/juridica, opcional para estrangeira
    // (Tax ID / VAT / EIN etc. em formato livre). O preprocess só trima — a
    // normalização para onlyDigits (PF/PJ) acontece no transform do fim para
    // não zerar documentos estrangeiros com letras.
    cpf_cnpj: z.preprocess(
      (v) => {
        if (typeof v !== "string") return v;
        const trimmed = v.trim();
        return trimmed.length === 0 ? null : trimmed;
      },
      z.string().max(50).nullable().optional(),
    ),
    email: exigirContato ? emailObrigatorio : emailOpcional,
    telefone: exigirContato ? telefoneObrigatorio : telefoneOpcional,
    observacoes: z.preprocess(nullIfEmpty, z.string().trim().max(2000).nullable().optional()),

    // === endereço (opcional desde 09/09/2026; formato ainda vale) ===
    // As seis colunas já eram `null`-áveis no banco: o que travava o
    // cadastro era só esta validação.
    cep: z.preprocess(
      (v) => (typeof v === "string" ? onlyDigits(v) : v),
      z.string().nullable().optional().transform((v) => (v ? v : null)),
    ).refine((v) => v == null || /^[0-9]{8}$/.test(v), "CEP deve ter 8 dígitos."),
    logradouro: z.preprocess(nullIfEmpty, z.string().trim().max(200).nullable().optional()),
    numero: z.preprocess(nullIfEmpty, z.string().trim().max(20).nullable().optional()),
    complemento: z.preprocess(nullIfEmpty, z.string().trim().max(100).nullable().optional()),
    bairro: z.preprocess(nullIfEmpty, z.string().trim().max(100).nullable().optional()),
    cidade: z.preprocess(nullIfEmpty, z.string().trim().max(100).nullable().optional()),
    uf: z.preprocess(
      nullIfEmpty,
      z.enum(UFS_BRASIL, { errorMap: () => ({ message: "UF inválida." }) })
        .nullable()
        .optional(),
    ),

    // === banco (todos opcionais individualmente; coerência no superRefine) ===
    banco_codigo: z.preprocess(nullIfEmpty, z.string().nullable().optional()),
    agencia: z.preprocess(
      (v) => (typeof v === "string" ? onlyDigits(v) : v),
      z.string().nullable().optional().transform((v) => (v ? v : null)),
    ),
    // Os dois dígitos vão em maiúscula ("x" vira "X"): é o que a CHECK do
    // banco aceita e o que o gerador da remessa espera.
    agencia_dv: z.preprocess(
      nullIfEmpty,
      z.string().trim().max(1).toUpperCase().nullable().optional(),
    ),
    conta: z.preprocess(
      (v) => (typeof v === "string" ? onlyDigits(v) : v),
      z.string().nullable().optional().transform((v) => (v ? v : null)),
    ),
    conta_dv: z.preprocess(
      nullIfEmpty,
      z.string().trim().max(1).toUpperCase().nullable().optional(),
    ),
    // `nullIfEmpty` nos dois enums (04/09/2026): o <select> vazio manda "",
    // e o enum recusava com "Invalid enum value" — o bloco não preenchido
    // (banco sem PIX, ou PIX sem banco) nunca passava pela validação.
    tipo_conta: z.preprocess(
      nullIfEmpty,
      z.enum(["corrente", "poupanca", "pagamento"]).nullable().optional(),
    ),

    // === PIX (opcional individualmente; coerência no superRefine) ===
    pix_tipo: z.preprocess(
      nullIfEmpty,
      z.enum(["cpf", "cnpj", "email", "telefone", "aleatoria"]).nullable().optional(),
    ),
    pix_chave: z.preprocess(nullIfEmpty, z.string().nullable().optional()),
    // Decisão 161: "Sem conta nem PIX". O formulário manda "true"/"false";
    // AUSENTE não mexe na marcação (`undefined` some do update).
    sem_dados_pagamento: z.preprocess(
      (v) => (v === null || v === undefined ? undefined : v === true || v === "true"),
      z.boolean().optional(),
    ),

    // === módulo fiscal (02/10/2026): regime tributário da pessoa jurídica ===
    // Decisão 179: "Lucro Presumido ou Real" (`normal`), Simples ou MEI.
    // Obrigatório na pessoa jurídica (superRefine, decisão 166).
    regime_tributario: z.preprocess(
      nullIfEmpty,
      z.enum(["normal", "simples", "mei"], {
        errorMap: () => ({ message: "Escolha Lucro Presumido ou Real, Simples Nacional ou MEI." }),
      })
        .nullable()
        .optional(),
    ),
    // Decisão 166: a subclasse do CNAE, em 7 dígitos (a pontuação sai).
    // Obrigatório na pessoa jurídica (superRefine).
    cnae: z.preprocess(
      (v) => (typeof v === "string" ? nullIfEmpty(onlyDigits(v)) : v),
      z.string().regex(/^\d{7}$/, "CNAE inválido: escolha um da lista.").nullable().optional(),
    ),
    regime_consultado_em: z.preprocess(
      nullIfEmpty,
      z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Data da consulta do CNPJ inválida.")
        .nullable()
        .optional(),
    ),
    // Decisão 142: o que a consulta do CNPJ indicou, e desde quando.
    regime_consulta: z.preprocess(
      nullIfEmpty,
      z.enum(["normal", "simples", "mei"], {
        errorMap: () => ({ message: "Regime indicado pela consulta do CNPJ inválido." }),
      })
        .nullable()
        .optional(),
    ),
    regime_desde: z.preprocess(
      nullIfEmpty,
      z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Data de opção pelo Simples ou pelo MEI inválida.")
        .nullable()
        .optional(),
    ),
    // O formulário manda "true"/"false"; ausente vale como não recebida.
    declaracao_simples_recebida: z.preprocess(
      (v) => v === true || v === "true",
      z.boolean(),
    ),
    // O arquivo da declaração (decisão 142): "" tira o arquivo; AUSENTE não
    // mexe nele (`undefined` some do update) — quem não manda o campo não
    // tira o arquivo de ninguém.
    declaracao_simples_path: z.preprocess(
      (v) => (v === null || v === undefined ? undefined : nullIfEmpty(v)),
      z.string().trim().min(1).max(500).nullable().optional(),
    ),
  })
  .superRefine((data, ctx) => {
    // --- Decisão 312: o cadastro só pelo CNPJ é de pessoa jurídica ---
    if (!exigirContato && data.tipo_pessoa !== "juridica") {
      ctx.addIssue({ code: "custom", path: ["tipo_pessoa"], message: "O cadastro pelo CNPJ é só de pessoa jurídica." });
    }

    // --- Decisão 166: regime e CNAE da pessoa jurídica ---
    if (data.tipo_pessoa === "juridica") {
      if (!data.regime_tributario) {
        ctx.addIssue({ code: "custom", path: ["regime_tributario"], message: "Escolha o regime tributário." });
      }
      if (!data.cnae) {
        ctx.addIssue({ code: "custom", path: ["cnae"], message: "Escolha o CNAE." });
      } else if (!cnaeExiste(data.cnae)) {
        ctx.addIssue({ code: "custom", path: ["cnae"], message: "CNAE inválido: escolha um da lista." });
      }
    }

    // --- Documento do fornecedor ---
    // PF: CPF obrigatório, 11 dígitos com DV. PJ: CNPJ obrigatório, 14 dígitos
    // com DV. Estrangeira: documento opcional em formato livre (Tax ID / VAT /
    // EIN etc.), até 50 caracteres.
    if (data.tipo_pessoa === "estrangeira") {
      if (data.cpf_cnpj && data.cpf_cnpj.length > 50) {
        ctx.addIssue({ code: "custom", path: ["cpf_cnpj"], message: "Documento até 50 caracteres." });
      }
    } else {
      if (!data.cpf_cnpj) {
        ctx.addIssue({ code: "custom", path: ["cpf_cnpj"], message: "Documento obrigatório." });
      } else {
        const digitos = onlyDigits(data.cpf_cnpj);
        if (data.tipo_pessoa === "fisica") {
          if (digitos.length !== 11 || !isValidCpf(digitos)) {
            ctx.addIssue({ code: "custom", path: ["cpf_cnpj"], message: "CPF inválido." });
          }
        } else {
          if (digitos.length !== 14 || !isValidCnpj(digitos)) {
            ctx.addIssue({ code: "custom", path: ["cpf_cnpj"], message: "CNPJ inválido." });
          }
        }
      }
    }

    // Decisão 161: marcado "Sem conta nem PIX", o cadastro não guarda conta
    // nem chave — o `transform` do fim zera os dois blocos, e nada deles
    // precisa ser conferido.
    if (data.sem_dados_pagamento === true) return;

    // --- Banco tradicional: se qualquer campo, todos os obrigatórios ---
    const bancoParcial =
      data.banco_codigo || data.agencia || data.agencia_dv || data.conta || data.conta_dv || data.tipo_conta;
    const bancoCompleto =
      data.banco_codigo && data.agencia && data.conta && data.conta_dv && data.tipo_conta;

    if (bancoParcial && !bancoCompleto) {
      if (!data.banco_codigo) ctx.addIssue({ code: "custom", path: ["banco_codigo"], message: "Selecione o banco." });
      if (!data.agencia)      ctx.addIssue({ code: "custom", path: ["agencia"],      message: "Agência obrigatória." });
      if (!data.conta)        ctx.addIssue({ code: "custom", path: ["conta"],        message: "Conta obrigatória." });
      if (!data.conta_dv)     ctx.addIssue({ code: "custom", path: ["conta_dv"],     message: "Dígito da conta obrigatório." });
      if (!data.tipo_conta)   ctx.addIssue({ code: "custom", path: ["tipo_conta"],   message: "Tipo de conta obrigatório." });
    }
    if (data.banco_codigo && !getBancoByCodigo(data.banco_codigo)) {
      ctx.addIssue({ code: "custom", path: ["banco_codigo"], message: "Banco inválido." });
    }
    if (data.agencia && !/^[0-9]{3,5}$/.test(data.agencia)) {
      ctx.addIssue({ code: "custom", path: ["agencia"], message: "Agência deve ter 3 a 5 dígitos." });
    }
    if (data.agencia_dv && !/^[0-9X]$/.test(data.agencia_dv)) {
      ctx.addIssue({ code: "custom", path: ["agencia_dv"], message: "Dígito da agência inválido." });
    }
    if (data.conta && !/^[0-9]{4,12}$/.test(data.conta)) {
      ctx.addIssue({ code: "custom", path: ["conta"], message: "Conta deve ter 4 a 12 dígitos." });
    }
    if (data.conta_dv && !/^[0-9X]$/.test(data.conta_dv)) {
      ctx.addIssue({ code: "custom", path: ["conta_dv"], message: "Dígito da conta inválido." });
    }

    // --- PIX: se qualquer campo, os dois; e chave coerente com o tipo ---
    const pixParcial = data.pix_tipo || data.pix_chave;
    const pixCompleto = data.pix_tipo && data.pix_chave;

    if (pixParcial && !pixCompleto) {
      if (!data.pix_tipo)  ctx.addIssue({ code: "custom", path: ["pix_tipo"],  message: "Tipo de chave obrigatório." });
      if (!data.pix_chave) ctx.addIssue({ code: "custom", path: ["pix_chave"], message: "Chave PIX obrigatória." });
    }

    // A chave tem de sair no arquivo de remessa do jeito que o banco
    // aceita — a régua é a mesma do cadastro de colaborador e da geração
    // da remessa (`problemaDaChavePix`, 23/09/2026).
    if (data.pix_tipo && data.pix_chave) {
      const problema = problemaDaChavePix(data.pix_tipo, data.pix_chave);
      if (problema)
        ctx.addIssue({ code: "custom", path: ["pix_chave"], message: problema });
    }

    // --- Regra final: pelo menos um bloco de pagamento completo ---
    // Só dispara quando nenhum bloco foi sequer iniciado. Quando o usuário
    // começou mas não terminou um bloco, os erros de campo parcial já guiam.
    // O veículo de mídia (decisão 147) passa sem nenhum dos dois.
    if (exigirPagamento && !bancoParcial && !pixParcial) {
      // Path sintético: o form procura `data-field="pagamento"` no DOM; não
      // acha e manda a mensagem pro aviso geral, em vez de destacar o
      // seletor de banco em vermelho quando a pessoa queria preencher o
      // PIX (caminho inverso valia igual).
      ctx.addIssue({
        code: "custom",
        path: ["pagamento"],
        message: "Preencha os dados bancários OU o PIX, ou marque “Sem conta nem PIX”.",
      });
    }
  })
  .transform((data) => {
    // Módulo fiscal: pessoa física não tem regime; a consulta do CNPJ só
    // acompanha um regime; a declaração de optante só vale no Simples
    // (marcada e depois trocada de regime, não fica gravada).
    const regime = data.tipo_pessoa === "juridica" ? data.regime_tributario ?? null : null;
    // Decisão 142: a consulta vai inteira — o regime indicado, o dia e, no
    // Simples e no MEI, desde quando — ou não vai. Vale com o regime
    // escolhido sendo o indicado ou não: é o que mantém o aviso de
    // "alterado manualmente" depois de salvar.
    const indicou = regime && data.regime_consultado_em ? data.regime_consulta ?? null : null;
    // Decisão 161: sem conta nem PIX, os dois blocos vão vazios — a CHECK
    // `fornecedores_sem_dados_pagamento_vazio` repete a regra no banco.
    const semDados = data.sem_dados_pagamento === true;
    // Normaliza o documento: PF/PJ guardam só os dígitos (bate com a CHECK do
    // banco); estrangeira guarda o texto como veio (Tax ID / VAT / EIN).
    const cpfCnpjNormalizado = data.cpf_cnpj
      ? data.tipo_pessoa === "estrangeira"
        ? data.cpf_cnpj
        : onlyDigits(data.cpf_cnpj)
      : null;
    return {
      ...data,
      cpf_cnpj: cpfCnpjNormalizado,
      ...(semDados
        ? {
            banco_codigo: null,
            agencia: null,
            agencia_dv: null,
            conta: null,
            conta_dv: null,
            tipo_conta: null,
            pix_tipo: null,
            pix_chave: null,
          }
        : {}),
      regime_tributario: regime,
      cnae: data.tipo_pessoa === "juridica" ? data.cnae ?? null : null,
      regime_consulta: indicou,
      regime_consultado_em: indicou ? data.regime_consultado_em ?? null : null,
      regime_desde: indicou === "simples" || indicou === "mei" ? data.regime_desde ?? null : null,
      declaracao_simples_recebida: regime === "simples" && data.declaracao_simples_recebida,
      // O arquivo fica com o cadastro mesmo fora do Simples: trocar o
      // regime não o tira; só o ✕ do formulário tira.
      declaracao_simples_path: data.declaracao_simples_path,
    };
  });
}

export const fornecedorSchema = montarFornecedorSchema(true);

/** O cadastro do veículo de mídia (decisão 147): o mesmo do fornecedor, com
 *  o pagamento opcional. Só as actions do veículo o usam, e elas gravam o
 *  veículo junto — fornecedor sem conta é sempre um veículo. */
export const fornecedorVeiculoSchema = montarFornecedorSchema(false);

/** O cadastro só pelo CNPJ, de dentro da recorrência (decisão 312): pessoa
 *  jurídica, com regime e CNAE da Receita; e-mail, telefone e pagamento
 *  opcionais. A PP continua recusando esse cadastro até ele ser completado
 *  (decisão 255), e a remessa recusa o título sem conta nem PIX. */
export const fornecedorPeloCnpjSchema = montarFornecedorSchema(false, false);

export type FornecedorInput = z.infer<typeof fornecedorSchema>;

/**
 * O cadastro rápido de dentro da PP (04/09/2026, decisão 048).
 *
 * Ele existia para exigir três campos a mais que o cadastro pela página:
 * documento, e-mail e telefone. Desde 09/09/2026 esses três são
 * obrigatórios no schema base, e os dois caminhos passaram a ter a mesma
 * régua — o alias continua exportado porque é o nome que as actions do
 * cadastro rápido usam, e porque ele diz de onde a exigência veio.
 */
export const fornecedorCompletoSchema = fornecedorSchema;
