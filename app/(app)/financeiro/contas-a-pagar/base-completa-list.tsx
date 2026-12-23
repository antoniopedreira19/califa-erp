"use client";

/**
 * Aba "Base Completa" de Contas a Pagar (decisão 355): todos os lançamentos a
 * pagar, de todos os status, numa base só, para consultar e exportar.
 *
 * Uma linha por parcela: PP (em avaliação, aprovada, paga, rejeitada,
 * cancelada), avulso, People, recorrência, desembolso, estorno de verba e
 * fatura de cartão, no cartão ou não. Fica de fora só a PP que nunca foi
 * enviada ao financeiro (ainda está no job).
 *
 * Só consulta: dar baixa, editar data e reverter continuam em Títulos a Pagar
 * e na aba de origem. As colunas e os filtros são as visões da decisão 328,
 * com visões próprias (`TELA_BASE`).
 */

import * as React from "react";
import { Loader2, Search } from "lucide-react";
import { carregarParteDaBase } from "./actions-base-completa";
import type { ParteDaBase } from "./dados-da-base";
import { cn } from "@/lib/utils";
import { formatBRL } from "@/lib/format";
import { BarraDosFiltrosDeColuna, useFiltrosDeColuna, type ColunaFiltravel } from "@/components/ui/filtro-de-coluna";
import { PlanilhaDeTitulos } from "@/components/financeiro/planilha-de-titulos/planilha";
import { colunasFiltraveis } from "@/components/financeiro/planilha-de-titulos/colunas";
import { celulaData, celulaTexto, celulaValor, passaNaColuna } from "@/lib/calculos/filtro-de-coluna";
import { BotaoDetalhes } from "@/components/financeiro/detalhes-do-titulo/botao-detalhes";
import { ExportarXlsxDialog } from "@/components/financeiro/exportar-xlsx-dialog";
import { PaginacaoDaLista, usePaginacao, type PorPagina } from "@/components/financeiro/paginacao-da-lista";
import { EXTRAS_VAZIOS, type ExtrasDaPlanilha } from "@/lib/data/planilha-de-titulos";
import type { ConfigDaVisao, FiltrosDaVisao } from "@/lib/validations/visao-do-grid";
import type { ContaBancaria, PlanoContaSubtipo, PlanoContaTipo } from "@/lib/types";
import type { CartaoOption } from "@/components/financeiro/forma-pagamento-field";
import { linhaAPagar, prepararContexto, type Linha } from "../conciliacao/linhas-da-aba";
import type { TituloRow } from "./titulos-pagar-list";
import type { VisoesSalvas } from "./visao/carregar";
import { useVisoes } from "./visao/use-visoes";
import { BarraDaVisao, type PedidoDeNome } from "./visao/barra";
import { PainelDaVisao, type AbaDoPainel } from "./visao/painel";
import {
  TELA_BASE,
  campo,
  casaNaBase,
  filtrosEmTexto,
  mostrar,
  normalizar,
  passaNosFiltros,
  situacaoNaBase,
  tituloDe,
  totaisDaBase,
} from "./visao/modelo";

const SITUACOES: Array<{ status: FiltrosDaVisao["status"]; rotulo: string }> = [
  { status: "todos", rotulo: "Tudo" },
  { status: "em_avaliacao", rotulo: "Em avaliação" },
  { status: "a_pagar", rotulo: "A pagar" },
  { status: "pago", rotulo: "Pagos" },
  { status: "recusados", rotulo: "Rejeitados e cancelados" },
];

const ORIGENS: Array<{ origem: FiltrosDaVisao["origem"]; rotulo: string }> = [
  { origem: "todas", rotulo: "Todas as origens" },
  { origem: "pp", rotulo: "PPs" },
  { origem: "avulso", rotulo: "Avulsos" },
  { origem: "folha", rotulo: "People" },
  { origem: "recorrencia", rotulo: "Recorrências" },
  { origem: "desembolso", rotulo: "Desembolsos" },
  { origem: "pp_devolucao_verba", rotulo: "Estornos de verba" },
  { origem: "fatura_cartao", rotulo: "Faturas de cartão" },
];

function formatMoney(n: number): string {
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** O funil dos títulos: todas as colunas da Base são campos do catálogo. */
function colunasDoFunil(chaves: string[], hoje: string): ColunaFiltravel<Linha>[] {
  const daPlanilha = colunasFiltraveis({ contaId: null, hoje, rotuloContraparte: "Fornecedor", status: true, vencimento: true }) as ColunaFiltravel<Linha>[];
  return chaves.flatMap((chave): ColunaFiltravel<Linha>[] => {
    const c = campo(chave);
    if (c.daPlanilha) return daPlanilha.filter((x) => x.chave === chave);
    const numero = c.tipo === "valor" || c.tipo === "numero";
    return [
      {
        chave,
        rotulo: c.rotulo,
        tipo: c.tipo === "data" || c.tipo === "valor" ? c.tipo : "texto",
        faixa: c.tipo === "valor",
        alinhar: numero ? "right" : "left",
        celula: (l) => {
          const v = c.ler(l, hoje);
          if (c.tipo === "data") return celulaData(v as string | null);
          if (c.tipo === "valor") return celulaValor(v as number | null, formatMoney);
          return celulaTexto(v === null ? null : String(v), typeof v === "number" ? v : undefined);
        },
      },
    ];
  });
}

interface Props {
  /** As empresas do seletor do cabeçalho; vazio = todas. */
  empresaIds: string[];
  hoje: string;
  nomesDasEmpresas: Record<string, string>;
  tipos: PlanoContaTipo[];
  subtipos: PlanoContaSubtipo[];
  contas: ContaBancaria[];
  cartoes: CartaoOption[];
  visoesSalvas: VisoesSalvas;
  /** O seletor de empresas do cabeçalho em texto, para o resumo da exportação. */
  empresasDoFiltro: string;
}

/**
 * A aba busca os lançamentos quando monta (só na primeira abertura, ver
 * `ContasPagarTabs`): antes disso, a página não carrega nada da Base.
 */
export function BaseCompletaList(props: Props) {
  const [dados, setDados] = React.useState<{ titulos: TituloRow[]; extras: ExtrasDaPlanilha } | null>(null);
  const [progresso, setProgresso] = React.useState<{ lidos: number; previsto: number | null }>({ lidos: 0, previsto: null });
  const [erro, setErro] = React.useState<string | null>(null);
  const [tentativa, setTentativa] = React.useState(0);
  const chave = props.empresaIds.join(",");
  React.useEffect(() => {
    let vivo = true;
    setErro(null);
    setDados(null);
    setProgresso({ lidos: 0, previsto: null });
    (async () => {
      const empresas = chave ? chave.split(",") : [];
      const titulos: TituloRow[] = [];
      const extras: ExtrasDaPlanilha = { ...EXTRAS_VAZIOS };
      let previsto: number | null = null;
      let falhou: string | null = null;
      const juntar = (r: { titulos: TituloRow[]; extras: ExtrasDaPlanilha }) => {
        titulos.push(...r.titulos);
        for (const k of Object.keys(extras) as Array<keyof ExtrasDaPlanilha>) {
          (extras as unknown as Record<string, object>)[k] = { ...extras[k], ...r.extras[k] };
        }
        setProgresso({ lidos: titulos.length, previsto });
      };
      // Em partes: a base inteira passa do limite de resposta da Vercel. A
      // primeira diz quais faltam, e elas vêm de 4 em 4.
      const primeira = await carregarParteDaBase(empresas, { fonte: "outros", pagina: 0 });
      if (!vivo) return;
      if (!primeira.ok) {
        setErro(primeira.message);
        return;
      }
      previsto = primeira.previsto;
      juntar(primeira);
      const fila: ParteDaBase[] = [...primeira.partes];
      const trabalhador = async () => {
        for (let parte = fila.shift(); parte && vivo && !falhou; parte = fila.shift()) {
          const r = await carregarParteDaBase(empresas, parte);
          if (!vivo) return;
          if (!r.ok) falhou = r.message;
          else juntar(r);
        }
      };
      await Promise.all(Array.from({ length: 4 }, trabalhador));
      if (!vivo) return;
      if (falhou) setErro(falhou);
      else setDados({ titulos, extras });
    })().catch(() => vivo && setErro("Não foi possível falar com o servidor. Confira a conexão e tente de novo."));
    return () => {
      vivo = false;
    };
  }, [chave, tentativa]);

  if (erro) {
    return (
      <div className="rounded-xl border border-border bg-card px-6 py-10 text-center text-sm">
        <p className="text-california-red">{erro}</p>
        <button type="button" onClick={() => setTentativa((n) => n + 1)} className="mt-3 rounded-lg border border-border bg-white px-4 py-2 text-sm font-semibold hover:bg-accent">
          Tentar de novo
        </button>
      </div>
    );
  }
  if (!dados) {
    const { lidos, previsto } = progresso;
    const pct = previsto ? Math.min(100, Math.round((lidos / previsto) * 100)) : 0;
    return (
      <div role="status" className="space-y-3 rounded-xl border border-border bg-card px-6 py-12 text-center text-sm text-muted-foreground">
        <p className="inline-flex items-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin" />
          {previsto
            ? `Carregando ${lidos.toLocaleString("pt-BR")} de ${previsto.toLocaleString("pt-BR")} lançamentos…`
            : "Carregando todos os lançamentos…"}
        </p>
        <div className="mx-auto h-1.5 w-64 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-california-red transition-[width]" style={{ width: `${pct}%` }} />
        </div>
      </div>
    );
  }
  return <Base {...props} titulos={dados.titulos} extras={dados.extras} />;
}

function Base({
  titulos,
  hoje,
  nomesDasEmpresas,
  extras,
  tipos,
  subtipos,
  contas,
  cartoes,
  visoesSalvas,
  empresasDoFiltro,
}: Props & { titulos: TituloRow[]; extras: ExtrasDaPlanilha }) {
  const v = useVisoes(TELA_BASE, visoesSalvas, false);
  const { config } = v;
  const filtros = config.filtros;
  const mudarFiltros = (muda: (f: FiltrosDaVisao) => FiltrosDaVisao) => v.mudar((c) => ({ ...c, filtros: muda(c.filtros) }));
  const [painel, setPainel] = React.useState<AbaDoPainel | null>(null);
  const [pedidoDeNome, setPedidoDeNome] = React.useState<PedidoDeNome>(null);
  const [busca, setBusca] = React.useState("");
  const [toast, setToast] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const contexto = React.useMemo(
    () => prepararContexto({ hoje, empresas: nomesDasEmpresas, tipos, subtipos, cartoes, contas, centroDoImposto: {}, extras }),
    [hoje, nomesDasEmpresas, tipos, subtipos, cartoes, contas, extras],
  );
  // Rejeitado e cancelado não vencem: a linha vai como cancelada, sem o
  // "venceu há X dias" (o pedido em avaliação vence, e mostra).
  const todasAsLinhas = React.useMemo(
    () =>
      titulos.map((r): Linha => {
        const l = linhaAPagar(r, contexto);
        const s = situacaoNaBase(r);
        return s === "rejeitado" || s === "cancelado" ? { ...l, status: "cancelado" } : l;
      }),
    [titulos, contexto],
  );

  const casaBusca = React.useCallback((l: Linha, q: string) => {
    if (!q) return true;
    const t = tituloDe(l);
    return [l.descricao, l.contraparte, t.job_codigo, t.job_nome, t.origem_label, t.visao.documento, t.nf_numero]
      .some((x) => x && normalizar(x).includes(q));
  }, []);
  const q = normalizar(busca.trim());
  /** O que passa em tudo, menos no botão que se está contando. */
  const passaMenos = React.useCallback(
    (l: Linha, f: FiltrosDaVisao, sem: "status" | "origem" | null) =>
      (sem === "status" || casaNaBase(tituloDe(l), f.status)) &&
      (sem === "origem" || f.origem === "todas" || tituloDe(l).origem === f.origem) &&
      passaNosFiltros(l, f, hoje) &&
      casaBusca(l, q),
    [hoje, casaBusca, q],
  );
  const doTopo = React.useMemo(
    () =>
      todasAsLinhas
        .filter((l) => passaMenos(l, filtros, null))
        // A mais recente primeiro: o vencimento (ou a prevista) de trás para a frente.
        .sort((a, b) => (b.vencimento ?? b.dataPrevista ?? "").localeCompare(a.vencimento ?? a.dataPrevista ?? "")),
    [todasAsLinhas, filtros, passaMenos],
  );
  const contagem = React.useMemo(() => {
    const situacao = Object.fromEntries(SITUACOES.map((s) => [s.status, 0])) as Record<string, number>;
    const origem = Object.fromEntries(ORIGENS.map((o) => [o.origem, 0])) as Record<string, number>;
    for (const l of todasAsLinhas) {
      if (passaMenos(l, filtros, "status")) for (const s of SITUACOES) if (casaNaBase(tituloDe(l), s.status)) situacao[s.status]++;
      if (passaMenos(l, filtros, "origem")) {
        origem.todas++;
        origem[tituloDe(l).origem] = (origem[tituloDe(l).origem] ?? 0) + 1;
      }
    }
    return { situacao, origem };
  }, [todasAsLinhas, filtros, passaMenos]);

  const colunasDaVisao = config.colunas;
  const colunasDoFiltro = React.useMemo(() => colunasDoFunil(colunasDaVisao, hoje), [colunasDaVisao, hoje]);
  const colunasDaPlanilha = React.useMemo(
    () => ({
      soConsulta: true,
      colunas: colunasDaVisao.map((chave) => {
        const c = campo(chave);
        const numero = c.tipo === "valor" || c.tipo === "numero";
        return {
          chave,
          largura: c.largura,
          texto: c.daPlanilha
            ? null
            : { de: (l: Linha) => mostrar(c, l, hoje), direita: numero, mono: numero || c.tipo === "data", selo: c.selo },
        };
      }),
    }),
    [colunasDaVisao, hoje],
  );
  const colunas = useFiltrosDeColuna<Linha>(doTopo, colunasDoFiltro, {
    controlado: { funil: config.funil, mudar: (muda) => v.mudar((c) => ({ ...c, funil: muda(c.funil) })) },
  });
  const filtrados = colunas.visiveis;
  const titulosFiltrados = React.useMemo(() => filtrados.map(tituloDe), [filtrados]);
  const totais = React.useMemo(() => totaisDaBase(titulosFiltrados), [titulosFiltrados]);

  const { porPagina } = config;
  const paginacao = usePaginacao(
    filtrados.length,
    porPagina,
    JSON.stringify([v.ativa.id, filtros, q, colunas.emTexto, porPagina, empresasDoFiltro]),
  );
  const daPagina = React.useMemo(() => filtrados.slice(paginacao.inicio, paginacao.fim), [filtrados, paginacao.inicio, paginacao.fim]);

  function contarNaVisao(c: ConfigDaVisao): number {
    const funil = colunasDoFunil(Object.keys(c.funil.filtros), hoje);
    return todasAsLinhas.filter(
      (l) =>
        casaNaBase(tituloDe(l), c.filtros.status) &&
        (c.filtros.origem === "todas" || tituloDe(l).origem === c.filtros.origem) &&
        passaNosFiltros(l, c.filtros, hoje) &&
        funil.every((k) => {
          const cel = k.celula(l);
          return passaNaColuna(Array.isArray(cel) ? cel : [cel], c.funil.filtros[k.chave], !!k.faixa);
        }),
    ).length;
  }

  const filtrosDaExportacao = [
    { rotulo: "Empresa", valor: empresasDoFiltro },
    { rotulo: "Aba", valor: "Base Completa" },
    { rotulo: "Visão", valor: `${v.ativa.nome}${v.alterada(v.ativa.id) ? " (com alterações não salvas)" : ""}` },
    { rotulo: "Situação", valor: SITUACOES.find((s) => s.status === filtros.status)?.rotulo ?? "Tudo" },
    { rotulo: "Origem", valor: ORIGENS.find((o) => o.origem === filtros.origem)?.rotulo ?? "Todas as origens" },
    { rotulo: "Busca", valor: busca.trim() ? `“${busca.trim()}”` : "Nenhuma" },
    ...filtrosEmTexto(filtros).map((f) => ({ rotulo: f.rotulo, valor: f.valor })),
    ...colunas.emTexto.filtros.map((f) => ({ rotulo: `Coluna ${f.rotulo}`, valor: f.valor })),
  ];

  async function exportar() {
    const mod = await import("./_exportar-base-completa-xlsx");
    const { arquivo, nome } = await mod.montarPlanilhaDaBase({ linhas: filtrados, hoje, filtros: filtrosDaExportacao });
    mod.baixarArquivo(arquivo, nome);
    setToast(`Planilha exportada: ${nome}`);
  }

  return (
    <div className="space-y-4">
      <BarraDaVisao v={v} contar={contarNaVisao} onPainel={setPainel} pedido={pedidoDeNome} onPedido={setPedidoDeNome} aviso={setToast} />
      <PainelDaVisao
        tela={TELA_BASE}
        aba={painel}
        onAba={setPainel}
        onFechar={() => setPainel(null)}
        visao={v.ativa}
        config={config}
        linhas={todasAsLinhas}
        hoje={hoje}
        onAplicar={(c) => {
          v.mudar(() => c);
          setPainel(null);
        }}
        onSalvar={async (c) => {
          v.mudar(() => c);
          setPainel(null);
          if (v.ativa.sistema) {
            setPedidoDeNome({ acao: "salvar_como", config: c });
            return;
          }
          const erro = await v.salvar(c);
          setToast(erro ?? `Visão “${v.ativa.nome}” salva.`);
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Situação</span>
          {SITUACOES.map((s) => (
            <Botao key={s.status} ativo={filtros.status === s.status} onClick={() => mudarFiltros((f) => ({ ...f, status: s.status }))}>
              {s.rotulo} <span className="ml-1 opacity-70">{contagem.situacao[s.status]}</span>
            </Botao>
          ))}
        </div>
        <ExportarXlsxDialog
          relatorio="Base Completa de Contas a Pagar"
          conteudo="Cada lançamento vem com todas as colunas da Base, mesmo as que a sua visão esconde."
          totalFiltrados={filtrados.length}
          totalMarcados={0}
          filtros={filtrosDaExportacao}
          onExportar={exportar}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[240px] max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por título, documento, fornecedor ou job..."
            className="w-full rounded-lg border border-border bg-white py-2 pl-9 pr-3 text-sm focus:border-california-red focus:outline-none"
          />
        </div>
        {ORIGENS.map((o) => (
          <Botao key={o.origem} miudo ativo={filtros.origem === o.origem} onClick={() => mudarFiltros((f) => ({ ...f, origem: o.origem }))}>
            {o.rotulo} <span className="ml-1 opacity-70">{contagem.origem[o.origem] ?? 0}</span>
          </Botao>
        ))}
      </div>

      {colunas.ativo && (
        <BarraDosFiltrosDeColuna visiveis={colunas.visiveis.length} total={colunas.total} singular="lançamento" plural="lançamentos" onLimpar={colunas.limpar} />
      )}

      <PlanilhaDeTitulos<Linha>
        visao={colunasDaPlanilha}
        somenteLeitura
        linhas={daPagina}
        contaId={null}
        hoje={hoje}
        colunaStatus
        colunaVencimento
        titulo={(chave) => colunas.titulo(chave)}
        cabecalhoDaSelecao={null}
        caixa={() => null}
        onBaixar={() => {}}
        onEditarData={() => {}}
        onVerBaixas={() => {}}
        detalhes={(l) => (
          <BotaoDetalhes
            chave={l.chave}
            titulo={l.descricao}
            recebimento={l.entra}
            job={l.job}
            vencimentoDiferente={l.vencimento && l.vencimento !== l.dataPrevista ? l.vencimento : null}
            retencoes={l.valor.retencoes}
            rateio={l.rateio}
            acoes={[]}
          />
        )}
        vazio={todasAsLinhas.length === 0 ? "Nenhum lançamento a pagar." : "Nenhum lançamento com esses filtros."}
      />

      <PaginacaoDaLista
        total={filtrados.length}
        pagina={paginacao.pagina}
        totalPaginas={paginacao.totalPaginas}
        inicio={paginacao.inicio}
        fim={paginacao.fim}
        porPagina={porPagina}
        onPorPagina={(n: PorPagina) => v.mudar((c) => ({ ...c, porPagina: n }))}
        onIrPara={paginacao.irPara}
        singular="lançamento"
        plural="lançamentos"
      />

      <div className="grid grid-cols-5 divide-x divide-border rounded-xl border border-border bg-card">
        {(
          [
            [`Total · ${filtrados.length} ${filtrados.length === 1 ? "lançamento" : "lançamentos"}`, totais.total, "text-foreground"],
            ["Pago", totais.pago, "text-emerald-700"],
            ["A pagar", totais.aPagar, "text-california-red"],
            ["Em avaliação", totais.emAvaliacao, "text-sky-700"],
            ["Rejeitado ou cancelado", totais.recusado, "text-muted-foreground"],
          ] as const
        ).map(([rotulo, valor, cor]) => (
          <div key={rotulo} className="px-5 py-3">
            <p className="text-xs text-muted-foreground">{rotulo}</p>
            <p className={cn("mt-0.5 font-mono text-[15px] font-semibold", cor)}>
              {valor < 0 ? `−${formatBRL(-valor)}` : formatBRL(valor)}
            </p>
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Só consulta. Baixa, data e reversão ficam em Títulos a Pagar e na aba de origem. O item pago no cartão
        aparece na lista, mas fica fora dos totais: quem sai da conta é a fatura.
      </p>

      {toast && (
        <div role="status" className="fixed bottom-6 right-6 z-50 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900 shadow-elevated">
          {toast}
        </div>
      )}
    </div>
  );
}

function Botao({ ativo, miudo, onClick, children }: { ativo: boolean; miudo?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={ativo}
      onClick={onClick}
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full border font-semibold transition-colors",
        miudo ? "px-2.5 py-1 text-[11px]" : "px-3 py-1 text-xs",
        ativo ? "border-california-red bg-california-red text-white" : "border-border bg-white text-foreground hover:border-california-red/40",
      )}
    >
      {children}
    </button>
  );
}
