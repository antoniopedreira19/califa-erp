/**
 * Testes das travas de status e de verba do encerramento do job.
 *
 * Rode com:  node --import tsx --test lib/travas-do-encerramento.test.ts
 *
 * Regras do Tiago em 22/09/2026:
 *   * o `em_producao` legado conta como aberto: encerra, envia para
 *     faturamento e passa pela revisão da abertura;
 *   * o encerramento espera as pendências da PRODUÇÃO. A verba trava
 *     enquanto a prestação de contas não foi aprovada; o estorno do saldo
 *     por baixar fica com o financeiro e não trava mais (revê a 081 §7).
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  frasesDasPPsQueTravam,
  jobAceitaEnvioParaFaturamento,
  ppTravaEncerramento,
  travaDaPPNoEncerramento,
  jobEstaAberto,
  situacaoDaVerba,
  verbaPendenteNoEncerramento,
  type JobStatus,
} from "./types";

test("aberto e em_producao contam como abertos; o resto não", () => {
  const abertos: JobStatus[] = ["aberto", "em_producao"];
  const outros: JobStatus[] = [
    "aguardando_abertura",
    "rejeitado_financeiro",
    "encerrado",
    "finalizado",
    "cancelado",
  ];
  for (const s of abertos) assert.equal(jobEstaAberto(s), true, s);
  for (const s of outros) assert.equal(jobEstaAberto(s), false, s);
});

test("envio para faturamento: aberto, em_producao e encerrado", () => {
  assert.equal(jobAceitaEnvioParaFaturamento("aberto"), true);
  assert.equal(jobAceitaEnvioParaFaturamento("em_producao"), true);
  assert.equal(jobAceitaEnvioParaFaturamento("encerrado"), true);
  assert.equal(jobAceitaEnvioParaFaturamento("finalizado"), false);
  assert.equal(jobAceitaEnvioParaFaturamento("aguardando_abertura"), false);
});

function verba(
  prestacao: { status: "em_avaliacao" | "aprovada" | "reprovada"; valor_devolvido: number } | null,
  devolvidaEm: string | null = null,
) {
  return situacaoDaVerba({
    verba_producao: true,
    status: "pago",
    prestacao: prestacao as any,
    devolucao: devolvidaEm === null ? null : ({ pago_em: devolvidaEm } as any),
  });
}

test("verba: trava enquanto a prestação não foi aprovada", () => {
  assert.equal(verbaPendenteNoEncerramento(verba(null)), true);
  assert.equal(
    verbaPendenteNoEncerramento(verba({ status: "em_avaliacao", valor_devolvido: 0 })),
    true,
  );
  assert.equal(
    verbaPendenteNoEncerramento(verba({ status: "reprovada", valor_devolvido: 0 })),
    true,
  );
});

test("verba: aprovada libera, com ou sem estorno do saldo por baixar", () => {
  const devolucaoPendente = verba({ status: "aprovada", valor_devolvido: 50 });
  assert.equal(devolucaoPendente, "devolucao_pendente");
  assert.equal(verbaPendenteNoEncerramento(devolucaoPendente), false);

  const concluida = verba({ status: "aprovada", valor_devolvido: 50 }, "2026-09-22");
  assert.equal(concluida, "concluida");
  assert.equal(verbaPendenteNoEncerramento(concluida), false);

  assert.equal(
    verbaPendenteNoEncerramento(verba({ status: "aprovada", valor_devolvido: 0 })),
    false,
  );
});

test("PP que não é verba não entra na conta da verba", () => {
  const situacao = situacaoDaVerba({
    verba_producao: false,
    status: "pago",
    prestacao: null,
    devolucao: null,
  });
  assert.equal(verbaPendenteNoEncerramento(situacao), false);
});

test("reembolso pago não presta contas e não trava o encerramento (decisão 187)", () => {
  const situacao = situacaoDaVerba({
    verba_producao: true,
    tipo_verba: "reembolso",
    status: "pago",
    prestacao: null,
    devolucao: null,
  });
  assert.equal(situacao, null);
  assert.equal(verbaPendenteNoEncerramento(situacao), false);
});

// Decisão 343 (21/12/2026): a PP aprovada com nota não trava o encerramento,
// menos o repasse da Mídia Off (regra da 273: só libera pago).
const nf = [{ documento_tipo: "nota_fiscal" as const }];
const trava = (pp: { status: any; anexos: any }) => ppTravaEncerramento(pp, false);

test("PP: a aprovada com nota libera o encerramento; sem nota trava", () => {
  assert.equal(trava({ status: "aprovada", anexos: nf }), false);
  assert.equal(trava({ status: "aprovada", anexos: [] }), true);
  assert.equal(trava({ status: "aprovada", anexos: null }), true);
  assert.equal(travaDaPPNoEncerramento({ status: "aprovada", anexos: [] }, false), "sem_nota");
});

test("PP: recibo, fatura e apólice valem como nota; boleto e contrato não", () => {
  for (const t of ["recibo", "fatura", "apolice"] as const) {
    assert.equal(trava({ status: "aprovada", anexos: [{ documento_tipo: t }] }), false, t);
  }
  for (const t of ["boleto", "contrato", null] as const) {
    assert.equal(trava({ status: "aprovada", anexos: [{ documento_tipo: t as any }] }), true, String(t));
  }
});

test("PP: gerada, em avaliação e rejeitada travam mesmo com nota", () => {
  for (const s of ["gerada", "em_avaliacao", "rejeitada"] as const) {
    assert.equal(travaDaPPNoEncerramento({ status: s, anexos: nf }, false), "em_aberto", s);
  }
});

test("PP: paga e cancelada não travam", () => {
  assert.equal(trava({ status: "pago", anexos: [] }), false);
  assert.equal(trava({ status: "cancelada", anexos: [] }), false);
  assert.equal(ppTravaEncerramento({ status: "pago", anexos: [] }, true), false);
});

test("Mídia Off: o repasse aprovado com nota trava até a baixa, como em aberto", () => {
  assert.equal(travaDaPPNoEncerramento({ status: "aprovada", anexos: nf }, true), "em_aberto");
  assert.equal(travaDaPPNoEncerramento({ status: "aprovada", anexos: [] }, true), "em_aberto");
});

test("frases: a aprovada sem nota tem frase própria; o repasse segue em aberto", () => {
  assert.deepEqual(
    frasesDasPPsQueTravam([
      { codigo: "PP-1", semNota: false },
      { codigo: "PP-2", semNota: true },
      { codigo: "PP-3", semNota: true },
      { codigo: "PP-4", semNota: false },
    ]),
    ["2 PPs em aberto (PP-1, PP-4)", "2 PPs aprovadas sem nota (PP-2, PP-3)"],
  );
  assert.deepEqual(frasesDasPPsQueTravam([]), []);
});
