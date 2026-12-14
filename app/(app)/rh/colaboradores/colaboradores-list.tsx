"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Search,
  Eye,
  EyeOff,
  AlertCircle,
  AlertTriangle,
  BadgeCheck,
  Check,
  ChevronDown,
  Download,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  UserCheck,
  Users,
  Plus,
  GraduationCap,
  X,
} from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type {
  CadastroStatus,
  ColaboradorLocalizacao,
  GeneroIdentidade,
  TipoContratacao,
} from "@/lib/types";
import type {
  NivelPendencia,
  CampoCritico,
  CampoParcial,
} from "@/lib/rh/pendencias";
import type { AvaliacaoExperiencia } from "@/lib/rh/periodo-experiencia";
import {
  tipoContratacaoLabel,
  localizacaoLabel,
  generoIdentidadeLabel,
  COLABORADOR_LOCALIZACOES,
} from "@/lib/types";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { CardCustoQuadro } from "./card-custo-quadro";
import {
  COLUNAS_EXPORT,
  COLUNAS_PRESELECIONADAS,
  type ColunaExportavel,
} from "./exportar-colaboradores";

export type ColaboradorRow = {
  id: string;
  nome: string;
  tipo_contratacao: TipoContratacao;
  funcao: string;
  status: CadastroStatus;
  data_admissao: string;
  data_encerramento: string | null;
  nivel_codigo: string | null;
  salario_vigente: number | null;
  empresa_id: string | null;
  empresa_nome: string | null;
  regional_id: string | null;
  regional_nome: string | null;
  usa_rateio_empresa: boolean;
  localizacao: ColaboradorLocalizacao | null;
  genero_identidade: GeneroIdentidade | null;
  possui_filhos: boolean | null;
  pendencia_nivel: NivelPendencia;
  pendencia_total: number;
  pendencia_criticas: CampoCritico[];
  pendencia_parciais: CampoParcial[];
  /** Tem login no sistema (user_id != null). */
  tem_acesso: boolean;
  /** Já preencheu o wizard de boas-vindas. */
  perfil_completado: boolean;
  /** Avaliação do período de experiência (45°/90° dias); null se não se aplica ou fora da janela de alerta. */
  experiencia: AvaliacaoExperiencia | null;
  // Campos adicionais usados apenas na exportação (não aparecem na tela).
  cpf: string | null;
  cnpj: string | null;
  email: string | null;
  telefone: string | null;
  data_nascimento: string | null;
  area: string | null;
  banco_codigo: string | null;
  agencia: string | null;
  conta: string | null;
  conta_dv: string | null;
  tipo_conta: string | null;
  pix_chave: string | null;
  tamanho_camiseta: string | null;
};

export type EmpresaOpcao = { id: string; nome: string };
export type RegionalOpcao = { id: string; nome: string; empresa_id: string };

// Sentinel para o bucket "sem valor" em filtros multi-select.
const SEM = "__sem__";
// Sentinel do Hub no filtro de regionais (colaboradores com usa_rateio_empresa=true).
const HUB = "__hub__";

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const OPCOES_TIPO: { value: TipoContratacao; label: string }[] = [
  { value: "pj", label: "PJ" },
  { value: "clt_recibo", label: "Híbrido" },
  { value: "clt", label: "CLT" },
  { value: "estagio", label: "Estágio" },
  { value: "socio", label: "Sócio" },
];

const OPCOES_STATUS: { value: CadastroStatus; label: string }[] = [
  { value: "ativo", label: "Ativos" },
  { value: "inativo", label: "Inativos" },
];

const OPCOES_GENERO: { value: GeneroIdentidade; label: string }[] = [
  "mulher_cis",
  "mulher_trans",
  "homem_cis",
  "homem_trans",
  "nao_binario",
  "outro",
  "prefiro_nao_informar",
].map((g) => ({
  value: g as GeneroIdentidade,
  label: generoIdentidadeLabel(g as GeneroIdentidade),
}));

const OPCOES_FILHO: { value: "sim" | "nao"; label: string }[] = [
  { value: "sim", label: "Com filho" },
  { value: "nao", label: "Sem filho" },
];

export function ColaboradoresList({
  colaboradores,
  empresasOpcoes,
  regionaisOpcoes,
  janelaMesAtual,
  janelaMesAnterior,
  nomeMesAnterior,
  niveisAtivosCount,
}: {
  colaboradores: ColaboradorRow[];
  empresasOpcoes: EmpresaOpcao[];
  regionaisOpcoes: RegionalOpcao[];
  janelaMesAtual: { inicio: string; fim: string };
  janelaMesAnterior: { inicio: string; fim: string };
  nomeMesAnterior: string;
  niveisAtivosCount: number;
}) {
  const router = useRouter();
  const [busca, setBusca] = React.useState("");

  // Catálogos derivados dos dados. Cargos ordenados alfabeticamente para
  // varredura visual; valores vazios/null ignorados.
  const cargosOpcoes = React.useMemo(() => {
    const set = new Set<string>();
    for (const c of colaboradores) {
      if (c.funcao && c.funcao.trim()) set.add(c.funcao.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [colaboradores]);

  // Ids/catálogos "universo" de cada filtro — base para o default "tudo
  // marcado = sem filtro".
  const todosCargos = cargosOpcoes;
  const todosTipos = React.useMemo(() => OPCOES_TIPO.map((o) => o.value), []);
  const todasEmpresas = React.useMemo(
    () => empresasOpcoes.map((e) => e.id),
    [empresasOpcoes],
  );
  const todasRegionais = React.useMemo(
    () => [HUB, ...regionaisOpcoes.map((r) => r.id)],
    [regionaisOpcoes],
  );
  const todasLocalizacoes = React.useMemo(
    () => [...COLABORADOR_LOCALIZACOES, SEM],
    [],
  );
  const todosGeneros = React.useMemo(
    () => [...OPCOES_GENERO.map((o) => o.value), SEM],
    [],
  );
  const todosFilhos = React.useMemo(
    () => [...OPCOES_FILHO.map((o) => o.value), SEM],
    [],
  );

  // Default "todos marcados" em cada filtro. Trocar o universo (ex.: lista
  // de empresas/cargos mudar de uma sessão para outra) não zera o estado:
  // os selecionados se mantêm, e novas opções entram marcadas automático.
  // Default: só Ativos. Inativos entram sob demanda via filtro — evita
  // poluir a lista (e os KPIs derivados) com quem já saiu da agência.
  const [status, setStatus] = React.useState<string[]>(["ativo"]);
  const [tipos, setTipos] = React.useState<string[]>(todosTipos);
  const [cargos, setCargos] = React.useState<string[]>(todosCargos);
  const [empresas, setEmpresas] = React.useState<string[]>(todasEmpresas);
  const [regionais, setRegionais] = React.useState<string[]>(todasRegionais);
  const [localizacoes, setLocalizacoes] =
    React.useState<string[]>(todasLocalizacoes);
  const [generos, setGeneros] = React.useState<string[]>(todosGeneros);
  const [filhos, setFilhos] = React.useState<string[]>(todosFilhos);

  // Novas opções do universo entram como marcadas (mantém semântica "tudo
  // marcado = sem filtro"); opções removidas somem.
  useReconciliarUniverso(cargos, setCargos, todosCargos);
  useReconciliarUniverso(empresas, setEmpresas, todasEmpresas);
  useReconciliarUniverso(regionais, setRegionais, todasRegionais);

  // Ocultos por padrão — decisão de UI pra evitar exposição acidental de
  // salários em telas compartilhadas. O RH clica no ícone da coluna Valor
  // pra revelar.
  const [salariosOcultos, setSalariosOcultos] = React.useState(true);

  // Filtro do banner "Período de experiência": quando ativo, mostra só os
  // colaboradores com marco de 45°/90° na janela de 5 dias (ou já vencido
  // dentro dos 90 dias de experiência).
  const [apenasExperienciaVencendo, setApenasExperienciaVencendo] =
    React.useState(false);

  // Colaboradores dentro da janela de alerta de período de experiência.
  // Ordenados pelo marco mais próximo de vencer (ou mais tempo vencido),
  // pra o banner mostrar os casos mais urgentes primeiro.
  const emExperienciaVencendo = React.useMemo(() => {
    return colaboradores
      .filter((c) => c.experiencia !== null)
      .map((c) => {
        const marco = c.experiencia!.marcos[0];
        return { colaborador: c, marco };
      })
      .sort((a, b) => a.marco.diasAteVencimento - b.marco.diasAteVencimento);
  }, [colaboradores]);

  // Regionais disponíveis no dropdown: quando pelo menos uma empresa está
  // filtrada (recorte efetivo), só mostra as regionais dela; Hub sempre.
  const empresaFiltroAtivo = empresas.length !== todasEmpresas.length;
  const regionaisOpcoesDisponiveis = React.useMemo(() => {
    const base = empresaFiltroAtivo
      ? regionaisOpcoes.filter((r) => empresas.includes(r.empresa_id))
      : regionaisOpcoes;
    return [{ id: HUB, nome: "Hub", empresa_id: "" }, ...base];
  }, [regionaisOpcoes, empresas, empresaFiltroAtivo]);

  const filtered = React.useMemo(() => {
    const q = busca.trim().toLowerCase();
    const statusSet = new Set(status);
    const tiposSet = new Set(tipos);
    const cargosSet = new Set(cargos);
    const empresasSet = new Set(empresas);
    const regionaisSet = new Set(regionais);
    const locSet = new Set(localizacoes);
    const genSet = new Set(generos);
    const filhosSet = new Set(filhos);

    return colaboradores.filter((c) => {
      if (apenasExperienciaVencendo && !c.experiencia) return false;
      if (!statusSet.has(c.status)) return false;
      if (!tiposSet.has(c.tipo_contratacao)) return false;
      if (!cargosSet.has(c.funcao)) return false;

      if (!empresasSet.has(c.empresa_id ?? "__null__")) {
        // Colaborador sem empresa só passa se "sem empresa" estiver marcado —
        // hoje tratamos empresa==null como "não casa com nenhuma opção
        // selecionada", então filtra fora quando o filtro está ativo.
        if (empresaFiltroAtivo) return false;
      }

      // Regional/Hub: casa se a regional id está marcada OU se é Hub e
      // HUB está marcado.
      if (c.usa_rateio_empresa) {
        if (!regionaisSet.has(HUB)) return false;
      } else if (c.regional_id) {
        if (!regionaisSet.has(c.regional_id)) return false;
      } else {
        // Sem regional e sem Hub: só passa se Hub está marcado (bucket
        // "não enquadrado"). Mantém compat com o filtro antigo que só
        // tinha Hub ou regional específica.
        if (!regionaisSet.has(HUB)) return false;
      }

      // Localização
      const locKey = c.localizacao ?? SEM;
      if (!locSet.has(locKey)) return false;

      // Gênero
      const genKey = c.genero_identidade ?? SEM;
      if (!genSet.has(genKey)) return false;

      // Filhos
      const filhoKey =
        c.possui_filhos === true ? "sim" : c.possui_filhos === false ? "nao" : SEM;
      if (!filhosSet.has(filhoKey)) return false;

      if (!q) return true;
      return (
        c.nome.toLowerCase().includes(q) ||
        c.funcao.toLowerCase().includes(q) ||
        (c.empresa_nome ?? "").toLowerCase().includes(q) ||
        (c.regional_nome ?? "").toLowerCase().includes(q)
      );
    });
  }, [
    colaboradores,
    busca,
    status,
    tipos,
    cargos,
    empresas,
    empresaFiltroAtivo,
    regionais,
    localizacoes,
    generos,
    filhos,
    apenasExperienciaVencendo,
  ]);

  const totalFiltrado = React.useMemo(
    () => filtered.reduce((acc, c) => acc + (c.salario_vigente ?? 0), 0),
    [filtered],
  );

  // KPIs derivados do conjunto FILTRADO — os cards reagem ao filtro ativo.
  // Admissões/demissões são contadas pelas datas dentro de cada janela, pra
  // que a comparação com o mês anterior respeite o mesmo recorte.
  const kpis = React.useMemo(() => {
    let ativos = 0;
    let custoAtivos = 0;
    let ativosComSalario = 0;
    let admMes = 0;
    let admPrev = 0;
    let demMes = 0;
    let demPrev = 0;

    for (const c of filtered) {
      if (c.status === "ativo") {
        ativos += 1;
        if (c.salario_vigente != null) {
          custoAtivos += c.salario_vigente;
          ativosComSalario += 1;
        }
      }
      const adm = c.data_admissao?.slice(0, 10);
      if (adm) {
        if (adm >= janelaMesAtual.inicio && adm <= janelaMesAtual.fim) admMes += 1;
        if (adm >= janelaMesAnterior.inicio && adm <= janelaMesAnterior.fim)
          admPrev += 1;
      }
      const dem = c.data_encerramento?.slice(0, 10);
      if (dem) {
        if (dem >= janelaMesAtual.inicio && dem <= janelaMesAtual.fim) demMes += 1;
        if (dem >= janelaMesAnterior.inicio && dem <= janelaMesAnterior.fim)
          demPrev += 1;
      }
    }

    const ativosInicioMes = ativos - admMes + demMes;
    const deltaAtivos = ativos - ativosInicioMes;
    return {
      ativos,
      custoAtivos,
      ativosComSalario,
      ativosSemSalario: ativos - ativosComSalario,
      admMes,
      admPrev,
      demMes,
      demPrev,
      deltaAtivos,
    };
  }, [filtered, janelaMesAtual, janelaMesAnterior]);

  // Export: popover com checkboxes das colunas disponíveis. As colunas
  // da tabela principal (Nome → Alocação) vêm marcadas por default.
  const [colunasExport, setColunasExport] = React.useState<ColunaExportavel[]>(
    COLUNAS_PRESELECIONADAS,
  );
  const [exportOpen, setExportOpen] = React.useState(false);
  const [exportando, setExportando] = React.useState(false);

  async function exportar() {
    if (colunasExport.length === 0 || exportando) return;
    setExportando(true);
    try {
      const { exportarColaboradoresXlsx } = await import(
        "./exportar-colaboradores"
      );
      await exportarColaboradoresXlsx(filtered, colunasExport);
      setExportOpen(false);
    } finally {
      setExportando(false);
    }
  }

  function toggleColuna(key: ColunaExportavel) {
    setColunasExport((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  }

  const exportButton = (
    <Popover open={exportOpen} onOpenChange={setExportOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-background text-foreground shadow-sm transition-all hover:border-california-red/30 hover:text-california-red"
          aria-label="Exportar colaboradores"
          title="Exportar colaboradores"
        >
          <Download className="h-3.5 w-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="bottom"
        avoidCollisions={false}
        className="w-[300px] p-0"
      >
        <div className="border-b border-border px-3 py-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Colunas da planilha
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {filtered.length}{" "}
            {filtered.length === 1 ? "colaborador" : "colaboradores"} no recorte
            atual
          </p>
        </div>
        <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-1.5 text-xs">
          <button
            type="button"
            onClick={() => setColunasExport(COLUNAS_EXPORT.map((c) => c.key))}
            className="rounded-md px-2 py-1 font-medium text-california-red hover:bg-california-red/5"
          >
            Marcar todas
          </button>
          <button
            type="button"
            onClick={() => setColunasExport([])}
            className="rounded-md px-2 py-1 font-medium text-muted-foreground hover:bg-muted"
          >
            Limpar
          </button>
        </div>
        <div className="max-h-72 overflow-y-auto py-1">
          {COLUNAS_EXPORT.map((c) => {
            const marcado = colunasExport.includes(c.key);
            return (
              <button
                type="button"
                key={c.key}
                onClick={() => toggleColuna(c.key)}
                className={cn(
                  "flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-accent",
                  marcado && "bg-accent/40",
                )}
              >
                <span
                  className={cn(
                    "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                    marcado
                      ? "border-california-red bg-california-red text-white"
                      : "border-border bg-white",
                  )}
                >
                  {marcado && <Check className="h-3 w-3" />}
                </span>
                <span className="truncate">{c.label}</span>
              </button>
            );
          })}
        </div>
        <div className="border-t border-border p-2">
          <button
            type="button"
            onClick={exportar}
            disabled={colunasExport.length === 0 || exportando}
            className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-california-red px-3 text-xs font-semibold text-white transition-colors hover:bg-california-red-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {exportando ? "Exportando..." : "Exportar planilha"}
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Colaboradores"
        description="Quadro atual da agência, valor total da folha e alocação por empresa e regional. Clique em um colaborador para ver o detalhe."
        icon={Users}
        topActions={
          <>
            {exportButton}
            <Link
              href="/rh/colaboradores/niveis"
              prefetch={false}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 text-[13px] font-semibold text-foreground shadow-sm hover:border-california-red/30 hover:text-california-red transition-all"
            >
              <GraduationCap className="h-3.5 w-3.5" />
              Níveis
              {niveisAtivosCount > 0 && (
                <span className="text-xs font-medium text-muted-foreground">
                  ({niveisAtivosCount})
                </span>
              )}
            </Link>
            <Link
              href="/rh/colaboradores/novo"
              prefetch={false}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-california-red px-3.5 text-[13px] font-semibold text-white shadow-sm hover:bg-california-red-hover hover:shadow-brand transition-all"
            >
              <Plus className="h-3.5 w-3.5" />
              Novo colaborador
            </Link>
          </>
        }
      />
      {/* KPIs — refletem os filtros aplicados abaixo (não o banco inteiro). */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          icone={<UserCheck className="h-4 w-4" />}
          rotulo="Colaboradores ativos"
          valorPrincipal={String(kpis.ativos)}
          rodape={
            <DeltaAbsoluto
              diff={kpis.deltaAtivos}
              legenda="vs início do mês"
              zeroLabel="Sem mudança no mês"
            />
          }
        />
        <CardCustoQuadro
          valor={kpis.custoAtivos}
          colaboradoresComSalario={kpis.ativosComSalario}
          colaboradoresSemSalario={kpis.ativosSemSalario}
        />
        <KpiCard
          icone={<ArrowUpRight className="h-4 w-4" />}
          rotulo="Admissões no mês"
          valorPrincipal={String(kpis.admMes)}
          rodape={
            <DeltaAbsoluto
              diff={kpis.admMes - kpis.admPrev}
              legenda={`vs ${nomeMesAnterior} (${kpis.admPrev})`}
              zeroLabel={`Mesma coisa vs ${nomeMesAnterior}`}
            />
          }
          tom={kpis.admMes > 0 ? "verde" : undefined}
        />
        <KpiCard
          icone={<ArrowDownRight className="h-4 w-4" />}
          rotulo="Demissões no mês"
          valorPrincipal={String(kpis.demMes)}
          rodape={
            <DeltaAbsoluto
              diff={kpis.demMes - kpis.demPrev}
              legenda={`vs ${nomeMesAnterior} (${kpis.demPrev})`}
              zeroLabel={`Mesma coisa vs ${nomeMesAnterior}`}
              inverterCor
            />
          }
          tom={kpis.demMes > 0 ? "vermelho" : undefined}
        />
      </div>

      {/* Banner condicional de período de experiência. Só renderiza quando
          há CLT/estagiário com marco (45°/90°) na janela de 5 dias — ou já
          vencido mas ainda nos 90 dias totais. Tom amarelo quando só há
          "próximos"; vermelho quando há algum vencido. */}
      <BannerExperiencia
        itens={emExperienciaVencendo}
        filtroAtivo={apenasExperienciaVencendo}
        onToggleFiltro={() => setApenasExperienciaVencendo((v) => !v)}
      />

      {/* Linha de filtros: busca + 8 multi-select em UMA linha só. Larguras
          enxutas pra caber em viewports de uns 1400 px pra cima sem scroll
          horizontal — o resumo "N selecionados" já serve quando o filtro
          está apertado, e o texto inteiro aparece abrindo o popover. O
          botão de exportar vive no PageHeader (topActions), não aqui. */}
      <div className="flex flex-nowrap items-center gap-2">
        <div className="relative flex shrink-0 items-center">
          <Search className="absolute left-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <input
            type="text"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar..."
            className="h-9 w-40 rounded-lg border border-border bg-white pl-[30px] pr-3 text-xs text-foreground outline-none focus:border-california-red/40"
          />
        </div>
        <FiltroMulti
          label="Status"
          opcoes={OPCOES_STATUS.map((o) => ({ value: o.value, label: o.label }))}
          selecionados={status}
          onChange={setStatus}
          largura="w-[115px]"
        />
        <FiltroMulti
          label="Cargo"
          opcoes={cargosOpcoes.map((c) => ({ value: c, label: c }))}
          selecionados={cargos}
          onChange={setCargos}
          largura="w-[135px]"
        />
        <FiltroMulti
          label="Tipo"
          opcoes={OPCOES_TIPO.map((o) => ({ value: o.value, label: o.label }))}
          selecionados={tipos}
          onChange={setTipos}
          largura="w-[115px]"
        />
        <FiltroMulti
          label="Empresa"
          opcoes={empresasOpcoes.map((e) => ({ value: e.id, label: e.nome }))}
          selecionados={empresas}
          onChange={setEmpresas}
          largura="w-[135px]"
        />
        <FiltroMulti
          label="Regional"
          opcoes={regionaisOpcoesDisponiveis.map((r) => ({
            value: r.id,
            label: r.nome,
          }))}
          selecionados={regionais}
          onChange={setRegionais}
          largura="w-[135px]"
        />
        <FiltroMulti
          label="Localização"
          opcoes={[
            ...COLABORADOR_LOCALIZACOES.map((l) => ({
              value: l,
              label: localizacaoLabel(l),
            })),
            { value: SEM, label: "Não informado" },
          ]}
          selecionados={localizacoes}
          onChange={setLocalizacoes}
          largura="w-[150px]"
        />
        <FiltroMulti
          label="Gênero"
          opcoes={[
            ...OPCOES_GENERO,
            { value: SEM, label: "Não informado" },
          ]}
          selecionados={generos}
          onChange={setGeneros}
          largura="w-[125px]"
        />
        <FiltroMulti
          label="Filhos"
          opcoes={[...OPCOES_FILHO, { value: SEM, label: "Não informado" }]}
          selecionados={filhos}
          onChange={setFilhos}
          largura="w-[115px]"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border py-16 text-center">
          <p className="text-sm text-muted-foreground">
            Nenhum colaborador corresponde aos filtros.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-muted/40">
              <tr>
                <th className="px-4 py-3 text-left font-medium text-muted-foreground">
                  Nome
                </th>
                <th className="px-4 py-3 text-left font-medium text-muted-foreground">
                  Função
                </th>
                <th className="px-4 py-3 text-right font-medium text-muted-foreground w-32">
                  <span className="inline-flex items-center gap-1.5">
                    Valor
                    <button
                      type="button"
                      onClick={() => setSalariosOcultos((v) => !v)}
                      className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                      aria-label={
                        salariosOcultos ? "Mostrar salários" : "Esconder salários"
                      }
                      title={
                        salariosOcultos ? "Mostrar salários" : "Esconder salários"
                      }
                    >
                      {salariosOcultos ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </span>
                </th>
                <th className="px-4 py-3 text-left font-medium text-muted-foreground w-28">
                  Contrato
                </th>
                <th className="px-4 py-3 text-left font-medium text-muted-foreground w-40">
                  Regional
                </th>
                <th className="px-4 py-3 text-left font-medium text-muted-foreground w-36">
                  Localização
                </th>
                <th className="px-4 py-3 text-left font-medium text-muted-foreground w-64">
                  Alocação
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => router.push(`/rh/colaboradores/${c.id}`)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      router.push(`/rh/colaboradores/${c.id}`);
                    }
                  }}
                  className={`cursor-pointer border-b border-border last:border-0 transition-colors hover:bg-muted/50 ${
                    c.status === "inativo" ? "opacity-60" : ""
                  }`}
                >
                  <td className="px-4 py-3 font-medium">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Link
                        href={`/rh/colaboradores/${c.id}`}
                        prefetch={false}
                        onClick={(e) => e.stopPropagation()}
                        className="uppercase hover:text-california-red transition-colors"
                      >
                        {c.nome}
                      </Link>
                      {c.tem_acesso &&
                        c.tipo_contratacao !== "socio" &&
                        (c.perfil_completado ? (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span
                                className="inline-flex items-center text-sky-600 cursor-help"
                                onClick={(e) => e.stopPropagation()}
                                aria-label="Formulário preenchido"
                              >
                                <BadgeCheck className="h-4 w-4 fill-sky-100" />
                              </span>
                            </TooltipTrigger>
                            <TooltipContent side="bottom" align="start">
                              Formulário preenchido
                            </TooltipContent>
                          </Tooltip>
                        ) : (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span
                                className="inline-flex items-center text-california-red cursor-help"
                                onClick={(e) => e.stopPropagation()}
                                aria-label="Formulário pendente"
                              >
                                <AlertCircle className="h-4 w-4" />
                              </span>
                            </TooltipTrigger>
                            <TooltipContent side="bottom" align="start">
                              Formulário pendente
                            </TooltipContent>
                          </Tooltip>
                        ))}
                      {c.status === "inativo" && (
                        <span className="text-xs text-muted-foreground">
                          (inativo)
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {c.funcao}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums font-medium">
                    {c.salario_vigente == null
                      ? "—"
                      : salariosOcultos
                        ? "R$ ●●●●●●"
                        : brl.format(c.salario_vigente)}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {tipoContratacaoLabel(c.tipo_contratacao)}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {c.usa_rateio_empresa
                      ? "Hub"
                      : c.regional_nome ?? "—"}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {c.localizacao ?? "—"}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {formatarAlocacao(c)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-border bg-muted/30">
              <tr>
                <td
                  colSpan={2}
                  className="px-4 py-3 text-xs font-medium text-muted-foreground"
                >
                  {filtered.length}{" "}
                  {filtered.length === 1 ? "colaborador" : "colaboradores"}
                </td>
                <td className="px-4 py-3 text-right tabular-nums font-semibold">
                  {salariosOcultos ? "R$ ●●●●●●" : brl.format(totalFiltrado)}
                </td>
                <td colSpan={4} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}

function formatarAlocacao(c: ColaboradorRow): string {
  if (!c.empresa_nome) return "—";
  if (c.usa_rateio_empresa) return `${c.empresa_nome} · Hub`;
  if (c.regional_nome) return `${c.empresa_nome} · ${c.regional_nome}`;
  return c.empresa_nome;
}

/**
 * Multi-select de filtro no padrão "tudo marcado = sem filtro". Mostra:
 *   - "{label}: Todos" quando tudo está marcado,
 *   - "{label}: {0 selecionados}" quando nada está marcado,
 *   - "{label}: {primeiro}" quando 1 está marcado,
 *   - "{label}: {N} selecionados" quando 2+ estão marcados.
 *
 * Inclui ações "Marcar todos" e "Limpar" no cabeçalho do popover. O
 * universo da lista é o conjunto de opções recebidas — não guarda estado
 * de "o que é universo" por fora, então novas opções do pai precisam ser
 * reconciliadas antes de chegar aqui (ver useReconciliarUniverso).
 */
function FiltroMulti({
  label,
  opcoes,
  selecionados,
  onChange,
  largura,
}: {
  label: string;
  opcoes: { value: string; label: string }[];
  selecionados: string[];
  onChange: (v: string[]) => void;
  largura: string;
}) {
  const [open, setOpen] = React.useState(false);
  const selSet = React.useMemo(() => new Set(selecionados), [selecionados]);
  const todasMarcadas =
    opcoes.length > 0 && opcoes.every((o) => selSet.has(o.value));
  const nenhumaMarcada = opcoes.every((o) => !selSet.has(o.value));

  const resumo = React.useMemo(() => {
    if (todasMarcadas) return "Todos";
    const marcados = opcoes.filter((o) => selSet.has(o.value));
    if (marcados.length === 0) return "Nenhum";
    if (marcados.length === 1) return marcados[0].label;
    return `${marcados.length} selecionados`;
  }, [opcoes, selSet, todasMarcadas]);

  function alternar(v: string) {
    if (selSet.has(v)) {
      onChange(selecionados.filter((x) => x !== v));
    } else {
      onChange([...selecionados, v]);
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "inline-flex h-9 shrink-0 items-center justify-between gap-1.5 rounded-lg border border-input bg-white px-2.5 text-[13px] text-foreground outline-none hover:border-california-red/40",
            !todasMarcadas && "border-california-red/40 bg-california-red/5",
            largura,
          )}
        >
          <span className="truncate text-left">
            <span className="font-medium text-muted-foreground">{label}:</span>{" "}
            <span>{resumo}</span>
          </span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        side="bottom"
        avoidCollisions={false}
        className="w-[260px] p-0"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border p-2 text-xs">
          <button
            type="button"
            onClick={() => onChange(opcoes.map((o) => o.value))}
            disabled={todasMarcadas}
            className="rounded-md px-2 py-1 font-medium text-california-red hover:bg-california-red/5 disabled:opacity-40 disabled:hover:bg-transparent"
          >
            Marcar todos
          </button>
          <button
            type="button"
            onClick={() => onChange([])}
            disabled={nenhumaMarcada}
            className="rounded-md px-2 py-1 font-medium text-muted-foreground hover:bg-muted disabled:opacity-40 disabled:hover:bg-transparent"
          >
            Limpar
          </button>
        </div>
        <div className="max-h-64 overflow-y-auto py-1">
          {opcoes.length === 0 && (
            <p className="px-3 py-2 text-sm text-muted-foreground">
              Nenhuma opção.
            </p>
          )}
          {opcoes.map((o) => {
            const marcado = selSet.has(o.value);
            return (
              <button
                type="button"
                key={o.value}
                onClick={() => alternar(o.value)}
                className={cn(
                  "flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-accent",
                  marcado && "bg-accent/40",
                )}
              >
                <span
                  className={cn(
                    "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                    marcado
                      ? "border-california-red bg-california-red text-white"
                      : "border-border bg-white",
                  )}
                >
                  {marcado && <Check className="h-3 w-3" />}
                </span>
                <span className="truncate">{o.label}</span>
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function KpiCard({
  icone,
  rotulo,
  valorPrincipal,
  rodape,
  destaque,
  tom,
}: {
  icone: React.ReactNode;
  rotulo: string;
  valorPrincipal: string;
  rodape: React.ReactNode;
  destaque?: boolean;
  tom?: "verde" | "vermelho";
}) {
  const corValor =
    tom === "verde" && valorPrincipal !== "0"
      ? "text-emerald-700"
      : tom === "vermelho" && valorPrincipal !== "0"
        ? "text-california-red"
        : "text-foreground";
  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-soft flex flex-col justify-between min-h-[128px]">
      <div className="flex items-center gap-2 text-muted-foreground">
        <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-california-red/10 text-california-red">
          {icone}
        </span>
        <span className="text-xs font-semibold uppercase tracking-wide">
          {rotulo}
        </span>
      </div>
      <div className="mt-3">
        <p
          className={`font-bold tabular-nums leading-none ${
            destaque ? "text-3xl" : "text-2xl"
          } ${corValor}`}
        >
          {valorPrincipal}
        </p>
        <div className="mt-2">{rodape}</div>
      </div>
    </div>
  );
}

function DeltaAbsoluto({
  diff,
  legenda,
  zeroLabel,
  inverterCor,
}: {
  diff: number;
  legenda: string;
  zeroLabel: string;
  inverterCor?: boolean;
}) {
  if (diff === 0) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
        <Minus className="h-3 w-3" />
        {zeroLabel}
      </span>
    );
  }
  const positivo = diff > 0;
  const eBom = inverterCor ? !positivo : positivo;
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-medium ${
        eBom ? "text-emerald-700" : "text-california-red"
      }`}
    >
      {positivo ? (
        <ArrowUpRight className="h-3 w-3" />
      ) : (
        <ArrowDownRight className="h-3 w-3" />
      )}
      {positivo ? "+" : ""}
      {diff} {legenda}
    </span>
  );
}

/**
 * Garante que o estado de um filtro reflita o universo atual: opções novas
 * entram marcadas (preserva "tudo marcado = sem filtro"); opções que saíram
 * do universo somem do estado.
 */
function useReconciliarUniverso(
  selecionados: string[],
  setSelecionados: (v: string[]) => void,
  universo: string[],
) {
  React.useEffect(() => {
    const selSet = new Set(selecionados);
    const univSet = new Set(universo);
    // Novas opções: entram marcadas.
    const novas = universo.filter((v) => !selSet.has(v));
    // Opções que sumiram: removidas do estado.
    const sobreviventes = selecionados.filter((v) => univSet.has(v));
    if (novas.length === 0 && sobreviventes.length === selecionados.length) {
      return;
    }
    setSelecionados([...sobreviventes, ...novas]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [universo]);
}

type ItemExperiencia = {
  colaborador: ColaboradorRow;
  marco: {
    marco: 45 | 90;
    diasAteVencimento: number;
    vencido: boolean;
  };
};

function textoDoMarco(m: ItemExperiencia["marco"]): string {
  const prefixo = m.marco === 45 ? "45 dias" : "90 dias";
  if (m.diasAteVencimento === 0) return `${prefixo} vence hoje`;
  if (m.diasAteVencimento === 1) return `${prefixo} em 1 dia`;
  if (m.diasAteVencimento > 1) return `${prefixo} em ${m.diasAteVencimento} dias`;
  if (m.diasAteVencimento === -1) return `${prefixo} venceu há 1 dia`;
  return `${prefixo} venceu há ${Math.abs(m.diasAteVencimento)} dias`;
}

function BannerExperiencia({
  itens,
  filtroAtivo,
  onToggleFiltro,
}: {
  itens: ItemExperiencia[];
  filtroAtivo: boolean;
  onToggleFiltro: () => void;
}) {
  if (itens.length === 0) return null;

  const temVencido = itens.some((i) => i.marco.vencido);
  const visiveis = itens.slice(0, 3);
  const extras = itens.length - visiveis.length;

  const tomClasses = temVencido
    ? "border-california-red/30 bg-california-red/5"
    : "border-amber-300/60 bg-amber-50";
  const tomIcone = temVencido ? "text-california-red" : "text-amber-700";
  const tomTitulo = temVencido ? "text-california-red" : "text-amber-900";

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border px-4 py-3 text-sm",
        tomClasses,
      )}
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-2">
        {temVencido ? (
          <AlertCircle className={cn("h-4 w-4 shrink-0", tomIcone)} />
        ) : (
          <AlertTriangle className={cn("h-4 w-4 shrink-0", tomIcone)} />
        )}
        <span className={cn("font-semibold", tomTitulo)}>
          Período de experiência
        </span>
      </div>
      <div className="flex flex-1 flex-wrap items-center gap-x-3 gap-y-1 text-foreground/80">
        {visiveis.map((item, idx) => (
          <React.Fragment key={item.colaborador.id}>
            {idx > 0 && (
              <span className="text-muted-foreground/50" aria-hidden="true">
                ·
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <Link
                href={`/rh/colaboradores/${item.colaborador.id}`}
                prefetch={false}
                className="font-medium text-foreground hover:text-california-red hover:underline underline-offset-2"
              >
                {item.colaborador.nome}
              </Link>
              <span
                className={cn(
                  "text-xs",
                  item.marco.vencido ? "text-california-red" : "text-muted-foreground",
                )}
              >
                {textoDoMarco(item.marco)}
              </span>
            </span>
          </React.Fragment>
        ))}
        {extras > 0 && (
          <span className="text-xs text-muted-foreground">
            · e mais {extras}
          </span>
        )}
      </div>
      <button
        type="button"
        onClick={onToggleFiltro}
        className={cn(
          "inline-flex h-7 shrink-0 items-center gap-1 rounded-md border px-2.5 text-xs font-semibold transition-colors",
          filtroAtivo
            ? "border-foreground/20 bg-white text-foreground hover:border-foreground/40"
            : temVencido
              ? "border-california-red/30 bg-white text-california-red hover:bg-california-red/5"
              : "border-amber-400/50 bg-white text-amber-900 hover:bg-amber-100",
        )}
      >
        {filtroAtivo ? (
          <>
            <X className="h-3 w-3" />
            Limpar filtro
          </>
        ) : (
          <>Ver todos ({itens.length})</>
        )}
      </button>
    </div>
  );
}

