/**
 * O formato de uma visão salva (decisão 328): o que vai no `config` de
 * `visoes_grid`. Conferido ao gravar e ao ler — o banco só garante que é um
 * objeto. Campo que faltar (visão salva antes dele existir) ganha o padrão.
 */

import { z } from "zod";

const data = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]);
const texto = z.string().max(200);
const chave = z.string().min(1).max(40);

export const OPERADORES_DO_FILTRO = [
  "entre", "igual", "antes", "depois", "maior", "menor", "contem", "nao_contem", "diferente", "vazio", "preenchido",
] as const;

const filtroDeData = z.object({ op: z.enum(OPERADORES_DO_FILTRO), de: data, ate: data });
const DATA_VAZIA = { op: "entre" as const, de: "", ate: "" };

const filtros = z.object({
  /** "em_avaliacao" e "recusados" (rejeitados e cancelados) só existem na Base Completa (decisão 355). */
  status: z.enum(["a_pagar", "parcial", "aguardando_prestacao", "pago", "todos", "em_avaliacao", "recusados"]).default("a_pagar"),
  origem: z
    .enum(["todas", "pp", "avulso", "folha", "recorrencia", "desembolso", "pp_devolucao_verba", "fatura_cartao"])
    .default("todas"),
  /** O período rápido guarda a REGRA ("7" = próximos 7 dias), não as datas. */
  periodo: chave.nullable().default(null),
  documento: texto.default(""),
  fornecedor: texto.nullable().default(null),
  cliente: texto.nullable().default(null),
  projeto: texto.nullable().default(null),
  pagamento: filtroDeData.default(DATA_VAZIA),
  vencimento: filtroDeData.default(DATA_VAZIA),
  condicoes: z
    .array(z.object({ id: chave, campo: chave, op: z.enum(OPERADORES_DO_FILTRO), a: texto, b: texto }))
    .max(20)
    .default([]),
});

/** O filtro do título da coluna (`FiltroDaColuna`, decisão 165). */
const filtroDaColuna = z.object({
  busca: texto,
  marcados: z.array(z.string().max(500)).max(1000).nullable(),
  desmarcados: z.array(z.string().max(500)).max(1000).nullable().optional(),
  de: z.number().nullable(),
  ate: z.number().nullable(),
});

export const configDaVisaoSchema = z.object({
  colunas: z.array(chave).min(1).max(80),
  filtros: filtros.default({}),
  funil: z
    .object({
      filtros: z.record(chave, filtroDaColuna),
      ordenacao: z.object({ coluna: chave, direcao: z.enum(["asc", "desc"]) }).nullable(),
    })
    .default({ filtros: {}, ordenacao: null }),
  porPagina: z.union([z.literal(25), z.literal(50), z.literal(75), z.literal(100)]).default(50),
  modo: z.enum(["lista", "cards"]).default("lista"),
});

export type ConfigDaVisao = z.output<typeof configDaVisaoSchema>;
export type FiltrosDaVisao = ConfigDaVisao["filtros"];
export type FiltroDeData = FiltrosDaVisao["pagamento"];
export type CondicaoDaVisao = FiltrosDaVisao["condicoes"][number];
export type OperadorDoFiltro = (typeof OPERADORES_DO_FILTRO)[number];

export const nomeDaVisaoSchema = z
  .string()
  .trim()
  .min(1, "Dê um nome para a visão.")
  .max(40, "O nome pode ter até 40 letras.");
