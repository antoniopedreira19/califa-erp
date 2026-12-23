"use client";

/**
 * O botão do documento na linha prevista da Movimentação, sem sair da tela
 * (decisão 356).
 *
 * - Avulsa (também recorrência): o lápis abre DIRETO a edição, a mesma
 *   gaveta do "Editar" do título (`ContaAvulsaDrawer`), sem tela no meio.
 * - Desembolso: o Financeiro não edita o pedido; o botão abre a tela dele
 *   (`TelaDoDesembolso`), como na aba Desembolsos do Contas a Pagar.
 *
 * A carga vem antes, no clique (`carregarDocumentoDaLinha`): o botão mostra
 * que está carregando, e o que abre já abre pronto.
 */

import * as React from "react";
import { ContaAvulsaDrawer } from "../contas-a-pagar/conta-avulsa-drawer";
import { TelaDoDesembolso } from "../desembolsos/tela";
import {
  abrirAvulsaDaLinha,
  abrirDesembolsoDaLinha,
  type AvulsaDaLinha,
  type DesembolsoDaLinha,
} from "./actions-movimentacao";

export type DocumentoAberto =
  | { tipo: "avulsa"; carga: Extract<AvulsaDaLinha, { ok: true }> }
  | { tipo: "desembolso"; carga: Extract<DesembolsoDaLinha, { ok: true }> };

/** Lê o documento e diz o que abrir, ou por que não abre. */
export async function carregarDocumentoDaLinha(
  tipo: "avulsa" | "desembolso",
  id: string,
): Promise<{ ok: true; aberto: DocumentoAberto } | { ok: false; erro: string }> {
  try {
    if (tipo === "desembolso") {
      const r = await abrirDesembolsoDaLinha(id);
      return r.ok ? { ok: true, aberto: { tipo, carga: r } } : r;
    }
    const r = await abrirAvulsaDaLinha(id);
    if (!r.ok) return r;
    const c = r.dados.conta;
    // As mesmas travas do "Editar" do título (`AcoesDoTitulo`).
    if (c.folha_id) {
      return {
        ok: false,
        erro: "Título de folha não se edita aqui: a folha diria um valor e o título outro. Corrija devolvendo a linha para a aprovação.",
      };
    }
    if (r.dados.parcial) {
      return { ok: false, erro: "Este título já tem baixa parcial: baixe o restante ou cancele as baixas antes de editar." };
    }
    if (c.status !== "aprovada") return { ok: false, erro: "Este título já foi baixado: cancele a baixa antes de editar." };
    return { ok: true, aberto: { tipo, carga: r } };
  } catch {
    return { ok: false, erro: "Não foi possível abrir o documento. Tente de novo." };
  }
}

export function DocumentoDaLinha({
  aberto,
  onFechar,
}: {
  aberto: DocumentoAberto | null;
  /** Fechou (salvou ou desistiu): a Movimentação relê. */
  onFechar: () => void;
}) {
  if (!aberto) return null;
  if (aberto.tipo === "desembolso") {
    const c = aberto.carga;
    return (
      <TelaDoDesembolso
        pedido={c.pedido}
        open
        onOpenChange={(o) => !o && onFechar()}
        financeiro
        tomadores={c.tomadores}
        cartoes={c.cartoes}
      />
    );
  }
  const c = aberto.carga;
  return (
    <ContaAvulsaDrawer
      mode="editar"
      tenantId={c.tenantId}
      conta={c.dados.conta}
      empresas={c.listas.empresas}
      tipos={c.listas.tipos}
      subtipos={c.listas.subtipos}
      fornecedores={c.listas.fornecedores}
      clientes={c.listas.clientes}
      regionais={c.dados.regionais}
      rateioInicial={c.dados.rateio}
      cartoes={c.listas.cartoes}
      open
      onOpenChange={(o) => !o && onFechar()}
    />
  );
}
