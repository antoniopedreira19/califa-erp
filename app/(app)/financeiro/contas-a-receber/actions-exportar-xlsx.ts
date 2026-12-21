"use server";

/**
 * Exportar XLSX da aba Títulos a Receber (decisão 341): o que a planilha
 * precisa e a tela não carrega — razão social e CNPJ de quem paga, a
 * competência e a conta prevista do avulso, a conciliação das baixas e quem
 * emitiu a nota ou lançou o título.
 *
 * Só leitura, e só para os títulos que vão para o arquivo (as chaves que a
 * tela manda, `receber|<origem>|<id>`). As consultas saem por origem, em
 * lotes e em paralelo. Quem pode exportar é quem vê a página: administrador
 * e financeiro. A exportação fica na auditoria.
 */

import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/auth/audit";
import type { DetalheAReceber } from "./_exportar-contas-a-receber-xlsx";

type Resultado =
  | { ok: true; detalhes: Record<string, DetalheAReceber>; quem: string }
  | { ok: false; erro: string };

const ORIGENS = ["nf", "recebimento_avulso", "rendimento", "transferencia"] as const;
type Origem = (typeof ORIGENS)[number];

const chavesSchema = z
  .array(z.string().regex(/^receber\|[a-z_]+\|[0-9a-f-]{36}$/))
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

type ClienteDoBanco = { nome_fantasia: string | null; razao_social: string | null; cnpj: string | null };
type FornecedorDoBanco = { nome: string | null; razao_social: string | null; cpf_cnpj: string | null };

function pagadorDoCliente(c: ClienteDoBanco | null): DetalheAReceber["pagador"] {
  if (!c) return null;
  return { nome: c.nome_fantasia ?? c.razao_social ?? "", razao_social: c.razao_social, cpf_cnpj: c.cnpj };
}

function pagadorDoFornecedor(f: FornecedorDoBanco | null): DetalheAReceber["pagador"] {
  if (!f) return null;
  return { nome: f.nome ?? f.razao_social ?? "", razao_social: f.razao_social, cpf_cnpj: f.cpf_cnpj };
}

function vazio(chave: string): DetalheAReceber {
  return { chave, pagador: null, competencia: null, conta_prevista: null, conciliado: null, criado_por: null, criado_em: null };
}

export async function detalhesAReceberParaExportar(chavesBrutas: string[]): Promise<Resultado> {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    return { ok: false, erro: "Você não tem permissão para exportar o Contas a Receber." };
  }
  const parsed = chavesSchema.safeParse(chavesBrutas);
  if (!parsed.success) {
    return { ok: false, erro: parsed.error.issues[0]?.message ?? "Lista de títulos inválida." };
  }

  const chavePorId = new Map<string, string>();
  const ids: Record<Origem, string[]> = { nf: [], recebimento_avulso: [], rendimento: [], transferencia: [] };
  for (const chave of parsed.data) {
    const [, origem, id] = chave.split("|");
    if (!(ORIGENS as readonly string[]).includes(origem)) continue;
    ids[origem as Origem].push(id);
    chavePorId.set(id, chave);
  }
  const idsAvulsas = [...ids.recebimento_avulso, ...ids.rendimento];

  const supabase = createClient();
  const tenant = session.activeTenant.id;
  const detalhes: Record<string, DetalheAReceber> = {};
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

  type Nota = {
    id: string;
    faturamento: {
      emitido_em: string | null;
      emitido_por: string | null;
      cliente: ClienteDoBanco | ClienteDoBanco[] | null;
      fornecedor: FornecedorDoBanco | FornecedorDoBanco[] | null;
    } | null;
  };
  type Avulsa = {
    id: string;
    competencia: string | null;
    criado_por: string | null;
    created_at: string | null;
    conta: { nome: string | null } | Array<{ nome: string | null }> | null;
    cliente: ClienteDoBanco | ClienteDoBanco[] | null;
    fornecedor: FornecedorDoBanco | FornecedorDoBanco[] | null;
  };
  type Transferencia = { id: string; criado_por: string | null; created_at: string | null };
  type Baixa = { extrato_linha_id: string | null; doc: string };

  const [notas, avulsas, transferencias, baixas] = await Promise.all([
    consultar<Nota>(ids.nf, (lote) =>
      supabase
        .from("titulos_receber")
        .select(
          "id, faturamento:faturamentos(emitido_em, emitido_por, " +
            "cliente:clientes(nome_fantasia, razao_social, cnpj), fornecedor:fornecedores(nome, razao_social, cpf_cnpj))",
        )
        .eq("tenant_id", tenant)
        .in("id", lote),
    ),
    consultar<Avulsa>(idsAvulsas, (lote) =>
      supabase
        .from("contas_avulsas")
        .select(
          "id, competencia, criado_por, created_at, conta:contas_bancarias!conta_bancaria_prevista_id(nome), " +
            "cliente:clientes(nome_fantasia, razao_social, cnpj), fornecedor:fornecedores(nome, razao_social, cpf_cnpj)",
        )
        .eq("tenant_id", tenant)
        .in("id", lote),
    ),
    consultar<Transferencia>(ids.transferencia, (lote) =>
      supabase.from("transferencias_contas").select("id, criado_por, created_at").eq("tenant_id", tenant).in("id", lote),
    ),
    // As baixas: a conciliação (extrato) sai delas.
    Promise.all([
      consultar<Baixa>(ids.nf, (lote) =>
        supabase.from("lancamentos_financeiros").select("extrato_linha_id, doc:titulo_receber_id").eq("tenant_id", tenant).eq("origem", "titulo_baixa").in("titulo_receber_id", lote),
      ),
      consultar<Baixa>(idsAvulsas, (lote) =>
        supabase.from("lancamentos_financeiros").select("extrato_linha_id, doc:conta_avulsa_id").eq("tenant_id", tenant).eq("origem", "avulsa_baixa").in("conta_avulsa_id", lote),
      ),
      consultar<Baixa>(ids.transferencia, (lote) =>
        supabase
          .from("lancamentos_financeiros")
          .select("extrato_linha_id, doc:transferencia_id")
          .eq("tenant_id", tenant)
          .in("origem", ["transferencia_entrada", "transferencia_saida", "mutuo_entrada", "mutuo_saida"])
          .in("transferencia_id", lote),
      ),
    ]).then((partes) => partes.flat()),
  ]);

  // Quem emitiu ou lançou: os nomes numa consulta só.
  const pessoas = new Set<string>();
  for (const n of notas) if (n.faturamento?.emitido_por) pessoas.add(n.faturamento.emitido_por);
  for (const a of avulsas) if (a.criado_por) pessoas.add(a.criado_por);
  for (const t of transferencias) if (t.criado_por) pessoas.add(t.criado_por);
  const perfis = await consultar<{ id: string; nome: string | null }>([...pessoas], (lote) =>
    supabase.from("profiles").select("id, nome").in("id", lote),
  );
  if (erros.length) {
    console.error("[contas-a-receber/exportar-xlsx]", erros);
    return { ok: false, erro: "Não foi possível buscar os dados no banco. Tente de novo em instantes." };
  }
  const nomeDe = new Map(perfis.map((p) => [p.id, p.nome ?? ""]));

  for (const n of notas) {
    const d = detalheDe(n.id);
    const f = n.faturamento;
    d.pagador = pagadorDoFornecedor(um(f?.fornecedor)) ?? pagadorDoCliente(um(f?.cliente));
    d.criado_por = f?.emitido_por ? nomeDe.get(f.emitido_por) ?? null : null;
    d.criado_em = f?.emitido_em ?? null;
  }
  for (const a of avulsas) {
    const d = detalheDe(a.id);
    d.pagador = pagadorDoCliente(um(a.cliente)) ?? pagadorDoFornecedor(um(a.fornecedor));
    d.competencia = a.competencia ? a.competencia.slice(0, 7) : null;
    d.conta_prevista = um(a.conta)?.nome ?? null;
    d.criado_por = a.criado_por ? nomeDe.get(a.criado_por) ?? null : null;
    d.criado_em = a.created_at;
  }
  for (const t of transferencias) {
    const d = detalheDe(t.id);
    d.criado_por = t.criado_por ? nomeDe.get(t.criado_por) ?? null : null;
    d.criado_em = t.created_at;
  }

  // Conciliado quando TODAS as baixas casaram com o extrato.
  const baixasPorDoc = new Map<string, Baixa[]>();
  for (const b of baixas) {
    if (!chavePorId.has(b.doc)) continue;
    baixasPorDoc.set(b.doc, [...(baixasPorDoc.get(b.doc) ?? []), b]);
  }
  for (const [doc, lista] of baixasPorDoc) {
    detalheDe(doc).conciliado = lista.every((b) => b.extrato_linha_id !== null);
  }

  await logAuditEvent({
    acao: "contas_receber.exportada_xlsx",
    tenantId: tenant,
    entidadeTipo: "contas_a_receber",
    metadata: { titulos: parsed.data.length },
  });

  return { ok: true, detalhes, quem: session.profile.nome ?? "" };
}
