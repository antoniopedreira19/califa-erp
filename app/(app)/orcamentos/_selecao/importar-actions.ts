"use server";

import { revalidatePath } from "next/cache";
import { modeloEfetivoDaPlanilha } from "@/lib/types";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { requireSession } from "@/lib/auth/session";
import { checarPermissao } from "@/lib/permissoes-server";
import { logAuditEvent } from "@/lib/auth/audit";
import { extrairArquivoXlsx } from "@/lib/importacao/arquivo";
import {
  parsePlanilhaProjeto,
  type LeituraProjeto,
  type SecaoLida,
} from "@/lib/importacao/parser-projeto";
import {
  planejarSecao,
  type GrupoAtual,
  type ItemAtual,
  type PlanoDaSecao,
  type ResumoDoPlano,
} from "@/lib/importacao/diff-projeto";
import { escolherJobDoFunil, estagioFunil } from "@/lib/calculos/funil";
import { escolherVersaoVigente } from "@/lib/calculos/versao-vigente";
import { FECHAMENTO_PADRAO } from "@/lib/calculos/excecao-fechamento";
import type {
  CategoriaModeloPlanilha,
  ImportacaoWarning,
  JobStatus,
  OrcamentoStatus,
  PlanejadoAntesDoSave,
  TipoCusto,
} from "@/lib/types";
import { copiarMesesEntreVersoes } from "@/lib/data/meses-versao";
import { conferirMesesDaSecao } from "@/lib/importacao/meses-da-planilha";

/**
 * Importação da planilha do PROJETO — a que a exportação de vários
 * orçamentos gerou, de volta depois de editada (pelo cliente inclusive).
 *
 * Decisão 041, regras do Tiago em 03/09/2026:
 * - **só os orçamentos alterados** ganham versão nova (v+1, em rascunho);
 * - a linha casada pelo id mantém o **planejado**; linha nova nasce com
 *   planejado zerado; linha apagada leva o planejado junto;
 * - **job aberto** (e qualquer orçamento que já virou job) não recebe
 *   versão pela importação;
 * - **orçamento aprovado** também não (Tiago, 07/10/2026 — antes a
 *   importação desfazia a aprovação). Para alterá-lo, a aprovação se
 *   cancela na tela do orçamento, e a importação vem depois.
 *
 * Duas portas, como a importação da versão: `previewImportacaoProjeto`
 * lê e compara sem gravar; `confirmarImportacaoProjeto` refaz a leitura
 * (não confia no que veio do cliente entre as duas chamadas) e grava.
 */

export type AcaoDoOrcamento = "nova_versao" | "sem_alteracao" | "recusado";

export interface ResumoOrcamentoImportado {
  orcamentoId: string | null;
  nome: string;
  /** Título da seção na planilha — o que o usuário reconhece. */
  titulo: string;
  acao: AcaoDoOrcamento;
  /** Por que não entra, em `recusado`. */
  motivo: string | null;
  versaoAtual: number | null;
  proximaVersao: number | null;
  /** A planilha foi exportada de uma versão que já não é a vigente. */
  versaoDesatualizada: boolean;
  resumo: ResumoDoPlano | null;
}

export type PreviewProjetoResult =
  | {
      ok: true;
      preview: {
        arquivo_nome: string;
        aba: string;
        orcamentos: ResumoOrcamentoImportado[];
        warnings: ImportacaoWarning[];
        linhas_lidas: number;
        linhas_importadas: number;
        linhas_ignoradas: number;
        novasVersoes: number;
      };
    }
  | { ok: false; message: string };

export type ConfirmProjetoResult =
  | {
      ok: true;
      versoes: {
        orcamentoId: string;
        nome: string;
        versaoId: string;
        numeroVersao: number;
      }[];
    }
  | { ok: false; message: string };

interface OrcamentoRow {
  id: string;
  nome: string;
  status: OrcamentoStatus;
  /** Decisão 118: arquivado é só leitura e não recebe versão. */
  arquivado_em: string | null;
  versao_aprovada_id: string | null;
  planilha_midia: string | null;
  categoria: { modelo_planilha: CategoriaModeloPlanilha } | null;
}

interface VersaoRow {
  id: string;
  orcamento_id: string;
  numero_versao: number;
  status: string;
  moeda: string;
  taxa_cambio: number | string;
  percentual_honorarios: number | string;
  percentual_imposto: number | string;
  save_por_padrao: boolean;
  created_at: string;
  // A cadeia internacional (decisão 072). Obrigatórios: é esta linha
  // estreita que deixava a versão nova nascer sem eles.
  percentual_int_taxes: number | string;
  int_transaction_costs: number | string;
  moeda_estrangeira: string | null;
  cambio_compra: number | string | null;
  cambio_cotacao: number | string | null;
  cambio_venda: number | string | null;
  cambio_data: string | null;
  /** Decisão 206: a exceção no fechamento não passa para a versão nova. */
  excecao_fechamento_motivo: string | null;
}

interface Analise {
  secao: SecaoLida;
  orcamento: OrcamentoRow | null;
  vigente: VersaoRow | null;
  /** Maior número de versão do orçamento, cancelada inclusive. */
  ultimoNumero: number;
  plano: PlanoDaSecao | null;
  /** Meses da vigente (modelo mensal) — a versão nova os copia. */
  mesesDaVigente: { id: string; mes: string }[];
  resumo: ResumoOrcamentoImportado;
}

function num(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Lê o arquivo, carrega o estado atual de cada orçamento citado e monta o
 * plano de cada um. Não escreve nada — é o coração das duas portas.
 */
async function analisar(
  projetoId: string,
  formData: FormData,
): Promise<
  | {
      ok: true;
      arquivo: { buffer: Buffer; nome: string; tamanho: number };
      leitura: LeituraProjeto;
      analises: Analise[];
      /** O planejado que o save zerou, por id de item das vigentes — só as
       *  linhas que têm o dado (decisão 099). */
      planejadoAntesSave: Map<string, PlanejadoAntesDoSave>;
    }
  | { ok: false; message: string }
> {
  const session = await requireSession();
  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  const [{ data: projeto }, internosRes] = await Promise.all([
    supabase
      .from("projetos")
      .select("id, status")
      .eq("id", projetoId)
      .eq("tenant_id", tenantId)
      .maybeSingle<{ id: string; status: string }>(),
    // Orçamentos Interno do projeto (decisão 105): o item deles entra como
    // F · Interno mesmo com o tipo em branco. `!servico_id`: `orcamentos`
    // tem duas FKs para `categorias_dominio`.
    supabase
      .from("orcamentos")
      .select("id, servico:categorias_dominio!servico_id(investimento_interno)")
      .eq("projeto_id", projetoId)
      .eq("tenant_id", tenantId),
  ]);
  if (!projeto) return { ok: false, message: "Projeto não encontrado." };
  // Decisão 118: projeto arquivado é só leitura.
  if (projeto.status === "arquivado") {
    return {
      ok: false,
      message: "Projeto arquivado é só leitura. Reative o projeto para importar.",
    };
  }
  if (internosRes.error) {
    console.error("[importacao.projeto.internos]", internosRes.error.message);
  }
  const orcamentosInternos = new Set(
    ((internosRes.data ?? []) as unknown as {
      id: string;
      servico: { investimento_interno: boolean } | null;
    }[])
      .filter((o) => o.servico?.investimento_interno === true)
      .map((o) => o.id),
  );

  const arq = await extrairArquivoXlsx(formData);
  if (!arq.ok) return { ok: false, message: arq.message };

  let leitura: LeituraProjeto;
  try {
    leitura = await parsePlanilhaProjeto(arq.buffer, { orcamentosInternos });
  } catch (err) {
    console.error("[importacao.projeto.parse]", err);
    return {
      ok: false,
      message:
        "Não conseguimos ler o arquivo. Confira se é a planilha exportada do projeto, salva como .xlsx.",
    };
  }

  if (leitura.secoes.length === 0) {
    return {
      ok: false,
      message:
        leitura.warnings[0]?.motivo ??
        "Nenhum orçamento encontrado na planilha. Confira se é a planilha exportada do projeto.",
    };
  }

  const ids = Array.from(
    new Set(
      leitura.secoes
        .map((s) => s.orcamentoId)
        .filter((id): id is string => Boolean(id)),
    ),
  );

  const [orcsRes, jobsRes, versoesRes] = await Promise.all([
    ids.length > 0
      ? supabase
          .from("orcamentos")
          // `!categoria_id`: `orcamentos` tem duas FKs para `categorias_dominio`.
          .select(
            "id, nome, status, arquivado_em, versao_aprovada_id, planilha_midia, categoria:categorias_dominio!categoria_id(modelo_planilha)",
          )
          .eq("projeto_id", projetoId)
          .eq("tenant_id", tenantId)
          .in("id", ids)
      : Promise.resolve({ data: [] as any[] }),
    ids.length > 0
      ? supabase
          .from("jobs")
          .select("orcamento_id, status, created_at")
          .eq("tenant_id", tenantId)
          .in("orcamento_id", ids)
      : Promise.resolve({ data: [] as any[] }),
    ids.length > 0
      ? supabase
          .from("versoes_orcamento")
          .select(
            "id, orcamento_id, numero_versao, status, moeda, taxa_cambio, " +
              "percentual_honorarios, percentual_imposto, save_por_padrao, created_at, " +
              "percentual_int_taxes, int_transaction_costs, moeda_estrangeira, " +
              "cambio_compra, cambio_cotacao, cambio_venda, cambio_data, excecao_fechamento_motivo",
          )
          .eq("tenant_id", tenantId)
          .in("orcamento_id", ids)
      : Promise.resolve({ data: [] as any[] }),
  ]);

  const orcamentos = new Map(
    ((orcsRes.data ?? []) as unknown as OrcamentoRow[]).map((o) => [o.id, o]),
  );
  const jobsPorOrcamento = new Map<string, { status: JobStatus; created_at: string }[]>();
  for (const j of ((jobsRes.data ?? []) as any[])) {
    const atuais = jobsPorOrcamento.get(j.orcamento_id) ?? [];
    atuais.push({ status: j.status as JobStatus, created_at: j.created_at });
    jobsPorOrcamento.set(j.orcamento_id, atuais);
  }
  const versoesPorOrcamento = new Map<string, VersaoRow[]>();
  for (const v of ((versoesRes.data ?? []) as unknown as VersaoRow[])) {
    const atuais = versoesPorOrcamento.get(v.orcamento_id) ?? [];
    atuais.push(v);
    versoesPorOrcamento.set(v.orcamento_id, atuais);
  }

  // Versão vigente de cada orçamento citado — a mesma regra da exportação.
  const vigentes = new Map<string, VersaoRow>();
  for (const [id, orc] of orcamentos) {
    const vivas = (versoesPorOrcamento.get(id) ?? []).filter(
      (v) => v.status !== "cancelada",
    );
    const vigente = escolherVersaoVigente(vivas, orc.versao_aprovada_id);
    if (vigente) vigentes.set(id, vigente);
  }

  const versaoIds = [...vigentes.values()].map((v) => v.id);
  const [gruposRes, itensRes, mesesRes] = await Promise.all([
    versaoIds.length > 0
      ? supabase
          .from("versoes_orcamento_grupos")
          .select("id, versao_orcamento_id, nome, ordem, mes_id")
          .eq("tenant_id", tenantId)
          .in("versao_orcamento_id", versaoIds)
          .order("ordem", { ascending: true })
      : Promise.resolve({ data: [] as any[] }),
    versaoIds.length > 0
      ? supabase
          .from("versoes_orcamento_itens")
          .select(
            "id, versao_orcamento_id, grupo_id, ordem, item, tipo_custo, categoria_id, planilha_origem, " +
              "valor_unitario_orcado, quantidade_orcada, dias_meses_orcado, " +
              "valor_unitario_planejado, quantidade_planejada, dias_meses_planejado, em_save, " +
              "planejado_antes_save",
          )
          .eq("tenant_id", tenantId)
          .in("versao_orcamento_id", versaoIds)
          .order("ordem", { ascending: true })
      : Promise.resolve({ data: [] as any[] }),
    // Meses das vigentes: só o modelo mensal os tem (decisão 078).
    versaoIds.length > 0
      ? supabase
          .from("versoes_orcamento_meses")
          .select("id, versao_orcamento_id, mes")
          .eq("tenant_id", tenantId)
          .in("versao_orcamento_id", versaoIds)
          .order("mes", { ascending: true })
      : Promise.resolve({ data: [] as any[] }),
  ]);

  const mesesPorVersao = new Map<string, { id: string; mes: string }[]>();
  const mesPorId = new Map<string, string>();
  for (const m of ((mesesRes.data ?? []) as any[])) {
    const atuais = mesesPorVersao.get(m.versao_orcamento_id) ?? [];
    atuais.push({ id: m.id, mes: m.mes });
    mesesPorVersao.set(m.versao_orcamento_id, atuais);
    mesPorId.set(m.id, m.mes);
  }

  const gruposPorVersao = new Map<string, GrupoAtual[]>();
  for (const g of ((gruposRes.data ?? []) as any[])) {
    const atuais = gruposPorVersao.get(g.versao_orcamento_id) ?? [];
    atuais.push({
      id: g.id,
      nome: g.nome,
      ordem: num(g.ordem),
      mes: g.mes_id ? (mesPorId.get(g.mes_id) ?? null) : null,
    });
    gruposPorVersao.set(g.versao_orcamento_id, atuais);
  }
  const itensPorVersao = new Map<string, ItemAtual[]>();
  const planejadoAntesSave = new Map<string, PlanejadoAntesDoSave>();
  for (const it of ((itensRes.data ?? []) as any[])) {
    if (it.planejado_antes_save) planejadoAntesSave.set(it.id, it.planejado_antes_save);
    const atuais = itensPorVersao.get(it.versao_orcamento_id) ?? [];
    atuais.push({
      id: it.id,
      grupo_id: it.grupo_id,
      ordem: num(it.ordem),
      item: it.item,
      tipo_custo: it.tipo_custo as TipoCusto,
      valor_unitario_orcado: num(it.valor_unitario_orcado),
      quantidade_orcada: num(it.quantidade_orcada),
      dias_meses_orcado: num(it.dias_meses_orcado),
      valor_unitario_planejado: num(it.valor_unitario_planejado),
      quantidade_planejada: num(it.quantidade_planejada),
      dias_meses_planejado: num(it.dias_meses_planejado),
      categoria_id: it.categoria_id ?? null,
      planilha_origem: it.planilha_origem ?? null,
      em_save: it.em_save === true,
    });
    itensPorVersao.set(it.versao_orcamento_id, atuais);
  }

  // Um orçamento citado duas vezes no arquivo é erro de arquivo, não de
  // dado: a segunda seção é recusada.
  const jaVistos = new Set<string>();

  const analises: Analise[] = leitura.secoes.map((secao) => {
    const base: ResumoOrcamentoImportado = {
      orcamentoId: secao.orcamentoId,
      nome: secao.titulo || "Orçamento sem título",
      titulo: secao.titulo || "Orçamento sem título",
      acao: "recusado",
      motivo: null,
      versaoAtual: null,
      proximaVersao: null,
      versaoDesatualizada: false,
      resumo: null,
    };
    const recusar = (motivo: string): Analise => ({
      secao,
      orcamento: null,
      vigente: null,
      ultimoNumero: 0,
      plano: null,
      mesesDaVigente: [],
      resumo: { ...base, motivo },
    });

    if (!secao.orcamentoId) {
      return recusar(
        "Sem identificação de orçamento — a planilha não é a exportação deste projeto, ou a coluna oculta foi apagada.",
      );
    }
    const orcamento = orcamentos.get(secao.orcamentoId);
    if (!orcamento) {
      return recusar("Este orçamento não pertence ao projeto.");
    }
    base.nome = orcamento.nome;

    if (jaVistos.has(orcamento.id)) {
      return recusar("Orçamento repetido na planilha — só a primeira seção conta.");
    }
    jaVistos.add(orcamento.id);

    // Planilha de um modelo não entra em orçamento de outro (decisão do
    // Tiago, 14/09/2026): as colunas e a cadeia não são as mesmas.
    const modeloDoOrcamento = modeloEfetivoDaPlanilha(orcamento.planilha_midia, orcamento.categoria?.modelo_planilha) ?? "nacional";
    if (modeloDoOrcamento !== leitura.modelo) {
      return recusar(
        modeloDoOrcamento === "midia_off"
          ? "Orçamento de Mídia Off: a importação de planilha dele ainda não está disponível — nada entra nele."
          : modeloDoOrcamento === "mensal"
          ? "Orçamento de Fee ou Always On, e a planilha não tem os blocos de mês — nada entra nele."
          : leitura.modelo === "mensal"
            ? "A planilha é de orçamento de Fee ou Always On, com um bloco por mês, e este orçamento não é — nada entra nele."
            : leitura.modelo === "internacional"
              ? "A planilha é internacional, e este orçamento é nacional — nada entra nele."
              : "Este orçamento é internacional, e a planilha está no modelo nacional — nada entra nele.",
      );
    }

    const estagio = estagioFunil(
      orcamento.status,
      escolherJobDoFunil(jobsPorOrcamento.get(orcamento.id) ?? []),
    );
    if (orcamento.arquivado_em) {
      return recusar("Orçamento arquivado não recebe versão nova. Reative-o antes.");
    }
    if (orcamento.status === "cancelado") {
      return recusar("Orçamento cancelado não recebe versão nova.");
    }
    if (orcamento.status === "job_criado") {
      return recusar(
        estagio === "aberto"
          ? "Já é um job aberto e não recebe versão nova."
          : "Já virou job e foi enviado ao financeiro — não recebe versão nova.",
      );
    }
    // Aprovado não recebe versão por aqui (Tiago, 07/10/2026). Antes a
    // importação desfazia a aprovação sozinha; agora quem quer alterar um
    // aprovado cancela a aprovação na tela do orçamento, onde a trava de
    // `orcamentos.aprovar` vale, e importa depois.
    if (orcamento.status === "aprovado") {
      return recusar(
        "Orçamento aprovado não recebe versão pela importação. Para alterá-lo, cancele a aprovação na tela do orçamento e importe de novo.",
      );
    }

    const vigente = vigentes.get(orcamento.id) ?? null;
    if (!vigente) {
      return recusar("Sem versão para comparar. Crie a primeira na tela do orçamento.");
    }

    // Mensal (decisão 078): os blocos de mês da planilha têm que ser os
    // meses da vigente — mês não se cria nem se apaga pela planilha (Tiago,
    // 15/09/2026). Orçamentos de trimestres diferentes convivem no arquivo:
    // cada seção confere com os meses do seu orçamento.
    const mesesDaVigente = mesesPorVersao.get(vigente.id) ?? [];
    if (modeloDoOrcamento === "mensal") {
      const erroDosMeses = conferirMesesDaSecao(
        secao.meses,
        mesesDaVigente.map((m) => m.mes),
      );
      if (erroDosMeses) return recusar(erroDosMeses);
    }
    const ultimoNumero = (versoesPorOrcamento.get(orcamento.id) ?? []).reduce(
      (m, v) => Math.max(m, num(v.numero_versao)),
      0,
    );

    const plano = planejarSecao(
      secao,
      gruposPorVersao.get(vigente.id) ?? [],
      itensPorVersao.get(vigente.id) ?? [],
    );

    const resumo: ResumoOrcamentoImportado = {
      ...base,
      acao: plano.alterado ? "nova_versao" : "sem_alteracao",
      motivo: null,
      versaoAtual: vigente.numero_versao,
      proximaVersao: plano.alterado ? ultimoNumero + 1 : null,
      versaoDesatualizada:
        secao.versaoId !== null && secao.versaoId !== vigente.id,
      resumo: plano.resumo,
    };

    return { secao, orcamento, vigente, ultimoNumero, plano, mesesDaVigente, resumo };
  });

  return { ok: true, arquivo: arq, leitura, analises, planejadoAntesSave };
}

/** Lê e compara, sem gravar. */
export async function previewImportacaoProjeto(
  projetoId: string,
  formData: FormData,
): Promise<PreviewProjetoResult> {
  // Só lê, mas é a primeira etapa da gravação: pede a mesma permissão dela,
  // para quem não pode importar ouvir o não antes da prévia (06/10/2026).
  const session = await requireSession();
  const gate = await checarPermissao(session, "orcamentos.criar");
  if (!gate.ok) return { ok: false, message: gate.message };

  const res = await analisar(projetoId, formData);
  if (!res.ok) return res;

  const orcamentos = res.analises.map((a) => a.resumo);
  return {
    ok: true,
    preview: {
      arquivo_nome: res.arquivo.nome,
      aba: res.leitura.aba,
      orcamentos,
      warnings: res.leitura.warnings,
      linhas_lidas: res.leitura.linhas_lidas,
      linhas_importadas: res.leitura.linhas_importadas,
      linhas_ignoradas: res.leitura.linhas_ignoradas,
      novasVersoes: orcamentos.filter((o) => o.acao === "nova_versao").length,
    },
  };
}

/**
 * Grava: uma versão nova por orçamento alterado, na ordem da planilha.
 *
 * Cada orçamento é uma unidade: se um falhar no meio, a versão dele é
 * apagada e a importação para ali, dizendo o que já entrou. Não há
 * transação entre orçamentos — o que ficou gravado é versão íntegra.
 */
export async function confirmarImportacaoProjeto(
  projetoId: string,
  formData: FormData,
): Promise<ConfirmProjetoResult> {
  const session = await requireSession();
  // Cria versão nova nos orçamentos alterados: a permissão é a do
  // `criarVersao`, conferida aqui e não só no botão — a RLS das versões só
  // pede que a pessoa seja do tenant (06/10/2026).
  const gate = await checarPermissao(session, "orcamentos.criar");
  if (!gate.ok) return { ok: false, message: gate.message };
  const tenantId = session.activeTenant.id;

  const res = await analisar(projetoId, formData);
  if (!res.ok) return res;

  const alvos = res.analises.filter(
    (a): a is Analise & { orcamento: OrcamentoRow; vigente: VersaoRow; plano: PlanoDaSecao } =>
      a.resumo.acao === "nova_versao" &&
      a.orcamento !== null &&
      a.vigente !== null &&
      a.plano !== null,
  );
  if (alvos.length === 0) {
    return {
      ok: false,
      message: "Nenhum orçamento alterado na planilha — nada a importar.",
    };
  }

  const supabase = createClient();
  const service = createServiceClient();

  // Liga, na auditoria, as versões criadas por esta importação. O arquivo
  // não é guardado (decisão 129): ele chega no corpo da action e some com
  // ela; o conteúdo fica nas versões.
  const importacaoId = crypto.randomUUID();

  const criadas: Extract<ConfirmProjetoResult, { ok: true }>["versoes"] = [];

  const falhar = (mensagem: string): ConfirmProjetoResult => ({
    ok: false,
    message:
      criadas.length > 0
        ? `${mensagem} Já tinham entrado: ${criadas
            .map((c) => `${c.nome} (v${c.numeroVersao})`)
            .join(", ")}.`
        : mensagem,
  });

  for (const alvo of alvos) {
    const { orcamento, vigente, plano, ultimoNumero } = alvo;
    const numero = ultimoNumero + 1;

    // 1) A versão, com os parâmetros da vigente. Honorários e imposto
    //    não vêm da planilha: são da versão, e a planilha do cliente nem
    //    os tem por orçamento.
    //
    //    O imposto herda de propósito, e isso foi reconfirmado em
    //    04/09/2026 (decisão 044): reimportar o projeto inteiro pode
    //    criar versão em vários orçamentos de uma vez, e zerar a
    //    alíquota obrigaria a reescolher uma a uma. Quem nasce zerada é
    //    a versão do "Importar planilha" da tela da versão, que vem de
    //    uma planilha avulsa e não tem vigente de onde herdar contexto.
    const { data: nova, error: versaoErr } = await supabase
      .from("versoes_orcamento")
      .insert({
        tenant_id: tenantId,
        orcamento_id: orcamento.id,
        numero_versao: numero,
        status: "rascunho",
        moeda: vigente.moeda,
        taxa_cambio: num(vigente.taxa_cambio) || 1,
        percentual_honorarios: num(vigente.percentual_honorarios),
        // A exceção no fechamento é da vigente, não da versão nova (decisão
        // 206): com ela, a nova nasce no padrão.
        percentual_imposto: vigente.excecao_fechamento_motivo
          ? FECHAMENTO_PADRAO.imposto
          : num(vigente.percentual_imposto),
        save_por_padrao: vigente.save_por_padrao === true,
        // A cadeia internacional herda como o resto (decisão 072). Antes de
        // 14/09/2026 ficava de fora, e um orçamento internacional perdia
        // int. taxes, ITC e câmbio em silêncio a cada importação. No
        // nacional são 0 e nulos — copiar é inofensivo.
        percentual_int_taxes: vigente.excecao_fechamento_motivo
          ? FECHAMENTO_PADRAO.intTaxes
          : num(vigente.percentual_int_taxes),
        int_transaction_costs: vigente.excecao_fechamento_motivo
          ? FECHAMENTO_PADRAO.itc
          : num(vigente.int_transaction_costs),
        moeda_estrangeira: vigente.moeda_estrangeira,
        cambio_compra: vigente.cambio_compra,
        cambio_cotacao: vigente.cambio_cotacao,
        cambio_venda: vigente.cambio_venda,
        cambio_data: vigente.cambio_data,
        created_by: session.profile.id,
      })
      .select("id")
      .single();
    if (versaoErr || !nova) {
      console.error("[importacao.projeto.versao]", versaoErr?.message);
      return falhar(`Orçamento “${orcamento.nome}”: não foi possível criar a versão.`);
    }
    const versaoId = nova.id as string;

    const desfazer = async () => {
      await service.from("versoes_orcamento").delete().eq("id", versaoId);
    };

    // 2) Mensal (decisão 078): os meses da vigente vão antes dos grupos, e
    //    cada grupo aponta para o mês da versão nova, casado pela data.
    const mesIdPorData = new Map<string, string>();
    if (modeloEfetivoDaPlanilha(orcamento.planilha_midia, orcamento.categoria?.modelo_planilha) === "mensal") {
      const copiados = await copiarMesesEntreVersoes(supabase, {
        tenantId,
        origemId: vigente.id,
        destinoId: versaoId,
        profileId: session.profile.id,
      });
      for (const m of alvo.mesesDaVigente) {
        const novo = copiados.get(m.id);
        if (novo) mesIdPorData.set(m.mes, novo);
      }
      const faltouMes =
        mesIdPorData.size !== alvo.mesesDaVigente.length ||
        plano.grupos.some((g) => !g.mes || !mesIdPorData.has(g.mes));
      if (faltouMes) {
        await desfazer();
        return falhar(`Orçamento “${orcamento.nome}”: não foi possível copiar os meses da versão.`);
      }
    }

    // 3) Grupos, na ordem da planilha.
    const gruposParaInserir = plano.grupos.map((g, i) => ({
      tenant_id: tenantId,
      versao_orcamento_id: versaoId,
      nome: g.nome,
      ordem: i + 1,
      mes_id: g.mes ? (mesIdPorData.get(g.mes) ?? null) : null,
    }));
    const { data: gruposCriados, error: gruposErr } =
      gruposParaInserir.length > 0
        ? await supabase
            .from("versoes_orcamento_grupos")
            .insert(gruposParaInserir)
            .select("id, ordem")
        : { data: [] as { id: string; ordem: number }[], error: null };
    if (gruposErr || !gruposCriados) {
      console.error("[importacao.projeto.grupos]", gruposErr?.message);
      await desfazer();
      return falhar(`Orçamento “${orcamento.nome}”: não foi possível criar os grupos.`);
    }
    const grupoIdPorOrdem = new Map(
      (gruposCriados as { id: string; ordem: number }[]).map((g) => [g.ordem, g.id]),
    );

    // 4) Itens: casado mantém planejado, categoria, rastro e a marca de
    //    save; novo nasce com planejado zerado (decisão do Tiago) e com a
    //    marca de save que a versão dá a linha nova.
    const itensParaInserir: any[] = [];
    let ordemGlobal = 0;
    plano.grupos.forEach((g, i) => {
      const grupoId = grupoIdPorOrdem.get(i + 1);
      if (!grupoId) return;
      for (const it of g.itens) {
        ordemGlobal += 1;
        const origem = it.origem;
        itensParaInserir.push({
          tenant_id: tenantId,
          versao_orcamento_id: versaoId,
          grupo_id: grupoId,
          ordem: ordemGlobal,
          item: it.item,
          tipo_custo: it.tipo_custo,
          valor_unitario_orcado: it.valor_unitario_orcado,
          quantidade_orcada: it.quantidade_orcada,
          dias_meses_orcado: it.dias_meses_orcado,
          valor_unitario_planejado: origem ? origem.valor_unitario_planejado : 0,
          quantidade_planejada: origem ? origem.quantidade_planejada : 0,
          dias_meses_planejado: origem ? origem.dias_meses_planejado : 0,
          categoria_id: origem ? origem.categoria_id : null,
          planilha_origem: origem
            ? origem.planilha_origem
            : `linha ${it.linha_xlsx}`,
          em_save: origem ? origem.em_save : vigente.save_por_padrao === true,
          // A linha casada que continua em save leva o planejado que o save
          // zerou (decisão 099): sem ele, o que ela herda é o planejado
          // zerado e o trigger não teria o que devolver quando o save sair.
          ...(origem && origem.em_save && res.planejadoAntesSave.has(origem.id)
            ? { planejado_antes_save: res.planejadoAntesSave.get(origem.id) }
            : {}),
        });
      }
    });
    if (itensParaInserir.length > 0) {
      const { error: itensErr } = await supabase
        .from("versoes_orcamento_itens")
        .insert(itensParaInserir);
      if (itensErr) {
        console.error("[importacao.projeto.itens]", itensErr.message);
        await desfazer();
        return falhar(`Orçamento “${orcamento.nome}”: não foi possível gravar os itens.`);
      }
    }

    // 5) Registro da importação e auditoria. Orçamento aprovado não chega
    //    aqui: `analisar` o recusa (07/10/2026).
    const { error: impErr } = await service.from("orcamento_importacoes").insert({
      tenant_id: tenantId,
      orcamento_id: orcamento.id,
      versao_orcamento_id: versaoId,
      arquivo_path: null,
      arquivo_nome_original: res.arquivo.nome,
      arquivo_tamanho_bytes: res.arquivo.tamanho,
      aba_origem: res.leitura.aba,
      linhas_lidas: res.leitura.linhas_lidas,
      linhas_importadas: itensParaInserir.length,
      linhas_ignoradas: plano.resumo.apagados,
      warnings: res.leitura.warnings as any,
      created_by: session.profile.id,
    });
    if (impErr) console.error("[importacao.projeto.registro]", impErr.message);

    await logAuditEvent({
      acao: "versao_orcamento.importada",
      tenantId,
      entidadeTipo: "versao_orcamento",
      entidadeId: versaoId,
      metadata: {
        orcamento_id: orcamento.id,
        origem: "planilha_do_projeto",
        projeto_id: projetoId,
        importacao_id: importacaoId,
        arquivo_nome: res.arquivo.nome,
        versao_base_id: vigente.id,
        numero_versao: numero,
        ...plano.resumo,
      },
    });

    criadas.push({
      orcamentoId: orcamento.id,
      nome: orcamento.nome,
      versaoId,
      numeroVersao: numero,
    });
    revalidatePath(`/orcamentos/${projetoId}/${orcamento.id}`);
  }

  revalidatePath(`/orcamentos/${projetoId}`);
  revalidatePath(`/orcamentos/${projetoId}/agregado`);
  return { ok: true, versoes: criadas };
}
