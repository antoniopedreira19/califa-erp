import { notFound, redirect } from "next/navigation";
import { requireSession } from "@/lib/auth/session";
import { pode } from "@/lib/permissoes";
import { createClient } from "@/lib/supabase/server";
import type { Fornecedor } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";
import { VeiculoForm } from "../veiculo-form";

export const dynamic = "force-dynamic";

/** O cadastro do veículo (decisão 150): o fornecedor marcado como veículo. */
export default async function EditarVeiculoPage({ params }: { params: { id: string } }) {
  const session = await requireSession();
  // A página barra com a mesma regra do menu (10/11/2026): quem não vê
  // Cadastros na barra não abre a tela digitando o endereço.
  if (!pode(session.activeRole, "cadastros.fornecedores.ver")) {
    redirect("/home?reason=sem_permissao_cadastros");
  }
  const supabase = createClient();

  const { data, error } = await supabase
    .from("veiculos_midia")
    // Decisão 287: e o % retido pela plataforma digital.
    .select("percentual_retido, fornecedor:fornecedores!inner(*)")
    .eq("fornecedor_id", params.id)
    .eq("tenant_id", session.activeTenant.id)
    .maybeSingle<{ percentual_retido: number | string | null; fornecedor: Fornecedor }>();

  if (error) console.error("[cadastros.veiculos.detalhe]", error.message);
  const fornecedor = data?.fornecedor;
  if (!fornecedor) notFound();

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <BotaoVoltar reserva="/cadastros/veiculos" />
        <div className="mt-3 flex items-center gap-3">
          <h1 className="text-3xl font-bold tracking-tight">{fornecedor.nome}</h1>
          <Badge variant="outline">
            {fornecedor.tipo_pessoa === "fisica"
              ? "PF"
              : fornecedor.tipo_pessoa === "juridica"
                ? "PJ"
                : "EX"}
          </Badge>
          {fornecedor.status === "ativo" ? (
            <Badge variant="soft">Ativo</Badge>
          ) : (
            <Badge variant="neutral">Inativo</Badge>
          )}
        </div>
      </div>

      <VeiculoForm
        fornecedor={fornecedor}
        retido={data?.percentual_retido === null || data?.percentual_retido === undefined ? null : Number(data.percentual_retido) / 100}
      />
    </div>
  );
}
