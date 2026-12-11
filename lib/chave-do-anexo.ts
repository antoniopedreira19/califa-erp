/**
 * O caminho do anexo no Storage, sem o nome que o usuário deu ao arquivo
 * (11/12/2026).
 *
 * O caminho vira o endereço do envio (`/storage/v1/object/<bucket>/<caminho>`),
 * e bloqueador de anúncios barra endereço pelo texto. A EasyList Portuguese,
 * que o uBlock liga sozinho em navegador em português, tem a regra
 * `_publicidade_`: a NF "CALIFÓRNIA FILMES E PUBLICIDADE LTDA.pdf" virava
 * `..._FILMES_E_PUBLICIDADE_LTDA.pdf`, o navegador cancelava o pedido antes
 * de sair (nem o OPTIONS chegava ao Supabase) e a tela só via "Failed to
 * fetch". Toda NF emitida para a California traz "Publicidade" na razão
 * social, e outras palavras (`_ad_`, `-banner-`…) caem em regras parecidas.
 *
 * O nome original continua em `arquivo_nome_original`, que é o que as telas,
 * o ZIP das NFs e a leitura da IA usam; o caminho leva só o id e a extensão.
 */

const EXTENSAO_DO_TIPO: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export function chaveDoAnexo(
  prefixo: string,
  id: string,
  arquivo: { name: string; type: string },
): string {
  // `arquivo.name` fica de fora de propósito: ver o comentário do topo.
  const ext = EXTENSAO_DO_TIPO[arquivo.type];
  return ext ? `${prefixo}${id}.${ext}` : `${prefixo}${id}`;
}
