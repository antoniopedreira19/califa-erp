/**
 * Helper puro para derivar o estado visual de uma linha do 13º salário,
 * SEPARADO POR PARCELA. Cada linha tem dois estados paralelos independentes:
 * um da 1ª parcela e um da 2ª. Não existe "estado da linha" unificado —
 * as parcelas tramitam no Financeiro em paralelo.
 */

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------

export type Parcela = 1 | 2;

export type EstadoParcela =
  | "pendente" // há valor a enviar e ainda não foi criada folha_pagamento
  | "enviada" // folha_pagamento status=enviada
  | "aprovada" // folha_pagamento status=aprovada
  | "paga" // folha_pagamento status=paga
  | "devolvida" // folha_pagamento status=pendente_correcao
  | "sem_valor" // parcela calculada = 0 (ex: adiantou tudo na 1ª)
  | "sem_direito"; // avos=0

export interface FolhaResumida {
  tipo: "decimo_terceiro_1a_parcela" | "decimo_terceiro_2a_parcela";
  status: string;
}

export interface LinhaValores {
  avos: number;
  primeira_parcela: number;
  segunda_parcela: number;
}

// ---------------------------------------------------------------------------
// Função pura por parcela (testável sem mock)
// ---------------------------------------------------------------------------

export function estadoDaParcela(
  linha: LinhaValores,
  parcela: Parcela,
  folhas: FolhaResumida[],
): EstadoParcela {
  if (linha.avos === 0) return "sem_direito";

  const valor =
    parcela === 1 ? linha.primeira_parcela : linha.segunda_parcela;
  if (valor === 0) return "sem_valor";

  const tipoAlvo =
    parcela === 1 ? "decimo_terceiro_1a_parcela" : "decimo_terceiro_2a_parcela";
  const fp = folhas.find((f) => f.tipo === tipoAlvo);

  if (!fp) return "pendente";
  if (fp.status === "pendente_correcao") return "devolvida";
  if (fp.status === "enviada") return "enviada";
  if (fp.status === "aprovada") return "aprovada";
  if (fp.status === "paga") return "paga";

  // fallback defensivo (status inesperado) — trata como pendente
  return "pendente";
}

// ---------------------------------------------------------------------------
// Helper: retorna true se a parcela aceita envio (checkbox visível)
// ---------------------------------------------------------------------------

export function parcelaAceitaEnvio(estado: EstadoParcela): boolean {
  return estado === "pendente" || estado === "devolvida";
}
