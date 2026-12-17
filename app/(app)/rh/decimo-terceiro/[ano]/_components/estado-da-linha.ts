/**
 * Helper puro para derivar o estado visual de uma linha do 13º salário.
 * Sem JSX — importável de testes e de componentes sem restrição de extensão.
 */

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------

export type EstadoLinha =
  | "1a_pendente"
  | "1a_enviada"
  | "1a_aprovada"
  | "1a_devolvida"
  | "2a_pendente"
  | "2a_enviada"
  | "2a_aprovada"
  | "2a_devolvida"
  | "concluido"
  | "sem_direito";

export interface FolhaResumida {
  tipo: "decimo_terceiro_1a_parcela" | "decimo_terceiro_2a_parcela";
  status: string;
}

// ---------------------------------------------------------------------------
// Função pura (testável sem mock)
// ---------------------------------------------------------------------------

/**
 * Deriva o estado atual de uma linha do 13º a partir dos avos e das
 * folhas_pagamento existentes para essa linha.
 *
 * Função pura: sem efeitos colaterais, sem dependências de módulo externo.
 */
export function estadoDaLinha(
  linha: { avos: number },
  folhas: FolhaResumida[],
): EstadoLinha {
  if (linha.avos === 0) return "sem_direito";

  const fp1 = folhas.find((f) => f.tipo === "decimo_terceiro_1a_parcela");
  const fp2 = folhas.find((f) => f.tipo === "decimo_terceiro_2a_parcela");

  // 1ª parcela ainda não existe
  if (!fp1) return "1a_pendente";
  // 1ª devolvida
  if (fp1.status === "pendente_correcao") return "1a_devolvida";
  // 1ª em andamento (ainda não paga)
  if (fp1.status === "enviada") return "1a_enviada";
  if (fp1.status === "aprovada") return "1a_aprovada";

  // 1ª paga → avaliar 2ª  (fp1.status === "paga")
  if (!fp2) return "2a_pendente";
  if (fp2.status === "pendente_correcao") return "2a_devolvida";
  if (fp2.status === "enviada") return "2a_enviada";
  if (fp2.status === "aprovada") return "2a_aprovada";
  if (fp2.status === "paga") return "concluido";

  // fallback defensivo (2ª existe mas status inesperado)
  return "2a_pendente";
}

// ---------------------------------------------------------------------------
// Helper: retorna true se a linha deve exibir checkbox de seleção
// ---------------------------------------------------------------------------

export function linhaTemPendente(estado: EstadoLinha): boolean {
  return (
    estado === "1a_pendente" ||
    estado === "1a_devolvida" ||
    estado === "2a_pendente" ||
    estado === "2a_devolvida"
  );
}
