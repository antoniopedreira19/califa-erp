import type { SupabaseClient } from "@supabase/supabase-js";
import {
  BV_SITUACAO_EM_ABERTO,
  DOCUMENTO_TIPOS_FISCAIS,
  PP_STATUS_EM_ABERTO,
  modeloDoOrcamentoEmbutido,
  situacaoDaVerba,
  travaDaPPNoEncerramento,
  verbaPendenteNoEncerramento,
  type SituacaoVerba,
} from "@/lib/types";
import { TIPOS_QUE_GERAM_PP } from "@/lib/calculos/pps-item";
import { devolucaoDaVerba, prestacaoDaVerba } from "@/lib/data/prestacao-da-verba";
import { midiaPendenteNoEncerramento } from "@/lib/calculos/midia-system";
import {
  linhaComRepasse,
  nomeDaLinhaDoJob,
  ultimaVeiculacaoDaCampanha,
  ultimaVeiculacaoDoMes,
} from "@/lib/calculos/midia-off";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";

/** O nome da linha do job no aviso: o item; na Mídia Off, "praça · veículo". */
function nomeDaCopia(copia: any): string {
  const veiculo = Array.isArray(copia?.veiculo) ? copia.veiculo[0] : copia?.veiculo;
  return nomeDaLinhaDoJob({ item: copia?.item, praca: copia?.praca, veiculo: veiculo?.nome });
}

/**
 * O que impede o encerramento de um job AGORA. Vazio = pode encerrar.
 *
 * Uma régua só para três lugares que não podem discordar (decisão 105,
 * 25/09/2026): o envio para encerramento (`encerrarJob`), o card "Jobs
 * prontos pra encerrar" da home do GP e o filtro `encerrar_pronto` da
 * lista de jobs. Até aqui o card contava "job com envio para faturamento",
 * critério anterior à decisão 087, e mostrava como pronto um job que o
 * botão recusava — e nunca mostrava o job sem nada a faturar.
 *
 * Módulo comum (sem `"use server"`): export de arquivo de Server Action
 * vira endpoint chamável pelo navegador, e esta função confia no
 * `tenantId` de quem chama.
 *
 * Regra do time (13/08/2026): job não encerra com PP ou BV em aberto.
 * "Em aberto" é PP que ainda não foi paga e BV que ainda não foi recebido
 * — cancelada não conta, porque não é compromisso nem desembolso (a
 * rejeitada conta desde a decisão 083). Desde a decisão 343 (21/12/2026),
 * a PP APROVADA com nota anexada não trava: segue a pagar no Contas a
 * Pagar (`ppTravaEncerramento`). E não encerra com item de custo em
 * aberto (decisão 052), com verba de produção sem prestação aprovada
 * (decisão 081 §7), com save ou consumo de save aguardando o financeiro ou
 * nunca enviado (decisão 099), nem com a revisão da abertura pendente.
 * Nem com PP a emitir que ninguém gerou nem excluiu (decisão 153,
 * resposta do Tiago em 07/10/2026: "deve travar").
 *
 * O FATURAMENTO não entra (decisão 087): faturamento e encerramento correm
 * separados, e o job sem nada a faturar finaliza só com o encerramento.
 *
 * No job de Mídia Off (decisão 167, entrega 3), também a veiculação: o job
 * não encerra antes do dia seguinte à última veiculação da campanha. A PP
 * do repasse paga já vem pela regra das PPs em aberto.
 *
 * Leitura que falhou trava a mais, nunca a menos.
 */

export interface ImpedimentosEncerramento {
  /** As PPs que travam (`travaDaPPNoEncerramento`): sem baixa e
   *  rejeitadas; a aprovada, só quando está sem nota (`semNota`) ou quando
   *  é o repasse da Mídia Off (decisão 343). */
  ppsEmAberto: { codigo: string; status: string; semNota: boolean }[];
  /** Decisão 343: aprovadas com nota, ainda a pagar. NÃO travam; vão para
   *  a auditoria do encerramento. */
  ppsAPagarComNota: { codigo: string }[];
  /** PPs a emitir que ninguém gerou nem excluiu (decisão 153), pelo item. */
  ppsAEmitir: { item: string }[];
  /** Verbas pagas que ainda não fecharam (decisão 081, pergunta 10a). */
  verbasEmAberto: { codigo: string; situacao: Exclude<SituacaoVerba, "concluida"> }[];
  /** PPs que foram sem NF na auditoria da Mídia System (decisão 216) e
   *  ainda não têm a prestação da nota aprovada. Travam também durante a
   *  auditoria. */
  nfsDaAuditoria: { codigo: string }[];
  bvsEmAberto: { item: string; situacao: string }[];
  /** Itens de custo que ainda não disseram se sairá mais PP deles
   *  (decisão 052). Só as linhas de calha PP fora do save — A e D não
   *  geram PP e não têm o que marcar. */
  itensSemMarcacao: { item: string }[];
  savesAguardando: { item: string }[];
  consumosAguardando: { item: string }[];
  /** `comRecusa`: a linha tem pedido recusado ainda não arquivado, e o
   *  botão "Enviar saves para aprovação" não a envia até o GP retirar a
   *  recusa. */
  savesNaoEnviados: { item: string; comRecusa: boolean }[];
  revisaoDaAberturaPendente: boolean;
  /** Mídia Off (decisão 167, entrega 3): a campanha ainda está no ar — o
   *  último dia de veiculação, `YYYY-MM-DD`; `"nao_conferida"` quando a
   *  leitura falhou. `null`: já terminou, ou o job não é de mídia. */
  veiculacaoAte: string | "nao_conferida" | null;
}

/** Nenhum impedimento: o job pode ser enviado para encerramento. */
/** A frase da trava da veiculação, para o botão e para a recusa. */
export function textoDaVeiculacao(ate: string | "nao_conferida"): string {
  if (ate === "nao_conferida") return "não foi possível conferir a veiculação da campanha";
  const [a, m, d] = ate.split("-");
  return `a campanha está no ar até ${d}/${m}/${a}`;
}

export function podeEncerrar(imp: ImpedimentosEncerramento): boolean {
  return (
    imp.ppsEmAberto.length === 0 &&
    imp.ppsAEmitir.length === 0 &&
    imp.verbasEmAberto.length === 0 &&
    imp.nfsDaAuditoria.length === 0 &&
    imp.bvsEmAberto.length === 0 &&
    imp.itensSemMarcacao.length === 0 &&
    imp.savesAguardando.length === 0 &&
    imp.consumosAguardando.length === 0 &&
    imp.savesNaoEnviados.length === 0 &&
    !imp.revisaoDaAberturaPendente &&
    imp.veiculacaoAte === null
  );
}

function vazio(): ImpedimentosEncerramento {
  return {
    ppsEmAberto: [],
    ppsAPagarComNota: [],
    ppsAEmitir: [],
    verbasEmAberto: [],
    nfsDaAuditoria: [],
    bvsEmAberto: [],
    itensSemMarcacao: [],
    savesAguardando: [],
    consumosAguardando: [],
    savesNaoEnviados: [],
    revisaoDaAberturaPendente: false,
    veiculacaoAte: null,
  };
}

/**
 * Os impedimentos de VÁRIOS jobs de uma vez: oito leituras rasas em
 * paralelo, filtradas pelos ids, e o cruzamento em memória — o número de
 * consultas não cresce com a quantidade de jobs (`docs/PERFORMANCE.md`,
 * seções B e C). Cada leitura traz só as linhas que travam.
 *
 * Todo job pedido sai no mapa, mesmo sem impedimento nenhum.
 */
export async function impedimentosDosJobs(
  supabase: SupabaseClient,
  tenantId: string,
  jobIds: string[],
): Promise<Map<string, ImpedimentosEncerramento>> {
  const mapa = new Map<string, ImpedimentosEncerramento>();
  if (jobIds.length === 0) return mapa;
  for (const id of jobIds) mapa.set(id, vazio());

  const [
    jobsRes,
    ppsRes,
    verbasRes,
    bvsRes,
    semMarcacaoRes,
    pedidosSaveRes,
    linhasComSaveRes,
    aEmitirRes,
    auditoriaRes,
    veiculacaoRes,
  ] = await Promise.all([
    supabase
      .from("jobs")
      // O modelo do orçamento diz se o job é de Mídia Off (decisão 343: lá
      // o repasse só libera pago). A mesma conta de `modeloDoOrcamentoEmbutido`.
      .select(
        "id, abertura_em_revisao, orcamento:orcamentos(planilha_midia, categoria:categorias_dominio!categoria_id(modelo_planilha))",
      )
      .eq("tenant_id", tenantId)
      .in("id", jobIds),
    supabase
      .from("pedidos_compra")
      // Só os anexos fiscais, e só a coluna do tipo (decisão 343): basta
      // saber se a aprovada tem nota. O filtro no embed não tira a PP. A
      // linha da PP diz se ela é de repasse (Mídia Off).
      .select(
        "job_id, codigo, status, anexos:pedidos_compra_anexos(documento_tipo), " +
          "realizado:jobs_itens_realizado(copia:jobs_itens_orcado(tipo_custo, conta_midia))",
      )
      .eq("tenant_id", tenantId)
      .in("job_id", jobIds)
      .in("status", PP_STATUS_EM_ABERTO)
      .in("anexos.documento_tipo", DOCUMENTO_TIPOS_FISCAIS as string[]),
    // Verba paga sem prestação aprovada (decisão 081, pergunta 10a; o
    // estorno por baixar deixou de travar em 22/09/2026). As dicas de FK
    // são as de `SELECT_PRESTACAO_DA_VERBA` — sem elas o embed é ambíguo.
    supabase
      .from("pedidos_compra")
      .select(
        // O `tipo_verba` separa o reembolso (decisão 187), que não presta contas.
        "job_id, codigo, status, verba_producao, tipo_verba, " +
          "prestacao:pp_verba_prestacoes!pp_verba_prestacoes_pedido_compra_id_fkey(status, valor_devolvido), " +
          "devolucao:pp_verba_devolucoes!pp_verba_devolucoes_pedido_compra_id_fkey(pago_em)",
      )
      .eq("tenant_id", tenantId)
      .in("job_id", jobIds)
      .eq("verba_producao", true)
      .eq("status", "pago"),
    // BV pendura na CÓPIA do job desde 27/08/2026. O `!inner` é filtro.
    supabase
      .from("itens_bv")
      .select("situacao, copia:jobs_itens_orcado!inner(item, praca, job_id, veiculo:fornecedores!fornecedor_id(nome))")
      .eq("tenant_id", tenantId)
      .in("copia.job_id", jobIds)
      .in("situacao", BV_SITUACAO_EM_ABERTO),
    // O mesmo recorte de `lerItensSemConclusao` (decisão 052): âncora sem
    // o marco, em linha que gera PP e não está em save.
    supabase
      .from("jobs_itens_realizado")
      .select("job_id, copia:jobs_itens_orcado!inner(item, praca, tipo_custo, em_save, veiculo:fornecedores!fornecedor_id(nome))")
      .eq("tenant_id", tenantId)
      .in("job_id", jobIds)
      .is("pps_concluidas_em", null)
      .in("copia.tipo_custo", TIPOS_QUE_GERAM_PP)
      .eq("copia.em_save", false),
    // Pedidos de save ativos (decisão 099): os que aguardam travam;
    // aguardando e aprovado dizem que o lado da linha já foi enviado; o
    // recusado não arquivado só diz que a linha tem recusa a retirar.
    supabase
      .from("saves_aprovacoes")
      .select("job_id, job_item_orcado_id, item_descricao, tipo, situacao")
      .eq("tenant_id", tenantId)
      .in("job_id", jobIds)
      .in("situacao", ["aguardando", "aprovado", "recusado"]),
    // As linhas que geram ou consomem save hoje.
    supabase
      .from("jobs_itens_orcado")
      .select("id, job_id, item, em_save, save_consumido")
      .eq("tenant_id", tenantId)
      .in("job_id", jobIds)
      .or("em_save.eq.true,save_consumido.gt.0"),
    // PPs a emitir pendentes (decisão 153): nem geradas nem excluídas. O
    // nome do item vem da linha da planilha, pela âncora do realizado.
    supabase
      .from("pedidos_compra_a_emitir")
      .select(
        "job_id, realizado:jobs_itens_realizado(copia:jobs_itens_orcado(item, praca, veiculo:fornecedores!fornecedor_id(nome)))",
      )
      .eq("tenant_id", tenantId)
      .in("job_id", jobIds)
      .is("pp_id", null)
      .is("excluida_em", null),
    // PPs que foram sem NF na auditoria da Mídia System (decisão 216): a
    // prestação da nota precisa estar aprovada. Mesmas dicas de FK da
    // leitura das verbas.
    supabase
      .from("pedidos_compra")
      .select(
        "job_id, codigo, status, verba_producao, sem_nf_na_auditoria, " +
          "prestacao:pp_verba_prestacoes!pp_verba_prestacoes_pedido_compra_id_fkey(status, valor_devolvido)",
      )
      .eq("tenant_id", tenantId)
      .in("job_id", jobIds)
      .eq("sem_nf_na_auditoria", true),
    // As datas de veiculação (decisão 167, entrega 3): só a linha de Mídia
    // Off tem inserções por dia ou fim de período. O mês da linha é o do
    // agrupamento da versão (a âncora, decisão 162).
    supabase
      .from("jobs_itens_orcado")
      .select(
        "job_id, insercoes_por_dia, data_fim, " +
          "grupo:versoes_orcamento_grupos!jobs_itens_orcado_grupo_id_fkey(mes:versoes_orcamento_meses!versoes_orcamento_grupos_mes_da_mesma_versao_fkey(mes))",
      )
      .eq("tenant_id", tenantId)
      .in("job_id", jobIds)
      .is("cancelada_em", null)
      .or("insercoes_por_dia.not.is.null,data_fim.not.is.null"),
  ]);

  const de = (jobId: string | null | undefined) =>
    jobId ? mapa.get(jobId) : undefined;

  // Revisão da abertura. Leitura que falhou: todos travam.
  // Os jobs de Mídia Off (decisão 343). Leitura que falhou: todos contam
  // como mídia — o repasse trava a mais, nunca a menos.
  const midiaOff = new Set<string>();
  if (jobsRes.error) {
    console.error("[impedimentos.jobs]", jobsRes.error.message);
    for (const imp of mapa.values()) imp.revisaoDaAberturaPendente = true;
    for (const id of jobIds) midiaOff.add(id);
  } else {
    for (const j of (jobsRes.data ?? []) as any[]) {
      const imp = de(j.id);
      if (imp) imp.revisaoDaAberturaPendente = j.abertura_em_revisao === true;
      const orcamento = Array.isArray(j.orcamento) ? j.orcamento[0] : j.orcamento;
      const categoria = Array.isArray(orcamento?.categoria) ? orcamento.categoria[0] : orcamento?.categoria;
      if (modeloDoOrcamentoEmbutido({ planilha_midia: orcamento?.planilha_midia, categoria }) === "midia_off") {
        midiaOff.add(j.id);
      }
    }
  }

  if (ppsRes.error) {
    console.error("[impedimentos.pps]", ppsRes.error.message);
    for (const imp of mapa.values()) {
      imp.ppsEmAberto.push({ codigo: "Pedidos de Produção", status: "gerada", semNota: false });
    }
  } else {
    for (const p of (ppsRes.data ?? []) as any[]) {
      const imp = de(p.job_id);
      if (!imp) continue;
      const realizado = Array.isArray(p.realizado) ? p.realizado[0] : p.realizado;
      const copia = Array.isArray(realizado?.copia) ? realizado.copia[0] : realizado?.copia;
      // Sem a linha (âncora sumida), a PP de job de mídia trava a mais.
      const repasse =
        midiaOff.has(p.job_id) && (!copia || linhaComRepasse(copia.tipo_custo, copia.conta_midia));
      const trava = travaDaPPNoEncerramento({ status: p.status, anexos: p.anexos ?? [] }, repasse);
      if (trava) {
        imp.ppsEmAberto.push({ codigo: p.codigo, status: p.status, semNota: trava === "sem_nota" });
      } else {
        imp.ppsAPagarComNota.push({ codigo: p.codigo });
      }
    }
  }

  if (aEmitirRes.error) {
    console.error("[impedimentos.a_emitir]", aEmitirRes.error.message);
    for (const imp of mapa.values()) imp.ppsAEmitir.push({ item: "PPs a emitir" });
  } else {
    for (const a of (aEmitirRes.data ?? []) as any[]) {
      const realizado = Array.isArray(a.realizado) ? a.realizado[0] : a.realizado;
      const copia = Array.isArray(realizado?.copia) ? realizado.copia[0] : realizado?.copia;
      de(a.job_id)?.ppsAEmitir.push({ item: nomeDaCopia(copia) });
    }
  }

  if (verbasRes.error) {
    console.error("[impedimentos.verbas]", verbasRes.error.message);
    for (const imp of mapa.values()) {
      imp.verbasEmAberto.push({ codigo: "Verbas", situacao: "aguardando_prestacao" });
    }
  } else {
    for (const pp of (verbasRes.data ?? []) as any[]) {
      const situacao = situacaoDaVerba({
        verba_producao: pp.verba_producao === true,
        tipo_verba: pp.tipo_verba ?? null,
        status: pp.status,
        prestacao: prestacaoDaVerba(pp.prestacao),
        devolucao: devolucaoDaVerba(pp.devolucao),
      });
      if (verbaPendenteNoEncerramento(situacao)) {
        de(pp.job_id)?.verbasEmAberto.push({ codigo: pp.codigo as string, situacao });
      }
    }
  }

  if (auditoriaRes.error) {
    console.error("[impedimentos.auditoria]", auditoriaRes.error.message);
    for (const imp of mapa.values()) imp.nfsDaAuditoria.push({ codigo: "PPs sem NF" });
  } else {
    for (const pp of (auditoriaRes.data ?? []) as any[]) {
      const pendente = midiaPendenteNoEncerramento({
        sem_nf_na_auditoria: pp.sem_nf_na_auditoria === true,
        verba_producao: pp.verba_producao === true,
        status: pp.status,
        prestacao: prestacaoDaVerba(pp.prestacao),
      });
      if (pendente) de(pp.job_id)?.nfsDaAuditoria.push({ codigo: pp.codigo as string });
    }
  }

  if (bvsRes.error) {
    console.error("[impedimentos.bvs]", bvsRes.error.message);
    for (const imp of mapa.values()) {
      imp.bvsEmAberto.push({ item: "BVs", situacao: "confirmado" });
    }
  } else {
    for (const b of (bvsRes.data ?? []) as any[]) {
      const copia = Array.isArray(b.copia) ? b.copia[0] : b.copia;
      de(copia?.job_id)?.bvsEmAberto.push({
        item: nomeDaCopia(copia),
        situacao: b.situacao,
      });
    }
  }

  if (semMarcacaoRes.error) {
    console.error("[impedimentos.sem_marcacao]", semMarcacaoRes.error.message);
    for (const imp of mapa.values()) {
      imp.itensSemMarcacao.push({
        item: "Itens de custo (não foi possível conferir; tente de novo)",
      });
    }
  } else {
    for (const linha of (semMarcacaoRes.data ?? []) as any[]) {
      const copia = Array.isArray(linha.copia) ? linha.copia[0] : linha.copia;
      de(linha.job_id)?.itensSemMarcacao.push({ item: nomeDaCopia(copia) });
    }
  }

  const pedidosSave = (pedidosSaveRes.data ?? []) as {
    job_id: string;
    job_item_orcado_id: string | null;
    item_descricao: string;
    tipo: "gera" | "consome";
    situacao: "aguardando" | "aprovado" | "recusado";
  }[];
  if (pedidosSaveRes.error) {
    console.error("[impedimentos.saves]", pedidosSaveRes.error.message);
    for (const imp of mapa.values()) imp.savesAguardando.push({ item: "pedidos de save" });
  } else {
    for (const p of pedidosSave) {
      if (p.situacao !== "aguardando") continue;
      const imp = de(p.job_id);
      if (!imp) continue;
      (p.tipo === "gera" ? imp.savesAguardando : imp.consumosAguardando).push({
        item: p.item_descricao,
      });
    }
  }

  // "Não enviado" é por LADO da linha (decisão 099, revisão de 22/09/2026):
  // save gerado sem pedido de gera aguardando ou aprovado, ou consumo sem
  // pedido de consumo aguardando ou aprovado. O recusado não conta como
  // envio.
  if (pedidosSaveRes.error || linhasComSaveRes.error) {
    if (linhasComSaveRes.error) {
      console.error("[impedimentos.linhas_save]", linhasComSaveRes.error.message);
    }
    for (const imp of mapa.values()) {
      imp.savesNaoEnviados.push({ item: "linhas com save", comRecusa: false });
    }
  } else {
    const enviado = (tipo: "gera" | "consome") =>
      new Set(
        pedidosSave
          .filter(
            (p) =>
              p.tipo === tipo &&
              (p.situacao === "aguardando" || p.situacao === "aprovado"),
          )
          .map((p) => p.job_item_orcado_id)
          .filter((id): id is string => Boolean(id)),
      );
    const geraEnviado = enviado("gera");
    const consomeEnviado = enviado("consome");
    const comRecusa = new Set(
      pedidosSave
        .filter((p) => p.situacao === "recusado")
        .map((p) => p.job_item_orcado_id)
        .filter((id): id is string => Boolean(id)),
    );
    for (const l of (linhasComSaveRes.data ?? []) as {
      id: string;
      job_id: string;
      item: string;
      em_save: boolean | null;
      save_consumido: number | string | null;
    }[]) {
      const naoEnviado =
        (l.em_save === true && !geraEnviado.has(l.id)) ||
        (Number(l.save_consumido ?? 0) > 0 && !consomeEnviado.has(l.id));
      if (naoEnviado) {
        de(l.job_id)?.savesNaoEnviados.push({ item: l.item, comRecusa: comRecusa.has(l.id) });
      }
    }
  }

  // A veiculação da Mídia Off. Leitura que falhou trava todos, como as
  // outras — o job nacional não tem linha com data, e destrava na próxima.
  if (veiculacaoRes.error) {
    console.error("[impedimentos.veiculacao]", veiculacaoRes.error.message);
    for (const imp of mapa.values()) imp.veiculacaoAte = "nao_conferida";
  } else {
    const porJob = new Map<string, (string | null)[]>();
    for (const l of (veiculacaoRes.data ?? []) as any[]) {
      const grupo = Array.isArray(l.grupo) ? l.grupo[0] : l.grupo;
      const mesDoGrupo = Array.isArray(grupo?.mes) ? grupo.mes[0] : grupo?.mes;
      const mes = (mesDoGrupo?.mes as string | undefined) ?? (l.data_fim as string | null) ?? null;
      if (!mes) continue;
      const ultima = ultimaVeiculacaoDoMes(mes, [
        { insercoes_por_dia: l.insercoes_por_dia ?? null, data_fim: l.data_fim ?? null },
      ]);
      porJob.set(l.job_id, [...(porJob.get(l.job_id) ?? []), ultima]);
    }
    const hoje = hojeEmSaoPauloIso();
    for (const [jobId, datas] of porJob) {
      const ultima = ultimaVeiculacaoDaCampanha(datas);
      const imp = de(jobId);
      if (imp && ultima && hoje <= ultima) imp.veiculacaoAte = ultima;
    }
  }

  return mapa;
}
