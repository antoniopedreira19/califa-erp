"use client";
// O título da recorrência dentro do pop-up (10/12/2026), no lugar da página
// `/avulsa/[id]`: o clique no código do título (AV-…) troca o conteúdo do
// pop-up pelo título, com "‹ Voltar à recorrência" no topo — o mesmo
// movimento do Editar. A lista fica ao fundo com os filtros, a página e a
// rolagem; cada ação (Editar, Baixar, Excluir, Cancelar baixa) atualiza a
// lista sem recarregar a tela e o pop-up recarrega o título.
import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, FileText, Loader2 } from "lucide-react";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { AcoesDoTitulo, CartoesDoTitulo, SeloDoTitulo, type ListasDoTitulo } from "../avulsa/[id]/corpo-do-titulo";
import { abrirTituloDaRecorrencia, type TituloNoPopup as Carga } from "./actions-titulo";

export function TituloNoPopup({
  tituloId,
  codigo,
  codigoDaRecorrencia,
  tenantId,
  listas,
  sinal,
  onVoltar,
}: {
  tituloId: string;
  /** Muda quando a lista ao fundo recarrega (`router.refresh()` depois de
   *  uma ação): o pop-up relê o título. A releitura pedida na hora em que o
   *  diálogo fecha corre junto com o refresh e, no Next 14, pode voltar com o
   *  dado de antes — esta é a que vale. */
  sinal: unknown;
  /** O código do título (AV-…), para o topo enquanto carrega. */
  codigo: string;
  codigoDaRecorrencia: string;
  tenantId: string;
  listas: ListasDoTitulo;
  /** Volta aos detalhes da recorrência (também depois de excluir). */
  onVoltar: () => void;
}) {
  const router = useRouter();
  const [carga, setCarga] = React.useState<Carga | null>(null);
  const [versao, setVersao] = React.useState(0);

  React.useEffect(() => {
    let vivo = true;
    abrirTituloDaRecorrencia(tituloId)
      .then((r) => vivo && setCarga(r))
      .catch(() => vivo && setCarga({ ok: false, message: "Não foi possível carregar o título. Tente de novo." }));
    return () => {
      vivo = false;
    };
  }, [tituloId, versao, sinal]);

  const voltar = (
    <button type="button" onClick={onVoltar} className="mb-1 text-xs font-medium text-muted-foreground hover:text-california-red">
      ‹ Voltar à recorrência <span className="font-mono">{codigoDaRecorrencia}</span>
    </button>
  );

  if (!carga || !carga.ok) {
    return (
      <>
        <div className="border-b border-border px-6 py-4 pr-14">
          {voltar}
          <DialogTitle className="font-mono text-lg text-california-red">{codigo}</DialogTitle>
          <DialogDescription className="sr-only">Título da recorrência</DialogDescription>
        </div>
        <div className="flex min-h-[240px] items-center justify-center px-6 py-10 text-sm text-muted-foreground">
          {!carga ? (
            <span className="inline-flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" /> Carregando o título…
            </span>
          ) : (
            <span className="inline-flex items-center gap-2 text-california-red">
              <AlertTriangle className="h-4 w-4" /> {carga.message}
            </span>
          )}
        </div>
      </>
    );
  }

  const d = carga.dados;
  return (
    <>
      <div className="border-b border-border px-6 py-4 pr-14">
        {voltar}
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <div className="rounded-lg bg-california-red/10 p-2">
              <FileText className="h-5 w-5 text-california-red" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-semibold text-california-red">{d.conta.codigo ?? codigo}</span>
                <SeloDoTitulo d={d} />
              </div>
              {/* Teto de duas linhas; o resto na dica (a maior descrição real tem 162 caracteres). */}
              <DialogTitle className="mt-0.5 line-clamp-2 text-lg font-bold leading-tight" title={d.conta.descricao}>
                {d.conta.descricao}
              </DialogTitle>
              <DialogDescription className="sr-only">Título da recorrência {codigoDaRecorrencia}</DialogDescription>
            </div>
          </div>
          <AcoesDoTitulo
            d={d}
            tenantId={tenantId}
            listas={listas}
            contas={carga.contas}
            podeDevolverFolha={carga.podeDevolverFolha}
            onMudou={() => setVersao((v) => v + 1)}
            onExcluido={() => {
              router.refresh();
              onVoltar();
            }}
          />
        </div>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
        <CartoesDoTitulo d={d} />
      </div>
    </>
  );
}
