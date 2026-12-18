/**
 * Calcula o valor do bônus baseado em multiplicador ou valor manual.
 *
 * Regra:
 * - Se multiplicador != null e multiplicador > 0: valor = round2(salario * multiplicador), origem = 'multiplicador'
 * - Senão: valor = valorManual, origem = 'manual'
 * - Lança erro se multiplicador é null/0 e valorManual é null/inválido
 */

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function calcularValorBonus({
  salario,
  multiplicador,
  valorManual,
}: {
  salario: number;
  multiplicador: number | null;
  valorManual: number | null;
}): {
  valor: number;
  origem: 'multiplicador' | 'manual';
} {
  // Se multiplicador é válido (não null e > 0), usar multiplicador
  if (multiplicador !== null && multiplicador > 0) {
    return {
      valor: round2(salario * multiplicador),
      origem: 'multiplicador',
    };
  }

  // Senão, usar valor manual
  if (valorManual !== null && valorManual > 0) {
    return {
      valor: valorManual,
      origem: 'manual',
    };
  }

  // Se chegou aqui, ambos são inválidos
  throw new Error('Multiplicador e valor manual ambos inválidos');
}
