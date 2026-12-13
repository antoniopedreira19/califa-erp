"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  Calculator,
  Download,
  FileText,
  Loader2,
  Minus,
  Plus,
  Trash2,
} from "lucide-react";
import { baixarNfColaborador } from "@/lib/nf/anexos-actions";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { MoedaInput } from "@/components/ui/moeda-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Empresa, FolhaPagamentoAjusteTipo } from "@/lib/types";
import { folhaLinhaStatusLabel } from "@/lib/types";
import { editarLinhaFolhaRh, enviarLinhaFolha } from "../actions";
import { obterBreakdownDescontoBeneficiosAction } from "@/lib/actions/beneficios/retroativos";
import type { FolhaLinha } from "./folha-competencia-view";

const NOMES_MES_CURTO = [
  "jan", "fev", "mar", "abr", "mai", "jun",
  "jul", "ago", "set", "out", "nov", "dez",
];

type RetroBreakdownItem = {
  retroativo_id: string;
  beneficio_nome: string;
  operadora: string;
  competencia_origem_ano: number;
  competencia_origem_mes: number;
  valor: number;
};

type BreakdownBeneficios = {
  mensalidade: number;
  total: number;
  retros: RetroBreakdownItem[];
};

type LinhaEdit = {
  key: string;
  empresa_id: string;
  regional_id: string;
  percentual: string;
};

type AjusteEdit = {
  key: string;
  tipo: FolhaPagamentoAjusteTipo;
  descricao: string;
  valor: string; // valor em texto (pt-BR aceito via valorDaFolhaParaNumero)
};

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

/** Converte um valor digitado em pt-BR ("500,00" ou "500.00") pra number. */
function parseValorPtBr(v: string): number {
  const t = String(v ?? "").trim();
  if (!t) return 0;
  const norm = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t;
  const n = Number(norm);
  return Number.isFinite(n) ? n : 0;
}

export function EditarLinhaFolhaDrawer({
  linha,
  empresas,
  regionais,
  podeEditar,
  beneficiosAplicado,
  open,
  onOpenChange,
}: {
  linha: FolhaLinha;
  empresas: Pick<Empresa, "id" | "nome_fantasia">[];
  regionais: { id: string; nome: string; empresa_id: string }[];
  podeEditar: boolean;
  beneficiosAplicado: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);
  const [alocacoes, setAlocacoes] = React.useState<LinhaEdit[]>([]);
  const [ajustes, setAjustes] = React.useState<AjusteEdit[]>([]);
  const [base, setBase] = React.useState<string>("0.00");

  const edicaoBloqueadaPorBeneficios =
    beneficiosAplicado && linha.origem === "california";

  const linhaEditavelPorStatus =
    linha.status === "rascunho" || linha.status === "pendente_correcao";

  // Edição do "Valor da folha" (a base) e das alocações: bloqueada quando
  // benefícios já foram aplicados — mexer no salario_base diretamente
  // quebraria o desaplicar (migration 20261127800001 reverte desconto_beneficios
  // em cima de salario_base).
  const modoEdicaoBase =
    podeEditar && linhaEditavelPorStatus && !edicaoBloqueadaPorBeneficios;

  // Ajustes avulsos são independentes de benefícios: o desaplicar só soma
  // de volta o desconto_beneficios no salario_base e NÃO toca a tabela
  // folhas_pagamento_ajustes, então o delta dos ajustes sobrevive. Por isso
  // aqui a Kika pode adicionar/remover ajustes mesmo com benefícios aplicados.
  const modoEdicaoAjustes = podeEditar && linhaEditavelPorStatus;

  // modoEdicao "geral" = é pra mostrar botões de salvar/enviar? Sim quando
  // qualquer bloco é editável.
  const modoEdicao = modoEdicaoBase || modoEdicaoAjustes;

  // Reconstrói a "base pré-ajustes" a partir do salario_base armazenado:
  //   base = salario_base + Σ descontos − Σ acréscimos
  // (reverte a aritmética que a server action aplica no save).
  React.useEffect(() => {
    if (!open) return;
    setError(null);
    const liquido = Number(linha.salario_base);
    const somaDesc = linha.ajustes
      .filter((a) => a.tipo === "desconto")
      .reduce((acc, a) => acc + Number(a.valor), 0);
    const somaAcr = linha.ajustes
      .filter((a) => a.tipo === "acrescimo")
      .reduce((acc, a) => acc + Number(a.valor), 0);
    const baseReconstruida = liquido + somaDesc - somaAcr;
    setBase((Math.round(baseReconstruida * 100) / 100).toFixed(2));
    setAlocacoes(
      linha.alocacoes.map((a, i) => ({
        key: `${a.id}-${i}`,
        empresa_id: a.empresa_id,
        regional_id: a.regional_id,
        percentual: String(a.percentual),
      })),
    );
    setAjustes(
      linha.ajustes.map((a, i) => ({
        key: `${a.id}-${i}`,
        tipo: a.tipo,
        descricao: a.descricao,
        valor: a.valor,
      })),
    );
  }, [open, linha]);

  const soma = alocacoes.reduce(
    (acc, a) => acc + (Number(String(a.percentual).replace(",", ".")) || 0),
    0,
  );
  const somaOk = Math.abs(soma - 100) < 0.01;

  const baseNumero = parseValorPtBr(base);
  const somaDescontos = ajustes
    .filter((a) => a.tipo === "desconto")
    .reduce((acc, a) => acc + parseValorPtBr(a.valor), 0);
  const somaAcrescimos = ajustes
    .filter((a) => a.tipo === "acrescimo")
    .reduce((acc, a) => acc + parseValorPtBr(a.valor), 0);
  const liquidoCalculado = baseNumero - somaDescontos + somaAcrescimos;

  function atualizarAlocacao(index: number, patch: Partial<LinhaEdit>) {
    setAlocacoes((prev) =>
      prev.map((a, i) => (i === index ? { ...a, ...patch } : a)),
    );
  }

  function adicionarAlocacao() {
    setAlocacoes((prev) => [
      ...prev,
      {
        key: `new-${Date.now()}`,
        empresa_id: "",
        regional_id: "",
        percentual: "",
      },
    ]);
  }

  function removerAlocacao(index: number) {
    setAlocacoes((prev) => prev.filter((_, i) => i !== index));
  }

  function atualizarAjuste(index: number, patch: Partial<AjusteEdit>) {
    setAjustes((prev) =>
      prev.map((a, i) => (i === index ? { ...a, ...patch } : a)),
    );
  }

  function adicionarAjuste(tipo: FolhaPagamentoAjusteTipo) {
    setAjustes((prev) => [
      ...prev,
      {
        key: `new-${Date.now()}`,
        tipo,
        descricao: "",
        valor: "",
      },
    ]);
  }

  function removerAjuste(index: number) {
    setAjustes((prev) => prev.filter((_, i) => i !== index));
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    if (!modoEdicao) return;

    if (baseNumero <= 0) {
      setError("Informe o valor da folha.");
      return;
    }
    if (!somaOk) {
      setError(
        `Soma dos percentuais da alocação precisa dar 100 (atual: ${soma.toFixed(
          2,
        )}).`,
      );
      return;
    }
    if (alocacoes.some((a) => !a.empresa_id || !a.regional_id)) {
      setError("Toda alocação precisa de empresa e regional.");
      return;
    }
    for (const a of ajustes) {
      if (!a.descricao.trim()) {
        setError("Todo ajuste precisa de descrição.");
        return;
      }
      if (parseValorPtBr(a.valor) <= 0) {
        setError("Valor de ajuste precisa ser maior que zero.");
        return;
      }
    }
    if (liquidoCalculado <= 0) {
      setError(
        "Líquido final ficou zero ou negativo. Revise base e ajustes.",
      );
      return;
    }

    // A server action faz: salario_base ← (base − Σ desc + Σ acr).
    // Aqui mandamos os componentes separados — o cálculo final mora no banco.
    const payload = {
      salario_base: base,
      alocacoes: alocacoes.map((a) => ({
        empresa_id: a.empresa_id,
        regional_id: a.regional_id,
        percentual: (
          Math.round(Number(String(a.percentual).replace(",", ".")) * 100) /
          100
        ).toFixed(2),
      })),
      ajustes: ajustes.map((a) => ({
        tipo: a.tipo,
        descricao: a.descricao.trim(),
        valor: a.valor,
      })),
    };

    startTransition(async () => {
      const res = await editarLinhaFolhaRh(linha.id, payload);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="grid max-w-3xl grid-rows-[auto_1fr_auto] gap-0 p-0 h-[85vh] max-h-[85vh] overflow-hidden"
      >
        <DialogHeader className="border-b border-border p-6">
          <DialogTitle className="uppercase">{linha.colaborador.nome}</DialogTitle>
          <DialogDescription>
            {linha.colaborador.funcao}
            {linha.colaborador.nivel_codigo
              ? ` · Nível ${linha.colaborador.nivel_codigo}`
              : ""}{" "}
            · Status atual:{" "}
            <span className="font-semibold text-foreground">
              {folhaLinhaStatusLabel(linha.status)}
            </span>
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleSubmit}
          className="grid grid-rows-[1fr_auto] overflow-hidden"
        >
          <div className="overflow-y-auto p-6 space-y-5">
            {linha.status === "pendente_correcao" && linha.motivo_pendencia && (
              <div className="flex items-start gap-2 rounded-lg border border-california-red/30 bg-california-red/5 p-3 text-sm text-california-red">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                <div>
                  <p className="font-semibold">Motivo da pendência</p>
                  <p>{linha.motivo_pendencia}</p>
                </div>
              </div>
            )}

            {edicaoBloqueadaPorBeneficios && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                <span>
                  Benefícios aplicados nesta competência. <strong>Valor da
                  folha e alocações</strong> ficam travados até você desaplicar
                  no card da folha PJ. <strong>Ajustes avulsos (desconto /
                  acréscimo) continuam editáveis.</strong>
                </span>
              </div>
            )}
            {!modoEdicao && !edicaoBloqueadaPorBeneficios && (
              <div className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                Esta linha está em{" "}
                <strong>{folhaLinhaStatusLabel(linha.status)}</strong> e não
                pode ser editada pelo RH agora.
              </div>
            )}

            <CalculoBreakdown
              linha={linha}
              base={baseNumero}
              ajustes={ajustes}
              liquidoCalculado={liquidoCalculado}
            />

            <DocumentosAnexados anexos={linha.nf_anexos} />

            <div className="grid gap-5 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="salario_base">Valor da folha</Label>
                <MoedaInput
                  key={linha.id + linha.salario_base}
                  id="salario_base"
                  name="salario_base"
                  defaultValue={base}
                  disabled={!modoEdicaoBase}
                  onCentavosChange={(c) => {
                    const n = c ? Number(c) / 100 : 0;
                    setBase(n.toFixed(2));
                  }}
                />
                <p className="text-xs text-muted-foreground">
                  Base deste mês, antes dos ajustes abaixo. O líquido final
                  enviado ao financeiro considera descontos e acréscimos.
                </p>
              </div>

              <div className="space-y-2">
                <Label>Líquido a pagar</Label>
                <div className="flex h-10 items-center rounded-md border border-border bg-muted/30 px-3 font-mono text-base font-bold">
                  {brl.format(Math.max(0, liquidoCalculado))}
                </div>
                <p className="text-xs text-muted-foreground">
                  Valor exato que vai pro financeiro nesta folha.
                </p>
              </div>
            </div>

            <AjustesSecao
              ajustes={ajustes}
              modoEdicao={modoEdicaoAjustes}
              onAtualizar={atualizarAjuste}
              onRemover={removerAjuste}
              onAdicionar={adicionarAjuste}
            />

            <div className="space-y-2">
              <Label>Alocação da folha</Label>
              <div className="space-y-2">
                {alocacoes.map((a, i) => {
                  const regionaisDaEmpresa = regionais
                    .filter((r) => r.empresa_id === a.empresa_id)
                    .sort((x, y) => x.nome.localeCompare(y.nome, "pt-BR"));
                  return (
                    <div
                      key={a.key}
                      className="grid gap-2 rounded-lg border border-border p-3 md:grid-cols-[1fr_1fr_120px_auto]"
                    >
                      <Select
                        value={a.empresa_id}
                        onValueChange={(v) =>
                          atualizarAlocacao(i, {
                            empresa_id: v,
                            regional_id: "",
                          })
                        }
                        disabled={!modoEdicaoBase}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Empresa" />
                        </SelectTrigger>
                        <SelectContent>
                          {empresas.map((e) => (
                            <SelectItem key={e.id} value={e.id}>
                              {e.nome_fantasia}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Select
                        value={a.regional_id}
                        onValueChange={(v) =>
                          atualizarAlocacao(i, { regional_id: v })
                        }
                        disabled={!modoEdicaoBase || !a.empresa_id}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Regional" />
                        </SelectTrigger>
                        <SelectContent>
                          {regionaisDaEmpresa.map((r) => (
                            <SelectItem key={r.id} value={r.id}>
                              {r.nome}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <div className="relative">
                        <Input
                          value={a.percentual}
                          onChange={(e) =>
                            atualizarAlocacao(i, {
                              percentual: e.target.value,
                            })
                          }
                          disabled={!modoEdicaoBase}
                          placeholder="0,00"
                          className="pr-7"
                          inputMode="decimal"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                          %
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => removerAlocacao(i)}
                        disabled={!modoEdicaoBase || alocacoes.length === 1}
                        className="rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-california-red transition-colors disabled:opacity-30"
                        title="Remover"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
              {modoEdicaoBase && (
                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={adicionarAlocacao}
                    className="text-xs font-medium text-california-red hover:underline"
                  >
                    + Adicionar alocação
                  </button>
                  <p
                    className={`text-xs font-medium ${
                      somaOk ? "text-emerald-600" : "text-california-red"
                    }`}
                  >
                    Soma: {soma.toFixed(2)}%
                  </p>
                </div>
              )}
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-california-red/20 bg-california-red/5 px-3 py-2 text-xs text-california-red">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-border p-4">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="rounded-lg px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-muted transition-colors"
            >
              {modoEdicao ? "Cancelar" : "Fechar"}
            </button>
            {modoEdicao && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    startTransition(async () => {
                      const res = await enviarLinhaFolha(linha.id);
                      if (!res.ok) {
                        setError(res.message);
                        return;
                      }
                      onOpenChange(false);
                      router.refresh();
                    });
                  }}
                  disabled={pending}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600 bg-white px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 transition-colors"
                >
                  Enviar pro financeiro
                </button>
                <button
                  type="submit"
                  disabled={pending || !somaOk}
                  className="rounded-lg bg-california-red px-4 py-2 text-sm font-medium text-white hover:bg-california-red/90 disabled:opacity-50 transition-colors"
                >
                  {pending ? "Salvando..." : "Salvar"}
                </button>
              </div>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AjustesSecao({
  ajustes,
  modoEdicao,
  onAtualizar,
  onRemover,
  onAdicionar,
}: {
  ajustes: AjusteEdit[];
  modoEdicao: boolean;
  onAtualizar: (index: number, patch: Partial<AjusteEdit>) => void;
  onRemover: (index: number) => void;
  onAdicionar: (tipo: FolhaPagamentoAjusteTipo) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label>Ajustes desta folha</Label>
        <p className="text-xs text-muted-foreground">
          Empréstimo, bônus pontual, ressarcimento etc.
        </p>
      </div>

      {ajustes.length === 0 && (
        <div className="rounded-lg border border-dashed border-border bg-muted/20 px-3 py-4 text-center text-xs text-muted-foreground">
          Nenhum ajuste aplicado nesta folha.
        </div>
      )}

      {ajustes.map((a, i) => {
        const isDesconto = a.tipo === "desconto";
        return (
          <div
            key={a.key}
            className={`grid gap-2 rounded-lg border p-3 md:grid-cols-[110px_1fr_140px_auto] ${
              isDesconto
                ? "border-california-red/20 bg-california-red/5"
                : "border-emerald-200 bg-emerald-50/40"
            }`}
          >
            <Select
              value={a.tipo}
              onValueChange={(v) =>
                onAtualizar(i, { tipo: v as FolhaPagamentoAjusteTipo })
              }
              disabled={!modoEdicao}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="desconto">Desconto</SelectItem>
                <SelectItem value="acrescimo">Acréscimo</SelectItem>
              </SelectContent>
            </Select>
            <Input
              value={a.descricao}
              onChange={(e) =>
                onAtualizar(i, { descricao: e.target.value })
              }
              disabled={!modoEdicao}
              placeholder="Descrição (ex: Parcela empréstimo 6/6)"
              maxLength={200}
            />
            <MoedaInput
              key={a.key}
              defaultValue={a.valor}
              disabled={!modoEdicao}
              onCentavosChange={(c) => {
                const n = c ? Number(c) / 100 : 0;
                onAtualizar(i, { valor: n.toFixed(2) });
              }}
            />
            <button
              type="button"
              onClick={() => onRemover(i)}
              disabled={!modoEdicao}
              className="rounded-md p-2 text-muted-foreground hover:bg-white hover:text-california-red transition-colors disabled:opacity-30"
              title="Remover ajuste"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}

      {modoEdicao && (
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => onAdicionar("desconto")}
            className="inline-flex items-center gap-1 rounded-lg border border-california-red/30 px-3 py-1.5 text-xs font-medium text-california-red hover:bg-california-red/5 transition-colors"
          >
            <Minus className="h-3 w-3" />
            Desconto
          </button>
          <button
            type="button"
            onClick={() => onAdicionar("acrescimo")}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50 transition-colors"
          >
            <Plus className="h-3 w-3" />
            Acréscimo
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Bloco visual de breakdown do cálculo da linha. Compõe:
 *   Contratual → Férias (pró-rata) → Benefícios → Base → Ajustes → Líquido
 *
 * Os dois primeiros blocos (férias + benefícios) são a parte histórica e só
 * aparecem quando têm valor. Depois entra a "Base deste mês" (o input que a
 * Kika controla) e, em cima dela, os ajustes AD-HOC adicionados nesta
 * folha — cada um como uma linha própria, pra deixar o rastro visível.
 */
function CalculoBreakdown({
  linha,
  base,
  ajustes,
  liquidoCalculado,
}: {
  linha: FolhaLinha;
  base: number;
  ajustes: AjusteEdit[];
  liquidoCalculado: number;
}) {
  // Breakdown histórico (férias/benefícios) é só PJ. CLT vem líquido da
  // contabilidade — não compõe cálculo visível.
  const mostraBlocoContabil = linha.origem === "california";

  const desconto = Number(linha.desconto_beneficios);

  // Carrega breakdown mensalidade+retros só se há desconto_beneficios > 0.
  const [breakdown, setBreakdown] = React.useState<BreakdownBeneficios | null>(null);
  React.useEffect(() => {
    if (desconto <= 0 || !mostraBlocoContabil) {
      setBreakdown(null);
      return;
    }
    let cancelado = false;
    obterBreakdownDescontoBeneficiosAction(linha.id).then((res) => {
      if (cancelado) return;
      if (res.ok) {
        setBreakdown({ mensalidade: res.mensalidade, total: res.total, retros: res.retros });
      }
    });
    return () => {
      cancelado = true;
    };
  }, [linha.id, desconto, mostraBlocoContabil]);

  const temRetros = (breakdown?.retros?.length ?? 0) > 0;
  const diasFerias = linha.dias_ferias_mes;
  const diasTrabalhados = linha.dias_trabalhados_mes;
  const contratual = linha.salario_contratual;

  const temDesconto = desconto > 0;
  const temFerias = diasFerias > 0;
  const temProRataAdmissao = diasTrabalhados < 30 && diasTrabalhados > 0;

  const brutoMes = base + desconto; // antes do desconto de benefícios
  const diario = contratual !== null ? contratual / 30 : null;

  // Pro-rata de admissão: dias "perdidos" (30 - trabalhados) × diário
  const diasPerdidosAdmissao = temProRataAdmissao ? 30 - diasTrabalhados : 0;
  const descontoAdmissao =
    temProRataAdmissao && diario !== null
      ? diasPerdidosAdmissao * diario
      : 0;
  const brutoPosAdmissao =
    contratual !== null ? contratual - descontoAdmissao : brutoMes;

  const temBreakdownFerias =
    temFerias && contratual !== null && brutoPosAdmissao > brutoMes;
  const descontoFerias = temBreakdownFerias
    ? brutoPosAdmissao - brutoMes
    : 0;

  const temAjustes = ajustes.length > 0;
  const temBlocoHistorico =
    mostraBlocoContabil && (temDesconto || temFerias || temProRataAdmissao);

  if (!temBlocoHistorico && !temAjustes) {
    return null;
  }

  return (
    <div className="rounded-xl border border-border bg-muted/20 p-4">
      <div className="flex items-center gap-2 mb-3">
        <Calculator className="h-4 w-4 text-muted-foreground" />
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Cálculo do mês
        </h3>
      </div>

      {temBlocoHistorico && contratual !== null && (
        <div className="grid grid-cols-2 gap-3 text-xs mb-3 pb-3 border-b border-border">
          <div>
            <p className="text-muted-foreground">Salário contratual</p>
            <p className="font-mono font-semibold text-sm mt-0.5">
              {brl.format(contratual)}
            </p>
          </div>
          {diario !== null && (temBreakdownFerias || temProRataAdmissao) && (
            <div>
              <p className="text-muted-foreground">Diário (/ 30)</p>
              <p className="font-mono font-semibold text-sm mt-0.5">
                {brl.format(diario)}
              </p>
            </div>
          )}
        </div>
      )}

      {temBlocoHistorico && (
        <div className="space-y-1.5 text-sm">
          {temProRataAdmissao && (
            <>
              <LinhaCalculo
                label={`Admissão/saída (${diasPerdidosAdmissao} dia${diasPerdidosAdmissao === 1 ? "" : "s"} fora × diário)`}
                valor={-descontoAdmissao}
                cor="amber"
              />
            </>
          )}
          {temBreakdownFerias && (
            <LinhaCalculo
              label={`Férias (${diasFerias} dia${diasFerias === 1 ? "" : "s"} × diário)`}
              valor={-descontoFerias}
              cor="amber"
            />
          )}
          <LinhaCalculo
            label={
              temBreakdownFerias || temProRataAdmissao
                ? "Bruto do mês"
                : "Bruto"
            }
            valor={brutoMes}
            sutil
          />
          {temDesconto && !temRetros && (
            <LinhaCalculo
              label="Benefícios (operadora)"
              valor={-desconto}
              cor="vermelho"
            />
          )}
          {temDesconto && temRetros && breakdown && (
            <>
              <LinhaCalculo
                label="Benefícios (mensalidade)"
                valor={-breakdown.mensalidade}
                cor="vermelho"
              />
              {breakdown.retros.map((r) => (
                <LinhaCalculo
                  key={r.retroativo_id}
                  label={`Retro ${r.operadora}${r.beneficio_nome && r.beneficio_nome !== r.operadora ? ` · ${r.beneficio_nome}` : ""} · ref. ${NOMES_MES_CURTO[r.competencia_origem_mes - 1]}/${String(r.competencia_origem_ano).slice(-2)}`}
                  valor={-r.valor}
                  cor="vermelho"
                />
              ))}
            </>
          )}
        </div>
      )}

      {temBlocoHistorico && (
        <div className="mt-3 pt-3 border-t border-dashed border-border">
          <LinhaCalculo label="Base deste mês" valor={base} sutil />
        </div>
      )}

      {temAjustes && (
        <div
          className={
            temBlocoHistorico
              ? "mt-2 space-y-1.5 text-sm"
              : "space-y-1.5 text-sm"
          }
        >
          {ajustes.map((a, i) => {
            const v = parseValorPtBr(a.valor);
            const sinal = a.tipo === "desconto" ? -1 : 1;
            const rotulo = (a.descricao || "Ajuste").trim();
            return (
              <LinhaCalculo
                key={a.key + i}
                label={rotulo}
                valor={sinal * v}
                cor={a.tipo === "desconto" ? "vermelho" : "verde"}
              />
            );
          })}
        </div>
      )}

      <div className="mt-3 pt-3 border-t border-border flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-foreground">
          Líquido a pagar
        </span>
        <span className="font-mono text-lg font-bold text-foreground">
          {brl.format(Math.max(0, liquidoCalculado))}
        </span>
      </div>
    </div>
  );
}

function LinhaCalculo({
  label,
  valor,
  cor,
  sutil,
}: {
  label: string;
  valor: number;
  cor?: "vermelho" | "amber" | "verde";
  sutil?: boolean;
}) {
  const corTexto =
    cor === "vermelho"
      ? "text-california-red"
      : cor === "amber"
        ? "text-amber-700"
        : cor === "verde"
          ? "text-emerald-700"
          : sutil
            ? "text-muted-foreground"
            : "text-foreground";
  const sinal = valor < 0 ? "−" : valor > 0 && cor === "verde" ? "+" : "";
  const abs = Math.abs(valor);
  return (
    <div className="flex items-center justify-between gap-3">
      <span className={sutil ? "text-foreground/70" : "text-foreground/80"}>
        {label}
      </span>
      <span className={`font-mono font-semibold ${corTexto}`}>
        {sinal}
        {brl.format(abs)}
      </span>
    </div>
  );
}

/**
 * Bloco de documentos NF/recibo anexados pra essa competência.
 * Lista cada anexo com nome, tamanho e botão de baixar (abre URL assinada
 * em nova aba). Oculto quando não há anexo.
 */
function DocumentosAnexados({
  anexos,
}: {
  anexos: FolhaLinha["nf_anexos"];
}) {
  if (!anexos || anexos.length === 0) return null;

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-center gap-2 mb-3">
        <FileText className="h-4 w-4 text-muted-foreground" />
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Documentos anexados ({anexos.length})
        </h3>
      </div>
      <div className="space-y-2">
        {anexos.map((a) => (
          <LinhaAnexo key={a.id} anexo={a} />
        ))}
      </div>
    </div>
  );
}

function LinhaAnexo({
  anexo,
}: {
  anexo: FolhaLinha["nf_anexos"][number];
}) {
  const [baixando, startBaixar] = React.useTransition();
  const [erro, setErro] = React.useState<string | null>(null);

  function handleBaixar() {
    setErro(null);
    startBaixar(async () => {
      const r = await baixarNfColaborador(anexo.id);
      if (!r.ok) {
        setErro(r.message);
        return;
      }
      window.open(r.url, "_blank", "noopener,noreferrer");
    });
  }

  const tamanhoKb =
    anexo.arquivo_tamanho_bytes != null
      ? `${(anexo.arquivo_tamanho_bytes / 1024).toFixed(0)} KB`
      : null;
  const dataUpload = new Date(anexo.uploaded_at).toLocaleDateString("pt-BR");

  return (
    <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/20 px-3 py-2">
      <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium" title={anexo.arquivo_nome}>
          {anexo.arquivo_nome}
        </p>
        <p className="text-[11px] text-muted-foreground">
          Anexado em {dataUpload}
          {tamanhoKb ? ` · ${tamanhoKb}` : ""}
        </p>
      </div>
      <button
        type="button"
        onClick={handleBaixar}
        disabled={baixando}
        className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium hover:bg-muted disabled:opacity-50 shrink-0"
      >
        {baixando ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Download className="h-3.5 w-3.5" />
        )}
        {baixando ? "Baixando..." : "Baixar"}
      </button>
      {erro && (
        <span className="text-[11px] text-california-red" title={erro}>
          Erro
        </span>
      )}
    </div>
  );
}
