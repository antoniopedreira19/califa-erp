import { redirect } from "next/navigation";
import { Landmark } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { listarFilaDeAbertura, listarSavesNaFila } from "./dados";
import { listarJobsDoFinanceiro } from "./dados-abertos";
import { listarCancelamentosNaFila } from "./cancelamentos";
import type { CancelamentoDaFila } from "./cancelamento-na-fila";
import { formatEnviadoEm } from "./formatos";
import { type FilaLinha, type SaveFilaLinha } from "./fila-list";
import { AberturaTabs, type Aba } from "./abertura-tabs";
import { PageHeader } from "@/components/ui/page-header";
import { BotaoVoltar } from "@/components/voltar/botao-voltar";

export const dynamic = "force-dynamic";

export default async function AberturaDeJobPage({
  searchParams,
}: {
  searchParams?: { aba?: string; revisar?: string };
}) {
  const session = await requireSession();
  if (
    session.activeRole !== "administrador" &&
    session.activeRole !== "financeiro"
  ) {
    redirect("/home?reason=sem_permissao_financeira");
  }

  // Três leituras independentes — em paralelo, nunca em série
  // (`docs/PERFORMANCE.md`). A terceira é a faixa Saves (decisão 099).
  // A quarta é a faixa Cancelamentos (decisão 169).
  const [fila, abertos, pedidosDeSave, pedidosDeCancelamento] = await Promise.all([
    listarFilaDeAbertura(session.activeTenant.id),
    listarJobsDoFinanceiro(session.activeTenant.id),
    listarSavesNaFila(session.activeTenant.id),
    listarCancelamentosNaFila(session.activeTenant.id),
  ]);

  // "há 2 horas" é calculado aqui, no servidor, e desce como texto pronto:
  // calcular no client component causaria divergência de hidratação.
  const agora = new Date();
  const saves: SaveFilaLinha[] = pedidosDeSave.map((s) => ({
    ...s,
    enviado_em_label: formatEnviadoEm(s.enviadoEm, agora),
  }));
  const cancelamentos: CancelamentoDaFila[] = pedidosDeCancelamento.map((c) => ({
    ...c,
    enviado_em_label: formatEnviadoEm(c.pedido.solicitadoEm, agora),
  }));
  // O job cuja revisão da abertura existe SÓ por pedidos de save aparece
  // só na faixa Saves (decisão 099): aprovar o save é registrar a revisão.
  // Só sai da faixa Erratas se o pedido estiver mesmo na faixa Saves — sem
  // isso, uma leitura que falhasse sumiria com o job das duas.
  const comSaveNaFila = new Set(saves.map((s) => s.jobId));
  const linhas: FilaLinha[] = fila
    .filter((j) => !(j.revisao?.soDeSave && comSaveNaFila.has(j.id)))
    .map((j) => {
      // Quem mandou e quando (decisão 136). Na linha de errata, a errata
      // mais recente — antes a coluna mostrava a criação do job, que nada
      // dizia da errata. Na abertura, o último envio (o reenvio, se houve).
      const ultimaErrata = j.revisao?.erratas.at(-1) ?? null;
      // Decisão 342: na errata desfeita, quem a fez e quando.
      const desfeita = j.devolucaoDesfeita;
      return {
        ...j,
        enviado_por_label: ultimaErrata
          ? ultimaErrata.autorNome
          : desfeita
            ? desfeita.errataAutorNome
            : j.enviado_por_nome,
        enviado_em_label: formatEnviadoEm(ultimaErrata?.em ?? desfeita?.errataEm ?? j.enviado_em, agora),
      };
    });

  // O "hoje" do calendário sai daqui, no fuso de Brasília, pelo mesmo
  // motivo do rótulo acima: calculado dentro do client component, o
  // servidor renderizaria numa data e o navegador em outra sempre que a
  // máquina de quem usa estivesse noutro fuso — e o React acusaria
  // divergência de hidratação. `en-CA` porque é o locale que já formata
  // em `YYYY-MM-DD`, que é a forma com que o calendário compara datas.
  const hoje = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(agora);

  return (
    <div className="space-y-6">
      <div>
        <BotaoVoltar reserva="/financeiro" />
      </div>
      <PageHeader
        eyebrow="FINANCEIRO"
        title="Abertura de Job"
        description="Confira e abra os jobs enviados pela produção. Depois de abertos, eles ficam disponíveis para acompanhamento e faturamento."
        icon={Landmark}
      />

      <AberturaTabs
        fila={linhas}
        saves={saves}
        abertos={abertos}
        hoje={hoje}
        cancelamentos={cancelamentos}
        revisarInicial={searchParams?.revisar ?? null}
        abaInicial={
          // O pop-up do pedido de cancelamento mora na fila.
          searchParams?.revisar
            ? "aguardando"
            : searchParams?.aba === "abertos" ||
                searchParams?.aba === "aguardando" ||
                searchParams?.aba === "calendario"
              ? (searchParams.aba as Aba)
              : undefined
        }
      />
    </div>
  );
}
