"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronRight, ChevronsDownUp, ChevronsUpDown, ExternalLink, Network, Users, X } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";
import { Combobox } from "@/components/ui/combobox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogClose, DialogDescription, DialogTitle, DrawerContent } from "@/components/ui/dialog";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import { EmptyState } from "@/components/empty-state";
import { cn } from "@/lib/utils";
import { acimaDe, montarArvore, podar, type NoOrg, type PessoaOrg } from "@/lib/rh/organograma";

const MEIO = 34; // metade da altura do cartão: onde a linha encosta
const LINHA = "bg-[#cfcfcf]";
const TODAS = "todas";
const SEM_AREA = "sem";
const BOTAO =
  "inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-border bg-background px-3 text-[13px] font-semibold text-foreground shadow-sm transition-all hover:border-california-red/30 hover:text-california-red disabled:pointer-events-none disabled:opacity-40";

type Ctx = {
  abertos: Set<string>;
  alternar: (id: string) => void;
  abrir: (id: string) => void;
  foco: string | null;
  atende: (p: PessoaOrg) => boolean;
  /** Quem tem esta pessoa como líder, mas aparece na equipe do principal. */
  tambem: (id: string) => PessoaOrg[];
  localizar: (id: string) => void;
};
const Contexto = React.createContext<Ctx>(null as unknown as Ctx);

function local(p: PessoaOrg): string {
  if (!p.empresa) return "Sem alocação";
  return p.regional && p.regional !== p.empresa ? `${p.empresa} · ${p.regional}` : p.empresa;
}

function Avatar({ p, grande }: { p: PessoaOrg; grande?: boolean }) {
  // Foto que não abre (arquivo apagado) → iniciais.
  const [falhou, setFalhou] = React.useState(false);
  const partes = p.nome.trim().split(/\s+/);
  const tam = grande ? "h-14 w-14 text-base" : "h-9 w-9 text-xs";
  return p.fotoUrl && !falhou ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={p.fotoUrl} alt="" loading="lazy" onError={() => setFalhou(true)} className={cn("shrink-0 rounded-full object-cover", tam)} />
  ) : (
    <span aria-hidden className={cn("flex shrink-0 items-center justify-center rounded-full bg-california-red/10 font-semibold text-california-red", tam)}>
      {partes[0]?.[0]}
      {partes.length > 1 && partes[partes.length - 1][0]}
    </span>
  );
}

function DoisLideres({ p }: { p: PessoaOrg }) {
  if (p.lideres.length < 2) return null;
  return (
    <span className="shrink-0 whitespace-nowrap rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
      {p.lideres.length} líderes
    </span>
  );
}

function Cartao({ no }: { no: NoOrg }) {
  const c = React.useContext(Contexto);
  const p = no.pessoa;
  const aberto = c.abertos.has(p.id);
  const temEquipe = no.filhos.length > 0 || c.tambem(p.id).length > 0;
  return (
    <div
      data-pessoa={p.id}
      className={cn(
        "relative h-[68px] w-[236px] shrink-0 rounded-xl border border-border bg-white shadow-soft transition-colors hover:border-california-red/40",
        c.foco === p.id && "border-california-red ring-2 ring-california-red/30",
        !c.atende(p) && "opacity-50",
      )}
    >
      <button
        type="button"
        onClick={() => c.abrir(p.id)}
        className={cn(
          "flex h-full w-full items-center gap-2.5 rounded-xl px-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring",
          temEquipe && "pr-7",
        )}
      >
        <Avatar p={p} />
        <span className="min-w-0 flex-1">
          <TruncateTooltip as="span" linhas={2} text={p.nome} className="text-[13px] font-semibold leading-tight text-foreground" />
          <span className="mt-0.5 flex items-center gap-1.5">
            <TruncateTooltip as="span" text={p.funcao} className="block min-w-0 text-[11px] text-muted-foreground" />
            <DoisLideres p={p} />
          </span>
        </span>
      </button>
      {temEquipe && (
        <button
          type="button"
          onClick={() => c.alternar(p.id)}
          aria-expanded={aberto}
          aria-label={`${aberto ? "Fechar" : "Abrir"} a equipe de ${p.nome}`}
          className={cn(
            "absolute -right-4 top-[22px] z-10 inline-flex h-6 items-center gap-0.5 rounded-full border px-1.5 text-[11px] font-semibold tabular-nums shadow-soft transition-colors",
            aberto
              ? "border-border bg-white text-muted-foreground hover:text-california-red"
              : "border-california-red bg-california-red text-white hover:bg-california-red-hover",
          )}
        >
          {no.filhos.length || null}
          <ChevronRight className={cn("h-3 w-3", aberto && "rotate-180")} />
        </button>
      )}
    </div>
  );
}

/** Quem tem equipe ganha ramo próprio; quem não tem, a partir de 5, vai
 *  junto num quadro. É o que faz uma equipe de 37 caber na tela. */
function ramos(filhos: NoOrg[]): Array<NoOrg | NoOrg[]> {
  const com = filhos.filter((f) => f.filhos.length);
  const sem = filhos.filter((f) => !f.filhos.length);
  return sem.length >= 5 ? [...com, sem] : [...com, ...sem];
}

function Quadro({ nos, colunas }: { nos: NoOrg[]; colunas: number }) {
  return (
    <div
      className="grid w-max gap-2 rounded-xl border border-border bg-muted/40 p-2"
      style={{ gridTemplateColumns: `repeat(${Math.min(colunas, Math.ceil(nos.length / 4))}, 236px)` }}
    >
      {nos.map((n) => (
        <Cartao key={n.pessoa.id} no={n} />
      ))}
    </div>
  );
}

const NOMES_NA_LINHA = 6;

function TambemLidera({ id }: { id: string }) {
  const c = React.useContext(Contexto);
  const ps = c.tambem(id);
  return (
    <div className="flex min-h-7 w-max max-w-[720px] flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
      Também lidera:
      {ps.slice(0, NOMES_NA_LINHA).map((p) => (
        <button
          key={p.id}
          type="button"
          title="Ver na equipe do líder principal"
          onClick={() => c.localizar(p.id)}
          className="h-7 rounded-full border border-border bg-white px-2.5 font-medium text-foreground transition-colors hover:border-california-red/40 hover:text-california-red"
        >
          {p.nome}
        </button>
      ))}
      {ps.length > NOMES_NA_LINHA && (
        <button type="button" onClick={() => c.abrir(id)} className="h-7 rounded-full px-2 font-semibold text-california-red hover:underline">
          +{ps.length - NOMES_NA_LINHA}
        </button>
      )}
    </div>
  );
}

const MEIO_LINHA = 14; // metade da altura da linha "Também lidera"

function RamoLado({ no, nivel = 0 }: { no: NoOrg; nivel?: number }) {
  const { abertos, tambem } = React.useContext(Contexto);
  const aberto = abertos.has(no.pessoa.id);
  const rs: Array<NoOrg | NoOrg[] | "tambem"> = aberto ? ramos(no.filhos) : [];
  if (aberto && tambem(no.pessoa.id).length) rs.push("tambem");
  return (
    <div className="flex items-start">
      <Cartao no={no} />
      {rs.length > 0 && (
        <>
          <span className={cn("h-px w-9 shrink-0", LINHA)} style={{ marginTop: MEIO }} />
          <ul>
            {rs.map((r, i) => {
              const ultimo = i === rs.length - 1;
              // Sozinha, a linha desce até a altura do meio do cartão.
              const meio = r === "tambem" && i > 0 ? MEIO_LINHA : MEIO;
              return (
                <li
                  key={r === "tambem" ? r : Array.isArray(r) ? "quadro" : r.pessoa.id}
                  className={cn("relative pl-5", !ultimo && "pb-2.5")}
                  style={r === "tambem" && i === 0 ? { paddingTop: MEIO - MEIO_LINHA } : undefined}
                >
                  <span className={cn("absolute left-0 h-px w-5", LINHA)} style={{ top: meio }} />
                  {rs.length > 1 && (
                    <span
                      className={cn("absolute left-0 w-px", LINHA)}
                      style={{ top: i ? 0 : MEIO, ...(ultimo ? { height: meio } : { bottom: 0 }) }}
                    />
                  )}
                  {r === "tambem" ? (
                    <TambemLidera id={no.pessoa.id} />
                  ) : Array.isArray(r) ? (
                    <Quadro nos={r} colunas={nivel < 2 ? 3 : 2} />
                  ) : (
                    <RamoLado no={r} nivel={nivel + 1} />
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

function LinhaPessoa({ p, onClick, principal }: { p: PessoaOrg; onClick: () => void; principal?: boolean }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-accent">
      <Avatar p={p} />
      <span className="min-w-0 flex-1">
        <TruncateTooltip as="span" text={p.nome} className="block text-sm font-medium" />
        <TruncateTooltip as="span" text={p.funcao} className="block text-xs text-muted-foreground" />
      </span>
      {principal && <span className="shrink-0 rounded-full bg-california-red/10 px-2 py-0.5 text-[11px] font-semibold text-california-red">Principal</span>}
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
    </button>
  );
}

function Painel({ id, pessoas, porId, trocar, fechar, localizar }: {
  id: string | null;
  pessoas: PessoaOrg[];
  porId: Map<string, PessoaOrg>;
  trocar: (id: string) => void;
  fechar: () => void;
  localizar: (id: string) => void;
}) {
  // Guarda a última pessoa para o painel não esvaziar enquanto desliza para fora.
  const ultimo = React.useRef<PessoaOrg | null>(null);
  if (id) ultimo.current = porId.get(id) ?? null;
  const p = ultimo.current;
  const lideres = p ? p.lideres.flatMap((l) => porId.get(l) ?? []) : [];
  const todos = p
    ? pessoas.filter((x) => x.lideres.includes(p.id)).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
    : [];
  const equipe = todos.filter((x) => x.lideres[0] === p?.id);
  const tambem = todos.filter((x) => x.lideres[0] !== p?.id);
  return (
    <Dialog open={id !== null} onOpenChange={(o) => !o && fechar()}>
      <DrawerContent>
        {p && (
          <>
            <div className="flex items-start gap-4 border-b border-border p-6">
              <Avatar key={p.id} p={p} grande />
              <div className="min-w-0 flex-1">
                <DialogTitle className="break-words leading-snug">{p.nome}</DialogTitle>
                <DialogDescription className="mt-1">{p.funcao}</DialogDescription>
              </div>
              <DialogClose aria-label="Fechar" className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-california-red">
                <X className="h-4 w-4" />
              </DialogClose>
            </div>
            <div key={p.id} className="flex-1 space-y-6 overflow-y-auto p-6">
              <dl className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <dt className="text-xs text-muted-foreground">Área</dt>
                  <dd className="mt-0.5 font-medium">{p.area ?? "Não informada"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Empresa e regional</dt>
                  <dd className="mt-0.5 font-medium">{local(p)}</dd>
                </div>
              </dl>
              <section>
                <h3 className="mb-1 text-sm font-semibold">{lideres.length > 1 ? "Líderes" : "Líder"}</h3>
                {lideres.length ? (
                  lideres.map((l, i) => <LinhaPessoa key={l.id} p={l} principal={lideres.length > 1 && i === 0} onClick={() => trocar(l.id)} />)
                ) : (
                  <p className="text-sm text-muted-foreground">Sem líder no cadastro.</p>
                )}
              </section>
              {equipe.length > 0 && (
                <section>
                  <h3 className="mb-1 text-sm font-semibold">
                    Equipe direta <span className="font-normal text-muted-foreground">({equipe.length})</span>
                  </h3>
                  {equipe.map((l) => <LinhaPessoa key={l.id} p={l} onClick={() => trocar(l.id)} />)}
                </section>
              )}
              {tambem.length > 0 && (
                <section>
                  <h3 className="mb-1 text-sm font-semibold">
                    Também lidera <span className="font-normal text-muted-foreground">({tambem.length})</span>
                  </h3>
                  {tambem.map((l) => <LinhaPessoa key={l.id} p={l} onClick={() => trocar(l.id)} />)}
                </section>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-border p-4">
              <button type="button" onClick={() => localizar(p.id)} className={BOTAO}>
                <Network className="h-3.5 w-3.5" />
                Ver no organograma
              </button>
              <Link href={`/rh/colaboradores/${p.id}`} prefetch={false} className={BOTAO}>
                <ExternalLink className="h-3.5 w-3.5" />
                Abrir cadastro
              </Link>
            </div>
          </>
        )}
      </DrawerContent>
    </Dialog>
  );
}

export function Organograma({ pessoas }: { pessoas: PessoaOrg[] }) {
  const { raizes, soltos } = React.useMemo(() => montarArvore(pessoas), [pessoas]);
  const porId = React.useMemo(() => new Map(pessoas.map((p) => [p.id, p])), [pessoas]);
  const lideres = React.useMemo(() => new Set(pessoas.flatMap((p) => p.lideres)), [pessoas]);
  const topo = React.useMemo(() => new Set(raizes.map((r) => r.pessoa.id)), [raizes]);
  const [abertos, setAbertos] = React.useState(topo);
  const [foco, setFoco] = React.useState<string | null>(null);
  const [painel, setPainel] = React.useState<string | null>(null);
  const [area, setArea] = React.useState(TODAS);
  const [empresa, setEmpresa] = React.useState(TODAS);
  const raiz = React.useRef<HTMLDivElement>(null);

  const filtrando = area !== TODAS || empresa !== TODAS;
  const atende = React.useCallback(
    (p: PessoaOrg) =>
      (area === TODAS || (area === SEM_AREA ? !p.area : p.area === area)) && (empresa === TODAS || p.empresa === empresa),
    [area, empresa],
  );
  const visiveis = React.useMemo(() => (filtrando ? podar(raizes, atende) : raizes), [raizes, filtrando, atende]);
  const segundoLider = React.useMemo(() => {
    const m = new Map<string, PessoaOrg[]>();
    for (const p of pessoas) for (const l of p.lideres.slice(1)) m.set(l, [...(m.get(l) ?? []), p]);
    return m;
  }, [pessoas]);
  const tambem = React.useCallback(
    (id: string) => (segundoLider.get(id) ?? []).filter(atende),
    [segundoLider, atende],
  );
  const soltosVisiveis = soltos.filter((s) => atende(s.pessoa));
  const areas = React.useMemo(
    () => [...new Set(pessoas.flatMap((p) => p.area ?? []))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    [pessoas],
  );
  const empresas = React.useMemo(() => [...new Set(pessoas.flatMap((p) => p.empresa ?? []))].sort((a, b) => a.localeCompare(b, "pt-BR")), [pessoas]);
  const achados = pessoas.filter(atende).length;

  // Filtrar abre os ramos até quem foi encontrado; limpar volta ao começo.
  function filtrar(novaArea: string, novaEmpresa: string) {
    setArea(novaArea);
    setEmpresa(novaEmpresa);
    setFoco(null);
    setAbertos(novaArea === TODAS && novaEmpresa === TODAS ? topo : new Set(lideres));
  }
  function localizar(id: string | null) {
    setFoco(id);
    if (!id) return;
    if (!atende(porId.get(id)!)) {
      setArea(TODAS);
      setEmpresa(TODAS);
    }
    setAbertos((a) => new Set([...a, ...acimaDe(id, porId)]));
  }
  function alternar(id: string) {
    setFoco(null);
    setAbertos((a) => {
      const n = new Set(a);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  }

  // A pessoa localizada vem para o meio da tela depois que os ramos abrem.
  React.useEffect(() => {
    if (!foco) return;
    raiz.current?.querySelector(`[data-pessoa="${foco}"]`)?.scrollIntoView({ block: "center", inline: "center" });
  }, [foco, abertos]);
  return (
    <Contexto.Provider value={{ abertos, alternar, abrir: setPainel, foco, atende, tambem, localizar }}>
      <div className="space-y-6" ref={raiz}>
        <BotaoVoltar reserva="/rh" />
        <PageHeader
          title="Organograma"
          description="Quem lidera quem, pelo líder informado no cadastro de cada colaborador ativo."
          icon={Network}
          filters={
            <>
              <Combobox
                items={pessoas.map((p) => ({ value: p.id, label: p.nome, descricao: p.funcao }))}
                value={foco}
                onChange={localizar}
                placeholder="Localizar pessoa"
                ariaLabel="Localizar pessoa"
                limpavel
                className="h-9 w-[280px]"
                larguraLista="w-[380px]"
              />
              <Select value={area} onValueChange={(v) => filtrar(v, empresa)}>
                <SelectTrigger aria-label="Área" className="h-9 w-[190px] text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={TODAS}>Todas as áreas</SelectItem>
                  {areas.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}
                  <SelectItem value={SEM_AREA}>Sem área</SelectItem>
                </SelectContent>
              </Select>
              <Select value={empresa} onValueChange={(v) => filtrar(area, v)}>
                <SelectTrigger aria-label="Empresa" className="h-9 w-[200px] text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={TODAS}>Todas as empresas</SelectItem>
                  {empresas.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}
                </SelectContent>
              </Select>
              <span className="ml-1 text-xs text-muted-foreground">
                <b className="font-semibold text-foreground">{achados}</b> {achados === 1 ? "pessoa" : "pessoas"}
                {!filtrando && <> · <b className="font-semibold text-foreground">{lideres.size}</b> líderes</>}
              </span>
            </>
          }
          actions={
            <>
              <button type="button" className={BOTAO} onClick={() => { setFoco(null); setAbertos(new Set(lideres)); }}>
                <ChevronsUpDown className="h-3.5 w-3.5" />
                Abrir tudo
              </button>
              <button type="button" className={BOTAO} onClick={() => { setFoco(null); setAbertos(new Set()); }}>
                <ChevronsDownUp className="h-3.5 w-3.5" />
                Fechar tudo
              </button>
            </>
          }
        />
        {visiveis.length === 0 && soltosVisiveis.length === 0 ? (
          <EmptyState icon={Users} title="Ninguém com esses filtros" description="Troque a área ou a empresa para ver o organograma." />
        ) : (
          <>
            {visiveis.length > 0 && (
              <div className="relative overflow-x-auto rounded-2xl border border-border bg-card p-6 shadow-soft">
                <div className="w-max min-w-full space-y-8">
                  {visiveis.map((r) => <RamoLado key={r.pessoa.id} no={r} />)}
                </div>
              </div>
            )}
            {soltosVisiveis.length > 0 && (
              <section>
                <h2 className="mb-3 text-sm font-semibold">
                  Sem líder e sem equipe <span className="font-normal text-muted-foreground">({soltosVisiveis.length})</span>
                </h2>
                <div className="flex flex-wrap gap-2">
                  {soltosVisiveis.map((s) => <Cartao key={s.pessoa.id} no={s} />)}
                </div>
              </section>
            )}
          </>
        )}
      </div>
      <Painel
        id={painel}
        pessoas={pessoas}
        porId={porId}
        trocar={setPainel}
        fechar={() => setPainel(null)}
        localizar={(id) => {
          setPainel(null);
          localizar(id);
        }}
      />
    </Contexto.Provider>
  );
}
