"use client";

/**
 * O histórico da abertura na tela — decisão 059 (08/09/2026).
 *
 * Três peças, para dois momentos do mesmo formulário:
 *
 *   * `HistoricoDaAbertura` — a faixa do topo no job já aberto: a
 *     abertura e cada revisão ou edição depois dela, uma linha por foto,
 *     cada uma com o seu "Visualizar". Substituiu a faixa "somente
 *     leitura · aberto em … por …", que só sabia da abertura.
 *   * `ResumoDaAberturaAnterior` — a faixa do topo durante a REVISÃO:
 *     a errata que pediu a revisão e a abertura anterior em uma linha,
 *     com o botão que abre a foto inteira. É o que a pessoa olha enquanto
 *     reconfere previsão, curva e competência sobre os números novos. Na
 *     aprovação de save (decisão 099) a mesma faixa vira "Aprovação de
 *     save · revisão da abertura", com a linha do save no topo.
 *   * `FotoDaAberturaDialog` — a foto inteira, em leitura: registro,
 *     rateio, parcelas de recebimento e cronograma de desembolsos.
 *
 * Nada aqui grava. A foto é imutável por desenho.
 */

import * as React from "react";
import {
  ChevronDown,
  ChevronUp,
  Eye,
  FilePenLine,
  History,
  Landmark,
  Lock,
  Pencil,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn, formatCurrency } from "@/lib/utils";
import {
  rateioLabel,
  rotuloDaFoto,
  type FotoDaAbertura,
  type LinhaPrevisaoFoto,
} from "@/lib/types";
import { BlocoDaDevolucao } from "../devolucao-da-errata";
import type { RevisaoDeErrata } from "../dados";
import { formatDataBr, formatDataHoraBr } from "../formatos";
import type { AprovacaoDeSave } from "../aprovacao-save";
import { IconeSave } from "../icone-save";
import { nomeDaErrata, nomeDosSaves, revisaoSemOsSaves, type SaveJunto } from "../liberacao-unica";
import { resumoDaEstrutura } from "@/lib/calculos/organizacao-errata";

/** "08/09/2026 · 03:30 · Tiago Mendonça" */
function quandoEQuem(foto: FotoDaAbertura): string {
  return [foto.registradoEmLabel, foto.registradoPorNome]
    .filter(Boolean)
    .join(" · ");
}

// ---------------------------------------------------------------------
// A faixa do job aberto: uma linha por foto
// ---------------------------------------------------------------------

export function HistoricoDaAbertura({
  fotos,
  onEditar,
}: {
  fotos: FotoDaAbertura[];
  /** "Editar registro". Ausente quando o job não aceita edição. */
  onEditar?: () => void;
}) {
  const [aberta, setAberta] = React.useState<FotoDaAbertura | null>(null);
  // A lista abre mostrando só a versão mais recente (decisão do Tiago,
  // 08/09/2026): é ela que o formulário abaixo reflete, e as anteriores
  // só interessam a quem foi procurá-las. Da mais nova para a mais
  // antiga, para a linha visível ser sempre a primeira.
  const [expandido, setExpandido] = React.useState(false);
  const atual = fotos[fotos.length - 1] ?? null;
  const anteriores = fotos.length - 1;
  const visiveis = React.useMemo(() => {
    const desc = [...fotos].reverse();
    return expandido ? desc : desc.slice(0, 1);
  }, [fotos, expandido]);

  return (
    <div className="rounded-2xl border border-border bg-card shadow-soft">
      <div className="flex flex-wrap items-center gap-2.5 px-[18px] py-3">
        <Lock className="h-3.5 w-3.5 text-muted-foreground" />
        <span className="text-[12.5px] font-semibold">
          Registro da abertura · somente leitura
        </span>
        <span className="text-[12.5px] text-muted-foreground">
          {atual
            ? `o formulário abaixo mostra o registro como está desde ${atual.registradoEmLabel}`
            : "o registro como foi confirmado"}
        </span>
        {onEditar && (
          <button
            type="button"
            onClick={onEditar}
            className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3.5 py-[7px] text-[12.5px] font-semibold transition-colors hover:border-california-red hover:text-california-red"
          >
            <Pencil className="h-3.5 w-3.5" />
            Editar registro
          </button>
        )}
      </div>

      {fotos.length > 0 && (
        <ul className="divide-y divide-border border-t border-border">
          {visiveis.map((foto) => (
            <li
              key={foto.id}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 px-[18px] py-2"
            >
              <History className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span className="text-[12.5px] font-semibold">
                {rotuloDaFoto(foto)}
              </span>
              {foto.erratas.length > 0 && (
                <span
                  title={foto.erratas.map((e) => `“${e.titulo}”`).join(" · ")}
                  className="max-w-[360px] truncate text-[12px] italic text-muted-foreground"
                >
                  {foto.erratas.length === 1
                    ? `“${foto.erratas[0].titulo}”`
                    : `${foto.erratas.length} erratas · ${foto.erratas.map((e) => `“${e.titulo}”`).join(" · ")}`}
                </span>
              )}
              <span className="font-mono text-[11.5px] text-muted-foreground">
                {quandoEQuem(foto)}
              </span>
              {foto.reconstituida && (
                <span
                  title="Foto montada em 08/09/2026 do registro como estava naquele dia — antes disso a abertura não guardava foto."
                  className="rounded-full border border-amber-200 bg-amber-50 px-2 py-[1px] text-[10px] font-semibold text-amber-700"
                >
                  reconstituída
                </span>
              )}
              <button
                type="button"
                onClick={() => setAberta(foto)}
                className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-[5px] text-[12px] font-semibold transition-colors hover:bg-muted"
              >
                <Eye className="h-3.5 w-3.5 text-muted-foreground" />
                Visualizar
              </button>
            </li>
          ))}
          {anteriores > 0 && (
            <li className="px-[18px] py-1.5">
              <button
                type="button"
                onClick={() => setExpandido((v) => !v)}
                className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-muted-foreground transition-colors hover:text-foreground"
              >
                {expandido ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
                {expandido
                  ? "Ocultar as versões anteriores"
                  : anteriores === 1
                    ? "Ver a versão anterior"
                    : `Ver as ${anteriores} versões anteriores`}
              </button>
            </li>
          )}
        </ul>
      )}

      <FotoDaAberturaDialog
        foto={aberta}
        onOpenChange={(o) => !o && setAberta(null)}
      />
    </div>
  );
}

// ---------------------------------------------------------------------
// A faixa da revisão: a errata e a abertura anterior
// ---------------------------------------------------------------------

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

/** Antes → depois de um número da linha do save, no formato da faixa. */
function AntesDepois({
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
      <span className="text-[12px] text-muted-foreground">
        {rotulo} não registrado
      </span>
    );
  }
  return (
    <span className="text-[12px] text-muted-foreground">
      {rotulo}{" "}
      <span className="font-mono line-through">{formatCurrency(antes)}</span>{" "}
      <span className="font-mono font-semibold text-foreground">
        {formatCurrency(depois)}
      </span>
    </span>
  );
}

export function ResumoDaAberturaAnterior({
  foto,
  revisao,
  aprovacaoSave,
  savesJuntos,
  alteracaoDaPlanilha,
}: {
  /** A última foto — o registro que a revisão vai substituir. */
  foto: FotoDaAbertura | null;
  revisao: RevisaoDeErrata | null;
  /** O pedido de save que esta revisão aprova (decisão 099), ou `null`. */
  aprovacaoSave: AprovacaoDeSave | null;
  /** Os saves que aguardam junto da errata (decisão 360), marcados ou não.
   *  `[]` quando a revisão é só de um dos dois. */
  savesJuntos: readonly SaveJunto[];
  /**
   * A alteração do "Editar planilha" que esta revisão acompanha, ainda não
   * gravada (opção C, 30/10/2026), ou `null`. Obrigatória: quem não tem
   * manda `null`.
   */
  alteracaoDaPlanilha: {
    faturamentoAntes: number;
    faturamentoDepois: number;
    linhas: number;
    campos: Array<{ rotulo: string; de: string; para: string }>;
    onVoltar: () => void;
  } | null;
}) {
  const [aberta, setAberta] = React.useState(false);

  // Na aprovação a errata do próprio pedido não se repete na lista: a
  // linha do save, logo abaixo do título, já é ela. As outras erratas
  // pendentes continuam — o registro desta revisão também as trata.
  const erratas = (revisao?.erratas ?? []).filter(
    (e) => !aprovacaoSave?.errataId || e.errataId !== aprovacaoSave.errataId,
  );
  const juntos = savesJuntos.length > 0;
  const outras: RevisaoDeErrata | null =
    revisao && juntos
      ? revisaoSemOsSaves(revisao)
      : revisao && aprovacaoSave
      ? {
          ...revisao,
          erratas,
          faturamentoAntes: erratas[0]?.faturamentoAntes ?? null,
          faturamentoDepois: erratas[erratas.length - 1]?.faturamentoDepois ?? null,
          linhasAlteradas: erratas.reduce((t, e) => t + e.linhasAlteradas, 0),
          linhasNovas: erratas.reduce((t, e) => t + e.linhasNovas, 0),
          linhasRemovidas: erratas.reduce((t, e) => t + e.linhasRemovidas, 0),
          linhasCanceladas: erratas.reduce((t, e) => t + e.linhasCanceladas, 0),
          organizacao: erratas.flatMap((e) => e.organizacao),
          soOrganizacao: erratas.length > 0 && erratas.every((e) => e.soOrganizacao),
        }
      : revisao;
  const gera = aprovacaoSave?.tipo === "gera";

  return (
    <div className="rounded-2xl border border-california-red/30 bg-california-red/[0.04] px-[18px] py-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <FilePenLine className="h-3.5 w-3.5 text-california-red" />
        <span className="text-[12.5px] font-semibold">
          {aprovacaoSave
            ? juntos
              ? `${nomeDaErrata(revisao).varias ? "Erratas" : "Errata"} e ${nomeDosSaves(aprovacaoSave.tipos.map((tipo) => ({ tipo }))).nome} · revisão da abertura`
              : "Aprovação de save · revisão da abertura"
            : alteracaoDaPlanilha
              ? "Revisão da abertura junto com a alteração da planilha"
              : "Revisão da abertura após errata"}
        </span>
        <span className="text-[12.5px] text-muted-foreground">
          {outras?.soOrganizacao && !aprovacaoSave
            ? "nenhum valor foi alterado — registre a revisão para liberar o faturamento; a data e o usuário da abertura não mudam"
            : "reconfira previsão de recebimento, curva de desembolso e competência sobre os números novos — a data e o usuário da abertura não mudam"}
        </span>
      </div>

      {/* A linha do save que esta revisão aprova: item, crédito ou
          consumo, quem enviou e quando, e o número que ele move — o valor
          do job no save, o faturamento previsto no consumo (os números
          gravados no pedido). */}
      {aprovacaoSave && (
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-border bg-white px-3.5 py-2.5">
          <IconeSave
            tipo={aprovacaoSave.tipo}
            origens={aprovacaoSave.origens.map((o) => o.codigo)}
          />
          <span className="text-[12.5px] font-semibold">
            {[aprovacaoSave.grupoNome, aprovacaoSave.itemDescricao]
              .filter(Boolean)
              .join(" · ")}
          </span>
          {/* Envio em lote (decisão 325): as linhas do envio, que se aprova
              inteiro. */}
          {aprovacaoSave.linhasDoLote.length > 0 && (
            <span className="text-[12px] text-muted-foreground">
              {aprovacaoSave.linhasDoLote.map((l) => l.itemDescricao).join(" · ")}
            </span>
          )}
          <span className="text-[12px] text-muted-foreground">
            {aprovacaoSave.tipos.length > 1 ? "crédito e consumo" : gera ? "crédito" : "consumo"}{" "}
            <span className="font-mono font-semibold text-foreground">
              {formatCurrency(aprovacaoSave.valor)}
            </span>
            {!gera && aprovacaoSave.origens.length > 0 && (
              <>
                {" "}
                · saldo de{" "}
                <span className="font-mono">
                  {aprovacaoSave.origens.map((o) => o.codigo).join(", ")}
                </span>
              </>
            )}
          </span>
          <span className="font-mono text-[11.5px] text-muted-foreground">
            {[aprovacaoSave.enviadoPorNome, aprovacaoSave.enviadoEmLabel]
              .filter(Boolean)
              .join(" · ")}
          </span>
          {aprovacaoSave.tipos.includes("gera") && (
            <AntesDepois
              rotulo="valor do job"
              antes={aprovacaoSave.valorJobAntes}
              depois={aprovacaoSave.valorJobDepois}
            />
          )}
          {aprovacaoSave.tipos.includes("consome") && (
            <AntesDepois
              rotulo="faturamento previsto"
              antes={aprovacaoSave.faturamentoPrevistoAntes}
              depois={aprovacaoSave.faturamentoPrevistoDepois}
            />
          )}
        </div>
      )}

      {/* A alteração da planilha que esta revisão grava junto: nada dela
          foi gravado ainda, e a planilha continua aberta para voltar. */}
      {alteracaoDaPlanilha && (
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[12px] leading-relaxed text-muted-foreground">
          <span>
            <span className="font-semibold text-foreground">Nada foi gravado ainda</span> · alteração da
            planilha em andamento · faturamento previsto{" "}
            <span className="font-mono line-through">
              {formatCurrency(alteracaoDaPlanilha.faturamentoAntes)}
            </span>{" "}
            <span className="font-mono font-semibold text-foreground">
              {formatCurrency(alteracaoDaPlanilha.faturamentoDepois)}
            </span>
            {alteracaoDaPlanilha.linhas > 0 &&
              ` · ${alteracaoDaPlanilha.linhas} ${alteracaoDaPlanilha.linhas === 1 ? "linha alterada" : "linhas alteradas"}`}
            {alteracaoDaPlanilha.campos.map((c) => ` · ${c.rotulo} ${c.de} → ${c.para}`).join("")}
          </span>
          <button
            type="button"
            onClick={alteracaoDaPlanilha.onVoltar}
            className="font-semibold text-california-red hover:underline"
          >
            Voltar à planilha
          </button>
        </p>
      )}

      {/* TODAS as erratas desde a última foto (decisão do Tiago,
          14/09/2026): a revisão trata todas, e o financeiro precisa saber
          exatamente o que mudou desde a abertura que ele conferiu. */}
      {outras && outras.erratas.length > 1 && (
        <p className="mt-1.5 text-[12px] leading-relaxed text-muted-foreground">
          <span className="font-semibold text-foreground">
            {outras.erratas.length} erratas
          </span>{" "}
          desde a abertura anterior · faturamento previsto{" "}
          <span className="font-mono line-through">
            {formatCurrency(outras.faturamentoAntes ?? 0)}
          </span>{" "}
          <span className="font-mono font-semibold text-foreground">
            {formatCurrency(outras.faturamentoDepois ?? 0)}
          </span>{" "}
          · {linhasAfetadas(outras)}
        </p>
      )}
      {outras && outras.erratas.length > 0 && (
        <ol
          className={
            outras.erratas.length > 1 ? "mt-1 space-y-0.5 pl-1" : "mt-1.5"
          }
        >
          {outras.erratas.map((e, i) => (
            <li
              key={e.errataId}
              className="text-[12px] leading-relaxed text-muted-foreground"
            >
              {outras.erratas.length > 1 ? (
                <span className="font-mono text-[11px] font-bold">{i + 1}. </span>
              ) : (
                "Errata "
              )}
              <span className="italic text-foreground">“{e.descricao}”</span>
              {/* O pedido que gerou esta errata já não vale (24/09/2026):
                  a errata fica no histórico, mas não conta. */}
              {e.pedidoQueNaoVale && (
                <span className="ml-1.5 rounded-full bg-muted px-2 py-[1px] text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {e.pedidoQueNaoVale === "cancelado"
                    ? "pedido cancelado"
                    : "save recusado"}
                </span>
              )}
              {e.autorNome ? ` · ${e.autorNome}` : ""} ·{" "}
              {formatDataHoraBr(e.em)} ·{" "}
              {/* Decisão 162: a errata que só reorganizou a planilha não tem
                  número novo — o financeiro lê isso aqui, sem conferir. */}
              {e.soOrganizacao ? (
                <>
                  <span className="font-semibold text-emerald-800">
                    nenhum valor alterado: os itens só foram reorganizados
                  </span>{" "}
                  ({resumoDaEstrutura(e.organizacao).join(" · ")})
                </>
              ) : (
                <>
                  faturamento previsto{" "}
                  <span className="font-mono line-through">
                    {formatCurrency(e.faturamentoAntes ?? 0)}
                  </span>{" "}
                  <span className="font-mono font-semibold text-foreground">
                    {formatCurrency(e.faturamentoDepois ?? 0)}
                  </span>{" "}
                  · {linhasAfetadas(e)}
                  {e.organizacao.length > 0 &&
                    ` · ${resumoDaEstrutura(e.organizacao).join(" · ")}`}
                </>
              )}
              {/* Decisão 233: os parâmetros do job que a errata mudou. */}
              {e.parametros.length > 0 && (
                <>
                  {" · parâmetros: "}
                  {e.parametros.map((c, k) => (
                    <React.Fragment key={c.rotulo}>
                      {k > 0 && ", "}
                      {c.rotulo}{" "}
                      <span className="font-mono line-through">{c.de}</span>{" "}
                      <span className="font-mono font-semibold text-foreground">{c.para}</span>
                    </React.Fragment>
                  ))}
                </>
              )}
            </li>
          ))}
        </ol>
      )}

      {revisao && (!aprovacaoSave || juntos) && <BlocoDaDevolucao revisao={revisao} className="mt-2.5" />}

      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-border bg-white px-3.5 py-2.5">
        <History className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        {foto ? (
          <>
            <span className="text-[12.5px] font-semibold">
              Abertura anterior · {rotuloDaFoto(foto)}
            </span>
            <span className="font-mono text-[11.5px] text-muted-foreground">
              {quandoEQuem(foto)}
            </span>
            <span className="text-[12px] text-muted-foreground">
              faturamento previsto{" "}
              <span className="font-mono text-foreground">
                {formatCurrency(foto.faturamentoPrevisto ?? 0)}
              </span>{" "}
              · custo previsto{" "}
              <span className="font-mono text-foreground">
                {formatCurrency(foto.custoPrevisto ?? 0)}
              </span>{" "}
              {foto.impostoPrevisto !== null && (
                <>
                  · impostos previstos{" "}
                  <span className="font-mono text-foreground">
                    {formatCurrency(foto.impostoPrevisto)}
                  </span>{" "}
                </>
              )}
              · competência{" "}
              <span className="font-mono text-foreground">
                {rateioLabel(foto.competencias)}
              </span>{" "}
              · {foto.recebimento.length}{" "}
              {foto.recebimento.length === 1 ? "parcela" : "parcelas"} ·{" "}
              {foto.curva.length}{" "}
              {foto.curva.length === 1 ? "data de custo" : "datas de custo"}
            </span>
            <button
              type="button"
              onClick={() => setAberta(true)}
              className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-[5px] text-[12px] font-semibold transition-colors hover:border-california-red hover:text-california-red"
            >
              <Eye className="h-3.5 w-3.5" />
              Ver abertura anterior
            </button>
          </>
        ) : (
          <span className="text-[12.5px] text-muted-foreground">
            Este job não tem foto da abertura anterior.
          </span>
        )}
      </div>

      <FotoDaAberturaDialog
        foto={aberta ? foto : null}
        onOpenChange={(o) => !o && setAberta(false)}
      />
    </div>
  );
}

// ---------------------------------------------------------------------
// A foto inteira, em leitura
// ---------------------------------------------------------------------

function Linha({
  rotulo,
  valor,
  mono,
}: {
  rotulo: string;
  valor: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-[12.5px] text-muted-foreground">{rotulo}</span>
      <span
        className={cn(
          "text-right text-[12.5px] font-semibold",
          mono && "font-mono",
        )}
      >
        {valor}
      </span>
    </div>
  );
}

function TabelaPrevisao({
  titulo,
  linhas,
  total,
  vazio,
}: {
  titulo: string;
  linhas: Array<LinhaPrevisaoFoto & { rotulo?: string | null }>;
  total: number;
  vazio: string;
}) {
  const soma = linhas.reduce((s, l) => s + l.valor, 0);
  return (
    <div className="rounded-xl border border-border">
      <div className="flex items-baseline justify-between border-b border-border bg-muted/50 px-3.5 py-2">
        <span className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
          {titulo}
        </span>
        <span className="font-mono text-[11.5px] font-semibold">
          {formatCurrency(total)}
        </span>
      </div>
      {linhas.length === 0 ? (
        <p className="px-3.5 py-2.5 text-[12px] text-muted-foreground">
          {vazio}
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {linhas.map((l, i) => (
            <li
              key={`${l.data_prevista}-${i}`}
              className="flex items-center justify-between gap-3 px-3.5 py-1.5"
            >
              <span className="font-mono text-[11px] text-muted-foreground">
                {String(i + 1).padStart(2, "0")}
              </span>
              {l.rotulo && (
                <span className="w-[96px] text-[12px] font-semibold">{l.rotulo}</span>
              )}
              <span className="flex-1 font-mono text-[12px]">
                {formatDataBr(l.data_prevista)}
              </span>
              <span className="font-mono text-[12px] font-semibold">
                {formatCurrency(l.valor)}
              </span>
              <span className="w-14 text-right font-mono text-[11px] text-muted-foreground">
                {total > 0
                  ? `${((l.valor / total) * 100).toFixed(1).replace(".", ",")}%`
                  : "—"}
              </span>
            </li>
          ))}
          {Math.abs(soma - total) >= 0.005 && (
            <li className="px-3.5 py-1.5 text-[11px] text-amber-700">
              As linhas somam {formatCurrency(soma)} — não fecham com o total
              registrado.
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

export function FotoDaAberturaDialog({
  foto,
  onOpenChange,
}: {
  foto: FotoDaAbertura | null;
  onOpenChange: (aberto: boolean) => void;
}) {
  return (
    <Dialog open={foto !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] max-w-[640px] overflow-y-auto">
        {foto && (
          <>
            <DialogHeader>
              <div className="flex items-start gap-3">
                <div className="mt-0.5 rounded-lg bg-california-red/10 p-2">
                  <Landmark className="h-[18px] w-[18px] text-california-red" />
                </div>
                <div className="min-w-0">
                  <DialogTitle className="text-[19px]">
                    {rotuloDaFoto(foto)}
                  </DialogTitle>
                  <DialogDescription className="pt-1 text-[12.5px] leading-relaxed">
                    Registrada em {quandoEQuem(foto)}
                    {foto.erratas.length > 0 ? (
                      <>
                        {" "}
                        · {foto.erratas.length === 1 ? "errata" : "erratas"}{" "}
                        <span className="italic text-foreground">
                          {foto.erratas.map((e) => `“${e.titulo}”`).join(" · ")}
                        </span>
                      </>
                    ) : null}
                    {foto.reconstituida && (
                      <>
                        {" "}
                        ·{" "}
                        <span className="text-amber-700">
                          reconstituída em 08/09/2026 do registro como estava
                          naquele dia
                        </span>
                      </>
                    )}
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            <div className="space-y-4 pt-1">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {[
                  { rotulo: "Valor do job", valor: foto.valorJob },
                  { rotulo: "Faturamento previsto", valor: foto.faturamentoPrevisto },
                  { rotulo: "Custo previsto", valor: foto.custoPrevisto },
                  { rotulo: "Impostos previstos", valor: foto.impostoPrevisto },
                ].map((c) => (
                  <div
                    key={c.rotulo}
                    className="rounded-xl border border-border bg-muted/30 px-3 py-2.5"
                  >
                    <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                      {c.rotulo}
                    </p>
                    <p className="mt-0.5 font-mono text-[14px] font-bold">
                      {c.valor === null ? "—" : formatCurrency(c.valor)}
                    </p>
                  </div>
                ))}
              </div>

              <div className="flex flex-col gap-2 rounded-xl border border-border px-4 py-3.5">
                <Linha rotulo="Nome do job" valor={foto.nomeFinanceiro ?? "—"} />
                <Linha rotulo="Projeto" valor={foto.projetoLabel ?? "—"} />
                <Linha rotulo="Categoria" valor={foto.categoriaNome ?? "—"} />
                <Linha rotulo="Serviço" valor={foto.servicoNome ?? "—"} />
                <Linha rotulo="Marca" valor={foto.marcaNome ?? "—"} />
                <Linha rotulo="Empresa" valor={foto.empresaNome ?? "—"} />
                <Linha rotulo="Regional" valor={foto.regionalNome ?? "—"} />
                <Linha
                  rotulo="Competência"
                  valor={rateioLabel(foto.competencias)}
                  mono
                />
                <Linha
                  rotulo="Conta de recebimento"
                  valor={foto.contaRecebimentoLabel ?? "Não definida"}
                />
                <Linha
                  rotulo="Conta de pagamento"
                  valor={foto.contaPagamentoLabel ?? "Não definida"}
                />
                <Linha
                  rotulo="Conta dos impostos"
                  valor={
                    foto.impostos === null
                      ? "—"
                      : (foto.contaImpostosLabel ?? "Não definida")
                  }
                />
              </div>

              <TabelaPrevisao
                titulo="Parcelas de recebimento"
                linhas={foto.recebimento}
                total={foto.faturamentoPrevisto ?? 0}
                vazio="Sem faturamento previsto — nenhuma parcela."
              />
              <TabelaPrevisao
                titulo="Cronograma de desembolsos"
                linhas={foto.curva}
                total={foto.custoPrevisto ?? 0}
                vazio="Sem desembolso previsto pela California — nenhuma data."
              />
              <TabelaPrevisao
                titulo="Recolhimento de impostos"
                linhas={foto.impostos ?? []}
                total={foto.impostoPrevisto ?? 0}
                vazio={
                  foto.impostos === null
                    ? "Registro anterior à previsão de impostos (23/09/2026)."
                    : "Sem imposto a recolher pela California — nenhuma data."
                }
              />
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
