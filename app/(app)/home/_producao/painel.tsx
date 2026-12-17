"use client";

/** A Home do GP e do produtor (decisão 332): os jobs da pessoa no topo, o que resolver neles
 *  (com o nome de cada item) e os atalhos. */
import * as React from "react";
import Link from "next/link";
import {
  ArrowRight, Ban, X, Briefcase, CalendarCheck, CheckCircle2, FileClock, FileText, FolderKanban, MessageSquare,
  Palmtree, Receipt, RotateCcw, Send, UserCheck, Wallet, type LucideIcon,
} from "lucide-react";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import { cn } from "@/lib/utils";
import { formatarBRLAbreviado as curto, formatarBRLCompleto as brl } from "@/lib/rh/dashboard-formatos";
import {
  abaDoJob, diasEntre, type AbaDosJobs, type DadosDaProducao, type ItemPendente, type JobNaLista, type PapelDaProducao, type TipoDePendencia,
} from "@/lib/home/producao";
import { diaMes } from "../../financeiro/_resumo/formato";

const n = (v: number, um: string, varios: string) => `${v.toLocaleString("pt-BR")} ${v === 1 ? um : varios}`;

const TONS = {
  vermelho: { borda: "border-[#E74B56]/60 hover:border-[#C9303C]", ativa: "border-[#C9303C] ring-1 ring-[#C9303C]", icone: "bg-[#FBE3E5] text-[#B3323C]", texto: "text-[#B3323C]" },
  ambar: { borda: "border-[#D9A21B]/60 hover:border-[#A16207]", ativa: "border-[#A16207] ring-1 ring-[#A16207]", icone: "bg-[#FCF1D2] text-[#8A5A06]", texto: "text-[#8A5A06]" },
  azul: { borda: "border-[#2563B8]/40 hover:border-[#2563B8]", ativa: "border-[#2563B8] ring-1 ring-[#2563B8]", icone: "bg-[#E4ECF7] text-[#1F4F91]", texto: "text-[#1F4F91]" },
} as const;

const TIPOS: Record<TipoDePendencia, { titulo: string; icone: LucideIcon; tom: keyof typeof TONS; acao: string; zerado: string; nota: (i: ItemPendente[]) => string }> = {
  pp_rejeitada: { titulo: "PPs rejeitadas", icone: Ban, tom: "vermelho", acao: "Corrigir", zerado: "Nenhuma devolvida", nota: (i) => `${curto(soma(i))} parados até corrigir` },
  devolvido: { titulo: "Jobs devolvidos pelo financeiro", icone: RotateCcw, tom: "vermelho", acao: "Corrigir", zerado: "Nenhum devolvido", nota: () => "Não abrem até você corrigir" },
  verba: { titulo: "Verbas a prestar contas", icone: Wallet, tom: "ambar", acao: "Prestar contas", zerado: "Tudo prestado", nota: (i) => `${curto(soma(i))} · ${i.filter((x) => x.dias > 30).length} há mais de 30 dias` },
  pp_enviar: { titulo: "PPs para enviar", icone: Send, tom: "azul", acao: "Enviar", zerado: "Nada para enviar", nota: (i) => `${curto(soma(i))} ainda fora do financeiro` },
  versao: { titulo: "Versões para aprovar", icone: FileClock, tom: "azul", acao: "Revisar", zerado: "Nenhuma em revisão", nota: () => "Orçamentos em que você é o GP" },
  faturar: { titulo: "Jobs a enviar para faturamento", icone: Receipt, tom: "azul", acao: "Enviar", zerado: "Todos enviados", nota: (i) => `${curto(soma(i))} de faturamento previsto` },
  encerrar: { titulo: "Jobs prontos para encerrar", icone: CalendarCheck, tom: "azul", acao: "Encerrar", zerado: "", nota: () => "" },
  chat: { titulo: "Mensagens novas", icone: MessageSquare, tom: "azul", acao: "Responder", zerado: "Tudo lido", nota: (i) => `Em ${n(new Set(i.map((x) => x.jobId)).size, "job", "jobs")}` },
};
const DO_PAPEL: Record<PapelDaProducao, TipoDePendencia[]> = {
  gp: ["pp_rejeitada", "devolvido", "verba", "pp_enviar", "versao", "faturar"],
  produtor: ["pp_rejeitada", "verba", "pp_enviar", "chat"],
};
const soma = (i: ItemPendente[]) => i.reduce((s, x) => s + (x.valor ?? 0), 0);

export function PainelProducao({ papel, dados: d }: { papel: PapelDaProducao; dados: DadosDaProducao }) {
  const tipos = DO_PAPEL[papel];
  const doTipo = (t: TipoDePendencia) => d.itens.filter((i) => i.tipo === t);
  const [escolhido, setEscolhido] = React.useState<TipoDePendencia | null>(tipos.find((t) => doTipo(t).length > 0) ?? null);
  const [jobId, setJobId] = React.useState<string | null>(null);
  const pendencias = React.useRef<HTMLElement>(null);
  // Sem job e sem nada a resolver: o GP pode ter só orçamentos.
  const semJob = d.jobs.length === 0 && d.itens.length === 0;
  const etiquetas: Array<{ tipo: TipoDePendencia; icone: LucideIcon; texto: string }> =
    papel === "gp"
      ? [
          { tipo: "chat", icone: MessageSquare, texto: n(doTipo("chat").length, "mensagem nova", "mensagens novas") },
          { tipo: "encerrar", icone: CalendarCheck, texto: n(doTipo("encerrar").length, "job pronto para encerrar", "jobs prontos para encerrar") },
        ]
      : [];
  function escolher(tipo: TipoDePendencia, doJob: string | null = null) {
    setEscolhido(tipo);
    setJobId(doJob);
    if (doJob) pendencias.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="space-y-7">
      {semJob ? (
        <section className="rounded-2xl border border-border bg-card p-8 text-center shadow-soft">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-california-red/10 text-california-red"><Briefcase className="h-6 w-6" /></div>
          <h2 className="mt-4 text-lg font-semibold text-foreground">Você ainda não está em nenhum job</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
            {papel === "gp" ? "Assim que um orçamento seu virar job, ele aparece aqui." : "Quando um GP colocar você em um job, ele aparece aqui."}
          </p>
        </section>
      ) : (
        <>
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-foreground">Seus jobs</h2>
            <div className="grid gap-4 lg:grid-cols-4">
              <Numero icone={Briefcase} titulo="Em andamento" valor={String(d.andamento.quantidade)} detalhe={papel === "gp" ? `${curto(d.andamento.valor)} em valor de job` : "Em que você produz ou emitiu PP"} href="/jobs?meus=1" />
              {papel === "gp" ? (
                <Numero icone={FileText} titulo="Orçamentos abertos" valor={String(d.orcamentosAbertos)} detalhe="Rascunho, em revisão ou com o cliente" href="/orcamentos?meus=1" />
              ) : (
                <Numero icone={Receipt} titulo="PPs emitidas por você no mês" valor={String(d.ppsEmitidasNoMes)} detalhe="Sem contar as de job cancelado" href="/jobs?meus=1" />
              )}
              <CaminhoDasPPs pps={d.pps} />
            </div>
            <SeusJobs jobs={d.jobs} hoje={d.hoje} itens={d.itens} onPendencia={escolher} />
          </section>

          <section ref={pendencias} className="scroll-mt-6 space-y-3">
            <div className="flex min-h-[28px] flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-foreground">Precisa de você</h2>
              <div className="flex flex-wrap gap-2">
                {etiquetas.filter((e) => doTipo(e.tipo).length > 0).map((e) => (
                  <button key={e.tipo} type="button" aria-pressed={escolhido === e.tipo} onClick={() => escolher(e.tipo)}
                    className={cn("inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-xs font-medium transition-colors", escolhido === e.tipo ? "border-[#2563B8] text-[#1F4F91] ring-1 ring-[#2563B8]" : "border-border text-foreground hover:border-california-red/40 hover:text-california-red")}>
                    <e.icone className="h-3.5 w-3.5 text-muted-foreground" />{e.texto}
                  </button>
                ))}
                {d.ferias > 0 && (
                  <Link href="/perfil/equipe" prefetch={false} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-foreground transition-colors hover:border-california-red/40 hover:text-california-red">
                    <Palmtree className="h-3.5 w-3.5 text-muted-foreground" />{n(d.ferias, "pedido de férias para aprovar", "pedidos de férias para aprovar")}
                  </Link>
                )}
              </div>
            </div>
            <div className="grid gap-4 lg:grid-cols-12">
              <div className="grid content-start gap-4 md:grid-cols-2 lg:col-span-5">
                {tipos.map((t) => (
                  <CardDeTipo key={t} tipo={t} itens={doTipo(t)} ativo={escolhido === t} onClick={() => escolher(t)} />
                ))}
              </div>
              <ListaDoCard key={`${escolhido}${jobId}`} tipo={escolhido} itens={d.itens} job={d.jobs.find((j) => j.id === jobId) ?? null} onTodos={() => setJobId(null)} />
            </div>
          </section>
        </>
      )}
      <Atalhos papel={papel} />
    </div>
  );
}

function CardDeTipo({ tipo, itens, ativo, onClick }: { tipo: TipoDePendencia; itens: ItemPendente[]; ativo: boolean; onClick: () => void }) {
  const t = TIPOS[tipo];
  const vazio = itens.length === 0;
  const tom = TONS[t.tom];
  const Icone = vazio ? CheckCircle2 : t.icone;
  return (
    <button
     
      type="button"
      disabled={vazio}
      aria-pressed={ativo}
      onClick={onClick}
      className={cn(
        "flex flex-col rounded-2xl border bg-card p-5 text-left shadow-soft transition-all",
        vazio ? "border-border" : ativo ? tom.ativa : cn(tom.borda, "hover:shadow-elevated"),
      )}
    >
      <span className="flex w-full items-start justify-between gap-3">
        <span className={cn("flex h-9 w-9 items-center justify-center rounded-lg", vazio ? "bg-emerald-500/10 text-emerald-700" : tom.icone)}><Icone className="h-4 w-4" /></span>
        <span className={cn("text-4xl font-bold leading-none tabular-nums", vazio ? "text-muted-foreground" : tom.texto)}>{itens.length}</span>
      </span>
      <span className={cn("mt-4 text-sm font-semibold", vazio ? "text-foreground" : tom.texto)}>{t.titulo}</span>
      <span className="mt-0.5 text-xs tabular-nums text-muted-foreground">{vazio ? t.zerado : t.nota(itens)}</span>
    </button>
  );
}

const POR_VEZ = 5;
function ListaDoCard({ tipo, itens, job, onTodos }: { tipo: TipoDePendencia | null; itens: ItemPendente[]; job: JobNaLista | null; onTodos: () => void }) {
  const [quantos, setQuantos] = React.useState(POR_VEZ);
  const lista = itens.filter((i) => i.tipo === tipo && (!job || i.jobId === job.id)).sort((a, b) => b.dias - a.dias);
  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-soft lg:col-span-7">
      <div className="mb-3 flex min-h-[26px] flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-foreground">{tipo ? TIPOS[tipo].titulo : "Para resolver"}</h3>
        {job && (
          <button type="button" onClick={onTodos} aria-label="Mostrar de todos os jobs" className="inline-flex items-center gap-1.5 rounded-full border border-california-red/40 bg-california-red/5 px-3 py-1 text-xs font-medium text-[#B3323C] hover:bg-california-red/10">
            Só {job.codigo}<X className="h-3 w-3" />
          </button>
        )}
      </div>
      {lista.length === 0 ? (
        <div className="py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-700"><CheckCircle2 className="h-6 w-6" /></div>
          <p className="mt-3 text-sm font-semibold text-foreground">Tudo em dia</p>
          <p className="mt-0.5 text-xs text-muted-foreground">Nada esperando por você nos seus jobs.</p>
        </div>
      ) : (
        <>
          <ul className="divide-y divide-border">
            {lista.slice(0, quantos).map((i) => {
              const t = TIPOS[i.tipo];
              const tom = TONS[t.tom];
              return (
                <li key={i.id}>
                  <Link href={i.href} prefetch={false} className="group -mx-2 grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-muted/60">
                    <span className={cn("flex h-9 w-9 items-center justify-center rounded-lg", tom.icone)}><t.icone className="h-4 w-4" /></span>
                    <span className="min-w-0">
                      <TruncateTooltip as="span" text={i.titulo} className="block truncate text-sm font-medium text-foreground" />
                      <TruncateTooltip as="span" text={i.contexto} className="block truncate text-xs text-muted-foreground" />
                      <TruncateTooltip as="span" text={i.detalhe} className={cn("block truncate text-xs", tom.texto)} />
                    </span>
                    <span className="text-right">
                      {i.valor !== null && <span className="block text-sm font-semibold tabular-nums text-foreground">{brl(i.valor)}</span>}
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-california-red">
                        {t.acao}<ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          {lista.length > POR_VEZ && (
            <button type="button" onClick={() => setQuantos(quantos >= lista.length ? POR_VEZ : quantos + 10)} className="mt-2 text-xs font-semibold text-california-red hover:underline">
              {quantos >= lista.length ? "Mostrar menos" : `Mostrar mais (${lista.length - quantos})`}
            </button>
          )}
        </>
      )}
    </section>
  );
}

function SeusJobs({ jobs, hoje, itens, onPendencia }: {
  jobs: JobNaLista[]; hoje: string; itens: ItemPendente[]; onPendencia: (t: TipoDePendencia, jobId: string) => void;
}) {
  const data = (j: JobNaLista, campo: "inicio" | "fim") => (campo === "inicio" ? (j.inicio ?? j.fim) : (j.fim ?? j.inicio)) ?? "";
  const daAba = (a: AbaDosJobs, campo: "inicio" | "fim") =>
    jobs.filter((j) => abaDoJob(j, hoje) === a).sort((x, y) => data(x, campo).localeCompare(data(y, campo)) || x.codigo.localeCompare(y.codigo));
  const grupos: Record<AbaDosJobs, JobNaLista[]> = {
    agora: daAba("agora", "fim"),
    proximos: daAba("proximos", "inicio"),
    passados: daAba("passados", "fim"),
  };
  const [aba, setAba] = React.useState<AbaDosJobs>(grupos.agora.length > 0 ? "agora" : grupos.proximos.length > 0 ? "proximos" : "passados");
  const [quantos, setQuantos] = React.useState(POR_VEZ);
  const ROTULOS: Record<AbaDosJobs, string> = { agora: "Acontecendo", proximos: "Próximos", passados: "Já terminaram" };
  const quando = (j: JobNaLista) => {
    if (!data(j, "fim")) return "Sem data";
    const d = aba === "agora" ? diasEntre(hoje, data(j, "fim")) : aba === "proximos" ? diasEntre(hoje, data(j, "inicio")) : diasEntre(data(j, "fim"), hoje);
    if (aba === "agora") return d === 0 ? "Termina hoje" : `Termina em ${n(d, "dia", "dias")}`;
    if (aba === "proximos") return d === 1 ? "Começa amanhã" : `Começa em ${d} dias`;
    return `Terminou há ${n(d, "dia", "dias")}`;
  };
  const lista = grupos[aba];
  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-soft">
      <div className="flex rounded-lg bg-muted p-0.5 sm:w-fit" role="group" aria-label="Quando">
        {(Object.keys(ROTULOS) as AbaDosJobs[]).map((a) => (
          <button key={a} type="button" aria-pressed={aba === a} onClick={() => { setAba(a); setQuantos(POR_VEZ); }}
            className={cn("rounded-md px-3 py-1 text-xs font-semibold transition-colors", aba === a ? "bg-card text-foreground shadow-soft" : "text-muted-foreground hover:text-foreground")}>
            {ROTULOS[a]} {grupos[a].length}
          </button>
        ))}
      </div>
      {lista.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground">Nenhum job aqui.</p>
      ) : (
        <div className="relative mt-2 overflow-x-auto">
          <table className="w-full min-w-[900px] table-fixed text-sm">
            <colgroup><col className="w-[5%]" /><col className="w-[38%]" /><col className="w-[13%]" /><col className="w-[20%]" /><col className="w-[24%]" /></colgroup>
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="py-2 font-medium">{aba === "passados" ? "Fim" : "Início"}</th>
                <th className="py-2 pl-3 font-medium">Job</th>
                <th className="py-2 font-medium">Prazo</th>
                <th className="py-2 font-medium">PPs em curso</th>
                <th className="py-2 font-medium">Esperando você</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {lista.slice(0, quantos).map((j) => {
                const iso = data(j, aba === "passados" ? "fim" : "inicio");
                const dia = iso ? new Date(`${iso}T12:00:00`) : null;
                const doJob = itens.filter((i) => i.jobId === j.id);
                const porTipo = (Object.keys(TIPOS) as TipoDePendencia[]).map((t) => ({ t, q: doJob.filter((i) => i.tipo === t).length })).filter((x) => x.q > 0);
                const pps = [
                  j.pps.semEnviar > 0 && `${j.pps.semEnviar} sem enviar`,
                  j.pps.noFinanceiro > 0 && `${j.pps.noFinanceiro} no financeiro`,
                  j.pps.aPagar > 0 && `${j.pps.aPagar} a pagar`,
                ].filter(Boolean).join(" · ");
                return (
                  <tr key={j.id} className="transition-colors hover:bg-muted/50">
                    <td className="py-2.5">
                      <span className={cn("block w-11 rounded-lg py-1.5 text-center leading-none", aba === "passados" ? "bg-muted text-muted-foreground" : "bg-california-red/10 text-[#B3323C]")}>
                        <span className="block text-base font-bold tabular-nums">{dia ? dia.getDate() : "—"}</span>
                        <span className="mt-0.5 block text-[11px]">{dia ? dia.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "") : ""}</span>
                      </span>
                    </td>
                    <td className="py-2.5 pl-3 pr-5">
                      <Link href={`/jobs/${j.id}`} prefetch={false} className="group block">
                        <TruncateTooltip as="span" text={j.nome} className="block truncate font-medium text-foreground group-hover:text-california-red group-hover:underline" />
                        <TruncateTooltip as="span" text={`${j.codigo} · ${j.cliente}`} className="block truncate text-xs text-muted-foreground" />
                      </Link>
                    </td>
                    <td className="py-2.5 pr-3 text-xs text-muted-foreground">{quando(j)}</td>
                    <td className="py-2.5 pr-3 text-xs tabular-nums text-muted-foreground">{pps || "Nenhuma"}</td>
                    <td className="py-2.5">
                      {porTipo.length === 0 ? (
                        <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" />Em dia</span>
                      ) : (
                        <span className="flex flex-wrap gap-1.5">
                          {porTipo.map(({ t, q }) => {
                            const Icone = TIPOS[t].icone;
                            return (
                              <button key={t} type="button" onClick={() => onPendencia(t, j.id)} title={TIPOS[t].titulo}
                                className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition-shadow hover:ring-1 hover:ring-current", TONS[TIPOS[t].tom].icone)}>
                                <Icone className="h-3 w-3" />{ETIQUETA[t](q)}
                              </button>
                            );
                          })}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {lista.length > POR_VEZ && (
            <button type="button" onClick={() => setQuantos(quantos >= lista.length ? POR_VEZ : lista.length)} className="mt-2 text-xs font-semibold text-california-red hover:underline">
              {quantos >= lista.length ? "Mostrar menos" : `Mostrar mais (${lista.length - quantos})`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
const ETIQUETA: Record<TipoDePendencia, (q: number) => string> = {
  pp_rejeitada: (q) => n(q, "PP rejeitada", "PPs rejeitadas"),
  devolvido: () => "Devolvido",
  verba: (q) => n(q, "verba", "verbas"),
  pp_enviar: (q) => n(q, "PP a enviar", "PPs a enviar"),
  versao: (q) => n(q, "versão", "versões"),
  faturar: () => "A faturar",
  encerrar: () => "Pronto para encerrar",
  chat: (q) => n(q, "mensagem", "mensagens"),
};

function CaminhoDasPPs({ pps }: { pps: DadosDaProducao["pps"] }) {
  const etapas = [
    { nome: "Sem enviar", e: pps.semEnviar, cor: "#B8B8B8", nota: "" },
    { nome: "No financeiro", e: pps.noFinanceiro, cor: "#2563B8", nota: "" },
    { nome: "Aprovadas, a pagar", e: pps.aPagar, cor: "#D9A21B", nota: pps.aPagar.proximo ? `próxima em ${diaMes(pps.aPagar.proximo)}` : "" },
    { nome: "Pagas no mês", e: pps.pagasNoMes, cor: "#2E8B57", nota: "" },
  ];
  const total = etapas.reduce((s, x) => s + x.e.quantidade, 0) || 1;
  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-soft lg:col-span-2">
      <p className="flex items-center gap-2 text-xs text-muted-foreground"><Receipt className="h-3.5 w-3.5" />Onde estão as PPs dos seus jobs</p>
      <div className="mt-3 flex h-2 gap-0.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        {etapas.map((x) => x.e.quantidade > 0 && <span key={x.nome} style={{ width: `${(x.e.quantidade / total) * 100}%`, background: x.cor }} />)}
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {etapas.map((x) => (
          <div key={x.nome}>
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: x.cor }} />{x.nome}</dt>
            <dd className="mt-0.5 text-xl font-bold tabular-nums text-foreground">{x.e.quantidade}</dd>
            <dd className="text-xs tabular-nums text-muted-foreground">{curto(x.e.valor)}{x.nota && ` · ${x.nota}`}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Numero({ icone: Icone, titulo, valor, detalhe, href }: { icone: LucideIcon; titulo: string; valor: string; detalhe: string; href: string }) {
  return (
    <Link href={href} prefetch={false} className="group flex flex-col rounded-2xl border border-border bg-card p-5 shadow-soft transition-all hover:border-california-red/30 hover:shadow-elevated">
      <p className="flex items-center gap-2 text-xs text-muted-foreground"><Icone className="h-3.5 w-3.5 shrink-0" />{titulo}</p>
      <p className="mt-2 text-2xl font-bold tabular-nums text-foreground transition-colors group-hover:text-california-red">{valor}</p>
      <p className="mt-1 text-xs tabular-nums text-muted-foreground">{detalhe}</p>
    </Link>
  );
}

const ATALHOS: Record<PapelDaProducao, Array<{ nome: string; icone: LucideIcon; href: string }>> = {
  gp: [
    { nome: "Projetos e orçamentos", icone: FileText, href: "/orcamentos?meus=1" },
    { nome: "Meus jobs", icone: Briefcase, href: "/jobs?meus=1" },
    { nome: "Pedir desembolso", icone: Wallet, href: "/financeiro/desembolsos" },
    { nome: "Fornecedores", icone: FolderKanban, href: "/fornecedores" },
    { nome: "Freelancers", icone: UserCheck, href: "/freelancers" },
    { nome: "Minhas férias e perfil", icone: Palmtree, href: "/perfil" },
  ],
  produtor: [
    { nome: "Meus jobs", icone: Briefcase, href: "/jobs?meus=1" },
    { nome: "Pedir desembolso", icone: Wallet, href: "/financeiro/desembolsos" },
    { nome: "Fornecedores", icone: FolderKanban, href: "/fornecedores" },
    { nome: "Freelancers", icone: UserCheck, href: "/freelancers" },
    { nome: "Orçamentos", icone: FileText, href: "/orcamentos?meus=1" },
    { nome: "Minhas férias e perfil", icone: Palmtree, href: "/perfil" },
  ],
};
function Atalhos({ papel }: { papel: PapelDaProducao }) {
  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold text-foreground">Atalhos</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        {ATALHOS[papel].map((a) => (
          <Link key={a.nome} href={a.href} prefetch={false} className="group flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 shadow-soft transition-all hover:border-california-red/40">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-california-red/10 text-california-red transition-colors group-hover:bg-california-red group-hover:text-white"><a.icone className="h-4 w-4" /></span>
            <span className="text-[13px] font-medium leading-tight text-foreground">{a.nome}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
