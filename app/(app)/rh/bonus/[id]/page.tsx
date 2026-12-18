import { notFound, redirect } from "next/navigation";
import { Sparkles, Users, Wallet } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";
import { pode } from "@/lib/permissoes";
import { PlanilhaBonus } from "./planilha-bonus";
import { AdicionarColaboradorDialog, type ColaboradorOpcao } from "./adicionar-colaborador-dialog";
import { ImportarXlsxDialog } from "./importar-xlsx-dialog";
import type { BonusLinha } from "@/lib/types";

export const dynamic = "force-dynamic";

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const NOMES_MES_COMPLETO = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

interface Props {
  params: { id: string };
}

export default async function BonusDetalhePage({ params }: Props) {
  const session = await requireSession();
  if (!pode(session.activeRole, "rh.bonus.ver")) {
    redirect("/home?reason=sem_permissao_rh");
  }

  const tenantId = session.activeTenant.id;
  const supabase = createClient();

  const [folhaRes, linhasRes, colabsRes] = await Promise.all([
    supabase
      .from("bonus_folhas")
      .select("id, tenant_id, competencia_ano, competencia_mes, nome, status, criada_em")
      .eq("id", params.id)
      .maybeSingle(),
    supabase
      .from("bonus_linhas")
      .select(
        `id, tenant_id, folha_id, colaborador_id,
         snapshot_nome, snapshot_cpf, snapshot_tipo_contratacao,
         snapshot_funcao, snapshot_salario,
         multiplicador, valor_bruto,
         status, observacao, enviada_em, enviada_por,
         observacao_financeiro, created_at, updated_at`,
      )
      .eq("folha_id", params.id)
      .eq("tenant_id", tenantId)
      .order("snapshot_nome", { ascending: true }),
    supabase
      .from("colaboradores")
      .select("id, nome, tipo_contratacao, funcao")
      .eq("tenant_id", tenantId)
      .eq("status", "ativo")
      .in("tipo_contratacao", ["pj", "mei", "clt_recibo"])
      .order("nome", { ascending: true }),
  ]);

  if (folhaRes.error) {
    console.error("[rh.bonus.detalhe] folha:", folhaRes.error.message);
  }

  const folha = folhaRes.data;
  if (!folha) {
    notFound();
  }
  if (folha.tenant_id !== tenantId) {
    notFound();
  }

  if (linhasRes.error) {
    console.error("[rh.bonus.detalhe] linhas:", linhasRes.error.message);
    throw new Error(`Falha ao carregar linhas: ${linhasRes.error.message}`);
  }

  const linhas = (linhasRes.data ?? []) as BonusLinha[];

  const totalLinhas = linhas.length;
  const totalBruto = linhas.reduce((acc, l) => acc + Number(l.valor_bruto), 0);

  const nomeMesCompleto = NOMES_MES_COMPLETO[folha.competencia_mes - 1] ?? String(folha.competencia_mes);
  const titulo = `Bônus · ${nomeMesCompleto}/${folha.competencia_ano}`;

  const podeEditar =
    pode(session.activeRole, "rh.bonus.editar") && folha.status !== "concluida";

  // Lista de colaboradores já na folha (para exclusão no dialog de adicionar)
  const colaboradoresNaFolha = new Set(linhas.map((l) => l.colaborador_id));

  type ColabRaw = { id: string; nome: string; tipo_contratacao: string; funcao: string };
  const opcoesColaboradores: ColaboradorOpcao[] = ((colabsRes.data ?? []) as ColabRaw[])
    .filter((c) => !colaboradoresNaFolha.has(c.id))
    .map((c) => ({
      id: c.id,
      nome: c.nome,
      tipo_contratacao: c.tipo_contratacao,
      funcao: c.funcao,
    }));

  return (
    <div className="space-y-6 max-w-[1480px] mx-auto">
      <BotaoVoltar reserva="/rh/bonus" />

      <PageHeader
        title={titulo}
        description={descricaoFolha(folha.status, totalLinhas, totalBruto)}
        icon={Sparkles}
        actions={
          podeEditar ? (
            <div className="flex items-center gap-2">
              <ImportarXlsxDialog folhaId={folha.id} />
              <AdicionarColaboradorDialog
                folhaId={folha.id}
                opcoes={opcoesColaboradores}
              />
            </div>
          ) : undefined
        }
      />

      {/* KPI cards */}
      <div className="grid gap-4 md:grid-cols-2">
        <KpiCard
          icon={Users}
          label="Colaboradores"
          value={String(totalLinhas)}
        />
        <KpiCard
          icon={Wallet}
          label="Total bruto"
          value={brl.format(totalBruto)}
          highlight
        />
      </div>

      <PlanilhaBonus linhas={linhas} editavel={podeEditar} folhaId={folha.id} />
    </div>
  );
}

function KpiCard({
  icon: Icon,
  label,
  value,
  highlight,
}: {
  icon: typeof Users;
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-soft">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
          {label}
        </span>
        <div
          className={`flex h-9 w-9 items-center justify-center rounded-lg ${highlight ? "bg-california-red/10 text-california-red" : "bg-muted text-muted-foreground"}`}
        >
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <p
        className={`mt-3 text-2xl font-bold tabular-nums ${highlight ? "text-california-red" : "text-foreground"}`}
      >
        {value}
      </p>
    </div>
  );
}

function descricaoFolha(status: string, totalLinhas: number, totalBruto: number): string {
  const n = `${totalLinhas} ${totalLinhas === 1 ? "colaborador" : "colaboradores"}`;
  const valorFmt = brl.format(totalBruto);
  switch (status) {
    case "rascunho":
      return `${n} · ${valorFmt} em bônus. Em montagem — adicione colaboradores e ajuste os multiplicadores.`;
    case "parcial_enviada":
      return `${n} · ${valorFmt} em bônus. Parte das linhas já enviada ao financeiro.`;
    case "enviada":
      return `${n} · ${valorFmt} em bônus. Todas as linhas enviadas ao financeiro.`;
    case "concluida":
      return `${n} · ${valorFmt} em bônus. Folha concluída.`;
    default:
      return `${n} · ${valorFmt} em bônus.`;
  }
}
