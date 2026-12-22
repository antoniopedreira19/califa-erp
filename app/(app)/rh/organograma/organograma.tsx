"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, ExternalLink, Layers, Minus, Network, Plus, Users, X } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";
import { Combobox } from "@/components/ui/combobox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogClose, DialogDescription, DialogTitle, DrawerContent } from "@/components/ui/dialog";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import { EmptyState } from "@/components/empty-state";
import { cn } from "@/lib/utils";
import { ALTURA_NOME, CARTAO, MARGEM_QUADRO, NOMES_TAMBEM, VAO, colunasDoQuadro, desenhar, type DesenhoOrg } from "@/lib/rh/organograma-desenho";
import { acimaDe, montarArvore, podar, type NoOrg, type PessoaOrg } from "@/lib/rh/organograma";

const ESCALA_MIN = 0.8; // abaixo disso o texto não se lê: a árvore rola de lado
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

const SEM_NIVEL = "sem-nivel";

function EtiquetaNivel({ p }: { p: PessoaOrg }) {
  if (!p.nivel) return null;
  return (
    <span className="rounded-full border border-border bg-white px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-muted-foreground">
      {p.nivel}
    </span>
  );
}

function Cartao({ no, soCartao }: { no: NoOrg; soCartao?: boolean }) {
  const c = React.useContext(Contexto);
  const p = no.pessoa;
  const aberto = c.abertos.has(p.id);
  const temEquipe = !soCartao && (no.filhos.length > 0 || c.tambem(p.id).length > 0);
  return (
    <div
      data-pessoa={p.id}
      style={{ width: CARTAO.largura, height: CARTAO.altura }}
      className={cn(
        "relative shrink-0 rounded-xl border border-border bg-white shadow-soft transition-colors hover:border-california-red/40",
        c.foco === p.id && "border-california-red ring-2 ring-california-red/30",
        !c.atende(p) && "opacity-50",
      )}
    >
      <button
        type="button"
        onClick={() => c.abrir(p.id)}
        className="flex h-full w-full flex-col items-center rounded-xl px-2.5 pt-2.5 text-center outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Avatar p={p} />
        <TruncateTooltip as="span" linhas={2} text={p.nome} className="mt-1.5 w-full text-[12.5px] font-semibold leading-tight text-foreground" />
        <TruncateTooltip as="span" text={p.funcao} className="mt-0.5 block w-full text-[11px] text-muted-foreground" />
      </button>
      <span className="pointer-events-none absolute left-1.5 top-1.5"><EtiquetaNivel p={p} /></span>
      <span className="pointer-events-none absolute right-1.5 top-1.5"><DoisLideres p={p} /></span>
      {temEquipe && (
        <button
          type="button"
          onClick={() => c.alternar(p.id)}
          aria-expanded={aberto}
          aria-label={`${aberto ? "Fechar" : "Abrir"} a equipe de ${p.nome}`}
          className={cn(
            "absolute -bottom-3 left-1/2 z-10 inline-flex h-6 -translate-x-1/2 items-center gap-0.5 rounded-full border px-2 text-[11px] font-semibold tabular-nums shadow-soft transition-colors",
            aberto
              ? "border-border bg-white text-muted-foreground hover:text-california-red"
              : "border-california-red bg-california-red text-white hover:bg-california-red-hover",
          )}
        >
          {no.filhos.length || null}
          <ChevronDown className={cn("h-3 w-3", aberto && "rotate-180")} />
        </button>
      )}
    </div>
  );
}

function TambemLidera({ id }: { id: string }) {
  const c = React.useContext(Contexto);
  const ps = c.tambem(id);
  return (
    <div className="h-full rounded-xl border border-dashed border-[#cfcfcf] bg-white px-1.5 pt-2 text-center text-[11px] text-muted-foreground">
      Também lidera
      {ps.slice(0, NOMES_TAMBEM).map((p) => (
        <button
          key={p.id}
          type="button"
          aria-label={`Ver ${p.nome} na equipe do líder principal`}
          onClick={() => c.localizar(p.id)}
          style={{ height: ALTURA_NOME }}
          className="block w-full rounded-md px-1 text-xs font-medium text-foreground transition-colors hover:bg-accent hover:text-california-red"
        >
          <TruncateTooltip as="span" text={p.nome} className="block" />
        </button>
      ))}
      {ps.length > NOMES_TAMBEM && (
        <button type="button" onClick={() => c.abrir(id)} style={{ height: ALTURA_NOME }} className="w-full text-xs font-semibold text-california-red hover:underline">
          +{ps.length - NOMES_TAMBEM}
        </button>
      )}
    </div>
  );
}

function Arvore({ desenho, escala }: { desenho: DesenhoOrg; escala: number }) {
  return (
    <div className="relative mx-auto" style={{ width: desenho.largura, height: desenho.altura, zoom: escala }}>
      {desenho.linhas.map((l, i) => (
        <span key={i} aria-hidden className={cn("absolute", LINHA)} style={{ left: l.x, top: l.y, width: l.w, height: l.h }} />
      ))}
      {desenho.caixas.map((c) => (
        <div
          key={c.tipo === "pessoa" ? c.no.pessoa.id : c.tipo === "quadro" ? `quadro-${c.nos[0].pessoa.id}` : `tambem-${c.id}`}
          className="absolute"
          style={{ left: c.x, top: c.y, width: c.w, height: c.h }}
        >
          {c.tipo === "pessoa" ? (
            <Cartao no={c.no} />
          ) : c.tipo === "tambem" ? (
            <TambemLidera id={c.id} />
          ) : (
            <div
              className="grid h-full rounded-xl border border-border bg-muted/40"
              style={{ gap: VAO, padding: MARGEM_QUADRO - 1, gridTemplateColumns: `repeat(${colunasDoQuadro(c.nos.length)}, ${CARTAO.largura}px)` }}
            >
              {c.nos.map((n) => <Cartao key={n.pessoa.id} no={n} />)}
            </div>
          )}
        </div>
      ))}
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
                <div>
                  <dt className="text-xs text-muted-foreground">Nível</dt>
                  <dd className="mt-0.5 font-medium">{p.nivel ?? "Sem nível"}</dd>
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

/**
 * Arrastar com o botão direito anda pela tela: para os lados na caixa da
 * árvore, para cima e para baixo na página. O esquerdo continua abrindo
 * pessoa e equipe. O menu do navegador fica desligado só nesta área, senão
 * ele abriria ao soltar o botão.
 */
function useArrastarComDireito(caixa: React.RefObject<HTMLDivElement>) {
  const ponto = React.useRef<{ x: number; y: number } | null>(null);
  const [arrastando, setArrastando] = React.useState(false);
  const soltar = () => {
    ponto.current = null;
    setArrastando(false);
  };
  return {
    arrastando,
    eventos: {
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
      onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
        if (e.pointerType !== "mouse" || e.button !== 2) return;
        // A captura mantém o arraste quando o mouse sai da área.
        e.currentTarget.setPointerCapture(e.pointerId);
        ponto.current = { x: e.clientX, y: e.clientY };
        setArrastando(true);
      },
      onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
        const de = ponto.current;
        if (!de) return;
        if (caixa.current) caixa.current.scrollLeft -= e.clientX - de.x;
        window.scrollBy({ top: de.y - e.clientY, behavior: "instant" });
        ponto.current = { x: e.clientX, y: e.clientY };
      },
      onPointerUp: soltar,
      onLostPointerCapture: soltar,
    },
  };
}

function PorNivel({ pessoas }: { pessoas: PessoaOrg[] }) {
  const grupos = React.useMemo(() => {
    const m = new Map<string, PessoaOrg[]>();
    for (const p of pessoas) m.set(p.nivel ?? SEM_NIVEL, [...(m.get(p.nivel ?? SEM_NIVEL) ?? []), p]);
    return [...m.entries()]
      .sort(([a], [b]) => (a === SEM_NIVEL ? 1 : b === SEM_NIVEL ? -1 : a.localeCompare(b)))
      .map(([nivel, ps]) => ({
        nivel,
        pessoas: ps.sort((a, b) => (a.area ?? "~").localeCompare(b.area ?? "~", "pt-BR") || a.nome.localeCompare(b.nome, "pt-BR")),
      }));
  }, [pessoas]);
  // Abertos de início: os níveis pequenos, do topo.
  const [abertos, setAbertos] = React.useState(() => new Set(["N1", "N2", "N3"]));
  return (
    <div className="space-y-3">
      {grupos.map((g) => {
        const aberto = abertos.has(g.nivel);
        return (
          <section key={g.nivel} className="rounded-2xl border border-border bg-card shadow-soft">
            <button
              type="button"
              aria-expanded={aberto}
              onClick={() => setAbertos((a) => { const n = new Set(a); if (!n.delete(g.nivel)) n.add(g.nivel); return n; })}
              className="flex w-full items-center gap-3 px-6 py-4 text-left"
            >
              <span className="text-base font-semibold">{g.nivel === SEM_NIVEL ? "Sem nível" : g.nivel}</span>
              <span className="text-sm text-muted-foreground">
                {g.pessoas.length} {g.pessoas.length === 1 ? "pessoa" : "pessoas"}
              </span>
              <ChevronDown className={cn("ml-auto h-4 w-4 text-muted-foreground transition-transform", aberto && "rotate-180")} />
            </button>
            {aberto && (
              <div className="flex flex-wrap gap-2 border-t border-border px-6 py-5">
                {g.pessoas.map((p) => <Cartao key={p.id} no={{ pessoa: p, filhos: [], total: 0 }} soCartao />)}
              </div>
            )}
          </section>
        );
      })}
    </div>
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
  const [nivel, setNivel] = React.useState(TODAS);
  const [visao, setVisao] = React.useState<"arvore" | "niveis">("arvore");
  const porNivel = visao === "niveis";
  const raiz = React.useRef<HTMLDivElement>(null);
  const caixa = React.useRef<HTMLDivElement>(null);
  /** A última equipe aberta ou fechada, para a rolagem acompanhar. */
  const ultimo = React.useRef<string | null>(null);
  const { arrastando, eventos } = useArrastarComDireito(caixa);
  const [larguraUtil, setLarguraUtil] = React.useState(0);
  const [escalaFixa, setEscalaFixa] = React.useState<number | null>(null);

  const filtrando = area !== TODAS || empresa !== TODAS || nivel !== TODAS;
  const atende = React.useCallback(
    (p: PessoaOrg) =>
      (area === TODAS || (area === SEM_AREA ? !p.area : p.area === area)) && (empresa === TODAS || p.empresa === empresa) &&
      (nivel === TODAS || (nivel === SEM_NIVEL ? !p.nivel : p.nivel === nivel)),
    [area, empresa, nivel],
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
  const niveisDoCadastro = React.useMemo(() => [...new Set(pessoas.flatMap((p) => p.nivel ?? []))].sort(), [pessoas]);
  const achados = pessoas.filter(atende).length;

  // Filtrar abre os ramos até quem foi encontrado; limpar volta ao começo.
  function filtrar(novaArea: string, novaEmpresa: string, novoNivel = nivel) {
    setArea(novaArea);
    setEmpresa(novaEmpresa);
    setNivel(novoNivel);
    setFoco(null);
    setAbertos(novaArea === TODAS && novaEmpresa === TODAS && novoNivel === TODAS ? topo : new Set(lideres));
  }
  function localizar(id: string | null) {
    setFoco(id);
    if (!id) return;
    if (!atende(porId.get(id)!)) {
      setArea(TODAS);
      setEmpresa(TODAS);
      setNivel(TODAS);
    }
    if (porNivel) {
      setVisao("arvore");
    }
    setAbertos((a) => new Set([...a, ...acimaDe(id, porId)]));
  }
  function alternar(id: string) {
    setFoco(null);
    ultimo.current = id;
    setAbertos((a) => {
      const n = new Set(a);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  }

  const desenho = React.useMemo(() => desenhar(visiveis, abertos, (id) => tambem(id).length), [visiveis, abertos, tambem]);
  const escalaQueCabe = larguraUtil && desenho.largura ? Math.min(1, Math.max(ESCALA_MIN, larguraUtil / desenho.largura)) : 1;
  const escala = escalaFixa ?? escalaQueCabe;
  const mudarEscala = (passo: number) => setEscalaFixa(Math.min(1, Math.max(0.3, Math.round((escala + passo) * 10) / 10)));

  const temArvore = visiveis.length > 0;
  React.useEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const medir = () => setLarguraUtil(el.clientWidth - 48); // p-6 dos dois lados
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [temArvore]);

  // Quando a árvore passa da largura, a equipe que acabou de abrir fica no
  // meio; sem clique, o topo fica no meio.
  React.useLayoutEffect(() => {
    const el = caixa.current;
    if (!el || foco || el.scrollWidth <= el.clientWidth) return;
    const alvo = ultimo.current ? el.querySelector(`[data-pessoa="${ultimo.current}"]`) : null;
    if (!alvo) {
      el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
      return;
    }
    const a = alvo.getBoundingClientRect();
    const c = el.getBoundingClientRect();
    el.scrollLeft += ((a.left + a.width / 2 - c.left - c.width / 2) * el.clientWidth) / c.width;
  }, [abertos, escala, foco]);

  // A pessoa localizada vem para o meio da tela depois que os ramos abrem.
  React.useEffect(() => {
    if (!foco) return;
    raiz.current?.querySelector(`[data-pessoa="${foco}"]`)?.scrollIntoView({ block: "center", inline: "center" });
  }, [foco, abertos, escala]);

  return (
    <Contexto.Provider value={{ abertos, alternar, abrir: setPainel, foco, atende, tambem, localizar }}>
      <div className="space-y-6" ref={raiz}>
        <BotaoVoltar reserva="/rh/colaboradores" />
        <PageHeader
          title="Organograma"
          description="Quem lidera quem, pelo líder informado no cadastro de cada colaborador ativo."
          icon={Network}
          filters={
            <>
              <div role="group" aria-label="Como ver" className="inline-flex flex-none items-center gap-0.5 rounded-full bg-[#f1f0ec] p-[3px]">
                {([["arvore", "Árvore", Network], ["niveis", "Por nível", Layers]] as const).map(([v, rotulo, Icone]) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={visao === v}
                    onClick={() => setVisao(v)}
                    className={cn(
                      "inline-flex h-[30px] items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition-colors",
                      visao === v ? "bg-white text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                  >
                    <Icone className="h-3.5 w-3.5" aria-hidden="true" />
                    {rotulo}
                  </button>
                ))}
              </div>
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
              <Select value={nivel} onValueChange={(v) => filtrar(area, empresa, v)}>
                <SelectTrigger aria-label="Nível" className="h-9 w-[160px] text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={TODAS}>Todos os níveis</SelectItem>
                  {niveisDoCadastro.map((n) => <SelectItem key={n} value={n}>{n}</SelectItem>)}
                  <SelectItem value={SEM_NIVEL}>Sem nível</SelectItem>
                </SelectContent>
              </Select>
              <span className="ml-1 text-xs text-muted-foreground">
                <b className="font-semibold text-foreground">{achados}</b> {achados === 1 ? "pessoa" : "pessoas"}
                {!filtrando && <> · <b className="font-semibold text-foreground">{lideres.size}</b> {lideres.size === 1 ? "líder" : "líderes"}</>}
              </span>
            </>
          }
          actions={
            porNivel ? undefined : <>
              <div className="mr-1 flex items-center gap-1">
                <button type="button" aria-label="Diminuir" title="Diminuir" disabled={escala <= 0.3} onClick={() => mudarEscala(-0.1)} className={cn(BOTAO, "w-9 px-0")}>
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  title="Ajustar à largura da tela"
                  onClick={() => setEscalaFixa(null)}
                  className="h-9 w-12 rounded-lg text-center text-xs tabular-nums text-muted-foreground transition-colors hover:text-california-red"
                >
                  {Math.round(escala * 100)}%
                </button>
                <button type="button" aria-label="Aumentar" title="Aumentar" disabled={escala >= 1} onClick={() => mudarEscala(0.1)} className={cn(BOTAO, "w-9 px-0")}>
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              <button type="button" className={BOTAO} onClick={() => { setFoco(null); ultimo.current = null; setAbertos(new Set(lideres)); }}>
                <ChevronsUpDown className="h-3.5 w-3.5" />
                Abrir tudo
              </button>
              <button type="button" className={BOTAO} onClick={() => { setFoco(null); ultimo.current = null; setAbertos(new Set()); }}>
                <ChevronsDownUp className="h-3.5 w-3.5" />
                Fechar tudo
              </button>
            </>
          }
        />
        {achados > 0 && porNivel ? (
          <PorNivel pessoas={pessoas.filter(atende)} />
        ) : visiveis.length === 0 && soltosVisiveis.length === 0 ? (
          <EmptyState icon={Users} title="Ninguém com esses filtros" description="Troque a área, a empresa ou o nível para ver o organograma." />
        ) : (
          <div className={cn("space-y-6", arrastando && "cursor-grabbing [&_*]:cursor-grabbing")} {...eventos}>
            {visiveis.length > 0 && (
              <div ref={caixa} className="relative overflow-x-auto rounded-2xl border border-border bg-card p-6 shadow-soft">
                <Arvore desenho={desenho} escala={escala} />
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
          </div>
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
