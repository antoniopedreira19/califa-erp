"use server";

/**
 * Decisão 285 (23/11/2026): o que o formulário do lançamento avulso carrega
 * ao abrir, além das listas que as cinco telas que o abrem já lhe passam
 * (empresas, regionais, plano de contas, fornecedores, clientes, cartões):
 *
 * - os CNPJs tomadores da NF e o tomador que cada regional/empresa sugere
 *   (decisão 156, como no desembolso);
 * - a tabela de rateio (TD) vigente de cada empresa;
 * - o cadastro fiscal (vencimento das guias da retenção);
 * - na edição, os documentos e as retenções da conta.
 *
 * Uma leitura só, na abertura: as telas que abrem o formulário não mudam.
 */

import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { carregarCadastroFiscal, formatarCnpj, type CadastroFiscal } from "@/lib/fiscal/cadastro";
import { tomadoresPadrao } from "@/lib/fiscal/nf-da-pp";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import {
  IMPOSTOS_RETIDOS,
  type ContaAvulsa,
  type DocumentoTipo,
  type ImpostoDaRetencao,
  type ImpostoRetido,
  type RegimeTributarioFornecedor,
} from "@/lib/types";

export interface TabelaDoTd {
  ano: number;
  partes: Array<{ regional_id: string; nome: string; percentual: number }>;
}

export interface DocumentoGravadoDoAvulso {
  id: string;
  arquivo_path: string;
  arquivo_nome_original: string;
  arquivo_tamanho_bytes: number;
  arquivo_mimetype: string;
  documento_tipo: DocumentoTipo | null;
  documento_numero: string | null;
  nf_data_emissao: string | null;
  nf_valor: number | null;
  nf_tomador_estabelecimento_id: string | null;
  nf_valor_na_conta: number | null;
  created_at: string;
}

export interface ContextoDoLancamentoAvulso {
  tomadores: Array<{ id: string; nome: string; cnpj: string }>;
  tomadorPadrao: { porRegional: Record<string, string>; porEmpresa: Record<string, string>; geral: string | null };
  /** A tabela de TD vigente, por empresa (sem tabela = sem chave). */
  td: Record<string, TabelaDoTd>;
  cadastro: CadastroFiscal;
  /** Na edição: os documentos (na NF, com os dados do registro atual da nota). */
  anexos: DocumentoGravadoDoAvulso[];
  /** Na edição: as retenções decididas no lançamento. */
  retencoes: Array<{ imposto: ImpostoDaRetencao; aliquota: number; motivo: string | null }>;
  /** Na edição de uma parcela de compra no cartão: a NF é da compra inteira,
   *  então o limite das NFs é o total da compra, menos as NFs que já estão
   *  nas outras parcelas. Fora disso, null. */
  compraParcelada: { total: number; parcelas: number; nfsNasOutrasParcelas: number } | null;
}

type Resultado = { ok: true; contexto: ContextoDoLancamentoAvulso } | { ok: false; message: string };

const ERRO = "Não foi possível carregar o formulário. Feche e abra de novo.";

export async function contextoDoLancamentoAvulso(contaId: string | null): Promise<Resultado> {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    return { ok: false, message: "Apenas admin ou financeiro pode executar esta ação." };
  }
  const tenantId = session.activeTenant.id;
  const supabase = createClient();
  const ano = Number(hojeEmSaoPauloIso().slice(0, 4));
  const id = contaId && /^[0-9a-f-]{36}$/i.test(contaId) ? contaId : null;

  const [empresasRes, estabRes, porRegionalRes, tdRes, cadastro, anexosRes, retencoesRes] = await Promise.all([
    supabase.from("empresas").select("id, cnpj, principal").eq("tenant_id", tenantId).eq("ativo", true),
    supabase
      .from("fiscal_estabelecimentos")
      .select("id, nome, cnpj, ativo, papel, ordem")
      .eq("tenant_id", tenantId)
      .eq("ativo", true)
      .order("ordem")
      .order("nome"),
    supabase.from("fiscal_cnpj_da_pp_por_regional").select("regional_id, estabelecimento_id").eq("tenant_id", tenantId),
    supabase
      .from("empresas_rateios_regionais")
      .select("empresa_id, ano_vigencia, regional_id, percentual, regional:regionais(nome)")
      .eq("tenant_id", tenantId)
      .lte("ano_vigencia", ano),
    carregarCadastroFiscal(supabase, tenantId),
    id
      ? supabase
          .from("contas_avulsas_anexos")
          .select(
            "id, arquivo_path, arquivo_nome_original, arquivo_tamanho_bytes, arquivo_mimetype, documento_tipo, documento_numero, " +
              "nf_data_emissao, nf_valor, nf_tomador_estabelecimento_id, nf_valor_na_conta, created_at, " +
              "nota:notas_fiscais_fornecedor(numero, data_emissao, valor, tomador_estabelecimento_id)",
          )
          .eq("conta_avulsa_id", id)
          .eq("tenant_id", tenantId)
          .order("created_at")
      : Promise.resolve({ data: [], error: null }),
    id
      ? supabase.from("contas_avulsas_retencoes").select("imposto, aliquota, motivo").eq("conta_avulsa_id", id).eq("tenant_id", tenantId)
      : Promise.resolve({ data: [], error: null }),
  ]);
  for (const [nome, r] of [
    ["empresas", empresasRes],
    ["estabelecimentos", estabRes],
    ["cnpj_por_regional", porRegionalRes],
    ["td", tdRes],
    ["anexos", anexosRes],
    ["retencoes", retencoesRes],
  ] as const) {
    if (r.error) {
      console.error(`[avulsa.contexto.${nome}]`, r.error.message);
      return { ok: false, message: ERRO };
    }
  }

  const estabelecimentos = ((estabRes.data ?? []) as Array<{
    id: string;
    nome: string;
    cnpj: string | null;
    ativo: boolean;
    papel: string;
    ordem: number | null;
  }>).filter((e) => typeof e.cnpj === "string" && e.cnpj.replace(/\D/g, "").length === 14);
  const padrao = tomadoresPadrao(
    estabelecimentos.map((e) => ({ id: e.id, cnpj: e.cnpj, ativo: e.ativo === true, papel: e.papel, ordem: Number(e.ordem ?? 0) })),
    ((empresasRes.data ?? []) as Array<{ id: string; cnpj: string | null; principal: boolean | null }>).map((e) => ({
      id: e.id,
      cnpj: e.cnpj,
      principal: e.principal === true,
    })),
  );
  const ativos = new Set(estabelecimentos.map((e) => e.id));
  const porRegional: Record<string, string> = {};
  for (const r of (porRegionalRes.data ?? []) as Array<{ regional_id: string; estabelecimento_id: string }>) {
    if (ativos.has(r.estabelecimento_id)) porRegional[r.regional_id] = r.estabelecimento_id;
  }

  // A tabela vigente de cada empresa: o ano atual, ou o último antes dele.
  const td: Record<string, TabelaDoTd> = {};
  for (const l of (tdRes.data ?? []) as unknown as Array<{
    empresa_id: string;
    ano_vigencia: number;
    regional_id: string;
    percentual: number | string;
    regional: { nome: string } | null;
  }>) {
    const atual = td[l.empresa_id];
    if (atual && atual.ano > l.ano_vigencia) continue;
    if (!atual || atual.ano < l.ano_vigencia) td[l.empresa_id] = { ano: l.ano_vigencia, partes: [] };
    td[l.empresa_id].partes.push({ regional_id: l.regional_id, nome: l.regional?.nome ?? "—", percentual: Number(l.percentual) });
  }
  for (const [empresa, t] of Object.entries(td)) {
    t.partes.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    if (Math.abs(t.partes.reduce((s, p) => s + p.percentual, 0) - 100) > 0.01) delete td[empresa];
  }

  // Na NF, o registro atual da nota vale mais que a cópia no anexo: o
  // "Editar registro" das Notas Fiscais corrige a nota, não o anexo.
  const anexos = ((anexosRes.data ?? []) as unknown as Array<
    Omit<DocumentoGravadoDoAvulso, "nf_valor" | "nf_valor_na_conta" | "arquivo_tamanho_bytes"> & {
      nf_valor: number | string | null;
      nf_valor_na_conta: number | string | null;
      arquivo_tamanho_bytes: number | string;
      nota: { numero: string; data_emissao: string; valor: number | string; tomador_estabelecimento_id: string } | null;
    }
  >).map(({ nota, ...a }) => ({
    ...a,
    arquivo_tamanho_bytes: Number(a.arquivo_tamanho_bytes),
    documento_numero: nota?.numero ?? a.documento_numero,
    nf_data_emissao: nota?.data_emissao ?? a.nf_data_emissao,
    nf_valor: nota ? Number(nota.valor) : a.nf_valor == null ? null : Number(a.nf_valor),
    nf_tomador_estabelecimento_id: nota?.tomador_estabelecimento_id ?? a.nf_tomador_estabelecimento_id,
    nf_valor_na_conta: a.nf_valor_na_conta == null ? null : Number(a.nf_valor_na_conta),
  }));

  const compraParcelada = id ? await compraParceladaDa(supabase, tenantId, id) : null;

  return {
    ok: true,
    contexto: {
      compraParcelada,
      tomadores: estabelecimentos.map((e) => ({ id: e.id, nome: e.nome, cnpj: formatarCnpj(e.cnpj) })),
      tomadorPadrao: { porRegional, porEmpresa: padrao.porEmpresa, geral: padrao.geral },
      td,
      cadastro,
      anexos,
      retencoes: ((retencoesRes.data ?? []) as Array<{ imposto: ImpostoDaRetencao; aliquota: number | string; motivo: string | null }>).map((r) => ({
        imposto: r.imposto,
        aliquota: Number(r.aliquota),
        motivo: r.motivo ?? null,
      })),
    },
  };
}

/** A última retenção numa baixa do mesmo fornecedor, para o "Repetir" (a
 *  mesma de onde a aprovação da PP repete: `vw_retencao_mais_recente`). */
export interface UltimaRetencaoDoAvulso {
  referencia: string;
  aliquotas: Partial<Record<ImpostoRetido, number>>;
}

/** O regime do fornecedor escolhido (as travas da retenção: Simples, MEI) e,
 *  decisão 286, a última retenção dele, para o "Repetir". */
export async function regimeDoFornecedorDoAvulso(
  fornecedorId: string,
): Promise<{ ok: true; regime: RegimeTributarioFornecedor | null; ultima: UltimaRetencaoDoAvulso | null } | { ok: false }> {
  const session = await requireSession();
  if (!/^[0-9a-f-]{36}$/i.test(fornecedorId)) return { ok: false };
  const supabase = createClient();
  const tenantId = session.activeTenant.id;
  const [fornecedorRes, ultimaRes] = await Promise.all([
    supabase
      .from("fornecedores")
      .select("regime_tributario")
      .eq("id", fornecedorId)
      .eq("tenant_id", tenantId)
      .maybeSingle<{ regime_tributario: RegimeTributarioFornecedor | null }>(),
    supabase
      .from("vw_retencao_mais_recente")
      .select("referencia, aliquotas")
      .eq("tenant_id", tenantId)
      .eq("natureza", "saida")
      .eq("parte_id", fornecedorId)
      .maybeSingle<{ referencia: string | null; aliquotas: Record<string, number | string> | null }>(),
  ]);
  if (fornecedorRes.error) return { ok: false };
  const aliquotas: Partial<Record<ImpostoRetido, number>> = {};
  for (const [imposto, a] of Object.entries(ultimaRes.data?.aliquotas ?? {})) {
    const x = Number(a);
    if (IMPOSTOS_RETIDOS.some((i) => i.imposto === imposto) && x > 0 && x < 100) aliquotas[imposto as ImpostoRetido] = x;
  }
  const ultima = ultimaRes.data?.referencia && Object.keys(aliquotas).length > 0 ? { referencia: ultimaRes.data.referencia, aliquotas } : null;
  return { ok: true, regime: fornecedorRes.data?.regime_tributario ?? null, ultima };
}

/** Decisão 286: a conta avulsa para o formulário de edição aberto pela
 *  linha da conciliação (a mesma leitura da página do avulso). */
export async function contaAvulsaParaEditar(
  contaAvulsaId: string,
): Promise<{ ok: true; conta: ContaAvulsa; rateio: Array<{ regional_id: string; percentual: number }> } | { ok: false; message: string }> {
  const session = await requireSession();
  if (!/^[0-9a-f-]{36}$/i.test(contaAvulsaId)) return { ok: false, message: "Conta avulsa não encontrada." };
  const supabase = createClient();
  const tenantId = session.activeTenant.id;
  const [contaRes, rateioRes] = await Promise.all([
    supabase.from("contas_avulsas").select("*").eq("id", contaAvulsaId).eq("tenant_id", tenantId).maybeSingle<ContaAvulsa>(),
    supabase.from("contas_avulsas_regionais").select("regional_id, percentual").eq("conta_avulsa_id", contaAvulsaId).eq("tenant_id", tenantId),
  ]);
  if (contaRes.error || rateioRes.error) return { ok: false, message: "Não foi possível abrir a conta. Tente de novo." };
  if (!contaRes.data) return { ok: false, message: "Conta avulsa não encontrada." };
  const rateio = ((rateioRes.data ?? []) as Array<{ regional_id: string; percentual: number | string }>).map((r) => ({
    regional_id: r.regional_id,
    percentual: Number(r.percentual),
  }));
  return { ok: true, conta: contaRes.data, rateio };
}

/** A compra parcelada no cartão da qual a conta é parcela (null se não é). */
async function compraParceladaDa(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
  contaId: string,
): Promise<ContextoDoLancamentoAvulso["compraParcelada"]> {
  const { data: c } = await supabase
    .from("contas_avulsas")
    .select("id, parcela_total, parcela_de_avulsa_id")
    .eq("id", contaId)
    .eq("tenant_id", tenantId)
    .maybeSingle<{ id: string; parcela_total: number | null; parcela_de_avulsa_id: string | null }>();
  if (!c || !(Number(c.parcela_total) > 1)) return null;
  const cabeca = c.parcela_de_avulsa_id ?? c.id;
  const { data: parcelas } = await supabase
    .from("contas_avulsas")
    .select("id, valor")
    .eq("tenant_id", tenantId)
    .or(`id.eq.${cabeca},parcela_de_avulsa_id.eq.${cabeca}`);
  const lista = (parcelas ?? []) as Array<{ id: string; valor: number | string }>;
  const outras = lista.map((p) => p.id).filter((x) => x !== contaId);
  let nfs = 0;
  if (outras.length > 0) {
    const { data: an } = await supabase
      .from("contas_avulsas_anexos")
      .select("nf_valor, nf_valor_na_conta")
      .eq("tenant_id", tenantId)
      .eq("documento_tipo", "nota_fiscal")
      .in("conta_avulsa_id", outras);
    nfs = ((an ?? []) as Array<{ nf_valor: number | string | null; nf_valor_na_conta: number | string | null }>).reduce(
      (t, a) => t + Number(a.nf_valor_na_conta ?? a.nf_valor ?? 0),
      0,
    );
  }
  return {
    total: Math.round(lista.reduce((t, p) => t + Number(p.valor), 0) * 100) / 100,
    parcelas: Number(c.parcela_total),
    nfsNasOutrasParcelas: Math.round(nfs * 100) / 100,
  };
}
