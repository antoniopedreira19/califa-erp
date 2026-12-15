import { redirect } from "next/navigation";
import { Scale } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import { Aviso } from "../_historico/filtros";
import { carregarAno } from "./carregar";
import { TelaPrevistoRealizado } from "./tela";

export const dynamic = "force-dynamic";

/** O primeiro ano da planilha histórica. */
const PRIMEIRO_ANO = 2023;

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * Previsto x Realizado (decisão 317): o orçamento de cada categoria do plano
 * novo contra o que entrou, saiu e ainda vence. Regime de caixa. Só
 * administrador e financeiro, como o histórico.
 */
export default async function PrevistoRealizadoPage({ searchParams }: Props) {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    redirect("/home?reason=sem_permissao_financeira");
  }
  const params = await searchParams;
  const hoje = hojeEmSaoPauloIso();
  const anoAtual = Number(hoje.slice(0, 4));
  const pedido = Number(params.ano);
  const ano = Number.isInteger(pedido) && pedido >= PRIMEIRO_ANO && pedido <= anoAtual + 1 ? pedido : anoAtual;
  const anos = Array.from({ length: anoAtual + 1 - PRIMEIRO_ANO + 1 }, (_, i) => anoAtual + 1 - i);

  const dados = await carregarAno(createClient(), session.activeTenant.id, ano, typeof params.versao === "string" ? params.versao : null);

  return (
    <div className="space-y-5">
      <BotaoVoltar reserva="/relatorios" />
      <PageHeader
        eyebrow="RELATÓRIOS"
        title="Previsto x Realizado"
        description="O orçamento de cada categoria e o que já entrou, saiu ou ainda vence. Regime de caixa."
        icon={Scale}
      />
      {dados ? (
        <TelaPrevistoRealizado {...dados} ano={ano} anos={anos} hoje={hoje} empresas={session.empresas} />
      ) : (
        <Aviso>Não foi possível ler os números agora. Tente de novo em instantes.</Aviso>
      )}
    </div>
  );
}
