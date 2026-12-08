// Formatação de moeda e deltas pro People Dashboard.
// Usa U+2212 (minus sign) nos negativos para combinar com o visual do ERP.

export function formatarBRLAbreviado(valor: number): string {
  const abs = Math.abs(valor);
  const sinal = valor < 0 ? "−" : "";
  if (abs >= 1_000_000) {
    const v = (abs / 1_000_000).toFixed(1).replace(".", ",");
    return `${sinal}R$ ${v}M`;
  }
  if (abs >= 10_000) {
    const v = Math.round(abs / 1_000).toString();
    return `${sinal}R$ ${v}k`;
  }
  if (abs >= 1_000) {
    const v = (abs / 1_000).toFixed(1).replace(".", ",");
    return `${sinal}R$ ${v}k`;
  }
  return `${sinal}R$ ${Math.round(abs)}`;
}

export function formatarBRLCompleto(valor: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(valor);
}

export function formatarDelta(
  atual: number,
  anterior: number,
): { texto: string; sinal: "+" | "−" | "=" } {
  const diff = atual - anterior;
  if (diff === 0) return { texto: "0", sinal: "=" };
  if (diff > 0) return { texto: `+${diff}`, sinal: "+" };
  return { texto: `−${Math.abs(diff)}`, sinal: "−" };
}
