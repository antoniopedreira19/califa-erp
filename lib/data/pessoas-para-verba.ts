/**
 * Quem pode ser titular da verba — de produção, alimentação ou transporte
 * (decisões 164 e 171): os colaboradores ativos do RH e os freelas do cadastro
 * do RH (`freelancers`, desde 19/10/2026; antes a lista provisória `freelas`),
 * sem repetir quem está nos dois. Desde 01/12/2026 os freelas "Encerrado" no
 * módulo também entram, com `encerrado: true` — a UI os põe em grupo próprio
 * no fim da lista para evitar seleção por engano.
 *
 * A ficha do RH só abre para administrador e RH, e o cadastro de freelas
 * guarda o CPF; por isso a lista vem da função `pessoas_para_verba`, que
 * devolve só nome, função e o segundo dado da linha (contratação ou
 * cidade), e só para quem gera PP. O formulário carrega a lista quando a
 * verba nova é escolhida, e o servidor relê dela o nome que a PP guarda.
 */

import type { createClient } from "@/lib/supabase/server";
import { tipoContratacaoLabel, type TipoContratacao } from "@/lib/types";

export interface PessoaParaVerba {
  id: string;
  origem: "colaborador" | "freela";
  nome: string;
  funcao: string | null;
  /** A contratação (colaborador) ou a cidade (freela). */
  detalhe: string | null;
  /** O nome social do freela: entra na busca, não aparece na lista. */
  busca: string | null;
  /** Decisão 193: paga pelo cadastro — a ficha do RH tem conta ou PIX, ou o
   *  cadastro de freelas tem um PIX completo. Só o sim ou não, nunca o dado.
   *  Falso = o formulário pede o PIX ou a conta. */
  pagaPeloCadastro: boolean;
  /** 01/12/2026: freela "Encerrado" no módulo. A UI separa num grupo no fim
   *  da lista. Sempre falso para colaborador (a dedup por CPF já derruba
   *  freela encerrado que virou colaborador ativo). */
  encerrado: boolean;
}

const CONTRATACOES: ReadonlySet<string> = new Set(["pj", "mei", "clt_recibo", "clt", "estagio", "socio"]);

export async function carregarPessoasParaVerba(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
): Promise<PessoaParaVerba[]> {
  const { data, error } = await supabase.rpc("pessoas_para_verba", { p_tenant_id: tenantId });
  if (error) {
    console.error("[pessoas_para_verba]", error.message);
    return [];
  }
  const linhas = (data ?? []) as Array<{
    id: string;
    origem: "colaborador" | "freela";
    nome: string;
    funcao: string | null;
    detalhe: string | null;
    busca: string | null;
    paga_pelo_cadastro: boolean | null;
    encerrado: boolean | null;
  }>;
  return linhas
    .map((l) => ({
      id: l.id,
      origem: l.origem,
      nome: l.nome.trim(),
      funcao: l.funcao?.trim() || null,
      detalhe:
        l.origem === "colaborador" && l.detalhe && CONTRATACOES.has(l.detalhe)
          ? tipoContratacaoLabel(l.detalhe as TipoContratacao)
          : l.detalhe?.trim() || null,
      busca: l.busca?.trim() || null,
      pagaPeloCadastro: l.paga_pelo_cadastro === true,
      encerrado: l.encerrado === true,
    }))
    .sort((a, b) => {
      // Colaboradores > freelas ativos > freelas encerrados; nome pt-BR.
      const bucketA = a.origem === "colaborador" ? 0 : a.encerrado ? 2 : 1;
      const bucketB = b.origem === "colaborador" ? 0 : b.encerrado ? 2 : 1;
      return (
        bucketA - bucketB || a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" })
      );
    });
}
