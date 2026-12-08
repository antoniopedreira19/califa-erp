"use client";

/**
 * O aviso da PP que ainda não é título, clicada no "Adicionar lançamento"
 * (pedido do Tiago, 08/12/2026): ela não entra na linha. Diz o que falta e
 * quem faz; na em avaliação, "Abrir a PP para aprovar" abre a tela da PP do
 * Contas a Pagar, com a data de pagamento já na da linha do banco. Aprovada,
 * a PP vira título e a página relê: ela passa a aparecer como "em aberto".
 */
import * as React from "react";
import { Clock, FileX2, Loader2, Lock, Send } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PPTela } from "../contas-a-pagar/pp-tela";
import type { PPRow } from "../contas-a-pagar/pedidos-compra-list";
import type { EstabelecimentoDaNota } from "../contas-a-pagar/pp-dossie";
import type { CartaoOption } from "@/components/financeiro/forma-pagamento-field";
import type { FiscalDaAprovacaoPP } from "@/lib/fiscal/aprovacao-da-pp";
import type { PlanoContaSubtipo, PlanoContaTipo } from "@/lib/types";
import { carregarPPDaConciliacao } from "./actions-pp-sem-titulo";
import type { PPSemTitulo } from "./pp-sem-titulo-dados";

const ddmm = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "—");
const moeda = (v: number) => "R$ " + Math.abs(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function oQueFalta(pp: PPSemTitulo) {
  if (pp.status === "em_avaliacao")
    return {
      icone: Clock,
      titulo: `${pp.codigo} ainda está em avaliação`,
      texto: `Enviada ao financeiro em ${ddmm(pp.enviadaEm)} e ainda não aprovada. Só o título aprovado entra na conciliação: aprove a PP agora (a data de pagamento já vem com a do banco) e ela aparece na lista como “em aberto”, pronta para esta linha.`,
      quem: "Financeiro",
    };
  if (pp.status === "rejeitada")
    return {
      icone: FileX2,
      titulo: `${pp.codigo} foi rejeitada`,
      texto: `Rejeitada em ${ddmm(pp.rejeitadaEm)}${pp.motivoRejeicao ? `: “${pp.motivoRejeicao.replace(/[.\s]+$/, "")}”` : ""}. Quem resolve é a produção: cancela e refaz a PP (decisão 153). A nova chega em avaliação, e aí pode ser aprovada e conciliada.`,
      quem: "Produção",
    };
  return {
    icone: Send,
    titulo: `${pp.codigo} ainda não foi enviada`,
    texto: `A produção criou a PP em ${ddmm(pp.criadaEm)} e não a enviou ao financeiro. Quem envia é a produção (o GP do job). Enviada, ela chega em avaliação, e aí pode ser aprovada e conciliada.`,
    quem: "Produção",
  };
}

export interface AlvoSemTitulo {
  pp: PPSemTitulo;
  /** A data da linha do banco: a data de pagamento sugerida na aprovação. */
  dataDoBanco: string;
}

export function AvisoPPSemTitulo({
  alvo,
  onFechar,
  tenantId,
  tipos,
  subtipos,
  cartoes,
  onAprovada,
}: {
  alvo: AlvoSemTitulo | null;
  onFechar: () => void;
  tenantId: string;
  tipos: PlanoContaTipo[];
  subtipos: PlanoContaSubtipo[];
  cartoes: CartaoOption[];
  /** A PP foi aprovada pela tela: o aviso verde da aba. */
  onAprovada: (texto: string) => void;
}) {
  const [tela, setTela] = React.useState<{ pp: PPRow; fiscal: FiscalDaAprovacaoPP; estabelecimentos: EstabelecimentoDaNota[] } | null>(null);
  const [abrindo, setAbrindo] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);
  React.useEffect(() => {
    setTela(null);
    setErro(null);
  }, [alvo?.pp.id]);
  if (!alvo) return null;
  const pp = alvo.pp;

  const abrirPP = async () => {
    setAbrindo(true);
    setErro(null);
    try {
      const r = await carregarPPDaConciliacao(pp.id);
      if (r.ok) setTela({ pp: r.pp, fiscal: r.fiscal, estabelecimentos: r.estabelecimentos });
      else setErro(r.message);
    } catch {
      setErro("Não foi possível abrir a PP. Tente de novo.");
    } finally {
      setAbrindo(false);
    }
  };
  const fecharTela = (aprovou: boolean) => {
    setTela(null);
    onFechar();
    if (aprovou) onAprovada(`${pp.codigo} aprovada: já está no “Adicionar lançamento” como em aberto.`);
  };

  if (tela) {
    // A tela do financeiro só aprova a em avaliação; as outras abrem em leitura.
    return tela.pp.status === "em_avaliacao" ? (
      <PPTela
        pp={tela.pp}
        open
        onOpenChange={(a) => !a && fecharTela(false)}
        tenantId={tenantId}
        cartoes={cartoes}
        tipos={tipos}
        subtipos={subtipos}
        fiscal={tela.fiscal}
        dataDePagamentoSugerida={alvo.dataDoBanco}
        onAprovadaNaConciliacao={() => fecharTela(true)}
      />
    ) : (
      <PPTela pp={tela.pp} open onOpenChange={(a) => !a && fecharTela(false)} somenteLeitura estabelecimentos={tela.estabelecimentos} />
    );
  }

  const f = oQueFalta(pp);
  const Icone = f.icone;
  const aprova = pp.status === "em_avaliacao";
  return (
    <Dialog open onOpenChange={(a) => !a && onFechar()}>
      <DialogContent className="max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Icone className="h-4 w-4 text-amber-700" />
            {f.titulo}
          </DialogTitle>
          <DialogDescription>Não é título ainda: não entra na conciliação.</DialogDescription>
        </DialogHeader>
        <div className="rounded-lg bg-muted/50 px-3 py-2.5">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 text-sm font-semibold">
              {pp.codigo} · {pp.servico}
            </span>
            <span className="whitespace-nowrap font-mono text-xs font-semibold text-california-red">− {moeda(pp.valor)}</span>
          </div>
          {pp.fornecedor && <div className="text-xs text-muted-foreground">{pp.fornecedor}</div>}
        </div>
        <p className="text-sm leading-relaxed text-foreground/90">{f.texto}</p>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Lock className="h-3.5 w-3.5" />
          Quem faz: <strong className="font-semibold text-foreground">{f.quem}</strong>
        </div>
        {erro && <p className="text-sm font-medium text-california-red">{erro}</p>}
        <DialogFooter>
          <button type="button" onClick={onFechar} className="inline-flex h-9 items-center rounded-lg border border-border bg-white px-3 text-sm font-semibold hover:bg-muted">
            {aprova ? "Agora não" : "Entendi"}
          </button>
          <button
            type="button"
            disabled={abrindo}
            onClick={abrirPP}
            className={
              aprova
                ? "inline-flex h-9 items-center gap-2 rounded-lg bg-california-red px-3 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
                : "inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-white px-3 text-sm font-semibold hover:bg-muted disabled:opacity-60"
            }
          >
            {abrindo && <Loader2 className="h-4 w-4 animate-spin" />}
            {aprova ? "Abrir a PP para aprovar" : "Ver a PP"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
