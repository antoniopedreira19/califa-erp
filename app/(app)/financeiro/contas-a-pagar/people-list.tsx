"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ArrowUpDown, CheckCircle2, ChevronDown, ChevronRight, Download, FileSpreadsheet, Loader2, Search, XCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  BarraDosFiltrosDeColuna,
  useFiltrosDeColuna,
  type ColunaFiltravel,
  type Funil,
} from "@/components/ui/filtro-de-coluna";
import { celulaTexto, celulaValor } from "@/lib/calculos/filtro-de-coluna";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { FolhaOrigem, PeopleAprovarItem, TipoContratacao } from "@/lib/types";
import { tipoContratacaoLabel } from "@/lib/types";
import type { ColaboradorPagamento } from "@/lib/financeiro/colaboradores-pagamento";
import { precisaConferirCnpj } from "@/lib/nf/emissor-da-nf";
import { RevisarFolhaDrawer } from "./revisar-folha-drawer";
import { aprovarLinhasFolhaEmLote } from "./actions-folhas";
import type { FolhaLinhaFinanceiro } from "./people-list-types";
import {
  PaginacaoDaLista,
  POR_PAGINA_PADRAO,
  usePaginacao,
  type PorPagina,
} from "@/components/financeiro/paginacao-da-lista";

// Valor ordena pelo funil do título (Competência e Valor, abaixo).
type OrdenacaoColuna = "nome" | null;
type OrdenacaoDirecao = "asc" | "desc";

// Sentinel usado no Select pra representar "sem filtro" — Radix Select nao
// aceita SelectItem value="" (crasha).
const SEM_FILTRO = "__sem_filtro__";

const ESCOPO_OPCOES: {
  valor: PeopleAprovarItem["escopo_tipo"];
  label: string;
}[] = [
  { valor: "folha_mensal", label: "Folha" },
  { valor: "ferias_usufruto", label: "Férias" },
  { valor: "ferias_abono", label: "Abono" },
  { valor: "decimo_terceiro_p1", label: "13º 1ª parcela" },
  { valor: "decimo_terceiro_p2", label: "13º 2ª parcela" },
  { valor: "decimo_terceiro_adiantamento", label: "13º adiantamento" },
  { valor: "rescisao", label: "Rescisão" },
  { valor: "bonus", label: "Bônus" },
];

// Filtro de contratação agrupado por categoria exibida ao usuário.
// "Híbrido" = clt_recibo.
type CategoriaContratacao = "pj" | "clt" | "hibrido";
const CONTRATACAO_OPCOES: { valor: CategoriaContratacao; label: string }[] = [
  { valor: "pj", label: "PJ" },
  { valor: "clt", label: "CLT" },
  { valor: "hibrido", label: "Híbrido" },
];
function categoriaContratacao(tipo: TipoContratacao): CategoriaContratacao {
  if (tipo === "clt_recibo") return "hibrido";
  if (tipo === "pj" || tipo === "mei") return "pj";
  return "clt"; // clt, estagio, socio
}

// Para híbrido (clt_recibo), quando a origem é conhecida (linha simples ou
// filha de grupo), diferencia "Híbrido · CLT" (parte CLT da contabilidade) de
// "Híbrido · PJ" (parte recibo gerada pela California). Sem origem, usa só
// "Híbrido" (linha pai do grupo, que agrega as duas partes). Para os demais
// tipos, delega pro label canônico em lib/types.
function labelContratacaoLocal(
  tipo: TipoContratacao,
  origem?: FolhaOrigem | null,
): string {
  if (tipo !== "clt_recibo") return tipoContratacaoLabel(tipo);
  if (origem === "contabilidade") return "Híbrido · CLT";
  if (origem === "california") return "Híbrido · PJ";
  return tipoContratacaoLabel(tipo);
}

const NOMES_MES = [
  "Jan", "Fev", "Mar", "Abr", "Mai", "Jun",
  "Jul", "Ago", "Set", "Out", "Nov", "Dez",
];

// ---------------------------------------------------------------------------
// Helpers de badge
// ---------------------------------------------------------------------------

// Decisão 14/12/2026: a aba People e a aba Títulos usam o MESMO vocabulário
// de 5 badges (SALÁRIO/13°/FÉRIAS/ABONO/RESCISÃO). Antes, People tinha
// "Folha" azul, "Férias" verde, "Abono" amarelo, "13º P1/P2/Adiantamento"
// roxo, "Rescisão" vermelho — o financeiro trocava de aba na mesma tela e
// via rótulos e cores diferentes pro mesmo título.
type BadgeVariant = "rosa" | "ceu" | "verde" | "indigo" | "vermelho" | "amarelo";

function badgeVariantParaEscopo(
  escopo: PeopleAprovarItem["escopo_tipo"],
): BadgeVariant {
  switch (escopo) {
    case "folha_mensal":       return "rosa";
    case "ferias_usufruto":    return "verde";
    case "ferias_abono":       return "indigo";
    case "decimo_terceiro_p1": return "ceu";
    case "decimo_terceiro_p2": return "ceu";
    case "decimo_terceiro_adiantamento": return "ceu";
    case "rescisao":           return "vermelho";
    case "bonus":              return "amarelo";
  }
}

function labelEscopoTipo(escopo: PeopleAprovarItem["escopo_tipo"]): string {
  switch (escopo) {
    case "folha_mensal":       return "SALÁRIO";
    case "ferias_usufruto":    return "FÉRIAS";
    case "ferias_abono":       return "ABONO";
    case "decimo_terceiro_p1": return "13°";
    case "decimo_terceiro_p2": return "13°";
    case "decimo_terceiro_adiantamento": return "13°";
    case "rescisao":           return "RESCISÃO";
    case "bonus":              return "BÔNUS";
  }
}

function BadgeTipo({
  variante,
  texto,
}: {
  variante: BadgeVariant;
  texto: string;
}) {
  const cls: Record<BadgeVariant, string> = {
    rosa:     "bg-rose-100 text-rose-800",
    ceu:      "bg-sky-100 text-sky-800",
    verde:    "bg-emerald-100 text-emerald-800",
    indigo:   "bg-indigo-100 text-indigo-800",
    vermelho: "bg-red-100 text-red-800",
    amarelo:  "bg-amber-100 text-amber-800",
  };
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${cls[variante]}`}
    >
      {texto}
    </span>
  );
}

function BadgeContratacao({
  tipo,
  origem,
}: {
  tipo: TipoContratacao;
  origem?: FolhaOrigem | null;
}) {
  // CLT puro e parte CLT do híbrido (origem contabilidade) usam a cor âmbar
  // pra ficar visualmente ligadas. PJ/MEI e parte PJ do híbrido usam cinza.
  const amarelo =
    tipo === "clt" ||
    tipo === "estagio" ||
    (tipo === "clt_recibo" && origem === "contabilidade");
  return (
    <span
      className={`inline-flex items-center rounded-full border px-1.5 py-0 text-[10px] font-semibold ${
        amarelo
          ? "border-amber-200 bg-amber-50 text-amber-800"
          : "border-border text-muted-foreground"
      }`}
    >
      {labelContratacaoLocal(tipo, origem)}
    </span>
  );
}

function BadgeNf({ anexada, qtd }: { anexada: boolean; qtd: number }) {
  if (anexada) {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">
        <CheckCircle2 className="h-3 w-3" />
        {qtd > 1 ? `${qtd} arquivos` : "Anexada"}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-california-red/10 px-2 py-0.5 text-xs font-medium text-california-red">
      <XCircle className="h-3 w-3" />
      Pendente
    </span>
  );
}

/** Os arquivos que contam para a linha. No 13º e nas férias do híbrido, as
 *  duas partes dividem o lançamento: a NF é da parte PJ. */
function arquivosDaLinha(item: PeopleAprovarItem): PeopleAprovarItem["nf_anexos"] {
  return calcularEstadoLinha(item).mostraNf ? item.nf_anexos : [];
}

/** Decisão 322: a linha que não vai no lote. Mais de um arquivo, porque cada
 *  NF é conferida; ou emissor que a IA não leu. */
function aprovaUmaAUma(item: PeopleAprovarItem): boolean {
  const arquivos = arquivosDaLinha(item);
  return arquivos.length > 1 || arquivos.some(precisaConferirCnpj);
}

function formatBRL(v: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(v);
}

// Competência e Valor filtram e ordenam pelo título da coluna, como as
// outras listas (Títulos a Pagar, Desembolsos, Recorrências). Competência
// lista os meses na ordem do calendário; Valor filtra por faixa (de / até).
const COLUNAS_DO_FUNIL: ColunaFiltravel<PeopleAprovarItem>[] = [
  {
    chave: "competencia",
    rotulo: "Competência",
    tipo: "texto",
    celula: (i) =>
      celulaTexto(
        competenciaLabel(i.competencia_ano, i.competencia_mes),
        (i.competencia_ano ?? 0) * 100 + (i.competencia_mes ?? 0),
      ),
  },
  {
    chave: "valor",
    rotulo: "Valor",
    tipo: "valor",
    faixa: true,
    alinhar: "right",
    celula: (i) => celulaValor(i.valor != null ? Number(i.valor) : 0, moedaBRL),
  },
];
const FUNIL_VAZIO: Funil = { filtros: {}, ordenacao: null };

function competenciaLabel(ano: number | null, mes: number | null): string {
  if (!ano || !mes) return "—";
  return `${NOMES_MES[mes - 1]}/${ano}`;
}

// `mostraNf` controla EXIBIÇÃO do badge na coluna NF (PJ/MEI/parte PJ).
// Nunca bloqueia a aprovação: o financeiro pode aprovar mesmo sem anexo,
// e a NF é só um aviso visual do que ainda falta. A mesma regra vale no
// server (`actions-folhas.ts`).
function calcularEstadoLinha(item: PeopleAprovarItem): {
  mostraNf: boolean;
  bloqueado: false;
} {
  const mostraNf =
    item.tipo_contratacao === "pj" ||
    item.tipo_contratacao === "mei" ||
    (item.tipo_contratacao === "clt_recibo" && item.origem === "california");
  return { mostraNf, bloqueado: false };
}

type AlocacaoItem = {
  id: string;
  empresa_id: string;
  regional_id: string;
  percentual: string;
  empresa_nome: string;
  regional_nome: string;
  usa_rateio_empresa: boolean;
};

/**
 * Colapsa a lista de alocações por empresa, respeitando o modo de rateio.
 * - Empresa em modo "rateio da empresa" (Hub): vira 1 linha "Empresa · Hub (soma%)".
 * - Empresa com regionais explícitas: continua N linhas, uma por regional.
 */
function agruparAlocacaoParaExibicao(items: AlocacaoItem[]): Array<
  | { kind: "hub"; empresa_id: string; empresa_nome: string; percentualTotal: number }
  | {
      kind: "detalhado";
      empresa_id: string;
      empresa_nome: string;
      linhas: Array<{ regional_nome: string; percentual: string }>;
    }
> {
  const porEmpresa = new Map<
    string,
    {
      empresa_id: string;
      empresa_nome: string;
      usa_rateio_empresa: boolean;
      linhas: Array<{ regional_nome: string; percentual: string }>;
      percentualTotal: number;
    }
  >();
  for (const a of items) {
    const grupo = porEmpresa.get(a.empresa_id) ?? {
      empresa_id: a.empresa_id,
      empresa_nome: a.empresa_nome,
      usa_rateio_empresa: a.usa_rateio_empresa,
      linhas: [],
      percentualTotal: 0,
    };
    grupo.linhas.push({ regional_nome: a.regional_nome, percentual: a.percentual });
    grupo.percentualTotal += Number(a.percentual) || 0;
    porEmpresa.set(a.empresa_id, grupo);
  }
  return Array.from(porEmpresa.values()).map((g) =>
    g.usa_rateio_empresa
      ? {
          kind: "hub" as const,
          empresa_id: g.empresa_id,
          empresa_nome: g.empresa_nome,
          percentualTotal: g.percentualTotal,
        }
      : {
          kind: "detalhado" as const,
          empresa_id: g.empresa_id,
          empresa_nome: g.empresa_nome,
          linhas: g.linhas,
        },
  );
}

function CelulaAlocacao({ alocacoes }: { alocacoes: AlocacaoItem[] }) {
  if (alocacoes.length === 0) {
    return <span className="text-muted-foreground/50">—</span>;
  }
  const grupos = agruparAlocacaoParaExibicao(alocacoes);
  return (
    <div className="flex flex-col gap-0.5">
      {grupos.map((g) =>
        g.kind === "hub" ? (
          <span key={g.empresa_id} className="whitespace-nowrap">
            {g.empresa_nome} · Hub
            <span className="ml-1 text-muted-foreground/70 tabular-nums">
              ({g.percentualTotal.toFixed(0)}%)
            </span>
          </span>
        ) : (
          g.linhas.map((l, idx) => (
            <span key={`${g.empresa_id}-${idx}`} className="whitespace-nowrap">
              {g.empresa_nome} · {l.regional_nome}
              <span className="ml-1 text-muted-foreground/70 tabular-nums">
                ({Number(l.percentual).toFixed(0)}%)
              </span>
            </span>
          ))
        ),
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Conversão PeopleAprovarItem → FolhaLinhaFinanceiro para o drawer
// ---------------------------------------------------------------------------

function toFolhaLinha(
  item: PeopleAprovarItem,
  colab: ColaboradorPagamento | undefined,
  alocacoes: AlocacaoItem[],
): FolhaLinhaFinanceiro {
  const fallbackColab: ColaboradorPagamento = colab ?? {
    id: item.colaborador_id,
    nome: "—",
    funcao: item.funcao ?? "—",
    tipo_contratacao: item.tipo_contratacao,
    status: "ativo",
    cpf: null,
    cnpj: null,
    razao_social: null,
    pix_tipo: null,
    pix_chave: null,
    banco_codigo: null,
    banco_nome: null,
    agencia: null,
    agencia_dv: null,
    conta: null,
    conta_dv: null,
    tipo_conta: null,
  };
  return {
    id: item.linha_id,
    competencia_ano: item.competencia_ano ?? 0,
    competencia_mes: item.competencia_mes ?? 0,
    salario_base: item.valor != null ? String(item.valor) : "0",
    status: "enviada",
    motivo_pendencia: null,
    origem: item.origem ?? "california",
    escopo_tipo: item.escopo_tipo,
    nfs: item.nf_anexos,
    desconto_beneficios: String(item.desconto_beneficios ?? "0"),
    folha_anexo_url: item.folha_anexo_url ?? null,
    rescisao_id:
      item.escopo_tipo === "rescisao" ? (item.escopo_id ?? null) : null,
    colaborador: fallbackColab,
    alocacoes,
  };
}

// ---------------------------------------------------------------------------
// Componente principal
// ---------------------------------------------------------------------------

export function PeopleList({
  items,
  colaboradores,
  alocacoesPorFolha,
  empresas,
  regionais,
}: {
  items: PeopleAprovarItem[];
  /** Objeto colaborador_id → ColaboradorPagamento (serializado do Map do servidor). */
  colaboradores: Record<string, ColaboradorPagamento>;
  /** Alocações das folhas mensais, keyed by folha_id. Férias/abono ficam vazios. */
  alocacoesPorFolha: Record<string, AlocacaoItem[]>;
  empresas: { id: string; nome_fantasia: string }[];
  regionais: { id: string; nome: string; empresa_id: string }[];
}) {
  const router = useRouter();
  const [revisandoId, setRevisandoId] = React.useState<string | null>(null);

  // Seleção em lote: Set de linha_id. Só linhas não-bloqueadas entram.
  const [selecionados, setSelecionados] = React.useState<Set<string>>(new Set());
  const [aprovando, startAprovar] = React.useTransition();
  const [exportando, setExportando] = React.useState(false);
  const [baixandoNfs, setBaixandoNfs] = React.useState(false);
  const [resumoAprovacao, setResumoAprovacao] = React.useState<string | null>(null);

  // Grupos híbridos (colab × escopo × competência com +1 parte) começam
  // recolhidos. Expandido mantém a chave do grupo no Set.
  const [expandidos, setExpandidos] = React.useState<Set<string>>(new Set());
  function alternarExpansao(chave: string) {
    setExpandidos((prev) => {
      const next = new Set(prev);
      if (next.has(chave)) next.delete(chave);
      else next.add(chave);
      return next;
    });
  }

  function alternarSelecao(linhaId: string) {
    setSelecionados((prev) => {
      const next = new Set(prev);
      if (next.has(linhaId)) next.delete(linhaId);
      else next.add(linhaId);
      return next;
    });
  }

  function selecionarVarios(linhaIds: string[], marcar: boolean) {
    setSelecionados((prev) => {
      const next = new Set(prev);
      for (const id of linhaIds) {
        if (marcar) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  // Filtros
  const [busca, setBusca] = React.useState("");
  const [filtroTipo, setFiltroTipo] = React.useState<string>("");
  const [filtroContratacao, setFiltroContratacao] = React.useState<string>("");
  const [filtroDocumento, setFiltroDocumento] = React.useState<"" | "sim" | "nao">("");
  const [filtroEmpresa, setFiltroEmpresa] = React.useState<string>("");
  const [filtroRegional, setFiltroRegional] = React.useState<string>("");

  // Ordenação
  const [ordenacao, setOrdenacao] = React.useState<{
    coluna: OrdenacaoColuna;
    direcao: OrdenacaoDirecao;
  }>({ coluna: null, direcao: "asc" });

  function alternarOrdenacao(coluna: Exclude<OrdenacaoColuna, null>) {
    setFunilEstado((a) => (a.ordenacao ? { ...a, ordenacao: null } : a));
    setOrdenacao((atual) => {
      if (atual.coluna !== coluna) return { coluna, direcao: "asc" };
      if (atual.direcao === "asc") return { coluna, direcao: "desc" };
      return { coluna: null, direcao: "asc" };
    });
  }

  // Regionais filtradas pela empresa selecionada (se houver).
  const regionaisFiltradas = React.useMemo(() => {
    if (!filtroEmpresa) return regionais;
    return regionais.filter((r) => r.empresa_id === filtroEmpresa);
  }, [regionais, filtroEmpresa]);

  // Se trocar empresa e a regional selecionada não pertencer, limpa.
  React.useEffect(() => {
    if (!filtroRegional) return;
    const existe = regionaisFiltradas.some((r) => r.id === filtroRegional);
    if (!existe) setFiltroRegional("");
  }, [filtroRegional, regionaisFiltradas]);

  const itemsDoTopo = React.useMemo(() => {
    const buscaNormalizada = busca.trim().toLowerCase();
    const filtrados = items.filter((item) => {
      if (filtroTipo && item.escopo_tipo !== filtroTipo) return false;
      if (
        filtroContratacao &&
        categoriaContratacao(item.tipo_contratacao) !== filtroContratacao
      ) {
        return false;
      }

      const alocacoes = alocacoesPorFolha[item.linha_id] ?? [];
      if (filtroEmpresa) {
        const temEmpresa = alocacoes.some(
          (a) => a.empresa_id === filtroEmpresa,
        );
        if (!temEmpresa) return false;
      }
      if (filtroRegional) {
        const temRegional = alocacoes.some(
          (a) => a.regional_id === filtroRegional,
        );
        if (!temRegional) return false;
      }

      if (filtroDocumento) {
        const { mostraNf } = calcularEstadoLinha(item);
        // Linha sem coluna NF não participa do filtro de documento.
        if (!mostraNf) return false;
        if (filtroDocumento === "sim" && !item.nf_anexada) return false;
        if (filtroDocumento === "nao" && item.nf_anexada) return false;
      }

      if (buscaNormalizada) {
        const nome = (colaboradores[item.colaborador_id]?.nome ?? "").toLowerCase();
        if (!nome.includes(buscaNormalizada)) return false;
      }
      return true;
    });

    if (ordenacao.coluna) {
      const fator = ordenacao.direcao === "asc" ? 1 : -1;
      filtrados.sort((a, b) => {
        if (ordenacao.coluna === "nome") {
          const na = colaboradores[a.colaborador_id]?.nome ?? "";
          const nb = colaboradores[b.colaborador_id]?.nome ?? "";
          return na.localeCompare(nb, "pt-BR") * fator;
        }
        return 0;
      });
    }

    return filtrados;
  }, [
    items,
    busca,
    filtroTipo,
    filtroContratacao,
    filtroDocumento,
    filtroEmpresa,
    filtroRegional,
    alocacoesPorFolha,
    colaboradores,
    ordenacao,
  ]);

  // O funil dos títulos vem depois dos filtros de cima. Uma ordem só vale
  // por vez: escolher a do funil desliga a do Colaborador, e vice-versa.
  const [funilEstado, setFunilEstado] = React.useState<Funil>(FUNIL_VAZIO);
  const funil = useFiltrosDeColuna(itemsDoTopo, COLUNAS_DO_FUNIL, {
    controlado: {
      funil: funilEstado,
      mudar: (muda) =>
        setFunilEstado((a) => {
          const novo = muda(a);
          if (novo.ordenacao && novo.ordenacao !== a.ordenacao) {
            setOrdenacao({ coluna: null, direcao: "asc" });
          }
          return novo;
        }),
    },
  });
  const itemsFiltrados = funil.visiveis;

  const linhaRevisando = React.useMemo(() => {
    if (!revisandoId) return null;
    const item = items.find((i) => i.linha_id === revisandoId);
    if (!item) return null;
    const alocacoes = alocacoesPorFolha[item.linha_id] ?? [];
    return toFolhaLinha(item, colaboradores[item.colaborador_id], alocacoes);
  }, [revisandoId, items, colaboradores, alocacoesPorFolha]);

  // Agrupa linhas que representam o mesmo pagamento em partes diferentes
  // (híbrido CLT+Recibo tem 2 folhas no 13º: uma CLT, outra PJ). Grupos de 1
  // linha são o caso comum. Dentro do grupo, CLT vem primeiro, PJ (california)
  // depois.
  const grupos = React.useMemo(() => {
    const map = new Map<string, PeopleAprovarItem[]>();
    for (const it of itemsFiltrados) {
      const chave = `${it.colaborador_id}|${it.escopo_tipo}|${it.competencia_ano ?? 0}|${it.competencia_mes ?? 0}`;
      const list = map.get(chave) ?? [];
      list.push(it);
      map.set(chave, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => {
        if (a.origem === b.origem) return 0;
        if (a.origem === "california") return 1;
        return -1;
      });
    }
    return Array.from(map.entries()).map(([chave, items]) => ({ chave, items }));
  }, [itemsFiltrados]);

  // Paginação (09/12/2026), por linha da tabela: cada pagamento é uma linha;
  // o híbrido, com as partes recolhidas, também. As partes abertas ficam na
  // página do pai. Seleção, "marcar todos" e a barra de aprovação seguem
  // sobre todos os filtrados. Filtro, busca, ordem ou "Por página" novos
  // voltam para a página 1.
  const [porPagina, setPorPagina] = React.useState<PorPagina>(POR_PAGINA_PADRAO);
  const paginacao = usePaginacao(
    grupos.length,
    porPagina,
    JSON.stringify([
      busca.trim().toLowerCase(),
      filtroTipo,
      filtroContratacao,
      filtroDocumento,
      filtroEmpresa,
      filtroRegional,
      ordenacao,
      porPagina,
      funil.emTexto,
    ]),
  );

  function renderLinhaPagamento(
    item: PeopleAprovarItem,
    modo: "unica" | "filha",
  ) {
    const colab = colaboradores[item.colaborador_id];
    const nomeColab = colab?.nome ?? "—";
    const variante = badgeVariantParaEscopo(item.escopo_tipo);
    const is13 =
      item.escopo_tipo === "decimo_terceiro_p1" ||
      item.escopo_tipo === "decimo_terceiro_p2" ||
      item.escopo_tipo === "decimo_terceiro_adiantamento";

    const tipoTexto = is13 ? item.label : labelEscopoTipo(item.escopo_tipo);
    // Na filha, substitui o badge do escopo por "Parte CLT" / "Parte PJ":
    // o escopo já está na linha-pai, não precisa repetir. Deixa a coluna
    // compacta o suficiente pra caber em w-56.
    const ehParteCalifornia = item.origem === "california";

    const alocacoesLinha = alocacoesPorFolha[item.linha_id] ?? [];

    const { mostraNf } = calcularEstadoLinha(item);
    const ehFilha = modo === "filha";
    const marcada = selecionados.has(item.linha_id);

    return (
      <tr
        key={item.linha_id}
        // Decisão 311: a linha inteira abre a revisão, como a lista de PPs.
        onClick={() => setRevisandoId(item.linha_id)}
        className={`cursor-pointer border-b border-border last:border-0 hover:bg-muted/40 ${
          ehFilha ? "bg-muted/30" : ""
        }`}
      >
        <td className="px-3 py-3 text-center" onClick={(e) => e.stopPropagation()}>
          <input
            type="checkbox"
            checked={marcada}
            onChange={() => alternarSelecao(item.linha_id)}
            onClick={(e) => e.stopPropagation()}
            aria-label={marcada ? "Tirar da seleção" : "Adicionar à seleção"}
            className="h-4 w-4 cursor-pointer accent-california-red"
          />
        </td>
        <td className={`px-4 py-3 ${ehFilha ? "pl-6" : ""}`}>
          {ehFilha ? (
            <span
              className={`inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold ${
                ehParteCalifornia
                  ? "border-blue-200 bg-blue-50 text-blue-800"
                  : "border-amber-200 bg-amber-50 text-amber-800"
              }`}
            >
              {ehParteCalifornia ? "Parte PJ" : "Parte CLT"}
            </span>
          ) : (
            <BadgeTipo variante={variante} texto={tipoTexto} />
          )}
        </td>
        <td className="px-4 py-3 tabular-nums text-muted-foreground">
          {competenciaLabel(item.competencia_ano, item.competencia_mes)}
        </td>
        <td className="px-4 py-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium">{nomeColab}</span>
          </div>
          <div className="text-xs text-muted-foreground">{item.label}</div>
        </td>
        <td className="px-4 py-3">
          <BadgeContratacao tipo={item.tipo_contratacao} origem={item.origem} />
        </td>
        <td className="px-4 py-3 text-xs text-muted-foreground">
          <CelulaAlocacao alocacoes={alocacoesLinha} />
        </td>
        <td className="px-4 py-3">
          {mostraNf ? <BadgeNf anexada={item.nf_anexada} qtd={item.nf_anexos.length} /> : null}
          {arquivosDaLinha(item).some(precisaConferirCnpj) && (
            <span
              title="A IA não leu o CNPJ de quem emitiu: confira no documento."
              className="mt-1 flex w-fit items-center whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800"
            >
              Conferir CNPJ
            </span>
          )}
        </td>
        <td className="px-4 py-3 text-right tabular-nums font-semibold">
          {item.valor != null ? formatBRL(Number(item.valor)) : "—"}
        </td>
        <td className="px-4 py-3 text-center">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setRevisandoId(item.linha_id);
            }}
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition-colors"
          >
            Revisar
          </button>
        </td>
      </tr>
    );
  }

  function renderLinhaHibridoPai(
    grupo: { chave: string; items: PeopleAprovarItem[] },
    expandido: boolean,
  ) {
    const first = grupo.items[0];
    const colab = colaboradores[first.colaborador_id];
    const nomeColab = colab?.nome ?? "—";
    const variante = badgeVariantParaEscopo(first.escopo_tipo);
    const is13 =
      first.escopo_tipo === "decimo_terceiro_p1" ||
      first.escopo_tipo === "decimo_terceiro_p2" ||
      first.escopo_tipo === "decimo_terceiro_adiantamento";
    const tipoTexto = is13 ? first.label : labelEscopoTipo(first.escopo_tipo);

    const valorTotal = grupo.items.reduce(
      (acc, i) => acc + (i.valor != null ? Number(i.valor) : 0),
      0,
    );
    // Pra NF do pai: só "Anexada" se TODAS as partes que exigem NF foram anexadas.
    const todasAnexadas = grupo.items.every((i) => i.nf_anexada);

    // Alguma parte do grupo tem tipo que gera NF? Segue a mesma regra de
    // exibição da linha simples (`mostraNf`): PJ, MEI ou parte PJ do
    // híbrido (clt_recibo + origem california). Se nenhuma parte entra
    // na regra, coluna NF fica em branco.
    const algumMostraNf = grupo.items.some(
      (i) =>
        i.tipo_contratacao === "pj" ||
        i.tipo_contratacao === "mei" ||
        (i.tipo_contratacao === "clt_recibo" && i.origem === "california"),
    );

    // Alocação do pai usa a do primeiro item: na prática as partes do híbrido
    // compartilham o mesmo rateio (mesmo colaborador, mesma competência).
    const alocacoesLinha = alocacoesPorFolha[first.linha_id] ?? [];

    // Agrega estado de seleção das partes do híbrido — hoje todas são
    // sempre selecionáveis (a trava de NF foi removida).
    const idsSelecionaveis = grupo.items.map((i) => i.linha_id);
    const marcadas = idsSelecionaveis.filter((id) => selecionados.has(id));
    const todasMarcadas =
      idsSelecionaveis.length > 0 && marcadas.length === idsSelecionaveis.length;
    const algumasMarcadas = marcadas.length > 0 && !todasMarcadas;
    const nenhumaSelecionavel = idsSelecionaveis.length === 0;

    return (
      <tr
        key={grupo.chave}
        className="border-b border-border last:border-0 cursor-pointer hover:bg-muted/20"
        onClick={() => alternarExpansao(grupo.chave)}
      >
        <td className="px-3 py-3 text-center">
          <CaixaHibrida
            todas={todasMarcadas}
            algumas={algumasMarcadas}
            desabilitada={nenhumaSelecionavel}
            onAlternar={() =>
              selecionarVarios(idsSelecionaveis, !todasMarcadas)
            }
          />
        </td>
        <td className="px-4 py-3">
          <div className="flex items-center gap-2">
            {expandido ? (
              <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
            ) : (
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            )}
            <BadgeTipo variante={variante} texto={tipoTexto} />
          </div>
        </td>
        <td className="px-4 py-3 tabular-nums text-muted-foreground">
          {competenciaLabel(first.competencia_ano, first.competencia_mes)}
        </td>
        <td className="px-4 py-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium">{nomeColab}</span>
          </div>
          <div className="text-xs text-muted-foreground">
            {first.label} · {grupo.items.length} partes
          </div>
        </td>
        <td className="px-4 py-3">
          {/* Pai do grupo: sem `origem` pra mostrar só "Híbrido" (agrega as
              duas partes); filhas abrem como "Híbrido · CLT" e "Híbrido · PJ". */}
          <BadgeContratacao tipo={first.tipo_contratacao} />
        </td>
        <td className="px-4 py-3 text-xs text-muted-foreground">
          <CelulaAlocacao alocacoes={alocacoesLinha} />
        </td>
        <td className="px-4 py-3">
          {algumMostraNf ? <BadgeNf anexada={todasAnexadas} qtd={grupo.items.reduce((s, i) => s + arquivosDaLinha(i).length, 0)} /> : null}
        </td>
        <td className="px-4 py-3 text-right tabular-nums font-semibold">
          {formatBRL(valorTotal)}
        </td>
        <td className="px-4 py-3 text-center text-xs font-medium text-muted-foreground">
          {expandido ? "Recolher" : "Ver partes"}
        </td>
      </tr>
    );
  }

  // Linhas visíveis que podem ser aprovadas (sem NF pendente). É o universo
  // da caixa do cabeçalho e do botão "Aprovar" da barra de seleção.
  const idsSelecionaveisVisiveis = React.useMemo(
    () => itemsFiltrados.map((i) => i.linha_id),
    [itemsFiltrados],
  );

  // Quantidade e total das linhas que o financeiro marcou e que ainda estão
  // visíveis no filtro atual — se sumir da tela, sai da soma.
  const idsVisiveisSet = React.useMemo(
    () => new Set(itemsFiltrados.map((i) => i.linha_id)),
    [itemsFiltrados],
  );
  const idsSelecionadosVisiveis = React.useMemo(
    () => Array.from(selecionados).filter((id) => idsVisiveisSet.has(id)),
    [selecionados, idsVisiveisSet],
  );
  const totalSelecionado = React.useMemo(() => {
    const porId = new Map(items.map((i) => [i.linha_id, i]));
    return idsSelecionadosVisiveis.reduce((acc, id) => {
      const it = porId.get(id);
      const v = it?.valor != null ? Number(it.valor) : 0;
      return acc + v;
    }, 0);
  }, [items, idsSelecionadosVisiveis]);

  const foraDoLote = React.useMemo(() => {
    const porId = new Map(items.map((i) => [i.linha_id, i]));
    return new Set(
      idsSelecionadosVisiveis.filter((id) => {
        const item = porId.get(id);
        return !!item && aprovaUmaAUma(item);
      }),
    );
  }, [items, idsSelecionadosVisiveis]);

  function handleAprovarLote() {
    if (idsSelecionadosVisiveis.length === 0) return;
    setResumoAprovacao(null);
    const ids = idsSelecionadosVisiveis.filter((id) => !foraDoLote.has(id));
    if (ids.length === 0) return;
    startAprovar(async () => {
      const res = await aprovarLinhasFolhaEmLote(ids);
      if (!res.ok) {
        setResumoAprovacao(res.message);
        return;
      }
      // Linhas aprovadas somem da aba (status vira 'aprovada', a view
      // filtra 'enviada'). Tira elas da seleção antes do refresh pra barra
      // não ficar com id fantasma.
      const idsAprovados = new Set(
        ids.filter(
          (id) => !res.falhas.some((f) => f.folhaId === id),
        ),
      );
      setSelecionados((prev) => {
        const next = new Set(prev);
        for (const id of idsAprovados) next.delete(id);
        return next;
      });
      const msgAprovadas = `${res.aprovadas} ${res.aprovadas === 1 ? "linha aprovada" : "linhas aprovadas"}`;
      const msgFalhas =
        res.falhas.length > 0
          ? ` · ${res.falhas.length} ${res.falhas.length === 1 ? "falha" : "falhas"}: ${res.falhas.map((f) => f.message).slice(0, 2).join("; ")}`
          : "";
      setResumoAprovacao(msgAprovadas + msgFalhas);
      router.refresh();
    });
  }

  // Linhas (PeopleAprovarItem) atualmente selecionadas e visíveis — usadas
  // pelos botões Exportar/Baixar NFs da barra. A mesma lista que entra no
  // aprovar.
  const itensSelecionadosVisiveis = React.useMemo(() => {
    const porId = new Map(items.map((i) => [i.linha_id, i]));
    return idsSelecionadosVisiveis
      .map((id) => porId.get(id))
      .filter((i): i is PeopleAprovarItem => !!i);
  }, [items, idsSelecionadosVisiveis]);

  async function handleExportarExcel() {
    if (itensSelecionadosVisiveis.length === 0 || exportando) return;
    setExportando(true);
    try {
      const mod = await import("./_people-exportar-excel");
      await mod.exportarPeopleEmExcel(
        itensSelecionadosVisiveis,
        colaboradores,
        alocacoesPorFolha,
      );
    } catch (err) {
      setResumoAprovacao(
        `Falha ao exportar: ${err instanceof Error ? err.message : "erro desconhecido"}`,
      );
    } finally {
      setExportando(false);
    }
  }

  async function handleBaixarNfs() {
    if (baixandoNfs) return;
    const anexoIds = Array.from(
      new Set(itensSelecionadosVisiveis.flatMap((i) => i.nf_anexos.map((a) => a.id))),
    );
    if (anexoIds.length === 0) {
      setResumoAprovacao("Nenhuma NF anexada na seleção.");
      return;
    }
    setBaixandoNfs(true);
    try {
      const res = await fetch("/api/financeiro/contas-a-pagar/people/nfs-zip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ anexoIds }),
      });
      if (!res.ok) {
        const texto = await res.text().catch(() => "");
        setResumoAprovacao(`Falha ao baixar NFs (${res.status}). ${texto}`);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const nomeHoje = new Date()
        .toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })
        .replace(/\//g, "-");
      a.download = `nfs-people-${nomeHoje}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      const naoAnexadas = itensSelecionadosVisiveis.filter((i) => !i.nf_anexada).length;
      if (naoAnexadas > 0) {
        setResumoAprovacao(
          `${anexoIds.length} ${anexoIds.length === 1 ? "NF baixada" : "NFs baixadas"}; ${naoAnexadas} sem anexo foram ignoradas.`,
        );
      }
    } catch (err) {
      setResumoAprovacao(
        `Falha ao baixar NFs: ${err instanceof Error ? err.message : "erro desconhecido"}`,
      );
    } finally {
      setBaixandoNfs(false);
    }
  }

  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border py-16 text-center">
        <p className="text-sm text-muted-foreground">
          Nenhum pagamento aguardando ação. Quando o RH enviar, aparece aqui.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Barra de filtros */}
      <div className="flex flex-wrap items-end gap-3">
        <CampoFiltro rotulo="Buscar" className="min-w-[200px] max-w-[280px] flex-1">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Nome do colaborador"
              className="pl-9"
            />
          </div>
        </CampoFiltro>

        <CampoFiltro rotulo="Documento Anexado" className="min-w-[170px]">
          <Select
            value={filtroDocumento || SEM_FILTRO}
            onValueChange={(v) =>
              setFiltroDocumento(v === SEM_FILTRO ? "" : (v as "sim" | "nao"))
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SEM_FILTRO}>Todos</SelectItem>
              <SelectItem value="sim">Sim</SelectItem>
              <SelectItem value="nao">Não</SelectItem>
            </SelectContent>
          </Select>
        </CampoFiltro>

        <CampoFiltro rotulo="Tipo" className="min-w-[160px]">
          <Select
            value={filtroTipo || SEM_FILTRO}
            onValueChange={(v) => setFiltroTipo(v === SEM_FILTRO ? "" : v)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SEM_FILTRO}>Todos</SelectItem>
              {ESCOPO_OPCOES.map((o) => (
                <SelectItem key={o.valor} value={o.valor}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CampoFiltro>

        <CampoFiltro rotulo="Contratação" className="min-w-[160px]">
          <Select
            value={filtroContratacao || SEM_FILTRO}
            onValueChange={(v) =>
              setFiltroContratacao(v === SEM_FILTRO ? "" : v)
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SEM_FILTRO}>Todas</SelectItem>
              {CONTRATACAO_OPCOES.map((o) => (
                <SelectItem key={o.valor} value={o.valor}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CampoFiltro>

        <CampoFiltro rotulo="Empresa" className="min-w-[180px]">
          <Select
            value={filtroEmpresa || SEM_FILTRO}
            onValueChange={(v) => setFiltroEmpresa(v === SEM_FILTRO ? "" : v)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SEM_FILTRO}>Todas</SelectItem>
              {empresas.map((e) => (
                <SelectItem key={e.id} value={e.id}>
                  {e.nome_fantasia}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CampoFiltro>

        <CampoFiltro rotulo="Regional" className="min-w-[160px]">
          <Select
            value={filtroRegional || SEM_FILTRO}
            onValueChange={(v) => setFiltroRegional(v === SEM_FILTRO ? "" : v)}
            disabled={regionaisFiltradas.length === 0}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SEM_FILTRO}>Todas</SelectItem>
              {regionaisFiltradas.map((r) => (
                <SelectItem key={r.id} value={r.id}>
                  {r.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CampoFiltro>

        <span className="ml-auto pb-2 text-xs text-muted-foreground tabular-nums">
          {itemsFiltrados.length} de {items.length}
        </span>
      </div>

      {funil.ativo && (
        <BarraDosFiltrosDeColuna
          visiveis={funil.visiveis.length}
          total={funil.total}
          singular="pagamento"
          plural="pagamentos"
          onLimpar={funil.limpar}
        />
      )}

      <div className="overflow-hidden rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead className="border-b border-border bg-muted/40">
            <tr>
              <th className="px-3 py-3 text-center font-medium text-muted-foreground w-10">
                <CaixaHibrida
                  todas={idsSelecionaveisVisiveis.length > 0 && idsSelecionaveisVisiveis.every((id) => selecionados.has(id))}
                  algumas={
                    idsSelecionaveisVisiveis.some((id) => selecionados.has(id)) &&
                    !idsSelecionaveisVisiveis.every((id) => selecionados.has(id))
                  }
                  desabilitada={idsSelecionaveisVisiveis.length === 0}
                  onAlternar={() => {
                    const todas =
                      idsSelecionaveisVisiveis.length > 0 &&
                      idsSelecionaveisVisiveis.every((id) => selecionados.has(id));
                    selecionarVarios(idsSelecionaveisVisiveis, !todas);
                  }}
                />
              </th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground w-56">
                Tipo
              </th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground w-28">
                {funil.titulo("competencia")}
              </th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">
                <ColunaOrdenavel
                  rotulo="Colaborador"
                  coluna="nome"
                  ordenacao={ordenacao}
                  onClick={() => alternarOrdenacao("nome")}
                />
              </th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground w-20">
                Contratação
              </th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground w-56">
                Alocação
              </th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground w-24">
                NF
              </th>
              <th className="px-4 py-3 text-right font-medium text-muted-foreground w-32">
                {funil.titulo("valor")}
              </th>
              <th className="px-4 py-3 text-center font-medium text-muted-foreground w-24">
                Ação
              </th>
            </tr>
          </thead>
          <tbody>
            {itemsFiltrados.length === 0 && (
              <tr>
                <td
                  colSpan={9}
                  className="px-4 py-12 text-center text-sm text-muted-foreground"
                >
                  Nenhum pagamento encontrado com os filtros atuais.
                </td>
              </tr>
            )}
            {grupos.slice(paginacao.inicio, paginacao.fim).map((grupo) => {
              if (grupo.items.length === 1) {
                return renderLinhaPagamento(grupo.items[0], "unica");
              }
              const expandido = expandidos.has(grupo.chave);
              return (
                <React.Fragment key={grupo.chave}>
                  {renderLinhaHibridoPai(grupo, expandido)}
                  {expandido &&
                    grupo.items.map((item) =>
                      renderLinhaPagamento(item, "filha"),
                    )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      <PaginacaoDaLista
        total={grupos.length}
        pagina={paginacao.pagina}
        totalPaginas={paginacao.totalPaginas}
        inicio={paginacao.inicio}
        fim={paginacao.fim}
        porPagina={porPagina}
        onPorPagina={setPorPagina}
        onIrPara={paginacao.irPara}
        singular="pagamento"
        plural="pagamentos"
      />

      {linhaRevisando && (
        <RevisarFolhaDrawer
          linha={linhaRevisando}
          empresas={empresas}
          regionais={regionais}
          open={!!linhaRevisando}
          onOpenChange={(next) => {
            if (!next) setRevisandoId(null);
          }}
        />
      )}

      {resumoAprovacao && (
        <div className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm">
          {resumoAprovacao}
          <button
            type="button"
            onClick={() => setResumoAprovacao(null)}
            className="ml-3 text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            fechar
          </button>
        </div>
      )}

      <BarraAprovacaoEmLote
        quantidade={idsSelecionadosVisiveis.length}
        foraDoLote={foraDoLote.size}
        total={totalSelecionado}
        aprovando={aprovando}
        exportando={exportando}
        baixandoNfs={baixandoNfs}
        onLimpar={() => setSelecionados(new Set())}
        onAprovar={handleAprovarLote}
        onExportar={handleExportarExcel}
        onBaixarNfs={handleBaixarNfs}
      />
    </div>
  );
}

function CaixaHibrida({
  todas,
  algumas,
  onAlternar,
  desabilitada,
}: {
  todas: boolean;
  algumas: boolean;
  onAlternar: () => void;
  desabilitada?: boolean;
}) {
  const ref = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    if (ref.current) ref.current.indeterminate = algumas;
  }, [algumas]);
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={todas}
      disabled={desabilitada}
      onChange={onAlternar}
      onClick={(e) => e.stopPropagation()}
      aria-label={todas ? "Tirar todas da seleção" : "Selecionar todas"}
      className="h-4 w-4 cursor-pointer accent-california-red disabled:cursor-not-allowed disabled:opacity-40"
    />
  );
}

function moedaBRL(v: number): string {
  return v.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function BarraAprovacaoEmLote({
  quantidade,
  foraDoLote,
  total,
  aprovando,
  exportando,
  baixandoNfs,
  onLimpar,
  onAprovar,
  onExportar,
  onBaixarNfs,
}: {
  quantidade: number;
  /** Das selecionadas, as que se aprovam abrindo a linha (decisão 322). */
  foraDoLote: number;
  total: number;
  aprovando: boolean;
  exportando: boolean;
  baixandoNfs: boolean;
  onLimpar: () => void;
  onAprovar: () => void;
  onExportar: () => void;
  onBaixarNfs: () => void;
}) {
  if (quantidade === 0) return null;
  const ocupado = aprovando || exportando || baixandoNfs;
  const noLote = quantidade - foraDoLote;
  return (
    <div className="pointer-events-none sticky bottom-4 z-20 flex justify-center">
      <div className="pointer-events-auto flex items-center gap-4 rounded-2xl bg-[#282828] py-2.5 pl-5 pr-2.5 text-sm text-white shadow-elevated">
        <span className="font-semibold">
          {quantidade}{" "}
          {quantidade === 1 ? "linha selecionada" : "linhas selecionadas"}
        </span>
        <span className="h-4 w-px bg-white/20" />
        <span className="text-white/75">
          Total{" "}
          <strong className="font-mono font-semibold text-white">
            {moedaBRL(total)}
          </strong>
        </span>
        <span className="h-4 w-px bg-white/20" />
        {foraDoLote > 0 && (
          <span
            className="rounded-full bg-amber-400/20 px-2.5 py-1 text-xs font-medium text-amber-200"
            title="Linha com vários arquivos, ou com CNPJ que a IA não leu: abra para conferir e aprovar."
          >
            {foraDoLote} para conferir: {foraDoLote === 1 ? "aprove pela linha" : "aprove uma a uma"}
          </span>
        )}
        <button
          type="button"
          onClick={onLimpar}
          disabled={ocupado}
          className="text-white/75 underline-offset-2 hover:text-white hover:underline disabled:opacity-50"
        >
          Limpar seleção
        </button>
        <button
          type="button"
          onClick={onExportar}
          disabled={ocupado}
          className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-3 py-2 font-medium text-white transition-colors hover:bg-white/10 disabled:opacity-60"
        >
          {exportando ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Exportando…
            </>
          ) : (
            <>
              <FileSpreadsheet className="h-4 w-4" />
              Exportar planilha
            </>
          )}
        </button>
        <button
          type="button"
          onClick={onBaixarNfs}
          disabled={ocupado}
          className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-3 py-2 font-medium text-white transition-colors hover:bg-white/10 disabled:opacity-60"
        >
          {baixandoNfs ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Baixando NFs…
            </>
          ) : (
            <>
              <Download className="h-4 w-4" />
              Baixar NFs
            </>
          )}
        </button>
        <button
          type="button"
          onClick={onAprovar}
          disabled={ocupado || noLote === 0}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:opacity-60"
        >
          {aprovando ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Aprovando…
            </>
          ) : (
            <>
              Aprovar {foraDoLote > 0 && noLote > 0 ? `${noLote} ` : ""}
              {Math.max(noLote, 1) === 1 ? "linha" : "linhas"}
            </>
          )}
        </button>
      </div>
    </div>
  );
}

function CampoFiltro({
  rotulo,
  className,
  children,
}: {
  rotulo: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`flex flex-col gap-1 ${className ?? ""}`}>
      <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {rotulo}
      </label>
      {children}
    </div>
  );
}

function ColunaOrdenavel({
  rotulo,
  coluna,
  ordenacao,
  onClick,
  alinhamento,
}: {
  rotulo: string;
  coluna: Exclude<OrdenacaoColuna, null>;
  ordenacao: { coluna: OrdenacaoColuna; direcao: OrdenacaoDirecao };
  onClick: () => void;
  alinhamento?: "right";
}) {
  const ativa = ordenacao.coluna === coluna;
  const Icone = !ativa ? ArrowUpDown : ordenacao.direcao === "asc" ? ArrowUp : ArrowDown;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground transition-colors ${
        alinhamento === "right" ? "flex-row-reverse" : ""
      }`}
    >
      {rotulo}
      <Icone
        className={`h-3 w-3 ${ativa ? "text-foreground" : "text-muted-foreground/60"}`}
      />
    </button>
  );
}
