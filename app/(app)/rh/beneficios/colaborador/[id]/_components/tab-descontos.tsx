"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { HeartPulse, Smile, AlertTriangle } from "lucide-react";
import type { VinculoDoColaborador } from "@/lib/queries/beneficios";
import type { BeneficioCustoMensalLinha, FolhaDescontoLado } from "@/lib/types";
import { coresBeneficio } from "@/lib/beneficios/cores";
import { mudarDescontoBeneficio } from "@/lib/actions/beneficios/vinculos";

const formatarBrl = (n: number) =>
  n.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
  });

export function TabDescontos({
  vinculos,
  breakdown,
  tipoContratacao,
}: {
  vinculos: VinculoDoColaborador[];
  breakdown: BeneficioCustoMensalLinha[];
  tipoContratacao: string | null;
}) {
  const ativos = vinculos.filter((v) => v.data_fim === null);
  const bdPorVinculo = new Map<string, BeneficioCustoMensalLinha>();
  for (const b of breakdown) bdPorVinculo.set(b.vinculo_id, b);

  if (ativos.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-muted/20 p-10 text-center text-sm text-muted-foreground">
        Nenhum vínculo ativo. Cadastre em Novo Benefício primeiro.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-sky-200 bg-sky-50 p-3 text-xs text-sky-800">
        Em qual folha cada parte do benefício é descontada. <strong>Folha PJ</strong> = sistema
        aplica o desconto. <strong>Folha CLT</strong> = contabilidade manda o líquido já descontado
        (sistema não mexe). Vale a partir do próximo fechamento mensal.
        {tipoContratacao &&
          (tipoContratacao === "pj" ||
            tipoContratacao === "mei" ||
            tipoContratacao === "socio") && (
            <>
              {" "}Esse colaborador é <strong>{tipoContratacao.toUpperCase()}</strong> — a escolha
              CLT normalmente só faz sentido em híbridos (CLT + Recibo).
            </>
          )}
      </div>

      <div className="space-y-2">
        {ativos.map((v) => (
          <LinhaDesconto
            key={v.id}
            vinculo={v}
            breakdown={bdPorVinculo.get(v.id) ?? null}
          />
        ))}
      </div>
    </div>
  );
}

function LinhaDesconto({
  vinculo,
  breakdown,
}: {
  vinculo: VinculoDoColaborador;
  breakdown: BeneficioCustoMensalLinha | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [titular, setTitular] = useState<FolhaDescontoLado>(
    vinculo.desconto_titular_em,
  );
  const [deps, setDeps] = useState<FolhaDescontoLado>(vinculo.desconto_deps_em);

  const mudou =
    titular !== vinculo.desconto_titular_em ||
    deps !== vinculo.desconto_deps_em;

  const Icon = vinculo.beneficio_tipo === "saude" ? HeartPulse : Smile;
  const cores = coresBeneficio(vinculo.beneficio_tipo);

  function salvar() {
    start(async () => {
      const res = await mudarDescontoBeneficio({
        vinculoId: vinculo.id,
        descontoTitularEm: titular,
        descontoDepsEm: deps,
      });
      if (!res.ok) {
        alert(res.message);
        return;
      }
      router.refresh();
    });
  }

  const valorTitular = breakdown ? Number(breakdown.valor_colaborador_titular) : null;
  const valorDeps = breakdown ? Number(breakdown.valor_dependentes_total) : null;
  const qtdDeps = breakdown ? Number(breakdown.qtde_dependentes) : 0;
  const folhaPjEfetivo = breakdown ? Number(breakdown.valor_colaborador_folha_pj) : 0;

  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-soft">
      <div className="mb-3 flex items-start gap-3">
        <div
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${cores.bgSuave} ${cores.icon}`}
        >
          <Icon className="h-4 w-4" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="font-medium text-foreground">{vinculo.beneficio_nome}</div>
          <div className="mt-0.5 text-xs text-muted-foreground">
            {qtdDeps} {qtdDeps === 1 ? "dependente" : "dependentes"} incluídos
          </div>
        </div>
        <div className="text-right">
          <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
            Folha PJ desconta
          </div>
          <div className="text-sm font-semibold tabular-nums text-sky-700">
            {formatarBrl(folhaPjEfetivo)}
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <EixoRadio
          label="Titular"
          valorCalculado={valorTitular}
          valor={titular}
          onChange={setTitular}
          disabled={pending}
        />
        <EixoRadio
          label={`Dependentes${qtdDeps ? ` (${qtdDeps})` : ""}`}
          valorCalculado={valorDeps}
          valor={deps}
          onChange={setDeps}
          disabled={pending || qtdDeps === 0}
        />
      </div>

      {mudou && (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2">
          <div className="flex items-start gap-2 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>Mudança não salva. Clique em Salvar pra aplicar no próximo fechamento.</span>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setTitular(vinculo.desconto_titular_em);
                setDeps(vinculo.desconto_deps_em);
              }}
              disabled={pending}
              className="h-8 rounded-md border border-border bg-background px-3 text-xs"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={salvar}
              disabled={pending}
              className="h-8 rounded-md bg-california-red px-3 text-xs font-medium text-white disabled:opacity-50"
            >
              {pending ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function EixoRadio({
  label,
  valorCalculado,
  valor,
  onChange,
  disabled,
}: {
  label: string;
  valorCalculado: number | null;
  valor: FolhaDescontoLado;
  onChange: (v: FolhaDescontoLado) => void;
  disabled: boolean;
}) {
  return (
    <div className="rounded-lg border border-border bg-muted/20 p-3">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <span className="text-xs font-semibold text-foreground">{label}</span>
        <span className="text-xs tabular-nums text-muted-foreground">
          {valorCalculado !== null ? formatarBrl(valorCalculado) : "—"}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <OpcaoRadio
          lado="pj"
          ativo={valor === "pj"}
          onClick={() => onChange("pj")}
          disabled={disabled}
        />
        <OpcaoRadio
          lado="clt"
          ativo={valor === "clt"}
          onClick={() => onChange("clt")}
          disabled={disabled}
        />
      </div>
    </div>
  );
}

function OpcaoRadio({
  lado,
  ativo,
  onClick,
  disabled,
}: {
  lado: FolhaDescontoLado;
  ativo: boolean;
  onClick: () => void;
  disabled: boolean;
}) {
  const label = lado === "pj" ? "Folha PJ" : "Folha CLT";
  const descricao =
    lado === "pj" ? "sistema desconta" : "contabilidade desconta";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={
        ativo
          ? lado === "pj"
            ? "rounded-md border-2 border-emerald-500 bg-emerald-50 px-3 py-2 text-left"
            : "rounded-md border-2 border-sky-500 bg-sky-50 px-3 py-2 text-left"
          : "rounded-md border border-border bg-background px-3 py-2 text-left hover:border-california-red/40 disabled:opacity-50"
      }
    >
      <div className="text-xs font-semibold text-foreground">{label}</div>
      <div className="text-[11px] text-muted-foreground">{descricao}</div>
    </button>
  );
}
