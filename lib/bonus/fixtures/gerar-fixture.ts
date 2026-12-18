/**
 * Gera o arquivo bonus-exemplo.xlsx para testes do importador de bônus.
 *
 * Executar uma vez:
 *   tsx lib/bonus/fixtures/gerar-fixture.ts
 *
 * Cenários cobertos:
 *   - Row 2: multiplicador-only (% preenchido, bônus vazio)       → COLABORADOR 001 EXEMPLO
 *   - Row 3: bonus-only (% vazio, bônus preenchido)               → COLABORADOR 002 EXEMPLO
 *   - Row 4: linha em branco (deve ser ignorada pelo parser)
 *   - Row 5: multiplicador negativo (valor inválido)               → COLABORADOR 003 EXEMPLO
 *   - Row 6: variação de acento ("ÁLEZIS" → match com "Alezis")   → ÁLEZIS EXEMPLO 004
 *   - Row 7: espaço extra no nome                                  → COLABORADOR  005  EXEMPLO
 *   - Row 8: multiplicador + bonus ambos preenchidos               → COLABORADOR 006 EXEMPLO
 */

import ExcelJS from 'exceljs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT = path.join(__dirname, 'bonus-exemplo.xlsx');

async function main() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Bônus');

  // Linha 1: header com acentos conforme especificação
  ws.addRow(['URSO', 'SALÁRIO ATUAL', '%', 'BÔNUS']);

  // Row 2: multiplicador-only
  ws.addRow(['COLABORADOR 001 EXEMPLO', 5000, 0.5, null]);

  // Row 3: bonus-only
  ws.addRow(['COLABORADOR 002 EXEMPLO', 5000, null, 2500]);

  // Row 4: linha em branco (todos null)
  ws.addRow([null, null, null, null]);

  // Row 5: multiplicador negativo (valor_invalido)
  ws.addRow(['COLABORADOR 003 EXEMPLO', 5000, -1, null]);

  // Row 6: variação de acento — "ÁLEZIS" para testar match normalizado (Review Focus #1)
  ws.addRow(['ÁLEZIS EXEMPLO 004', 6000, 0.3, null]);

  // Row 7: espaço extra no nome (deve normalizar corretamente)
  ws.addRow(['COLABORADOR  005  EXEMPLO', 7000, 0.4, null]);

  // Row 8: multiplicador + bonus ambos preenchidos (multiplicador tem precedência)
  ws.addRow(['COLABORADOR 006 EXEMPLO', 8000, 0.25, 999]);

  await wb.xlsx.writeFile(OUTPUT);
  console.log(`Gerado: ${OUTPUT}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
