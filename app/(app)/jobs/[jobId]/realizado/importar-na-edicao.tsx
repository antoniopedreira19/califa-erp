"use client";

/**
 * "Importar planilha" com o "Editar planilha" do job aberto (decisão 363,
 * 28/12/2026).
 *
 * Um pop-up em quatro etapas: o arquivo (as peças da importação do
 * Orçamento), o que sai do job, o que entra da planilha nova, e a planilha
 * do job como ela vai ficar. As escolhas ficam só aqui dentro até "Levar
 * para a planilha", que as passa de uma vez para o rascunho da errata (um
 * passo do Desfazer). Quem grava é a errata.
 */

import * as React from "react";
import {
  AlertCircle, ArrowLeft, ArrowRight, Check, FileSpreadsheet, Lightbulb, Lock, Plus, Trash2, Undo2, Upload, UploadCloud,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn, formatCurrency } from "@/lib/utils";
import type { CategoriaModeloPlanilha, ItemPlanilhaJob } from "@/lib/types";
import type { VistaDaErrata } from "@/lib/calculos/visoes-da-errata";
import { LIMITE_PLANILHA_ROTULO } from "@/lib/importacao/limites";
import {
  aplicarPlano,
  PREFIXO_IMPORTADA,
  somaDasLinhas,
  totalDaLinha,
  type LinhaDaPlanilha,
  type LinhaDoJob,
  type NumerosDaLinha,
  type PlanoDaImportacao,
} from "@/lib/importacao/linhas-da-planilha";
import { AvisosDaLeitura } from "@/app/(app)/orcamentos/_importacao/avisos-da-leitura";
import { descartarEnvioPlanilha } from "@/app/(app)/orcamentos/_importacao/envio-actions";
import { enviarPlanilha } from "@/app/(app)/orcamentos/_importacao/enviar-planilha";
import { FormatoDaPlanilha } from "@/app/(app)/orcamentos/_importacao/formato-da-planilha";
import { TabelaDeAbas } from "@/app/(app)/orcamentos/_importacao/tabela-de-abas";
import { ColunasJob, larguraMinimaJob } from "@/app/(app)/_planilha/grade-job";
import {
  FAIXA_ROTULO, LINHA_GRUPO_NOME, LINHA_TOTAL_ROTULO, ORCADO, PLANEJADO, REALIZADO, type Bloco,
} from "@/app/(app)/_planilha/blocos";
import { lerPlanilhaParaAEdicao, type LeituraParaAEdicao } from "./actions-importar-na-edicao";
import type { RascunhoErrata } from "./errata-rascunho";
import { ChaveDasVisoes } from "./visoes-da-errata";

type Leitura = Extract<LeituraParaAEdicao, { ok: true }>;
type Realizado = NumerosDaLinha & { total: number };

type Etapa = "arquivo" | "sai" | "entra" | "conferir";
const ETAPAS: Array<{ id: Etapa; nome: string }> = [
  { id: "arquivo", nome: "Planilha" },
  { id: "sai", nome: "O que sai do job" },
  { id: "entra", nome: "O que entra no job" },
  { id: "conferir", nome: "Versão final" },
];

/** Descrição com várias linhas: a tabela mostra a primeira, o `title` traz tudo. */
const curto = (s: string) => s.split("\n")[0].trim();
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** As linhas do job como a edição as mostra agora, com o que prende cada uma.
 *  A vermelha não entra: ela não tem orçado e não vem de planilha. */
export function linhasDoJobNaEdicao(
  errata: RascunhoErrata,
  motivoDeNaoSair: (i: ItemPlanilhaJob) => LinhaDoJob["naoSai"],
): LinhaDoJob[] {
  const grupos = new Map(errata.grupos.map((g) => [g.id, g.nome]));
  return errata.itens
    .filter((i) => !i.linha_vermelha && !i.cancelada_em)
    .map((i) => ({
      id: i.id,
      grupoNome: grupos.get(i.grupo_id) ?? "—",
      item: i.item,
      tipo: i.tipo_custo,
      orcado: {
        unitario: Number(i.valor_unitario_orcado ?? 0),
        quantidade: Number(i.quantidade_orcada ?? 0),
        diasMeses: Number(i.dias_meses_orcado ?? 0),
      },
      planejado: {
        unitario: Number(i.valor_unitario_planejado ?? 0),
        quantidade: Number(i.quantidade_planejada ?? 0),
        diasMeses: Number(i.dias_meses_planejado ?? 0),
      },
      naoSai: motivoDeNaoSair(i),
    }));
}

export function ImportarNaEdicaoButton({
  jobId,
  errata,
  modelo,
  moeda,
  jaEnviado,
  motivoDeNaoSair,
  realizadoDe,
  totais,
}: {
  jobId: string;
  errata: RascunhoErrata;
  modelo: CategoriaModeloPlanilha;
  moeda: string;
  /** Job já enviado para faturamento: o valor precisa fechar igual. */
  jaEnviado: boolean;
  /** O que impede a linha de ser cancelada, com as travas da errata. */
  motivoDeNaoSair: (i: ItemPlanilhaJob) => LinhaDoJob["naoSai"];
  realizadoDe: (i: ItemPlanilhaJob) => Realizado | null;
  /** O card de Totais do job, para a lista de itens dada. */
  totais: (itens: ItemPlanilhaJob[]) => React.ReactNode;
}) {
  const [aberto, setAberto] = React.useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-california-red/30 hover:bg-california-red/[0.06]"
      >
        <Upload className="h-3.5 w-3.5 text-california-red" />
        Importar planilha
      </button>
      {aberto && (
        <Janela
          jobId={jobId}
          lerJob={() => linhasDoJobNaEdicao(errata, motivoDeNaoSair)}
          interno={errata.interno}
          versaoFinal={(plano) => aplicarPlano(errata.grupos, errata.itens, plano)}
          onFechar={() => setAberto(false)}
          onLevar={(p) => {
            errata.importar(p);
            setAberto(false);
          }}
          {...{ modelo, moeda, jaEnviado, realizadoDe, totais }}
        />
      )}
    </>
  );
}

type VersaoFinal = ReturnType<typeof aplicarPlano>;

function Janela({
  jobId,
  lerJob,
  interno,
  modelo,
  moeda,
  jaEnviado,
  versaoFinal,
  realizadoDe,
  totais,
  onFechar,
  onLevar,
}: {
  jobId: string;
  lerJob: () => LinhaDoJob[];
  interno: boolean;
  modelo: CategoriaModeloPlanilha;
  moeda: string;
  jaEnviado: boolean;
  versaoFinal: (p: PlanoDaImportacao) => VersaoFinal;
  realizadoDe: (i: ItemPlanilhaJob) => Realizado | null;
  totais: (itens: ItemPlanilhaJob[]) => React.ReactNode;
  onFechar: () => void;
  onLevar: (p: PlanoDaImportacao) => void;
}) {
  const [job] = React.useState(lerJob);
  const [etapa, setEtapa] = React.useState<Etapa>("arquivo");
  const [arquivo, setArquivo] = React.useState<Leitura | null>(null);
  const [aba, setAba] = React.useState("");
  const [apagar, setApagar] = React.useState<ReadonlySet<string>>(new Set());
  const [adicionar, setAdicionar] = React.useState<ReadonlySet<string>>(new Set());
  const [saindo, setSaindo] = React.useState(false);
  const dinheiro = (v: number) => formatCurrency(v, moeda);

  const lida = arquivo?.conteudo[aba] ?? null;
  const daPlanilha = lida?.linhas ?? [];
  const adicionadas = daPlanilha.filter((x) => adicionar.has(x.chave));
  const saem = job.filter((j) => apagar.has(j.id));
  const continuam = job.filter((j) => !apagar.has(j.id));
  const hoje = somaDasLinhas(job.map((j) => j.orcado));
  const fica = somaDasLinhas([...continuam, ...adicionadas].map((l) => l.orcado));
  const nada = saem.length + adicionadas.length === 0;

  const ir = (e: Etapa) => {
    setSaindo(false);
    setEtapa(e);
  };
  const recomecar = () => {
    setApagar(new Set());
    setAdicionar(new Set());
  };
  const fechar = () => (apagar.size + adicionar.size === 0 ? onFechar() : setSaindo(true));

  const montarPlano = (): PlanoDaImportacao => ({
    adicionar: adicionadas.map(({ chave: _chave, ...x }) => x),
    tirar: saem.map((j) => j.id),
  });

  const indice = ETAPAS.findIndex((e) => e.id === etapa);
  return (
    <Dialog open onOpenChange={(v) => !v && (saindo ? setSaindo(false) : fechar())}>
      <DialogContent
        onInteractOutside={(e) => e.preventDefault()}
        className="flex h-[94%] max-h-none w-[min(1600px,calc(100%-48px))] max-w-none flex-col gap-0 overflow-hidden bg-[#f6f5f2] p-0"
      >
        <header className="border-b border-border bg-white px-6 pb-3.5 pt-5">
          <DialogTitle className="text-xl font-bold">Importar planilha</DialogTitle>
          <DialogDescription className="sr-only">Escolha o que sai e o que entra no job, em quatro etapas.</DialogDescription>
          <ol className="mt-4 grid grid-cols-4 gap-3">
            {ETAPAS.map((e, k) => {
              const feita = k < indice;
              return (
                <li key={e.id}>
                  <button
                    type="button"
                    disabled={!arquivo && k > 0}
                    aria-current={k === indice ? "step" : undefined}
                    onClick={() => ir(e.id)}
                    className="group w-full text-left disabled:cursor-not-allowed"
                  >
                    <span className={cn("block h-1.5 rounded-full", k <= indice ? "bg-california-red" : "bg-[#e3e1db]")} />
                    <span className={cn("mt-2 flex items-center gap-2 text-[13.5px]", k === indice ? "font-bold text-foreground" : "font-medium text-muted-foreground group-enabled:group-hover:text-foreground")}>
                      <span
                        className={cn(
                          "flex h-6 w-6 flex-none items-center justify-center rounded-full text-xs font-bold",
                          k <= indice ? "bg-california-red text-white" : "bg-[#e3e1db] text-[#5f5d57]",
                        )}
                      >
                        {feita ? <Check className="h-3.5 w-3.5" /> : k + 1}
                      </span>
                      {e.nome}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </header>

        <div className="flex min-h-0 flex-1 flex-col">
          {etapa === "arquivo" && (
            <EtapaArquivo
              {...{ jobId, modelo, interno, arquivo, aba }}
              onAba={(a) => {
                if (a === aba) return;
                setAba(a);
                recomecar();
              }}
              onTrocar={() => {
                setArquivo(null);
                recomecar();
              }}
              onLido={(a) => {
                setArquivo(a);
                setAba(a.sugerida);
                recomecar();
              }}
            />
          )}
          {etapa === "sai" && <EtapaSai linhas={job} apagar={apagar} setApagar={setApagar} dinheiro={dinheiro} />}
          {etapa === "entra" && lida && (
            <EtapaEntra linhas={daPlanilha} adicionar={adicionar} setAdicionar={setAdicionar} usarPlanejado={lida.temPlanejado} dinheiro={dinheiro} />
          )}
          {etapa === "conferir" && (
            <EtapaFinal
              {...{ saem, adicionadas, hoje, fica, jaEnviado, dinheiro, realizadoDe, totais }}
              final={versaoFinal(montarPlano())}
            />
          )}
        </div>

        <footer className="border-t border-border bg-white px-6 py-3.5">
          <div className="flex items-center justify-between gap-6">
              {etapa === "sai" || etapa === "entra" ? (
                <p className="text-[13px] text-muted-foreground" aria-live="polite">
                  Orçado do job: <span className="font-mono text-foreground">{dinheiro(hoje)}</span>
                  <ArrowRight className="mx-2 inline h-3.5 w-3.5" />
                  vai ficar <b className="font-mono text-[15px] text-foreground">{dinheiro(fica)}</b>
                </p>
              ) : (
                <span />
              )}
              <div className="flex gap-3">
                {indice > 0 ? (
                  <button type="button" onClick={() => ir(ETAPAS[indice - 1].id)} className={BOTAO_RODAPE}>
                    <ArrowLeft className="h-4 w-4" />
                    Voltar
                  </button>
                ) : (
                  <button type="button" onClick={fechar} className={BOTAO_RODAPE}>Cancelar</button>
                )}
                {etapa === "conferir" ? (
                  <button type="button" disabled={nada} onClick={() => onLevar(montarPlano())} className={BOTAO_VERMELHO}>
                    <Check className="h-4 w-4" />
                    Levar para a planilha
                  </button>
                ) : (
                  <button type="button" disabled={!arquivo} onClick={() => ir(ETAPAS[indice + 1].id)} className={BOTAO_VERMELHO}>
                    Continuar
                    <ArrowRight className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
        </footer>

        {/* No meio do pop-up: no rodapé, longe do X, a pergunta passava despercebida. */}
        {saindo && (
          <div className="absolute inset-0 z-30 flex items-center justify-center rounded-[inherit] bg-black/40 p-6">
            <div role="alertdialog" aria-modal="true" aria-labelledby="sair-titulo" className="w-full max-w-[460px] rounded-2xl bg-white p-6 shadow-xl">
              <h3 id="sair-titulo" className="text-lg font-bold">Sair sem levar para a planilha?</h3>
              <p className="mt-2 text-sm text-muted-foreground">As escolhas que você fez aqui serão perdidas.</p>
              <div className="mt-6 flex justify-end gap-3">
                <button type="button" autoFocus onClick={() => setSaindo(false)} className={BOTAO_RODAPE}>Continuar aqui</button>
                <button type="button" onClick={onFechar} className={BOTAO_VERMELHO}>Sair</button>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

const BOTAO_RODAPE =
  "inline-flex items-center gap-2 rounded-lg border border-border bg-white px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-accent";
const BOTAO_VERMELHO =
  "inline-flex items-center gap-2 rounded-lg bg-california-red px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-california-red-hover disabled:cursor-not-allowed disabled:opacity-45";
const ATALHO =
  "inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-border bg-white px-3.5 py-2 text-[13px] font-semibold text-foreground transition-colors hover:border-foreground/40 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-border";
/** O alto de cada etapa, fora da rolagem: a pergunta, o que fazer e os atalhos. */
function Topo({ titulo, texto, children }: { titulo: string; texto: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="px-6 pb-3 pt-4">
      <h3 className="text-[19px] font-bold leading-tight tracking-tight">{titulo}</h3>
      <p className="mt-1 text-[13.5px] text-[#4b4a46]">{texto}</p>
      {children && <div className="mt-3 flex flex-wrap items-center gap-2.5">{children}</div>}
    </div>
  );
}

// ---- 1. Planilha: as peças da importação do Orçamento ----

function EtapaArquivo({
  jobId,
  modelo,
  interno,
  arquivo,
  aba,
  onAba,
  onLido,
  onTrocar,
}: {
  jobId: string;
  modelo: CategoriaModeloPlanilha;
  interno: boolean;
  arquivo: Leitura | null;
  aba: string;
  onAba: (a: string) => void;
  onLido: (a: Leitura) => void;
  onTrocar: () => void;
}) {
  const [fase, setFase] = React.useState<"parado" | "enviando" | "lendo">("parado");
  const [erro, setErro] = React.useState<string | null>(null);
  const [arrastando, setArrastando] = React.useState(false);
  // Cada arquivo é um ciclo: a resposta que chega depois de trocar o arquivo
  // ou de sair desta etapa é ignorada.
  const ciclo = React.useRef(0);
  React.useEffect(
    () => () => {
      ciclo.current += 1;
    },
    [],
  );
  const lendo = fase !== "parado";

  async function receber(file: File | undefined) {
    if (!file || lendo) return;
    const meu = ++ciclo.current;
    // Arquivo novo recomeça as escolhas; as abas dele aparecem aqui mesmo.
    if (arquivo) onTrocar();
    setErro(null);
    setFase("enviando");
    const falhou = (mensagem: string) => {
      setErro(mensagem);
      setFase("parado");
    };
    try {
      const enviado = await enviarPlanilha(file);
      if (meu !== ciclo.current) {
        if (enviado.ok) void descartarEnvioPlanilha(enviado.envio.path);
        return;
      }
      if (!enviado.ok) return falhou(enviado.message);
      setFase("lendo");
      const lida = await lerPlanilhaParaAEdicao(jobId, enviado.envio);
      if (meu !== ciclo.current) return;
      if (!lida.ok) return falhou(lida.message);
      setFase("parado");
      onLido(lida);
    } catch (err) {
      console.error("[importar_na_edicao]", err);
      if (meu === ciclo.current) falhou("Não foi possível ler a planilha. Confira a conexão e tente de novo.");
    }
  }

  const daAba = arquivo?.conteudo[aba] ?? null;
  return (
    <div className="min-h-0 flex-1 space-y-5 overflow-y-auto bg-white p-6">
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setArrastando(true);
        }}
        onDragLeave={() => setArrastando(false)}
        onDrop={(e) => {
          e.preventDefault();
          setArrastando(false);
          void receber(e.dataTransfer.files?.[0]);
        }}
        className={cn(
          "flex w-full items-center gap-4 rounded-2xl border-2 border-dashed px-5 py-5 text-left transition-colors focus-within:border-california-red/60",
          lendo ? "cursor-progress" : "cursor-pointer",
          arrastando
            ? "border-california-red/60 bg-california-red/5"
            : "border-border bg-muted/20 hover:border-california-red/40 hover:bg-california-red/5",
        )}
      >
        <input
          type="file"
          aria-label="Escolher arquivo .xlsx"
          accept=".xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          disabled={lendo}
          onChange={(e) => {
            void receber(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {lendo ? (
          <span className="h-9 w-9 flex-none animate-spin rounded-full border-2 border-california-red/30 border-t-california-red" />
        ) : arquivo ? (
          <FileSpreadsheet className="h-9 w-9 flex-none text-california-red/70" />
        ) : (
          <UploadCloud className="h-9 w-9 flex-none text-california-red/70" />
        )}
        <span className="min-w-0 flex-1" aria-live="polite">
          <span className="block truncate font-semibold">
            {fase === "enviando"
              ? "Enviando o arquivo..."
              : fase === "lendo"
                ? "Lendo a planilha..."
                : (arquivo?.arquivo.nome ?? "Escolher arquivo .xlsx")}
          </span>
          <span className="mt-0.5 block text-xs text-muted-foreground">
            {lendo
              ? "As abas aparecem aqui embaixo."
              : arquivo
                ? `${plural(arquivo.abas.length, "aba", "abas")} · ${Math.max(1, Math.round(arquivo.arquivo.tamanho / 1024))} KB`
                : `ou arraste o arquivo para cá · até ${LIMITE_PLANILHA_ROTULO}`}
          </span>
        </span>
        {!lendo && (
          <span className="rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-semibold">
            {arquivo ? "Trocar arquivo" : "Procurar"}
          </span>
        )}
      </label>
      {erro && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-california-red/20 bg-california-red/5 px-4 py-3 text-sm text-california-red">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{erro}</span>
        </div>
      )}
      {arquivo ? (
        <>
          <TabelaDeAbas abas={arquivo.abas} selecionada={aba} onSelecionar={onAba} />
          {daAba && <AvisosDaLeitura avisos={daAba.avisos} total={daAba.avisosTotal} />}
        </>
      ) : (
        <FormatoDaPlanilha modelo={modelo} interno={interno} />
      )}
    </div>
  );
}

// ---- As peças das planilhas das etapas 2, 3 e 4 ----

const NUM = "whitespace-nowrap px-2.5 text-right font-mono text-[12.5px] tabular-nums";
const NEUTRO = "border-l-2 border-l-[#d8d5cd]";
const FAIXA_NEUTRA = cn(FAIXA_ROTULO, NEUTRO, "border-b-[3px] border-b-[#a8a49b] bg-[#f3f2ee] text-foreground");
const CAB = "h-8 whitespace-nowrap border-b border-b-border px-2.5 font-semibold";
const CAB_NEUTRO = cn(CAB, NEUTRO, "bg-[#faf9f7] text-left");
/** Os fios moram nas células: com o cabeçalho preso no alto, a tabela não pode juntar bordas. */
const FIO = "[&>td]:border-b [&>td]:border-b-border";
const GRUPO_NEUTRO = cn(NEUTRO, "border-y border-y-[#e3e1db] bg-[#f3f2ee]");
const PE_NEUTRO = cn(NEUTRO, "border-t-2 border-t-foreground bg-[#f3f2ee]");
const NA_LINHA = "inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-xs font-semibold transition-colors";

function Folha({ colunas, minimo, children }: { colunas: React.ReactNode; minimo: number; children: React.ReactNode }) {
  return (
    <div className="mx-6 mb-5 min-h-0 flex-1 overflow-auto rounded-xl border border-border bg-white">
      <table className="w-full table-fixed border-separate border-spacing-0 text-sm" style={{ minWidth: minimo }}>
        {colunas}
        {children}
      </table>
    </div>
  );
}
const Larguras = ({ l }: { l: number[] }) => <colgroup>{l.map((v, k) => <col key={k} style={{ width: `${v}%` }} />)}</colgroup>;

function CabecalhoDoBloco({ b, ultima = "Total" }: { b: Bloco; ultima?: string }) {
  return (
    <>
      <th className={cn(CAB, "text-right", b.cabecalhoAbre)}>R$ Unit.</th>
      <th className={cn(CAB, "text-right", b.cabecalhoMeio)}>QT</th>
      <th className={cn(CAB, "text-right", b.cabecalhoMeio)}>D/M</th>
      <th className={cn(CAB, "text-right", b.cabecalhoFim)}>{ultima}</th>
    </>
  );
}
/** As quatro células de um bloco. */
function Celulas({ b, n, dinheiro, className }: { b: Bloco; n: NumerosDaLinha | null; dinheiro: (v: number) => string; className?: string }) {
  const q = (v: number) => v.toLocaleString("pt-BR");
  return (
    <>
      <td className={cn(NUM, b.celulaAbre, className)}>{n ? dinheiro(n.unitario) : "—"}</td>
      <td className={cn(NUM, b.celulaMeio, className)}>{n ? q(n.quantidade) : "—"}</td>
      <td className={cn(NUM, b.celulaMeio, className)}>{n ? q(n.diasMeses) : "—"}</td>
      <td className={cn(NUM, "font-semibold", b.celulaTotal, className)}>{n ? dinheiro(totalDaLinha(n)) : "—"}</td>
    </>
  );
}
const Tipo = ({ t }: { t: string }) => (
  <span className="inline-flex rounded-full border border-border bg-white px-2 py-0.5 text-[10px] font-bold">{t.replace("_", " ")}</span>
);
const NomeDoGrupo = ({ nome, n }: { nome: string; n: number }) => (
  <span className="flex min-w-0 items-baseline gap-2.5">
    <span className="truncate text-[13.5px] font-bold" title={nome}>{nome}</span>
    <span className="flex-none text-[11px] text-muted-foreground">{plural(n, "item", "itens")}</span>
  </span>
);
function agrupar<T>(lista: T[], nome: (t: T) => string): Array<[string, T[]]> {
  const m = new Map<string, T[]>();
  for (const t of lista) m.set(nome(t), [...(m.get(nome(t)) ?? []), t]);
  return [...m];
}

// ---- 2. O que sai do job ----

const GRADE_SAI = [26, 4, 9, 3.6, 3.6, 9.2, 9, 3.6, 3.6, 9.2, 19.2];

function EtapaSai({
  linhas, apagar, setApagar, dinheiro,
}: {
  linhas: LinhaDoJob[];
  apagar: ReadonlySet<string>;
  setApagar: (s: ReadonlySet<string>) => void;
  dinheiro: (v: number) => string;
}) {
  const livres = linhas.filter((j) => !j.naoSai);
  const presas = linhas.filter((j) => j.naoSai);
  // O caso comum é a PP; com BV, save ou custo do sócio no meio, o texto não
  // pode dizer que é tudo PP.
  const soPPs = presas.every((j) => j.naoSai?.porPP);
  const marcar = (js: LinhaDoJob[], sai: boolean) => {
    const s = new Set(apagar);
    for (const j of js) if (sai) s.add(j.id); else s.delete(j.id);
    setApagar(s);
  };
  return (
    <>
      <Topo
        titulo="Quais linhas do job devem sair?"
        texto={
          <>
            Esta é a planilha do job hoje. Clique em <b>Apagar</b> nas linhas que não valem mais; as outras continuam.
          </>
        }
      >
        <button type="button" disabled={livres.length === 0} onClick={() => marcar(livres, true)} className={ATALHO}>
          <Trash2 className="h-4 w-4 text-red-600" />
          Apagar tudo{presas.length > 0 && (soPPs ? ", menos as com PP" : ", menos as que não podem")} ({livres.length})
        </button>
        {apagar.size > 0 && (
          <button type="button" onClick={() => setApagar(new Set())} className={ATALHO}>
            <Undo2 className="h-4 w-4" />
            Não apagar nenhuma
          </button>
        )}
        {presas.length > 0 && (
          <span className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[13px] font-semibold text-amber-950">
            <Lock className="h-4 w-4 flex-none text-amber-600" />
            {soPPs
              ? plural(presas.length, "linha tem PP e não pode ser apagada", "linhas têm PP e não podem ser apagadas")
              : `${plural(presas.length, "linha não pode ser apagada", "linhas não podem ser apagadas")}: o motivo está ao lado de cada uma`}
          </span>
        )}
        <span className="ml-auto text-[13px] font-semibold">{apagar.size === 0 ? "Nenhuma linha vai sair" : plural(apagar.size, "linha vai sair", "linhas vão sair")}</span>
      </Topo>
      <Folha colunas={<Larguras l={GRADE_SAI} />} minimo={1180}>
        <thead className="sticky top-0 z-10 bg-white text-[10px] uppercase tracking-wider text-muted-foreground">
          <tr>
            <th colSpan={2} className="border-b border-b-border bg-white" />
            <th colSpan={4} className={cn(FAIXA_ROTULO, ORCADO.faixa)}>ORÇADO</th>
            <th colSpan={4} className={cn(FAIXA_ROTULO, PLANEJADO.faixa)}>PLANEJADO</th>
            <th className={FAIXA_NEUTRA}>O QUE FAZER</th>
          </tr>
          <tr>
            <th className={cn(CAB, "border-r border-r-border bg-[#faf9f7] text-left")}>Grupo · Item</th>
            <th className={cn(CAB, "bg-[#faf9f7] text-center")}>Tipo</th>
            <CabecalhoDoBloco b={ORCADO} />
            <CabecalhoDoBloco b={PLANEJADO} />
            <th className={CAB_NEUTRO} />
          </tr>
        </thead>
        <tbody>
          {agrupar(linhas, (j) => j.grupoNome).map(([nome, js]) => {
            const soltas = js.filter((j) => !j.naoSai);
            const todas = soltas.length > 0 && soltas.every((j) => apagar.has(j.id));
            return (
              <React.Fragment key={nome}>
                <tr className="h-9">
                  <td colSpan={2} className={LINHA_GRUPO_NOME}><NomeDoGrupo nome={nome} n={js.length} /></td>
                  <td colSpan={3} className={ORCADO.grupoVazio} />
                  <td className={cn(NUM, "font-bold", ORCADO.grupoValor)}>{dinheiro(somaDasLinhas(js.map((j) => j.orcado)))}</td>
                  <td colSpan={3} className={PLANEJADO.grupoVazio} />
                  <td className={cn(NUM, "font-bold", PLANEJADO.grupoValor)}>{dinheiro(somaDasLinhas(js.map((j) => j.planejado)))}</td>
                  <td className={cn(GRUPO_NEUTRO, "px-2.5 text-right")}>
                    {soltas.length > 1 && (
                      <button type="button" aria-label={`${todas ? "Não apagar" : "Apagar"} o grupo ${nome}`} onClick={() => marcar(soltas, !todas)} className="text-xs font-semibold text-red-700 hover:underline">
                        {todas ? "Não apagar o grupo" : `Apagar o grupo (${soltas.length})`}
                      </button>
                    )}
                  </td>
                </tr>
                {js.map((j) => {
                  const sai = apagar.has(j.id);
                  const risca = sai ? "!bg-red-50 !text-red-800 line-through" : "";
                  return (
                    <tr key={j.id} className={cn("h-9", FIO)}>
                      <td className={cn("border-r border-r-[#f1f1f1] pl-6 pr-2.5 text-[13px]", risca)}>
                        <span className="block truncate" title={j.item}>{curto(j.item)}</span>
                      </td>
                      <td className={cn("text-center", sai && "bg-red-50")}><Tipo t={j.tipo} /></td>
                      <Celulas b={ORCADO} n={j.orcado} dinheiro={dinheiro} className={risca} />
                      <Celulas b={PLANEJADO} n={j.planejado} dinheiro={dinheiro} className={risca} />
                      <td className={cn(NEUTRO, "px-2.5 text-right", sai && "bg-red-50")}>
                        {j.naoSai ? (
                          <span className="flex min-w-0 items-center justify-end gap-1.5 text-[11.5px] font-medium text-amber-900" title={`Não pode ser apagada. ${j.naoSai.motivo}`}>
                            <Lock className="h-3.5 w-3.5 flex-none text-amber-600" />
                            <span className="truncate">Não pode apagar · {j.naoSai.motivo.replace(/^Tem /, "tem ")}</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            aria-label={`${sai ? "Não apagar" : "Apagar"} ${curto(j.item)}`}
                            onClick={() => marcar([j], !sai)}
                            className={cn(NA_LINHA, "bg-white", sai ? "border-red-200 text-red-700 hover:bg-red-100" : "border-border hover:border-red-300 hover:text-red-700")}
                          >
                            {sai ? <Undo2 className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5" />}
                            {sai ? "Não apagar" : "Apagar"}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </React.Fragment>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={2} className={LINHA_TOTAL_ROTULO}>Total do job hoje</td>
            <td colSpan={3} className={ORCADO.subtotalVazio} />
            <td className={cn(NUM, "font-bold", ORCADO.subtotalValor)}>{dinheiro(somaDasLinhas(linhas.map((j) => j.orcado)))}</td>
            <td colSpan={3} className={PLANEJADO.subtotalVazio} />
            <td className={cn(NUM, "font-bold", PLANEJADO.subtotalValor)}>{dinheiro(somaDasLinhas(linhas.map((j) => j.planejado)))}</td>
            <td className={PE_NEUTRO} />
          </tr>
        </tfoot>
      </Folha>
    </>
  );
}

// ---- 3. O que entra no job ----

function EtapaEntra({
  linhas, adicionar, setAdicionar, usarPlanejado, dinheiro,
}: {
  linhas: LinhaDaPlanilha[];
  adicionar: ReadonlySet<string>;
  setAdicionar: (s: ReadonlySet<string>) => void;
  usarPlanejado: boolean;
  dinheiro: (v: number) => string;
}) {
  const marcar = (xs: LinhaDaPlanilha[], entra: boolean) => {
    const s = new Set(adicionar);
    for (const x of xs) if (entra) s.add(x.chave); else s.delete(x.chave);
    setAdicionar(s);
  };
  return (
    <>
      <Topo
        titulo="Quais linhas da planilha nova devem entrar?"
        texto={
          <>
            Esta é a planilha que você enviou. Clique em <b>Adicionar</b> nas linhas que vão para o job: cada uma entra como linha nova.
          </>
        }
      >
        <button type="button" disabled={linhas.length === 0} onClick={() => marcar(linhas, true)} className={ATALHO}>
          <Plus className="h-4 w-4 text-[#047857]" />
          Adicionar tudo ({linhas.length})
        </button>
        {adicionar.size > 0 && (
          <button type="button" onClick={() => setAdicionar(new Set())} className={ATALHO}>
            <Undo2 className="h-4 w-4" />
            Não adicionar nenhuma
          </button>
        )}
        <span className="ml-auto text-[13px] font-semibold">{adicionar.size === 0 ? "Nenhuma linha vai entrar" : plural(adicionar.size, "linha vai entrar", "linhas vão entrar")}</span>
      </Topo>
      <Folha colunas={<Larguras l={GRADE_SAI} />} minimo={1180}>
        <thead className="sticky top-0 z-10 bg-white text-[10px] uppercase tracking-wider text-muted-foreground">
          <tr>
            <th colSpan={2} className="border-b border-b-border bg-white" />
            <th colSpan={4} className={cn(FAIXA_ROTULO, ORCADO.faixa)}>ORÇADO</th>
            <th colSpan={4} className={cn(FAIXA_ROTULO, PLANEJADO.faixa)}>PLANEJADO{!usarPlanejado && " (não veio na planilha)"}</th>
            <th className={FAIXA_NEUTRA}>O QUE FAZER</th>
          </tr>
          <tr>
            <th className={cn(CAB, "border-r border-r-border bg-[#faf9f7] text-left")}>Grupo · Item</th>
            <th className={cn(CAB, "bg-[#faf9f7] text-center")}>Tipo</th>
            <CabecalhoDoBloco b={ORCADO} />
            <CabecalhoDoBloco b={PLANEJADO} />
            <th className={CAB_NEUTRO} />
          </tr>
        </thead>
        <tbody>
          {agrupar(linhas, (x) => x.grupoNome).map(([nome, xs]) => {
            const todas = xs.every((x) => adicionar.has(x.chave));
            return (
              <React.Fragment key={nome}>
                <tr className="h-9">
                  <td colSpan={2} className={LINHA_GRUPO_NOME}><NomeDoGrupo nome={nome} n={xs.length} /></td>
                  <td colSpan={3} className={ORCADO.grupoVazio} />
                  <td className={cn(NUM, "font-bold", ORCADO.grupoValor)}>{dinheiro(somaDasLinhas(xs.map((x) => x.orcado)))}</td>
                  <td colSpan={3} className={PLANEJADO.grupoVazio} />
                  <td className={cn(NUM, "font-bold", PLANEJADO.grupoValor)}>{usarPlanejado ? dinheiro(somaDasLinhas(xs.map((x) => x.planejado))) : "—"}</td>
                  <td className={cn(GRUPO_NEUTRO, "px-2.5 text-right")}>
                    {xs.length > 1 && (
                      <button type="button" aria-label={`${todas ? "Não adicionar" : "Adicionar"} o grupo ${nome}`} onClick={() => marcar(xs, !todas)} className="whitespace-nowrap text-xs font-semibold text-[#047857] hover:underline">
                        {todas ? "Não adicionar o grupo" : `Adicionar o grupo (${xs.length})`}
                      </button>
                    )}
                  </td>
                </tr>
                {xs.map((x) => {
                  const entra = adicionar.has(x.chave);
                  const fundo = entra ? "!bg-[#e9f9f1]" : "";
                  return (
                    <tr key={x.chave} className={cn("h-9", FIO)}>
                      <td className={cn("border-r border-r-[#f1f1f1] pl-6 pr-2.5 text-[13px]", fundo)}>
                        <span className="block truncate" title={x.item}>{curto(x.item)}</span>
                      </td>
                      <td className={cn("text-center", fundo)}><Tipo t={x.tipo} /></td>
                      <Celulas b={ORCADO} n={x.orcado} dinheiro={dinheiro} className={fundo} />
                      <Celulas b={PLANEJADO} n={usarPlanejado ? x.planejado : null} dinheiro={dinheiro} className={fundo} />
                      <td className={cn(NEUTRO, "px-2.5 text-right", fundo)}>
                        <button
                          type="button"
                          aria-label={`${entra ? "Não adicionar" : "Adicionar"} ${curto(x.item)}`}
                          onClick={() => marcar([x], !entra)}
                          className={cn(NA_LINHA, "bg-white", entra ? "border-[#a7f3d0] text-[#047857] hover:bg-[#d1fae5]" : "border-border hover:border-[#6ee7b7] hover:text-[#047857]")}
                        >
                          {entra ? <Undo2 className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                          {entra ? "Não adicionar" : "Adicionar"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </React.Fragment>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={2} className={LINHA_TOTAL_ROTULO}>Total da planilha nova</td>
            <td colSpan={3} className={ORCADO.subtotalVazio} />
            <td className={cn(NUM, "font-bold", ORCADO.subtotalValor)}>{dinheiro(somaDasLinhas(linhas.map((x) => x.orcado)))}</td>
            <td colSpan={3} className={PLANEJADO.subtotalVazio} />
            <td className={cn(NUM, "font-bold", PLANEJADO.subtotalValor)}>{usarPlanejado ? dinheiro(somaDasLinhas(linhas.map((x) => x.planejado))) : "—"}</td>
            <td className={PE_NEUTRO} />
          </tr>
        </tfoot>
      </Folha>
    </>
  );
}

// ---- 4. A versão final ----

type Marca = "nova" | "sai";
const MARCA: Record<Marca, { rotulo: string; cor: string }> = {
  nova: { rotulo: "Nova", cor: "border-[#a7f3d0] bg-[#ecfdf5] text-[#047857]" },
  sai: { rotulo: "Sai", cor: "border-red-200 bg-red-50 text-red-700" },
};

function EtapaFinal({
  saem, adicionadas, hoje, fica, jaEnviado, dinheiro, realizadoDe, totais, final,
}: {
  saem: LinhaDoJob[];
  adicionadas: LinhaDaPlanilha[];
  hoje: number;
  fica: number;
  jaEnviado: boolean;
  dinheiro: (v: number) => string;
  realizadoDe: (i: ItemPlanilhaJob) => Realizado | null;
  totais: (itens: ItemPlanilhaJob[]) => React.ReactNode;
  final: VersaoFinal;
}) {
  const [ver, setVer] = React.useState<VistaDaErrata>("final");
  const dif = Math.round((fica - hoje) * 100) / 100;
  const queSaem = new Map(saem.map((j) => [j.id, j]));
  const marcaDe = (i: ItemPlanilhaJob): Marca | null =>
    queSaem.has(i.id) ? "sai" : i.id.startsWith(PREFIXO_IMPORTADA) ? "nova" : null;
  const orc = (i: ItemPlanilhaJob): NumerosDaLinha => queSaem.get(i.id)?.orcado ?? { unitario: Number(i.valor_unitario_orcado ?? 0), quantidade: Number(i.quantidade_orcada ?? 0), diasMeses: Number(i.dias_meses_orcado ?? 0) };
  const plan = (i: ItemPlanilhaJob): NumerosDaLinha => queSaem.get(i.id)?.planejado ?? { unitario: Number(i.valor_unitario_planejado ?? 0), quantidade: Number(i.quantidade_planejada ?? 0), diasMeses: Number(i.dias_meses_planejado ?? 0) };
  const ficam = final.itens.filter((i) => !i.cancelada_em);
  const mostradas = ver === "final" ? ficam : final.itens.filter((i) => marcaDe(i));
  const somar = (is: ItemPlanilhaJob[], de: (i: ItemPlanilhaJob) => NumerosDaLinha) => somaDasLinhas(is.filter((i) => !i.cancelada_em).map(de));
  const realizado = (is: ItemPlanilhaJob[]) => is.reduce((s, i) => s + (realizadoDe(i)?.total ?? 0), 0);
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <Topo
        titulo="É assim que a planilha do job vai ficar"
        texto={
          <>
            Confira e clique em <b>Levar para a planilha</b>. As mudanças só são gravadas quando você confirmar a errata.
          </>
        }
      >
        <ChaveDasVisoes vista={ver} onChange={setVer} final={ficam.length} mudou={saem.length + adicionadas.length} />
        <span className="flex items-center gap-2 text-[13px]">
          <span className={cn("rounded-full border px-2.5 py-1 font-semibold", MARCA.sai.cor)}>{plural(saem.length, "sai", "saem")}</span>
          <span className={cn("rounded-full border px-2.5 py-1 font-semibold", MARCA.nova.cor)}>{plural(adicionadas.length, "nova", "novas")}</span>
        </span>
        <span className="ml-auto text-[13.5px]">
          Orçado: <span className="font-mono">{dinheiro(hoje)}</span>
          <ArrowRight className="mx-2 inline h-3.5 w-3.5 text-muted-foreground" />
          <b className="font-mono text-[16px]">{dinheiro(fica)}</b>
          <span className="ml-2 text-muted-foreground">{dif === 0 ? "(igual a hoje)" : `(${dinheiro(Math.abs(dif))} a ${dif > 0 ? "mais" : "menos"})`}</span>
        </span>
      </Topo>
      {jaEnviado && dif !== 0 && (
        <Aviso>
          <b>Este job já foi enviado para faturamento, e o valor precisa fechar igual ao de hoje.</b> Depois de levar para a planilha, use “Fechar saldo” para acertar a diferença.
        </Aviso>
      )}
      <div className="mx-6 mb-5 flex-none rounded-xl border border-border bg-white">
        <table className="w-full table-fixed border-separate border-spacing-0 text-sm" style={{ minWidth: larguraMinimaJob() }}>
          <ColunasJob />
          <thead className="sticky top-0 z-10 bg-white text-[10px] uppercase tracking-wider text-muted-foreground">
            <tr>
              <th colSpan={3} className="rounded-tl-xl border-b border-b-border bg-white" />
              <th colSpan={4} className={cn(FAIXA_ROTULO, ORCADO.faixa)}>ORÇADO</th>
              <th colSpan={4} className={cn(FAIXA_ROTULO, PLANEJADO.faixa)}>PLANEJADO</th>
              <th colSpan={4} className={cn(FAIXA_ROTULO, REALIZADO.faixa)}>REALIZADO</th>
            </tr>
            <tr>
              <th className={cn(CAB, "border-r border-r-border bg-[#faf9f7] text-left")}>Grupo · Item</th>
              <th className={cn(CAB, "border-r border-r-border bg-[#faf9f7] text-center")}>Tipo</th>
              <th className={cn(CAB, "bg-[#faf9f7] text-left")}>Mudança</th>
              <CabecalhoDoBloco b={ORCADO} />
              <CabecalhoDoBloco b={PLANEJADO} />
              <CabecalhoDoBloco b={REALIZADO} />
            </tr>
          </thead>
          <tbody>
            {mostradas.length === 0 && (
              <tr>
                <td colSpan={15} className="py-8 text-center text-[13px] text-muted-foreground">Nenhuma linha mudou. Volte e escolha o que sai ou o que entra.</td>
              </tr>
            )}
            {final.grupos.map((g) => {
              const is = mostradas.filter((i) => i.grupo_id === g.id);
              if (is.length === 0) return null;
              return (
                <React.Fragment key={g.id}>
                  <tr className="h-9">
                    <td colSpan={3} className={LINHA_GRUPO_NOME}><NomeDoGrupo nome={g.nome} n={is.length} /></td>
                    <td colSpan={3} className={ORCADO.grupoVazio} />
                    <td className={cn(NUM, "font-bold", ORCADO.grupoValor)}>{dinheiro(somar(is, orc))}</td>
                    <td colSpan={3} className={PLANEJADO.grupoVazio} />
                    <td className={cn(NUM, "font-bold", PLANEJADO.grupoValor)}>{dinheiro(somar(is, plan))}</td>
                    <td colSpan={3} className={REALIZADO.grupoVazio} />
                    <td className={cn(NUM, "font-bold", REALIZADO.grupoValor)}>{dinheiro(realizado(is))}</td>
                  </tr>
                  {is.map((i) => {
                    const m = marcaDe(i);
                    const r = realizadoDe(i);
                    const risca = m === "sai" ? "!bg-red-50 !text-red-800 line-through" : "";
                    const um = r && Math.abs(totalDaLinha(r) - r.total) < 0.01;
                    return (
                      <tr key={i.id} className={cn("h-[34px]", FIO)}>
                        <td className={cn("border-r border-r-[#f1f1f1] pl-6 pr-2.5 text-[13px]", i.linha_vermelha && "text-red-600", risca)}>
                          <span className="block truncate" title={i.item}>{curto(i.item)}</span>
                        </td>
                        <td className={cn("border-r border-r-[#f1f1f1] text-center", m === "sai" && "bg-red-50")}><Tipo t={i.tipo_custo} /></td>
                        <td className={cn("px-2.5", m === "sai" && "bg-red-50")}>
                          {m && <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[10.5px] font-semibold", MARCA[m].cor)}>{MARCA[m].rotulo}</span>}
                        </td>
                        <Celulas b={ORCADO} n={orc(i)} dinheiro={dinheiro} className={risca} />
                        <Celulas b={PLANEJADO} n={plan(i)} dinheiro={dinheiro} className={risca} />
                        <td className={cn(NUM, REALIZADO.celulaAbre)}>{um ? dinheiro(r.unitario) : "—"}</td>
                        <td className={cn(NUM, REALIZADO.celulaMeio)}>{um ? r.quantidade.toLocaleString("pt-BR") : "—"}</td>
                        <td className={cn(NUM, REALIZADO.celulaMeio)}>{um ? r.diasMeses.toLocaleString("pt-BR") : "—"}</td>
                        <td className={cn(NUM, "font-semibold", REALIZADO.celulaTotal)}>{r ? dinheiro(r.total) : "—"}</td>
                      </tr>
                    );
                  })}
                </React.Fragment>
              );
            })}
          </tbody>
          {ver === "final" && (
            <tfoot>
              <tr>
                <td colSpan={3} className={cn(LINHA_TOTAL_ROTULO, "rounded-bl-xl")}>Total da planilha</td>
                <td colSpan={3} className={ORCADO.subtotalVazio} />
                <td className={cn(NUM, "font-bold", ORCADO.subtotalValor)}>{dinheiro(somar(ficam, orc))}</td>
                <td colSpan={3} className={PLANEJADO.subtotalVazio} />
                <td className={cn(NUM, "font-bold", PLANEJADO.subtotalValor)}>{dinheiro(somar(ficam, plan))}</td>
                <td colSpan={3} className={REALIZADO.subtotalVazio} />
                <td className={cn(NUM, "rounded-br-xl font-bold", REALIZADO.subtotalValor)}>{dinheiro(realizado(ficam))}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {ver === "final" && <div className="mx-6 mb-6 flex-none">{totais(final.itens)}</div>}
    </div>
  );
}

function Aviso({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-6 mb-3 flex flex-none items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-[13px] leading-snug text-amber-950">
      <Lightbulb className="h-5 w-5 flex-none text-amber-600" />
      <p className="flex-1">{children}</p>
    </div>
  );
}
