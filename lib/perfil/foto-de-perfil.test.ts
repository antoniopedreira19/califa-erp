import { test } from "node:test";
import assert from "node:assert/strict";
import { erroDoArquivoDeFoto, urlDaFotoDePerfil } from "./foto-de-perfil";

const PASTA =
  "00000000-0000-0000-0000-000000000000/00000000-0000-0000-0000-000000000001/foto";

test("sem foto, a URL é null (ficam as iniciais)", () => {
  assert.equal(urlDaFotoDePerfil(null), null);
  assert.equal(urlDaFotoDePerfil(""), null);
});

test("com foto, a URL leva o nome do arquivo como versão", () => {
  assert.equal(
    urlDaFotoDePerfil(`${PASTA}/3f2a-foto de perfil.jpg`),
    "/api/perfil/foto?v=3f2a-foto%20de%20perfil.jpg",
  );
});

test("HEIC e HEIF do cadastro antigo ficam nas iniciais", () => {
  assert.equal(urlDaFotoDePerfil(`${PASTA}/a-IMG_0001.HEIC`), null);
  assert.equal(urlDaFotoDePerfil(`${PASTA}/a-IMG_0001.heif`), null);
});

test("arquivo do Editar: JPG, PNG ou WebP até 5 MB", () => {
  assert.equal(erroDoArquivoDeFoto({ type: "image/png", size: 1000 }), null);
  assert.equal(
    erroDoArquivoDeFoto({ type: "image/webp", size: 5 * 1024 * 1024 }),
    null,
  );
  assert.match(
    erroDoArquivoDeFoto({ type: "application/pdf", size: 10 }) ?? "",
    /JPG, PNG ou WebP/,
  );
  assert.match(
    erroDoArquivoDeFoto({ type: "image/heic", size: 10 }) ?? "",
    /JPG, PNG ou WebP/,
  );
  assert.match(
    erroDoArquivoDeFoto({ type: "image/jpeg", size: 5 * 1024 * 1024 + 1 }) ?? "",
    /5 MB/,
  );
});
