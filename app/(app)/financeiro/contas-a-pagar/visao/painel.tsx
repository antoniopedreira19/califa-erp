"use client";

/**
 * O painel lateral "Configuração de visão" (decisão 328): a aba Colunas (ligar,
 * desligar, arrastar, e a exibição) e a aba Filtros. O que se mexe aqui só vale
 * depois de "Aplicar" (na sessão) ou "Aplicar e Salvar" (no banco).
 */

import * as React from "react";
import { format } from "date-fns";
import { GripVertical, LayoutGrid, List, Lock, Plus, RotateCcw, Search, X } from "lucide-react";
import { Dialog, DialogClose, DialogDescription, DialogTitle, DrawerContent } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { OPCOES_POR_PAGINA } from "@/components/financeiro/paginacao-da-lista";
import { cn } from "@/lib/utils";
import type { Linha } from "../../conciliacao/linhas-da-aba";
import type {
  CondicaoDaVisao,
  ConfigDaVisao as Config,
  FiltroDeData,
  FiltrosDaVisao as Filtros,
  OperadorDoFiltro as Operador,
} from "@/lib/validations/visao-do-grid";
import {
  DATA_VAZIA, OPERADORES, PERIODOS, ROTULO_OPERADOR, TIPOS_DE_CAMPO, campo, comPeriodo, dataAtiva,
  filtrosEmTexto, normalizar, periodoValendo, rotuloDoTipo, semValor,
  type Campo, type TelaDeVisoes, type TipoDoCampo, type Visao,
} from "./modelo";

export type AbaDoPainel = "colunas" | "filtros";
const ACAO = "text-xs font-medium text-california-red hover:underline disabled:text-muted-foreground/50 disabled:no-underline";
const TITULO = "text-xs font-semibold text-foreground";

function Chave({ ligada, onChange, rotulo, travada }: { ligada: boolean; onChange: () => void; rotulo: string; travada?: boolean }) {
  return (
    <button
      type="button" role="switch" aria-checked={ligada} aria-label={rotulo} disabled={travada} onClick={onChange}
      className={cn(
        "relative h-5 w-9 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-california-red/40",
        ligada ? "bg-california-red" : "bg-[#cfccc6] hover:bg-[#b9b6b0]", travada && "cursor-not-allowed opacity-45",
      )}
    >
      <span className={cn("absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform", ligada && "translate-x-4")} />
    </button>
  );
}

const Etiqueta = ({ tipo }: { tipo: TipoDoCampo }) => (
  <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">{rotuloDoTipo(tipo)}</span>
);

/** Colunas selecionadas: arrastar pela alça, ou setas com a alça em foco. */
function Selecionadas({ chaves, visiveis, podeArrastar, onOrdem, onDesligar }: {
  chaves: string[]; visiveis: Campo[]; podeArrastar: boolean; onOrdem: (c: string[]) => void; onDesligar: (c: string) => void;
}) {
  const lista = React.useRef<HTMLUListElement>(null);
  const [arrastando, setArrastando] = React.useState<string | null>(null);
  const mover = (chave: string, para: number) => {
    const sem = chaves.filter((c) => c !== chave);
    const i = Math.max(0, Math.min(sem.length, para));
    const nova = [...sem.slice(0, i), chave, ...sem.slice(i)];
    if (nova.join() !== chaves.join()) onOrdem(nova);
  };
  return (
    <ul ref={lista} className="space-y-0.5">
      {visiveis.map((c) => (
        <li
          key={c.chave} data-campo={c.chave}
          className={cn("flex h-9 items-center gap-2.5 rounded-md pl-1 pr-2", arrastando === c.chave ? "bg-california-red/[0.07] ring-1 ring-california-red/30" : "hover:bg-muted/50")}
        >
          <button
            type="button" disabled={!podeArrastar} aria-label={`Mover ${c.rotulo}: arraste ou use as setas`}
            title={podeArrastar ? "Arraste para mudar a ordem" : "Limpe a busca para mudar a ordem"}
            className="flex h-7 w-5 shrink-0 cursor-grab touch-none items-center justify-center rounded text-muted-foreground/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-california-red/40 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-30"
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.focus();
              setArrastando(c.chave);
              // Os ouvintes ficam na janela: reordenar move o botão no DOM e
              // soltaria a captura do ponteiro.
              let atual = chaves;
              const aoMover = (ev: PointerEvent) => {
                if (!lista.current) return;
                const outros = Array.from(lista.current.querySelectorAll<HTMLElement>("[data-campo]")).filter((x) => x.dataset.campo !== c.chave);
                const i = outros.filter((x) => { const r = x.getBoundingClientRect(); return ev.clientY > r.top + r.height / 2; }).length;
                const sem = atual.filter((k) => k !== c.chave);
                const nova = [...sem.slice(0, i), c.chave, ...sem.slice(i)];
                if (nova.join() !== atual.join()) { atual = nova; onOrdem(nova); }
              };
              const aoSoltar = () => {
                window.removeEventListener("pointermove", aoMover);
                window.removeEventListener("pointerup", aoSoltar);
                window.removeEventListener("pointercancel", aoSoltar);
                setArrastando(null);
              };
              window.addEventListener("pointermove", aoMover);
              window.addEventListener("pointerup", aoSoltar);
              window.addEventListener("pointercancel", aoSoltar);
            }}
            onKeyDown={(e) => {
              if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
              e.preventDefault();
              mover(c.chave, chaves.indexOf(c.chave) + (e.key === "ArrowUp" ? -1 : 1));
            }}
          >
            <GripVertical className="h-4 w-4" />
          </button>
          <Chave ligada travada={c.fixo} rotulo={c.rotulo} onChange={() => onDesligar(c.chave)} />
          <span className="min-w-0 flex-1 truncate text-sm">{c.rotulo}</span>
          {c.fixo && <span title="Coluna fixa: é o valor a pagar"><Lock className="h-3.5 w-3.5 text-muted-foreground" /></span>}
          <Etiqueta tipo={c.tipo} />
        </li>
      ))}
    </ul>
  );
}

function AbaColunas({ tela, config, mudar }: { tela: TelaDeVisoes; config: Config; mudar: (p: Partial<Config>) => void }) {
  const CAMPOS = tela.campos;
  const COLUNAS_PADRAO = tela.padrao.colunas;
  const [busca, setBusca] = React.useState("");
  const q = normalizar(busca.trim());
  const casa = (c: Campo) => !q || normalizar(c.rotulo).includes(q);
  const ligadas = config.colunas.map((k) => campo(k));
  const visiveis = ligadas.filter(casa);
  const colunas = (c: string[]) => mudar({ colunas: c });
  return (
    <div className="space-y-6">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar coluna" aria-label="Buscar coluna" className="h-10 pl-9 pr-9" />
        {busca && (
          <button type="button" aria-label="Limpar a busca" onClick={() => setBusca("")} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-california-red"><X className="h-4 w-4" /></button>
        )}
      </div>
      {!CAMPOS.some(casa) && <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma coluna com “{busca.trim()}”.</p>}
      {visiveis.length > 0 && (
        <section>
          <div className="mb-1.5 flex items-center justify-between">
            <h3 className={TITULO}>Colunas selecionadas · {ligadas.length}</h3>
            <button type="button" className={cn(ACAO, "inline-flex items-center gap-1")} disabled={config.colunas.join() === COLUNAS_PADRAO.join()} onClick={() => colunas(COLUNAS_PADRAO)}>
              <RotateCcw className="h-3 w-3" /> Restaurar o padrão
            </button>
          </div>
          <Selecionadas chaves={config.colunas} visiveis={visiveis} podeArrastar={!q} onOrdem={colunas} onDesligar={(k) => colunas(config.colunas.filter((c) => c !== k))} />
        </section>
      )}
      {TIPOS_DE_CAMPO.map(({ tipo, rotulo }) => {
        const doTipo = CAMPOS.filter((c) => c.tipo === tipo);
        const fora = doTipo.filter((c) => !config.colunas.includes(c.chave));
        const mostra = fora.filter(casa);
        const desligaveis = doTipo.filter((c) => config.colunas.includes(c.chave) && !c.fixo).map((c) => c.chave);
        if (q && mostra.length === 0) return null;
        return (
          <section key={tipo} className="border-t border-border pt-4">
            <div className="mb-1.5 flex items-center justify-between">
              <h3 className={TITULO}>{rotulo}</h3>
              {!q && (
                <span className="flex gap-3">
                  <button type="button" className={ACAO} disabled={fora.length === 0} onClick={() => colunas([...config.colunas, ...fora.map((c) => c.chave)])}>Selecionar grupo</button>
                  <button type="button" className={ACAO} disabled={desligaveis.length === 0} onClick={() => colunas(config.colunas.filter((k) => !desligaveis.includes(k)))}>Limpar grupo</button>
                </span>
              )}
            </div>
            {mostra.length === 0 && <p className="py-1.5 text-[13px] text-muted-foreground">Todas já estão selecionadas.</p>}
            <ul className="space-y-0.5">
              {mostra.map((c) => (
                <li key={c.chave} className="flex h-9 items-center gap-2.5 rounded-md px-2 hover:bg-muted/50">
                  <Chave ligada={false} rotulo={c.rotulo} onChange={() => colunas([...config.colunas, c.chave])} />
                  <span className="min-w-0 flex-1 truncate text-sm">{c.rotulo}</span>
                  <Etiqueta tipo={c.tipo} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {!q && (
        <section className="space-y-3 border-t border-border pt-4">
          <h3 className={TITULO}>Exibição</h3>
          <div className="grid grid-cols-2 gap-3">
            <Campinho rotulo="Títulos por página">
              <Select value={String(config.porPagina)} onValueChange={(v) => mudar({ porPagina: Number(v) as Config["porPagina"] })}>
                <SelectTrigger className="h-10" aria-label="Títulos por página"><SelectValue /></SelectTrigger>
                <SelectContent>{OPCOES_POR_PAGINA.map((n) => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}</SelectContent>
              </Select>
            </Campinho>
            <Campinho rotulo="Modo">
              <div className="grid h-10 grid-cols-2 gap-1 rounded-lg bg-muted p-1">
                {([["lista", "Lista", List], ["cards", "Cards", LayoutGrid]] as const).map(([m, r, Icone]) => (
                  <button key={m} type="button" aria-pressed={config.modo === m} onClick={() => mudar({ modo: m })}
                    className={cn("inline-flex items-center justify-center gap-1.5 rounded-md text-sm", config.modo === m ? "bg-white font-medium shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                    <Icone className="h-3.5 w-3.5" /> {r}
                  </button>
                ))}
              </div>
            </Campinho>
          </div>
        </section>
      )}
    </div>
  );
}

function Campinho({ rotulo, onLimpar, children }: { rotulo: string; onLimpar?: (() => void) | null; children: React.ReactNode }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex h-4 items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">{rotulo}</span>
        {onLimpar && <button type="button" className={ACAO} aria-label={`Limpar ${rotulo}`} onClick={onLimpar}>Limpar</button>}
      </div>
      {children}
    </div>
  );
}

function SeletorDeOperador({ valor, tipo, onChange }: { valor: Operador; tipo: TipoDoCampo; onChange: (o: Operador) => void }) {
  return (
    <Select value={valor} onValueChange={(v) => v && onChange(v as Operador)}>
      <SelectTrigger className="h-10" aria-label="Operador"><SelectValue /></SelectTrigger>
      <SelectContent>{OPERADORES[tipo].map((o) => <SelectItem key={o} value={o}>{ROTULO_OPERADOR[o]}</SelectItem>)}</SelectContent>
    </Select>
  );
}

const iso = (d: Date | null) => (d ? format(d, "yyyy-MM-dd") : "");
function Datas({ nome, op, de, ate, onChange }: { nome: string; op: Operador; de: string; ate: string; onChange: (de: string, ate: string) => void }) {
  if (semValor(op)) return null;
  return (
    <div className={cn("grid gap-2", op === "entre" && "grid-cols-2")}>
      <DatePicker name={`${nome}_de`} value={de} placeholder={op === "entre" ? "De" : "Data"} onDateChange={(d) => onChange(iso(d), ate)} className="h-10 px-3" />
      {op === "entre" && <DatePicker name={`${nome}_ate`} value={ate} placeholder="Até" onDateChange={(d) => onChange(de, iso(d))} className="h-10 px-3" />}
    </div>
  );
}

function FiltroData({ rotulo, nome, f, onChange }: { rotulo: string; nome: string; f: FiltroDeData; onChange: (f: FiltroDeData) => void }) {
  return (
    <Campinho rotulo={rotulo} onLimpar={dataAtiva(f) ? () => onChange(DATA_VAZIA) : null}>
      <div className="space-y-2">
        <SeletorDeOperador valor={f.op} tipo="data" onChange={(op) => onChange({ ...f, op })} />
        <Datas nome={nome} op={f.op} de={f.de} ate={f.ate} onChange={(de, ate) => onChange({ ...f, de, ate })} />
      </div>
    </Campinho>
  );
}

function AbaFiltros({ tela, f, linhas, hoje, mudar }: { tela: TelaDeVisoes; f: Filtros; linhas: Linha[]; hoje: string; mudar: (f: Filtros) => void }) {
  const CAMPOS = tela.campos;
  const opcoes = React.useCallback(
    (chave: string) =>
      [...new Set(linhas.map((l) => campo(chave).ler(l, hoje)).filter((v): v is string => typeof v === "string" && v !== ""))]
        .sort((a, b) => a.localeCompare(b, "pt-BR")).map((v) => ({ value: v, label: v })),
    [linhas, hoje],
  );
  const fixas = React.useMemo(() => ({ fornecedor: opcoes("contraparte"), cliente: opcoes("cliente"), projeto: opcoes("projeto") }), [opcoes]);
  const campos = React.useMemo(
    () => TIPOS_DE_CAMPO.flatMap(({ tipo, rotulo }) => CAMPOS.filter((c) => c.tipo === tipo).map((c) => ({ value: c.chave, label: c.rotulo, grupo: rotulo }))),
    [CAMPOS],
  );
  const periodo = periodoValendo(f)?.chave ?? null;
  const condicao = (id: string, p: Partial<CondicaoDaVisao>) => mudar({ ...f, condicoes: f.condicoes.map((c) => (c.id === id ? { ...c, ...p } : c)) });
  return (
    <div className="space-y-6">
      <section>
        <h3 className={cn(TITULO, "mb-2")}>Períodos rápidos</h3>
        <div className="flex flex-wrap gap-2">
          {PERIODOS.map((p) => (
            <button key={p.chave} type="button" aria-pressed={periodo === p.chave} onClick={() => mudar(comPeriodo(f, periodo === p.chave ? null : p.chave))}
              className={cn("rounded-full border px-3 py-1.5 text-[13px] transition-colors", periodo === p.chave ? "border-california-red bg-california-red text-white" : "border-border bg-white hover:border-california-red/40")}>
              {p.rotulo}
            </button>
          ))}
        </div>
      </section>
      <section className="space-y-4 border-t border-border pt-4">
        <Campinho rotulo="Documento" onLimpar={f.documento ? () => mudar({ ...f, documento: "" }) : null}>
          <Input value={f.documento} onChange={(e) => mudar({ ...f, documento: e.target.value })} placeholder="Código do título ou número da NF" aria-label="Documento" className="h-10" />
        </Campinho>
        {(["fornecedor", "cliente", "projeto"] as const).map((k) => {
          const r = { fornecedor: "Fornecedor", cliente: "Cliente", projeto: "Projeto" }[k];
          return (
            <Campinho key={k} rotulo={r} onLimpar={f[k] ? () => mudar({ ...f, [k]: null }) : null}>
              <Combobox items={fixas[k]} value={f[k]} onChange={(v) => mudar({ ...f, [k]: v })} placeholder="Todos" ariaLabel={r} className="border-border px-3.5" />
            </Campinho>
          );
        })}
        <FiltroData rotulo="Data de pagamento" nome="pagamento" f={f.pagamento} onChange={(pagamento) => mudar({ ...f, pagamento })} />
        <FiltroData rotulo="Vencimento" nome="vencimento" f={f.vencimento} onChange={(vencimento) => mudar({ ...f, vencimento })} />
      </section>
      <section className="space-y-3 border-t border-border pt-4">
        <h3 className={TITULO}>Outras condições</h3>
        {f.condicoes.map((c) => {
          const { tipo } = campo(c.campo);
          const num = tipo === "valor" || tipo === "numero";
          const limpar = (s: string) => (num ? s.replace(/[^\d.,]/g, "") : s);
          return (
            <div key={c.id} className="space-y-2 rounded-lg border border-border p-3">
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <Combobox items={campos} value={c.campo} ariaLabel="Campo" buscaPlaceholder="Buscar campo" className="border-border px-3.5"
                    onChange={(v) => v && condicao(c.id, { campo: v, op: OPERADORES[campo(v).tipo][0], a: "", b: "" })} />
                </div>
                <button type="button" aria-label="Remover condição" onClick={() => mudar({ ...f, condicoes: f.condicoes.filter((x) => x.id !== c.id) })} className="rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-california-red"><X className="h-4 w-4" /></button>
              </div>
              <SeletorDeOperador key={tipo} valor={c.op} tipo={tipo} onChange={(op) => condicao(c.id, { op })} />
              {tipo === "data" && <Datas nome={c.id} op={c.op} de={c.a} ate={c.b} onChange={(a, b) => condicao(c.id, { a, b })} />}
              {tipo === "outros" && !semValor(c.op) && <Combobox items={opcoes(c.campo)} value={c.a || null} onChange={(v) => condicao(c.id, { a: v ?? "" })} ariaLabel="Valor" className="border-border px-3.5" />}
              {(num || tipo === "texto") && !semValor(c.op) && (
                <div className={cn("grid gap-2", c.op === "entre" && "grid-cols-2")}>
                  <Input value={c.a} inputMode={num ? "decimal" : "text"} aria-label="Valor da condição" placeholder={c.op === "entre" ? "De" : tipo === "valor" ? "0,00" : num ? "0" : "Texto"} className="h-10" onChange={(e) => condicao(c.id, { a: limpar(e.target.value) })} />
                  {c.op === "entre" && <Input value={c.b} inputMode="decimal" aria-label="Até" placeholder="Até" className="h-10" onChange={(e) => condicao(c.id, { b: limpar(e.target.value) })} />}
                </div>
              )}
            </div>
          );
        })}
        <button type="button" onClick={() => mudar({ ...f, condicoes: [...f.condicoes, { id: `c${Date.now()}`, campo: "debito", op: "maior", a: "", b: "" }] })}
          className="inline-flex items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-sm font-medium hover:border-california-red/50 hover:text-california-red">
          <Plus className="h-4 w-4" /> Adicionar condição
        </button>
      </section>
    </div>
  );
}

interface PropsDoPainel {
  tela: TelaDeVisoes;
  aba: AbaDoPainel | null; onAba: (a: AbaDoPainel) => void; onFechar: () => void; visao: Visao; config: Config; linhas: Linha[]; hoje: string;
  onAplicar: (c: Config) => void; onSalvar: (c: Config) => void;
}

export function PainelDaVisao(p: PropsDoPainel) {
  // Fechando, o painel desliza com o conteúdo, não em branco.
  const ultima = React.useRef<AbaDoPainel>("colunas");
  if (p.aba) ultima.current = p.aba;
  return (
    <Dialog open={p.aba !== null} onOpenChange={(o) => !o && p.onFechar()}>
      <DrawerContent className="sm:max-w-[460px]">
        <Conteudo {...p} aba={p.aba ?? ultima.current} />
      </DrawerContent>
    </Dialog>
  );
}

function Conteudo({ tela, aba, onAba, onFechar, visao, config, linhas, hoje, onAplicar, onSalvar }: PropsDoPainel & { aba: AbaDoPainel }) {
  // O que se mexe aqui só vale depois de Aplicar.
  const [c, setC] = React.useState(config);
  const mudar = (p: Partial<Config>) => setC((x) => ({ ...x, ...p }));
  const n = filtrosEmTexto(c.filtros).length;
  return (
    <Tabs value={aba} onValueChange={(v) => onAba(v as AbaDoPainel)} className="flex min-h-0 flex-1 flex-col">
      <header className="border-b border-border px-6 pb-4 pt-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <DialogTitle className="text-lg font-semibold">Configuração de visão</DialogTitle>
            <DialogDescription className="truncate text-sm text-muted-foreground">{visao.nome}{visao.sistema && " · visão do sistema"}</DialogDescription>
          </div>
          <DialogClose aria-label="Fechar" className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-california-red"><X className="h-4 w-4" /></DialogClose>
        </div>
        <TabsList className="mt-4 grid w-full grid-cols-2">
          <TabsTrigger value="colunas">Colunas · {c.colunas.length}</TabsTrigger>
          <TabsTrigger value="filtros">Filtros{n > 0 && ` · ${n}`}</TabsTrigger>
        </TabsList>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
        <TabsContent value="colunas" className="mt-0"><AbaColunas tela={tela} config={c} mudar={mudar} /></TabsContent>
        <TabsContent value="filtros" className="mt-0"><AbaFiltros tela={tela} f={c.filtros} linhas={linhas} hoje={hoje} mudar={(filtros) => mudar({ filtros })} /></TabsContent>
      </div>
      <footer className="flex items-center gap-2 border-t border-border bg-card px-6 py-4">
        <button type="button" onClick={onFechar} className="mr-auto rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground">Cancelar</button>
        <button type="button" title="Vale só nesta sessão" onClick={() => onAplicar(c)} className="rounded-lg border border-border bg-white px-4 py-2 text-sm font-semibold hover:bg-accent">Aplicar</button>
        <button type="button" title={visao.sistema ? "Visão do sistema não muda: salva como uma visão sua" : "Salva na visão"} onClick={() => onSalvar(c)} className="rounded-lg bg-california-red px-4 py-2 text-sm font-semibold text-white hover:bg-california-red-hover">Aplicar e Salvar</button>
      </footer>
    </Tabs>
  );
}
