"use client";

import * as React from "react";
import { Send } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  estadoDaLinha,
  type EstadoLinha,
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
  onToggle: (id: string) => void;
  onSelecionarTodasPendentes: (parcela: 1 | 2 | "todas") => void;
  onLimparSelecao: () => void;
}

export function BarraSelecao({
  folhaId,
  linhas,
  selecionadas,
  onToggle,
  onSelecionarTodasPendentes,
  onLimparSelecao,
}: Props) {
  const router = useRouter();
  const [modalAberto, setModalAberto] = React.useState(false);

  const totalSelecionadas = selecionadas.size;

  // Calcula quais linhas selecionadas têm 1ª ou 2ª pendente
  const linhasPorParcela = React.useMemo(() => {
    const lote1: LinhaParaEnviar[] = [];
    const lote2: LinhaParaEnviar[] = [];

    for (const l of linhas) {
      if (!selecionadas.has(l.id)) continue;
      const estado = estadoDaLinha(l, l.folhas);
      if (
        estado === "1a_pendente" ||
        estado === "1a_devolvida"
      ) {
        lote1.push({ id: l.id, nome: l.nome, valor: l.primeira_parcela, parcela: 1 });
      } else if (
        estado === "2a_pendente" ||
        estado === "2a_devolvida"
      ) {
        lote2.push({ id: l.id, nome: l.nome, valor: l.segunda_parcela, parcela: 2 });
      }
    }

    const result: Array<{ parcela: 1 | 2; linhas: LinhaParaEnviar[] }> = [];
    if (lote1.length > 0) result.push({ parcela: 1, linhas: lote1 });
    if (lote2.length > 0) result.push({ parcela: 2, linhas: lote2 });
    return result;
  }, [linhas, selecionadas]);

  const totalEnviaveis = linhasPorParcela.reduce(
    (acc, l) => acc + l.linhas.length,
    0,
  );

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
            disabled={totalEnviaveis === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-california-red px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-california-red/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            Enviar selecionadas ({totalSelecionadas})
          </button>
        </div>
      </div>

      <ModalEnviarSelecionadas
        open={modalAberto}
        folhaId={folhaId}
        linhasPorParcela={linhasPorParcela}
        onClose={() => setModalAberto(false)}
        onSucesso={handleSucesso}
      />
    </>
  );
}

// ---------------------------------------------------------------------------
// Hook para gerenciar o estado de seleção (usado no TabelaLinhas)
// ---------------------------------------------------------------------------

export function useSelecaoLinhas(linhas: LinhaSelecaoRow[]) {
  const [selecionadas, setSelecionadas] = React.useState<Set<string>>(new Set());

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

  function selecionarTodasPendentes(parcela: 1 | 2 | "todas") {
    setSelecionadas((prev) => {
      const next = new Set(prev);
      for (const l of linhas) {
        const estado: EstadoLinha = estadoDaLinha(l, l.folhas);
        const is1a = estado === "1a_pendente" || estado === "1a_devolvida";
        const is2a = estado === "2a_pendente" || estado === "2a_devolvida";
        if (parcela === "todas" && (is1a || is2a)) next.add(l.id);
        else if (parcela === 1 && is1a) next.add(l.id);
        else if (parcela === 2 && is2a) next.add(l.id);
      }
      return next;
    });
  }

  return { selecionadas, toggle, limparSelecao, selecionarTodasPendentes };
}
