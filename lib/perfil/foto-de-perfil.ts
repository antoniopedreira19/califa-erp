/**
 * Foto de perfil: regras puras, sem I/O.
 *
 * A foto é a MESMA do cadastro de boas-vindas: o documento tipo "foto" em
 * `colaboradores_documentos` (bucket `colaboradores-documentos`), com o
 * atalho em `colaboradores.foto_path`.
 *
 * - Cada pessoa troca só a própria foto, no "Editar" do /perfil.
 * - Aparece no cabeçalho do /perfil e no avatar do rodapé da barra lateral.
 * - No Editar, o navegador aceita JPG, PNG ou WebP até 5 MB, recorta em
 *   quadrado e envia um JPEG de 400x400.
 * - A imagem é servida por /api/perfil/foto, só para a própria pessoa. O
 *   caminho do arquivo (novo a cada envio) vai na URL como versão, para o
 *   navegador guardar a imagem em cache até ela mudar.
 */

export const FOTO_TAMANHO_MAX_MB = 5;
export const FOTO_TAMANHO_MAX_BYTES = FOTO_TAMANHO_MAX_MB * 1024 * 1024;
export const FOTO_MIME_ACEITOS = ["image/jpeg", "image/png", "image/webp"];
/** Lado, em px, do JPEG quadrado enviado pelo Editar. */
export const FOTO_LADO_SAIDA = 400;

/**
 * URL da foto da própria pessoa, ou null para mostrar as iniciais.
 * HEIC/HEIF (aceitos no cadastro de boas-vindas) não abrem no navegador:
 * nesses casos ficam as iniciais até a pessoa trocar a foto no Editar.
 */
export function urlDaFotoDePerfil(fotoPath: string | null | undefined): string | null {
  if (!fotoPath) return null;
  if (/\.(heic|heif)$/i.test(fotoPath)) return null;
  const arquivo = fotoPath.split("/").pop() ?? fotoPath;
  return `/api/perfil/foto?v=${encodeURIComponent(arquivo)}`;
}

/**
 * URL da foto de outro colaborador, para a página de detalhes em RH.
 * Servida por /api/rh/colaboradores/[id]/foto, só para admin/rh/financeiro.
 */
export function urlDaFotoDoColaborador(
  colaboradorId: string,
  fotoPath: string | null | undefined,
): string | null {
  if (!fotoPath) return null;
  if (/\.(heic|heif)$/i.test(fotoPath)) return null;
  const arquivo = fotoPath.split("/").pop() ?? fotoPath;
  return `/api/rh/colaboradores/${encodeURIComponent(colaboradorId)}/foto?v=${encodeURIComponent(arquivo)}`;
}

/** Mensagem de erro do arquivo escolhido no Editar, ou null quando serve. */
export function erroDoArquivoDeFoto(arquivo: {
  type: string;
  size: number;
}): string | null {
  if (!FOTO_MIME_ACEITOS.includes(arquivo.type)) {
    return "Escolha uma imagem JPG, PNG ou WebP.";
  }
  if (arquivo.size > FOTO_TAMANHO_MAX_BYTES) {
    return `A imagem passa de ${FOTO_TAMANHO_MAX_MB} MB. Escolha uma menor.`;
  }
  return null;
}
