"use client";

/**
 * O pop-up que fecha a errata.
 *
 * Ele é o último lugar em que dá para voltar atrás, então mostra as três
 * coisas que a errata muda — o que aconteceu com cada linha, o total do
 * orçado e o par faturamento/valor do job — e pede a **descrição**, que é
 * obrigatória: é ela que vai para o histórico, para o fio da Comunicação e
 * para a fila de abertura do financeiro.
 *
 * Do design `Planilha Interna - Alterar Orcado (Errata).dc.html` (projeto
 * Claude Design `69342d83`), 27/08/2026.
 *
 * Desde a decisão 159 (08/10/2026) o pop-up tem dois modos: quem REGISTRA
 * (GP e administrador) envia ao financeiro, com a descrição obrigatória;
 * quem PREPARA (o produtor) deixa a errata pronta para envio, com a
 * descrição opcional. Aberto a partir da errata pronta, o campo já vem com
 * a descrição que ela trouxe.
 */

import * as React from "react";
import { AlertCircle, ArrowRight, CalendarPlus, FilePenLine, Landmark, Send, UserCheck } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { cn, formatCurrency } from "@/lib/utils";
import { rotuloMesCurto } from "@/lib/calculos/meses-trimestre";
import { ERRATA, PLANEJADO } from "@/app/(app)/_planilha/blocos";
import type { MudancaDeEstrutura, MudancaErrata } from "./errata-rascunho";

interface ParDeValores {
  antes: number;
  depois: number;
}

interface Props {
  open: boolean;
  onOpenChange: (aberto: boolean) => void;
  jobCodigo: string;
  jobNome: string;
  /** Decisão 337: a errata de remanejamento do job já enviado para
   *  faturamento — a nota não muda. */
  depoisDoEnvio?: boolean;
  /** Revisão da 337: faturado por inteiro pelo Novo faturamento. */
  fechadoPeloFinanceiro?: boolean;
  resumo: string;
  mudancas: MudancaErrata[];
  /** O que a errata muda na organização da planilha (decisão 162). */
  estrutura: MudancaDeEstrutura[];
  /** Decisão 219: os meses do trimestre que esta errata inclui no job, com
   *  quantos itens cada um leva. O deixado vazio não entra. */
  mesesNovos: Array<{ mes: string; itens: number }>;
  orcado: ParDeValores;
  faturamento: ParDeValores;
  valorJob: ParDeValores;
  moeda: string;
  /** Alguma linha nova ainda está sem descrição. */
  faltaNomear: boolean;
  salvando: boolean;
  erro: string | null;
  onConfirmar: (descricao: string) => void;
  /** Decisão 159: o GP e o administrador REGISTRAM (enviam ao financeiro,
   *  descrição obrigatória); o produtor PREPARA — deixa a errata pronta
   *  para envio, com a descrição opcional. */
  modo: "registra" | "prepara";
  /** A errata é uma errata pronta para envio: quem preparou, quando e a
   *  descrição que deixou (o campo já abre com ela). */
  pronta: { autorNome: string; quando: string; descricao: string | null } | null;
  /** Decisão 226: as linhas vermelhas novas que entram FORA da errata (pela
   *  chave do rascunho), com o agrupamento de cada uma. */
  vermelhasForaDaErrata: Array<{ chave: string; grupo: string }>;
  /** Os agrupamentos novos só de linhas vermelhas, que nascem junto com
   *  elas fora da errata (revisão de 29/10/2026). */
  gruposForaDaErrata: string[];
  /** Decisão 233: os parâmetros do job que a errata muda (de → para, nos
   *  rótulos do modelo). Vazio quando ela não mexe neles. */
  parametros: Array<{ rotulo: string; de: string; para: string }>;
  /** Decisão 359: as linhas com save definido nesta edição. */
  saves: Array<{ chave: string; item: string; tipo: "gera" | "consome"; valor: number }>;
}

function corDoDelta(delta: number): string {
  if (delta > 0) return "text-[#c2410c]";
  if (delta < 0) return "text-[#047857]";
  return "text-muted-foreground";
}

function comSinal(v: number, moeda: string): string {
  const s = formatCurrency(Math.abs(v), moeda);
  if (v === 0) return s;
  return `${v > 0 ? "+" : "−"}${s}`;
}

function tagDaMudanca(m: MudancaErrata): { classe: string; texto: string } {
  // Decisão 151: a linha não é mais removida, é cancelada — fica na
  // planilha com o orçado zerado. Mesmo selo cinza da antiga "Removida".
  if (m.acao === "cancelada") return { classe: ERRATA.tagRemovida, texto: "Cancelada" };
  if (m.acao === "nova") {
    return m.vermelha
      ? { classe: ERRATA.tagVermelha, texto: "Vermelha" }
      : { classe: ERRATA.tagNova, texto: "Nova" };
  }
  return { classe: ERRATA.tagAlterada, texto: "Alterada" };
}

function LinhaDeValor({
  rotulo,
  par,
  moeda,
  forte,
}: {
  rotulo: string;
  par: ParDeValores;
  moeda: string;
  forte?: boolean;
}) {
  // O delta é a diferença entre os DOIS VALORES QUE O JOB PASSA A TER, e
  // não entre os intermediários da conta: `jobs.faturamento_previsto` e
  // `jobs.valor_total` são gravados com duas casas, e é sobre eles que a
  // errata fica registrada. Subtrair os números crus fazia a barra mostrar
  // "R$ 20.504,54 → R$ 24.605,44 +R$ 4.100,91" — um delta que não fecha
  // com os dois valores ao lado dele, porque o gross-up caiu em meio
  // centavo. Arredondar antes de subtrair faz os três números sempre
  // fecharem, e é o mesmo que o card de Erratas já faz ao ler as colunas
  // gravadas (31/08/2026).
  const centavos = (n: number) => Math.round(n * 100);
  const delta = (centavos(par.depois) - centavos(par.antes)) / 100;
  return (
    <div className="flex items-center justify-between gap-4 py-1.5">
      <span
        className={cn(
          "text-[12.5px]",
          forte ? "font-semibold text-foreground" : "text-muted-foreground",
        )}
      >
        {rotulo}
      </span>
      <div className="flex items-baseline gap-2 whitespace-nowrap">
        <span className="font-mono text-[11.5px] text-muted-foreground line-through">
          {formatCurrency(par.antes, moeda)}
        </span>
        <span
          className={cn(
            "font-mono font-bold text-foreground",
            forte ? "text-[13.5px]" : "text-[12.5px]",
          )}
        >
          {formatCurrency(par.depois, moeda)}
        </span>
        <span className={cn("font-mono text-[11.5px] font-bold", corDoDelta(delta))}>
          {comSinal(delta, moeda)}
        </span>
      </div>
    </div>
  );
}

/** Uma mudança de organização, com a pastilha no estilo das linhas. */
export function LinhaDeEstrutura({ m }: { m: MudancaDeEstrutura }) {
  const seta = <ArrowRight className="h-3 w-3 flex-none text-[#c9c9c9]" />;
  switch (m.tipo) {
    case "grupo_novo":
      return (
        <>
          <span className={ERRATA.tagNova}>Grupo novo</span>
          <span className="truncate text-[12.5px] font-semibold text-foreground">{m.nome}</span>
        </>
      );
    case "grupo_renomeado":
      return (
        <>
          <span className={ERRATA.tagAlterada}>Renomeado</span>
          <span className="truncate text-[12.5px] text-muted-foreground line-through">{m.de}</span>
          {seta}
          <span className="truncate text-[12.5px] font-semibold text-foreground">{m.para}</span>
        </>
      );
    case "grupo_removido":
      return (
        <>
          <span className={ERRATA.tagRemovida}>Grupo removido</span>
          <span className="truncate text-[12.5px] text-foreground">{m.nome}</span>
          <span className="text-[11px] text-muted-foreground">· ficou vazio</span>
        </>
      );
    case "item_renomeado":
      return (
        <>
          <span className={ERRATA.tagAlterada}>Item renomeado</span>
          <span className="truncate text-[12.5px] text-muted-foreground line-through">{m.de}</span>
          {seta}
          <span className="truncate text-[12.5px] font-semibold text-foreground">{m.para}</span>
        </>
      );
    case "item_movido":
      return (
        <>
          <span className={ERRATA.tagAlterada}>Movido</span>
          <span className="truncate text-[12.5px] text-foreground">{m.item}</span>
          <span className="flex min-w-0 flex-none items-center gap-1.5 text-[11.5px] text-muted-foreground">
            {m.de}
            {seta}
            <span className="font-semibold text-foreground">{m.para}</span>
          </span>
        </>
      );
    case "ordem":
      return (
        <>
          <span className={ERRATA.tagAlterada}>Ordem</span>
          <span className="truncate text-[12.5px] text-foreground">
            Itens de <strong className="font-semibold">{m.grupo}</strong> em outra ordem
          </span>
        </>
      );
  }
}

export function ErrataConfirmarDialog({
  open,
  onOpenChange,
  jobCodigo,
  jobNome,
  depoisDoEnvio = false,
  fechadoPeloFinanceiro = false,
  resumo,
  mudancas,
  estrutura,
  mesesNovos,
  orcado,
  faturamento,
  valorJob,
  moeda,
  faltaNomear,
  salvando,
  erro,
  onConfirmar,
  modo,
  pronta,
  vermelhasForaDaErrata,
  gruposForaDaErrata,
  parametros,
  saves,
}: Props) {
  const prepara = modo === "prepara";
  // Decisão 226: a linha vermelha nova não é errata — sai da lista do que
  // a errata muda e aparece na seção dela.
  const grupoDaVermelha = new Map(vermelhasForaDaErrata.map((v) => [v.chave, v.grupo]));
  const vermelhas = mudancas.filter((m) => grupoDaVermelha.has(m.chave));
  const daErrata = mudancas.filter((m) => !grupoDaVermelha.has(m.chave));
  const estruturaDaErrata = estrutura.filter(
    (m) => !(m.tipo === "grupo_novo" && gruposForaDaErrata.includes(m.chave)),
  );
  const [descricao, setDescricao] = React.useState("");

  // Zera a cada abertura: o texto de uma errata não pode vazar para a
  // seguinte, e reabrir depois de um erro tem que ser um recomeço limpo.
  // A errata pronta é a exceção: o campo abre com a descrição que ela
  // trouxe, para o GP corrigir em vez de reescrever (decisão 159).
  React.useEffect(() => {
    if (open) setDescricao(pronta?.descricao ?? "");
  }, [open, pronta]);

  // Para quem prepara a descrição é opcional: o GP escreve no envio.
  const descricaoOk = prepara || descricao.trim().length >= 5;
  // A errata que só reorganiza a planilha (decisão 162) não muda número
  // nenhum: o pop-up não mostra o bloco de valores. Ela devolve o job ao
  // mural como qualquer errata, e o financeiro vê que nenhum valor mudou.
  const soOrganizacao =
    daErrata.length === 0 && estruturaDaErrata.length > 0 && parametros.length === 0;
  const podeConfirmar =
    descricaoOk &&
    !faltaNomear &&
    !salvando &&
    (mudancas.length > 0 || estrutura.length > 0 || parametros.length > 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* `[&>*]:min-w-0`: o conteúdo do diálogo é uma grade, e um item com nome
          comprido esticava a coluna e jogava os botões para fora (24/12/2026). */}
      <DialogContent className="max-h-[90vh] max-w-[620px] overflow-y-auto [&>*]:min-w-0">
        <DialogHeader>
          <div className="flex items-start gap-3">
            <div className="mt-0.5 rounded-lg bg-california-red/10 p-2">
              <FilePenLine className="h-4.5 w-4.5 text-california-red" />
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-[19px]">
                {prepara
                  ? pronta
                    ? "Salvar errata pronta"
                    : "Deixar errata pronta para envio"
                  : "Confirmar errata"}
              </DialogTitle>
              <DialogDescription className="pt-1.5 text-[13px] leading-relaxed">
                {jobCodigo} · {jobNome} · {resumo}
              </DialogDescription>
              {pronta && (
                <p className="pt-1 text-[12px] text-muted-foreground">
                  Preparada por{" "}
                  <strong className="font-semibold text-foreground">{pronta.autorNome}</strong>{" "}
                  em {pronta.quando}
                </p>
              )}
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 pt-1">
          {/* Decisão 219: os meses que entram no job, antes das linhas. */}
          {mesesNovos.length > 0 && (
            <section className="rounded-xl border border-border">
              <h3 className="border-b border-border px-3.5 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                {mesesNovos.length === 1 ? "Mês novo no job" : "Meses novos no job"}
              </h3>
              <ul className="divide-y divide-border">
                {mesesNovos.map((m) => (
                  <li key={m.mes} className="flex items-center gap-2.5 px-3.5 py-2 text-[13px]">
                    <CalendarPlus className="h-3.5 w-3.5 flex-none text-muted-foreground" />
                    <span className="font-semibold">{rotuloMesCurto(m.mes)}</span>
                    {m.itens > 0 ? (
                      <span className="text-muted-foreground">
                        {m.itens === 1 ? "1 item" : `${m.itens} itens`}
                      </span>
                    ) : (
                      <span className="text-amber-700">sem item: não entra no job</span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {/* Decisão 233: os parâmetros do job, antes das linhas — o mesmo
              bloco do "Editar planilha" do financeiro. */}
          {parametros.length > 0 && (
            <section className="rounded-xl border border-border">
              <h3 className="border-b border-border px-3.5 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                O que muda nos parâmetros
              </h3>
              <ul className="divide-y divide-border">
                {parametros.map((c) => (
                  <li key={c.rotulo} className="flex items-center justify-between gap-3 px-3.5 py-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className={ERRATA.tagAlterada}>Alterado</span>
                      <span className="truncate text-[12.5px] text-foreground">{c.rotulo}</span>
                    </div>
                    <div className="flex items-baseline gap-2 whitespace-nowrap font-mono text-[11.5px]">
                      <span className="text-muted-foreground">{c.de}</span>
                      <span className="text-muted-foreground">→</span>
                      <span className="font-bold text-foreground">{c.para}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {/* O que muda no orçado */}
          {daErrata.length > 0 && (
          <section className="rounded-xl border border-border">
            <h3 className="border-b border-border px-3.5 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
              {daErrata.some((m) => m.planejadoDe !== m.planejadoPara)
                ? "O que muda na planilha"
                : "O que muda no orçado"}
            </h3>
            <ul className="divide-y divide-border">
              {daErrata.map((m) => {
                const tag = tagDaMudanca(m);
                // A sublinha do planejado aparece quando ele muda: na errata
                // desde 15/10/2026 (volta atrás da decisão 151) e no
                // Interno, onde ele acompanha o orçado (decisão 105).
                const planejadoMudou = m.planejadoDe !== m.planejadoPara;
                return (
                  <li
                    key={m.chave}
                    className="flex flex-col gap-0.5 px-3.5 py-2"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className={tag.classe}>{tag.texto}</span>
                        <span className="truncate text-[12.5px] text-foreground">
                          {m.item}
                        </span>
                      </div>
                      <div className="flex items-baseline gap-2 whitespace-nowrap font-mono text-[11.5px]">
                        <span className="text-muted-foreground">
                          {m.acao === "nova" ? "—" : formatCurrency(m.totalDe, moeda)}
                        </span>
                        <span className="text-muted-foreground">→</span>
                        <span className="text-foreground">
                          {formatCurrency(m.totalPara, moeda)}
                        </span>
                        <span className={cn("font-bold", corDoDelta(m.delta))}>
                          {comSinal(m.delta, moeda)}
                        </span>
                      </div>
                    </div>
                    {planejadoMudou && (
                      <div className="flex items-baseline justify-end gap-2 whitespace-nowrap font-mono text-[10.5px]">
                        <span className={PLANEJADO.textoSuave}>planejado</span>
                        <span className="text-muted-foreground">
                          {m.acao === "nova" ? "—" : formatCurrency(m.planejadoDe, moeda)}
                        </span>
                        <span className="text-muted-foreground">→</span>
                        <span className={PLANEJADO.texto}>
                          {formatCurrency(m.planejadoPara, moeda)}
                        </span>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
          )}

          {/* Decisão 226: a linha vermelha entra fora da errata. */}
          {vermelhas.length > 0 && (
            <section className="rounded-xl border border-border">
              <h3 className="border-b border-border px-3.5 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                {vermelhas.length === 1 ? "Linha vermelha · fora da errata" : "Linhas vermelhas · fora da errata"}
              </h3>
              <ul className="divide-y divide-border">
                {vermelhas.map((m) => (
                  <li key={m.chave} className="flex items-center justify-between gap-3 px-3.5 py-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className={ERRATA.tagVermelha}>Vermelha</span>
                      <span className="truncate text-[12.5px] text-foreground">{m.item}</span>
                      <span className="flex-none text-[11px] text-muted-foreground">
                        em {grupoDaVermelha.get(m.chave)}
                      </span>
                    </div>
                    <span className="flex-none text-[11.5px] text-muted-foreground">
                      sem orçado e sem planejado
                    </span>
                  </li>
                ))}
              </ul>
              <p className="border-t border-border px-3.5 py-2 text-[11px] leading-relaxed text-muted-foreground">
                {prepara
                  ? `${vermelhas.length === 1 ? "Entra" : "Entram"} na planilha agora, sem esperar o GP, e já ${vermelhas.length === 1 ? "recebe" : "recebem"} PP. O resto fica pronto para envio.`
                  : `${vermelhas.length === 1 ? "Entra" : "Entram"} na planilha ao confirmar e já ${vermelhas.length === 1 ? "recebe" : "recebem"} PP: não ${vermelhas.length === 1 ? "trava" : "travam"} o envio nem ${vermelhas.length === 1 ? "entra" : "entram"} na revisão do financeiro.`}
              </p>
            </section>
          )}

          {/* Decisão 359: o save definido nesta edição vai junto. */}
          {saves.length > 0 && (
            <section className="rounded-xl border border-border">
              <h3 className="border-b border-border px-3.5 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                Save que vai junto
              </h3>
              <ul className="divide-y divide-border">
                {saves.map((v) => (
                  <li key={v.chave} className="flex items-center justify-between gap-3 px-3.5 py-2">
                    <span className="truncate text-[12.5px] text-foreground">{v.item}</span>
                    <span className="flex flex-none items-baseline gap-2 whitespace-nowrap text-[11.5px] text-muted-foreground">
                      {v.tipo === "gera" ? "gera crédito" : "consome saldo"}
                      <span className="font-mono font-bold text-foreground">{formatCurrency(v.valor, moeda)}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="border-t border-border px-3.5 py-2 text-[11px] leading-relaxed text-muted-foreground">
                O financeiro confere a errata e o save juntos. Os números abaixo ainda não contam com o save.
              </p>
            </section>
          )}

          {/* O que muda na organização (decisão 162): mover, renomear,
              criar agrupamento, e o que ficou vazio sai. Não muda valor. */}
          {estruturaDaErrata.length > 0 && (
            <section className="rounded-xl border border-border">
              <h3 className="border-b border-border px-3.5 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                O que muda na organização
              </h3>
              <ul className="divide-y divide-border">
                {estruturaDaErrata.map((m) => (
                  <li key={`${m.tipo}:${m.chave}`} className="flex items-center gap-2 px-3.5 py-2">
                    <LinhaDeEstrutura m={m} />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Os números */}
          {!soOrganizacao && (
          <section className="rounded-xl border border-border px-3.5 py-2">
            <LinhaDeValor rotulo="Total do orçado" par={orcado} moeda={moeda} />
            <LinhaDeValor
              rotulo="Faturamento previsto"
              par={faturamento}
              moeda={moeda}
            />
            <LinhaDeValor
              rotulo="Valor do job"
              par={valorJob}
              moeda={moeda}
              forte
            />
          </section>
          )}

          {/* A consequência que não está nos números. Para quem prepara, a
              consequência é outra: nada muda no job até um GP enviar. */}
          {prepara ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/30 px-3.5 py-3">
              <UserCheck className="mt-0.5 h-4 w-4 flex-none text-california-red" />
              <div className="space-y-1">
                <p className="text-[12.5px] font-semibold text-foreground">
                  Um GP revisa e envia ao financeiro
                </p>
                <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                  {soOrganizacao
                    ? "A errata fica salva no job, pronta para envio. Só quando um GP confirmar é que a planilha muda e o job volta ao mural de abertura, sem mudança de valor. Até lá, você pode editá-la ou descartá-la."
                    : "A errata fica salva no job, pronta para envio. Só quando um GP confirmar é que o faturamento previsto muda e o job volta ao mural de abertura. Até lá, você pode editá-la ou descartá-la."}
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/30 px-3.5 py-3">
              <Landmark className="mt-0.5 h-4 w-4 flex-none text-california-red" />
              <div className="space-y-1">
                <p className="text-[12.5px] font-semibold text-foreground">
                  Confirmar devolve o job ao mural de abertura
                </p>
                {soOrganizacao ? (
                  <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                    Nenhum valor muda: o financeiro vê que os itens só foram
                    reorganizados. O envio para faturamento fica bloqueado até a
                    revisão da abertura ser registrada.
                  </p>
                ) : (
                  <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                    {depoisDoEnvio
                      ? `${fechadoPeloFinanceiro ? "Job já faturado por inteiro: o valor faturado" : "Job já enviado para faturamento: o faturamento enviado"} (${formatCurrency(faturamento.antes, moeda)}) não muda. O financeiro registra a revisão ou devolve a errata; até a revisão, as PPs das linhas alteradas esperam para ir ao financeiro.`
                      : `O financeiro revisa a abertura com os números novos — previsão de recebimento (${formatCurrency(faturamento.depois, moeda)}), curva de desembolso do custo planejado e competência. O envio para faturamento fica bloqueado até essa revisão ser salva.`}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Descrição */}
          <div className="space-y-1.5">
            <div className="flex items-baseline gap-2">
              <label
                htmlFor="descricao-errata"
                className="text-[12.5px] font-semibold text-foreground"
              >
                Descrição da errata
              </label>
              {prepara ? (
                <span className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                  opcional
                </span>
              ) : (
                <span className="text-[10.5px] font-semibold uppercase tracking-wider text-california-red">
                  obrigatória
                </span>
              )}
            </div>
            <Textarea
              id="descricao-errata"
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              rows={3}
              maxLength={500}
              autoFocus
              placeholder="Ex.: Iluminação renegociada com o fornecedor depois da visita técnica ao espaço."
            />
            {prepara ? (
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Se ficar em branco, o GP escreve no envio. Ele também pode
                corrigir o que você deixar aqui.
              </p>
            ) : (
              <>
                {pronta && (
                  <p className="text-[11px] font-medium leading-relaxed text-foreground">
                    {pronta.descricao
                      ? `Escrita por ${pronta.autorNome}. Você pode corrigir antes de confirmar.`
                      : `${pronta.autorNome} deixou a errata sem descrição. Escreva antes de confirmar.`}
                  </p>
                )}
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  {soOrganizacao
                    ? "Vai para o histórico de erratas, para o fio da Comunicação e para a fila de abertura do financeiro, que vê que nenhum valor mudou — com autor, data e hora. A versão aprovada do orçamento passa a mostrar a nova organização; a que o cliente aprovou fica no Histórico dela."
                    : "Vai para o histórico de erratas, para o fio da Comunicação e para a fila de abertura do financeiro — com autor, data e hora. A versão aprovada do orçamento passa a mostrar a errata; a que o cliente aprovou fica no Histórico dela."}
                </p>
              </>
            )}
          </div>

          {faltaNomear && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 flex-none text-amber-700" />
              <span className="text-[12px] text-amber-900">
                Uma das linhas novas está sem descrição. Preencha o nome dela na
                planilha antes de confirmar.
              </span>
            </div>
          )}

          {erro && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-california-red/30 bg-california-red/5 px-3 py-2.5"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 flex-none text-california-red" />
              <span className="text-[12px] text-foreground">{erro}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              disabled={salvando}
              className="inline-flex items-center rounded-lg border border-border bg-white px-3.5 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:border-[#d7d7d7] hover:text-foreground disabled:opacity-50"
            >
              Voltar
            </button>
            <button
              type="button"
              onClick={() => onConfirmar(descricao.trim())}
              disabled={!podeConfirmar}
              className="inline-flex items-center gap-2 rounded-lg bg-california-red px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-california-red-hover disabled:cursor-not-allowed disabled:opacity-45"
            >
              {prepara ? <Send className="h-3.5 w-3.5" /> : <FilePenLine className="h-3.5 w-3.5" />}
              {prepara
                ? salvando
                  ? "Salvando…"
                  : pronta
                    ? "Salvar errata pronta"
                    : "Deixar pronta para envio"
                : salvando
                  ? "Registrando…"
                  : "Confirmar errata"}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
