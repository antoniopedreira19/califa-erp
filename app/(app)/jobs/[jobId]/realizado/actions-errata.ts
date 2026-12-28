"use server";

import { z } from "zod";
import { modeloDoOrcamentoEmbutido } from "@/lib/types";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/auth/audit";
import { checarPermissao } from "@/lib/permissoes-server";
import { formatCurrency } from "@/lib/utils";
import { carregarRegrasDoComite } from "@/lib/data/comite";
import { orcadoDaErrataAbaixoDasPPs } from "@/lib/calculos/limites-orcamento";
import { motivoDaTrocaRecusada, travaDoTipo } from "@/lib/calculos/alteracao-financeiro";
import {
  jobJaEnviadoParaFaturamento,
  mensagemValorAbaixoDasNotas,
  mensagemValorDoMesAbaixoDaNota,
  mesesEnviadosDoJob,
  notasEmitidasPorMesDoJob,
  somaDasNotasEmitidasDoJob,
} from "@/lib/data/envio-faturamento";
import { mesesDoTrimestre, nomeDoMes, trimestreDe } from "@/lib/calculos/meses-trimestre";
import { jobFechadoLiberado } from "@/lib/data/pagamentos-atrasados";
import { configDaPlanilha } from "@/app/(app)/_planilha/modelo-planilha";
import {
  calcularEfeitoDaMudanca,
  TIPOS_CUSTO,
  aceitaBV,
} from "@/lib/calculos/versao-totais";
import {
  espelhosDe,
  lerBaseDosEspelhos,
  totaisDoFinanceiro,
  type BaseDosEspelhos,
  type LinhaDoEspelho,
} from "@/lib/data/espelhos-do-job";
import type {
  TipoCusto,
  JobStatus,
  ErrataAcao,
  CategoriaModeloPlanilha,
  MudancaDeEstrutura,
  ParametrosDoJobGravados,
  PPStatus,
} from "@/lib/types";
import { jobAceitaAcoesPlanilha, ppChegouAoFinanceiro } from "@/lib/types";
import { refazerPdfsDasPPsGeradas } from "./actions-pp";
import { travaDoJobDeMidia } from "@/lib/data/midia-do-job";
import {
  erroDoNomeDoGrupo,
  gruposQueSaem,
  mudancasDeEstrutura,
  resumoDaEstrutura,
  type GrupoDaOrganizacao,
  type Organizacao,
} from "@/lib/calculos/organizacao-errata";
import { montarSavesDaErrata } from "@/lib/data/saves-da-errata";
import { comParametrosDoJob } from "@/lib/data/parametros-do-job";
import {
  MENSAGEM_PARAMETROS_DEPOIS_DO_ENVIO,
  MENSAGEM_PARAMETROS_DEPOIS_DO_NOVO_FATURAMENTO,
  SELECT_VW_PARAMETROS_DO_JOB,
  parametrosAtuaisDe,
  camposDaAlteracao,
  parametrosDoPedido,
  parametrosPedidosSchema,
} from "@/lib/calculos/parametros-do-job";
import {
  separarLinhasVermelhas,
  sobraErrata,
  trocarMarcadores,
  type GrupoNovoSeparado,
  type LinhaVermelhaSeparada,
} from "@/lib/calculos/linha-vermelha-fora-da-errata";

/** `vermelhasGravadas`: as linhas vermelhas do rascunho que entraram fora
 *  da errata (decisão 226), pela chave `nova:N` do pedido. */
type Ok = { ok: true; errataId: string; vermelhasGravadas: string[] };
type Err = { ok: false; message: string };

const TIPOS = TIPOS_CUSTO;

interface AlvoTroca {
  copiaId: string;
  itemNome: string;
}

/**
 * A errata em linha com PP respeita o Comitê de Aprovações (decisão 238,
 * 05/11/2026).
 *
 * Até a 238 a errata não mexia em linha com PP no financeiro — nem valor,
 * nem QT, nem D/M, nem tipo (decisão 040 §1). O Tiago tirou a trava: "devem
 * respeitar as travas do comitê. Se uma errata for feita em uma linha com
 * PP [...] e transforme o orçado desse item a um valor menor do que o da
 * PP (trava ativa no comitê), não deverá ser possível fazer a errata. E o
 * financeiro será o único capaz de editar o valor".
 *
 * - **Orçado:** com a regra "Realizado acima do orçado" ligada, a errata
 *   não baixa o orçado para menos do que a linha já tem em PPs (PP fora de
 *   cancelada, menos a devolução aprovada da verba — a conta de
 *   `pp_confere_orcado_na_geracao`). Subir, ou baixar até as PPs, passa.
 * - **Tipo:** a linha com PP ou PP a emitir só troca entre os tipos que
 *   geram PP — a régua do "Editar planilha" do financeiro (revisão da 115).
 *   O BV segue em `barrarTrocaDeTipo`.
 *
 * As leituras são do banco (definer): a RLS de `pedidos_compra` filtra por
 * empresa, e a trava não pode depender do que o usuário enxerga. Por item,
 * com o nome na mensagem: quem corrige dez linhas não perde o trabalho por
 * causa de uma.
 *
 * Valores em R$, como a PP e o orçado do job (o internacional também).
 *
 * Retorna a mensagem de bloqueio, ou null quando a errata pode seguir.
 */
async function barrarErrataEmLinhaComPP(
  tenantId: string,
  alteradas: ReadonlyArray<
    Pick<Mudanca, "copiaId" | "itemNome" | "totalDe" | "totalPara" | "linhaVermelha" | "tipoDe" | "tipoPara">
  >,
): Promise<string | null> {
  const supabase = createClient();
  const baixas = alteradas.filter((m) => m.copiaId && m.totalPara < m.totalDe - 0.005);
  const trocas = alteradas.filter((m) => m.copiaId && m.tipoPara !== m.tipoDe);

  if (baixas.length > 0) {
    const regras = await carregarRegrasDoComite(supabase, tenantId);
    if (regras.ppLigado) {
      const { data, error } = await supabase.rpc("realizado_em_pps_das_linhas_do_job", {
        p_ids: baixas.map((m) => m.copiaId as string),
      });
      if (error) {
        console.error("[errata.pps_da_linha]", error.message);
        return "Não foi possível conferir as PPs das linhas. Tente de novo.";
      }
      const emPPsPorLinha = new Map(
        ((data ?? []) as Array<{ job_item_orcado_id: string; em_pps: number | string }>).map(
          (r) => [r.job_item_orcado_id, Number(r.em_pps ?? 0)],
        ),
      );
      for (const m of baixas) {
        const emPPs = emPPsPorLinha.get(m.copiaId as string) ?? 0;
        if (
          orcadoDaErrataAbaixoDasPPs(regras, {
            emPPs,
            orcadoDe: m.totalDe,
            orcadoPara: m.totalPara,
            linhaVermelha: m.linhaVermelha,
          })
        ) {
          return `"${m.itemNome}" já tem ${formatCurrency(emPPs)} em Pedidos de Produção, e a errata deixaria o orçado em ${formatCurrency(m.totalPara)}. Pela regra do Comitê de Aprovações, o orçado não fica abaixo das PPs: só o financeiro altera esse valor, na tela do job no Financeiro.`;
        }
      }
    }
  }

  if (trocas.length > 0) {
    const { data, error } = await supabase.rpc("travas_do_tipo_nas_linhas_do_job", {
      p_ids: trocas.map((m) => m.copiaId as string),
    });
    if (error) {
      console.error("[errata.travas_do_tipo]", error.message);
      return "Não foi possível conferir as PPs das linhas. Tente de novo.";
    }
    const porLinha = new Map(
      (
        (data ?? []) as Array<{ job_item_orcado_id: string; tem_pp: boolean; tem_pp_a_emitir: boolean }>
      ).map((r) => [r.job_item_orcado_id, r]),
    );
    for (const m of trocas) {
      const r = porLinha.get(m.copiaId as string);
      if (!r) continue;
      const recusa = motivoDaTrocaRecusada(
        travaDoTipo(m.tipoDe, { pp: r.tem_pp, ppAEmitir: r.tem_pp_a_emitir, bv: false }),
        m.tipoPara,
        m.itemNome,
      );
      if (recusa) return recusa;
    }
  }

  return null;
}

/**
 * Barra a errata em linha `A · Repasse` já marcada como concluída.
 *
 * O resguardo pedido pelo Tiago em 08/09/2026 (decisão 062). No `AR` a
 * soma das PPs precisa cobrir o orçado para o item fechar; deixar o
 * orçado se mover DEPOIS do fechamento quebraria a invariante por trás
 * das costas de quem já repassou.
 *
 * Na prática o caso quase não acontece — em custo A, AR e D o repasse só
 * sai depois de o cliente pagar, e a essa altura o job está faturado e a
 * errata já não abre. A trava existe para o "quase".
 *
 * Só o `AR`: em B, C, F e FI não há amarração entre PPs e orçado, e a
 * errata segue como as outras linhas com PP: pela regra do Comitê
 * (`barrarErrataEmLinhaComPP`, decisão 238).
 */
async function barrarARConcluido(
  jobId: string,
  tenantId: string,
  alvos: AlvoTroca[],
): Promise<string | null> {
  const supabase = createClient();
  const copiaIds = alvos.map((a) => a.copiaId).filter(Boolean);
  if (copiaIds.length === 0) return null;

  const nomePorCopiaId = new Map(alvos.map((a) => [a.copiaId, a.itemNome]));

  const { data } = await supabase
    .from("jobs_itens_realizado")
    .select("job_item_orcado_id, copia:jobs_itens_orcado!inner(tipo_custo)")
    .eq("job_id", jobId)
    .eq("tenant_id", tenantId)
    .in("job_item_orcado_id", copiaIds)
    .not("pps_concluidas_em", "is", null)
    .eq("copia.tipo_custo", "AR");

  const travada = (data ?? [])[0] as
    | { job_item_orcado_id: string }
    | undefined;
  if (!travada) return null;

  const nome = nomePorCopiaId.get(travada.job_item_orcado_id) ?? "o item";
  return `"${nome}" é custo A · Repasse e já foi marcado como concluído — as PPs dele fecham o orçado. Linha assim não entra em errata: reabra o item gerando uma PP nova antes de corrigir o orçado.`;
}

/**
 * Barra a troca de tipo de custo em item com BV já confirmado ou
 * recebido.
 *
 * Até 02/09/2026 esta função também barrava a troca de tipo em item com
 * PP ativa. Esse ramo saiu: a PP mora em `barrarErrataEmLinhaComPP`, que
 * desde a decisão 238 deixa o tipo trocar entre os que geram PP. Fica só o
 * BV, que não tem outra porta.
 *
 * Por item, não pela errata inteira (decisão do time): quem está
 * corrigindo dez linhas não perde o trabalho por causa de uma.
 *
 * Retorna a mensagem de bloqueio, ou null quando a errata pode seguir.
 */
async function barrarTrocaDeTipo(
  jobId: string,
  tenantId: string,
  alvos: AlvoTroca[],
): Promise<string | null> {
  const supabase = createClient();
  const copiaIds = alvos.map((a) => a.copiaId).filter(Boolean);
  if (copiaIds.length === 0) return null;

  const nomePorCopiaId = new Map(alvos.map((a) => [a.copiaId, a.itemNome]));

  const { data: bvs } = await supabase
    .from("itens_bv")
    .select("job_item_orcado_id, situacao")
    .eq("tenant_id", tenantId)
    .in("job_item_orcado_id", copiaIds);

  const bvTravado = (bvs ?? []).find(
    (b: any) => b.situacao === "confirmado" || b.situacao === "recebido",
  ) as { job_item_orcado_id: string; situacao: string } | undefined;
  if (bvTravado) {
    const nome = nomePorCopiaId.get(bvTravado.job_item_orcado_id) ?? "o item";
    return bvTravado.situacao === "recebido"
      ? `"${nome}" tem BV já recebido. Não é possível mudar o tipo de custo deste item.`
      : `"${nome}" tem BV já confirmado e enviado ao financeiro. Cancele o BV antes de mudar o tipo de custo deste item.`;
  }

  return null;
}

/** Pedido de save que ainda prende a linha: aguardando o financeiro, ou
 *  recusado e ainda não retirado pelo GP (decisão 099). */
type PedidoQuePrende = "aguardando" | "recusado";

/**
 * Barra errata de valores (orçado, planejado ou tipo) e remoção de linha
 * com SAVE — gerado, consumido, com pedido aguardando ou recusado ainda
 * não retirado (decisão 099, §15, 22/09/2026).
 *
 * A linha em save tem o planejado zerado e o crédito preso ao valor que o
 * financeiro aprovou; a que consome tem o faturamento amarrado à origem.
 * Corrigir por baixo disso mudaria um número que o financeiro aprovou (ou
 * está aprovando) sem ele saber. O caminho é tirar o save antes, pelo
 * pop-up da coluna Save. O banco recusa o mesmo depois do deploy
 * (`save_trava_linha_job`), mas a recusa tem de vir ANTES de a errata ser
 * gravada: lá embaixo ela seria errata fantasma no histórico.
 *
 * Por item, com o nome dele na mensagem, como as outras travas daqui.
 * Retorna a mensagem de bloqueio, ou null quando a errata pode seguir.
 */
function barrarLinhaComSave(
  ids: string[],
  porId: Map<string, any>,
  pedidos: Map<string, PedidoQuePrende>,
  acao: "errata" | "cancelamento",
): string | null {
  for (const id of ids) {
    const linha = porId.get(id);
    if (!linha) continue;
    const pedido = pedidos.get(id);
    let motivo: string | null = null;
    let saida = "";
    if (pedido === "aguardando") {
      motivo = "tem pedido de save aguardando aprovação do financeiro";
      saida = "cancele o pedido pelo pop-up da coluna Save";
    } else if (pedido === "recusado") {
      motivo = "teve o save recusado pelo financeiro, e a recusa ainda não foi retirada";
      saida = "retire o save recusado pelo pop-up da coluna Save";
    } else if (linha.em_save === true) {
      motivo = "está marcada como save";
      saida = "retire o save pelo pop-up da coluna Save";
    } else if (Number(linha.save_consumido ?? 0) > 0) {
      motivo = "é paga com saldo de save de outro job";
      saida = "retire o consumo de save pelo pop-up da coluna Save";
    }
    if (!motivo) continue;
    return acao === "errata"
      ? `"${linha.item}" ${motivo}. Linha com save não entra em errata — para corrigi-la, ${saida} antes.`
      : `"${linha.item}" ${motivo}. Linha com save não pode ser cancelada — ${saida} antes.`;
  }
  return null;
}

/** O PLANEJADO da linha, opcional nos dois schemas. Desde 15/10/2026 (volta
 *  atrás da decisão 151) a errata volta a mudá-lo, na linha nova e na
 *  existente; ausente = o que a linha já tinha (`planejadoDaErrata`). */
const planejadoSchema = {
  valor_unitario_planejado: z.number().nonnegative().optional(),
  quantidade_planejada: z.number().nonnegative().optional(),
  dias_meses_planejado: z.number().nonnegative().optional(),
};

const alteracaoSchema = z.object({
  job_item_orcado_id: z.string().uuid(),
  valor_unitario: z.number().nonnegative(),
  quantidade: z.number().nonnegative(),
  dias_meses: z.number().nonnegative(),
  tipo_custo: z.enum(TIPOS),
  ...planejadoSchema,
});

/** O agrupamento de uma linha: o id de um agrupamento do job, ou a chave de
 *  um criado nesta errata (`grupo-novo:N`, decisão 162). */
/** A chave de um mês novo da errata (decisão 219): `mes-novo:2026-11`. */
const CHAVE_MES_NOVO = /^mes-novo:\d{4}-\d{2}$/;

const refDoGrupo = z
  .string()
  .refine(
    (v) => z.string().uuid().safeParse(v).success || /^grupo-novo:\d+$/.test(v),
    "Agrupamento inválido.",
  );

const novaSchema = z.object({
  grupo_id: refDoGrupo,
  item: z
    .string()
    .trim()
    .min(1, "Toda linha nova precisa de uma descrição.")
    // Eram 200. A planilha importada (decisão 363) traz a descrição inteira
    // do serviço, como no Orçamento: a maior gravada lá tem 1.655.
    .max(4000, "A descrição do item passa de 4.000 caracteres."),
  tipo_custo: z.enum(TIPOS),
  /** Linha vermelha: orçado e planejado zerados, só recebe PP. */
  linha_vermelha: z.boolean(),
  valor_unitario: z.number().nonnegative(),
  quantidade: z.number().nonnegative(),
  dias_meses: z.number().nonnegative(),
  ...planejadoSchema,
});

/** O que a errata decide, sem a descrição. É também o que a errata pronta
 *  para envio guarda (decisão 159). */
const conteudoSchema = z.object({
  alteracoes: z.array(alteracaoSchema).default([]),
  novas: z.array(novaSchema).default([]),
  /** Linhas que a errata CANCELA (decisão 151): ficam com o orçado zerado
   *  e o planejado da abertura. */
  cancelamentos: z.array(z.string().uuid()).default([]),
  /** O nome antigo, de uma aba aberta antes da decisão 151. Vale como
   *  cancelamento: a errata não apaga mais linha. */
  remocoes: z.array(z.string().uuid()).default([]),
  /** A organização da planilha (decisão 162): agrupamento novo, renomeado
   *  e a sequência das linhas. Quem sai (o que ficou vazio) o servidor
   *  decide. Ausente na errata que não mexe nela. */
  estrutura: z
    .object({
      grupos_novos: z
        .array(
          z.object({
            chave: z.string().regex(/^grupo-novo:\d+$/),
            nome: z.string(),
            // O mês da versão, ou a chave de um mês novo desta errata
            // (decisão 219).
            mes_id: z
              .string()
              .refine(
                (v) => z.string().uuid().safeParse(v).success || CHAVE_MES_NOVO.test(v),
                "Mês inválido.",
              )
              .nullable(),
          }),
        )
        .default([]),
      grupos_renomeados: z
        .array(z.object({ grupo_id: z.string().uuid(), nome: z.string() }))
        .default([]),
      // Decisão 252: o nome novo da linha que já existia. A pronta gravada
      // antes de 10/11/2026 não tem o campo.
      itens_renomeados: z
        .array(
          z.object({
            item_id: z.string().uuid(),
            nome: z.string().trim().min(1, "Informe o nome do item.").max(200, "O nome do item passa de 200 caracteres."),
          }),
        )
        .default([]),
      ordem: z
        .array(z.object({ item: z.string().min(1), grupo: refDoGrupo }))
        .nullable()
        .default(null),
    })
    .nullable()
    .optional(),
  /** Decisão 219: os meses do trimestre que o job não tinha e que esta
   *  errata inclui. Os agrupamentos novos deles vêm com a chave no
   *  `mes_id`. Ausente na pronta gravada antes de 27/10/2026. */
  meses_novos: z
    .array(
      z.object({
        chave: z.string().regex(CHAVE_MES_NOVO),
        mes: z.string().regex(/^\d{4}-\d{2}-01$/),
      }),
    )
    .default([]),
  /** Decisão 233: os parâmetros do job (honorários, impostos, a cadeia do
   *  internacional e o câmbio) como a errata os deixa. Ausente ou nulo = os
   *  de hoje. */
  parametros: parametrosPedidosSchema.nullable().optional(),
  /** Decisão 363: a errata usou "Importar planilha". Só registro. */
  com_importacao: z.boolean().default(false),
});

/** Uma linha do job: o id, ou `nova:N` (a N-ésima linha nova do pedido). */
const refDaLinha = z
  .string()
  .refine((v) => z.string().uuid().safeParse(v).success || /^nova:\d+$/.test(v), "Linha inválida.");

const payloadSchema = conteudoSchema.extend({
  // A "Descrição da errata" do pop-up. Grava em `titulo`, que é a coluna
  // que o card do histórico e o fio da Comunicação já leem. O teto subiu
  // de 200 para 500 em 27/08/2026, quando o campo deixou de ser um título
  // curto e passou a ser a explicação inteira.
  descricao: z
    .string()
    .trim()
    .min(5, "A descrição da errata precisa de pelo menos 5 caracteres.")
    .max(500, "A descrição da errata passa de 500 caracteres."),
  /** A errata pronta para envio que este envio consome (decisão 159). A
   *  função do banco a dá por enviada na mesma transação. */
  errataProntaId: z.string().uuid().nullable().optional(),
  /** Decisão 338: a errata feita do zero pelo "Editar planilha" com uma
   *  pronta parada no job. A pronta sai (descartada) na mesma transação. */
  substituiPronta: z.boolean().optional(),
  /** Decisão 359: o save definido com a edição aberta. Entra na mesma
   *  transação da errata, como pedido ao financeiro. */
  saves: z
    .array(
      z.discriminatedUnion("tipo", [
        z.object({ linha: refDaLinha, tipo: z.literal("gera") }),
        z.object({
          linha: refDaLinha,
          tipo: z.literal("consome"),
          origens: z.array(z.object({ jobOrigemId: z.string().uuid(), valor: z.number().positive() })).min(1),
        }),
      ]),
    )
    .default([]),
});

/** A errata pronta para envio (decisão 159): o mesmo conteúdo, com a
 *  descrição opcional. */
const prontaSchema = conteudoSchema.extend({
  errataProntaId: z.string().uuid().nullable(),
  descricao: z
    .string()
    .trim()
    .max(500, "A descrição da errata passa de 500 caracteres.")
    .nullable()
    .transform((d) => (d === null || d === "" ? null : d)),
});

export type AlteracaoErrata = z.infer<typeof alteracaoSchema>;
export type NovaLinhaErrata = z.infer<typeof novaSchema>;
export type PayloadErrata = z.input<typeof payloadSchema>;
export type PayloadErrataPronta = z.input<typeof prontaSchema>;
type ConteudoValidado = z.output<typeof conteudoSchema>;

/** Valor monetário gravado sempre com 2 casas, como `jobs.valor_total`. */
function dinheiro(n: number): number {
  return Number(n.toFixed(2));
}

/** O que uma linha vale, pela mesma conta da coluna gerada do banco. */
function totalDe(unit: number, qtd: number, dm: number): number {
  return unit * qtd * dm;
}

interface Mudanca {
  acao: ErrataAcao;
  /** `null` só na linha nova, que ainda não tem id. */
  copiaId: string | null;
  itemNome: string;
  /** O agrupamento da VERSÃO (a âncora): é o que o histórico da errata
   *  guarda em `jobs_erratas_itens.grupo_id`. */
  grupoId: string | null;
  /** O agrupamento do JOB onde a linha fica (decisão 162): o id, ou a
   *  chave de um agrupamento criado nesta errata. */
  grupoDoJob: string | null;
  grupoNome: string;
  linhaVermelha: boolean;
  tipoDe: TipoCusto;
  tipoPara: TipoCusto;
  unitarioDe: number;
  unitarioPara: number;
  qtdDe: number;
  qtdPara: number;
  dmDe: number;
  dmPara: number;
  totalDe: number;
  totalPara: number;
  /** O PLANEJADO da linha, antes e depois. Iguais desde a decisão 151,
   *  menos na linha nova (zero) e no Interno (acompanha o orçado). */
  planUnitDe: number;
  planUnitPara: number;
  planQtdDe: number;
  planQtdPara: number;
  planDmDe: number;
  planDmPara: number;
  planTotalDe: number;
  planTotalPara: number;
  efeito: { faturamentoPrevisto: number; valorJob: number };
}

interface Trio {
  unit: number;
  qtd: number;
  dm: number;
}

/**
 * O planejado que a linha tem depois da errata. Desde 15/10/2026 (volta
 * atrás da decisão 151) vale o que a errata informou, na linha nova e na
 * existente — com as mesmas exceções da tela, para uma chamada montada à
 * mão não gravar o que a tela não deixa:
 *
 * - linha vermelha ou em save: zero (o banco cobra os dois);
 * - serviço Interno: igual ao orçado novo (decisão 105 — o trigger
 *   `planejado_espelha_orcado` grava isso de todo jeito; aqui é para o
 *   histórico da errata contar o mesmo);
 * - planejado informado: ele;
 * - sem planejado no payload (aba aberta antes de 15/10/2026): a linha
 *   nova zera com QT e D/M em 1, a existente fica com o que tinha.
 */
function planejadoDaErrata(
  linha: { vermelha: boolean; emSave: boolean; interno: boolean; nova: boolean },
  orcadoPara: Trio,
  informado: Trio | null,
  planejadoAtual: Trio,
): Trio {
  if (linha.vermelha || linha.emSave) return { unit: 0, qtd: 0, dm: 0 };
  if (linha.interno) return orcadoPara;
  if (informado) return informado;
  if (linha.nova) return { unit: 0, qtd: 1, dm: 1 };
  return planejadoAtual;
}

/** O planejado que veio no payload, quando veio inteiro. */
function planejadoInformado(l: {
  valor_unitario_planejado?: number;
  quantidade_planejada?: number;
  dias_meses_planejado?: number;
}): Trio | null {
  if (
    l.valor_unitario_planejado === undefined ||
    l.quantidade_planejada === undefined ||
    l.dias_meses_planejado === undefined
  ) {
    return null;
  }
  return { unit: l.valor_unitario_planejado, qtd: l.quantidade_planejada, dm: l.dias_meses_planejado };
}

/**
 * Registra uma errata e aplica o que ela decidiu no orçado do job.
 *
 * Desde 27/08/2026 a errata faz três coisas, e não uma:
 *
 * - **corrige** uma linha: R$ unitário, QT, D/M e tipo de custo. QT e D/M
 *   entraram junto com o modo errata na própria planilha — antes eles
 *   ficavam congelados como aprovados. O PLANEJADO muda junto desde
 *   15/10/2026, volta atrás da decisão 151 (`planejadoDaErrata`).
 * - **cria** linha, normal ou VERMELHA. A normal entra com o planejado
 *   que a errata informou; a vermelha nasce zerada no orçado e no planejado e serve só
 *   para receber PP: é o custo que o orçamento não previu e que alguém
 *   precisa pedir mesmo assim.
 * - **cancela** linha (decisão 151; até ali, removia), desde que ela ainda
 *   não tenha documento nem save. A cancelada fica na planilha com o orçado
 *   e, desde 15/10/2026, o planejado zerados.
 *
 * Desde 22/09/2026 (decisão 099) linha com save — gerado, consumido, com
 * pedido aguardando ou recusado ainda não retirado — não entra em errata
 * nem é cancelada (`barrarLinhaComSave`), e os números gravados (espelhos
 * do job e antes → depois da errata) são os do FINANCEIRO: pedido de save
 * que ainda aguarda fica de fora (`totaisDoFinanceiro`).
 *
 * E devolve o job ao mural de abertura: os números que o financeiro usou
 * para montar previsão de recebimento, curva de desembolso e competência
 * acabaram de mudar. O status do job NÃO muda — ele segue aberto e a
 * produção segue trabalhando; o que trava é o envio para faturamento.
 *
 * Grava a errata antes de aplicar: ela guarda a fotografia de custo e
 * faturamento dos dois lados, mais o efeito de cada linha. Isso mantém o
 * histórico legível mesmo que as regras de honorários ou imposto mudem.
 *
 * Desde a decisão 159 (08/10/2026) registrar é do GP e do administrador —
 * é o que manda a errata ao financeiro. O produtor deixa a errata PRONTA
 * PARA ENVIO (`salvarErrataPronta`), e o GP a envia por aqui, com
 * `errataProntaId`. As travas e a conta moram em `montarErrata`, que as
 * duas actions usam.
 */
export async function registrarErrata(
  jobId: string,
  payload: PayloadErrata,
): Promise<Ok | ErrComVermelhas> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "jobs.criar_errata");
  if (!gate.ok) return gate;
  const supabase = createClient();
  const travaMidia = await travaDoJobDeMidia(supabase, session.activeTenant.id, jobId, "errata");
  if (travaMidia) return { ok: false, message: travaMidia };

  const parsed = payloadSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Dados inválidos.",
    };
  }
  const { descricao } = parsed.data;
  const errataProntaId = parsed.data.errataProntaId ?? null;
  const { saves } = parsed.data;
  if (saves.length > 0) {
    // Decisão 359: o save tem a permissão dele, além da errata.
    const gateSave = await checarPermissao(session, "jobs.consumir_save");
    if (!gateSave.ok) return gateSave;
  }

  // Decisão 226: a linha vermelha nova entra antes e fora da errata.
  const fora = await separarEGravarVermelhas(session, jobId, parsed.data);
  if (!fora.ok) return fora;
  const { dados, vermelhasGravadas } = fora;

  const montada = await montarErrata(
    session,
    jobId,
    dados,
    descricao,
    "job.errata_registrada",
  );
  if (!montada.ok) return { ...montada, vermelhasGravadas };
  const { mudancas, antes, depois, perderamBv, devolveAoMural } = montada;

  // Decisão 359: o save definido na mesma edição, conferido contra as linhas
  // como a errata as deixa.
  const montados =
    saves.length > 0
      ? await montarSavesDaErrata(
          supabase,
          session.activeTenant.id,
          jobId,
          saves,
          montada.itensDepois,
          montada.baseDepois,
          new Set(mudancas.filter((m) => m.acao === "cancelada").map((m) => m.copiaId as string)),
          vermelhasGravadas,
        )
      : null;
  if (montados && !montados.ok) return { ...montados, vermelhasGravadas };

  const substitui = parsed.data.substituiPronta === true && errataProntaId === null;
  // A errata pronta que este envio consome (decisão 159): a função a dá por
  // enviada na mesma transação, e recusa errata nova enquanto o job tiver uma
  // pronta parada.
  const p = { ...montada.p, errata_pronta_id: errataProntaId };
  const { data: gravada, error: gravarErr } = montados
    ? await supabase.rpc("registrar_errata_com_saves", {
        p_job_id: jobId,
        p,
        p_saves: montados.lotes,
        p_substitui_pronta: substitui,
      })
    : await supabase.rpc(
        // Decisão 338: com a pronta parada e a errata feita do zero, a função
        // que descarta a pronta e registra a nova na mesma transação.
        substitui ? "registrar_errata_substituindo_pronta" : "registrar_errata_do_job",
        { p_job_id: jobId, p },
      );

  if (gravarErr || !gravada) {
    console.error("[errata.gravar]", gravarErr?.message);
    // P0001 é mensagem nossa, escrita para a tela (as travas do banco).
    const doBanco =
      gravarErr?.code === "P0001" && gravarErr.message ? ` ${gravarErr.message}` : "";
    return {
      ok: false,
      message:
        vermelhasGravadas.length > 0
          ? `A linha vermelha foi salva, mas a errata não foi registrada.${doBanco}`
          : `Não foi possível registrar a errata, e nada foi gravado.${doBanco}`,
      vermelhasGravadas,
    };
  }

  const resultado = gravada as {
    errata_id: string;
    bvs_cancelados: Array<{ id: string; valor: number; job_item_orcado_id: string }>;
  };
  const errata = { id: resultado.errata_id };

  for (const bv of resultado.bvs_cancelados ?? []) {
    const m = perderamBv.find((x) => x.copiaId === bv.job_item_orcado_id);
    await logAuditEvent({
      acao: "item_bv.cancelado",
      tenantId: session.activeTenant.id,
      entidadeTipo: "item_bv",
      entidadeId: bv.id,
      metadata: {
        job_item_orcado_id: bv.job_item_orcado_id,
        item: m?.itemNome ?? null,
        valor: bv.valor,
        motivo: "errata_mudou_tipo_de_custo",
        errata_id: errata.id,
        tipo_de: m?.tipoDe ?? null,
        tipo_para: m?.tipoPara ?? null,
      },
    });
  }

  for (const [k, lote] of (montados?.lotes ?? []).entries()) {
    await logAuditEvent({
      acao: "save.lote.enviado",
      tenantId: session.activeTenant.id,
      entidadeTipo: "job",
      entidadeId: jobId,
      metadata: {
        lote_id: (gravada as { lotes?: string[] }).lotes?.[k] ?? null,
        // Decisão 359: o save foi junto com esta errata.
        errata_id: errata.id,
        tipo: lote.pedidos[0]?.tipo,
        linhas: lote.pedidos,
        titulo: lote.errata.titulo,
        ...lote.numeros,
      },
    });
  }

  const contar = (a: ErrataAcao) =>
    mudancas.filter((m) => m.acao === a).length;

  await logAuditEvent({
    acao: "job.errata_registrada",
    tenantId: session.activeTenant.id,
    entidadeTipo: "job",
    entidadeId: jobId,
    metadata: {
      errata_id: errata.id,
      descricao,
      // Decisão 159: a errata veio da pronta para envio.
      errata_pronta_id: errataProntaId,
      com_importacao: dados.com_importacao,
      itens_alterados: contar("alterada"),
      itens_novos: contar("nova"),
      itens_cancelados: contar("cancelada"),
      linhas_vermelhas: mudancas.filter(
        (m) => m.acao === "nova" && m.linhaVermelha,
      ).length,
      // Decisão 162: a organização da planilha, e se a errata foi só isso.
      organizacao: montada.estrutura.map((m) => m.tipo),
      so_organizacao: mudancas.length === 0 && !montada.parametros,
      devolveu_ao_mural: devolveAoMural,
      // Decisão 233: os parâmetros do job que a errata mudou.
      parametros_alterados: montada.parametros
        ? {
            campos: montada.parametros.campos,
            de: Object.fromEntries(
              montada.parametros.campos.map((k) => [k, montada.parametros!.de[k as keyof ParametrosDoJobGravados]]),
            ),
            para: Object.fromEntries(
              montada.parametros.campos.map((k) => [k, montada.parametros!.para[k as keyof ParametrosDoJobGravados]]),
            ),
          }
        : null,
      valor_job_antes: antes.valorJob,
      valor_job_depois: depois.valorJob,
      faturamento_previsto_antes: antes.faturamentoPrevisto,
      faturamento_previsto_depois: depois.faturamentoPrevisto,
    },
  });

  // Decisão 252: o PDF das PPs geradas das linhas renomeadas sai com o
  // nome novo. Depois do registro: a errata não depende do PDF.
  await refazerPdfsDasPPsGeradas(jobId, montada.ppsParaRefazer);

  revalidatePath(`/jobs/${jobId}`);
  revalidatePath(`/financeiro/jobs/${jobId}`);
  revalidatePath("/financeiro/abertura-de-job");
  return { ok: true, errataId: errata.id, vermelhasGravadas };
}

/**
 * Deixa a errata PRONTA PARA ENVIO (decisão 159, 08/10/2026), ou atualiza
 * a que o job já tem.
 *
 * O produtor faz a errata, mas quem a envia ao financeiro é um GP. A pronta
 * passa pelas MESMAS travas da errata (`montarErrata`: job aberto, mês já
 * enviado, PP no financeiro, save, BV…) — o produtor fica sabendo na hora
 * que uma linha não entra, e não só quando o GP tentar enviar. No envio
 * tudo é conferido de novo, com o job de então.
 *
 * Nada no job muda aqui: o orçado, o faturamento previsto e o mural do
 * financeiro seguem como estavam. Uma pronta por job — o banco garante
 * pelo índice único.
 */
export async function salvarErrataPronta(
  jobId: string,
  payload: PayloadErrataPronta,
): Promise<{ ok: true; errataProntaId: string; vermelhasGravadas: string[] } | ErrComVermelhas> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "jobs.preparar_errata");
  if (!gate.ok) return gate;
  const supabase = createClient();
  const travaMidia = await travaDoJobDeMidia(supabase, session.activeTenant.id, jobId, "errata");
  if (travaMidia) return { ok: false, message: travaMidia };

  const parsed = prontaSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Dados inválidos.",
    };
  }
  const { descricao, errataProntaId } = parsed.data;

  // Decisão 226: a linha vermelha nova entra na hora, sem esperar o GP; a
  // pronta guarda só o resto.
  const fora = await separarEGravarVermelhas(session, jobId, parsed.data);
  if (!fora.ok) return fora;
  const { dados, vermelhasGravadas } = fora;

  const montada = await montarErrata(
    session,
    jobId,
    dados,
    descricao ?? "",
    "job.errata_pronta_salva",
  );
  if (!montada.ok) return { ...montada, vermelhasGravadas };
  const { antes, depois, mudancas, estrutura } = montada;

  const conteudo = {
    alteracoes: dados.alteracoes,
    novas: dados.novas,
    cancelamentos: Array.from(
      new Set([...dados.cancelamentos, ...dados.remocoes]),
    ),
    // A organização da planilha (decisão 162), como a tela a pediu: quem
    // abre a pronta de novo continua dela.
    estrutura: dados.estrutura ?? null,
    // Decisão 219: o mês que a pronta inclui volta com ela.
    meses_novos: dados.meses_novos,
    // Decisão 233: os parâmetros que a pronta muda, como a tela os pediu.
    parametros: montada.parametros ? (dados.parametros ?? null) : null,
    // Decisão 363: quem envia a pronta leva a marca junto.
    com_importacao: dados.com_importacao,
  };
  const numeros = {
    conteudo,
    descricao,
    resumo: resumoDasMudancas(mudancas, estrutura, montada.parametros !== null),
    custo_orcado_antes: dinheiro(antes.subtotalGeral),
    custo_orcado_depois: dinheiro(depois.subtotalGeral),
    valor_job_antes: dinheiro(antes.valorJob),
    valor_job_depois: dinheiro(depois.valorJob),
    faturamento_previsto_antes: dinheiro(antes.faturamentoPrevisto),
    faturamento_previsto_depois: dinheiro(depois.faturamentoPrevisto),
    // Quem gravou por último passa a ser quem preparou.
    preparada_por: session.profile.id,
    preparada_em: new Date().toISOString(),
  };

  let id: string;
  if (errataProntaId) {
    const { data, error } = await supabase
      .from("jobs_erratas_prontas")
      .update(numeros)
      .eq("id", errataProntaId)
      .eq("job_id", jobId)
      .eq("tenant_id", session.activeTenant.id)
      .eq("situacao", "pronta")
      .select("id")
      .maybeSingle();
    if (error) {
      console.error("[errata_pronta.atualizar]", error.message);
      return { ok: false, message: "Não foi possível salvar a errata pronta. Tente de novo.", vermelhasGravadas };
    }
    if (!data) {
      return {
        ok: false,
        message:
          "Esta errata pronta já foi enviada ao financeiro ou descartada. Recarregue a página para ver como o job ficou.",
        vermelhasGravadas,
      };
    }
    id = data.id as string;
  } else {
    const { data, error } = await supabase
      .from("jobs_erratas_prontas")
      .insert({
        ...numeros,
        tenant_id: session.activeTenant.id,
        job_id: jobId,
        created_by: session.profile.id,
      })
      .select("id")
      .single();
    if (error || !data) {
      // 23505: o índice de uma pronta por job — outra pessoa deixou uma
      // pronta enquanto esta tela estava aberta.
      if (error?.code === "23505") {
        return {
          ok: false,
          message:
            "Este job já tem uma errata pronta para envio, feita por outra pessoa enquanto você editava. Recarregue a página e continue dela.",
          vermelhasGravadas,
        };
      }
      console.error("[errata_pronta.criar]", error?.message);
      return { ok: false, message: "Não foi possível salvar a errata pronta. Tente de novo.", vermelhasGravadas };
    }
    id = data.id as string;
  }

  await logAuditEvent({
    acao: "job.errata_pronta_salva",
    tenantId: session.activeTenant.id,
    entidadeTipo: "job",
    entidadeId: jobId,
    metadata: {
      errata_pronta_id: id,
      atualizou: errataProntaId !== null,
      descricao,
      resumo: numeros.resumo,
      valor_job_antes: numeros.valor_job_antes,
      valor_job_depois: numeros.valor_job_depois,
    },
  });

  revalidatePath(`/jobs/${jobId}`);
  return { ok: true, errataProntaId: id, vermelhasGravadas };
}

/**
 * Descarta a errata pronta para envio (decisão 159): qualquer produtor, GP
 * ou administrador. A linha fica no banco como `descartada`, com quem e
 * quando — nada é apagado. Nada foi ao financeiro, então nada mais muda.
 */
export async function descartarErrataPronta(
  jobId: string,
  errataProntaId: string,
): Promise<{ ok: true } | Err> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "jobs.preparar_errata");
  if (!gate.ok) return gate;
  const supabase = createClient();

  if (!z.string().uuid().safeParse(errataProntaId).success) {
    return { ok: false, message: "Errata pronta inválida." };
  }

  const { data, error } = await supabase
    .from("jobs_erratas_prontas")
    .update({
      situacao: "descartada",
      descartada_por: session.profile.id,
      descartada_em: new Date().toISOString(),
    })
    .eq("id", errataProntaId)
    .eq("job_id", jobId)
    .eq("tenant_id", session.activeTenant.id)
    .eq("situacao", "pronta")
    .select("id, resumo, descricao")
    .maybeSingle();
  if (error) {
    console.error("[errata_pronta.descartar]", error.message);
    return { ok: false, message: "Não foi possível descartar a errata pronta. Tente de novo." };
  }
  if (!data) {
    return {
      ok: false,
      message:
        "Esta errata pronta já foi enviada ao financeiro ou descartada. Recarregue a página para ver como o job ficou.",
    };
  }

  await logAuditEvent({
    acao: "job.errata_pronta_descartada",
    tenantId: session.activeTenant.id,
    entidadeTipo: "job",
    entidadeId: jobId,
    metadata: {
      errata_pronta_id: errataProntaId,
      resumo: (data as { resumo: string }).resumo,
      descricao: (data as { descricao: string | null }).descricao,
    },
  });

  revalidatePath(`/jobs/${jobId}`);
  return { ok: true };
}

/** Decisão 335: a linha vermelha AR depois do envio para faturamento. */
const MSG_AR_DEPOIS_DO_ENVIO =
  "Custo AR: o job já foi enviado para faturamento, e a linha vermelha de AR só entra antes do envio. Escolha outro tipo de custo.";

/** Decisões 337 e 359: depois do envio para faturamento (ou do Novo
 *  faturamento que cobre o previsto) a errata muda o que precisar, desde que
 *  os três números fechem iguais. `fechado` abre a frase: o porquê. */
const JOB_ENVIADO = "Este job já foi enviado para faturamento";
const JOB_FATURADO = "Este job já foi faturado por inteiro";
function mensagemDoRemanejamentoDoMes(
  mes: string,
  custoAntes: string,
  custoDepois: string,
  custoIgual: boolean,
): string {
  const nome = mes.charAt(0).toUpperCase() + mes.slice(1);
  return custoIgual
    ? `${nome} já foi enviado para faturamento: o custo do mês fecha igual, mas o faturamento ou o valor do mês mudou. Confira o tipo de custo das linhas do mês.`
    : `${nome} já foi enviado para faturamento: o total do mês precisa continuar o mesmo. O custo do mês era ${custoAntes} e ficaria ${custoDepois}. Use “Fechar saldo” para acertar a diferença.`;
}
function mensagemDoRemanejamento(
  fechado: string,
  custoAntes: string,
  custoDepois: string,
  custoIgual: boolean,
): string {
  return custoIgual
    ? `${fechado}: o custo orçado fecha igual, mas o faturamento previsto ou o valor do job mudou. Confira o tipo de custo das linhas.`
    : `${fechado}: o total precisa continuar o mesmo. O custo orçado era ${custoAntes} e ficaria ${custoDepois}. Use “Fechar saldo” para acertar a diferença.`;
}

/** Linhas vermelhas gravadas antes de a errata (ou a pronta) falhar: a tela
 *  as tira do rascunho, para o reenvio não as criar de novo (decisão 226). */
type ErrComVermelhas = Err & { vermelhasGravadas?: string[] };

/**
 * Grava as linhas vermelhas novas FORA da errata (decisão 226, 28/10/2026).
 *
 * A linha vermelha nasce zerada no orçado e no planejado: não muda valor do
 * job, faturamento nem a curva do financeiro. Por isso ela não é errata —
 * não devolve o job ao mural, não trava o envio de PP (a 185 lê só as linhas
 * das erratas) e o produtor a grava sem esperar o GP. Vale a porta do job
 * aberto; o envio para faturamento não trava mais (decisão 335).
 */
async function gravarLinhasVermelhas(
  session: Sessao,
  jobId: string,
  vermelhas: LinhaVermelhaSeparada[],
  /** O agrupamento novo só de vermelhas, que nasce junto (29/10/2026). */
  gruposNovos: GrupoNovoSeparado[],
): Promise<{ ok: true; ids: Record<string, string>; idsDosGrupos: Record<string, string> } | Err> {
  const supabase = createClient();
  const tenantId = session.activeTenant.id;

  const { data: job } = await supabase
    .from("jobs")
    .select(
      "id, status, versao_orcamento_aprovada_id, versao:versoes_orcamento!versao_orcamento_aprovada_id(orcamento:orcamentos!orcamento_id(planilha_midia, categoria:categorias_dominio!categoria_id(modelo_planilha)))",
    )
    .eq("id", jobId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (!job) return { ok: false, message: "Job não encontrado." };
  // Decisão 259: no job encerrado ou finalizado, a linha vermelha nova entra
  // enquanto o financeiro mantém os pagamentos atrasados liberados. O banco
  // marca a linha com a liberação e recusa o AR no job já faturado
  // (`trg_linha_pagamento_atrasado`).
  const liberadoParaAtrasados = await jobFechadoLiberado(supabase, {
    id: jobId,
    status: job.status as string,
  });
  if (!jobAceitaAcoesPlanilha(job.status as JobStatus) && !liberadoParaAtrasados) {
    await logAuditEvent({
      acao: "acao_negada",
      tenantId,
      entidadeTipo: "job",
      entidadeId: jobId,
      metadata: {
        acao_tentada: "job.linha_vermelha_criada",
        motivo: "status_bloqueia_edicao",
        status_atual: job.status,
      },
    });
    return {
      ok: false,
      message: "A linha vermelha só pode ser criada com o job em 'Aberto' ou 'Em produção'.",
    };
  }

  // Os agrupamentos do job, os removidos inclusive: a âncora do agrupamento
  // novo é um da versão do mesmo mês, como na errata (decisão 162).
  const { data: gruposDoJob, error: gruposErr } = await supabase
    .from("jobs_grupos")
    .select("id, mes_id, grupo_versao_id, mes:versoes_orcamento_meses!mes_id(mes)")
    .eq("job_id", jobId)
    .eq("tenant_id", tenantId)
    .returns<Array<{ id: string; mes_id: string | null; grupo_versao_id: string; mes: { mes: string } | null }>>();
  if (gruposErr || !gruposDoJob) {
    return { ok: false, message: "Não foi possível ler os agrupamentos do job." };
  }
  const grupos: Array<{ chave: string; nome: string; ancora: string }> = [];
  for (const g of gruposNovos) {
    const doMes = gruposDoJob.find((x) => (x.mes_id ?? null) === (g.mes_id ?? null));
    if (!doMes) return { ok: false, message: "O mês do agrupamento novo não é deste job." };
    if (!g.nome) return { ok: false, message: "O agrupamento novo precisa de um nome." };
    grupos.push({ chave: g.chave, nome: g.nome, ancora: doMes.grupo_versao_id });
  }

  // Decisão 335 (18/12/2026): o envio para faturamento NÃO trava a linha
  // vermelha nova. Ela nasce com orçado e planejado zerados e não muda a
  // nota; depois do envio é a única edição da planilha (não há errata). Até
  // aqui ela seguia a porta da errata (envio único e, no mensal, o mês do
  // agrupamento) — o GP do job enviado ficava sem ter onde pedir o custo
  // que apareceu depois. O pagamento atrasado (decisão 259) já passava.
  //
  // Só o AR fica de fora depois do envio: o cliente reembolsa o repasse pela
  // nota, e a nota já está fechada — o mesmo motivo da 259 no job faturado.
  if (!liberadoParaAtrasados && vermelhas.some((v) => v.tipo_custo === "AR")) {
    // Decisão 300: o modelo efetivo — a Mídia na tradicional também é mensal.
    const modelo = modeloDoOrcamentoEmbutido(
      (job as {
        versao?: { orcamento?: { planilha_midia?: string | null; categoria?: { modelo_planilha?: string } | null } | null };
      }).versao?.orcamento,
    );
    let arDepoisDoEnvio = false;
    if (modelo === "mensal") {
      let enviados: Set<string>;
      try {
        enviados = await mesesEnviadosDoJob(supabase, jobId, tenantId);
      } catch {
        return {
          ok: false,
          message: "Não foi possível conferir os meses enviados para faturamento. Tente de novo.",
        };
      }
      // O mês de cada agrupamento: o do job, ou o do novo pelo mês escolhido.
      const mesDoId = new Map(
        gruposDoJob
          .filter((g) => g.mes_id && g.mes)
          .map((g) => [g.mes_id as string, String(g.mes!.mes).slice(0, 10)]),
      );
      const mesDoGrupo = new Map<string, string | null>([
        ...gruposDoJob.map((g) => [g.id, g.mes_id ? (mesDoId.get(g.mes_id) ?? null) : null] as const),
        ...gruposNovos.map((g) => [g.chave, g.mes_id ? (mesDoId.get(g.mes_id) ?? null) : null] as const),
      ]);
      arDepoisDoEnvio = vermelhas.some((v) => {
        const mes = mesDoGrupo.get(v.grupo_id) ?? null;
        return v.tipo_custo === "AR" && mes !== null && enviados.has(mes);
      });
    } else {
      arDepoisDoEnvio = (await jobJaEnviadoParaFaturamento(supabase, jobId, tenantId)) === "envio";
    }
    if (arDepoisDoEnvio) return { ok: false, message: MSG_AR_DEPOIS_DO_ENVIO };
  }

  const { data, error } = await supabase.rpc("adicionar_linhas_vermelhas_do_job", {
    p_job_id: jobId,
    p_linhas: { grupos, linhas: vermelhas },
  });
  if (error || !data) {
    console.error("[linha_vermelha.gravar]", error?.message);
    const doBanco = error?.code === "P0001" && error.message ? ` ${error.message}` : "";
    return { ok: false, message: `Não foi possível salvar a linha vermelha, e nada foi gravado.${doBanco}` };
  }
  const { grupos: idsDosGrupos = {}, ...ids } = data as Record<string, string> & {
    grupos?: Record<string, string>;
  };

  await logAuditEvent({
    acao: "job.linha_vermelha_criada",
    tenantId,
    entidadeTipo: "job",
    entidadeId: jobId,
    metadata: {
      linhas: vermelhas.map((v) => ({ id: ids[v.chave] ?? null, item: v.item, tipo_custo: v.tipo_custo })),
      grupos_novos: grupos.map((g) => ({ id: idsDosGrupos[g.chave] ?? null, nome: g.nome })),
    },
  });
  return { ok: true, ids, idsDosGrupos };
}

/** Tira do pedido as linhas vermelhas novas e as grava (decisão 226). O que
 *  volta é a errata sem elas — com a vermelha que estava na nova ordem já
 *  pelo id — e as chaves `nova:N` que entraram. Sem o resto, recusa: o
 *  rascunho só de linha vermelha se salva por `salvarLinhasVermelhas`. */
async function separarEGravarVermelhas(
  session: Sessao,
  jobId: string,
  pedido: ConteudoValidado,
): Promise<{ ok: true; dados: ConteudoValidado; vermelhasGravadas: string[] } | Err> {
  const { conteudo, vermelhas, grupos } = separarLinhasVermelhas(pedido);
  if (vermelhas.length === 0) return { ok: true, dados: pedido, vermelhasGravadas: [] };
  if (!sobraErrata(conteudo)) {
    return {
      ok: false,
      message: "Só há linha vermelha nesta edição: ela não é errata. Use “Salvar linha vermelha”.",
    };
  }
  const gravadas = await gravarLinhasVermelhas(session, jobId, vermelhas, grupos);
  if (!gravadas.ok) return gravadas;
  revalidatePath(`/jobs/${jobId}`);
  return {
    ok: true,
    dados: trocarMarcadores(conteudo, gravadas.ids, gravadas.idsDosGrupos),
    vermelhasGravadas: vermelhas.map((v) => v.chave),
  };
}

/**
 * Salva só linhas vermelhas (decisão 226): o rascunho da planilha em que
 * nada mais mudou. Sem descrição e sem pop-up — o "Salvar linha vermelha"
 * da barra grava direto. Administrador, GP e produtor.
 */
export async function salvarLinhasVermelhas(
  jobId: string,
  payload: z.input<typeof conteudoSchema>,
): Promise<{ ok: true; vermelhasGravadas: string[] } | Err> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "jobs.preparar_errata");
  if (!gate.ok) return gate;
  const supabase = createClient();
  const travaMidia = await travaDoJobDeMidia(supabase, session.activeTenant.id, jobId, "errata");
  if (travaMidia) return { ok: false, message: travaMidia };

  const parsed = conteudoSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const { conteudo, vermelhas, grupos } = separarLinhasVermelhas(parsed.data);
  if (vermelhas.length === 0) return { ok: false, message: "Nenhuma linha vermelha informada." };
  if (sobraErrata(conteudo)) {
    return {
      ok: false,
      message: "Além da linha vermelha, a planilha tem mudanças que são errata. Confirme pela errata.",
    };
  }
  const gravadas = await gravarLinhasVermelhas(session, jobId, vermelhas, grupos);
  if (!gravadas.ok) return gravadas;

  revalidatePath(`/jobs/${jobId}`);
  revalidatePath(`/financeiro/jobs/${jobId}`);
  return { ok: true, vermelhasGravadas: vermelhas.map((v) => v.chave) };
}

/** "2 linhas alteradas · 1 linha nova · 1 item movido" — o mesmo texto do
 *  rascunho da tela, com a organização (decisão 162) depois dos valores. */
function resumoDasMudancas(
  mudancas: Mudanca[],
  estrutura: MudancaDeEstrutura[],
  /** Decisão 233: a errata mexe nos parâmetros do job. */
  comParametros = false,
): string {
  const conta = (a: ErrataAcao) => mudancas.filter((m) => m.acao === a).length;
  const partes: string[] = [];
  const alt = conta("alterada");
  const nov = conta("nova");
  const can = conta("cancelada");
  if (alt) partes.push(`${alt} ${alt === 1 ? "linha alterada" : "linhas alteradas"}`);
  if (nov) partes.push(`${nov} ${nov === 1 ? "linha nova" : "linhas novas"}`);
  if (can) partes.push(`${can} ${can === 1 ? "linha cancelada" : "linhas canceladas"}`);
  partes.push(...resumoDaEstrutura(estrutura));
  if (comParametros) partes.push("parâmetros do job alterados");
  return partes.join(" · ");
}

type Sessao = Awaited<ReturnType<typeof requireSession>>;

interface ErrataMontada {
  ok: true;
  /** O `p` de `registrar_errata_do_job`, sem a errata pronta. */
  p: Record<string, unknown>;
  mudancas: Mudanca[];
  /** O que a errata muda na organização da planilha (decisão 162). */
  estrutura: MudancaDeEstrutura[];
  antes: ReturnType<typeof totaisDoFinanceiro>;
  depois: ReturnType<typeof totaisDoFinanceiro>;
  perderamBv: Mudanca[];
  devolveAoMural: boolean;
  /** Decisão 233: o de → para dos parâmetros do job, quando a errata mexe
   *  neles. */
  parametros: { de: ParametrosDoJobGravados; para: ParametrosDoJobGravados; campos: string[] } | null;
  /** Decisão 252: as PPs geradas das linhas renomeadas. O "Item" delas vem
   *  da linha, e o PDF é refeito depois que a errata é registrada. */
  ppsParaRefazer: string[];
  /** Decisão 359: as linhas como a errata as deixa (as novas com a chave
   *  `nova-K`) e a base da conta — o save da mesma edição parte daqui. */
  itensDepois: LinhaDoEspelho[];
  baseDepois: BaseDosEspelhos;
}

/**
 * Confere e monta a errata, sem gravar nada (decisão 159): todas as travas
 * e a conta de antes e depois que `registrarErrata` fazia antes de chamar o
 * banco. A errata pronta para envio passa pelo mesmo caminho, para o
 * produtor saber na hora que uma linha não entra.
 *
 * `acaoTentada` é o que a auditoria de `acao_negada` registra quando o job
 * não aceita errata.
 */
async function montarErrata(
  session: Sessao,
  jobId: string,
  conteudo: ConteudoValidado,
  descricao: string,
  acaoTentada: "job.errata_registrada" | "job.errata_pronta_salva",
): Promise<ErrataMontada | Err> {
  const supabase = createClient();
  const { alteracoes, novas } = conteudo;
  // `remocoes` é de aba aberta antes da decisão 151: vale como cancelamento.
  const cancelamentos = Array.from(
    new Set([...conteudo.cancelamentos, ...conteudo.remocoes]),
  );

  // A errata pode só organizar a planilha (decisão 162).
  const est = conteudo.estrutura ?? null;
  const pediuOrganizacao =
    est !== null &&
    (est.grupos_novos.length > 0 ||
      est.grupos_renomeados.length > 0 ||
      est.itens_renomeados.length > 0 ||
      est.ordem !== null);
  // Decisão 233: ou só os parâmetros do job — se mudaram mesmo, a conferência
  // fica mais abaixo.
  const pediuParametros = conteudo.parametros != null;
  if (
    alteracoes.length + novas.length + cancelamentos.length === 0 &&
    !pediuOrganizacao &&
    !pediuParametros
  ) {
    return { ok: false, message: "Nenhuma alteração informada." };
  }
  // Decisão 219: os meses do trimestre que esta errata inclui no job.
  const mesesNovos = conteudo.meses_novos ?? [];

  // ---- Gate: job existe, do tenant, e em status editável ----
  const { data: job, error: jobErr } = await supabase
    .from("jobs")
    .select(
      "id, tenant_id, status, versao_orcamento_aprovada_id, projeto_id, orcamento_id, data_abertura_financeiro, abertura_em_revisao, faturamento_previsto",
    )
    .eq("id", jobId)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();

  if (jobErr || !job) return { ok: false, message: "Job não encontrado." };

  // Errata continua exigindo o job ABERTO, mesmo agora que a planilha
  // aparece na pré-abertura (17/08/2026): mexer no orçado antes de o
  // financeiro conferir o job é justamente o que a abertura protege.
  if (!jobAceitaAcoesPlanilha(job.status as JobStatus)) {
    await logAuditEvent({
      acao: "acao_negada",
      tenantId: session.activeTenant.id,
      entidadeTipo: "job",
      entidadeId: jobId,
      metadata: {
        acao_tentada: acaoTentada,
        motivo: "status_bloqueia_edicao",
        status_atual: job.status,
      },
    });
    return {
      ok: false,
      message:
        "O orçado só pode ser alterado com o job em 'Aberto' ou 'Em produção'.",
    };
  }

  // Permissão por papel fica liberada nesta fase, por decisão do time
  // (04/08/2026). O gate de status acima continua valendo pra todo mundo.

  // ---- Percentuais vêm da versão aprovada, que não muda por errata ----
  // (ou dos parâmetros do job, quando o financeiro os alterou — decisão 224)
  const { data: parametrosDoJob } = await supabase
    .from("jobs_parametros")
    .select(
      "percentual_honorarios, percentual_imposto, percentual_int_taxes, int_transaction_costs, moeda_estrangeira, cambio_compra, cambio_cotacao, cambio_venda, cambio_data, percentual_veiculo, base_honorarios",
    )
    .eq("job_id", jobId)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();
  const { data: versaoAprovada, error: versaoErr } = await supabase
    .from("versoes_orcamento")
    // Os quatro últimos são da cadeia internacional (decisão 072): a
    // errata GRAVA faturamento e valor do job, então errar aqui é erro no
    // banco, não na tela.
    //
    // ⚠️ O embed do orçamento PRECISA da dica `!orcamento_id`: há duas FKs
    // entre `versoes_orcamento` e `orcamentos` (a `orcamento_id` e a
    // `orcamentos.versao_aprovada_id`). Sem a dica o PostgREST recusa a
    // consulta por ambiguidade, e toda errata saía com "Versão aprovada do
    // job não encontrada" — de 11/09 a 14/09/2026.
    .select(
      // O serviço vem junto para saber se o job é Interno (decisão 105):
      // ali o planejado acompanha o orçado. Dica `!servico_id` obrigatória
      // — `orcamentos` tem duas FKs para `categorias_dominio`.
      "id, percentual_honorarios, percentual_imposto, percentual_int_taxes, int_transaction_costs, moeda_estrangeira, cambio_compra, orcamento:orcamentos!orcamento_id(planilha_midia, categoria:categorias_dominio!categoria_id(modelo_planilha), servico:categorias_dominio!servico_id(investimento_interno))",
    )
    .eq("id", job.versao_orcamento_aprovada_id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle();

  if (versaoErr || !versaoAprovada) {
    return { ok: false, message: "Versão aprovada do job não encontrada." };
  }
  const versaoDeHoje = comParametrosDoJob(versaoAprovada, parametrosDoJob as any);
  // Decisão 287: o modelo efetivo do orçamento.
  const modeloDoJob: CategoriaModeloPlanilha = modeloDoOrcamentoEmbutido(
    (versaoDeHoje as { orcamento?: { planilha_midia?: string | null; categoria?: { modelo_planilha?: string } } })
      .orcamento,
  );

  // ---- Decisão 233: os parâmetros do job pela errata ----
  // A trava é a da errata: depois do envio para faturamento (no mensal, de
  // qualquer mês — os parâmetros mexem em todos), só o financeiro muda. A
  // Mídia Off não tem errata. O banco confere de novo
  // (`gravar_parametros_da_errata`), inclusive que o "de" é o de hoje.
  let parametros: ErrataMontada["parametros"] = null;
  if (conteudo.parametros) {
    const [atuaisRes, enviosRes, novoRes] = await Promise.all([
      supabase
        .from("vw_parametros_do_job")
        .select(SELECT_VW_PARAMETROS_DO_JOB)
        .eq("job_id", jobId)
        .eq("tenant_id", session.activeTenant.id)
        .maybeSingle(),
      supabase
        .from("jobs_envio_faturamento")
        .select("id", { count: "exact", head: true })
        .eq("job_id", jobId)
        .eq("tenant_id", session.activeTenant.id)
        .is("rejeitado_em", null), // ADR 295: envio rejeitado não trava a errata
      // Decisão 265: a nota do Novo faturamento trava como o envio.
      supabase.rpc("novo_faturamento_do_job", { p_job_id: jobId }),
    ]);
    if (atuaisRes.error || !atuaisRes.data || enviosRes.error || novoRes.error) {
      console.error(
        "[errata.parametros]",
        atuaisRes.error?.message ?? enviosRes.error?.message ?? novoRes.error?.message,
      );
      return { ok: false, message: "Não foi possível ler os parâmetros do job agora. Tente de novo." };
    }
    const pedido = parametrosDoPedido(
      parametrosAtuaisDe(atuaisRes.data as Record<string, unknown>),
      conteudo.parametros,
      modeloDoJob,
    );
    if (!pedido.ok) return pedido;
    parametros = pedido.parametros;
    if (parametros && (enviosRes.count ?? 0) > 0) {
      return { ok: false, message: MENSAGEM_PARAMETROS_DEPOIS_DO_ENVIO };
    }
    if (parametros && ((novoRes.data ?? []) as unknown[]).length > 0) {
      return { ok: false, message: MENSAGEM_PARAMETROS_DEPOIS_DO_NOVO_FATURAMENTO };
    }
  }
  if (
    alteracoes.length + novas.length + cancelamentos.length === 0 &&
    !pediuOrganizacao &&
    !parametros
  ) {
    return { ok: false, message: "Nenhuma alteração informada." };
  }

  // Com os parâmetros da errata, a conta inteira (o efeito de cada linha, o
  // "depois") é feita com eles.
  const versao = parametros ? { ...versaoDeHoje, ...parametros.para } : versaoDeHoje;

  const pctHonorarios = Number(versao.percentual_honorarios ?? 0);
  const pctImposto = Number(versao.percentual_imposto ?? 0);
  // Quem decide a cadeia é a categoria do ORÇAMENTO (decisão 072).
  const planilha = configDaPlanilha(modeloDoJob, versao as never);
  // Serviço Interno (decisão 105) e planilha tradicional da mídia (decisão
  // 287): o planejado acompanha o orçado.
  const interno =
    (versao as { orcamento?: { servico?: { investimento_interno?: boolean } | null } })
      .orcamento?.servico?.investimento_interno === true ||
    (versao as { orcamento?: { planilha_midia?: string | null } }).orcamento?.planilha_midia === "tradicional";

  // Depois do envio o valor da nota está congelado: mexer no orçado agora
  // faria a nota sair por um número que não é mais o do job (27/08/2026).
  // No modelo mensal (decisão 078) a porta fecha por MÊS — a conferência
  // fica mais abaixo, quando os grupos das linhas já estão lidos.
  //
  // Decisão 279: a nota do Novo faturamento (decisão 256) deixou de ser
  // trava dura — ela vira trava POR VALOR, mais abaixo, depois da conta do
  // depois. Assim o padrão do cliente que deposita conforme precisa
  // (financeiro emite NF parcial a cada depósito, trimestre fecha depois)
  // segue ajustável enquanto o valor do job não cair abaixo do já emitido.
  // O envio da produção (`porta === "envio"`) continua definitivo: pela
  // regra do Tiago (31/08/2026) a nota não muda. Desde a decisão 337
  // (21/12/2026) a errata volta depois dele com custo orçado, faturamento
  // previsto e valor do job iguais no centavo. A 359 (24/12/2026) liberou
  // tudo o mais — item novo, cancelar, tipo, nomes, agrupamentos e ordem —,
  // e a única condição que ficou é essa. A conferência dos números fica
  // mais abaixo, depois da conta do depois.
  //
  // Revisão da 337 (Tiago, 21/12/2026): o Novo faturamento do job inteiro
  // (porta "financeiro") que já COBRE o faturamento previsto — a soma das
  // notas emitidas, sem as canceladas, igual ou maior, sem tolerância —
  // fecha o job como o envio: só remanejamento. Abaixo do previsto é
  // faturamento parcial e segue a trava por valor da 279. A diferença de
  // centavos se ajusta na planilha antes de faturar.
  const mensal = planilha.modeloPlanilha === "mensal";
  let portaDoFinanceiro = false;
  let depoisDoEnvio = false;
  let fechado = JOB_ENVIADO;
  if (!mensal) {
    const porta = await jobJaEnviadoParaFaturamento(supabase, jobId, session.activeTenant.id);
    depoisDoEnvio = porta === "envio";
    if (porta === "financeiro") {
      const somaDasNotas = await somaDasNotasEmitidasDoJob(session.activeTenant.id, jobId);
      const previsto = Number((job as { faturamento_previsto?: number | string | null }).faturamento_previsto ?? 0);
      if (somaDasNotas > 0.005 && dinheiro(somaDasNotas) >= dinheiro(previsto)) {
        depoisDoEnvio = true;
        fechado = JOB_FATURADO;
      } else {
        portaDoFinanceiro = true;
      }
    }
  }
  // ---- Estado atual do orçado do job ----
  // Três leituras independentes: as linhas com tudo que a errata mexe, a
  // base dos espelhos (os números do financeiro, decisão 099) e os pedidos
  // de save que prendem linha — aguardando, ou recusado não retirado.
  const [itensRes, baseRes, pedidosRes] = await Promise.all([
    supabase
      .from("jobs_itens_orcado")
      .select(
        "id, item_versao_id, item, grupo_id, job_grupo_id, ordem, tipo_custo, linha_vermelha, " +
          "valor_unitario_orcado, quantidade_orcada, dias_meses_orcado, total_orcado, " +
          "valor_unitario_planejado, quantidade_planejada, dias_meses_planejado, total_planejado, " +
          "em_save, save_consumido, cancelada_em",
      )
      .eq("job_id", jobId)
      .eq("tenant_id", session.activeTenant.id),
    lerBaseDosEspelhos(supabase, session.activeTenant.id, jobId),
    supabase
      .from("saves_aprovacoes")
      .select("job_item_orcado_id, situacao")
      .eq("job_id", jobId)
      .eq("tenant_id", session.activeTenant.id)
      .in("situacao", ["aguardando", "recusado"]),
  ]);
  const { data: itensAtuais, error: itensErr } = itensRes;

  if (itensErr || !itensAtuais) {
    return { ok: false, message: "Não foi possível ler o orçado do job." };
  }
  if (!baseRes.ok) return { ok: false, message: baseRes.message };
  const base = baseRes.base;
  if (pedidosRes.error) {
    // Sem saber quais linhas têm pedido, a trava de save não teria como
    // valer: melhor parar do que deixar passar.
    console.error("[errata.pedidos_save]", pedidosRes.error.message);
    return { ok: false, message: "Não foi possível ler os pedidos de save do job." };
  }
  const pedidoQuePrende = new Map<string, PedidoQuePrende>();
  for (const p of (pedidosRes.data ?? []) as {
    job_item_orcado_id: string | null;
    situacao: PedidoQuePrende;
  }[]) {
    if (!p.job_item_orcado_id) continue;
    // O aguardando fala primeiro: é ele que a produção resolve cancelando.
    if (pedidoQuePrende.get(p.job_item_orcado_id) !== "aguardando") {
      pedidoQuePrende.set(p.job_item_orcado_id, p.situacao);
    }
  }

  const porId = new Map(itensAtuais.map((i: any) => [i.id as string, i]));

  // Os agrupamentos do JOB (decisão 162), inclusive os que saíram em
  // erratas anteriores — a âncora deles serve ao agrupamento novo do mês.
  // O nome que entra congelado no histórico é o do job, já com o que esta
  // errata renomeia.
  const { data: gruposDoJob, error: gruposErr } = await supabase
    .from("jobs_grupos")
    .select("id, nome, mes_id, grupo_versao_id, ordem, removido_em")
    .eq("job_id", jobId)
    .eq("tenant_id", session.activeTenant.id)
    .order("ordem", { ascending: true })
    .returns<GrupoDoJobLido[]>();
  if (gruposErr || !gruposDoJob) {
    return { ok: false, message: "Não foi possível ler os agrupamentos do job." };
  }
  // ---- Decisão 219: o mês que faltou no trimestre ----
  // Só no Fee e no Always On, só mês do trimestre do job que ele ainda não
  // tem. O banco confere de novo (e cria o mês na versão aprovada).
  if (mesesNovos.length > 0) {
    if (!mensal) {
      return { ok: false, message: "Só o job de Fee ou Always On ganha mês pela errata." };
    }
    const { data: mesesDaVersao, error: mesesErr } = await supabase
      .from("versoes_orcamento_meses")
      .select("mes")
      .eq("versao_orcamento_id", job.versao_orcamento_aprovada_id)
      .eq("tenant_id", session.activeTenant.id);
    if (mesesErr || !mesesDaVersao || mesesDaVersao.length === 0) {
      return { ok: false, message: "Não foi possível ler os meses do job. Tente de novo." };
    }
    const jaTem = new Set(mesesDaVersao.map((m) => String(m.mes).slice(0, 10)));
    const doTrimestre = new Set(
      mesesDoTrimestre(trimestreDe(String(mesesDaVersao[0].mes).slice(0, 10))),
    );
    const vistas = new Set<string>();
    for (const m of mesesNovos) {
      if (m.chave !== `mes-novo:${m.mes.slice(0, 7)}` || vistas.has(m.chave)) {
        return { ok: false, message: "A lista de meses novos veio errada. Recarregue a página." };
      }
      vistas.add(m.chave);
      if (jaTem.has(m.mes)) {
        return { ok: false, message: `${capitalizar(nomeDoMes(m.mes))} já está no job. Recarregue a página.` };
      }
      if (!doTrimestre.has(m.mes)) {
        return {
          ok: false,
          message: "O mês novo precisa ser do mesmo trimestre do job: cada job de Fee ou Always On é um trimestre.",
        };
      }
    }
  }

  // ---- Decisão 252: os itens renomeados ----
  // O nome muda só na linha de pé, fora do save e sem PP que já chegou ao
  // financeiro. A PP só gerada passa: ela lê o item da linha, e o PDF dela
  // é refeito depois do registro (`ppsParaRefazer`). O banco confere de novo.
  const nomeNovoDaLinha = new Map<string, string>();
  const ppsParaRefazer: string[] = [];
  for (const r of est?.itens_renomeados ?? []) {
    const atual = porId.get(r.item_id);
    if (!atual || nomeNovoDaLinha.has(r.item_id)) {
      return { ok: false, message: "Um dos itens renomeados não pertence a este job. Recarregue a página." };
    }
    if (atual.cancelada_em) {
      return { ok: false, message: `"${atual.item}" foi cancelada numa errata anterior e não muda de nome.` };
    }
    if (atual.em_save === true || Number(atual.save_consumido ?? 0) > 0 || pedidoQuePrende.has(atual.id)) {
      return {
        ok: false,
        message: `"${atual.item}" está no save e não entra em errata. Resolva o save antes, pelo pop-up da coluna Save.`,
      };
    }
    nomeNovoDaLinha.set(r.item_id, r.nome.trim());
  }
  if (nomeNovoDaLinha.size > 0) {
    const { data: realizados, error: realizadosErr } = await supabase
      .from("jobs_itens_realizado")
      .select("id, job_item_orcado_id")
      .eq("job_id", jobId)
      .eq("tenant_id", session.activeTenant.id)
      .in("job_item_orcado_id", [...nomeNovoDaLinha.keys()]);
    if (realizadosErr) {
      console.error("[errata.renomear.realizados]", realizadosErr.message);
      return { ok: false, message: "Não foi possível conferir as PPs dos itens renomeados. Tente de novo." };
    }
    const linhaDoRealizado = new Map((realizados ?? []).map((r) => [r.id as string, r.job_item_orcado_id as string]));
    if (linhaDoRealizado.size > 0) {
      const { data: pps, error: ppsErr } = await supabase
        .from("pedidos_compra")
        .select("id, codigo, status, item_realizado_id")
        .eq("job_id", jobId)
        .eq("tenant_id", session.activeTenant.id)
        .in("item_realizado_id", [...linhaDoRealizado.keys()])
        .neq("status", "cancelada");
      if (ppsErr) {
        console.error("[errata.renomear.pps]", ppsErr.message);
        return { ok: false, message: "Não foi possível conferir as PPs dos itens renomeados. Tente de novo." };
      }
      const enviadasPorLinha = new Map<string, string[]>();
      for (const pp of (pps ?? []) as Array<{ id: string; codigo: string; status: PPStatus; item_realizado_id: string }>) {
        const linha = linhaDoRealizado.get(pp.item_realizado_id);
        if (!linha) continue;
        if (ppChegouAoFinanceiro(pp.status)) {
          enviadasPorLinha.set(linha, [...(enviadasPorLinha.get(linha) ?? []), pp.codigo]);
        } else if (pp.status === "gerada") {
          ppsParaRefazer.push(pp.id);
        }
      }
      for (const [linha, codigos] of enviadasPorLinha) {
        const nome = porId.get(linha)?.item ?? "o item";
        return {
          ok: false,
          message: `"${nome}" já tem PP enviada ao financeiro (${codigos.join(", ")}): o nome dele não muda pela errata.`,
        };
      }
    }
  }

  const organizacao = montarOrganizacao(
    gruposDoJob,
    (itensAtuais as any[]).map((i) => ({
      id: i.id as string,
      job_grupo_id: i.job_grupo_id as string,
      item: i.item as string,
      ordem: Number(i.ordem ?? 0),
    })),
    novas.map((n) => ({ grupo_id: n.grupo_id, item: n.item })),
    est,
    new Set(mesesNovos.map((m) => m.chave)),
  );
  if (!organizacao.ok) return organizacao;
  /** O nome final do agrupamento em que a linha termina. */
  const nomeFinalDaLinha = (id: string, grupoAtual: string) =>
    organizacao.nomeDe(organizacao.grupoFinalDaLinha(id) ?? grupoAtual) ?? "—";

  // Modelo mensal (decisão 078): o mês já enviado para faturamento aceita a
  // errata desde a decisão 337, e tudo o que ela faz desde a 359 — valores,
  // item novo, cancelamento e organização —, com os números do MÊS fechando
  // iguais. A conferência fica mais abaixo, depois da conta do depois. Os
  // outros meses seguem editáveis como sempre.
  /** Decisão 337: a linha de mês enviado (id → mês) e os meses remanejados. */
  const mesEnviadoDaLinha = new Map<string, string>();
  const mesesRemanejados = new Set<string>();
  if (mensal) {
    let enviados: Set<string>;
    try {
      enviados = await mesesEnviadosDoJob(supabase, jobId, session.activeTenant.id);
    } catch {
      return {
        ok: false,
        message: "Não foi possível conferir os meses enviados para faturamento. Tente de novo.",
      };
    }
    if (enviados.size > 0) {
      const { data: mesesDaVersao } = await supabase
        .from("versoes_orcamento_meses")
        .select("id, mes")
        .eq("versao_orcamento_id", job.versao_orcamento_aprovada_id)
        .eq("tenant_id", session.activeTenant.id);
      const mesDoId = new Map(
        (mesesDaVersao ?? []).map((m: any) => [m.id as string, m.mes as string]),
      );
      // O mês pelo agrupamento do JOB (o mesmo da âncora na versão), que
      // também cobre o agrupamento criado nesta errata.
      const mesEnviadoDe = (grupoDoJob: string | undefined) => {
        const mesId = grupoDoJob ? organizacao.mesDe(grupoDoJob) : null;
        const mes = mesId ? (mesDoId.get(mesId) ?? null) : null;
        return mes && enviados.has(mes) ? mes : null;
      };
      const tocar = (grupoDoJob: string | undefined) => {
        const mes = mesEnviadoDe(grupoDoJob);
        if (mes) mesesRemanejados.add(mes);
      };
      for (const linha of (itensAtuais as any[]) ?? []) {
        const mes = mesEnviadoDe(linha.job_grupo_id as string);
        if (mes) mesEnviadoDaLinha.set(linha.id as string, mes);
      }
      for (const alt of alteracoes) {
        const mes = mesEnviadoDaLinha.get(alt.job_item_orcado_id);
        if (mes) mesesRemanejados.add(mes);
      }
      for (const id of cancelamentos) tocar(porId.get(id)?.job_grupo_id);
      // A linha nova entra na conta do mês com a chave que ela tem no
      // "depois" (`nova-K`). Linha não muda de mês, então vale o agrupamento
      // em que ela nasceu.
      novas.forEach((nova, k) => {
        const mes = mesEnviadoDe(nova.grupo_id);
        if (!mes) return;
        mesEnviadoDaLinha.set(`nova-${k}`, mes);
        mesesRemanejados.add(mes);
      });
      for (const g of organizacao.gruposTocados) tocar(g);
    }
  }

  const efeitoDe = (
    de: { total: number; tipoCusto: TipoCusto },
    para: { total: number; tipoCusto: TipoCusto },
  ) =>
    calcularEfeitoDaMudanca(
      de,
      para,
      pctHonorarios,
      pctImposto,
      planilha.internacional,
    );

  const mudancas: Mudanca[] = [];

  // ---- 1. Correções em linha que já existe ----
  for (const alt of alteracoes) {
    const atual = porId.get(alt.job_item_orcado_id);
    if (!atual) {
      return {
        ok: false,
        message: "Um dos itens alterados não pertence a este job.",
      };
    }

    // Linha cancelada (decisão 151) não se corrige: o banco recusaria, e a
    // mensagem dele não diria qual linha.
    if (atual.cancelada_em) {
      return {
        ok: false,
        message: `"${atual.item}" foi cancelada numa errata anterior e não pode ser corrigida.`,
      };
    }

    // A linha vermelha não tem orçado para corrigir — o banco recusaria
    // (`chk_jio_linha_vermelha_zerada`), e a mensagem dele não ajudaria.
    if (atual.linha_vermelha === true && alt.valor_unitario !== 0) {
      return {
        ok: false,
        message: `"${atual.item}" é uma linha vermelha: ela não tem orçado, só recebe realizado por Pedido de Produção.`,
      };
    }

    const unitarioDe = Number(atual.valor_unitario_orcado ?? 0);
    const qtdDe = Number(atual.quantidade_orcada ?? 1);
    const dmDe = Number(atual.dias_meses_orcado ?? 1);
    const tipoDe = atual.tipo_custo as TipoCusto;

    const orcadoMudou =
      alt.valor_unitario !== unitarioDe ||
      alt.quantidade !== qtdDe ||
      alt.dias_meses !== dmDe;
    const planAtual: Trio = {
      unit: Number(atual.valor_unitario_planejado ?? 0),
      qtd: Number(atual.quantidade_planejada ?? 0),
      dm: Number(atual.dias_meses_planejado ?? 0),
    };
    const planPara = planejadoDaErrata(
      {
        vermelha: atual.linha_vermelha === true,
        emSave: atual.em_save === true,
        interno,
        nova: false,
      },
      { unit: alt.valor_unitario, qtd: alt.quantidade, dm: alt.dias_meses },
      planejadoInformado(alt),
      planAtual,
    );
    // O planejado também é errata desde 15/10/2026.
    const planejadoMudou =
      planPara.unit !== planAtual.unit || planPara.qtd !== planAtual.qtd || planPara.dm !== planAtual.dm;
    const mudou = orcadoMudou || planejadoMudou || alt.tipo_custo !== tipoDe;
    if (!mudou) continue;

    const totalAntes = Number(atual.total_orcado ?? 0);
    const totalDepois = totalDe(
      alt.valor_unitario,
      alt.quantidade,
      alt.dias_meses,
    );

    mudancas.push({
      acao: "alterada",
      copiaId: atual.id,
      // Decisão 252: o nome com que a linha fica.
      itemNome: nomeNovoDaLinha.get(atual.id) ?? atual.item,
      grupoId: atual.grupo_id,
      grupoDoJob: atual.job_grupo_id,
      grupoNome: nomeFinalDaLinha(atual.id, atual.job_grupo_id),
      linhaVermelha: atual.linha_vermelha === true,
      tipoDe,
      tipoPara: alt.tipo_custo,
      unitarioDe,
      unitarioPara: alt.valor_unitario,
      qtdDe,
      qtdPara: alt.quantidade,
      dmDe,
      dmPara: alt.dias_meses,
      totalDe: totalAntes,
      totalPara: totalDepois,
      planUnitDe: planAtual.unit,
      planUnitPara: planPara.unit,
      planQtdDe: planAtual.qtd,
      planQtdPara: planPara.qtd,
      planDmDe: planAtual.dm,
      planDmPara: planPara.dm,
      planTotalDe: Number(atual.total_planejado ?? 0),
      planTotalPara: totalDe(planPara.unit, planPara.qtd, planPara.dm),
      // Os DOIS efeitos: mudar o tipo pode mexer num sem mexer no outro
      // (A · Direto -> A · Repasse move só o faturamento previsto).
      efeito: efeitoDe(
        { total: totalAntes, tipoCusto: tipoDe },
        { total: totalDepois, tipoCusto: alt.tipo_custo },
      ),
    });
  }

  // ---- 2. Cancelamentos (decisão 151) ----
  // A linha fica na planilha com o orçado e, desde 15/10/2026, o planejado
  // zerados.
  // As travas são as que a remoção tinha — PP no histórico, BV lançado e
  // save —, com nome de gente na mensagem.
  if (cancelamentos.length > 0) {
    const bloqueio = await barrarCancelamento(
      jobId,
      session.activeTenant.id,
      cancelamentos,
      porId,
      pedidoQuePrende,
    );
    if (bloqueio) return { ok: false, message: bloqueio };

    for (const id of cancelamentos) {
      const atual = porId.get(id);
      if (!atual) {
        return {
          ok: false,
          message: "Uma das linhas canceladas não pertence a este job.",
        };
      }
      if (atual.cancelada_em) {
        return {
          ok: false,
          message: `"${atual.item}" já foi cancelada numa errata anterior.`,
        };
      }
      const tipo = atual.tipo_custo as TipoCusto;
      const totalAntes = Number(atual.total_orcado ?? 0);
      const planUnit = Number(atual.valor_unitario_planejado ?? 0);
      const planQtd = Number(atual.quantidade_planejada ?? 0);
      const planDm = Number(atual.dias_meses_planejado ?? 0);
      const planTotal = Number(atual.total_planejado ?? 0);
      const qtd = Number(atual.quantidade_orcada ?? 1);
      const dm = Number(atual.dias_meses_orcado ?? 1);

      mudancas.push({
        acao: "cancelada",
        copiaId: atual.id,
        itemNome: atual.item,
        grupoId: atual.grupo_id,
        grupoDoJob: atual.job_grupo_id,
        grupoNome: nomeFinalDaLinha(atual.id, atual.job_grupo_id),
        linhaVermelha: atual.linha_vermelha === true,
        tipoDe: tipo,
        tipoPara: tipo,
        // O unitário vai a zero; QT e D/M ficam como estavam.
        unitarioDe: Number(atual.valor_unitario_orcado ?? 0),
        unitarioPara: 0,
        qtdDe: qtd,
        qtdPara: qtd,
        dmDe: dm,
        dmPara: dm,
        totalDe: totalAntes,
        totalPara: 0,
        // O planejado vai a zero junto (15/10/2026): o R$ Unit.; QT e D/M
        // ficam, como no orçado.
        planUnitDe: planUnit,
        planUnitPara: 0,
        planQtdDe: planQtd,
        planQtdPara: planQtd,
        planDmDe: planDm,
        planDmPara: planDm,
        planTotalDe: planTotal,
        planTotalPara: 0,
        efeito: efeitoDe(
          { total: totalAntes, tipoCusto: tipo },
          { total: 0, tipoCusto: tipo },
        ),
      });
    }
  }

  // ---- 3. Linhas novas ----
  for (const [k, nova] of novas.entries()) {
    // O agrupamento do job (ou o novo desta errata) já foi conferido em
    // `montarOrganizacao`; a âncora na versão vai para o histórico.
    const ancora = organizacao.ancoraDe(nova.grupo_id);
    if (!ancora) {
      return {
        ok: false,
        message: "Uma das linhas novas aponta para um agrupamento que não é deste job.",
      };
    }
    const grupoDaNova = organizacao.grupoFinalDaLinha(`nova:${k + 1}`) ?? nova.grupo_id;

    // A vermelha é zerada por definição, e o banco cobra isso. Zerar aqui
    // evita que um payload adulterado passe um orçado pela porta dos
    // fundos e leve um erro cru de constraint para a tela.
    const unit = nova.linha_vermelha ? 0 : nova.valor_unitario;
    const qtd = nova.linha_vermelha ? 1 : nova.quantidade;
    const dm = nova.linha_vermelha ? 1 : nova.dias_meses;
    const total = totalDe(unit, qtd, dm);
    // O planejado que a errata informou (15/10/2026).
    const plan = planejadoDaErrata(
      { vermelha: nova.linha_vermelha, emSave: false, interno, nova: true },
      { unit, qtd, dm },
      planejadoInformado(nova),
      { unit: 0, qtd: 0, dm: 0 },
    );

    mudancas.push({
      acao: "nova",
      copiaId: null,
      itemNome: nova.item,
      grupoId: organizacao.ancoraDe(grupoDaNova) ?? ancora,
      grupoDoJob: grupoDaNova,
      grupoNome: organizacao.nomeDe(grupoDaNova) ?? "—",
      linhaVermelha: nova.linha_vermelha,
      tipoDe: nova.tipo_custo,
      tipoPara: nova.tipo_custo,
      unitarioDe: 0,
      unitarioPara: unit,
      qtdDe: 0,
      qtdPara: qtd,
      dmDe: 0,
      dmPara: dm,
      totalDe: 0,
      totalPara: total,
      planUnitDe: 0,
      planUnitPara: plan.unit,
      planQtdDe: 0,
      planQtdPara: plan.qtd,
      planDmDe: 0,
      planDmPara: plan.dm,
      planTotalDe: 0,
      planTotalPara: totalDe(plan.unit, plan.qtd, plan.dm),
      efeito: efeitoDe(
        { total: 0, tipoCusto: nova.tipo_custo },
        { total, tipoCusto: nova.tipo_custo },
      ),
    });
  }

  // A errata que só organiza a planilha não muda valor (decisão 162). A que
  // só muda os parâmetros do job, sim (decisão 233).
  if (mudancas.length === 0 && organizacao.lista.length === 0 && !parametros) {
    return { ok: false, message: "Nenhuma alteração informada." };
  }

  // ---- Trava de linha com save (decisão 099, §15) ----
  // Antes de qualquer gravação: a errata é o primeiro insert lá embaixo.
  const alteradas = mudancas.filter((m) => m.acao === "alterada");
  if (alteradas.length > 0) {
    const bloqueioSave = barrarLinhaComSave(
      alteradas.map((m) => m.copiaId ?? ""),
      porId,
      pedidoQuePrende,
      "errata",
    );
    if (bloqueioSave) return { ok: false, message: bloqueioSave };
  }

  // ---- Linha com PP: a regra do Comitê (decisão 238) ----
  // A errata altera a linha com PP, mas não deixa o orçado abaixo das PPs
  // com a regra ligada, e o tipo só troca entre os que geram PP. Era a
  // trava da 040 §1, que recusava qualquer correção na linha.
  if (alteradas.length > 0) {
    const bloqueio = await barrarErrataEmLinhaComPP(
      session.activeTenant.id,
      alteradas,
    );
    if (bloqueio) return { ok: false, message: bloqueio };

    // ---- Trava do A · Repasse já concluído (decisão 062) ----
    const bloqueioAR = await barrarARConcluido(
      jobId,
      session.activeTenant.id,
      alteradas.map((m) => ({
        copiaId: m.copiaId ?? "",
        itemNome: m.itemNome,
      })),
    );
    if (bloqueioAR) return { ok: false, message: bloqueioAR };
  }

  // ---- Trava de troca de tipo: BV já confirmado ----
  // É a troca de tipo que faz BV e PP trocarem de lugar na calha, e ela
  // não pode passar por cima de dinheiro que já foi ao financeiro (o BV
  // confirmado). A PP não é caso daqui: a trava acima deixa o tipo da linha
  // com PP trocar só entre os que geram PP (decisão 238).
  const trocasDeTipo = mudancas.filter(
    (m) => m.acao === "alterada" && m.tipoDe !== m.tipoPara,
  );
  if (trocasDeTipo.length > 0) {
    const bloqueio = await barrarTrocaDeTipo(
      jobId,
      session.activeTenant.id,
      trocasDeTipo.map((m) => ({
        copiaId: m.copiaId ?? "",
        itemNome: m.itemNome,
      })),
    );
    if (bloqueio) return { ok: false, message: bloqueio };
  }

  // ---- Totais antes e depois, como o FINANCEIRO vê (decisão 099) ----
  // Os mesmos números que vão para os espelhos do job (`jobs.valor_total`,
  // `faturamento_previsto`, `faturamento_save_previsto`) e para o
  // antes → depois da errata, que o financeiro lê na revisão da abertura.
  // Pedido de save que ainda aguarda fica de fora dos dois lados: ele só
  // entra nos números do financeiro na aprovação. Uma conta só para todo
  // escritor dos espelhos (`lib/data/espelhos-do-job.ts`).
  const antes = totaisDoFinanceiro(base.itens, base);

  const alteradasPorId = new Map(
    mudancas.filter((m) => m.acao === "alterada").map((m) => [m.copiaId, m]),
  );
  // A cancelada continua na conta, com o orçado zerado (decisão 151).
  const canceladasIds = new Set(
    mudancas.filter((m) => m.acao === "cancelada").map((m) => m.copiaId),
  );

  const depoisItens: LinhaDoEspelho[] = [
    ...base.itens
      .map((i) => {
        if (canceladasIds.has(i.id)) {
          return { ...i, total_orcado: 0, valor_unitario_orcado: 0 };
        }
        const m = alteradasPorId.get(i.id);
        return m
          ? {
              ...i,
              tipo_custo: m.tipoPara,
              total_orcado: m.totalPara,
              valor_unitario_orcado: m.unitarioPara,
            }
          : i;
      }),
    // A linha nova entra na conta do "depois" sem existir ainda no banco:
    // é ela que faz o pop-up mostrar o mesmo número que a planilha vai
    // mostrar depois de confirmar. O id provisório não casa com pedido
    // nenhum.
    ...mudancas
      .filter((m) => m.acao === "nova")
      .map((m, k) => ({
        id: `nova-${k}`,
        item: m.itemNome,
        grupo_id: m.grupoId,
        tipo_custo: m.tipoPara,
        total_orcado: m.totalPara,
        valor_unitario_orcado: m.unitarioPara,
        em_save: false,
        save_consumido: 0,
        // A errata não mexe no job da mídia (`travaDoJobDeMidia`).
        conta_midia: null,
        percentual_retido: null,
      })),
  ];
  // Decisão 233: o "depois" com os parâmetros da errata.
  const baseDepois = parametros
    ? {
        ...base,
        percentualHonorarios: pctHonorarios,
        percentualImposto: pctImposto,
        internacional: planilha.internacional,
      }
    : base;
  const depois = totaisDoFinanceiro(depoisItens, baseDepois);
  const espelhos = espelhosDe(depois);

  // Decisão 337 + ADR 349 no mensal: o mês enviado aceita remanejamento de
  // valor e, desde a 359, o resto da errata. A conferência por mês
  // depende da origem da trava:
  //  - Mês já faturado em NF emitida (envio virou NF ou NF do Novo
  //    faturamento): ADR 349 — por VALOR. O faturamento do mês depois
  //    precisa ser ≥ soma das NFs emitidas naquele mês. Mês pode crescer;
  //    só é recusado se o mês cai abaixo do já cobrado em NF.
  //  - Mês enviado mas SEM NF ainda (envio na mão do financeiro, pendente
  //    de emissão): ADR 337 — por EQUALITY. Custo, faturamento e valor do
  //    mês fecham iguais ao antes, para o envio não divergir da planilha
  //    antes do financeiro emitir a NF.
  if (mesesRemanejados.size > 0) {
    let notasPorMes: Map<string, number>;
    try {
      notasPorMes = await notasEmitidasPorMesDoJob(session.activeTenant.id, jobId);
    } catch {
      return {
        ok: false,
        message: "Não foi possível conferir as NFs por mês deste job. Tente de novo.",
      };
    }
    const mudou = (a: number, b: number) => dinheiro(a) !== dinheiro(b);
    for (const mes of [...mesesRemanejados].sort()) {
      const doMes = (i: { id: string }) => mesEnviadoDaLinha.get(i.id) === mes;
      const d = totaisDoFinanceiro(depoisItens.filter(doMes), baseDepois);
      const nf = notasPorMes.get(mes) ?? 0;
      if (nf > 0.005) {
        // ADR 349: mês com NF emitida — trava por valor.
        if (dinheiro(d.faturamentoPrevisto) < nf - 0.005) {
          return {
            ok: false,
            message: mensagemValorDoMesAbaixoDaNota(
              "errata",
              nomeDoMes(mes),
              formatCurrency(dinheiro(d.faturamentoPrevisto)),
              formatCurrency(nf),
            ),
          };
        }
      } else {
        // ADR 337: envio enviado sem NF ainda — equality dos três números.
        const a = totaisDoFinanceiro(base.itens.filter(doMes), base);
        if (
          mudou(a.subtotalGeral, d.subtotalGeral) ||
          mudou(a.faturamentoPrevisto, d.faturamentoPrevisto) ||
          mudou(a.valorJob, d.valorJob)
        ) {
          return {
            ok: false,
            message: mensagemDoRemanejamentoDoMes(
              nomeDoMes(mes),
              formatCurrency(a.subtotalGeral),
              formatCurrency(d.subtotalGeral),
              dinheiro(a.subtotalGeral) === dinheiro(d.subtotalGeral),
            ),
          };
        }
      }
    }
  }

  // Decisões 337 e 359: depois do envio, os três números fecham iguais no
  // centavo. É a única trava: linha, tipo e organização mudam livres.
  if (depoisDoEnvio) {
    const mudou = (a: number, b: number) => dinheiro(a) !== dinheiro(b);
    if (
      mudou(antes.subtotalGeral, depois.subtotalGeral) ||
      mudou(antes.faturamentoPrevisto, depois.faturamentoPrevisto) ||
      mudou(antes.valorJob, depois.valorJob)
    ) {
      return {
        ok: false,
        message: mensagemDoRemanejamento(
          fechado,
          formatCurrency(antes.subtotalGeral),
          formatCurrency(depois.subtotalGeral),
          dinheiro(antes.subtotalGeral) === dinheiro(depois.subtotalGeral),
        ),
      };
    }
  }

  // Decisão 279: trava por valor da NF do Novo faturamento. Com a porta do
  // financeiro aberta (nota parcial), a errata segue desde que o valor do
  // job não caia abaixo da soma já emitida em NF. Soma lida pela esteira
  // (`somaDasNotasEmitidasDoJob`), que já exclui NF cancelada.
  if (portaDoFinanceiro) {
    const somaDasNotas = await somaDasNotasEmitidasDoJob(session.activeTenant.id, jobId);
    if (somaDasNotas > 0.005 && depois.valorJob < somaDasNotas - 0.005) {
      return {
        ok: false,
        message: mensagemValorAbaixoDasNotas(
          "errata",
          formatCurrency(depois.valorJob),
          formatCurrency(somaDasNotas),
        ),
      };
    }
  }

  // Decisão 219: o mês novo entra com ao menos uma linha. A tela já não
  // manda o mês deixado vazio; o banco confere de novo.
  for (const m of mesesNovos) {
    const temLinha = novas.some(
      (n, k) => organizacao.mesDe(organizacao.grupoFinalDaLinha(`nova:${k + 1}`) ?? n.grupo_id) === m.chave,
    );
    if (!temLinha) {
      return {
        ok: false,
        message: `${capitalizar(nomeDoMes(m.mes))} veio sem linha. Inclua ao menos um item nele ou tire o mês.`,
      };
    }
  }

  // ---- O pacote de `registrar_errata_do_job` (24/09/2026) ----
  //
  // Montado aqui e gravado por `registrarErrata` (decisão 159: a errata
  // pronta passa pelas mesmas travas e não grava nada disto).
  //
  // `registrar_errata_do_job` faz as gravações que esta action fazia uma a
  // uma, na mesma ordem — a errata, as linhas novas com a âncora de
  // realizado, os itens da errata, as alteradas, as canceladas, o BV "a
  // negociar" que perdeu a razão de existir e, por fim, os números do job
  // com a revisão da abertura —, mas numa transação: ou tudo, ou nada.
  // Antes, uma falha no meio deixava o histórico dizendo que a linha mudou
  // sem ela ter mudado. A função roda como o usuário: valem as mesmas
  // policies e as travas de banco (save, linha vermelha…).
  //
  // A ordem das linhas novas continua sendo decidida aqui: a última do
  // agrupamento + 1, uma a uma. Quando a errata reorganiza a planilha
  // (decisão 162), a sequência inteira vem em `estrutura.ordem` e vale por
  // cima disto. O agrupamento é o do JOB, ou a chave de um novo.
  const ordemPorGrupo = new Map<string, number>();
  for (const i of itensAtuais as any[]) {
    const atual = ordemPorGrupo.get(i.job_grupo_id) ?? 0;
    ordemPorGrupo.set(i.job_grupo_id, Math.max(atual, Number(i.ordem ?? 0)));
  }
  const chaveDaNova = new Map<Mudanca, string>();
  const linhasNovas = mudancas
    .filter((x) => x.acao === "nova")
    .map((m, k) => {
      const grupoId = m.grupoDoJob as string;
      const ordem = (ordemPorGrupo.get(grupoId) ?? 0) + 1;
      ordemPorGrupo.set(grupoId, ordem);
      const chave = `nova-${k}`;
      chaveDaNova.set(m, chave);
      return {
        chave,
        grupo_id: grupoId,
        ordem,
        item: m.itemNome,
        tipo_custo: m.tipoPara,
        // Sem contrapartida na versão: é o que define a linha de errata.
        linha_vermelha: m.linhaVermelha,
        valor_unitario_orcado: m.unitarioPara,
        quantidade_orcada: m.qtdPara,
        dias_meses_orcado: m.dmPara,
        // O informado (15/10/2026). Na vermelha o banco cobra o zero em
        // `chk_jio_linha_vermelha_zerada`; no Interno o trigger o iguala ao
        // orçado.
        valor_unitario_planejado: m.planUnitPara,
        quantidade_planejada: m.planQtdPara,
        dias_meses_planejado: m.planDmPara,
      };
    });

  // Item que sai de A/D deixa de ter comissão a negociar: o BV "a
  // negociar" é cancelado junto — os travados já foram barrados lá em
  // cima. Ir de A para D não cancela: em D o cliente também paga o
  // fornecedor direto e o BV continua válido.
  const perderamBv = mudancas.filter(
    (m) =>
      m.acao === "alterada" && aceitaBV(m.tipoDe) && !aceitaBV(m.tipoPara),
  );

  // A errata devolve o job ao mural de abertura só quando o financeiro JÁ
  // abriu: numa errata anterior à abertura não há nada a revisar — o job
  // ainda está na fila de abertura normal. "Desde" é a PRIMEIRA errata
  // ainda não revisada (decisão do Tiago, 14/09/2026); a função cuida disso.
  const devolveAoMural = job.data_abertura_financeiro !== null;

  return {
    ok: true,
    p: {
      errata: {
        // A "Descrição da errata" do pop-up mora em `titulo`: é a coluna
        // que o histórico e o chat já liam.
        titulo: descricao,
        com_importacao: conteudo.com_importacao,
        // Duas casas em tudo que é dinheiro: `jobs.valor_total` e
        // `valor_job_abertura` também são gravados assim, e sem isso o
        // card de Erratas mostra o mesmo delta com 1 centavo de diferença.
        custo_orcado_antes: dinheiro(antes.subtotalGeral),
        custo_orcado_depois: dinheiro(depois.subtotalGeral),
        valor_job_antes: dinheiro(antes.valorJob),
        valor_job_depois: dinheiro(depois.valorJob),
        faturamento_previsto_antes: dinheiro(antes.faturamentoPrevisto),
        faturamento_previsto_depois: dinheiro(depois.faturamentoPrevisto),
      },
      novas: linhasNovas,
      itens: mudancas.map((m) => ({
        // A linha nova ganha id dentro da função; o item da errata aponta
        // para ela pela chave. A cancelada continua existindo, então o
        // item aponta para ela como na correção.
        ...(m.acao === "nova"
          ? { chave_nova: chaveDaNova.get(m) }
          : { job_item_orcado_id: m.copiaId }),
        acao: m.acao,
        linha_vermelha: m.linhaVermelha,
        grupo_id: m.grupoId,
        item_nome: m.itemNome,
        grupo_nome: m.grupoNome,
        tipo_custo_de: m.tipoDe,
        tipo_custo_para: m.tipoPara,
        valor_unitario_de: m.unitarioDe,
        valor_unitario_para: m.unitarioPara,
        quantidade_de: m.qtdDe,
        quantidade_para: m.qtdPara,
        dias_meses_de: m.dmDe,
        dias_meses_para: m.dmPara,
        total_de: dinheiro(m.totalDe),
        total_para: dinheiro(m.totalPara),
        valor_unitario_planejado_de: m.planUnitDe,
        valor_unitario_planejado_para: m.planUnitPara,
        quantidade_planejada_de: m.planQtdDe,
        quantidade_planejada_para: m.planQtdPara,
        dias_meses_planejado_de: m.planDmDe,
        dias_meses_planejado_para: m.planDmPara,
        total_planejado_de: dinheiro(m.planTotalDe),
        total_planejado_para: dinheiro(m.planTotalPara),
        efeito_valor_job: dinheiro(m.efeito.valorJob),
        efeito_faturamento_previsto: dinheiro(m.efeito.faturamentoPrevisto),
      })),
      alteradas: mudancas
        .filter((m) => m.acao === "alterada")
        .map((m) => ({
          id: m.copiaId,
          tipo_custo: m.tipoPara,
          valor_unitario_orcado: m.unitarioPara,
          quantidade_orcada: m.qtdPara,
          dias_meses_orcado: m.dmPara,
          // O planejado como a errata o deixa (15/10/2026); o trigger tem a
          // última palavra em save e no Interno.
          valor_unitario_planejado: m.planUnitPara,
          quantidade_planejada: m.planQtdPara,
          dias_meses_planejado: m.planDmPara,
        })),
      // Decisão 151: a linha não sai mais — a função zera o unitário do
      // orçado e, desde 15/10/2026, o do planejado, grava a marca de
      // cancelada e dá as PPs dela por concluídas. As situações travadas
      // (PP, BV, save) foram barradas lá em cima.
      canceladas: mudancas
        .filter((m) => m.acao === "cancelada")
        .map((m) => m.copiaId),
      bv_cancelar: perderamBv.map((m) => m.copiaId),
      // `jobs.valor_total` é o Valor do Job; os dois números acompanham
      // o orçado e precisam andar juntos, senão a listagem mostra um par
      // que não fecha com a planilha do job.
      espelhos,
      devolve_ao_mural: devolveAoMural,
      // A organização da planilha (decisão 162): renomeados, novos, a
      // sequência das linhas e os agrupamentos que ficaram vazios. `null`
      // quando a errata não mexe nela.
      estrutura: organizacao.paraFuncao,
      // Decisão 219: os meses que a função cria na versão aprovada.
      meses_novos: mesesNovos.map((m) => ({ chave: m.chave, mes: m.mes })),
      // Decisão 233: a função grava o `para` em `jobs_parametros` e o par
      // na errata. Ausente quando a errata não mexe neles.
      // Os rótulos ficam congelados como o pop-up os mostrou, como os nomes
      // da organização (162): o financeiro e o histórico leem daqui.
      ...(parametros
        ? {
            parametros: {
              de: parametros.de,
              para: parametros.para,
              campos: camposDaAlteracao(parametros.de, parametros.para, modeloDoJob),
            },
          }
        : {}),
    },
    mudancas,
    estrutura: organizacao.lista,
    antes,
    depois,
    perderamBv,
    devolveAoMural,
    parametros,
    ppsParaRefazer,
    itensDepois: depoisItens,
    baseDepois,
  };
}

function capitalizar(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ---- A organização da planilha (decisão 162) ------------------------------

interface GrupoDoJobLido {
  id: string;
  nome: string;
  mes_id: string | null;
  grupo_versao_id: string;
  ordem: number;
  removido_em: string | null;
}

interface LinhaDoJobLida {
  id: string;
  job_grupo_id: string;
  item: string;
  ordem: number;
}

type EstruturaPedida = NonNullable<ConteudoValidado["estrutura"]>;

/** O pacote de `registrar_errata_do_job` para a organização. */
interface EstruturaParaFuncao {
  grupos_renomeados: Array<{ id: string; nome: string }>;
  grupos_novos: Array<{ chave: string; nome: string; ancora: string }>;
  ordem: Array<
    { id: string; grupo: string; ordem: number } | { chave_nova: string; grupo: string; ordem: number }
  > | null;
  grupos_removidos: string[];
  /** Decisão 252: id da linha e o nome com que ela fica. */
  itens_renomeados: Array<{ id: string; nome: string }>;
  resumo: MudancaDeEstrutura[];
}

type OrganizacaoMontada =
  | Err
  | {
      ok: true;
      /** O que muda, como o pop-up e o histórico mostram. */
      lista: MudancaDeEstrutura[];
      /** O nome final do agrupamento (id do job ou chave nova). */
      nomeDe: (ref: string) => string | undefined;
      /** A âncora na versão de um agrupamento (id do job ou chave nova). */
      ancoraDe: (ref: string) => string | undefined;
      /** O mês de um agrupamento (id do job ou chave nova). */
      mesDe: (ref: string) => string | null;
      /** O agrupamento do job em que a linha termina. */
      grupoFinalDaLinha: (id: string) => string | undefined;
      /** Os agrupamentos que a organização toca — no mensal, o mês deles
       *  não pode estar enviado para faturamento. */
      gruposTocados: string[];
      paraFuncao: EstruturaParaFuncao | null;
    };

/**
 * Confere e monta a organização que a errata pede, contra o job como ele
 * está no banco (decisão 162). A regra do que muda e de quem sai é a mesma
 * da tela (`lib/calculos/organizacao-errata`). O servidor decide sozinho os
 * agrupamentos que saem: os que ficaram vazios nesta errata.
 *
 * `novas` são as linhas novas do pedido, na ordem: a N-ésima é `nova:N` na
 * sequência que vem da tela.
 */
function montarOrganizacao(
  grupos: GrupoDoJobLido[],
  linhas: LinhaDoJobLida[],
  novas: Array<{ grupo_id: string; item: string }>,
  est: EstruturaPedida | null | undefined,
  /** Decisão 219: as chaves dos meses novos desta errata. O agrupamento
   *  novo de um deles leva a chave no lugar da âncora: a âncora nasce na
   *  versão dentro de `registrar_errata_do_job`. */
  mesesNovos: Set<string>,
): OrganizacaoMontada {
  const vivos = grupos.filter((g) => g.removido_em === null);
  const vivoPorId = new Map(vivos.map((g) => [g.id, g]));

  // ---- Renomeados ----
  const renomes = new Map<string, string>();
  for (const r of est?.grupos_renomeados ?? []) {
    if (!vivoPorId.has(r.grupo_id)) {
      return { ok: false, message: "Um dos agrupamentos renomeados não é deste job. Recarregue a página." };
    }
    renomes.set(r.grupo_id, r.nome.trim());
  }

  // ---- Novos: a âncora é um agrupamento da versão do mesmo mês ----
  const novosGrupos: Array<{ chave: string; nome: string; mesId: string | null; ancora: string }> = [];
  for (const n of est?.grupos_novos ?? []) {
    if (novosGrupos.some((x) => x.chave === n.chave)) {
      return { ok: false, message: "A lista de agrupamentos novos veio repetida. Recarregue a página." };
    }
    if (n.mes_id !== null && mesesNovos.has(n.mes_id)) {
      novosGrupos.push({ chave: n.chave, nome: n.nome.trim(), mesId: n.mes_id, ancora: n.mes_id });
      continue;
    }
    const doMes = grupos.find((g) => (g.mes_id ?? null) === (n.mes_id ?? null));
    if (!doMes) {
      return { ok: false, message: "O mês do agrupamento novo não é deste job." };
    }
    novosGrupos.push({
      chave: n.chave,
      nome: n.nome.trim(),
      mesId: n.mes_id ?? null,
      ancora: doMes.grupo_versao_id,
    });
  }

  const finais: GrupoDaOrganizacao[] = [
    ...vivos.map((g) => ({ id: g.id, nome: renomes.get(g.id) ?? g.nome, mesId: g.mes_id ?? null })),
    ...novosGrupos.map((n) => ({ id: n.chave, nome: n.nome, mesId: n.mesId })),
  ];
  const finalPorRef = new Map(finais.map((g) => [g.id, g]));
  for (const g of finais) {
    if (!renomes.has(g.id) && vivoPorId.has(g.id)) continue;
    const erro = erroDoNomeDoGrupo(g.nome, g.mesId, finais, g.id);
    if (erro) return { ok: false, message: `${erro} (${g.nome.trim() || "sem nome"})` };
  }

  // ---- Antes: a planilha como está, na ordem da tela ----
  const posDoGrupo = new Map(vivos.map((g, k) => [g.id, k]));
  const linhasAntes = [...linhas].sort(
    (a, b) =>
      (posDoGrupo.get(a.job_grupo_id) ?? 1e9) - (posDoGrupo.get(b.job_grupo_id) ?? 1e9) ||
      a.ordem - b.ordem ||
      a.id.localeCompare(b.id),
  );
  const antes: Organizacao = {
    grupos: vivos.map((g) => ({ id: g.id, nome: g.nome, mesId: g.mes_id ?? null })),
    linhas: linhasAntes.map((l) => ({ id: l.id, grupoId: l.job_grupo_id, item: l.item })),
  };

  // As linhas novas: `nova:N` e o agrupamento onde nasceram.
  const novasNoGrupo = new Map<string, string>();
  for (const [k, n] of novas.entries()) {
    if (!finalPorRef.has(n.grupo_id)) {
      return { ok: false, message: "Uma das linhas novas aponta para um agrupamento que não é deste job." };
    }
    novasNoGrupo.set(`nova:${k + 1}`, n.grupo_id);
  }
  const itemDaNova = (chave: string) => novas[Number(chave.slice("nova:".length)) - 1]?.item ?? "";

  // ---- Depois ----
  let linhasDepois: Organizacao["linhas"];
  const grupoAntes = new Map(linhasAntes.map((l) => [l.id, l.job_grupo_id]));
  const nomeDaLinha = new Map(linhasAntes.map((l) => [l.id, l.item]));
  if (est?.ordem) {
    const vistos = new Set<string>();
    linhasDepois = [];
    for (const o of est.ordem) {
      if (vistos.has(o.item)) {
        return { ok: false, message: "A nova ordem repete uma linha. Recarregue a página." };
      }
      vistos.add(o.item);
      const destino = finalPorRef.get(o.grupo);
      if (!destino) {
        return { ok: false, message: "Uma linha foi levada para um agrupamento que não é deste job." };
      }
      const nova = novasNoGrupo.get(o.item);
      if (nova !== undefined) {
        if (nova !== o.grupo) {
          return { ok: false, message: "Uma linha nova veio em dois agrupamentos. Recarregue a página." };
        }
        linhasDepois.push({ id: o.item, grupoId: o.grupo, item: itemDaNova(o.item) });
        continue;
      }
      const de = grupoAntes.get(o.item);
      if (de === undefined) {
        return { ok: false, message: "A nova ordem tem uma linha que não é deste job. Recarregue a página." };
      }
      if ((vivoPorId.get(de)?.mes_id ?? null) !== destino.mesId) {
        return { ok: false, message: "Uma linha não muda de mês: leve-a para um agrupamento do mesmo mês." };
      }
      linhasDepois.push({ id: o.item, grupoId: o.grupo, item: nomeDaLinha.get(o.item) ?? "" });
    }
    if (vistos.size !== linhasAntes.length + novas.length) {
      return { ok: false, message: "A nova ordem deixou linhas de fora. Recarregue a página." };
    }
  } else {
    // Sem nova ordem: cada linha fica onde está, e a nova vai para o fim
    // do agrupamento dela.
    linhasDepois = finais.flatMap((g) => [
      ...antes.linhas.filter((l) => l.grupoId === g.id),
      ...[...novasNoGrupo.entries()]
        .filter(([, grupo]) => grupo === g.id)
        .map(([chave]) => ({ id: chave, grupoId: g.id, item: itemDaNova(chave) })),
    ]);
  }
  // Decisão 252: o nome novo das linhas que já existiam.
  const renomesDeItem = new Map(
    (est?.itens_renomeados ?? []).map((r) => [r.item_id, r.nome.trim()] as const),
  );
  if (renomesDeItem.size > 0) {
    linhasDepois = linhasDepois.map((l) =>
      renomesDeItem.has(l.id) ? { ...l, item: renomesDeItem.get(l.id)! } : l,
    );
  }
  const depois: Organizacao = { grupos: finais, linhas: linhasDepois };

  const saem = new Set(gruposQueSaem(antes, depois));
  const lista = mudancasDeEstrutura(antes, depois, novasNoGrupo);
  const grupoFinal = new Map(linhasDepois.map((l) => [l.id, l.grupoId]));

  const tocados = new Set<string>();
  for (const m of lista) {
    if (m.tipo === "item_movido") {
      const de = grupoAntes.get(m.chave);
      if (de) tocados.add(de);
      const para = grupoFinal.get(m.chave);
      if (para) tocados.add(para);
    } else if (m.tipo === "ordem") {
      tocados.add(m.chave.slice("ordem:".length));
    } else if (m.tipo === "item_renomeado") {
      // O mês da linha renomeada (decisão 252), pelo agrupamento dela.
      const g = grupoFinal.get(m.chave) ?? grupoAntes.get(m.chave);
      if (g) tocados.add(g);
    } else {
      tocados.add(m.chave);
    }
  }

  const ancoraPorRef = new Map<string, string>([
    ...vivos.map((g): [string, string] => [g.id, g.grupo_versao_id]),
    ...novosGrupos.map((n): [string, string] => [n.chave, n.ancora]),
  ]);

  let paraFuncao: EstruturaParaFuncao | null = null;
  if (lista.length > 0) {
    // A sequência inteira, numerada 1..N grupo por grupo, como a versão.
    const posFinal = new Map(finais.map((g, k) => [g.id, k]));
    const sequencia = linhasDepois
      .map((l, k) => ({ l, k }))
      .sort((a, b) => (posFinal.get(a.l.grupoId) ?? 0) - (posFinal.get(b.l.grupoId) ?? 0) || a.k - b.k)
      .map(({ l }) => l);
    const mexeuNaOrdem = lista.some((m) => m.tipo === "item_movido" || m.tipo === "ordem");
    paraFuncao = {
      grupos_renomeados: [...renomes.entries()]
        .filter(([id, nome]) => vivoPorId.get(id)?.nome.trim() !== nome)
        .map(([id, nome]) => ({ id, nome })),
      grupos_novos: novosGrupos
        .filter((n) => !saem.has(n.chave))
        .map((n) => ({ chave: n.chave, nome: n.nome, ancora: n.ancora })),
      ordem: mexeuNaOrdem
        ? sequencia.map((l, k) =>
            novasNoGrupo.has(l.id)
              ? {
                  chave_nova: `nova-${Number(l.id.slice("nova:".length)) - 1}`,
                  grupo: l.grupoId,
                  ordem: k + 1,
                }
              : { id: l.id, grupo: l.grupoId, ordem: k + 1 },
          )
        : null,
      grupos_removidos: [...saem].filter((id) => vivoPorId.has(id)),
      itens_renomeados: lista.flatMap((m) =>
        m.tipo === "item_renomeado" ? [{ id: m.chave, nome: m.para }] : [],
      ),
      resumo: lista,
    };
  }

  return {
    ok: true,
    lista,
    nomeDe: (ref) => finalPorRef.get(ref)?.nome.trim(),
    ancoraDe: (ref) => ancoraPorRef.get(ref),
    mesDe: (ref) => finalPorRef.get(ref)?.mesId ?? vivoPorId.get(ref)?.mes_id ?? null,
    grupoFinalDaLinha: (id) => grupoFinal.get(id),
    gruposTocados: [...tocados],
    paraFuncao,
  };
}

/**
 * Barra o cancelamento de linha que já virou documento ou dinheiro.
 *
 * Até a decisão 151 (07/10/2026) a errata apagava a linha, e estas eram as
 * travas da remoção — as FKs discordavam entre si (`pedidos_compra` é
 * `on delete restrict`, `saves_consumos` é `on delete cascade`). O
 * cancelamento não apaga nada, mas herdou as mesmas travas de propósito:
 * a regra de quem pode sair da conta não mudou, só o jeito de sair.
 *
 * Retorna a mensagem de bloqueio, ou null quando o cancelamento pode seguir.
 */
async function barrarCancelamento(
  jobId: string,
  tenantId: string,
  copiaIds: string[],
  porId: Map<string, any>,
  pedidosDeSave: Map<string, PedidoQuePrende>,
): Promise<string | null> {
  const supabase = createClient();
  const nome = (id: string) => porId.get(id)?.item ?? "a linha";

  // 1. Save: é dinheiro do cliente, e o cascade o devolveria sem aviso.
  //    Desde a decisão 099 (22/09/2026) o pedido aguardando e o recusado
  //    ainda não retirado também prendem a linha: o pedido é histórico e
  //    ficaria apontando para uma linha que sumiu.
  const bloqueioSave = barrarLinhaComSave(copiaIds, porId, pedidosDeSave, "cancelamento");
  if (bloqueioSave) return bloqueioSave;

  const { data: realizados } = await supabase
    .from("jobs_itens_realizado")
    .select("id, job_item_orcado_id")
    .eq("job_id", jobId)
    .eq("tenant_id", tenantId)
    .in("job_item_orcado_id", copiaIds);

  const copiaPorRealizado = new Map(
    (realizados ?? []).map((r: any) => [
      r.id as string,
      r.job_item_orcado_id as string,
    ]),
  );

  const [ppsRes, bvsRes, socioRes] = await Promise.all([
    copiaPorRealizado.size > 0
      // A PP cancelada não impede (Tiago, 29/10/2026, nota na decisão
      // 151): desde a 151 a errata CANCELA a linha em vez de apagá-la, e a
      // PP cancelada continua apontando para ela no histórico. O motivo de
      // antes — a FK `on delete restrict` — era da remoção.
      ? supabase
          .from("pedidos_compra")
          .select("codigo, status, item_realizado_id")
          .eq("job_id", jobId)
          .eq("tenant_id", tenantId)
          .neq("status", "cancelada")
          .in("item_realizado_id", Array.from(copiaPorRealizado.keys()))
      : Promise.resolve({ data: [] as any[], error: null }),
    supabase
      .from("itens_bv")
      .select("job_item_orcado_id, situacao")
      .eq("tenant_id", tenantId)
      .in("job_item_orcado_id", copiaIds)
      .neq("situacao", "cancelado"),
    // Decisão 236: o custo pago pelo sócio é realizado como a PP — a linha
    // cancelada sairia da conta com ele dentro.
    copiaPorRealizado.size > 0
      ? supabase
          .from("jobs_custos_do_socio")
          .select("socio, item_realizado_id")
          .eq("job_id", jobId)
          .eq("tenant_id", tenantId)
          .in("item_realizado_id", Array.from(copiaPorRealizado.keys()))
          .limit(1)
      : Promise.resolve({ data: [] as any[], error: null }),
  ]);

  const pp = (ppsRes.data ?? [])[0] as
    | { codigo: string; status: string; item_realizado_id: string }
    | undefined;
  if (pp) {
    const copiaId = copiaPorRealizado.get(pp.item_realizado_id) ?? "";
    return `"${nome(copiaId)}" tem o Pedido de Produção ${pp.codigo}. Uma linha com PP só pode ser cancelada com todas as PPs dela canceladas.`;
  }

  const doSocio = (socioRes.data ?? [])[0] as
    | { socio: string; item_realizado_id: string }
    | undefined;
  if (doSocio) {
    const copiaId = copiaPorRealizado.get(doSocio.item_realizado_id) ?? "";
    return `"${nome(copiaId)}" tem custo pago pela ${doSocio.socio}. Exclua o custo no painel do item antes de cancelar a linha.`;
  }

  const bv = (bvsRes.data ?? [])[0] as
    | { job_item_orcado_id: string; situacao: string }
    | undefined;
  if (bv) {
    return `"${nome(bv.job_item_orcado_id)}" tem BV lançado. Cancele o BV antes de cancelar a linha.`;
  }

  return null;
}
