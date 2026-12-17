/**
 * A Home do GP e do produtor (decisão 332): o que cada um tem de resolver nos
 * jobs dele, montado a partir do que o banco devolve.
 *
 * Módulo PURO. A leitura fica em `app/(app)/home/_producao/carregar.ts`.
 *
 * "Job da pessoa": ela é o GP ou o produtor responsável, emitiu ou enviou PP
 * nele, escreveu no chat ou tem a chave de enviar PP. Já a pendência é dela
 * quando responde pelo job ou quando a PP é dela: quem só comentou num job vê
 * o job, e não as PPs dos outros.
 *
 * Testes: node --import tsx --test lib/home/producao.test.ts
 */
import { situacaoDaVerba, verbaAguardaProducao, type JobStatus, type PPStatus, type TipoVerba } from "@/lib/types";
import type { PrestacaoDaVerba } from "@/lib/types";

export type PapelDaProducao = "gp" | "produtor";

export type TipoDePendencia =
  | "pp_rejeitada"
  | "pp_enviar"
  | "verba"
  | "versao"
  | "faturar"
  | "devolvido"
  | "encerrar"
  | "chat";

export interface ItemPendente {
  id: string;
  tipo: TipoDePendencia;
  titulo: string;
  detalhe: string;
  /** Null na versão de orçamento, que ainda não tem job. */
  jobId: string | null;
  /** "EXA-1041/26 Ativação de verão · CLIENTE". */
  contexto: string;
  valor: number | null;
  /** Há quantos dias espera; ordena a lista, do mais antigo ao mais novo. */
  dias: number;
  href: string;
}

export interface JobDaPessoa {
  id: string;
  codigo: string;
  nome: string;
  cliente: string;
  status: JobStatus;
  responsavelId: string | null;
  produtorId: string | null;
  inicio: string | null;
  fim: string | null;
  valorTotal: number;
  faturamentoPrevisto: number;
  faturamentoEnviado: boolean;
  motivoRejeicao: string | null;
  devolvidoEm: string | null;
  /** A pessoa tem a chave de enviar PP deste job (decisões 174, 282 e 319). */
  temChaveDePP: boolean;
}

export interface PPDoJob {
  id: string;
  codigo: string;
  jobId: string;
  status: PPStatus;
  valor: number;
  /** O fornecedor, ou "Verba de Produção, Fulano". */
  favorecido: string;
  emitidaPor: string | null;
  enviadaPor: string | null;
  responsavelDaVerba: string | null;
  criadaEm: string;
  prontaEm: string | null;
  prontaPor: string | null;
  motivoRejeicao: string | null;
  rejeitadaEm: string | null;
  pagoEm: string | null;
  ehVerba: boolean;
  tipoVerba: TipoVerba | null;
  prestacao: PrestacaoDaVerba | null;
}

export interface MensagemDoJob {
  id: string;
  jobId: string;
  escopo: "geral" | "pps";
  texto: string;
  autor: string;
  criadaEm: string;
}

export interface Etapa {
  quantidade: number;
  valor: number;
}

export interface CaminhoDasPPs {
  semEnviar: Etapa;
  noFinanceiro: Etapa;
  aPagar: Etapa & { proximo: string | null };
  pagasNoMes: Etapa;
}

export interface JobNaLista {
  id: string;
  codigo: string;
  nome: string;
  cliente: string;
  inicio: string | null;
  fim: string | null;
  pps: { semEnviar: number; noFinanceiro: number; aPagar: number };
}

export interface DadosDaProducao {
  hoje: string;
  jobs: JobNaLista[];
  andamento: { quantidade: number; valor: number };
  itens: ItemPendente[];
  pps: CaminhoDasPPs;
  orcamentosAbertos: number;
  ppsEmitidasNoMes: number;
  ferias: number;
}

/** O dia de Brasília de um `timestamptz`; a data pura passa direto. */
export function diaDe(iso: string): string {
  return iso.length === 10 ? iso : new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

export const diasEntre = (de: string, ate: string) => Math.round((Date.parse(ate) - Date.parse(de)) / 86_400_000);
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** "hoje", "ontem" ou "há 5 dias". */
export function ha(iso: string, hoje: string): string {
  const d = diasEntre(diaDe(iso), hoje);
  return d <= 0 ? "hoje" : d === 1 ? "ontem" : `há ${d} dias`;
}

const somar = (valores: number[]) => valores.reduce((s, v) => s + Math.round(v * 100), 0) / 100;
const contextoDo = (j: JobDaPessoa) => `${j.codigo} ${j.nome} · ${j.cliente}`;
const respondePelo = (j: JobDaPessoa, eu: string) => j.responsavelId === eu || j.produtorId === eu;

export function pendenciasDasPPs(a: {
  pps: PPDoJob[];
  jobs: Map<string, JobDaPessoa>;
  eu: string;
  papel: PapelDaProducao;
  hoje: string;
}): ItemPendente[] {
  const itens: ItemPendente[] = [];
  for (const pp of a.pps) {
    const job = a.jobs.get(pp.jobId);
    if (!job) continue;
    const ppMinha = pp.emitidaPor === a.eu || pp.enviadaPor === a.eu;
    const base = {
      jobId: job.id,
      contexto: contextoDo(job),
      valor: pp.valor,
      href: `/jobs/${job.id}?aba=pps`,
      titulo: `${pp.codigo} · ${pp.favorecido}`,
    };

    if (pp.status === "rejeitada" && (ppMinha || respondePelo(job, a.eu))) {
      const em = pp.rejeitadaEm ?? pp.criadaEm;
      itens.push({
        ...base,
        id: `rej-${pp.id}`,
        tipo: "pp_rejeitada",
        detalhe: pp.motivoRejeicao?.trim() ? `Motivo: ${pp.motivoRejeicao.trim()}` : `Devolvida ${ha(em, a.hoje)}, sem motivo`,
        dias: diasEntre(diaDe(em), a.hoje),
      });
    }

    if (pp.status === "gerada") {
      // Quem envia (o GP, ou quem tem a chave) vê a que já está pronta; quem
      // emitiu vê a sua até ela ficar pronta.
      const envia = (a.papel === "gp" && (ppMinha || respondePelo(job, a.eu))) || job.temChaveDePP;
      if (pp.prontaEm && envia) {
        itens.push({
          ...base,
          id: `env-${pp.id}`,
          tipo: "pp_enviar",
          detalhe: `Pronta ${ha(pp.prontaEm, a.hoje)}${pp.prontaPor ? `, por ${pp.prontaPor}` : ""}`,
          dias: diasEntre(diaDe(pp.prontaEm), a.hoje),
        });
      } else if (!pp.prontaEm && pp.emitidaPor === a.eu) {
        itens.push({
          ...base,
          id: `env-${pp.id}`,
          tipo: "pp_enviar",
          detalhe: `Gerada ${ha(pp.criadaEm, a.hoje)}, falta ${a.papel === "gp" || job.temChaveDePP ? "enviar ao financeiro" : "deixar pronta para o GP"}`,
          dias: diasEntre(diaDe(pp.criadaEm), a.hoje),
        });
      }
    }

    const situacao = situacaoDaVerba({
      verba_producao: pp.ehVerba,
      tipo_verba: pp.tipoVerba,
      status: pp.status,
      prestacao: pp.prestacao,
      devolucao: null,
    });
    if (verbaAguardaProducao(situacao) && (ppMinha || pp.responsavelDaVerba === a.eu || respondePelo(job, a.eu))) {
      const pago = pp.pagoEm ?? pp.criadaEm;
      const dias = diasEntre(diaDe(pago), a.hoje);
      itens.push({
        ...base,
        id: `verba-${pp.id}`,
        tipo: "verba",
        detalhe:
          situacao === "prestacao_reprovada"
            ? `Prestação reprovada: ${pp.prestacao?.motivo_reprovacao?.trim() || "sem motivo"}`
            : `Paga em ${dm(diaDe(pago))}, ${ha(pago, a.hoje)}`,
        dias,
      });
    }
  }
  return itens;
}

export function pendenciasDasVersoes(
  versoes: Array<{
    id: string;
    numero: number;
    enviadaAoCliente: boolean;
    atualizadaEm: string;
    orcamentoId: string;
    orcamento: string;
    projetoId: string;
    projeto: string;
  }>,
  hoje: string,
): ItemPendente[] {
  return versoes.map((v) => ({
    id: `ver-${v.id}`,
    tipo: "versao" as const,
    titulo: `Versão ${v.numero} · ${v.orcamento}`,
    detalhe: `${v.enviadaAoCliente ? "Com o cliente, atualizada" : "Em revisão, atualizada"} ${ha(v.atualizadaEm, hoje)}`,
    jobId: null,
    contexto: v.projeto,
    valor: null,
    dias: diasEntre(diaDe(v.atualizadaEm), hoje),
    href: `/orcamentos/${v.projetoId}/${v.orcamentoId}?v=${v.id}`,
  }));
}

/** O envio para faturamento e a devolução do financeiro são do GP do job. */
export function pendenciasDosJobs(a: {
  jobs: JobDaPessoa[];
  prontosParaEncerrar: Set<string>;
  eu: string;
  hoje: string;
}): ItemPendente[] {
  const itens: ItemPendente[] = [];
  for (const j of a.jobs) {
    if (j.responsavelId !== a.eu) continue;
    const fim = j.fim ?? j.inicio;
    const desdeOFim = fim ? diasEntre(fim, a.hoje) : 0;
    const prazo = !fim
      ? "Sem data de término"
      : desdeOFim > 0
        ? `Terminou ${ha(fim, a.hoje)}`
        : desdeOFim === 0
          ? "Termina hoje"
          : `Termina em ${dm(fim)}`;
    const base = { jobId: j.id, titulo: `${j.codigo} ${j.nome}`, contexto: j.cliente, href: `/jobs/${j.id}` };
    if (j.status === "rejeitado_financeiro") {
      itens.push({
        ...base,
        id: `dev-${j.id}`,
        tipo: "devolvido",
        detalhe: j.motivoRejeicao?.trim() ? `Motivo: ${j.motivoRejeicao.trim()}` : "Devolvido sem motivo",
        valor: j.valorTotal,
        dias: j.devolvidoEm ? diasEntre(diaDe(j.devolvidoEm), a.hoje) : 0,
      });
    }
    // A régua de `/jobs?filtro=faturamento_pendente` (decisão 105).
    if (["aberto", "em_producao", "encerrado"].includes(j.status) && j.faturamentoPrevisto > 0.004 && !j.faturamentoEnviado) {
      itens.push({ ...base, id: `fat-${j.id}`, tipo: "faturar", detalhe: prazo, valor: j.faturamentoPrevisto, dias: desdeOFim });
    }
    if (a.prontosParaEncerrar.has(j.id)) {
      itens.push({ ...base, id: `enc-${j.id}`, tipo: "encerrar", detalhe: `Sem pendência de produção. ${prazo}`, valor: null, dias: desdeOFim });
    }
  }
  return itens;
}

/** As mensagens que chegaram de outra pessoa depois da última leitura de cada
 *  chat do job (o geral e o de PPs), como o selo da página do job conta. */
export function mensagensNovas(a: {
  mensagens: MensagemDoJob[];
  leituras: Array<{ jobId: string; escopo: string; lidaAte: string }>;
  jobs: Map<string, JobDaPessoa>;
  hoje: string;
}): ItemPendente[] {
  const lida = new Map(a.leituras.map((l) => [`${l.jobId}|${l.escopo}`, Date.parse(l.lidaAte)]));
  return a.mensagens.flatMap((m) => {
    const job = a.jobs.get(m.jobId);
    if (!job || Date.parse(m.criadaEm) <= (lida.get(`${m.jobId}|${m.escopo}`) ?? -Infinity)) return [];
    const quando = ha(m.criadaEm, a.hoje);
    const hora = new Date(m.criadaEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
    return [
      {
        id: `msg-${m.id}`,
        tipo: "chat" as const,
        titulo: `${m.autor}: ${m.texto.replace(/\s+/g, " ").trim().slice(0, 280)}`,
        detalhe: `${quando.charAt(0).toUpperCase()}${quando.slice(1)}, ${hora}${m.escopo === "pps" ? " · chat de PPs" : ""}`,
        jobId: job.id,
        contexto: contextoDo(job),
        valor: null,
        dias: diasEntre(diaDe(m.criadaEm), a.hoje),
        href: `/jobs/${job.id}?aba=${m.escopo === "pps" ? "pps" : "chat"}`,
      },
    ];
  });
}

/** Onde estão as PPs dos jobs da pessoa, emitidas por ela ou não. */
export function caminhoDasPPs(a: {
  pps: PPDoJob[];
  parcelasAPagar: Array<{ ppId: string; valor: number; data: string | null }>;
  hoje: string;
}): CaminhoDasPPs {
  const etapa = (f: (p: PPDoJob) => boolean): Etapa => {
    const lista = a.pps.filter(f);
    return { quantidade: lista.length, valor: somar(lista.map((p) => p.valor)) };
  };
  const datas = a.parcelasAPagar.map((p) => p.data).filter((d): d is string => d !== null && d >= a.hoje).sort();
  return {
    semEnviar: etapa((p) => p.status === "gerada"),
    noFinanceiro: etapa((p) => p.status === "em_avaliacao"),
    aPagar: {
      quantidade: new Set(a.parcelasAPagar.map((p) => p.ppId)).size,
      valor: somar(a.parcelasAPagar.map((p) => p.valor)),
      proximo: datas[0] ?? null,
    },
    pagasNoMes: etapa((p) => p.status === "pago" && p.pagoEm !== null && p.pagoEm.slice(0, 7) === a.hoje.slice(0, 7)),
  };
}

/** Os jobs vivos da pessoa, com as PPs em curso de cada um. */
export function jobsNaLista(jobs: JobDaPessoa[], pps: PPDoJob[]): JobNaLista[] {
  const porJob = new Map<string, JobNaLista["pps"]>();
  for (const p of pps) {
    const c = porJob.get(p.jobId) ?? { semEnviar: 0, noFinanceiro: 0, aPagar: 0 };
    if (p.status === "gerada") c.semEnviar++;
    else if (p.status === "em_avaliacao") c.noFinanceiro++;
    else if (p.status === "aprovada") c.aPagar++;
    porJob.set(p.jobId, c);
  }
  return jobs
    .filter((j) => ["aberto", "em_producao", "aguardando_abertura", "rejeitado_financeiro"].includes(j.status))
    .map((j) => ({
      id: j.id,
      codigo: j.codigo,
      nome: j.nome,
      cliente: j.cliente,
      inicio: j.inicio,
      fim: j.fim,
      pps: porJob.get(j.id) ?? { semEnviar: 0, noFinanceiro: 0, aPagar: 0 },
    }));
}

export type AbaDosJobs = "agora" | "proximos" | "passados";

/** Em que aba o job cai. Sem data nenhuma, fica em "Acontecendo". */
export function abaDoJob(j: Pick<JobNaLista, "inicio" | "fim">, hoje: string): AbaDosJobs {
  const inicio = j.inicio ?? j.fim;
  const fim = j.fim ?? j.inicio;
  if (!inicio || !fim) return "agora";
  if (fim < hoje) return "passados";
  return inicio > hoje ? "proximos" : "agora";
}
