import type { SupabaseClient } from "@supabase/supabase-js";
import { siglaDaRegional, trimestreDe } from "@/lib/financeiro/planilha-de-titulos";
import {
  OPCOES_POR_PAGINA,
  POR_PAGINA,
  type FiltroDeSituacao,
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
  return {
    linhas: r.linhas.map(paraLinha),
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

function paraLinha(l: LinhaDoBanco): LinhaDaMovimentacao {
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
  };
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
