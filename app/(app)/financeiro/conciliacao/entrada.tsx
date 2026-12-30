"use client";

/**
 * Decisão 370: a entrada da Conciliação: período, empresa e triagem no topo, 4
 * números e um cartão por empresa, com as contas da mais urgente para a que
 * está em dia. O saldo no banco é o mais recente entre o extrato importado e
 * o informado à mão.
 */
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, AlertTriangle, Building2, CheckCircle2, ChevronDown, ChevronUp, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Valor } from "@/components/valores-ocultos";
import { cn, formatCurrency } from "@/lib/utils";
import { faixaDoPeriodo, hrefExtrato, hrefOfx, PERIODOS, type PeriodoChave } from "./hub-periodo";
import { CabecalhoDaConciliacao } from "./cabecalho";
import { montarLinhas, naBusca, noChip, porUrgencia, type Chip, type ContaDaEntrada, type LinhaDaEntrada } from "./entrada-regras";

const TODAS = "Todas as empresas";
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const zero = (v: number) => Math.abs(v) < 0.005;
const FOCO = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-california-red/40";

/** A cor de cada chip, e o anel quando ele está escolhido. */
const CHIPS: Array<{ chave: Chip; rotulo: string; cor: string; ponto?: boolean }> = [
  { chave: "todas", rotulo: "Todas as contas", cor: "border-border bg-muted text-foreground" },
  { chave: "pendencias", rotulo: "Com pendências", cor: "border-border bg-white text-foreground", ponto: true },
  { chave: "divergencia", rotulo: "Divergência", cor: "border-red-200 bg-red-50 text-red-700" },
  { chave: "sem_banco", rotulo: "Sem saldo do banco", cor: "border-amber-200 bg-amber-50 text-amber-800" },
  { chave: "em_dia", rotulo: "Conciliadas", cor: "border-emerald-200 bg-emerald-50 text-emerald-800" },
  { chave: "inativas", rotulo: "Inativas", cor: "border-border bg-white text-foreground" },
];

export function EntradaDaConciliacao({
  contas,
  ultimaContaId,
  periodoInicial,
}: {
  contas: ContaDaEntrada[];
  /** A conta que o OFX e a Movimentação abrem: a última aberta. */
  ultimaContaId: string | null;
  periodoInicial: PeriodoChave;
}) {
  const [periodo, setPeriodo] = React.useState<PeriodoChave>(periodoInicial === "ano" ? "mes" : periodoInicial);
  const [empresa, setEmpresa] = React.useState(TODAS);
  const [busca, setBusca] = React.useState("");
  const [chip, setChip] = React.useState<Chip>("todas");
  const [fechadas, setFechadas] = React.useState<Set<string>>(() => new Set());
  const faixa = faixaDoPeriodo(periodo);

  const todas = React.useMemo(() => montarLinhas(contas), [contas]);
  const empresas = [...new Set(todas.filter((l) => l.conta.ativa).map((l) => l.conta.empresaContabil))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const daAba =
    todas.find((l) => l.conta.ativa && l.conta.id === ultimaContaId) ?? todas.filter((l) => l.conta.ativa).sort(porUrgencia)[0] ?? null;
  const daEmpresa = todas.filter((l) => empresa === TODAS || l.conta.empresaContabil === empresa);
  const buscadas = daEmpresa.filter((l) => naBusca(l, busca));
  const visiveis = buscadas.filter((l) => noChip(l, chip));
  const grupos = [...new Set(visiveis.map((l) => l.conta.empresaContabil))]
    .sort((a, b) => a.localeCompare(b, "pt-BR"))
    .map((nome) => ({ nome, linhas: visiveis.filter((l) => l.conta.empresaContabil === nome).sort(porUrgencia) }));

  // Os números seguem a empresa escolhida, não a busca nem o chip.
  const ativas = daEmpresa.filter((l) => l.conta.ativa);
  const comPendencia = ativas.filter((l) => l.pendencias > 0);
  const semBanco = ativas.filter((l) => l.situacao === "sem_banco");
  const comFechamento = ativas.filter((l) => l.conta.fechadaAte).sort((a, b) => (b.conta.fechadaAte ?? "").localeCompare(a.conta.fechadaAte ?? ""));
  const ultima = comFechamento[0]?.conta ?? null;
  const escolher = (c: Chip) => setChip((atual) => (atual === c ? "todas" : c));

  return (
    <div className="space-y-5">
      <CabecalhoDaConciliacao
        tela="contas"
        conta={daAba?.conta ?? null}
        pendencias={daAba?.pendencias ?? 0}
        hrefDoOfx={daAba && hrefOfx(daAba.conta.id, faixa.de, faixa.ate)}
        hrefDaMovimentacao={daAba && hrefExtrato(daAba.conta.id, faixa.de, faixa.ate)}
        direita={
          <div className="flex shrink-0 flex-col items-end gap-2">
            <div className="flex items-center gap-3">
              <Tooltip>
                <TooltipTrigger asChild>
                  <div>
                    <Segmentos
                      rotulo="Período"
                      opcoes={PERIODOS.filter((p) => p.chave !== "ano").map((p) => [p.chave, p.label])}
                      atual={periodo}
                      onEscolher={(v) => setPeriodo(v as PeriodoChave)}
                    />
                  </div>
                </TooltipTrigger>
                <TooltipContent>O período em que a conta abre</TooltipContent>
              </Tooltip>
            </div>
            <div className="flex items-center gap-3">
              <Select value={empresa} onValueChange={setEmpresa}>
                <SelectTrigger className="h-9 w-[190px] bg-white text-sm" aria-label="Empresa">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[TODAS, ...empresas].map((e) => (
                    <SelectItem key={e} value={e}>
                      {e}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {empresas.length > 1 && empresas.length <= 4 && (
              <Segmentos
                rotulo="Atalho de empresa"
                opcoes={empresas.map((e) => [e, e])}
                atual={empresa}
                // Clicar de novo na escolhida volta para todas.
                onEscolher={(e) => setEmpresa((a) => (a === e ? TODAS : e))}
              />
              )}
            </div>
          </div>
        }
      />

      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2.5">
          {CHIPS.map((c) => (
            <button
              key={c.chave}
              type="button"
              aria-pressed={chip === c.chave}
              onClick={() => setChip(c.chave)}
              className={cn(
                "inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-full border px-3.5 text-[13px] font-medium transition-shadow hover:shadow-sm",
                FOCO,
                c.cor,
                chip === c.chave && "ring-2 ring-foreground/70 ring-offset-1",
              )}
            >
              {c.ponto && <span className="h-2 w-2 rounded-full bg-amber-500 ring-2 ring-amber-100" aria-hidden />}
              {c.rotulo} ({buscadas.filter((l) => noChip(l, c.chave)).length})
            </button>
          ))}
        </div>
        <div className="relative w-[340px] shrink-0">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por conta, banco ou empresa..."
            aria-label="Buscar por conta, banco ou empresa"
            className="h-9 bg-white pl-9 pr-8"
          />
          {busca && (
            <button type="button" aria-label="Limpar a busca" onClick={() => setBusca("")} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-4 gap-4">
        <Numero
          rotulo="Saldo consolidado (sistema)"
          valor={<Valor texto={formatCurrency(ativas.reduce((s, l) => s + l.saldo, 0))} />}
          detalhe={`Soma de ${plural(ativas.length, "conta ativa", "contas ativas")}, hoje`}
        />
        <Numero
          rotulo="Contas com pendências"
          valor={plural(comPendencia.length, "conta", "contas")}
          detalhe={comPendencia.length ? `${plural(comPendencia.reduce((s, l) => s + l.pendencias, 0), "lançamento", "lançamentos")} a conciliar` : "Nada a conciliar"}
          icone={comPendencia.length ? <span className="mt-1 h-2.5 w-2.5 rounded-full bg-red-500 ring-4 ring-amber-100" aria-hidden /> : null}
          ativo={chip === "pendencias"}
          onClick={() => escolher("pendencias")}
        />
        <Numero
          rotulo="Sem saldo do banco"
          valor={plural(semBanco.length, "conta", "contas")}
          detalhe="Sem extrato e sem saldo informado"
          icone={semBanco.length ? <AlertTriangle className="h-[18px] w-[18px] text-amber-600" aria-hidden /> : null}
          ativo={chip === "sem_banco"}
          onClick={() => escolher("sem_banco")}
        />
        <Numero
          rotulo="Último fechamento"
          valor={ultima?.fechadaAte ? ultima.fechadaAte.split("-").reverse().join("/") : "Nenhum"}
          detalhe={ultima ? `${ultima.nome} · ${comFechamento.length} de ${plural(ativas.length, "conta", "contas")}` : "Nenhuma conta fechada ainda"}
          icone={ultima ? <CheckCircle2 className="h-[18px] w-[18px] text-emerald-600" aria-hidden /> : null}
        />
      </div>

      {grupos.length === 0 && (
        <div className="rounded-xl border border-dashed border-border bg-card py-12 text-center text-sm text-muted-foreground">Nenhuma conta com esse filtro.</div>
      )}
      {grupos.map((g) => (
        <Empresa
          key={g.nome}
          nome={g.nome}
          linhas={g.linhas}
          aberta={!fechadas.has(g.nome)}
          onAlternar={() =>
            setFechadas((s) => {
              const n = new Set(s);
              if (!n.delete(g.nome)) n.add(g.nome);
              return n;
            })
          }
          de={faixa.de}
          ate={faixa.ate}
        />
      ))}
    </div>
  );
}

function Segmentos({ rotulo, opcoes, atual, onEscolher }: { rotulo: string; opcoes: Array<[string, string]>; atual: string; onEscolher: (v: string) => void }) {
  return (
    <div role="group" aria-label={rotulo} className="inline-flex rounded-lg bg-muted p-0.5">
      {opcoes.map(([v, l]) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === atual}
          onClick={() => onEscolher(v)}
          className={cn(
            "h-8 whitespace-nowrap rounded-md px-3 text-[13px] transition-colors",
            FOCO,
            v === atual ? "bg-white font-semibold text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

function Numero({ rotulo, valor, detalhe, icone, ativo, onClick }: { rotulo: string; valor: React.ReactNode; detalhe: string; icone?: React.ReactNode; ativo?: boolean; onClick?: () => void }) {
  const miolo = (
    <>
      <span className="flex items-start justify-between gap-2">
        <span className="text-[13px] text-muted-foreground">{rotulo}</span>
        {icone}
      </span>
      <span className="mt-1.5 block text-[22px] font-semibold leading-tight tabular-nums text-foreground">{valor}</span>
      <span className="mt-1.5 block truncate text-xs text-muted-foreground" title={detalhe}>
        {detalhe}
      </span>
    </>
  );
  const base = "min-w-0 rounded-xl border bg-card px-5 py-4 text-left shadow-sm";
  if (!onClick) return <div className={cn(base, "border-border")}>{miolo}</div>;
  return (
    <button type="button" aria-pressed={ativo} onClick={onClick} className={cn(base, "transition-colors hover:border-foreground/40", FOCO, ativo ? "border-foreground/70" : "border-border")}>
      {miolo}
    </button>
  );
}

/** A mesma grade em todos os cartões: as colunas alinham de uma empresa à outra. */
function Colunas() {
  return (
    <colgroup>
      <col />
      <col className="w-[230px]" />
      <col className="w-[184px]" />
      <col className="w-[120px]" />
      <col className="w-[235px]" />
      <col className="w-[180px]" />
      <col className="w-[190px]" />
      <col className="w-[250px]" />
    </colgroup>
  );
}

function Empresa({ nome, linhas, aberta, onAlternar, de, ate }: { nome: string; linhas: LinhaDaEntrada[]; aberta: boolean; onAlternar: () => void; de: string; ate: string }) {
  const pend = linhas.reduce((s, l) => s + l.pendencias, 0);
  const Seta = aberta ? ChevronUp : ChevronDown;
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <button
        type="button"
        aria-expanded={aberta}
        onClick={onAlternar}
        className={cn("flex w-full items-center gap-2.5 px-5 py-3.5 text-left hover:bg-muted/40", FOCO, "focus-visible:ring-inset", aberta && "border-b border-border")}
      >
        <Building2 className="h-[18px] w-[18px] shrink-0 text-muted-foreground" aria-hidden />
        <span className="text-base font-semibold text-foreground">{nome}</span>
        <span className="rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-xs text-muted-foreground">{plural(linhas.length, "conta", "contas")}</span>
        <span className="ml-auto flex items-center gap-2 text-[13px] text-muted-foreground">
          <span>
            Saldo no sistema: <Valor className="font-semibold tabular-nums text-foreground" texto={formatCurrency(linhas.reduce((s, l) => s + l.saldo, 0))} />
          </span>
          <span aria-hidden>•</span>
          <span>{plural(pend, "pendência", "pendências")}</span>
          <Seta className="ml-1.5 h-4 w-4" aria-hidden />
        </span>
      </button>
      {aberta && (
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[1530px] table-fixed text-sm">
            <Colunas />
            <thead className="border-b border-border text-[13px] text-muted-foreground">
              <tr>
                <th className="px-5 py-2.5 text-left font-medium">Nome</th>
                <th className="px-3 py-2.5 text-left font-medium">Banco</th>
                <th className="px-3 py-2.5 text-left font-medium">Tipo</th>
                <th className="px-3 py-2.5 text-left font-medium">Pendências</th>
                <th className="px-3 py-2.5 text-right font-medium">Saldo no sistema</th>
                <th className="px-3 py-2.5 text-right font-medium">Saldo no banco</th>
                <th className="py-2.5 pl-8 pr-3 text-left font-medium">Diferença</th>
                <th aria-label="Ações" />
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <Linha key={l.chave} l={l} de={de} ate={ate} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** "ContaMax", "Rende Fácil": o nome da aplicação sem o que já está no da
 *  corrente e no do banco (o mesmo critério da tabela de hoje). */
function produto(corrente: ContaDaEntrada, aplicacao: ContaDaEntrada): string {
  const comuns = new Set(`${corrente.nome} ${aplicacao.banco}`.toLowerCase().split(/\s+/));
  return aplicacao.nome.split(/\s+/).filter((p) => !comuns.has(p.toLowerCase())).join(" ") || aplicacao.nome;
}

function acoesDa(l: LinhaDaEntrada, de: string, ate: string): Array<{ rotulo: string; href: string; forte?: boolean }> {
  if (l.conta.ponte) return [{ rotulo: "Ver repasses", href: "/financeiro/contas-a-pagar?carteira=flash" }];
  if (!l.conta.ativa) return [];
  const conciliar = l.pendencias > 0 || l.situacao === "divergencia" ? [{ rotulo: "Conciliar", href: hrefOfx(l.conta.id, de, ate), forte: true }] : [];
  const informar = l.situacao === "sem_banco" ? [{ rotulo: "Informar saldo", href: `${hrefExtrato(l.conta.id, de, ate)}&informar=1` }] : [];
  return [...conciliar, ...informar];
}

function Linha({ l, de, ate }: { l: LinhaDaEntrada; de: string; ate: string }) {
  const router = useRouter();
  const [aberto, setAberto] = React.useState(false);
  const c = l.conta;
  const r = l.leitura;
  const abrir = (id: string) => router.push(hrefOfx(id, de, ate));
  const Seta = aberto ? ChevronUp : ChevronDown;
  const agencia = c.agenciaConta?.split("/")[0].trim();
  return (
    <>
      <tr onClick={() => abrir(c.id)} className={cn("group h-[54px] cursor-pointer border-b border-border transition-colors last:border-b-0 hover:bg-muted/40", !c.ativa && "text-muted-foreground")}>
        <td className="px-5 py-2">
          <Link href={hrefOfx(c.id, de, ate)} prefetch={false} onClick={(e) => e.stopPropagation()} title={c.nome} className={cn("block truncate rounded font-medium group-hover:text-california-red", FOCO)}>
            {c.nome}
          </Link>
          {l.aplicacao && (
            <button
              type="button"
              aria-expanded={aberto}
              onClick={(e) => {
                e.stopPropagation();
                setAberto(!aberto);
              }}
              className={cn("inline-flex items-center gap-1 rounded text-xs text-muted-foreground hover:text-foreground", FOCO)}
            >
              {aberto ? "Recolher" : "Ver corrente e aplicação"}
              <Seta className="h-3 w-3" aria-hidden />
            </button>
          )}
        </td>
        <td className="truncate px-3 py-2" title={c.banco}>
          {c.banco}
          {agencia && <span className="text-muted-foreground"> • Ag. {agencia}</span>}
        </td>
        <td className="px-3 py-2">{c.ponte ? "Conta-ponte" : c.tipo === "investimento" ? "Investimento" : l.aplicacao ? `Corrente + ${produto(c, l.aplicacao)}` : "Corrente"}</td>
        <td className="px-3 py-2">
          {!c.ativa ? (
            <span className="text-xs">Inativa</span>
          ) : l.pendencias > 0 ? (
            <span className="inline-flex whitespace-nowrap rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-900">{plural(l.pendencias, "pendente", "pendentes")}</span>
          ) : (
            <span className="inline-flex rounded-full border border-border bg-muted/60 px-2 py-0.5 text-xs text-muted-foreground">0</span>
          )}
        </td>
        <td className={cn("whitespace-nowrap px-3 py-2 text-right tabular-nums", l.saldo < 0 && "text-red-700")}>
          <Valor texto={formatCurrency(l.saldo)} />
          {/* A diferença compara o mesmo dia: o saldo daquele dia só aparece
              quando não é o de hoje. */}
          {r && !zero(r.sistema - l.saldo) && (
            <span className="block text-xs text-muted-foreground">
              em {ddmm(r.data)}: <Valor texto={formatCurrency(r.sistema)} />
            </span>
          )}
        </td>
        <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
          {r ? (
            <>
              <Valor texto={formatCurrency(r.banco)} />
              <span className="block text-xs text-muted-foreground">
                {r.origem === "informado" ? "informado" : "extrato"} em {ddmm(r.data)}
              </span>
            </>
          ) : (
            <span className="text-muted-foreground">{c.ativa ? "— (sem saldo)" : "—"}</span>
          )}
        </td>
        <td className="whitespace-nowrap py-2 pl-8 pr-3 tabular-nums">
          <Diferenca l={l} />
        </td>
        <td className="px-5 py-2" onClick={(e) => e.stopPropagation()}>
          <div className="flex justify-end gap-2">
            {acoesDa(l, de, ate).map((a) => (
              <Button key={a.rotulo} asChild size="sm" variant="outline" className={cn("h-8 px-3", a.forte && "border-california-red/60 text-california-red hover:border-california-red hover:bg-red-50")}>
                <Link href={a.href} prefetch={false} aria-label={`${a.rotulo}: ${c.nome}`}>
                  {a.rotulo}
                </Link>
              </Button>
            ))}
          </div>
        </td>
      </tr>
      {aberto &&
        l.partes.map(({ conta: x, leitura }) => (
          <tr key={x.id} className="border-b border-border bg-muted/30 text-[13px] text-muted-foreground">
            <td className="truncate py-2 pl-9 pr-3" title={x.nome}>
              {x.nome}
            </td>
            <td />
            <td className="px-3 py-2">{x.tipo === "investimento" ? "Aplicação automática" : "Corrente"}</td>
            <td className="px-3 py-2">{x.aConciliar > 0 ? plural(x.aConciliar, "pendente", "pendentes") : "0"}</td>
            <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
              <Valor texto={formatCurrency(x.saldoAtual)} />
              {leitura && !zero(leitura.sistema - x.saldoAtual) && (
                <span className="block text-xs">
                  em {ddmm(leitura.data)}: <Valor texto={formatCurrency(leitura.sistema)} />
                </span>
              )}
            </td>
            <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
              {leitura ? (
                <>
                  <Valor texto={formatCurrency(leitura.banco)} />
                  <span className="block text-xs">
                    {leitura.origem === "informado" ? "informado" : "extrato"} em {ddmm(leitura.data)}
                  </span>
                </>
              ) : (
                "— (sem saldo)"
              )}
            </td>
            <td className="whitespace-nowrap py-2 pl-8 pr-3 tabular-nums">{leitura ? zero(leitura.diferenca) ? "Bate" : <Valor texto={formatCurrency(leitura.diferenca)} /> : "—"}</td>
            <td />
          </tr>
        ))}
    </>
  );
}

function Diferenca({ l }: { l: LinhaDaEntrada }) {
  const r = l.leitura;
  if (!r) return <span className="text-muted-foreground">—</span>;
  const valor = <Valor texto={formatCurrency(r.diferenca)} />;
  if (l.situacao === "divergencia") {
    return (
      <span className="inline-flex items-center gap-1.5 font-medium text-red-700" title="Falta ou sobra lançamento: as pendências não explicam a diferença.">
        <AlertCircle className="h-4 w-4" aria-hidden />
        {valor}
        <span className="sr-only">Divergência</span>
      </span>
    );
  }
  if (l.situacao === "pendencias") {
    return (
      <span className="font-medium text-amber-900">
        {valor}
        <span className="block text-xs font-normal text-muted-foreground">{zero(r.diferenca) ? "falta conciliar" : r.rendimento ? "rendimento a lançar" : "são as pendências"}</span>
      </span>
    );
  }
  return (
    <span className="font-medium text-emerald-700">
      {valor}
      <span className="flex items-center gap-1 text-xs font-normal">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Conciliado
      </span>
    </span>
  );
}
