/**
 * Importador de bônus PJ/MEI via planilha xlsx.
 *
 * Funções exportadas:
 *   normalizarNome  — NFD + remove diacríticos + lowercase + trim + colapsa whitespace
 *   parseBonusXlsx  — lê 1ª aba, header linha 1, retorna linhas não-em-branco
 *   casarImportacao — faz o match nome-normalizado e aplica regras de rejeição
 *
 * Ordem de rejeição: duplicada > inativo > nao_elegivel > nao_encontrado > valor_invalido
 */

import ExcelJS from 'exceljs';
import { calcularValorBonus } from './calc';

// ---------------------------------------------------------------------------
// Tipos públicos
// ---------------------------------------------------------------------------

export type ColaboradorElegivel = {
  id: string;
  nome: string;
  /** Híbridos (`clt_recibo`) entram pela parte PJ do bônus — valor cheio como PJ. */
  tipo_contratacao: 'pj' | 'mei' | 'clt_recibo';
  salario: number;
  ativo: boolean;
};

export type LinhaImportada = {
  nome_xlsx: string;
  colaborador_id: string;
  snapshot_salario: number;
  multiplicador: number | null;
  valor_bruto: number;
};

export type LinhaRejeitada = {
  nome_xlsx: string;
  motivo: 'nao_encontrado' | 'nao_elegivel' | 'duplicada' | 'valor_invalido' | 'inativo';
};

export type LinhaXlsx = {
  nome: string;
  salario: number | null;
  multiplicador: number | null;
  valorBruto: number | null;
};

// ---------------------------------------------------------------------------
// normalizarNome
// ---------------------------------------------------------------------------

/**
 * NFD + remove combining diacritics + lowercase + trim + colapsa whitespace.
 */
export function normalizarNome(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // remove diacritics
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

// ---------------------------------------------------------------------------
// parseBonusXlsx
// ---------------------------------------------------------------------------

/**
 * Lê a 1ª aba de um xlsx.
 * Header esperado na linha 1: URSO | SALÁRIO ATUAL | % | BÔNUS
 * Linhas 2+: retorna apenas as que têm pelo menos um valor não-nulo (ignora blank).
 */
export async function parseBonusXlsx(buffer: ArrayBuffer): Promise<LinhaXlsx[]> {
  const wb = new ExcelJS.Workbook();
  // ExcelJS.load aceita ArrayBuffer diretamente nas versões recentes; Buffer.from
  // envolve em Buffer<ArrayBuffer> genérico que colide com o typing esperado.
  await wb.xlsx.load(buffer as ArrayBuffer);

  const ws = wb.worksheets[0];
  if (!ws) throw new Error('Planilha sem abas');

  const linhas: LinhaXlsx[] = [];

  ws.eachRow((row, rowNumber) => {
    // Pular header (linha 1)
    if (rowNumber === 1) return;

    const nomeRaw = row.getCell(1).value;
    const salarioRaw = row.getCell(2).value;
    const multiplicadorRaw = row.getCell(3).value;
    const valorBrutoRaw = row.getCell(4).value;

    // Linha em branco: todos os campos sem valor textual/numérico
    if (nomeRaw == null && salarioRaw == null && multiplicadorRaw == null && valorBrutoRaw == null) {
      return;
    }

    const nome = nomeRaw != null ? String(nomeRaw).trim() : '';

    // Linha sem nome também é ignorada
    if (!nome) return;

    linhas.push({
      nome,
      salario: toNumberOrNull(salarioRaw),
      multiplicador: toNumberOrNull(multiplicadorRaw),
      valorBruto: toNumberOrNull(valorBrutoRaw),
    });
  });

  return linhas;
}

function toNumberOrNull(v: ExcelJS.CellValue): number | null {
  if (v == null) return null;
  const n = Number(v);
  return isNaN(n) ? null : n;
}

// ---------------------------------------------------------------------------
// casarImportacao
// ---------------------------------------------------------------------------

/**
 * Para cada linha xlsx:
 *   1. Normaliza o nome.
 *   2. Busca em elegiveis pelo nome normalizado.
 *   3. Aplica ordem de rejeição: duplicada > inativo > nao_elegivel > nao_encontrado > valor_invalido.
 *   4. Se passar, calcula valor_bruto via calcularValorBonus (usando snapshot_salario do colaborador).
 */
export function casarImportacao({
  linhasXlsx,
  elegiveis,
  jaNaFolha,
}: {
  linhasXlsx: LinhaXlsx[];
  elegiveis: ColaboradorElegivel[];
  jaNaFolha: Set<string>;
}): { importadas: LinhaImportada[]; rejeitadas: LinhaRejeitada[] } {
  // Pré-indexar elegiveis por nome normalizado para O(1) lookup
  const index = new Map<string, ColaboradorElegivel>();
  for (const e of elegiveis) {
    index.set(normalizarNome(e.nome), e);
  }

  const importadas: LinhaImportada[] = [];
  const rejeitadas: LinhaRejeitada[] = [];

  for (const linha of linhasXlsx) {
    const nomeNorm = normalizarNome(linha.nome);
    const colab = index.get(nomeNorm);

    // -------------------------------------------------------------------------
    // Ordem de rejeição: duplicada > inativo > nao_elegivel > nao_encontrado > valor_invalido
    // -------------------------------------------------------------------------

    // 1. Encontrado?
    if (!colab) {
      rejeitadas.push({ nome_xlsx: linha.nome, motivo: 'nao_encontrado' });
      continue;
    }

    // 2. Duplicada (prioritário sobre tudo quando colaborador existe)
    if (jaNaFolha.has(colab.id)) {
      rejeitadas.push({ nome_xlsx: linha.nome, motivo: 'duplicada' });
      continue;
    }

    // 3. Inativo
    if (!colab.ativo) {
      rejeitadas.push({ nome_xlsx: linha.nome, motivo: 'inativo' });
      continue;
    }

    // 4. Elegibilidade (PJ, MEI e híbridos CLT+Recibo — este último entra pela parte PJ)
    if (
      colab.tipo_contratacao !== 'pj' &&
      colab.tipo_contratacao !== 'mei' &&
      colab.tipo_contratacao !== 'clt_recibo'
    ) {
      rejeitadas.push({ nome_xlsx: linha.nome, motivo: 'nao_elegivel' });
      continue;
    }

    // 5. Valor inválido (tentativa de calcular antes de aceitar)
    let valorBruto: number;
    try {
      const calc = calcularValorBonus({
        salario: colab.salario,
        multiplicador: linha.multiplicador,
        valorManual: linha.valorBruto,
      });
      valorBruto = calc.valor;
    } catch {
      rejeitadas.push({ nome_xlsx: linha.nome, motivo: 'valor_invalido' });
      continue;
    }

    importadas.push({
      nome_xlsx: linha.nome,
      colaborador_id: colab.id,
      snapshot_salario: colab.salario,
      multiplicador: linha.multiplicador,
      valor_bruto: valorBruto,
    });
  }

  return { importadas, rejeitadas };
}
