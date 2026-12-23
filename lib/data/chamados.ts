/**
 * Leituras do Suporte (decisão 352). A RLS já limita o usuário comum aos
 * chamados dele; o filtro explícito por tenant e por usuário é o que impede
 * que linhas de outro tenant entrem numa tela sem querer.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { AppRole } from "@/lib/types";
import type {
  AnexoChamado,
  Chamado,
  ChamadoCategoria,
  ChamadoDetalhe,
  ChamadoModulo,
  ChamadoPrioridade,
  ChamadoStatus,
  MensagemChamado,
} from "@/lib/suporte/chamados";

const COLUNAS_LINHA =
  "id, numero, usuario_id, perfil_origem, rota_origem, categoria, modulo, prioridade, status, descricao, qtd_mensagens, ultima_resposta_do_suporte, created_at, updated_at, usuario:profiles(nome), anexos:chamado_anexos(count)";

interface LinhaChamado {
  id: string;
  numero: number;
  usuario_id: string;
  perfil_origem: AppRole;
  rota_origem: string;
  categoria: ChamadoCategoria;
  modulo: ChamadoModulo;
  prioridade: ChamadoPrioridade;
  status: ChamadoStatus;
  descricao: string;
  qtd_mensagens: number;
  ultima_resposta_do_suporte: boolean | null;
  created_at: string;
  updated_at: string;
  usuario: { nome: string | null } | null;
  anexos: Array<{ count: number }> | null;
}

function paraChamado(l: LinhaChamado): Chamado {
  return {
    id: l.id,
    numero: Number(l.numero),
    usuarioId: l.usuario_id,
    usuarioNome: l.usuario?.nome ?? "—",
    perfil: l.perfil_origem,
    rotaOrigem: l.rota_origem,
    categoria: l.categoria,
    modulo: l.modulo,
    prioridade: l.prioridade,
    status: l.status,
    descricao: l.descricao,
    qtdMensagens: l.qtd_mensagens,
    qtdAnexos: l.anexos?.[0]?.count ?? 0,
    ultimaRespostaDoSuporte: l.ultima_resposta_do_suporte,
    criadoEm: l.created_at,
    atualizadoEm: l.updated_at,
  };
}

/**
 * A lista: a fila inteira do tenant (administrador) ou só os chamados do
 * usuário. Até 500 linhas, das mais recentes; a fila do MVP é pequena.
 */
export async function listarChamados(
  supabase: SupabaseClient,
  tenantId: string,
  opcoes: { soDoUsuario: string | null },
): Promise<Chamado[]> {
  let q = supabase
    .from("chamados")
    .select(COLUNAS_LINHA)
    .eq("tenant_id", tenantId)
    .order("updated_at", { ascending: false })
    .limit(500);
  if (opcoes.soDoUsuario) q = q.eq("usuario_id", opcoes.soDoUsuario);
  const { data, error } = await q;
  if (error) throw new Error(`Falha ao carregar os chamados: ${error.message}`);
  return ((data ?? []) as unknown as LinhaChamado[]).map(paraChamado);
}

/**
 * O número da aba "Ajuda" do Administrador (decisão 352, D9): chamados em
 * "Aberto" e os em "Em atendimento" cuja última mensagem é do usuário. Sai
 * do número quando algum administrador muda o status ou responde. Contagem
 * só de cabeçalho, pelo índice (tenant_id, status, updated_at).
 */
export async function contarChamadosPendentesDoSuporte(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<number> {
  const { count, error } = await supabase
    .from("chamados")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantId)
    .or("status.eq.aberto,and(status.eq.em_atendimento,ultima_resposta_do_suporte.eq.false)");
  if (error) {
    // O contador é um aviso: falhar não pode derrubar o layout.
    console.error("[suporte.contador]", error.message);
    return 0;
  }
  return count ?? 0;
}

interface LinhaAnexo {
  id: string;
  mensagem_id: string | null;
  arquivo_path: string;
  arquivo_nome_original: string;
  tamanho_bytes: number;
}

interface LinhaMensagem {
  id: string;
  autor_id: string;
  do_suporte: boolean;
  tipo: "mensagem" | "status";
  texto: string;
  status_novo: ChamadoStatus | null;
  created_at: string;
  autor: { nome: string | null } | null;
}

/** O chamado com a conversa e os anexos, para o painel. */
export async function carregarChamadoDetalhe(
  supabase: SupabaseClient,
  tenantId: string,
  chamadoId: string,
): Promise<ChamadoDetalhe | null> {
  const [linha, mensagens, anexos] = await Promise.all([
    supabase.from("chamados").select(COLUNAS_LINHA).eq("tenant_id", tenantId).eq("id", chamadoId).maybeSingle(),
    supabase
      .from("chamado_mensagens")
      .select("id, autor_id, do_suporte, tipo, texto, status_novo, created_at, autor:profiles(nome)")
      .eq("chamado_id", chamadoId)
      .order("created_at", { ascending: true }),
    supabase
      .from("chamado_anexos")
      .select("id, mensagem_id, arquivo_path, arquivo_nome_original, tamanho_bytes")
      .eq("chamado_id", chamadoId)
      .order("created_at", { ascending: true }),
  ]);
  if (linha.error) throw new Error(`Falha ao carregar o chamado: ${linha.error.message}`);
  if (!linha.data) return null;
  if (mensagens.error) throw new Error(`Falha ao carregar a conversa: ${mensagens.error.message}`);
  if (anexos.error) throw new Error(`Falha ao carregar os anexos: ${anexos.error.message}`);

  const porMensagem = new Map<string | null, AnexoChamado[]>();
  for (const a of (anexos.data ?? []) as LinhaAnexo[]) {
    const lista = porMensagem.get(a.mensagem_id) ?? [];
    lista.push({ id: a.id, nome: a.arquivo_nome_original, tamanho: a.tamanho_bytes, path: a.arquivo_path });
    porMensagem.set(a.mensagem_id, lista);
  }

  return {
    ...paraChamado(linha.data as unknown as LinhaChamado),
    anexos: porMensagem.get(null) ?? [],
    mensagens: ((mensagens.data ?? []) as unknown as LinhaMensagem[]).map(
      (m): MensagemChamado => ({
        id: m.id,
        autorId: m.autor_id,
        autorNome: m.autor?.nome ?? "—",
        doSuporte: m.do_suporte,
        tipo: m.tipo,
        texto: m.texto,
        statusNovo: m.status_novo,
        criadoEm: m.created_at,
        anexos: porMensagem.get(m.id) ?? [],
      }),
    ),
  };
}
