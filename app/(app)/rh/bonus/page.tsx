import { redirect } from "next/navigation";
import { Sparkles } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/empty-state";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";
import { pode } from "@/lib/permissoes";
import { FolhaCard } from "./_components/folha-card";
import { CriarFolhaButton } from "./_components/criar-folha-button";

export const dynamic = "force-dynamic";

interface FolhaResumo {
  id: string;
  competencia_ano: number;
  competencia_mes: number;
  nome: string | null;
  status: string;
  criada_em: string;
  total_linhas: number;
  total_bruto: number;
}

export default async function BonusPage() {
  const session = await requireSession();
  if (!pode(session.activeRole, "rh.bonus.ver")) {
    redirect("/home?reason=sem_permissao_rh");
  }

  const supabase = createClient();

  const [folhasRes, agregadosRes] = await Promise.all([
    supabase
      .from("bonus_folhas")
      .select("id, competencia_ano, competencia_mes, nome, status, criada_em")
      .eq("tenant_id", session.activeTenant.id)
      .order("competencia_ano", { ascending: false })
      .order("competencia_mes", { ascending: false }),
    supabase
      .from("bonus_linhas")
      .select("folha_id, valor_bruto")
      .eq("tenant_id", session.activeTenant.id),
  ]);

  if (folhasRes.error) {
    console.error("[rh.bonus.page] folhas:", folhasRes.error.message);
  }
  if (agregadosRes.error) {
    console.error("[rh.bonus.page] agregados:", agregadosRes.error.message);
  }

  type AgLinha = { folha_id: string; valor_bruto: string };

  const agregadosPorFolha = new Map<
    string,
    { total_linhas: number; total_bruto: number }
  >();
  for (const linha of (agregadosRes.data ?? []) as AgLinha[]) {
    const atual = agregadosPorFolha.get(linha.folha_id) ?? {
      total_linhas: 0,
      total_bruto: 0,
    };
    atual.total_linhas += 1;
    atual.total_bruto += Number(linha.valor_bruto);
    agregadosPorFolha.set(linha.folha_id, atual);
  }

  const folhas: FolhaResumo[] = (folhasRes.data ?? []).map((f) => {
    const ag = agregadosPorFolha.get(f.id) ?? {
      total_linhas: 0,
      total_bruto: 0,
    };
    return { ...f, ...ag };
  });

  const hoje = new Date();
  const anoAtual = hoje.getFullYear();
  const mesAtual = hoje.getMonth() + 1;
  const podeEditar = pode(session.activeRole, "rh.bonus.editar");

  return (
    <div className="space-y-6 max-w-[1480px] mx-auto">
      <BotaoVoltar reserva="/rh" />
      <PageHeader
        title="Bônus"
        description="Bônus de pessoal por competência, com envio em lote ao financeiro. Uma folha por mês de competência."
        icon={Sparkles}
        actions={
          podeEditar ? (
            <CriarFolhaButton anoSugerido={anoAtual} mesSugerido={mesAtual} />
          ) : undefined
        }
      />

      {folhas.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title="Nenhuma folha de bônus ainda"
          description="Comece criando a primeira folha de bônus. Depois de criada, adicione os colaboradores e os valores."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {folhas.map((f) => (
            <FolhaCard
              key={f.id}
              id={f.id}
              competencia_ano={f.competencia_ano}
              competencia_mes={f.competencia_mes}
              nome={f.nome}
              status={f.status}
              total_linhas={f.total_linhas}
              total_bruto={f.total_bruto}
            />
          ))}
        </div>
      )}
    </div>
  );
}
