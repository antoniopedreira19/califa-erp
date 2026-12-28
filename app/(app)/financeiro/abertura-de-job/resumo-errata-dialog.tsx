"use client";

/**
 * O resumo das erratas, no mural de abertura.
 *
 * Desde 14/09/2026 (decisão do Tiago) mostra TODAS as erratas que a
 * revisão vai tratar — as registradas depois da última foto da abertura —,
 * com o efeito somado no topo e cada uma listada embaixo. Antes mostrava só
 * a última, e a primeira de duas erratas sumia da conferência.
 *
 * É só o essencial para o financeiro decidir se entra na revisão agora — o
 * detalhe linha a linha fica na planilha do job. A conferência de valores
 * continua acontecendo na tela de abertura de sempre, que agora chega
 * pré-carregada com os números da errata.
 *
 * Do design `Planilha Interna - Alterar Orcado (Errata).dc.html` (projeto
 * Claude Design `69342d83`), 27/08/2026.
 */

import * as React from "react";
import Link from "next/link";
import { CornerUpLeft, FilePenLine, ListTree } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { cn, formatCurrency } from "@/lib/utils";
import type { FilaLinha, SaveFilaLinha } from "./fila-list";
import { IconeSave, rotuloDoSave } from "./icone-save";
import {
  nomeDaErrata,
  nomeDosSaves,
  pedidosDaFila,
  revisaoSemOsSaves,
  voltamComAErrata,
} from "./liberacao-unica";
import { BlocoDaDevolucao } from "./devolucao-da-errata";
import { SeloDaFila } from "./fila-celulas";
import { LinhaDeEstrutura } from "@/app/(app)/jobs/[jobId]/realizado/errata-confirmar-dialog";
import { resumoDaEstrutura } from "@/lib/calculos/organizacao-errata";

function dataHora(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function corDoDelta(delta: number): string {
  if (delta > 0) return "text-[#c2410c]";
  if (delta < 0) return "text-[#047857]";
  return "text-muted-foreground";
}

function Par({
  rotulo,
  antes,
  depois,
}: {
  rotulo: string;
  antes: number | null;
  depois: number | null;
}) {
  if (antes === null || depois === null) {
    return (
      <div className="flex items-center justify-between gap-4 py-1.5">
        <span className="text-[12.5px] text-muted-foreground">{rotulo}</span>
        <span className="text-[12.5px] text-muted-foreground">
          não registrado
        </span>
      </div>
    );
  }
  const delta = depois - antes;
  return (
    <div className="flex items-center justify-between gap-4 py-1.5">
      <span className="text-[12.5px] text-muted-foreground">{rotulo}</span>
      <div className="flex items-baseline gap-2 whitespace-nowrap">
        <span className="font-mono text-[11.5px] text-muted-foreground line-through">
          {formatCurrency(antes)}
        </span>
        <span className="font-mono text-[13px] font-bold text-foreground">
          {formatCurrency(depois)}
        </span>
        <span className={cn("font-mono text-[11.5px] font-bold", corDoDelta(delta))}>
          {delta === 0
            ? formatCurrency(0)
            : `${delta > 0 ? "+" : "−"}${formatCurrency(Math.abs(delta))}`}
        </span>
      </div>
    </div>
  );
}

/** "1 alterada · 2 novas · 0 canceladas". A remoção só aparece quando
 *  houver: desde a decisão 151 a errata cancela a linha, e "removida" ficou
 *  para o histórico. */
function linhasAfetadas(l: {
  linhasAlteradas: number;
  linhasNovas: number;
  linhasRemovidas: number;
  linhasCanceladas: number;
}): string {
  return (
    `${l.linhasAlteradas} alterada${l.linhasAlteradas === 1 ? "" : "s"} · ` +
    `${l.linhasNovas} nova${l.linhasNovas === 1 ? "" : "s"} · ` +
    `${l.linhasCanceladas} cancelada${l.linhasCanceladas === 1 ? "" : "s"}` +
    (l.linhasRemovidas > 0
      ? ` · ${l.linhasRemovidas} removida${l.linhasRemovidas === 1 ? "" : "s"}`
      : "")
  );
}

/** O efeito de uma errata num número: "+R$ 2.243,47", na cor do delta. */
function Delta({
  antes,
  depois,
}: {
  antes: number | null;
  depois: number | null;
}) {
  if (antes === null || depois === null) return <span>não registrado</span>;
  const delta = depois - antes;
  return (
    <span className={cn("font-mono font-bold", corDoDelta(delta))}>
      {delta === 0
        ? formatCurrency(0)
        : `${delta > 0 ? "+" : "−"}${formatCurrency(Math.abs(delta))}`}
    </span>
  );
}

const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export function ResumoErrataDialog({
  job,
  saves,
  onDevolver,
  onOpenChange,
}: {
  job: FilaLinha | null;
  /** Abre a devolução da errata (decisão 333). */
  onDevolver: () => void;
  /**
   * Os pedidos de save deste job que aguardam o financeiro (decisão 099).
   * O job com errata de valores E pedido de save aparece nas duas faixas
   * da fila, e o resumo da revisão lista as duas coisas. `[]` sem pedido.
   */
  saves: SaveFilaLinha[];
  onOpenChange: (aberto: boolean) => void;
}) {
  const r = job?.revisao ?? null;
  // Decisão 360: com save aguardando, a conferência é uma só. As erratas dos
  // saves não se repetem: a seção deles, embaixo, já os mostra.
  const pedidos = pedidosDaFila(saves);
  const juntos = r !== null && r.podeDevolver && pedidos.length > 0;
  const daErrata = r && juntos ? revisaoSemOsSaves(r) : r;
  const erratas = daErrata?.erratas ?? [];
  const quantas = erratas.length;
  const unica = quantas === 1 ? erratas[0] : null;
  const save = nomeDosSaves(pedidos);
  const errata = nomeDaErrata(r);
  const voltam = juntos ? voltamComAErrata(pedidos) : [];
  const botaoFinal = juntos ? `Aprovar ${errata.nome} e ${save.nome}` : "Registrar revisão de abertura";

  return (
    <Dialog open={job !== null && r !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] max-w-[520px] overflow-y-auto">
        {job && r && daErrata && (
          <>
            <DialogHeader>
              <div className="flex items-start gap-3">
                <div className="mt-0.5 rounded-lg bg-california-red/10 p-2">
                  <FilePenLine className="h-4.5 w-4.5 text-california-red" />
                </div>
                <div className="min-w-0">
                  <DialogTitle className="text-[19px]">
                    {juntos
                      ? `Resumo ${errata.varias ? "das erratas" : "da errata"} e d${save.comArtigo}`
                      : quantas > 1
                        ? `Resumo das ${quantas} erratas`
                        : "Resumo da errata"}
                  </DialogTitle>
                  <DialogDescription className="pt-1.5 text-[13px] leading-relaxed">
                    <span className="font-mono font-semibold text-[#b3323c]">
                      {job.codigo}
                    </span>{" "}
                    {job.nome}
                    {unica
                      ? ` · ${unica.autorNome ?? "—"} · ${dataHora(unica.em)}`
                      : quantas > 1
                        ? ` · desde ${dataHora(erratas[0].em)}`
                        : ""}
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            <div className="space-y-4 pt-1">
              <BlocoDaDevolucao revisao={r} />

              {/* Decisão 162: a errata só reorganizou a planilha. Ela devolve
                  o job ao mural como qualquer errata, e o financeiro sabe de
                  cara que não há número novo para conferir. */}
              {r.soOrganizacao && (
                <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3">
                  <ListTree className="mt-0.5 h-4 w-4 flex-none text-emerald-700" />
                  <div className="space-y-1">
                    <p className="text-[12.5px] font-semibold text-emerald-900">
                      Nenhum valor foi alterado
                    </p>
                    <p className="text-[11.5px] leading-relaxed text-emerald-900/80">
                      {quantas > 1 ? "As erratas só reorganizaram" : "A errata só reorganizou"} a
                      planilha do job: itens mudaram de lugar ou de agrupamento, ou
                      agrupamentos foram renomeados. Faturamento, valor do job e
                      custos seguem os mesmos.
                    </p>
                  </div>
                </div>
              )}

              {unica && (
                <div className="rounded-xl border border-border bg-muted/30 px-3.5 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                      Descrição
                    </p>
                    {/* Decisão 363. */}
                    {unica.comImportacao && (
                      <SeloDaFila
                        tipo="planilhaImportada"
                        dica="Esta errata foi feita importando uma planilha."
                      />
                    )}
                  </div>
                  <p className="mt-1 text-[12.5px] italic leading-relaxed text-foreground">
                    “{unica.descricao}”
                    {unica.pedidoQueNaoVale && (
                      <span className="ml-1.5 rounded-full bg-muted px-2 py-[1px] text-[10.5px] font-semibold not-italic uppercase tracking-wide text-muted-foreground">
                        {unica.pedidoQueNaoVale === "cancelado"
                          ? "pedido cancelado"
                          : "save recusado"}
                      </span>
                    )}
                  </p>
                </div>
              )}

              <div className="rounded-xl border border-border px-3.5 py-2">
                <Par
                  rotulo="Faturamento previsto"
                  antes={r.faturamentoAntes}
                  depois={r.faturamentoDepois}
                />
                <Par
                  rotulo="Valor do job · orçado"
                  antes={r.valorJobAntes}
                  depois={r.valorJobDepois}
                />
                <div className="flex items-center justify-between gap-4 py-1.5">
                  <span className="text-[12.5px] text-muted-foreground">
                    Linhas afetadas
                  </span>
                  <span className="text-[12.5px] font-semibold text-foreground">
                    {r.soOrganizacao ? "nenhuma" : linhasAfetadas(daErrata)}
                  </span>
                </div>
                {r.organizacao.length > 0 && (
                  <div className="flex items-center justify-between gap-4 py-1.5">
                    <span className="text-[12.5px] text-muted-foreground">
                      Organização
                    </span>
                    <span className="text-right text-[12.5px] font-semibold text-foreground">
                      {resumoDaEstrutura(r.organizacao).join(" · ")}
                    </span>
                  </div>
                )}
              </div>

              {/* Decisão 233: os parâmetros do job que a produção mudou pela
                  errata — já valem no job, como as linhas. */}
              {r.parametros.length > 0 && (
                <div className="rounded-xl border border-border">
                  <p className="border-b border-border px-3.5 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                    O que mudou nos parâmetros
                  </p>
                  <ul className="divide-y divide-border">
                    {r.parametros.map((c) => (
                      <li key={c.rotulo} className="flex items-center justify-between gap-3 px-3.5 py-2">
                        <span className="text-[12.5px] text-foreground">{c.rotulo}</span>
                        <span className="flex items-baseline gap-2 whitespace-nowrap font-mono text-[11.5px]">
                          <span className="text-muted-foreground">{c.de}</span>
                          <span className="text-muted-foreground">→</span>
                          <span className="font-bold text-foreground">{c.para}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* O que mudou na organização, como o GP confirmou. */}
              {r.organizacao.length > 0 && (
                <div className="rounded-xl border border-border">
                  <p className="border-b border-border px-3.5 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                    O que mudou na organização
                  </p>
                  <ul className="divide-y divide-border">
                    {r.organizacao.map((m, k) => (
                      <li key={`${m.tipo}:${m.chave}:${k}`} className="flex items-center gap-2 px-3.5 py-2">
                        <LinhaDeEstrutura m={m} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Com mais de uma, cada errata na ordem em que aconteceu —
                  o topo é o efeito somado, isto é o que aconteceu. */}
              {quantas > 1 && (
                <div className="rounded-xl border border-border">
                  <p className="border-b border-border px-3.5 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                    Erratas desta revisão · da mais antiga à mais recente
                  </p>
                  <ol className="divide-y divide-border">
                    {erratas.map((e, i) => (
                      <li key={e.errataId} className="px-3.5 py-2.5">
                        <p className="text-[12.5px] leading-relaxed text-foreground">
                          <span className="font-mono text-[11.5px] font-bold text-muted-foreground">
                            {i + 1}.
                          </span>{" "}
                          <span className="italic">“{e.descricao}”</span>
                          {/* Pedido de save que já não vale (24/09/2026). */}
                          {e.pedidoQueNaoVale && (
                            <span className="ml-1.5 rounded-full bg-muted px-2 py-[1px] text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                              {e.pedidoQueNaoVale === "cancelado"
                                ? "pedido cancelado"
                                : "save recusado"}
                            </span>
                          )}
                        </p>
                        {e.comImportacao && (
                          <div className="mt-1 flex">
                            <SeloDaFila
                              tipo="planilhaImportada"
                              dica="Esta errata foi feita importando uma planilha."
                            />
                          </div>
                        )}
                        <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                          {e.autorNome ?? "—"} · {dataHora(e.em)} ·{" "}
                          {e.soOrganizacao
                            ? `nenhum valor alterado · ${resumoDaEstrutura(e.organizacao).join(" · ")}`
                            : linhasAfetadas(e)}
                          {e.parametros.length > 0 &&
                            ` · ${e.parametros.length === 1 ? "1 parâmetro" : `${e.parametros.length} parâmetros`}`}
                        </p>
                        <p className="mt-0.5 flex flex-wrap gap-x-3 text-[11.5px] text-muted-foreground">
                          <span>
                            faturamento{" "}
                            <Delta antes={e.faturamentoAntes} depois={e.faturamentoDepois} />
                          </span>
                          <span>
                            valor do job{" "}
                            <Delta antes={e.valorJobAntes} depois={e.valorJobDepois} />
                          </span>
                        </p>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {/* Os saves que aguardam aprovação neste job (decisão 099):
                  aprovados no mesmo registro (decisão 360). Com a errata
                  devolvida, cada um segue na própria linha da faixa Saves. */}
              {saves.length > 0 && (
                <div className="rounded-xl border border-border">
                  <p className="border-b border-border px-3.5 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                    {saves.length === 1
                      ? "Save aguardando aprovação"
                      : `Saves aguardando aprovação · ${saves.length}`}
                  </p>
                  <ul className="divide-y divide-border">
                    {saves.map((sv) => (
                      <li
                        key={sv.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="inline-flex items-center gap-1.5 text-[12.5px] text-foreground">
                            <IconeSave
                              tipo={sv.tipo}
                              origens={sv.origens.map((o) => o.codigo)}
                            />
                            {rotuloDoSave(sv.tipo, sv.grupoNome, sv.itemDescricao)}
                          </p>
                          <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                            {[sv.enviadoPorNome, sv.enviado_em_label]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono text-[12.5px] font-semibold">
                          {formatCurrency(sv.valor)}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="border-t border-border px-3.5 py-2 text-[11.5px] leading-relaxed text-muted-foreground">
                    {juntos
                      ? save.plural
                        ? `${maiuscula(save.comArtigo)} são aprovados junto com ${errata.comArtigo}, no mesmo registro da revisão. Para deixar algum de fora, desmarque na revisão.`
                        : `${maiuscula(save.comArtigo)} é aprovado junto com ${errata.comArtigo}, no mesmo registro da revisão. Para deixar ${save.comArtigo} de fora, desmarque na revisão.`
                      : "Cada save se aprova pela faixa Saves da fila. Registrar esta revisão não aprova nenhum deles."}
                  </p>
                </div>
              )}

              {r.soOrganizacao ? (
                <p className="text-[12px] leading-relaxed text-muted-foreground">
                  Como nenhum número mudou, na tela de abertura basta conferir e
                  terminar em &ldquo;Registrar revisão de abertura&rdquo;. O job
                  segue aberto; o faturamento fica bloqueado até a revisão ser
                  registrada.
                </p>
              ) : (
              <p className="text-[12px] leading-relaxed text-muted-foreground">
                Na tela de abertura você reconfere{" "}
                <strong className="font-semibold text-foreground">
                  previsão de recebimento
                </strong>
                ,{" "}
                <strong className="font-semibold text-foreground">
                  curva de desembolso
                </strong>{" "}
                e{" "}
                <strong className="font-semibold text-foreground">
                  competência
                </strong>
                {quantas > 1
                  ? " sobre os números depois de todas as erratas acima"
                  : ""}
                . O formulário já abre editável, e termina em
                &ldquo;{botaoFinal}&rdquo;. O job segue aberto; o faturamento
                fica bloqueado até a revisão ser registrada.
              </p>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  className="inline-flex items-center rounded-lg border border-border bg-white px-3.5 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:border-[#d7d7d7] hover:text-foreground"
                >
                  Fechar
                </button>
                {r.podeDevolver && (
                  <button
                    type="button"
                    onClick={onDevolver}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3.5 py-2 text-xs font-semibold text-california-red transition-colors hover:border-california-red hover:bg-california-red/5"
                  >
                    <CornerUpLeft className="h-3.5 w-3.5" />
                    {voltam.length > 0
                      ? `Devolver ${errata.nome} e ${nomeDosSaves(voltam).nome}`
                      : quantas > 1
                        ? "Devolver erratas"
                        : "Devolver errata"}
                  </button>
                )}
                {/* O registro da abertura de um job JÁ ABERTO mora em
                    `/financeiro/jobs/[jobId]` — é lá que
                    `editarRegistroDaAbertura` roda e apaga
                    `abertura_em_revisao`. `/financeiro/abertura-de-job/
                    [jobId]` só atende quem ainda está
                    `aguardando_abertura` e redireciona todo o resto para
                    a página do job: o botão devolvia o financeiro para
                    uma tela de leitura e a revisão não tinha como ser
                    encerrada — o job ficava preso fora do faturamento
                    para sempre (31/08/2026). */}
                <Link
                  href={`/financeiro/jobs/${job.id}`}
                  prefetch={false}
                  className="inline-flex items-center gap-2 rounded-lg bg-california-red px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-california-red-hover"
                >
                  <FilePenLine className="h-3.5 w-3.5" />
                  {juntos ? `Revisar ${errata.nome} e ${save.nome}` : "Revisar abertura"}
                </Link>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
