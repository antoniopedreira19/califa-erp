"use client";

import { useRef } from "react";
import type { DpsPessoaPayload } from "@/lib/types";

type RascunhoDps = Record<string, DpsPessoaPayload>;

/**
 * Hook para persistir rascunho da DPS em localStorage.
 * Chave: `dps-rascunho-${beneficioId}-${colaboradorId}`.
 * Debounce de 2s no salvar — não persiste a cada keystroke.
 * Quando beneficioId é null, carregar retorna null e salvar é noop.
 */
export function useRascunhoDps({
  beneficioId,
  colaboradorId,
}: {
  beneficioId: string | null;
  colaboradorId: string;
}): {
  carregar: () => RascunhoDps | null;
  salvar: (state: RascunhoDps) => void;
  cancelarDebounce: () => void;
  limpar: () => void;
} {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function chave(): string | null {
    if (!beneficioId) return null;
    return `dps-rascunho-${beneficioId}-${colaboradorId}`;
  }

  function carregar(): RascunhoDps | null {
    const k = chave();
    if (!k) return null;
    try {
      const raw = localStorage.getItem(k);
      if (!raw) return null;
      return JSON.parse(raw) as RascunhoDps;
    } catch {
      return null;
    }
  }

  function salvar(state: RascunhoDps): void {
    const k = chave();
    if (!k) return;

    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => {
      try {
        localStorage.setItem(k, JSON.stringify(state));
      } catch {
        // localStorage indisponível (modo privado cheio etc.) — silencia
      }
      timerRef.current = null;
    }, 2000);
  }

  function cancelarDebounce(): void {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    // NÃO remove a chave do localStorage — o user pode ter fechado o modal por acidente.
  }

  function limpar(): void {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const k = chave();
    if (!k) return;
    try {
      localStorage.removeItem(k);
    } catch {
      // silencia
    }
  }

  return { carregar, salvar, cancelarDebounce, limpar };
}
