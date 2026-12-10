import { redirect, notFound } from "next/navigation";
import { FileText } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { BandeiraCartao, ContaBancaria, PlanoContaSubtipo, PlanoContaTipo } from "@/lib/types";
import type { CartaoOption } from "@/components/financeiro/forma-pagamento-field";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";
import { pode } from "@/lib/permissoes";
import { todasAsLinhas } from "@/lib/supabase/todas-as-linhas";
import { carregarTitulo } from "./carregar-titulo";
import { AcoesDoTitulo, CartoesDoTitulo, SeloDoTitulo } from "./corpo-do-titulo";

export const dynamic = "force-dynamic";

// A página do título. Desde 10/12/2026 a aba Recorrências abre o título num
// pop-up (o mesmo desenho, de `corpo-do-titulo.tsx`); esta página segue para
// quem chega por link (Conciliação, Fechamento de benefícios do RH).
export default async function AvulsaDetalhesPage({
  params,
}: {
  params: { id: string };
}) {
  const session = await requireSession();
  if (
    session.activeRole !== "administrador" &&
    session.activeRole !== "financeiro"
  ) {
    redirect("/home?reason=sem_permissao_financeira");
  }

  const supabase = createClient();
  const tenantId = session.activeTenant.id;

  // O título e as listas auxiliares (para os modais e o drawer), em paralelo.
  const [
    dados,
    contasRes,
    empresasRes,
    tiposRes,
    subtiposRes,
    fornecedoresRes,
    clientesRes,
    cartoesRes,
  ] = await Promise.all([
    carregarTitulo(supabase, tenantId, params.id),
    // Toda conta ativa do tenant, de qualquer empresa (decisão de
    // 29/08/2026): "as contas em si não são específicas de uma empresa".
    // A empresa continua sendo a do documento — é ela que vai para o
    // lançamento na baixa. O recorte por empresa que morava aqui escondia
    // conta recém-cadastrada sem dizer por quê (09/09/2026).
    supabase
      .from("contas_bancarias")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("ativo", true)
      // Dinheiro não sai pela conta espelho do cartão.
      .neq("tipo", "cartao_credito"),
    supabase
      .from("empresas")
      .select("id, razao_social, nome_fantasia")
      .eq("tenant_id", tenantId)
      .eq("ativo", true),
    supabase
      .from("plano_contas_tipos")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("ativo", true)
      .order("codigo"),
    supabase
      .from("plano_contas_subtipos")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("ativo", true)
      .order("codigo"),
    // Decisão 255: sem o corte de 1.000 linhas do PostgREST.
    todasAsLinhas((de, ate) =>
      supabase
        .from("fornecedores")
        // `cpf_cnpj` desde 10/09/2026: o campo de fornecedor busca por ele
        // e o mostra como segunda linha da opção (decisão 067).
        .select("id, nome, razao_social, cpf_cnpj")
        .eq("tenant_id", tenantId)
        .eq("status", "ativo")
        .order("nome")
        .order("id")
        .range(de, ate),
    ),
    supabase
      .from("clientes")
      .select("id, nome_fantasia, razao_social")
      .eq("tenant_id", tenantId)
      .eq("status", "ativo")
      .order("nome_fantasia"),
    // Cartões de crédito ativos (para o drawer de edição)
    supabase
      .from("cartoes_credito")
      .select("id, nome, banco, bandeira, ultimos_4_digitos, dia_vencimento_fatura, dia_fechamento_fatura")
      .eq("tenant_id", tenantId)
      .eq("ativo", true)
      .order("nome"),
  ]);

  if (!dados) notFound();

  const listas = {
    empresas: (empresasRes.data ?? []).map(
      (e: { id: string; razao_social: string | null; nome_fantasia: string | null }) => ({
        id: e.id,
        nome: (e.razao_social ?? e.nome_fantasia) as string,
      }),
    ),
    tipos: (tiposRes.data ?? []) as PlanoContaTipo[],
    subtipos: (subtiposRes.data ?? []) as PlanoContaSubtipo[],
    fornecedores: (fornecedoresRes.data ?? []).map(
      (f: { id: string; nome: string; razao_social: string | null }) => ({
        id: f.id,
        nome: (f.razao_social ?? f.nome) as string,
      }),
    ),
    clientes: (clientesRes.data ?? []).map(
      (cl: { id: string; nome_fantasia: string; razao_social: string | null }) => ({
        id: cl.id,
        nome: (cl.razao_social ?? cl.nome_fantasia) as string,
      }),
    ),
    cartoes: (cartoesRes.data ?? []).map(
      (cartao: { id: string; nome: string; banco: string; bandeira: string; ultimos_4_digitos: string; dia_vencimento_fatura: number; dia_fechamento_fatura: number | null }) => ({
        id: cartao.id,
        nome: cartao.nome,
        banco: cartao.banco,
        bandeira: cartao.bandeira as BandeiraCartao,
        ultimos_4_digitos: cartao.ultimos_4_digitos,
        dia_vencimento_fatura: cartao.dia_vencimento_fatura,
        dia_fechamento_fatura: cartao.dia_fechamento_fatura ?? null,
      }),
    ) as CartaoOption[],
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div>
        <BotaoVoltar reserva="/financeiro/contas-a-pagar" />
      </div>
      <header className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-california-red/10 p-2">
              <FileText className="h-5 w-5 text-california-red" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">{dados.conta.descricao}</h1>
              <SeloDoTitulo d={dados} />
            </div>
          </div>

          <AcoesDoTitulo
            d={dados}
            tenantId={tenantId}
            listas={listas}
            contas={(contasRes.data ?? []) as ContaBancaria[]}
            podeDevolverFolha={pode(session.activeRole, "rh.folhas.aprovar_financeiro")}
          />
        </div>
      </header>

      <CartoesDoTitulo d={dados} />
    </div>
  );
}
