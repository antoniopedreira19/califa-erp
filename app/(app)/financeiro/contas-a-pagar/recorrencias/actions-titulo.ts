"use server";
// O título de uma recorrência no pop-up da aba Recorrências (10/12/2026): a
// mesma carga da página `/avulsa/[id]`, pedida quando a pessoa clica no
// código do título, para abrir sem sair da lista. As listas do drawer de
// edição a aba já tem; aqui vêm só o título e as contas bancárias da baixa.
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { pode } from "@/lib/permissoes";
import type { ContaBancaria } from "@/lib/types";
import { carregarTitulo, type DadosDoTitulo } from "../avulsa/[id]/carregar-titulo";

export type TituloNoPopup =
  | { ok: true; dados: DadosDoTitulo; contas: ContaBancaria[]; podeDevolverFolha: boolean }
  | { ok: false; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function abrirTituloDaRecorrencia(id: string): Promise<TituloNoPopup> {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    return { ok: false, message: "Você não tem permissão para ver títulos a pagar." };
  }
  if (typeof id !== "string" || !UUID.test(id)) {
    return { ok: false, message: "Título inválido." };
  }
  const supabase = createClient();
  const tenantId = session.activeTenant.id;
  const [dados, contasRes] = await Promise.all([
    carregarTitulo(supabase, tenantId, id),
    // As mesmas contas da página do título: todas as ativas do tenant, menos
    // a conta espelho do cartão (dinheiro não sai por ela).
    supabase
      .from("contas_bancarias")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("ativo", true)
      .neq("tipo", "cartao_credito"),
  ]);
  if (!dados) return { ok: false, message: "Título não encontrado (pode ter sido excluído)." };
  return {
    ok: true,
    dados,
    contas: (contasRes.data ?? []) as ContaBancaria[],
    podeDevolverFolha: pode(session.activeRole, "rh.folhas.aprovar_financeiro"),
  };
}
