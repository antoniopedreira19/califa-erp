"use server";

/**
 * As ações da Conciliação automática sem a página montada junto na resposta
 * (10/12/2026, a lentidão da aba, passo 4): as mesmas de
 * `actions-conciliacao.ts`, `actions-dia-a-dia.ts` e `actions-fechamento.ts`,
 * com os mesmos argumentos e a mesma resposta, só sem o `revalidatePath`.
 *
 * ⚠️ Quem chama por aqui RELÊ A PÁGINA no fim do gesto (`router.refresh()`,
 * uma vez, mesmo que tenha chamado várias ações): sem isso a tela fica com o
 * dado velho. É assim em `aba-banco.tsx` (`executar`, `rodar`, `emSerie` e os
 * diálogos) e no "Conciliar tudo" da tabela. Ver `releitura.ts`.
 *
 * As permissões e as conferências são as das ações de origem: aqui só muda
 * quem relê a página.
 */

import * as conciliacao from "./actions-conciliacao";
import * as diaADia from "./actions-dia-a-dia";
import * as fechamento from "./actions-fechamento";
import { semRevalidar } from "./releitura";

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

// ---- actions-fechamento.ts ----
export async function fecharConciliacao(...a: Args<typeof fechamento.fecharConciliacao>) {
  return semRevalidar(() => fechamento.fecharConciliacao(...a));
}
