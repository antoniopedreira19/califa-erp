"use server";

/**
 * A importação da planilha de movimentações (decisão 374). As listas e a
 * comparação só leem; a gravação é uma chamada só ao banco
 * (`importar_movimentacoes`), que usa as funções das telas para cada linha:
 * ou entra a planilha inteira, ou não entra nada.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { todasAsLinhas } from "@/lib/supabase/todas-as-linhas";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import { somaDias } from "@/lib/financeiro/planilha-de-titulos";
import { tabelasDoTd } from "@/lib/financeiro/rateio-da-regional";
import {
  FORMAS,
  TETO_DA_PLANILHA,
  TOLERANCIA,
  casar,
  dataBr,
  semAcento,
  type Achado,
  type ListasDaPlanilha,
  type MovimentoDoSistema,
} from "./importar-regras";

type Erro = { ok: false; erro: string };
type Supabase = ReturnType<typeof createClient>;
const UUID = z.string().uuid();
const DATA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

async function gate() {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    return { ok: false as const, erro: "Só admin ou financeiro importa a planilha." };
  }
  return { ok: true as const, supabase: createClient(), tenantId: session.activeTenant.id };
}

/** Os centros com lançamento próprio (mútuo, IOF do mútuo, nota de sócio e
 *  rendimento) não entram pela planilha: "<tipo>.<subtipo>". */
const CENTROS_COM_TELA_PROPRIA = new Set(["12.998", "03.007", "15.001", "10.001"]);

export type ParaImportar = { ok: true; listas: ListasDaPlanilha; hoje: string; desde: string; motivoDoDesde: string };

/** As listas do modelo e da prévia, e a partir de que dia a conta aceita. */
export async function carregarParaImportar(contaId: string): Promise<ParaImportar | Erro> {
  if (!UUID.safeParse(contaId).success) return { ok: false, erro: "Conta inválida." };
  const g = await gate();
  if (!g.ok) return g;
  const { supabase, tenantId } = g;
  const [tipos, subtipos, empresas, regionais, contas, fechamento, td] = await Promise.all([
    supabase.from("plano_contas_tipos").select("id, codigo, nome, natureza_padrao").eq("tenant_id", tenantId).eq("ativo", true).order("codigo"),
    supabase.from("plano_contas_subtipos").select("id, tipo_id, codigo, nome, uso_especifico").eq("tenant_id", tenantId).eq("ativo", true).order("codigo"),
    supabase.from("empresas").select("id, nome_fantasia, razao_social").eq("tenant_id", tenantId).eq("ativo", true),
    supabase.from("regionais").select("id, nome, empresa_id").eq("tenant_id", tenantId).eq("ativo", true).order("nome"),
    supabase
      .from("contas_bancarias")
      .select("id, nome, saldo_inicial_data, empresa_contabil_id")
      .eq("tenant_id", tenantId)
      .eq("ativo", true)
      .is("cartao_credito_id", null)
      .neq("tipo", "cartao_credito")
      .order("nome"),
    supabase.from("conciliacao_fechamentos").select("ate").eq("conta_bancaria_id", contaId).eq("ativo", true).maybeSingle<{ ate: string }>(),
    tabelasDoTd(supabase, tenantId),
  ]);
  const falhou = [tipos, subtipos, empresas, regionais, contas, fechamento].find((r) => r.error)?.error?.message ?? (td.ok ? null : td.message);
  if (falhou || !td.ok) {
    console.error("[conciliacao.importar.listas]", falhou);
    return { ok: false, erro: "Não foi possível abrir a importação. Tente de novo." };
  }
  type Conta = { id: string; nome: string; saldo_inicial_data: string; empresa_contabil_id: string | null };
  const listaContas = (contas.data ?? []) as Conta[];
  const conta = listaContas.find((c) => c.id === contaId);
  if (!conta) return { ok: false, erro: "Esta conta está inativa." };

  type Subtipo = { id: string; tipo_id: string; codigo: string; nome: string; uso_especifico: string | null };
  const subs = (subtipos.data ?? []) as Subtipo[];
  const regs = (regionais.data ?? []) as Array<{ id: string; nome: string; empresa_id: string }>;
  const listas: ListasDaPlanilha = {
    centros: ((tipos.data ?? []) as Array<{ id: string; codigo: string; nome: string; natureza_padrao: "entrada" | "saida" | "ambos" }>).flatMap((t) =>
      subs
        .filter((s) => s.tipo_id === t.id && !s.uso_especifico && !CENTROS_COM_TELA_PROPRIA.has(`${t.codigo}.${s.codigo}`))
        .map((s) => ({ rotulo: `${t.nome} › ${s.nome}`, tipoId: t.id, subtipoId: s.id, natureza: t.natureza_padrao })),
    ),
    empresas: ((empresas.data ?? []) as Array<{ id: string; nome_fantasia: string | null; razao_social: string | null }>)
      .map((e) => ({
        id: e.id,
        nome: e.nome_fantasia ?? e.razao_social ?? "",
        comTd: Boolean(td.td[e.id]),
        regionais: regs.filter((r) => r.empresa_id === e.id).map((r) => ({ id: r.id, nome: r.nome })),
      }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    contas: listaContas
      .filter((c) => c.id !== contaId)
      .map((c) => ({ id: c.id, nome: c.nome, mesmoCnpj: c.empresa_contabil_id === conta.empresa_contabil_id })),
  };
  const fechadaAte = fechamento.data?.ate ?? null;
  const pelaFechada = fechadaAte !== null && fechadaAte >= conta.saldo_inicial_data;
  return {
    ok: true,
    listas,
    hoje: hojeEmSaoPauloIso(),
    desde: pelaFechada ? somaDias(fechadaAte, 1) : conta.saldo_inicial_data,
    motivoDoDesde: pelaFechada
      ? `A conta está fechada até ${dataBr(fechadaAte)}`
      : `Antes do saldo inicial da conta (${dataBr(conta.saldo_inicial_data)})`,
  };
}

// ---------------------------------------------------------------------
// Os títulos em aberto
// ---------------------------------------------------------------------

type TituloLido = { tipoId: string | null; subtipoId: string | null; bloqueio: string | null };

/** O centro de cada título e por que ele não se baixa pela planilha. Lido na
 *  prévia e de novo na gravação: a tela não decide sozinha. */
async function lerTitulos(supabase: Supabase, tenantId: string, chaves: string[]): Promise<Map<string, TituloLido> | null> {
  const lidos = new Map<string, TituloLido>();
  const avulsas = new Map<string, string>();
  const pps = new Map<string, string>();
  for (const chave of chaves) {
    const [origem, id] = chave.split(":");
    if (origem === "avulsa" || origem === "recorrente") avulsas.set(id, chave);
    else if (origem === "pp") pps.set(id, chave);
    // A nota não tem centro: a pessoa escolhe na linha.
    else if (origem === "titulo") lidos.set(chave, { tipoId: null, subtipoId: null, bloqueio: null });
    else lidos.set(chave, { tipoId: null, subtipoId: null, bloqueio: "Dê a baixa deste título pela tela" });
  }
  const partes = (ids: string[]) => Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => ids.slice(i * 100, i * 100 + 100));
  type Avulsa = {
    id: string;
    plano_conta_tipo_id: string | null;
    plano_conta_subtipo_id: string | null;
    forma_pagamento: string | null;
    retencoes: Array<{ imposto: string }> | null;
  };
  type Parcela = {
    id: string;
    pp: {
      plano_conta_tipo_id: string | null;
      plano_conta_subtipo_id: string | null;
      pagamento_fora_do_cadastro_meio: string | null;
      retencoes: Array<{ aliquota: number | string | null }> | null;
    } | null;
  };
  const [asAvulsas, asParcelas] = await Promise.all([
    Promise.all(
      partes([...avulsas.keys()]).map((ids) =>
        supabase
          .from("contas_avulsas")
          .select("id, plano_conta_tipo_id, plano_conta_subtipo_id, forma_pagamento, retencoes:contas_avulsas_retencoes(imposto)")
          .eq("tenant_id", tenantId)
          .in("id", ids)
          .returns<Avulsa[]>(),
      ),
    ),
    Promise.all(
      partes([...pps.keys()]).map((ids) =>
        supabase
          .from("pedidos_compra_parcelas")
          .select(
            "id, pp:pedidos_compra!pedido_compra_id(plano_conta_tipo_id, plano_conta_subtipo_id, pagamento_fora_do_cadastro_meio, retencoes:pedidos_compra_retencoes(aliquota))",
          )
          .eq("tenant_id", tenantId)
          .in("id", ids)
          .returns<Parcela[]>(),
      ),
    ),
  ]);
  const erro = [...asAvulsas, ...asParcelas].find((r) => r.error)?.error;
  if (erro) {
    console.error("[conciliacao.importar.titulos]", erro.message);
    return null;
  }
  const comImposto = "O título tem imposto retido: dê a baixa pela tela";
  for (const a of asAvulsas.flatMap((r) => r.data ?? [])) {
    lidos.set(avulsas.get(a.id)!, {
      tipoId: a.plano_conta_tipo_id,
      subtipoId: a.plano_conta_subtipo_id,
      bloqueio: a.forma_pagamento === "cartao_credito" ? "Compra no cartão: só se paga pela fatura" : a.retencoes?.length ? comImposto : null,
    });
  }
  for (const p of asParcelas.flatMap((r) => r.data ?? [])) {
    lidos.set(pps.get(p.id)!, {
      tipoId: p.pp?.plano_conta_tipo_id ?? null,
      subtipoId: p.pp?.plano_conta_subtipo_id ?? null,
      bloqueio: p.pp?.retencoes?.some((r) => Number(r.aliquota) > 0)
        ? comImposto
        : p.pp?.pagamento_fora_do_cadastro_meio
          ? "PP com pagamento fora do cadastro: dê a baixa pela tela"
          : null,
    });
  }
  return lidos;
}

// ---------------------------------------------------------------------
// A comparação com o sistema (a prévia)
// ---------------------------------------------------------------------

/** O fornecedor ou o cliente do cadastro com o nome (ou o CNPJ) da planilha. */
export type ParteDoCadastro = { tipo: "fornecedor" | "cliente"; id: string; nome: string };

export type Comparacao = {
  ok: true;
  /** Pelo número da linha. */
  achados: Record<number, Achado>;
  partes: Record<number, ParteDoCadastro>;
  saldoHoje: number;
};

type LinhaLida = {
  chave: string;
  data: string;
  situacao: string;
  natureza: "entrada" | "saida";
  valor: number | string;
  descricao: string | null;
  contraparte: string | null;
  estornada: boolean;
  na_aplicacao: boolean;
};
type Movimentacao = {
  saldo_anterior: number | string;
  entradas_realizadas: number | string;
  saidas_realizadas: number | string;
  total: number;
  linhas: LinhaLida[];
};

/** O limite de linhas por chamada de `movimentacao_da_conta`. */
const POR_CHAMADA = 100;

const comparacaoSchema = z.object({
  contaId: UUID,
  linhas: z.array(z.object({ n: z.number().int(), data: DATA, valor: z.number(), parte: z.string().max(300) })).max(TETO_DA_PLANILHA),
});

export async function compararComOSistema(entrada: z.input<typeof comparacaoSchema>): Promise<Comparacao | Erro> {
  const lida = comparacaoSchema.safeParse(entrada);
  if (!lida.success) return { ok: false, erro: "Planilha inválida. Envie o arquivo de novo." };
  const { contaId, linhas } = lida.data;
  const g = await gate();
  if (!g.ok) return g;
  const { supabase, tenantId } = g;
  const falha: Erro = { ok: false, erro: "Não foi possível comparar com o sistema. Envie o arquivo de novo." };

  const hoje = hojeEmSaoPauloIso();
  const datas = linhas.map((l) => l.data).sort();
  const de = datas.length ? somaDias(datas[0], -TOLERANCIA.titulo) : hoje;
  const ate = datas.length ? somaDias(datas[datas.length - 1], TOLERANCIA.titulo) : hoje;
  const pagina = (p_de: string, p_ate: string, p_offset: number, p_limite = POR_CHAMADA) =>
    supabase.rpc("movimentacao_da_conta", { p_conta_id: contaId, p_de, p_ate, p_limite, p_offset, p_conta_inteira: true, p_internas: false });

  const comParte = linhas.filter((l) => l.parte.trim());
  const [primeira, deHoje, fornecedores, clientes] = await Promise.all([
    pagina(de, ate, 0),
    pagina(hoje, hoje, 0, 1),
    comParte.length
      ? todasAsLinhas<{ id: string; nome: string; razao_social: string | null; cpf_cnpj: string | null }>((a, b) =>
          supabase.from("fornecedores").select("id, nome, razao_social, cpf_cnpj").eq("tenant_id", tenantId).eq("status", "ativo").order("nome").order("id").range(a, b),
        )
      : null,
    comParte.length
      ? supabase.from("clientes").select("id, nome_fantasia, razao_social, cnpj").eq("tenant_id", tenantId).eq("status", "ativo")
      : null,
  ]);
  const erro = primeira.error ?? deHoje.error ?? fornecedores?.error ?? clientes?.error;
  if (erro || !primeira.data || !deHoje.data) {
    console.error("[conciliacao.importar.comparar]", erro?.message);
    return falha;
  }
  const m = primeira.data as Movimentacao;
  const resto = await Promise.all(
    Array.from({ length: Math.max(0, Math.ceil(m.total / POR_CHAMADA) - 1) }, (_, i) => pagina(de, ate, (i + 1) * POR_CHAMADA)),
  );
  if (resto.some((r) => r.error || !r.data)) return falha;
  const doSistema = [m, ...resto.map((r) => r.data as Movimentacao)].flatMap((r) => r.linhas).filter((l) => !l.estornada && !l.na_aplicacao);
  const porChave = new Map(doSistema.map((l) => [l.chave, l]));
  const movimentos: MovimentoDoSistema[] = doSistema.map((l) => ({
    chave: l.chave,
    data: l.data,
    valor: l.natureza === "entrada" ? Number(l.valor) : -Number(l.valor),
    realizado: l.situacao === "conciliado" || l.situacao === "a_conciliar",
  }));
  const casados = casar(linhas, movimentos);

  const abertos = [...casados.values()].filter((x) => !x.realizado).map((x) => x.chave);
  const [titulos, tipos, subtipos] = await Promise.all([
    lerTitulos(supabase, tenantId, abertos),
    abertos.length ? supabase.from("plano_contas_tipos").select("id, nome").eq("tenant_id", tenantId) : null,
    abertos.length ? supabase.from("plano_contas_subtipos").select("id, nome").eq("tenant_id", tenantId) : null,
  ]);
  if (!titulos || tipos?.error || subtipos?.error) return falha;
  const nomeDe = new Map([...(tipos?.data ?? []), ...(subtipos?.data ?? [])].map((x) => [x.id as string, x.nome as string]));

  const achados: Record<number, Achado> = {};
  for (const [n, x] of casados) {
    const l = porChave.get(x.chave)!;
    const descricao = [l.descricao, l.contraparte].filter(Boolean).join(" · ") || "Sem descrição";
    if (x.realizado) {
      achados[n] = { tipo: "lancado", descricao, data: l.data };
      continue;
    }
    const t = titulos.get(x.chave);
    achados[n] = {
      tipo: "titulo",
      chave: x.chave,
      descricao,
      data: l.data,
      centro: t?.tipoId && t.subtipoId ? `${nomeDe.get(t.tipoId) ?? ""} › ${nomeDe.get(t.subtipoId) ?? ""}` : "",
      bloqueio: t ? t.bloqueio : "Dê a baixa deste título pela tela",
    };
  }

  const cadastro = [
    ...(fornecedores?.data ?? []).map((f) => ({
      tipo: "fornecedor" as const, id: f.id, nome: f.razao_social ?? f.nome, nomes: [f.nome, f.razao_social], documento: f.cpf_cnpj,
    })),
    ...((clientes?.data ?? []) as Array<{ id: string; nome_fantasia: string | null; razao_social: string | null; cnpj: string | null }>).map((c) => ({
      tipo: "cliente" as const, id: c.id, nome: c.razao_social ?? c.nome_fantasia ?? "", nomes: [c.nome_fantasia, c.razao_social], documento: c.cnpj,
    })),
  ];
  const indice = new Map<string, typeof cadastro>();
  for (const c of cadastro) {
    const chaves = new Set([...c.nomes.map((x) => (x ? semAcento(x) : "")), (c.documento ?? "").replace(/\D/g, "")]);
    for (const k of chaves) if (k) indice.set(k, [...(indice.get(k) ?? []), c]);
  }
  const partes: Record<number, ParteDoCadastro> = {};
  for (const l of comParte) {
    const digitos = l.parte.replace(/\D/g, "");
    const candidatos = indice.get(semAcento(l.parte)) ?? (digitos.length >= 11 ? indice.get(digitos) : undefined) ?? [];
    // Na saída, o fornecedor antes do cliente; na entrada, o contrário. Dois
    // com o mesmo nome: não escolhe, a linha entra sem vínculo.
    const preferido = l.valor < 0 ? "fornecedor" : "cliente";
    const doLado = candidatos.filter((c) => c.tipo === preferido);
    const usar = doLado.length ? doLado : candidatos;
    if (usar.length === 1) partes[l.n] = { tipo: usar[0].tipo, id: usar[0].id, nome: usar[0].nome };
  }

  const h = deHoje.data as Movimentacao;
  return { ok: true, achados, partes, saldoHoje: Number(h.saldo_anterior) + Number(h.entradas_realizadas) - Number(h.saidas_realizadas) };
}

// ---------------------------------------------------------------------
// A gravação
// ---------------------------------------------------------------------

const base = { n: z.number().int().positive(), data: DATA, valor: z.number().refine((v) => v !== 0), descricao: z.string().trim().min(3).max(500) };
const forma = z.enum(Object.values(FORMAS) as [string, ...string[]]);
const itemSchema = z.discriminatedUnion("acao", [
  z.object({
    ...base,
    acao: z.literal("criar"),
    tipoId: UUID,
    subtipoId: UUID,
    empresaId: UUID,
    /** "td" ou o id da regional. */
    regional: z.union([z.literal("td"), UUID]),
    forma,
    fornecedorId: UUID.nullable(),
    clienteId: UUID.nullable(),
  }),
  z.object({ ...base, acao: z.literal("transferir"), contaId: UUID }),
  z.object({ ...base, acao: z.literal("baixar"), chave: z.string().max(60), tipoId: UUID.nullable(), subtipoId: UUID.nullable(), forma }),
]);
const importacaoSchema = z.object({
  contaId: UUID,
  lote: UUID,
  conciliar: z.boolean(),
  itens: z.array(itemSchema).min(1).max(TETO_DA_PLANILHA),
});
export type ItemParaImportar = z.infer<typeof itemSchema>;

/** A mensagem do banco vem com a linha da planilha. O texto técnico não vai
 *  para a tela, mas a linha sim. */
function mensagemDaImportacao(msg: string): string {
  const linha = msg.match(/^Linha (\d+) da planilha: ([\s\S]*)$/);
  const texto = linha ? linha[2] : msg;
  const tecnico = /"|\b[a-z]+_[a-z_]+\b/.test(texto) || /[a-z]+ (violates|statement|timeout)/i.test(texto);
  if (/timeout/i.test(msg)) return "A planilha é grande demais para gravar de uma vez. Nada foi gravado: divida em duas e tente de novo.";
  if (tecnico) return `Não foi possível importar${linha ? ` a linha ${linha[1]}` : ""}. Nada foi gravado.`;
  return `${linha ? `Linha ${linha[1]}: ` : ""}${texto} Nada foi gravado.`;
}

export async function importarMovimentacoes(entrada: z.input<typeof importacaoSchema>): Promise<{ ok: true; mensagem: string } | Erro> {
  const lida = importacaoSchema.safeParse(entrada);
  if (!lida.success) return { ok: false, erro: "Há linha incompleta. Confira a planilha e envie de novo." };
  const { contaId, lote, conciliar, itens } = lida.data;
  const g = await gate();
  if (!g.ok) return g;
  const { supabase, tenantId } = g;

  const [td, titulos] = await Promise.all([
    itens.some((i) => i.acao === "criar" && i.regional === "td") ? tabelasDoTd(supabase, tenantId) : null,
    lerTitulos(supabase, tenantId, itens.flatMap((i) => (i.acao === "baixar" ? [i.chave] : []))),
  ]);
  if ((td && !td.ok) || !titulos) return { ok: false, erro: "Não foi possível ler os cadastros. Nada foi gravado: tente de novo." };

  const doBanco: Array<Record<string, unknown>> = [];
  for (const i of itens) {
    const comum = { n: i.n, acao: i.acao, data: i.data, descricao: i.descricao, valor: i.valor };
    if (i.acao === "transferir") {
      doBanco.push({ ...comum, conta_id: i.contaId });
      continue;
    }
    if (i.acao === "baixar") {
      const t = titulos.get(i.chave);
      if (!t || t.bloqueio) return { ok: false, erro: `Linha ${i.n}: ${t?.bloqueio ?? "o título não está mais em aberto"}. Nada foi gravado.` };
      const [origem, id] = i.chave.split(":");
      const comCentro = t.tipoId && t.subtipoId;
      doBanco.push({
        ...comum,
        origem,
        origem_id: id,
        forma: i.forma,
        tipo_id: comCentro ? t.tipoId : i.tipoId,
        subtipo_id: comCentro ? t.subtipoId : i.subtipoId,
      });
      continue;
    }
    const rateio =
      i.regional === "td"
        ? (td?.ok ? td.td[i.empresaId]?.partes : undefined)?.map((p) => ({ regional_id: p.regional_id, percentual: p.percentual }))
        : [{ regional_id: i.regional, percentual: 100 }];
    if (!rateio) return { ok: false, erro: `Linha ${i.n}: a empresa não tem a tabela de rateio (TD). Nada foi gravado.` };
    doBanco.push({
      ...comum,
      empresa_id: i.empresaId,
      tipo_id: i.tipoId,
      subtipo_id: i.subtipoId,
      rateio,
      forma: i.valor < 0 ? i.forma : null,
      fornecedor_id: i.fornecedorId,
      cliente_id: i.clienteId,
    });
  }

  const { data, error } = await supabase.rpc("importar_movimentacoes", {
    p_conta_id: contaId,
    p_lote: lote,
    p_itens: doBanco,
    p_conciliar: conciliar,
  });
  if (error) {
    console.error("[conciliacao.importar]", error.message);
    return { ok: false, erro: mensagemDaImportacao(error.message) };
  }
  for (const caminho of ["conciliacao", "contas-a-pagar", "contas-a-receber", "fluxo-caixa"]) revalidatePath(`/financeiro/${caminho}`);
  const r = data as { criados: number; transferencias: number; baixados: number };
  const contar = (n: number, um: string, varios: string) => (n ? [`${n} ${n === 1 ? um : varios}`] : []);
  const feito = [
    ...contar(r.criados, "lançamento criado", "lançamentos criados"),
    ...contar(r.transferencias, "transferência", "transferências"),
    ...contar(r.baixados, "título baixado", "títulos baixados"),
  ];
  return { ok: true, mensagem: `Planilha importada: ${feito.join(", ")}.` };
}
