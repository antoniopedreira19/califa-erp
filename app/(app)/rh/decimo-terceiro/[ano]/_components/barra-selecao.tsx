"use client";

import * as React from "react";
import { Send } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  estadoDaParcela,
  parcelaAceitaEnvio,
  type Parcela,
  type FolhaResumida,
} from "./estado-da-linha";
import {
  ModalEnviarSelecionadas,
  type LinhaParaEnviar,
} from "./modal-enviar-selecionadas";

export interface LinhaSelecaoRow {
  id: string;
  nome: string;
  avos: number;
  primeira_parcela: number;
  segunda_parcela: number;
  folhas: FolhaResumida[];
}

interface Props {
  folhaId: string;
  linhas: LinhaSelecaoRow[];
  selecionadas: Set<string>;
  parcelaAtiva: Parcela;
  onLimparSelecao: () => void;
}

export function BarraSelecao({
  folhaId,
  linhas,
  selecionadas,
  parcelaAtiva,
  onLimparSelecao,
}: Props) {
  const router = useRouter();
  const [modalAberto, setModalAberto] = React.useState(false);

  const totalSelecionadas = selecionadas.size;

  // Monta o lote da parcela ativa: só linhas selecionadas cuja parcela ativa
  // está em estado pendente ou devolvida (passíveis de envio).
  const lote: LinhaParaEnviar[] = React.useMemo(() => {
    const out: LinhaParaEnviar[] = [];
    for (const l of linhas) {
      if (!selecionadas.has(l.id)) continue;
      const estado = estadoDaParcela(l, parcelaAtiva, l.folhas);
      if (!parcelaAceitaEnvio(estado)) continue;
      const valor =
        parcelaAtiva === 1 ? l.primeira_parcela : l.segunda_parcela;
      out.push({ id: l.id, nome: l.nome, valor, parcela: parcelaAtiva });
    }
    return out;
  }, [linhas, selecionadas, parcelaAtiva]);

  function handleSucesso() {
    setModalAberto(false);
    onLimparSelecao();
    router.refresh();
  }

  if (totalSelecionadas === 0) return null;

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-california-red/20 bg-california-red/5 px-4 py-3">
        <span className="text-sm font-medium text-foreground">
          {totalSelecionadas}{" "}
          {totalSelecionadas === 1 ? "linha selecionada" : "linhas selecionadas"}
        </span>
        <button
          type="button"
          onClick={onLimparSelecao}
          className="text-sm text-muted-foreground underline-offset-2 hover:underline"
        >
          Limpar seleção
        </button>
        <div className="ml-auto">
          <button
            type="button"
            onClick={() => setModalAberto(true)}
            disabled={lote.length === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-california-red px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-california-red/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            Enviar {parcelaAtiva === 1 ? "1ª" : "2ª"} parcela ({totalSelecionadas})
          </button>
        </div>
      </div>

      <ModalEnviarSelecionadas
        open={modalAberto}
        folhaId={folhaId}
        parcela={parcelaAtiva}
        linhas={lote}
        onClose={() => setModalAberto(false)}
        onSucesso={handleSucesso}
      />
    </>
  );
}

// ---------------------------------------------------------------------------
// Hook para gerenciar o estado de seleção (usado no TabelaLinhas)
// ---------------------------------------------------------------------------

export function useSelecaoLinhas(
  linhas: LinhaSelecaoRow[],
  parcelaAtiva: Parcela,
) {
  const [selecionadas, setSelecionadas] = React.useState<Set<string>>(new Set());

  // Limpa seleção quando a parcela ativa muda — evita arrastar IDs entre abas.
  React.useEffect(() => {
    setSelecionadas(new Set());
  }, [parcelaAtiva]);

  function toggle(id: string) {
    setSelecionadas((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function limparSelecao() {
    setSelecionadas(new Set());
  }

  function selecionarTodasPendentes() {
    setSelecionadas((prev) => {
      const next = new Set(prev);
      for (const l of linhas) {
        const estado = estadoDaParcela(l, parcelaAtiva, l.folhas);
        if (parcelaAceitaEnvio(estado)) next.add(l.id);
      }
      return next;
    });
  }

  return { selecionadas, toggle, limparSelecao, selecionarTodasPendentes };
}
