"use server";

/**
 * Envio em lote para faturamento pela lista de Jobs (decisão 188, entrega 1).
 *
 * A produção marca jobs de um mesmo cliente e de uma mesma empresa e monta
 * as notas que o cliente pediu. Cada job continua com o seu envio — o mesmo
 * do envio pela página do job, com a MESMA conferência
 * (`conferirEnvioDoJob`): status, saves, revisão da abertura, errata
 * pronta, mês e o valor relido do banco. O lote acrescenta o rastro entre as
 * notas do cliente e os jobs (`envios_faturamento_lote*`).
 *
 * Duas portas:
 *   - `carregarEnvioEmLote`: ao abrir o pop-up, relê os jobs marcados e diz
 *     o valor de cada um (o do mês, no mensal), os contatos, os portais e o
 *     motivo dos que não podem ir agora;
 *   - `enviarLoteParaFaturamento`: confere tudo de novo, refaz o rateio com
 *     os valores relidos e grava numa transação (`enviar_lote_para_faturamento`).
 */

import { revalidatePath } from "next/cache";
import { modeloDoOrcamentoEmbutido } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import { checarPermissao } from "@/lib/permissoes-server";
import { contatosDeCobrancaPorJob } from "@/lib/data/contatos-cobranca";
import { lerFaturamentoPorMesDoJob } from "@/lib/data/faturamento-mensal";
import { mesesEnviadosDoJob } from "@/lib/data/envio-faturamento";
import { nomeDoMes } from "@/lib/calculos/meses-trimestre";
import { cnpjsDoCliente, type CnpjDoCliente, type OutroCnpjLido } from "@/lib/clientes/cnpjs";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import {
  MANUAL,
  PROPORCIONAL,
  centavos,
  parcelasDaParte,
  ratearNotas,
  type NotaParaCopiar,
} from "@/lib/calculos/envio-em-lote";
import { conferirEnvioDoJob } from "@/lib/faturamento/conferir-envio-do-job";
import { SELECT_PARAMETROS_DO_JOB, comParametrosDoJob } from "@/lib/data/parametros-do-job";
import { envioEmLoteSchema, type EnvioEmLoteInput } from "@/lib/validations/envio-faturamento-lote";

export interface JobDoLote {
  id: string;
  codigo: string;
  nome: string;
  /** O valor a faturar, relido: o do mês no mensal. */
  valor: number;
  /** O mês do envio (Fee e Always On), com a posição dele no orçamento. */
  mes: { iso: string; nome: string; ordem: number; total: number } | null;
}

export interface DadosDoLote {
  cliente: {
    id: string;
    nome: string;
    cnpj: string | null;
    /** O principal e os outros, para a nota sair em outro (decisão 362). */
    cnpjs: CnpjDoCliente[];
  };
  empresa: { id: string; nome: string };
  /** O mês dos mensais do lote; nulo sem mensal. */
  mes: string | null;
  jobs: JobDoLote[];
  /** Os marcados que não podem ir agora, com o motivo. */
  foraDoLote: Array<{ id: string; codigo: string; motivo: string }>;
  /** Vencimento sugerido: a data prevista de faturamento mais cedo que ainda não passou. */
  vencimentoSugerido: string;
  contatos: Array<{ nome: string; numero: string; email: string; deJobs: string[] }>;
  portais: Array<{ id: string; nome: string; url: string }>;
  /** Os envios já feitos para o cliente, do mais recente ao mais antigo:
   *  a origem do "Copiar de um envio anterior" e do "Repetir" (entrega 3). */
  anteriores: EnvioAnterior[];
}

/**
 * Um envio já feito para o cliente: um lote, ou o envio de um job só que
 * tem notas (decisão 123). O pop-up copia as notas dele.
 */
export interface EnvioAnterior {
  /** "lote:<id>" ou "envio:<id>". */
  id: string;
  /** O mês do envio no mensal (Fee e Always On); nulo nos outros. */
  mes: string | null;
  enviadoEm: string;
  por: string | null;
  jobs: Array<{ id: string; codigo: string; nome: string }>;
  notas: NotaParaCopiar[];
}

/** Quantos envios anteriores o pop-up oferece. */
const LIMITE_DE_ANTERIORES = 12;

/**
 * Os envios já feitos para o cliente: os lotes, com as notas e o rateio de
 * cada uma, e os envios de um job só que têm notas (a nota é toda do job).
 * Do mais recente ao mais antigo. Só lê.
 */
async function lerEnviosAnteriores(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
  cliente: { id: string; nome: string },
): Promise<EnvioAnterior[]> {
  const [lotesRes, enviosRes] = await Promise.all([
    supabase
      .from("envios_faturamento_lote")
      .select(
        "id, mes, enviado_em, autor:profiles!envios_faturamento_lote_enviado_por_fkey(nome), " +
          "envios:jobs_envio_faturamento!jobs_envio_faturamento_lote_id_fkey(job:jobs!jobs_envio_faturamento_job_id_fkey(id, codigo, nome)), " +
          "notas:envios_faturamento_lote_notas!envios_faturamento_lote_notas_lote_id_fkey(ordem, tomador_nome, cnpj, tomador_exterior, valor, descritivo, rateio, " +
          "partes:jobs_envio_faturamento_notas!jobs_envio_faturamento_notas_lote_nota_id_fkey(job_id))",
      )
      .eq("tenant_id", tenantId)
      .eq("cliente_id", cliente.id)
      .order("enviado_em", { ascending: false })
      .limit(LIMITE_DE_ANTERIORES)
      .returns<
        Array<{
          id: string;
          mes: string | null;
          enviado_em: string;
          autor: { nome: string | null } | null;
          envios: Array<{ job: { id: string; codigo: string; nome: string } | null }>;
          notas: Array<{
            ordem: number;
            tomador_nome: string;
            cnpj: string | null;
            tomador_exterior: boolean;
            valor: number | string;
            descritivo: string | null;
            rateio: string;
            partes: Array<{ job_id: string }>;
          }>;
        }>
      >(),
    supabase
      .from("jobs_envio_faturamento")
      .select(
        "id, mes, enviado_em, enviado_por, " +
          "job:jobs!jobs_envio_faturamento_job_id_fkey!inner(id, codigo, nome, cliente_id), " +
          "notas:jobs_envio_faturamento_notas!jobs_envio_faturamento_notas_envio_id_fkey(id, ordem, cnpj, tomador_exterior, descritivo), " +
          "parcelas:jobs_envio_faturamento_parcelas!jobs_envio_faturamento_parcelas_envio_id_fkey(nota_id, valor)",
      )
      .eq("tenant_id", tenantId)
      .is("lote_id", null)
      .eq("job.cliente_id", cliente.id)
      .not("enviado_em", "is", null)
      .is("rejeitado_em", null) // ADR 295: envio rejeitado não aparece na lista de anteriores do lote
      .order("enviado_em", { ascending: false })
      .limit(LIMITE_DE_ANTERIORES)
      .returns<
        Array<{
          id: string;
          mes: string | null;
          enviado_em: string;
          enviado_por: string | null;
          job: { id: string; codigo: string; nome: string };
          notas: Array<{ id: string; ordem: number; cnpj: string | null; tomador_exterior: boolean; descritivo: string | null }>;
          parcelas: Array<{ nota_id: string | null; valor: number | string }>;
        }>
      >(),
  ]);
  if (lotesRes.error) console.error("[jobs.lote.anteriores.lotes]", lotesRes.error.message);
  if (enviosRes.error) console.error("[jobs.lote.anteriores.envios]", enviosRes.error.message);

  const lotes: EnvioAnterior[] = (lotesRes.data ?? []).map((l) => ({
    id: `lote:${l.id}`,
    mes: l.mes,
    enviadoEm: l.enviado_em,
    por: l.autor?.nome ?? null,
    jobs: l.envios.flatMap((e) => (e.job ? [e.job] : [])).sort((a, b) => a.codigo.localeCompare(b.codigo)),
    notas: [...l.notas]
      .sort((a, b) => a.ordem - b.ordem)
      .map((n) => ({
        tomador: n.tomador_nome,
        cnpj: n.cnpj,
        exterior: n.tomador_exterior,
        valor: Number(n.valor),
        descritivo: n.descritivo ?? "",
        // "Só o job" é a nota de uma parte só; a dividida à mão volta como
        // "manual" e o pop-up a passa para Proporcional.
        modo:
          n.rateio === "job" && n.partes.length === 1
            ? n.partes[0].job_id
            : n.rateio === "manual"
              ? MANUAL
              : PROPORCIONAL,
      })),
  }));

  // O envio de um job só: o autor vem de `auth.users`, sem embed; o nome
  // sai de `profiles` numa leitura à parte.
  const envios = (enviosRes.data ?? []).filter((e) => e.notas.length > 0);
  const idsAutores = [...new Set(envios.map((e) => e.enviado_por).filter((x): x is string => Boolean(x)))];
  const nomes = new Map<string, string>();
  if (idsAutores.length > 0) {
    const { data } = await supabase.from("profiles").select("id, nome").in("id", idsAutores).returns<{ id: string; nome: string | null }[]>();
    for (const p of data ?? []) if (p.nome) nomes.set(p.id, p.nome);
  }
  const deUmJob: EnvioAnterior[] = envios.map((e) => ({
    id: `envio:${e.id}`,
    mes: e.mes,
    enviadoEm: e.enviado_em,
    por: e.enviado_por ? (nomes.get(e.enviado_por) ?? null) : null,
    jobs: [{ id: e.job.id, codigo: e.job.codigo, nome: e.job.nome }],
    notas: [...e.notas]
      .sort((a, b) => a.ordem - b.ordem)
      .map((n) => ({
        tomador: cliente.nome,
        cnpj: n.cnpj,
        exterior: n.tomador_exterior,
        valor: e.parcelas.filter((p) => p.nota_id === n.id).reduce((s, p) => s + Number(p.valor), 0),
        descritivo: n.descritivo ?? "",
        modo: e.job.id,
      }))
      .filter((n) => n.valor > 0),
  }));

  return [...lotes, ...deUmJob]
    .filter((e) => e.notas.length > 0)
    .sort((a, b) => b.enviadoEm.localeCompare(a.enviadoEm))
    .slice(0, LIMITE_DE_ANTERIORES);
}

export type CarregarLoteResult = { ok: true; dados: DadosDoLote } | { ok: false; message: string };

interface JobLido {
  id: string;
  codigo: string;
  nome: string;
  status: string;
  empresa_id: string | null;
  data_prevista_faturamento: string | null;
  versao_orcamento_aprovada_id: string;
  /** O cliente do job (decisão 215): o do orçamento dele. */
  cliente_id: string;
  cliente: {
    nome_fantasia: string | null;
    razao_social: string | null;
    cnpj: string | null;
    outros_cnpjs: OutroCnpjLido[];
  } | null;
  empresa: { nome_fantasia: string | null; razao_social: string | null } | null;
  orcamento: { planilha_midia: string | null; categoria: { modelo_planilha: string } | null } | null;
  versao: { percentual_honorarios: number | string; percentual_imposto: number | string } | null;
}

/**
 * O próximo mês a enviar de um job mensal (Fee e Always On): o primeiro mês
 * do orçamento com faturamento e sem envio. `null` quando não há.
 *
 * Decisão 265: o mês que o financeiro já faturou pelo Novo faturamento está
 * fechado como o mês enviado — `mesesEnviadosDoJob` devolve os dois.
 */
async function proximoMesDoJob(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
  j: JobLido,
): Promise<{ iso: string; ordem: number; total: number } | null | "erro"> {
  const [porMes, mesesFechados] = await Promise.all([
    lerFaturamentoPorMesDoJob(supabase, {
      tenantId,
      jobId: j.id,
      versaoAprovadaId: j.versao_orcamento_aprovada_id,
      percentualHonorarios: Number(j.versao?.percentual_honorarios ?? 0),
      percentualImposto: Number(j.versao?.percentual_imposto ?? 0),
      contar: [],
    }),
    // Sem saber o que já fechou, o job fica fora do lote (o "erro" de antes).
    mesesEnviadosDoJob(supabase, j.id, tenantId).catch((e: Error) => {
      console.error("[jobs.lote.meses_enviados]", e.message);
      return null;
    }),
  ]);
  if (!porMes || mesesFechados === null) return "erro";
  const enviados = new Set([...mesesFechados].map((m) => m.slice(0, 10)));
  const i = porMes.findIndex((m) => m.faturamento > 0.004 && !enviados.has(m.mes.slice(0, 10)));
  if (i < 0) return null;
  return { iso: porMes[i].mes.slice(0, 10), ordem: i + 1, total: porMes.length };
}

async function lerJobs(supabase: ReturnType<typeof createClient>, tenantId: string, ids: string[]) {
  const res = await supabase
    .from("jobs")
    .select(
      "id, codigo, nome, status, empresa_id, data_prevista_faturamento, versao_orcamento_aprovada_id, " +
        "cliente_id, cliente:clientes!jobs_cliente_id_fkey(nome_fantasia, razao_social, cnpj, outros_cnpjs:cliente_cnpjs(cnpj, nome, ativo)), " +
        "empresa:empresas(nome_fantasia, razao_social), " +
        "orcamento:orcamentos(planilha_midia, categoria:categorias_dominio!categoria_id(modelo_planilha)), " +
        "versao:versoes_orcamento!versao_orcamento_aprovada_id(percentual_honorarios, percentual_imposto), " +
        // Os parâmetros do job, quando o financeiro os alterou (decisão 224).
        SELECT_PARAMETROS_DO_JOB,
    )
    .in("id", ids)
    .eq("tenant_id", tenantId)
    .returns<Array<JobLido & { parametros?: unknown }>>();
  return {
    ...res,
    data: res.data
      ? res.data.map(({ parametros, ...j }) => ({
          ...j,
          versao: comParametrosDoJob(j.versao, parametros as any),
        }))
      : null,
  };
}

/** Mesmo cliente e mesma empresa — a regra do lote (Tiago, 19/10/2026). */
function conferirClienteEEmpresa(jobs: JobLido[]): string | null {
  const clientes = new Set(jobs.map((j) => j.cliente_id ?? ""));
  const empresas = new Set(jobs.map((j) => j.empresa_id ?? ""));
  if (clientes.size !== 1 || clientes.has("")) return "O envio em lote é de jobs de um mesmo cliente.";
  if (empresas.size !== 1 || empresas.has("")) return "O envio em lote é de jobs de uma mesma empresa.";
  return null;
}

/**
 * Relê os jobs marcados na lista e monta o pop-up do lote. Não grava nada.
 */
export async function carregarEnvioEmLote(jobIds: string[]): Promise<CarregarLoteResult> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "jobs.enviar_faturamento");
  if (!gate.ok) return { ok: false, message: gate.message };

  const ids = [...new Set(jobIds)].slice(0, 60);
  if (ids.length === 0) return { ok: false, message: "Marque os jobs do envio." };

  const tenantId = session.activeTenant.id;
  const supabase = createClient();
  const { data: lidos, error } = await lerJobs(supabase, tenantId, ids);
  if (error || !lidos || lidos.length === 0) {
    if (error) console.error("[jobs.lote.carregar]", error.message);
    return { ok: false, message: "Não foi possível ler os jobs marcados. Tente de novo." };
  }
  const recusa = conferirClienteEEmpresa(lidos);
  if (recusa) return { ok: false, message: recusa };

  const ordem = new Map(ids.map((id, i) => [id, i]));
  const jobs = [...lidos].sort((a, b) => (ordem.get(a.id) ?? 0) - (ordem.get(b.id) ?? 0));
  const foraDoLote: DadosDoLote["foraDoLote"] = [];

  // Mídia Off fica fora: o envio dela tem a trava da veiculação do mês
  // (decisão 167), só pela página do job.
  const modelo = (j: JobLido) => modeloDoOrcamentoEmbutido(j.orcamento) ?? null;
  const candidatos = jobs.filter((j) => {
    if (modelo(j) === "midia_off") {
      foraDoLote.push({
        id: j.id,
        codigo: j.codigo,
        motivo: "Mídia Off é enviada mês a mês pela página do job.",
      });
      return false;
    }
    return true;
  });

  // O mês do lote: o próximo mês a enviar dos mensais. Mensal que está em
  // outro mês fica fora — o lote é de um mês só.
  const mensais = candidatos.filter((j) => modelo(j) === "mensal");
  const proximos = await Promise.all(mensais.map((j) => proximoMesDoJob(supabase, tenantId, j)));
  const proximoDe = new Map<string, { iso: string; ordem: number; total: number }>();
  mensais.forEach((j, i) => {
    const p = proximos[i];
    if (p === "erro") {
      foraDoLote.push({ id: j.id, codigo: j.codigo, motivo: "Não foi possível ler os meses do job. Tente de novo." });
    } else if (p === null) {
      // Decisão 265: o mês faturado pelo financeiro também fecha.
      foraDoLote.push({
        id: j.id,
        codigo: j.codigo,
        motivo: "Todos os meses com faturamento já foram enviados ou faturados pelo financeiro.",
      });
    } else {
      proximoDe.set(j.id, p);
    }
  });
  const mesDoLote = [...proximoDe.values()].map((p) => p.iso).sort()[0] ?? null;

  const aConferir = candidatos.filter((j) => {
    if (modelo(j) !== "mensal") return true;
    const p = proximoDe.get(j.id);
    if (!p) return false;
    if (p.iso !== mesDoLote) {
      foraDoLote.push({
        id: j.id,
        codigo: j.codigo,
        motivo: `O mês a enviar dele é ${nomeDoMes(p.iso)}; o lote vai com ${nomeDoMes(mesDoLote!)}.`,
      });
      return false;
    }
    return true;
  });

  const cli = jobs[0].cliente;
  const nomeDoCliente = cli?.nome_fantasia ?? cli?.razao_social ?? "Cliente";
  const cliente = {
    id: jobs[0].cliente_id,
    nome: nomeDoCliente,
    cnpj: cli?.cnpj ? cli.cnpj.replace(/\D/g, "") : null,
    cnpjs: cnpjsDoCliente({ nome: nomeDoCliente, cnpj: cli?.cnpj ?? null }, cli?.outros_cnpjs ?? []),
  };

  // A conferência de cada job, a mesma do envio pela página do job; e os
  // envios anteriores do cliente, para copiar as notas (entrega 3).
  const [conferencias, contatosPorJob, portaisRes, anteriores] = await Promise.all([
    Promise.all(
      aConferir.map((j) =>
        conferirEnvioDoJob(supabase, {
          tenantId,
          jobId: j.id,
          mes: modelo(j) === "mensal" ? mesDoLote : null,
        }),
      ),
    ),
    contatosDeCobrancaPorJob(
      aConferir.map((j) => j.id),
      tenantId,
    ),
    supabase
      .from("cliente_portais")
      .select("id, nome, url")
      .eq("tenant_id", tenantId)
      .eq("cliente_id", jobs[0].cliente_id)
      .eq("ativo", true)
      .order("nome")
      .returns<{ id: string; nome: string; url: string }[]>(),
    lerEnviosAnteriores(supabase, tenantId, cliente),
  ]);

  const doLote: JobDoLote[] = [];
  aConferir.forEach((j, i) => {
    const c = conferencias[i];
    if (!c.ok) {
      foraDoLote.push({ id: j.id, codigo: j.codigo, motivo: c.message });
      return;
    }
    const p = proximoDe.get(j.id);
    doLote.push({
      id: j.id,
      codigo: j.codigo,
      nome: j.nome,
      valor: c.valor,
      mes: c.mes && p ? { iso: c.mes, nome: nomeDoMes(c.mes), ordem: p.ordem, total: p.total } : null,
    });
  });

  // Contatos de cobrança dos jobs, sem repetir e-mail: a lista vale para
  // todos os jobs do lote.
  const porEmail = new Map<string, DadosDoLote["contatos"][number]>();
  for (const j of doLote) {
    for (const c of contatosPorJob.get(j.id) ?? []) {
      const chave = c.email.trim().toLowerCase();
      if (!chave) continue;
      const atual = porEmail.get(chave);
      if (atual) atual.deJobs.push(j.codigo);
      else porEmail.set(chave, { nome: c.nome, numero: c.numero, email: c.email, deJobs: [j.codigo] });
    }
  }

  const hoje = hojeEmSaoPauloIso();
  const vencimentoSugerido =
    jobs
      .filter((j) => doLote.some((d) => d.id === j.id))
      .map((j) => j.data_prevista_faturamento ?? "")
      .filter((d) => d >= hoje)
      .sort()[0] ?? "";

  const emp = jobs[0].empresa;
  return {
    ok: true,
    dados: {
      cliente,
      empresa: { id: jobs[0].empresa_id!, nome: emp?.nome_fantasia ?? emp?.razao_social ?? "Empresa" },
      mes: doLote.some((j) => j.mes) ? mesDoLote : null,
      jobs: doLote,
      foraDoLote,
      vencimentoSugerido,
      contatos: [...porEmail.values()],
      portais: portaisRes.data ?? [],
      anteriores,
    },
  };
}

export type EnviarLoteResult = { ok: true; loteId: string; qtdJobs: number; qtdNotas: number } | { ok: false; message: string };

/**
 * Envia o lote. Confere de novo cada job (o estado pode ter mudado desde
 * que o pop-up abriu), refaz o rateio com os valores relidos e grava tudo
 * numa transação: ou vão todos os jobs, ou nenhum.
 */
export async function enviarLoteParaFaturamento(input: EnvioEmLoteInput): Promise<EnviarLoteResult> {
  const session = await requireSession();
  const gate = await checarPermissao(session, "jobs.enviar_faturamento");
  if (!gate.ok) return { ok: false, message: gate.message };

  const parsed = envioEmLoteSchema.safeParse(input);
  if (!parsed.success) {
    const primeira = parsed.error.issues[0];
    return { ok: false, message: primeira?.message ?? "Confira os campos do envio." };
  }
  const dados = parsed.data;
  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  const ids = [...new Set(dados.jobs.map((j) => j.job_id))];
  const { data: lidos, error } = await lerJobs(supabase, tenantId, ids);
  if (error || !lidos || lidos.length !== ids.length) {
    if (error) console.error("[jobs.lote.enviar.ler]", error.message);
    return { ok: false, message: "Não foi possível ler os jobs do envio. Tente de novo." };
  }
  const recusa = conferirClienteEEmpresa(lidos);
  if (recusa) return { ok: false, message: recusa };
  const modelo = (j: JobLido) => modeloDoOrcamentoEmbutido(j.orcamento) ?? null;
  const midia = lidos.find((j) => modelo(j) === "midia_off");
  if (midia) return { ok: false, message: `${midia.codigo}: Mídia Off é enviada mês a mês pela página do job.` };
  const temMensal = lidos.some((j) => modelo(j) === "mensal");
  if (temMensal && !dados.mes) return { ok: false, message: "Informe o mês dos jobs mensais." };

  // A mesma conferência do envio de um job, para cada job.
  const [conferencias, contatosAntes] = await Promise.all([
    Promise.all(
      lidos.map((j) =>
        conferirEnvioDoJob(supabase, { tenantId, jobId: j.id, mes: modelo(j) === "mensal" ? dados.mes : null }),
      ),
    ),
    contatosDeCobrancaPorJob(ids, tenantId),
  ]);
  for (let i = 0; i < lidos.length; i++) {
    const c = conferencias[i];
    if (c.ok) continue;
    if (c.auditoria) {
      await logAuditEvent({
        acao: "acao_negada",
        tenantId,
        entidadeTipo: "job",
        entidadeId: lidos[i].id,
        metadata: {
          acao_tentada: "job.enviado_faturamento",
          origem: "envio_em_lote",
          motivo: c.auditoria.motivo,
          ...(c.auditoria.detalhes ?? {}),
        },
      });
    }
    return { ok: false, message: `${lidos[i].codigo}: ${c.message}` };
  }
  const valorDe = new Map<string, { valor: number; valorSave: number | null; mes: string | null }>();
  lidos.forEach((j, i) => {
    const c = conferencias[i];
    if (c.ok) valorDe.set(j.id, { valor: c.valor, valorSave: c.valorSave, mes: c.mes });
  });

  // O rateio, refeito com os valores relidos. "Só o job" e a divisão à mão
  // só valem para jobs do lote.
  const notas = dados.notas.map((n, i) => ({ ...n, id: `n${i + 1}` }));
  for (const [i, n] of notas.entries()) {
    if (n.rateio !== PROPORCIONAL && n.rateio !== MANUAL && !valorDe.has(n.rateio)) {
      return { ok: false, message: `A nota ${i + 1} aponta para um job que não está no lote.` };
    }
    if (n.rateio === MANUAL) {
      const soma = Object.entries(n.manual ?? {}).reduce(
        (s, [jid, v]) => s + (valorDe.has(jid) ? centavos(v) : 0),
        0,
      );
      if (soma !== centavos(n.valor)) {
        return { ok: false, message: `A divisão à mão da nota ${i + 1} não fecha com o valor dela.` };
      }
    }
  }
  // Decisão 263: as parcelas de cada nota fecham com o valor dela (como no envio de um job).
  for (const [i, n] of notas.entries()) {
    if (n.parcelas && n.parcelas.reduce((s, x) => s + centavos(x.valor), 0) !== centavos(n.valor)) {
      return { ok: false, message: `As parcelas da nota ${i + 1} não fecham com o valor dela.` };
    }
    if (!n.parcelas && !dados.vencimento) return { ok: false, message: `Informe o vencimento da nota ${i + 1}.` };
    if (n.jobs_da_nota && n.jobs_da_nota.some((jid) => !valorDe.has(jid))) {
      return { ok: false, message: `A nota ${i + 1} aponta para um job que não está no lote.` };
    }
  }
  const jobsParaRatear = lidos.map((j) => ({ id: j.id, valor: valorDe.get(j.id)!.valor }));
  const partes = ratearNotas(
    notas.map((n) => ({ id: n.id, valor: n.valor, modo: n.rateio, manual: n.manual, jobs: n.jobs_da_nota })),
    jobsParaRatear,
  );
  for (const [i, n] of notas.entries()) {
    const soma = Object.values(partes[n.id]).reduce((s, x) => s + x, 0);
    if (soma !== centavos(n.valor)) {
      return { ok: false, message: `A nota ${i + 1} não fecha com as partes dos jobs. Confira o rateio.` };
    }
  }
  for (const j of lidos) {
    const noJob = notas.reduce((s, n) => s + (partes[n.id][j.id] ?? 0), 0);
    const devido = centavos(valorDe.get(j.id)!.valor);
    if (noJob !== devido) {
      const d = (Math.abs(devido - noJob) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
      return {
        ok: false,
        message: noJob < devido ? `Faltam ${d} do ${j.codigo} nas notas.` : `Sobram ${d} no ${j.codigo}.`,
      };
    }
  }

  // O portal precisa ser do cliente do lote; a URL fica guardada, como no
  // envio de um job.
  const clienteId = lidos[0].cliente_id;
  let portalUrl: string | null = null;
  if (dados.portal_id) {
    const { data: portal } = await supabase
      .from("cliente_portais")
      .select("id, url, cliente_id")
      .eq("id", dados.portal_id)
      .eq("tenant_id", tenantId)
      .maybeSingle<{ id: string; url: string; cliente_id: string }>();
    if (!portal || portal.cliente_id !== clienteId) {
      return { ok: false, message: "Portal inválido para este cliente." };
    }
    portalUrl = portal.url;
  }

  const poDe = new Map(dados.jobs.map((j) => [j.job_id, j.numero_po]));
  const payload = {
    tenant_id: tenantId,
    cliente_id: clienteId,
    empresa_id: lidos[0].empresa_id,
    mes: temMensal ? dados.mes : null,
    observacao: dados.observacao,
    portal_id: dados.portal_id,
    portal_url: portalUrl,
    enviado_por: session.profile.id,
    notas: notas.map((n) => ({
      tomador_nome: n.tomador_nome,
      cnpj: n.cnpj,
      tomador_exterior: n.tomador_exterior,
      valor: n.valor,
      cnae_sugerido: n.cnae_sugerido ?? dados.cnae_sugerido,
      descritivo: n.descritivo,
      rateio: n.rateio === PROPORCIONAL ? "proporcional" : n.rateio === MANUAL ? "manual" : "job",
    })),
    jobs: lidos.map((j) => {
      const v = valorDe.get(j.id)!;
      return {
        job_id: j.id,
        valor_faturado: v.valor,
        valor_save: v.valorSave,
        mes: v.mes,
        numero_po: poDe.get(j.id) ?? null,
        portal_id: dados.portal_id,
        portal_url: portalUrl,
        enviado_por: session.profile.id,
        contatos: dados.contatos,
        notas: notas
          .map((n, i) => ({ n, i }))
          .filter(({ n }) => (partes[n.id][j.id] ?? 0) > 0)
          .map(({ n, i }) => ({
            lote_nota_ordem: i + 1,
            cnpj: n.cnpj,
            tomador_exterior: n.tomador_exterior,
            cnae_sugerido: n.cnae_sugerido ?? dados.cnae_sugerido,
            descritivo: n.descritivo,
            parcelas: n.parcelas
              ? partesNasParcelas(partes[n.id][j.id], n.parcelas)
              : parcelasDaParte(partes[n.id][j.id], dados.parcelas, dados.vencimento ?? ""),
          })),
      };
    }),
  };

  const { data: loteId, error: rpcErr } = await supabase.rpc("enviar_lote_para_faturamento", { payload });
  if (rpcErr || !loteId) {
    console.error("[jobs.lote.enviar]", rpcErr?.message);
    if (rpcErr?.message.includes("uniq_envio_faturamento_job")) {
      return { ok: false, message: "Um dos jobs já foi enviado para faturamento enquanto o pop-up estava aberto." };
    }
    const legivel = rpcErr?.message && /^[A-ZÀ-Ú]/.test(rpcErr.message) ? rpcErr.message : null;
    return {
      ok: false,
      message: legivel ?? "Não foi possível enviar o lote para faturamento. Nada foi gravado — tente de novo.",
    };
  }

  // Auditoria: o envio de cada job (a trilha do job segue completa) e o
  // lote, com o que só ele sabe.
  const chave = (c: { nome: string; numero: string | null; email: string }) =>
    `${c.nome.trim()}|${(c.numero ?? "").trim()}|${c.email.trim().toLowerCase()}`;
  const depois = dados.contatos.map(chave).join("\n");
  await Promise.all([
    logAuditEvent({
      acao: "jobs.enviados_em_lote",
      tenantId,
      entidadeTipo: "envio_faturamento_lote",
      entidadeId: loteId as string,
      metadata: {
        jobs: lidos.map((j) => j.codigo),
        qtd_notas: notas.length,
        valor_total: lidos.reduce((s, j) => s + valorDe.get(j.id)!.valor, 0),
        mes: temMensal ? dados.mes : null,
        parcelas: dados.parcelas,
        rateio: {
          proporcional: notas.filter((n) => n.rateio === PROPORCIONAL).length,
          manual: notas.filter((n) => n.rateio === MANUAL).length,
          de_um_job: notas.filter((n) => n.rateio !== PROPORCIONAL && n.rateio !== MANUAL).length,
        },
        tem_observacao: dados.observacao !== null,
        tem_portal: dados.portal_id !== null,
      },
    }),
    // A lista de contatos é do job (D1): trocá-la no envio fica registrada
    // com o antes e o depois, como no envio de um job só.
    ...lidos
      .filter((j) => (contatosAntes.get(j.id) ?? []).map(chave).join("\n") !== depois)
      .map((j) =>
        logAuditEvent({
          acao: "job.contatos_cobranca_alterados",
          tenantId,
          entidadeTipo: "job",
          entidadeId: j.id,
          metadata: {
            origem: "envio_em_lote",
            lote_id: loteId,
            antes: contatosAntes.get(j.id) ?? [],
            depois: dados.contatos,
          },
        }),
      ),
    ...lidos.map((j) => {
      const v = valorDe.get(j.id)!;
      const antes = contatosAntes.get(j.id) ?? [];
      return logAuditEvent({
        acao: "job.enviado_para_faturamento",
        tenantId,
        entidadeTipo: "job",
        entidadeId: j.id,
        metadata: {
          origem: "envio_em_lote",
          lote_id: loteId,
          valor_faturado: v.valor,
          data_faturamento: dados.vencimento,
          qtd_notas: notas.filter((n) => (partes[n.id][j.id] ?? 0) > 0).length,
          tem_po: (poDe.get(j.id) ?? null) !== null,
          tem_portal: dados.portal_id !== null,
          contatos_alterados: antes.map(chave).join("\n") !== depois,
          mes: v.mes,
          valor_save: v.valorSave,
        },
      });
    }),
  ]);

  for (const j of lidos) {
    revalidatePath(`/jobs/${j.id}`);
    revalidatePath(`/financeiro/jobs/${j.id}`);
  }
  revalidatePath("/jobs");
  revalidatePath("/financeiro");
  revalidatePath("/financeiro/abertura-de-job");
  revalidatePath("/financeiro/contas-a-receber");

  return { ok: true, loteId: loteId as string, qtdJobs: lidos.length, qtdNotas: notas.length };
}

/**
 * Decisão 263: a parte de um job numa nota, dividida pelas parcelas
 * DA NOTA, na proporção do valor de cada parcela. A última leva o resto do
 * centavo; parcela que sairia zerada para este job não entra.
 */
function partesNasParcelas(
  parteCentavos: number,
  parcelas: Array<{ valor: number; data_vencimento: string }>,
): Array<{ valor: number; data_vencimento: string }> {
  const totais = parcelas.map((x) => centavos(x.valor));
  const soma = totais.reduce((s, x) => s + x, 0);
  let usado = 0;
  return parcelas
    .map((x, i) => {
      const v = i === parcelas.length - 1 ? parteCentavos - usado : Math.round((parteCentavos * totais[i]) / soma);
      usado += v;
      return { valor: v / 100, data_vencimento: x.data_vencimento };
    })
    .filter((x) => x.valor > 0);
}
