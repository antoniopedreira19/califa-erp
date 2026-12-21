import { test } from "node:test";
import assert from "node:assert/strict";
import { botaoDoFlash, cargaSugerida, dataDoPixValida, hojeEmSaoPaulo, motivoForaDoFlash, type TituloParaCarga } from "./carteira-flash";

const base: TituloParaCarga = { origem: "pp", origem_label: "PP-00931", status: "a_pagar", eh_verba: true, baixado: 0, em_remessa: false, empresa_id: "e1" };

test("verba de PP e avulso a pagar entram", () => {
  assert.equal(motivoForaDoFlash(base), null);
  assert.equal(motivoForaDoFlash({ ...base, origem: "avulso", eh_verba: false, origem_label: "AVULSO" }), null);
});

test("PP de fornecedor, folha, pago, parcial e remessa ficam fora", () => {
  assert.equal(motivoForaDoFlash({ ...base, eh_verba: false }), "só verba de PP e avulso entram no Flash");
  assert.equal(motivoForaDoFlash({ ...base, origem: "folha" }), "só verba de PP e avulso entram no Flash");
  assert.equal(motivoForaDoFlash({ ...base, status: "pago" }), "já está pago");
  assert.equal(motivoForaDoFlash({ ...base, baixado: 10 }), "tem baixa parcial");
  assert.equal(motivoForaDoFlash({ ...base, em_remessa: true }), "está numa remessa");
});

test("o botão explica o primeiro motivo e recusa empresas diferentes", () => {
  assert.deepEqual(botaoDoFlash([base]), { pode: true, title: "Montar uma carga Flash com os marcados" });
  const r = botaoDoFlash([base, { ...base, origem_label: "PP-00557", eh_verba: false }, { ...base, status: "pago" }]);
  assert.equal(r.pode, false);
  assert.equal(r.title, "PP-00557 não entra: só verba de PP e avulso entram no Flash (e mais 1).");
  assert.equal(botaoDoFlash([base, { ...base, empresa_id: "e2" }]).title, "Os títulos de uma carga precisam ser da mesma empresa.");
});

test("data do PIX: hoje ou passada", () => {
  assert.equal(dataDoPixValida("2026-12-21", "2026-12-21"), true);
  assert.equal(dataDoPixValida("2026-12-01", "2026-12-21"), true);
  assert.equal(dataDoPixValida("2026-12-22", "2026-12-21"), false);
  assert.equal(dataDoPixValida("", "2026-12-21"), false);
});

test("hoje em São Paulo vira o dia de lá, não o UTC", () => {
  // 02:30 UTC de 22/12 ainda é 21/12 em São Paulo (UTC-3).
  assert.equal(hojeEmSaoPaulo(new Date("2026-12-22T02:30:00Z")), "2026-12-21");
});

test("a carga sugerida é a mais antiga que cobre o total", () => {
  const cargas = [
    { id: "a", data: "2026-12-09", sobra: 500 },
    { id: "b", data: "2026-12-17", sobra: 5000 },
    { id: "c", data: "2026-12-16", sobra: 0 },
  ];
  assert.equal(cargaSugerida(cargas, 400)?.id, "a");
  assert.equal(cargaSugerida(cargas, 3700)?.id, "b");
  assert.equal(cargaSugerida(cargas, 9000)?.id, "a");
  assert.equal(cargaSugerida([], 100), null);
});
