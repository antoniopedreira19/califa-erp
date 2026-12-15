import assert from "node:assert/strict";
import { test } from "node:test";
import { agruparPorPP, codigoDaRemessa, motivoComAConfirmacao, nomesDosArquivos } from "./remessa-da-pp";

const item = (origem_id: string, sequencial_arquivo: number) => ({
  origem_id,
  remessa: { sequencial_arquivo, data_geracao: "2026-12-07T15:00:00Z" },
});

test("o código do arquivo, como no Contas a Pagar", () => {
  assert.equal(codigoDaRemessa(44), "PE000044");
});

test("agrupa por PP, sem repetir o arquivo das parcelas, do mais antigo ao mais novo", () => {
  const mapa = new Map([["a1", "A"], ["a2", "A"], ["b1", "B"]]);
  const r = agruparPorPP([item("a1", 44), item("a2", 44), item("a2", 32), item("fora", 1)], mapa);
  assert.deepEqual(r, {
    A: [
      { arquivo: "PE000032", gerada_em: "07/12/2026" },
      { arquivo: "PE000044", gerada_em: "07/12/2026" },
    ],
  });
});

test("a confirmação vai junto do motivo só quando há remessa", () => {
  const r = [{ arquivo: "PE000032", gerada_em: "" }, { arquivo: "PE000044", gerada_em: "" }];
  assert.equal(nomesDosArquivos(r), "PE000032 e PE000044");
  assert.equal(motivoComAConfirmacao("Data errada", []), "Data errada");
  assert.match(motivoComAConfirmacao("Data errada", r), /^Data errada \(Remessa PE000032 e PE000044: confirmado/);
});
