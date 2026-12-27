import { notFound, redirect } from "next/navigation";
import { requireSession } from "@/lib/auth/session";
import { pode } from "@/lib/permissoes";
import { createClient } from "@/lib/supabase/server";
import type { Cliente, ClienteProduto, ClientePortal } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { lerOutrosCnpjs } from "@/lib/data/cnpjs-do-cliente";
import { ClienteForm } from "../cliente-form";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";

export const dynamic = "force-dynamic";

export default async function EditarClientePage({
  params,
}: {
  params: { id: string };
}) {
  const session = await requireSession();
  // A página barra com a mesma regra do menu (10/11/2026): quem não vê
  // Cadastros na barra não abre a tela digitando o endereço.
  if (!pode(session.activeRole, "cadastros.clientes.ver")) {
    redirect("/home?reason=sem_permissao_cadastros");
  }
  const supabase = createClient();

  const [clienteRes, produtosRes, portaisRes, projetosRes, outrosCnpjs] = await Promise.all([
    supabase
      .from("clientes")
      .select("*")
      .eq("id", params.id)
      .eq("tenant_id", session.activeTenant.id)
      .maybeSingle<Cliente>(),
    // O produto padrão (a marca do cliente) encabeça a lista; os demais
    // seguem por código. As inativas vêm junto: desde 09/09/2026 elas
    // aparecem no formulário, apagadas, com a opção de reativar.
    supabase
      .from("cliente_produtos")
      .select("*")
      .eq("cliente_id", params.id)
      .eq("tenant_id", session.activeTenant.id)
      .order("padrao", { ascending: false })
      .order("codigo"),
    // Portais de fornecedor: os ativos primeiro, porque são os que o
    // envio do job oferece.
    supabase
      .from("cliente_portais")
      .select("*")
      .eq("cliente_id", params.id)
      .eq("tenant_id", session.activeTenant.id)
      .order("ativo", { ascending: false })
      .order("nome"),
    // Só interessa se existe algum: é o que congela o código curto, que
    // virou a sigla dos códigos de projeto já emitidos (18/09/2026).
    supabase
      // Desde a decisão 215 o cliente é do orçamento: é ele que diz se o
      // cliente já tem trabalho (e código de job com a sigla dele).
      .from("orcamentos")
      .select("id", { count: "exact", head: true })
      .eq("cliente_id", params.id)
      .eq("tenant_id", session.activeTenant.id),
    lerOutrosCnpjs(supabase, session.activeTenant.id, params.id),
  ]);

  const cliente = clienteRes.data;
  if (clienteRes.error) console.error("[clientes.detail]", clienteRes.error.message);
  if (produtosRes.error) console.error("[cliente_produtos.list]", produtosRes.error.message);
  if (portaisRes.error) console.error("[cliente_portais.list]", portaisRes.error.message);
  if (!cliente) notFound();

  const produtos = (produtosRes.data ?? []) as ClienteProduto[];
  const portais = (portaisRes.data ?? []) as ClientePortal[];
  const temProjeto = (projetosRes.count ?? 0) > 0;

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <BotaoVoltar reserva="/clientes" />
        <div className="mt-3 flex items-center gap-3">
          <h1 className="text-3xl font-bold tracking-tight">
            {cliente.nome_fantasia}
          </h1>
          {cliente.status === "ativo" ? (
            <Badge variant="soft">Ativo</Badge>
          ) : (
            <Badge variant="neutral">Inativo</Badge>
          )}
        </div>
      </div>

      {/* O mesmo formulário da criação: mesmos campos, mesmas seções.
          Marcas e portais são editados aqui dentro desde 09/09/2026 —
          eram dois cartões à parte. */}
      <ClienteForm
        cliente={cliente}
        marcas={produtos}
        portais={portais}
        outrosCnpjs={outrosCnpjs}
        temProjeto={temProjeto}
      />
    </div>
  );
}
