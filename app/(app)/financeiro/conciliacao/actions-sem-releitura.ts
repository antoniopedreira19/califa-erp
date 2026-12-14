"use server";

/**
 * As ações da Conciliação automática sem a página montada junto na resposta
 * (10/12/2026, a lentidão da aba, passo 4): as mesmas de
 * `actions-conciliacao.ts`, `actions-dia-a-dia.ts` e `actions-fechamento.ts`,
 * com os mesmos argumentos e a mesma resposta, só sem o `revalidatePath`. No fim,
 * também as ações de outros módulos que a aba chama direto.
 *
 * ⚠️ Quem chama por aqui RELÊ A PÁGINA no fim do gesto (`router.refresh()`,
 * uma vez, mesmo que tenha chamado várias ações): sem isso a tela fica com o
 * dado velho. É assim em `aba-banco.tsx` (`executar`, `rodar`, `emSerie` e os
 * diálogos) e no "Conciliar tudo" da tabela. Ver `lib/releitura.ts`.
 *
 * As permissões e as conferências são as das ações de origem: aqui só muda
 * quem relê a página.
 */

import * as conciliacao from "./actions-conciliacao";
import * as diaADia from "./actions-dia-a-dia";
import * as fechamento from "./actions-fechamento";
import * as aPagar from "../contas-a-pagar/actions-titulos";
import * as aReceber from "../contas-a-receber/actions";
import * as recebimentoAvulso from "../contas-a-receber/actions-recebimento-avulso";
import * as baixaRegistrada from "../actions-baixa-registrada";
import * as impostos from "../fiscal/impostos/actions";
import { semRevalidar } from "@/lib/releitura";

type Args<F extends (...a: never[]) => unknown> = Parameters<F>;

// ---- actions-conciliacao.ts ----
export async function importarExtrato(...a: Args<typeof conciliacao.importarExtrato>) {
  return semRevalidar(() => conciliacao.importarExtrato(...a));
}
export async function conciliarLinha(...a: Args<typeof conciliacao.conciliarLinha>) {
  return semRevalidar(() => conciliacao.conciliarLinha(...a));
}
export async function conciliarPeloHistorico(...a: Args<typeof conciliacao.conciliarPeloHistorico>) {
  return semRevalidar(() => conciliacao.conciliarPeloHistorico(...a));
}
export async function trocarPlanilhaPelaBaixa(...a: Args<typeof conciliacao.trocarPlanilhaPelaBaixa>) {
  return semRevalidar(() => conciliacao.trocarPlanilhaPelaBaixa(...a));
}
export async function conciliarPelosDocumentos(...a: Args<typeof conciliacao.conciliarPelosDocumentos>) {
  return semRevalidar(() => conciliacao.conciliarPelosDocumentos(...a));
}
export async function baixarPelaLinha(...a: Args<typeof conciliacao.baixarPelaLinha>) {
  return semRevalidar(() => conciliacao.baixarPelaLinha(...a));
}
export async function ligarItensALinha(...a: Args<typeof conciliacao.ligarItensALinha>) {
  return semRevalidar(() => conciliacao.ligarItensALinha(...a));
}
export async function baixarEConciliar(...a: Args<typeof conciliacao.baixarEConciliar>) {
  return semRevalidar(() => conciliacao.baixarEConciliar(...a));
}
export async function corrigirBaixa(...a: Args<typeof conciliacao.corrigirBaixa>) {
  return semRevalidar(() => conciliacao.corrigirBaixa(...a));
}
export async function lancarPelaRegra(...a: Args<typeof conciliacao.lancarPelaRegra>) {
  return semRevalidar(() => conciliacao.lancarPelaRegra(...a));
}
export async function registrarSaiuEVoltou(...a: Args<typeof conciliacao.registrarSaiuEVoltou>) {
  return semRevalidar(() => conciliacao.registrarSaiuEVoltou(...a));
}
export async function conciliarEmConjunto(...a: Args<typeof conciliacao.conciliarEmConjunto>) {
  return semRevalidar(() => conciliacao.conciliarEmConjunto(...a));
}
export async function ignorarLinha(...a: Args<typeof conciliacao.ignorarLinha>) {
  return semRevalidar(() => conciliacao.ignorarLinha(...a));
}
export async function desfazerConciliacao(...a: Args<typeof conciliacao.desfazerConciliacao>) {
  return semRevalidar(() => conciliacao.desfazerConciliacao(...a));
}
export async function cancelarBaixasDesfeitas(...a: Args<typeof conciliacao.cancelarBaixasDesfeitas>) {
  return semRevalidar(() => conciliacao.cancelarBaixasDesfeitas(...a));
}
export async function criarRegraDeTransferencia(...a: Args<typeof conciliacao.criarRegraDeTransferencia>) {
  return semRevalidar(() => conciliacao.criarRegraDeTransferencia(...a));
}
export async function criarRegraDoExtrato(...a: Args<typeof conciliacao.criarRegraDoExtrato>) {
  return semRevalidar(() => conciliacao.criarRegraDoExtrato(...a));
}

// ---- actions-dia-a-dia.ts ----
export async function conciliarMisto(...a: Args<typeof diaADia.conciliarMisto>) {
  return semRevalidar(() => diaADia.conciliarMisto(...a));
}
export async function mudarDataDaBaixa(...a: Args<typeof diaADia.mudarDataDaBaixa>) {
  return semRevalidar(() => diaADia.mudarDataDaBaixa(...a));
}
export async function mudarDataDaPrevisao(...a: Args<typeof diaADia.mudarDataDaPrevisao>) {
  return semRevalidar(() => diaADia.mudarDataDaPrevisao(...a));
}
export async function retirarExtrato(...a: Args<typeof diaADia.retirarExtrato>) {
  return semRevalidar(() => diaADia.retirarExtrato(...a));
}
export async function corrigirValorDoTituloEBaixar(...a: Args<typeof diaADia.corrigirValorDoTituloEBaixar>) {
  return semRevalidar(() => diaADia.corrigirValorDoTituloEBaixar(...a));
}
export async function abaterPagoAMaisPelaLinha(...a: Args<typeof diaADia.abaterPagoAMaisPelaLinha>) {
  return semRevalidar(() => diaADia.abaterPagoAMaisPelaLinha(...a));
}
export async function arredondarEConciliar(...a: Args<typeof diaADia.arredondarEConciliar>) {
  return semRevalidar(() => diaADia.arredondarEConciliar(...a));
}
export async function jurosEConciliar(...a: Args<typeof diaADia.jurosEConciliar>) {
  return semRevalidar(() => diaADia.jurosEConciliar(...a));
}
export async function diferencaEConciliar(...a: Args<typeof diaADia.diferencaEConciliar>) {
  return semRevalidar(() => diaADia.diferencaEConciliar(...a));
}

// ---- actions-fechamento.ts ----
export async function fecharConciliacao(...a: Args<typeof fechamento.fecharConciliacao>) {
  return semRevalidar(() => fechamento.fecharConciliacao(...a));
}

// ---- As ações de outros módulos que a aba chama direto (a baixa real pelo
// diálogo, cancelar a baixa, mudar a data do título). Esses módulos revalidam
// por `revalidarCaminho` (`lib/releitura.ts`), que respeita o `semRevalidar`. ----
export async function darBaixaTituloAPagar(...a: Args<typeof aPagar.darBaixaTitulo>) {
  return semRevalidar(() => aPagar.darBaixaTitulo(...a));
}
export async function repactuarDataPagamento(...a: Args<typeof aPagar.repactuarDataPagamento>) {
  return semRevalidar(() => aPagar.repactuarDataPagamento(...a));
}
export async function darBaixaTituloAReceber(...a: Args<typeof aReceber.darBaixaTitulo>) {
  return semRevalidar(() => aReceber.darBaixaTitulo(...a));
}
export async function repactuarPrevisaoRecebimento(...a: Args<typeof aReceber.repactuarPrevisaoRecebimento>) {
  return semRevalidar(() => aReceber.repactuarPrevisaoRecebimento(...a));
}
export async function darBaixaRecebimentoAvulso(...a: Args<typeof recebimentoAvulso.darBaixaRecebimentoAvulso>) {
  return semRevalidar(() => recebimentoAvulso.darBaixaRecebimentoAvulso(...a));
}
export async function darBaixaTransferencia(...a: Args<typeof recebimentoAvulso.darBaixaTransferencia>) {
  return semRevalidar(() => recebimentoAvulso.darBaixaTransferencia(...a));
}
export async function cancelarBaixa(...a: Args<typeof baixaRegistrada.cancelarBaixa>) {
  return semRevalidar(() => baixaRegistrada.cancelarBaixa(...a));
}
export async function cancelarBaixaImposto(...a: Args<typeof impostos.cancelarBaixaImposto>) {
  return semRevalidar(() => impostos.cancelarBaixaImposto(...a));
}
export async function registrarPagoAMaisPelaLinha(...a: Args<typeof diaADia.registrarPagoAMaisPelaLinha>) {
  return semRevalidar(() => diaADia.registrarPagoAMaisPelaLinha(...a));
}
