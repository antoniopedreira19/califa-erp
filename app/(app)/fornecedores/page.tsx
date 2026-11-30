import { redirect } from "next/navigation";
import Link from "next/link";
import { Building2, Plus } from "lucide-react";
import { descricaoDoCnae } from "@/lib/fiscal/cnaes";
import { requireSession } from "@/lib/auth/session";
import { pode } from "@/lib/permissoes";
import { createClient } from "@/lib/supabase/server";
import { EmptyState } from "@/components/empty-state";
import { FornecedoresList } from "./fornecedores-list";
import { COLUNAS_DA_LISTA_DE_FORNECEDORES, type FornecedorDaLista } from "./colunas-da-lista";
import { PageHeader } from "@/components/ui/page-header";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";

export const dynamic = "force-dynamic";

/** 100 fornecedores por página (30/11/2026). Antes a tela carregava o
 *  cadastro inteiro — 3.422 linhas — e filtrava no cliente; o payload
 *  deixava a navegação lenta e a busca do topo não desembolava no servidor,
 *  então a tela parecia travada. */
const POR_PAGINA = 100;

type SearchParams = {
  q?: string;
  pagina?: string;
  inativos?: string;
};

/** Monta o `.or(...)` do PostgREST para a busca: nome, razão social, e-mail
 *  e documento (sem pontuação). Caracteres que quebram a expressão (vírgula
 *  e parênteses) ficam de fora — a busca aceita letras, números, espaço e
 *  pontuação simples; se o termo vira vazio, devolve `null` e o chamador
 *  pula o filtro. */
function filtroDeBuscaDoPostgrest(q: string): string | null {
  const limpo = q.replace(/[,()*]/g, " ").trim();
  if (!limpo) return null;
  const digitos = limpo.replace(/\D/g, "");
  const partes = [
    `nome.ilike.%${limpo}%`,
    `razao_social.ilike.%${limpo}%`,
    `email.ilike.%${limpo}%`,
  ];
  if (digitos.length >= 2) partes.push(`cpf_cnpj.ilike.%${digitos}%`);
  return partes.join(",");
}

export default async function FornecedoresPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const session = await requireSession();
  // A página barra com a mesma regra do menu (10/11/2026): quem não vê
  // Cadastros na barra não abre a tela digitando o endereço.
  if (!pode(session.activeRole, "cadastros.fornecedores.ver")) {
    redirect("/home?reason=sem_permissao_cadastros");
  }
  const supabase = createClient();
  const tenantId = session.activeTenant.id;

  const q = (searchParams.q ?? "").trim();
  const paginaPedida = Number.parseInt(searchParams.pagina ?? "1", 10);
  const pagina = Number.isFinite(paginaPedida) && paginaPedida > 0 ? paginaPedida : 1;
  const mostrarInativos = searchParams.inativos === "1";
  const de = (pagina - 1) * POR_PAGINA;
  const ate = de + POR_PAGINA - 1;

  const filtroBusca = filtroDeBuscaDoPostgrest(q);

  let listaQuery = supabase
    .from("fornecedores")
    .select(COLUNAS_DA_LISTA_DE_FORNECEDORES, { count: "exact" })
    .eq("tenant_id", tenantId);
  if (!mostrarInativos) listaQuery = listaQuery.eq("status", "ativo");
  if (filtroBusca) listaQuery = listaQuery.or(filtroBusca);
  listaQuery = listaQuery.order("nome", { ascending: true }).order("id").range(de, ate);

  const [listaRes, ativosRes, inativosRes, veiculosRes] = await Promise.all([
    listaQuery.returns<FornecedorDaLista[]>(),
    // Totais do universo (sem busca): o cabeçalho diz "N ativos · M inativos".
    supabase
      .from("fornecedores")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("status", "ativo"),
    supabase
      .from("fornecedores")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("status", "inativo"),
    // Quem também é veículo de mídia ganha o selo (decisão 150).
    supabase
      .from("veiculos_midia")
      .select("fornecedor_id")
      .eq("tenant_id", tenantId)
      .returns<{ fornecedor_id: string }[]>(),
  ]);

  if (listaRes.error) console.error("[fornecedores.page]", listaRes.error.message);
  if (veiculosRes.error) console.error("[fornecedores.page.veiculos]", veiculosRes.error.message);

  const rows = listaRes.data ?? [];
  const totalFiltrado = listaRes.count ?? rows.length;
  const totalPaginas = Math.max(1, Math.ceil(totalFiltrado / POR_PAGINA));
  const ativosTotal = ativosRes.count ?? 0;
  const inativosTotal = inativosRes.count ?? 0;
  const veiculoIds = (veiculosRes.data ?? []).map((v) => v.fornecedor_id);

  // A atividade de cada CNAE que aparece na lista (12/11/2026): a lista
  // inteira do CNAE fica no servidor, a tela recebe só as que usa.
  const descricaoDosCnaes: Record<string, string> = {};
  for (const f of rows) {
    if (!f.cnae || f.cnae in descricaoDosCnaes) continue;
    const atividade = descricaoDoCnae(f.cnae);
    if (atividade) descricaoDosCnaes[f.cnae] = atividade;
  }
  const podeExportar = pode(session.activeRole, "cadastros.fornecedores.exportar");
  const universoVazio = ativosTotal + inativosTotal === 0;

  return (
    <div className="space-y-6">
      <div>
        <BotaoVoltar reserva="/cadastros" className="mb-3" />
        <PageHeader
          eyebrow="COMERCIAL"
          title="Fornecedores"
          description="Pessoas físicas ou jurídicas que aparecem como custo nos itens da versão do orçamento."
          icon={Building2}
          actions={
            <Link
              href="/fornecedores/novo"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-california-red px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-california-red-hover hover:shadow-brand transition-all"
            >
              <Plus className="h-4 w-4" />
              Novo fornecedor
            </Link>
          }
        />
      </div>

      {universoVazio ? (
        <EmptyState
          icon={Building2}
          title="Nenhum fornecedor cadastrado"
          description="Cadastre fornecedores para uso nas versões de orçamento."
          action={
            <Link
              href="/fornecedores/novo"
              className="inline-flex items-center gap-2 rounded-lg bg-california-red px-5 py-2.5 text-sm font-semibold text-white hover:bg-california-red-hover transition-colors"
            >
              <Plus className="h-4 w-4" />
              Criar fornecedor
            </Link>
          }
        />
      ) : (
        <FornecedoresList
          fornecedores={rows}
          veiculoIds={veiculoIds}
          descricaoDosCnaes={descricaoDosCnaes}
          podeExportar={podeExportar}
          podeInativar={pode(session.activeRole, "cadastros.fornecedores.editar")}
          busca={q}
          mostrarInativos={mostrarInativos}
          pagina={pagina}
          porPagina={POR_PAGINA}
          totalFiltrado={totalFiltrado}
          totalPaginas={totalPaginas}
          ativosTotal={ativosTotal}
          inativosTotal={inativosTotal}
        />
      )}
    </div>
  );
}
