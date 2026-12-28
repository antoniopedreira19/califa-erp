/**
 * Devolver a errata desfazendo (decisão 338, sobre a 333).
 *
 * O financeiro devolve a errata e escolhe se os números dela continuam
 * valendo (a 333) ou voltam ao que eram. Esta é a conta do "voltam": a partir
 * das erratas da revisão e do estado de hoje do job, o PLANO do que volta.
 * A action usa o plano para mostrar a prévia, fazer a conta dos espelhos e
 * montar a errata pronta que volta para a Produção. A função do banco
 * (`desfazer_errata_do_job`) grava o plano depois de conferir que cada passo
 * vem do histórico das erratas desfeitas.
 *
 * O que volta (decisão do Tiago, 21/12/2026: "tudo"):
 *   - linha alterada: os números e o tipo de antes da PRIMEIRA errata da
 *     revisão. Com PP acima do orçado de antes, volta assim mesmo (a linha
 *     fica acima do orçado);
 *   - linha cancelada: volta a valer, com os números de antes;
 *   - linha nova sem PP: sai. Com PP: fica como linha vermelha (só realizado);
 *   - organização: nomes de agrupamento e de item, agrupamento novo (sai se
 *     ficou vazio), agrupamento removido (volta), item movido (volta ao
 *     agrupamento de antes). A ORDEM das linhas não volta: o sistema não
 *     guarda a de antes. Item renomeado com PP já no financeiro fica com o
 *     nome novo (a regra da 252);
 *   - parâmetros do job: os de antes da primeira errata que os mudou;
 *   - mês incluído (219): sai, se não sobrou linha nele. Com linha vermelha
 *     (PP), fica.
 */

import type { TipoCusto } from "@/lib/types";

const r2 = (n: number) => Math.round(n * 100) / 100;

export type AcaoDaErrata = "alterada" | "nova" | "removida" | "cancelada";

/** Um item de `jobs_erratas_itens`, com os números de antes. */
export interface ItemParaDesfazer {
  errata_id: string;
  job_item_orcado_id: string | null;
  acao: AcaoDaErrata;
  linha_vermelha: boolean;
  item_nome: string;
  grupo_nome: string;
  tipo_custo_de: TipoCusto | null;
  valor_unitario_de: number;
  quantidade_de: number;
  dias_meses_de: number;
  valor_unitario_planejado_de: number;
  quantidade_planejada_de: number;
  dias_meses_planejado_de: number;
  total_de: number;
  total_para: number;
}

/** Uma entrada do resumo da organização (`jobs_erratas.estrutura`, 162). */
export interface MudancaDeEstrutura {
  tipo: string;
  chave: string;
  de?: string;
  para?: string;
  item?: string;
  nome?: string;
}

/** Os parâmetros {de, para} da errata (decisão 233). */
export interface ParametrosDaErrata {
  de: Record<string, unknown>;
  para: Record<string, unknown>;
}

export interface ErrataParaDesfazer {
  id: string;
  created_at: string;
  estrutura: MudancaDeEstrutura[] | null;
  parametros: ParametrosDaErrata | null;
  /** Decisão 363: a errata usou "Importar planilha". */
  com_importacao: boolean;
  itens: ItemParaDesfazer[];
}

/** Uma linha de `jobs_itens_orcado` do job, como está hoje. */
export interface LinhaParaDesfazer {
  id: string;
  item: string;
  job_grupo_id: string;
  tipo_custo: TipoCusto;
  valor_unitario_orcado: number;
  quantidade_orcada: number;
  dias_meses_orcado: number;
  valor_unitario_planejado: number;
  quantidade_planejada: number;
  dias_meses_planejado: number;
  linha_vermelha: boolean;
  errata_origem_id: string | null;
  cancelada_errata_id: string | null;
  /** A linha tem PP (qualquer situação), PP a emitir, pedido do comitê ou
   *  custo de sócio: não pode ser apagada. */
  temPP: boolean;
  /** A linha tem PP que já chegou ao financeiro (fora gerada e cancelada):
   *  o nome não muda (decisão 252). */
  temPPNoFinanceiro: boolean;
  /** O que as PPs da linha somam, sem as canceladas: a prévia mostra a
   *  linha que fica acima do orçado. */
  realizado: number;
}

/** Um agrupamento do job (`jobs_grupos`). */
export interface GrupoParaDesfazer {
  id: string;
  nome: string;
  mes_id: string | null;
  criado_na_errata_id: string | null;
  removido_em: string | null;
  removido_na_errata_id: string | null;
}

/** Um mês da versão aprovada incluído por errata (decisão 219). */
export interface MesParaDesfazer {
  id: string;
  mes: string;
  incluido_na_errata_id: string;
}

export interface Restauracao {
  id: string;
  tipo_custo: TipoCusto;
  valor_unitario_orcado: number;
  quantidade_orcada: number;
  dias_meses_orcado: number;
  valor_unitario_planejado: number;
  quantidade_planejada: number;
  dias_meses_planejado: number;
  /** A linha foi cancelada por uma das erratas e volta a valer. */
  descancelar: boolean;
}

/** O que a prévia avisa: uma PP que fica acima do orçado de antes, ou uma
 *  linha nova com PP que vira vermelha. */
export interface ConflitoDoDesfazer {
  linhaId: string;
  item: string;
  realizado: number;
  orcadoDepois: number;
  linhaNova: boolean;
}

export interface LinhaDaPrevia {
  item: string;
  grupo: string;
  acao: "alterada" | "cancelada" | "nova_sai" | "nova_vermelha";
  de: number;
  para: number;
}

export interface PlanoDoDesfazer {
  erratas: string[];
  restaurar: Restauracao[];
  apagar: string[];
  vermelhas: string[];
  gruposRenomear: Array<{ id: string; nome: string }>;
  itensRenomear: Array<{ id: string; nome: string }>;
  /** Item renomeado que fica com o nome novo: tem PP no financeiro. */
  nomesMantidos: string[];
  gruposRestaurar: string[];
  itensMover: Array<{ id: string; job_grupo_id: string }>;
  gruposRemover: string[];
  mesesRemover: string[];
  /** Os parâmetros que voltam (o "de" da primeira errata que os mudou). */
  parametros: Record<string, unknown> | null;
  /** As linhas como ficam: a conta dos espelhos. Sem as apagadas. */
  linhasDepois: LinhaParaDesfazer[];
  /** As linhas com a errata pronta aplicada de novo: as de hoje, com a linha
   *  nova que virou vermelha zerada, porque ela não volta na pronta. É a
   *  conta do "depois" que a faixa da pronta mostra. */
  linhasDaPronta: LinhaParaDesfazer[];
  previa: LinhaDaPrevia[];
  conflitos: ConflitoDoDesfazer[];
  /** O que a errata pronta que volta para a Produção leva. */
  pronta: ConteudoDaPronta;
}

/** O conteúdo da errata pronta (decisão 159), no formato que o editor lê. */
export interface ConteudoDaPronta {
  alteracoes: Array<{
    job_item_orcado_id: string;
    valor_unitario: number;
    quantidade: number;
    dias_meses: number;
    tipo_custo: TipoCusto;
    valor_unitario_planejado: number;
    quantidade_planejada: number;
    dias_meses_planejado: number;
  }>;
  novas: Array<{
    grupo_id: string;
    item: string;
    tipo_custo: TipoCusto;
    linha_vermelha: false;
    valor_unitario: number;
    quantidade: number;
    dias_meses: number;
    valor_unitario_planejado: number;
    quantidade_planejada: number;
    dias_meses_planejado: number;
  }>;
  cancelamentos: string[];
  estrutura: {
    grupos_novos: Array<{ chave: string; nome: string; mes_id: string | null }>;
    grupos_renomeados: Array<{ grupo_id: string; nome: string }>;
    itens_renomeados: Array<{ item_id: string; nome: string }>;
    ordem: null;
  } | null;
  meses_novos: Array<{ chave: string; mes: string }>;
  parametros: Record<string, unknown> | null;
  /** Decisão 363: alguma das erratas desfeitas usou a importação. Sem isto,
   *  o reenvio perdia o selo "Planilha importada" do financeiro. */
  com_importacao: boolean;
}

/** Por que a revisão não pode ser desfeita (ou `null`). */
export function motivoParaNaoDesfazer(erratas: readonly ErrataParaDesfazer[]): string | null {
  if (erratas.length === 0) return "Este job não tem errata esperando revisão.";
  if (erratas.some((e) => e.itens.some((i) => i.acao === "removida"))) {
    return "Uma das erratas é anterior à decisão 150 e apagou uma linha: ela só pode ser devolvida com os números valendo.";
  }
  return null;
}

const totalDe = (vu: number, q: number, dm: number) => r2(vu * q * dm);

/**
 * O plano do desfazer. `erratas` em ordem de registro (a mais antiga
 * primeiro), só as da revisão que voltam (sem as de save).
 */
export function planoDoDesfazer(input: {
  erratas: readonly ErrataParaDesfazer[];
  linhas: readonly LinhaParaDesfazer[];
  grupos: readonly GrupoParaDesfazer[];
  meses: readonly MesParaDesfazer[];
}): PlanoDoDesfazer {
  const erratas = [...input.erratas].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const ids = new Set(erratas.map((e) => e.id));
  const linhaPorId = new Map(input.linhas.map((l) => [l.id, l]));
  const grupoPorId = new Map(input.grupos.map((g) => [g.id, g]));

  // ---- Linhas novas: as que alguma errata da revisão criou ----
  const novas = input.linhas.filter((l) => l.errata_origem_id !== null && ids.has(l.errata_origem_id));
  const idsNovas = new Set(novas.map((l) => l.id));
  // A linha vermelha nascida como vermelha não mexe em número: fica.
  const novasQueVoltam = novas.filter((l) => !l.linha_vermelha);
  const apagar = novasQueVoltam.filter((l) => !l.temPP).map((l) => l.id);
  const vermelhas = novasQueVoltam.filter((l) => l.temPP).map((l) => l.id);
  const apagadas = new Set(apagar);

  // ---- Linhas que já existiam: os números de antes da PRIMEIRA errata ----
  const primeiroItem = new Map<string, ItemParaDesfazer>();
  for (const e of erratas) {
    for (const i of e.itens) {
      if (!i.job_item_orcado_id || idsNovas.has(i.job_item_orcado_id)) continue;
      if (i.acao !== "alterada" && i.acao !== "cancelada") continue;
      if (!primeiroItem.has(i.job_item_orcado_id)) primeiroItem.set(i.job_item_orcado_id, i);
    }
  }
  const restaurar: Restauracao[] = [];
  for (const [id, i] of primeiroItem) {
    const l = linhaPorId.get(id);
    if (!l) continue;
    restaurar.push({
      id,
      tipo_custo: i.tipo_custo_de ?? l.tipo_custo,
      valor_unitario_orcado: Number(i.valor_unitario_de),
      quantidade_orcada: Number(i.quantidade_de),
      dias_meses_orcado: Number(i.dias_meses_de),
      valor_unitario_planejado: Number(i.valor_unitario_planejado_de),
      quantidade_planejada: Number(i.quantidade_planejada_de),
      dias_meses_planejado: Number(i.dias_meses_planejado_de),
      descancelar: l.cancelada_errata_id !== null && ids.has(l.cancelada_errata_id),
    });
  }
  const restauradaPorId = new Map(restaurar.map((r) => [r.id, r]));

  // ---- Organização (162 e 252) ----
  // Para cada alvo vale o "de" da primeira errata que o mudou.
  const primeiraMudanca = new Map<string, MudancaDeEstrutura>();
  for (const e of erratas) {
    for (const m of e.estrutura ?? []) {
      const k = `${m.tipo}|${m.chave}`;
      if (!primeiraMudanca.has(k)) primeiraMudanca.set(k, m);
    }
  }
  const gruposRestaurar = input.grupos
    .filter((g) => g.removido_na_errata_id !== null && ids.has(g.removido_na_errata_id) && g.removido_em !== null)
    .map((g) => g.id);
  const gruposRenomear: Array<{ id: string; nome: string }> = [];
  const itensRenomear: Array<{ id: string; nome: string }> = [];
  const nomesMantidos: string[] = [];
  const nomeFinalDoGrupo = new Map(input.grupos.map((g) => [g.id, g.nome]));
  for (const m of primeiraMudanca.values()) {
    if (m.tipo === "grupo_renomeado" && m.de && grupoPorId.has(m.chave)) {
      if (grupoPorId.get(m.chave)!.nome !== m.de) gruposRenomear.push({ id: m.chave, nome: m.de });
      nomeFinalDoGrupo.set(m.chave, m.de);
    }
  }
  for (const m of primeiraMudanca.values()) {
    if (m.tipo !== "item_renomeado" || !m.de) continue;
    const l = linhaPorId.get(m.chave);
    if (!l || apagadas.has(l.id) || l.item === m.de) continue;
    if (l.temPPNoFinanceiro) nomesMantidos.push(l.item);
    else itensRenomear.push({ id: l.id, nome: m.de });
  }

  // Item movido: volta ao agrupamento de antes, achado pelo nome (o resumo
  // guarda o nome) no mesmo mês, entre os que ficam de pé.
  const gruposDePe = input.grupos.filter(
    (g) => g.removido_em === null || gruposRestaurar.includes(g.id),
  );
  const itensMover: Array<{ id: string; job_grupo_id: string }> = [];
  for (const m of primeiraMudanca.values()) {
    if (m.tipo !== "item_movido" || !m.de) continue;
    const l = linhaPorId.get(m.chave);
    if (!l || apagadas.has(l.id)) continue;
    const atual = grupoPorId.get(l.job_grupo_id);
    const destino = gruposDePe.find(
      (g) =>
        g.id !== l.job_grupo_id &&
        (nomeFinalDoGrupo.get(g.id) ?? g.nome).trim().toLowerCase() === m.de!.trim().toLowerCase() &&
        g.mes_id === (atual?.mes_id ?? null) &&
        !(g.criado_na_errata_id !== null && ids.has(g.criado_na_errata_id)),
    );
    if (destino) itensMover.push({ id: l.id, job_grupo_id: destino.id });
  }
  const grupoFinal = new Map<string, string>();
  for (const l of input.linhas) grupoFinal.set(l.id, l.job_grupo_id);
  for (const mv of itensMover) grupoFinal.set(mv.id, mv.job_grupo_id);

  // Agrupamento novo de uma das erratas: sai se não sobrou linha nele.
  const linhasQueFicam = input.linhas.filter((l) => !apagadas.has(l.id));
  const ocupados = new Set(linhasQueFicam.map((l) => grupoFinal.get(l.id)!));
  const gruposRemover = input.grupos
    .filter(
      (g) =>
        g.criado_na_errata_id !== null &&
        ids.has(g.criado_na_errata_id) &&
        g.removido_em === null &&
        !ocupados.has(g.id),
    )
    .map((g) => g.id);

  // Mês incluído por uma das erratas: sai se não sobrou linha nele.
  const mesDaLinha = (l: LinhaParaDesfazer) => grupoPorId.get(grupoFinal.get(l.id)!)?.mes_id ?? null;
  const mesesOcupados = new Set(linhasQueFicam.map(mesDaLinha));
  const mesesRemover = input.meses
    .filter((m) => ids.has(m.incluido_na_errata_id) && !mesesOcupados.has(m.id))
    .map((m) => m.id);

  // ---- Parâmetros (233): o "de" da primeira errata que os mudou ----
  const comParametros = erratas.find((e) => e.parametros && typeof e.parametros === "object");
  const parametros = comParametros?.parametros?.de ?? null;

  // ---- As linhas como ficam ----
  const comoVermelha = (l: LinhaParaDesfazer): LinhaParaDesfazer => ({
    ...l,
    linha_vermelha: true,
    valor_unitario_orcado: 0,
    quantidade_orcada: 1,
    dias_meses_orcado: 1,
    valor_unitario_planejado: 0,
    quantidade_planejada: 0,
    dias_meses_planejado: 0,
  });
  const linhasDaPronta = input.linhas.map((l) => (vermelhas.includes(l.id) ? comoVermelha(l) : l));
  const linhasDepois: LinhaParaDesfazer[] = linhasQueFicam.map((l) => {
    const r = restauradaPorId.get(l.id);
    if (vermelhas.includes(l.id)) return comoVermelha(l);
    if (!r) return l;
    return {
      ...l,
      tipo_custo: r.tipo_custo,
      valor_unitario_orcado: r.valor_unitario_orcado,
      quantidade_orcada: r.quantidade_orcada,
      dias_meses_orcado: r.dias_meses_orcado,
      valor_unitario_planejado: r.valor_unitario_planejado,
      quantidade_planejada: r.quantidade_planejada,
      dias_meses_planejado: r.dias_meses_planejado,
      cancelada_errata_id: r.descancelar ? null : l.cancelada_errata_id,
    };
  });

  // ---- A prévia e os avisos ----
  const nomeDoGrupo = (id: string) => nomeFinalDoGrupo.get(id) ?? grupoPorId.get(id)?.nome ?? "";
  const totalHoje = (l: LinhaParaDesfazer) => totalDe(l.valor_unitario_orcado, l.quantidade_orcada, l.dias_meses_orcado);
  const previa: LinhaDaPrevia[] = [];
  const conflitos: ConflitoDoDesfazer[] = [];
  for (const r of restaurar) {
    const l = linhaPorId.get(r.id)!;
    const de = totalHoje(l);
    const para = totalDe(r.valor_unitario_orcado, r.quantidade_orcada, r.dias_meses_orcado);
    previa.push({ item: l.item, grupo: nomeDoGrupo(l.job_grupo_id), acao: r.descancelar ? "cancelada" : "alterada", de, para });
    if (l.realizado > para + 0.005) {
      conflitos.push({ linhaId: l.id, item: l.item, realizado: l.realizado, orcadoDepois: para, linhaNova: false });
    }
  }
  for (const l of novasQueVoltam) {
    const vermelha = vermelhas.includes(l.id);
    previa.push({ item: l.item, grupo: nomeDoGrupo(l.job_grupo_id), acao: vermelha ? "nova_vermelha" : "nova_sai", de: totalHoje(l), para: 0 });
    if (vermelha) conflitos.push({ linhaId: l.id, item: l.item, realizado: l.realizado, orcadoDepois: 0, linhaNova: true });
  }

  return {
    erratas: erratas.map((e) => e.id),
    restaurar,
    apagar,
    vermelhas,
    gruposRenomear,
    itensRenomear,
    nomesMantidos,
    gruposRestaurar,
    itensMover,
    gruposRemover,
    mesesRemover,
    parametros,
    linhasDepois,
    linhasDaPronta,
    previa,
    conflitos,
    pronta: montarPronta({ erratas, linhas: input.linhas, grupos: input.grupos, meses: input.meses, ids, apagar, vermelhas, restaurar, itensRenomear, gruposRenomear, gruposRemover, mesesRemover }),
  };
}

/**
 * A errata pronta que volta para a Produção (decisão 338): o efeito líquido
 * das erratas desfeitas, sobre o job como ele fica. A linha que virou
 * vermelha fica de fora (ela continua no job). A ordem e o item movido não
 * entram: a Produção refaz, se ainda valerem.
 */
function montarPronta(p: {
  erratas: readonly ErrataParaDesfazer[];
  linhas: readonly LinhaParaDesfazer[];
  grupos: readonly GrupoParaDesfazer[];
  meses: readonly MesParaDesfazer[];
  ids: Set<string>;
  apagar: string[];
  vermelhas: string[];
  restaurar: Restauracao[];
  itensRenomear: Array<{ id: string; nome: string }>;
  gruposRenomear: Array<{ id: string; nome: string }>;
  gruposRemover: string[];
  mesesRemover: string[];
}): ConteudoDaPronta {
  const linhaPorId = new Map(p.linhas.map((l) => [l.id, l]));
  const grupoPorId = new Map(p.grupos.map((g) => [g.id, g]));

  const meses_novos = p.meses
    .filter((m) => p.mesesRemover.includes(m.id))
    .map((m) => ({ chave: `mes-novo:${m.mes.slice(0, 7)}`, mes: m.mes.slice(0, 10) }));
  const chaveDoMes = new Map(
    p.meses.filter((m) => p.mesesRemover.includes(m.id)).map((m) => [m.id, `mes-novo:${m.mes.slice(0, 7)}`]),
  );

  // Todo agrupamento criado pelas erratas que ficou vazio sai do job e
  // volta na pronta como agrupamento novo, no mês dele (ou no mês novo).
  let n = 0;
  const chaveDoGrupoNovo = new Map<string, string>();
  const grupos_novos: Array<{ chave: string; nome: string; mes_id: string | null }> = [];
  for (const id of p.gruposRemover) {
    const g = grupoPorId.get(id);
    if (!g) continue;
    const chave = `grupo-novo:${++n}`;
    chaveDoGrupoNovo.set(id, chave);
    grupos_novos.push({ chave, nome: g.nome, mes_id: g.mes_id ? (chaveDoMes.get(g.mes_id) ?? g.mes_id) : null });
  }

  const novas: ConteudoDaPronta["novas"] = [];
  for (const id of p.apagar) {
    const l = linhaPorId.get(id);
    if (!l || l.cancelada_errata_id !== null) continue;
    novas.push({
      grupo_id: chaveDoGrupoNovo.get(l.job_grupo_id) ?? l.job_grupo_id,
      item: l.item,
      tipo_custo: l.tipo_custo,
      linha_vermelha: false,
      valor_unitario: l.valor_unitario_orcado,
      quantidade: l.quantidade_orcada,
      dias_meses: l.dias_meses_orcado,
      valor_unitario_planejado: l.valor_unitario_planejado,
      quantidade_planejada: l.quantidade_planejada,
      dias_meses_planejado: l.dias_meses_planejado,
    });
  }

  const cancelamentos = p.restaurar.filter((r) => r.descancelar).map((r) => r.id);
  const alteracoes = p.restaurar
    .filter((r) => !r.descancelar)
    .map((r) => linhaPorId.get(r.id)!)
    .map((l) => ({
      job_item_orcado_id: l.id,
      valor_unitario: l.valor_unitario_orcado,
      quantidade: l.quantidade_orcada,
      dias_meses: l.dias_meses_orcado,
      tipo_custo: l.tipo_custo,
      valor_unitario_planejado: l.valor_unitario_planejado,
      quantidade_planejada: l.quantidade_planejada,
      dias_meses_planejado: l.dias_meses_planejado,
    }));

  const grupos_renomeados = p.gruposRenomear
    .filter((g) => grupoPorId.has(g.id))
    .map((g) => ({ grupo_id: g.id, nome: grupoPorId.get(g.id)!.nome }));
  const itens_renomeados = p.itensRenomear.map((i) => ({ item_id: i.id, nome: linhaPorId.get(i.id)!.item }));
  const temEstrutura = grupos_novos.length + grupos_renomeados.length + itens_renomeados.length > 0;

  const ultimaComParametros = [...p.erratas].reverse().find((e) => e.parametros && typeof e.parametros === "object");
  return {
    alteracoes,
    novas,
    cancelamentos,
    estrutura: temEstrutura ? { grupos_novos, grupos_renomeados, itens_renomeados, ordem: null } : null,
    meses_novos,
    parametros: ultimaComParametros?.parametros?.para ?? null,
    com_importacao: p.erratas.some((e) => e.com_importacao),
  };
}

/** A errata pronta tem alguma coisa para a Produção revisar. */
export function prontaTemConteudo(c: ConteudoDaPronta): boolean {
  return (
    c.alteracoes.length + c.novas.length + c.cancelamentos.length + c.meses_novos.length > 0 ||
    c.estrutura !== null ||
    c.parametros !== null
  );
}
