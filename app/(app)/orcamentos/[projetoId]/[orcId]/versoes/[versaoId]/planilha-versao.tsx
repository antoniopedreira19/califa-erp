"use client";

/** Os grupos e o card de Totais da versão, sob uma chave só.
 *
 *  A chave Bruto ⇄ Líquido vale para a página inteira, e o Totais precisa
 *  estar sempre no mesmo modo que os grupos acima dele. Como os dois eram
 *  irmãos renderizados direto pela página (server), o estado não tinha
 *  onde morar — este componente é o ancestral comum que faltava.
 *
 *  No orçamento a vista Líquido tem um efeito que a do job não tem: é
 *  aqui que se decide o planejado que vai congelar na aprovação. Ver
 *  `docs/decisions/022`.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { FolderTree } from "lucide-react";
import { useHistoricoDoOrcamento } from "./historico-do-orcamento";
import { configDaPlanilha } from "@/app/(app)/_planilha/modelo-planilha";
import type {
  Categoria,
  CategoriaModeloPlanilha,
  ItemBv,
  VersaoOrcamentoGrupo,
  VersaoOrcamentoItem,
} from "@/lib/types";
import type { ParametrosInternacionais } from "@/lib/calculos/versao-totais";
import type { MoedaEstrangeira } from "@/app/(app)/_planilha/moeda-estrangeira";
import { type VisaoBv } from "@/lib/calculos/bv-planilha";
import type { FornecedorOpcao } from "@/app/(app)/_bv/bv-dialog";
import {
  SAVE_VAZIO,
  type EstadoSaveDaLinha,
} from "@/app/(app)/_planilha/save-coluna";
import {
  SaveDialog,
  type LinhaDoSave,
} from "@/app/(app)/_planilha/save-dialog";
import type { SaldoDeSave } from "@/lib/data/saves";
import { GruposSection } from "./grupos-section";
import { NovoGrupoInline } from "./novo-grupo-inline";
import { TotaisCard } from "./totais-card";
import {
  marcarSaveDaLinha,
  salvarConsumoDeSave,
} from "./save-actions";
import { useSaveEmLote } from "@/app/(app)/_planilha/save-em-lote";
import { RodapeDoSaveDoOrcamento } from "./save-em-lote-do-orcamento";
import { escopoDoLoteDoOrcamento, linhasDoLoteDoOrcamento } from "./save-em-lote-linhas";
import type { LinhaDoLote } from "@/lib/calculos/save-em-lote";
import {
  AvisoSaveDaLinha,
  FaixaSaveDoOrcamento,
  MenuSaveDoOrcamento,
  modoDoSave,
  resumoDoSave,
} from "./save-do-orcamento";
import { calcularTotaisVersao } from "@/lib/calculos/versao-totais";
import type { LinhaDoFechamento } from "@/lib/calculos/excecao-fechamento";

interface Props {
  grupos: VersaoOrcamentoGrupo[];
  itens: VersaoOrcamentoItem[];
  /** Pares já montados: Map não atravessa a fronteira server → client. */
  secoes: Array<{ grupo: VersaoOrcamentoGrupo; itens: VersaoOrcamentoItem[] }>;
  moeda: string;
  readOnly?: boolean;
  /** Versão aprovada com o job devolvido: só o planejado abre (128). */
  soPlanejado: boolean;
  /** Marcar save e consumo de save (`orcamentos.marcar_em_save`,
   *  administrador e GP — 24/09/2026). Sem ela o pop-up abre só para ver. */
  podeMarcarSave: boolean;
  categorias: Categoria[];
  bvsPorItem: Record<string, ItemBv[]>;
  fornecedores: FornecedorOpcao[];
  versaoLabel: string;
  percentualHonorarios: number;
  percentualImposto: number;
  /** Necessário para o "Novo grupo", que desde 24/08/2026 mora DENTRO da
   *  planilha — na linha tracejada do pé da tabela — em vez de na barra
   *  de ações da página. */
  versaoId: string;
  // ---- SAVE (docs/decisions/028-save-entre-jobs.md)
  /** Aparece no texto do formulário: o crédito é do cliente. */
  clienteNome: string;
  /** Orçamento de save inteiro (decisão 154). */
  savePorPadrao: boolean;
  /** Job cujo saldo a versão inteira consome (decisão 154), ou `null`. */
  saveConsumoJobId: string | null;
  /** As linhas da VERSÃO inteira. No modelo mensal, `itens` é só o mês, e
   *  o save do orçamento inteiro conta todos os meses. Ausente ⇒ `itens`. */
  itensDaVersao?: VersaoOrcamentoItem[];
  /** Estado do save por id do item. Só traz item que tem algo. */
  savePorItem: Record<string, EstadoSaveDaLinha>;
  /** Saldos de save que este cliente tem para gastar. */
  saldosDeSave: SaldoDeSave[];
  /** Nome do grupo por id — o formulário mostra de qual grupo é a linha. */
  nomeDoGrupo: Record<string, string>;
  // ---- MODELO DE PLANILHA (docs/decisions/072)
  /** Qual fechamento esta versão usa. Vem da CATEGORIA do orçamento, pelo
   *  campo `modelo_planilha` — nunca pelo nome dela.
   *
   *  Enum, e não booleano `internacional`: a próxima categoria com
   *  planilha própria é um `case` a mais aqui, e não uma renomeação em
   *  toda a árvore de props. */
  modeloPlanilha: CategoriaModeloPlanilha;
  /** Os dois parâmetros extras da cadeia internacional, ou `null` no
   *  nacional — é este `null` que faz `calcularTotaisVersao` devolver o
   *  fechamento de sempre. */
  internacional: ParametrosInternacionais | null;
  /** Moeda e taxa de compra da coluna calculada da planilha. `null` fora
   *  do internacional. */
  moedaEstrangeira: MoedaEstrangeira | null;
  /** As linhas da cadeia internacional fora do padrão por exceção do
   *  administrador (decisão 206). Vazio fora dela. */
  linhasEmExcecao: LinhaDoFechamento[];
  /** Orçamento de serviço Interno (decisão 105): tipo F · Interno travado,
   *  planejado igual ao orçado e nenhum controle de save. Obrigatória. */
  interno: boolean;
  /** Decisão 287: o orçamento na planilha tradicional do serviço Mídia —
   *  o planejado é o orçado, travado (como no Interno), e os tipos são A,
   *  A · Repasse, B e D. Obrigatória. */
  midiaTradicional: boolean;
  // ---- MODELO MENSAL (docs/decisions/078)
  /** O mês desta planilha: o "Novo grupo" nasce dentro dele. Ausente fora
   *  do modelo mensal. */
  mes?: { id: string; nome: string };
  /** Esconde o card de Totais — a vista do trimestre empilha as planilhas
   *  dos meses e fecha com um Totais só, do trimestre. */
  semTotais?: boolean;
  tituloTotais?: string;
  subtituloTotais?: string;
  /** Vista Total do mensal (decisão 325): a seleção do save em lote é da
   *  versão inteira — as linhas de todos os meses, com o mês no nome do
   *  grupo — e o rodapé dela é da `PlanilhaMensal`, abaixo dos meses. Na
   *  tela de um mês fica ausente: a seleção é só do mês. */
  loteDaVersao?: { linhas: LinhaDoLote[] };
}

/** Decisão 226: com uma versão antiga escolhida no Histórico do orçamento,
 *  a planilha mostra ela. O mês do mensal já chega trocado pela
 *  `PlanilhaMensal`. */
export function PlanilhaVersao(props: Props) {
  const historico = useHistoricoDoOrcamento();
  const antiga = !props.mes && historico?.versao ? historico.versao : null;
  if (!antiga) return <PlanilhaVersaoBase {...props} />;
  const porGrupo = new Map<string, VersaoOrcamentoItem[]>();
  for (const g of antiga.grupos) porGrupo.set(g.id, []);
  for (const it of [...antiga.itens].sort((a, b) => a.ordem - b.ordem)) porGrupo.get(it.grupo_id)?.push(it);
  // Decisão 233: a planilha e os Totais da versão antiga fecham com os
  // parâmetros dela, não com os de hoje.
  const par = historico?.parametros ?? null;
  const daVersao = par ? configDaPlanilha(props.modeloPlanilha, par) : null;
  return (
    <PlanilhaVersaoBase
      {...props}
      {...(par && daVersao
        ? {
            percentualHonorarios: par.percentual_honorarios,
            percentualImposto: par.percentual_imposto,
            internacional: daVersao.internacional,
            moedaEstrangeira: daVersao.moedaEstrangeira,
          }
        : {})}
      grupos={antiga.grupos}
      itens={antiga.itens}
      secoes={antiga.grupos.map((g) => ({ grupo: g, itens: porGrupo.get(g.id) ?? [] }))}
      nomeDoGrupo={Object.fromEntries(antiga.grupos.map((g) => [g.id, g.nome]))}
    />
  );
}

function PlanilhaVersaoBase({
  grupos,
  itens,
  secoes,
  moeda,
  readOnly,
  soPlanejado,
  podeMarcarSave,
  categorias,
  bvsPorItem,
  fornecedores,
  versaoLabel,
  percentualHonorarios,
  percentualImposto,
  versaoId,
  clienteNome,
  savePorPadrao,
  saveConsumoJobId,
  itensDaVersao,
  savePorItem,
  saldosDeSave,
  nomeDoGrupo,
  modeloPlanilha,
  internacional,
  moedaEstrangeira,
  interno,
  midiaTradicional,
  linhasEmExcecao,
  mes,
  semTotais,
  tituloTotais,
  subtituloTotais,
  loteDaVersao,
}: Props) {
  // ⚠️ FIXA em "bruto" desde 08/09/2026 (decisão 062). O BV saiu do
  // planejado, então nesta tela as duas vistas dariam o mesmo número — e
  // a chave que as alternava foi removida daqui. Deixar em "líquido"
  // manteria o rótulo "Total líquido" numa coluna que não deduz nada.
  const visao: VisaoBv = "bruto";
  const router = useRouter();

  // A coluna nasce recolhida na alça lateral e só abre sozinha quando ESTA
  // versão já gera ou consome save — ou é um "Orçamento de save", em que
  // todo item novo nasce em save (decisão 107). O saldo que o cliente tem
  // em outros jobs não abre mais a coluna: ele abria em quase todo cliente.
  const temSave =
    savePorPadrao || saveConsumoJobId !== null || Object.keys(savePorItem).length > 0;
  const [saveVisivel, setSaveVisivel] = React.useState(temSave);
  // A versão passou a ter save (o save em lote gravou e a página foi
  // relida): a coluna abre, como abria com o menu antigo do orçamento
  // inteiro (decisão 107). Só na virada: recolhida depois, fica recolhida.
  React.useEffect(() => {
    if (temSave) setSaveVisivel(true);
  }, [temSave]);
  const [linhaAberta, setLinhaAberta] =
    React.useState<VersaoOrcamentoItem | null>(null);
  const [avisoDaLinha, setAvisoDaLinha] = React.useState(false);

  // O save do orçamento INTEIRO (decisão 154): o modo vem das duas colunas
  // da versão, e os números contam a versão toda — no mensal, todos os
  // meses, não só o desta planilha.
  const modo = modoDoSave(savePorPadrao, saveConsumoJobId);
  const linhasDaVersao = itensDaVersao ?? itens;
  const resumo = React.useMemo(
    () =>
      resumoDoSave({
        versaoId,
        modo,
        moeda,
        saldos: saldosDeSave,
        itens: linhasDaVersao,
        nomeDoGrupo,
        savePorItem,
        faturamentoPrevisto: calcularTotaisVersao(
          linhasDaVersao,
          percentualHonorarios,
          percentualImposto,
          internacional,
        ).faturamentoPrevisto,
      }),
    // `modo` é derivado das duas colunas logo acima.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      versaoId,
      savePorPadrao,
      saveConsumoJobId,
      moeda,
      saldosDeSave,
      linhasDaVersao,
      nomeDoGrupo,
      savePorItem,
      percentualHonorarios,
      percentualImposto,
      internacional,
    ],
  );

  const editavel = !readOnly;
  // O Interno não tem save (decisão 105): nem coluna, nem "Orçamento de
  // save", nem formulário da linha.
  const saveEditavel = editavel && podeMarcarSave && !interno;

  // ---- SAVE EM LOTE (decisão 325) ----------------------------------------
  // Uma seleção por planilha. Na vista Total do mensal cada mês é uma
  // planilha, mas a seleção atravessa os meses (`loteDaVersao`), e o
  // rodapé é o da `PlanilhaMensal`; na tela de um mês, ela é só do mês.
  const escopoDoLote = escopoDoLoteDoOrcamento(versaoId, loteDaVersao ? null : (mes?.id ?? null));
  const linhasDoLote = React.useMemo(
    () => loteDaVersao?.linhas ?? linhasDoLoteDoOrcamento(secoes, nomeDoGrupo, savePorItem, bvsPorItem),
    [loteDaVersao, secoes, nomeDoGrupo, savePorItem, bvsPorItem],
  );
  // Com a seleção ligada, a coluna Save aparece em todos os meses: é nela
  // que moram as caixas.
  const selecionando = useSaveEmLote(saveEditavel ? escopoDoLote : undefined) !== null;

  const linhaDoDialog: LinhaDoSave | null = linhaAberta
    ? {
        id: linhaAberta.id,
        nome: linhaAberta.item,
        grupoNome: nomeDoGrupo[linhaAberta.grupo_id] ?? "—",
        tipoCusto: linhaAberta.tipo_custo,
        totalOrcado: Number(linhaAberta.total_orcado ?? 0),
      }
    : null;

  return (
    <>
      {/* Planilha sem agrupamento só mostra o aviso quando está TRAVADA:
          ali não há o que fazer. Editável, ela abre como qualquer outra —
          cabeçalho, linha tracejada e total — com o campo do primeiro
          agrupamento já em edição (21/09/2026). Vale igual para o mês vazio
          do modelo mensal. */}
      {grupos.length === 0 && readOnly ? (
        <div className="rounded-2xl border border-dashed border-border bg-muted/20 p-12 text-center">
          <FolderTree className="mx-auto mb-4 h-10 w-10 text-muted-foreground/50" />
          <p className="text-sm text-muted-foreground">
            {mes
              ? `Nenhum agrupamento em ${mes.nome}.`
              : "Nenhum agrupamento nesta versão."}
          </p>
        </div>
      ) : (
        <GruposSection
          secoes={secoes}
          moeda={moeda}
          percentualImposto={percentualImposto}
          visao={visao}
          readOnly={readOnly}
          soPlanejado={soPlanejado}
          categorias={categorias}
          bvsPorItem={bvsPorItem}
          fornecedores={fornecedores}
          versaoLabel={versaoLabel}
          saveVisivel={(saveVisivel || selecionando) && !interno}
          savePorItem={savePorItem}
          onAbrirSave={
            editavel && !interno
              ? (item) =>
                  // Com um modo ligado, o save não se mexe linha a linha:
                  // o pop-up dá lugar a um aviso (decisão 154).
                  modo.tipo === "nenhum" ? setLinhaAberta(item) : setAvisoDaLinha(true)
              : undefined
          }
          onAlternarSave={interno ? undefined : () => setSaveVisivel((v) => !v)}
          escopoDoLote={saveEditavel ? escopoDoLote : undefined}
          moedaEstrangeira={moedaEstrangeira}
          interno={interno}
          midiaTradicional={midiaTradicional}
          rotuloTotal={mes ? `Total de ${mes.nome}` : undefined}
          controleDoSave={
            editavel && !interno ? (
              <MenuSaveDoOrcamento
                resumo={resumo}
                escopo={escopoDoLote}
                linhas={linhasDoLote}
                podeMarcarSave={podeMarcarSave}
                mesDaSelecao={mes && !loteDaVersao ? mes.nome : null}
                // A seleção mora na coluna Save: ela abre junto (decisão
                // 107 — a marca de cada linha só aparece nela).
                onSelecionar={() => setSaveVisivel(true)}
              />
            ) : undefined
          }
          faixaDoSave={interno ? undefined : <FaixaSaveDoOrcamento resumo={resumo} />}
          novoGrupo={
            readOnly ? undefined : (
              <NovoGrupoInline
                // A `key` faz o estado renascer quando o mês da régua muda
                // ou quando a planilha deixa de estar vazia: sem ela o
                // campo ficaria como estava no mês anterior.
                key={`${mes?.id ?? "versao"}:${grupos.length === 0}`}
                versaoId={versaoId}
                abrirDeInicio={grupos.length === 0}
                mesId={mes?.id}
                nomeDoMes={mes?.nome}
              />
            )
          }
        />
      )}

      {!semTotais && (
        <TotaisCard
          itens={itens}
          bvsPorItem={bvsPorItem}
          visao={visao}
          percentualHonorarios={percentualHonorarios}
          percentualImposto={percentualImposto}
          moeda={moeda}
          modeloPlanilha={modeloPlanilha}
          internacional={internacional}
          moedaEstrangeira={moedaEstrangeira}
          interno={interno}
          linhasEmExcecao={linhasEmExcecao}
          titulo={tituloTotais}
          subtitulo={subtituloTotais}
        />
      )}

      {saveEditavel && !loteDaVersao && (
        <RodapeDoSaveDoOrcamento
          versaoId={versaoId}
          escopo={escopoDoLote}
          linhas={linhasDoLote}
          itensDaVersao={linhasDaVersao}
          saldosDeSave={saldosDeSave}
          moeda={moeda}
          percentualHonorarios={percentualHonorarios}
          percentualImposto={percentualImposto}
          internacional={internacional}
        />
      )}

      <AvisoSaveDaLinha
        resumo={resumo}
        aberto={avisoDaLinha}
        onFechar={() => setAvisoDaLinha(false)}
      />

      <SaveDialog
        contexto="orcamento"
        open={linhaAberta !== null}
        onOpenChange={(aberto) => !aberto && setLinhaAberta(null)}
        linha={linhaDoDialog}
        estado={
          linhaAberta ? (savePorItem[linhaAberta.id] ?? SAVE_VAZIO) : SAVE_VAZIO
        }
        saldos={saldosDeSave}
        moeda={moeda}
        percentualHonorarios={percentualHonorarios}
        percentualImposto={percentualImposto}
        internacional={internacional}
        clienteNome={clienteNome}
        onMarcarSave={
          linhaAberta && saveEditavel
            ? async (marcar) => {
                const r = await marcarSaveDaLinha(linhaAberta.id, marcar);
                if (r.ok) router.refresh();
                return r;
              }
            : undefined
        }
        onSalvarConsumo={
          linhaAberta && saveEditavel
            ? async (origens) => {
                const r = await salvarConsumoDeSave(linhaAberta.id, origens);
                if (r.ok) router.refresh();
                return r;
              }
            : undefined
        }
      />
    </>
  );
}
