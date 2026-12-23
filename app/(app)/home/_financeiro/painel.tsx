/** O painel da Home do Financeiro e do administrador (decisões 320 e 350): pendências, caixa, operação,
 *  próximos dias e atalhos. Cada card leva à lista que ele conta. */
import type { ReactNode } from "react";
import Link from "next/link";
import {
  AlertTriangle, ArrowRight, BadgeDollarSign, Banknote, Briefcase, CalendarClock, CheckCheck, CheckCircle2, Clock,
  CreditCard, FileClock, Home, Landmark, ListChecks, Receipt, Scale, ScrollText, Send, TrendingUp, Wallet, type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { formatarBRLAbreviado as curto, formatarBRLCompleto as brl } from "@/lib/rh/dashboard-formatos";
import { linkDoRecorte } from "@/lib/financeiro/resumo";
import { diaMes } from "../../financeiro/_resumo/formato";
import type { AvisosDaOperacao, DadosDoPainel } from "./carregar";
import { ProximosDias } from "./proximos-dias";
import { Valor } from "@/components/valores-ocultos";

const n = (v: number, um: string, varios: string) => `${v.toLocaleString("pt-BR")} ${v === 1 ? um : varios}`;

export function PainelFinanceiro({
  dados: d,
  operacao,
  empresas,
}: {
  dados: DadosDoPainel;
  /** Só do administrador; null no Financeiro. */
  operacao: AvisosDaOperacao | null;
  /** As empresas que o link do a pagar pede (ver `linkDoRecorte`). */
  empresas: string[];
}) {
  const { pagar, receber } = d.resumo.dias[0];
  const { mes } = d.resumo;
  const saldo = d.resumo.saldoCorrente + d.resumo.saldoAplicado;
  const ultimo = d.resumo.dias[d.resumo.dias.length - 1];
  const guias = d.impostos.vencendo + d.impostos.vencidos;
  const jobsParaAbrir = `${n(d.abertura.jobs, "job", "jobs")} para abrir`;
  const outras = [
    { icone: Wallet, texto: n(d.desembolsos, "desembolso em avaliação", "desembolsos em avaliação"), q: d.desembolsos, href: "/financeiro/contas-a-pagar?tab=desembolsos" },
    { icone: CreditCard, texto: n(d.faturasDeCartao, "fatura de cartão a pagar", "faturas de cartão a pagar"), q: d.faturasDeCartao, href: "/financeiro/contas-a-pagar?tab=cartao" },
  ].filter((o) => o.q > 0);
  return (
    <div className="space-y-7">
      <Secao
        titulo="Precisa de você"
        lado={outras.map((o) => (
          <Link key={o.texto} href={o.href} prefetch={false} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-foreground transition-colors hover:border-california-red/40 hover:text-california-red">
            <o.icone className="h-3.5 w-3.5 text-muted-foreground" />
            {o.texto}
          </Link>
        ))}
      >
        <div className={cn("grid gap-4 md:grid-cols-2", operacao ? "lg:grid-cols-3" : "lg:grid-cols-4")}>
          <Pendencia tom="vermelho" icone={AlertTriangle} titulo="Contas a pagar vencidas" contagem={pagar.quantidadeEmAtraso} detalhe={<><Valor texto={curto(pagar.emAtraso)} /> em atraso</>} zerado="Nada vencido" acao="Ver títulos" href={linkDoRecorte("pagar", { vence: "atrasados" }, empresas)} />
          <Pendencia tom="ambar" icone={AlertTriangle} titulo="Contas a receber vencidas" contagem={receber.quantidadeEmAtraso} detalhe={<><Valor texto={curto(receber.emAtraso)} /> a cobrar</>} zerado="Nada vencido" acao="Cobrar" href={linkDoRecorte("receber", { vence: "atrasados" })} />
          <Pendencia tom="azul" icone={FileClock} titulo="PPs em avaliação" contagem={d.pps.quantidade} detalhe={`${d.pps.emLote} podem ir em lote · ${n(d.pps.urgentes, "urgente", "urgentes")}`} zerado="Nenhuma PP na fila" acao="Aprovar" href="/financeiro/contas-a-pagar?tab=pps" />
          <Pendencia tom="azul" icone={Briefcase} titulo="Jobs aguardando abertura" contagem={d.abertura.jobs + d.abertura.saves} detalhe={d.abertura.saves > 0 ? `${jobsParaAbrir} · ${n(d.abertura.saves, "save", "saves")} a aprovar` : jobsParaAbrir} zerado="Nenhum job na fila" acao="Abrir" href="/financeiro/abertura-de-job" />
          {operacao && (
            <>
              <Pendencia tom="azul" icone={Send} titulo="Jobs pendentes de envio para faturamento" contagem={operacao.jobsSemEnvio.quantidade} detalhe={<><Valor texto={curto(operacao.jobsSemEnvio.valor)} /> de faturamento previsto</>} zerado="Todos enviados" acao="Ver jobs" href="/jobs?filtro=faturamento_pendente" />
              <Pendencia tom="ambar" icone={Clock} titulo="Orçamentos parados" contagem={operacao.orcamentosParados} detalhe="Sem movimentação há mais de 15 dias" zerado="Nenhum parado" acao="Ver orçamentos" href="/orcamentos?filtro=parados" />
            </>
          )}
        </div>
      </Secao>

      <Secao titulo="Caixa e conciliação">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          <Numero icone={Landmark} titulo="Saldo em bancos" valor={<Valor texto={brl(saldo)} />} href="/financeiro/fluxo-caixa" detalhe={<>Corrente <Valor texto={curto(d.resumo.saldoCorrente)} /> · Aplicado <Valor texto={curto(d.resumo.saldoAplicado)} /></>} />
          <Numero icone={TrendingUp} titulo={`Saldo previsto em ${diaMes(ultimo.data)}`} valor={<Valor texto={brl(ultimo.saldo)} />} href="/financeiro" detalhe="Sem contar recebimentos em atraso" negativo={ultimo.saldo < 0} />
          <Numero icone={Banknote} titulo="Previsto a pagar no mês" valor={<Valor texto={brl(mes.pagar.total)} />} href="/financeiro/contas-a-pagar?tab=titulos" detalhe={mes.pagar.emAtraso > 0 ? <><Valor texto={curto(mes.pagar.emAtraso)} /> já em atraso</> : "Nada em atraso"} />
          <Numero icone={BadgeDollarSign} titulo="Previsto a receber no mês" valor={<Valor texto={brl(mes.receber.total)} />} href="/financeiro/contas-a-receber?aba=titulos" detalhe={mes.receber.emAtraso > 0 ? <><Valor texto={curto(mes.receber.emAtraso)} /> já em atraso</> : "Nada em atraso"} />
          <Numero icone={ListChecks} titulo="Extrato a conciliar" valor={d.extrato.pendentes === 0 ? "Tudo conciliado" : n(d.extrato.pendentes, "linha", "linhas")} href="/financeiro/conciliacao" detalhe={detalheDoExtrato(d.extrato)} />
        </div>
      </Secao>

      <Secao titulo="Operação no mês">
        <div className="grid gap-4 lg:grid-cols-4">
          <Faturamento dados={d} />
          <Numero icone={Briefcase} titulo="Jobs em andamento" valor={String(d.jobs.andamento)} href="/financeiro/resultado-de-job" detalhe={`${d.abertura.jobs} aguardando abertura · ${n(d.jobs.devolvidos, "devolvido", "devolvidos")}`} />
          <Numero icone={Scale} titulo="Impostos a pagar" valor={guias === 0 ? "Nenhum" : n(guias, "guia", "guias")} href="/financeiro/fiscal" detalhe={guias === 0 ? "Nos próximos 7 dias" : `${d.impostos.vencendo} em até 7 dias · ${n(d.impostos.vencidos, "vencida", "vencidas")}`} />
        </div>
      </Secao>

      <div className="grid gap-4 lg:grid-cols-2">
        <ProximosDias resumo={{ hoje: d.resumo.hoje, dias: d.resumo.dias }} empresas={empresas} />
        <Atalhos />
      </div>
    </div>
  );
}

function detalheDoExtrato(e: DadosDoPainel["extrato"]): string {
  if (!e.ultimaImportacao) return "Nenhum extrato importado";
  return [e.pendentes > 0 && n(e.contas, "conta", "contas"), `Último extrato em ${diaMes(e.ultimaImportacao)}`]
    .filter(Boolean)
    .join(" · ");
}

export function TopoDoPainel({ nome, hoje, acoes }: { nome: string; hoje: string; acoes?: ReactNode }) {
  const data = new Date(`${hoje}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const frase = `${data.charAt(0).toUpperCase()}${data.slice(1)}`;
  const primeiro = nome.split(" ")[0];
  return (
    <header className="space-y-2">
      <div className="flex items-center gap-3">
        <div className="flex flex-1 items-center gap-3">
        <div className="rounded-lg bg-california-red/10 p-2">
          <Home className="h-5 w-5 text-california-red" />
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">Olá, {primeiro}</h1>
        </div>
        {acoes}
      </div>
      <p className="w-fit text-sm text-muted-foreground">{frase}</p>
    </header>
  );
}

function Secao({ titulo, lado, children }: { titulo: string; lado?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex min-h-[28px] items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-foreground">{titulo}</h2>
        <div className="flex flex-wrap gap-2">{lado}</div>
      </div>
      {children}
    </section>
  );
}

const TONS = {
  vermelho: { borda: "border-[#E74B56]/60 hover:border-[#C9303C]", icone: "bg-[#FBE3E5] text-[#B3323C]", texto: "text-[#B3323C]" },
  ambar: { borda: "border-[#D9A21B]/60 hover:border-[#A16207]", icone: "bg-[#FCF1D2] text-[#8A5A06]", texto: "text-[#8A5A06]" },
  azul: { borda: "border-[#2563B8]/40 hover:border-[#2563B8]", icone: "bg-[#E4ECF7] text-[#1F4F91]", texto: "text-[#1F4F91]" },
  zerado: { borda: "border-border hover:border-emerald-600/40", icone: "bg-emerald-500/10 text-emerald-700", texto: "text-muted-foreground" },
} as const;

function Pendencia({ tom, icone, titulo, contagem, detalhe, zerado, acao, href }: {
  tom: "vermelho" | "ambar" | "azul";
  icone: LucideIcon;
  titulo: string;
  contagem: number;
  detalhe: ReactNode;
  zerado: string;
  acao: string;
  href: string;
}) {
  const vazio = contagem === 0;
  const t = TONS[vazio ? "zerado" : tom];
  const Icone = vazio ? CheckCircle2 : icone;
  return (
    <Link href={href} prefetch={false} className={cn("group flex flex-col rounded-2xl border bg-card p-5 shadow-soft transition-all hover:shadow-elevated", t.borda)}>
      <div className="flex items-start justify-between gap-3">
        <div className={cn("flex h-9 w-9 items-center justify-center rounded-lg", t.icone)}>
          <Icone className="h-4 w-4" />
        </div>
        <div className={cn("text-4xl font-bold leading-none tabular-nums", t.texto)}>{contagem.toLocaleString("pt-BR")}</div>
      </div>
      <p className={cn("mt-4 text-sm font-semibold", vazio ? "text-foreground" : t.texto)}>{titulo}</p>
      <div className="mt-0.5 flex items-baseline justify-between gap-3 text-xs text-muted-foreground">
        <span className="tabular-nums">{vazio ? zerado : detalhe}</span>
        {!vazio && (
          <span className={cn("inline-flex shrink-0 items-center gap-1 font-semibold", t.texto)}>
            {acao}
            <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
          </span>
        )}
      </div>
    </Link>
  );
}

function Numero({ icone: Icone, titulo, valor, detalhe, href, negativo }: {
  icone: LucideIcon;
  titulo: string;
  valor: ReactNode;
  detalhe: ReactNode;
  href: string;
  negativo?: boolean;
}) {
  return (
    <Link href={href} prefetch={false} className="group flex flex-col rounded-2xl border border-border bg-card p-5 shadow-soft transition-all hover:border-california-red/30 hover:shadow-elevated">
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <Icone className="h-3.5 w-3.5 shrink-0" />
        {titulo}
      </p>
      <p className={cn("mt-2 whitespace-nowrap text-xl font-bold 2xl:text-2xl tabular-nums transition-colors group-hover:text-california-red", negativo ? "text-[#B3323C]" : "text-foreground")}>{valor}</p>
      <p className="mt-1 text-xs tabular-nums text-muted-foreground">{detalhe}</p>
    </Link>
  );
}

function Faturamento({ dados: d }: { dados: DadosDoPainel }) {
  const maior = Math.max(d.faturadoNoMes.valor, d.aFaturar.valor, 1);
  const barras = [
    { nome: "Já faturado no mês", valor: d.faturadoNoMes.valor, info: n(d.faturadoNoMes.notas, "nota", "notas"), cor: "#E74B56", href: "/relatorios/faturamento" },
    { nome: "Aguardando nota", valor: d.aFaturar.valor, info: n(d.aFaturar.itens, "item", "itens"), cor: "#F2A3A9", href: "/financeiro/contas-a-receber" },
  ];
  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-soft lg:col-span-2">
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <Receipt className="h-3.5 w-3.5" />
        Faturamento
      </p>
      <div className="mt-2 space-y-1">
        {barras.map((b) => (
          <Link key={b.nome} href={b.href} prefetch={false} className="-mx-2 block rounded-md px-2 py-1 transition-colors hover:bg-muted">
            <span className="flex items-baseline gap-3 text-sm">
              <span className="flex-1 text-foreground">
                {b.nome} <span className="text-xs text-muted-foreground">· {b.info}</span>
              </span>
              <span className="font-semibold tabular-nums text-foreground"><Valor texto={brl(b.valor)} /></span>
            </span>
            <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-muted">
              <span className="block h-full rounded-full" style={{ width: `${(b.valor / maior) * 100}%`, background: b.cor }} />
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}

const ATALHOS: Array<{ nome: string; icone: LucideIcon; href: string }> = [
  { nome: "Aprovar PPs em lote", icone: CheckCheck, href: "/financeiro/contas-a-pagar?tab=pps" },
  { nome: "Títulos a pagar", icone: Wallet, href: "/financeiro/contas-a-pagar?tab=titulos" },
  { nome: "Importar extrato", icone: Landmark, href: "/financeiro/conciliacao" },
  { nome: "Emitir nota", icone: Receipt, href: "/financeiro/contas-a-receber" },
  { nome: "Fluxo de caixa", icone: TrendingUp, href: "/financeiro/fluxo-caixa" },
  { nome: "DRE", icone: ScrollText, href: "/relatorios/consolidada-historico" },
  { nome: "Previsto x Realizado", icone: Scale, href: "/relatorios/previsto-realizado" },
  { nome: "Recorrências", icone: CalendarClock, href: "/financeiro/contas-a-pagar?tab=recorrentes" },
];

export function Atalhos() {
  return (
    <section className="flex flex-col rounded-2xl border border-border bg-card p-5 shadow-soft">
      <h2 className="mb-3 flex min-h-[28px] items-center text-sm font-semibold text-foreground">Atalhos</h2>
      <div className="grid flex-1 grid-cols-2 gap-3 lg:grid-cols-4">
        {ATALHOS.map((a) => (
          <Link key={a.nome} href={a.href} prefetch={false} className="group flex flex-col items-center justify-center gap-2.5 rounded-xl border border-border px-3 py-4 text-center transition-all hover:border-california-red/40 hover:bg-california-red/5">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-california-red/10 text-california-red transition-colors group-hover:bg-california-red group-hover:text-white">
              <a.icone className="h-5 w-5" />
            </span>
            <span className="text-[13px] font-medium leading-tight text-foreground">{a.nome}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
