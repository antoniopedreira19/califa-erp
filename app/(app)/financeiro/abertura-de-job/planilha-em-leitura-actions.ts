"use server";

/**
 * A Planilha Interna de um job, em leitura, para os pop-ups da abertura
 * (revisão da decisão 155, 19/10/2026): a do próprio job ("Visualizar
 * planilha interna"), a do job de origem de um consumo e a de cada job que
 * consome o crédito deste. Só roda quando alguém abre o pop-up. Até
 * 19/10/2026 a página montava a planilha de cada origem junto com o
 * formulário (`planilha-da-origem.tsx`, por streaming); com a lista
 * "Consumido por" seriam N planilhas carregadas a cada visita ao job.
 *
 * Mesma trava da página da abertura e da do job no financeiro:
 * administrador ou financeiro. A RLS de cada tabela decide o resto, pelo
 * cliente do usuário (`carregarDetalheDoJob`).
 *
 * Decisão 288 (30/11/2026): o Faturamento do Contas a Receber abre a mesma
 * planilha com o "Editar planilha" do financeiro ligado
 * (`lerPlanilhaParaFaturar`), e o ajuste ao valor a faturar acha a linha e
 * o R$ unitário (`sugerirAjusteAoValor`).
 */

import { COMITE_DA_PP_SEM_ACAO } from "@/lib/data/comite";
import type { ComponentProps } from "react";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { carregarDetalheDoJob } from "@/app/(app)/jobs/[jobId]/carregar-detalhe";
import type { JobRealizadoSection } from "@/app/(app)/jobs/[jobId]/realizado/job-realizado-section";
import { preverAlteracaoComRevisao } from "@/app/(app)/jobs/[jobId]/realizado/actions-alteracao-financeiro";
import { createClient } from "@/lib/supabase/server";
import { pode } from "@/lib/permissoes";
import { parametrosGravadosDe } from "@/lib/data/parametros-do-job";
import { FATURAMENTO_VAZIO, faturamentoPorJob } from "@/lib/data/faturamento-por-job";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import {
  edicaoDoFinanceiroDoJob,
  edicaoDosParametrosDoJob,
  jobTemNotaEmitida,
} from "../jobs/[jobId]/edicao-do-financeiro";
import { previsoesGravadas } from "./consumo";

/** As props da planilha, menos as que o pop-up decide no navegador. */
export type PlanilhaEmLeitura = Omit<
  ComponentProps<typeof JobRealizadoSection>,
  "destacarItens" | "linhasDaRevisao" | "resultadoInicial"
>;

export type ResultadoDaPlanilha =
  | { ok: true; props: PlanilhaEmLeitura }
  | { ok: false; message: string };

const ERRO = "Não foi possível carregar a planilha. Tente de novo.";

export async function lerPlanilhaEmLeitura(jobId: string): Promise<ResultadoDaPlanilha> {
  return lerPlanilha(jobId, false);
}

/**
 * Decisão 288: a planilha aberta pelo Faturamento do Contas a Receber — a
 * mesma do pop-up de leitura, com o "Editar planilha" do financeiro ligado
 * e as mesmas regras da aba Planilha Interna do job no financeiro
 * (`edicao-do-financeiro.ts`). Fora das abas do job não há a revisão da
 * abertura (opção C): o "Confirmar" grava na hora, com o envio sem nota e
 * as previsões acompanhando (`registrarAlteracaoDoFinanceiro`).
 */
export async function lerPlanilhaParaFaturar(jobId: string): Promise<ResultadoDaPlanilha> {
  return lerPlanilha(jobId, true);
}

async function lerPlanilha(jobId: string, paraFaturar: boolean): Promise<ResultadoDaPlanilha> {
  const id = z.string().uuid().safeParse(jobId);
  if (!id.success) return { ok: false, message: ERRO };

  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    return { ok: false, message: "Sem permissão para ver a planilha deste job." };
  }

  const detalhe = await carregarDetalheDoJob(session, id.data).catch((e: Error) => {
    console.error("[abertura-job.planilha-em-leitura]", e.message);
    return null;
  });
  if (!detalhe) return { ok: false, message: ERRO };

  const { versaoAprovada, podeExportarInterna, job } = detalhe;

  // ---- Decisão 288: o "Editar planilha" do financeiro, como na página do job ----
  const podeEditar = paraFaturar && pode(session.activeRole, "jobs.editar_orcado_financeiro");
  let edicaoDoFinanceiro: PlanilhaEmLeitura["edicaoDoFinanceiro"] = null;
  let parametrosDoJob: PlanilhaEmLeitura["parametrosDoJob"] = null;
  if (podeEditar) {
    const tenantId = session.activeTenant.id;
    const [previsoes, esteira] = await Promise.all([
      previsoesGravadas(createClient(), tenantId, job.id),
      faturamentoPorJob(tenantId, hojeEmSaoPauloIso(), [job.id]),
    ]);
    const situacao = (esteira.get(job.id) ?? FATURAMENTO_VAZIO).situacao;
    edicaoDoFinanceiro = edicaoDoFinanceiroDoJob({
      podeEditar,
      status: job.status,
      detalhe,
      recebimento: previsoes.recebimento,
    });
    parametrosDoJob = {
      parametros: parametrosGravadosDe(versaoAprovada),
      edicao: edicaoDosParametrosDoJob({
        podeEditar,
        status: job.status,
        temNotaEmitida: jobTemNotaEmitida(situacao, detalhe),
      }),
    };
  }

  // As mesmas props da aba Planilha Interna da página do job no financeiro,
  // em leitura: sem "Editar orçado", errata, PP, BV ou histórico — o pop-up
  // é para conferir. No job mensal (e na Mídia Off) a régua troca de mês no
  // próprio pop-up (`mesNoLugar`), a partir do Trimestre (ou da Campanha):
  // navegar sairia da abertura e levaria o que já foi preenchido.
  return {
    ok: true,
    props: {
      papelEnviaPP: false,
      comiteDaPP: COMITE_DA_PP_SEM_ACAO,
      emDecisaoPP: null,
      // A planilha da conferência só lê: sem marca da Mídia System.
      midiaSystem: null,
      papelCorrigeNf: false,
      confirmarSaidaParaOrcamento: true,
      edicaoDoFinanceiro,
      // A conferência só lê: sem a linha de parâmetros (decisão 224). Pelo
      // Faturamento, a mesma linha da página do job (decisão 288).
      parametrosDoJob,
      aberturaDoJob: null,
      papelNaErrata: null,
      errataPronta: null,
      midia: detalhe.midia,
      comHistorico: false,
      interno: detalhe.interno,
      midiaTradicional: detalhe.midiaTradicional,
      pagamentos: detalhe.pagamentos,
      savePorItem: detalhe.savePorItem,
      saldosDeSave: [],
      clienteNome: detalhe.clienteNome,
      job: {
        id: job.id,
        codigo: job.codigo,
        nome: job.nome,
        status: job.status,
        projeto_id: job.projeto_id,
        orcamento_id: job.orcamento_id,
        versao_orcamento_aprovada_id: job.versao_orcamento_aprovada_id,
        empresa_id: job.empresa_id,
        responsavel_id: job.responsavel_id,
      },
      nomeJob: job.nome,
      versao: {
        id: versaoAprovada.id,
        numero_versao: versaoAprovada.numero_versao,
        moeda: versaoAprovada.moeda,
        percentual_honorarios: Number(versaoAprovada.percentual_honorarios),
        percentual_imposto: Number(versaoAprovada.percentual_imposto),
        percentual_int_taxes: Number(versaoAprovada.percentual_int_taxes ?? 0),
        int_transaction_costs: Number(versaoAprovada.int_transaction_costs ?? 0),
        moeda_estrangeira: versaoAprovada.moeda_estrangeira ?? null,
        cambio_compra:
          versaoAprovada.cambio_compra === null || versaoAprovada.cambio_compra === undefined
            ? null
            : Number(versaoAprovada.cambio_compra),
      },
      modeloPlanilha: detalhe.modeloPlanilha,
      meses: detalhe.meses,
      faturamentoMensal: detalhe.faturamentoMensal,
      mesPedido: undefined,
      hrefPlanilha: undefined,
      mesNoLugar: true,
      grupos: detalhe.grupos,
      itens: detalhe.itens,
      realizadosMap: detalhe.realizadosMap,
      categoriasMap: detalhe.categoriasMap,
      podeAcoes: false,
      podeMexerNoSave: false,
      podeExportarInterna,
      podeConfirmarBv: false,
      ppsPorItemId: detalhe.ppsPorItemId,
      aEmitirPorItemId: detalhe.aEmitirPorItemId,
      tomadoresDaNf: detalhe.tomadoresDaNf,
      tomadorPorEmpresa: detalhe.tomadorPorEmpresa,
      cnpjPadraoDaPP: detalhe.cnpjPadraoDaPP,
      fornecedores: detalhe.fornecedores,
      empresas: detalhe.empresas,
      responsaveis: detalhe.responsaveis,
      bvsPorItem: detalhe.bvsPorItem,
    },
  };
}

// ---------------------------------------------------------------------------
// Decisão 288: o ajuste ao valor a faturar.
// ---------------------------------------------------------------------------

/** Uma linha que o ajuste pode mexer, com a rentabilidade do orçado. */
export interface LinhaDoAjuste {
  /** `jobs_itens_orcado.id` — a chave da linha no rascunho. */
  id: string;
  item: string;
  grupo: string;
  quantidade: number;
  diasMeses: number;
  unitario: number;
  total: number;
  planejado: number;
  /** Orçado − planejado da linha, em R$. */
  rentabilidade: number;
}

export interface AjusteAoValor {
  /** A linha de maior rentabilidade. */
  linha: LinhaDoAjuste;
  unitarioPara: number;
  totalPara: number;
  rentabilidadePara: number;
  /** O faturamento do job (ou do mês, no mensal) antes e depois. */
  faturamentoAntes: number;
  faturamentoDepois: number;
  /** O que o arredondamento do R$ unitário não fecha (QT × D/M > 1). */
  sobra: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

const ajusteSchema = z.object({
  jobId: z.string().uuid(),
  diferenca: z.number().finite(),
  mes: z.string().regex(/^\d{4}-\d{2}/).nullable(),
});

/**
 * Acha a linha de maior rentabilidade (orçado − planejado, em R$) que o
 * financeiro pode editar e o R$ unitário que leva o faturamento previsto do
 * job (ou do mês, no mensal) a mudar em `diferenca`. Fica de fora a linha
 * cancelada, a vermelha, a de save e a de BV (o ajuste não mexe na base do
 * BV sem ninguém ver). Usa a MESMA conta da gravação
 * (`preverAlteracaoComRevisao`) e não grava nada: quem grava é o
 * "Confirmar" da planilha, depois de a pessoa ver a linha.
 */
export async function sugerirAjusteAoValor(
  jobId: string,
  diferenca: number,
  mes: string | null,
): Promise<{ ok: true; ajuste: AjusteAoValor } | { ok: false; message: string }> {
  const entrada = ajusteSchema.safeParse({ jobId, diferenca, mes });
  if (!entrada.success) return { ok: false, message: "Valor inválido." };
  const session = await requireSession();
  if (!pode(session.activeRole, "jobs.editar_orcado_financeiro")) {
    return { ok: false, message: "Sem permissão para editar a planilha deste job." };
  }
  const detalhe = await carregarDetalheDoJob(session, entrada.data.jobId).catch((e: Error) => {
    console.error("[abertura-job.sugerir-ajuste]", e.message);
    return null;
  });
  if (!detalhe) return { ok: false, message: "Não foi possível ler a planilha do job." };

  const mesAlvo = entrada.data.mes?.slice(0, 7) ?? null;
  const mesDoMesId = new Map(detalhe.meses.map((m) => [m.id, m.mes.slice(0, 7)]));
  const grupoPorId = new Map(detalhe.grupos.map((g) => [g.id, g]));
  const comBv = new Set(Object.entries(detalhe.bvsPorItem).filter(([, bvs]) => bvs.length > 0).map(([k]) => k));

  const linhas: LinhaDoAjuste[] = detalhe.itens
    .filter((i) => {
      const grupo = grupoPorId.get(i.grupo_id);
      return (
        !i.cancelada_em &&
        !i.linha_vermelha &&
        !i.em_save &&
        !detalhe.savePorItem[i.id] &&
        !comBv.has(i.id) &&
        Number(i.quantidade_orcada) > 0 &&
        Number(i.dias_meses_orcado) > 0 &&
        (!mesAlvo || (grupo?.mes_id ? mesDoMesId.get(grupo.mes_id) : undefined) === mesAlvo)
      );
    })
    .map((i) => {
      const total = Number(i.total_orcado);
      const planejado = Number(i.total_planejado);
      return {
        id: i.id,
        item: i.item,
        grupo: grupoPorId.get(i.grupo_id)?.nome ?? "",
        quantidade: Number(i.quantidade_orcada),
        diasMeses: Number(i.dias_meses_orcado),
        unitario: Number(i.valor_unitario_orcado),
        total,
        planejado,
        rentabilidade: r2(total - planejado),
      };
    })
    .sort((a, b) => b.rentabilidade - a.rentabilidade);
  const linha = linhas[0];
  if (!linha) return { ok: false, message: "Nenhuma linha da planilha pode ser ajustada pelo financeiro." };
  const qd = linha.quantidade * linha.diasMeses;

  // O faturamento do job (ou do mês) com a linha neste R$ unitário.
  const faturamentoCom = async (unitario: number) => {
    const r = await preverAlteracaoComRevisao(entrada.data.jobId, {
      linhas: [
        {
          job_item_orcado_id: linha.id,
          valor_unitario: unitario,
          quantidade: linha.quantidade,
          dias_meses: linha.diasMeses,
        },
      ],
    });
    if (!r.ok) return { ok: false as const, message: r.message };
    const doMes = mesAlvo ? r.numeros.faturamentoPorMes?.find((m) => m.mes.slice(0, 7) === mesAlvo) : null;
    return {
      ok: true as const,
      antes: r.numeros.faturamentoPrevistoAntes,
      depois: doMes ? doMes.faturamento : r.numeros.faturamentoPrevisto,
    };
  };

  // A inclinação: quanto o faturamento anda por real a mais no total da
  // linha. Duas sondas, porque a linha sem mudança o servidor recusa.
  const u1 = r2(linha.unitario + 1000 / qd);
  const u2 = r2(linha.unitario + 2000 / qd);
  const sonda1 = await faturamentoCom(u1);
  if (!sonda1.ok) return sonda1;
  const sonda2 = await faturamentoCom(u2);
  if (!sonda2.ok) return sonda2;
  const k = (sonda2.depois - sonda1.depois) / ((u2 - u1) * qd);
  if (Math.abs(k) < 1e-9) return { ok: false, message: "A linha de maior rentabilidade não muda o faturamento do job." };
  // Fora do mensal, o faturamento de hoje vem exato do servidor; no mensal,
  // o do mês sai da reta das duas sondas.
  const base = mesAlvo ? r2(sonda1.depois - k * (u1 - linha.unitario) * qd) : sonda1.antes;
  const alvo = r2(base + entrada.data.diferenca);

  // Newton no R$ unitário (ao centavo), e depois a busca fina de ±2 centavos.
  let melhor = { unitario: linha.unitario, depois: base };
  let unitario = r2(linha.unitario + entrada.data.diferenca / k / qd);
  for (let volta = 0; volta < 3; volta++) {
    const f = await faturamentoCom(unitario);
    if (!f.ok) return f;
    if (Math.abs(alvo - f.depois) < Math.abs(alvo - melhor.depois)) melhor = { unitario, depois: f.depois };
    const falta = r2(alvo - f.depois);
    if (Math.abs(falta) < 0.005) break;
    const passo = r2(falta / k / qd);
    unitario = r2(unitario + (Math.abs(passo) >= 0.01 ? passo : Math.sign(falta) * 0.01));
  }
  for (const d of [-0.02, -0.01, 0.01, 0.02]) {
    if (Math.abs(alvo - melhor.depois) < 0.005) break;
    const u = r2(melhor.unitario + d);
    const f = await faturamentoCom(u);
    if (f.ok && Math.abs(alvo - f.depois) < Math.abs(alvo - melhor.depois)) melhor = { unitario: u, depois: f.depois };
  }
  if (melhor.unitario < 0) {
    return { ok: false, message: "O ajuste deixaria a linha de maior rentabilidade negativa. Edite a planilha à mão." };
  }

  const totalPara = r2(melhor.unitario * qd);
  return {
    ok: true,
    ajuste: {
      linha,
      unitarioPara: melhor.unitario,
      totalPara,
      rentabilidadePara: r2(totalPara - linha.planejado),
      faturamentoAntes: base,
      faturamentoDepois: melhor.depois,
      sobra: r2(alvo - melhor.depois),
    },
  };
}
