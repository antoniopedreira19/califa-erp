"use client";

// As regras e os membros do Comitê de Aprovações (decisão 223), como no
// protótipo aprovado: cada regra com a chave dela, os membros com o
// "Adicionar" e o administrador aprovando direto na tela. Nada grava até
// "Salvar regras".
import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Info, Plus, Trash2 } from "lucide-react";
import { Combobox } from "@/components/ui/combobox";
import { MultiSelect } from "@/components/ui/multi-select";
import type { RegraDaDupla } from "@/lib/comite-dupla";
import type { RegraDaNegociada } from "@/lib/comite-negociada";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn, initials } from "@/lib/utils";
import { formatDataAsHoraBr } from "@/lib/formatar-data-hora";
import { REGRAS_PADRAO_DO_COMITE, type RegrasDoComite } from "@/lib/calculos/limites-orcamento";
import { roleLabel, type AppRole } from "@/lib/types";
import { removerMembroDoComite, salvarDuplaDoComite, salvarNegociadaDoComite, salvarRegrasDoComite } from "./actions";
import { DialogEditarEscopo } from "./_componentes/dialog-editar-escopo";
import { DialogAdicionarMembro } from "./_componentes/dialog-adicionar-membro";
import type { DuplaNasConfiguracoes, MembroDoComite, UsuarioParaComite } from "./tipos";

function Chave({ ligada, onChange, rotulo }: { ligada: boolean; onChange: (v: boolean) => void; rotulo: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligada}
      aria-label={rotulo}
      onClick={() => onChange(!ligada)}
      className={cn(
        "relative inline-flex h-5 w-9 flex-none items-center rounded-full border-2 border-transparent transition-colors",
        ligada ? "bg-california-red" : "bg-muted-foreground/30",
      )}
    >
      <span
        className={cn(
          "inline-block h-4 w-4 rounded-full bg-white shadow transition-transform",
          ligada ? "translate-x-4" : "translate-x-0",
        )}
      />
    </button>
  );
}

function Regra({
  titulo,
  descricao,
  ligada,
  onLigar,
  children,
}: {
  titulo: string;
  descricao: string;
  ligada: boolean;
  onLigar: (v: boolean) => void;
  children?: React.ReactNode;
}) {
  return (
    <div className={cn("flex items-start gap-4 border-b border-border/70 px-5 py-4 last:border-0", !ligada && "bg-muted/20")}>
      <div className="pt-0.5">
        <Chave ligada={ligada} onChange={onLigar} rotulo={titulo} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{titulo}</p>
        <p className="mt-0.5 max-w-3xl text-[12.5px] leading-snug text-muted-foreground">{descricao}</p>
        {children && <div className={cn("mt-3", !ligada && "pointer-events-none opacity-50")}>{children}</div>}
      </div>
    </div>
  );
}

const numeroParaTexto = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const textoParaNumero = (s: string) => {
  const limpo = s.replace(/\./g, "").replace(",", ".");
  const n = Number(limpo);
  return Number.isFinite(n) ? n : NaN;
};

function CampoNumero({
  valor,
  onChange,
  prefixo,
  sufixo,
  largura,
  rotulo,
}: {
  valor: string;
  onChange: (v: string) => void;
  prefixo?: string;
  sufixo?: string;
  largura: string;
  rotulo: string;
}) {
  return (
    <span className="relative inline-flex items-center">
      {prefixo && <span className="pointer-events-none absolute left-3 text-sm text-muted-foreground">{prefixo}</span>}
      <input
        inputMode="decimal"
        aria-label={rotulo}
        value={valor}
        onChange={(e) => onChange(e.target.value.replace(/[^\d,.]/g, ""))}
        className={cn(
          "h-10 rounded-lg border border-border bg-white text-right font-mono text-sm font-semibold focus:border-california-red focus:outline-none",
          largura,
          prefixo ? "pl-9 pr-3" : "pl-3",
          sufixo ? "pr-8" : "",
        )}
      />
      {sufixo && <span className="pointer-events-none absolute right-3 text-sm text-muted-foreground">{sufixo}</span>}
    </span>
  );
}

/** As regras como o formulário as edita: os números em texto. */
interface Rascunho {
  resultadoLigado: boolean;
  resultadoMinimo: string;
  planejadoLigado: boolean;
  ppLigado: boolean;
  linhasVermelhas: boolean;
  toleranciaLigada: boolean;
  toleranciaValor: string;
  toleranciaPct: string;
  adminDireto: boolean;
  excecaoLigada: boolean;
  membros: string[];
  /** Decisão 354: a regra das duas aprovações nos Pagamentos Atrasados. */
  dupla: RegraDaDupla;
  /** Decisão 366: a PP com condição negociada e quem a aprova. */
  negociada: RegraDaNegociada;
}

function rascunhoDe(r: RegrasDoComite, membros: string[], dupla: RegraDaDupla, negociada: RegraDaNegociada): Rascunho {
  return {
    resultadoLigado: r.resultadoLigado,
    resultadoMinimo: numeroParaTexto(r.resultadoMinimo),
    planejadoLigado: r.planejadoLigado,
    ppLigado: r.ppLigado,
    linhasVermelhas: r.linhasVermelhas,
    toleranciaLigada: r.toleranciaLigada,
    toleranciaValor: numeroParaTexto(r.toleranciaValor),
    toleranciaPct: numeroParaTexto(r.toleranciaPct),
    adminDireto: r.adminDireto,
    excecaoLigada: r.excecaoLigada,
    membros: [...membros].sort(),
    dupla: { ...dupla, outrosIds: [...dupla.outrosIds] },
    negociada: { ligada: negociada.ligada, aprovadoresIds: [...negociada.aprovadoresIds] },
  };
}

function papelDe(papel: string | null) {
  if (!papel) return "";
  try {
    return roleLabel(papel as AppRole);
  } catch {
    return "";
  }
}

export function Configuracoes({
  regras,
  membros,
  usuarios,
  ultimaAlteracao,
  souAdministrador,
  dupla,
  negociada,
}: {
  regras: RegrasDoComite;
  membros: MembroDoComite[];
  usuarios: UsuarioParaComite[];
  ultimaAlteracao: { por: string | null; em: string } | null;
  souAdministrador: boolean;
  dupla: DuplaNasConfiguracoes;
  negociada: RegraDaNegociada;
}) {
  const router = useRouter();
  const salvo = React.useMemo(
    () => rascunhoDe(regras, membros.map((m) => m.userId), dupla.regra, negociada),
    [regras, membros, dupla.regra, negociada],
  );
  const [c, setC] = React.useState<Rascunho>(salvo);
  React.useEffect(() => setC(salvo), [salvo]);
  const [erro, setErro] = React.useState<string | null>(null);
  const [salvando, startTransition] = React.useTransition();
  const [dialogEscopo, setDialogEscopo] = React.useState<{ membroId: string; nome: string } | null>(null);
  const [dialogAdicionar, setDialogAdicionar] = React.useState(false);
  const mudou = JSON.stringify(c) !== JSON.stringify(salvo);
  const set = <K extends keyof Rascunho>(k: K, v: Rascunho[K]) => setC((a) => ({ ...a, [k]: v }));

  const nomes = new Map<string, { nome: string; papel: string | null }>([
    ...usuarios.map((u) => [u.id, { nome: u.nome, papel: null }] as const),
    ...membros.map((m) => [m.userId, { nome: m.nome, papel: m.papel }] as const),
  ]);
  // Mapa de userId → MembroDoComite completo (para escopo e projetosCount)
  const membrosPorUserId = new Map(membros.map((m) => [m.userId, m]));
  const listaDeMembros = c.membros
    .map((id) => ({ id, ...(nomes.get(id) ?? { nome: "—", papel: null }) }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const foraDoComite = usuarios.filter((u) => !c.membros.includes(u.id));

  function salvar() {
    setErro(null);
    const r: RegrasDoComite = {
      resultadoLigado: c.resultadoLigado,
      resultadoMinimo: textoParaNumero(c.resultadoMinimo),
      planejadoLigado: c.planejadoLigado,
      ppLigado: c.ppLigado,
      linhasVermelhas: c.linhasVermelhas,
      toleranciaLigada: c.toleranciaLigada,
      toleranciaValor: textoParaNumero(c.toleranciaValor),
      toleranciaPct: textoParaNumero(c.toleranciaPct),
      adminDireto: c.adminDireto,
      excecaoLigada: c.excecaoLigada,
    };
    const saem = salvo.membros.filter((id) => !c.membros.includes(id));
    const duplaMudou = JSON.stringify(c.dupla) !== JSON.stringify(salvo.dupla);
    if (duplaMudou && c.dupla.ligada) {
      if (!c.dupla.projetoFinanceiroId) return setErro("Escolha o projeto unificado dos Pagamentos Atrasados.");
      if (!c.dupla.obrigatorioId) return setErro("Escolha quem aprova obrigatoriamente nos Pagamentos Atrasados.");
      if (c.dupla.outrosIds.length === 0) return setErro("Escolha ao menos um membro para a segunda aprovação.");
    }
    const negociadaMudou = JSON.stringify(c.negociada) !== JSON.stringify(salvo.negociada);
    if (negociadaMudou && c.negociada.ligada && c.negociada.aprovadoresIds.length === 0) {
      return setErro("Escolha ao menos uma pessoa para aprovar a condição negociada.");
    }
    if (c.negociada.ligada && saem.some((id) => c.negociada.aprovadoresIds.includes(id))) {
      return setErro("Tire a pessoa da lista da condição negociada antes de tirá-la de Aprovações.");
    }
    // Quem sai de Aprovações não pode continuar aprovando os Pagamentos Atrasados.
    const naDupla = [c.dupla.obrigatorioId, ...c.dupla.outrosIds];
    if (c.dupla.ligada && saem.some((id) => naDupla.includes(id))) {
      return setErro("Tire a pessoa da regra dos Pagamentos Atrasados antes de tirá-la de Aprovações.");
    }
    startTransition(async () => {
      const res = await salvarRegrasDoComite(r);
      if (!res.ok) return setErro(res.message);
      if (duplaMudou) {
        const d = await salvarDuplaDoComite(c.dupla);
        if (!d.ok) return setErro(d.message);
      }
      if (negociadaMudou) {
        const n = await salvarNegociadaDoComite(c.negociada);
        if (!n.ok) return setErro(n.message);
      }
      for (const id of saem) {
        const m = await removerMembroDoComite(id);
        if (!m.ok) return setErro(m.message);
      }
      router.refresh();
    });
  }

  return (
    <div className="space-y-6 pb-24">
      <div className="flex items-start gap-3 rounded-2xl border border-border bg-card px-5 py-4 shadow-soft">
        <Info className="mt-0.5 h-4 w-4 flex-none text-muted-foreground" />
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          Quem esbarra numa regra ligada envia o pedido para cá — o “Aprovar versão” do GP e o “Gerar PP” viram
          “Solicitar aprovação”. Aprovado, a versão fica aprovada e a PP fica liberada para gerar; depois disso, só
          volta para cá se piorar.
        </p>
      </div>

      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
        <header className="border-b border-border px-5 py-3.5">
          <h2 className="text-base font-bold">Abertura de job</h2>
          <p className="text-[12.5px] text-muted-foreground">Conferidas ao aprovar a versão do orçamento. Basta uma.</p>
        </header>
        <Regra
          titulo="Resultado geral abaixo do mínimo"
          descricao="O Resultado geral do cabeçalho da versão. O serviço Interno fica fora."
          ligada={c.resultadoLigado}
          onLigar={(v) => set("resultadoLigado", v)}
        >
          <span className="flex items-center gap-2 text-sm">
            abaixo de
            <CampoNumero
              rotulo="Resultado geral mínimo"
              valor={c.resultadoMinimo}
              onChange={(v) => set("resultadoMinimo", v)}
              sufixo="%"
              largura="w-24"
            />
          </span>
        </Regra>
        <Regra
          titulo="Planejado acima do orçado"
          descricao="Qualquer item da versão com o planejado maior que o orçado."
          ligada={c.planejadoLigado}
          onLigar={(v) => set("planejadoLigado", v)}
        />
        {/* Decisão 225: a última da seção (pedido do Tiago, 28/10/2026). */}
        <Regra
          titulo="Exceção no fechamento do internacional"
          descricao="Versão com exceção nas taxas do internacional. Aprovada aqui, só volta se as taxas mudarem; de volta ao padrão, aprova direto."
          ligada={c.excecaoLigada}
          onLigar={(v) => set("excecaoLigada", v)}
        />
      </section>

      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
        <header className="border-b border-border px-5 py-3.5">
          <h2 className="text-base font-bold">PPs</h2>
          <p className="text-[12.5px] text-muted-foreground">Conferidas ao gerar ou editar a PP, em qualquer job.</p>
        </header>
        <Regra
          titulo="Realizado acima do orçado"
          descricao="O realizado do item, somado à PP nova, passa do orçado do item."
          ligada={c.ppLigado}
          onLigar={(v) => set("ppLigado", v)}
        />
        <Regra
          titulo="PPs em linhas vermelhas"
          descricao="A linha criada pela errata nasce com orçado zero, então toda PP nela passa do orçado. Ligada, a PP vem sempre para Aprovações; desligada, quem gera a PP segue sem passar por Aprovações."
          ligada={c.linhasVermelhas}
          onLigar={(v) => set("linhasVermelhas", v)}
        />
        <Regra
          titulo="Tolerância para excesso pequeno"
          descricao="Abaixo dos dois limites, quem gera a PP segue sem passar por Aprovações."
          ligada={c.toleranciaLigada}
          onLigar={(v) => set("toleranciaLigada", v)}
        >
          <span className="flex flex-wrap items-center gap-2 text-sm">
            até
            <CampoNumero
              rotulo="Tolerância em reais"
              valor={c.toleranciaValor}
              onChange={(v) => set("toleranciaValor", v)}
              prefixo="R$"
              largura="w-36"
            />
            e até
            <CampoNumero
              rotulo="Tolerância em percentual"
              valor={c.toleranciaPct}
              onChange={(v) => set("toleranciaPct", v)}
              sufixo="%"
              largura="w-24"
            />
            do orçado do item
          </span>
        </Regra>
        {/* Decisão 366: a PP com condição negociada com o fornecedor. */}
        <Regra
          titulo="Condição negociada com o fornecedor"
          descricao="A PP parcelada com datas negociadas com o fornecedor vem para cá antes de gerar. Aprova um dos membros abaixo; o administrador fora da lista não aprova."
          ligada={c.negociada.ligada}
          onLigar={(v) => set("negociada", { ...c.negociada, ligada: v })}
        >
          <div className="max-w-md">
            <span className="mb-1.5 block text-[12.5px] font-semibold">Quem aprova (basta um)</span>
            <MultiSelect
              items={listaDeMembros.map((m) => ({ value: m.id, label: m.nome }))}
              value={c.negociada.aprovadoresIds}
              onChange={(v) => set("negociada", { ...c.negociada, aprovadoresIds: v })}
              placeholder="Escolha os membros"
              vazio="Nenhum membro em Aprovações."
            />
          </div>
          {c.negociada.ligada && c.negociada.aprovadoresIds.length === 0 && (
            <p className="mt-2 text-[12px] font-medium text-california-red">Escolha ao menos um membro.</p>
          )}
        </Regra>
      </section>

      {/* Decisão 354: duas aprovações nas PPs dos jobs de Pagamentos Atrasados. */}
      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
        <header className="border-b border-border px-5 py-3.5">
          <h2 className="text-base font-bold">Pagamentos Atrasados</h2>
          <p className="text-[12.5px] text-muted-foreground">Os jobs do projeto unificado escolhido: um por BU e por trimestre.</p>
        </header>
        <Regra
          titulo="Duas aprovações em cada PP"
          descricao="Toda PP desses jobs vem para cá, inclusive a da linha vermelha. Aprova quem está abaixo, em qualquer ordem; ninguém aprova sozinho, nem o administrador."
          ligada={c.dupla.ligada}
          onLigar={(v) => set("dupla", { ...c.dupla, ligada: v })}
        >
          <div className="grid max-w-4xl grid-cols-3 gap-4">
            <div>
              <span className="mb-1.5 block text-[12.5px] font-semibold">Projeto unificado</span>
              <Combobox
                items={dupla.projetos.map((p) => ({ value: p.id, label: p.nome, descricao: p.codigo }))}
                value={c.dupla.projetoFinanceiroId ?? ""}
                onChange={(v) => set("dupla", { ...c.dupla, projetoFinanceiroId: v || null })}
                placeholder="Escolha o projeto"
                buscaPlaceholder="Buscar projeto..."
                ariaLabel="Projeto unificado"
              />
            </div>
            <div>
              <span className="mb-1.5 block text-[12.5px] font-semibold">Aprovação obrigatória de</span>
              <Combobox
                items={listaDeMembros.map((m) => ({ value: m.id, label: m.nome }))}
                value={c.dupla.obrigatorioId ?? ""}
                onChange={(v) =>
                  set("dupla", {
                    ...c.dupla,
                    obrigatorioId: v || null,
                    outrosIds: c.dupla.outrosIds.filter((x) => x !== v),
                  })
                }
                placeholder="Escolha um membro"
                buscaPlaceholder="Buscar membro..."
                ariaLabel="Aprovação obrigatória de"
              />
            </div>
            <div>
              <span className="mb-1.5 block text-[12.5px] font-semibold">E de mais um entre</span>
              <MultiSelect
                items={listaDeMembros
                  .filter((m) => m.id !== c.dupla.obrigatorioId)
                  .map((m) => ({ value: m.id, label: m.nome }))}
                value={c.dupla.outrosIds}
                onChange={(v) => set("dupla", { ...c.dupla, outrosIds: v })}
                placeholder="Escolha os membros"
                vazio="Nenhum outro membro em Aprovações."
              />
            </div>
          </div>
          {c.dupla.ligada && c.dupla.outrosIds.length === 0 && (
            <p className="mt-2 text-[12px] font-medium text-california-red">
              Escolha ao menos um membro para a segunda aprovação.
            </p>
          )}
        </Regra>
      </section>

      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
        <header className="flex flex-wrap items-end justify-between gap-3 border-b border-border px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold">Membros · {listaDeMembros.length}</h2>
            <p className="text-[12.5px] text-muted-foreground">
              Quem está aqui vê o módulo e decide. Basta um membro{salvo.dupla.ligada ? ", fora os Pagamentos Atrasados" : ""}.
              {souAdministrador ? "" : " O administrador também decide."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDialogAdicionar(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-white px-3 text-sm font-semibold hover:bg-accent"
          >
            <Plus className="h-4 w-4" />
            Adicionar
          </button>
        </header>
        {listaDeMembros.length === 0 ? (
          <p className="px-5 py-4 text-sm text-muted-foreground">
            Nenhum membro ainda. Enquanto isso, só o administrador decide os pedidos.
          </p>
        ) : (
          <ul>
            {listaDeMembros.map((m) => {
              const membro = membrosPorUserId.get(m.id);
              const escopo = membro?.escopo ?? "todos";
              const projetosCount = membro?.projetosCount ?? 0;
              const isAdmin = m.papel === "administrador";
              return (
                <li key={m.id} className="flex items-center gap-3 border-b border-border/70 px-5 py-2.5 last:border-0">
                  <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-california-red/10 text-[11px] font-bold text-california-red">
                    {initials(m.nome)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{m.nome}</span>
                    <span className="flex flex-wrap items-center gap-2">
                      {papelDe(m.papel) && (
                        <span className="text-[11.5px] text-muted-foreground">{papelDe(m.papel)}</span>
                      )}
                      {/* Etiqueta de escopo */}
                      {isAdmin || escopo === "todos" ? (
                        <span className="text-[11px] text-muted-foreground/70">Todos os projetos</span>
                      ) : (
                        membro && (
                          <button
                            type="button"
                            onClick={() => setDialogEscopo({ membroId: membro.id, nome: m.nome })}
                            className="text-[11px] font-medium text-california-red hover:underline"
                            aria-label={`Editar escopo de ${m.nome}`}
                          >
                            {projetosCount === 1 ? "1 projeto" : `${projetosCount} projetos`}
                          </button>
                        )
                      )}
                    </span>
                  </span>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        aria-label={`Tirar ${m.nome} de Aprovações`}
                        disabled={listaDeMembros.length === 1 && salvo.membros.length > 0}
                        onClick={() => set("membros", c.membros.filter((x) => x !== m.id))}
                        className="inline-flex items-center justify-center rounded-lg border border-border bg-white p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent>
                      {listaDeMembros.length === 1 && salvo.membros.length > 0
                        ? "Aprovações precisa de ao menos um membro"
                        : "Tirar de Aprovações"}
                    </TooltipContent>
                  </Tooltip>
                </li>
              );
            })}
          </ul>
        )}
        <div className="border-t border-border/70" />
        <Regra
          titulo="O administrador também aprova direto na tela"
          descricao="Como hoje: o administrador aprova a versão ou gera a PP sem passar por Aprovações. Desligada, tudo passa por aqui."
          ligada={c.adminDireto}
          onLigar={(v) => set("adminDireto", v)}
        />
      </section>

      <div
        className={cn(
          "sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-5 py-3 shadow-elevated transition-colors",
          mudou || erro ? "border-california-red/40 bg-white" : "border-border bg-white/90",
        )}
      >
        <p className="text-sm text-muted-foreground">
          {erro ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-california-red">
              <AlertTriangle className="h-4 w-4" />
              {erro}
            </span>
          ) : mudou ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-california-red">
              <AlertTriangle className="h-4 w-4" />
              Alterações não salvas
            </span>
          ) : ultimaAlteracao ? (
            `Última alteração: ${ultimaAlteracao.por ?? "—"}, ${formatDataAsHoraBr(ultimaAlteracao.em)}.`
          ) : (
            "Regras padrão: as mesmas de antes de Aprovações."
          )}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setC({ ...rascunhoDe(REGRAS_PADRAO_DO_COMITE, c.membros, c.dupla, c.negociada) })}
            disabled={salvando}
            className="rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            Voltar ao padrão
          </button>
          <button
            type="button"
            disabled={!mudou || salvando}
            onClick={() => {
              setErro(null);
              setC(salvo);
            }}
            className="rounded-lg border border-border bg-white px-4 py-2 text-sm font-semibold hover:bg-accent disabled:opacity-50"
          >
            Descartar
          </button>
          <button
            type="button"
            disabled={!mudou || salvando}
            onClick={salvar}
            className="rounded-lg bg-california-red px-4 py-2 text-sm font-semibold text-white hover:bg-california-red-hover disabled:opacity-50"
          >
            {salvando ? "Salvando…" : "Salvar regras"}
          </button>
        </div>
      </div>

      {/* Diálogo de edição de escopo — montado uma vez, aberto sob demanda */}
      {dialogEscopo && (
        <DialogEditarEscopo
          membroId={dialogEscopo.membroId}
          membroNome={dialogEscopo.nome}
          aberto={true}
          onFechar={() => setDialogEscopo(null)}
        />
      )}

      {/* Diálogo de adição de membro com escopo (decisão 306) */}
      <DialogAdicionarMembro
        usuariosDisponiveis={foraDoComite}
        aberto={dialogAdicionar}
        onFechar={() => setDialogAdicionar(false)}
      />
    </div>
  );
}
