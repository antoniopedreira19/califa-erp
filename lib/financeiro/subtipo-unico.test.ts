import { test } from "node:test";
import assert from "node:assert/strict";

import { subtipoDoTitulo, subtipoUnicoPorTipo } from "./subtipo-unico";

const subtipos = [
  // 02 · Custo Operacional: um só ativo.
  { id: "geral", tipo_id: "02", ativo: true, uso_especifico: null },
  // 04 · Custo Fixo: dois ativos.
  { id: "aluguel", tipo_id: "04", ativo: true, uso_especifico: null },
  { id: "energia", tipo_id: "04", ativo: true, uso_especifico: null },
  // 06: um ativo e um inativo — o inativo não conta.
  { id: "midia", tipo_id: "06", ativo: true, uso_especifico: null },
  { id: "antigo", tipo_id: "06", ativo: false, uso_especifico: null },
  // 09: só inativo.
  { id: "velho", tipo_id: "09", ativo: false, uso_especifico: null },
  // Decisão 290: o 02 também tem o "Pagamento a maior", de uso específico.
  { id: "pagamento_a_maior", tipo_id: "02", ativo: true, uso_especifico: "pagamento_a_maior" },
];
const unico = subtipoUnicoPorTipo(subtipos);

test("o tipo com um subtipo ativo completa o centro", () => {
  assert.equal(subtipoDoTitulo("02", null, unico), "geral");
});

test("o inativo não conta: o único ativo vale", () => {
  assert.equal(subtipoDoTitulo("06", null, unico), "midia");
});

test("o tipo com dois subtipos ativos continua pedindo a escolha", () => {
  assert.equal(subtipoDoTitulo("04", null, unico), null);
});

test("o tipo sem subtipo ativo fica sem subtipo", () => {
  assert.equal(subtipoDoTitulo("09", null, unico), null);
});

test("o subtipo que o título já tem nunca é trocado", () => {
  assert.equal(subtipoDoTitulo("02", "outro", unico), "outro");
  assert.equal(subtipoDoTitulo("04", "aluguel", unico), "aluguel");
});

test("sem tipo, não há subtipo a completar", () => {
  assert.equal(subtipoDoTitulo(null, null, unico), null);
});

test("o subtipo de uso específico não conta: o 02 continua completando com o Geral", () => {
  assert.equal(subtipoDoTitulo("02", null, unico), "geral");
});
