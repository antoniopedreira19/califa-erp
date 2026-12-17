"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import { createClient } from "@/lib/supabase/server";
import { pode } from "@/lib/permissoes";
import { calcularLinhaDecimoTerceiro } from "@/lib/decimo-terceiro/calc";
import {
  gerarXlsxFolhaDecimoTerceiro,
  type LinhaExport,
} from "@/lib/decimo-terceiro/export-xlsx";
import {
  montarFolhasParcela,
  type LinhaParaMontar,
} from "@/lib/decimo-terceiro/montar-folhas-parcela";
import { montarFolhasAdiantamento } from "@/lib/decimo-terceiro/montar-folha-adiantamento";
import type { TipoContratacao } from "@/lib/types";

export type ActionResult<T = Record<string, never>> =
  | ({ ok: true } & T)
  | { ok: false; message: string };

const CriarFolhaInput = z.object({
  ano: z.number().int().min(2020).max(2100),
});

interface ColaboradorElegivel {
  id: string;
  nome: string;
  cpf: string | null;
  tipo_contratacao: TipoContratacao;
  funcao: string;
  data_admissao: string;
  salario: string;
  /** Parte PJ do salário (pra híbrido CLT_recibo). NULL quando não híbrido ou sem valor. */
  valor_recibo: string | null;
  empresa_id: string | null;
}

/**
 * Cria a folha de 13º do ano: valida que não existe, puxa colaboradores
 * elegíveis (CLT, CLT_recibo, PJ, MEI com algum dia de vínculo no ano),
 * grava snapshot + campos calculados pra cada linha.
 *
 * Em caso de erro depois de inserir o cabeçalho, deleta a folha pra não
 * deixar um cabeçalho sem linhas (compensação; Supabase JS não expõe
 * transação explicita de leitura+escrita).
 */
export async function criarFolhaDecimoTerceiro(
  anoInput: number,
): Promise<ActionResult<{ id: string; total_linhas: number }>> {
  const session = await requireSession();
  if (!pode(session.activeRole, "rh.decimo_terceiro.editar")) {
    return { ok: false, message: "Sem permissão para esta ação." };
  }

  const parsed = CriarFolhaInput.safeParse({ ano: anoInput });
  if (!parsed.success) {
    return { ok: false, message: "Ano inválido." };
  }
  const ano = parsed.data.ano;
  const tenantId = session.activeTenant.id;

  const supabase = createClient();

  // 1. Já existe folha pro ano?
  const { data: existente } = await supabase
    .from("decimo_terceiro_folhas")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("ano", ano)
    .maybeSingle();
  if (existente) {
    return { ok: false, message: `Já existe folha de 13º para ${ano}.` };
  }

  // 2. Colaboradores elegíveis + salário vigente + empresa alocada.
  // Query 1: colaboradores com tipo elegível e vínculo no ano.
  const { data: colaboradores, error: errColab } = await supabase
    .from("colaboradores")
    .select("id, nome, cpf, tipo_contratacao, funcao, data_admissao, data_encerramento")
    .eq("tenant_id", tenantId)
    .in("tipo_contratacao", ["clt", "clt_recibo", "pj", "mei"])
    .lte("data_admissao", `${ano}-12-31`);
  if (errColab) {
    return { ok: false, message: `Falha ao buscar colaboradores: ${errColab.message}` };
  }

  // Elegibilidade: colaboradores com algum vínculo no ano E QUE NÃO FORAM
  // desligados dentro do ano. Rescisões no ano têm 13º proporcional
  // calculado pelo módulo de Rescisões (/rh/rescisoes), então entrariam
  // em duplicata. Quem foi desligado APÓS 31/dez do ano continua elegível
  // (o 13º é dele). Quem está ativo (data_encerramento NULL) também.
  const elegiveisIds = (colaboradores ?? [])
    .filter(
      (c) =>
        c.data_encerramento == null ||
        c.data_encerramento > `${ano}-12-31`,
    )
    .map((c) => c.id);

  if (elegiveisIds.length === 0) {
    return { ok: false, message: "Nenhum colaborador elegível para 13º no ano." };
  }

  // Query 2: salário vigente de cada elegível, incluindo valor_recibo
  // pro CLT_recibo híbrido (parte PJ do salário).
  const { data: salarios, error: errSal } = await supabase
    .from("colaboradores_salarios")
    .select("colaborador_id, valor, valor_recibo")
    .eq("tenant_id", tenantId)
    .is("data_fim", null)
    .in("colaborador_id", elegiveisIds);
  if (errSal) {
    return { ok: false, message: `Falha ao buscar salários: ${errSal.message}` };
  }

  // Query 2.5: adiantamentos do ano por colaborador (Parte 2).
  // Lê `integral` pra excluir da folha quem recebeu o 13º inteiro
  // antecipado: esses colaboradores não geram linha.
  const { data: adiantamentos, error: errAd } = await supabase
    .from("decimo_terceiro_adiantamentos")
    .select("colaborador_id, valor, integral, destino")
    .eq("tenant_id", tenantId)
    .eq("ano", ano)
    .in("colaborador_id", elegiveisIds);
  if (errAd) {
    return { ok: false, message: `Falha ao buscar adiantamentos: ${errAd.message}` };
  }
  const adiantadoPorColab = new Map<string, number>();
  const adiantadoCltPorColab = new Map<string, number>();
  const adiantadoPjPorColab = new Map<string, number>();
  const colabsComIntegral = new Set<string>();
  for (const a of adiantamentos ?? []) {
    const v = Number(a.valor);
    adiantadoPorColab.set(
      a.colaborador_id,
      (adiantadoPorColab.get(a.colaborador_id) ?? 0) + v,
    );
    if (a.destino === "clt") {
      adiantadoCltPorColab.set(
        a.colaborador_id,
        (adiantadoCltPorColab.get(a.colaborador_id) ?? 0) + v,
      );
    } else if (a.destino === "pj") {
      adiantadoPjPorColab.set(
        a.colaborador_id,
        (adiantadoPjPorColab.get(a.colaborador_id) ?? 0) + v,
      );
    }
    if (a.integral) colabsComIntegral.add(a.colaborador_id);
  }

  // Query 2.6: colaboradores que tiveram REAJUSTE no ano (Parte 4).
  // Reajuste = mudança salarial. Precisa ter linha no ano E outra linha
  // anterior (não é o salário inicial da contratação).
  const { data: salariosDoAno } = await supabase
    .from("colaboradores_salarios")
    .select("colaborador_id, data_inicio")
    .eq("tenant_id", tenantId)
    .in("colaborador_id", elegiveisIds)
    .gte("data_inicio", `${ano}-01-01`)
    .lte("data_inicio", `${ano}-12-31`);
  const colabsComLinhaNoAno = new Set(
    (salariosDoAno ?? []).map((r) => r.colaborador_id),
  );
  const colabsComLinhaNoAnoIds = Array.from(colabsComLinhaNoAno);
  const reajusteNoAnoSet = new Set<string>();
  if (colabsComLinhaNoAnoIds.length > 0) {
    const { data: anterioresAgg } = await supabase
      .from("colaboradores_salarios")
      .select("colaborador_id, data_inicio")
      .eq("tenant_id", tenantId)
      .in("colaborador_id", colabsComLinhaNoAnoIds)
      .lt("data_inicio", `${ano}-01-01`);
    const temAnterior = new Set(
      (anterioresAgg ?? []).map((r) => r.colaborador_id),
    );
    for (const id of colabsComLinhaNoAnoIds) {
      if (temAnterior.has(id)) reajusteNoAnoSet.add(id);
    }
  }

  // Query 3: alocação vigente (empresa) — usa hierarquia nova (itens).
  // Lê pacotes vigentes → busca primeiro item de cada pacote → mapeia
  // colaborador_id → empresa_id (item de maior percentual ou primeiro).
  const { data: pacotesVigentes, error: errAloc } = await supabase
    .from("colaboradores_alocacoes")
    .select("id, colaborador_id")
    .eq("tenant_id", tenantId)
    .is("data_fim", null)
    .in("colaborador_id", elegiveisIds);
  if (errAloc) {
    return { ok: false, message: `Falha ao buscar alocações: ${errAloc.message}` };
  }

  const pacoteIds = (pacotesVigentes ?? []).map((p) => p.id);
  const pacoteColabMap = new Map<string, string>(
    (pacotesVigentes ?? []).map((p) => [p.id, p.colaborador_id]),
  );
  const { data: itensAloc, error: errItens } = pacoteIds.length > 0
    ? await supabase
        .from("colaboradores_alocacoes_itens")
        .select("alocacao_id, empresa_id, percentual_empresa")
        .in("alocacao_id", pacoteIds)
        .order("percentual_empresa", { ascending: false })
    : { data: [], error: null };
  if (errItens) {
    return { ok: false, message: `Falha ao buscar alocações de itens: ${errItens.message}` };
  }

  const salarioPorColab = new Map(
    (salarios ?? []).map((s) => [s.colaborador_id, s.valor]),
  );
  const valorReciboPorColab = new Map(
    (salarios ?? []).map((s) => [s.colaborador_id, s.valor_recibo]),
  );
  const empresaPorColab = new Map<string, string>();
  for (const item of itensAloc ?? []) {
    const colaboradorId = pacoteColabMap.get(item.alocacao_id);
    if (colaboradorId && !empresaPorColab.has(colaboradorId) && item.empresa_id) {
      // Pega a empresa com maior percentual (já ordenado DESC acima)
      empresaPorColab.set(colaboradorId, item.empresa_id);
    }
  }

  // Monta elegiveis com todos os dados necessários; descarta quem não
  // tem salário vigente (não deveria acontecer no dataset atual).
  const elegiveis: ColaboradorElegivel[] = (colaboradores ?? [])
    .filter(
      (c) =>
        elegiveisIds.includes(c.id) &&
        salarioPorColab.has(c.id) &&
        !colabsComIntegral.has(c.id),
    )
    .map((c) => ({
      id: c.id,
      nome: c.nome,
      cpf: c.cpf,
      tipo_contratacao: c.tipo_contratacao as TipoContratacao,
      funcao: c.funcao,
      data_admissao: c.data_admissao,
      salario: salarioPorColab.get(c.id) as string,
      valor_recibo: valorReciboPorColab.get(c.id) ?? null,
      empresa_id: empresaPorColab.get(c.id) ?? null,
    }));

  if (elegiveis.length === 0) {
    return { ok: false, message: "Nenhum colaborador elegível com salário vigente." };
  }

  // 3. Insert do cabeçalho.
  const { data: folhaInserida, error: errFolha } = await supabase
    .from("decimo_terceiro_folhas")
    .insert({
      tenant_id: tenantId,
      ano,
      criada_por: session.profile.id,
    })
    .select("id")
    .single();
  if (errFolha || !folhaInserida) {
    return {
      ok: false,
      message: `Falha ao criar folha: ${errFolha?.message ?? "sem retorno"}`,
    };
  }
  const folhaId = folhaInserida.id;

  // 4. Monta as linhas com snapshot + calculados.
  const linhas = elegiveis.map((c) => {
    const salarioNum = Number(c.salario);
    const valorReciboNum =
      c.valor_recibo != null && Number(c.valor_recibo) > 0
        ? Number(c.valor_recibo)
        : null;
    const totalAdiantado = adiantadoPorColab.get(c.id) ?? 0;
    const calc = calcularLinhaDecimoTerceiro({
      salario: salarioNum,
      dataAdmissao: new Date(`${c.data_admissao}T00:00:00Z`),
      ano,
      tipoContratacao: c.tipo_contratacao,
      totalAdiantado,
      totalAdiantadoClt: adiantadoCltPorColab.get(c.id) ?? 0,
      totalAdiantadoPj: adiantadoPjPorColab.get(c.id) ?? 0,
      valorRecibo: valorReciboNum,
    });
    const obsAuto = calc.avos === 0 ? "Admitido após 15/12 — sem direito a avos" : null;
    return {
      tenant_id: tenantId,
      folha_id: folhaId,
      colaborador_id: c.id,
      snapshot_nome: c.nome,
      snapshot_cpf: c.cpf,
      snapshot_tipo_contratacao: c.tipo_contratacao,
      snapshot_funcao: c.funcao,
      snapshot_data_admissao: c.data_admissao,
      snapshot_salario: salarioNum,
      snapshot_valor_recibo: calc.parteClt ? valorReciboNum : null,
      snapshot_empresa_id: c.empresa_id,
      avos: calc.avos,
      total_adiantado: totalAdiantado,
      primeira_parcela: calc.primeiraParcela,
      segunda_parcela: calc.segundaParcela,
      desconto_inss: calc.descontoInss,
      desconto_irrf: calc.descontoIrrf,
      total_bruto: calc.totalBruto,
      total_liquido: calc.totalLiquido,
      parte_clt_primeira_parcela: calc.parteClt?.primeiraParcela ?? null,
      parte_clt_segunda_parcela: calc.parteClt?.segundaParcela ?? null,
      parte_clt_desconto_inss: calc.parteClt?.descontoInss ?? null,
      parte_clt_desconto_irrf: calc.parteClt?.descontoIrrf ?? null,
      parte_clt_total_liquido: calc.parteClt?.totalLiquido ?? null,
      parte_pj_primeira_parcela: calc.partePj?.primeiraParcela ?? null,
      parte_pj_segunda_parcela: calc.partePj?.segundaParcela ?? null,
      parte_pj_total_liquido: calc.partePj?.totalLiquido ?? null,
      editado_manualmente: false,
      salario_editado: null,
      avos_editado: null,
      obs: obsAuto,
      teve_reajuste_no_ano: reajusteNoAnoSet.has(c.id),
      created_by: session.profile.id,
      updated_by: session.profile.id,
    };
  });

  // 5. Bulk insert das linhas. Em erro, compensa deletando a folha.
  const { error: errLinhas } = await supabase
    .from("decimo_terceiro_linhas")
    .insert(linhas);
  if (errLinhas) {
    await supabase.from("decimo_terceiro_folhas").delete().eq("id", folhaId);
    return {
      ok: false,
      message: `Falha ao criar linhas: ${errLinhas.message}`,
    };
  }

  await logAuditEvent({
    acao: "decimo_terceiro.folha.criada",
    tenantId,
    entidadeTipo: "decimo_terceiro_folha",
    entidadeId: folhaId,
    metadata: { ano, total_linhas: linhas.length },
  });

  revalidatePath("/rh/decimo-terceiro");

  return { ok: true, id: folhaId, total_linhas: linhas.length };
}

// ----------------- Editar linha -----------------

const EditarLinhaInput = z.object({
  salario_editado: z
    .number()
    .nonnegative()
    .nullable(),
  avos_editado: z.number().int().min(0).max(12).nullable(),
  obs: z.string().max(1000).nullable(),
});

export async function editarLinhaDecimoTerceiro(
  linhaId: string,
  input: {
    salario_editado: number | null;
    avos_editado: number | null;
    obs: string | null;
  },
): Promise<ActionResult<{ id: string }>> {
  const session = await requireSession();
  if (!pode(session.activeRole, "rh.decimo_terceiro.editar")) {
    return { ok: false, message: "Sem permissão para esta ação." };
  }
  const parsed = EditarLinhaInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Dados inválidos." };
  }

  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  const { data: linha, error: errLinha } = await supabase
    .from("decimo_terceiro_linhas")
    .select(
      "id, folha_id, colaborador_id, snapshot_tipo_contratacao, snapshot_data_admissao, snapshot_salario, snapshot_valor_recibo, total_adiantado",
    )
    .eq("id", linhaId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (errLinha || !linha) {
    return { ok: false, message: "Linha não encontrada." };
  }

  const { data: folha, error: errFolha } = await supabase
    .from("decimo_terceiro_folhas")
    .select("ano")
    .eq("id", linha.folha_id)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (errFolha || !folha) {
    return { ok: false, message: "Folha não encontrada." };
  }

  // Mantém o snapshot_valor_recibo quando o usuário NÃO editou o salário;
  // se editou o salário manualmente, o breakdown híbrido deixa de valer
  // (o edit substitui o total, sem reaplicar proporção).
  const valorReciboEfetivo =
    parsed.data.salario_editado != null
      ? null
      : linha.snapshot_valor_recibo != null
        ? Number(linha.snapshot_valor_recibo)
        : null;

  // Agrega adiantamentos por destino pra que o split do híbrido na 1ª
  // parcela respeite o que foi destinado a cada parte.
  const { data: adsLinha } = await supabase
    .from("decimo_terceiro_adiantamentos")
    .select("valor, destino")
    .eq("tenant_id", tenantId)
    .eq("ano", folha.ano)
    .eq("colaborador_id", linha.colaborador_id);
  let adClt = 0;
  let adPj = 0;
  for (const a of adsLinha ?? []) {
    if (a.destino === "clt") adClt += Number(a.valor);
    else if (a.destino === "pj") adPj += Number(a.valor);
  }

  const calc = calcularLinhaDecimoTerceiro({
    salario: Number(linha.snapshot_salario),
    dataAdmissao: new Date(`${linha.snapshot_data_admissao}T00:00:00Z`),
    ano: folha.ano,
    tipoContratacao: linha.snapshot_tipo_contratacao as TipoContratacao,
    totalAdiantado: Number(linha.total_adiantado),
    totalAdiantadoClt: adClt,
    totalAdiantadoPj: adPj,
    salarioEditado: parsed.data.salario_editado,
    avosEditado: parsed.data.avos_editado,
    valorRecibo: valorReciboEfetivo,
  });

  const editadoManualmente =
    parsed.data.salario_editado != null || parsed.data.avos_editado != null;

  const { error: errUpd } = await supabase
    .from("decimo_terceiro_linhas")
    .update({
      avos: calc.avos,
      primeira_parcela: calc.primeiraParcela,
      segunda_parcela: calc.segundaParcela,
      desconto_inss: calc.descontoInss,
      desconto_irrf: calc.descontoIrrf,
      total_bruto: calc.totalBruto,
      total_liquido: calc.totalLiquido,
      parte_clt_primeira_parcela: calc.parteClt?.primeiraParcela ?? null,
      parte_clt_segunda_parcela: calc.parteClt?.segundaParcela ?? null,
      parte_clt_desconto_inss: calc.parteClt?.descontoInss ?? null,
      parte_clt_desconto_irrf: calc.parteClt?.descontoIrrf ?? null,
      parte_clt_total_liquido: calc.parteClt?.totalLiquido ?? null,
      parte_pj_primeira_parcela: calc.partePj?.primeiraParcela ?? null,
      parte_pj_segunda_parcela: calc.partePj?.segundaParcela ?? null,
      parte_pj_total_liquido: calc.partePj?.totalLiquido ?? null,
      salario_editado: parsed.data.salario_editado,
      avos_editado: parsed.data.avos_editado,
      obs: parsed.data.obs,
      editado_manualmente: editadoManualmente,
      updated_by: session.profile.id,
    })
    .eq("id", linhaId)
    .eq("tenant_id", tenantId);
  if (errUpd) {
    return { ok: false, message: `Falha ao salvar: ${errUpd.message}` };
  }

  // Re-sincroniza folhas_pagamento das parcelas já fechadas. Sem isso, a
  // Folha de Pagamento do perfil e o Contas a Pagar ficam com o valor
  // antigo depois do override. Parcela com qualquer linha 'aprovada' ou
  // 'paga' NÃO é tocada — histórico fechado é imutável.
  const parcelasParaResync: { numero: 1 | 2; tipo: string }[] = [
    { numero: 1, tipo: "decimo_terceiro_1a_parcela" },
    { numero: 2, tipo: "decimo_terceiro_2a_parcela" },
  ];
  const parcelasPuladas: number[] = [];

  for (const p of parcelasParaResync) {
    const { data: existentes, error: errSel } = await supabase
      .from("folhas_pagamento")
      .select(
        "id, status, enviada_em, enviada_por, data_pagamento_prevista, competencia_ano, competencia_mes",
      )
      .eq("tenant_id", tenantId)
      .eq("decimo_terceiro_linha_id", linhaId)
      .eq("tipo", p.tipo);
    if (errSel) {
      return {
        ok: false,
        message: `Falha ao ler folhas da ${p.numero}ª parcela: ${errSel.message}`,
      };
    }
    if (!existentes || existentes.length === 0) continue;

    const temImutavel = existentes.some(
      (f) => f.status === "aprovada" || f.status === "paga",
    );
    if (temImutavel) {
      parcelasPuladas.push(p.numero);
      continue;
    }

    const ref = existentes[0];

    const linhaParaMontar: LinhaParaMontar = {
      decimo_terceiro_linha_id: linhaId,
      colaborador_id: linha.colaborador_id,
      tipo_contratacao:
        linha.snapshot_tipo_contratacao as LinhaParaMontar["tipo_contratacao"],
      primeira_parcela: calc.primeiraParcela,
      segunda_parcela: calc.segundaParcela,
      parte_pj_primeira_parcela: calc.partePj?.primeiraParcela ?? null,
      parte_pj_segunda_parcela: calc.partePj?.segundaParcela ?? null,
      parte_clt_primeira_parcela: calc.parteClt?.primeiraParcela ?? null,
      parte_clt_segunda_parcela: calc.parteClt?.segundaParcela ?? null,
    };

    const montadas = montarFolhasParcela(linhaParaMontar, p.numero);

    const novas = montadas.map((m) => {
      // Mesmo ajuste de fecharParcela: 2ª parcela CLT vai pra contabilidade
      // com valor líquido (sem INSS/IRRF), porque montarFolhasParcela devolve
      // bruto e a contabilidade recebe o líquido.
      let salarioBase = m.salario_base;
      if (p.numero === 2 && m.origem === "contabilidade") {
        if (linha.snapshot_tipo_contratacao === "clt") {
          salarioBase -= calc.descontoInss + calc.descontoIrrf;
        } else if (linha.snapshot_tipo_contratacao === "clt_recibo") {
          salarioBase -=
            (calc.parteClt?.descontoInss ?? 0) +
            (calc.parteClt?.descontoIrrf ?? 0);
        }
      }
      return {
        tenant_id: tenantId,
        colaborador_id: m.colaborador_id,
        competencia_ano: ref.competencia_ano,
        competencia_mes: ref.competencia_mes,
        salario_base: salarioBase,
        status: "enviada",
        tipo: m.tipo,
        origem: m.origem,
        enviada_em: ref.enviada_em,
        enviada_por: ref.enviada_por,
        data_pagamento_prevista: ref.data_pagamento_prevista,
        decimo_terceiro_linha_id: linhaId,
        decimo_terceiro_adiantamento_id: null as string | null,
        created_by: session.profile.id,
      };
    });

    const idsExistentes = existentes.map((f) => f.id);
    const { error: errDel } = await supabase
      .from("folhas_pagamento")
      .delete()
      .in("id", idsExistentes);
    if (errDel) {
      return {
        ok: false,
        message: `Falha ao limpar folhas da ${p.numero}ª parcela: ${errDel.message}`,
      };
    }

    if (novas.length > 0) {
      const { data: inseridas, error: errIns } = await supabase
        .from("folhas_pagamento")
        .insert(novas)
        .select("id");
      if (errIns) {
        return {
          ok: false,
          message: `Falha ao re-inserir folhas da ${p.numero}ª parcela: ${errIns.message}`,
        };
      }
      for (const f of inseridas ?? []) {
        const { error: errAloc } = await supabase.rpc(
          "replicar_alocacao_para_folha",
          { p_folha_id: f.id },
        );
        if (errAloc) {
          console.error(
            "[13.editar_linha.replicar_aloc]",
            errAloc.message,
          );
        }
      }
    }
  }

  await logAuditEvent({
    acao: "decimo_terceiro.linha.editada",
    tenantId,
    entidadeTipo: "decimo_terceiro_linha",
    entidadeId: linhaId,
    metadata: {
      salario_editado: parsed.data.salario_editado,
      avos_editado: parsed.data.avos_editado,
      parcelas_puladas_resync: parcelasPuladas,
    },
  });

  revalidatePath(`/rh/decimo-terceiro/${folha.ano}`);

  return { ok: true, id: linhaId };
}

// ----------------- Recalcular folha -----------------

export async function recalcularFolhaDecimoTerceiro(
  folhaId: string,
): Promise<ActionResult<{ total_recalculadas: number; total_adicionadas: number }>> {
  const session = await requireSession();
  if (!pode(session.activeRole, "rh.decimo_terceiro.editar")) {
    return { ok: false, message: "Sem permissão para esta ação." };
  }
  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  const { data: folha, error: errFolha } = await supabase
    .from("decimo_terceiro_folhas")
    .select("id, ano")
    .eq("id", folhaId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (errFolha || !folha) {
    return { ok: false, message: "Folha não encontrada." };
  }

  const { data: linhas, error: errLinhas } = await supabase
    .from("decimo_terceiro_linhas")
    .select(
      "id, colaborador_id, snapshot_tipo_contratacao, snapshot_data_admissao, snapshot_salario, total_adiantado, editado_manualmente",
    )
    .eq("folha_id", folhaId)
    .eq("tenant_id", tenantId)
    .eq("editado_manualmente", false);
  if (errLinhas) {
    return { ok: false, message: `Falha ao buscar linhas: ${errLinhas.message}` };
  }

  const linhasExistentes = linhas ?? [];

  // Rebuscar salário vigente + valor_recibo (parte PJ do híbrido).
  const colabIds = linhasExistentes.map((l) => l.colaborador_id);
  const { data: salariosAtuais, error: errSal } = await supabase
    .from("colaboradores_salarios")
    .select("colaborador_id, valor, valor_recibo")
    .eq("tenant_id", tenantId)
    .is("data_fim", null)
    .in("colaborador_id", colabIds);
  if (errSal) {
    return { ok: false, message: `Falha ao buscar salários: ${errSal.message}` };
  }

  // Rebuscar data_admissao + data_encerramento atual.
  const { data: colabsAtuais, error: errCol } = await supabase
    .from("colaboradores")
    .select("id, data_admissao, data_encerramento")
    .eq("tenant_id", tenantId)
    .in("id", colabIds);
  if (errCol) {
    return { ok: false, message: `Falha ao buscar colaboradores: ${errCol.message}` };
  }

  // Rebuscar adiantamentos do ano (Parte 2). Lê `integral` também pra
  // deletar linhas de colaboradores que receberam o 13º inteiro
  // antecipado — eles não participam da folha do ano.
  const { data: adiantamentos, error: errAd } = await supabase
    .from("decimo_terceiro_adiantamentos")
    .select("colaborador_id, valor, integral, destino")
    .eq("tenant_id", tenantId)
    .eq("ano", folha.ano)
    .in("colaborador_id", colabIds);
  if (errAd) {
    return { ok: false, message: `Falha ao buscar adiantamentos: ${errAd.message}` };
  }
  const colabsComIntegralRecalc = new Set<string>(
    (adiantamentos ?? []).filter((a) => a.integral).map((a) => a.colaborador_id),
  );

  const salPorColab = new Map(
    (salariosAtuais ?? []).map((s) => [s.colaborador_id, s.valor]),
  );
  const reciboPorColab = new Map(
    (salariosAtuais ?? []).map((s) => [s.colaborador_id, s.valor_recibo]),
  );
  const admissaoPorColab = new Map(
    (colabsAtuais ?? []).map((c) => [c.id, c.data_admissao]),
  );
  const encerramentoPorColab = new Map(
    (colabsAtuais ?? []).map((c) => [c.id, c.data_encerramento as string | null]),
  );
  const fimDoAno = `${folha.ano}-12-31`;

  // Reajustes no ano (Parte 4). Reajuste = linha no ano + linha anterior.
  const { data: salariosDoAno } = await supabase
    .from("colaboradores_salarios")
    .select("colaborador_id")
    .eq("tenant_id", tenantId)
    .in("colaborador_id", colabIds)
    .gte("data_inicio", `${folha.ano}-01-01`)
    .lte("data_inicio", `${folha.ano}-12-31`);
  const colabsComLinhaNoAno = Array.from(
    new Set((salariosDoAno ?? []).map((r) => r.colaborador_id)),
  );
  const reajusteNoAnoSet = new Set<string>();
  if (colabsComLinhaNoAno.length > 0) {
    const { data: anteriores } = await supabase
      .from("colaboradores_salarios")
      .select("colaborador_id")
      .eq("tenant_id", tenantId)
      .in("colaborador_id", colabsComLinhaNoAno)
      .lt("data_inicio", `${folha.ano}-01-01`);
    const temAnterior = new Set(
      (anteriores ?? []).map((r) => r.colaborador_id),
    );
    for (const id of colabsComLinhaNoAno) {
      if (temAnterior.has(id)) reajusteNoAnoSet.add(id);
    }
  }
  const adiantadoPorColab = new Map<string, number>();
  const adiantadoCltPorColab = new Map<string, number>();
  const adiantadoPjPorColab = new Map<string, number>();
  for (const a of adiantamentos ?? []) {
    const v = Number(a.valor);
    adiantadoPorColab.set(
      a.colaborador_id,
      (adiantadoPorColab.get(a.colaborador_id) ?? 0) + v,
    );
    if (a.destino === "clt") {
      adiantadoCltPorColab.set(
        a.colaborador_id,
        (adiantadoCltPorColab.get(a.colaborador_id) ?? 0) + v,
      );
    } else if (a.destino === "pj") {
      adiantadoPjPorColab.set(
        a.colaborador_id,
        (adiantadoPjPorColab.get(a.colaborador_id) ?? 0) + v,
      );
    }
  }

  // Dispara os updates em batches de 25 em paralelo. 200+ em um só
  // Promise.all enfileira no PostgREST (limite de conexões concorrentes)
  // e fica muito pior que batches menores processados em sequência.
  const BATCH_SIZE = 25;
  const todosOsUpdates = linhasExistentes.map((l) => async () => {
      const salarioVigente =
        salPorColab.get(l.colaborador_id) ?? l.snapshot_salario;
      const admissaoAtual =
        admissaoPorColab.get(l.colaborador_id) ?? l.snapshot_data_admissao;
      const salarioNum = Number(salarioVigente);
      const reciboRaw = reciboPorColab.get(l.colaborador_id);
      const valorReciboNum =
        reciboRaw != null && Number(reciboRaw) > 0 ? Number(reciboRaw) : null;
      const totalAdiantado = adiantadoPorColab.get(l.colaborador_id) ?? 0;

      // Se o colaborador foi desligado DENTRO do ano, remove a linha da
      // folha. O 13º proporcional dele saiu pela Rescisão (módulo
      // /rh/rescisoes), então não deve aparecer na folha anual.
      const dataEnc = encerramentoPorColab.get(l.colaborador_id);
      const desligadoNoAno =
        dataEnc != null && dataEnc <= fimDoAno;
      if (desligadoNoAno) {
        return supabase
          .from("decimo_terceiro_linhas")
          .delete()
          .eq("id", l.id)
          .eq("tenant_id", tenantId);
      }

      // Se o colaborador recebeu adiantamento integral, remove a linha:
      // ele quitou o 13º inteiro por fora da folha.
      if (colabsComIntegralRecalc.has(l.colaborador_id)) {
        return supabase
          .from("decimo_terceiro_linhas")
          .delete()
          .eq("id", l.id)
          .eq("tenant_id", tenantId);
      }

      const calc = calcularLinhaDecimoTerceiro({
        salario: salarioNum,
        dataAdmissao: new Date(`${admissaoAtual}T00:00:00Z`),
        ano: folha.ano,
        tipoContratacao: l.snapshot_tipo_contratacao as TipoContratacao,
        totalAdiantado,
        totalAdiantadoClt: adiantadoCltPorColab.get(l.colaborador_id) ?? 0,
        totalAdiantadoPj: adiantadoPjPorColab.get(l.colaborador_id) ?? 0,
        valorRecibo: valorReciboNum,
      });
      const obsAuto =
        calc.avos === 0 ? "Admitido após 15/12 — sem direito a avos" : null;
      return supabase
        .from("decimo_terceiro_linhas")
        .update({
          snapshot_salario: salarioNum,
          snapshot_valor_recibo: calc.parteClt ? valorReciboNum : null,
          snapshot_data_admissao: admissaoAtual,
          avos: calc.avos,
          total_adiantado: totalAdiantado,
          primeira_parcela: calc.primeiraParcela,
          segunda_parcela: calc.segundaParcela,
          desconto_inss: calc.descontoInss,
          desconto_irrf: calc.descontoIrrf,
          total_bruto: calc.totalBruto,
          total_liquido: calc.totalLiquido,
          parte_clt_primeira_parcela: calc.parteClt?.primeiraParcela ?? null,
          parte_clt_segunda_parcela: calc.parteClt?.segundaParcela ?? null,
          parte_clt_desconto_inss: calc.parteClt?.descontoInss ?? null,
          parte_clt_desconto_irrf: calc.parteClt?.descontoIrrf ?? null,
          parte_clt_total_liquido: calc.parteClt?.totalLiquido ?? null,
          parte_pj_primeira_parcela: calc.partePj?.primeiraParcela ?? null,
          parte_pj_segunda_parcela: calc.partePj?.segundaParcela ?? null,
          parte_pj_total_liquido: calc.partePj?.totalLiquido ?? null,
          obs: obsAuto,
          teve_reajuste_no_ano: reajusteNoAnoSet.has(l.colaborador_id),
          updated_by: session.profile.id,
        })
        .eq("id", l.id)
        .eq("tenant_id", tenantId);
    });

  const resultados: { error: { message: string } | null }[] = [];
  for (let i = 0; i < todosOsUpdates.length; i += BATCH_SIZE) {
    const batch = todosOsUpdates.slice(i, i + BATCH_SIZE);
    const batchRes = await Promise.all(batch.map((fn) => fn()));
    resultados.push(...batchRes);
  }

  const primeiroErro = resultados.find((r) => r.error);
  if (primeiroErro?.error) {
    return {
      ok: false,
      message: `Falha ao recalcular: ${primeiroErro.error.message}`,
    };
  }
  const total = linhasExistentes.length;

  // Parte 5 — adicionar colaboradores elegíveis sem linha na folha.
  // Cenário: colaborador cadastrado DEPOIS da criação da folha (ex: migração
  // do RH antigo, contratação nova). "Recalcular" deve reconciliar a folha
  // com o estado atual do cadastro, não só atualizar números.
  const { data: todosColabs, error: errAllColabs } = await supabase
    .from("colaboradores")
    .select("id, nome, cpf, tipo_contratacao, funcao, data_admissao, data_encerramento")
    .eq("tenant_id", tenantId)
    .in("tipo_contratacao", ["clt", "clt_recibo", "pj", "mei"])
    .lte("data_admissao", fimDoAno);
  if (errAllColabs) {
    return {
      ok: false,
      message: `Falha ao buscar colaboradores elegíveis: ${errAllColabs.message}`,
    };
  }

  // Puxa colaborador_id de TODAS as linhas (inclusive editadas manualmente,
  // que ficaram fora de linhasExistentes). Senão, uma linha editada seria
  // tratada como ausente e viraria duplicata.
  const { data: todasLinhasIds, error: errTodasLinhas } = await supabase
    .from("decimo_terceiro_linhas")
    .select("colaborador_id")
    .eq("folha_id", folhaId)
    .eq("tenant_id", tenantId);
  if (errTodasLinhas) {
    return {
      ok: false,
      message: `Falha ao verificar linhas existentes: ${errTodasLinhas.message}`,
    };
  }
  const jaNaFolhaIds = new Set(
    (todasLinhasIds ?? []).map((l) => l.colaborador_id),
  );

  // Buscar adiantamentos integrais do ano pra EXCLUIR esses colaboradores
  // dos "faltantes". Senão o recalc recria linhas que a semântica de
  // integral já tirou da folha.
  const { data: adInteg, error: errAdInteg } = await supabase
    .from("decimo_terceiro_adiantamentos")
    .select("colaborador_id")
    .eq("tenant_id", tenantId)
    .eq("ano", folha.ano)
    .eq("integral", true);
  if (errAdInteg) {
    return {
      ok: false,
      message: `Falha ao buscar integrais do ano: ${errAdInteg.message}`,
    };
  }
  const integralIds = new Set((adInteg ?? []).map((a) => a.colaborador_id));

  const faltantes = (todosColabs ?? []).filter(
    (c) =>
      !jaNaFolhaIds.has(c.id) &&
      !integralIds.has(c.id) &&
      (c.data_encerramento == null || c.data_encerramento > fimDoAno),
  );

  let totalAdicionadas = 0;

  if (faltantes.length > 0) {
    const faltantesIds = faltantes.map((c) => c.id);

    const { data: salFaltantes, error: errSalF } = await supabase
      .from("colaboradores_salarios")
      .select("colaborador_id, valor, valor_recibo")
      .eq("tenant_id", tenantId)
      .is("data_fim", null)
      .in("colaborador_id", faltantesIds);
    if (errSalF) {
      return {
        ok: false,
        message: `Falha ao buscar salários dos novos: ${errSalF.message}`,
      };
    }

    const { data: adF, error: errAdF } = await supabase
      .from("decimo_terceiro_adiantamentos")
      .select("colaborador_id, valor, destino")
      .eq("tenant_id", tenantId)
      .eq("ano", folha.ano)
      .in("colaborador_id", faltantesIds);
    if (errAdF) {
      return {
        ok: false,
        message: `Falha ao buscar adiantamentos dos novos: ${errAdF.message}`,
      };
    }

    const { data: pacotesF, error: errAlocF } = await supabase
      .from("colaboradores_alocacoes")
      .select("id, colaborador_id")
      .eq("tenant_id", tenantId)
      .is("data_fim", null)
      .in("colaborador_id", faltantesIds);
    if (errAlocF) {
      return {
        ok: false,
        message: `Falha ao buscar alocações dos novos: ${errAlocF.message}`,
      };
    }
    const pacoteIdsF = (pacotesF ?? []).map((p) => p.id);
    const pacoteColabMapF = new Map<string, string>(
      (pacotesF ?? []).map((p) => [p.id, p.colaborador_id]),
    );
    const { data: itensAlocF, error: errItensF } =
      pacoteIdsF.length > 0
        ? await supabase
            .from("colaboradores_alocacoes_itens")
            .select("alocacao_id, empresa_id, percentual_empresa")
            .in("alocacao_id", pacoteIdsF)
            .order("percentual_empresa", { ascending: false })
        : { data: [], error: null };
    if (errItensF) {
      return {
        ok: false,
        message: `Falha ao buscar itens de alocação dos novos: ${errItensF.message}`,
      };
    }

    // Reajustes no ano pros faltantes (mesma lógica da criação).
    const { data: salDoAnoF } = await supabase
      .from("colaboradores_salarios")
      .select("colaborador_id, data_inicio")
      .eq("tenant_id", tenantId)
      .in("colaborador_id", faltantesIds)
      .gte("data_inicio", `${folha.ano}-01-01`)
      .lte("data_inicio", `${folha.ano}-12-31`);
    const colabsNoAnoF = Array.from(
      new Set((salDoAnoF ?? []).map((r) => r.colaborador_id)),
    );
    const reajusteNoAnoSetF = new Set<string>();
    if (colabsNoAnoF.length > 0) {
      const { data: antF } = await supabase
        .from("colaboradores_salarios")
        .select("colaborador_id")
        .eq("tenant_id", tenantId)
        .in("colaborador_id", colabsNoAnoF)
        .lt("data_inicio", `${folha.ano}-01-01`);
      const temAnteriorF = new Set(
        (antF ?? []).map((r) => r.colaborador_id),
      );
      for (const id of colabsNoAnoF) {
        if (temAnteriorF.has(id)) reajusteNoAnoSetF.add(id);
      }
    }

    const salPorColabF = new Map(
      (salFaltantes ?? []).map((s) => [s.colaborador_id, s.valor]),
    );
    const reciboPorColabF = new Map(
      (salFaltantes ?? []).map((s) => [s.colaborador_id, s.valor_recibo]),
    );
    const empresaPorColabF = new Map<string, string>();
    for (const item of itensAlocF ?? []) {
      const cId = pacoteColabMapF.get(item.alocacao_id);
      if (cId && !empresaPorColabF.has(cId) && item.empresa_id) {
        empresaPorColabF.set(cId, item.empresa_id);
      }
    }
    const adPorColabF = new Map<string, number>();
    const adCltPorColabF = new Map<string, number>();
    const adPjPorColabF = new Map<string, number>();
    for (const a of adF ?? []) {
      const v = Number(a.valor);
      adPorColabF.set(
        a.colaborador_id,
        (adPorColabF.get(a.colaborador_id) ?? 0) + v,
      );
      if (a.destino === "clt") {
        adCltPorColabF.set(
          a.colaborador_id,
          (adCltPorColabF.get(a.colaborador_id) ?? 0) + v,
        );
      } else if (a.destino === "pj") {
        adPjPorColabF.set(
          a.colaborador_id,
          (adPjPorColabF.get(a.colaborador_id) ?? 0) + v,
        );
      }
    }

    // Monta linhas pra inserir — descarta quem não tem salário vigente
    // (mesmo critério da criação; evita linha quebrada sem valor).
    const novasLinhas = faltantes
      .filter((c) => salPorColabF.has(c.id))
      .map((c) => {
        const salarioNum = Number(salPorColabF.get(c.id));
        const reciboRaw = reciboPorColabF.get(c.id);
        const valorReciboNum =
          reciboRaw != null && Number(reciboRaw) > 0
            ? Number(reciboRaw)
            : null;
        const totalAdiantado = adPorColabF.get(c.id) ?? 0;
        const calc = calcularLinhaDecimoTerceiro({
          salario: salarioNum,
          dataAdmissao: new Date(`${c.data_admissao}T00:00:00Z`),
          ano: folha.ano,
          tipoContratacao: c.tipo_contratacao as TipoContratacao,
          totalAdiantado,
          totalAdiantadoClt: adCltPorColabF.get(c.id) ?? 0,
          totalAdiantadoPj: adPjPorColabF.get(c.id) ?? 0,
          valorRecibo: valorReciboNum,
        });
        const obsAuto =
          calc.avos === 0 ? "Admitido após 15/12 — sem direito a avos" : null;
        return {
          tenant_id: tenantId,
          folha_id: folhaId,
          colaborador_id: c.id,
          snapshot_nome: c.nome,
          snapshot_cpf: c.cpf,
          snapshot_tipo_contratacao: c.tipo_contratacao,
          snapshot_funcao: c.funcao,
          snapshot_data_admissao: c.data_admissao,
          snapshot_salario: salarioNum,
          snapshot_valor_recibo: calc.parteClt ? valorReciboNum : null,
          snapshot_empresa_id: empresaPorColabF.get(c.id) ?? null,
          avos: calc.avos,
          total_adiantado: totalAdiantado,
          primeira_parcela: calc.primeiraParcela,
          segunda_parcela: calc.segundaParcela,
          desconto_inss: calc.descontoInss,
          desconto_irrf: calc.descontoIrrf,
          total_bruto: calc.totalBruto,
          total_liquido: calc.totalLiquido,
          parte_clt_primeira_parcela: calc.parteClt?.primeiraParcela ?? null,
          parte_clt_segunda_parcela: calc.parteClt?.segundaParcela ?? null,
          parte_clt_desconto_inss: calc.parteClt?.descontoInss ?? null,
          parte_clt_desconto_irrf: calc.parteClt?.descontoIrrf ?? null,
          parte_clt_total_liquido: calc.parteClt?.totalLiquido ?? null,
          parte_pj_primeira_parcela: calc.partePj?.primeiraParcela ?? null,
          parte_pj_segunda_parcela: calc.partePj?.segundaParcela ?? null,
          parte_pj_total_liquido: calc.partePj?.totalLiquido ?? null,
          editado_manualmente: false,
          salario_editado: null,
          avos_editado: null,
          obs: obsAuto,
          teve_reajuste_no_ano: reajusteNoAnoSetF.has(c.id),
          created_by: session.profile.id,
          updated_by: session.profile.id,
        };
      });

    if (novasLinhas.length > 0) {
      const { error: errInsert } = await supabase
        .from("decimo_terceiro_linhas")
        .insert(novasLinhas);
      if (errInsert) {
        return {
          ok: false,
          message: `Falha ao adicionar colaboradores novos: ${errInsert.message}`,
        };
      }
      totalAdicionadas = novasLinhas.length;
    }
  }

  await supabase
    .from("decimo_terceiro_folhas")
    .update({
      recalculada_em: new Date().toISOString(),
      recalculada_por: session.profile.id,
    })
    .eq("id", folhaId)
    .eq("tenant_id", tenantId);

  await logAuditEvent({
    acao: "decimo_terceiro.folha.recalculada",
    tenantId,
    entidadeTipo: "decimo_terceiro_folha",
    entidadeId: folhaId,
    metadata: {
      ano: folha.ano,
      total_recalculadas: total,
      total_adicionadas: totalAdicionadas,
    },
  });

  revalidatePath(`/rh/decimo-terceiro/${folha.ano}`);

  return {
    ok: true,
    total_recalculadas: total,
    total_adicionadas: totalAdicionadas,
  };
}

// ----------------- Exportar XLSX -----------------

export async function exportarFolhaDecimoTerceiroXlsx(
  folhaId: string,
): Promise<ActionResult<{ filename: string; base64: string }>> {
  const session = await requireSession();
  if (!pode(session.activeRole, "rh.decimo_terceiro.ver")) {
    return { ok: false, message: "Sem permissão para esta ação." };
  }
  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  const { data: folha, error: errFolha } = await supabase
    .from("decimo_terceiro_folhas")
    .select("id, ano")
    .eq("id", folhaId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (errFolha || !folha) {
    return { ok: false, message: "Folha não encontrada." };
  }

  const { data: linhasRaw, error: errLinhas } = await supabase
    .from("decimo_terceiro_linhas")
    .select(
      `snapshot_nome, snapshot_tipo_contratacao, snapshot_data_admissao,
       snapshot_salario, avos, total_adiantado, primeira_parcela,
       segunda_parcela, desconto_inss, desconto_irrf, total_liquido, obs,
       empresa:empresas!decimo_terceiro_linhas_snapshot_empresa_id_fkey(nome_fantasia)`,
    )
    .eq("folha_id", folhaId)
    .eq("tenant_id", tenantId)
    .order("snapshot_nome", { ascending: true });
  if (errLinhas) {
    return { ok: false, message: `Falha ao buscar linhas: ${errLinhas.message}` };
  }

  type EmpresaEmbed = { nome_fantasia: string } | { nome_fantasia: string }[] | null;
  interface LinhaRaw {
    snapshot_nome: string;
    snapshot_tipo_contratacao: string;
    snapshot_data_admissao: string;
    snapshot_salario: string;
    avos: number;
    total_adiantado: string;
    primeira_parcela: string;
    segunda_parcela: string;
    desconto_inss: string;
    desconto_irrf: string;
    total_liquido: string;
    obs: string | null;
    empresa: EmpresaEmbed;
  }

  const linhas: LinhaExport[] = ((linhasRaw ?? []) as LinhaRaw[]).map((l) => {
    const empresa = Array.isArray(l.empresa) ? l.empresa[0] : l.empresa;
    return {
      snapshot_nome: l.snapshot_nome,
      snapshot_empresa_nome: empresa?.nome_fantasia ?? null,
      snapshot_tipo_contratacao: l.snapshot_tipo_contratacao as TipoContratacao,
      snapshot_data_admissao: l.snapshot_data_admissao,
      snapshot_salario: Number(l.snapshot_salario),
      avos: l.avos,
      total_adiantado: Number(l.total_adiantado),
      primeira_parcela: Number(l.primeira_parcela),
      segunda_parcela: Number(l.segunda_parcela),
      desconto_inss: Number(l.desconto_inss),
      desconto_irrf: Number(l.desconto_irrf),
      total_liquido: Number(l.total_liquido),
      obs: l.obs,
    };
  });

  const buffer = await gerarXlsxFolhaDecimoTerceiro(folha.ano, linhas);

  await logAuditEvent({
    acao: "decimo_terceiro.folha.exportada",
    tenantId,
    entidadeTipo: "decimo_terceiro_folha",
    entidadeId: folhaId,
    metadata: { ano: folha.ano, total_linhas: linhas.length },
  });

  return {
    ok: true,
    filename: `13-salario-${folha.ano}.xlsx`,
    base64: buffer.toString("base64"),
  };
}

// ----------------- Fechar 1a e 2a parcela -----------------

type FecharParcelaOut = ActionResult<{
  total_linhas_geradas: number;
}>;

/**
 * Fecha a 1a parcela do 13o: cria 1 linha em folhas_pagamento por colaborador
 * da folha, com tipo='decimo_terceiro_1a_parcela', status='enviada' (vai
 * direto pra tela do financeiro aprovar). Atualiza status da folha pra
 * 'fechada_parcial_1'. So pode ser chamada quando status='rascunho'.
 *
 * Linhas com avos=0 (admitido apos 15/dez, sem direito) sao puladas — nao
 * geram linha em folhas_pagamento.
 */
export async function fecharPrimeiraParcelaDecimoTerceiro(
  folhaId: string,
): Promise<FecharParcelaOut> {
  return fecharParcela(folhaId, 1);
}

export async function fecharSegundaParcelaDecimoTerceiro(
  folhaId: string,
): Promise<FecharParcelaOut> {
  return fecharParcela(folhaId, 2);
}

async function fecharParcela(
  folhaId: string,
  numeroParcela: 1 | 2,
): Promise<FecharParcelaOut> {
  const session = await requireSession();
  if (!pode(session.activeRole, "rh.decimo_terceiro.editar")) {
    return { ok: false, message: "Sem permissão para esta ação." };
  }
  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  const { data: folha, error: errFolha } = await supabase
    .from("decimo_terceiro_folhas")
    .select("id, ano, status")
    .eq("id", folhaId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (errFolha || !folha) {
    return { ok: false, message: "Folha não encontrada." };
  }

  const statusEsperado = numeroParcela === 1 ? "rascunho" : "fechada_parcial_1";
  if (folha.status !== statusEsperado) {
    const label = numeroParcela === 1 ? "a 1ª" : "a 2ª";
    return {
      ok: false,
      message: `A folha precisa estar em "${statusEsperado}" para fechar ${label} parcela. Status atual: ${folha.status}.`,
    };
  }

  // Carrega todas as linhas da folha com avos > 0 (quem tem direito a algo),
  // incluindo os campos necessários pra montar folhas híbridas corretamente.
  const { data: linhas, error: errLinhas } = await supabase
    .from("decimo_terceiro_linhas")
    .select(
      "id, colaborador_id, avos, primeira_parcela, segunda_parcela, snapshot_tipo_contratacao, parte_pj_primeira_parcela, parte_pj_segunda_parcela, parte_clt_primeira_parcela, parte_clt_segunda_parcela, desconto_inss, desconto_irrf, parte_clt_desconto_inss, parte_clt_desconto_irrf",
    )
    .eq("folha_id", folhaId)
    .eq("tenant_id", tenantId)
    .gt("avos", 0);
  if (errLinhas) {
    return {
      ok: false,
      message: `Falha ao carregar linhas da folha: ${errLinhas.message}`,
    };
  }
  if (!linhas || linhas.length === 0) {
    return { ok: false, message: "Nenhuma linha com direito a 13º nesta folha." };
  }

  const tipo =
    numeroParcela === 1
      ? "decimo_terceiro_1a_parcela"
      : "decimo_terceiro_2a_parcela";
  const agora = new Date().toISOString();
  // 1ª parcela é paga até 30/novembro; 2ª até 20/dezembro.
  const competenciaMes = numeroParcela === 1 ? 11 : 12;

  // Monta as folhas de pagamento por linha: híbrido vira 2 linhas (california
  // com parte_pj + contabilidade com parte_clt); CLT puro → 1 contabilidade;
  // PJ/MEI puro → 1 california. Linhas com valor 0 são puladas (avos nulos
  // retornam array vazio da montarFolhasParcela).
  const linhasFolhaPagamento: {
    tenant_id: string;
    colaborador_id: string;
    competencia_ano: number;
    competencia_mes: number;
    salario_base: number;
    status: string;
    tipo: string;
    origem: string;
    enviada_em: string;
    enviada_por: string;
    data_pagamento_prevista: string;
    decimo_terceiro_linha_id: string;
    decimo_terceiro_adiantamento_id: null;
    created_by: string;
  }[] = [];

  for (const l of linhas) {
    const linhaParaMontar: LinhaParaMontar = {
      decimo_terceiro_linha_id: l.id,
      colaborador_id: l.colaborador_id,
      tipo_contratacao: l.snapshot_tipo_contratacao as LinhaParaMontar["tipo_contratacao"],
      primeira_parcela: Number(l.primeira_parcela),
      segunda_parcela: Number(l.segunda_parcela),
      parte_pj_primeira_parcela: l.parte_pj_primeira_parcela != null ? Number(l.parte_pj_primeira_parcela) : null,
      parte_pj_segunda_parcela: l.parte_pj_segunda_parcela != null ? Number(l.parte_pj_segunda_parcela) : null,
      parte_clt_primeira_parcela: l.parte_clt_primeira_parcela != null ? Number(l.parte_clt_primeira_parcela) : null,
      parte_clt_segunda_parcela: l.parte_clt_segunda_parcela != null ? Number(l.parte_clt_segunda_parcela) : null,
    };

    const folhasMontadas = montarFolhasParcela(linhaParaMontar, numeroParcela);
    for (const montada of folhasMontadas) {
      // BUG FIX: montarFolhasParcela retorna salario_base GROSS (sem descontos).
      // Para a 2ª parcela de CLT (origem=contabilidade), o valor líquido é
      // segunda_parcela - desconto_inss - desconto_irrf. Subtrair aqui, após
      // a montagem, pois montarFolhasParcela não tem acesso aos descontos.
      let salarioBase = montada.salario_base;
      if (numeroParcela === 2 && montada.origem === "contabilidade") {
        if (l.snapshot_tipo_contratacao === "clt") {
          // CLT puro: usa descontos top-level
          salarioBase -= (Number(l.desconto_inss) + Number(l.desconto_irrf));
        } else if (l.snapshot_tipo_contratacao === "clt_recibo") {
          // Híbrido CLT_recibo: usa descontos da parte CLT
          salarioBase -= (
            Number(l.parte_clt_desconto_inss ?? 0) +
            Number(l.parte_clt_desconto_irrf ?? 0)
          );
        }
        // PJ, MEI e parte PJ de híbrido não têm INSS/IRRF — sem subtração.
      }

      linhasFolhaPagamento.push({
        tenant_id: tenantId,
        colaborador_id: montada.colaborador_id,
        competencia_ano: folha.ano,
        competencia_mes: competenciaMes,
        salario_base: salarioBase,
        status: "enviada",
        tipo: montada.tipo,
        origem: montada.origem,
        enviada_em: agora,
        enviada_por: session.profile.id,
        data_pagamento_prevista: `${folha.ano}-${String(competenciaMes).padStart(2, "0")}-${numeroParcela === 1 ? "30" : "20"}`,
        decimo_terceiro_linha_id: montada.decimo_terceiro_linha_id,
        decimo_terceiro_adiantamento_id: null,
        created_by: session.profile.id,
      });
    }
  }

  // Idempotência: antes de inserir, apaga linhas existentes do mesmo
  // decimo_terceiro_linha_id + tipo que ainda não foram aprovadas/pagas.
  // Linhas já aprovadas ou pagas ficam intocadas.
  const linhaIds = linhas.map((l) => l.id);
  if (linhaIds.length > 0) {
    const { error: errDelete } = await supabase
      .from("folhas_pagamento")
      .delete()
      .in("decimo_terceiro_linha_id", linhaIds)
      .eq("tipo", tipo)
      .not("status", "in", "(aprovada,paga)");
    if (errDelete) {
      return {
        ok: false,
        message: `Falha ao limpar folhas anteriores: ${errDelete.message}`,
      };
    }
  }

  if (linhasFolhaPagamento.length === 0) {
    return { ok: false, message: "Nenhuma linha gerada para enviar ao financeiro." };
  }

  const { data: folhasInseridas, error: errInsert } = await supabase
    .from("folhas_pagamento")
    .insert(linhasFolhaPagamento)
    .select("id");
  if (errInsert) {
    return {
      ok: false,
      message: `Falha ao enviar ao financeiro: ${errInsert.message}`,
    };
  }

  // Replica a alocacao vigente do colaborador em folhas_pagamento_alocacoes.
  // Sem isso, o 13º nao entra no DRE regional nem aparece a alocacao na aba
  // People do financeiro. A RPC é idempotente (segunda chamada vira no-op).
  for (const f of folhasInseridas ?? []) {
    const { error: errAloc } = await supabase.rpc(
      "replicar_alocacao_para_folha",
      { p_folha_id: f.id },
    );
    if (errAloc) {
      console.error("[13.fechar_parcela.replicar_aloc]", errAloc.message);
    }
  }

  // Atualiza status da folha
  const novoStatus =
    numeroParcela === 1 ? "fechada_parcial_1" : "fechada_parcial_2";
  const { error: errStatus } = await supabase
    .from("decimo_terceiro_folhas")
    .update({ status: novoStatus })
    .eq("id", folhaId)
    .eq("tenant_id", tenantId);
  if (errStatus) {
    return {
      ok: false,
      message: `Linhas enviadas, mas falha ao atualizar status: ${errStatus.message}`,
    };
  }

  await logAuditEvent({
    acao:
      numeroParcela === 1
        ? "decimo_terceiro.parcela_1a.fechada"
        : "decimo_terceiro.parcela_2a.fechada",
    tenantId,
    entidadeTipo: "decimo_terceiro_folha",
    entidadeId: folhaId,
    metadata: {
      ano: folha.ano,
      total_linhas_geradas: linhasFolhaPagamento.length,
      competencia_mes: competenciaMes,
    },
  });

  revalidatePath(`/rh/decimo-terceiro/${folha.ano}`);
  revalidatePath("/financeiro/contas-a-pagar");

  return { ok: true, total_linhas_geradas: linhasFolhaPagamento.length };
}

// ========================================================================
// Envio parcial do 13º (plano 2026-12-17, Task 3)
// ========================================================================

import {
  enviarSelecionadasCore,
} from "@/lib/decimo-terceiro/enviar-selecionadas-core";
import type { EnviarSelecionadasInput, DecimoTerceiroFolhaStatus } from "@/lib/types";

export type EnviarSelecionadasResult = ActionResult<{
  enviadas_1a: number;
  enviadas_2a: number;
  puladas_sem_pendente: number;
  novo_status: DecimoTerceiroFolhaStatus;
}>;

/**
 * Envia parcelas pendentes das linhas selecionadas ao Financeiro.
 *
 * Para cada linha, deriva automaticamente qual parcela está pendente:
 *   - 1ª, se não há folha_pagamento em estado terminal (enviada|aprovada|paga).
 *   - 2ª, se a 1ª está terminal mas não a 2ª.
 *   - Pula silenciosamente se ambas terminais.
 *   - Re-envia via UPDATE se a parcela está em pendente_correcao (devolvida).
 *
 * Idempotente: INSERT ON CONFLICT DO NOTHING no UNIQUE existente.
 */
export async function enviarSelecionadasDecimoTerceiro(
  input: EnviarSelecionadasInput,
): Promise<EnviarSelecionadasResult> {
  const session = await requireSession();
  if (!pode(session.activeRole, "rh.decimo_terceiro.editar")) {
    return { ok: false, message: "Sem permissão para esta ação." };
  }
  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  const result = await enviarSelecionadasCore(
    supabase,
    tenantId,
    session.profile.id,
    input,
  );

  if (!result.ok) return result;

  // Audit: 1 evento por parcela enviada (evita 1 evento por linha)
  if (result.audit_1a.linhas_ids.length > 0) {
    await logAuditEvent({
      acao: "decimo_terceiro.parcela_1a.enviada_parcial",
      tenantId,
      entidadeTipo: "decimo_terceiro_folha",
      entidadeId: input.folhaId,
      metadata: {
        linhas_ids: result.audit_1a.linhas_ids,
        total_linhas: result.audit_1a.linhas_ids.length,
        valor_total: result.audit_1a.valor_total,
      },
    });
  }
  if (result.audit_2a.linhas_ids.length > 0) {
    await logAuditEvent({
      acao: "decimo_terceiro.parcela_2a.enviada_parcial",
      tenantId,
      entidadeTipo: "decimo_terceiro_folha",
      entidadeId: input.folhaId,
      metadata: {
        linhas_ids: result.audit_2a.linhas_ids,
        total_linhas: result.audit_2a.linhas_ids.length,
        valor_total: result.audit_2a.valor_total,
      },
    });
  }

  revalidatePath(`/rh/decimo-terceiro`);
  revalidatePath("/financeiro/contas-a-pagar");

  return {
    ok: true,
    enviadas_1a: result.enviadas_1a,
    enviadas_2a: result.enviadas_2a,
    puladas_sem_pendente: result.puladas_sem_pendente,
    novo_status: result.novo_status,
  };
}

// ========================================================================
// Parte 2 — Adiantamentos de 13º durante o ano
// ========================================================================

const LancarAdiantamentoInput = z.object({
  ano: z.number().int().min(2020).max(2100),
  colaborador_id: z.string().uuid(),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida"),
  valor: z.number().positive(),
  obs: z.string().max(500).nullable(),
  integral: z.boolean().optional().default(false),
  /** Só relevante pro híbrido. Default 'ambos' = split proporcional
   *  (comportamento pré-existente). 'clt' / 'pj' = valor integral vai
   *  pra uma parte só. */
  destino: z.enum(["ambos", "clt", "pj"]).optional().default("ambos"),
});

async function recalcularLinhaDeAdiantamento(
  tenantId: string,
  ano: number,
  colaboradorId: string,
  profileId: string,
): Promise<void> {
  const supabase = createClient();
  const { data: folha } = await supabase
    .from("decimo_terceiro_folhas")
    .select("id, ano")
    .eq("tenant_id", tenantId)
    .eq("ano", ano)
    .maybeSingle();
  if (!folha) return;

  // Se existe adiantamento integral no ano pro colaborador, ele saiu da
  // folha: deleta a linha se estiver criada e termina. Reinclusão só via
  // recriação da folha ou remoção do adiantamento integral.
  const { data: integralCheck } = await supabase
    .from("decimo_terceiro_adiantamentos")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("ano", ano)
    .eq("colaborador_id", colaboradorId)
    .eq("integral", true)
    .limit(1);
  if ((integralCheck ?? []).length > 0) {
    await supabase
      .from("decimo_terceiro_linhas")
      .delete()
      .eq("tenant_id", tenantId)
      .eq("folha_id", folha.id)
      .eq("colaborador_id", colaboradorId);
    return;
  }

  const { data: linha } = await supabase
    .from("decimo_terceiro_linhas")
    .select(
      "id, snapshot_tipo_contratacao, snapshot_data_admissao, snapshot_salario, snapshot_valor_recibo, salario_editado, avos_editado",
    )
    .eq("folha_id", folha.id)
    .eq("colaborador_id", colaboradorId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (!linha) return;

  const { data: todosAd } = await supabase
    .from("decimo_terceiro_adiantamentos")
    .select("valor, destino")
    .eq("tenant_id", tenantId)
    .eq("ano", ano)
    .eq("colaborador_id", colaboradorId);
  let totalAdiantado = 0;
  let totalAdiantadoClt = 0;
  let totalAdiantadoPj = 0;
  for (const a of todosAd ?? []) {
    const v = Number(a.valor);
    totalAdiantado += v;
    if (a.destino === "clt") totalAdiantadoClt += v;
    else if (a.destino === "pj") totalAdiantadoPj += v;
  }

  const valorReciboNum =
    linha.snapshot_valor_recibo != null
      ? Number(linha.snapshot_valor_recibo)
      : null;
  const calc = calcularLinhaDecimoTerceiro({
    salario: Number(linha.snapshot_salario),
    dataAdmissao: new Date(`${linha.snapshot_data_admissao}T00:00:00Z`),
    ano,
    tipoContratacao: linha.snapshot_tipo_contratacao as TipoContratacao,
    totalAdiantado,
    totalAdiantadoClt,
    totalAdiantadoPj,
    salarioEditado:
      linha.salario_editado != null ? Number(linha.salario_editado) : null,
    avosEditado: linha.avos_editado,
    valorRecibo: valorReciboNum,
  });

  await supabase
    .from("decimo_terceiro_linhas")
    .update({
      total_adiantado: totalAdiantado,
      primeira_parcela: calc.primeiraParcela,
      segunda_parcela: calc.segundaParcela,
      desconto_inss: calc.descontoInss,
      desconto_irrf: calc.descontoIrrf,
      total_bruto: calc.totalBruto,
      total_liquido: calc.totalLiquido,
      parte_clt_primeira_parcela: calc.parteClt?.primeiraParcela ?? null,
      parte_clt_segunda_parcela: calc.parteClt?.segundaParcela ?? null,
      parte_clt_desconto_inss: calc.parteClt?.descontoInss ?? null,
      parte_clt_desconto_irrf: calc.parteClt?.descontoIrrf ?? null,
      parte_clt_total_liquido: calc.parteClt?.totalLiquido ?? null,
      parte_pj_primeira_parcela: calc.partePj?.primeiraParcela ?? null,
      parte_pj_segunda_parcela: calc.partePj?.segundaParcela ?? null,
      parte_pj_total_liquido: calc.partePj?.totalLiquido ?? null,
      updated_by: profileId,
    })
    .eq("id", linha.id)
    .eq("tenant_id", tenantId);
}

export async function lancarAdiantamentoDecimoTerceiro(input: {
  ano: number;
  colaborador_id: string;
  data: string;
  valor: number;
  obs: string | null;
  integral?: boolean;
  destino?: "ambos" | "clt" | "pj";
}): Promise<ActionResult<{ id: string; folha_pagamento_id: string | null }>> {
  const session = await requireSession();
  if (!pode(session.activeRole, "rh.decimo_terceiro.editar")) {
    return { ok: false, message: "Sem permissão para esta ação." };
  }
  const parsed = LancarAdiantamentoInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Dados inválidos." };
  }
  const { ano, colaborador_id, data, valor, obs, integral, destino } =
    parsed.data;
  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  const { data: colab } = await supabase
    .from("colaboradores")
    .select("id, nome, tipo_contratacao")
    .eq("id", colaborador_id)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (!colab) {
    return { ok: false, message: "Colaborador não encontrado." };
  }

  // Pra híbrido, busca salário + valor_recibo (parte PJ) do salário
  // vigente — necessário pro split proporcional em 2 folhas.
  let salarioHibrido: number | null = null;
  let valorReciboHibrido: number | null = null;
  if (colab.tipo_contratacao === "clt_recibo") {
    const { data: sal } = await supabase
      .from("colaboradores_salarios")
      .select("valor, valor_recibo")
      .eq("tenant_id", tenantId)
      .eq("colaborador_id", colaborador_id)
      .is("data_fim", null)
      .maybeSingle();
    if (!sal) {
      return {
        ok: false,
        message:
          "Colaborador híbrido sem salário vigente — não dá pra dividir entre CLT e PJ.",
      };
    }
    salarioHibrido = Number(sal.valor);
    valorReciboHibrido =
      sal.valor_recibo != null ? Number(sal.valor_recibo) : 0;
  }

  if (valor <= 0) {
    return { ok: false, message: "Valor do adiantamento deve ser maior que zero." };
  }

  // Integral significa "quitou o 13º inteiro, tira da folha". Isso só
  // faz sentido quando o adiantamento cobre as duas partes do híbrido
  // (destino='ambos') ou pra tipos não híbridos.
  if (integral && colab.tipo_contratacao === "clt_recibo" && destino !== "ambos") {
    return {
      ok: false,
      message:
        "Adiantamento integral só se aplica quando o destino é 'ambas as partes' — para parte específica, use parcela.",
    };
  }

  // Regra: por colaborador/ano, ou É integral (único) OU são vários
  // parciais. Nunca mistura. Impede duplicata de integral e impede
  // adicionar parcial depois de integral (ou integral quando já existem
  // parciais).
  const { data: existentes } = await supabase
    .from("decimo_terceiro_adiantamentos")
    .select("id, integral")
    .eq("tenant_id", tenantId)
    .eq("ano", ano)
    .eq("colaborador_id", colaborador_id);

  const temIntegral = (existentes ?? []).some((e) => e.integral);
  if (temIntegral) {
    return {
      ok: false,
      message:
        "Este colaborador já tem um adiantamento integral registrado no ano — não aceita mais lançamentos.",
    };
  }
  if (integral && (existentes ?? []).length > 0) {
    return {
      ok: false,
      message:
        "Não é possível lançar adiantamento integral: o colaborador já tem adiantamentos parciais no ano.",
    };
  }

  // 1) Insert do adiantamento sem conta_avulsa_id nem folha_pagamento_id
  //    (esses campos são preenchidos nos passos seguintes).
  // destino só vale pra híbrido; nos demais tipos é sempre 'ambos' pra
  // evitar guardar um valor que depois distorce a agregação de totais
  // por parte.
  const destinoEfetivo =
    colab.tipo_contratacao === "clt_recibo" ? destino : "ambos";
  const { data: adiantInserido, error: errAd } = await supabase
    .from("decimo_terceiro_adiantamentos")
    .insert({
      tenant_id: tenantId,
      ano,
      colaborador_id,
      data,
      valor,
      obs,
      integral,
      destino: destinoEfetivo,
      created_by: session.profile.id,
    })
    .select("id")
    .single();
  if (errAd || !adiantInserido) {
    return {
      ok: false,
      message: `Falha ao registrar adiantamento: ${errAd?.message ?? "sem retorno"}`,
    };
  }
  const adiantamentoId = adiantInserido.id;

  // 2) Monta os campos das folhas de pagamento usando a função pura.
  //    PJ/MEI/CLT puro: 1 folha. Híbrido (clt_recibo): 2 folhas (CLT em
  //    'contabilidade' + PJ em 'california'), com valor proporcional ao
  //    salário.
  const folhasMontadas = montarFolhasAdiantamento({
    adiantamento_id: adiantamentoId,
    colaborador_id,
    tipo_contratacao: colab.tipo_contratacao as "clt" | "clt_recibo" | "pj" | "mei",
    valor,
    salario: salarioHibrido ?? undefined,
    valor_recibo: valorReciboHibrido ?? undefined,
    destino: destinoEfetivo,
  });

  // 3) Insere N linhas em folhas_pagamento com status='enviada'.
  //    data_pagamento_prevista usa a data do adiantamento — quando o pagamento
  //    sairá de fato (financeiro aprova e cria o título nessa data).
  const agora = new Date().toISOString();
  const { data: folhasInseridas, error: errFolha } = await supabase
    .from("folhas_pagamento")
    .insert(
      folhasMontadas.map((f) => ({
        tenant_id: tenantId,
        colaborador_id: f.colaborador_id,
        competencia_ano: ano,
        competencia_mes: 12,
        salario_base: f.salario_base,
        status: "enviada",
        tipo: f.tipo,
        origem: f.origem,
        enviada_em: agora,
        enviada_por: session.profile.id,
        data_pagamento_prevista: data,
        decimo_terceiro_adiantamento_id: f.decimo_terceiro_adiantamento_id,
        decimo_terceiro_linha_id: null,
        created_by: session.profile.id,
      })),
    )
    .select("id");

  if (errFolha || !folhasInseridas || folhasInseridas.length === 0) {
    // Rollback: deleta o adiantamento recém-inserido para não deixar órfão.
    await supabase
      .from("decimo_terceiro_adiantamentos")
      .delete()
      .eq("id", adiantamentoId)
      .eq("tenant_id", tenantId);
    // Preserva o audit mesmo em falha, para rastreabilidade.
    await logAuditEvent({
      acao: "decimo_terceiro.adiantamento.lancado",
      tenantId,
      entidadeTipo: "decimo_terceiro_adiantamento",
      entidadeId: adiantamentoId,
      metadata: { ano, colaborador_id, valor, folha_pagamento_id: null, falha: errFolha?.message ?? "sem retorno" },
    });
    return {
      ok: false,
      message: `Falha ao criar folha de pagamento: ${errFolha?.message ?? "sem retorno"}`,
    };
  }

  // Pro híbrido com 2 folhas, folha_pagamento_id aponta pra PRIMEIRA
  // (CLT quando existe, senão PJ). A UI busca as 2 folhas pela FK reversa
  // quando precisa combinar status.
  const folhaPagamentoId = folhasInseridas[0].id;
  const idsFolhasCriadas = folhasInseridas.map((f) => f.id);

  // Replica a alocacao vigente do colaborador em folhas_pagamento_alocacoes
  // pra cada folha criada (pode ser 1 ou 2 no híbrido).
  for (const id of idsFolhasCriadas) {
    const { error: errAloc } = await supabase.rpc(
      "replicar_alocacao_para_folha",
      { p_folha_id: id },
    );
    if (errAloc) {
      console.error("[13o.adiantamento.replicar_aloc]", errAloc.message);
    }
  }

  // 4) Atualiza o adiantamento com o folha_pagamento_id.
  const { error: errUpdAd } = await supabase
    .from("decimo_terceiro_adiantamentos")
    .update({ folha_pagamento_id: folhaPagamentoId })
    .eq("id", adiantamentoId)
    .eq("tenant_id", tenantId);
  if (errUpdAd) {
    // Rollback: deleta TODAS as folhas criadas + adiantamento.
    await supabase
      .from("folhas_pagamento")
      .delete()
      .in("id", idsFolhasCriadas)
      .eq("tenant_id", tenantId);
    const { error: errDelAd } = await supabase
      .from("decimo_terceiro_adiantamentos")
      .delete()
      .eq("id", adiantamentoId)
      .eq("tenant_id", tenantId);
    if (errDelAd) {
      console.error("[13o.adiantamento.rollback.ad]", errDelAd.message);
    }
    await logAuditEvent({
      acao: "decimo_terceiro.adiantamento.lancado",
      tenantId,
      entidadeTipo: "decimo_terceiro_adiantamento",
      entidadeId: adiantamentoId,
      metadata: { ano, colaborador_id, valor, folha_pagamento_id: folhaPagamentoId, falha: errUpdAd.message },
    });
    return {
      ok: false,
      message: `Falha ao vincular folha ao adiantamento: ${errUpdAd.message}`,
    };
  }

  // 5) Recalcula a linha correspondente, se já existe folha pro ano.
  await recalcularLinhaDeAdiantamento(
    tenantId,
    ano,
    colaborador_id,
    session.profile.id,
  );

  await logAuditEvent({
    acao: "decimo_terceiro.adiantamento.lancado",
    tenantId,
    entidadeTipo: "decimo_terceiro_adiantamento",
    entidadeId: adiantamentoId,
    metadata: { ano, colaborador_id, valor, folha_pagamento_id: folhaPagamentoId },
  });

  revalidatePath(`/rh/decimo-terceiro/${ano}`);
  revalidatePath(`/rh/decimo-terceiro/${ano}/adiantamentos`);

  return { ok: true, id: adiantamentoId, folha_pagamento_id: folhaPagamentoId };
}

export async function excluirAdiantamentoDecimoTerceiro(
  adiantamentoId: string,
): Promise<ActionResult<{ id: string }>> {
  const session = await requireSession();
  if (!pode(session.activeRole, "rh.decimo_terceiro.editar")) {
    return { ok: false, message: "Sem permissão para esta ação." };
  }
  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  // 1) Busca o adiantamento.
  const { data: adiantamento } = await supabase
    .from("decimo_terceiro_adiantamentos")
    .select("id, ano, colaborador_id, folha_pagamento_id, valor")
    .eq("id", adiantamentoId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (!adiantamento) {
    return { ok: false, message: "Adiantamento não encontrado." };
  }

  // Busca TODAS as folhas vinculadas (FK reversa). Híbrido tem 2;
  // PJ/MEI/CLT puro tem 1; legado tem 0.
  const { data: folhasVinculadas } = await supabase
    .from("folhas_pagamento")
    .select("id, status")
    .eq("tenant_id", tenantId)
    .eq("tipo", "decimo_terceiro_adiantamento")
    .eq("decimo_terceiro_adiantamento_id", adiantamentoId);
  const folhas = folhasVinculadas ?? [];

  // Adiantamento legado: sem folhas vinculadas. Deleta só o adiantamento.
  if (folhas.length === 0) {
    const { error: errDel } = await supabase
      .from("decimo_terceiro_adiantamentos")
      .delete()
      .eq("id", adiantamentoId)
      .eq("tenant_id", tenantId);
    if (errDel) {
      return { ok: false, message: `Falha ao excluir: ${errDel.message}` };
    }
    await recalcularLinhaDeAdiantamento(
      tenantId,
      adiantamento.ano,
      adiantamento.colaborador_id,
      session.profile.id,
    );
    await logAuditEvent({
      acao: "decimo_terceiro.adiantamento.excluido",
      tenantId,
      entidadeTipo: "decimo_terceiro_adiantamento",
      entidadeId: adiantamentoId,
      metadata: { ano: adiantamento.ano, legado: true },
    });
    revalidatePath(`/rh/decimo-terceiro/${adiantamento.ano}`);
    revalidatePath(`/rh/decimo-terceiro/${adiantamento.ano}/adiantamentos`);
    return { ok: true, id: adiantamentoId };
  }

  // Caso 1: qualquer folha aprovada ou paga — bloqueia.
  const folhaBloqueada = folhas.find(
    (f) => f.status === "aprovada" || f.status === "paga",
  );
  if (folhaBloqueada) {
    await logAuditEvent({
      acao: "decimo_terceiro.adiantamento.exclusao_bloqueada",
      tenantId,
      entidadeTipo: "decimo_terceiro_adiantamento",
      entidadeId: adiantamentoId,
      metadata: {
        motivo: "folha_aprovada",
        folha_status: folhaBloqueada.status,
        folha_pagamento_id: folhaBloqueada.id,
      },
    });
    return {
      ok: false,
      message:
        "Adiantamento já aprovado pelo financeiro — cancele o título em contas a pagar primeiro.",
    };
  }

  // 3) Verifica NF anexada ao adiantamento.
  const { data: anexos } = await supabase
    .from("colaboradores_nf_anexos")
    .select("id")
    .eq("escopo_tipo", "decimo_terceiro_adiantamento")
    .eq("escopo_id", adiantamentoId)
    .eq("tenant_id", tenantId)
    .limit(1);

  // Caso 2: folha enviada e há NF — bloqueia.
  if (anexos && anexos.length > 0) {
    await logAuditEvent({
      acao: "decimo_terceiro.adiantamento.exclusao_bloqueada",
      tenantId,
      entidadeTipo: "decimo_terceiro_adiantamento",
      entidadeId: adiantamentoId,
      metadata: {
        motivo: "nf_anexada",
        nf_anexo_id: anexos[0].id,
        folha_pagamento_id: adiantamento.folha_pagamento_id,
      },
    });
    return {
      ok: false,
      message:
        "Colaborador já anexou NF — remova a NF antes de excluir o adiantamento.",
    };
  }

  // Caso 3: todas 'enviada' / sem NF — deleta TODAS as folhas e depois o
  // adiantamento. Ordem: DELETE folhas primeiro (SET NULL resolve a cross-FK
  // do adiantamento), depois DELETE adiantamento.
  const idsFolhas = folhas.map((f) => f.id);
  const { error: errFolha } = await supabase
    .from("folhas_pagamento")
    .delete()
    .in("id", idsFolhas)
    .eq("tenant_id", tenantId);
  if (errFolha) {
    return {
      ok: false,
      message: `Falha ao remover linha do financeiro: ${errFolha.message}`,
    };
  }

  const { error: errDel } = await supabase
    .from("decimo_terceiro_adiantamentos")
    .delete()
    .eq("id", adiantamentoId)
    .eq("tenant_id", tenantId);
  if (errDel) {
    // Folha já deletada mas adiantamento falhou. Loga e retorna erro.
    console.error("[13o.adiantamento.excluir.orfao]", errDel.message);
    return { ok: false, message: `Falha ao excluir adiantamento: ${errDel.message}` };
  }

  await recalcularLinhaDeAdiantamento(
    tenantId,
    adiantamento.ano,
    adiantamento.colaborador_id,
    session.profile.id,
  );

  await logAuditEvent({
    acao: "decimo_terceiro.adiantamento.excluido",
    tenantId,
    entidadeTipo: "decimo_terceiro_adiantamento",
    entidadeId: adiantamentoId,
    metadata: {
      folha_pagamento_id: adiantamento.folha_pagamento_id,
      valor_abatido: adiantamento.valor,
    },
  });

  revalidatePath(`/rh/decimo-terceiro/${adiantamento.ano}`);
  revalidatePath(`/rh/decimo-terceiro/${adiantamento.ano}/adiantamentos`);

  return { ok: true, id: adiantamentoId };
}

// ---------------------------------------------------------------------------
// Helper usado pelo dialog "Novo adiantamento" quando o usuário marca
// "Pagamento integral do 13º": calcula o valor bruto esperado do 13º do
// colaborador no ano, pra autopreencher o campo e travar edição.
//
// Reusa calcularLinhaDecimoTerceiro com totalAdiantado=0 — devolve o
// totalBruto que a folha calcularia sem adiantamentos.

const CalcularBrutoInput = z.object({
  colaborador_id: z.string().uuid(),
  ano: z.number().int().min(2020).max(2100),
});

export async function calcularTreizeBrutoEsperado(input: {
  colaborador_id: string;
  ano: number;
}): Promise<
  ActionResult<{
    bruto: number;
    /** Tipo de contratação do colaborador. Front usa pra decidir se mostra
     *  o seletor "Destino" (só quando híbrido com valor_recibo > 0). */
    tipo_contratacao: TipoContratacao;
    /** Split do bruto entre parte CLT e parte PJ quando híbrido com
     *  valor_recibo > 0. Null nos demais casos. */
    brutoClt: number | null;
    brutoPj: number | null;
  }>
> {
  const session = await requireSession();
  if (!pode(session.activeRole, "rh.decimo_terceiro.editar")) {
    return { ok: false, message: "Sem permissão para esta ação." };
  }
  const parsed = CalcularBrutoInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Dados inválidos." };
  }
  const { colaborador_id, ano } = parsed.data;
  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  const { data: colab } = await supabase
    .from("colaboradores")
    .select("id, tipo_contratacao, data_admissao, data_encerramento")
    .eq("id", colaborador_id)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (!colab) {
    return { ok: false, message: "Colaborador não encontrado." };
  }
  if (
    !["clt", "clt_recibo", "pj", "mei"].includes(colab.tipo_contratacao)
  ) {
    return {
      ok: false,
      message: "Tipo de contratação não elegível a 13º.",
    };
  }
  if (
    colab.data_encerramento != null &&
    colab.data_encerramento <= `${ano}-12-31`
  ) {
    return {
      ok: false,
      message:
        "Colaborador desligado dentro do ano — 13º proporcional é calculado em Rescisões.",
    };
  }

  const { data: salario } = await supabase
    .from("colaboradores_salarios")
    .select("valor, valor_recibo")
    .eq("tenant_id", tenantId)
    .eq("colaborador_id", colaborador_id)
    .is("data_fim", null)
    .maybeSingle();
  if (!salario) {
    return {
      ok: false,
      message: "Colaborador sem salário vigente — não dá pra calcular o 13º.",
    };
  }

  const valorReciboNum =
    salario.valor_recibo != null && Number(salario.valor_recibo) > 0
      ? Number(salario.valor_recibo)
      : null;

  const calc = calcularLinhaDecimoTerceiro({
    salario: Number(salario.valor),
    dataAdmissao: new Date(`${colab.data_admissao}T00:00:00Z`),
    ano,
    tipoContratacao: colab.tipo_contratacao as TipoContratacao,
    totalAdiantado: 0,
    valorRecibo: valorReciboNum,
  });

  if (calc.avos === 0) {
    return {
      ok: false,
      message: "Admissão após 15/12 do ano — sem direito a avos, 13º é R$ 0.",
    };
  }

  // Split por parte pro híbrido: quando o colaborador é clt_recibo com
  // valor_recibo > 0, parteClt/partePj vêm preenchidos e o totalBruto de
  // cada parte é primeiraParcela + segundaParcela. Nos demais tipos,
  // devolve null.
  const brutoClt =
    calc.parteClt != null
      ? Math.round(
          (calc.parteClt.primeiraParcela + calc.parteClt.segundaParcela) * 100,
        ) / 100
      : null;
  const brutoPj =
    calc.partePj != null
      ? Math.round(
          (calc.partePj.primeiraParcela + calc.partePj.segundaParcela) * 100,
        ) / 100
      : null;

  return {
    ok: true,
    bruto: calc.totalBruto,
    tipo_contratacao: colab.tipo_contratacao as TipoContratacao,
    brutoClt,
    brutoPj,
  };
}
