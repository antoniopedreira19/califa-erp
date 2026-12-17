"use client";

/**
 * Decisão 324 (17/12/2026): a transferência entre contas e o mútuo entre
 * empresas no pop-up do lançamento avulso a pagar.
 *
 * - Três cartões no alto do pop-up de criação: "Pagamento avulso" (o
 *   formulário de sempre), "Transferência entre contas" e "Mútuo entre
 *   empresas". Valem em Títulos a Pagar, no menu Novo lançamento e na linha
 *   de saída da Conciliação; no cartão de crédito, não (lá só há compra).
 * - Transferência: os campos da do Recebimento avulso (origem → destino,
 *   data, valor, descrição, o "Sai de / Entra em" com os saldos) e a mesma
 *   função do banco, `criar_transferencia`. Pela linha de saída, a origem é a
 *   conta da linha e a data e o valor são os dela (travados); "Criar" lança a
 *   transferência a transferir e a põe na linha, já escolhida, como o avulso
 *   da decisão 286. Sem linha: "Criar" e "Criar e dar baixa".
 * - Mútuo: o formulário de mútuo do sistema, sem mudança. Pela linha, no modo
 *   "linha" (lança e já concilia, como o "Lançar mútuo" da Conciliação).
 * - Entre CNPJs diferentes a transferência oferece "Lançar como mútuo"; no
 *   mútuo, o mesmo CNPJ oferece "Lançar como transferência".
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { AlertCircle, ArrowLeftRight, ArrowRight, Banknote, CalendarPlus, Handshake, Info, Lock, Receipt, X } from "lucide-react";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { MoedaInput } from "@/components/ui/moeda-input";
import { avisar } from "@/components/ui/aviso-flutuante";
import { cn, formatCurrency } from "@/lib/utils";
import {
  contasDaTransferencia,
  criarTransferenciaEntreContas,
  saldoDaContaNoDia,
  type ContaDaTransferencia,
} from "@/app/(app)/financeiro/contas-a-receber/actions-recebimento-avulso";
import type { LinhaDoBancoDoAvulso } from "@/app/(app)/financeiro/contas-a-pagar/conta-avulsa-drawer";
import { MutuoFormComDados, type InicialDoMutuo } from "@/app/(app)/financeiro/mutuos/mutuo-form";

export type TipoDoAvulso = "pagamento" | "transferencia" | "mutuo";

const TIPOS: Array<{ chave: TipoDoAvulso; icone: typeof Receipt; rotulo: string; sub: string }> = [
  { chave: "pagamento", icone: Receipt, rotulo: "Pagamento avulso", sub: "Conta a pagar sem PP: material, serviço, taxa" },
  { chave: "transferencia", icone: ArrowLeftRight, rotulo: "Transferência entre contas", sub: "Dinheiro que só muda de conta" },
  { chave: "mutuo", icone: Handshake, rotulo: "Mútuo entre empresas", sub: "Empréstimo a outra empresa" },
];

const brl = (n: number) => formatCurrency(n, "BRL");
const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
function hoje(): string {
  return format(new Date(), "yyyy-MM-dd");
}

/** Os cartões do alto do pop-up, no desenho dos do Recebimento avulso. */
export function CartoesDoAvulso({ tipo, onTipo }: { tipo: TipoDoAvulso; onTipo: (t: TipoDoAvulso) => void }) {
  return (
    <div className="mt-3 grid grid-cols-4 gap-2">
      {TIPOS.map((t) => {
        const Icone = t.icone;
        const ativo = tipo === t.chave;
        return (
          <button
            key={t.chave}
            type="button"
            onClick={() => onTipo(t.chave)}
            aria-pressed={ativo}
            className={cn(
              "flex flex-col items-start gap-1.5 rounded-xl border px-3 py-2.5 text-left transition-colors",
              ativo ? "border-california-red bg-california-red/[0.06]" : "border-border bg-white hover:border-california-red/40",
            )}
          >
            <Icone className={cn("h-4 w-4", ativo ? "text-california-red" : "text-muted-foreground")} />
            <span className={cn("text-[12.5px] font-semibold leading-tight", ativo ? "text-california-red" : "text-foreground")}>{t.rotulo}</span>
            <span className="text-[11px] leading-snug text-muted-foreground">{t.sub}</span>
          </button>
        );
      })}
    </div>
  );
}

function Campo({ rotulo, obrigatorio, ajuda, children }: { rotulo: React.ReactNode; obrigatorio?: boolean; ajuda?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label>
        {rotulo} {obrigatorio && <span className="text-california-red">*</span>}
      </Label>
      {children}
      {ajuda && <div className="text-[11.5px] text-muted-foreground text-pretty">{ajuda}</div>}
    </div>
  );
}

/** O campo travado pela linha do banco. */
function Travado({ texto, mono }: { texto: string; mono?: boolean }) {
  return (
    <div className="flex h-9 items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 text-[13px]">
      <Lock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      <span className={cn("truncate", mono && "font-mono tabular-nums")}>{texto}</span>
    </div>
  );
}

export function TransferenciaNoAvulso({
  cartoes,
  naLinha,
  fechar,
  onNaLinha,
  inicial,
  onMutuo,
}: {
  cartoes: React.ReactNode;
  naLinha: LinhaDoBancoDoAvulso | null;
  fechar: () => void;
  onNaLinha?: (transferenciaId: string) => void;
  /** As contas que voltaram do mútuo (mesmo CNPJ: é transferência). */
  inicial?: { origem: string; destino: string } | null;
  onMutuo: (inicial: InicialDoMutuo) => void;
}) {
  const router = useRouter();
  const [contas, setContas] = React.useState<ContaDaTransferencia[] | null>(null);
  const [erro, setErro] = React.useState<string | null>(null);
  const [pendente, startTransition] = React.useTransition();
  const acao = React.useRef<"criar" | "criar_e_baixar">("criar");

  const pelaLinha = naLinha !== null && Boolean(naLinha.contaId) && Boolean(onNaLinha);
  const [contaOrigem, setContaOrigem] = React.useState(pelaLinha ? naLinha!.contaId! : inicial?.origem ?? "");
  const [contaDestino, setContaDestino] = React.useState(inicial?.destino ?? "");
  const [data, setData] = React.useState(naLinha?.data ?? hoje());
  const [centavos, setCentavos] = React.useState(naLinha ? String(Math.round(Math.abs(naLinha.valor) * 100)) : "");
  const [descricao, setDescricao] = React.useState("");
  const [saldoOrigem, setSaldoOrigem] = React.useState<number | null>(null);
  const [saldoDestino, setSaldoDestino] = React.useState<number | null>(null);

  // As contas ativas, sem os cartões de crédito.
  React.useEffect(() => {
    let vivo = true;
    contasDaTransferencia()
      .then((r) => {
        if (!vivo) return;
        if (r.ok) setContas(r.contas);
        else {
          setContas([]);
          setErro(r.message);
        }
      })
      .catch(() => vivo && setContas([]));
    return () => {
      vivo = false;
    };
  }, []);

  React.useEffect(() => {
    let vivo = true;
    const buscar = (id: string, set: (v: number | null) => void) => {
      if (!id || !data) return set(null);
      saldoDaContaNoDia({ conta_bancaria_id: id, data }).then((res) => vivo && set(res.ok ? res.saldo : null));
    };
    buscar(contaOrigem, setSaldoOrigem);
    buscar(contaDestino, setSaldoDestino);
    return () => {
      vivo = false;
    };
  }, [contaOrigem, contaDestino, data]);

  const ativas = contas ?? [];
  const origemObj = ativas.find((c) => c.id === contaOrigem) ?? null;
  const destinoObj = ativas.find((c) => c.id === contaDestino) ?? null;
  const cnpjsDiferentes = origemObj !== null && destinoObj !== null && origemObj.empresa_contabil_id !== destinoObj.empresa_contabil_id;
  const valor = Number(centavos || "0") / 100;
  const ofereceBaixa = !pelaLinha;
  const nomeDaConta = (c: ContaDaTransferencia) => `${c.nome} · ${c.banco}`;

  function registrar(transferir: boolean) {
    setErro(null);
    if (!contaOrigem || !contaDestino) return setErro("Escolha a conta de origem e a de destino.");
    if (contaOrigem === contaDestino) return setErro("A conta de destino precisa ser diferente da de origem.");
    if (cnpjsDiferentes) return setErro("Transferência só entre contas do mesmo CNPJ. Entre CNPJs diferentes é mútuo.");
    if (!valor) return setErro("Informe o valor da transferência.");
    if (!data) return setErro("Informe a data.");
    acao.current = transferir ? "criar_e_baixar" : "criar";
    startTransition(async () => {
      const res = await criarTransferenciaEntreContas({
        conta_origem_id: contaOrigem,
        conta_destino_id: contaDestino,
        valor,
        data_prevista: data,
        descricao: descricao.trim() || null,
        transferir,
      });
      if (!res.ok) return setErro(res.message);
      fechar();
      if (pelaLinha) {
        onNaLinha?.(res.id);
        return;
      }
      avisar(
        transferir
          ? `Transferência de ${brl(valor)} registrada, com as duas linhas no extrato.`
          : `Transferência de ${brl(valor)} criada, a transferir.`,
      );
      router.refresh();
    });
  }

  return (
    <div className="flex min-h-0 w-full max-w-full shrink-0 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-elevated">
      <DialogHeader className="border-b border-border px-5 pb-3.5 pt-5">
        <DialogTitle className="flex w-fit flex-wrap items-center gap-2.5">
          <Receipt className="h-4.5 w-4.5 shrink-0 text-california-red" />
          Nova conta avulsa
        </DialogTitle>
        <DialogDescription className="text-xs text-muted-foreground">Dinheiro que só muda de conta: fica fora do DRE.</DialogDescription>
        {cartoes}
        {naLinha && (
          <div className="mt-2 flex flex-wrap items-center gap-x-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-[12px] text-blue-800">
            <span className="font-semibold">Linha do banco de {diaMes(naLinha.data)}</span>
            <span className="font-mono text-[11px]">{naLinha.historico}</span>
            <span className="font-mono font-semibold tabular-nums">
              {naLinha.valor < 0 ? "− " : "+ "}
              {brl(Math.abs(naLinha.valor))}
            </span>
            <span className="basis-full text-[11.5px] text-blue-700">
              A conta de origem, a data e o valor vêm dela. Ao criar, a transferência entra nesta linha, já escolhida: é só conferir e conciliar.
            </span>
          </div>
        )}
      </DialogHeader>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4 [&_.h-11]:h-9 [&_.h-10]:h-9 [&_.text-sm]:text-[13px]">
        <div className="grid grid-cols-[1fr_28px_1fr] items-end gap-2">
          <Campo rotulo="Conta de origem" obrigatorio>
            {pelaLinha ? (
              <Travado texto={origemObj ? nomeDaConta(origemObj) : naLinha?.contaNome ?? "Conta da linha"} />
            ) : (
              <Select
                value={contaOrigem}
                onValueChange={(v) => {
                  setContaOrigem(v);
                  if (v === contaDestino) setContaDestino("");
                  setErro(null);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder={contas ? "Selecione a conta..." : "Carregando as contas..."} />
                </SelectTrigger>
                <SelectContent>
                  {ativas.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {nomeDaConta(c)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Campo>
          <div className="flex h-9 items-center justify-center text-muted-foreground">
            <ArrowRight className="h-4 w-4" />
          </div>
          <Campo rotulo="Conta de destino" obrigatorio>
            <Select
              value={contaDestino}
              onValueChange={(v) => {
                setContaDestino(v);
                setErro(null);
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder={contas ? "Selecione a conta..." : "Carregando as contas..."} />
              </SelectTrigger>
              <SelectContent>
                {ativas.map((c) => (
                  <SelectItem key={c.id} value={c.id} disabled={c.id === contaOrigem}>
                    {nomeDaConta(c)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Campo>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="Data" obrigatorio ajuda={pelaLinha ? undefined : "Em Criar e dar baixa, é a data em que as duas linhas entram no extrato."}>
            {pelaLinha ? (
              <Travado texto={`${data.slice(8, 10)}/${data.slice(5, 7)}/${data.slice(0, 4)}`} />
            ) : (
              <DatePicker
                name="data_transferencia"
                defaultValue={data}
                onDateChange={(d) => {
                  setData(d ? format(d, "yyyy-MM-dd") : "");
                  setErro(null);
                }}
              />
            )}
          </Campo>
          <Campo rotulo="Valor" obrigatorio>
            {pelaLinha ? (
              <Travado texto={brl(valor)} mono />
            ) : (
              <MoedaInput
                onCentavosChange={(c) => {
                  setCentavos(c);
                  setErro(null);
                }}
              />
            )}
          </Campo>
        </div>
        <Campo rotulo="Descrição (opcional)">
          <input
            type="text"
            value={descricao}
            maxLength={200}
            onChange={(e) => setDescricao(e.target.value)}
            placeholder="Ex.: aplicação do caixa do mês"
            className="flex h-9 w-full rounded-lg border border-border bg-white px-3.5 py-2 text-[13px] placeholder:text-muted-foreground/60 focus-visible:border-california-red focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-california-red/15"
          />
        </Campo>
        {cnpjsDiferentes && (
          <div className="flex items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">
            <span className="flex-1">As contas são de CNPJs diferentes: o dinheiro muda de dono. Isso é um mútuo.</span>
            <button
              type="button"
              onClick={() => onMutuo({ origem: contaOrigem, destino: contaDestino, valor: valor || undefined, data })}
              className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-amber-300 bg-white px-2.5 text-[11.5px] font-semibold text-amber-900 hover:bg-amber-100"
            >
              <Handshake className="h-3 w-3" />
              Lançar como mútuo
            </button>
          </div>
        )}
        <div className="overflow-hidden rounded-xl border border-border text-[12.5px]">
          <div className="grid grid-cols-[1fr_auto_auto] items-center gap-4 border-b border-border px-4 py-2.5">
            <span>
              <span className="text-muted-foreground">Sai de</span> <b className="font-semibold">{origemObj?.nome ?? "escolha a origem"}</b>
            </span>
            <span className="font-mono font-semibold text-california-red">{valor ? `− ${brl(valor)}` : "—"}</span>
            <span className="w-[190px] text-right text-muted-foreground">
              {saldoOrigem !== null && (
                <>
                  saldo passa a <b className="font-mono font-semibold text-foreground">{brl(saldoOrigem - valor)}</b>
                </>
              )}
            </span>
          </div>
          <div className="grid grid-cols-[1fr_auto_auto] items-center gap-4 px-4 py-2.5">
            <span>
              <span className="text-muted-foreground">Entra em</span> <b className="font-semibold">{destinoObj?.nome ?? "escolha o destino"}</b>
            </span>
            <span className="font-mono font-semibold text-emerald-700">{valor ? `+ ${brl(valor)}` : "—"}</span>
            <span className="w-[190px] text-right text-muted-foreground">
              {saldoDestino !== null && (
                <>
                  saldo passa a <b className="font-mono font-semibold text-foreground">{brl(saldoDestino + valor)}</b>
                </>
              )}
            </span>
          </div>
        </div>
        <div className="flex items-start gap-2 rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-700" />
          <span>
            Não é receita nem despesa: fica fora do DRE e do fluxo de caixa consolidado. Aparece no extrato das duas contas, e cancelar desfaz as duas linhas juntas.
            Não pede empresa: a conta já diz de qual CNPJ é o dinheiro.
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-2 border-t border-border px-5 py-3">
        {erro && (
          <div className="flex items-start gap-2 rounded-lg border border-california-red/35 bg-california-red/[0.06] px-3 py-2.5 text-[12.5px] text-california-red">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{erro}</span>
          </div>
        )}
        <div className="flex items-center justify-between gap-3">
          <p className="text-[11.5px] text-muted-foreground text-pretty">
            {pelaLinha ? (
              <>
                <strong className="font-semibold text-foreground">Criar</strong> lança a transferência e a põe na linha do banco de {diaMes(data)}: lá, é só conciliar (a saída
                e a entrada na outra conta saem com a data da linha).
              </>
            ) : (
              <>
                <strong className="font-semibold text-foreground">Criar</strong> lança a transferência a transferir.{" "}
                <strong className="font-semibold text-foreground">Criar e dar baixa</strong> registra a transferência agora, com as duas linhas no extrato.
              </>
            )}
          </p>
          <div className="flex shrink-0 items-center gap-2.5">
            <button
              type="button"
              onClick={fechar}
              className="rounded-lg px-3 py-2 text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => registrar(false)}
              disabled={pendente}
              className={
                ofereceBaixa
                  ? "inline-flex items-center gap-2 rounded-lg border border-border bg-white px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted disabled:opacity-50"
                  : "rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50"
              }
            >
              {ofereceBaixa && <CalendarPlus className="h-4 w-4" />}
              {pendente && acao.current === "criar" ? "Criando..." : "Criar"}
            </button>
            {ofereceBaixa && (
              <button
                type="button"
                onClick={() => registrar(true)}
                disabled={pendente}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50"
              >
                <Banknote className="h-4 w-4" />
                {pendente && acao.current === "criar_e_baixar" ? "Criando..." : "Criar e dar baixa"}
              </button>
            )}
          </div>
        </div>
      </div>
      <button type="button" onClick={fechar} aria-label="Fechar" className="sr-only">
        <X />
      </button>
    </div>
  );
}

/** O cartão Mútuo: o formulário de mútuo do sistema, sem mudança. Pela linha
 *  de saída, no modo "linha" (lança e concilia a linha, a origem, a data e o
 *  valor vêm dela); sem linha, no modo "novo". */
export function MutuoNoAvulso({
  cartoes,
  naLinha,
  fechar,
  inicial,
  onTransferencia,
  onMutuoNaLinha,
}: {
  cartoes: React.ReactNode;
  naLinha: LinhaDoBancoDoAvulso | null;
  fechar: () => void;
  inicial?: InicialDoMutuo;
  onTransferencia: (origem: string, destino: string) => void;
  onMutuoNaLinha?: (texto: string) => void;
}) {
  const router = useRouter();
  const pelaLinha = naLinha !== null && Boolean(naLinha.contaId && naLinha.linhaId && onMutuoNaLinha);
  return (
    <div className="flex min-h-0 w-full max-w-full shrink-0 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-elevated">
      <DialogHeader className="border-b border-border px-5 pb-3.5 pt-5">
        <DialogTitle className="flex w-fit flex-wrap items-center gap-2.5">
          <Receipt className="h-4.5 w-4.5 shrink-0 text-california-red" />
          Nova conta avulsa
        </DialogTitle>
        <DialogDescription className="text-xs text-muted-foreground">Dinheiro que muda de dono entre empresas: fica abaixo do Lucro líquido.</DialogDescription>
        {cartoes}
        {naLinha && (
          <div className="mt-2 flex flex-wrap items-center gap-x-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-[12px] text-blue-800">
            <span className="font-semibold">Linha do banco de {diaMes(naLinha.data)}</span>
            <span className="font-mono text-[11px]">{naLinha.historico}</span>
            <span className="font-mono font-semibold tabular-nums">
              {naLinha.valor < 0 ? "− " : "+ "}
              {brl(Math.abs(naLinha.valor))}
            </span>
            <span className="basis-full text-[11.5px] text-blue-700">
              A conta de origem, a data e o valor vêm dela. Ao lançar, o mútuo já concilia esta linha, como o “Lançar mútuo” da Conciliação.
            </span>
          </div>
        )}
      </DialogHeader>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        <MutuoFormComDados
          alvo={
            pelaLinha
              ? {
                  modo: "linha",
                  linha: { id: naLinha!.linhaId!, contaId: naLinha!.contaId!, contaNome: naLinha!.contaNome ?? "", data: naLinha!.data, valor: naLinha!.valor },
                  par: null,
                  parte: null,
                }
              : { modo: "novo", inicial }
          }
          onFechar={fechar}
          onFeito={(texto: string) => {
            fechar();
            if (pelaLinha) return onMutuoNaLinha!(texto);
            avisar(texto);
            router.refresh();
          }}
          onTransferencia={onTransferencia}
        />
      </div>
    </div>
  );
}
