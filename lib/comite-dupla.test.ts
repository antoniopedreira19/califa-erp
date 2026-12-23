import { test } from "node:test";
import assert from "node:assert/strict";
import { REGRAS_PADRAO_DO_COMITE } from "@/lib/calculos/limites-orcamento";
import {
  aprovacoesFeitas,
  faltaNaDupla,
  jobSobADupla,
  podeAprovarNaDupla,
  podeDevolverNaDupla,
  regrasDoComiteNaDupla,
  type DuplaDoPedido,
  type RegraDaDupla,
} from "./comite-dupla";

const A = { id: "a", nome: "Ana Exemplo" };
const B = { id: "b", nome: "Bia Exemplo" };
const C = { id: "c", nome: "Caio Exemplo" };
const dupla = (aprovacoes: DuplaDoPedido["aprovacoes"] = []): DuplaDoPedido => ({ obrigatorio: A, outros: [B, C], aprovacoes });
const daAna = { porId: "a", por: A.nome, em: "2026-12-23T10:00:00Z", vaga: "obrigatoria" as const };
const daBia = { porId: "b", por: B.nome, em: "2026-12-23T11:00:00Z", vaga: "outra" as const };

test("ninguém aprovou: os três escolhidos aprovam e devolvem; quem está fora, não", () => {
  const d = dupla();
  for (const eu of ["a", "b", "c"]) {
    assert.equal(podeAprovarNaDupla(d, eu), true, eu);
    assert.equal(podeDevolverNaDupla(d, eu), true, eu);
  }
  assert.equal(podeAprovarNaDupla(d, "admin"), false);
  assert.equal(podeDevolverNaDupla(d, "admin"), false);
  assert.equal(podeAprovarNaDupla(d, null), false);
  assert.deepEqual(faltaNaDupla(d), ["Ana Exemplo", "Bia Exemplo ou Caio Exemplo"]);
  assert.deepEqual(faltaNaDupla(d, true), ["Ana", "Bia ou Caio"]);
});

test("a obrigatória aprovou: falta um dos outros, e ela não aprova nem devolve de novo", () => {
  const d = dupla([daAna]);
  assert.equal(aprovacoesFeitas(d), 1);
  assert.equal(podeAprovarNaDupla(d, "a"), false);
  assert.equal(podeDevolverNaDupla(d, "a"), false);
  assert.equal(podeAprovarNaDupla(d, "b"), true);
  assert.equal(podeAprovarNaDupla(d, "c"), true);
  assert.deepEqual(faltaNaDupla(d), ["Bia Exemplo ou Caio Exemplo"]);
});

test("um dos outros aprovou primeiro: o outro dos outros não ocupa a mesma vaga", () => {
  const d = dupla([daBia]);
  assert.equal(podeAprovarNaDupla(d, "c"), false);
  assert.equal(podeDevolverNaDupla(d, "c"), true);
  assert.equal(podeAprovarNaDupla(d, "a"), true);
  assert.deepEqual(faltaNaDupla(d), ["Ana Exemplo"]);
});

test("as duas aprovadas: nada falta", () => {
  const d = dupla([daBia, daAna]);
  assert.equal(aprovacoesFeitas(d), 2);
  assert.deepEqual(faltaNaDupla(d), []);
  assert.equal(podeAprovarNaDupla(d, "c"), false);
});

test("a regra vale só para job de pagamentos do projeto escolhido, com a regra completa", () => {
  const r: RegraDaDupla = { ligada: true, projetoFinanceiroId: "f1", obrigatorioId: "a", outrosIds: ["b"] };
  assert.equal(jobSobADupla(r, { de_pagamentos: true, projeto_financeiro_id: "f1" }), true);
  assert.equal(jobSobADupla(r, { de_pagamentos: false, projeto_financeiro_id: "f1" }), false);
  assert.equal(jobSobADupla(r, { de_pagamentos: true, projeto_financeiro_id: "f2" }), false);
  assert.equal(jobSobADupla({ ...r, ligada: false }, { de_pagamentos: true, projeto_financeiro_id: "f1" }), false);
  assert.equal(jobSobADupla({ ...r, outrosIds: [] }, { de_pagamentos: true, projeto_financeiro_id: "f1" }), false);
});

test("no job da regra, toda PP vai a Aprovações e o administrador não aprova direto", () => {
  const r = regrasDoComiteNaDupla({ ...REGRAS_PADRAO_DO_COMITE, ppLigado: false, toleranciaLigada: true });
  assert.equal(r.ppLigado, true);
  assert.equal(r.linhasVermelhas, true);
  assert.equal(r.toleranciaLigada, false);
  assert.equal(r.adminDireto, false);
});
