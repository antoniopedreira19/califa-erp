import { redirect } from "next/navigation";
import { ArrowLeftRight } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import { contasDaBaixa } from "@/lib/financeiro/contas-da-baixa";
import { ContasPorEmpresa, type EmpresaComContas } from "./contas-por-empresa";

export const dynamic = "force-dynamic";

type Vigencia = {
  empresa_id: string;
  vale_desde: string;
  conta_saida_id: string | null;
  conta_entrada_id: string | null;
  autor: { nome: string } | null;
};

/** A conta padrão de pagamentos e de recebimentos de cada empresa (decisão 369). */
export default async function ContasPorEmpresaPage() {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    redirect("/home?reason=sem_permissao_financeira");
  }
  const supabase = createClient();
  const tenantId = session.activeTenant.id;
  const [empresasRes, contasRes, vigenciasRes, grupoRes] = await Promise.all([
    supabase
      .from("empresas")
      .select("id, razao_social, nome_fantasia")
      .eq("tenant_id", tenantId)
      .eq("ativo", true)
      .order("principal", { ascending: false })
      .order("nome_fantasia")
      .returns<Array<{ id: string; razao_social: string; nome_fantasia: string | null }>>(),
    supabase
      .from("contas_bancarias")
      .select("id, nome, conta_corrente_id")
      .eq("tenant_id", tenantId)
      .eq("ativo", true)
      .neq("tipo", "cartao_credito")
      .order("ordem")
      .order("nome")
      .returns<Array<{ id: string; nome: string; conta_corrente_id: string | null }>>(),
    supabase
      .from("movimentacao_contas_da_empresa")
      .select("empresa_id, vale_desde, conta_saida_id, conta_entrada_id, autor:profiles!definido_por(nome)")
      .eq("tenant_id", tenantId)
      .lte("vale_desde", hojeEmSaoPauloIso())
      .order("vale_desde", { ascending: false })
      .returns<Vigencia[]>(),
    supabase
      .from("movimentacao_contas_padrao")
      .select("entrada:contas_bancarias!conta_entrada_id(nome), saida:contas_bancarias!conta_saida_id(nome)")
      .eq("tenant_id", tenantId)
      .maybeSingle<{ entrada: { nome: string } | null; saida: { nome: string } | null }>(),
  ]);
  const falhou = empresasRes.error ?? contasRes.error ?? vigenciasRes.error ?? grupoRes.error;
  if (falhou) console.error("[cadastros.contas-por-empresa]", falhou.message);

  // Da mais nova para a mais antiga: a primeira de cada empresa é a que vale.
  const atual = new Map<string, Vigencia>();
  for (const v of vigenciasRes.data ?? []) if (!atual.has(v.empresa_id)) atual.set(v.empresa_id, v);

  const contas = contasDaBaixa(contasRes.data ?? []).map((c) => ({ id: c.id, nome: c.nome }));
  const ativa = (id: string | null | undefined) => (id && contas.some((c) => c.id === id) ? id : null);
  const empresas: EmpresaComContas[] = (empresasRes.data ?? []).map((e) => {
    const v = atual.get(e.id);
    return {
      id: e.id,
      nome: e.nome_fantasia ?? e.razao_social,
      pagamentos: ativa(v?.conta_saida_id),
      recebimentos: ativa(v?.conta_entrada_id),
      valeDesde: v?.vale_desde ?? null,
      autor: v?.autor?.nome ?? null,
    };
  });

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <BotaoVoltar reserva="/financeiro/cadastros" className="mb-3" />
        <PageHeader
          eyebrow="FINANCEIRO"
          title="Contas por empresa"
          description="Por qual conta cada empresa costuma pagar e receber. A Conciliação usa isto para sugerir a conta do título em aberto; a baixa continua escolhendo a conta real."
          icon={ArrowLeftRight}
        />
      </div>
      {falhou ? (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Não foi possível ler as contas por empresa. Recarregue a página.
        </p>
      ) : (
        <ContasPorEmpresa
          empresas={empresas}
          contas={contas}
          doGrupo={{ pagamentos: grupoRes.data?.saida?.nome ?? null, recebimentos: grupoRes.data?.entrada?.nome ?? null }}
        />
      )}
    </div>
  );
}
