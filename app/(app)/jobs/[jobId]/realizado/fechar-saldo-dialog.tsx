"use client";

/**
 * "Fechar saldo" (decisão 359): acerta UMA linha para a conta fechar.
 *
 * Dois jeitos de dizer onde a conta fecha: no orçado de antes (o que sobrou
 * das linhas baixadas ou canceladas entra nesta) ou num faturamento previsto
 * que a pessoa informa. Serve à linha que já existe, pelo "⋯" dela, e à
 * linha nova, pelo botão do último agrupamento e da barra.
 *
 * A conta é a da planilha (`calcularTotaisVersao`, por `simular`): quanto o
 * faturamento muda por real de custo NESTA linha, no tipo de custo dela.
 * Nada é gravado aqui — o valor entra no rascunho do "Editar planilha".
 */

import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { totalQueFecha } from "@/lib/calculos/fechar-saldo";
import { cn, formatCurrency } from "@/lib/utils";

export const NOME_DA_LINHA_DE_SALDO = "Saldo do job";

/** A conta que o pop-up fecha: a do job, ou a do mês no modelo mensal. */
export interface ContaDoSaldo {
  /** Custo orçado de antes da edição. */
  custoAntes: number;
  custoAgora: number;
  faturamentoAntes: number;
  /** O faturamento previsto com a linha neste total (`null` = linha nova). */
  faturamentoCom: (linha: string | null, total: number) => number;
  /** Por que o faturamento previsto não muda mais. `null` = muda. */
  faturamentoTravadoPor: string | null;
  /** "do job", "de outubro". */
  deQuem: string;
}

export interface LinhaDoSaldo {
  id: string;
  nome: string;
  total: number;
  /** O que a linha já tem em PPs. */
  emPPs: number;
  /** Por que ela não pode gerar save. `null` = pode. */
  saveTravadoPor: string | null;
}

type Modo = "antes" | "faturamento";

const emCentavos = (n: number) => Math.round(n * 100);
const paraTexto = (n: number) =>
  n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function lerValor(texto: string): number | null {
  const limpo = texto.replace(/[^\d,.]/g, "").replace(/\./g, "").replace(",", ".");
  if (limpo === "") return null;
  const n = Number(limpo);
  return Number.isFinite(n) ? n : null;
}

export function FecharSaldoDialog({
  conta,
  linha,
  moeda,
  naoFicaAbaixoDasPPs,
  save,
  onFechar,
  onAplicar,
}: {
  conta: ContaDoSaldo;
  /** A linha a ajustar; `null` cria a linha de saldo. */
  linha: LinhaDoSaldo | null;
  moeda: string;
  /** A regra "Realizado acima do orçado" do Comitê está ligada: a errata não
   *  deixa o orçado abaixo das PPs (decisão 238). O servidor confere. */
  naoFicaAbaixoDasPPs: boolean;
  /** A caixa "Gerar save nesta linha". `null` = quem edita não mexe no save. */
  save: { marcado: boolean } | null;
  onFechar: () => void;
  onAplicar: (total: number, gerarSave: boolean) => void;
}) {
  const falta = (emCentavos(conta.custoAntes) - emCentavos(conta.custoAgora)) / 100;
  const fatTravado = conta.faturamentoTravadoPor !== null;
  const [modo, setModo] = React.useState<Modo>(
    falta === 0 && linha !== null && !fatTravado ? "faturamento" : "antes",
  );
  const [texto, setTexto] = React.useState("");
  const [gerarSave, setGerarSave] = React.useState(save?.marcado ?? false);
  const campo = React.useRef<HTMLInputElement>(null);

  const id = linha?.id ?? null;
  const atual = linha?.total ?? 0;
  const alvo = lerValor(texto);
  const dinheiro = (n: number) => `${n < 0 ? "−" : ""}${formatCurrency(Math.abs(n), moeda)}`;
  const nome = linha ? linha.nome.split("\n")[0].trim() : NOME_DA_LINHA_DE_SALDO;

  const faturamentoAgora = conta.faturamentoCom(id, atual);
  const novo =
    modo === "antes"
      ? (emCentavos(atual) + emCentavos(falta)) / 100
      : alvo === null
        ? null
        : totalQueFecha(atual, alvo, (t) => conta.faturamentoCom(id, t));
  const faltaInformar = modo === "faturamento" && alvo === null;
  const mudou = novo !== null && emCentavos(novo) !== emCentavos(atual);
  const cabe = novo !== null && emCentavos(novo) >= (linha ? 0 : 1);
  const abaixoDasPPs =
    mudou &&
    cabe &&
    linha !== null &&
    linha.emPPs > 0 &&
    novo! < atual &&
    emCentavos(novo!) < emCentavos(linha.emPPs);
  const pode = mudou && cabe && !(abaixoDasPPs && naoFicaAbaixoDasPPs);

  const aviso = faltaInformar
    ? null
    : novo === null
      ? "Esta linha não entra no faturamento. Escolha outra."
      : !mudou
        ? modo === "antes"
          ? "O custo orçado já está igual ao de antes: não há saldo para fechar."
          : "O faturamento previsto já está nesse valor."
        : !cabe
          ? linha
            ? `Esta linha teria de ficar negativa (${dinheiro(novo)}). Baixe ou cancele outras linhas primeiro.`
            : modo === "antes"
              ? `O custo orçado está ${dinheiro(Math.abs(falta))} acima do de antes. Baixe ou cancele linhas primeiro.`
              : "O faturamento previsto de agora já passa desse valor. Baixe ou cancele linhas primeiro."
          : abaixoDasPPs
            ? naoFicaAbaixoDasPPs
              ? `Esta linha já tem ${dinheiro(linha!.emPPs)} em Pedidos de Produção e ficaria em ${dinheiro(novo)}. Pela regra do Comitê, o orçado não fica abaixo das PPs.`
              : `Esta linha já tem ${dinheiro(linha!.emPPs)} em Pedidos de Produção: o orçado dela fica abaixo do realizado.`
            : null;

  const saveTravadoPor = linha?.saveTravadoPor ?? null;
  const aplicar = () => {
    if (pode) onAplicar(novo!, gerarSave && saveTravadoPor === null);
  };

  const opcao = (
    m: Modo,
    titulo: string,
    descricao: React.ReactNode,
    travada: boolean,
    dentro?: React.ReactNode,
  ) => (
    <div
      className={cn(
        "rounded-xl border px-4 py-3 transition-colors",
        modo === m ? "border-california-red/50 bg-california-red/[0.03]" : "border-border bg-white",
        travada ? "opacity-60" : "hover:border-california-red/30",
      )}
    >
      <label className={cn("flex items-start gap-3", travada ? "cursor-not-allowed" : "cursor-pointer")}>
        <input
          type="radio"
          name="fechar-saldo"
          className="mt-1 h-3.5 w-3.5 flex-none accent-california-red"
          checked={modo === m}
          disabled={travada}
          onChange={() => setModo(m)}
        />
        <span className="min-w-0">
          <span className="block text-[13px] font-semibold text-foreground">{titulo}</span>
          <span className="mt-0.5 block text-[12px] leading-relaxed text-muted-foreground">{descricao}</span>
        </span>
      </label>
      {dentro}
    </div>
  );

  React.useEffect(() => {
    if (modo === "faturamento") campo.current?.focus();
  }, [modo]);

  // O pop-up nasce dentro da planilha: teclas e cliques dele sobem pela
  // árvore do React e não podem chegar à navegação das células.
  const segura = (e: React.SyntheticEvent) => e.stopPropagation();

  return (
    <Dialog open onOpenChange={(aberto) => !aberto && onFechar()}>
      <DialogContent className="max-w-[500px]" onKeyDown={segura} onClick={segura} onPointerDown={segura}>
        <DialogHeader>
          <DialogTitle className="text-[19px]">Fechar saldo</DialogTitle>
          <DialogDescription>
            {linha ? (
              <>
                Ajusta o valor da linha <b className="font-semibold text-foreground">{nome}</b> para a conta fechar.
              </>
            ) : (
              <>Cria a linha “{NOME_DA_LINHA_DE_SALDO}” no fim do agrupamento, com o valor que falta.</>
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-w-0 flex-col gap-2.5" role="radiogroup" aria-label="Como calcular a linha">
          {opcao(
            "antes",
            "Voltar ao orçado de antes",
            <>
              O custo orçado {conta.deQuem} volta a {dinheiro(conta.custoAntes)}.
            </>,
            false,
          )}
          {opcao(
            "faturamento",
            "Definir um novo faturamento previsto",
            conta.faturamentoTravadoPor ??
              `A linha ${linha ? "fica" : "entra"} com o custo que leva o faturamento ${conta.deQuem} a esse valor.`,
            fatTravado,
            modo === "faturamento" ? (
              <div className="mt-2.5 pl-[26px]">
                <div className="flex items-center gap-2 rounded-lg border border-border bg-white px-3 py-2 focus-within:border-california-red/50">
                  <span className="font-mono text-[13px] text-muted-foreground">{moeda === "BRL" ? "R$" : moeda}</span>
                  <input
                    ref={campo}
                    value={texto}
                    inputMode="decimal"
                    placeholder={paraTexto(conta.faturamentoAntes)}
                    aria-label="Novo faturamento previsto"
                    onChange={(e) => setTexto(e.target.value)}
                    onBlur={() => alvo !== null && setTexto(paraTexto(alvo))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") aplicar();
                    }}
                    className="w-full bg-transparent text-right font-mono text-[14px] font-semibold outline-none placeholder:font-normal placeholder:text-muted-foreground/60"
                  />
                </div>
              </div>
            ) : null,
          )}
        </div>

        <div className="min-w-0 rounded-xl bg-muted/50 px-4 py-3 text-[12.5px]">
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-muted-foreground">Faturamento previsto agora</span>
            <span className="font-mono tabular-nums text-muted-foreground">{dinheiro(faturamentoAgora)}</span>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-4">
            <span className="font-semibold text-foreground">{linha ? "Custo desta linha" : "Linha de saldo (custo)"}</span>
            <span className="whitespace-nowrap font-mono text-[15px] font-bold tabular-nums text-foreground">
              {linha && (
                <span className="mr-2 text-[12px] font-normal text-muted-foreground">
                  {dinheiro(atual)}
                  {pode && " →"}
                </span>
              )}
              {pode ? dinheiro(novo!) : linha ? "" : "—"}
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-4">
            <span className="text-muted-foreground">Faturamento previsto com a linha</span>
            <span className="font-mono font-semibold tabular-nums text-foreground">
              {pode ? dinheiro(conta.faturamentoCom(id, novo!)) : "—"}
            </span>
          </div>
          {aviso && (
            <p
              role="alert"
              className={cn(
                "mt-2.5 border-t border-border pt-2.5 text-[12px] leading-relaxed",
                pode ? "text-[#c2410c]" : "text-california-red",
              )}
            >
              {aviso}
            </p>
          )}
        </div>

        {save && (
          <label
            className={cn(
              "flex min-w-0 items-start gap-3 rounded-xl border border-border px-4 py-3",
              saveTravadoPor ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:border-california-red/30",
            )}
          >
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 flex-none accent-california-red"
              checked={gerarSave && saveTravadoPor === null}
              disabled={saveTravadoPor !== null}
              onChange={(e) => setGerarSave(e.target.checked)}
            />
            <span>
              <span className="block text-[13px] font-semibold text-foreground">Gerar save nesta linha</span>
              <span className="mt-0.5 block text-[12px] leading-relaxed text-muted-foreground">
                {saveTravadoPor ?? "Vai ao financeiro junto com a errata; aprovado, vira crédito do cliente."}
              </span>
            </span>
          </label>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button type="button" disabled={!pode} onClick={aplicar}>
            {linha ? "Ajustar linha" : "Criar linha"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
