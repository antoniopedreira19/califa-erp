import { VERSAO_LEITURA_DOCUMENTO, lerDadosBrutosDoDocumento, type DadosBrutosDocumento } from "@/lib/ia/ler-nf";
import { extrairTextoDoPdf, lerPeloTexto } from "@/lib/ia/texto-da-nf";
import { emissorLido } from "@/lib/nf/emissor-da-nf";
import type { createClient } from "@/lib/supabase/server";
import type { DocumentoTipo } from "@/lib/types";

/** A IA costuma responder em poucos segundos; passou disto, a nota entra
 *  como "não lida" em vez de segurar quem está anexando. */
const ESPERA_DA_IA_MS = 30_000;

/**
 * Decisão 322: que documento é e quem o emitiu, pelo texto do PDF e pela IA.
 * Só no servidor. Nunca falha: sem leitura, volta tudo nulo. A leitura da IA
 * é a mesma da aprovação (mesmo cache, por arquivo), que assim já encontra a
 * nota lida.
 */
export async function lerEmissorDoArquivo(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
  arquivo: Buffer,
  hash: string,
  cnpjDoCadastro: string | null,
): Promise<{ tipo: DocumentoTipo | null; emissor: string | null }> {
  const [texto, dados, estabs] = await Promise.all([
    // Uma cópia em Uint8Array: o pdf-parse recusa o Buffer ("bad XRef entry")
    // nas versões novas do Node.
    extrairTextoDoPdf(new Uint8Array(arquivo) as Buffer),
    lerComCache(supabase, tenantId, arquivo, hash),
    supabase.from("fiscal_estabelecimentos").select("cnpj").eq("tenant_id", tenantId),
  ]);
  const proprios = new Set(
    ((estabs.data ?? []) as Array<{ cnpj: string | null }>).map((e) => (e.cnpj ?? "").replace(/\D/g, "")).filter(Boolean),
  );
  return {
    tipo: dados?.tipo_documento ?? null,
    emissor: emissorLido({
      porTexto: texto ? lerPeloTexto(texto, proprios).cnpj : null,
      porIA: dados?.cnpj_emissor ?? null,
      tomador: dados?.cnpj_tomador ?? null,
      proprios,
      cnpjDoCadastro,
    }),
  };
}

async function lerComCache(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
  arquivo: Buffer,
  hash: string,
): Promise<DadosBrutosDocumento | null> {
  const { data: cache } = await supabase
    .from("nf_extracao_cache")
    .select("dados")
    .eq("tenant_id", tenantId)
    .eq("hash_sha256", hash)
    .eq("modelo", VERSAO_LEITURA_DOCUMENTO)
    .maybeSingle();
  if (cache) return cache.dados as DadosBrutosDocumento;
  let relogio: ReturnType<typeof setTimeout> | undefined;
  try {
    const { dados } = await Promise.race([
      lerDadosBrutosDoDocumento(arquivo),
      new Promise<never>((_, recusar) => {
        relogio = setTimeout(() => recusar(new Error("A leitura passou do tempo.")), ESPERA_DA_IA_MS);
      }),
    ]);
    await supabase
      .from("nf_extracao_cache")
      .insert({ tenant_id: tenantId, hash_sha256: hash, dados, modelo: VERSAO_LEITURA_DOCUMENTO });
    return dados;
  } catch (err) {
    console.error("[nf.leitura-do-envio]", err instanceof Error ? err.message : err);
    return null;
  } finally {
    clearTimeout(relogio);
  }
}
