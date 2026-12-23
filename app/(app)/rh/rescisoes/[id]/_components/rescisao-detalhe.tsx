"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Loader2,
  Upload,
  Send,
  RefreshCw,
  AlertCircle,
  FileText,
  Receipt,
  Info,
  Download,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  causaAfastamentoLabel,
  diasAvisoLegal,
  rescisaoStatusLabel,
  regrasPorCausa,
  tipoAvisoPrevioLabel,
  tipoContratacaoLabel,
  type CausaAfastamento,
  type NfAnexoDoLancamento,
  type RescisaoStatus,
  type TipoAvisoPrevio,
  type TipoContratacao,
} from "@/lib/types";
import {
  atualizarAjusteRescisao,
  atualizarCausaAvisoRescisao,
  atualizarDescontosRescisao,
  recalcularRescisao,
  enviarRescisaoAoFinanceiro,
} from "../../actions";
import {
  anexarTermoQuitacao,
  removerTermoQuitacao,
  baixarTermoQuitacao,
} from "@/lib/rescisao/termo-quitacao-actions";
import {
  anexarGuiaEncargos,
  removerGuiaEncargos,
  baixarGuiaEncargos,
} from "@/lib/rescisao/guia-encargos-actions";
import { ArquivosDaNf, useEnvioDeNfs } from "@/components/nf/arquivos-da-nf";
import { CardAnexo, type AnexoInfo } from "./card-anexo";

export type Rescisao = {
  id: string;
  status: RescisaoStatus;
  data_rescisao: string;
  causa_afastamento: CausaAfastamento | null;
  tipo_aviso_previo: TipoAvisoPrevio | null;
  dias_aviso_previo: number | null;
  dias_aviso_cumpridos: number | null;
  data_inicio_aviso_previo: string | null;
  salario_vigente: number | null;
  saldo_salario_dias: number | null;
  saldo_salario_valor: number | null;
  avos_ferias: number | null;
  valor_ferias: number | null;
  valor_um_terco_ferias: number | null;
  avos_decimo: number | null;
  valor_decimo_terceiro: number | null;
  valor_aviso_indenizado: number | null;
  avos_ferias_aviso: number | null;
  valor_ferias_sobre_aviso: number | null;
  valor_aviso_reavido: number | null;
  desconto_adiantamento_13: number | null;
  desconto_inss: number | null;
  desconto_inss_decimo: number | null;
  desconto_irrf: number | null;
  total_descontos: number | null;
  ajuste_valor: number;
  ajuste_motivo: string | null;
  total_bruto: number | null;
  total_liquido: number | null;
  enviada_em: string | null;
  paga_em: string | null;
  distrato: AnexoInfo;
  distrato_pagina2: AnexoInfo;
  guia_encargos: AnexoInfo;
  nfs: NfDaRescisao[];
  colaborador: {
    id: string;
    nome: string;
    cpf: string | null;
    tipo_contratacao: TipoContratacao;
    data_admissao: string;
  };
};

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const CAUSAS: CausaAfastamento[] = [
  "sem_justa_causa",
  "rescisao_indireta",
  "pedido_demissao",
  "acordo_mutuo",
  "justa_causa",
  "fim_contrato_exp",
  "morte",
];

const TIPOS_AVISO: TipoAvisoPrevio[] = [
  "indenizado",
  "trabalhado",
  "dispensado",
  "nao_aplicavel",
];

export function RescisaoDetalhe({ rescisao }: { rescisao: Rescisao }) {
  const router = useRouter();
  const [salvando, startSalvar] = React.useTransition();
  const [salvandoCausa, startSalvarCausa] = React.useTransition();
  const [salvandoDescontos, startSalvarDescontos] = React.useTransition();
  const [recalculando, startRecalcular] = React.useTransition();
  const [enviando, startEnviar] = React.useTransition();
  const [erro, setErro] = React.useState<string | null>(null);

  // Causa + aviso prévio
  const [causa, setCausa] = React.useState<CausaAfastamento | "">(
    rescisao.causa_afastamento ?? "",
  );
  const diasLegaisDefault = diasAvisoLegal(
    rescisao.colaborador.data_admissao,
    rescisao.data_rescisao,
  );
  const [tipoAviso, setTipoAviso] = React.useState<TipoAvisoPrevio | "">(
    rescisao.tipo_aviso_previo ?? "",
  );
  const [diasAviso, setDiasAviso] = React.useState<string>(
    (rescisao.dias_aviso_previo ?? diasLegaisDefault).toString(),
  );
  const [diasCumpridos, setDiasCumpridos] = React.useState<string>(
    rescisao.dias_aviso_cumpridos != null
      ? rescisao.dias_aviso_cumpridos.toString()
      : "",
  );

  // Ajuste manual (desconto)
  const [ajusteValor, setAjusteValor] = React.useState(
    rescisao.ajuste_valor > 0 ? rescisao.ajuste_valor.toFixed(2) : "",
  );
  const [ajusteMotivo, setAjusteMotivo] = React.useState(
    rescisao.ajuste_motivo ?? "",
  );

  // Deduções fiscais editáveis (defaults vêm do cálculo automático).
  // Financeiro ajusta se o TRCT do escritório divergir da tabela padrão.
  const [adiant13, setAdiant13] = React.useState(
    (rescisao.desconto_adiantamento_13 ?? 0).toFixed(2),
  );
  const [inssSaldo, setInssSaldo] = React.useState(
    (rescisao.desconto_inss ?? 0).toFixed(2),
  );
  const [inssDecimo, setInssDecimo] = React.useState(
    (rescisao.desconto_inss_decimo ?? 0).toFixed(2),
  );
  const [irrf, setIrrf] = React.useState(
    (rescisao.desconto_irrf ?? 0).toFixed(2),
  );

  // Ressincroniza os inputs quando a rescisão é recalculada (mudar
  // causa, clicar Recalcular, etc.) — senão o usuário vê valor antigo.
  React.useEffect(() => {
    setAdiant13((rescisao.desconto_adiantamento_13 ?? 0).toFixed(2));
    setInssSaldo((rescisao.desconto_inss ?? 0).toFixed(2));
    setInssDecimo((rescisao.desconto_inss_decimo ?? 0).toFixed(2));
    setIrrf((rescisao.desconto_irrf ?? 0).toFixed(2));
  }, [
    rescisao.desconto_adiantamento_13,
    rescisao.desconto_inss,
    rescisao.desconto_inss_decimo,
    rescisao.desconto_irrf,
  ]);

  const toNum = (s: string): number => {
    const n = Number(s.replace(",", "."));
    return Number.isFinite(n) ? n : 0;
  };
  const adiant13Num = toNum(adiant13);
  const inssSaldoNum = toNum(inssSaldo);
  const inssDecimoNum = toNum(inssDecimo);
  const irrfNum = toNum(irrf);
  const avisoReavidoPersistido = rescisao.valor_aviso_reavido ?? 0;
  const totalDescontosDigitado =
    Math.round(
      (adiant13Num +
        inssSaldoNum +
        inssDecimoNum +
        irrfNum +
        avisoReavidoPersistido) *
        100,
    ) / 100;

  const podeEditar = rescisao.status === "rascunho";
  const podeAnexar =
    rescisao.status === "rascunho" ||
    rescisao.status === "enviada_financeiro";
  const tipo = rescisao.colaborador.tipo_contratacao;
  const fluxoTermoDuasPaginas = tipo === "clt" || tipo === "estagio";
  const podeGerarDistrato =
    !fluxoTermoDuasPaginas &&
    rescisao.status !== "cancelada" &&
    rescisao.salario_vigente != null;
  const temSnapshot = rescisao.salario_vigente != null;
  const temCausa = !!rescisao.causa_afastamento;

  // Regras da causa escolhida (não da salva) controlam a UI em tempo real.
  const causaEscolhida = (causa || null) as CausaAfastamento | null;
  const regrasEscolhidas = causaEscolhida ? regrasPorCausa(causaEscolhida) : null;
  const avisoReavidoPermitido = !!regrasEscolhidas?.avisoReavido;
  const avisoPermitido =
    !!regrasEscolhidas?.aviso || avisoReavidoPermitido;
  const mostraDiasAviso =
    tipoAviso === "indenizado" ||
    (avisoReavidoPermitido && tipoAviso === "trabalhado");
  const mostraDiasCumpridos =
    avisoReavidoPermitido && tipoAviso === "trabalhado";

  const ajusteNum = Number(ajusteValor.replace(",", ".") || "0");
  const liquidoCalc =
    (rescisao.total_bruto ?? 0) -
    totalDescontosDigitado -
    (Number.isFinite(ajusteNum) ? ajusteNum : 0);

  const descontosMudaram =
    Math.abs(adiant13Num - (rescisao.desconto_adiantamento_13 ?? 0)) > 0.005 ||
    Math.abs(inssSaldoNum - (rescisao.desconto_inss ?? 0)) > 0.005 ||
    Math.abs(inssDecimoNum - (rescisao.desconto_inss_decimo ?? 0)) > 0.005 ||
    Math.abs(irrfNum - (rescisao.desconto_irrf ?? 0)) > 0.005;

  const temDistrato = !!rescisao.distrato;
  const temDistratoP2 = !!rescisao.distrato_pagina2;
  const temGuia = !!rescisao.guia_encargos;
  const temNf = rescisao.nfs.length > 0;
  const documentosOk = fluxoTermoDuasPaginas
    ? temDistrato && temDistratoP2 && temGuia
    : temDistrato && temNf;
  const prontoPraEnviar =
    temSnapshot && temCausa && liquidoCalc > 0 && documentosOk;

  function salvarCausaAviso() {
    if (!causa) {
      setErro("Selecione a causa do afastamento.");
      return;
    }
    if (!tipoAviso) {
      setErro("Selecione o tipo de aviso prévio.");
      return;
    }
    const dias = Number(diasAviso) || 0;
    const cumpridos = mostraDiasCumpridos
      ? Math.max(0, Number(diasCumpridos) || 0)
      : null;
    if (mostraDiasCumpridos && cumpridos !== null && cumpridos > dias) {
      setErro("Dias cumpridos não pode ser maior que dias devidos.");
      return;
    }
    setErro(null);
    startSalvarCausa(async () => {
      const r = await atualizarCausaAvisoRescisao({
        rescisao_id: rescisao.id,
        causa_afastamento: causa as CausaAfastamento,
        tipo_aviso_previo: tipoAviso as TipoAvisoPrevio,
        dias_aviso_previo: dias,
        dias_aviso_cumpridos: cumpridos,
      });
      if (!r.ok) {
        setErro(r.message);
        return;
      }
      router.refresh();
    });
  }

  function salvarAjuste() {
    setErro(null);
    startSalvar(async () => {
      const r = await atualizarAjusteRescisao({
        rescisao_id: rescisao.id,
        ajuste_valor: Number.isFinite(ajusteNum) ? ajusteNum : 0,
        ajuste_motivo: ajusteMotivo.trim() || null,
      });
      if (!r.ok) {
        setErro(r.message);
        return;
      }
      router.refresh();
    });
  }

  function salvarDescontos() {
    setErro(null);
    startSalvarDescontos(async () => {
      const r = await atualizarDescontosRescisao({
        rescisao_id: rescisao.id,
        desconto_adiantamento_13: adiant13Num,
        desconto_inss: inssSaldoNum,
        desconto_inss_decimo: inssDecimoNum,
        desconto_irrf: irrfNum,
      });
      if (!r.ok) {
        setErro(r.message);
        return;
      }
      router.refresh();
    });
  }

  function recalcular() {
    setErro(null);
    startRecalcular(async () => {
      const r = await recalcularRescisao(rescisao.id);
      if (!r.ok) {
        setErro(r.message);
        return;
      }
      router.refresh();
    });
  }

  function enviar() {
    setErro(null);
    const ajusteMudou =
      Number(rescisao.ajuste_valor ?? 0) !==
        (Number.isFinite(ajusteNum) ? ajusteNum : 0) ||
      (rescisao.ajuste_motivo ?? "") !== ajusteMotivo.trim();
    startEnviar(async () => {
      if (descontosMudaram) {
        const upd = await atualizarDescontosRescisao({
          rescisao_id: rescisao.id,
          desconto_adiantamento_13: adiant13Num,
          desconto_inss: inssSaldoNum,
          desconto_inss_decimo: inssDecimoNum,
          desconto_irrf: irrfNum,
        });
        if (!upd.ok) {
          setErro(upd.message);
          return;
        }
      }
      if (ajusteMudou) {
        const upd = await atualizarAjusteRescisao({
          rescisao_id: rescisao.id,
          ajuste_valor: Number.isFinite(ajusteNum) ? ajusteNum : 0,
          ajuste_motivo: ajusteMotivo.trim() || null,
        });
        if (!upd.ok) {
          setErro(upd.message);
          return;
        }
      }
      const r = await enviarRescisaoAoFinanceiro(rescisao.id);
      if (!r.ok) {
        setErro(r.message);
        return;
      }
      router.refresh();
    });
  }

  const busy =
    salvando || recalculando || enviando || salvandoCausa || salvandoDescontos;

  const avisoIndenizadoAtivo =
    rescisao.tipo_aviso_previo === "indenizado" &&
    (rescisao.valor_aviso_indenizado ?? 0) > 0;
  const temFeriasAviso = (rescisao.valor_ferias_sobre_aviso ?? 0) > 0;
  const avisoReavidoAtivo = (rescisao.valor_aviso_reavido ?? 0) > 0;
  const diasReavidos =
    avisoReavidoAtivo &&
    rescisao.dias_aviso_previo != null &&
    rescisao.dias_aviso_cumpridos != null
      ? Math.max(
          0,
          rescisao.dias_aviso_previo - rescisao.dias_aviso_cumpridos,
        )
      : 0;

  return (
    <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
      {/* COLUNA ESQUERDA — causa/aviso + verbas + deduções + ajuste */}
      <div className="space-y-5">
        <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
          <div className="flex items-center justify-between">
            <p className="text-xs uppercase tracking-wider text-muted-foreground">
              {tipoContratacaoLabel(rescisao.colaborador.tipo_contratacao)} ·
              Salário vigente
            </p>
            <StatusBadge status={rescisao.status} />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums">
            {brl.format(rescisao.salario_vigente ?? 0)}
          </p>
        </div>

        {/* Causa do afastamento e aviso prévio */}
        <div className="rounded-2xl border border-border bg-card p-5 shadow-soft space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Causa do afastamento e aviso prévio
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              A causa determina quais verbas e deduções entram no cálculo.
            </p>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <div className="md:col-span-1">
              <label className="block text-xs text-muted-foreground mb-1">
                Causa
              </label>
              <Select
                value={causa || undefined}
                onValueChange={(v) => {
                  const nova = v as CausaAfastamento;
                  setCausa(nova);
                  const regras = regrasPorCausa(nova);
                  if (regras.avisoReavido) {
                    // PD: default pra "trabalhado" se aviso não escolhido
                    // ou veio de causa sem aviso. "indenizado" é inválido
                    // aqui — forçamos sair dele.
                    if (
                      tipoAviso === "" ||
                      tipoAviso === "nao_aplicavel" ||
                      tipoAviso === "indenizado"
                    ) {
                      setTipoAviso("trabalhado");
                    }
                  } else if (!regras.aviso) {
                    setTipoAviso("nao_aplicavel");
                  } else if (
                    tipoAviso === "nao_aplicavel" ||
                    tipoAviso === ""
                  ) {
                    setTipoAviso("indenizado");
                  }
                }}
                disabled={!podeEditar || busy}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione a causa..." />
                </SelectTrigger>
                <SelectContent>
                  {CAUSAS.map((c) => (
                    <SelectItem key={c} value={c}>
                      {causaAfastamentoLabel(c)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="md:col-span-1">
              <label className="block text-xs text-muted-foreground mb-1">
                Aviso prévio
              </label>
              <Select
                value={tipoAviso || undefined}
                onValueChange={(v) => setTipoAviso(v as TipoAvisoPrevio)}
                disabled={!podeEditar || busy || !avisoPermitido}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione o tipo..." />
                </SelectTrigger>
                <SelectContent>
                  {TIPOS_AVISO.filter((t) => {
                    if (!avisoPermitido) return t === "nao_aplicavel";
                    // Em PD (avisoReavido), "indenizado" não existe —
                    // a empresa não indeniza quem pediu demissão.
                    if (avisoReavidoPermitido && t === "indenizado") return false;
                    return true;
                  }).map((t) => (
                    <SelectItem key={t} value={t}>
                      {tipoAvisoPrevioLabel(t)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="md:col-span-1">
              <label className="block text-xs text-muted-foreground mb-1">
                {avisoReavidoPermitido && tipoAviso === "trabalhado"
                  ? "Dias devidos"
                  : "Dias de aviso"}
              </label>
              <Input
                type="number"
                min="0"
                max="90"
                step="1"
                value={mostraDiasAviso ? diasAviso : ""}
                onChange={(e) => setDiasAviso(e.target.value)}
                disabled={!podeEditar || busy || !mostraDiasAviso}
                placeholder={mostraDiasAviso ? "" : "—"}
              />
              {mostraDiasAviso && (
                <p className="text-[11px] text-muted-foreground mt-1">
                  Lei 12.506: {diasLegaisDefault} dias neste contrato.
                </p>
              )}
            </div>
          </div>

          {mostraDiasCumpridos && (
            <div className="grid gap-3 md:grid-cols-3">
              <div className="md:col-span-1 md:col-start-3">
                <label className="block text-xs text-muted-foreground mb-1">
                  Dias cumpridos
                </label>
                <Input
                  type="number"
                  min="0"
                  max={diasAviso || "90"}
                  step="1"
                  value={diasCumpridos}
                  onChange={(e) => setDiasCumpridos(e.target.value)}
                  disabled={!podeEditar || busy}
                  placeholder="0"
                />
                <p className="text-[11px] text-muted-foreground mt-1">
                  Dias que o colaborador cumpriu do aviso. Se &lt; devidos,
                  entra como desconto (aviso reavido).
                </p>
              </div>
            </div>
          )}

          {podeEditar && (
            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={salvarCausaAviso}
                disabled={busy || !causa || !tipoAviso}
                className="gap-1.5"
              >
                {salvandoCausa ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
                Salvar e recalcular
              </Button>
            </div>
          )}

          {!temCausa && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                Preencha a causa e salve pra o cálculo considerar aviso
                prévio, projeção de férias e deduções (INSS, IRRF,
                adiantamento 13º). Sem isso, só as 4 verbas básicas.
              </span>
            </div>
          )}
        </div>

        {!temSnapshot ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex gap-3">
            <AlertCircle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-medium text-amber-900">
                Cálculo pendente
              </p>
              <p className="text-sm text-amber-800 mt-1">
                Esta rescisão nasceu sem salário vigente registrado. Cadastre
                o salário do colaborador e clique em Recalcular pra montar o
                cálculo.
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* VERBAS (bruto) */}
            <div className="rounded-2xl border border-border bg-card shadow-soft overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-5 py-3 text-left">Verba</th>
                    <th className="px-5 py-3 text-center">Quantidade</th>
                    <th className="px-5 py-3 text-right">Valor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  <LinhaVerba
                    rotulo="Saldo de salário"
                    qtd={`${rescisao.saldo_salario_dias ?? 0} dias`}
                    valor={rescisao.saldo_salario_valor ?? 0}
                    dica={(() => {
                      const dem = new Date(
                        rescisao.data_rescisao + "T00:00:00",
                      );
                      const diaDem = dem.getDate();
                      const desconto =
                        diaDem - (rescisao.saldo_salario_dias ?? 0);
                      return desconto > 0
                        ? `${desconto} dia(s) descontado(s) por férias no mês da rescisão`
                        : undefined;
                    })()}
                  />
                  {(rescisao.valor_ferias ?? 0) > 0 && (
                    <LinhaVerba
                      rotulo="Férias proporcionais"
                      qtd={`${rescisao.avos_ferias ?? 0} avos`}
                      valor={rescisao.valor_ferias ?? 0}
                      dica="Regra dos avos: 12 por período + proporcional do atual (≥ 15 dias)."
                    />
                  )}
                  {temFeriasAviso && (
                    <LinhaVerba
                      rotulo="Férias sobre aviso prévio"
                      qtd={`${rescisao.avos_ferias_aviso ?? 0} avo${(rescisao.avos_ferias_aviso ?? 0) === 1 ? "" : "s"}`}
                      valor={rescisao.valor_ferias_sobre_aviso ?? 0}
                      dica="Projeção do aviso indenizado nos avos de férias (verba 71 TRCT)."
                    />
                  )}
                  {tipo !== "estagio" && (rescisao.valor_um_terco_ferias ?? 0) > 0 && (
                    <LinhaVerba
                      rotulo="1/3 de férias"
                      qtd=""
                      valor={rescisao.valor_um_terco_ferias ?? 0}
                      dica={temFeriasAviso ? "Incide sobre férias proporcionais + sobre aviso." : undefined}
                    />
                  )}
                  {(rescisao.valor_decimo_terceiro ?? 0) > 0 && (
                    <LinhaVerba
                      rotulo="13º proporcional"
                      qtd={`${rescisao.avos_decimo ?? 0} meses`}
                      valor={rescisao.valor_decimo_terceiro ?? 0}
                    />
                  )}
                  {avisoIndenizadoAtivo && (
                    <LinhaVerba
                      rotulo="Aviso prévio indenizado"
                      qtd={`${rescisao.dias_aviso_previo ?? 0} dias`}
                      valor={rescisao.valor_aviso_indenizado ?? 0}
                      dica="Isento de INSS e IRRF (Lei 7.713/88)."
                    />
                  )}
                </tbody>
                <tfoot>
                  <tr className="bg-muted/30 font-medium">
                    <td className="px-5 py-3" colSpan={2}>
                      Subtotal bruto
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums">
                      {brl.format(rescisao.total_bruto ?? 0)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* DEDUÇÕES — editáveis pelo Financeiro */}
            {temCausa && (
              <div className="rounded-2xl border border-border bg-card shadow-soft overflow-hidden">
                <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/40 px-5 py-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Deduções fiscais
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Valores sugeridos pela tabela 2025. Ajuste para bater
                      com o TRCT emitido pelo escritório contábil.
                    </p>
                  </div>
                  {podeEditar && descontosMudaram && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={salvarDescontos}
                      disabled={busy}
                      className="gap-1.5 shrink-0"
                    >
                      {salvandoDescontos ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : null}
                      Salvar deduções
                    </Button>
                  )}
                </div>
                <table className="w-full text-sm">
                  <tbody className="divide-y divide-border">
                    {avisoReavidoAtivo && (
                      <LinhaDeducaoLeitura
                        rotulo="Aviso prévio reavido"
                        dica={`${diasReavidos} dia${diasReavidos === 1 ? "" : "s"} não cumprido${diasReavidos === 1 ? "" : "s"} do aviso devido. Calculado automaticamente.`}
                        valor={rescisao.valor_aviso_reavido ?? 0}
                      />
                    )}
                    <LinhaDeducaoEditavel
                      rotulo="Adiantamento 13º (1ª parcela)"
                      dica="50% do 13º proporcional, tipicamente pago em novembro."
                      value={adiant13}
                      onChange={setAdiant13}
                      disabled={!podeEditar || busy}
                    />
                    <LinhaDeducaoEditavel
                      rotulo="Previdência Social (INSS)"
                      dica="Progressivo sobre o saldo de salário."
                      value={inssSaldo}
                      onChange={setInssSaldo}
                      disabled={!podeEditar || busy}
                    />
                    <LinhaDeducaoEditavel
                      rotulo="Previdência Social sobre 13º"
                      dica="Progressivo sobre o 13º proporcional."
                      value={inssDecimo}
                      onChange={setInssDecimo}
                      disabled={!podeEditar || busy}
                    />
                    <LinhaDeducaoEditavel
                      rotulo="IRRF"
                      dica="Progressivo sobre (saldo + férias + 1/3 − INSS saldo)."
                      value={irrf}
                      onChange={setIrrf}
                      disabled={!podeEditar || busy}
                    />
                  </tbody>
                  <tfoot>
                    <tr className="bg-muted/30 font-medium">
                      <td className="px-5 py-3">Total deduções</td>
                      <td className="px-5 py-3 text-right tabular-nums">
                        − {brl.format(totalDescontosDigitado)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </>
        )}

        <div className="rounded-2xl border border-border bg-card p-5 shadow-soft space-y-3">
          <div className="flex items-center gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Ajuste manual (desconto)
            </p>
            {!podeEditar && (
              <span className="text-xs text-muted-foreground">
                · bloqueado
              </span>
            )}
          </div>
          <div className="grid gap-3 md:grid-cols-[180px_1fr]">
            <div>
              <label className="block text-xs text-muted-foreground mb-1">
                Valor a deduzir
              </label>
              <Input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                placeholder="0,00"
                value={ajusteValor}
                onChange={(e) => setAjusteValor(e.target.value)}
                disabled={!podeEditar || busy}
              />
            </div>
            <div>
              <label className="block text-xs text-muted-foreground mb-1">
                Motivo
              </label>
              <Input
                placeholder="ex: plano de saúde, TotalPass, devolução de benefício..."
                value={ajusteMotivo}
                onChange={(e) => setAjusteMotivo(e.target.value)}
                disabled={!podeEditar || busy}
                maxLength={180}
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground flex items-center gap-1.5">
            <Info className="h-3.5 w-3.5" />
            Deduções fiscais (INSS, IRRF, adiantamento 13º) ficam no bloco
            acima, uma linha por tributo. Aqui é só pra benefícios ou
            descontos extras (TotalPass, plano de saúde, etc.).
          </p>
        </div>

        <div className="rounded-2xl border border-california-red/30 bg-california-red/5 p-5">
          <div className="flex items-baseline justify-between">
            <p className="text-sm font-semibold uppercase">Total líquido</p>
            <p className="text-3xl font-bold tabular-nums text-california-red">
              {brl.format(liquidoCalc)}
            </p>
          </div>
        </div>

        {erro && (
          <div className="rounded-lg border border-california-red/30 bg-california-red/5 p-3 text-sm text-california-red flex gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            {erro}
          </div>
        )}

        {podeEditar && (
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <Button
              type="button"
              variant="outline"
              onClick={recalcular}
              disabled={busy}
              className="gap-1.5"
            >
              {recalculando ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              Recalcular
            </Button>
            <div className="flex items-center gap-2 flex-wrap">
              <Button
                type="button"
                variant="outline"
                onClick={salvarAjuste}
                disabled={busy || !temSnapshot}
              >
                {salvando ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  "Salvar rascunho"
                )}
              </Button>
              <Button
                type="button"
                onClick={enviar}
                disabled={busy || !prontoPraEnviar}
                className="gap-1.5 bg-california-red hover:bg-california-red/90"
                title={
                  !prontoPraEnviar
                    ? !temCausa
                      ? "Preencha a causa do afastamento antes de enviar"
                      : fluxoTermoDuasPaginas
                        ? "Anexe as duas páginas do termo e a guia dos encargos antes de enviar"
                        : "Anexe distrato e NF antes de enviar"
                    : undefined
                }
              >
                {enviando ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                Enviar ao financeiro
              </Button>
            </div>
          </div>
        )}

        {podeEditar && !documentosOk && (
          <p className="text-xs text-muted-foreground">
            {fluxoTermoDuasPaginas
              ? "O botão “Enviar ao financeiro” só libera com as duas páginas do termo de quitação e a guia dos encargos anexadas."
              : "O botão “Enviar ao financeiro” só libera com distrato e NF anexados — o financeiro precisa dos dois pra aprovar o pagamento."}
          </p>
        )}

        {rescisao.status === "enviada_financeiro" && (
          <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
            Enviada ao financeiro
            {rescisao.enviada_em && (
              <>
                {" "}em{" "}
                <span className="tabular-nums">
                  {formatarDataHora(rescisao.enviada_em)}
                </span>
              </>
            )}
            .
          </div>
        )}
        {rescisao.status === "paga" && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            Rescisão paga
            {rescisao.paga_em && (
              <>
                {" "}em{" "}
                <span className="tabular-nums">
                  {formatarDataHora(rescisao.paga_em)}
                </span>
              </>
            )}
            .
          </div>
        )}
        {rescisao.status === "cancelada" && (
          <div className="rounded-lg border border-muted bg-muted/30 p-3 text-sm text-muted-foreground">
            Cancelada — colaborador foi reativado antes do envio.
          </div>
        )}
      </div>

      {/* COLUNA DIREITA — anexos. Fluxo depende do tipo de contratação:
            - CLT/estágio: termo de quitação em duas páginas
            - PJ/MEI/Híbrido/Sócio: distrato + NF */}
      <div className="space-y-5">
        {fluxoTermoDuasPaginas ? (
          <>
            <CardAnexo
              titulo="Termo de Quitação"
              icone={<FileText className="h-4 w-4 text-california-red" />}
              descricao="TQRCT assinado pelas duas partes."
              anexo={rescisao.distrato}
              podeEditar={podeAnexar}
              onUpload={async (file) => {
                const fd = new FormData();
                fd.set("rescisaoId", rescisao.id);
                fd.set("pagina", "1");
                fd.set("file", file);
                return anexarTermoQuitacao(fd);
              }}
              onDownload={async () => {
                const r = await baixarTermoQuitacao({
                  rescisaoId: rescisao.id,
                  pagina: 1,
                });
                if (!r.ok) return r;
                return { ok: true, url: r.url, nome: r.arquivo_nome };
              }}
              onRemover={async () =>
                removerTermoQuitacao({ rescisaoId: rescisao.id, pagina: 1 })
              }
            />

            <CardAnexo
              titulo="Termo de Rescisão"
              icone={<FileText className="h-4 w-4 text-california-red" />}
              descricao="TRCT assinado pelas duas partes."
              anexo={rescisao.distrato_pagina2}
              podeEditar={podeAnexar}
              onUpload={async (file) => {
                const fd = new FormData();
                fd.set("rescisaoId", rescisao.id);
                fd.set("pagina", "2");
                fd.set("file", file);
                return anexarTermoQuitacao(fd);
              }}
              onDownload={async () => {
                const r = await baixarTermoQuitacao({
                  rescisaoId: rescisao.id,
                  pagina: 2,
                });
                if (!r.ok) return r;
                return { ok: true, url: r.url, nome: r.arquivo_nome };
              }}
              onRemover={async () =>
                removerTermoQuitacao({ rescisaoId: rescisao.id, pagina: 2 })
              }
            />

            <CardAnexo
              titulo="Guia dos encargos (FGTS)"
              icone={<Receipt className="h-4 w-4 text-california-red" />}
              descricao="Guia de recolhimento dos encargos emitida pelo escritório."
              anexo={rescisao.guia_encargos}
              podeEditar={podeAnexar}
              onUpload={async (file) => {
                const fd = new FormData();
                fd.set("rescisaoId", rescisao.id);
                fd.set("file", file);
                return anexarGuiaEncargos(fd);
              }}
              onDownload={async () => {
                const r = await baixarGuiaEncargos({ rescisaoId: rescisao.id });
                if (!r.ok) return r;
                return { ok: true, url: r.url, nome: r.arquivo_nome };
              }}
              onRemover={async () =>
                removerGuiaEncargos({ rescisaoId: rescisao.id })
              }
            />
          </>
        ) : (
          <>
            <CardAnexo
              titulo="Distrato assinado"
              icone={<FileText className="h-4 w-4 text-california-red" />}
              descricao="Termo de encerramento assinado pelas duas partes. Gere o modelo preenchido e anexe aqui depois da assinatura."
              anexo={rescisao.distrato}
              podeEditar={podeAnexar}
              onUpload={async (file) => {
                const fd = new FormData();
                fd.set("rescisaoId", rescisao.id);
                fd.set("file", file);
                return anexarTermoQuitacao(fd);
              }}
              onDownload={async () => {
                const r = await baixarTermoQuitacao({ rescisaoId: rescisao.id });
                if (!r.ok) return r;
                return { ok: true, url: r.url, nome: r.arquivo_nome };
              }}
              onRemover={async () =>
                removerTermoQuitacao({ rescisaoId: rescisao.id })
              }
              acaoExtra={
                podeGerarDistrato ? (
                  <a
                    href={`/api/rescisao/${rescisao.id}/distrato`}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium transition-colors hover:bg-muted"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Gerar distrato (.docx)
                  </a>
                ) : null
              }
            />

            <CardNfsDaRescisao rescisaoId={rescisao.id} nfs={rescisao.nfs} podeEditar={podeAnexar} />
          </>
        )}
      </div>
    </div>
  );
}

type NfDaRescisao = Pick<NfAnexoDoLancamento, "id" | "arquivo_nome" | "arquivo_tamanho_bytes" | "uploaded_at">;

/** As NFs da rescisão (decisão 322: várias), no desenho do `CardAnexo`. */
function CardNfsDaRescisao({
  rescisaoId,
  nfs,
  podeEditar,
}: {
  rescisaoId: string;
  nfs: NfDaRescisao[];
  podeEditar: boolean;
}) {
  const envio = useEnvioDeNfs("rescisao", rescisaoId);
  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-soft">
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-california-red/10 p-2 shrink-0">
          <Receipt className="h-4 w-4 text-california-red" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-base font-semibold">Nota fiscal</h3>
            {nfs.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
                <Check className="h-3 w-3" /> {nfs.length === 1 ? "anexado" : `${nfs.length} arquivos`}
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            NF emitida pelo colaborador referente ao total líquido da rescisão. Pode ser mais de uma.
          </p>
        </div>
      </div>
      <div className="mt-4 space-y-3">
        {nfs.length === 0 && envio.fila.length === 0 && (
          <div className="rounded-lg border border-dashed border-border bg-muted/20 p-4 text-center text-xs text-muted-foreground">
            {podeEditar ? "PDF, até 4 MB por arquivo" : "Nenhum arquivo anexado."}
          </div>
        )}
        <ArquivosDaNf arquivos={nfs} envio={envio} podeRemover={podeEditar} />
        {podeEditar && (
          <>
            {envio.campo}
            <Button
              type="button"
              size="sm"
              onClick={envio.escolher}
              disabled={envio.enviando}
              className="gap-1.5 bg-california-red hover:bg-california-red/90"
            >
              {envio.enviando ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              {envio.enviando ? "Enviando…" : nfs.length > 0 ? "Adicionar arquivos" : "Anexar NF"}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: RescisaoStatus }) {
  const cores: Record<RescisaoStatus, string> = {
    rascunho: "bg-muted text-muted-foreground",
    enviada_financeiro: "bg-blue-50 text-blue-700",
    paga: "bg-emerald-600 text-white",
    cancelada: "bg-muted text-muted-foreground line-through",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${cores[status]}`}
    >
      {rescisaoStatusLabel(status)}
    </span>
  );
}

function LinhaVerba({
  rotulo,
  qtd,
  valor,
  dica,
}: {
  rotulo: string;
  qtd: string;
  valor: number;
  dica?: string;
}) {
  return (
    <tr>
      <td className="px-5 py-3">
        <p>{rotulo}</p>
        {dica && <p className="text-xs text-muted-foreground mt-0.5">{dica}</p>}
      </td>
      <td className="px-5 py-3 text-center text-muted-foreground">{qtd}</td>
      <td className="px-5 py-3 text-right font-medium tabular-nums">
        {brl.format(valor)}
      </td>
    </tr>
  );
}

function LinhaDeducaoLeitura({
  rotulo,
  dica,
  valor,
}: {
  rotulo: string;
  dica?: string;
  valor: number;
}) {
  return (
    <tr>
      <td className="px-5 py-3">
        <p>{rotulo}</p>
        {dica && <p className="text-xs text-muted-foreground mt-0.5">{dica}</p>}
      </td>
      <td className="px-5 py-3 text-right font-medium tabular-nums">
        − {brl.format(valor)}
      </td>
    </tr>
  );
}

function LinhaDeducaoEditavel({
  rotulo,
  dica,
  value,
  onChange,
  disabled,
}: {
  rotulo: string;
  dica?: string;
  value: string;
  onChange: (v: string) => void;
  disabled: boolean;
}) {
  return (
    <tr>
      <td className="px-5 py-3">
        <p>{rotulo}</p>
        {dica && <p className="text-xs text-muted-foreground mt-0.5">{dica}</p>}
      </td>
      <td className="px-5 py-3 text-right">
        <div className="flex items-center justify-end gap-1.5">
          <span className="text-muted-foreground tabular-nums">−</span>
          <Input
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            disabled={disabled}
            className="w-32 text-right tabular-nums"
          />
        </div>
      </td>
    </tr>
  );
}

function formatarDataHora(iso: string): string {
  const d = new Date(iso);
  return (
    d.toLocaleDateString("pt-BR") +
    " às " +
    d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
  );
}
