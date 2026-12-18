/**
 * Testes do importador de bônus xlsx.
 *
 * Cobre:
 * - normalizarNome: NFD + remove diacríticos + lower + trim + colapsa whitespace
 * - parseBonusXlsx: lê fixture, ignora linhas em branco, retorna 6 linhas (7 data rows - 1 blank)
 * - casarImportacao: todas as rejeições + match normalizado + uso do snapshot_salario
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  normalizarNome,
  parseBonusXlsx,
  casarImportacao,
  type ColaboradorElegivel,
} from './importador';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------------------
// normalizarNome
// ---------------------------------------------------------------------------

test('normalizarNome: remove diacrítico e lowercase', () => {
  assert.equal(normalizarNome('Álezis Mateus'), 'alezis mateus');
});

test('normalizarNome: trim e colapsa whitespace', () => {
  assert.equal(normalizarNome('  COLABORADOR  001  EXEMPLO  '), 'colaborador 001 exemplo');
});

test('normalizarNome: acento em maiúsculo', () => {
  assert.equal(normalizarNome('ÁLEZIS EXEMPLO 004'), 'alezis exemplo 004');
});

// ---------------------------------------------------------------------------
// parseBonusXlsx
// ---------------------------------------------------------------------------

test('parseBonusXlsx: retorna 6 linhas (7 data rows - 1 blank)', async () => {
  const buffer = fs.readFileSync(
    path.join(__dirname, 'fixtures', 'bonus-exemplo.xlsx'),
  ).buffer as ArrayBuffer;
  const linhas = await parseBonusXlsx(buffer);
  // fixture tem 7 linhas de dado (rows 2-8), uma delas é blank (row 4)
  assert.equal(linhas.length, 6);
});

test('parseBonusXlsx: primeira linha é multiplicador-only', async () => {
  const buffer = fs.readFileSync(
    path.join(__dirname, 'fixtures', 'bonus-exemplo.xlsx'),
  ).buffer as ArrayBuffer;
  const linhas = await parseBonusXlsx(buffer);
  assert.equal(linhas[0].nome, 'COLABORADOR 001 EXEMPLO');
  assert.equal(linhas[0].multiplicador, 0.5);
  assert.equal(linhas[0].valorBruto, null);
});

test('parseBonusXlsx: segunda linha é bonus-only', async () => {
  const buffer = fs.readFileSync(
    path.join(__dirname, 'fixtures', 'bonus-exemplo.xlsx'),
  ).buffer as ArrayBuffer;
  const linhas = await parseBonusXlsx(buffer);
  assert.equal(linhas[1].nome, 'COLABORADOR 002 EXEMPLO');
  assert.equal(linhas[1].multiplicador, null);
  assert.equal(linhas[1].valorBruto, 2500);
});

// ---------------------------------------------------------------------------
// casarImportacao — helpers de fixture
// ---------------------------------------------------------------------------

function makeElegivel(
  override: Partial<ColaboradorElegivel> & { nome: string },
): ColaboradorElegivel {
  return {
    id: `id-${override.nome.replace(/\s+/g, '-').toLowerCase()}`,
    tipo_contratacao: 'pj',
    salario: 5000,
    ativo: true,
    ...override,
  };
}

function makeLinhaXlsx(
  nome: string,
  opts: { salario?: number; multiplicador?: number | null; valorBruto?: number | null } = {},
) {
  return {
    nome,
    salario: opts.salario ?? 5000,
    multiplicador: opts.multiplicador ?? null,
    valorBruto: opts.valorBruto ?? null,
  };
}

// ---------------------------------------------------------------------------
// casarImportacao — rejeições
// ---------------------------------------------------------------------------

test('casarImportacao: rejeita nao_encontrado quando nome não existe', () => {
  const result = casarImportacao({
    linhasXlsx: [makeLinhaXlsx('DESCONHECIDO TOTAL', { multiplicador: 0.5 })],
    elegiveis: [makeElegivel({ nome: 'COLABORADOR 001 EXEMPLO' })],
    jaNaFolha: new Set(),
  });
  assert.equal(result.rejeitadas.length, 1);
  assert.equal(result.rejeitadas[0].motivo, 'nao_encontrado');
});

test('casarImportacao: rejeita nao_elegivel quando tipo_contratacao é CLT', () => {
  const result = casarImportacao({
    linhasXlsx: [makeLinhaXlsx('COLABORADOR CLT EXEMPLO', { multiplicador: 0.5 })],
    elegiveis: [
      makeElegivel({ nome: 'COLABORADOR CLT EXEMPLO', tipo_contratacao: 'clt' as any }),
    ],
    jaNaFolha: new Set(),
  });
  assert.equal(result.rejeitadas.length, 1);
  assert.equal(result.rejeitadas[0].motivo, 'nao_elegivel');
});

test('casarImportacao: rejeita duplicada quando já está na folha', () => {
  const e = makeElegivel({ nome: 'COLABORADOR 001 EXEMPLO' });
  const result = casarImportacao({
    linhasXlsx: [makeLinhaXlsx('COLABORADOR 001 EXEMPLO', { multiplicador: 0.5 })],
    elegiveis: [e],
    jaNaFolha: new Set([e.id]),
  });
  assert.equal(result.rejeitadas.length, 1);
  assert.equal(result.rejeitadas[0].motivo, 'duplicada');
});

test('casarImportacao: rejeita inativo quando ativo=false', () => {
  const result = casarImportacao({
    linhasXlsx: [makeLinhaXlsx('COLABORADOR INATIVO EXEMPLO', { multiplicador: 0.5 })],
    elegiveis: [makeElegivel({ nome: 'COLABORADOR INATIVO EXEMPLO', ativo: false })],
    jaNaFolha: new Set(),
  });
  assert.equal(result.rejeitadas.length, 1);
  assert.equal(result.rejeitadas[0].motivo, 'inativo');
});

// Review Focus #3: multiplicador negativo → valor_invalido
test('casarImportacao: rejeita valor_invalido quando multiplicador=-1 e sem valor manual', () => {
  const result = casarImportacao({
    linhasXlsx: [makeLinhaXlsx('COLABORADOR 003 EXEMPLO', { multiplicador: -1 })],
    elegiveis: [makeElegivel({ nome: 'COLABORADOR 003 EXEMPLO' })],
    jaNaFolha: new Set(),
  });
  assert.equal(result.rejeitadas.length, 1);
  assert.equal(result.rejeitadas[0].motivo, 'valor_invalido');
});

// Review Focus #3: multiplicador=0 e sem valor manual → valor_invalido
test('casarImportacao: rejeita valor_invalido quando multiplicador=0 e sem valor manual', () => {
  const result = casarImportacao({
    linhasXlsx: [makeLinhaXlsx('COLABORADOR 001 EXEMPLO', { multiplicador: 0 })],
    elegiveis: [makeElegivel({ nome: 'COLABORADOR 001 EXEMPLO' })],
    jaNaFolha: new Set(),
  });
  assert.equal(result.rejeitadas.length, 1);
  assert.equal(result.rejeitadas[0].motivo, 'valor_invalido');
});

// ---------------------------------------------------------------------------
// casarImportacao — sucesso
// ---------------------------------------------------------------------------

// Review Focus #1: acento inconsistente — xlsx "ÁLEZIS" casa com colaborador "Alezis"
test('casarImportacao: (Review #1) casa "ÁLEZIS" com colaborador cadastrado como "Alezis"', () => {
  const result = casarImportacao({
    linhasXlsx: [makeLinhaXlsx('ÁLEZIS EXEMPLO 004', { multiplicador: 0.3, salario: 999 })],
    elegiveis: [makeElegivel({ nome: 'Alezis Exemplo 004', salario: 6000 })],
    jaNaFolha: new Set(),
  });
  assert.equal(result.importadas.length, 1);
  assert.equal(result.rejeitadas.length, 0);
});

// usa snapshot_salario, não salario do xlsx
test('casarImportacao: multiplicador usa snapshot_salario do colaborador, não xlsx', () => {
  const result = casarImportacao({
    linhasXlsx: [makeLinhaXlsx('COLABORADOR 001 EXEMPLO', { salario: 9999, multiplicador: 0.5 })],
    elegiveis: [makeElegivel({ nome: 'COLABORADOR 001 EXEMPLO', salario: 5000 })],
    jaNaFolha: new Set(),
  });
  assert.equal(result.importadas.length, 1);
  assert.equal(result.importadas[0].valor_bruto, 2500);
  assert.equal(result.importadas[0].snapshot_salario, 5000);
});

// bonus manual usa valor do xlsx
test('casarImportacao: valor manual usa valorBruto do xlsx', () => {
  const result = casarImportacao({
    linhasXlsx: [makeLinhaXlsx('COLABORADOR 002 EXEMPLO', { valorBruto: 2500 })],
    elegiveis: [makeElegivel({ nome: 'COLABORADOR 002 EXEMPLO', salario: 5000 })],
    jaNaFolha: new Set(),
  });
  assert.equal(result.importadas.length, 1);
  assert.equal(result.importadas[0].valor_bruto, 2500);
});

// ---------------------------------------------------------------------------
// casarImportacao — prioridade de rejeição (duplicada > inativo > ...)
// ---------------------------------------------------------------------------

test('casarImportacao: duplicada tem prioridade sobre inativo', () => {
  const e = makeElegivel({ nome: 'COLABORADOR 001 EXEMPLO', ativo: false });
  const result = casarImportacao({
    linhasXlsx: [makeLinhaXlsx('COLABORADOR 001 EXEMPLO', { multiplicador: 0.5 })],
    elegiveis: [e],
    jaNaFolha: new Set([e.id]),
  });
  assert.equal(result.rejeitadas[0].motivo, 'duplicada');
});

test('casarImportacao: inativo tem prioridade sobre nao_elegivel', () => {
  const result = casarImportacao({
    linhasXlsx: [makeLinhaXlsx('COLABORADOR 001 EXEMPLO', { multiplicador: 0.5 })],
    elegiveis: [makeElegivel({ nome: 'COLABORADOR 001 EXEMPLO', ativo: false, tipo_contratacao: 'clt' as any })],
    jaNaFolha: new Set(),
  });
  assert.equal(result.rejeitadas[0].motivo, 'inativo');
});

// ---------------------------------------------------------------------------
// casarImportacao via fixture xlsx (integração leve)
// ---------------------------------------------------------------------------

test('casarImportacao: fixture xlsx — 6 linhas, mix importadas+rejeitadas', async () => {
  const buffer = fs.readFileSync(
    path.join(__dirname, 'fixtures', 'bonus-exemplo.xlsx'),
  ).buffer as ArrayBuffer;
  const linhasXlsx = await parseBonusXlsx(buffer);

  // Colaboradores que existem no fixture (nomes normalizados)
  const elegiveis: ColaboradorElegivel[] = [
    makeElegivel({ nome: 'COLABORADOR 001 EXEMPLO', salario: 5000 }),
    makeElegivel({ nome: 'COLABORADOR 002 EXEMPLO', salario: 5000 }),
    makeElegivel({ nome: 'COLABORADOR 003 EXEMPLO', salario: 5000 }),
    makeElegivel({ nome: 'Alezis Exemplo 004', salario: 6000 }),
    makeElegivel({ nome: 'COLABORADOR  005  EXEMPLO', salario: 7000 }),
    makeElegivel({ nome: 'COLABORADOR 006 EXEMPLO', salario: 8000 }),
  ];

  const result = casarImportacao({ linhasXlsx, elegiveis, jaNaFolha: new Set() });

  // 003 tem multiplicador=-1 → valor_invalido; os outros 5 importam
  assert.equal(result.rejeitadas.filter(r => r.motivo === 'valor_invalido').length, 1);
  assert.equal(result.importadas.length, 5, `esperava exatamente 5 importadas, got ${result.importadas.length}`);
});
