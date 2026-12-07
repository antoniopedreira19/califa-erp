"use server";

/**
 * Exportar XLSX da aba Títulos a Pagar (decisão 298): o que a planilha
 * precisa e a tela não carrega — cliente, marca, categoria e serviço do
 * job, GP e produtor, CNPJ e dados de pagamento do fornecedor, quem pediu
 * e quem aprovou, a remessa, a conciliação e os juros da baixa.
 *
 * Só leitura, e só para os títulos que vão para o arquivo (as chaves que
 * a tela manda, `pagar|<origem>|<id>`). As consultas saem por origem, em
 * lotes e em paralelo. Quem pode exportar é quem vê a página: administrador
 * e financeiro. A exportação fica na auditoria.
 */

import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/auth/audit";
import { nomeDoJobNoFinanceiro } from "@/lib/types";
import type { DetalheParaExportar } from "./_exportar-contas-a-pagar-xlsx";

type Resultado =
  | { ok: true; detalhes: Record<string, DetalheParaExportar>; quem: string }
  | { ok: false; erro: string };

const ORIGENS = ["pp", "avulso", "folha", "recorrencia", "desembolso", "pp_devolucao_verba", "fatura_cartao"] as const;
type Origem = (typeof ORIGENS)[number];

const chavesSchema = z
  .array(z.string().regex(/^pagar\|[a-z_]+\|[0-9a-f-]{36}$/))
  .max(20000, "São títulos demais para um arquivo só. Filtre a lista e exporte em partes.");

/** Ids por pedido: 150 uuids cabem folgados na URL do PostgREST. */
const LOTE = 150;

function emLotes(ids: string[]): string[][] {
  const lotes: string[][] = [];
  for (let i = 0; i < ids.length; i += LOTE) lotes.push(ids.slice(i, i + LOTE));
  return lotes;
}

/** Um embed `a:b(...)` volta objeto ou lista de um, conforme a relação. */
function um<T>(v: T | T[] | null | undefined): T | null {
  if (Array.isArray(v)) return v[0] ?? null;
  return v ?? null;
}

const TIPO_CONTA: Record<string, string> = { corrente: "Corrente", poupanca: "Poupança", pagamento: "Pagamento" };
const PIX_TIPO: Record<string, string> = { cpf: "CPF", cnpj: "CNPJ", email: "E-mail", telefone: "Telefone", aleatoria: "Aleatória" };
const MEIO_FORA_DO_CADASTRO: Record<string, string> = {
  pix: "Outra chave PIX",
  conta: "Outra conta",
  boleto: "Boleto",
  guia: "Guia",
  link: "Link de pagamento",
};

// ---------------------------------------------------------------------------
// Os embeds comuns
// ---------------------------------------------------------------------------

const FORNECEDOR =
  "fornecedor:fornecedores(nome, razao_social, cpf_cnpj, banco_codigo, banco_nome, agencia, agencia_dv, conta, conta_dv, tipo_conta, pix_tipo, pix_chave)";
const EMPRESA = "empresa:empresas(nome_fantasia, razao_social, cnpj)";
const JOB =
  "job:jobs(codigo, nome, nome_financeiro, competencia_trimestre, competencia_ano, " +
  "gp:profiles!responsavel_id(nome), produtor:profiles!produtor_id(nome), " +
  "cliente:clientes!jobs_cliente_id_fkey(nome_fantasia, razao_social), " +
  "marca:cliente_produtos!jobs_produto_id_fkey(nome), " +
  "categoria:categorias_dominio!jobs_categoria_id_fkey(nome), " +
  "servico:categorias_dominio!jobs_servico_id_fkey(nome))";

type Nome = { nome: string | null } | null;
type FornecedorDoBanco = {
  nome: string | null;
  razao_social: string | null;
  cpf_cnpj: string | null;
  banco_codigo: string | null;
  banco_nome: string | null;
  agencia: string | null;
  agencia_dv: string | null;
  conta: string | null;
  conta_dv: string | null;
  tipo_conta: string | null;
  pix_tipo: string | null;
  pix_chave: string | null;
};
type EmpresaDoBanco = { nome_fantasia: string | null; razao_social: string | null; cnpj: string | null };
type JobDoBanco = {
  codigo: string;
  nome: string;
  nome_financeiro: string | null;
  competencia_trimestre: number | null;
  competencia_ano: number | null;
  gp: Nome | Nome[];
  produtor: Nome | Nome[];
  cliente: { nome_fantasia: string | null; razao_social: string | null } | null;
  marca: Nome | Nome[];
  categoria: Nome | Nome[];
  servico: Nome | Nome[];
};

function comDv(n: string | null, dv: string | null): string | null {
  if (!n) return null;
  return dv ? `${n}-${dv}` : n;
}

/** O fornecedor como a planilha lê. `pagamento`, quando vem, é a foto que a
 *  PP congelou na emissão (decisão 137): ela vence o cadastro de hoje. */
function fornecedorDaPlanilha(
  f: FornecedorDoBanco | null,
  pagamento?: Omit<FornecedorDoBanco, "nome" | "razao_social" | "cpf_cnpj"> | null,
): DetalheParaExportar["fornecedor"] {
  if (!f && !pagamento) return null;
  const p = pagamento && (pagamento.conta || pagamento.pix_chave) ? pagamento : f;
  return {
    nome: f?.nome ?? f?.razao_social ?? "",
    razao_social: f?.razao_social ?? null,
    cpf_cnpj: f?.cpf_cnpj ?? null,
    banco: p?.banco_codigo ? [p.banco_codigo, p.banco_nome].filter(Boolean).join(" · ") : (p?.banco_nome ?? null),
    agencia: comDv(p?.agencia ?? null, p?.agencia_dv ?? null),
    conta: comDv(p?.conta ?? null, p?.conta_dv ?? null),
    tipo_conta: p?.tipo_conta ? (TIPO_CONTA[p.tipo_conta] ?? p.tipo_conta) : null,
    pix_tipo: p?.pix_tipo ? (PIX_TIPO[p.pix_tipo] ?? p.pix_tipo) : null,
    pix_chave: p?.pix_chave ?? null,
    dados_congelados_na_pp: !!pagamento && p === pagamento,
  };
}

function empresaDaPlanilha(e: EmpresaDoBanco | null): DetalheParaExportar["empresa"] {
  return { nome: e?.nome_fantasia ?? e?.razao_social ?? "", razao_social: e?.razao_social ?? null, cnpj: e?.cnpj ?? null };
}

function jobDaPlanilha(j: JobDoBanco | null): DetalheParaExportar["job"] {
  if (!j) return null;
  return {
    codigo: j.codigo,
    nome: nomeDoJobNoFinanceiro(j),
    cliente: j.cliente?.nome_fantasia ?? j.cliente?.razao_social ?? null,
    marca: um(j.marca)?.nome ?? null,
    categoria: um(j.categoria)?.nome ?? null,
    servico: um(j.servico)?.nome ?? null,
    trimestre:
      j.competencia_trimestre && j.competencia_ano
        ? `${j.competencia_trimestre}T${String(j.competencia_ano).slice(-2)}`
        : null,
    gp: um(j.gp)?.nome ?? null,
    produtor: um(j.produtor)?.nome ?? null,
  };
}

const dia = (ts: string | null | undefined) => (ts ? ts.slice(0, 10) : null);

function vazio(chave: string): DetalheParaExportar {
  return {
    chave,
    codigo: null,
    nf_data_emissao: null,
    competencia: null,
    job: null,
    empresa: { nome: "", razao_social: null, cnpj: null },
    fornecedor: null,
    conta_prevista: null,
    cartao: null,
    remessa: null,
    conciliado: null,
    juros: 0,
    solicitante: null,
    aprovado_por: null,
    aprovado_em: null,
    criado_em: null,
    observacoes: null,
    fora_do_cadastro: null,
  };
}

// ---------------------------------------------------------------------------
// A ação
// ---------------------------------------------------------------------------

export async function detalhesParaExportar(chavesBrutas: string[]): Promise<Resultado> {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    return { ok: false, erro: "Você não tem permissão para exportar o Contas a Pagar." };
  }
  const parsed = chavesSchema.safeParse(chavesBrutas);
  if (!parsed.success) {
    return { ok: false, erro: parsed.error.issues[0]?.message ?? "Lista de títulos inválida." };
  }

  // id → chave (a mesma conta avulsa pode ser avulso, recorrência ou
  // People; a chave da tela é a que volta).
  const chavePorId = new Map<string, string>();
  const ids: Record<Origem, string[]> = {
    pp: [], avulso: [], folha: [], recorrencia: [], desembolso: [], pp_devolucao_verba: [], fatura_cartao: [],
  };
  for (const chave of parsed.data) {
    const [, origem, id] = chave.split("|");
    if (!(ORIGENS as readonly string[]).includes(origem)) continue;
    ids[origem as Origem].push(id);
    chavePorId.set(id, chave);
  }
  const idsAvulsas = [...ids.avulso, ...ids.folha, ...ids.recorrencia];
  const todos = [...chavePorId.keys()];

  const supabase = createClient();
  const tenant = session.activeTenant.id;
  const detalhes: Record<string, DetalheParaExportar> = {};
  const detalheDe = (id: string) => {
    const chave = chavePorId.get(id)!;
    return (detalhes[chave] ??= vazio(chave));
  };

  const erros: string[] = [];
  async function consultar<T>(lista: string[], pedido: (lote: string[]) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
    const respostas = await Promise.all(emLotes(lista).map((lote) => pedido(lote)));
    const linhas: T[] = [];
    for (const r of respostas) {
      if (r.error) erros.push(r.error.message);
      else linhas.push(...((r.data ?? []) as T[]));
    }
    return linhas;
  }

  const [pps, avulsas, desembolsos, devolucoes, faturas, baixas, remessas] = await Promise.all([
    consultar<any>(ids.pp, (lote) =>
      supabase
        .from("pedidos_compra_parcelas")
        .select(
          "id, pp:pedidos_compra(codigo, nf_data_emissao, especificacoes, created_at, aprovada_em, " +
            "pagamento_fora_do_cadastro_meio, pagamento_fora_do_cadastro_motivo, " +
            "fornecedor_banco_codigo, fornecedor_banco_nome, fornecedor_agencia, fornecedor_agencia_dv, " +
            "fornecedor_conta, fornecedor_conta_dv, fornecedor_tipo_conta, fornecedor_pix_tipo, fornecedor_pix_chave, " +
            `emitida_por_profile:profiles!emitida_por(nome), aprovada_por_profile:profiles!aprovada_por(nome), ${FORNECEDOR}, ${EMPRESA}, ${JOB})`,
        )
        .eq("tenant_id", tenant)
        .in("id", lote),
    ),
    consultar<any>(idsAvulsas, (lote) =>
      supabase
        .from("contas_avulsas")
        .select(
          "id, codigo, competencia, numero_nf, created_at, aprovada_em, " +
            "criado_por_profile:profiles!criado_por(nome), aprovada_por_profile:profiles!aprovada_por(nome), " +
            "conta_prevista:contas_bancarias!conta_bancaria_prevista_id(nome), " +
            "cartao:cartoes_credito!cartao_credito_id(nome, ultimos_4_digitos), " +
            `folha:folhas_pagamento!folha_id(competencia_ano, competencia_mes), ${FORNECEDOR}, ${EMPRESA}, ${JOB}`,
        )
        .eq("tenant_id", tenant)
        .in("id", lote),
    ),
    consultar<any>(ids.desembolso, (lote) =>
      supabase
        .from("desembolsos_parcelas")
        .select(
          "id, desembolso:desembolsos(codigo, created_at, aprovada_em, " +
            "criado_por_profile:profiles!criado_por(nome), aprovada_por_profile:profiles!aprovada_por(nome), " +
            `cartao:cartoes_credito!cartao_credito_id(nome, ultimos_4_digitos), ${FORNECEDOR}, ${EMPRESA}, ${JOB})`,
        )
        .eq("tenant_id", tenant)
        .in("id", lote),
    ),
    consultar<any>(ids.pp_devolucao_verba, (lote) =>
      supabase
        .from("pp_verba_devolucoes")
        .select(`id, created_at, ${EMPRESA}, pp:pedidos_compra!pedido_compra_id(codigo, emitida_por_profile:profiles!emitida_por(nome), ${JOB})`)
        .eq("tenant_id", tenant)
        .in("id", lote),
    ),
    consultar<any>(ids.fatura_cartao, (lote) =>
      supabase
        .from("faturas_cartao")
        .select("id, codigo, competencia_fechamento, created_at, cartao:cartoes_credito!cartao_credito_id(nome, ultimos_4_digitos, empresa:empresas(nome_fantasia, razao_social, cnpj))")
        .eq("tenant_id", tenant)
        .in("id", lote),
    ),
    // As baixas vivas: a conciliação (extrato) e os juros saem delas.
    Promise.all([
      consultar<any>(ids.pp, (lote) =>
        supabase.from("lancamentos_financeiros").select("id, extrato_linha_id, doc:pedido_compra_parcela_id").eq("tenant_id", tenant).eq("origem", "pp_baixa").in("pedido_compra_parcela_id", lote),
      ),
      consultar<any>(idsAvulsas, (lote) =>
        supabase.from("lancamentos_financeiros").select("id, extrato_linha_id, doc:conta_avulsa_id").eq("tenant_id", tenant).eq("origem", "avulsa_baixa").in("conta_avulsa_id", lote),
      ),
      consultar<any>(ids.desembolso, (lote) =>
        supabase.from("lancamentos_financeiros").select("id, extrato_linha_id, doc:desembolso_parcela_id").eq("tenant_id", tenant).eq("origem", "desembolso_baixa").in("desembolso_parcela_id", lote),
      ),
      consultar<any>(ids.pp_devolucao_verba, (lote) =>
        supabase.from("lancamentos_financeiros").select("id, extrato_linha_id, doc:pp_verba_devolucao_id").eq("tenant_id", tenant).eq("origem", "pp_devolucao_verba").in("pp_verba_devolucao_id", lote),
      ),
      consultar<any>(ids.fatura_cartao, (lote) =>
        supabase.from("lancamentos_financeiros").select("id, extrato_linha_id, doc:fatura_cartao_id").eq("tenant_id", tenant).eq("origem", "fatura_cartao_baixa").in("fatura_cartao_id", lote),
      ),
    ]).then((partes) => partes.flat() as Array<{ id: string; extrato_linha_id: string | null; doc: string }>),
    consultar<any>(todos, (lote) =>
      supabase
        .from("cnab_remessas_itens")
        .select("origem_id, ocorrencia_retorno, remessa:cnab_remessas!inner(status, sequencial_arquivo, data_geracao)")
        .eq("tenant_id", tenant)
        .neq("remessa.status", "cancelado")
        .in("origem_id", lote),
    ),
  ]);

  // Os juros pendurados nas baixas (lançamento próprio, decisão 290).
  const docDaBaixa = new Map(baixas.map((b) => [b.id, b.doc]));
  const juros = await consultar<{ valor: number | string; juros_de_lancamento_id: string }>([...docDaBaixa.keys()], (lote) =>
    supabase.from("lancamentos_financeiros").select("valor, juros_de_lancamento_id").eq("tenant_id", tenant).in("juros_de_lancamento_id", lote),
  );

  if (erros.length > 0) {
    console.error("[exportar-xlsx] consulta falhou", erros[0]);
    return { ok: false, erro: "Não foi possível buscar os dados no banco. Tente de novo em instantes." };
  }

  // --- PPs ---
  for (const r of pps) {
    const pp = um(r.pp) as any;
    if (!pp) continue;
    const d = detalheDe(r.id);
    d.codigo = pp.codigo;
    d.nf_data_emissao = pp.nf_data_emissao;
    d.job = jobDaPlanilha(um(pp.job));
    d.empresa = empresaDaPlanilha(um(pp.empresa));
    d.fornecedor = fornecedorDaPlanilha(um(pp.fornecedor), {
      banco_codigo: pp.fornecedor_banco_codigo,
      banco_nome: pp.fornecedor_banco_nome,
      agencia: pp.fornecedor_agencia,
      agencia_dv: pp.fornecedor_agencia_dv,
      conta: pp.fornecedor_conta,
      conta_dv: pp.fornecedor_conta_dv,
      tipo_conta: pp.fornecedor_tipo_conta,
      pix_tipo: pp.fornecedor_pix_tipo,
      pix_chave: pp.fornecedor_pix_chave,
    });
    d.solicitante = um<{ nome: string }>(pp.emitida_por_profile)?.nome ?? null;
    d.aprovado_por = um<{ nome: string }>(pp.aprovada_por_profile)?.nome ?? null;
    d.aprovado_em = dia(pp.aprovada_em);
    d.criado_em = dia(pp.created_at);
    d.observacoes = pp.especificacoes?.trim() || null;
    if (pp.pagamento_fora_do_cadastro_meio) {
      const meio = MEIO_FORA_DO_CADASTRO[pp.pagamento_fora_do_cadastro_meio] ?? pp.pagamento_fora_do_cadastro_meio;
      d.fora_do_cadastro = [meio, pp.pagamento_fora_do_cadastro_motivo?.trim()].filter(Boolean).join(" · ");
    }
  }

  // --- Avulso, recorrência e People ---
  for (const a of avulsas) {
    const d = detalheDe(a.id);
    const folha = um(a.folha) as { competencia_ano: number; competencia_mes: number } | null;
    const cartao = um(a.cartao) as { nome: string; ultimos_4_digitos: string | null } | null;
    d.codigo = a.codigo ?? null;
    d.competencia = a.competencia
      ? String(a.competencia).slice(0, 7)
      : folha
        ? `${folha.competencia_ano}-${String(folha.competencia_mes).padStart(2, "0")}`
        : null;
    d.job = jobDaPlanilha(um(a.job));
    d.empresa = empresaDaPlanilha(um(a.empresa));
    d.fornecedor = fornecedorDaPlanilha(um(a.fornecedor));
    d.conta_prevista = um<{ nome: string }>(a.conta_prevista)?.nome ?? null;
    d.cartao = cartao ? `${cartao.nome}${cartao.ultimos_4_digitos ? ` ••••${cartao.ultimos_4_digitos}` : ""}` : null;
    d.solicitante = um<{ nome: string }>(a.criado_por_profile)?.nome ?? null;
    d.aprovado_por = um<{ nome: string }>(a.aprovada_por_profile)?.nome ?? null;
    d.aprovado_em = dia(a.aprovada_em);
    d.criado_em = dia(a.created_at);
  }

  // --- Desembolsos ---
  for (const r of desembolsos) {
    const des = um(r.desembolso) as any;
    if (!des) continue;
    const d = detalheDe(r.id);
    const cartao = um(des.cartao) as { nome: string; ultimos_4_digitos: string | null } | null;
    d.codigo = des.codigo;
    d.job = jobDaPlanilha(um(des.job));
    d.empresa = empresaDaPlanilha(um(des.empresa));
    d.fornecedor = fornecedorDaPlanilha(um(des.fornecedor));
    d.cartao = cartao ? `${cartao.nome}${cartao.ultimos_4_digitos ? ` ••••${cartao.ultimos_4_digitos}` : ""}` : null;
    d.solicitante = um<{ nome: string }>(des.criado_por_profile)?.nome ?? null;
    d.aprovado_por = um<{ nome: string }>(des.aprovada_por_profile)?.nome ?? null;
    d.aprovado_em = dia(des.aprovada_em);
    d.criado_em = dia(des.created_at);
  }

  // --- Estornos de verba ---
  for (const r of devolucoes) {
    const d = detalheDe(r.id);
    const pp = um(r.pp) as any;
    d.codigo = pp?.codigo ?? null;
    d.job = jobDaPlanilha(um(pp?.job));
    d.empresa = empresaDaPlanilha(um(r.empresa));
    d.solicitante = um<{ nome: string }>(pp?.emitida_por_profile)?.nome ?? null;
    d.criado_em = dia(r.created_at);
  }

  // --- Faturas de cartão ---
  for (const f of faturas) {
    const d = detalheDe(f.id);
    const cartao = um(f.cartao) as any;
    d.codigo = f.codigo;
    d.competencia = f.competencia_fechamento ? String(f.competencia_fechamento).slice(0, 7) : null;
    d.empresa = empresaDaPlanilha(um(cartao?.empresa));
    d.cartao = cartao ? `${cartao.nome}${cartao.ultimos_4_digitos ? ` ••••${cartao.ultimos_4_digitos}` : ""}` : null;
    d.criado_em = dia(f.created_at);
  }

  // --- Conciliação: conciliado quando TODAS as baixas casaram com o extrato ---
  const baixasPorDoc = new Map<string, Array<{ extrato_linha_id: string | null }>>();
  for (const b of baixas) baixasPorDoc.set(b.doc, [...(baixasPorDoc.get(b.doc) ?? []), b]);
  for (const [doc, lista] of baixasPorDoc) {
    if (!chavePorId.has(doc)) continue;
    detalheDe(doc).conciliado = lista.every((b) => b.extrato_linha_id !== null);
  }

  // --- Juros ---
  for (const j of juros) {
    const doc = docDaBaixa.get(j.juros_de_lancamento_id);
    if (!doc || !chavePorId.has(doc)) continue;
    const d = detalheDe(doc);
    d.juros = Math.round((d.juros + Number(j.valor)) * 100) / 100;
  }

  // --- Remessa Santander: a mais recente que não foi cancelada ---
  const remessaPorDoc = new Map<string, { seq: number; data: string; ocorrencia: string | null }>();
  for (const r of remessas) {
    const rem = um(r.remessa) as { sequencial_arquivo: number; data_geracao: string } | null;
    if (!rem) continue;
    const atual = remessaPorDoc.get(r.origem_id);
    if (!atual || rem.data_geracao > atual.data) {
      remessaPorDoc.set(r.origem_id, { seq: rem.sequencial_arquivo, data: rem.data_geracao, ocorrencia: r.ocorrencia_retorno ?? null });
    }
  }
  for (const [doc, rem] of remessaPorDoc) {
    if (!chavePorId.has(doc)) continue;
    const [y, m, dd] = rem.data.slice(0, 10).split("-");
    detalheDe(doc).remessa = `Remessa nº ${rem.seq} · ${dd}/${m}/${y}${rem.ocorrencia ? ` · retorno ${rem.ocorrencia}` : ""}`;
  }

  await logAuditEvent({
    acao: "contas_pagar.exportada_xlsx",
    tenantId: tenant,
    entidadeTipo: "contas_a_pagar",
    metadata: { titulos: parsed.data.length },
  });

  return { ok: true, detalhes, quem: session.profile.nome ?? "" };
}
