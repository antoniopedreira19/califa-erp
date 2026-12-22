"use server";

/**
 * Carteira Flash (decisão 344): ler as cargas e carregar.
 *
 * - `lerCarteiraFlash` é chamada quando o pop-up da carga, o da Carteira ou a
 *   baixa em lote na conta Flash abrem: a página não paga por isso a cada
 *   visita (docs/PERFORMANCE.md).
 * - `carregarNoFlash` grava a carga (transferência) e as baixas numa transação
 *   só, pela função `carregar_no_flash` do banco. O plano de contas e a empresa
 *   de cada título vêm do banco, não da tela.
 */

import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/auth/audit";
import { revalidarCaminho as revalidatePath } from "@/lib/releitura";
import { dataDoPixValida, r2, type AlocacaoDaCarga, type CarteiraFlash } from "@/lib/financeiro/carteira-flash";
import { subtipoUnicoPorTipo } from "@/lib/financeiro/subtipo-unico";

type Err = { ok: false; message: string };

async function gateFinanceiro(acaoTentada: string) {
  const session = await requireSession();
  const supabase = createClient();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    await logAuditEvent({
      acao: "acao_negada",
      tenantId: session.activeTenant.id,
      entidadeTipo: "transferencia_contas",
      entidadeId: null,
      metadata: { acao_tentada: acaoTentada, motivo: "sem_permissao_financeira" },
    });
    return { ok: false as const, message: "Apenas admin ou financeiro pode executar esta ação." };
  }
  return { ok: true as const, session, supabase };
}

/** As RPCs levantam exceção com o texto pronto para a tela. */
function mensagemDoBanco(msg: string): string {
  const limpa = msg.replace(/^.*?(?:ERROR|erro):\s*/i, "").trim();
  if (limpa && !/[_"]/.test(limpa)) return limpa;
  return "Não foi possível carregar o Flash. Tente novamente.";
}

/**
 * Decisão 251: a PP nasce sem subtipo e a lista o completa com o único subtipo
 * ativo do tipo. A baixa do Flash faz o mesmo antes de chamar o banco.
 */
async function lerSubtipoUnico(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
  tipoIds: string[],
): Promise<Map<string, string>> {
  if (tipoIds.length === 0) return new Map();
  const { data } = await supabase
    .from("plano_contas_subtipos")
    .select("id, tipo_id, ativo, uso_especifico")
    .eq("tenant_id", tenantId)
    .in("tipo_id", [...new Set(tipoIds)])
    .returns<Array<{ id: string; tipo_id: string; ativo: boolean; uso_especifico: string | null }>>();
  return subtipoUnicoPorTipo(data ?? []);
}

type LancCru = {
  id: string;
  valor: number | string;
  descricao: string | null;
  data_movimento: string;
  pedido: { codigo: string | null; servico: string | null; verba_titular_nome: string | null } | null;
  avulsa: { codigo: string | null; descricao: string | null } | null;
  fornecedor: { nome: string | null } | null;
  job: { codigo: string | null; nome: string | null } | null;
};

/** A conta Flash do tenant, as contas de onde sai o PIX e as cargas recentes. */
export async function lerCarteiraFlash(): Promise<({ ok: true } & { carteira: CarteiraFlash | null }) | Err> {
  const gate = await gateFinanceiro("carteira_flash.lida");
  if (!gate.ok) return gate;
  const { session, supabase } = gate;
  const tenantId = session.activeTenant.id;

  const { data: conta, error: erroConta } = await supabase
    .from("contas_bancarias")
    .select("id, nome, empresa_contabil_id")
    .eq("tenant_id", tenantId)
    .eq("ativo", true)
    .eq("controla_por_carga", true)
    .order("ordem")
    .limit(1)
    .maybeSingle<{ id: string; nome: string; empresa_contabil_id: string }>();
  if (erroConta) {
    console.error("[carteira_flash.conta]", erroConta.message);
    return { ok: false, message: "Não foi possível ler a Carteira Flash. Feche e abra de novo." };
  }
  if (!conta) return { ok: true, carteira: null };

  const [origensRes, cargasRes] = await Promise.all([
    supabase
      .from("contas_bancarias")
      .select("id, nome")
      .eq("tenant_id", tenantId)
      .eq("ativo", true)
      .eq("tipo", "corrente")
      .eq("controla_por_carga", false)
      .is("cartao_credito_id", null)
      .eq("empresa_contabil_id", conta.empresa_contabil_id)
      .order("ordem")
      .returns<Array<{ id: string; nome: string }>>(),
    supabase
      .from("vw_cargas_da_carteira")
      .select("transferencia_id, codigo, data, valor, alocado, sobra, conta_origem_id")
      .eq("tenant_id", tenantId)
      .eq("conta_destino_id", conta.id)
      .order("data", { ascending: false })
      .limit(60)
      .returns<Array<{ transferencia_id: string; codigo: string; data: string; valor: number | string; alocado: number | string; sobra: number | string; conta_origem_id: string }>>(),
  ]);
  if (origensRes.error || cargasRes.error) {
    console.error("[carteira_flash.cargas]", origensRes.error?.message ?? cargasRes.error?.message);
    return { ok: false, message: "Não foi possível ler as cargas do Flash. Feche e abra de novo." };
  }
  const cargas = cargasRes.data ?? [];
  const ids = cargas.map((c) => c.transferencia_id);

  const [alocRes, saidasRes, nomesRes] = ids.length
    ? await Promise.all([
        supabase
          .from("carteira_alocacoes")
          .select("transferencia_id, lancamento_id")
          .in("transferencia_id", ids)
          .returns<Array<{ transferencia_id: string; lancamento_id: string }>>(),
        // Conciliada: a saída da transferência na conta do banco tem linha do extrato.
        supabase
          .from("lancamentos_financeiros")
          .select("transferencia_id, extrato_linha_id")
          .in("transferencia_id", ids)
          .eq("origem", "transferencia_saida")
          .returns<Array<{ transferencia_id: string; extrato_linha_id: string | null }>>(),
        supabase
          .from("contas_bancarias")
          .select("id, nome")
          .in("id", [...new Set(cargas.map((c) => c.conta_origem_id))])
          .returns<Array<{ id: string; nome: string }>>(),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];

  const lancIds = (alocRes.data ?? []).map((a) => a.lancamento_id);
  const [lancRes, estornosRes] = lancIds.length
    ? await Promise.all([
        supabase
          .from("lancamentos_financeiros")
          .select(
            "id, valor, descricao, data_movimento, pedido:pedidos_compra!pedido_compra_id(codigo, servico, verba_titular_nome), avulsa:contas_avulsas!conta_avulsa_id(codigo, descricao), fornecedor:fornecedores!fornecedor_id(nome), job:jobs!job_id(codigo, nome)",
          )
          .in("id", lancIds)
          .returns<LancCru[]>(),
        supabase
          .from("lancamentos_financeiros")
          .select("estorno_de_lancamento_id")
          .in("estorno_de_lancamento_id", lancIds)
          .returns<Array<{ estorno_de_lancamento_id: string }>>(),
      ])
    : [{ data: [] as LancCru[] }, { data: [] }];

  const estornados = new Set((estornosRes.data ?? []).map((e) => e.estorno_de_lancamento_id));
  const porLanc = new Map((lancRes.data ?? []).map((l) => [l.id, l]));
  const nomeDaConta = new Map((nomesRes.data ?? []).map((c) => [c.id, c.nome]));
  const conciliadas = new Set((saidasRes.data ?? []).filter((s) => s.extrato_linha_id).map((s) => s.transferencia_id));
  const alocacoesDe = new Map<string, AlocacaoDaCarga[]>();
  for (const a of alocRes.data ?? []) {
    const l = porLanc.get(a.lancamento_id);
    if (!l || estornados.has(l.id)) continue;
    const lista = alocacoesDe.get(a.transferencia_id) ?? [];
    lista.push({
      lancamentoId: l.id,
      data: l.data_movimento,
      titulo: l.pedido?.codigo ?? l.avulsa?.codigo ?? "—",
      descricao: l.pedido?.servico ?? l.avulsa?.descricao ?? l.descricao ?? "",
      quem: l.pedido?.verba_titular_nome ?? l.fornecedor?.nome ?? "—",
      job: l.job?.codigo ? `${l.job.codigo} · ${l.job.nome ?? ""}` : null,
      valor: r2(Number(l.valor)),
    });
    alocacoesDe.set(a.transferencia_id, lista);
  }

  return {
    ok: true,
    carteira: {
      conta: { id: conta.id, nome: conta.nome, empresaContabilId: conta.empresa_contabil_id },
      contasDeOrigem: origensRes.data ?? [],
      cargas: cargas.map((c) => ({
        id: c.transferencia_id,
        codigo: c.codigo,
        data: c.data,
        contaOrigemNome: nomeDaConta.get(c.conta_origem_id) ?? "—",
        valor: r2(Number(c.valor)),
        alocado: r2(Number(c.alocado)),
        sobra: r2(Number(c.sobra)),
        conciliada: conciliadas.has(c.transferencia_id),
        alocacoes: alocacoesDe.get(c.transferencia_id) ?? [],
      })),
    },
  };
}

const cargaSchema = z
  .object({
    conta_flash_id: z.string().uuid("Conta da Carteira Flash inválida."),
    /** Novo PIX: conta de origem e valor. Sobra: a carga. */
    conta_origem_id: z.string().uuid().nullable(),
    valor: z.number().positive().nullable(),
    carga_id: z.string().uuid().nullable(),
    data: z.string().refine((d) => dataDoPixValida(d), "A data do PIX não pode ser futura: lance a carga depois que o PIX sair."),
    titulos: z
      .array(z.object({ origem: z.enum(["pp", "avulso"]), id: z.string().uuid() }))
      .min(1, "Marque os títulos que esta carga paga.")
      .max(200, "Títulos demais numa carga só."),
    /** O centro de custo dos títulos que ainda não têm subtipo, como na baixa em lote. */
    centro_sem_subtipo: z.object({ tipo_id: z.string().uuid(), subtipo_id: z.string().uuid() }).nullable(),
  })
  .refine((d) => d.carga_id !== null || (d.conta_origem_id !== null && d.valor !== null), {
    message: "Escolha a conta de origem e o valor do PIX.",
  });

/** Grava a carga (novo PIX ou sobra) e as baixas dos títulos. Devolve o código da carga. */
export async function carregarNoFlash(input: unknown): Promise<{ ok: true; codigo: string } | Err> {
  const parsed = cargaSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Entrada inválida." };
  const d = parsed.data;

  const gate = await gateFinanceiro("carteira_flash.carga");
  if (!gate.ok) return gate;
  const { session, supabase } = gate;

  // O plano de contas e a empresa de cada título, lidos do banco.
  const idsPP = d.titulos.filter((t) => t.origem === "pp").map((t) => t.id);
  const idsAv = d.titulos.filter((t) => t.origem === "avulso").map((t) => t.id);
  const [ppRes, avRes] = await Promise.all([
    idsPP.length
      ? supabase
          .from("pedidos_compra_parcelas")
          .select("id, pedido:pedidos_compra!inner(empresa_id, plano_conta_tipo_id, plano_conta_subtipo_id)")
          .in("id", idsPP)
          .returns<Array<{ id: string; pedido: { empresa_id: string; plano_conta_tipo_id: string | null; plano_conta_subtipo_id: string | null } }>>()
      : Promise.resolve({ data: [], error: null }),
    idsAv.length
      ? supabase
          .from("contas_avulsas")
          .select("id, empresa_id, plano_conta_tipo_id, plano_conta_subtipo_id")
          .in("id", idsAv)
          .returns<Array<{ id: string; empresa_id: string; plano_conta_tipo_id: string | null; plano_conta_subtipo_id: string | null }>>()
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (ppRes.error || avRes.error) {
    console.error("[carteira_flash.titulos]", ppRes.error?.message ?? avRes.error?.message);
    return { ok: false, message: "Não foi possível ler os títulos. Tente novamente." };
  }
  const plano = new Map<string, { empresa_id: string; tipo_id: string | null; subtipo_id: string | null }>();
  for (const p of ppRes.data ?? []) plano.set(p.id, { empresa_id: p.pedido.empresa_id, tipo_id: p.pedido.plano_conta_tipo_id, subtipo_id: p.pedido.plano_conta_subtipo_id });
  for (const a of avRes.data ?? []) plano.set(a.id, { empresa_id: a.empresa_id, tipo_id: a.plano_conta_tipo_id, subtipo_id: a.plano_conta_subtipo_id });
  if (d.titulos.some((t) => !plano.has(t.id))) return { ok: false, message: "Um dos títulos não foi encontrado. Recarregue a página." };
  // Sem subtipo: o único ativo do tipo (decisão 251) ou o centro escolhido no pop-up.
  const unico = await lerSubtipoUnico(supabase, session.activeTenant.id, [...plano.values()].flatMap((p) => (!p.subtipo_id && p.tipo_id ? [p.tipo_id] : [])));
  for (const p of plano.values()) {
    if (!p.subtipo_id && p.tipo_id && unico.has(p.tipo_id)) p.subtipo_id = unico.get(p.tipo_id)!;
    if (p.subtipo_id) continue;
    if (!d.centro_sem_subtipo) return { ok: false, message: "Escolha o subtipo do centro de custo dos títulos sem centro." };
    p.tipo_id = d.centro_sem_subtipo.tipo_id;
    p.subtipo_id = d.centro_sem_subtipo.subtipo_id;
  }

  const { data: cargaId, error } = await supabase.rpc("carregar_no_flash", {
    p_conta_origem_id: d.conta_origem_id,
    p_conta_flash_id: d.conta_flash_id,
    p_data: d.data,
    p_valor: d.valor,
    p_carga_id: d.carga_id,
    p_titulos: d.titulos.map((t) => {
      const p = plano.get(t.id)!;
      return { origem: t.origem, id: t.id, tipo_id: p.tipo_id, subtipo_id: p.subtipo_id, empresa_id: p.empresa_id };
    }),
  });
  if (error || !cargaId) {
    console.error("[carteira_flash.carga]", error?.message);
    return { ok: false, message: mensagemDoBanco(error?.message ?? "") };
  }

  const { data: carga } = await supabase.from("transferencias_contas").select("codigo").eq("id", cargaId as string).maybeSingle<{ codigo: string }>();
  await logAuditEvent({
    acao: d.carga_id ? "carteira_flash.paga_com_sobra" : "carteira_flash.carregada",
    tenantId: session.activeTenant.id,
    entidadeTipo: "transferencia_contas",
    entidadeId: cargaId as string,
    metadata: {
      codigo: carga?.codigo ?? null,
      conta_flash_id: d.conta_flash_id,
      conta_origem_id: d.conta_origem_id,
      valor: d.valor,
      data: d.data,
      titulos: d.titulos,
    },
  });

  revalidatePath("/financeiro/contas-a-pagar");
  revalidatePath("/financeiro/conciliacao");
  revalidatePath("/financeiro/fluxo-caixa");
  return { ok: true, codigo: carga?.codigo ?? "" };
}

const naCarteiraSchema = z.object({
  conta_id: z.string().uuid("Escolha a conta da Carteira Flash."),
  carga_id: z.string().uuid("Escolha a carga do Flash."),
  pago_em: z.string().refine((d) => dataDoPixValida(d), "A data do pagamento pelo Flash não pode ser futura."),
  itens: z
    .array(z.object({ chave: z.string(), rotulo: z.string(), origem: z.enum(["pp", "avulso"]), id: z.string().uuid() }))
    .min(1, "Nenhum título selecionado.")
    .max(200, "Títulos demais numa chamada só."),
  /** O centro dos títulos sem subtipo, o mesmo da baixa em lote. */
  centro_pagar: z.object({ tipoId: z.string().uuid(), subtipoId: z.string().uuid() }).nullable(),
});

/**
 * A baixa em lote na conta Flash: cada título vira uma baixa na conta-carteira
 * saindo da carga escolhida (`carteira_baixar`). Para no primeiro erro, como a
 * baixa em lote de sempre; as feitas continuam valendo.
 */
export async function darBaixaNaCarteira(input: unknown): Promise<
  | { ok: true; feitas: string[] }
  | { ok: false; feitas: string[]; falha: { chave: string | null; rotulo: string | null; mensagem: string } }
> {
  const parsed = naCarteiraSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, feitas: [], falha: { chave: null, rotulo: null, mensagem: parsed.error.issues[0]?.message ?? "Entrada inválida." } };
  }
  const d = parsed.data;
  const gate = await gateFinanceiro("carteira_flash.baixa_em_lote");
  if (!gate.ok) return { ok: false, feitas: [], falha: { chave: null, rotulo: null, mensagem: gate.message } };
  const { session, supabase } = gate;

  const idsPP = d.itens.filter((t) => t.origem === "pp").map((t) => t.id);
  const idsAv = d.itens.filter((t) => t.origem === "avulso").map((t) => t.id);
  const [ppRes, avRes] = await Promise.all([
    idsPP.length
      ? supabase
          .from("pedidos_compra_parcelas")
          .select("id, pedido:pedidos_compra!inner(plano_conta_tipo_id, plano_conta_subtipo_id)")
          .in("id", idsPP)
          .returns<Array<{ id: string; pedido: { plano_conta_tipo_id: string | null; plano_conta_subtipo_id: string | null } }>>()
      : Promise.resolve({ data: [], error: null }),
    idsAv.length
      ? supabase
          .from("contas_avulsas")
          .select("id, plano_conta_tipo_id, plano_conta_subtipo_id")
          .in("id", idsAv)
          .returns<Array<{ id: string; plano_conta_tipo_id: string | null; plano_conta_subtipo_id: string | null }>>()
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (ppRes.error || avRes.error) {
    console.error("[carteira_flash.baixa_em_lote]", ppRes.error?.message ?? avRes.error?.message);
    return { ok: false, feitas: [], falha: { chave: null, rotulo: null, mensagem: "Não foi possível ler os títulos. Nenhuma baixa foi feita." } };
  }
  const plano = new Map<string, { tipo: string | null; subtipo: string | null }>();
  for (const p of ppRes.data ?? []) plano.set(p.id, { tipo: p.pedido.plano_conta_tipo_id, subtipo: p.pedido.plano_conta_subtipo_id });
  for (const a of avRes.data ?? []) plano.set(a.id, { tipo: a.plano_conta_tipo_id, subtipo: a.plano_conta_subtipo_id });

  const unico = await lerSubtipoUnico(supabase, session.activeTenant.id, [...plano.values()].flatMap((p) => (!p.subtipo && p.tipo ? [p.tipo] : [])));
  for (const p of plano.values()) if (!p.subtipo && p.tipo && unico.has(p.tipo)) p.subtipo = unico.get(p.tipo)!;

  const feitas: string[] = [];
  for (const item of d.itens) {
    const proprio = plano.get(item.id);
    const p = proprio?.subtipo ? proprio : d.centro_pagar ? { tipo: d.centro_pagar.tipoId, subtipo: d.centro_pagar.subtipoId } : proprio;
    const { data: lancId, error } = await supabase.rpc("carteira_baixar", {
      p_origem: item.origem,
      p_id: item.id,
      p_pago_em: d.pago_em,
      p_conta_id: d.conta_id,
      p_carga_id: d.carga_id,
      p_tipo_id: p?.tipo ?? null,
      p_subtipo_id: p?.subtipo ?? null,
    });
    if (error) {
      console.error("[carteira_flash.baixa_em_lote]", item.chave, error.message);
      if (feitas.length > 0) revalidatePath("/financeiro/contas-a-pagar");
      return { ok: false, feitas, falha: { chave: item.chave, rotulo: item.rotulo, mensagem: mensagemDoBanco(error.message) } };
    }
    await logAuditEvent({
      acao: "carteira_flash.baixa",
      tenantId: session.activeTenant.id,
      entidadeTipo: item.origem === "pp" ? "pedido_compra" : "conta_avulsa",
      entidadeId: item.id,
      metadata: { carga_id: d.carga_id, conta_id: d.conta_id, pago_em: d.pago_em, lancamento_id: lancId },
    });
    feitas.push(item.chave);
  }

  revalidatePath("/financeiro/contas-a-pagar");
  revalidatePath("/financeiro/conciliacao");
  return { ok: true, feitas };
}
