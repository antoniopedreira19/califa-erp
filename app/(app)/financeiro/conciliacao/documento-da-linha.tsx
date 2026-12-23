"use client";

/**
 * O lápis da Movimentação abre o documento num pop-up por cima da tela, no
 * lugar de levar a outra página (decisão 356).
 *
 * - Avulsa (também recorrência e folha): o mesmo desenho do título na aba
 *   Recorrências (`corpo-do-titulo.tsx`), com Editar, Baixar, Excluir e
 *   Cancelar baixa.
 * - Desembolso: a tela do pedido (`TelaDoDesembolso`), como na aba
 *   Desembolsos do Contas a Pagar.
 *
 * Cada ação recarrega o documento no pop-up e a Movimentação ao fundo.
 */

import * as React from "react";
import { AlertTriangle, FileText, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { AcoesDoTitulo, CartoesDoTitulo, SeloDoTitulo } from "../contas-a-pagar/avulsa/[id]/corpo-do-titulo";
import { TelaDoDesembolso } from "../desembolsos/tela";
import {
  abrirAvulsaDaLinha,
  abrirDesembolsoDaLinha,
  type AvulsaDaLinha,
  type DesembolsoDaLinha,
} from "./actions-movimentacao";

export type DocumentoAberto = { tipo: "avulsa" | "desembolso"; id: string; descricao: string };

export function DocumentoDaLinhaDialog({
  aberto,
  onFechar,
  onMudou,
}: {
  aberto: DocumentoAberto | null;
  onFechar: () => void;
  /** Uma ação mudou o documento: a Movimentação recarrega. */
  onMudou: () => void;
}) {
  if (!aberto) return null;
  return aberto.tipo === "avulsa" ? (
    <AvulsaNoPopup key={aberto.id} aberto={aberto} onFechar={onFechar} onMudou={onMudou} />
  ) : (
    <DesembolsoNoPopup key={aberto.id} aberto={aberto} onFechar={onFechar} onMudou={onMudou} />
  );
}

function Carregando({ titulo, erro }: { titulo: string; erro: string | null }) {
  return (
    <>
      <div className="border-b border-border px-6 py-4 pr-14">
        <DialogTitle className="line-clamp-2 text-lg font-bold leading-tight">{titulo}</DialogTitle>
        <DialogDescription className="sr-only">Documento do lançamento</DialogDescription>
      </div>
      <div className="flex min-h-[240px] items-center justify-center px-6 py-10 text-sm text-muted-foreground">
        {erro ? (
          <span className="inline-flex items-center gap-2 text-california-red">
            <AlertTriangle className="h-4 w-4" /> {erro}
          </span>
        ) : (
          <span className="inline-flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando…
          </span>
        )}
      </div>
    </>
  );
}

function AvulsaNoPopup({
  aberto,
  onFechar,
  onMudou,
}: {
  aberto: DocumentoAberto;
  onFechar: () => void;
  onMudou: () => void;
}) {
  const [carga, setCarga] = React.useState<AvulsaDaLinha | null>(null);
  const [versao, setVersao] = React.useState(0);

  React.useEffect(() => {
    let vivo = true;
    abrirAvulsaDaLinha(aberto.id)
      .then((r) => vivo && setCarga(r))
      .catch(() => vivo && setCarga({ ok: false, erro: "Não foi possível carregar o título. Tente de novo." }));
    return () => {
      vivo = false;
    };
  }, [aberto.id, versao]);

  function mudou() {
    setVersao((v) => v + 1);
    onMudou();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="flex max-h-[90vh] w-[1180px] max-w-[calc(100vw-2rem)] flex-col gap-0 overflow-hidden p-0"
      >
        {!carga || !carga.ok ? (
          <Carregando titulo={aberto.descricao || "Título"} erro={carga && !carga.ok ? carga.erro : null} />
        ) : (
          <>
            <div className="border-b border-border px-6 py-4 pr-14">
              <div className="flex items-start justify-between gap-4">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="rounded-lg bg-california-red/10 p-2">
                    <FileText className="h-5 w-5 text-california-red" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {carga.dados.conta.codigo && (
                        <span className="font-mono text-sm font-semibold text-california-red">{carga.dados.conta.codigo}</span>
                      )}
                      <SeloDoTitulo d={carga.dados} />
                    </div>
                    <DialogTitle
                      className="mt-0.5 line-clamp-2 text-lg font-bold leading-tight"
                      title={carga.dados.conta.descricao}
                    >
                      {carga.dados.conta.descricao}
                    </DialogTitle>
                    <DialogDescription className="sr-only">Título do lançamento</DialogDescription>
                  </div>
                </div>
                <AcoesDoTitulo
                  d={carga.dados}
                  tenantId={carga.tenantId}
                  listas={carga.listas}
                  contas={carga.contas}
                  podeDevolverFolha={carga.podeDevolverFolha}
                  onMudou={mudou}
                  onExcluido={() => {
                    onMudou();
                    onFechar();
                  }}
                />
              </div>
            </div>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
              <CartoesDoTitulo d={carga.dados} />
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function DesembolsoNoPopup({
  aberto,
  onFechar,
  onMudou,
}: {
  aberto: DocumentoAberto;
  onFechar: () => void;
  onMudou: () => void;
}) {
  const [carga, setCarga] = React.useState<DesembolsoDaLinha | null>(null);

  React.useEffect(() => {
    let vivo = true;
    abrirDesembolsoDaLinha(aberto.id)
      .then((r) => vivo && setCarga(r))
      .catch(() => vivo && setCarga({ ok: false, erro: "Não foi possível carregar o desembolso. Tente de novo." }));
    return () => {
      vivo = false;
    };
  }, [aberto.id]);

  if (carga?.ok) {
    return (
      <TelaDoDesembolso
        pedido={carga.pedido}
        open
        onOpenChange={(o) => {
          if (!o) {
            // A tela do desembolso grava pelas ações dela: a Movimentação
            // relê ao fechar.
            onMudou();
            onFechar();
          }
        }}
        financeiro
        tomadores={carga.tomadores}
        cartoes={carga.cartoes}
      />
    );
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="flex max-w-lg flex-col gap-0 overflow-hidden p-0">
        <Carregando titulo={aberto.descricao || "Desembolso"} erro={carga && !carga.ok ? carga.erro : null} />
      </DialogContent>
    </Dialog>
  );
}
