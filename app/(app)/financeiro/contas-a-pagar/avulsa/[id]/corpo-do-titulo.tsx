"use client";
// O título avulso na tela: o selo, as ações (Editar, Baixar, Excluir,
// Cancelar baixa, Devolver folha) e os cartões (Detalhes, Rateio, Baixas,
// Anexos e Histórico). Um só desenho para a página do título (`/avulsa/[id]`)
// e para o pop-up do título na aba Recorrências (10/12/2026).
import * as React from "react";
import { FileText, Paperclip } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { contaAvulsaStatusLabel, rotuloDoImpostoRetido } from "@/lib/types";
import type { ContaBancaria, PlanoContaSubtipo, PlanoContaTipo } from "@/lib/types";
import type { CartaoOption } from "@/components/financeiro/forma-pagamento-field";
import {
  BaixarAnexoButton,
  BaixarAvulsaModalClient,
  CancelarBaixaAvulsaModalClient,
  EditarAvulsaButton,
  ExcluirAvulsaButton,
} from "./acoes-client";
import { HistoricoMudancas } from "./historico-mudancas";
import { RateioCard } from "../../rateio-card";
import { DevolverFolhaButton } from "../../devolver-folha-dialog";
import type { DadosDoTitulo } from "./carregar-titulo";

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

/** As listas do drawer de edição. */
export interface ListasDoTitulo {
  empresas: Array<{ id: string; nome: string }>;
  tipos: PlanoContaTipo[];
  subtipos: PlanoContaSubtipo[];
  fornecedores: Array<{ id: string; nome: string; cpf_cnpj?: string | null }>;
  clientes: Array<{ id: string; nome: string }>;
  cartoes: CartaoOption[];
}

export function SeloDoTitulo({ d }: { d: DadosDoTitulo }) {
  const c = d.conta;
  return (
    <span
      className={
        d.parcial
          ? "inline-flex items-center rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-sky-700"
          : c.status === "aprovada"
            ? "inline-flex items-center rounded-full border border-[#fde68a] bg-[#fffbeb] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#92400e]"
            : "inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-700"
      }
    >
      {d.parcial ? `Parcial · falta ${formatCurrency(d.falta, "BRL")}` : contaAvulsaStatusLabel(c.status)}
    </span>
  );
}

/** Os botões dependem do status. `onMudou`: um diálogo de ação fechou (o
 *  pop-up recarrega o título). `onExcluido`: no lugar de voltar de tela. */
export function AcoesDoTitulo({
  d,
  tenantId,
  listas,
  contas,
  podeDevolverFolha,
  onMudou,
  onExcluido,
}: {
  d: DadosDoTitulo;
  tenantId: string;
  listas: ListasDoTitulo;
  contas: ContaBancaria[];
  podeDevolverFolha: boolean;
  onMudou?: () => void;
  onExcluido?: () => void;
}) {
  const c = d.conta;
  const valor = Number(c.valor);
  return (
    <div className="flex items-center gap-2">
      {c.status === "aprovada" && !d.parcial && !!c.folha_id && (
        // Título de folha (decisão 132): não se edita nem se exclui aqui —
        // a folha diria um valor e o título outro. Corrige-se devolvendo a
        // linha para a aprovação.
        <>
          <BaixarAvulsaModalClient contaId={c.id} descricao={c.descricao} valor={valor} contas={contas} onFechou={onMudou} />
          {podeDevolverFolha && <DevolverFolhaButton contaAvulsaId={c.id} descricao={c.descricao} valor={valor} />}
        </>
      )}
      {c.status === "aprovada" && !d.parcial && !c.folha_id && (
        <>
          <EditarAvulsaButton
            conta={c}
            tenantId={tenantId}
            empresas={listas.empresas}
            tipos={listas.tipos}
            subtipos={listas.subtipos}
            fornecedores={listas.fornecedores}
            clientes={listas.clientes}
            regionais={d.regionais}
            rateioInicial={d.rateio}
            cartoes={listas.cartoes}
            onFechou={onMudou}
          />
          <BaixarAvulsaModalClient
            contaId={c.id}
            descricao={c.descricao}
            valor={valor}
            contas={contas}
            noCartao={c.forma_pagamento === "cartao_credito"}
            onFechou={onMudou}
          />
          <ExcluirAvulsaButton contaId={c.id} descricao={c.descricao} recorrenteId={c.recorrente_id ?? null} onExcluido={onExcluido} />
        </>
      )}
      {d.parcial && (
        // O "Baixar" daqui baixa o que falta, por inteiro; a baixa parcial e
        // a retenção moram em Títulos a Pagar.
        <BaixarAvulsaModalClient contaId={c.id} descricao={c.descricao} valor={d.falta} contas={contas} onFechou={onMudou} />
      )}
      {(c.status === "baixada" || d.parcial) && (
        <CancelarBaixaAvulsaModalClient
          contaId={c.id}
          descricao={c.descricao}
          recorrenteId={c.recorrente_id ?? null}
          variasBaixas={d.baixas.length > 1}
          onFechou={onMudou}
        />
      )}
    </div>
  );
}

export function CartoesDoTitulo({ d }: { d: DadosDoTitulo }) {
  const c = d.conta;
  const regionaisPorId = React.useMemo(
    () => new Map(d.regionais.map((r) => [r.id, { nome: r.nome, ativo: r.ativo }])),
    [d.regionais],
  );
  return (
    <>
      {/* Card Detalhes */}
      <div className="rounded-xl border border-border bg-card p-4">
        <h2 className="mb-3 text-sm font-semibold uppercase text-muted-foreground">Detalhes</h2>
        <div className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-sm">
          <span className="text-muted-foreground">Valor</span>
          <span className="font-mono font-semibold">
            {formatCurrency(Number(c.valor), "BRL")}
            {" · "}
            {c.natureza === "entrada" ? "Entrada" : "Saída"}
          </span>

          <span className="text-muted-foreground">Empresa</span>
          <span>{d.empresaNome ?? "—"}</span>

          <span className="text-muted-foreground">Data de vencimento</span>
          <span>{formatDate(c.data_prevista_pagamento)}</span>

          <span className="text-muted-foreground">Fornecedor</span>
          <span>{d.fornecedorNome ?? "—"}</span>

          <span className="text-muted-foreground">Cliente</span>
          <span>{d.clienteNome ?? "—"}</span>

          <span className="text-muted-foreground">Plano de contas</span>
          <span>
            {d.tipo ? (
              <>
                <span className="font-mono">{d.tipo.codigo}</span>
                {d.subtipoNome ? ` · ${d.subtipoNome}` : ""}
              </>
            ) : (
              "—"
            )}
          </span>
        </div>
      </div>

      {/* Card Rateio de regional */}
      <RateioCard rateio={d.rateio} valorTotal={Number(c.valor)} regionaisPorId={regionaisPorId} />

      {/* Card das baixas — uma ou mais (decisão 125) */}
      {d.baixas.length > 0 && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
          <h2 className="mb-3 text-sm font-semibold uppercase text-emerald-700">
            {d.baixas.length > 1 ? `Baixas registradas · ${d.baixas.length}` : "Baixa registrada"}
          </h2>
          <div className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-sm">
            <span className="text-muted-foreground">Situação</span>
            <span className={d.parcial ? "font-semibold text-sky-700" : "font-semibold text-emerald-700"}>
              {d.parcial
                ? `Parcial · pago ${formatCurrency(d.baixado, "BRL")} · falta ${formatCurrency(d.falta, "BRL")}`
                : "Pago"}
            </span>
            {d.retido > 0 && (
              <>
                <span className="text-muted-foreground">Impostos retidos</span>
                <span>{formatCurrency(d.retido, "BRL")} · a recolher</span>
              </>
            )}
            {c.status === "baixada" && (
              <>
                <span className="text-muted-foreground">Quitada por</span>
                <span>{d.pagoPorNome ?? "—"}</span>
              </>
            )}
          </div>
          <ul className="mt-3 space-y-1.5 text-sm">
            {d.baixas.map((b, i) => (
              <li key={b.lancamentoId ?? i} className="rounded-lg border border-emerald-200 bg-white px-3 py-2">
                <span className="font-semibold">
                  {d.baixas.length > 1 ? `Baixa ${i + 1} · ` : ""}
                  Pago em {formatDate(b.data)}
                </span>
                <span className="text-muted-foreground">
                  {" "}
                  · <span className="font-mono text-foreground">{formatCurrency(b.movimentado, "BRL")}</span> saiu de{" "}
                  {b.contaNome ?? "—"}
                </span>
                {b.retencoes.length > 0 && (
                  <span className="block text-xs text-muted-foreground">
                    Retidos: {b.retencoes.map((r) => `${rotuloDoImpostoRetido(r.imposto)} ${formatCurrency(r.valor, "BRL")}`).join(" · ")}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Card Anexos */}
      <div className="rounded-xl border border-border bg-card p-4">
        <h2 className="mb-3 text-sm font-semibold uppercase text-muted-foreground">
          <Paperclip className="mr-1.5 inline-block h-4 w-4" />
          Anexos ({d.anexos.length})
        </h2>
        {d.anexos.length > 0 ? (
          <ul className="space-y-1">
            {d.anexos.map((a) => (
              <li key={a.id} className="flex items-center gap-2 rounded border border-border bg-white p-2 text-xs">
                <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="flex-1 truncate">{a.arquivo_nome_original}</span>
                <span className="shrink-0 text-muted-foreground">{(a.arquivo_tamanho_bytes / 1024).toFixed(0)} KB</span>
                <BaixarAnexoButton anexoId={a.id} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Sem anexos.</p>
        )}
      </div>

      {/* Card Histórico */}
      <HistoricoMudancas historico={d.historico} />
    </>
  );
}
