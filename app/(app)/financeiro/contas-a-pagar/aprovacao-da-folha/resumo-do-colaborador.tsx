"use client";

/**
 * Decisão 311: o cartão de quem recebe, no topo da coluna da direita da
 * revisão da folha (como o cartão do fornecedor na PP). Só leitura, do
 * cadastro do RH: nome, contratação, situação, razão social e CNPJ,
 * cargo, área, regime tributário, admissão, o que está sendo pago e o
 * último pagamento. Sem regime, o botão consulta o CNPJ na Receita.
 */
import * as React from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { Dica } from "./dica";
import { tipoContratacaoLabel, type RegimeTributarioFornecedor } from "@/lib/types";
import { rotuloCurtoDoRegime } from "@/lib/fiscal/nf-da-pp";
import { consultarCnpj } from "@/lib/consulta-cnpj";
import { consultaDaRespostaDoCnpj } from "@/lib/fiscal/regime-do-fornecedor";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import { formatCurrency, onlyDigits } from "@/lib/utils";
import type { ColaboradorPagamento } from "@/lib/financeiro/colaboradores-pagamento";
import { gravarRegimeDoColaborador, type AprovacaoDaFolhaContexto } from "../actions-aprovacao-da-folha";

const dataBr = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");

function formatarCnpj(c: string): string {
  const d = onlyDigits(c);
  return d.length === 14 ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}` : c;
}

function Item({ rotulo, children, largo }: { rotulo: string; children: React.ReactNode; largo?: boolean }) {
  return (
    <div className={largo ? "col-span-2 min-w-0" : "min-w-0"}>
      <p className="text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">{rotulo}</p>
      <div className="mt-0.5 text-[12.5px] text-foreground">{children}</div>
    </div>
  );
}

/** Consulta o CNPJ na Receita (no navegador, como o cadastro de fornecedor)
 *  e grava o regime. Devolve o regime gravado, ou a mensagem do erro. */
export async function consultarRegimeDoCnpj(
  colaboradorId: string,
  cnpj: string,
): Promise<{ ok: true; regime: RegimeTributarioFornecedor } | { ok: false; message: string }> {
  const digitos = onlyDigits(cnpj);
  if (digitos.length !== 14) return { ok: false, message: "Sem CNPJ no cadastro." };
  const r = await consultarCnpj(digitos);
  if (r.status === "nao_encontrado") return { ok: false, message: "CNPJ não encontrado na Receita." };
  if (r.status === "falhou") return { ok: false, message: "A consulta da Receita não respondeu agora. Tente de novo." };
  const consulta = consultaDaRespostaDoCnpj(r.dados, digitos, hojeEmSaoPauloIso());
  if (!consulta) return { ok: false, message: "A Receita não informou o regime deste CNPJ." };
  const g = await gravarRegimeDoColaborador({ colaborador_id: colaboradorId, regime: consulta.regime, desde: consulta.desde });
  if (!g.ok) return g;
  return { ok: true, regime: consulta.regime };
}

export function ResumoDoColaborador({
  colaborador,
  origem,
  contexto,
  carregando,
  onRegimeGravado,
}: {
  colaborador: ColaboradorPagamento;
  origem: string;
  contexto: AprovacaoDaFolhaContexto | null;
  carregando: boolean;
  onRegimeGravado: (regime: RegimeTributarioFornecedor) => void;
}) {
  const tipo = colaborador.tipo_contratacao;
  const temPj = tipo === "pj" || tipo === "mei" || tipo === "clt_recibo";
  const parteCalifornia = origem === "california";
  const desligado = colaborador.status === "inativo" || !!contexto?.data_encerramento;
  const regime: RegimeTributarioFornecedor | null = tipo === "mei" ? "mei" : contexto?.regime_tributario ?? null;
  const [consultando, setConsultando] = React.useState(false);
  const [erroConsulta, setErroConsulta] = React.useState<string | null>(null);

  async function consultar() {
    setConsultando(true);
    setErroConsulta(null);
    const r = await consultarRegimeDoCnpj(colaborador.id, colaborador.cnpj ?? "");
    setConsultando(false);
    if (!r.ok) setErroConsulta(r.message);
    else onRegimeGravado(r.regime);
  }

  return (
    <div className="rounded-xl border border-border bg-muted/30 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-[14px] font-semibold leading-tight">{colaborador.nome}</p>
        <span className="rounded-full border border-border bg-white px-2 py-0.5 text-[11px] font-semibold">
          {tipoContratacaoLabel(tipo)}
        </span>
        {desligado ? (
          <span className="rounded-full bg-california-red/10 px-2 py-0.5 text-[11px] font-semibold text-california-red">
            Desligado{contexto?.data_encerramento ? ` em ${dataBr(contexto.data_encerramento)}` : ""}
          </span>
        ) : (
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">Ativo</span>
        )}
      </div>
      {temPj && (colaborador.razao_social || colaborador.cnpj) && (
        <p className="mt-0.5 text-[12px] text-muted-foreground">
          {colaborador.razao_social ?? "—"}
          {colaborador.cnpj ? <span className="font-mono"> · CNPJ {formatarCnpj(colaborador.cnpj)}</span> : null}
        </p>
      )}
      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5">
        <Item rotulo="Cargo">{colaborador.funcao || "—"}</Item>
        <Item rotulo="Área">{carregando ? "…" : contexto?.area ?? "—"}</Item>
        <Item rotulo="Regime tributário">
          {!temPj || !parteCalifornia ? (
            <span className="text-muted-foreground">Não se aplica (folha CLT)</span>
          ) : carregando ? (
            "…"
          ) : regime ? (
            <span className="inline-flex flex-wrap items-center gap-1">
              {rotuloCurtoDoRegime(regime).replace(/^optante/, "Optante")}
              {contexto?.regime_consultado_em && (
                <span className="text-muted-foreground">· Receita em {dataBr(contexto.regime_consultado_em)}</span>
              )}
              <Dica texto="Vem da consulta do CNPJ na Receita, como no cadastro de fornecedor: opção pelo Simples ou pelo MEI. Define o que pode ser retido: Simples, só o ISS; Lucro Presumido ou Real, os cinco; MEI, nada." />
            </span>
          ) : (
            <span className="inline-flex flex-wrap items-center gap-1.5">
              <span className="font-medium text-california-red">
                {colaborador.cnpj ? "CNPJ ainda não consultado" : "Sem CNPJ no cadastro"}
              </span>
              {colaborador.cnpj && (
                <button
                  type="button"
                  onClick={consultar}
                  disabled={consultando}
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-white px-1.5 py-0.5 text-[11px] font-semibold hover:bg-muted disabled:opacity-50"
                >
                  {consultando ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                  Consultar
                </button>
              )}
            </span>
          )}
          {erroConsulta && <p className="mt-0.5 text-[11px] text-california-red">{erroConsulta}</p>}
        </Item>
        <Item rotulo="Na empresa desde">{carregando ? "…" : dataBr(contexto?.data_admissao)}</Item>
        <Item rotulo="O que está sendo pago" largo>
          {carregando ? "…" : contexto?.o_que_esta_sendo_pago ?? "—"}
        </Item>
        <Item rotulo="Último pagamento" largo>
          {carregando ? (
            "…"
          ) : contexto?.ultimo_pagamento ? (
            <span>
              <span className="font-semibold tabular-nums">{formatCurrency(contexto.ultimo_pagamento.valor, "BRL")}</span>
              <span className="text-muted-foreground">
                {" "}
                · pago em {dataBr(contexto.ultimo_pagamento.data)} · {contexto.ultimo_pagamento.rotulo}
              </span>
            </span>
          ) : (
            <span className="text-muted-foreground">Nenhum pagamento anterior no sistema</span>
          )}
        </Item>
      </div>
    </div>
  );
}
