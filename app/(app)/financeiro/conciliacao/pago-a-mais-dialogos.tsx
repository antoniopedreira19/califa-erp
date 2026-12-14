"use client";

/**
 * Decisão 290, parte 2: os pop-ups do pagamento a maior por erro, na
 * Conciliação automática.
 *
 * - "Pago a mais": o banco pagou mais que o título; o título sai pelo valor
 *   dele, o excesso vira "02 · Pagamento a maior" (sem job) e fica a
 *   recuperar do fornecedor.
 * - "Os juros eram pago a mais": a linha já conciliada com juros e multa.
 * - "Encerrar": o que não vai voltar; fecha o valor a recuperar sem despesa
 *   nova (o custo já está na DRE desde o pagamento).
 * - "Pagamento em dobro" (02/12/2026): o título pago duas vezes em dois PIX;
 *   a segunda linha inteira vira pagamento a maior a recuperar.
 */

import * as React from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import { cn } from "@/lib/utils";
import { formatBRL } from "@/lib/format";
import type { EntradaDaBaixaEmLote } from "@/lib/financeiro/baixa-em-lote";
import {
  encerrarValorARecuperar,
  reclassificarJurosComoPagoAMais,
  registrarPagoAMaisPelaLinha,
  registrarPagoEmDobroPelaLinha,
  titulosPagosDoMesmoValor,
  type TituloPagoDoMesmoValor,
} from "./actions-dia-a-dia";
import type { ValorARecuperar } from "./a-recuperar-dados";

const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const ddmmaaaa = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const iso = (d: Date | null) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : null);

const MOTIVOS = ["Valor digitado errado", "Pagamento em dobro", "Pago a mais que a NF", "Outro"];

function Motivo({ escolha, setEscolha, texto, setTexto }: { escolha: string; setEscolha: (s: string) => void; texto: string; setTexto: (s: string) => void }) {
  return (
    <div className="space-y-2">
      <div className="text-xs font-semibold">O que aconteceu</div>
      <div className="flex flex-wrap gap-1.5">
        {MOTIVOS.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setEscolha(m)}
            aria-pressed={escolha === m}
            className={cn("h-7 rounded-full border px-3 text-xs font-medium", escolha === m ? "border-foreground bg-foreground text-white" : "border-border bg-white hover:bg-muted")}
          >
            {m}
          </button>
        ))}
      </div>
      <Textarea
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        rows={2}
        placeholder={escolha === "Outro" ? "Descreva o que aconteceu" : "Detalhe (opcional): o valor certo, quem combinou a devolução…"}
        className="text-sm"
      />
    </div>
  );
}

const motivoDe = (escolha: string, texto: string) => (escolha === "Outro" ? texto.trim() : `${escolha}${texto.trim() ? `: ${texto.trim()}` : "."}`);

function Resumo({ linhas }: { linhas: Array<[string, React.ReactNode]> }) {
  return (
    <div className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs">
      {linhas.map(([k, v]) => (
        <div key={k} className="flex items-baseline justify-between gap-4 py-0.5">
          <span className="text-muted-foreground">{k}</span>
          <span className="text-right font-medium">{v}</span>
        </div>
      ))}
    </div>
  );
}

/** A previsão da devolução é opcional (revisão da 290, 02/12/2026): vazia, o
 *  valor fica a recuperar como possibilidade, fora do fluxo de caixa. */
function Previsao({ valor, setValor }: { valor: string; setValor: (s: string) => void }) {
  return (
    <div className="space-y-1.5">
      <div className="text-xs font-semibold">
        Previsão da devolução <span className="font-normal text-muted-foreground">(opcional)</span>
      </div>
      <DatePicker name="previsao_da_devolucao" value={valor} onDateChange={(d) => setValor(iso(d) ?? "")} placeholder="Sem previsão" className="w-[200px]" />
      <p className="text-[11px] text-muted-foreground">
        {valor
          ? "O valor a recuperar entra no fluxo de caixa nesta data."
          : "Sem data, o valor fica a recuperar (para baixar quando voltar, ou encerrar) e não entra no fluxo de caixa."}
      </p>
    </div>
  );
}

/** A linha do resumo com a previsão (ou a falta dela). */
const linhaDaPrevisao = (previsao: string): [string, React.ReactNode] => [
  "Previsão da devolução",
  previsao ? ddmmaaaa(previsao) : "sem previsão · fora do fluxo de caixa",
];

export function DialogoPagoAMais({
  linhaId,
  data,
  banco,
  titulo,
  fornecedor,
  valorDoTitulo,
  item,
  onFechar,
  onFeito,
  onErro,
}: {
  linhaId: string;
  data: string;
  banco: number;
  titulo: string;
  fornecedor: string | null;
  valorDoTitulo: number;
  item: EntradaDaBaixaEmLote["itens"][number];
  onFechar: () => void;
  onFeito: (mensagem: string) => void;
  onErro: (mensagem: string) => void;
}) {
  const excesso = Math.round((Math.abs(banco) - Math.abs(valorDoTitulo)) * 100) / 100;
  const [escolha, setEscolha] = React.useState(MOTIVOS[0]);
  const [texto, setTexto] = React.useState("");
  const [previsao, setPrevisao] = React.useState("");
  const [gravando, setGravando] = React.useState(false);
  const motivo = motivoDe(escolha, texto);
  const gravar = async () => {
    setGravando(true);
    try {
      const r = await registrarPagoAMaisPelaLinha({ linhaId, itens: [item], motivo, previsao });
      if (r.ok) {
        onFechar();
        onFeito(r.mensagem ?? "Linha conciliada.");
      } else onErro(r.message);
    } finally {
      setGravando(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && !gravando && onFechar()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Pago a mais: {formatBRL(excesso)}</DialogTitle>
          <DialogDescription>
            O banco pagou {formatBRL(Math.abs(banco))} e o título é de {formatBRL(Math.abs(valorDoTitulo))}. O título é baixado pelo valor dele, e a diferença fica a recuperar{fornecedor ? ` de ${fornecedor}` : " do fornecedor"}.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Motivo escolha={escolha} setEscolha={setEscolha} texto={texto} setTexto={setTexto} />
          <Previsao valor={previsao} setValor={setPrevisao} />
          <Resumo
            linhas={[
              ["Baixa do título", `${titulo} · ${formatBRL(Math.abs(valorDoTitulo))}`],
              ["A recuperar do fornecedor", <span key="v" className="font-mono">{formatBRL(excesso)}</span>],
              linhaDaPrevisao(previsao),
              ["Na DRE", "02 · Pagamento a maior, sem job, até voltar"],
              ["Linha do banco", `${ddmm(data)} · conciliada`],
            ]}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onFechar} disabled={gravando}>
            Cancelar
          </Button>
          <Button onClick={gravar} disabled={gravando || motivo.length < 5}>
            {gravando ? "Conciliando…" : "Conciliar e registrar o valor a recuperar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * O título pago duas vezes em dois PIX (estende a 290, 02/12/2026): esta linha
 * de saída inteira é o segundo pagamento. A lista traz os títulos já pagos em
 * outra linha do banco com o mesmo valor; o escolhido não muda, e a linha vira
 * pagamento a maior a recuperar do fornecedor dele.
 */
export function DialogoPagoEmDobro({
  linhaId,
  data,
  banco,
  onFechar,
  onFeito,
  onErro,
}: {
  linhaId: string;
  data: string;
  banco: number;
  onFechar: () => void;
  onFeito: (mensagem: string) => void;
  onErro: (mensagem: string) => void;
}) {
  const [titulos, setTitulos] = React.useState<TituloPagoDoMesmoValor[] | null>(null);
  const [erro, setErro] = React.useState<string | null>(null);
  const [escolhido, setEscolhido] = React.useState<string | null>(null);
  const [texto, setTexto] = React.useState("");
  const [previsao, setPrevisao] = React.useState("");
  const [gravando, setGravando] = React.useState(false);
  React.useEffect(() => {
    let vivo = true;
    titulosPagosDoMesmoValor(linhaId).then((r) => {
      if (!vivo) return;
      if (r.ok) {
        setTitulos(r.titulos);
        if (r.titulos.length === 1) setEscolhido(r.titulos[0].lancamentoId);
      } else setErro(r.message);
    });
    return () => {
      vivo = false;
    };
  }, [linhaId]);
  const t = titulos?.find((x) => x.lancamentoId === escolhido) ?? null;
  const motivo = `Pagamento em dobro${texto.trim() ? `: ${texto.trim()}` : "."}`;
  const gravar = async () => {
    if (!t) return;
    setGravando(true);
    try {
      const r = await registrarPagoEmDobroPelaLinha({ linhaId, lancamentoId: t.lancamentoId, motivo, previsao });
      if (r.ok) {
        onFechar();
        onFeito(r.mensagem ?? "Linha conciliada.");
      } else onErro(r.message);
    } finally {
      setGravando(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && !gravando && onFechar()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Pagamento em dobro: {formatBRL(Math.abs(banco))}</DialogTitle>
          <DialogDescription>
            Este PIX pagou de novo um título que já tinha sido pago em outra linha do banco. Escolha o título: a baixa dele não muda, e esta linha inteira fica a recuperar do fornecedor.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="text-xs font-semibold">Título pago da primeira vez</div>
            {erro ? (
              <p className="text-sm text-destructive">{erro}</p>
            ) : titulos === null ? (
              <p className="text-sm text-muted-foreground">Buscando os títulos já pagos com este valor…</p>
            ) : titulos.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nenhum título de {formatBRL(Math.abs(banco))} pago em outra linha do banco a até 60 dias. Se o primeiro pagamento ainda não foi conciliado, concilie-o antes.
              </p>
            ) : (
              <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-border p-1">
                {titulos.map((x) => (
                  <label
                    key={x.lancamentoId}
                    className={cn("flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted", escolhido === x.lancamentoId && "bg-muted")}
                  >
                    <input type="radio" name="titulo_pago_em_dobro" className="mt-1" checked={escolhido === x.lancamentoId} onChange={() => setEscolhido(x.lancamentoId)} />
                    <span className="min-w-0 flex-1">
                      <span className="font-medium">{x.tituloRef}</span>
                      {x.fornecedor ? <span className="text-muted-foreground"> · {x.fornecedor}</span> : null}
                      <span className="block text-xs text-muted-foreground">
                        Pago em {ddmmaaaa(x.pagoEm)}
                        {x.conta ? ` · ${x.conta}` : ""} · linha do banco de {ddmm(x.outraLinhaData)}
                      </span>
                    </span>
                    <span className="font-mono text-xs">{formatBRL(x.valor)}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-semibold">Detalhe (opcional)</div>
            <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={2} placeholder="Ex.: a planilha marca pagamento duplicado; quem combinou a devolução…" className="text-sm" />
          </div>
          <Previsao valor={previsao} setValor={setPrevisao} />
          <Resumo
            linhas={[
              ["Título", t ? `${t.tituloRef} · a baixa não muda` : "escolha acima"],
              ["A recuperar do fornecedor", <span key="v" className="font-mono">{formatBRL(Math.abs(banco))}</span>],
              linhaDaPrevisao(previsao),
              ["Na DRE", "02 · Pagamento a maior, sem job, até voltar"],
              ["Linha do banco", `${ddmm(data)} · conciliada`],
            ]}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onFechar} disabled={gravando}>
            Cancelar
          </Button>
          <Button onClick={gravar} disabled={gravando || !t}>
            {gravando ? "Conciliando…" : "Conciliar e registrar o valor a recuperar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function DialogoReclassificar({
  linhaId,
  data,
  juros,
  titulo,
  onFechar,
  onFeito,
  onErro,
}: {
  linhaId: string;
  data: string;
  juros: number;
  titulo: string;
  onFechar: () => void;
  onFeito: (mensagem: string) => void;
  onErro: (mensagem: string) => void;
}) {
  const [escolha, setEscolha] = React.useState(MOTIVOS[0]);
  const [texto, setTexto] = React.useState("");
  const [previsao, setPrevisao] = React.useState("");
  const [gravando, setGravando] = React.useState(false);
  const motivo = motivoDe(escolha, texto);
  const gravar = async () => {
    setGravando(true);
    try {
      const r = await reclassificarJurosComoPagoAMais({ linhaId, motivo, previsao });
      if (r.ok) {
        onFechar();
        onFeito(r.mensagem ?? "Juros passados a pagamento a maior.");
      } else onErro(r.message);
    } finally {
      setGravando(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && !gravando && onFechar()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Os juros eram pagamento a maior</DialogTitle>
          <DialogDescription>
            Os {formatBRL(juros)} lançados como juros e multa na baixa de {titulo} passam a pagamento a maior, a recuperar do fornecedor. A linha do banco continua conciliada.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Motivo escolha={escolha} setEscolha={setEscolha} texto={texto} setTexto={setTexto} />
          <Previsao valor={previsao} setValor={setPrevisao} />
          <Resumo
            linhas={[
              ["Sai de", "Juros e multa, no centro de custo do título"],
              ["Vai para", "02 · Pagamento a maior, sem job"],
              ["Valor", <span key="v" className="font-mono">{formatBRL(juros)}</span>],
              linhaDaPrevisao(previsao),
            ]}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onFechar} disabled={gravando}>
            Cancelar
          </Button>
          <Button onClick={gravar} disabled={gravando || motivo.length < 5}>
            {gravando ? "Gravando…" : "Passar a pagamento a maior"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function DialogoEncerrar({ ar, onFechar, onFeito, onErro }: { ar: ValorARecuperar; onFechar: () => void; onFeito: (mensagem: string) => void; onErro: (mensagem: string) => void }) {
  const [motivo, setMotivo] = React.useState("");
  const [gravando, setGravando] = React.useState(false);
  const voltou = Math.round((ar.valorOriginal - ar.saldo) * 100) / 100;
  const gravar = async () => {
    setGravando(true);
    try {
      const r = await encerrarValorARecuperar({ avulsaId: ar.avulsaId, motivo });
      if (r.ok) {
        onFechar();
        onFeito(r.mensagem ?? "Valor a recuperar encerrado.");
      } else onErro(r.message);
    } finally {
      setGravando(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && !gravando && onFechar()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Encerrar {ar.codigo ?? "o valor a recuperar"}</DialogTitle>
          <DialogDescription>
            Pago a mais na {ar.tituloRef} em {ddmmaaaa(ar.em)}{ar.fornecedor ? `, ${ar.fornecedor}` : ""}. Faltam voltar {formatBRL(ar.saldo)} de {formatBRL(ar.valorOriginal)}.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <div className="text-xs font-semibold">Por que não vai voltar</div>
          <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} placeholder="Ex.: acordo com o fornecedor para não devolver" className="text-sm" />
        </div>
        <Resumo
          linhas={[
            ["Na DRE", "nada muda: o custo já entrou no pagamento"],
            ["Já voltou", <span key="v" className="font-mono">{formatBRL(voltou)}</span>],
            ["Deixa de ser cobrado", <span key="e" className="font-mono">{formatBRL(ar.saldo)}</span>],
          ]}
        />
        <DialogFooter>
          <Button variant="outline" onClick={onFechar} disabled={gravando}>
            Cancelar
          </Button>
          <Button variant="destructive" onClick={gravar} disabled={gravando || motivo.trim().length < 5}>
            {gravando ? "Encerrando…" : "Encerrar o valor a recuperar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
