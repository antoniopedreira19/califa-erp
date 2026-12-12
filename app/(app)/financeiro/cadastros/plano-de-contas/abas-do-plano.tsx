"use client";

import * as React from "react";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { ABAS_DO_PLANO, COMO_CHEGA_DA_PLANILHA, NOME_DA_LINHA_DRE, ponteADecidir, type AbaDoPlano } from "@/lib/financeiro/plano-novo";
import type {
  ComoChegaDaPlanilha,
  PlanoDeparaPlanilha,
  UsoDoParDaPlanilha,
  PlanoContaSubtipo,
  PlanoContaTipo,
  PlanoContabilConta,
  PlanoDeparaAtual,
  PlanoNovoSubtipo,
  PlanoNovoTipo,
} from "@/lib/types";

/**
 * A tela do plano de contas em abas (decisão 304). O plano atual continua
 * sendo o do controle de hoje e fica na primeira aba, sem mudança. As outras
 * são de consulta: o plano novo, em validação até a virada; o de-para do
 * atual para o novo; o plano contábil; e a ponte do novo para o contábil.
 */

const ROTULO: Record<AbaDoPlano, string> = {
  atual: "Atual",
  novo: "Novo (em validação)",
  depara: "De-para atual → novo",
  planilha: "De-para planilha → novo",
  contabil: "Contábil",
  ponte: "Ponte novo → contábil",
};

export function AbasDoPlano({
  inicial,
  atual,
  tiposAtuais,
  subtiposAtuais,
  tiposNovos,
  subtiposNovos,
  depara,
  contas,
  deparaDaPlanilha,
  usoDaPlanilha,
}: {
  inicial: AbaDoPlano;
  /** A árvore do plano atual, como sempre foi. */
  atual: React.ReactNode;
  tiposAtuais: PlanoContaTipo[];
  subtiposAtuais: PlanoContaSubtipo[];
  tiposNovos: PlanoNovoTipo[];
  subtiposNovos: PlanoNovoSubtipo[];
  depara: PlanoDeparaAtual[];
  contas: PlanoContabilConta[];
  deparaDaPlanilha: PlanoDeparaPlanilha[];
  usoDaPlanilha: UsoDoParDaPlanilha[];
}) {
  const [aba, setAba] = React.useState<AbaDoPlano>(inicial);
  function trocar(a: AbaDoPlano) {
    setAba(a);
    // A aba fica no endereço, para o link e o voltar abrirem na mesma.
    const url = new URL(window.location.href);
    if (a === "atual") url.searchParams.delete("aba");
    else url.searchParams.set("aba", a);
    window.history.replaceState(null, "", url.toString());
  }
  return (
    <div className="space-y-6">
      <div role="tablist" aria-label="Planos de contas" className="flex items-center gap-1 border-b border-border">
        {ABAS_DO_PLANO.map((a) => (
          <button
            key={a}
            type="button"
            role="tab"
            aria-selected={aba === a}
            onClick={() => trocar(a)}
            className={cn(
              "inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold -mb-px transition-colors focus-visible:outline-none focus-visible:text-california-red",
              aba === a ? "border-california-red text-california-red" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {ROTULO[a]}
          </button>
        ))}
      </div>
      {/* O plano atual fica montado: trocar de aba não perde a busca nem o que estava aberto. */}
      <div className={aba === "atual" ? "" : "hidden"}>{atual}</div>
      {aba === "novo" && <PlanoNovo tipos={tiposNovos} subtipos={subtiposNovos} />}
      {aba === "depara" && <DePara tiposAtuais={tiposAtuais} subtiposAtuais={subtiposAtuais} tiposNovos={tiposNovos} subtiposNovos={subtiposNovos} depara={depara} />}
      {aba === "planilha" && <DeParaDaPlanilha pares={deparaDaPlanilha} uso={usoDaPlanilha} tipos={tiposNovos} subtipos={subtiposNovos} />}
      {aba === "contabil" && <PlanoContabil contas={contas} />}
      {aba === "ponte" && <Ponte tipos={tiposNovos} subtipos={subtiposNovos} />}
    </div>
  );
}

function Selo({ children, tom = "vermelho" }: { children: React.ReactNode; tom?: "vermelho" | "ambar" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
        tom === "vermelho" ? "bg-california-red/10 text-california-red" : "bg-amber-100 text-amber-800",
      )}
    >
      {children}
    </span>
  );
}

function Filtro({ ativo, onClick, children }: { ativo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={ativo}
      onClick={onClick}
      className={cn(
        "ml-auto shrink-0 rounded-full border px-3 py-1.5 text-sm transition-colors",
        ativo ? "border-california-red bg-california-red text-white" : "border-border text-foreground hover:border-california-red/40 hover:text-california-red",
      )}
    >
      {children}
    </button>
  );
}

function Vazio({ children }: { children: React.ReactNode }) {
  return <div className="rounded-2xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">{children}</div>;
}

const porCodigo = <T extends { codigo: string }>(a: T, b: T) => a.codigo.localeCompare(b.codigo);

/** O plano novo, só de leitura enquanto está em validação. */
function PlanoNovo({ tipos, subtipos }: { tipos: PlanoNovoTipo[]; subtipos: PlanoNovoSubtipo[] }) {
  const [fechados, setFechados] = React.useState<Set<string>>(() => new Set());
  const [soNovos, setSoNovos] = React.useState(false);
  const ativos = subtipos.filter((s) => s.ativo);
  const novos = ativos.filter((s) => s.novo).length;
  if (!tipos.length) return <Vazio>O plano novo ainda não foi carregado.</Vazio>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="max-w-3xl text-sm text-muted-foreground">
          O plano novo convive com o atual até a virada. Cada tipo é uma linha da DRE gerencial, e continuam só dois níveis: tipo e subtipo. O
          SG&A não é tipo: é o total dos tipos 05, 06 e 07. São {tipos.length} tipos e {ativos.length} subtipos, {novos} deles sem par no plano
          atual.
        </p>
        <Filtro ativo={soNovos} onClick={() => setSoNovos((v) => !v)}>
          Só os {novos} novos
        </Filtro>
      </div>
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
        {[...tipos].sort(porCodigo).map((t) => {
          const filhos = ativos.filter((s) => s.tipo_id === t.id && (!soNovos || s.novo)).sort(porCodigo);
          if (!filhos.length) return null;
          const aberto = !fechados.has(t.id);
          return (
            <div key={t.id} className="border-t border-border first:border-t-0">
              <button
                type="button"
                aria-expanded={aberto}
                className="flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-muted/40"
                onClick={() =>
                  setFechados((f) => {
                    const n = new Set(f);
                    if (n.has(t.id)) n.delete(t.id);
                    else n.add(t.id);
                    return n;
                  })
                }
              >
                <span className="flex w-5 justify-center text-muted-foreground">
                  {aberto ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                </span>
                <span className="inline-flex items-center rounded-md border border-california-red/20 bg-california-red/5 px-2 py-1 font-mono text-xs font-semibold tracking-wide text-california-red">
                  {t.codigo}
                </span>
                <span className="flex-1 text-sm font-semibold">
                  {t.nome} {t.nota && <span className="ml-2 text-xs font-normal text-muted-foreground">{t.nota}</span>}
                </span>
                <span className="text-xs text-muted-foreground">
                  {filhos.length} {filhos.length === 1 ? "sub" : "subs"}
                </span>
              </button>
              {aberto && (
                <div className="border-t border-border bg-muted/20">
                  {filhos.map((s) => (
                    <div key={s.id} className="flex items-center gap-3 border-t border-border/60 py-2.5 pl-12 pr-4 first:border-t-0">
                      <span className="inline-flex shrink-0 items-center rounded border border-border bg-background px-2 py-0.5 font-mono text-xs tracking-wide text-muted-foreground">
                        {t.codigo}.{s.codigo}
                      </span>
                      <span className="min-w-0 flex-1 text-sm">
                        {s.nome} {s.novo && <Selo>Novo</Selo>}
                        {s.nota && <span className="ml-2 text-xs text-muted-foreground">{s.nota}</span>}
                      </span>
                      <span className="w-[160px] shrink-0 font-mono text-xs text-muted-foreground" title="Código deste subtipo na versão de 08/12 do plano novo">
                        {s.codigo_anterior ? `antes ${s.codigo_anterior}` : ""}
                      </span>
                      <span className="w-[320px] shrink-0 truncate font-mono text-xs text-muted-foreground" title={s.ponte_contabil ? `Conta contábil padrão: ${s.ponte_contabil}` : undefined}>
                        {s.ponte_contabil ?? "—"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** De cada subtipo do plano atual para o plano novo. */
function DePara({
  tiposAtuais,
  subtiposAtuais,
  tiposNovos,
  subtiposNovos,
  depara,
}: {
  tiposAtuais: PlanoContaTipo[];
  subtiposAtuais: PlanoContaSubtipo[];
  tiposNovos: PlanoNovoTipo[];
  subtiposNovos: PlanoNovoSubtipo[];
  depara: PlanoDeparaAtual[];
}) {
  const [soEscolha, setSoEscolha] = React.useState(false);
  const linhas = React.useMemo(() => {
    const novoPorId = new Map(subtiposNovos.map((s) => [s.id, s]));
    const tipoNovoPorId = new Map(tiposNovos.map((t) => [t.id, t]));
    return subtiposAtuais.map((sub) => {
      const alvos = depara
        .filter((d) => d.subtipo_atual_id === sub.id)
        .sort((a, b) => a.ordem - b.ordem)
        .flatMap((d) => {
          const n = novoPorId.get(d.subtipo_novo_id);
          const t = n && tipoNovoPorId.get(n.tipo_id);
          return n && t ? [{ id: n.id, codigo: `${t.codigo}.${n.codigo}`, nome: n.nome, novo: n.novo }] : [];
        });
      return { sub, alvos };
    });
  }, [subtiposAtuais, subtiposNovos, tiposNovos, depara]);
  const comEscolha = linhas.filter((l) => l.alvos.length > 1).length;
  const semAlvo = linhas.filter((l) => l.alvos.length === 0).length;
  if (!depara.length) return <Vazio>O de-para ainda não foi carregado.</Vazio>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="max-w-3xl text-sm text-muted-foreground">
          O lançamento continua sendo classificado no plano atual, que é o do controle com a planilha. O de-para leva cada um ao plano novo. Onde
          o subtipo atual se abre em mais de um, a escolha é de quem lança; no histórico, vale o código da planilha.
          {semAlvo > 0 && ` ${semAlvo} ${semAlvo === 1 ? "subtipo ainda não tem" : "subtipos ainda não têm"} destino no plano novo.`}
        </p>
        <Filtro ativo={soEscolha} onClick={() => setSoEscolha((v) => !v)}>
          Só os {comEscolha} que pedem escolha
        </Filtro>
      </div>
      <div className="relative overflow-x-auto rounded-2xl border border-border bg-card shadow-soft">
        <table className="w-full min-w-[1100px] table-fixed text-sm">
          <colgroup>
            <col style={{ width: 90 }} />
            <col style={{ width: 380 }} />
            <col />
            <col style={{ width: 220 }} />
          </colgroup>
          <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="px-4 py-3 text-left font-semibold">Atual</th>
              <th className="px-4 py-3 text-left font-semibold">Subtipo no plano atual</th>
              <th className="px-4 py-3 text-left font-semibold">No plano novo</th>
              <th className="px-4 py-3 text-left font-semibold">Como chega</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {[...tiposAtuais].sort(porCodigo).map((t) => {
              const doTipo = linhas
                .filter((l) => l.sub.tipo_id === t.id && (!soEscolha || l.alvos.length > 1))
                .sort((a, b) => porCodigo(a.sub, b.sub));
              if (!doTipo.length) return null;
              return (
                <React.Fragment key={t.id}>
                  <tr className="bg-muted/30 font-semibold">
                    <td className="px-4 py-2 font-mono text-xs text-california-red">{t.codigo}</td>
                    <td className="px-4 py-2" colSpan={3}>
                      {t.nome}
                    </td>
                  </tr>
                  {doTipo.map(({ sub, alvos }) => {
                    const atual = `${t.codigo}.${sub.codigo}`;
                    return (
                      <tr key={sub.id} className="align-top">
                        <td className="px-4 py-2 font-mono text-xs text-muted-foreground">{atual}</td>
                        <td className={cn("px-4 py-2", !sub.ativo && "text-muted-foreground line-through")}>{sub.nome}</td>
                        <td className="px-4 py-2">
                          {alvos.length === 0 ? (
                            <span className="text-muted-foreground">—</span>
                          ) : (
                            <div className="flex flex-wrap gap-x-4 gap-y-1">
                              {alvos.map((a) => (
                                <span key={a.id} className="inline-flex items-center gap-1.5">
                                  <span className="font-mono text-xs text-muted-foreground">{a.codigo}</span>
                                  {a.nome}
                                  {a.novo && <Selo>Novo</Selo>}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2 text-xs">
                          {alvos.length === 0 ? (
                            <Selo tom="ambar">Sem destino</Selo>
                          ) : alvos.length === 1 ? (
                            <span className="text-muted-foreground">Direto</span>
                          ) : (
                            <Selo tom="ambar">Escolha no lançamento</Selo>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const ORDEM_DO_COMO: readonly ComoChegaDaPlanilha[] = ["direto", "servico", "outro_tipo", "outros", "a_revisar", "sem_destino"];

/** De cada par Grupo + Cod da planilha do financeiro para o plano novo, com o peso de cada um no histórico. */
function DeParaDaPlanilha({
  pares,
  uso,
  tipos,
  subtipos,
}: {
  pares: PlanoDeparaPlanilha[];
  uso: UsoDoParDaPlanilha[];
  tipos: PlanoNovoTipo[];
  subtipos: PlanoNovoSubtipo[];
}) {
  const [filtro, setFiltro] = React.useState<ComoChegaDaPlanilha | "todos">("todos");
  const linhas = React.useMemo(() => {
    const usoPorPar = new Map(uso.map((u) => [`${u.grupo}|${u.cod}`, u]));
    const subPorId = new Map(subtipos.map((s) => [s.id, s]));
    const tipoPorId = new Map(tipos.map((t) => [t.id, t]));
    return pares
      .map((p) => {
        const sub = p.subtipo_novo_id ? subPorId.get(p.subtipo_novo_id) : undefined;
        const tipo = sub && tipoPorId.get(sub.tipo_id);
        const u = usoPorPar.get(`${p.grupo}|${p.cod}`);
        return {
          par: p,
          tipoEmQueSoma: tipoPorId.get(p.tipo_novo_id) ?? null,
          destino: sub && tipo ? { codigo: `${tipo.codigo}.${sub.codigo}`, nome: sub.nome, novo: sub.novo } : null,
          linhas: u?.linhas ?? 0,
          recentes: u?.linhas_recentes ?? 0,
        };
      })
      .sort((a, b) => a.par.grupo.localeCompare(b.par.grupo) || b.linhas - a.linhas || a.par.cod.localeCompare(b.par.cod));
  }, [pares, uso, tipos, subtipos]);
  const total = linhas.reduce((s, l) => s + l.linhas, 0);
  const resumo = ORDEM_DO_COMO.map((c) => {
    const doCaso = linhas.filter((l) => l.par.como === c);
    return { como: c, pares: doCaso.length, linhas: doCaso.reduce((s, l) => s + l.linhas, 0) };
  });
  const visiveis = linhas.filter((l) => filtro === "todos" || l.par.como === filtro);
  const grupos = [...new Set(visiveis.map((l) => l.par.grupo))];
  const n = (v: number) => v.toLocaleString("pt-BR");
  if (!pares.length) return <Vazio>O de-para da planilha ainda não foi carregado.</Vazio>;
  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-muted-foreground">
        A DRE lê o histórico da planilha do financeiro, e cada linha traz o Grupo e o Cod como foram digitados. Este de-para leva cada par ao
        plano novo. São {n(linhas.length)} pares e {n(total)} linhas do histórico.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={filtro === "todos"}
          onClick={() => setFiltro("todos")}
          className={cn(
            "rounded-full border px-3 py-1.5 text-sm transition-colors",
            filtro === "todos" ? "border-california-red bg-california-red text-white" : "border-border text-foreground hover:border-california-red/40 hover:text-california-red",
          )}
        >
          Todos · {n(linhas.length)}
        </button>
        {resumo.map((r) => (
          <button
            key={r.como}
            type="button"
            aria-pressed={filtro === r.como}
            title={`${COMO_CHEGA_DA_PLANILHA[r.como].dica} ${n(r.linhas)} linhas do histórico.`}
            onClick={() => setFiltro(r.como)}
            className={cn(
              "rounded-full border px-3 py-1.5 text-sm transition-colors",
              filtro === r.como ? "border-california-red bg-california-red text-white" : "border-border text-foreground hover:border-california-red/40 hover:text-california-red",
            )}
          >
            {COMO_CHEGA_DA_PLANILHA[r.como].nome} · {n(r.pares)}
          </button>
        ))}
        {filtro !== "todos" && (
          <span className="text-xs text-muted-foreground">
            {COMO_CHEGA_DA_PLANILHA[filtro].dica} {n(resumo.find((r) => r.como === filtro)?.linhas ?? 0)} linhas do histórico
            {total > 0 && ` (${(((resumo.find((r) => r.como === filtro)?.linhas ?? 0) / total) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%)`}.
          </span>
        )}
      </div>
      <div className="relative overflow-x-auto rounded-2xl border border-border bg-card shadow-soft">
        <table className="w-full min-w-[1100px] table-fixed text-sm">
          <colgroup>
            <col style={{ width: 170 }} />
            <col style={{ width: 110 }} />
            <col style={{ width: 120 }} />
            <col />
            <col style={{ width: 300 }} />
            <col style={{ width: 170 }} />
          </colgroup>
          <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="px-4 py-3 text-left font-semibold">Na planilha</th>
              <th className="px-4 py-3 text-right font-semibold">Linhas</th>
              <th className="px-4 py-3 text-right font-semibold" title="Linhas com competência no ano passado ou neste">
                Recentes
              </th>
              <th className="px-4 py-3 text-left font-semibold">No plano novo</th>
              <th className="px-4 py-3 text-left font-semibold">Tipo (linha da DRE)</th>
              <th className="px-4 py-3 text-left font-semibold">Como chega</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {grupos.map((g) => (
              <React.Fragment key={g}>
                <tr className="bg-muted/30 font-semibold">
                  <td className="px-4 py-2 font-mono text-xs text-california-red" colSpan={6}>
                    {g}
                  </td>
                </tr>
                {visiveis
                  .filter((l) => l.par.grupo === g)
                  .map(({ par, destino, tipoEmQueSoma, linhas: qtd, recentes }) => (
                    <tr key={par.id}>
                      <td className="px-4 py-2">
                        <span className="font-mono text-xs text-muted-foreground">{par.grupo} ·</span>{" "}
                        {par.cod ? <span className="font-mono text-xs">{par.cod}</span> : <span className="text-xs text-muted-foreground">vazio</span>}
                      </td>
                      <td className="px-4 py-2 text-right font-mono text-xs">{n(qtd)}</td>
                      <td className="px-4 py-2 text-right font-mono text-xs text-muted-foreground">{recentes ? n(recentes) : "—"}</td>
                      <td className="px-4 py-2">
                        {destino ? (
                          <span className="inline-flex items-center gap-1.5">
                            <span className="font-mono text-xs text-muted-foreground">{destino.codigo}</span>
                            {destino.nome}
                            {destino.novo && <Selo>Novo</Selo>}
                          </span>
                        ) : par.como === "servico" ? (
                          <span className="inline-flex items-center gap-1.5">
                            <span className="font-mono text-xs text-muted-foreground">01.001 a 01.005</span>
                            Receita de job, pelo serviço
                            <Selo>Novo</Selo>
                          </span>
                        ) : (
                          <span className="text-muted-foreground">— só o total do tipo</span>
                        )}
                      </td>
                      <td className="px-4 py-2 text-muted-foreground">
                        {tipoEmQueSoma ? (
                          <>
                            <span className="font-mono text-xs">{tipoEmQueSoma.codigo}</span> · {tipoEmQueSoma.nome}
                          </>
                        ) : (
                          NOME_DA_LINHA_DRE[par.linha_dre]
                        )}
                      </td>
                      <td className="px-4 py-2 text-xs" title={COMO_CHEGA_DA_PLANILHA[par.como].dica}>
                        {par.como === "direto" ? (
                          <span className="text-muted-foreground">Direto</span>
                        ) : (
                          <Selo tom={par.como === "outro_tipo" || par.como === "servico" ? "vermelho" : "ambar"}>{COMO_CHEGA_DA_PLANILHA[par.como].nome}</Selo>
                        )}
                      </td>
                    </tr>
                  ))}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const semAcento = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** O plano contábil: sintéticas que agrupam e analíticas que recebem lançamento. */
function PlanoContabil({ contas }: { contas: PlanoContabilConta[] }) {
  const [busca, setBusca] = React.useState("");
  const [fechados, setFechados] = React.useState<Set<string>>(() => new Set());
  const ordenadas = React.useMemo(() => contas.filter((c) => c.ativo).sort((a, b) => a.ordem - b.ordem), [contas]);
  const b = semAcento(busca.trim());
  const visiveis = ordenadas.filter((c) => {
    if (b) return semAcento(`${c.codigo} ${c.nome}`).includes(b);
    const partes = c.codigo.split(".");
    for (let i = 1; i < partes.length; i++) if (fechados.has(partes.slice(0, i).join("."))) return false;
    return true;
  });
  const analiticas = ordenadas.filter((c) => !c.sintetica).length;
  if (!ordenadas.length) return <Vazio>O plano contábil ainda não foi carregado.</Vazio>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative max-w-md flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Buscar por código ou nome..." value={busca} onChange={(e) => setBusca(e.target.value)} className="pl-9" />
        </div>
        <div className="flex items-center gap-1 text-xs text-muted-foreground">
          <button type="button" onClick={() => setFechados(new Set())} className="rounded-md px-2 py-1 transition-colors hover:bg-muted">
            Expandir tudo
          </button>
          <span>·</span>
          <button
            type="button"
            onClick={() => setFechados(new Set(ordenadas.filter((c) => c.sintetica && c.codigo.split(".").length === 2).map((c) => c.codigo)))}
            className="rounded-md px-2 py-1 transition-colors hover:bg-muted"
          >
            Colapsar tudo
          </button>
        </div>
        <span className="ml-auto text-xs text-muted-foreground">
          {ordenadas.length} contas, {analiticas} recebem lançamento. Um plano só para todos os CNPJs.
        </span>
      </div>
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
        {visiveis.map((c) => {
          const nivel = c.codigo.split(".").length;
          const aberto = !fechados.has(c.codigo);
          const alternar = () =>
            setFechados((f) => {
              const n = new Set(f);
              if (n.has(c.codigo)) n.delete(c.codigo);
              else n.add(c.codigo);
              return n;
            });
          return (
            <div
              key={c.id}
              onClick={c.sintetica && !b ? alternar : undefined}
              className={cn(
                "flex items-center gap-3 border-t border-border/60 py-2 pr-4 text-sm first:border-t-0",
                c.sintetica ? "font-semibold" : "bg-muted/20",
                c.sintetica && !b && "cursor-pointer hover:bg-muted/50",
                nivel === 1 && "bg-muted/40",
              )}
              style={{ paddingLeft: 12 + (b ? 0 : (nivel - 1) * 18) }}
            >
              <span className="flex w-4 shrink-0 justify-center text-muted-foreground">
                {c.sintetica && !b ? aberto ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" /> : null}
              </span>
              <span
                className={cn(
                  "inline-flex shrink-0 items-center rounded border px-2 py-0.5 font-mono text-xs tracking-wide",
                  c.sintetica ? "border-california-red/20 bg-california-red/5 text-california-red" : "border-border bg-background text-muted-foreground",
                )}
              >
                {c.codigo}
              </span>
              <span className="min-w-0 flex-1">{c.nome}</span>
              {!c.sintetica && <span className="shrink-0 text-xs font-normal text-muted-foreground">Analítica</span>}
            </div>
          );
        })}
        {visiveis.length === 0 && <div className="p-10 text-center text-sm text-muted-foreground">Nenhuma conta encontrada.</div>}
      </div>
    </div>
  );
}

/** A conta contábil padrão de cada subtipo do plano novo. */
function Ponte({ tipos, subtipos }: { tipos: PlanoNovoTipo[]; subtipos: PlanoNovoSubtipo[] }) {
  const [soAbertas, setSoAbertas] = React.useState(false);
  const ativos = subtipos.filter((s) => s.ativo);
  const abertas = ativos.filter((s) => ponteADecidir(s.ponte_contabil)).length;
  if (!tipos.length) return <Vazio>O plano novo ainda não foi carregado.</Vazio>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="max-w-3xl text-sm text-muted-foreground">
          Cada subtipo do plano novo tem uma conta contábil padrão. Ela vai sugerir a classificação no livro contábil e alimentar a conciliação
          entre os dois livros. Não trava o lançamento.
        </p>
        <Filtro ativo={soAbertas} onClick={() => setSoAbertas((v) => !v)}>
          Só as {abertas} a decidir
        </Filtro>
      </div>
      <div className="relative overflow-x-auto rounded-2xl border border-border bg-card shadow-soft">
        <table className="w-full min-w-[1100px] table-fixed text-sm">
          <colgroup>
            <col style={{ width: 90 }} />
            <col />
            <col style={{ width: 270 }} />
            <col style={{ width: 400 }} />
            <col style={{ width: 200 }} />
          </colgroup>
          <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="px-4 py-3 text-left font-semibold">Código</th>
              <th className="px-4 py-3 text-left font-semibold">Subtipo do plano novo</th>
              <th className="px-4 py-3 text-left font-semibold">Linha da DRE gerencial</th>
              <th className="px-4 py-3 text-left font-semibold">Conta contábil padrão</th>
              <th className="px-4 py-3 text-left font-semibold">Vem da planilha</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {[...tipos].sort(porCodigo).map((t) => {
              const doTipo = ativos.filter((s) => s.tipo_id === t.id && (!soAbertas || ponteADecidir(s.ponte_contabil))).sort(porCodigo);
              if (!doTipo.length) return null;
              return (
                <React.Fragment key={t.id}>
                  <tr className="bg-muted/30 font-semibold">
                    <td className="px-4 py-2 font-mono text-xs text-california-red">{t.codigo}</td>
                    <td className="px-4 py-2" colSpan={4}>
                      {t.nome}
                    </td>
                  </tr>
                  {doTipo.map((s) => {
                    const aDecidir = ponteADecidir(s.ponte_contabil);
                    return (
                      <tr key={s.id}>
                        <td className="px-4 py-2 font-mono text-xs text-muted-foreground">
                          {t.codigo}.{s.codigo}
                        </td>
                        <td className="px-4 py-2">
                          {s.nome} {s.novo && <Selo>Novo</Selo>}
                        </td>
                        <td className="px-4 py-2 text-muted-foreground">{NOME_DA_LINHA_DRE[s.linha_dre]}</td>
                        <td className={cn("px-4 py-2", aDecidir ? "font-semibold text-amber-700" : "font-mono text-xs")}>{s.ponte_contabil ?? "a decidir"}</td>
                        <td className="px-4 py-2 text-xs text-muted-foreground">{s.origem_planilha ?? "—"}</td>
                      </tr>
                    );
                  })}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
