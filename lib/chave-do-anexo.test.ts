/**
 * Testes do caminho do anexo no Storage (11/12/2026).
 *
 * Rode com:  node --import tsx --test lib/chave-do-anexo.test.ts
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import { chaveDoAnexo } from "./chave-do-anexo";

const PREFIXO = "tenant/job/pp/anexos/";
const ID = "0b0f4c55-1111-4222-8333-944445555666";

/** As regras de URL da EasyList Portuguese com "publicidade" (sem opção de
 *  tipo: valem para o fetch do upload), mais genéricas da EasyList. */
const REGRAS_DE_BLOQUEIO = ["-publicidade.", "/publicidade-", "/publicidade_", "_publicidade_", "_ad_", "-ad-", "/ads/", "_banner_"];

test("a NF da California com 'Publicidade' no nome não leva a palavra para o caminho", () => {
  for (const nome of [
    "CALIFÓRNIA FILMES E PUBLICIDADE LTDA.pdf",
    "CALIFÓRNIA FILMES E PUBLICIDADE LTDA (4).pdf",
    "NF_AD_BANNER_123.pdf",
  ]) {
    const caminho = chaveDoAnexo(PREFIXO, ID, { name: nome, type: "application/pdf" }).toLowerCase();
    assert.ok(!caminho.includes("publicidade"), `${nome} → ${caminho}`);
    for (const regra of REGRAS_DE_BLOQUEIO) assert.ok(!caminho.includes(regra), `${regra} em ${caminho}`);
  }
});

test("o caminho é o prefixo, o id e a extensão do tipo", () => {
  assert.equal(chaveDoAnexo(PREFIXO, ID, { name: "x", type: "application/pdf" }), `${PREFIXO}${ID}.pdf`);
  assert.equal(chaveDoAnexo(PREFIXO, ID, { name: "x", type: "image/jpeg" }), `${PREFIXO}${ID}.jpg`);
  assert.equal(chaveDoAnexo(PREFIXO, ID, { name: "x", type: "image/png" }), `${PREFIXO}${ID}.png`);
  assert.equal(chaveDoAnexo(PREFIXO, ID, { name: "x", type: "image/webp" }), `${PREFIXO}${ID}.webp`);
});

test("tipo fora da lista sai sem extensão, ainda dentro do prefixo", () => {
  const caminho = chaveDoAnexo(PREFIXO, ID, { name: "x", type: "" });
  assert.equal(caminho, `${PREFIXO}${ID}`);
  assert.ok(caminho.startsWith(PREFIXO));
});
