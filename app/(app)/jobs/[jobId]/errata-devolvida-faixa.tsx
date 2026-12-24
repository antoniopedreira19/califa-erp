/**
 * O aviso da errata devolvida pelo financeiro (decisão 333), no mesmo
 * lugar e com o desenho da abertura devolvida. Fica até a correção, que é
 * uma errata nova, ser enviada.
 */
import Link from "next/link";
import { PencilLine } from "lucide-react";
import { formatDataAsHoraBr } from "@/lib/formatar-data-hora";
import type { DevolucaoDaErrata } from "@/lib/types";
import { TirarDoDestaqueButton } from "./tirar-do-destaque-button";

export function ErrataDevolvidaFaixa({
  jobId,
  devolucao: d,
  papel,
  temPronta,
  savesCancelados,
}: {
  jobId: string;
  devolucao: DevolucaoDaErrata;
  /** Quem envia a errata, quem a prepara, ou `null` para quem só vê. */
  papel: "registra" | "prepara" | null;
  /** Já há uma errata pronta para envio: a correção espera um GP. */
  temPronta: boolean;
  /** Decisão 360: as linhas cujos saves foram cancelados na devolução. */
  savesCancelados: string[];
}) {
  const nomes = savesCancelados.map((n) => `“${n}”`).join(", ");
  return (
    <div className="relative rounded-2xl border border-california-red/30 bg-california-red/5 p-6 pr-12 shadow-soft">
      {/* Decisão 338: quem vê a faixa pode tirá-la do destaque, para todos. */}
      <TirarDoDestaqueButton devolucaoId={d.id} jobId={jobId} />
      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-california-red">
        {d.desfez ? "Errata devolvida e desfeita pelo financeiro" : "Errata devolvida pelo financeiro"}
        {d.vez > 1 ? ` · ${d.vez}ª devolução` : ""}
      </p>
      <p className="mb-2 text-[13px] text-muted-foreground">
        Devolvida por {d.porNome} em {formatDataAsHoraBr(d.em)}
      </p>
      <p className="whitespace-pre-wrap break-words text-sm text-foreground">{d.motivo}</p>
      {d.desfez && (
        <p className="mt-2 text-xs text-muted-foreground">
          Os números da errata voltaram ao que eram. A errata fica no card de Erratas, riscada.
        </p>
      )}
      {savesCancelados.length > 0 && (
        <p className="mt-2 text-xs text-foreground">
          {savesCancelados.length === 1
            ? `O save de ${nomes} foi cancelado junto com a errata. Se ele ainda valer, defina de novo na correção.`
            : `Os saves de ${nomes} foram cancelados junto com a errata. Se ainda valerem, defina de novo na correção.`}
        </p>
      )}
      {papel !== null && (
        <>
          <p className="mt-3 text-xs text-muted-foreground">
            {temPronta
              ? papel === "registra"
                ? "Há uma errata pronta na Planilha Interna. Revise e envie ao financeiro."
                : "Há uma errata pronta para envio na Planilha Interna, esperando um GP."
              : papel === "registra"
                ? "Corrija pela Planilha Interna. A correção é uma nova errata e volta para o financeiro."
                : "Corrija pela Planilha Interna e deixe a errata pronta para um GP enviar."}
          </p>
          <div className="mt-4">
            <Link
              href={`/jobs/${jobId}?aba=planilha`}
              prefetch={false}
              className="inline-flex items-center gap-2 rounded-lg bg-california-red px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-california-red-hover"
            >
              <PencilLine className="h-4 w-4" />
              Ir para a planilha
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
