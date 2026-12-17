/**
 * Áreas do colaborador (decisão 330). Lista fixa: o texto livre criava a
 * mesma área com grafias diferentes, que viravam grupos separados nos
 * filtros e nos gráficos. Área nova entra aqui.
 */
export const AREAS_COLABORADOR = [
  "CEO",
  "CONTEÚDO",
  "CRIAÇÃO",
  "CSC (adm/rh/jur)",
  "DIGITAL",
  "GROWTH",
  "PRODUÇÃO",
  "PROJETOS",
] as const;

export const ERRO_AREA_FORA_DA_LISTA = "Escolha uma área da lista.";

export function areaEstaNaLista(area: string): boolean {
  return (AREAS_COLABORADOR as readonly string[]).includes(area);
}

const chave = (texto: string) =>
  texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

/**
 * A área da lista que corresponde ao texto, sem olhar acento nem caixa
 * ("Projetos" → "PROJETOS"). Null quando nenhuma corresponde.
 */
export function areaDaLista(texto: string | null | undefined): string | null {
  if (!texto?.trim()) return null;
  const alvo = chave(texto);
  return AREAS_COLABORADOR.find((a) => chave(a) === alvo) ?? null;
}

/**
 * Valida a área que veio do formulário de edição. O valor antigo, fora da
 * lista, só passa quando é o que já está gravado: quem edita o telefone não
 * é obrigado a acertar a área junto.
 */
export function areaPodeSerGravada(
  nova: string | null,
  gravada: string | null,
): boolean {
  return nova === null || areaEstaNaLista(nova) || nova === gravada;
}
