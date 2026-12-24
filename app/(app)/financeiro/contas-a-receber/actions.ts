"use server";

import { z } from "zod";
import { MSG_INSS_SO_NO_PAGAMENTO, temInssRetido, valorDaBaixaSchema } from "@/lib/validations/baixa-parcial";
import { rateioSchema } from "@/lib/validations/conta-avulsa";
// A Conciliação automática relê a página sozinha, uma vez por gesto (`lib/releitura.ts`);
// para as outras telas, é o `revalidatePath` de sempre.
import { revalidarCaminho as revalidatePath } from "@/lib/releitura";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/auth/audit";
import { PRIMEIRA_COMPETENCIA } from "@/lib/fiscal/apuracao";
import { codigoDoCnae, reformaDaNota } from "@/lib/fiscal/calculos";
import { ALIQUOTAS_DA_REFORMA_PADRAO } from "@/lib/fiscal/cadastro";
import { lerMesesDoNovoFaturamento, type MesDoNovoFaturamento } from "./meses-do-novo-faturamento";
import { guiasDaEmissaoParaConferir, type ApuracaoDaEmissao } from "@/lib/fiscal/faturar";
import { ehCentroDasNotas } from "@/lib/financeiro/notas-de-socio";
import { repartirEmJobESave } from "@/lib/calculos/save-faturamento";

type Ok<T extends object = object> = { ok: true } & T;
type Err = { ok: false; message: string };
type Result<T extends object = object> = Ok<T> | Err;

async function checarGateFinanceiro(
  entidadeId: string,
  entidadeTipo: string,
  acaoTentada: string,
): Promise<
  | { ok: true; session: Awaited<ReturnType<typeof requireSession>>; supabase: ReturnType<typeof createClient> }
  | Err
> {
  const session = await requireSession();
  const supabase = createClient();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    await logAuditEvent({
      acao: "acao_negada",
      tenantId: session.activeTenant.id,
      entidadeTipo,
      entidadeId,
      metadata: { acao_tentada: acaoTentada, motivo: "sem_permissao_financeira" },
    });
    return { ok: false, message: "Apenas admin ou financeiro pode executar esta ação." };
  }
  return { ok: true, session, supabase };
}

// ---------------------------------------------------------------------------
// Upload NF PDF
// ---------------------------------------------------------------------------

export async function uploadNfPdf(formData: FormData): Promise<Result<{ path: string }>> {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    return { ok: false, message: "Apenas admin ou financeiro pode fazer upload." };
  }
  const supabase = createClient();

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return { ok: false, message: "Arquivo inválido." };
  }
  if (file.size > 10 * 1024 * 1024) {
    return { ok: false, message: "Arquivo maior que 10 MB." };
  }
  if (file.type !== "application/pdf") {
    return { ok: false, message: "Apenas PDF é aceito." };
  }

  const tempId = crypto.randomUUID();
  const path = `${session.activeTenant.id}/${tempId}/nf.pdf`;

  const { error } = await supabase.storage
    .from("faturamentos-nf")
    .upload(path, file, { contentType: "application/pdf", upsert: false });

  if (error) return { ok: false, message: `Falha no upload: ${error.message}` };

  return { ok: true, path };
}

/**
 * O arquivo da PO anexado no Faturar (decisão 234): PDF ou imagem, no mesmo
 * bucket do PDF da nota. O registro na nota sai com o `emitirFaturamento`.
 */
export async function uploadPoPdf(
  formData: FormData,
): Promise<Result<{ path: string; nome_arquivo: string; mime_type: "application/pdf" | "image/png" | "image/jpeg"; tamanho_bytes: number }>> {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    return { ok: false, message: "Apenas admin ou financeiro pode fazer upload." };
  }
  const supabase = createClient();

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return { ok: false, message: "Arquivo inválido." };
  }
  if (file.size > 10 * 1024 * 1024) {
    return { ok: false, message: "Arquivo maior que 10 MB." };
  }
  const tipo = file.type;
  if (tipo !== "application/pdf" && tipo !== "image/png" && tipo !== "image/jpeg") {
    return { ok: false, message: "A PO vai em PDF, PNG ou JPG." };
  }

  const nome = file.name.replace(/[^\w.\-]+/g, "_").slice(-120) || "po";
  const path = `${session.activeTenant.id}/${crypto.randomUUID()}/po-${nome}`;

  const { error } = await supabase.storage
    .from("faturamentos-nf")
    .upload(path, file, { contentType: tipo, upsert: false });

  if (error) return { ok: false, message: `Falha no upload: ${error.message}` };

  return { ok: true, path, nome_arquivo: file.name, mime_type: tipo, tamanho_bytes: file.size };
}

/** URL assinada para ver o PDF da NF dentro do drawer (modo leitura). */
export async function urlAnexoNf(path: string): Promise<Result<{ url: string }>> {
  const gate = await checarGateFinanceiro(path, "faturamento", "faturamento.anexo_lido");
  if (!gate.ok) return gate;

  const { data, error } = await gate.supabase.storage
    .from("faturamentos-nf")
    .createSignedUrl(path, 60 * 10);

  if (error || !data) {
    return { ok: false, message: "Não foi possível abrir o PDF da nota." };
  }
  return { ok: true, url: data.signedUrl };
}

// ---------------------------------------------------------------------------
// Decisão 256: os meses do job mensal para o Novo faturamento
// ---------------------------------------------------------------------------

export async function carregarMesesDoNovoFaturamento(
  jobId: string,
): Promise<Result<{ meses: MesDoNovoFaturamento[] }>> {
  if (!z.string().uuid().safeParse(jobId).success) return { ok: false, message: "Job inválido." };
  const gate = await checarGateFinanceiro(jobId, "job", "faturamento.meses_lidos");
  if (!gate.ok) return gate;
  const meses = await lerMesesDoNovoFaturamento(gate.supabase, gate.session.activeTenant.id, jobId);
  if (!meses) return { ok: false, message: "Não foi possível ler os meses do job. Tente de novo." };
  return { ok: true, meses };
}

// ---------------------------------------------------------------------------
// Anexar o PDF da NF que entrou sem ele (decisão 276)
// ---------------------------------------------------------------------------

const anexarPdfSchema = z.object({
  faturamento_id: z.string().uuid(),
  path: z.string().min(1).max(500),
});

/** A NF da planilha que entrou sem PDF ganha o anexo depois. Só a que está
 *  sem anexo: a nota com PDF não troca de arquivo por aqui. */
export async function anexarPdfDaNota(input: unknown): Promise<Result> {
  const parsed = anexarPdfSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Entrada inválida." };
  const gate = await checarGateFinanceiro(parsed.data.faturamento_id, "faturamento", "faturamento.pdf_anexado");
  if (!gate.ok) return gate;
  const { session, supabase } = gate;
  if (!parsed.data.path.startsWith(`${session.activeTenant.id}/`)) {
    return { ok: false, message: "Anexo inválido: envie o PDF de novo." };
  }
  // A nota só muda pelas funções do banco (sem UPDATE para `authenticated`).
  const { data: numeroNf, error } = await supabase.rpc("anexar_pdf_da_nota", {
    p_faturamento_id: parsed.data.faturamento_id,
    p_path: parsed.data.path,
  });
  if (error) return { ok: false, message: error.message };
  await logAuditEvent({
    acao: "faturamento.pdf_anexado",
    tenantId: session.activeTenant.id,
    entidadeTipo: "faturamento",
    entidadeId: parsed.data.faturamento_id,
    metadata: { numero_nf: numeroNf as string, path: parsed.data.path },
  });
  revalidatePath("/financeiro/contas-a-receber");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Emitir Faturamento
// ---------------------------------------------------------------------------

const parcelaSchema = z.object({
  numero: z.number().int().min(1),
  valor: z.number().positive(),
  data_vencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

/**
 * Um item da nota: o job (ou BV) coberto, e por quanto.
 *
 * `envio_parcela_id` é o que amarra o item à parcela do envio — é ele que
 * faz o saldo baixar na linha certa da aba Faturamento.
 */
const itemSchema = z.object({
  // `save` só existe no ITEM, nunca no cabeçalho: a nota continua sendo
  // do job, e o que separa o faturamento próprio do saldo em save são os
  // itens (docs/decisions/028-save-entre-jobs.md).
  origem_tipo: z.enum(["job", "bv", "avulso", "save"]),
  origem_id: z.string().uuid().nullable(),
  envio_parcela_id: z.string().uuid().nullable(),
  valor: z.number().positive(),
  // Decisão 276: o job da planilha do item — a NF presa a ele (nota avulsa)
  // ou, na nota de job, a origem da carga das NFs da planilha.
  job_planilha_chave: z.string().trim().min(1).max(300).nullable().default(null),
  job_planilha_nome: z.string().trim().min(1).max(300).nullable().default(null),
  // Decisão 292: o mês do item do Novo faturamento (job mensal, Mídia Off).
  // Cada item com o seu: a nota pode ter vários jobs, e o mesmo job em dois
  // meses. O previsto do mês sai do servidor.
  mes_referencia: z
    .string()
    .regex(/^\d{4}-\d{2}-01$/, "Mês inválido.")
    .nullable()
    .default(null),
  // Decisão 292: o job que o GP enviou, na mesma nota do Novo faturamento.
  // O formulário manda o job (e o mês) e o valor; o servidor acha as
  // parcelas do envio com saldo e reparte entre job e save.
  do_envio: z.boolean().default(false),
});

const anexoDaPoSchema = z.object({
  envio_anexo_id: z.string().uuid().nullable(),
  path: z.string().min(1).max(500),
  nome_arquivo: z.string().trim().min(1).max(200),
  mime_type: z.enum(["application/pdf", "image/png", "image/jpeg"]),
  tamanho_bytes: z.number().int().nonnegative().nullable(),
});

const poSchema = z.object({
  job_id: z.string().uuid().nullable(),
  mes: z.string().max(20).nullable(),
  numero_po: z.string().trim().max(120, "O Nº da PO tem no máximo 120 caracteres.").nullable(),
  anexos: z.array(anexoDaPoSchema).max(20),
});

const emitirSchema = z.object({
  empresa_id: z.string().uuid("Selecione a empresa (gerencial)."),
  // Módulo fiscal (02/10/2026): o CNPJ que emite a nota e o CNAE da lista
  // dele. Os dois se gravam pela `registrar_fiscal_da_nota`, logo depois da
  // emissão; o texto `cnae` continua indo junto, tirado do CNAE da lista.
  estabelecimento_id: z.string().uuid("Escolha o CNPJ emissor."),
  fiscal_cnae_id: z.string().uuid("Escolha o CNAE a ser utilizado na nota."),
  origem_tipo: z.enum(["job", "bv", "avulso"]),
  origem_id: z.string().uuid().nullable(),
  cliente_id: z.string().uuid().nullable(),
  fornecedor_id: z.string().uuid().nullable(),
  numero_nf: z.string().trim().min(1, "Informe o número da NF."),
  data_emissao: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data de emissão inválida."),
  valor_total: z.number().positive("O valor total da NF precisa ser maior que zero."),
  descricao: z.string().trim().min(3, "Escreva a descrição que vai na nota fiscal."),
  // Classificação fiscal da nota. Até 31/08/2026 era pedida à produção no
  // envio para faturamento; virou responsabilidade de quem emite a nota.
  // Desde o módulo fiscal (02/10/2026) vem da lista do CNPJ emissor: o
  // texto gravado é o código do CNAE da lista (`fiscal_cnae_id`), relido
  // abaixo — este campo só confirma que o formulário mandou algum.
  cnae: z
    .string()
    .trim()
    .min(1, "Informe o CNAE a ser utilizado na nota.")
    .max(120, "Máximo 120 caracteres."),
  // Decisão 276: a NF da planilha sem PDF entra marcada (caminho vazio) e o
  // PDF se anexa depois; fora da carga da planilha, o PDF é obrigatório.
  anexo_nf_path: z.string(),
  sem_pdf: z.boolean().default(false),
  // Só o avulso informa (é o campo "Centro de custo" do formulário). Em
  // job/BV a classificação que vale é a da baixa do título.
  plano_conta_tipo_id: z.string().uuid().nullable(),
  plano_conta_subtipo_id: z.string().uuid().nullable(),
  itens: z.array(itemSchema).min(1, "A nota precisa cobrir ao menos um item."),
  parcelas: z.array(parcelaSchema).min(1, "A nota precisa de ao menos uma parcela."),
  // Rateio de regional da nota avulsa (decisão 086). A nota de job ou de BV
  // não leva: a receita fica na regional do job. A forma completa (regional
  // escolhida, soma 100, sem repetir) é conferida abaixo só para o avulso.
  rateio: z
    .array(z.object({ regional_id: z.string(), percentual: z.number() }))
    .default([]),
  // Decisão 184: o CNPJ do tomador é campo do Faturar (nasce com o do envio
  // ou com o do cadastro do cliente); "Tomador no exterior" sai sem CNPJ. A
  // nota avulsa pode se referir a um job, que dá empresa, regional e cliente.
  cnpj_tomador: z.string().nullable().default(null),
  tomador_exterior: z.boolean().default(false),
  // Decisão 292: o tomador não informado (sem CNPJ e sem a marca de exterior).
  tomador_nao_informado: z.boolean().default(false),
  job_referencia_id: z.string().uuid().nullable().default(null),
  // Decisão 234: o Nº e o anexo da PO, opcionais, registrados na nota — uma
  // PO na avulsa (sem job), uma por job (e mês) na nota de job. O arquivo do
  // envio vai por referência; o anexado no Faturar subiu por `uploadPoPdf`.
  pos: z.array(poSchema).max(50).default([]),
  // Decisão 247: a nota de save avulso. O valor vira crédito do cliente
  // (o principal: NF sem imposto e sem honorários), consumido nos jobs dele.
  save_avulso: z
    .object({
      nome: z.string().trim().min(1, "Dê um nome ao save avulso.").max(120, "Máximo 120 caracteres."),
      percentual_honorarios: z.number().min(0, "Informe os honorários do save avulso.").max(999),
      percentual_imposto: z.number().min(0, "Escolha o imposto do save avulso.").max(99.99),
    })
    .nullable()
    .default(null),
  // Decisão 256: o Novo faturamento — o financeiro fatura o job no lugar do
  // envio da produção (no mensal, um mês).
  faturado_pelo_financeiro: z.boolean().default(false),
  mes_referencia: z
    .string()
    .regex(/^\d{4}-\d{2}-01$/, "Mês inválido.")
    .nullable()
    .default(null),
  // Decisão 256: o repasse (custo AR) que sai da base do ISS.
  valor_deducoes: z.number().min(0, "As deduções não podem ser negativas.").default(0),
  // Decisão 256: as alíquotas que o cliente retém, quando já se sabe.
  retencoes_previstas: z
    .array(
      z.object({
        imposto: z.enum(["ISS", "PIS", "COFINS", "CSLL", "IRRF"]),
        aliquota: z.number().gt(0, "Informe a alíquota retida.").lt(100, "A alíquota retida vai até 99,99%."),
      }),
    )
    .max(5)
    .default([]),
  // Decisão 256: os recebimentos presos ao job que entram na nota.
  recebidos_associados: z.array(z.string().uuid()).max(50).default([]),
});

const centavosDe = (v: number) => Math.round(v * 100) / 100;

/** Decisão 292 (231, D4): o subtipo é o 15.001, das notas de sócio? */
async function ehNotaDeSocio(
  supabase: ReturnType<typeof createClient>,
  subtipoId: string | null,
): Promise<boolean> {
  if (!subtipoId) return false;
  const { data } = await supabase
    .from("plano_contas_subtipos")
    .select("codigo, tipo:plano_contas_tipos(codigo)")
    .eq("id", subtipoId)
    .maybeSingle<{ codigo: string; tipo: { codigo: string } | null }>();
  return ehCentroDasNotas(data?.tipo?.codigo, data?.codigo);
}

/** Hoje no fuso da casa (o servidor roda em UTC): o mesmo dia da aba Apuração. */
const hojeEmSaoPaulo = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

export async function emitirFaturamento(
  input: unknown,
): Promise<
  Result<{
    faturamento_id: string;
    /** A nota saiu, mas o CNPJ emissor e o CNAE não se registraram nela:
     *  o formulário mostra isto e não deixa emitir de novo. */
    avisoFiscal: string | null;
    /** O que o aviso depois de emitir precisa para dizer em que Apuração os
     *  impostos da nota entraram (`avisoDaApuracao`). Nulo sem o registro
     *  fiscal: a nota não entra na Apuração. */
    apuracao: ApuracaoDaEmissao | null;
  }>
> {
  const parsed = emitirSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Entrada inválida." };
  }
  const gate = await checarGateFinanceiro(
    parsed.data.origem_id ?? "",
    "faturamento",
    "faturamento.emitido",
  );
  if (!gate.ok) return gate;
  const { session, supabase } = gate;

  const d = parsed.data;

  // Decisão 276: só a NF da planilha (todos os itens com o job da planilha)
  // entra sem PDF; as outras pedem o anexo, como sempre.
  const daPlanilha = d.itens.every((i) => i.job_planilha_chave && i.job_planilha_nome);
  if (d.itens.some((i) => (i.job_planilha_chave === null) !== (i.job_planilha_nome === null))) {
    return { ok: false, message: "O job da planilha do item precisa da chave e do nome." };
  }
  if (d.itens.some((i) => i.job_planilha_chave && i.origem_tipo === "bv")) {
    return { ok: false, message: "O BV não leva job da planilha." };
  }
  // Decisão 292 (231, D4): a nota de sócio (avulsa Sem job no 15.001) sai sem
  // rateio e pode sair sem PDF — o Tiago: não há PDF dessas notas.
  const notaDeSocio =
    d.origem_tipo === "avulso" && !d.save_avulso && (await ehNotaDeSocio(supabase, d.plano_conta_subtipo_id));
  if (d.sem_pdf ? !(daPlanilha || notaDeSocio) || d.anexo_nf_path !== "" : d.anexo_nf_path.trim() === "") {
    return {
      ok: false,
      message: d.sem_pdf
        ? "Só a NF da planilha e a nota de sócio entram sem PDF."
        : "Anexe o PDF da nota fiscal antes de emitir.",
    };
  }

  // Coerência contraparte × origem (defensivo — a RPC e o CHECK também
  // validam, e é aqui que a mensagem sai legível).
  if (d.origem_tipo === "bv" && (!d.fornecedor_id || d.cliente_id)) {
    return { ok: false, message: "BV precisa de fornecedor (e não cliente)." };
  }
  if (
    (d.origem_tipo === "job" || d.origem_tipo === "avulso") &&
    (!d.cliente_id || d.fornecedor_id)
  ) {
    return { ok: false, message: "Job e avulso precisam de cliente (e não fornecedor)." };
  }
  if (d.origem_tipo === "avulso" && (!d.plano_conta_tipo_id || !d.plano_conta_subtipo_id)) {
    return { ok: false, message: "No faturamento avulso, informe o centro de custo." };
  }
  // Decisão 184: fora do BV, a nota sai para um CNPJ de 14 números ou para
  // um tomador no exterior, sem CNPJ. A RPC confere de novo.
  const cnpjTomador = (d.cnpj_tomador ?? "").replace(/\D/g, "");
  if (d.tomador_exterior && d.tomador_nao_informado) {
    return { ok: false, message: "Escolha só uma: tomador no exterior ou tomador não informado." };
  }
  const semCnpj = d.tomador_exterior || d.tomador_nao_informado;
  if (d.origem_tipo !== "bv" && !semCnpj && !/^\d{14}$/.test(cnpjTomador)) {
    return { ok: false, message: "Informe o CNPJ do tomador, ou escolha “No exterior” ou “Não informado”." };
  }
  // Decisão 265: a avulsa "referente a um job" saiu — extra de job ganha
  // orçamento próprio, e a nota do job é a do Novo faturamento (Job, no
  // "+ Faturamento"). As notas antigas com job de referência ficam como estão.
  if (d.job_referencia_id) {
    return {
      ok: false,
      message: "A nota de um job sai pelo Job do “+ Faturamento”, que conta no faturamento dele.",
    };
  }
  // Decisão 247: o save avulso é uma avulsa sem job e sem rateio — a
  // regional é a do job que consumir o crédito.
  if (d.save_avulso) {
    if (d.origem_tipo !== "avulso" || d.job_referencia_id) {
      return { ok: false, message: "O save avulso é uma nota avulsa, sem job de referência." };
    }
    if (d.rateio.length > 0) {
      return { ok: false, message: "O save avulso não leva rateio de regional: fica na regional do job que consumir." };
    }
  } else if (notaDeSocio) {
    // Decisão 292 (231, D4): a nota de sócio (15.001) é TD, sem rateio.
    if (d.rateio.length > 0) {
      return { ok: false, message: "A nota de sócio não leva rateio de regional: a regional é TD." };
    }
  } else if (d.origem_tipo === "avulso") {
    // A nota sem job não tem de onde tirar regional: o rateio vem com ela,
    // como na despesa sem job (082). A RPC confere de novo, com a empresa.
    const rateio = rateioSchema.safeParse(d.rateio);
    if (!rateio.success) {
      return {
        ok: false,
        message: `Rateio de regional: ${rateio.error.issues[0]?.message ?? "a soma dos percentuais deve ser 100,00."}`,
      };
    }
  } else if (d.rateio.length > 0) {
    return {
      ok: false,
      message:
        "Só a nota avulsa leva rateio de regional: a nota de job ou de BV fica na regional do job.",
    };
  }

  // A PO (decisão 234): BV não tem; o arquivo novo é da pasta do tenant.
  const pos = d.pos.filter((p) => (p.numero_po ?? "").trim() !== "" || p.anexos.length > 0);
  if (pos.length > 0 && d.origem_tipo === "bv") {
    return { ok: false, message: "BV não leva PO." };
  }
  if (pos.some((p) => p.anexos.some((a) => !a.envio_anexo_id && !a.path.startsWith(`${session.activeTenant.id}/`)))) {
    return { ok: false, message: "Anexo da PO inválido: anexe o arquivo de novo." };
  }

  // BV nunca entra em NF agrupada: a contraparte dele é o fornecedor.
  const bvs = d.itens.filter((i) => i.origem_tipo === "bv");
  if (bvs.length > 0 && d.itens.length > 1) {
    return {
      ok: false,
      message:
        "BV tem o fornecedor como contraparte e precisa ser faturado individualmente.",
    };
  }

  const somaItens = d.itens.reduce((s, i) => s + i.valor, 0);
  if (Math.abs(somaItens - d.valor_total) > 0.01) {
    return {
      ok: false,
      message: `A soma dos jobs desta NF (${brl(somaItens)}) não fecha com o total (${brl(d.valor_total)}).`,
    };
  }
  const somaParcelas = d.parcelas.reduce((s, p) => s + p.valor, 0);
  if (Math.abs(somaParcelas - d.valor_total) > 0.01) {
    return {
      ok: false,
      message: `A soma das parcelas (${brl(somaParcelas)}) não fecha com o total da NF (${brl(d.valor_total)}).`,
    };
  }

  // Decisão 292: o Novo faturamento cobre vários jobs do mesmo cliente, cada
  // item com o seu mês; o job que o GP enviou entra pela parcela do envio
  // (`do_envio`). A nota de envio e a avulsa não levam mês.
  // Decisão 345: o Faturar do envio também ganha o Adicionar job. A nota
  // junta as parcelas do envio (com `envio_parcela_id`) e os jobs
  // adicionados: sem envio, pelo Novo (a nota fica "do financeiro"); com
  // envio, pela parcela do envio deles (`do_envio`, resolvida aqui).
  if (d.faturado_pelo_financeiro) {
    if (
      d.origem_tipo !== "job" ||
      d.itens.some((i) => !i.origem_id || (i.origem_tipo !== "job" && i.origem_tipo !== "save"))
    ) {
      return { ok: false, message: "O Novo faturamento é uma nota de jobs; o envio do GP entra pelo job." };
    }
    if (!d.itens.some((i) => !i.do_envio && !i.envio_parcela_id)) {
      return { ok: false, message: "O Novo faturamento cobre ao menos um job sem envio do GP esperando nota." };
    }
  } else if (d.mes_referencia || d.itens.some((i) => i.mes_referencia && !i.do_envio)) {
    return { ok: false, message: "Só o Novo faturamento leva o mês." };
  } else if (d.itens.some((i) => i.do_envio) && (d.origem_tipo !== "job" || d.itens.some((i) => i.origem_tipo === "bv"))) {
    return { ok: false, message: "Só a nota de jobs junta outro job pelo envio do GP." };
  }
  if (d.valor_deducoes > d.valor_total + 0.004) {
    return { ok: false, message: "As deduções não podem passar do valor total da nota." };
  }
  if (new Set(d.retencoes_previstas.map((r) => r.imposto)).size !== d.retencoes_previstas.length) {
    return { ok: false, message: "Cada imposto aparece uma vez nas retenções." };
  }

  // Módulo fiscal: o CNPJ emissor ativo, e o CNAE dele, ativo e vigente na
  // data de emissão — conferidos ANTES de emitir, porque o registro fiscal
  // é uma segunda chamada e a nota emitida não volta atrás se ela recusar.
  // O texto `cnae` da nota sai do cadastro, e não do que o navegador mandou.
  const jobsDoNovo = d.faturado_pelo_financeiro
    ? [...new Set(d.itens.filter((i) => !i.do_envio && !i.envio_parcela_id).map((i) => i.origem_id as string))]
    : [];

  // Decisão 338: o Novo faturamento trava como o envio do GP
  // (`conferirEnvioDoJob`): não sai nota de job com errata esperando revisão
  // ou com errata pronta parada — a nota sairia por um número que a errata
  // ainda pode mudar.
  if (jobsDoNovo.length > 0) {
    const { data: ativas, error: ativasErr } = await supabase.rpc("jobs_com_errata_ativa", { p_jobs: jobsDoNovo });
    if (ativasErr) {
      console.error("[faturamento.novo.errata]", ativasErr.message);
      return { ok: false, message: "Não foi possível conferir as erratas dos jobs desta nota. Tente de novo." };
    }
    const lista = (ativas ?? []) as Array<{ codigo: string; motivo: "revisao" | "pronta" }>;
    const emRevisao = lista.filter((a) => a.motivo === "revisao").map((a) => a.codigo);
    if (emRevisao.length > 0) {
      return {
        ok: false,
        message: `${emRevisao.join(", ")}: uma errata mexeu no job e espera a revisão da abertura. Registre a revisão (ou devolva a errata) antes de faturar.`,
      };
    }
    const comPronta = lista.filter((a) => a.motivo === "pronta").map((a) => a.codigo);
    if (comPronta.length > 0) {
      return {
        ok: false,
        message: `${comPronta.join(", ")}: há uma errata pronta para envio parada no job. A Produção precisa enviá-la ou descartá-la antes de faturar.`,
      };
    }
  }
  const [estabRes, cnaeRes, reformaRes, mesesDosJobs, pendentesRes] = await Promise.all([
    supabase
      .from("fiscal_estabelecimentos")
      .select("id, ativo, empresa_contabil_id")
      .eq("id", d.estabelecimento_id)
      .eq("tenant_id", session.activeTenant.id)
      .maybeSingle<{ id: string; ativo: boolean; empresa_contabil_id: string }>(),
    supabase
      .from("fiscal_cnaes")
      .select(
        "id, estabelecimento_id, codigo, subitem, cumulativo, ativo, vigencia_inicio, vigencia_fim, " +
          "aliquota_iss, aliquota_pis, aliquota_cofins",
      )
      .eq("id", d.fiscal_cnae_id)
      .eq("tenant_id", session.activeTenant.id)
      .maybeSingle<{
        id: string;
        estabelecimento_id: string;
        codigo: string;
        subitem: string | null;
        cumulativo: boolean;
        ativo: boolean;
        vigencia_inicio: string;
        vigencia_fim: string | null;
        aliquota_iss: number | string | null;
        aliquota_pis: number | string;
        aliquota_cofins: number | string;
      }>(),
    // Decisão 256: as alíquotas de CBS e IBS vigentes na emissão (cadastro
    // de impostos); sem linha, as da fase de teste.
    supabase
      .from("fiscal_parametros")
      .select("chave, valor, vigencia_inicio")
      .eq("tenant_id", session.activeTenant.id)
      .in("chave", ["cbs", "ibs"])
      .lte("vigencia_inicio", d.data_emissao)
      .order("vigencia_inicio", { ascending: false }),
    // Decisão 256: no job mensal, o previsto do mês que o Novo faturamento
    // fecha — e a conferência de que o job fatura por mês. 292: de cada job.
    Promise.all(
      jobsDoNovo.map(async (id) => [id, await lerMesesDoNovoFaturamento(supabase, session.activeTenant.id, id)] as const),
    ),
    // Decisão 292: as parcelas do envio do GP dos jobs que entram pelo envio.
    d.itens.some((i) => i.do_envio)
      ? supabase
          .from("vw_faturamento_pendente")
          .select("job_id, mes_referencia, envio_parcela_id, saldo, saldo_proprio, data_prevista, parcela_numero")
          .eq("tenant_id", session.activeTenant.id)
          .eq("origem_tipo", "job")
          .in(
            "job_id",
            d.itens.filter((i) => i.do_envio).map((i) => i.origem_id as string),
          )
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (estabRes.error || cnaeRes.error) {
    return {
      ok: false,
      message: `Falha ao conferir o CNPJ emissor e o CNAE: ${(estabRes.error ?? cnaeRes.error)?.message}`,
    };
  }
  if (!estabRes.data?.ativo) {
    return { ok: false, message: "Escolha um CNPJ emissor ativo do cadastro de impostos." };
  }
  const empresaContabilId = estabRes.data.empresa_contabil_id;
  const cnaeDaLista = cnaeRes.data;
  if (!cnaeDaLista || !cnaeDaLista.ativo || cnaeDaLista.estabelecimento_id !== d.estabelecimento_id) {
    return { ok: false, message: "O CNAE escolhido não é do CNPJ emissor." };
  }
  // Decisão 276: a NF da planilha emitida antes do cadastro de impostos (que
  // começa em 2026) leva o CNAE dela mesmo assim; ela fica fora da Apuração.
  const antesDoCadastro = daPlanilha && cnaeDaLista.vigencia_inicio > d.data_emissao;
  if (
    (cnaeDaLista.vigencia_inicio > d.data_emissao && !antesDoCadastro) ||
    (cnaeDaLista.vigencia_fim !== null && cnaeDaLista.vigencia_fim < d.data_emissao)
  ) {
    return { ok: false, message: "O CNAE escolhido não está vigente na data de emissão." };
  }
  const cnaeTexto = codigoDoCnae(cnaeDaLista);

  // Decisão 256: no mensal, o Novo faturamento leva o mês e o previsto dele.
  // 292: cada item com o mês dele (o formulário de um job só ainda pode
  // mandar o mês na nota) e o previsto do mês, lido aqui.
  const mesesPorJob = new Map(mesesDosJobs);
  type ItemDaNota = (typeof d.itens)[number] & { previsto_do_mes: number | null };
  let itensDaNota: ItemDaNota[] = d.itens.map((i) => ({ ...i, previsto_do_mes: null }));
  if (d.faturado_pelo_financeiro) {
    for (const item of itensDaNota) {
      if (item.do_envio || item.envio_parcela_id) continue;
      const meses = mesesPorJob.get(item.origem_id as string) ?? null;
      const mesDoItem = item.mes_referencia ?? d.mes_referencia;
      if (meses && !mesDoItem) return { ok: false, message: "Escolha o mês de cada job mensal desta nota." };
      if (!meses && mesDoItem) return { ok: false, message: "Um dos jobs desta nota não fatura por mês." };
      if (meses && mesDoItem) {
        const mes = meses.find((m) => m.mes === mesDoItem);
        if (!mes) return { ok: false, message: "O mês escolhido não é do job." };
        item.mes_referencia = mesDoItem;
        item.previsto_do_mes = mes.faturamento;
      }
    }
  }
  if (d.itens.some((i) => i.do_envio)) {
    // O item do envio do GP vira os itens das parcelas com saldo, na ordem
    // das parcelas: o job primeiro, depois o save (decisão 028).
    if (pendentesRes.error) {
      return { ok: false, message: `Falha ao ler o envio do GP: ${pendentesRes.error.message}` };
    }
    const pendentes = ((pendentesRes.data ?? []) as Array<{
      job_id: string;
      mes_referencia: string | null;
      envio_parcela_id: string | null;
      saldo: number | string;
      saldo_proprio: number | string | null;
      data_prevista: string | null;
      parcela_numero: number | null;
    }>)
      .filter((p) => p.envio_parcela_id && Number(p.saldo) > 0.004)
      .sort(
        (a, b) =>
          String(a.data_prevista ?? "").localeCompare(String(b.data_prevista ?? "")) ||
          Number(a.parcela_numero ?? 0) - Number(b.parcela_numero ?? 0),
      );
    const expandidos: ItemDaNota[] = [];
    for (const item of itensDaNota) {
      if (!item.do_envio) {
        expandidos.push(item);
        continue;
      }
      let resto = centavosDe(item.valor);
      for (const p of pendentes.filter(
        (x) => x.job_id === item.origem_id && (!item.mes_referencia || x.mes_referencia === item.mes_referencia),
      )) {
        if (resto <= 0.004) break;
        const valor = centavosDe(Math.min(resto, Number(p.saldo)));
        const parte = repartirEmJobESave(valor, Number(p.saldo_proprio ?? p.saldo));
        for (const [tipo, v] of [["job", parte.job], ["save", parte.save]] as const) {
          if (v <= 0.004) continue;
          expandidos.push({
            ...item,
            origem_tipo: tipo,
            envio_parcela_id: p.envio_parcela_id,
            valor: v,
            mes_referencia: null,
            previsto_do_mes: null,
            do_envio: false,
          });
        }
        resto = centavosDe(resto - valor);
      }
      if (resto > 0.01) {
        return { ok: false, message: "O valor do job do envio passa do que o GP enviou e ainda espera nota." };
      }
    }
    itensDaNota = expandidos;
  }

  // Decisão 256: CBS e IBS (reforma tributária, fase de teste) sobre o
  // líquido da nota — o total menos ISS (sobre a base, sem as deduções),
  // PIS e COFINS (sobre o total). Registro na nota, sem guia.
  if (reformaRes.error) {
    console.error("[faturamento.aliquotas_da_reforma]", reformaRes.error.message);
  }
  const aliquotaVigente = (chave: "cbs" | "ibs") =>
    Number(
      ((reformaRes.data ?? []) as Array<{ chave: string; valor: number | string }>).find((p) => p.chave === chave)?.valor ??
        ALIQUOTAS_DA_REFORMA_PADRAO[chave],
    );
  // A fase de teste da reforma começa em 2026: a NF da planilha emitida antes
  // não tem CBS nem IBS (decisão 276).
  const semReforma = daPlanilha && d.data_emissao < "2026-01-01";
  const aliquotasReforma = semReforma
    ? { cbs: 0, ibs: 0 }
    : { cbs: aliquotaVigente("cbs"), ibs: aliquotaVigente("ibs") };
  const centavos = (v: number) => Math.round(v * 100) / 100;
  const baseIss = centavos(Math.max(0, d.valor_total - d.valor_deducoes));
  const reforma = reformaDaNota(
    d.valor_total,
    {
      iss: centavos((baseIss * Number(cnaeDaLista.aliquota_iss ?? 0)) / 100),
      pis: centavos((d.valor_total * Number(cnaeDaLista.aliquota_pis)) / 100),
      cofins: centavos((d.valor_total * Number(cnaeDaLista.aliquota_cofins)) / 100),
    },
    aliquotasReforma,
  );

  const payload = {
    tenant_id: session.activeTenant.id,
    empresa_id: d.empresa_id,
    origem_tipo: d.origem_tipo,
    // NF agrupada não tem origem única — a verdade vai nos itens.
    origem_id: d.itens.length > 1 ? null : d.origem_id,
    cliente_id: d.cliente_id,
    fornecedor_id: d.fornecedor_id,
    numero_nf: d.numero_nf,
    serie: "1",
    data_emissao: d.data_emissao,
    valor_total: d.valor_total,
    descricao: d.descricao,
    cnae: cnaeTexto,
    anexo_nf_path: d.anexo_nf_path,
    plano_conta_tipo_id: d.plano_conta_tipo_id,
    plano_conta_subtipo_id: d.plano_conta_subtipo_id,
    emitido_por: session.profile.id,
    itens: itensDaNota.map(({ do_envio: _envio, ...i }) => i),
    parcelas: d.parcelas,
    rateio: d.origem_tipo === "avulso" ? d.rateio : [],
    cnpj_tomador: d.origem_tipo === "bv" || semCnpj ? null : cnpjTomador,
    tomador_exterior: d.origem_tipo !== "bv" && d.tomador_exterior,
    tomador_nao_informado: d.origem_tipo !== "bv" && d.tomador_nao_informado,
    job_referencia_id: d.origem_tipo === "avulso" ? d.job_referencia_id : null,
    // Decisão 256.
    faturado_pelo_financeiro: d.faturado_pelo_financeiro,
    // 292: o mês vai em cada item; a RPC guarda na nota quando é um só.
    mes_referencia: null,
    previsto_do_mes: null,
    valor_deducoes: centavos(d.valor_deducoes),
    retencoes_previstas: d.retencoes_previstas,
    recebidos_associados: d.recebidos_associados,
    aliquota_cbs: aliquotasReforma.cbs,
    valor_cbs: reforma.cbs,
    aliquota_ibs: aliquotasReforma.ibs,
    valor_ibs: reforma.ibs,
  };
  // O save avulso nasce com a nota, numa transação só (decisão 247).
  const { data: fatId, error } = d.save_avulso
    ? await supabase.rpc("emitir_faturamento_save_avulso", {
        payload,
        p_nome: d.save_avulso.nome,
        p_percentual_honorarios: d.save_avulso.percentual_honorarios,
        p_percentual_imposto: d.save_avulso.percentual_imposto,
      })
    : await supabase.rpc("emitir_faturamento", { payload });

  if (error) return { ok: false, message: `Falha ao emitir: ${error.message}` };

  // O CNPJ emissor e o CNAE da lista, na nota que acabou de sair. Se esta
  // chamada falhar a nota JÁ está emitida: a tela avisa e não deixa emitir
  // de novo (duplicaria a nota).
  const { error: erroFiscal } = await supabase.rpc("registrar_fiscal_da_nota", {
    p_faturamento_id: fatId as string,
    p_estabelecimento_id: d.estabelecimento_id,
    p_fiscal_cnae_id: d.fiscal_cnae_id,
  });
  if (erroFiscal) {
    console.error("[faturamento.registrar_fiscal_da_nota]", fatId, erroFiscal.message);
  }

  // A PO da nota (decisão 234), também depois da emissão: se falhar, a nota
  // já saiu, e o aviso diz que a PO não ficou registrada.
  const erroPo = pos.length > 0 ? await registrarPoDaNota(supabase, session, fatId as string, pos) : null;
  if (erroPo) {
    console.error("[faturamento.po]", fatId, erroPo);
  }

  // O aviso depois de emitir diz em que Apuração os impostos da nota
  // entraram (`avisoDaApuracao`, protótipo aprovado do módulo fiscal) ou
  // que a guia já aprovada da competência passa a mostrar a diferença. A
  // guia só pode estar aprovada em mês encerrado dentro da Apuração: só aí
  // há a consulta, uma só, e junto com o audit — a emissão não fica mais
  // lenta. Sem o registro fiscal a nota não entra na Apuração: sem aviso.
  const hoje = hojeEmSaoPaulo();
  const guias = erroFiscal
    ? null
    : guiasDaEmissaoParaConferir({
        estabelecimentoId: d.estabelecimento_id,
        empresaContabilId,
        emissao: d.data_emissao,
        hoje,
        primeiraCompetencia: PRIMEIRA_COMPETENCIA,
        cnaeCumulativo: cnaeDaLista.cumulativo,
      });

  const [aprovacoesRes] = await Promise.all([
    guias
      ? supabase
          .from("fiscal_aprovacoes")
          .select("chave")
          .eq("tenant_id", session.activeTenant.id)
          .in("chave", [guias.iss, ...guias.pisCofins])
      : Promise.resolve(null),
    logAuditEvent({
      acao: "faturamento.emitido",
      tenantId: session.activeTenant.id,
      entidadeTipo: "faturamento",
      entidadeId: fatId as string,
      metadata: {
        origem_tipo: d.origem_tipo,
        numero_nf: d.numero_nf,
        valor_total: d.valor_total,
        qtd_itens: d.itens.length,
        qtd_parcelas: d.parcelas.length,
        agrupada: d.itens.length > 1,
        regionais_no_rateio: d.rateio.length,
        tomador_exterior: d.tomador_exterior,
        tomador_nao_informado: d.tomador_nao_informado,
        job_referencia_id: d.job_referencia_id,
        estabelecimento_id: d.estabelecimento_id,
        fiscal_cnae_id: d.fiscal_cnae_id,
        cnae: cnaeTexto,
        fiscal_registrado: !erroFiscal,
        ...(erroFiscal ? { erro_fiscal: erroFiscal.message } : {}),
        qtd_pos: pos.length,
        qtd_anexos_po: pos.reduce((s, p) => s + p.anexos.length, 0),
        ...(d.save_avulso ? { save_avulso: d.save_avulso } : {}),
        ...(erroPo ? { erro_po: erroPo } : {}),
        // Decisão 256.
        faturado_pelo_financeiro: d.faturado_pelo_financeiro,
        mes_referencia: d.mes_referencia,
        // Decisão 292: os jobs (e meses) do Novo e o que entrou pelo envio.
        // 345: também na nota do envio com jobs adicionados.
        ...(d.faturado_pelo_financeiro || d.itens.some((i) => i.do_envio)
          ? {
              itens_do_novo: itensDaNota
                .filter((i) => !i.envio_parcela_id)
                .map((i) => ({ job_id: i.origem_id, tipo: i.origem_tipo, mes: i.mes_referencia, valor: i.valor })),
              itens_do_envio: itensDaNota
                .filter((i) => i.envio_parcela_id)
                .map((i) => ({ job_id: i.origem_id, parcela: i.envio_parcela_id, valor: i.valor })),
            }
          : {}),
        valor_deducoes: d.valor_deducoes,
        retencoes_previstas: d.retencoes_previstas,
        recebidos_associados: d.recebidos_associados,
        valor_cbs: reforma.cbs,
        valor_ibs: reforma.ibs,
        // Decisão 292: a nota de sócio (15.001), sem rateio e talvez sem PDF.
        ...(notaDeSocio ? { nota_de_socio: true, sem_pdf: d.sem_pdf } : {}),
        // Decisão 276.
        ...(daPlanilha
          ? { jobs_da_planilha: [...new Set(d.itens.map((i) => i.job_planilha_nome))], sem_pdf: d.sem_pdf }
          : {}),
      },
    }),
  ]);

  // Sem consulta (mês em curso, futuro ou antes da Apuração), nenhuma guia
  // pode estar aprovada. Leitura que falhou não impede nada: o aviso só
  // deixa de dizer se a guia está aprovada.
  let aprovadas: ApuracaoDaEmissao["aprovadas"] = { iss: false, pis_cofins: false };
  if (guias && aprovacoesRes) {
    if (aprovacoesRes.error) {
      console.error("[faturamento.aprovacoes_da_competencia]", fatId, aprovacoesRes.error.message);
      aprovadas = null;
    } else {
      const chaves = new Set(((aprovacoesRes.data ?? []) as Array<{ chave: string }>).map((a) => a.chave));
      aprovadas = {
        iss: chaves.has(guias.iss),
        pis_cofins: guias.pisCofins.some((c) => chaves.has(c)),
      };
    }
  }

  revalidatePath("/financeiro/contas-a-receber");
  revalidatePath("/financeiro/fluxo-caixa");
  revalidatePath("/financeiro");
  return {
    ok: true,
    faturamento_id: fatId as string,
    avisoFiscal:
      [
        erroFiscal
          ? `A NF ${d.numero_nf} foi emitida, mas o CNPJ emissor e o CNAE não foram registrados nela (${erroFiscal.message}). Não emita a nota de novo: avise o administrador do sistema para completar o registro.`
          : null,
        erroPo
          ? `A NF ${d.numero_nf} foi emitida, mas a PO não ficou registrada nela (${erroPo}). Não emita a nota de novo: avise o administrador do sistema.`
          : null,
      ]
        .filter(Boolean)
        .join(" ") || null,
    apuracao: erroFiscal ? null : { hoje, primeira_competencia: PRIMEIRA_COMPETENCIA, aprovadas },
  };
}

/**
 * Grava a PO da nota recém-emitida (decisão 234): uma linha por PO e os
 * arquivos dela. O arquivo do envio vai pelo caminho que o envio gravou
 * (relido aqui, e conferido de novo pela RLS). Devolve a mensagem do erro, ou
 * nulo.
 */
async function registrarPoDaNota(
  supabase: ReturnType<typeof createClient>,
  session: Awaited<ReturnType<typeof requireSession>>,
  faturamentoId: string,
  pos: Array<z.infer<typeof poSchema>>,
): Promise<string | null> {
  const tenantId = session.activeTenant.id;
  const idsDoEnvio = pos.flatMap((p) => p.anexos.flatMap((a) => (a.envio_anexo_id ? [a.envio_anexo_id] : [])));
  const doEnvio = new Map<string, { path: string; nome_arquivo: string; mime_type: string; tamanho_bytes: number | null }>();
  if (idsDoEnvio.length > 0) {
    const { data, error } = await supabase
      .from("jobs_envio_faturamento_anexos")
      .select("id, path, nome_arquivo, mime_type, tamanho_bytes")
      .eq("tenant_id", tenantId)
      .in("id", idsDoEnvio);
    if (error) return error.message;
    for (const a of (data ?? []) as Array<{ id: string; path: string; nome_arquivo: string; mime_type: string; tamanho_bytes: number | null }>) {
      doEnvio.set(a.id, a);
    }
  }

  const { data: linhas, error: erroPo } = await supabase
    .from("faturamentos_po")
    .insert(
      pos.map((p) => ({
        tenant_id: tenantId,
        faturamento_id: faturamentoId,
        job_id: p.job_id,
        mes: p.job_id ? p.mes : null,
        numero_po: (p.numero_po ?? "").trim() || null,
        created_by: session.profile.id,
      })),
    )
    .select("id, job_id, mes");
  if (erroPo) return erroPo.message;

  const idDaPo = new Map(
    ((linhas ?? []) as Array<{ id: string; job_id: string | null; mes: string | null }>).map((l) => [`${l.job_id ?? ""}|${l.mes ?? ""}`, l.id]),
  );
  type AnexoParaGravar = {
    tenant_id: string;
    faturamento_po_id: string;
    envio_anexo_id: string | null;
    bucket: "envios-faturamento" | "faturamentos-nf";
    path: string;
    nome_arquivo: string;
    mime_type: string;
    tamanho_bytes: number | null;
    created_by: string;
  };
  const anexos = pos.flatMap((p): AnexoParaGravar[] => {
    const poId = idDaPo.get(`${p.job_id ?? ""}|${(p.job_id ? p.mes : null) ?? ""}`);
    if (!poId) return [];
    return p.anexos.flatMap((a): AnexoParaGravar[] => {
      if (a.envio_anexo_id) {
        const e = doEnvio.get(a.envio_anexo_id);
        if (!e) return [];
        return [{
          tenant_id: tenantId,
          faturamento_po_id: poId,
          envio_anexo_id: a.envio_anexo_id,
          bucket: "envios-faturamento",
          path: e.path,
          nome_arquivo: e.nome_arquivo,
          mime_type: e.mime_type,
          tamanho_bytes: e.tamanho_bytes,
          created_by: session.profile.id,
        }];
      }
      return [{
        tenant_id: tenantId,
        faturamento_po_id: poId,
        envio_anexo_id: null,
        bucket: "faturamentos-nf",
        path: a.path,
        nome_arquivo: a.nome_arquivo,
        mime_type: a.mime_type,
        tamanho_bytes: a.tamanho_bytes,
        created_by: session.profile.id,
      }];
    });
  });
  if (anexos.length === 0) return null;
  const { error: erroAnexos } = await supabase.from("faturamentos_po_anexos").insert(anexos);
  return erroAnexos ? erroAnexos.message : null;
}

// ---------------------------------------------------------------------------
// Baixa do recebimento
// ---------------------------------------------------------------------------

/**
 * Os três obrigatórios do protótipo. `pago_em` é o mais importante:
 * título recebido SEMPRE tem data de recebimento — invariante garantida
 * aqui, no schema, e de novo dentro da RPC.
 */
const baixaSchema = z.object({
  titulo_id: z.string().uuid(),
  pago_em: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data do recebimento."),
  conta_bancaria_id: z.string().uuid("Selecione a conta bancária que recebeu."),
  plano_conta_tipo_id: z.string().uuid("Selecione o centro de custo do recebimento."),
  plano_conta_subtipo_id: z
    .string()
    .uuid("Selecione o centro de custo do recebimento."),
  // Baixa parcial e impostos retidos pelo cliente (decisão 125).
  ...valorDaBaixaSchema,
});

export async function darBaixaTitulo(input: unknown): Promise<Result> {
  const parsed = baixaSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Entrada inválida." };
  }
  if (temInssRetido(parsed.data.retencoes)) return { ok: false, message: MSG_INSS_SO_NO_PAGAMENTO };
  const gate = await checarGateFinanceiro(
    parsed.data.titulo_id,
    "titulo_receber",
    "titulo.baixado",
  );
  if (!gate.ok) return gate;
  const { session, supabase } = gate;

  // O banco confere o que falta e os retidos (decisão 125); sem valor,
  // baixa tudo o que falta.
  const { data: lancId, error } = await supabase.rpc("baixar_titulo_receber", {
    p_titulo_id: parsed.data.titulo_id,
    p_pago_em: parsed.data.pago_em,
    p_conta_bancaria_id: parsed.data.conta_bancaria_id,
    p_tipo_id: parsed.data.plano_conta_tipo_id,
    p_subtipo_id: parsed.data.plano_conta_subtipo_id,
    p_valor_baixa: parsed.data.valor_baixa ?? null,
    p_retencoes: parsed.data.retencoes,
  });

  if (error) return { ok: false, message: `Falha ao dar baixa: ${error.message}` };

  await logAuditEvent({
    acao: "titulo.baixado",
    tenantId: session.activeTenant.id,
    entidadeTipo: "titulo_receber",
    entidadeId: parsed.data.titulo_id,
    metadata: {
      pago_em: parsed.data.pago_em,
      conta_bancaria_id: parsed.data.conta_bancaria_id,
      plano_conta_tipo_id: parsed.data.plano_conta_tipo_id,
      plano_conta_subtipo_id: parsed.data.plano_conta_subtipo_id,
      valor_baixa: parsed.data.valor_baixa ?? null,
      retencoes: parsed.data.retencoes,
      lancamento_id: lancId,
    },
  });

  revalidatePath("/financeiro/contas-a-receber");
  revalidatePath("/financeiro/conciliacao");
  revalidatePath("/financeiro/fluxo-caixa");
  revalidatePath("/financeiro");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Repactuar a previsão de recebimento
// ---------------------------------------------------------------------------

const previsaoSchema = z.object({
  titulo_id: z.string().uuid(),
  data_previsao_recebimento: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a nova previsão de recebimento."),
});

/**
 * O lápis da coluna Vencimento.
 *
 * Só a PREVISÃO muda. O vencimento da NF e a 1ª previsão registrada não
 * dependem desta action para ficarem intactos: o trigger
 * `congela_previsao_recebimento_primeira` reverte qualquer tentativa,
 * venha ela daqui ou de fora.
 */
export async function repactuarPrevisaoRecebimento(input: unknown): Promise<Result> {
  const parsed = previsaoSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Entrada inválida." };
  }
  const gate = await checarGateFinanceiro(
    parsed.data.titulo_id,
    "titulo_receber",
    "titulo.previsao_repactuada",
  );
  if (!gate.ok) return gate;
  const { session, supabase } = gate;

  const { data: titulo } = await supabase
    .from("titulos_receber")
    .select("id, status, data_previsao_recebimento")
    .eq("id", parsed.data.titulo_id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle<{ id: string; status: string; data_previsao_recebimento: string | null }>();

  if (!titulo) return { ok: false, message: "Título não encontrado." };
  if (titulo.status !== "em_aberto") {
    return {
      ok: false,
      message: "Só título em aberto tem previsão de recebimento a repactuar.",
    };
  }

  const { error } = await supabase
    .from("titulos_receber")
    .update({ data_previsao_recebimento: parsed.data.data_previsao_recebimento })
    .eq("id", parsed.data.titulo_id)
    .eq("tenant_id", session.activeTenant.id);

  if (error) return { ok: false, message: `Falha ao salvar a previsão: ${error.message}` };

  await logAuditEvent({
    acao: "titulo.previsao_repactuada",
    tenantId: session.activeTenant.id,
    entidadeTipo: "titulo_receber",
    entidadeId: parsed.data.titulo_id,
    metadata: {
      de: titulo.data_previsao_recebimento,
      para: parsed.data.data_previsao_recebimento,
    },
  });

  revalidatePath("/financeiro/contas-a-receber");
  revalidatePath("/financeiro/fluxo-caixa");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Cancelamento de NF — sem porta na UI desde a Tela 3.3
// ---------------------------------------------------------------------------
//
// O protótipo não tem cancelamento de NF em lugar nenhum. A action continua
// aqui, funcionando, para o dia em que a tela voltar a precisar dela.
//
// O estorno da baixa (`estornarBaixaTitulo`) saiu em 29/09/2026: cancelar e
// estornar a baixa de um título agora são `cancelarBaixa` e
// `estornarValorDaBaixa`, em `../actions-baixa-registrada.ts` (decisão 120).

const cancelarSchema = z.object({
  faturamento_id: z.string().uuid(),
  motivo: z.string().trim().min(10, "Motivo precisa ter ao menos 10 caracteres."),
});

export async function cancelarFaturamento(input: unknown): Promise<Result> {
  const parsed = cancelarSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Entrada inválida." };
  }
  const gate = await checarGateFinanceiro(
    parsed.data.faturamento_id,
    "faturamento",
    "faturamento.cancelado",
  );
  if (!gate.ok) return gate;
  const { session, supabase } = gate;

  const { error } = await supabase.rpc("cancelar_faturamento", {
    p_faturamento_id: parsed.data.faturamento_id,
    p_motivo: parsed.data.motivo,
    p_cancelado_por: session.profile.id,
  });

  if (error) return { ok: false, message: `Falha ao cancelar: ${error.message}` };

  await logAuditEvent({
    acao: "faturamento.cancelado",
    tenantId: session.activeTenant.id,
    entidadeTipo: "faturamento",
    entidadeId: parsed.data.faturamento_id,
    metadata: { motivo: parsed.data.motivo },
  });

  revalidatePath("/financeiro/contas-a-receber");
  revalidatePath("/financeiro/fluxo-caixa");
  revalidatePath("/financeiro");
  return { ok: true };
}

function brl(n: number): string {
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
