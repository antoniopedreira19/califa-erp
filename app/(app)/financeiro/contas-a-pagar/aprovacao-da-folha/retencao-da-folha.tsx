"use client";

/**
 * Decisão 311: o bloco "Retenções na fonte" da conferência da aprovação da
 * folha, com as peças da aprovação da PP (`Chave`, `GradeDeRetencoes`).
 *
 * - Só a parte PJ (PJ, MEI e a linha California do Híbrido), e só com NF
 *   anexada: a retenção vem da NF. Sem NF, o bloco não aparece.
 * - O regime vem do colaborador (consulta do CNPJ): Simples, só ISS; Lucro
 *   Presumido ou Real, os cinco; MEI, nada; sem regime, trava.
 * - Destrinchada pela NF, ou sem destrinchar (casos passados), com motivo.
 * - Abre ligada e preenchida quando a leitura da NF achou retenção.
 */
import * as React from "react";
import { Info, Lock } from "lucide-react";
import { MoneyInput } from "@/components/ui/money-input";
import { Textarea } from "@/components/ui/textarea";
import { Dica } from "./dica";
import { Chave, GradeDeRetencoes, AVISO_RETENCAO_SO_EM_SERVICO } from "@/components/financeiro/retencoes-na-fonte";
import type { RegimeTributarioFornecedor } from "@/lib/types";
import { rotuloCurtoDoRegime, retencaoDoRegime } from "@/lib/fiscal/nf-da-pp";
import { cn, formatCurrency } from "@/lib/utils";
import {
  totalRetido,
  valoresDaRetencao,
  type EscolhaDaRetencao,
  type NfDaFolha,
} from "@/lib/financeiro/retencao-da-folha";

const r2 = (n: number) => Math.round(n * 100) / 100;
const brl = (n: number) => formatCurrency(n, "BRL");

export function RetencaoDaFolha({
  valor,
  nf,
  quem,
  regime,
  hibrido,
  desligado,
  onChange,
}: {
  valor: string;
  nf: NfDaFolha;
  /** Razão social ou nome, para o subtítulo. */
  quem: string;
  regime: RegimeTributarioFornecedor | null;
  hibrido: boolean;
  desligado: boolean;
  onChange: (escolha: EscolhaDaRetencao | null) => void;
}) {
  const base = Number(valor) || 0;
  const doRegime = retencaoDoRegime(regime);
  const trava =
    regime === null
      ? "Regime tributário não consultado: consulte o CNPJ no cartão do colaborador antes de reter."
      : doRegime === "nenhuma"
        ? "MEI: sem retenção na fonte."
        : null;

  // Como na PP: a retenção que a leitura da NF achou já abre ligada e
  // preenchida (só os impostos que o regime deixa).
  const retidasDaNf = React.useMemo(() => {
    if (trava) return {};
    const x: EscolhaDaRetencao["aliquotas"] = {};
    for (const [imposto, a] of Object.entries(nf.retidas)) {
      if (!a || a <= 0) continue;
      if (doRegime === "so_iss" && imposto !== "ISS") continue;
      x[imposto as keyof typeof x] = a;
    }
    return x;
  }, [nf.retidas, trava, doRegime]);
  const lidaDaNf = Object.keys(retidasDaNf).length > 0;
  const [ligada, setLigada] = React.useState(lidaDaNf);
  const [escolha, setEscolha] = React.useState<EscolhaDaRetencao>({
    modo: "destrinchada",
    aliquotas: retidasDaNf,
    valoresEditados: {},
    ajusteValor: null,
    motivo: "",
  });
  const destrinchada = escolha.modo === "destrinchada";
  const valores = valoresDaRetencao(escolha, base);
  const retido = ligada ? totalRetido(escolha, base) : 0;
  const liquido = r2(base - retido);

  React.useEffect(() => {
    onChange(ligada && !trava ? escolha : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ligada, escolha, trava]);

  const atualizar = (patch: Partial<EscolhaDaRetencao>) => setEscolha((e) => ({ ...e, ...patch }));

  return (
    <div>
      <div className="flex items-start gap-3 px-4 py-3">
        <div className="min-w-0 flex-1 space-y-1">
          {trava ? (
            <p className="text-sm font-bold">Retenções na fonte</p>
          ) : (
            <label htmlFor="folha-reter" className="block w-fit cursor-pointer text-sm font-bold">
              Retenções na fonte
            </label>
          )}
          <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
            <span className="min-w-0">
              {quem} · {rotuloCurtoDoRegime(regime)}
            </span>
            <Dica texto="O regime vem da consulta do CNPJ do colaborador na Receita. Optante do Simples: só o ISS pode ser retido. Lucro Presumido ou Real: ISS, PIS, COFINS, CSLL e IRRF. MEI: sem retenção." />
            {doRegime === "so_iss" && (
              <span className="inline-flex flex-none items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-[10.5px] font-semibold text-muted-foreground">
                <Lock className="h-2.5 w-2.5" />
                Só ISS
                <Dica texto="Optante do Simples: só o ISS pode ser retido (LC 123, art. 21, § 4º), se o município exigir, na alíquota da nota. PIS, COFINS, CSLL e IRRF não (IN 459)." />
              </span>
            )}
            {hibrido && (
              <span className="inline-flex flex-none items-center rounded-full border border-border bg-muted px-2 py-0.5 text-[10.5px] font-semibold text-muted-foreground">
                Híbrido: só a parte PJ
              </span>
            )}
            {ligada && !destrinchada && (
              <span className="inline-flex flex-none items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10.5px] font-semibold text-amber-800">
                Sem destrinchar · fora do fiscal
                <Dica texto="Só o total, com o motivo, para acertar os valores com o banco. Não gera guia nem entra na Apuração." />
              </span>
            )}
            {ligada && destrinchada && (
              <span className="inline-flex flex-none items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10.5px] font-semibold text-amber-800">
                Só para serviço
                <Dica texto={AVISO_RETENCAO_SO_EM_SERVICO} />
              </span>
            )}
            {trava && (
              <span className="inline-flex flex-none items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-[10.5px] font-semibold text-muted-foreground">
                <Lock className="h-2.5 w-2.5" />
                Retenção travada
                <Dica texto={trava} />
              </span>
            )}
          </div>
        </div>
        <div className={cn("flex-none pt-0.5", trava && "opacity-60")}>
          <Chave id="folha-reter" ligada={ligada && !trava} desligada={desligado || !!trava} onChange={setLigada} rotulo="Reter na fonte" />
        </div>
      </div>

      {!ligada && !trava && (
        <p className="border-t border-border px-4 py-2 text-[12px] leading-snug text-muted-foreground">
          Ligue quando a NF do colaborador destacar imposto retido pela California: o título nasce com a retenção e o
          banco paga o líquido.
        </p>
      )}

      {ligada && !trava && (
        <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-2 text-[12px]">
          {(
            [
              ["destrinchada", "Destrinchar pela NF"],
              ["ajuste", "Sem destrinchar (casos passados)"],
            ] as const
          ).map(([m, rotulo]) => (
            <button
              key={m}
              type="button"
              onClick={() => atualizar({ modo: m })}
              aria-pressed={escolha.modo === m}
              className={cn(
                "rounded-full border px-3 py-1 font-semibold transition-colors",
                escolha.modo === m
                  ? "border-california-red bg-california-red/5 text-california-red"
                  : "border-border text-muted-foreground hover:border-california-red/40",
              )}
            >
              {rotulo}
            </button>
          ))}
        </div>
      )}

      {ligada && !trava && destrinchada && (
        <div className="space-y-2 border-t border-border px-4 py-2.5">
          <p className="text-[11.5px] text-muted-foreground">
            {nf.numero && nf.emissao ? (
              <>
                NF <b className="font-mono font-semibold text-foreground">{nf.numero}</b> de{" "}
                {nf.emissao.split("-").reverse().join("/")}
                {lidaDaNf ? " · destacadas na NF, lidas pela IA: confira com a nota." : ""}
              </>
            ) : (
              <span className="font-medium text-california-red">
                Preencha o número e a emissão da NF em “Nota fiscal do colaborador”, na coluna da direita.
              </span>
            )}
          </p>
          <GradeDeRetencoes
            aliquotas={escolha.aliquotas}
            valores={valores}
            base={base}
            regime={regime}
            quemRecebe="colaborador"
            onAliquota={(imposto, a) =>
              setEscolha((e) => {
                const { [imposto]: _fora, ...resto } = e.valoresEditados;
                void _fora;
                return { ...e, aliquotas: { ...e.aliquotas, [imposto]: a }, valoresEditados: resto };
              })
            }
            onValor={(imposto, reais) =>
              setEscolha((e) => ({ ...e, valoresEditados: { ...e.valoresEditados, [imposto]: r2(reais) } }))
            }
            retido={retido}
            liquido={base > 0 ? liquido : null}
          />
        </div>
      )}

      {ligada && !trava && !destrinchada && (
        <div className="space-y-2 border-t border-border px-4 py-2.5">
          <div className="grid grid-cols-[180px_minmax(0,1fr)] items-start gap-3">
            <div className="space-y-1">
              <label htmlFor="folha-ajuste-valor" className="text-xs font-semibold">
                Valor retido (sem destrinchar) <span className="text-california-red">*</span>
              </label>
              <MoneyInput id="folha-ajuste-valor" value={escolha.ajusteValor} onValueChange={(v) => atualizar({ ajusteValor: v })} />
            </div>
            <div className="space-y-1">
              <label htmlFor="folha-ajuste-motivo" className="text-xs font-semibold">
                Motivo <span className="text-california-red">*</span>
              </label>
              <Textarea
                id="folha-ajuste-motivo"
                rows={2}
                maxLength={500}
                value={escolha.motivo}
                onChange={(e) => atualizar({ motivo: e.target.value })}
                placeholder="Ex.: 13º de 30/11 pago com 2% a menos pela planilha; a NF não destaca a retenção"
              />
              <p className="text-[11px] text-muted-foreground">Fica no título: por que a retenção entra sem destrinchar.</p>
            </div>
          </div>
          <div className="space-y-0.5 rounded-lg border border-border bg-muted/30 px-2.5 py-2 text-[12px] tabular-nums">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Retido (sem destrinchar)</span>
              <span className="font-mono font-semibold text-california-red">− {brl(retido)}</span>
            </div>
            <div className="flex justify-between">
              <span className="font-semibold">Líquido ao colaborador</span>
              <span className="font-mono font-bold">{base > 0 ? brl(liquido) : "—"}</span>
            </div>
          </div>
        </div>
      )}

      {ligada && !trava && retido > 0 && (
        <div
          className={cn(
            "flex items-start gap-2 border-t px-4 py-2.5 text-[12px] leading-snug",
            destrinchada ? "border-sky-200 bg-sky-50 text-sky-900" : "border-border bg-muted/30 text-muted-foreground",
          )}
        >
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            O título nasce com <b className="font-mono">{brl(base)}</b> (o custo da folha não muda) e a retenção de{" "}
            <b className="font-mono">{brl(retido)}</b>. A baixa e a conciliação já abrem com ela: o banco paga{" "}
            <b className="font-mono">{brl(liquido)}</b> ao colaborador.
            {destrinchada
              ? " A NF entra em Notas Fiscais, como a da PP, e a Apuração lê o retido dali, a recolher pela California."
              : " Sem destrinchar, não gera guia nem entra na Apuração."}
          </span>
        </div>
      )}
    </div>
  );
}
