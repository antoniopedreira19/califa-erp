"use server";

/**
 * O histórico dos cartões (decisão 316): a carga da planilha e a classificação
 * na tela.
 *
 * A planilha é lida no navegador e chega em partes: o corpo da Server Action
 * vai até 1 MB. O que vem do navegador não é confiável, então cada linha é
 * conferida de novo aqui, e o banco confere o papel, as linhas e a soma antes
 * de trocar a carga ativa.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { ESQUEMA_DA_LINHA, LINHAS_POR_PARTE, type LinhaDaPlanilha } from "@/lib/historico-cartoes/planilha";

const CAMINHO = "/financeiro/cadastros/historico-cartoes";
const UUID = z.string().uuid();

type Resultado<T extends object = object> = ({ ok: true } & T) | { ok: false; message: string };

async function gate() {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    return { ok: false as const, message: "Só admin ou financeiro mexe no histórico dos cartões." };
  }
  return { ok: true as const, tenantId: session.activeTenant.id, supabase: createClient() };
}

/** As funções do banco levantam exceção com o texto pronto para a tela
 *  (`raise exception`, P0001, e a trava de papel, 42501). */
function mensagemDoBanco(erro: { code?: string; message: string }, generica: string): string {
  return erro.code === "P0001" || erro.code === "42501" ? erro.message : generica;
}

const ESQUEMA_PARA_INICIAR = z.object({
  arquivo: z.string().trim().min(1).max(255),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  linhas: z.number().int().min(1).max(100_000),
  total: z.number().finite(),
  ignorados: z.number().int().min(0),
});

export async function iniciarCargaDosCartoes(
  entrada: z.infer<typeof ESQUEMA_PARA_INICIAR>,
): Promise<Resultado<{ cargaId: string }>> {
  const g = await gate();
  if (!g.ok) return g;
  const lido = ESQUEMA_PARA_INICIAR.safeParse(entrada);
  if (!lido.success) return { ok: false, message: "Os dados da planilha não têm o formato esperado." };
  const { data, error } = await g.supabase.rpc("historico_cartoes_iniciar_carga", {
    p_tenant_id: g.tenantId,
    p_arquivo: lido.data.arquivo,
    p_sha256: lido.data.sha256,
    p_linhas: lido.data.linhas,
    p_soma: lido.data.total,
    p_ignorados: lido.data.ignorados,
  });
  if (error) {
    console.error("[historico-cartoes.iniciar]", error.message);
    return { ok: false, message: mensagemDoBanco(error, "Não foi possível começar a carga. Tente de novo.") };
  }
  return { ok: true, cargaId: data as string };
}

export async function gravarParteDosCartoes(cargaId: string, linhas: LinhaDaPlanilha[]): Promise<Resultado> {
  const g = await gate();
  if (!g.ok) return g;
  if (!UUID.safeParse(cargaId).success) return { ok: false, message: "Carga inválida." };
  const lido = z.array(ESQUEMA_DA_LINHA).min(1).max(LINHAS_POR_PARTE).safeParse(linhas);
  if (!lido.success) {
    const k = lido.error.issues[0]?.path[0];
    const codigo = typeof k === "number" ? linhas[k]?.codigo : undefined;
    return { ok: false, message: `Um lançamento está fora do formato${codigo ? ` (${codigo})` : ""}. Confira a planilha.` };
  }
  const { error } = await g.supabase.rpc("historico_cartoes_gravar_parte", { p_carga_id: cargaId, p_linhas: lido.data });
  if (error) {
    console.error("[historico-cartoes.gravar]", error.message);
    return { ok: false, message: mensagemDoBanco(error, "Não foi possível gravar uma parte da planilha. Tente de novo.") };
  }
  return { ok: true };
}

export async function concluirCargaDosCartoes(cargaId: string): Promise<Resultado> {
  const g = await gate();
  if (!g.ok) return g;
  if (!UUID.safeParse(cargaId).success) return { ok: false, message: "Carga inválida." };
  const { error } = await g.supabase.rpc("historico_cartoes_concluir_carga", { p_carga_id: cargaId });
  if (error) {
    console.error("[historico-cartoes.concluir]", error.message);
    return { ok: false, message: mensagemDoBanco(error, "Não foi possível concluir a carga. Tente de novo.") };
  }
  revalidatePath(CAMINHO);
  return { ok: true };
}

export async function desfazerCargaDosCartoes(cargaId: string): Promise<Resultado> {
  const g = await gate();
  if (!g.ok) return g;
  if (!UUID.safeParse(cargaId).success) return { ok: false, message: "Carga inválida." };
  const { error } = await g.supabase.rpc("historico_cartoes_desfazer_carga", { p_carga_id: cargaId });
  if (error) {
    console.error("[historico-cartoes.desfazer]", error.message);
    return { ok: false, message: mensagemDoBanco(error, "Não foi possível desfazer a carga. Tente de novo.") };
  }
  revalidatePath(CAMINHO);
  return { ok: true };
}

const ESQUEMA_DA_CLASSIFICACAO = z.object({
  codigos: z.array(z.string().min(1).max(40)).min(1).max(20_000),
  tipoId: UUID.nullable(),
  subtipoId: UUID.nullable(),
});

/** Tipo e subtipo de um ou vários lançamentos. Os dois nulos devolvem para
 *  "Verificar". Não revalida a página: a tela troca a conta na própria lista. */
export async function classificarLancamentosDosCartoes(
  entrada: z.infer<typeof ESQUEMA_DA_CLASSIFICACAO>,
): Promise<Resultado> {
  const g = await gate();
  if (!g.ok) return g;
  const lido = ESQUEMA_DA_CLASSIFICACAO.safeParse(entrada);
  if (!lido.success) return { ok: false, message: "A seleção ou a conta escolhida não é válida." };
  const { error } = await g.supabase.rpc("historico_cartoes_classificar", {
    p_tenant_id: g.tenantId,
    p_codigos: lido.data.codigos,
    p_tipo_id: lido.data.tipoId,
    p_subtipo_id: lido.data.subtipoId,
  });
  if (error) {
    console.error("[historico-cartoes.classificar]", error.message);
    return { ok: false, message: mensagemDoBanco(error, "Não foi possível salvar a classificação. Tente de novo.") };
  }
  return { ok: true };
}

const ESQUEMA_DO_LANCAMENTO = z
  .object({
    codigo: z.string().min(1).max(40),
    conta: z.object({ tipoId: UUID.nullable(), subtipoId: UUID.nullable() }).optional(),
    /** `null` tira a correção e volta à data da planilha. */
    data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  })
  .refine((l) => l.conta !== undefined || l.data !== undefined);

/** A conta e a data da compra de UM lançamento: só o que veio preenchido muda,
 *  e as duas gravam juntas ou nenhuma grava. */
export async function salvarLancamentoDosCartoes(entrada: z.infer<typeof ESQUEMA_DO_LANCAMENTO>): Promise<Resultado> {
  const g = await gate();
  if (!g.ok) return g;
  const lido = ESQUEMA_DO_LANCAMENTO.safeParse(entrada);
  if (!lido.success) return { ok: false, message: "A conta ou a data escolhida não é válida." };
  const { codigo, conta, data } = lido.data;
  const { error } = await g.supabase.rpc("historico_cartoes_salvar", {
    p_tenant_id: g.tenantId,
    p_codigo: codigo,
    p_mudanca: {
      ...(conta && { conta: { tipo_id: conta.tipoId, subtipo_id: conta.subtipoId } }),
      ...(data !== undefined && { data }),
    },
  });
  if (error) {
    console.error("[historico-cartoes.salvar]", error.message);
    return { ok: false, message: mensagemDoBanco(error, "Não foi possível salvar o lançamento. Tente de novo.") };
  }
  return { ok: true };
}
