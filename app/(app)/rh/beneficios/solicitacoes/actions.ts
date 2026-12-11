"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/auth/audit";
import { createClient } from "@/lib/supabase/server";
import { isValidCpf } from "@/lib/utils";
import type { BeneficioModoCusteio, DpsPessoaPayload } from "@/lib/types";

// ---------------------------------------------------------------------------
// Tipos públicos
// ---------------------------------------------------------------------------

export type SolicitarBeneficioPayload = {
  beneficio_id: string;
  observacao?: string;
  dependentes: Array<
    | { dependente_id: string }
    | {
        nome: string;
        cpf: string;
        data_nascimento: string;
        parentesco: string;
        observacao?: string;
      }
  >;
  /** DPS de cada pessoa (titular + dependentes). Obrigatório quando o benefício exige DPS. */
  dps?: DpsPessoaPayload[];
};

type ActionResult = { ok: true; id: string } | { ok: false; message: string };

// ---------------------------------------------------------------------------
// Guards
// ---------------------------------------------------------------------------

function assertRh(role: string): ActionResult | null {
  if (role !== "administrador" && role !== "rh") {
    return { ok: false, message: "Sem permissão para esta ação." };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Schemas Zod
// ---------------------------------------------------------------------------

const dependenteExistenteSchema = z
  .object({
    dependente_id: z.string().uuid(),
  })
  .strict();

const dependenteNovoSchema = z
  .object({
    nome: z.string().min(2, "Nome do dependente é obrigatório."),
    cpf: z
      .string()
      .length(11, "CPF deve ter 11 dígitos.")
      .refine(isValidCpf, "CPF inválido."),
    data_nascimento: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Data de nascimento inválida."),
    parentesco: z.string().min(1, "Parentesco é obrigatório."),
    observacao: z.string().optional(),
  })
  .strict();

// Schemas de DPS (declaração pessoal de saúde) — SulAmérica (2026-12-08)
const dpsRespostasSchema = z.record(z.enum(["S", "N"]));
const dpsDetalhesSchema = z.record(z.string().min(1).max(500));

const dpsPessoaSchema = z
  .object({
    pessoa_tipo: z.enum(["titular", "dependente"]),
    sbd_index: z.number().int().nullable(),
    altura_cm: z.number().int().min(30).max(250),
    peso_kg: z.number().min(1).max(400),
    respondeu_tudo_nao: z.boolean(),
    respostas: dpsRespostasSchema,
    detalhes: dpsDetalhesSchema,
    veracidade_aceita: z.literal(true),
  })
  .strict();

const solicitarBeneficioSchema = z.object({
  beneficio_id: z.string().uuid("ID do benefício inválido."),
  observacao: z.string().optional(),
  // Array vazio = "Só eu (titular)". Itens podem ser ref existente ou novo.
  dependentes: z.array(z.union([dependenteExistenteSchema, dependenteNovoSchema])),
  dps: z.array(dpsPessoaSchema).optional(),
});

// Fluxo "adicionar dependente em plano existente" — colab já é titular ativo
// do vínculo-alvo. Não aceita array vazio: o motivo do fluxo é incluir ao menos
// 1 dep. Titular não entra em DPS (já declarou quando entrou no plano).
const solicitarAdicaoDependenteSchema = z.object({
  colaborador_beneficio_id: z.string().uuid("Vínculo inválido."),
  observacao: z.string().optional(),
  dependentes: z
    .array(z.union([dependenteExistenteSchema, dependenteNovoSchema]))
    .min(1, "Inclua pelo menos um dependente."),
  dps: z.array(dpsPessoaSchema).optional(),
});

const recusarSchema = z.object({
  motivo: z.string().min(3, "Motivo deve ter pelo menos 3 caracteres."),
});

// ---------------------------------------------------------------------------
// solicitarBeneficio
// ---------------------------------------------------------------------------

export async function solicitarBeneficio(
  payload: SolicitarBeneficioPayload,
): Promise<ActionResult> {
  const session = await requireSession();
  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  // Resolve colaborador_id do usuário logado
  const { data: colab } = await supabase
    .from("colaboradores")
    .select("id")
    .eq("user_id", session.profile.id)
    .eq("tenant_id", tenantId)
    .maybeSingle();

  if (!colab) {
    return {
      ok: false,
      message: "Usuário logado não é colaborador deste tenant.",
    };
  }

  const colaboradorId = colab.id;

  // Valida payload com Zod
  const parsed = solicitarBeneficioSchema.safeParse(payload);
  if (!parsed.success) {
    const flat = parsed.error.flatten();
    const primeiro =
      flat.formErrors[0] ??
      Object.values(flat.fieldErrors).flat()[0] ??
      "Dados inválidos.";
    return { ok: false, message: primeiro };
  }

  const dados = parsed.data;

  // Consulta se o benefício exige DPS — ANTES de qualquer INSERT
  const { data: beneficioRow, error: errBeneficio } = await supabase
    .from("beneficios")
    .select("exige_dps")
    .eq("id", dados.beneficio_id)
    .eq("tenant_id", tenantId)
    .maybeSingle();

  if (errBeneficio) {
    return { ok: false, message: "Falha ao verificar o benefício: " + errBeneficio.message };
  }

  const exigeDps = (beneficioRow as { exige_dps: boolean } | null)?.exige_dps ?? false;

  // Validações de DPS quando o benefício exige
  if (exigeDps) {
    const dpsList = dados.dps;

    // 1. Array deve existir e ter cardinalidade = 1 (titular) + N (dependentes)
    if (!dpsList || dpsList.length !== 1 + dados.dependentes.length) {
      return {
        ok: false,
        message: "DPS incompleta. Preencha dados de saúde de todas as pessoas antes de enviar.",
      };
    }

    // 2. Deve haver exatamente 1 titular
    const titulares = dpsList.filter((p) => p.pessoa_tipo === "titular");
    if (titulares.length !== 1) {
      return { ok: false, message: "DPS incompleta ou inconsistente." };
    }

    // 3. Cada dependente deve ter sbd_index válido (0..N-1) e sem duplicatas
    const depsDps = dpsList.filter((p) => p.pessoa_tipo === "dependente");
    const indicesUsados = new Set<number>();
    for (const dep of depsDps) {
      if (
        dep.sbd_index === null ||
        dep.sbd_index < 0 ||
        dep.sbd_index >= dados.dependentes.length ||
        indicesUsados.has(dep.sbd_index)
      ) {
        return { ok: false, message: "DPS incompleta ou inconsistente." };
      }
      indicesUsados.add(dep.sbd_index);
    }

    // 4. Cada resposta 'S' deve ter detalhe não-vazio correspondente
    for (const p of dpsList) {
      for (const [qKey, resposta] of Object.entries(p.respostas)) {
        if (resposta === "S" && !p.detalhes[qKey as keyof typeof p.detalhes]) {
          return {
            ok: false,
            message: "Preencha o detalhe das perguntas respondidas SIM.",
          };
        }
      }
    }

    // 5. Coerência de respondeu_tudo_nao com as respostas reais
    for (const p of dpsList) {
      const algumSim = Object.values(p.respostas).some((r) => r === "S");
      if (p.respondeu_tudo_nao && algumSim) {
        return { ok: false, message: "DPS incompleta ou inconsistente." };
      }
      if (!p.respondeu_tudo_nao && !algumSim) {
        return { ok: false, message: "DPS incompleta ou inconsistente." };
      }
    }
  }

  // Checa CPF duplicado para cada dependente novo
  for (const dep of dados.dependentes) {
    if ("dependente_id" in dep) continue; // existente — sem checagem de CPF

    const { data: existente } = await supabase
      .from("dependentes")
      .select("id, colaborador_id")
      .eq("tenant_id", tenantId)
      .eq("cpf", dep.cpf)
      .maybeSingle();

    if (existente) {
      if (existente.colaborador_id === colaboradorId) {
        return {
          ok: false,
          message:
            "Você já tem um dependente cadastrado com este CPF. Selecione-o na lista em vez de criar um novo.",
        };
      }
      return {
        ok: false,
        message:
          "Este CPF já está cadastrado como dependente de outro colaborador. Fale com o RH.",
      };
    }
  }

  // Insere a solicitação
  const { data: solicitacao, error: errSol } = await supabase
    .from("solicitacao_beneficio")
    .insert({
      tenant_id: tenantId,
      colaborador_id: colaboradorId,
      beneficio_id: dados.beneficio_id,
      observacao_colaborador: dados.observacao ?? null,
      created_by: session.profile.id,
      status: "pendente",
    })
    .select("id")
    .single();

  if (errSol || !solicitacao) {
    console.error("[beneficio.solicitar]", errSol?.message);
    return {
      ok: false,
      message: "Falha ao criar solicitação: " + (errSol?.message ?? ""),
    };
  }

  const solicitacaoId = solicitacao.id as string;

  // Insere os dependentes — captura os ids gerados na ordem de inserção
  // para mapear sbd_index → sbd_id quando houver DPS.
  const linhasDeps = dados.dependentes.map((dep) => {
    if ("dependente_id" in dep) {
      return {
        solicitacao_id: solicitacaoId,
        dependente_id: dep.dependente_id,
        nome: null as string | null,
        cpf: null as string | null,
        data_nascimento: null as string | null,
        parentesco: null as string | null,
        observacao: null as string | null,
      };
    }
    return {
      solicitacao_id: solicitacaoId,
      dependente_id: null as string | null,
      nome: dep.nome,
      cpf: dep.cpf,
      data_nascimento: dep.data_nascimento,
      parentesco: dep.parentesco,
      observacao: dep.observacao ?? null,
    };
  });

  const { data: sbdInserted, error: errDeps } = await supabase
    .from("solicitacao_beneficio_dependente")
    .insert(linhasDeps)
    .select("id");

  if (errDeps) {
    console.error("[beneficio.solicitar.deps]", errDeps.message);
    return {
      ok: false,
      message: "Falha ao registrar dependentes: " + errDeps.message,
    };
  }

  // IDs dos dependentes na mesma ordem do array de inserção (Supabase preserva a ordem).
  const sbdIds: string[] = ((sbdInserted ?? []) as Array<{ id: string }>).map((r) => r.id);

  // Insere linhas de DPS quando o benefício exige e o payload trouxe dados.
  // Nota: se este INSERT falhar, a solicitação e os dependentes já existem — orphan intencional,
  // consistente com o padrão parkado na feature de dependentes (solicitação fica pendente sem DPS;
  // o RH pode ver e pedir correção).
  if (exigeDps && dados.dps) {
    const dpsRows = dados.dps.map((p) => ({
      solicitacao_id: solicitacaoId,
      pessoa_tipo: p.pessoa_tipo,
      sbd_id: p.sbd_index === null ? null : sbdIds[p.sbd_index],
      altura_cm: p.altura_cm,
      peso_kg: p.peso_kg,
      respondeu_tudo_nao: p.respondeu_tudo_nao,
      respostas: p.respostas,
      detalhes: p.detalhes,
      veracidade_aceita: true as const,
      declarada_em: new Date().toISOString(),
    }));

    const { error: errDps } = await supabase
      .from("solicitacao_beneficio_dps_pessoa")
      .insert(dpsRows);

    if (errDps) {
      console.error("[beneficio.solicitar.dps]", errDps.message);
      return { ok: false, message: `Erro ao salvar DPS: ${errDps.message}` };
    }
  }

  const dpsFoiEnviada = exigeDps && Boolean(dados.dps && dados.dps.length > 0);

  await logAuditEvent({
    acao: "beneficio_solicitacao.criada",
    tenantId,
    entidadeTipo: "solicitacao_beneficio",
    entidadeId: solicitacaoId,
    metadata: {
      solicitacao_id: solicitacaoId,
      beneficio_id: dados.beneficio_id,
      qtde_dependentes: dados.dependentes.length,
      exige_dps: exigeDps,
      dps_completa: dpsFoiEnviada,
    },
  });

  revalidatePath("/perfil");
  revalidatePath("/rh/beneficios");

  return { ok: true, id: solicitacaoId };
}

// ---------------------------------------------------------------------------
// solicitarAdicaoDependente — fluxo "adicionar dep em plano existente"
// ---------------------------------------------------------------------------

export type SolicitarAdicaoDependentePayload = {
  colaborador_beneficio_id: string;
  observacao?: string;
  dependentes: Array<
    | { dependente_id: string }
    | {
        nome: string;
        cpf: string;
        data_nascimento: string;
        parentesco: string;
        observacao?: string;
      }
  >;
  dps?: DpsPessoaPayload[];
};

export async function solicitarAdicaoDependente(
  payload: SolicitarAdicaoDependentePayload,
): Promise<ActionResult> {
  const session = await requireSession();
  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  // Resolve colaborador_id do usuário logado
  const { data: colab } = await supabase
    .from("colaboradores")
    .select("id")
    .eq("user_id", session.profile.id)
    .eq("tenant_id", tenantId)
    .maybeSingle();

  if (!colab) {
    return {
      ok: false,
      message: "Usuário logado não é colaborador deste tenant.",
    };
  }

  const colaboradorId = colab.id;

  const parsed = solicitarAdicaoDependenteSchema.safeParse(payload);
  if (!parsed.success) {
    const flat = parsed.error.flatten();
    const primeiro =
      flat.formErrors[0] ??
      Object.values(flat.fieldErrors).flat()[0] ??
      "Dados inválidos.";
    return { ok: false, message: primeiro };
  }

  const dados = parsed.data;

  // Carrega o vínculo-alvo: deve existir, pertencer ao colab, estar ativo
  const { data: vinculo, error: errVinculo } = await supabase
    .from("colaborador_beneficio")
    .select("id, tenant_id, colaborador_id, beneficio_id, data_fim")
    .eq("id", dados.colaborador_beneficio_id)
    .eq("tenant_id", tenantId)
    .maybeSingle();

  if (errVinculo) {
    return { ok: false, message: "Falha ao verificar o plano: " + errVinculo.message };
  }
  if (!vinculo) {
    return { ok: false, message: "Plano não encontrado neste tenant." };
  }
  if (vinculo.colaborador_id !== colaboradorId) {
    return { ok: false, message: "Você não é titular deste plano." };
  }
  if (vinculo.data_fim !== null) {
    return { ok: false, message: "Este plano foi encerrado — não aceita novas inclusões." };
  }

  // Carrega o benefício (pra saber se exige DPS)
  const { data: beneficioRow, error: errBeneficio } = await supabase
    .from("beneficios")
    .select("exige_dps")
    .eq("id", vinculo.beneficio_id)
    .eq("tenant_id", tenantId)
    .maybeSingle();

  if (errBeneficio) {
    return { ok: false, message: "Falha ao verificar o benefício: " + errBeneficio.message };
  }

  const exigeDps = (beneficioRow as { exige_dps: boolean } | null)?.exige_dps ?? false;

  // Impede 2 solicitações pendentes do mesmo colab no mesmo vínculo
  const { data: pendenteExistente } = await supabase
    .from("solicitacao_beneficio")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("colaborador_id", colaboradorId)
    .eq("colaborador_beneficio_id", dados.colaborador_beneficio_id)
    .eq("status", "pendente")
    .maybeSingle();

  if (pendenteExistente) {
    return {
      ok: false,
      message:
        "Já existe uma solicitação pendente para este plano. Cancele a anterior antes de criar outra.",
    };
  }

  // Validações de DPS quando o benefício exige. Titular NÃO entra na DPS
  // nesse fluxo — só os deps que vão entrar agora.
  if (exigeDps) {
    const dpsList = dados.dps;

    if (!dpsList || dpsList.length !== dados.dependentes.length) {
      return {
        ok: false,
        message:
          "DPS incompleta. Preencha dados de saúde de todos os dependentes antes de enviar.",
      };
    }

    // Não pode haver titular — regra do fluxo
    const titulares = dpsList.filter((p) => p.pessoa_tipo === "titular");
    if (titulares.length !== 0) {
      return { ok: false, message: "DPS inconsistente — titular não entra neste fluxo." };
    }

    // sbd_index válido e sem duplicatas, exatamente como solicitarBeneficio
    const indicesUsados = new Set<number>();
    for (const dep of dpsList) {
      if (
        dep.sbd_index === null ||
        dep.sbd_index < 0 ||
        dep.sbd_index >= dados.dependentes.length ||
        indicesUsados.has(dep.sbd_index)
      ) {
        return { ok: false, message: "DPS incompleta ou inconsistente." };
      }
      indicesUsados.add(dep.sbd_index);
    }

    // Cada 'S' tem detalhe não-vazio
    for (const p of dpsList) {
      for (const [qKey, resposta] of Object.entries(p.respostas)) {
        if (resposta === "S" && !p.detalhes[qKey as keyof typeof p.detalhes]) {
          return {
            ok: false,
            message: "Preencha o detalhe das perguntas respondidas SIM.",
          };
        }
      }
    }

    // Coerência de respondeu_tudo_nao
    for (const p of dpsList) {
      const algumSim = Object.values(p.respostas).some((r) => r === "S");
      if (p.respondeu_tudo_nao && algumSim) {
        return { ok: false, message: "DPS incompleta ou inconsistente." };
      }
      if (!p.respondeu_tudo_nao && !algumSim) {
        return { ok: false, message: "DPS incompleta ou inconsistente." };
      }
    }
  }

  // Validação de deps novos: CPF duplicado no tenant
  for (const dep of dados.dependentes) {
    if ("dependente_id" in dep) continue;

    const { data: existente } = await supabase
      .from("dependentes")
      .select("id, colaborador_id")
      .eq("tenant_id", tenantId)
      .eq("cpf", dep.cpf)
      .maybeSingle();

    if (existente) {
      if (existente.colaborador_id === colaboradorId) {
        return {
          ok: false,
          message:
            "Você já tem um dependente cadastrado com este CPF. Selecione-o na lista em vez de criar um novo.",
        };
      }
      return {
        ok: false,
        message:
          "Este CPF já está cadastrado como dependente de outro colaborador. Fale com o RH.",
      };
    }
  }

  // Validação de deps existentes: pertencem ao colab + não estão no vínculo
  const depsExistenteIds = dados.dependentes
    .filter((d): d is { dependente_id: string } => "dependente_id" in d)
    .map((d) => d.dependente_id);

  if (depsExistenteIds.length > 0) {
    const { data: depsCarregados } = await supabase
      .from("dependentes")
      .select("id, colaborador_id")
      .in("id", depsExistenteIds)
      .eq("tenant_id", tenantId);

    const mapaDeps = new Map(
      ((depsCarregados ?? []) as Array<{ id: string; colaborador_id: string }>).map(
        (d) => [d.id, d.colaborador_id],
      ),
    );
    for (const depId of depsExistenteIds) {
      const dono = mapaDeps.get(depId);
      if (!dono || dono !== colaboradorId) {
        return {
          ok: false,
          message: "Um dos dependentes selecionados não pertence a você.",
        };
      }
    }

    // Já está no vínculo-alvo?
    const { data: jaNoVinculo } = await supabase
      .from("colaborador_beneficio_dependente")
      .select("dependente_id")
      .eq("colaborador_beneficio_id", dados.colaborador_beneficio_id)
      .in("dependente_id", depsExistenteIds)
      .is("data_fim", null);

    if (jaNoVinculo && jaNoVinculo.length > 0) {
      return {
        ok: false,
        message:
          "Um ou mais dependentes selecionados já estão incluídos neste plano.",
      };
    }
  }

  // INSERT da solicitação com tipo='adicionar_dependente'
  const { data: solicitacao, error: errSol } = await supabase
    .from("solicitacao_beneficio")
    .insert({
      tenant_id: tenantId,
      colaborador_id: colaboradorId,
      beneficio_id: vinculo.beneficio_id,
      tipo: "adicionar_dependente",
      colaborador_beneficio_id: dados.colaborador_beneficio_id,
      observacao_colaborador: dados.observacao ?? null,
      created_by: session.profile.id,
      status: "pendente",
    })
    .select("id")
    .single();

  if (errSol || !solicitacao) {
    console.error("[beneficio.adicionar_dep.solicitar]", errSol?.message);
    // 23505 = unique_violation. Caso típico: 2 sessions simultâneas
    // passaram pelo check `pendenteExistente` e tentaram INSERT; o índice
    // único parcial `idx_sb_pendente_unica_por_vinculo` barra a 2ª.
    const eUniq = (errSol as { code?: string } | null)?.code === "23505";
    if (eUniq) {
      return {
        ok: false,
        message:
          "Já existe uma solicitação pendente para este plano. Cancele a anterior antes de criar outra.",
      };
    }
    return {
      ok: false,
      message: "Falha ao criar solicitação: " + (errSol?.message ?? ""),
    };
  }

  const solicitacaoId = solicitacao.id as string;

  // INSERT dos dependentes (mesmo padrão do solicitarBeneficio)
  const linhasDeps = dados.dependentes.map((dep) => {
    if ("dependente_id" in dep) {
      return {
        solicitacao_id: solicitacaoId,
        dependente_id: dep.dependente_id,
        nome: null as string | null,
        cpf: null as string | null,
        data_nascimento: null as string | null,
        parentesco: null as string | null,
        observacao: null as string | null,
      };
    }
    return {
      solicitacao_id: solicitacaoId,
      dependente_id: null as string | null,
      nome: dep.nome,
      cpf: dep.cpf,
      data_nascimento: dep.data_nascimento,
      parentesco: dep.parentesco,
      observacao: dep.observacao ?? null,
    };
  });

  const { data: sbdInserted, error: errDeps } = await supabase
    .from("solicitacao_beneficio_dependente")
    .insert(linhasDeps)
    .select("id");

  if (errDeps) {
    console.error("[beneficio.adicionar_dep.deps]", errDeps.message);
    return {
      ok: false,
      message: "Falha ao registrar dependentes: " + errDeps.message,
    };
  }

  const sbdIds: string[] = ((sbdInserted ?? []) as Array<{ id: string }>).map(
    (r) => r.id,
  );

  // INSERT DPS quando exige — só deps, sem titular
  if (exigeDps && dados.dps) {
    const dpsRows = dados.dps.map((p) => ({
      solicitacao_id: solicitacaoId,
      pessoa_tipo: p.pessoa_tipo,
      sbd_id: p.sbd_index === null ? null : sbdIds[p.sbd_index],
      altura_cm: p.altura_cm,
      peso_kg: p.peso_kg,
      respondeu_tudo_nao: p.respondeu_tudo_nao,
      respostas: p.respostas,
      detalhes: p.detalhes,
      veracidade_aceita: true as const,
      declarada_em: new Date().toISOString(),
    }));

    const { error: errDps } = await supabase
      .from("solicitacao_beneficio_dps_pessoa")
      .insert(dpsRows);

    if (errDps) {
      console.error("[beneficio.adicionar_dep.dps]", errDps.message);
      return { ok: false, message: `Erro ao salvar DPS: ${errDps.message}` };
    }
  }

  const dpsFoiEnviada = exigeDps && Boolean(dados.dps && dados.dps.length > 0);

  await logAuditEvent({
    acao: "beneficio_solicitacao.criada",
    tenantId,
    entidadeTipo: "solicitacao_beneficio",
    entidadeId: solicitacaoId,
    metadata: {
      tipo: "adicionar_dependente",
      solicitacao_id: solicitacaoId,
      colaborador_beneficio_id: dados.colaborador_beneficio_id,
      beneficio_id: vinculo.beneficio_id,
      qtde_dependentes: dados.dependentes.length,
      exige_dps: exigeDps,
      dps_completa: dpsFoiEnviada,
    },
  });

  revalidatePath("/perfil");
  revalidatePath("/rh/beneficios");

  return { ok: true, id: solicitacaoId };
}

// ---------------------------------------------------------------------------
// aprovarSolicitacaoBeneficio — ramifica por `tipo` da solicitação:
//   - novo_vinculo:          chama RPC (comportamento original).
//   - adicionar_dependente:  roda inteira em TS, insere direto em
//                            `dependentes` + `colaborador_beneficio_dependente`.
// ---------------------------------------------------------------------------

export async function aprovarSolicitacaoBeneficio(
  id: string,
  modoCusteio: BeneficioModoCusteio | null,
  dataInicio: string | null,
  observacaoRh?: string,
): Promise<ActionResult> {
  const session = await requireSession();
  const bloqueio = assertRh(session.activeRole);
  if (bloqueio) return bloqueio;

  const supabase = createClient();
  const tenantId = session.activeTenant.id;

  // Lê a solicitação pra decidir o ramo
  const { data: sol, error: errSol } = await supabase
    .from("solicitacao_beneficio")
    .select("id, tipo, colaborador_beneficio_id, beneficio_id, colaborador_id, tenant_id, status")
    .eq("id", id)
    .eq("tenant_id", tenantId)
    .maybeSingle();

  if (errSol) {
    return { ok: false, message: "Falha ao carregar solicitação: " + errSol.message };
  }
  if (!sol) {
    return { ok: false, message: "Solicitação não encontrada." };
  }
  if (sol.status !== "pendente") {
    return { ok: false, message: "Solicitação já foi resolvida." };
  }

  // -------------------------------------------------------------------------
  // Ramo A — novo_vinculo: comportamento atual, chama RPC
  // -------------------------------------------------------------------------
  if (sol.tipo === "novo_vinculo") {
    if (!modoCusteio || !dataInicio) {
      return {
        ok: false,
        message: "Modo de custeio e data de início são obrigatórios para aprovar plano novo.",
      };
    }

    const { data, error } = await supabase.rpc(
      "aprovar_solicitacao_beneficio",
      {
        p_solicitacao_id: id,
        p_modo_custeio: modoCusteio,
        p_data_inicio: dataInicio,
        p_observacao_rh: observacaoRh ?? null,
      },
    );

    if (error) {
      return { ok: false, message: error.message };
    }

    const resultado = data as { ok?: boolean; vinculo_id?: string } | null;
    const vinculoId = resultado?.vinculo_id ?? null;

    await logAuditEvent({
      acao: "beneficio_solicitacao.aprovada",
      tenantId,
      entidadeTipo: "solicitacao_beneficio",
      entidadeId: id,
      metadata: {
        tipo: "novo_vinculo",
        solicitacao_id: id,
        vinculo_id: vinculoId,
        modo_custeio: modoCusteio,
        data_inicio: dataInicio,
      },
    });

    revalidatePath("/perfil");
    revalidatePath("/rh/beneficios");
    return { ok: true, id };
  }

  // -------------------------------------------------------------------------
  // Ramo B — adicionar_dependente: INSERT em TS
  // -------------------------------------------------------------------------
  if (sol.tipo === "adicionar_dependente") {
    if (!sol.colaborador_beneficio_id) {
      return { ok: false, message: "Solicitação inconsistente: vínculo não definido." };
    }

    // Verifica que o vínculo-alvo ainda está ativo
    const { data: vinculo } = await supabase
      .from("colaborador_beneficio")
      .select("id, data_fim")
      .eq("id", sol.colaborador_beneficio_id)
      .maybeSingle();

    if (!vinculo || vinculo.data_fim !== null) {
      return {
        ok: false,
        message: "Vínculo foi encerrado após a criação da solicitação. Recuse e peça nova solicitação.",
      };
    }

    // Carrega os deps da solicitação
    const { data: sbdList, error: errSbd } = await supabase
      .from("solicitacao_beneficio_dependente")
      .select("id, dependente_id, nome, cpf, data_nascimento, parentesco")
      .eq("solicitacao_id", id);

    if (errSbd) {
      return { ok: false, message: "Falha ao carregar dependentes: " + errSbd.message };
    }

    const linhasSbd = (sbdList ?? []) as Array<{
      id: string;
      dependente_id: string | null;
      nome: string | null;
      cpf: string | null;
      data_nascimento: string | null;
      parentesco: string | null;
    }>;

    // Resolve dep_id pra cada linha SBD. Pra deps novos, checa se já existe
    // um `dependentes` row com mesmo CPF no colaborador (idempotência: se a
    // aprovação rodou antes e falhou no 2º INSERT, reusa o que foi criado).
    const depIds: string[] = [];
    const hoje = new Date().toISOString().slice(0, 10);

    for (const sbd of linhasSbd) {
      if (sbd.dependente_id) {
        depIds.push(sbd.dependente_id);
        continue;
      }

      // Dep novo — procura por CPF no tenant inteiro.
      // Dois cenários justificam olhar fora do colab:
      // 1. Reaprovação após falha parcial: o dep já foi criado pra este colab
      //    numa tentativa anterior — reusa o id (idempotência).
      // 2. CPF já pertence a OUTRO colab: UNIQUE `uniq_dep_cpf_tenant` vai
      //    estourar no INSERT. Melhor pegar aqui com mensagem clara.
      const { data: existente } = await supabase
        .from("dependentes")
        .select("id, colaborador_id")
        .eq("tenant_id", tenantId)
        .eq("cpf", sbd.cpf ?? "")
        .maybeSingle();

      if (existente) {
        if (existente.colaborador_id === sol.colaborador_id) {
          // Idempotência — reusa o já criado
          depIds.push(existente.id);
          continue;
        }
        return {
          ok: false,
          message:
            "Este CPF já está cadastrado como dependente de outro colaborador. Recuse esta solicitação.",
        };
      }

      // Cria novo dependente
      const { data: criado, error: errCriar } = await supabase
        .from("dependentes")
        .insert({
          tenant_id: tenantId,
          colaborador_id: sol.colaborador_id,
          nome: sbd.nome,
          cpf: sbd.cpf,
          data_nascimento: sbd.data_nascimento,
          parentesco: sbd.parentesco,
          ativo: true,
          data_inicio: hoje,
        })
        .select("id")
        .single();

      if (errCriar || !criado) {
        return {
          ok: false,
          message: "Falha ao criar dependente: " + (errCriar?.message ?? ""),
        };
      }
      depIds.push(criado.id);
    }

    // INSERT em colaborador_beneficio_dependente pra cada dep.
    // UNIQUE `uniq_cbd_ativo` protege contra duplicata. Se já existe linha
    // ativa (aprovação rodou antes), ignora o erro de UNIQUE e segue.
    for (const depId of depIds) {
      const { error: errLink } = await supabase
        .from("colaborador_beneficio_dependente")
        .insert({
          tenant_id: tenantId,
          colaborador_beneficio_id: sol.colaborador_beneficio_id,
          dependente_id: depId,
          data_inicio: hoje,
        });

      if (errLink) {
        // code 23505 = unique_violation — aceitável em reaprovação
        const eUniq = (errLink as { code?: string }).code === "23505";
        if (!eUniq) {
          return {
            ok: false,
            message: "Falha ao incluir dependente no plano: " + errLink.message,
          };
        }
      }
    }

    // Marca a solicitação como aprovada
    const { error: errUpd } = await supabase
      .from("solicitacao_beneficio")
      .update({
        status: "aprovada",
        resolvido_em: new Date().toISOString(),
        resolvido_por: session.profile.id,
        observacao_rh: observacaoRh ?? null,
      })
      .eq("id", id);

    if (errUpd) {
      return { ok: false, message: "Falha ao finalizar aprovação: " + errUpd.message };
    }

    await logAuditEvent({
      acao: "beneficio_solicitacao.aprovada",
      tenantId,
      entidadeTipo: "solicitacao_beneficio",
      entidadeId: id,
      metadata: {
        tipo: "adicionar_dependente",
        solicitacao_id: id,
        vinculo_id: sol.colaborador_beneficio_id,
        qtde_deps: depIds.length,
      },
    });

    revalidatePath("/perfil");
    revalidatePath("/rh/beneficios");
    return { ok: true, id };
  }

  // Tipo desconhecido — defensive
  return { ok: false, message: `Tipo de solicitação não reconhecido: ${sol.tipo}` };
}

// ---------------------------------------------------------------------------
// recusarSolicitacaoBeneficio
// ---------------------------------------------------------------------------

export async function recusarSolicitacaoBeneficio(
  id: string,
  motivo: string,
): Promise<ActionResult> {
  const session = await requireSession();
  const bloqueio = assertRh(session.activeRole);
  if (bloqueio) return bloqueio;

  const parsed = recusarSchema.safeParse({ motivo });
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.flatten().fieldErrors.motivo?.[0] ?? "Motivo inválido.",
    };
  }

  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  const { data: updated, error } = await supabase
    .from("solicitacao_beneficio")
    .update({
      status: "recusada",
      motivo_recusa: parsed.data.motivo,
      resolvido_por: session.profile.id,
      resolvido_em: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("tenant_id", tenantId)
    .eq("status", "pendente")
    .select("id");

  if (error) {
    console.error("[beneficio.recusar]", error.message);
    return { ok: false, message: "Falha ao recusar: " + error.message };
  }

  if (!updated || updated.length === 0) {
    return {
      ok: false,
      message: "Solicitação não encontrada ou não está mais pendente.",
    };
  }

  await logAuditEvent({
    acao: "beneficio_solicitacao.recusada",
    tenantId,
    entidadeTipo: "solicitacao_beneficio",
    entidadeId: id,
    metadata: { solicitacao_id: id, motivo: parsed.data.motivo },
  });

  revalidatePath("/perfil");
  revalidatePath("/rh/beneficios");

  return { ok: true, id };
}

// ---------------------------------------------------------------------------
// logDpsRead — audit de leitura do detalhe de saúde de uma solicitação
// ---------------------------------------------------------------------------

/**
 * Registra que o detalhe de DPS de uma solicitação foi acessado.
 * Nunca falha a leitura — erros são apenas logados.
 */
export async function logDpsRead(
  solicitacaoId: string,
  tenantId: string,
): Promise<void> {
  try {
    await logAuditEvent({
      acao: "beneficio_solicitacao_dps.lida",
      tenantId,
      entidadeTipo: "solicitacao_beneficio",
      entidadeId: solicitacaoId,
      metadata: {
        solicitacao_id: solicitacaoId,
        acessou_detalhe: true,
      },
    });
  } catch (err) {
    console.error("logDpsRead falhou", err);
  }
}

// ---------------------------------------------------------------------------
// carregarDetalhe (wrapper server action — evita vazar tenantId em prop client)
// ---------------------------------------------------------------------------

export async function carregarDetalhe(id: string) {
  const { carregarSolicitacaoCompleta } = await import(
    "@/lib/queries/solicitacao-beneficio"
  );
  const session = await requireSession();
  const bloqueio = assertRh(session.activeRole);
  if (bloqueio) return null;
  const resultado = await carregarSolicitacaoCompleta(id, session.activeTenant.id);
  // Registra leitura do detalhe de DPS quando o benefício exige e há dados.
  // Falha silenciosa: audit não deve quebrar a leitura.
  if (resultado?.dps !== null && resultado?.dps !== undefined) {
    await logDpsRead(id, session.activeTenant.id);
  }
  return resultado;
}

// ---------------------------------------------------------------------------
// cancelarSolicitacaoBeneficio
// ---------------------------------------------------------------------------

export async function cancelarSolicitacaoBeneficio(
  id: string,
): Promise<ActionResult> {
  // NÃO usa assertRh — qualquer colaborador pode cancelar sua própria
  // solicitação. RLS enforces que só o próprio colaborador pode atualizar.
  const session = await requireSession();
  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  const { data: updated, error } = await supabase
    .from("solicitacao_beneficio")
    .update({
      status: "cancelada",
      resolvido_em: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("tenant_id", tenantId)
    .eq("status", "pendente")
    .select("id");

  if (error) {
    console.error("[beneficio.cancelar]", error.message);
    return { ok: false, message: "Falha ao cancelar: " + error.message };
  }

  if (!updated || updated.length === 0) {
    return {
      ok: false,
      message: "Solicitação não pode ser cancelada.",
    };
  }

  await logAuditEvent({
    acao: "beneficio_solicitacao.cancelada",
    tenantId,
    entidadeTipo: "solicitacao_beneficio",
    entidadeId: id,
    metadata: { solicitacao_id: id },
  });

  revalidatePath("/perfil");
  revalidatePath("/rh/beneficios");

  return { ok: true, id };
}
