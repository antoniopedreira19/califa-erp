"use client";

/**
 * A carga do histórico dos cartões, no padrão da carga do
 * histórico da planilha financeira (decisão 211): a planilha é lida no
 * navegador e conferida antes, nada grava sem o "Carregar", e a carga se
 * desfaz. As regras estão na decisão 316.
 *
 * Regras:
 *  - O lançamento é reconhecido pelo ID_LANCAMENTO, de uma carga para outra.
 *  - A carga nova substitui a anterior inteira.
 *  - O que foi classificado na tela prevalece sobre a planilha.
 *  - Só entra fatura com vencimento a partir de jan/2023.
 *  - Sem tipo ou subtipo, o lançamento entra como "Verificar".
 *  - Erro (coluna que falta, valor que não é número, ID repetido) impede a
 *    carga inteira; aviso não impede.
 */

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import { lerCompetencia, rotuloCurto } from "@/lib/cartoes/competencia";
import { formatDataEHoraBr } from "@/lib/formatar-data-hora";
import { buscarHistoricoDosCartoes } from "@/lib/historico-cartoes/buscar";
import type { TipoDoHistorico } from "@/lib/historico-cartoes/lancamento";
import { chaveDoCartao } from "@/lib/historico-cartoes/lancamento";
import { TAMANHO_MAXIMO, lerAbasDoXlsx } from "@/lib/historico-cartoes/ler-xlsx";
import {
  LINHAS_POR_PARTE,
  compararComAtiva,
  lerPlanilhaDosCartoes,
  type Conflito,
  type LeituraDaPlanilha,
  type Mudancas,
  type ProblemaDaPlanilha,
} from "@/lib/historico-cartoes/planilha";
import type { HistoricoCartoesCarga } from "@/lib/types";
import { cn, formatCurrency } from "@/lib/utils";
import { concluirCargaDosCartoes, desfazerCargaDosCartoes, gravarParteDosCartoes, iniciarCargaDosCartoes } from "./actions";

/** Uma carga na lista, com o nome de quem carregou. */
export type CargaNaLista = Pick<
  HistoricoCartoesCarga,
  "id" | "arquivo" | "linhas" | "soma" | "vencimento_de" | "vencimento_ate" | "situacao" | "created_at" | "concluida_em"
> & { criada_por_nome: string | null };

/** A planilha lida, com o que muda contra a carga ativa (`null` na primeira). */
interface Lido {
  arquivo: string;
  sha256: string;
  leitura: LeituraDaPlanilha;
  mudancas: Mudancas | null;
}

type Estado =
  | { fase: "escolher"; erro?: string }
  | { fase: "lendo" }
  | { fase: "lido"; lido: Lido }
  | { fase: "enviando"; lido: Lido; feitas: number }
  | { fase: "concluida"; lido: Lido }
  | { fase: "falhou"; lido: Lido; erro: string };

const numero = (n: number) => n.toLocaleString("pt-BR");
const plural = (n: number, um: string, varios: string) => `${numero(n)} ${n === 1 ? um : varios}`;

const SITUACAO: Record<HistoricoCartoesCarga["situacao"], string> = {
  carregando: "Incompleta",
  ativa: "Ativa",
  substituida: "Substituída",
  desfeita: "Desfeita",
  descartada: "Descartada",
};

/** Quantos erros ou avisos a tabela mostra; o total está no aviso de cima. */
const PROBLEMAS_NA_TELA = 200;

/** "jan/23", de uma data ou de um `AAAA-MM`. */
function mes(iso: string | null): string {
  const c = lerCompetencia(iso?.slice(0, 7));
  return c ? rotuloCurto(c) : "—";
}

async function sha256(buffer: ArrayBuffer): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function CargaDosCartoes({ cargas, plano }: { cargas: CargaNaLista[]; plano: TipoDoHistorico[] }) {
  const router = useRouter();
  const [estado, setEstado] = React.useState<Estado>({ fase: "escolher" });
  const [desfazer, setDesfazer] = React.useState<CargaNaLista | null>(null);
  const [desfazendo, setDesfazendo] = React.useState(false);
  const [erroDaLista, setErroDaLista] = React.useState<string | null>(null);
  const entrada = React.useRef<HTMLInputElement>(null);
  const ativa = cargas.find((c) => c.situacao === "ativa") ?? null;

  // Sair da tela no meio do envio para a carga: o navegador pergunta antes.
  React.useEffect(() => {
    if (estado.fase !== "enviando") return;
    const aviso = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", aviso);
    return () => window.removeEventListener("beforeunload", aviso);
  }, [estado.fase]);

  async function escolher(arquivo: File) {
    const recusar = (erro: string) => setEstado({ fase: "escolher", erro });
    if (!/\.xlsx$/i.test(arquivo.name)) return recusar("Escolha um arquivo do Excel (.xlsx).");
    if (arquivo.size > TAMANHO_MAXIMO) return recusar("A planilha passa de 10 MB.");
    setEstado({ fase: "lendo" });
    try {
      const buffer = await arquivo.arrayBuffer();
      const r = lerPlanilhaDosCartoes(await lerAbasDoXlsx(buffer), plano);
      if (!r.ok) return recusar(r.message);
      let mudancas: Mudancas | null = null;
      if (ativa && r.leitura.erros.length === 0) {
        const atual = await buscarHistoricoDosCartoes();
        if (!atual.ok) return recusar(atual.message);
        mudancas = compararComAtiva(r.leitura.linhas, atual.lancamentos, plano);
      }
      setEstado({ fase: "lido", lido: { arquivo: arquivo.name, sha256: await sha256(buffer), leitura: r.leitura, mudancas } });
    } catch (erro) {
      console.error("[historico-cartoes.ler]", erro);
      recusar("Não foi possível abrir a planilha. Abra no Excel, salve de novo como .xlsx e tente outra vez.");
    }
  }

  async function carregar(lido: Lido) {
    const { linhas, total, ignorados } = lido.leitura;
    const falhar = (erro: string) => setEstado({ fase: "falhou", lido, erro });
    setEstado({ fase: "enviando", lido, feitas: 0 });
    try {
      const iniciada = await iniciarCargaDosCartoes({
        arquivo: lido.arquivo,
        sha256: lido.sha256,
        linhas: linhas.length,
        total,
        ignorados,
      });
      if (!iniciada.ok) return falhar(iniciada.message);
      for (let k = 0; k < linhas.length; k += LINHAS_POR_PARTE) {
        const parte = linhas.slice(k, k + LINHAS_POR_PARTE);
        const r = await gravarParteDosCartoes(iniciada.cargaId, parte);
        if (!r.ok) return falhar(r.message);
        setEstado({ fase: "enviando", lido, feitas: k + parte.length });
      }
      const concluida = await concluirCargaDosCartoes(iniciada.cargaId);
      if (!concluida.ok) return falhar(concluida.message);
      setEstado({ fase: "concluida", lido });
      router.refresh();
    } catch (erro) {
      console.error("[historico-cartoes.carregar]", erro);
      falhar("A conexão caiu no meio do envio. Nada mudou: o histórico continua como estava.");
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-border bg-card p-6 shadow-soft">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-california-red/10 text-california-red">
            <FileSpreadsheet className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-foreground">Carregar a planilha</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Excel (.xlsx) com a base dos cartões, até 10 MB. Nada é gravado antes de você conferir.
            </p>
          </div>
        </div>

        <input
          ref={entrada}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="hidden"
          onChange={(e) => {
            const arquivo = e.target.files?.[0];
            e.target.value = "";
            if (arquivo) void escolher(arquivo);
          }}
        />

        <div className="mt-5">
          {estado.fase === "escolher" && (
            <div className="space-y-3">
              <Button onClick={() => entrada.current?.click()}>
                <Upload className="h-4 w-4" />
                Escolher a planilha
              </Button>
              {estado.erro && <Aviso tom="erro">{estado.erro}</Aviso>}
            </div>
          )}

          {estado.fase === "lendo" && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Lendo e conferindo a planilha…
            </p>
          )}

          {estado.fase !== "escolher" && estado.fase !== "lendo" && <Resumo lido={estado.lido} />}

          {estado.fase === "lido" && (
            <div className="mt-4 space-y-4">
              {estado.lido.leitura.erros.length > 0 ? (
                <div className="space-y-2">
                  <Aviso tom="erro">
                    {plural(estado.lido.leitura.erros.length, "erro impede", "erros impedem")} a carga. Corrija na planilha e
                    escolha de novo.
                  </Aviso>
                  <Problemas itens={estado.lido.leitura.erros} />
                </div>
              ) : (
                <>
                  {estado.lido.mudancas && ativa && <OQueMuda mudancas={estado.lido.mudancas} ativa={ativa} />}
                  {estado.lido.leitura.avisos.length > 0 && (
                    <div className="space-y-2">
                      <Aviso tom="alerta">
                        {plural(estado.lido.leitura.avisos.length, "aviso, que não impede", "avisos, que não impedem")} a carga.
                      </Aviso>
                      <Problemas itens={estado.lido.leitura.avisos} />
                    </div>
                  )}
                </>
              )}
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void carregar(estado.lido)} disabled={estado.lido.leitura.erros.length > 0}>
                  Carregar {numero(estado.lido.leitura.linhas.length)} lançamentos
                </Button>
                <Button variant="outline" onClick={() => setEstado({ fase: "escolher" })}>
                  Trocar a planilha
                </Button>
              </div>
            </div>
          )}

          {estado.fase === "enviando" && (
            <div className="mt-4 space-y-2">
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-california-red transition-all"
                  style={{ width: `${Math.round((estado.feitas / estado.lido.leitura.linhas.length) * 100)}%` }}
                />
              </div>
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Gravando {numero(estado.feitas)} de {numero(estado.lido.leitura.linhas.length)}. Não feche esta tela.
              </p>
            </div>
          )}

          {estado.fase === "concluida" && (
            <div className="mt-4 space-y-3">
              <Aviso tom="ok">
                Carga concluída: {numero(estado.lido.leitura.linhas.length)} lançamentos, total de{" "}
                {formatCurrency(estado.lido.leitura.total)}, igual ao da planilha.
              </Aviso>
              <div className="flex flex-wrap gap-2">
                <Button asChild>
                  <Link href="/financeiro/contas-a-pagar?tab=cartao&historico=1">Ver o histórico</Link>
                </Button>
                <Button variant="outline" onClick={() => setEstado({ fase: "escolher" })}>
                  Carregar outra planilha
                </Button>
              </div>
            </div>
          )}

          {estado.fase === "falhou" && (
            <div className="mt-4 space-y-3">
              <Aviso tom="erro">{estado.erro}</Aviso>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void carregar(estado.lido)}>Tentar de novo</Button>
                <Button variant="outline" onClick={() => setEstado({ fase: "escolher" })}>
                  Voltar
                </Button>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-foreground">Cargas</h2>
        {erroDaLista && <Aviso tom="erro">{erroDaLista}</Aviso>}
        {cargas.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border py-12 text-center">
            <p className="text-sm text-muted-foreground">Nenhuma carga ainda.</p>
          </div>
        ) : (
          <div className="relative overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full min-w-[1180px] table-fixed text-sm">
              <colgroup>
                <col />
                <col style={{ width: 170 }} />
                <col style={{ width: 130 }} />
                <col style={{ width: 170 }} />
                <col style={{ width: 130 }} />
                <col style={{ width: 250 }} />
                <col style={{ width: 120 }} />
              </colgroup>
              <thead className="border-b border-border bg-muted/40">
                <tr className="[&>th]:px-4 [&>th]:py-3 [&>th]:font-medium [&>th]:text-muted-foreground">
                  <th className="text-left">Planilha</th>
                  <th className="text-left">Faturas</th>
                  <th className="text-right">Lançamentos</th>
                  <th className="text-right">Total</th>
                  <th className="text-left">Situação</th>
                  <th className="text-left">Carregada</th>
                  <th className="text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {cargas.map((c) => (
                  <tr key={c.id} className="border-b border-border last:border-0 [&>td]:px-4 [&>td]:py-3 [&>td]:align-top">
                    <td className="font-medium">
                      <TruncateTooltip text={c.arquivo} linhas={2} />
                    </td>
                    <td className="tabular-nums">
                      {mes(c.vencimento_de)} a {mes(c.vencimento_ate)}
                    </td>
                    <td className="text-right tabular-nums">{numero(c.linhas)}</td>
                    <td className="text-right font-mono text-xs leading-5">{formatCurrency(c.soma)}</td>
                    <td>
                      <Badge variant={c.situacao === "ativa" ? "soft" : "neutral"}>{SITUACAO[c.situacao]}</Badge>
                    </td>
                    <td className="text-xs text-muted-foreground">
                      <p className="tabular-nums">{formatDataEHoraBr(c.concluida_em ?? c.created_at)}</p>
                      <TruncateTooltip text={c.criada_por_nome ?? "—"} />
                    </td>
                    <td className="text-right">
                      {c.situacao === "ativa" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDesfazer(c)}
                          disabled={estado.fase === "enviando"}
                        >
                          Desfazer
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={desfazer !== null}
        onOpenChange={(aberto) => !aberto && !desfazendo && setDesfazer(null)}
        title={`Desfazer a carga “${desfazer?.arquivo ?? ""}”?`}
        description={`Os ${numero(desfazer?.linhas ?? 0)} lançamentos saem do histórico dos cartões, que fica vazio até a próxima carga. O que foi classificado na tela fica guardado e volta com ela.`}
        confirmLabel="Desfazer"
        variant="destructive"
        pending={desfazendo}
        onConfirm={async () => {
          if (!desfazer) return;
          setDesfazendo(true);
          setErroDaLista(null);
          const r = await desfazerCargaDosCartoes(desfazer.id);
          setDesfazendo(false);
          setDesfazer(null);
          if (!r.ok) {
            setErroDaLista(r.message);
            return;
          }
          setEstado({ fase: "escolher" });
          router.refresh();
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Peças
// ---------------------------------------------------------------------------

function Resumo({ lido: { arquivo, leitura } }: { lido: Lido }) {
  const { linhas, ignorados } = leitura;
  const n = React.useMemo(() => {
    const faturas = new Set<string>();
    const cartoes = new Set<string>();
    let definidos = 0;
    let sugeridos = 0;
    let de = "9999";
    let ate = "";
    for (const l of linhas) {
      const cartao = chaveDoCartao({ cartaoFinal: l.cartao_final, titular: l.titular });
      cartoes.add(cartao);
      faturas.add(`${cartao}|${l.fatura_vencimento}`);
      if (l.tipo_sugerido) sugeridos += 1;
      else if (l.tipo_codigo) definidos += 1;
      if (l.fatura_vencimento < de) de = l.fatura_vencimento;
      if (l.fatura_vencimento > ate) ate = l.fatura_vencimento;
    }
    return { faturas: faturas.size, cartoes: cartoes.size, definidos, sugeridos, de, ate };
  }, [linhas]);
  const blocos: Array<[string, string, string?]> = [
    ["Lançamentos", numero(linhas.length), formatCurrency(leitura.total)],
    ["Faturas", numero(n.faturas), linhas.length > 0 ? `vencem de ${mes(n.de)} a ${mes(n.ate)}` : undefined],
    ["Cartões", numero(n.cartoes)],
    ["Com tipo definido", numero(n.definidos)],
    ["Com tipo sugerido", numero(n.sugeridos)],
    ["Tipo a verificar", numero(linhas.length - n.definidos - n.sugeridos), "entram assim mesmo"],
  ];
  return (
    <div className="space-y-3">
      <div>
        <p className="break-words text-sm font-semibold text-foreground">{arquivo}</p>
        <p className="text-xs text-muted-foreground">
          Aba “{leitura.aba}”
          {ignorados > 0 &&
            ` · ${plural(ignorados, "lançamento ficou", "lançamentos ficaram")} de fora: a fatura venceu antes de jan/23`}
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-6">
        {blocos.map(([rotulo, valor, rodape]) => (
          <div key={rotulo} className="rounded-lg border border-border px-3 py-2">
            <dt className="text-xs text-muted-foreground">{rotulo}</dt>
            <dd className="text-sm font-semibold tabular-nums text-foreground">{valor}</dd>
            {rodape && <dd className="text-xs tabular-nums text-muted-foreground">{rodape}</dd>}
          </div>
        ))}
      </dl>
    </div>
  );
}

function OQueMuda({
  mudancas: m,
  ativa,
}: {
  mudancas: Mudancas;
  ativa: CargaNaLista;
}) {
  const [ver, setVer] = React.useState(false);
  return (
    <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-4">
      <p className="text-sm">
        Substitui a carga ativa <span className="font-semibold">“{ativa.arquivo}”</span>:
      </p>
      <ul className="flex flex-wrap gap-x-8 gap-y-1.5 text-sm">
        <Mudanca n={m.novos} texto={m.novos === 1 ? "novo" : "novos"} />
        <Mudanca n={m.alterados} texto={m.alterados === 1 ? "alterado na planilha" : "alterados na planilha"} />
        <Mudanca n={m.saem} texto={m.saem === 1 ? "sai do histórico" : "saem do histórico"} alerta={m.saem > 0} />
        <Mudanca n={m.iguais} texto="sem mudança" />
      </ul>
      {m.naTela > 0 && (
        <div className="space-y-2 border-t border-border pt-3 text-sm">
          <p>
            <span className="font-semibold">
              {plural(m.naTela, "classificado na tela continua", "classificados na tela continuam")}
            </span>{" "}
            como {m.naTela === 1 ? "está" : "estão"}.
            {m.conflitos.length > 0 && (
              <>
                {" "}
                Em {numero(m.conflitos.length)} a planilha diz outra coisa, e vale a tela.{" "}
                <button
                  type="button"
                  aria-expanded={ver}
                  onClick={() => setVer((v) => !v)}
                  className="font-semibold text-california-red hover:underline"
                >
                  {ver ? "Esconder" : "Ver quais"}
                </button>
              </>
            )}
          </p>
          {m.trocados.length > 0 && (
            <Aviso tom="alerta">
              {plural(m.trocados.length, "lançamento classificado na tela mudou", "lançamentos classificados na tela mudaram")} de
              estabelecimento ou de valor na planilha ({m.trocados.slice(0, 5).map((c) => c.codigo).join(", ")}
              {m.trocados.length > 5 && "…"}). Confira se o ID_LANCAMENTO não foi reaproveitado.
            </Aviso>
          )}
          {ver && (
            <div className="relative max-h-64 overflow-auto rounded-lg border border-border bg-card">
              <table className="w-full min-w-[760px] table-fixed text-xs">
                <colgroup>
                  <col />
                  <col style={{ width: 120 }} />
                  <col style={{ width: "28%" }} />
                  <col style={{ width: "28%" }} />
                </colgroup>
                <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                  <tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:font-medium">
                    <th className="text-left">Estabelecimento</th>
                    <th className="text-right">Valor</th>
                    <th className="text-left">Na tela (fica)</th>
                    <th className="text-left">Na planilha</th>
                  </tr>
                </thead>
                <tbody>
                  {m.conflitos.map((c: Conflito) => (
                    <tr key={c.codigo} className="border-b border-border last:border-0 [&>td]:px-3 [&>td]:py-2 [&>td]:align-top">
                      <td>
                        <TruncateTooltip text={c.estabelecimento} linhas={2} />
                      </td>
                      <td className="text-right font-mono">{formatCurrency(c.valor)}</td>
                      <td className="font-semibold">
                        <TruncateTooltip text={c.naTela} linhas={2} />
                      </td>
                      <td className="text-muted-foreground">
                        <TruncateTooltip text={c.naPlanilha} linhas={2} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Mudanca({ n, texto, alerta }: { n: number; texto: string; alerta?: boolean }) {
  return (
    <li className={cn(alerta && "text-amber-800")}>
      <span className="font-semibold tabular-nums">{numero(n)}</span> {texto}
    </li>
  );
}

function Problemas({ itens }: { itens: ProblemaDaPlanilha[] }) {
  return (
    <div className="relative max-h-64 overflow-auto rounded-lg border border-border">
      <table className="w-full min-w-[640px] table-fixed text-xs">
        <colgroup>
          <col style={{ width: 90 }} />
          <col style={{ width: 220 }} />
          <col />
        </colgroup>
        <thead className="border-b border-border bg-muted/40 text-muted-foreground">
          <tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-left [&>th]:font-medium">
            <th>Linha</th>
            <th>Coluna</th>
            <th>O que houve</th>
          </tr>
        </thead>
        <tbody>
          {itens.slice(0, PROBLEMAS_NA_TELA).map((p, i) => (
            <tr key={i} className="border-b border-border last:border-0 [&>td]:px-3 [&>td]:py-2 [&>td]:align-top">
              <td className="tabular-nums">{p.linha}</td>
              <td className="break-words font-mono">{p.coluna}</td>
              <td>{p.problema}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Aviso({ tom, children }: { tom: "ok" | "alerta" | "erro"; children: React.ReactNode }) {
  const estilo =
    tom === "ok"
      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
      : tom === "alerta"
        ? "border-amber-200 bg-amber-50 text-amber-900"
        : "border-california-red/30 bg-california-red/5 text-foreground";
  const Icone = tom === "ok" ? CheckCircle2 : AlertTriangle;
  return (
    <div
      role={tom === "erro" ? "alert" : "status"}
      className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${estilo}`}
    >
      <Icone className={`mt-0.5 h-4 w-4 shrink-0 ${tom === "erro" ? "text-california-red" : ""}`} />
      <div>{children}</div>
    </div>
  );
}
