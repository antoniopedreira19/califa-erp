import { redirect } from "next/navigation";
import Link from "next/link";
import { Users, Plus, } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { pode } from "@/lib/permissoes";
import { createClient } from "@/lib/supabase/server";
import { EmptyState } from "@/components/empty-state";
import { ClientesList, type ClienteDaLista } from "./clientes-list";
import { PageHeader } from "@/components/ui/page-header";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";

export const dynamic = "force-dynamic";

export default async function ClientesPage() {
  const session = await requireSession();
  // A página barra com a mesma regra do menu (10/11/2026): quem não vê
  // Cadastros na barra não abre a tela digitando o endereço.
  if (!pode(session.activeRole, "cadastros.clientes.ver")) {
    redirect("/home?reason=sem_permissao_cadastros");
  }
  const supabase = createClient();

  const { data: clientes, error } = await supabase
    .from("clientes")
    .select("*, outros_cnpjs:cliente_cnpjs(cnpj, nome, ativo)")
    .eq("tenant_id", session.activeTenant.id)
    .order("nome_fantasia", { ascending: true })
    .returns<ClienteDaLista[]>();

  if (error) {
    console.error("[clientes.page]", error.message);
  }

  const rows = clientes ?? [];

  return (
    <div className="space-y-6">
      <div>
        <BotaoVoltar reserva="/cadastros" className="mb-3" />
        <PageHeader
          eyebrow="COMERCIAL"
          title="Clientes"
          description="Empresas para as quais a agência produz orçamentos. Cliente ativo aparece na criação de orçamento."
          icon={Users}
          actions={
            <Link
              href="/clientes/novo"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-california-red px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-california-red-hover hover:shadow-brand transition-all"
            >
              <Plus className="h-4 w-4" />
              Novo cliente
            </Link>
          }
        />
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Nenhum cliente cadastrado"
          description="Crie o primeiro cliente para poder abrir orçamentos."
          action={
            <Link
              href="/clientes/novo"
              className="inline-flex items-center gap-2 rounded-lg bg-california-red px-5 py-2.5 text-sm font-semibold text-white hover:bg-california-red-hover transition-colors"
            >
              <Plus className="h-4 w-4" />
              Criar cliente
            </Link>
          }
        />
      ) : (
        <ClientesList
          clientes={rows}
          podeInativar={pode(session.activeRole, "cadastros.clientes.inativar")}
        />
      )}
    </div>
  );
}
