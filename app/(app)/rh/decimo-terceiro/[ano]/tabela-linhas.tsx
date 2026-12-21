"use client";

import * as React from "react";
import {
  Pencil,
  ChevronRight,
  ChevronDown,
  TrendingUp,
  Search,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Square,
  CheckSquare,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogEditarLinha } from "./dialog-editar-linha";
import {
  BadgeEstadoLinha,
  estadoDaParcela,
  parcelaAceitaEnvio,
  type EstadoParcela,
  type FolhaResumida,
  type Parcela,
} from "./_components/badge-estado-linha";
import {
  BarraSelecao,
  useSelecaoLinhas,
  type LinhaSelecaoRow,
} from "./_components/barra-selecao";

export interface ParteBreakdownRow {
  primeira_parcela: number;
  segunda_parcela: number;
  desconto_inss: number;
  desconto_irrf: number;
  total_liquido: number;
}

export interface LinhaRow {
  id: string;
  nome: string;
  empresa: string | null;
  tipo_contratacao: string;
  data_admissao: string;
  salario: number;
  /** Parte PJ do salário quando híbrido (= valor_recibo). Null quando não híbrido. */
  valor_recibo: number | null;
  avos: number;
  primeira_parcela: number;
  segunda_parcela: number;
  desconto_inss: number;
  desconto_irrf: number;
  total_liquido: number;
  /** Breakdown pro híbrido (CLT_recibo com valor_recibo). Null caso contrário. */
  parte_clt: ParteBreakdownRow | null;
  parte_pj: ParteBreakdownRow | null;
  editado_manualmente: boolean;
  salario_editado: number | null;
  avos_editado: number | null;
  obs: string | null;
  teve_reajuste_no_ano: boolean;
}

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

function tipoLabel(tipo: string): string {
  switch (tipo) {
    case "clt":
      return "CLT";
    case "clt_recibo":
      return "Híbrido";
    case "pj":
      return "PJ";
    case "mei":
      return "MEI";
    case "estagio":
      return "Estágio";
    case "socio":
      return "Sócio";
    default:
      return tipo;
  }
}

function statusLabel(status: EstadoParcela): string {
  switch (status) {
    case "pendente":
      return "Pendente";
    case "enviada":
      return "Enviada";
    case "aprovada":
      return "Aprovada";
    case "paga":
      return "Paga";
    case "devolvida":
      return "Devolvida";
    case "sem_valor":
      return "Sem valor";
    case "sem_direito":
      return "Sem direito";
  }
}

function formatarData(iso: string): string {
  const [ano, mes, dia] = iso.split("-");
  return `${dia}/${mes}/${ano}`;
}

interface Props {
  linhas: LinhaRow[];
  podeEditar: boolean;
  folhaId: string;
  /** Mapa de linhaId → array de folhas_pagamento resumidas. */
  folhasPorLinha: Record<string, FolhaResumida[]>;
  parcelaAtiva: Parcela;
}

type OrdemCampo = "nome" | "admissao" | "salario";
type OrdemDirecao = "asc" | "desc";

export function TabelaLinhas({
  linhas,
  podeEditar,
  folhaId,
  folhasPorLinha,
  parcelaAtiva,
}: Props) {
  const [linhaAberta, setLinhaAberta] = React.useState<LinhaRow | null>(null);
  const [expandidas, setExpandidas] = React.useState<Set<string>>(new Set());

  // Linhas com folhas para seleção
  const linhasSelecao: LinhaSelecaoRow[] = React.useMemo(
    () =>
      linhas.map((l) => ({
        id: l.id,
        nome: l.nome,
        avos: l.avos,
        primeira_parcela: l.primeira_parcela,
        segunda_parcela: l.segunda_parcela,
        folhas: folhasPorLinha[l.id] ?? [],
      })),
    [linhas, folhasPorLinha],
  );

  const { selecionadas, toggle, limparSelecao, selecionarTodasPendentes } =
    useSelecaoLinhas(linhasSelecao, parcelaAtiva);

  const [busca, setBusca] = React.useState("");
  const [filtroEmpresa, setFiltroEmpresa] = React.useState<string>("__all__");
  const [filtroTipo, setFiltroTipo] = React.useState<string>("__all__");
  const [filtroStatus, setFiltroStatus] = React.useState<string>("__all__");
  const [ordemCampo, setOrdemCampo] = React.useState<OrdemCampo>("nome");
  const [ordemDirecao, setOrdemDirecao] = React.useState<OrdemDirecao>("asc");

  const empresasDisponiveis = React.useMemo(() => {
    const set = new Set<string>();
    for (const l of linhas) if (l.empresa) set.add(l.empresa);
    return Array.from(set).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [linhas]);

  const tiposDisponiveis = React.useMemo(() => {
    const set = new Set<string>();
    for (const l of linhas) set.add(l.tipo_contratacao);
    return Array.from(set);
  }, [linhas]);

  // Ordem estável das opções de status (segue a sequência natural do fluxo)
  const ORDEM_STATUS: EstadoParcela[] = [
    "pendente",
    "enviada",
    "aprovada",
    "paga",
    "devolvida",
    "sem_valor",
    "sem_direito",
  ];

  const statusDisponiveis = React.useMemo(() => {
    const set = new Set<EstadoParcela>();
    for (const l of linhas) {
      const folhasDaLinha = folhasPorLinha[l.id] ?? [];
      set.add(estadoDaParcela(l, parcelaAtiva, folhasDaLinha));
    }
    return ORDEM_STATUS.filter((s) => set.has(s));
  }, [linhas, folhasPorLinha, parcelaAtiva]);

  const linhasFiltradas = React.useMemo(() => {
    const buscaNorm = busca
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .trim();
    const filtradas = linhas.filter((l) => {
      if (filtroEmpresa !== "__all__" && l.empresa !== filtroEmpresa) return false;
      if (filtroTipo !== "__all__" && l.tipo_contratacao !== filtroTipo) return false;
      if (filtroStatus !== "__all__") {
        const folhasDaLinha = folhasPorLinha[l.id] ?? [];
        const estado = estadoDaParcela(l, parcelaAtiva, folhasDaLinha);
        if (estado !== filtroStatus) return false;
      }
      if (buscaNorm) {
        const nomeNorm = l.nome
          .toLowerCase()
          .normalize("NFD")
          .replace(/[̀-ͯ]/g, "");
        if (!nomeNorm.includes(buscaNorm)) return false;
      }
      return true;
    });

    const dir = ordemDirecao === "asc" ? 1 : -1;
    filtradas.sort((a, b) => {
      switch (ordemCampo) {
        case "admissao":
          return dir * a.data_admissao.localeCompare(b.data_admissao);
        case "salario": {
          const sa = a.salario_editado ?? a.salario;
          const sb = b.salario_editado ?? b.salario;
          return dir * (sa - sb);
        }
        default:
          return dir * a.nome.localeCompare(b.nome, "pt-BR");
      }
    });
    return filtradas;
  }, [
    linhas,
    busca,
    filtroEmpresa,
    filtroTipo,
    filtroStatus,
    folhasPorLinha,
    parcelaAtiva,
    ordemCampo,
    ordemDirecao,
  ]);

  function toggleExpansao(id: string) {
    setExpandidas((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleOrdenacao(campo: OrdemCampo) {
    if (ordemCampo === campo) {
      setOrdemDirecao((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setOrdemCampo(campo);
      setOrdemDirecao("asc");
    }
  }

  function limparFiltros() {
    setBusca("");
    setFiltroEmpresa("__all__");
    setFiltroTipo("__all__");
    setFiltroStatus("__all__");
  }

  const temFiltro =
    busca !== "" ||
    filtroEmpresa !== "__all__" ||
    filtroTipo !== "__all__" ||
    filtroStatus !== "__all__";

  if (linhas.length === 0) {
    return (
      <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
        Nenhuma linha nesta folha.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <BarraSelecao
        folhaId={folhaId}
        linhas={linhasSelecao}
        selecionadas={selecionadas}
        parcelaAtiva={parcelaAtiva}
        onLimparSelecao={limparSelecao}
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[260px] flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por nome…"
            className="pl-9"
          />
        </div>

        <div className="min-w-[200px]">
          <Select value={filtroEmpresa} onValueChange={setFiltroEmpresa}>
            <SelectTrigger>
              <SelectValue placeholder="Empresa" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">Todas as empresas</SelectItem>
              {empresasDisponiveis.map((e) => (
                <SelectItem key={e} value={e}>
                  {e}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="min-w-[180px]">
          <Select value={filtroTipo} onValueChange={setFiltroTipo}>
            <SelectTrigger>
              <SelectValue placeholder="Tipo" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">Todos os tipos</SelectItem>
              {tiposDisponiveis.map((t) => (
                <SelectItem key={t} value={t}>
                  {tipoLabel(t)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="min-w-[180px]">
          <Select value={filtroStatus} onValueChange={setFiltroStatus}>
            <SelectTrigger>
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">Todos os status</SelectItem>
              {statusDisponiveis.map((s) => (
                <SelectItem key={s} value={s}>
                  {statusLabel(s)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {temFiltro && (
          <button
            type="button"
            onClick={limparFiltros}
            className="rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted transition-colors"
          >
            Limpar filtros
          </button>
        )}

        <div className="ml-auto text-xs text-muted-foreground">
          {linhasFiltradas.length === linhas.length
            ? `${linhas.length} ${linhas.length === 1 ? "linha" : "linhas"}`
            : `${linhasFiltradas.length} de ${linhas.length}`}
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-border bg-card shadow-soft">
        <table className="w-full border-collapse text-xs">
          <thead className="bg-muted/50 text-[10px] uppercase tracking-wide text-muted-foreground">
            <tr>
              {/* Coluna checkbox: seleção */}
              <th className="px-2 py-2 w-8 text-center">
                <MenuSelecao
                  temSelecionadas={selecionadas.size > 0}
                  parcelaAtiva={parcelaAtiva}
                  onSelecionarTodasPendentes={selecionarTodasPendentes}
                  onLimpar={limparSelecao}
                />
              </th>
              {/* Coluna status */}
              <th className="px-2 py-2 w-24 text-left font-medium">Status</th>
              {/* Coluna expand (híbrido) */}
              <th className="px-2 py-2 w-8"></th>
              <th className="px-2 py-2 text-left font-medium">
                <HeaderOrdenavel
                  label="Colaborador"
                  campo="nome"
                  ordemCampo={ordemCampo}
                  ordemDirecao={ordemDirecao}
                  onClick={() => toggleOrdenacao("nome")}
                  align="left"
                />
              </th>
              <th className="px-2 py-2 text-left font-medium">Empresa</th>
              <th className="px-2 py-2 text-left font-medium">Tipo</th>
              <th className="px-2 py-2 text-left font-medium">
                <HeaderOrdenavel
                  label="Admissão"
                  campo="admissao"
                  ordemCampo={ordemCampo}
                  ordemDirecao={ordemDirecao}
                  onClick={() => toggleOrdenacao("admissao")}
                  align="left"
                />
              </th>
              <th className="px-2 py-2 text-right font-medium">
                <HeaderOrdenavel
                  label="Salário"
                  campo="salario"
                  ordemCampo={ordemCampo}
                  ordemDirecao={ordemDirecao}
                  onClick={() => toggleOrdenacao("salario")}
                  align="right"
                />
              </th>
              <th className="px-2 py-2 text-center font-medium">Avos</th>
              <th
                className="px-2 py-2 text-right font-medium"
                title="1ª parcela — paga em 30/11, sem descontos"
              >
                1ª parc
              </th>
              <th
                className="px-2 py-2 text-right font-medium"
                title="INSS descontado da 2ª parcela"
              >
                INSS
              </th>
              <th
                className="px-2 py-2 text-right font-medium"
                title="IRRF descontado da 2ª parcela"
              >
                IRRF
              </th>
              <th
                className="px-2 py-2 text-right font-medium"
                title="2ª parcela líquida — valor efetivamente pago em 20/12 (bruto menos INSS menos IRRF)"
              >
                2ª parc líq
              </th>
              <th className="px-2 py-2 text-right font-medium">Total líquido</th>
              <th className="px-2 py-2 text-center font-medium w-10"></th>
            </tr>
          </thead>
          <tbody>
            {linhasFiltradas.length === 0 && (
              <tr>
                <td colSpan={15} className="px-4 py-10 text-center text-sm text-muted-foreground">
                  Nenhum colaborador bate com os filtros.
                </td>
              </tr>
            )}
            {linhasFiltradas.map((l) => {
              const ehHibrido = l.parte_clt != null && l.parte_pj != null;
              const expandida = expandidas.has(l.id);
              const folhasDaLinha = folhasPorLinha[l.id] ?? [];
              const estado = estadoDaParcela(l, parcelaAtiva, folhasDaLinha);
              const mostraCheckbox = parcelaAceitaEnvio(estado);
              const estaSelecionada = selecionadas.has(l.id);
              return (
                <React.Fragment key={l.id}>
                  <tr
                    onClick={() => podeEditar && setLinhaAberta(l)}
                    className={`border-t border-border transition-colors ${podeEditar ? "cursor-pointer hover:bg-muted/40" : ""} ${estaSelecionada ? "bg-california-red/5" : ""}`}
                  >
                    {/* Checkbox */}
                    <td className="px-2 py-2 text-center">
                      {mostraCheckbox && (
                        <Checkbox
                          checked={estaSelecionada}
                          onCheckedChange={() => toggle(l.id)}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={`Selecionar ${l.nome}`}
                        />
                      )}
                    </td>
                    {/* Badge de estado */}
                    <td className="px-2 py-2">
                      <BadgeEstadoLinha estado={estado} />
                    </td>
                    {/* Expand (híbrido) */}
                    <td className="px-2 py-2 text-center">
                      {ehHibrido && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleExpansao(l.id);
                          }}
                          aria-label={expandida ? "Recolher" : "Expandir"}
                          className="inline-flex items-center justify-center rounded hover:bg-muted p-1 transition-colors"
                        >
                          {expandida ? (
                            <ChevronDown className="h-4 w-4 text-muted-foreground" />
                          ) : (
                            <ChevronRight className="h-4 w-4 text-muted-foreground" />
                          )}
                        </button>
                      )}
                    </td>
                    <td className="px-2 py-2">
                      <div className="font-medium text-foreground">
                        <span className="uppercase">{l.nome}</span>
                        {l.teve_reajuste_no_ano && (
                          <span
                            title="Teve mudança de salário no ano — considere ajustar via Editar linha pra aplicar retroativo."
                            className="ml-2 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700"
                          >
                            <TrendingUp className="h-3 w-3" />
                            reajuste
                          </span>
                        )}
                      </div>
                      {l.obs && (
                        <div className="text-xs text-muted-foreground mt-0.5">
                          {l.obs}
                        </div>
                      )}
                    </td>
                    <td className="px-2 py-2 text-muted-foreground">
                      {l.empresa ?? "—"}
                    </td>
                    <td className="px-2 py-2">{tipoLabel(l.tipo_contratacao)}</td>
                    <td className="px-2 py-2 text-muted-foreground tabular-nums">
                      {formatarData(l.data_admissao)}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      {brl.format(l.salario_editado ?? l.salario)}
                    </td>
                    <td className="px-2 py-2 text-center tabular-nums">
                      {l.avos_editado ?? l.avos}
                      {l.avos_editado != null && l.avos_editado !== l.avos && (
                        <span
                          title={`Original calculado: ${l.avos}. Override manual.`}
                          className="ml-1 text-amber-600"
                        >
                          *
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      {brl.format(l.primeira_parcela)}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums text-muted-foreground">
                      {brl.format(l.desconto_inss)}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums text-muted-foreground">
                      {brl.format(l.desconto_irrf)}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      {brl.format(
                        l.segunda_parcela - l.desconto_inss - l.desconto_irrf,
                      )}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums font-semibold text-california-red">
                      {brl.format(l.total_liquido)}
                    </td>
                    <td className="px-2 py-2 text-center">
                      {l.editado_manualmente && (
                        <span
                          title="Editado manualmente"
                          className="inline-flex items-center justify-center rounded-full bg-amber-100 p-1 text-amber-700"
                        >
                          <Pencil className="h-3 w-3" />
                        </span>
                      )}
                    </td>
                  </tr>
                  {ehHibrido && expandida && (
                    <>
                      <tr className="bg-muted/20 border-t border-border/50 text-xs">
                        <td className="px-2 py-2"></td>
                        <td className="px-2 py-2"></td>
                        <td className="px-2 py-2"></td>
                        <td className="px-2 py-2 pl-10 text-muted-foreground italic">
                          Parte CLT
                        </td>
                        <td className="px-2 py-2 text-muted-foreground">—</td>
                        <td className="px-2 py-2 text-muted-foreground">CLT</td>
                        <td className="px-2 py-2"></td>
                        <td className="px-2 py-2 text-muted-foreground tabular-nums">
                          {brl.format((l.salario_editado ?? l.salario) - (l.valor_recibo ?? 0))}
                        </td>
                        <td className="px-2 py-2 text-center text-muted-foreground">{l.avos_editado ?? l.avos}</td>
                        <td className="px-2 py-2 text-right tabular-nums">
                          {brl.format(l.parte_clt!.primeira_parcela)}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums text-muted-foreground">
                          {brl.format(l.parte_clt!.desconto_inss)}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums text-muted-foreground">
                          {brl.format(l.parte_clt!.desconto_irrf)}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums">
                          {brl.format(
                            l.parte_clt!.segunda_parcela -
                              l.parte_clt!.desconto_inss -
                              l.parte_clt!.desconto_irrf,
                          )}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums font-medium">
                          {brl.format(l.parte_clt!.total_liquido)}
                        </td>
                        <td className="px-2 py-2"></td>
                      </tr>
                      <tr className="bg-muted/20 border-t border-border/50 text-xs">
                        <td className="px-2 py-2"></td>
                        <td className="px-2 py-2"></td>
                        <td className="px-2 py-2"></td>
                        <td className="px-2 py-2 pl-10 text-muted-foreground italic">
                          Parte PJ (recibo)
                        </td>
                        <td className="px-2 py-2 text-muted-foreground">—</td>
                        <td className="px-2 py-2 text-muted-foreground">PJ</td>
                        <td className="px-2 py-2"></td>
                        <td className="px-2 py-2 text-muted-foreground tabular-nums">
                          {brl.format(l.valor_recibo ?? 0)}
                        </td>
                        <td className="px-2 py-2 text-center text-muted-foreground">{l.avos_editado ?? l.avos}</td>
                        <td className="px-2 py-2 text-right tabular-nums">
                          {brl.format(l.parte_pj!.primeira_parcela)}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums text-muted-foreground">
                          —
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums text-muted-foreground">
                          —
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums">
                          {brl.format(l.parte_pj!.segunda_parcela)}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums font-medium">
                          {brl.format(l.parte_pj!.total_liquido)}
                        </td>
                        <td className="px-2 py-2"></td>
                      </tr>
                    </>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {linhaAberta && (
        <DialogEditarLinha
          linha={linhaAberta}
          onClose={() => setLinhaAberta(null)}
        />
      )}
    </div>
  );
}

function HeaderOrdenavel({
  label,
  campo,
  ordemCampo,
  ordemDirecao,
  onClick,
  align,
}: {
  label: string;
  campo: OrdemCampo;
  ordemCampo: OrdemCampo;
  ordemDirecao: OrdemDirecao;
  onClick: () => void;
  align: "left" | "right";
}) {
  const ativo = ordemCampo === campo;
  const Icon = !ativo
    ? ArrowUpDown
    : ordemDirecao === "asc"
      ? ArrowUp
      : ArrowDown;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1 transition-colors hover:text-foreground ${
        ativo ? "text-foreground" : ""
      } ${align === "right" ? "flex-row-reverse" : ""}`}
    >
      {label}
      <Icon className="h-3 w-3" />
    </button>
  );
}

function MenuSelecao({
  temSelecionadas,
  parcelaAtiva,
  onSelecionarTodasPendentes,
  onLimpar,
}: {
  temSelecionadas: boolean;
  parcelaAtiva: Parcela;
  onSelecionarTodasPendentes: () => void;
  onLimpar: () => void;
}) {
  const [aberto, setAberto] = React.useState(false);

  React.useEffect(() => {
    if (!aberto) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAberto(false);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [aberto]);

  function handleOpcao(fn: () => void) {
    fn();
    setAberto(false);
  }

  return (
    <div className="relative inline-flex">
      <button
        type="button"
        title="Opções de seleção"
        aria-haspopup="listbox"
        aria-expanded={aberto}
        onClick={() => setAberto((v) => !v)}
        className="inline-flex items-center gap-0.5 rounded p-1 text-muted-foreground hover:bg-muted/80 transition-colors"
      >
        {temSelecionadas ? (
          <CheckSquare className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Square className="h-4 w-4" aria-hidden="true" />
        )}
        <ChevronDown className="h-3 w-3" />
      </button>
      {aberto && (
        <>
          {/* backdrop para fechar ao clicar fora */}
          <div
            className="fixed inset-0 z-10"
            onClick={() => setAberto(false)}
          />
          <div className="absolute left-0 top-full z-20 mt-1 w-56 rounded-lg border border-border bg-card shadow-lg text-xs font-normal normal-case tracking-normal text-foreground">
            <button
              type="button"
              className="w-full px-3 py-2 text-left hover:bg-muted/60 rounded-t-lg transition-colors"
              onClick={() => handleOpcao(onSelecionarTodasPendentes)}
            >
              Selecionar todas pendentes da{" "}
              {parcelaAtiva === 1 ? "1ª" : "2ª"} parcela
            </button>
            {temSelecionadas && (
              <button
                type="button"
                className="w-full px-3 py-2 text-left hover:bg-muted/60 rounded-b-lg transition-colors text-muted-foreground"
                onClick={() => handleOpcao(onLimpar)}
              >
                Limpar seleção
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
