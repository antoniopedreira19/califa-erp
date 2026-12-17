/**
 * Lógica central de envio parcial do 13º (Task 3 · plano 2026-12-17).
 *
 * Separado de actions.ts pra poder ser testado diretamente sem as dependências
 * de runtime do Next.js (cookies, requireSession, revalidatePath).
 *
 * A server action `enviarSelecionadasDecimoTerceiro` em actions.ts:
 *   1. Faz autenticação + autorização.
 *   2. Chama `enviarSelecionadasCore` com o cliente Supabase da sessão.
 *   3. Registra audit events.
 *   4. Chama revalidatePath.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  montarFolhasParcela,
  type LinhaParaMontar,
} from "./montar-folhas-parcela";
import type { EnviarSelecionadasInput, DecimoTerceiroFolhaStatus } from "@/lib/types";

export type EnviarSelecionadasCoreResult =
  | {
      ok: true;
      /** Quantas linhas efetivamente viraram folhas_pagamento (1ª ou 2ª — depende do input.parcela). */
      enviadas: number;
      /** Linhas puladas por já estar em status terminal ou por valor=0. */
      puladas: number;
      novo_status: DecimoTerceiroFolhaStatus;
      /** Ano da folha — usado pela action para revalidatePath com ano. */
      folha_ano: number;
      /** IDs e valor total para audit. */
      audit: { linhas_ids: string[]; valor_total: number };
    }
  | { ok: false; message: string };

/**
 * Núcleo do envio parcial do 13º.
 *
 * @param supabase  Cliente Supabase da sessão (ou service-role em testes).
 * @param tenantId  Tenant ativo da sessão.
 * @param userId    Profile ID de quem está enviando.
 * @param input     { folhaId, linhaIds[] }
 */
export async function enviarSelecionadasCore(
  supabase: SupabaseClient,
  tenantId: string,
  userId: string,
  input: EnviarSelecionadasInput,
): Promise<EnviarSelecionadasCoreResult> {
  const { folhaId, linhaIds, parcela } = input;

  if (!linhaIds.length) {
    return { ok: false, message: "Nenhuma linha selecionada." };
  }
  if (parcela !== 1 && parcela !== 2) {
    return { ok: false, message: "Parcela inválida (deve ser 1 ou 2)." };
  }

  // 1. Carrega o cabeçalho da folha (precisa do ano pra competencia_ano)
  const { data: folha, error: errFolha } = await supabase
    .from("decimo_terceiro_folhas")
    .select("id, ano, status")
    .eq("id", folhaId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (errFolha || !folha) {
    return { ok: false, message: "Folha não encontrada." };
  }

  // 2. Valida que todas as linhaIds pertencem à folha no mesmo tenant
  //    (antes de qualquer escrita — guard de segurança).
  const { data: linhasValidas, error: errVal } = await supabase
    .from("decimo_terceiro_linhas")
    .select("id")
    .eq("folha_id", folhaId)
    .eq("tenant_id", tenantId)
    .in("id", linhaIds);
  if (errVal) {
    return { ok: false, message: `Erro ao validar linhas: ${errVal.message}` };
  }
  const idsValidos = new Set((linhasValidas ?? []).map((l) => l.id));
  const idsInvalidos = linhaIds.filter((id) => !idsValidos.has(id));
  if (idsInvalidos.length > 0) {
    return {
      ok: false,
      message: `As seguintes linhas não pertencem a esta folha: ${idsInvalidos.join(", ")}`,
    };
  }

  // 3. Carrega snapshot completo das linhas selecionadas
  const { data: linhas, error: errLinhas } = await supabase
    .from("decimo_terceiro_linhas")
    .select(
      "id, colaborador_id, avos, primeira_parcela, segunda_parcela, snapshot_tipo_contratacao, parte_pj_primeira_parcela, parte_pj_segunda_parcela, parte_clt_primeira_parcela, parte_clt_segunda_parcela, desconto_inss, desconto_irrf, parte_clt_desconto_inss, parte_clt_desconto_irrf",
    )
    .eq("folha_id", folhaId)
    .eq("tenant_id", tenantId)
    .in("id", linhaIds);
  if (errLinhas) {
    return { ok: false, message: `Falha ao carregar linhas: ${errLinhas.message}` };
  }

  // 4. Carrega estado atual de folhas_pagamento de 13º para estas linhas
  //    (para decidir qual parcela está pendente por linha).
  const { data: fpsExistentes, error: errFps } = await supabase
    .from("folhas_pagamento")
    .select("id, decimo_terceiro_linha_id, tipo, status, origem")
    .in("decimo_terceiro_linha_id", linhaIds)
    .in("tipo", ["decimo_terceiro_1a_parcela", "decimo_terceiro_2a_parcela"]);
  if (errFps) {
    return { ok: false, message: `Falha ao carregar folhas_pagamento: ${errFps.message}` };
  }

  // Mapa: linhaId → fps da PARCELA ESCOLHIDA pelo usuário (via tab)
  // "terminal" = enviada | aprovada | paga (não deixa reenviar)
  // "pendente_correcao" = devolvida → reenvio via UPDATE
  type ParcelaEstado = {
    id: string;
    status: string;
    origem: string;
  };
  const estadosDaParcela = new Map<string, ParcelaEstado[]>();

  const tipoAlvo =
    parcela === 1 ? "decimo_terceiro_1a_parcela" : "decimo_terceiro_2a_parcela";

  for (const fp of fpsExistentes ?? []) {
    if (fp.tipo !== tipoAlvo) continue;
    const linhaId = fp.decimo_terceiro_linha_id as string;
    const item: ParcelaEstado = {
      id: fp.id as string,
      status: fp.status as string,
      origem: fp.origem as string,
    };
    if (!estadosDaParcela.has(linhaId)) estadosDaParcela.set(linhaId, []);
    estadosDaParcela.get(linhaId)!.push(item);
  }

  const TERMINAIS = new Set(["enviada", "aprovada", "paga"]);

  function temTerminal(estados: ParcelaEstado[] | undefined): boolean {
    return (estados ?? []).some((e) => TERMINAIS.has(e.status));
  }

  function getDevolvidas(estados: ParcelaEstado[] | undefined): ParcelaEstado[] {
    return (estados ?? []).filter((e) => e.status === "pendente_correcao");
  }

  const agora = new Date().toISOString();

  type FolhaParaInserir = {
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
  };

  const inserts: FolhaParaInserir[] = [];
  const updates: string[] = []; // ids para UPDATE de pendente_correcao

  // Para audit
  const auditLinhasIds: string[] = [];
  let auditValor = 0;

  let enviadas = 0;
  let puladas = 0;

  for (const l of linhas ?? []) {
    const estadosLinha = estadosDaParcela.get(l.id);

    // Parcela da linha já está em status terminal? → pula
    if (temTerminal(estadosLinha)) {
      puladas++;
      continue;
    }

    const devolvidas = getDevolvidas(estadosLinha);
    const ehDevolucao = devolvidas.length > 0;

    const linhaParaMontar: LinhaParaMontar = {
      decimo_terceiro_linha_id: l.id,
      colaborador_id: l.colaborador_id,
      tipo_contratacao: l.snapshot_tipo_contratacao as LinhaParaMontar["tipo_contratacao"],
      primeira_parcela: Number(l.primeira_parcela),
      segunda_parcela: Number(l.segunda_parcela),
      parte_pj_primeira_parcela:
        l.parte_pj_primeira_parcela != null ? Number(l.parte_pj_primeira_parcela) : null,
      parte_pj_segunda_parcela:
        l.parte_pj_segunda_parcela != null ? Number(l.parte_pj_segunda_parcela) : null,
      parte_clt_primeira_parcela:
        l.parte_clt_primeira_parcela != null ? Number(l.parte_clt_primeira_parcela) : null,
      parte_clt_segunda_parcela:
        l.parte_clt_segunda_parcela != null ? Number(l.parte_clt_segunda_parcela) : null,
    };

    const folhasMontadas = montarFolhasParcela(linhaParaMontar, parcela);

    if (folhasMontadas.length === 0) {
      // valor da parcela = 0 (ou avos=0) → nada a enviar → pula
      puladas++;
      continue;
    }

    const competenciaMes = parcela === 1 ? 11 : 12;
    const diaVencimento = parcela === 1 ? "30" : "20";

    enviadas++;
    auditLinhasIds.push(l.id);

    for (const montada of folhasMontadas) {
      // Aplica desconto INSS/IRRF na 2ª parcela CLT (mesmo padrão de fecharParcela)
      let salarioBase = montada.salario_base;
      if (parcela === 2 && montada.origem === "contabilidade") {
        if (l.snapshot_tipo_contratacao === "clt") {
          salarioBase -= Number(l.desconto_inss) + Number(l.desconto_irrf);
        } else if (l.snapshot_tipo_contratacao === "clt_recibo") {
          salarioBase -=
            Number(l.parte_clt_desconto_inss ?? 0) +
            Number(l.parte_clt_desconto_irrf ?? 0);
        }
      }

      auditValor += salarioBase;

      const folhaDados: FolhaParaInserir = {
        tenant_id: tenantId,
        colaborador_id: montada.colaborador_id,
        competencia_ano: folha.ano,
        competencia_mes: competenciaMes,
        salario_base: salarioBase,
        status: "enviada",
        tipo: montada.tipo,
        origem: montada.origem,
        enviada_em: agora,
        enviada_por: userId,
        data_pagamento_prevista: `${folha.ano}-${String(competenciaMes).padStart(2, "0")}-${diaVencimento}`,
        decimo_terceiro_linha_id: montada.decimo_terceiro_linha_id,
        decimo_terceiro_adiantamento_id: null,
        created_by: userId,
      };

      if (ehDevolucao) {
        // UPDATE: busca o id da folha devolvida pra essa origem
        const devolvida = devolvidas.find((d) => d.origem === montada.origem);
        if (devolvida) {
          updates.push(devolvida.id);
        } else {
          // Origem não encontrada na devolução → INSERT (pode acontecer em híbridos)
          inserts.push(folhaDados);
        }
      } else {
        inserts.push(folhaDados);
      }
    }
  }

  // 5. Executa INSERTs idempotentes (ON CONFLICT DO NOTHING)
  const folhasInseridas: string[] = [];

  if (inserts.length > 0) {
    const { data: inseridas, error: errInsert } = await supabase
      .from("folhas_pagamento")
      .upsert(inserts, {
        onConflict:
          "tenant_id,competencia_ano,competencia_mes,colaborador_id,origem,tipo,tipo_folha_ferias",
        ignoreDuplicates: true,
      })
      .select("id");
    if (errInsert) {
      return { ok: false, message: `Falha ao inserir folhas_pagamento: ${errInsert.message}` };
    }
    for (const f of inseridas ?? []) folhasInseridas.push(f.id as string);
  }

  // 6. Executa UPDATEs de devolução (pendente_correcao → enviada)
  if (updates.length > 0) {
    const { error: errUpdate } = await supabase
      .from("folhas_pagamento")
      .update({ status: "enviada", enviada_em: agora, enviada_por: userId })
      .in("id", updates);
    if (errUpdate) {
      return {
        ok: false,
        message: `Falha ao reenviar folhas devolvidas: ${errUpdate.message}`,
      };
    }
    folhasInseridas.push(...updates);
  }

  // 7. Replica alocação pra cada folha nova (mesma lógica de fecharParcela)
  for (const fpId of folhasInseridas) {
    const { error: errAloc } = await supabase.rpc(
      "replicar_alocacao_para_folha",
      { p_folha_id: fpId },
    );
    if (errAloc) {
      console.error("[13.enviar_selecionadas.replicar_aloc]", errAloc.message);
    }
  }

  // 8. Lê o novo status (trigger já atualizou após os INSERTs/UPDATEs)
  const { data: folhaAtualizada, error: errStatus } = await supabase
    .from("decimo_terceiro_folhas")
    .select("status")
    .eq("id", folhaId)
    .single();
  if (errStatus || !folhaAtualizada) {
    return {
      ok: false,
      message: `Envio concluído, mas falha ao ler novo status: ${errStatus?.message ?? "dado ausente"}`,
    };
  }

  return {
    ok: true,
    enviadas,
    puladas,
    novo_status: folhaAtualizada.status as DecimoTerceiroFolhaStatus,
    folha_ano: folha.ano,
    audit: { linhas_ids: auditLinhasIds, valor_total: auditValor },
  };
}
