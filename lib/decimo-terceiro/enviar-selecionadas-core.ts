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
      enviadas_1a: number;
      enviadas_2a: number;
      puladas_sem_pendente: number;
      novo_status: DecimoTerceiroFolhaStatus;
      /** Ano da folha — usado pela action para revalidatePath com ano. */
      folha_ano: number;
      /** IDs das folhas_pagamento inseridas (pra audit de quem chama). */
      audit_1a: { linhas_ids: string[]; valor_total: number };
      audit_2a: { linhas_ids: string[]; valor_total: number };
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
  const { folhaId, linhaIds } = input;

  if (!linhaIds.length) {
    return { ok: false, message: "Nenhuma linha selecionada." };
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

  // Mapas: linhaId → estado de cada parcela
  // "terminal" = enviada | aprovada | paga (não deixa reenviar)
  // "pendente_correcao" = devolvida → reenvio via UPDATE
  type ParcelaEstado = {
    id: string;
    status: string;
    origem: string;
  };
  const estados1a = new Map<string, ParcelaEstado[]>();
  const estados2a = new Map<string, ParcelaEstado[]>();

  for (const fp of fpsExistentes ?? []) {
    const linhaId = fp.decimo_terceiro_linha_id as string;
    const item: ParcelaEstado = {
      id: fp.id as string,
      status: fp.status as string,
      origem: fp.origem as string,
    };
    if (fp.tipo === "decimo_terceiro_1a_parcela") {
      if (!estados1a.has(linhaId)) estados1a.set(linhaId, []);
      estados1a.get(linhaId)!.push(item);
    } else if (fp.tipo === "decimo_terceiro_2a_parcela") {
      if (!estados2a.has(linhaId)) estados2a.set(linhaId, []);
      estados2a.get(linhaId)!.push(item);
    }
  }

  // Status terminais: impedem novo INSERT (mas pendente_correcao pode ser reenviado)
  const TERMINAIS = new Set(["enviada", "aprovada", "paga"]);

  function temTerminal(estados: ParcelaEstado[] | undefined): boolean {
    return (estados ?? []).some((e) => TERMINAIS.has(e.status));
  }

  function getDevolvidas(estados: ParcelaEstado[] | undefined): ParcelaEstado[] {
    return (estados ?? []).filter((e) => e.status === "pendente_correcao");
  }

  const agora = new Date().toISOString();

  // Acumula o que vai ser inserido e o que vai ser atualizado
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

  const inserts1a: FolhaParaInserir[] = [];
  const inserts2a: FolhaParaInserir[] = [];
  const updates1a: string[] = []; // ids para UPDATE de pendente_correcao
  const updates2a: string[] = [];

  // Para audit
  const auditLinhasIds1a: string[] = [];
  let auditValor1a = 0;
  const auditLinhasIds2a: string[] = [];
  let auditValor2a = 0;

  let enviadas1a = 0;
  let enviadas2a = 0;
  let puladasSemPendente = 0;

  for (const l of linhas ?? []) {
    const e1a = estados1a.get(l.id);
    const e2a = estados2a.get(l.id);

    // Determina qual parcela está pendente
    let parcelaPendente: 1 | 2 | null = null;
    let ehDevolucao1a = false;
    let ehDevolucao2a = false;

    if (!temTerminal(e1a)) {
      // 1ª não tem terminal → enviar 1ª
      parcelaPendente = 1;
      const devolvidas = getDevolvidas(e1a);
      ehDevolucao1a = devolvidas.length > 0;
    } else if (!temTerminal(e2a)) {
      // 1ª tem terminal, 2ª não tem → enviar 2ª
      parcelaPendente = 2;
      const devolvidas = getDevolvidas(e2a);
      ehDevolucao2a = devolvidas.length > 0;
    } else {
      // Ambas terminais → pular
      puladasSemPendente++;
      continue;
    }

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

    const folhasMontadas = montarFolhasParcela(linhaParaMontar, parcelaPendente);

    if (folhasMontadas.length === 0) {
      // avos=0 ou valor=0 → montarFolhasParcela retornou vazio → pula
      puladasSemPendente++;
      continue;
    }

    const competenciaMes = parcelaPendente === 1 ? 11 : 12;
    const diaVencimento = parcelaPendente === 1 ? "30" : "20";

    if (parcelaPendente === 1) {
      enviadas1a++;
      auditLinhasIds1a.push(l.id);
    } else {
      enviadas2a++;
      auditLinhasIds2a.push(l.id);
    }

    for (const montada of folhasMontadas) {
      // Aplica desconto INSS/IRRF na 2ª parcela CLT (mesmo padrão de fecharParcela)
      let salarioBase = montada.salario_base;
      if (parcelaPendente === 2 && montada.origem === "contabilidade") {
        if (l.snapshot_tipo_contratacao === "clt") {
          salarioBase -= Number(l.desconto_inss) + Number(l.desconto_irrf);
        } else if (l.snapshot_tipo_contratacao === "clt_recibo") {
          salarioBase -=
            Number(l.parte_clt_desconto_inss ?? 0) +
            Number(l.parte_clt_desconto_irrf ?? 0);
        }
      }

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

      if (parcelaPendente === 1) {
        auditValor1a += salarioBase;
        if (ehDevolucao1a) {
          // UPDATE: busca o id da folha devolvida pra essa origem
          const devolvida = getDevolvidas(e1a).find(
            (d) => d.origem === montada.origem,
          );
          if (devolvida) {
            updates1a.push(devolvida.id);
          } else {
            // Origem não encontrada na devolução → INSERT (pode acontecer em híbridos)
            inserts1a.push(folhaDados);
          }
        } else {
          inserts1a.push(folhaDados);
        }
      } else {
        auditValor2a += salarioBase;
        if (ehDevolucao2a) {
          const devolvida = getDevolvidas(e2a).find(
            (d) => d.origem === montada.origem,
          );
          if (devolvida) {
            updates2a.push(devolvida.id);
          } else {
            inserts2a.push(folhaDados);
          }
        } else {
          inserts2a.push(folhaDados);
        }
      }
    }
  }

  // 5. Executa INSERTs idempotentes (ON CONFLICT DO NOTHING)
  const todasInserts = [...inserts1a, ...inserts2a];
  const folhasInseridas: string[] = [];

  if (todasInserts.length > 0) {
    const { data: inseridas, error: errInsert } = await supabase
      .from("folhas_pagamento")
      .upsert(todasInserts, {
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
  const todosUpdates = [...updates1a, ...updates2a];
  if (todosUpdates.length > 0) {
    const { error: errUpdate } = await supabase
      .from("folhas_pagamento")
      .update({ status: "enviada", enviada_em: agora, enviada_por: userId })
      .in("id", todosUpdates);
    if (errUpdate) {
      return {
        ok: false,
        message: `Falha ao reenviar folhas devolvidas: ${errUpdate.message}`,
      };
    }
    folhasInseridas.push(...todosUpdates);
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
    enviadas_1a: enviadas1a,
    enviadas_2a: enviadas2a,
    puladas_sem_pendente: puladasSemPendente,
    novo_status: folhaAtualizada.status as DecimoTerceiroFolhaStatus,
    folha_ano: folha.ano,
    audit_1a: { linhas_ids: auditLinhasIds1a, valor_total: auditValor1a },
    audit_2a: { linhas_ids: auditLinhasIds2a, valor_total: auditValor2a },
  };
}
