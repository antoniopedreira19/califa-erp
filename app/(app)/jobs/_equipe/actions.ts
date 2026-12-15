"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import { checarPermissao } from "@/lib/permissoes-server";
import { jobEstaCongelado, type JobStatus } from "@/lib/types";

/**
 * O "Salvar" do pop-up "Equipe" (decisão 174), do job e da visão agregada.
 *
 * Grava três coisas, cada uma com o seu papel:
 *  - quem está na Equipe do projeto (os acréscimos manuais, papel
 *    `equipe`): GPs e produtores (`projetos.editar_equipe`);
 *  - a troca do GP e do Produtor Responsáveis do job (decisão 176, ampliada
 *    em 25/11/2026 para `aguardando_abertura` e `rejeitado_financeiro`): só
 *    GP e administrador (`jobs.trocar_responsaveis`), e o banco confere de
 *    novo (`trocar_responsavel_do_job`) — o GP de fora entra nos GPs do
 *    projeto, e a troca do produtor desliga a chave;
 *  - a chave do envio de PP pelo Produtor Responsável de cada job: só GP e
 *    administrador (`jobs.liberar_envio_pp_produtor`), e o banco confere de
 *    novo (`definir_envio_de_pp_do_produtor`);
 *  - a chave de cada produtor da equipe no job aberto pelo pop-up (decisão
 *    319): a mesma porta (`jobs.liberar_envio_pp_produtor`), e o banco
 *    confere de novo (`definir_envio_de_pp_do_membro`). Quem sai da equipe
 *    perde as chaves pelo gatilho do banco.
 *
 * Só o que mudou passa pelo portão: um produtor que salva sem mexer na
 * chave nem nos responsáveis não é barrado por eles.
 */

const entradaSchema = z.object({
  projetoId: z.string().uuid(),
  acrescimos: z.array(z.string().uuid()).max(200),
  chaves: z
    .array(z.object({ jobId: z.string().uuid(), liga: z.boolean() }))
    .max(200),
  trocas: z
    .array(
      z.object({
        jobId: z.string().uuid(),
        papel: z.enum(["gp", "produtor"]),
        para: z.string().uuid(),
      }),
    )
    .max(400),
  // Decisão 319: os produtores da equipe que enviam PP, por job (só o job
  // aberto no pop-up manda a lista; a visão agregada manda vazio).
  enviam: z
    .array(
      z.object({
        jobId: z.string().uuid(),
        profileIds: z.array(z.string().uuid()).max(200),
      }),
    )
    .max(50)
    .default([]),
});

export type EntradaDaEquipe = z.input<typeof entradaSchema>;
export type ResultadoDaEquipe = { ok: true } | { ok: false; message: string };

export async function salvarEquipeDoProjeto(
  entrada: EntradaDaEquipe,
): Promise<ResultadoDaEquipe> {
  const parsed = entradaSchema.safeParse(entrada);
  if (!parsed.success)
    return {
      ok: false,
      message: "Dados da equipe inválidos. Recarregue a página.",
    };
  const { projetoId, chaves } = parsed.data;
  const acrescimos = Array.from(new Set(parsed.data.acrescimos));

  const session = await requireSession();
  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  const [projetoRes, vinculosRes, jobsRes, membrosRes, enviamRes] = await Promise.all([
    supabase
      .from("projetos")
      .select("id, codigo, de_pagamentos")
      .eq("id", projetoId)
      .eq("tenant_id", tenantId)
      .maybeSingle<{ id: string; codigo: string; de_pagamentos: boolean }>(),
    supabase
      .from("projeto_responsaveis")
      .select("profile_id, papel")
      .eq("projeto_id", projetoId)
      .eq("tenant_id", tenantId),
    supabase
      .from("jobs")
      .select(
        "id, codigo, status, responsavel_id, produtor_id, produtor_envia_pp, profiles:profiles!produtor_id(nome)",
      )
      .eq("projeto_id", projetoId)
      .eq("tenant_id", tenantId)
      .neq("status", "cancelado"),
    supabase.rpc("membros_ativos_com_papel", { p_tenant_id: tenantId }),
    supabase
      .from("jobs_produtores_que_enviam_pp")
      .select("job_id, profile_id, jobs!inner(projeto_id)")
      .eq("jobs.projeto_id", projetoId)
      .eq("tenant_id", tenantId),
  ]);
  if (enviamRes.error) console.error("[equipe.enviam]", enviamRes.error.message);
  const projeto = projetoRes.data;
  if (!projeto) return { ok: false, message: "Projeto não encontrado." };
  // Decisão 282: a equipe do projeto escondido dos jobs de pagamentos é a
  // soma das equipes dos jobs dele, gravada pela função do banco — não se
  // mexe nela direto.
  if (projeto.de_pagamentos === true)
    return {
      ok: false,
      message: "A equipe de cada job de pagamentos muda pelo botão Equipe do próprio job.",
    };

  const vinculos = (vinculosRes.data ?? []) as Array<{
    profile_id: string;
    papel: "gp" | "equipe";
  }>;
  const gps = new Set(
    vinculos.filter((v) => v.papel === "gp").map((v) => v.profile_id),
  );
  const atuais = new Set(
    vinculos.filter((v) => v.papel === "equipe").map((v) => v.profile_id),
  );
  const nomes = new Map(
    ((membrosRes.data ?? []) as Array<{ id: string; nome: string }>).map(
      (m) => [m.id, m.nome],
    ),
  );

  // Quem já é GP do projeto não vira linha de equipe: a chave da tabela é
  // (projeto, pessoa), e ele já está nela.
  const queridos = new Set(acrescimos.filter((id) => !gps.has(id)));
  const entram = [...queridos].filter((id) => !atuais.has(id));
  const saem = [...atuais].filter((id) => !queridos.has(id));

  const jobs = (jobsRes.data ?? []) as unknown as Array<{
    id: string;
    codigo: string;
    responsavel_id: string | null;
    produtor_id: string | null;
    produtor_envia_pp: boolean;
    status: JobStatus;
    profiles: { nome: string } | null;
  }>;
  const jobPorId = new Map(jobs.map((j) => [j.id, j]));

  // As trocas que mudam alguém (decisão 176, ampliada em 25/11/2026):
  // encerrado, finalizado e cancelado não aceitam troca.
  const trocas = parsed.data.trocas.filter((t) => {
    const j = jobPorId.get(t.jobId);
    return j && (t.papel === "gp" ? j.responsavel_id : j.produtor_id) !== t.para;
  });
  if (parsed.data.trocas.some((t) => !jobPorId.has(t.jobId))) {
    return {
      ok: false,
      message: "Um dos jobs não é deste projeto. Recarregue a página.",
    };
  }
  const semTroca = trocas.find((t) =>
    jobEstaCongelado(jobPorId.get(t.jobId)!.status),
  );
  if (semTroca) {
    return {
      ok: false,
      message: `Os responsáveis do ${jobPorId.get(semTroca.jobId)!.codigo} não mudam mais: o job já foi encerrado.`,
    };
  }
  // A troca do produtor desliga a chave no banco: o que o "Salvar" pede
  // para a chave se compara com o estado DEPOIS da troca — senão ligar a
  // chave para o produtor novo passaria por "nada mudou".
  const trocaDeProdutor = new Set(
    trocas.filter((t) => t.papel === "produtor").map((t) => t.jobId),
  );
  const mudancasDeChave = chaves.filter((c) => {
    const j = jobPorId.get(c.jobId);
    if (!j) return false;
    const atual = trocaDeProdutor.has(j.id) ? false : j.produtor_envia_pp;
    return atual !== c.liga;
  });
  if (chaves.some((c) => !jobPorId.has(c.jobId))) {
    return {
      ok: false,
      message: "Um dos jobs não é deste projeto. Recarregue a página.",
    };
  }
  // Decisão 319: as chaves dos produtores da equipe que mudaram. Quem sai
  // da equipe agora perde a chave pelo gatilho do banco: não vira pedido.
  if (parsed.data.enviam.some((e) => !jobPorId.has(e.jobId))) {
    return {
      ok: false,
      message: "Um dos jobs não é deste projeto. Recarregue a página.",
    };
  }
  const chavesAtuais = new Map<string, Set<string>>();
  for (const l of (enviamRes.data ?? []) as Array<{ job_id: string; profile_id: string }>) {
    chavesAtuais.set(l.job_id, (chavesAtuais.get(l.job_id) ?? new Set()).add(l.profile_id));
  }
  const saemSet = new Set(saem);
  const mudancasDeMembro: Array<{ jobId: string; profileId: string; liga: boolean }> = [];
  for (const e of parsed.data.enviam) {
    const antes = chavesAtuais.get(e.jobId) ?? new Set<string>();
    const depois = new Set(e.profileIds.filter((id) => !saemSet.has(id)));
    for (const id of depois) if (!antes.has(id)) mudancasDeMembro.push({ jobId: e.jobId, profileId: id, liga: true });
    for (const id of antes)
      if (!depois.has(id) && !saemSet.has(id)) mudancasDeMembro.push({ jobId: e.jobId, profileId: id, liga: false });
  }

  // Encerrado ou finalizado não envia mais PP: a chave fica como está.
  const parado = [...mudancasDeChave, ...mudancasDeMembro].find((c) =>
    jobEstaCongelado(jobPorId.get(c.jobId)!.status),
  );
  if (parado) {
    return {
      ok: false,
      message: `O ${jobPorId.get(parado.jobId)!.codigo} já foi encerrado: a chave não muda mais.`,
    };
  }

  if (entram.length + saem.length > 0) {
    const gate = await checarPermissao(session, "projetos.editar_equipe", {
      projeto_id: projetoId,
    });
    if (!gate.ok)
      return { ok: false, message: "Só GPs e produtores mudam a equipe." };
    const semCadastro = entram.find((id) => !nomes.has(id));
    if (semCadastro) {
      return {
        ok: false,
        message: "Só entra na equipe quem é membro ativo. Recarregue a página.",
      };
    }
  }
  if (trocas.length > 0) {
    const gate = await checarPermissao(session, "jobs.trocar_responsaveis", {
      projeto_id: projetoId,
    });
    if (!gate.ok)
      return {
        ok: false,
        message: "Só o GP ou o administrador troca os responsáveis do job.",
      };
  }
  if (mudancasDeChave.length + mudancasDeMembro.length > 0) {
    const gate = await checarPermissao(
      session,
      "jobs.liberar_envio_pp_produtor",
      { projeto_id: projetoId },
    );
    if (!gate.ok)
      return {
        ok: false,
        message: "Só o GP ou o administrador mexe na chave do envio de PP.",
      };
  }

  if (saem.length > 0) {
    const { error } = await supabase
      .from("projeto_responsaveis")
      .delete()
      .eq("projeto_id", projetoId)
      .eq("tenant_id", tenantId)
      .eq("papel", "equipe")
      .in("profile_id", saem);
    if (error) {
      console.error("[equipe.sair]", error.message);
      return {
        ok: false,
        message: "Não foi possível tirar da equipe. Tente de novo.",
      };
    }
  }
  if (entram.length > 0) {
    const { error } = await supabase.from("projeto_responsaveis").insert(
      entram.map((profile_id) => ({
        projeto_id: projetoId,
        profile_id,
        tenant_id: tenantId,
        papel: "equipe" as const,
      })),
    );
    if (error) {
      console.error("[equipe.entrar]", error.message);
      return {
        ok: false,
        message: "Não foi possível pôr na equipe. Tente de novo.",
      };
    }
  }
  if (entram.length + saem.length > 0) {
    await logAuditEvent({
      acao: "projeto.equipe_alterada",
      tenantId,
      entidadeTipo: "projeto",
      entidadeId: projetoId,
      metadata: {
        decisao: "174",
        projeto_codigo: projeto.codigo,
        entraram: entram.map((id) => ({ id, nome: nomes.get(id) ?? null })),
        sairam: saem.map((id) => ({ id, nome: nomes.get(id) ?? null })),
      },
    });
  }

  // Mensagem do banco sem o prefixo técnico; a genérica quando não há uma.
  const mensagemDoBanco = (msg: string, padrao: string) => {
    const limpa = msg.replace(/^.*?(?:ERROR|erro):\s*/i, "").trim();
    return limpa && !/[_"]/.test(limpa) ? limpa : padrao;
  };

  for (const t of trocas) {
    const job = jobPorId.get(t.jobId)!;
    const de = t.papel === "gp" ? job.responsavel_id : job.produtor_id;
    const { error } = await supabase.rpc("trocar_responsavel_do_job", {
      p_job_id: t.jobId,
      p_papel: t.papel,
      p_para: t.para,
    });
    if (error) {
      console.error("[equipe.troca]", error.message);
      return {
        ok: false,
        message: mensagemDoBanco(
          error.message,
          `Não foi possível trocar o ${t.papel === "gp" ? "GP" : "Produtor"} Responsável do ${job.codigo}.`,
        ),
      };
    }
    const entrouNosGps = t.papel === "gp" && !gps.has(t.para);
    if (entrouNosGps) gps.add(t.para);
    await logAuditEvent({
      acao: "job.responsavel_trocado",
      tenantId,
      entidadeTipo: "job",
      entidadeId: t.jobId,
      metadata: {
        decisao: "176",
        job_codigo: job.codigo,
        papel: t.papel,
        de_id: de,
        de_nome: de ? (nomes.get(de) ?? null) : null,
        para_id: t.para,
        para_nome: nomes.get(t.para) ?? null,
        chave_desligou: t.papel === "produtor" && job.produtor_envia_pp,
        entrou_nos_gps_do_projeto: entrouNosGps,
      },
    });
    if (entrouNosGps) {
      await logAuditEvent({
        acao: "projeto.gp_incluido",
        tenantId,
        entidadeTipo: "projeto",
        entidadeId: projetoId,
        metadata: {
          decisao: "176",
          projeto_codigo: projeto.codigo,
          gp_id: t.para,
          gp_nome: nomes.get(t.para) ?? null,
          origem: "troca_no_job",
          job_codigo: job.codigo,
        },
      });
    }
  }

  // O produtor que fica com a chave: o novo, quando houve troca.
  const produtorFinal = (j: (typeof jobs)[number]) =>
    trocas.find((t) => t.jobId === j.id && t.papel === "produtor")?.para ??
    j.produtor_id;
  for (const c of mudancasDeChave) {
    const job = jobPorId.get(c.jobId)!;
    const { error } = await supabase.rpc("definir_envio_de_pp_do_produtor", {
      p_job_id: c.jobId,
      p_liga: c.liga,
    });
    if (error) {
      console.error("[equipe.chave]", error.message);
      return {
        ok: false,
        message: mensagemDoBanco(
          error.message,
          `Não foi possível mudar a chave do ${job.codigo}.`,
        ),
      };
    }
    await logAuditEvent({
      acao: c.liga
        ? "job.envio_de_pp_do_produtor_ligado"
        : "job.envio_de_pp_do_produtor_desligado",
      tenantId,
      entidadeTipo: "job",
      entidadeId: c.jobId,
      metadata: {
        decisao: "174",
        job_codigo: job.codigo,
        produtor_id: produtorFinal(job),
        produtor_nome: trocaDeProdutor.has(job.id)
          ? (nomes.get(produtorFinal(job)!) ?? null)
          : (job.profiles?.nome ?? null),
      },
    });
  }

  // Decisão 319: as chaves dos produtores da equipe.
  for (const c of mudancasDeMembro) {
    const job = jobPorId.get(c.jobId)!;
    const { error } = await supabase.rpc("definir_envio_de_pp_do_membro", {
      p_job_id: c.jobId,
      p_profile_id: c.profileId,
      p_liga: c.liga,
    });
    if (error) {
      console.error("[equipe.chave_do_membro]", error.message);
      return {
        ok: false,
        message: mensagemDoBanco(
          error.message,
          `Não foi possível mudar a chave de ${nomes.get(c.profileId) ?? "um produtor"} no ${job.codigo}.`,
        ),
      };
    }
    await logAuditEvent({
      acao: c.liga
        ? "job.envio_de_pp_do_membro_ligado"
        : "job.envio_de_pp_do_membro_desligado",
      tenantId,
      entidadeTipo: "job",
      entidadeId: c.jobId,
      metadata: {
        decisao: "319",
        job_codigo: job.codigo,
        produtor_id: c.profileId,
        produtor_nome: nomes.get(c.profileId) ?? null,
      },
    });
  }

  revalidatePath(`/jobs/projeto/${projetoId}`);
  for (const j of jobs) revalidatePath(`/jobs/${j.id}`);
  if (trocas.length > 0) {
    // A lista de Jobs mostra o GP, e os GPs do projeto podem ter mudado.
    revalidatePath("/jobs");
    revalidatePath(`/orcamentos/${projetoId}`);
  }
  return { ok: true };
}
