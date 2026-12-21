"use client";

/**
 * Decisão 336: a faixa da conta de aplicação sem extrato (ContaMax, Rende
 * Fácil, XP) e o diálogo "Informar saldo do banco". No lugar do "Nenhum
 * extrato importado", a faixa mostra o último saldo informado, o do sistema
 * no mesmo dia e a diferença. O diálogo calcula a diferença no banco
 * (`previaDoSaldoInformado`) a cada data e valor, e a grava como ajuste já
 * conciliado na mão (`informarSaldoDoBanco`).
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { AlertTriangle, Check, FileText, Info, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Dica } from "@/components/ui/dica";
import { Label } from "@/components/ui/label";
import { MoedaInput } from "@/components/ui/moeda-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { createClient } from "@/lib/supabase/client";
import { cn, formatCurrency } from "@/lib/utils";
import {
  contextoDoSaldoInformado,
  informarSaldoDoBanco,
  previaDoSaldoInformado,
  urlDoComprovanteDoSaldo,
  type ContextoDoSaldoInformado,
  type PreviaDoSaldoInformado,
} from "./actions-saldo-informado";
import type { SaldoInformadoDaConta } from "./saldos-dados";

const BUCKET = "contas-avulsas";
const TAMANHO_MAXIMO = 10 * 1024 * 1024;
const TIPOS_ACEITOS = ["application/pdf", "image/png", "image/jpeg"];
const rotulo = "text-[11px] uppercase tracking-wider text-muted-foreground";
const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const bate = (v: number) => Math.abs(v) < 0.005;
const plural = (k: number, um: string, varios: string) => `${k} ${k === 1 ? um : varios}`;

/** Sem acento e sem espaço: a chave do Storage recusa alguns caracteres. */
function nomeSeguro(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .slice(-120);
}

function useAbrirComprovante() {
  const [erro, setErro] = React.useState<string | null>(null);
  async function abrir(path: string) {
    setErro(null);
    // A aba abre no clique (o navegador barra janela aberta depois de await).
    const aba = window.open("about:blank", "_blank");
    const r = await urlDoComprovanteDoSaldo(path).catch(() => null);
    if (!r || !r.ok) {
      aba?.close();
      setErro(r && !r.ok ? r.message : "Não foi possível abrir o comprovante.");
      return;
    }
    if (aba) aba.location.href = r.url;
    else window.open(r.url, "_blank", "noopener");
  }
  return { abrir, erro };
}

export function FaixaSaldoInformado({
  conta,
  informado,
}: {
  conta: { id: string; nome: string; banco: string };
  informado: SaldoInformadoDaConta | null;
}) {
  const [aberto, setAberto] = React.useState(false);
  const { abrir, erro } = useAbrirComprovante();
  const ult = informado?.ultimo ?? null;
  const sistema = ult ? ult.sistemaNoDia : (informado?.sistemaHoje ?? null);
  const dif = ult ? Math.round((ult.valor - ult.sistemaNoDia) * 100) / 100 : null;

  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] divide-x divide-border rounded-xl border border-border bg-card">
        <div className="min-w-0 px-5 py-3">
          <p className={rotulo}>{ult ? `Saldo no banco · ${ddmm(ult.data)}` : "Saldo no banco"}</p>
          <p className="mt-0.5 font-mono text-lg font-semibold">{ult ? formatCurrency(ult.valor) : "—"}</p>
          <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
            {ult ? (
              <>
                Informado por {ult.informadoPor ?? "Financeiro"} ·{" "}
                <button type="button" className="inline-flex items-center gap-1 hover:text-foreground hover:underline" onClick={() => void abrir(ult.comprovantePath)}>
                  <FileText className="h-3 w-3" />
                  {ult.comprovanteNome}
                </button>
                {erro && <span className="ml-1 text-california-red">{erro}</span>}
              </>
            ) : (
              "Conta sem extrato: informe o saldo do aplicativo do banco"
            )}
          </div>
        </div>
        <div className="min-w-0 px-5 py-3">
          <p className={rotulo}>Saldo no sistema · {ult ? ddmm(ult.data) : informado ? ddmm(informado.hoje) : "hoje"}</p>
          <p className={cn("mt-0.5 font-mono text-lg font-semibold", (sistema ?? 0) < 0 && "text-california-red")}>
            {sistema === null ? "—" : formatCurrency(sistema)}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
            {ult?.ajuste
              ? `Com o ajuste de ${formatCurrency(ult.ajuste.valor)}${ult.ajuste.codigo ? ` (${ult.ajuste.codigo})` : ""}`
              : "Tudo o que foi lançado na conta"}
          </p>
        </div>
        <div className="min-w-0 px-5 py-3">
          <p className={rotulo}>Diferença</p>
          <div className="mt-0.5 flex h-7 items-center">
            {dif === null || !ult ? (
              <span className="text-muted-foreground">—</span>
            ) : bate(dif) ? (
              <Dica
                rotulo="Como bateu"
                largura={360}
                className="inline-flex items-center gap-1.5"
                conteudo={
                  <span className="block space-y-1.5 text-xs leading-snug">
                    <span className="block">
                      Banco {formatCurrency(ult.valor)} − sistema {formatCurrency(ult.sistemaNoDia)}, os dois no fim de {ddmm(ult.data)}.
                    </span>
                    {ult.ajuste ? (
                      <span className="block">
                        Antes do ajuste, a diferença era de <b>{formatCurrency(ult.diferenca)}</b>: lançada como {ult.ajuste.valor > 0 ? "rendimento" : "ajuste de saída"} e
                        conciliada na mão.
                      </span>
                    ) : (
                      <span className="block">Bateu sem ajuste.</span>
                    )}
                    {ult.conciliados > 0 && (
                      <span className="block">{plural(ult.conciliados, "lançamento foi conciliado", "lançamentos foram conciliados")} na mão junto.</span>
                    )}
                  </span>
                }
              >
                <span className="inline-flex items-center gap-1 text-base font-semibold text-emerald-700">
                  <Check className="h-4 w-4" />
                  Bate
                </span>
                <Info className="h-3.5 w-3.5 text-muted-foreground/70" />
              </Dica>
            ) : (
              <span className="font-mono text-lg font-semibold text-amber-800">{formatCurrency(dif)}</span>
            )}
          </div>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {dif === null ? "Sem saldo informado" : bate(dif) ? "Banco e sistema iguais" : `Lançamento em ${ult ? ddmm(ult.data) : ""} depois do saldo informado`}
          </p>
        </div>
        <div className="flex items-center px-5">
          <Button type="button" onClick={() => setAberto(true)} className="gap-2">
            <Upload className="h-4 w-4" />
            Informar saldo do banco
          </Button>
        </div>
      </div>
      {aberto && <DialogoInformarSaldo conta={conta} hoje={informado?.hoje ?? null} onFechar={() => setAberto(false)} />}
    </>
  );
}

export function DialogoInformarSaldo({ conta, hoje, onFechar }: { conta: { id: string; nome: string; banco: string }; hoje: string | null; onFechar: () => void }) {
  const router = useRouter();
  const [ctx, setCtx] = React.useState<ContextoDoSaldoInformado | null>(null);
  const [erroCtx, setErroCtx] = React.useState<string | null>(null);
  const [data, setData] = React.useState<string>(hoje ?? format(new Date(), "yyyy-MM-dd"));
  const [centavos, setCentavos] = React.useState<string>("");
  const [comprovante, setComprovante] = React.useState<{ path: string; nome: string } | null>(null);
  const [subindo, setSubindo] = React.useState(false);
  const [empresaId, setEmpresaId] = React.useState<string | undefined>(undefined);
  const [regional, setRegional] = React.useState<string | undefined>(undefined);
  const [tipoId, setTipoId] = React.useState<string | undefined>(undefined);
  const [subtipoId, setSubtipoId] = React.useState<string | undefined>(undefined);
  const [previa, setPrevia] = React.useState<PreviaDoSaldoInformado | null>(null);
  const [calculando, setCalculando] = React.useState(false);
  const [gravando, setGravando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);
  const inputArquivo = React.useRef<HTMLInputElement>(null);
  const valor = centavos ? Number(centavos) / 100 : null;
  // O aviso do limite de 2% só aparece quando se tenta confirmar (decisão 340):
  // enquanto se digita o saldo, a diferença passa pelo limite e não deve piscar.
  const [tentou, setTentou] = React.useState(false);
  React.useEffect(() => setTentou(false), [data, valor]);
  // O que a conta tem "A conciliar" até a data, antes de digitar o saldo: com
  // pendência, o diálogo só avisa (decisão 340). A prévia com valor 0 traz a
  // contagem, que não depende do valor.
  const [pendentes, setPendentes] = React.useState<PreviaDoSaldoInformado["aConciliar"] | null>(null);
  React.useEffect(() => {
    if (!data) return;
    let vivo = true;
    previaDoSaldoInformado({ contaId: conta.id, data, valor: 0 })
      .then((r) => {
        if (vivo && r.ok) setPendentes(r.previa.aConciliar);
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [conta.id, data]);
  const bloqueado = !!pendentes && pendentes.n > 0;

  React.useEffect(() => {
    contextoDoSaldoInformado(conta.id)
      .then((r) => {
        if (!r.ok) return setErroCtx(r.message);
        setCtx(r.contexto);
        setEmpresaId(r.contexto.padrao.empresaId ?? undefined);
        // Sem empresa padrão (conta de CNPJ sem gerencial), nada vem marcado.
        setRegional(r.contexto.padrao.empresaId ? r.contexto.padrao.regional : undefined);
        // O centro vem no resultado financeiro: 10 Receita Financeira · 001
        // Rendimento de aplicação, no rendimento e na diferença negativa
        // (abatendo o rendimento). Quem lança pode trocar (decisão 340).
        const t = r.contexto.tipos.find((x) => x.codigo === "10");
        const st = t ? r.contexto.subtipos.find((x) => x.tipo_id === t.id && x.codigo === "001") : undefined;
        setTipoId(t?.id);
        setSubtipoId(st?.id);
      })
      .catch(() => setErroCtx("Não foi possível abrir o formulário. Feche e abra de novo."));
  }, [conta.id]);

  // A prévia, do banco, a cada data e valor (um pouco depois de parar de digitar).
  React.useEffect(() => {
    if (valor === null || !data) {
      setPrevia(null);
      return;
    }
    let vivo = true;
    setCalculando(true);
    const t = setTimeout(() => {
      previaDoSaldoInformado({ contaId: conta.id, data, valor })
        .then((r) => {
          if (!vivo) return;
          if (r.ok) {
            setPrevia(r.previa);
            setErro(null);
          } else setErro(r.message);
        })
        .finally(() => vivo && setCalculando(false));
    }, 350);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [conta.id, data, valor]);

  async function anexar(file: File) {
    setErro(null);
    if (!ctx) return;
    if (file.size > TAMANHO_MAXIMO) return setErro(`“${file.name}” passa de 10 MB.`);
    if (!TIPOS_ACEITOS.includes(file.type)) return setErro(`“${file.name}”: anexe um PDF, PNG ou JPEG.`);
    setSubindo(true);
    const uid = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : String(Date.now());
    const path = `${ctx.tenantId}/saldos-informados/${conta.id}/${uid}-${nomeSeguro(file.name)}`;
    const { error } = await createClient().storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
    setSubindo(false);
    if (error) return setErro(`Falha ao enviar “${file.name}”: ${error.message}`);
    setComprovante({ path, nome: file.name });
  }

  function descartar() {
    if (comprovante) void createClient().storage.from(BUCKET).remove([comprovante.path]).catch(() => undefined);
    setComprovante(null);
  }

  const regionaisDaEmpresa = ctx?.regionais.filter((r) => r.empresa_id === empresaId) ?? [];
  const temTd = !!empresaId && !!ctx?.empresasComTd.includes(empresaId);
  const subtiposDoTipo = ctx?.subtipos.filter((s) => s.tipo_id === tipoId) ?? [];
  const sit = previa?.situacao ?? null;
  const rendimentoRepetido = sit === "rendimento" && !!previa?.rendimentoDoMes;
  const pode =
    !!previa &&
    !calculando &&
    !!comprovante &&
    !subindo &&
    sit !== "grande" &&
    !bloqueado &&
    !rendimentoRepetido &&
    (sit === "bate" || (!!empresaId && !!regional && (regional !== "td" || temTd))) &&
    (sit === "bate" || (!!tipoId && !!subtipoId));

  async function confirmar() {
    if (sit === "grande") return setTentou(true);
    if (!previa || valor === null || !comprovante) return;
    setGravando(true);
    setErro(null);
    const r = await informarSaldoDoBanco({
      contaId: conta.id,
      data,
      valor,
      comprovantePath: comprovante.path,
      comprovanteNome: comprovante.nome,
      empresaId: sit === "bate" ? null : (empresaId ?? null),
      regional: sit === "bate" ? null : (regional ?? null),
      tipoId: sit === "bate" ? null : (tipoId ?? null),
      subtipoId: sit === "bate" ? null : (subtipoId ?? null),
    }).catch(() => ({ ok: false as const, message: "Não foi possível gravar o saldo. Tente de novo." }));
    setGravando(false);
    if (!r.ok) return setErro(r.message);
    onFechar();
    router.refresh();
  }

  function fechar() {
    // O arquivo que subiu e não foi gravado sai do bucket.
    descartar();
    onFechar();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && fechar()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Informar saldo do banco</DialogTitle>
          <DialogDescription>
            Informe o saldo do aplicativo do {conta.banco}. A diferença para o sistema vira um ajuste, já conciliado.
          </DialogDescription>
        </DialogHeader>

        {erroCtx ? (
          <p className="text-sm text-california-red">{erroCtx}</p>
        ) : !ctx ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Abrindo…
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Data do saldo</Label>
                <DatePicker name="data_do_saldo" value={data} onDateChange={(d) => d && setData(format(d, "yyyy-MM-dd"))} />
              </div>
              <div className="space-y-1.5">
                <Label>Saldo no aplicativo do banco</Label>
                <MoedaInput onCentavosChange={setCentavos} placeholder="0,00" disabled={bloqueado} />
              </div>
            </div>

            {bloqueado && pendentes && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-[13px]">
                <p className="flex gap-2 text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    {plural(pendentes.n, "lançamento", "lançamentos")} a conciliar na {conta.nome} até {ddmm(data)} ({formatCurrency(pendentes.soma)}). Concilie antes de informar o saldo.
                  </span>
                </p>
              </div>
            )}

            {!bloqueado && (
            <div className="space-y-1.5">
              <Label>Comprovante (obrigatório)</Label>
              {comprovante ? (
                <div className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm">
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="truncate">{comprovante.nome}</span>
                  </span>
                  <button type="button" className="text-xs font-semibold text-california-red hover:underline" onClick={descartar}>
                    Remover
                  </button>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={subindo}
                    onClick={() => inputArquivo.current?.click()}
                    className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-border px-3 py-3 text-sm text-muted-foreground hover:bg-muted/40 disabled:cursor-wait"
                  >
                    {subindo ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                    {subindo ? "Enviando…" : "Anexar o print do saldo"}
                  </button>
                  <input
                    ref={inputArquivo}
                    type="file"
                    accept="application/pdf,image/png,image/jpeg"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (f) void anexar(f);
                    }}
                  />
                </>
              )}
            </div>
            )}

            {!bloqueado && previa && (
              <div className={cn("rounded-lg border px-4 py-3 text-sm", sit === "grande" && tentou ? "border-red-200 bg-red-50" : "border-border bg-muted/30")}>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <p className={rotulo}>Sistema · {ddmm(data)}</p>
                    <p className="font-mono font-semibold">{formatCurrency(previa.sistema)}</p>
                  </div>
                  <div>
                    <p className={rotulo}>Banco · {ddmm(data)}</p>
                    <p className="font-mono font-semibold">{formatCurrency(valor ?? 0)}</p>
                  </div>
                  <div>
                    <p className={rotulo}>Diferença</p>
                    <p className={cn("font-mono font-semibold", bate(previa.diferenca) ? "text-emerald-700" : sit === "grande" && tentou ? "text-california-red" : "text-amber-800")}>
                      {bate(previa.diferenca) ? "Bate" : formatCurrency(previa.diferenca)}
                    </p>
                  </div>
                </div>

                <div className="mt-3 space-y-2 border-t border-border pt-3 text-[13px] leading-snug empty:hidden">
                  {sit === "bate" && <p>Bate. Nenhum ajuste é lançado.</p>}
                  {sit === "rendimento" &&
                    (rendimentoRepetido ? (
                      <p className="flex gap-2 text-amber-900">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>
                          Já há rendimento em {data.slice(5, 7)}/{data.slice(0, 4)} ({previa.rendimentoDoMes}): um por conta e mês.
                        </span>
                      </p>
                    ) : (
                      <p>
                        Rendimento de <b>{formatCurrency(previa.diferenca)}</b> em {ddmm(data)}, já conciliado.
                      </p>
                    ))}
                  {sit === "negativo" && (
                    <p>
                      Ajuste de saída de <b>{formatCurrency(-previa.diferenca)}</b> em {ddmm(data)}, já conciliado (IR ou IOF do resgate).
                    </p>
                  )}
                  {(sit === "rendimento" || sit === "negativo") && !rendimentoRepetido && (
                    <div className="grid grid-cols-2 gap-3">
                      <Select
                        value={empresaId}
                        onValueChange={(v) => {
                          setEmpresaId(v);
                          setRegional(undefined);
                        }}
                      >
                        <SelectTrigger className="bg-white">
                          <SelectValue placeholder="Empresa" />
                        </SelectTrigger>
                        <SelectContent>
                          {ctx.empresas.map((e) => (
                            <SelectItem key={e.id} value={e.id}>
                              {e.nome}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Select value={regional} onValueChange={setRegional} disabled={!empresaId}>
                        <SelectTrigger className="bg-white">
                          <SelectValue placeholder="Regional" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="td" disabled={!temTd}>
                            Todas (TD, pelo rateio){temTd ? "" : " · sem tabela"}
                          </SelectItem>
                          {regionaisDaEmpresa.map((r) => (
                            <SelectItem key={r.id} value={r.id}>
                              {r.nome}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {(sit === "negativo" || sit === "rendimento") && (
                        <>
                          <Select
                            value={tipoId}
                            onValueChange={(v) => {
                              setTipoId(v);
                              setSubtipoId(undefined);
                            }}
                          >
                            <SelectTrigger className="bg-white">
                              <SelectValue placeholder="Centro de custo" />
                            </SelectTrigger>
                            <SelectContent>
                              {ctx.tipos
                                // O rendimento lista os tipos de entrada; a diferença negativa,
                                // os de saída e o 10 (Receita Financeira, abatendo o rendimento).
                                .filter((t) => (sit === "rendimento" ? t.natureza_padrao !== "saida" : t.natureza_padrao !== "entrada" || t.codigo === "10"))
                                .map((t) => (
                                <SelectItem key={t.id} value={t.id}>
                                  {t.codigo} {t.nome}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <Select value={subtipoId} onValueChange={setSubtipoId} disabled={!tipoId}>
                            <SelectTrigger className="bg-white">
                              <SelectValue placeholder="Subtipo" />
                            </SelectTrigger>
                            <SelectContent>
                              {subtiposDoTipo.map((s) => (
                                <SelectItem key={s.id} value={s.id}>
                                  {s.codigo} {s.nome}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </>
                      )}
                    </div>
                  )}
                  {sit === "grande" && tentou && (
                    <>
                      <p className="flex gap-2 text-red-900">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>
                          Acima do limite de 2% ({formatCurrency(previa.limite)}): deve faltar lançar uma transferência ou resgate. Lance e informe de novo.
                        </span>
                      </p>
                      {previa.naPlanilha.length > 0 && (
                        <div className="rounded-md border border-red-200 bg-white">
                          <p className="border-b border-red-100 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Na planilha do financeiro, sem lançamento no sistema
                          </p>
                          {previa.naPlanilha.map((l, i) => (
                            <div key={i} className="flex items-center justify-between gap-3 px-3 py-1.5 text-[13px]">
                              <span className="min-w-0 truncate">
                                <span className="font-mono">{ddmm(l.data)}</span> · {l.descricao ?? "—"}
                                {l.fornecedor ? <span className="text-muted-foreground"> · {l.fornecedor}</span> : null}
                              </span>
                              <span className={cn("shrink-0 font-mono font-semibold", l.valor < 0 && "text-california-red")}>{formatCurrency(l.valor)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>

              </div>
            )}

            {erro && <p className="text-sm text-california-red">{erro}</p>}
                      </>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={fechar} disabled={gravando}>
            Cancelar
          </Button>
          <Button type="button" disabled={!(pode || (sit === "grande" && !!previa && !calculando && !tentou)) || gravando} onClick={() => void confirmar()} className="gap-2">
            {gravando && <Loader2 className="h-4 w-4 animate-spin" />}
            {!previa || sit === "bate" ? "Confirmar saldo" : "Confirmar saldo e lançar o ajuste"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
