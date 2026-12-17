/**
 * A planilha da versão no modelo MENSAL — Fee e Always On (decisão 078).
 *
 * Server component. Recebe o que a página já buscou (grupos, itens, BVs e
 * os meses da versão) e reparte por mês: a régua, a planilha do mês
 * selecionado com os Totais do mês, ou a vista do trimestre com os meses
 * empilhados e os Totais do trimestre.
 *
 * O fechamento de cada mês é o nacional, com os mesmos percentuais da
 * versão; o trimestre é a soma dos meses — que, com percentuais iguais, é
 * exatamente a mesma conta sobre todos os itens.
 */

import { Info } from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  Categoria,
  ItemBv,
  VersaoOrcamento,
  VersaoOrcamentoGrupo,
  VersaoOrcamentoItem,
  VersaoOrcamentoMes,
} from "@/lib/types";
import {
  calcularResultadoOperacional,
  calcularTotaisVersao,
} from "@/lib/calculos/versao-totais";
import {
  mesesDoTrimestre,
  nomeDoMes,
  rotuloMes,
  rotuloMesCurto,
  rotuloTrimestre,
  trimestreDe,
} from "@/lib/calculos/meses-trimestre";
import type { ConfigDaPlanilha } from "@/app/(app)/_planilha/modelo-planilha";
import type { EstadoSaveDaLinha } from "@/app/(app)/_planilha/save-coluna";
import type { FornecedorOpcao } from "@/app/(app)/_bv/bv-dialog";
import type { SaldoDeSave } from "@/lib/data/saves";
import { PlanilhaVersao } from "./versoes/[versaoId]/planilha-versao";
import { TotaisCard } from "./versoes/[versaoId]/totais-card";
import { ReguaMeses } from "./versoes/[versaoId]/regua-meses";
import { CopiarItensDoMes } from "./versoes/[versaoId]/copiar-itens-mes";
import { TrimestreEmpilhado } from "./versoes/[versaoId]/trimestre-empilhado";
import {
  ComRecolherNoCabecalho,
  TituloComABarra,
} from "@/app/(app)/_planilha/lugar-da-barra";
import { SemBotaoDoHistorico } from "./versoes/[versaoId]/historico-do-orcamento";
import { ImportarPlanilhaVersao } from "./versoes/importar-planilha-versao";
import { RodapeDoSaveDoOrcamento } from "./versoes/[versaoId]/save-em-lote-do-orcamento";
import {
  escopoDoLoteDoOrcamento,
  linhasDoLoteDoOrcamento,
} from "./versoes/[versaoId]/save-em-lote-linhas";

/** `2026-07` — a chave do mês na URL. */
function chaveDoMes(mes: string): string {
  return mes.slice(0, 7);
}

interface Props {
  projetoId: string;
  orcamentoId: string;
  versao: VersaoOrcamento;
  grupos: VersaoOrcamentoGrupo[];
  itens: VersaoOrcamentoItem[];
  meses: VersaoOrcamentoMes[];
  /** `?mes=` da URL: `trimestre`, `2026-07` ou ausente. */
  mesPedido: string | undefined;
  /** Período do orçamento — a referência do trimestre quando a versão
   *  ainda não tem mês. */
  inicioPrevisto: string | null;
  readOnly: boolean;
  /** Versão aprovada com o job devolvido: só o planejado abre, mês a mês
   *  (decisão 128). */
  soPlanejado: boolean;
  /** `orcamentos.marcar_em_save` — repassado à planilha de cada mês. */
  podeMarcarSave: boolean;
  categorias: Categoria[];
  bvsPorItem: Record<string, ItemBv[]>;
  fornecedores: FornecedorOpcao[];
  clienteNome: string;
  savePorItem: Record<string, EstadoSaveDaLinha>;
  saldosDeSave: SaldoDeSave[];
  planilha: ConfigDaPlanilha;
  /** Orçamento de serviço Interno com a categoria Always On (decisão 105):
   *  a planilha mensal com tipo F · Interno travado, planejado igual ao
   *  orçado e sem save. Obrigatória. */
  interno: boolean;
  /** Mídia na planilha tradicional (decisões 287 e 300): tipos A, AR, B e
   *  D, e o planejado igual ao orçado em cada mês. Obrigatória. */
  midiaTradicional: boolean;
  /** "Importar planilha" da versão (decisão 078, 15/09/2026): troca o
   *  conteúdo de todos os meses de uma vez, por isso mora na régua e não
   *  no mês. `null` esconde. */
  importacao: { disabled: boolean; disabledReason?: string } | null;
}

export function PlanilhaMensal({
  projetoId,
  orcamentoId,
  versao,
  grupos,
  itens,
  meses,
  mesPedido,
  inicioPrevisto,
  readOnly,
  soPlanejado,
  podeMarcarSave,
  categorias,
  bvsPorItem,
  fornecedores,
  clienteNome,
  savePorItem,
  saldosDeSave,
  planilha,
  interno,
  midiaTradicional,
  importacao,
}: Props) {
  const base = `/orcamentos/${projetoId}/${orcamentoId}?v=${versao.id}`;
  const honorarios = Number(versao.percentual_honorarios);
  const imposto = Number(versao.percentual_imposto);
  const moeda = versao.moeda;

  const itensPorGrupo = new Map<string, VersaoOrcamentoItem[]>();
  for (const g of grupos) itensPorGrupo.set(g.id, []);
  for (const it of itens) itensPorGrupo.get(it.grupo_id)?.push(it);

  const nomeDoGrupo = Object.fromEntries(grupos.map((g) => [g.id, g.nome]));

  function fechamento(itensDaConta: VersaoOrcamentoItem[]) {
    const t = calcularTotaisVersao(
      itensDaConta,
      honorarios,
      imposto,
      planilha.internacional,
    );
    const custoPlanejado = itensDaConta.reduce(
      (s, it) => s + Number(it.total_planejado ?? 0),
      0,
    );
    const r = calcularResultadoOperacional(
      t.valorJob,
      t.deducoesDoResultado,
      custoPlanejado,
    );
    return {
      faturamento: t.faturamentoPrevisto,
      custoPlanejado,
      resultadoOperacional: r.resultadoOperacional,
      resultadoGeral: r.resultadoGeral,
    };
  }

  const dados = meses.map((m) => {
    const gruposDoMes = grupos.filter((g) => g.mes_id === m.id);
    const itensDoMes = gruposDoMes.flatMap((g) => itensPorGrupo.get(g.id) ?? []);
    return {
      mes: m,
      grupos: gruposDoMes,
      itens: itensDoMes,
      href: `${base}&mes=${chaveDoMes(m.mes)}`,
      ...fechamento(itensDoMes),
    };
  });

  // O trimestre soma os itens que moram em algum mês. Grupo sem mês numa
  // versão mensal não deveria existir; se existir, não entra em conta que
  // a tela não mostra.
  const itensDosMeses = dados.flatMap((d) => d.itens);
  const doTrimestre = fechamento(itensDosMeses);

  // Sem `?mes=`, abre no Total, com os meses empilhados: o mês só abre
  // sozinho quando é escolhido na régua (Tiago, 27/10/2026). Antes abria no
  // primeiro mês, e quem olhava só ele esquecia os seguintes.
  const selecionado =
    mesPedido === undefined || mesPedido === "trimestre" || dados.length === 0
      ? "trimestre"
      : (dados.find((d) => chaveDoMes(d.mes.mes) === mesPedido)?.mes.id ??
        dados[0].mes.id);

  const referencia = meses[0]?.mes ?? inicioPrevisto;
  const trimestre = referencia ? trimestreDe(referencia) : null;
  const trimestreRotulo = trimestre ? rotuloTrimestre(trimestre) : "Trimestre";

  const descricao =
    dados.length === 0
      ? "Esta versão ainda não tem meses."
      : dados.length === 1
        ? `${rotuloMes(dados[0].mes.mes)}, pelo período do orçamento`
        : `${rotuloMesCurto(dados[0].mes.mes)} a ${nomeDoMes(
            dados[dados.length - 1].mes.mes,
          )} de ${trimestre?.ano}, pelo período do orçamento`;

  const presentes = new Set(meses.map((m) => m.mes));
  const editar =
    readOnly || !trimestre
      ? null
      : {
          versaoId: versao.id,
          trimestreRotulo,
          meses: dados.map((d) => ({
            id: d.mes.id,
            rotulo: rotuloMes(d.mes.mes),
            qtdItens: d.itens.length,
          })),
          disponiveis: mesesDoTrimestre(trimestre)
            .filter((mes) => !presentes.has(mes))
            .map((mes) => ({ mes, rotulo: rotuloMes(mes) })),
        };

  // SAVE EM LOTE (decisão 325): na vista Total a seleção é da versão
  // inteira, os meses todos, na ordem da tela; o grupo leva o mês no nome,
  // porque o mesmo agrupamento se repete mês a mês. O rodapé é um só,
  // abaixo dos meses. Na tela de um mês, a planilha do mês cuida dos dois.
  const secoesDoLote = dados.flatMap((d) =>
    d.grupos.map((g) => ({ grupo: g, itens: itensPorGrupo.get(g.id) ?? [] })),
  );
  const nomeDoGrupoNoLote = Object.fromEntries(
    dados.flatMap((d) => d.grupos.map((g) => [g.id, `${rotuloMesCurto(d.mes.mes)} · ${g.nome}`])),
  );
  const linhasDoLote = linhasDoLoteDoOrcamento(secoesDoLote, nomeDoGrupoNoLote, savePorItem, bvsPorItem);
  const loteDaVersao = { linhas: linhasDoLote };
  const rodapeDoLote =
    !readOnly && podeMarcarSave && !interno ? (
      <RodapeDoSaveDoOrcamento
        versaoId={versao.id}
        escopo={escopoDoLoteDoOrcamento(versao.id, null)}
        linhas={linhasDoLote}
        itensDaVersao={itens}
        saldosDeSave={saldosDeSave}
        moeda={moeda}
        percentualHonorarios={honorarios}
        percentualImposto={imposto}
        internacional={planilha.internacional}
      />
    ) : null;

  const temBv = Object.keys(bvsPorItem).length > 0;
  const calha = !readOnly ? "pr-[154px]" : temBv ? "pr-[124px]" : undefined;

  function planilhaDoMes(
    d: (typeof dados)[number],
    opcoes: { semTotais?: boolean; daVersao?: boolean } = {},
  ) {
    return (
      <PlanilhaVersao
        grupos={d.grupos}
        itens={d.itens}
        secoes={d.grupos.map((g) => ({
          grupo: g,
          itens: itensPorGrupo.get(g.id) ?? [],
        }))}
        moeda={moeda}
        readOnly={readOnly}
        soPlanejado={soPlanejado}
        podeMarcarSave={podeMarcarSave}
        categorias={categorias}
        bvsPorItem={bvsPorItem}
        fornecedores={fornecedores}
        versaoLabel={`v${versao.numero_versao}`}
        percentualHonorarios={honorarios}
        percentualImposto={imposto}
        versaoId={versao.id}
        clienteNome={clienteNome}
        savePorPadrao={versao.save_por_padrao === true}
        // O saldo que a versão inteira consome: de um job ou de um save avulso (247).
        saveConsumoJobId={versao.save_consumo_job_id ?? versao.save_consumo_avulso_id ?? null}
        // O save do orçamento inteiro conta a versão toda, não só o mês.
        itensDaVersao={itens}
        savePorItem={savePorItem}
        saldosDeSave={saldosDeSave}
        nomeDoGrupo={nomeDoGrupo}
        modeloPlanilha={planilha.modeloPlanilha}
        internacional={planilha.internacional}
        moedaEstrangeira={planilha.moedaEstrangeira}
        interno={interno}
        midiaTradicional={midiaTradicional}
        linhasEmExcecao={[]}
        mes={{ id: d.mes.id, nome: nomeDoMes(d.mes.mes) }}
        semTotais={opcoes.semTotais}
        tituloTotais={`Totais de ${nomeDoMes(d.mes.mes)}`}
        loteDaVersao={opcoes.daVersao ? loteDaVersao : undefined}
        subtituloTotais="Orçado × Planejado · valores calculados a partir dos itens do mês."
      />
    );
  }

  const mesAtual = dados.find((d) => d.mes.id === selecionado);

  function resumo(qtdGrupos: number, qtdItens: number) {
    return `${qtdGrupos} ${qtdGrupos === 1 ? "grupo" : "grupos"} · ${qtdItens} ${
      qtdItens === 1 ? "item" : "itens"
    }`;
  }

  // Decisão 219, revista em 30/10/2026: o "Recolher grupos" de cada mês
  // mora no cabeçalho da tabela, e a barra ("Save", "Exibir") na linha do
  // título — do mês, na tela de um mês só; do trimestre, no Total.
  return (
    <ComRecolherNoCabecalho>
      <ReguaMeses
        moeda={moeda}
        descricao={descricao}
        trimestre={{
          chave: "trimestre",
          // "Total" desde 27/10/2026; a chave na URL continua `trimestre`.
          rotulo: "Total",
          ...doTrimestre,
          href: `${base}&mes=trimestre`,
        }}
        meses={dados.map((d) => ({
          chave: d.mes.id,
          rotulo: rotuloMesCurto(d.mes.mes),
          faturamento: d.faturamento,
          resultadoGeral: d.resultadoGeral,
          // Decisão 219: o mês que a errata do job incluiu na versão
          // aprovada. Ele vem vazio: as linhas são só do job.
          detalhe: d.mes.incluido_na_errata_id ? "Incluído pela errata do job" : undefined,
          href: d.href,
        }))}
        selecionado={selecionado}
        editar={editar}
        acao={
          importacao && !readOnly ? (
            <ImportarPlanilhaVersao
              projetoId={projetoId}
              orcamentoId={orcamentoId}
              modeloPlanilha={planilha.modeloPlanilha}
              interno={interno}
              modo="sobrescrever"
              versaoId={versao.id}
              numeroVersao={versao.numero_versao}
              conteudoAtual={{
                grupos: grupos.length,
                itens: itens.length,
                bvs: Object.keys(bvsPorItem).length,
              }}
              disabled={importacao.disabled}
              disabledReason={importacao.disabledReason}
            />
          ) : null
        }
      />

      {mesAtual ? (
        <TituloComABarra
          titulo={
            <div className="flex items-baseline gap-2.5">
              <h2 className="text-xl font-semibold tracking-tight">
                {rotuloMes(mesAtual.mes.mes)}
              </h2>
              <span className="text-[13px] text-muted-foreground">
                {resumo(mesAtual.grupos.length, mesAtual.itens.length)}
              </span>
            </div>
          }
          acoes={
            !readOnly && (
              <CopiarItensDoMes
                destinoId={mesAtual.mes.id}
                destinoNome={nomeDoMes(mesAtual.mes.mes)}
                origens={dados
                  .filter((d) => d.mes.id !== mesAtual.mes.id)
                  .map((d) => ({
                    id: d.mes.id,
                    rotulo: rotuloMes(d.mes.mes),
                    qtdGrupos: d.grupos.length,
                    qtdItens: d.itens.length,
                  }))}
                bloqueio={
                  mesAtual.grupos.length > 0
                    ? "Só é possível copiar para um mês vazio."
                    : undefined
                }
              />
            )
          }
        >
          <div className={cn("space-y-6", calha)}>{planilhaDoMes(mesAtual)}</div>
        </TituloComABarra>
      ) : dados.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-muted/20 p-12 text-center">
          <p className="text-sm font-semibold text-foreground">
            Esta versão ainda não tem meses
          </p>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {readOnly
              ? "Nada a mostrar."
              : "Use “Editar meses”, acima, para incluir os meses do trimestre."}
          </p>
        </div>
      ) : (
        // O título do trimestre entra no `TrimestreEmpilhado`, dentro da
        // calha: na mesma linha dele ficam o "Recolher meses" e a barra do
        // primeiro mês aberto, alinhada à borda da planilha.
        <div className={cn("space-y-6", calha)}>
          <TrimestreEmpilhado
            barraAcimaDoMes
            linhaColada
            titulo={
              <div className="flex items-baseline gap-2.5">
                <h2 className="text-xl font-semibold tracking-tight">{trimestreRotulo}</h2>
                <span className="text-[13px] text-muted-foreground">
                  {dados.length === 1 ? "1 mês" : `${dados.length} meses`}
                </span>
              </div>
            }
            moeda={moeda}
            meses={dados.map((d, k) => ({
              id: d.mes.id,
              titulo: rotuloMes(d.mes.mes),
              nome: nomeDoMes(d.mes.mes),
              resumo: resumo(d.grupos.length, d.itens.length),
              faturamento: d.faturamento,
              custoPlanejado: d.custoPlanejado,
              resultadoOperacional: d.resultadoOperacional,
              resultadoGeral: d.resultadoGeral,
              href: d.href,
              // Decisão 226: um botão de Histórico só, no primeiro mês.
              conteudo:
                k === 0 ? (
                  planilhaDoMes(d, { semTotais: true, daVersao: true })
                ) : (
                  <SemBotaoDoHistorico>
                    {planilhaDoMes(d, { semTotais: true, daVersao: true })}
                  </SemBotaoDoHistorico>
                ),
            }))}
          />
          <TotaisCard
            itens={itensDosMeses}
            bvsPorItem={bvsPorItem}
            visao="bruto"
            percentualHonorarios={honorarios}
            percentualImposto={imposto}
            moeda={moeda}
            modeloPlanilha={planilha.modeloPlanilha}
            internacional={planilha.internacional}
            moedaEstrangeira={planilha.moedaEstrangeira}
            interno={interno}
            linhasEmExcecao={[]}
            titulo="Totais do trimestre"
            subtitulo="Orçado × Planejado · soma dos meses."
          />
          {rodapeDoLote}
        </div>
      )}

      <div className="flex items-start gap-2 rounded-xl border border-border bg-muted/30 px-4 py-3 text-xs text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 flex-none" />
        <p>
          A exportação e a importação de planilha de orçamentos mensais
          (Fee, Always On e Mídia na planilha tradicional) ainda não estão
          disponíveis.
        </p>
      </div>
    </ComRecolherNoCabecalho>
  );
}
