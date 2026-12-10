"use client";

import * as React from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronRight,
  CornerUpLeft,
  Download,
  Pencil,
  Search,
  Send,
  X,
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Badge } from "@/components/ui/badge";
import {
  DescritivoPopover,
  DescritivoRodapeNota,
} from "@/components/ui/descritivo-popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ChaveMeusTodos } from "@/components/ui/chave-meus-todos";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import { cn } from "@/lib/utils";
import { jobStatusLabel, type JobStatusExibido, jobStatusBadgeClasses } from "@/lib/types";
import {
  BarraDosFiltrosDeColuna,
  celulaData,
  celulaTexto,
  celulaValor,
  useFiltrosDeColuna,
  type ColunaFiltravel,
} from "@/components/ui/filtro-de-coluna";
import type { EnvioEmLoteResultado } from "./envio-em-lote-dialog";

// O pop-up do envio em lote só carrega quando a pessoa clica em "Enviar"
// (`docs/PERFORMANCE.md`: componente pesado entra por `dynamic`).
const EnvioEmLoteDialog = dynamic(
  () => import("./envio-em-lote-dialog").then((m) => m.EnvioEmLoteDialog),
  { ssr: false },
);

export interface JobRow {
  id: string;
  codigo: string;
  /** Quando o job foi criado: é a ordem da lista (o código não diz mais). */
  criado_em: string;
  nome: string;
  /** Status do selo — inclui o "Em faturamento" calculado (decisão 094). */
  status: JobStatusExibido;
  valor_total: number | null;
  data_inicio_prevista: string | null;
  projeto_id: string;
  /** Produto e Regional do PRÓPRIO job — não do projeto. Divergem na
   *  base, e é o do job que descreve o trabalho desta linha. */
  produto: string | null;
  regional_id: string | null;
  regional_nome: string | null;
  responsavel_id: string | null;
  produtor_id: string | null;
  /** Entra no recorte "Meus": sou o GP ou o Produtor Responsável do job,
   *  ou estou na Equipe do projeto dele (16/10/2026). Vem do servidor —
   *  `projetosNaEquipeDe`. */
  meu: boolean;
  /** Descritivo do job (coluna `jobs.observacoes`) — obrigatório no envio
   *  para abertura desde a decisão 043. Nulo nos 27 jobs anteriores à
   *  regra, e nesses o ícone da linha fica apagado. */
  observacoes: string | null;
  projeto_codigo: string | null;
  projeto_nome: string | null;
  /** Descrição do projeto, mostrada na faixa do grupo. Vem repetida em
   *  todas as linhas do mesmo projeto — é o embed do projeto. */
  projeto_descricao: string | null;
  cliente_nome: string | null;
  responsavel_nome: string | null;
  empresa_id: string | null;
  empresa_nome: string | null;
  /** Envio em lote (decisão 188): o lote é de um cliente e de uma empresa. */
  cliente_id: string | null;
  /** Por que o job não entra num envio para faturamento agora — a régua
   *  barata da lista (status, previsto, envio completo). As travas finas
   *  (save, errata, mês) são conferidas quando o pop-up abre. `null` =
   *  pode ir. */
  motivo_fora_do_lote: string | null;
}

const STATUS_FILTROS: JobStatusExibido[] = [
  "aguardando_abertura",
  "rejeitado_financeiro",
  "aberto",
  // Decisão 169: o aberto com pedido de cancelamento no financeiro.
  "cancelamento_solicitado",
  "em_faturamento",
  "encerrado",
  "finalizado",
  // Sem "cancelado" (decisões 113 e 163): job cancelado, antes ou depois
  // da abertura, não entra na lista. A opção ficaria sempre vazia.
];

const statusBadgeClasses = jobStatusBadgeClasses;

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

function formatMoney(n: number | null): string {
  if (n === null || n === undefined) return "—";
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Grade fixa da lista (revisão da decisão 036, 05/10/2026). Com largura
 *  automática, Marca, Cliente e Responsável em `whitespace-nowrap` se
 *  esticavam até o texto mais longo da lista: em "Todos", a razão social
 *  inteira e o nome completo do GP levavam a tabela a ~2200 px e jogavam
 *  Início, Valor total e Status para fora da tela. Agora cada coluna tem
 *  largura própria e o Nome fica com o resto (~272 px nos 1616 px de
 *  conteúdo). Larguras medidas com os textos reais da base; com elas,
 *  nenhum nome de job passa de duas linhas. */
function ColunasDaLista() {
  return (
    <colgroup>
      <col className="w-[32px]" />
      {/* Código */}
      <col className="w-[112px]" />
      {/* Nome: absorve a sobra. */}
      <col />
      {/* Empresa */}
      <col className="w-[150px]" />
      {/* Marca */}
      <col className="w-[156px]" />
      {/* Regional */}
      <col className="w-[100px]" />
      {/* Cliente */}
      <col className="w-[156px]" />
      {/* Responsável */}
      <col className="w-[172px]" />
      {/* Início */}
      <col className="w-[112px]" />
      {/* Valor total */}
      {/* 152 px (eram 136): o título "Valor total" com o funil do filtro
          e a seta da ordem não cabia numa linha. */}
      <col className="w-[152px]" />
      {/* Status: cabe o selo mais largo, "Rejeitado pelo financeiro"
          (182 px). */}
      <col className="w-[216px]" />
    </colgroup>
  );
}

/** Para o `colSpan` da faixa do projeto, que cobre a tabela inteira. */
const TOTAL_DE_COLUNAS = 11;

/** Ordem do Status na lista do filtro: a da esteira, não a alfabética. */
const ORDEM_DO_STATUS: JobStatusExibido[] = [...STATUS_FILTROS, "cancelado"];

/** As colunas que filtram e ordenam pelo título, como no Excel (pedido do
 *  Tiago, 09/10/2026, decisão 165 — o mesmo filtro da aba PPs do job). */
const COLUNAS: ColunaFiltravel<JobRow>[] = [
  { chave: "codigo", rotulo: "Código", tipo: "texto", celula: (j) => celulaTexto(j.codigo) },
  { chave: "nome", rotulo: "Nome", tipo: "texto", celula: (j) => celulaTexto(j.nome) },
  { chave: "empresa", rotulo: "Empresa", tipo: "texto", alinhar: "center", celula: (j) => celulaTexto(j.empresa_nome) },
  { chave: "marca", rotulo: "Marca", tipo: "texto", celula: (j) => celulaTexto(j.produto) },
  { chave: "regional", rotulo: "Regional", tipo: "texto", celula: (j) => celulaTexto(j.regional_nome) },
  { chave: "cliente", rotulo: "Cliente", tipo: "texto", celula: (j) => celulaTexto(j.cliente_nome) },
  { chave: "responsavel", rotulo: "Responsável", tipo: "texto", celula: (j) => celulaTexto(j.responsavel_nome) },
  { chave: "inicio", rotulo: "Início", tipo: "data", alinhar: "center", celula: (j) => celulaData(j.data_inicio_prevista) },
  {
    chave: "valor",
    rotulo: "Valor total",
    tipo: "valor",
    faixa: true,
    alinhar: "right",
    celula: (j) => celulaValor(j.valor_total, (n) => formatMoney(n)),
  },
  {
    chave: "status",
    rotulo: "Status",
    tipo: "texto",
    alinhar: "center",
    // A lista na ordem da esteira; as linhas, de A a Z pelo rótulo.
    celula: (j) => ({ ...celulaTexto(jobStatusLabel(j.status)), ordemNaLista: ORDEM_DO_STATUS.indexOf(j.status) }),
  },
];

interface GrupoProjeto {
  projetoId: string;
  codigo: string | null;
  nome: string | null;
  cliente: string | null;
  descricao: string | null;
  jobs: JobRow[];
  total: number;
  aberto: boolean;
}

export function JobsList({
  rows,
  empresas,
  podeAlternarMeusTodos = true,
  meusInicial,
  podeEnviarFaturamento = false,
}: {
  rows: JobRow[];
  empresas: { id: string; razao_social: string; nome_fantasia: string | null }[];
  /**
   * Se `false`, a chave "Meus/Todos" nao aparece e o filtro `meus`
   * comeca em `false` (mostra todos os jobs que o RLS deixou passar).
   * Usado pro Freelancer, que so ve jobs onde participa da equipe do
   * projeto — RLS ja fez esse recorte (`is_freelancer_do_projeto`). O
   * "Meus" do freelancer E a equipe (03/10/2026). Fonte-verdade da regra:
   * `lib/permissoes.ts`, recurso `listas.chave_meus_todos`.
   */
  podeAlternarMeusTodos?: boolean;
  /** Com o que a chave "Meus/Todos" abre. A página decide pelo link — ver
   *  `app/(app)/jobs/page.tsx`. Ausente, vale `podeAlternarMeusTodos`. */
  meusInicial?: boolean;
  /** Mostra o "Enviar para faturamento" em lote (decisão 188): o mesmo
   *  gate do envio pela página do job, `jobs.enviar_faturamento`. */
  podeEnviarFaturamento?: boolean;
}) {
  const router = useRouter();

  // ---- Envio em lote para faturamento (decisão 188) -------------------
  // "Enviar para faturamento" liga o modo de seleção: a calha de cada job
  // vira uma caixa, o primeiro job marcado prende o lote ao cliente e à
  // empresa dele, e uma barra no rodapé leva ao pop-up.
  const [modoEnvio, setModoEnvio] = React.useState(false);
  const [selecionados, setSelecionados] = React.useState<string[]>([]);
  const [loteAberto, setLoteAberto] = React.useState(false);
  const [aviso, setAviso] = React.useState<string | null>(null);
  const [exportando, setExportando] = React.useState(false);
  React.useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 6000);
    return () => clearTimeout(t);
  }, [aviso]);
  const linhasDoLote = rows.filter((r) => selecionados.includes(r.id));
  const primeiraDoLote = linhasDoLote[0] ?? null;
  /** Por que o job não entra no lote: a régua da página, e depois o
   *  cliente e a empresa do primeiro job marcado. */
  function motivoForaDoLote(r: JobRow): string | null {
    if (r.motivo_fora_do_lote) return r.motivo_fora_do_lote;
    if (!primeiraDoLote || primeiraDoLote.id === r.id) return null;
    if (r.cliente_id !== primeiraDoLote.cliente_id) {
      return `É de outro cliente: o lote é só do cliente ${primeiraDoLote.cliente_nome ?? "do primeiro job"}.`;
    }
    if (r.empresa_id !== primeiraDoLote.empresa_id) {
      return `É da ${r.empresa_nome ?? "outra empresa"}: o lote é só de jobs da ${primeiraDoLote.empresa_nome ?? "mesma empresa"}.`;
    }
    return null;
  }
  function alternarSelecao(r: JobRow) {
    if (selecionados.includes(r.id)) {
      setSelecionados((s) => s.filter((x) => x !== r.id));
      return;
    }
    if (motivoForaDoLote(r)) return;
    setSelecionados((s) => [...s, r.id]);
  }
  function sairDoEnvio() {
    setModoEnvio(false);
    setSelecionados([]);
  }
  const totalDoLote = linhasDoLote.reduce((s, r) => s + (r.valor_total ?? 0), 0);
  // Meus é o padrão pra quem pode alternar — quem abre a lista quer o
  // próprio trabalho. Freelancer nao pode alternar; comeca em "todos" e
  // conta com o filtro do RLS.
  const [meus, setMeus] = React.useState(meusInicial ?? podeAlternarMeusTodos);
  // Status virou seleção ÚNICA (design 01/09/2026). Eram cinco pílulas
  // combináveis; ocupavam a barra inteira e não deixavam espaço para
  // Produto e Regional.
  const [statusFiltro, setStatusFiltro] = React.useState<string>("todos");
  const [produtoFiltro, setProdutoFiltro] = React.useState<string>("todos");
  const [regionalFiltro, setRegionalFiltro] = React.useState<string>("todas");
  const [anoFiltro, setAnoFiltro] = React.useState<string>("todos");
  const [trimestreFiltro, setTrimestreFiltro] = React.useState<string>("todos");
  const [busca, setBusca] = React.useState("");
  // Grupos nascem abertos, como no design. Guardamos os FECHADOS pra não
  // precisar semear o state com os ids dos projetos no mount.
  const [fechadosIds, setFechadosIds] = React.useState<Set<string>>(new Set());
  const [empresaFiltro, setEmpresaFiltro] = React.useState<string>("todas");
  // Qual cartão de descritivo está aberto. A chave carrega o tipo porque
  // a tela tem dois: `g:<projetoId>` na faixa do grupo e `j:<jobId>` na
  // linha. Um state só é o que garante um cartão por vez E o que deixa o
  // "Ver descritivo do projeto" do cartão do job abrir o cartão do grupo.
  const [descritivoAberto, setDescritivoAberto] = React.useState<string | null>(
    null,
  );

  /** Produtos e regionais que EXISTEM nos jobs desta tela — oferecer
   *  opção que não filtra nada é convite a um resultado vazio. */
  const produtosOpcoes = React.useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) if (r.produto?.trim()) set.add(r.produto.trim());
    return Array.from(set).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [rows]);

  const regionaisOpcoes = React.useMemo(() => {
    const mapa = new Map<string, string>();
    for (const r of rows) {
      if (r.regional_id && r.regional_nome) mapa.set(r.regional_id, r.regional_nome);
    }
    return Array.from(mapa, ([id, nome]) => ({ id, nome })).sort((a, b) =>
      a.nome.localeCompare(b.nome, "pt-BR"),
    );
  }, [rows]);

  /** Anos que aparecem na coluna Início — o Select só oferece ano com
   *  job na tela, pelo mesmo motivo das marcas/regionais. Mais novo
   *  primeiro, que é o recorte mais pedido. */
  const anosOpcoes = React.useMemo(() => {
    const set = new Set<number>();
    for (const r of rows) {
      if (!r.data_inicio_prevista) continue;
      const ano = Number(r.data_inicio_prevista.slice(0, 4));
      if (Number.isFinite(ano)) set.add(ano);
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [rows]);

  /** Os jobs que passam nos filtros de CIMA (chave, Selects, busca). Os
   *  filtros dos títulos vêm depois, sobre esta lista. */
  const doTopo = React.useMemo(() => {
    const q = busca.trim().toLowerCase();
    return rows.filter((r) => {
      // "Meu" é o job do projeto em cuja Equipe estou — não só o job em que
      // sou o GP ou o Produtor Responsável (16/10/2026). A GP que criou o
      // projeto e deixou outra GP responsável abria a lista em "Meus" e não
      // via o job.
      if (meus && !r.meu) return false;
      if (statusFiltro !== "todos" && r.status !== statusFiltro) return false;
      if (produtoFiltro !== "todos" && (r.produto?.trim() ?? "") !== produtoFiltro)
        return false;
      if (regionalFiltro !== "todas" && r.regional_id !== regionalFiltro)
        return false;
      if (empresaFiltro !== "todas" && r.empresa_id !== empresaFiltro)
        return false;
      if (anoFiltro !== "todos" || trimestreFiltro !== "todos") {
        // Job sem data de início não entra em recorte de período — mesma
        // regra de marca/regional: sem valor, não bate em recorte explícito.
        if (!r.data_inicio_prevista) return false;
        const ano = r.data_inicio_prevista.slice(0, 4);
        const mes = Number(r.data_inicio_prevista.slice(5, 7));
        if (anoFiltro !== "todos" && ano !== anoFiltro) return false;
        if (trimestreFiltro !== "todos") {
          const tri = Math.ceil(mes / 3);
          if (String(tri) !== trimestreFiltro) return false;
        }
      }
      if (q === "") return true;
      return (
        r.codigo.toLowerCase().includes(q) ||
        r.nome.toLowerCase().includes(q)
      );
    });
  }, [
    rows,
    meus,
    statusFiltro,
    produtoFiltro,
    regionalFiltro,
    empresaFiltro,
    anoFiltro,
    trimestreFiltro,
    busca,
  ]);

  const colunas = useFiltrosDeColuna(doTopo, COLUNAS, { guardarEm: "jobs" });

  const grupos = React.useMemo<GrupoProjeto[]>(() => {
    // "Meus" também conta como filtro ativo: com ele ligado o grupo tem
    // que abrir, senão esconde justamente o job que sobrou.
    const filtroAtivo =
      meus ||
      busca.trim() !== "" ||
      statusFiltro !== "todos" ||
      produtoFiltro !== "todos" ||
      regionalFiltro !== "todas" ||
      empresaFiltro !== "todas" ||
      anoFiltro !== "todos" ||
      trimestreFiltro !== "todos" ||
      colunas.filtrando;

    // Sem ordem pelo título: projetos pelo job mais antigo do grupo, e os
    // jobs pela criação. Era pelo código até a decisão 114 — com JOB-NNNN
    // dava na mesma; com a sigla do cliente na frente, não dá mais.
    // Com ordem pelo título: os jobs de cada projeto naquela ordem, e o
    // projeto na posição do seu primeiro job — ordenar o Valor total do
    // maior para o menor sobe o projeto do maior job.
    const porCriacao = (a: JobRow, b: JobRow) =>
      a.criado_em.localeCompare(b.criado_em);
    const base = colunas.ordenacao
      ? colunas.visiveis
      : [...colunas.visiveis].sort(porCriacao);
    const porProjeto = new Map<string, JobRow[]>();
    for (const j of base) {
      const arr = porProjeto.get(j.projeto_id) ?? [];
      arr.push(j);
      porProjeto.set(j.projeto_id, arr);
    }
    const ordenados = Array.from(porProjeto.entries());
    if (!colunas.ordenacao) ordenados.sort(([, a], [, b]) => porCriacao(a[0], b[0]));

    return ordenados.map(([projetoId, jobs]) => {
      const primeiro = jobs[0];
      return {
        projetoId,
        codigo: primeiro.projeto_codigo,
        nome: primeiro.projeto_nome,
        cliente: primeiro.cliente_nome,
        descricao: primeiro.projeto_descricao,
        jobs,
        total: jobs.reduce((s, j) => s + (j.valor_total ?? 0), 0),
        // Com filtro ativo o grupo abre sempre: fechado ele esconderia
        // justamente o job que o filtro encontrou.
        aberto: filtroAtivo ? true : !fechadosIds.has(projetoId),
      };
    });
  }, [
    colunas.visiveis,
    colunas.ordenacao,
    colunas.filtrando,
    meus,
    statusFiltro,
    produtoFiltro,
    regionalFiltro,
    busca,
    empresaFiltro,
    anoFiltro,
    trimestreFiltro,
    fechadosIds,
  ]);

  async function exportar() {
    if (colunas.visiveis.length === 0 || exportando) return;
    setExportando(true);
    try {
      const { exportarJobsXlsx } = await import("./exportar-jobs");
      await exportarJobsXlsx(colunas.visiveis);
    } finally {
      setExportando(false);
    }
  }

  function toggleGrupo(id: string) {
    setFechadosIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="space-y-4">
      {/* Meus/Todos · Status · Produto · Regional · Empresa · busca.
          A chave vem primeiro nas duas listas; os três Selects do meio
          substituíram as pílulas de status, que ocupavam a barra inteira. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <ChaveMeusTodos
            meus={meus}
            onChange={setMeus}
            visivel={podeAlternarMeusTodos}
          />
          <Select value={statusFiltro} onValueChange={setStatusFiltro}>
            <SelectTrigger
              className={cn(
                "h-9 w-[190px] px-2.5 text-[13px]",
                statusFiltro !== "todos" && "border-california-red",
              )}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent
              side="bottom"
              avoidCollisions={false}
              className="w-[--radix-select-trigger-width]"
            >
              <SelectItem value="todos">Todos os status</SelectItem>
              {STATUS_FILTROS.map((s) => (
                <SelectItem key={s} value={s}>
                  {jobStatusLabel(s)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {produtosOpcoes.length > 0 && (
            <Select value={produtoFiltro} onValueChange={setProdutoFiltro}>
              <SelectTrigger
                className={cn(
                  "h-9 w-[180px] px-2.5 text-[13px]",
                  produtoFiltro !== "todos" && "border-california-red",
                )}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent
                side="bottom"
                avoidCollisions={false}
                className="w-[--radix-select-trigger-width]"
              >
                <SelectItem value="todos">Todas as marcas</SelectItem>
                {produtosOpcoes.map((p) => (
                  <SelectItem key={p} value={p}>
                    {p}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {regionaisOpcoes.length > 0 && (
            <Select value={regionalFiltro} onValueChange={setRegionalFiltro}>
              <SelectTrigger
                className={cn(
                  "h-9 w-[175px] px-2.5 text-[13px]",
                  regionalFiltro !== "todas" && "border-california-red",
                )}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent
                side="bottom"
                avoidCollisions={false}
                className="w-[--radix-select-trigger-width]"
              >
                <SelectItem value="todas">Todas as regionais</SelectItem>
                {regionaisOpcoes.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {anosOpcoes.length > 0 && (
            <Select value={anoFiltro} onValueChange={setAnoFiltro}>
              <SelectTrigger
                className={cn(
                  "h-9 w-[140px] px-2.5 text-[13px]",
                  anoFiltro !== "todos" && "border-california-red",
                )}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent
                side="bottom"
                avoidCollisions={false}
                className="w-[--radix-select-trigger-width]"
              >
                <SelectItem value="todos">Todos os anos</SelectItem>
                {anosOpcoes.map((ano) => (
                  <SelectItem key={ano} value={String(ano)}>
                    {ano}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Select value={trimestreFiltro} onValueChange={setTrimestreFiltro}>
            <SelectTrigger
              className={cn(
                "h-9 w-[170px] px-2.5 text-[13px]",
                trimestreFiltro !== "todos" && "border-california-red",
              )}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent
              side="bottom"
              avoidCollisions={false}
              className="w-[--radix-select-trigger-width]"
            >
              <SelectItem value="todos">Todos os trimestres</SelectItem>
              <SelectItem value="1">T1 · Jan–Mar</SelectItem>
              <SelectItem value="2">T2 · Abr–Jun</SelectItem>
              <SelectItem value="3">T3 · Jul–Set</SelectItem>
              <SelectItem value="4">T4 · Out–Dez</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportar}
            disabled={colunas.visiveis.length === 0 || exportando}
            className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-lg border border-border bg-white px-3 text-xs font-semibold text-foreground transition-colors hover:border-california-red/40 hover:text-california-red disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-border disabled:hover:text-foreground"
            aria-label="Exportar jobs para planilha"
          >
            <Download className="h-3.5 w-3.5" />
            {exportando ? "Exportando..." : "Exportar"}
          </button>
          {podeEnviarFaturamento && (
            <button
              type="button"
              onClick={() => (modoEnvio ? sairDoEnvio() : setModoEnvio(true))}
              className={cn(
                "inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-lg border px-3 text-xs font-semibold transition-colors",
                modoEnvio
                  ? "border-california-red bg-california-red/10 text-california-red"
                  : "border-border bg-white text-foreground hover:border-california-red/40 hover:text-california-red",
              )}
            >
              {modoEnvio ? <X className="h-3.5 w-3.5" /> : <Send className="h-3.5 w-3.5" />}
              {modoEnvio ? "Sair do envio em lote" : "Enviar para faturamento"}
            </button>
          )}
          {empresas.length > 0 && (
            <Select value={empresaFiltro} onValueChange={setEmpresaFiltro}>
              <SelectTrigger className="h-9 w-[180px] px-2.5 text-[13px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent
                side="bottom"
                avoidCollisions={false}
                className="w-[--radix-select-trigger-width]"
              >
                <SelectItem value="todas">Todas as empresas</SelectItem>
                {empresas.map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    {e.nome_fantasia ?? e.razao_social}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <div className="relative flex items-center">
            <Search className="absolute left-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por nome ou código"
              className="w-64 rounded-lg border border-border bg-white py-2 pl-[30px] pr-3 text-xs text-foreground outline-none focus:border-california-red/40"
            />
          </div>
        </div>
      </div>

      {/* Quantos jobs os filtros dos títulos deixaram (o mesmo aviso da aba
          PPs): o filtro mora escondido no título. */}
      {colunas.ativo && (
        <BarraDosFiltrosDeColuna
          visiveis={colunas.visiveis.length}
          total={colunas.total}
          singular="job"
          plural="jobs"
          onLimpar={colunas.limpar}
        />
      )}

      {/* Tabela */}
      <div className="overflow-x-auto rounded-2xl border border-border bg-card shadow-soft">
        {/* Abaixo de 1500 px a tabela rola na horizontal em vez de espremer
            o Nome. */}
        <table className="w-full min-w-[1500px] table-fixed border-collapse text-sm">
          <ColunasDaLista />
          <thead>
            <tr className="border-b border-border bg-muted/60 text-left text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
              <th className="w-8 px-2 py-3" aria-label="Expandir" />
              <th className="px-4 py-3 font-semibold">{colunas.titulo("codigo")}</th>
              <th className="px-4 py-3 font-semibold">{colunas.titulo("nome")}</th>
              <th className="px-4 py-3 text-center font-semibold">{colunas.titulo("empresa")}</th>
              {/* Sem coluna Projeto (05/10/2026): o projeto já está na
                  faixa de cada grupo, e repetir em toda linha tirava
                  largura do Nome. */}
              <th className="px-4 py-3 font-semibold">{colunas.titulo("marca")}</th>
              <th className="px-4 py-3 font-semibold">{colunas.titulo("regional")}</th>
              <th className="px-4 py-3 font-semibold">{colunas.titulo("cliente")}</th>
              <th className="px-4 py-3 font-semibold">{colunas.titulo("responsavel")}</th>
              <th className="px-4 py-3 text-center font-semibold">{colunas.titulo("inicio")}</th>
              <th className="px-4 py-3 text-right font-semibold">{colunas.titulo("valor")}</th>
              <th className="px-4 py-3 text-center font-semibold">{colunas.titulo("status")}</th>
            </tr>
          </thead>
          <tbody>
            {grupos.map((g) => (
              <React.Fragment key={g.projetoId}>
                <tr
                  role="button"
                  tabIndex={0}
                  aria-expanded={g.aberto}
                  onClick={() => toggleGrupo(g.projetoId)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      toggleGrupo(g.projetoId);
                    }
                  }}
                  className={cn(
                    "cursor-pointer border-b border-border transition-colors hover:bg-[#f0eeee]/85 focus-visible:outline-none focus-visible:bg-[#f0eeee]/85",
                    g.aberto ? "bg-muted/90" : "bg-muted/40",
                  )}
                >
                  {/* A faixa cobre a tabela INTEIRA. Estava em 10 de 12
                      colunas e morria antes de Valor total e Status,
                      deixando o fim de cada linha de projeto em branco
                      (04/09/2026). */}
                  <td colSpan={TOTAL_DE_COLUNAS} className="p-0">
                    <div className="grid grid-cols-[32px_1fr_auto_auto_auto] items-center gap-4 py-[11px] pl-2 pr-4">
                      <div className="flex items-center justify-center">
                        <span
                          className={cn(
                            "flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-transform duration-150",
                            g.aberto && "rotate-90",
                          )}
                        >
                          <ChevronRight className="h-4 w-4" />
                        </span>
                      </div>
                      {/* Só o nome: o código do projeto não aparece para o
                          usuário (pedido do Tiago, 27/10/2026). */}
                      <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                        <span className="text-[13.5px] font-semibold">
                          {g.nome ?? "Projeto"}
                        </span>
                        <DescritivoPopover
                          rotulo="Descritivo do projeto"
                          codigo={null}
                          nome={g.nome}
                          texto={g.descricao}
                          aberto={descritivoAberto === `g:${g.projetoId}`}
                          onAbertoChange={(v) =>
                            setDescritivoAberto(v ? `g:${g.projetoId}` : null)
                          }
                          rodape={
                            <DescritivoRodapeNota
                              icone={<Pencil className="h-3 w-3 flex-none" />}
                            >
                              Campo obrigatório do projeto · alterar em Editar
                              projeto
                            </DescritivoRodapeNota>
                          }
                        />
                        <span className="h-3 w-px bg-[#dcdcdc]" />
                        <span className="text-xs text-muted-foreground">
                          {g.cliente ?? "—"}
                        </span>
                      </div>
                      <span className="whitespace-nowrap text-[11px] font-semibold uppercase tracking-[0.07em] text-muted-foreground">
                        {g.jobs.length === 1 ? "1 job" : `${g.jobs.length} jobs`}
                      </span>
                      <span className="whitespace-nowrap text-[13px] font-bold tabular-nums">
                        {formatMoney(g.total)}
                      </span>
                      <Link
                        href={`/jobs/projeto/${g.projetoId}`}
                        prefetch={false}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] font-semibold uppercase tracking-[0.06em] text-california-red hover:text-california-red/80"
                      >
                        Visão agregada
                        <ArrowRight className="h-3 w-3" />
                      </Link>
                    </div>
                  </td>
                </tr>

                {g.aberto &&
                  g.jobs.map((j, i) => (
                    <tr
                      key={j.id}
                      role="button"
                      tabIndex={0}
                      onClick={() =>
                        modoEnvio ? alternarSelecao(j) : router.push(`/jobs/${j.id}?from=jobs`)
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          if (modoEnvio) alternarSelecao(j);
                          else router.push(`/jobs/${j.id}?from=jobs`);
                        }
                      }}
                      className={cn(
                        "cursor-pointer border-b border-b-[#f4f2f2] transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:bg-muted/70",
                        modoEnvio &&
                          !selecionados.includes(j.id) &&
                          motivoForaDoLote(j) &&
                          "cursor-not-allowed opacity-50 hover:bg-transparent",
                        modoEnvio &&
                          selecionados.includes(j.id) &&
                          "bg-california-red/[0.05] hover:bg-california-red/[0.08]",
                      )}
                    >
                      {/* Calha da árvore: vertical desce até o meio da última
                          linha, e o traço horizontal encosta no código. */}
                      <td className="relative w-8 px-2 py-3">
                        {modoEnvio ? (
                          // No envio em lote a calha vira a caixa de seleção;
                          // o job que não pode ir mostra o motivo.
                          !selecionados.includes(j.id) && motivoForaDoLote(j) ? (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span
                                  className="mx-auto flex h-4 w-4 items-center justify-center rounded border border-dashed border-border"
                                  aria-label={`${j.codigo} não entra no envio: ${motivoForaDoLote(j)}`}
                                />
                              </TooltipTrigger>
                              <TooltipContent side="right" className="max-w-[320px]">
                                {motivoForaDoLote(j)}
                              </TooltipContent>
                            </Tooltip>
                          ) : (
                            <span className="flex justify-center" onClick={(e) => e.stopPropagation()}>
                              <Checkbox
                                checked={selecionados.includes(j.id)}
                                onCheckedChange={() => alternarSelecao(j)}
                                aria-label={`Selecionar ${j.codigo}`}
                              />
                            </span>
                          )
                        ) : (
                          <>
                            <span
                              aria-hidden="true"
                              className="absolute left-[23px] top-0 w-px bg-[#dad7d7]"
                              style={{
                                height: i === g.jobs.length - 1 ? "50%" : "100%",
                              }}
                            />
                            <span
                              aria-hidden="true"
                              className="absolute left-6 top-1/2 h-px w-[9px] bg-[#dad7d7]"
                            />
                          </>
                        )}
                      </td>
                      {/* Sem quebra: o código partia no hífen ("AMB-" em
                          cima, "1001/26" embaixo). */}
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">
                        <Link
                          href={`/jobs/${j.id}?from=jobs`}
                          prefetch={false}
                          className="text-california-red hover:text-california-red/80"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {j.codigo}
                        </Link>
                      </td>
                      {/* Nome, Marca, Cliente e Responsável quebram até duas
                          linhas; o que passar termina em "…" e aparece
                          inteiro ao passar o mouse. Teto pedido pelo Tiago:
                          a linha do job não cresce sem limite. */}
                      <td className="px-4 py-3 font-medium">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <TruncateTooltip
                            linhas={2}
                            text={j.nome}
                            className="min-w-0"
                          />
                          <DescritivoPopover
                            rotulo="Descritivo do job"
                            codigo={j.codigo}
                            nome={j.nome}
                            texto={j.observacoes}
                            aberto={descritivoAberto === `j:${j.id}`}
                            onAbertoChange={(v) =>
                              setDescritivoAberto(v ? `j:${j.id}` : null)
                            }
                            rodape={
                              <>
                                <DescritivoRodapeNota
                                  icone={
                                    <CheckCircle2 className="h-3 w-3 flex-none" />
                                  }
                                >
                                  Exigido no envio do job para abertura
                                </DescritivoRodapeNota>
                                {/* Troca de cartão sem fechar: o do grupo
                                    assume no lugar deste. Só aparece se o
                                    projeto tiver descritivo — senão o
                                    cartão abriria vazio. */}
                                {g.descricao?.trim() && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDescritivoAberto(`g:${g.projetoId}`)
                                    }
                                    className="flex items-center gap-1.5 text-left text-[11.5px] font-semibold text-california-red hover:text-california-red-hover"
                                  >
                                    <CornerUpLeft className="h-3 w-3 flex-none" />
                                    Ver descritivo do projeto
                                  </button>
                                )}
                              </>
                            }
                          />
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        {j.empresa_nome ? (
                          <span className="inline-flex items-center whitespace-nowrap rounded-full border border-border bg-muted/80 px-2.5 py-0.5 text-[11px] font-medium text-foreground">
                            {j.empresa_nome}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {j.produto?.trim() ? (
                          <TruncateTooltip linhas={2} text={j.produto.trim()} />
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                        {j.regional_nome ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {j.cliente_nome ? (
                          <TruncateTooltip linhas={2} text={j.cliente_nome} />
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {j.responsavel_nome ? (
                          <TruncateTooltip linhas={2} text={j.responsavel_nome} />
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-center text-muted-foreground">
                        {formatDate(j.data_inicio_prevista)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">
                        {formatMoney(j.valor_total)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-center">
                        <Badge
                          className={cn(
                            "whitespace-nowrap border",
                            statusBadgeClasses(j.status),
                          )}
                        >
                          {jobStatusLabel(j.status)}
                        </Badge>
                      </td>
                    </tr>
                  ))}
              </React.Fragment>
            ))}
          </tbody>
        </table>

        {grupos.length === 0 && (
          <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
            <p className="text-sm font-semibold">Nenhum job com esse recorte</p>
            <p className="text-xs text-muted-foreground">
              {meus
                ? "Você não está na equipe de nenhum job que combine com os filtros."
                : "Nenhum job combina com os filtros escolhidos."}
            </p>
            <button
              type="button"
              onClick={() => {
                setMeus(false);
                setStatusFiltro("todos");
                setProdutoFiltro("todos");
                setRegionalFiltro("todas");
                setEmpresaFiltro("todas");
                setBusca("");
                colunas.limpar();
              }}
              className="mt-1 rounded-lg border border-border bg-white px-3.5 py-1.5 text-xs font-semibold hover:border-california-red/40 hover:text-california-red"
            >
              Ver todos os jobs
            </button>
          </div>
        )}
      </div>

      {/* Barra do envio em lote — o mesmo padrão da barra do Faturamento
          Agrupado do Contas a Receber: fixa no rodapé, com o total. */}
      {modoEnvio && (
        <div className="sticky bottom-0 z-20 -mx-1 overflow-hidden rounded-t-2xl border border-b-0 border-california-red/35 bg-white/95 shadow-[0_-4px_16px_-8px_rgba(0,0,0,0.12)] backdrop-blur">
          <div className="flex flex-wrap items-center gap-3.5 bg-california-red/[0.04] px-5 py-2.5">
            <span className="flex items-center gap-2 whitespace-nowrap text-xs font-semibold">
              <Send className="h-3.5 w-3.5 text-california-red" />
              Envio para faturamento
            </span>
            <div className="h-4 w-px bg-california-red/25" />
            <span className="whitespace-nowrap text-xs text-muted-foreground">
              {selecionados.length === 0
                ? "Marque os jobs de um mesmo cliente e de uma mesma empresa"
                : `${selecionados.length} selecionado(s)`}
            </span>
            {selecionados.length > 0 && (
              <span className="whitespace-nowrap font-mono text-sm font-bold tabular-nums" title="Valor total dos jobs; o valor a faturar é conferido no envio">
                {formatMoney(totalDoLote)}
              </span>
            )}
            {primeiraDoLote && (
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-white px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">
                <Building2 className="h-3 w-3" />
                {primeiraDoLote.cliente_nome ?? "Cliente"} · {primeiraDoLote.empresa_nome ?? "Empresa"}
              </span>
            )}
            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={sairDoEnvio}
                className="rounded-lg px-3 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={selecionados.length === 0}
                onClick={() => setLoteAberto(true)}
                className="inline-flex items-center gap-2 rounded-lg bg-california-red px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-california-red-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {selecionados.length > 1 ? `Enviar ${selecionados.length} jobs` : "Enviar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {loteAberto && selecionados.length > 0 && (
        <EnvioEmLoteDialog
          jobIds={selecionados}
          onClose={() => setLoteAberto(false)}
          onEnviado={(r: EnvioEmLoteResultado) => {
            setLoteAberto(false);
            sairDoEnvio();
            setAviso(
              r.qtdJobs === 1
                ? `Job enviado para faturamento em ${r.qtdNotas === 1 ? "1 nota" : `${r.qtdNotas} notas`}.`
                : `${r.qtdJobs} jobs do cliente ${r.cliente} enviados para faturamento em ${r.qtdNotas === 1 ? "1 nota" : `${r.qtdNotas} notas`}. O financeiro recebe as notas já com os seus jobs.`,
            );
            router.refresh();
          }}
        />
      )}

      {aviso && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 shadow-elevated animate-in fade-in slide-in-from-bottom-2"
        >
          <span className="text-sm font-medium text-emerald-800">{aviso}</span>
          <button type="button" onClick={() => setAviso(null)} className="text-emerald-700 hover:text-emerald-900" aria-label="Fechar aviso">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
