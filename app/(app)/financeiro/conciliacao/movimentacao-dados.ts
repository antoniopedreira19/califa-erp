import type { SupabaseClient } from "@supabase/supabase-js";
import { siglaDaRegional, trimestreDe } from "@/lib/financeiro/planilha-de-titulos";
import { cancelamentoDoLancamento, SELECT_DO_CANCELAMENTO, type LancamentoParaCancelar } from "./cancelamento-da-linha";
import {
  OPCOES_POR_PAGINA,
  POR_PAGINA,
  type FiltroDeSituacao,
  type EdicaoDaLinha,
  type FiltroDeTipo,
  type FiltrosDaMovimentacao,
  type LinhaDaMovimentacao,
  type ResumoDaMovimentacao,
  type SituacaoDaLinha,
} from "./movimentacao-tipos";

/**
 * A aba Movimentação (decisão 299): uma chamada só, `movimentacao_da_conta`,
 * que filtra e pagina no banco. A tela recebe a página aberta e o resumo do
 * período; nunca a conta inteira.
 */

const SITUACOES: FiltroDeSituacao[] = ["todas", "conciliado", "a_conciliar", "previsto", "atrasado"];
const TIPOS: FiltroDeTipo[] = ["todos", "entradas", "saidas"];

/** Os filtros da URL, conferidos (valor estranho volta ao padrão). */
export function lerFiltrosDaMovimentacao(sp: {
  mov_sit?: string;
  mov_tipo?: string;
  q?: string;
  pag?: string;
  por?: string;
}): FiltrosDaMovimentacao {
  const por = Number(sp.por);
  const pagina = Math.floor(Number(sp.pag));
  return {
    situacao: SITUACOES.includes(sp.mov_sit as FiltroDeSituacao) ? (sp.mov_sit as FiltroDeSituacao) : "todas",
    tipo: TIPOS.includes(sp.mov_tipo as FiltroDeTipo) ? (sp.mov_tipo as FiltroDeTipo) : "todos",
    busca: (sp.q ?? "").slice(0, 100),
    pagina: Number.isFinite(pagina) && pagina > 1 ? pagina : 1,
    porPagina: (OPCOES_POR_PAGINA as readonly number[]).includes(por) ? por : POR_PAGINA,
  };
}

type LinhaDoBanco = {
  chave: string;
  data: string;
  situacao: SituacaoDaLinha;
  natureza: "entrada" | "saida";
  valor: number | string;
  saldo: number | string;
  saldo_realizado: number | string;
  avulsa_id: string | null;
  desembolso_id: string | null;
  descricao: string | null;
  contraparte: string | null;
  job: string | null;
  tipo_nome: string | null;
  subtipo_nome: string | null;
  empresa: string | null;
  regional: string | null;
  rateada: boolean;
  conta_do_previsto: "padrao" | "financeiro" | null;
  conciliado_como: "extrato" | "manual" | null;
  conciliado_por: string | null;
  estornada: boolean;
};

type Resposta = {
  saldo_anterior: number | string;
  atrasados_antes: number | string;
  previstos_antes: number | string;
  entradas_realizadas: number | string;
  saidas_realizadas: number | string;
  entradas_previstas: number | string;
  saidas_previstas: number | string;
  contagem: Record<FiltroDeSituacao, number>;
  total: number;
  linhas: LinhaDoBanco[];
};

export type DadosDaMovimentacao = {
  linhas: LinhaDaMovimentacao[];
  resumo: ResumoDaMovimentacao;
  /** O nome das contas padrão do previsto (o diálogo de trocar a conta). */
  padrao: { entrada: string | null; saida: string | null };
  erro: string | null;
};

export async function carregarMovimentacao(
  supabase: SupabaseClient,
  args: { tenantId: string; contaId: string; dataDe: string; dataAte: string; filtros: FiltrosDaMovimentacao },
): Promise<DadosDaMovimentacao> {
  const { filtros } = args;
  const [{ data, error }, { data: padrao }] = await Promise.all([
    supabase.rpc("movimentacao_da_conta", {
      p_conta_id: args.contaId,
      p_de: args.dataDe,
      p_ate: args.dataAte,
      p_situacao: filtros.situacao,
      p_tipo: filtros.tipo,
      p_busca: filtros.busca || null,
      p_limite: filtros.porPagina,
      p_offset: (filtros.pagina - 1) * filtros.porPagina,
    }),
    supabase
      .from("movimentacao_contas_padrao")
      .select("entrada:contas_bancarias!conta_entrada_id(nome), saida:contas_bancarias!conta_saida_id(nome)")
      .eq("tenant_id", args.tenantId)
      .maybeSingle(),
  ]);

  const p = padrao as unknown as { entrada: { nome: string } | null; saida: { nome: string } | null } | null;
  const nomesDoPadrao = { entrada: p?.entrada?.nome ?? null, saida: p?.saida?.nome ?? null };

  if (error || !data) {
    if (error) console.error("[conciliacao.movimentacao]", error.message);
    return {
      linhas: [],
      resumo: resumoVazio(),
      padrao: nomesDoPadrao,
      erro: "Não foi possível ler a movimentação da conta. Recarregue a página.",
    };
  }

  const r = data as Resposta;
  const cancelaveis = await baixasCancelaveis(supabase, r.linhas);
  return {
    linhas: r.linhas.map((l) => paraLinha(l, cancelaveis)),
    resumo: {
      saldoAnterior: Number(r.saldo_anterior),
      atrasadosAntes: Number(r.atrasados_antes),
      previstosAntes: Number(r.previstos_antes),
      entradasRealizadas: Number(r.entradas_realizadas),
      saidasRealizadas: Number(r.saidas_realizadas),
      entradasPrevistas: Number(r.entradas_previstas),
      saidasPrevistas: Number(r.saidas_previstas),
      contagem: r.contagem,
      total: r.total,
    },
    padrao: nomesDoPadrao,
    erro: null,
  };
}

/**
 * Os lançamentos "a conciliar" da página cuja baixa se cancela na própria
 * linha (proposta B8): a origem decide (`cancelamentoDoLancamento`). Uma
 * leitura só, pelas chaves da página (até 100), depois da função da aba.
 */
async function baixasCancelaveis(supabase: SupabaseClient, linhas: LinhaDoBanco[]): Promise<Set<string>> {
  const ids = linhas
    .filter((l) => l.situacao === "a_conciliar" && !l.estornada && l.chave.startsWith("lancamento:"))
    .map((l) => l.chave.slice("lancamento:".length));
  if (ids.length === 0) return new Set();
  const { data, error } = await supabase.from("lancamentos_financeiros").select(SELECT_DO_CANCELAMENTO).in("id", ids);
  if (error) {
    // Sem a leitura, a linha fica sem o botão: o cancelamento continua nas
    // telas de cada documento.
    console.error("[conciliacao.movimentacao.cancelaveis]", error.message);
    return new Set();
  }
  return new Set(
    ((data ?? []) as Array<LancamentoParaCancelar & { extrato_linha_id: string | null }>)
      .filter((l) => !l.extrato_linha_id && cancelamentoDoLancamento(l) !== null)
      .map((l) => `lancamento:${l.id}`),
  );
}

function paraLinha(l: LinhaDoBanco, cancelaveis: Set<string>): LinhaDaMovimentacao {
  const valor = Number(l.valor);
  const subtipo = l.subtipo_nome ?? "";
  const tipo = l.tipo_nome ?? "";
  const previsto = l.situacao === "previsto" || l.situacao === "atrasado";
  return {
    chave: l.chave,
    data: l.data,
    situacao: l.situacao,
    credito: l.natureza === "entrada" ? valor : 0,
    debito: l.natureza === "saida" ? valor : 0,
    saldo: Number(l.saldo),
    saldoRealizado: Number(l.saldo_realizado),
    editar: edicaoDaLinha(l),
    descricao: l.descricao ?? "",
    contraparte: l.contraparte,
    job: l.job,
    // Sem centro no título: a baixa escolhe (como na aba Títulos).
    centro: subtipo || tipo || (previsto ? "Definir na baixa" : "—"),
    centroCompleto: tipo && subtipo ? `${tipo} · ${subtipo}` : tipo || subtipo || (previsto ? "Definir na baixa" : "—"),
    tri: trimestreDe(l.data),
    empresa: l.empresa,
    // O rateio entre regionais é "TD" (decisão 195).
    reg: l.rateada ? "TD" : l.regional ? siglaDaRegional(l.regional) : null,
    contaDoPrevisto: previsto ? (l.conta_do_previsto ?? "padrao") : null,
    conciliadoComo: l.conciliado_como,
    conciliadoPor: l.conciliado_por,
    estornada: l.estornada,
    cancelavel: cancelaveis.has(l.chave),
  };
}

/** O botão do fim da linha. No previsto, a avulsa (também a de
 *  recorrência) abre direto a edição (o lápis) e o desembolso abre a tela
 *  dele; o realizado (já baixado, não se edita) e o resto abrem o detalhe,
 *  o mesmo ⓘ do Extrato (chaves de `carregarDetalhesDoTitulo`). Decisão 356. */
function edicaoDaLinha(l: LinhaDoBanco): EdicaoDaLinha | null {
  const i = l.chave.indexOf(":");
  const origem = l.chave.slice(0, i);
  const id = l.chave.slice(i + 1);
  const recebimento = l.natureza === "entrada";
  if (origem !== "lancamento" && l.avulsa_id) return { tipo: "avulsa", id: l.avulsa_id };
  if (origem !== "lancamento" && l.desembolso_id) return { tipo: "desembolso", id: l.desembolso_id };
  switch (origem) {
    case "lancamento":
      return { tipo: "detalhe", chave: `lancamento|${id}`, recebimento };
    case "pp":
      return { tipo: "detalhe", chave: `pagar|pp|${id}`, recebimento };
    case "titulo":
      return { tipo: "detalhe", chave: `receber|nf|${id}`, recebimento };
    case "fatura_cartao":
    case "pp_devolucao_verba":
      return { tipo: "detalhe", chave: `pagar|${origem}|${id}`, recebimento };
    default:
      return null;
  }
}

function resumoVazio(): ResumoDaMovimentacao {
  return {
    saldoAnterior: 0,
    atrasadosAntes: 0,
    previstosAntes: 0,
    entradasRealizadas: 0,
    saidasRealizadas: 0,
    entradasPrevistas: 0,
    saidasPrevistas: 0,
    contagem: { todas: 0, conciliado: 0, a_conciliar: 0, previsto: 0, atrasado: 0 },
    total: 0,
  };
}
