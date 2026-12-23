"use client";

/**
 * Decisão 358: a faixa da conferência na Movimentação, no lugar da faixa do
 * extrato importado. O saldo que o banco mostrou num dia (informado pelo
 * financeiro, com o comprovante), o saldo do sistema no mesmo dia, a
 * diferença, e os botões "Informar saldo do banco" e "Fechar até dd/mm".
 *
 * Sem ajuste automático: a diferença só impede o fechamento. O saldo se
 * informa a qualquer momento; o fechamento exige o saldo batendo e nada a
 * conciliar até o dia.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { format, subDays } from "date-fns";
import { Check, FileText, Loader2, Lock, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Label } from "@/components/ui/label";
import { MoedaInput } from "@/components/ui/moeda-input";
import { createClient } from "@/lib/supabase/client";
import { cn, formatCurrency } from "@/lib/utils";
import { fecharPeloSaldo, informarSaldoDaConta } from "./actions-conferencia";
import { previaDoSaldoInformado, urlDoComprovanteDoSaldo } from "./actions-saldo-informado";
import { motivoParaNaoFechar, type ConferenciaDaConta } from "./conferencia-dados";

const BUCKET = "contas-avulsas";
const TAMANHO_MAXIMO = 10 * 1024 * 1024;
const TIPOS_ACEITOS = ["application/pdf", "image/png", "image/jpeg"];
const rotulo = "text-[11px] uppercase tracking-wider text-muted-foreground";
const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const bate = (v: number) => Math.abs(v) < 0.005;
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

function nomeSeguro(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .slice(-80);
}

export function FaixaDaConferencia({
  conta,
  tenantId,
  conferencia,
}: {
  conta: { id: string; nome: string; banco: string };
  tenantId: string;
  conferencia: ConferenciaDaConta | null;
}) {
  const router = useRouter();
  const [informando, setInformando] = React.useState(false);
  const [confirmandoFechar, setConfirmandoFechar] = React.useState(false);
  const [fechando, setFechando] = React.useState(false);
  const [aviso, setAviso] = React.useState<{ tom: "ok" | "alerta" | "erro"; texto: string } | null>(null);
  // Reabrir (pela faixa do fechamento) ou fechar muda o período: o aviso
  // de antes deixa de valer.
  const fechadoAte = conferencia?.fechadoAte ?? null;
  React.useEffect(() => setAviso(null), [fechadoAte]);

  if (!conferencia) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-card px-5 py-3 text-sm text-muted-foreground">
        Não foi possível ler a conferência da conta. Recarregue a página.
      </div>
    );
  }
  const c = conferencia;
  const u = c.ultimo;
  const motivo = motivoParaNaoFechar(c);

  async function abrirComprovante() {
    if (!u) return;
    const r = await urlDoComprovanteDoSaldo(u.comprovantePath);
    if (r.ok) window.open(r.url, "_blank", "noopener");
    else setAviso({ tom: "erro", texto: r.message });
  }

  const dia = c.fechavel?.data ?? null;

  async function fechar() {
    if (!dia) return;
    setFechando(true);
    const r = await fecharPeloSaldo({ contaId: conta.id, ate: dia }).catch(() => ({
      ok: false as const,
      message: "Não foi possível fechar a conta. Tente de novo.",
    }));
    setFechando(false);
    setConfirmandoFechar(false);
    if (!r.ok) return setAviso({ tom: "erro", texto: r.message });
    router.refresh();
  }

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-[1fr_1fr_1fr_auto] divide-x divide-border rounded-xl border border-border bg-card">
        <div className="min-w-0 px-5 py-3">
          <p className={rotulo}>Saldo no banco{u ? ` · ${ddmm(u.data)}` : ""}</p>
          <p className="mt-0.5 font-mono text-lg font-semibold">{u ? formatCurrency(u.valor) : "—"}</p>
          <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
            {u ? (
              <>
                Informado{u.informadoPor ? ` por ${u.informadoPor}` : ""} ·{" "}
                <button type="button" onClick={abrirComprovante} className="font-medium text-foreground underline-offset-2 hover:underline">
                  comprovante
                </button>
              </>
            ) : (
              "Nenhum saldo informado nesta conta"
            )}
          </div>
        </div>
        <div className="min-w-0 px-5 py-3">
          <p className={rotulo}>Saldo no sistema{u ? ` · ${ddmm(u.data)}` : ""}</p>
          <p className={cn("mt-0.5 font-mono text-lg font-semibold", u && u.sistema < 0 && "text-california-red")}>
            {u ? formatCurrency(u.sistema) : "—"}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-muted-foreground">Tudo o que foi lançado na conta até o dia</p>
        </div>
        <div className="min-w-0 px-5 py-3">
          <p className={rotulo}>Diferença</p>
          {u ? (
            bate(u.diferenca) ? (
              <p className="mt-0.5 inline-flex items-center gap-1 font-mono text-lg font-semibold text-emerald-700">
                <Check className="h-4 w-4" /> Bate
              </p>
            ) : (
              <p className="mt-0.5 font-mono text-lg font-semibold text-california-red">{formatCurrency(u.diferenca)}</p>
            )
          ) : (
            <p className="mt-0.5 font-mono text-lg font-semibold">—</p>
          )}
          <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
            {u
              ? u.aConciliar.n > 0
                ? `${plural(u.aConciliar.n, "lançamento", "lançamentos")} a conciliar até ${ddmm(u.data)}`
                : `Tudo conciliado até ${ddmm(u.data)}`
              : c.aConciliarHoje.n > 0
                ? `${plural(c.aConciliarHoje.n, "lançamento", "lançamentos")} a conciliar até hoje`
                : "Tudo conciliado até hoje"}
          </p>
        </div>
        <div className="flex flex-col justify-center gap-1.5 px-4 py-3">
          <Button size="sm" variant="secondary" onClick={() => setInformando(true)}>
            Informar saldo do banco
          </Button>
          {/* O motivo de não fechar na dica (o botão desligado não recebe o
              mouse: o span recebe). */}
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="block" tabIndex={motivo ? 0 : -1}>
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full"
                  disabled={!!motivo || fechando}
                  onClick={() => setConfirmandoFechar(true)}
                >
                  <Lock className="mr-1.5 h-3.5 w-3.5" />
                  {dia ? `Fechar até ${ddmm(dia)}` : "Fechar a conta"}
                </Button>
              </span>
            </TooltipTrigger>
            {motivo && <TooltipContent className="max-w-[260px]">{motivo}</TooltipContent>}
          </Tooltip>
        </div>
      </div>

      {c.fechadoAte && (
        <p className="text-[11px] text-muted-foreground">
          <Lock className="mr-1 inline h-3 w-3" />
          Conta fechada até {ddmm(c.fechadoAte)}: os lançamentos até esse dia não mudam sem reabrir.
        </p>
      )}

      {aviso && (
        <div
          role="status"
          className={cn(
            "rounded-lg border px-3 py-2 text-xs",
            aviso.tom === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : aviso.tom === "alerta"
                ? "border-amber-200 bg-amber-50 text-amber-900"
                : "border-red-200 bg-red-50 text-california-red",
          )}
        >
          {aviso.texto}
        </div>
      )}

      {informando && (
        <InformarSaldoDialog
          conta={conta}
          tenantId={tenantId}
          hoje={c.hoje}
          onFechar={() => setInformando(false)}
          onGravou={(texto, bateu) => {
            setInformando(false);
            setAviso({ tom: bateu ? "ok" : "alerta", texto });
            router.refresh();
          }}
        />
      )}

      <ConfirmDialog
        open={confirmandoFechar}
        onOpenChange={(o) => !fechando && setConfirmandoFechar(o)}
        title={dia ? `Fechar a ${conta.nome} até ${ddmm(dia)}?` : "Fechar a conta?"}
        description="O saldo do banco bate com o do sistema e tudo está conciliado até o dia. Depois de fechar, baixa, cancelamento e conciliação até esse dia só mudam reabrindo o mês."
        confirmLabel={fechando ? "Fechando…" : "Fechar"}
        onConfirm={fechar}
      />
    </div>
  );
}

function InformarSaldoDialog({
  conta,
  tenantId,
  hoje,
  onFechar,
  onGravou,
}: {
  conta: { id: string; nome: string; banco: string };
  tenantId: string;
  hoje: string;
  onFechar: () => void;
  onGravou: (texto: string, bateu: boolean) => void;
}) {
  // O saldo do fim do dia é o de ontem: o de hoje ainda muda.
  const [data, setData] = React.useState(() => format(subDays(new Date(`${hoje}T12:00:00`), 1), "yyyy-MM-dd"));
  const [centavos, setCentavos] = React.useState("");
  const [comprovante, setComprovante] = React.useState<{ path: string; nome: string } | null>(null);
  const [subindo, setSubindo] = React.useState(false);
  const [gravando, setGravando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);
  const [previa, setPrevia] = React.useState<{ sistema: number; diferenca: number; aConciliar: { n: number; soma: number } } | null>(null);
  const [calculando, setCalculando] = React.useState(false);
  const inputArquivo = React.useRef<HTMLInputElement>(null);
  const valor = centavos ? Number(centavos) / 100 : null;

  // A prévia: o sistema no dia, a diferença e o que falta conciliar.
  React.useEffect(() => {
    if (valor === null) {
      setPrevia(null);
      return;
    }
    let vivo = true;
    setCalculando(true);
    const t = setTimeout(() => {
      previaDoSaldoInformado({ contaId: conta.id, data, valor })
        .then((r) => {
          if (!vivo) return;
          if (r.ok) setPrevia({ sistema: r.previa.sistema, diferenca: r.previa.diferenca, aConciliar: r.previa.aConciliar });
          else setErro(r.message);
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
    if (file.size > TAMANHO_MAXIMO) return setErro(`“${file.name}” passa de 10 MB.`);
    if (!TIPOS_ACEITOS.includes(file.type)) return setErro(`“${file.name}”: anexe um PDF, PNG ou JPEG.`);
    setSubindo(true);
    const uid = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : String(Date.now());
    const path = `${tenantId}/saldos-informados/${conta.id}/${uid}-${nomeSeguro(file.name)}`;
    const { error } = await createClient().storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
    setSubindo(false);
    if (error) return setErro(`Falha ao enviar “${file.name}”: ${error.message}`);
    setComprovante({ path, nome: file.name });
  }

  function descartar() {
    if (comprovante) void createClient().storage.from(BUCKET).remove([comprovante.path]).catch(() => undefined);
    setComprovante(null);
  }

  function fechar() {
    // O arquivo que subiu e não foi gravado sai do bucket.
    descartar();
    onFechar();
  }

  async function confirmar() {
    if (valor === null) return setErro("Informe o saldo do aplicativo do banco.");
    if (!comprovante) return setErro("Anexe o comprovante do saldo (print ou PDF do aplicativo).");
    setGravando(true);
    setErro(null);
    const r = await informarSaldoDaConta({
      contaId: conta.id,
      data,
      valor,
      comprovantePath: comprovante.path,
      comprovanteNome: comprovante.nome,
    }).catch(() => ({ ok: false as const, message: "Não foi possível gravar o saldo. Tente de novo." }));
    setGravando(false);
    if (!r.ok) return setErro(r.message);
    onGravou(
      bate(r.diferenca)
        ? `Saldo de ${ddmm(data)} informado: bate com o sistema.`
        : `Saldo de ${ddmm(data)} informado: diferença de ${formatCurrency(r.diferenca)} para o sistema. Lance o que falta e informe de novo.`,
      bate(r.diferenca),
    );
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !gravando && fechar()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Informar saldo do banco</DialogTitle>
          <DialogDescription>
            O saldo que o aplicativo do {conta.banco} mostra no fim do dia. A diferença para o sistema fica registrada e
            impede o fechamento até ser resolvida.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label>Data do saldo</Label>
            <DatePicker name="data_do_saldo" value={data} onDateChange={(d) => d && setData(format(d, "yyyy-MM-dd"))} />
          </div>
          <div className="space-y-1.5">
            <Label>Saldo no aplicativo do banco</Label>
            <MoedaInput onCentavosChange={setCentavos} placeholder="0,00" />
          </div>
        </div>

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

        {valor !== null && (
          <div className="rounded-lg border border-border bg-muted/30 px-4 py-3 text-sm">
            {!previa || calculando ? (
              <p className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Calculando…
              </p>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <p className={rotulo}>Sistema · {ddmm(data)}</p>
                    <p className="font-mono font-semibold">{formatCurrency(previa.sistema)}</p>
                  </div>
                  <div>
                    <p className={rotulo}>Banco · {ddmm(data)}</p>
                    <p className="font-mono font-semibold">{formatCurrency(valor)}</p>
                  </div>
                  <div>
                    <p className={rotulo}>Diferença</p>
                    <p className={cn("font-mono font-semibold", bate(previa.diferenca) ? "text-emerald-700" : "text-california-red")}>
                      {bate(previa.diferenca) ? "Bate" : formatCurrency(previa.diferenca)}
                    </p>
                  </div>
                </div>
                {previa.aConciliar.n > 0 && (
                  <p className="mt-2 border-t border-border pt-2 text-[12.5px] text-muted-foreground">
                    {plural(previa.aConciliar.n, "lançamento", "lançamentos")} a conciliar até {ddmm(data)} (
                    {formatCurrency(previa.aConciliar.soma)}). O saldo grava assim mesmo; para fechar, concilie antes.
                  </p>
                )}
              </>
            )}
          </div>
        )}

        <DialogFooter className="items-center gap-2">
          {erro && (
            <p className="mr-auto text-xs text-california-red" role="alert">
              {erro}
            </p>
          )}
          <Button variant="outline" onClick={fechar} disabled={gravando}>
            Cancelar
          </Button>
          <Button onClick={confirmar} disabled={gravando || subindo || valor === null || !comprovante}>
            {gravando ? "Gravando…" : "Gravar o saldo"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
