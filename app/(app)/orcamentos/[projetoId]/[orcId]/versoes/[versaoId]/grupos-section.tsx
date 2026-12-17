"use client";

import * as React from "react";
import {
  BarraDaPlanilha,
  usePlanilhaColada,
  useRecolherNoCabecalho,
} from "@/app/(app)/_planilha/lugar-da-barra";
import type {
  VersaoOrcamentoGrupo,
  VersaoOrcamentoItem,
  Categoria,
  ItemBv,
} from "@/lib/types";
import { ItensTable, type GrupoDaPlanilha } from "./itens-table";
import { AcoesDoGrupo, NomeDoGrupo } from "./grupo-linha";
import type { FornecedorOpcao } from "@/app/(app)/_bv/bv-dialog";
import type { VisaoBv } from "@/lib/calculos/bv-planilha";
import { MenuExibirColunas } from "@/app/(app)/_planilha/exibir-colunas";
import { useHistoricoDoOrcamento } from "./historico-do-orcamento";
import type { EstadoSaveDaLinha } from "@/app/(app)/_planilha/save-coluna";
import {
  BotaoRecolherTodos,
  useGruposRecolhiveis,
} from "@/app/(app)/_planilha/recolher-grupos";
import type { MoedaEstrangeira } from "@/app/(app)/_planilha/moeda-estrangeira";

/** Map não atravessa a fronteira server → client. A página manda os pares
 *  já montados. */
export interface SecaoGrupo {
  grupo: VersaoOrcamentoGrupo;
  itens: VersaoOrcamentoItem[];
}

interface Props {
  secoes: SecaoGrupo[];
  moeda: string;
  /** Alíquota da versão — vira o BV líquido da vista Líquido. */
  percentualImposto: number;
  /** Bruto ou Líquido (− BV). Fixa em "bruto" nesta tela desde
   *  08/09/2026 (decisão 062) — o BV saiu do planejado e a chave que a
   *  alternava foi removida daqui. A prop continua porque o card de
   *  Totais precisa da MESMA vista, e a planilha do job ainda alterna. */
  visao: VisaoBv;
  readOnly?: boolean;
  /** Só o planejado abre, com a versão travada — job devolvido (128). */
  soPlanejado: boolean;
  categorias: Categoria[];
  /** BV por id do item — indexado, e não Map, porque Map não atravessa a
   *  fronteira server → client. */
  bvsPorItem: Record<string, ItemBv[]>;
  fornecedores: FornecedorOpcao[];
  versaoLabel: string;
  /** Gatilho de "Novo grupo" — desce até a linha tracejada no pé da
   *  tabela, que é onde o grupo novo vai nascer. Vem da página porque é
   *  ela que sabe se a versão aceita grupo novo. */
  novoGrupo?: React.ReactNode;
  /** Liga a coluna SAVE nas tabelas dos grupos. */
  saveVisivel?: boolean;
  savePorItem?: Record<string, EstadoSaveDaLinha>;
  onAbrirSave?: (item: VersaoOrcamentoItem) => void;
  /** Save em lote (decisão 325): a planilha desta seção na seleção. */
  escopoDoLote?: string;
  /** Liga e desliga a coluna Save. Ausente ⇒ o menu some. */
  onAlternarSave?: () => void;
  /** O botão "Save" do orçamento inteiro (decisão 154), ao lado do
   *  "Exibir". Ausente ⇒ sem botão (leitura, serviço Interno). */
  controleDoSave?: React.ReactNode;
  /** A faixa do modo ligado — o crédito que vira saldo, ou o saldo do job
   *  que o orçamento consome e o que resta. */
  faixaDoSave?: React.ReactNode;
  /** Moeda estrangeira da planilha internacional, ou `null` na nacional
   *  (decisão 072). Obrigatória: quem monta esta seção tem que dizer, e
   *  não deixar o default responder por ele. */
  moedaEstrangeira: MoedaEstrangeira | null;
  /** Orçamento de serviço Interno (decisão 105) — ver `ItensTable`. */
  interno: boolean;
  /** Decisão 287: a tradicional da mídia — ver `ItensTable`. */
  midiaTradicional: boolean;
  /** Rótulo do pé da tabela. Ausente ⇒ "Total do orçamento"; no modelo
   *  mensal é o do mês ("Total de outubro"). */
  rotuloTotal?: string;
}

export function GruposSection({
  secoes,
  moeda,
  percentualImposto,
  visao,
  readOnly,
  soPlanejado,
  categorias,
  bvsPorItem,
  fornecedores,
  versaoLabel,
  novoGrupo,
  saveVisivel,
  savePorItem,
  onAbrirSave,
  escopoDoLote,
  onAlternarSave,
  controleDoSave,
  faixaDoSave,
  moedaEstrangeira,
  interno,
  midiaTradicional,
  rotuloTotal,
}: Props) {
  const historico = useHistoricoDoOrcamento();
  // A máquina de estado mora em `_planilha/recolher-grupos`: a planilha do
  // job, a da conferência do financeiro e os blocos da visão agregada
  // usam a MESMA, e quatro cópias divergiriam na primeira correção.
  const ids = React.useMemo(() => secoes.map((s) => s.grupo.id), [secoes]);
  const recolher = useGruposRecolhiveis(ids);
  // No orçamento mensal o "Recolher grupos" mora no cabeçalho da tabela, e
  // a planilha da vista Total encosta na linha do mês (lugar-da-barra.tsx).
  const recolherNoCabecalho = useRecolherNoCabecalho();
  const colada = usePlanilhaColada();

  // Blocos ocultáveis pelo menu "Exibir" (03/09/2026). Estado de TELA:
  // não vai para o banco nem para a URL — recarregar a página traz a
  // planilha inteira de volta, que é o estado em que ela deve nascer.
  // PLANEJADO não entra: é o bloco que sempre fica.
  const [orcadoVisivel, setOrcadoVisivel] = React.useState(true);
  const [rentabilidadeVisivel, setRentabilidadeVisivel] = React.useState(true);

  const grupos = React.useMemo<GrupoDaPlanilha[]>(
    () =>
      secoes.map((s) => ({
        id: s.grupo.id,
        nome: s.grupo.nome,
        itens: s.itens,
      })),
    [secoes],
  );

  return (
    <div>
      {/* Na vista Total do mensal ela sobe para acima da linha do mês
          (lugar-da-barra.tsx). */}
      <BarraDaPlanilha>
        {/* Sem agrupamento não há o que recolher — e o botão leria
            "Expandir todos", porque nenhum grupo está aberto. O `span`
            segura o lugar para as chaves continuarem à direita. */}
        {secoes.length > 0 && !recolherNoCabecalho ? (
          <BotaoRecolherTodos
            algumAberto={recolher.algumAberto}
            onAlternarTodos={recolher.alternarTodos}
          />
        ) : (
          <span />
        )}
        <div className="flex items-center gap-3">
          {controleDoSave}
          {/* Decisão 226: o Histórico da versão aprovada, à esquerda do
              "Exibir". Só existe com o provedor (job aberto). */}
          {historico?.botao ?? null}
          {/* ⚠️ A chave Bruto ⇄ Líquido saiu daqui em 08/09/2026
              (decisão 062). O BV deixou de descontar o PLANEJADO e passou
              a descontar só o REALIZADO — que não existe nesta tela.
              Clicar nela não mudaria número nenhum. Ela continua nas
              telas do job, que é onde o realizado vive. */}
          <MenuExibirColunas
            blocos={[
              // Save só entra quando a tela sabe ligar e desligar a
              // coluna — sem isso não haveria o que a pastilha fizesse.
              ...(onAlternarSave
                ? [
                    {
                      chave: "save",
                      rotulo: "Save",
                      visivel: saveVisivel ?? false,
                      onAlternar: onAlternarSave,
                    },
                  ]
                : []),
              {
                chave: "orcado",
                rotulo: "Orçado",
                visivel: orcadoVisivel,
                onAlternar: () => setOrcadoVisivel((v) => !v),
              },
              // Sempre exibido: escondê-lo deixaria a planilha sem o
              // custo, que é o número que ela existe para mostrar.
              {
                chave: "planejado",
                rotulo: "Planejado",
                visivel: true,
                dica: "O Planejado é sempre exibido.",
              },
              // Aqui NÃO existe Realizado: ele nasce da PP, dentro do
              // job. O terceiro bloco da planilha do orçamento é a
              // Rentabilidade (Orçado × Planejado), e é ela que o menu
              // precisa nomear.
              {
                chave: "rentabilidade",
                rotulo: "Rentabilidade",
                visivel: rentabilidadeVisivel,
                onAlternar: () => setRentabilidadeVisivel((v) => !v),
              },
            ]}
          />
        </div>
      </BarraDaPlanilha>

      {/* Colada na linha do mês, a faixa do save vira uma faixa do card:
          sem margem, sem cantos e sem a borda de cima, que é a da linha. */}
      {colada && faixaDoSave ? (
        <div className="[&>div]:mb-0 [&>div]:rounded-none [&>div]:border-t-0">{faixaDoSave}</div>
      ) : (
        faixaDoSave
      )}

      {/* O card da planilha é desenhado pela própria `ItensTable` — a
          dica de teclado que vem embaixo dele precisa ficar fora do
          frame. */}
      <ItensTable
        grupos={grupos}
        moeda={moeda}
        moedaEstrangeira={moedaEstrangeira}
        interno={interno}
        midiaTradicional={midiaTradicional}
        percentualImposto={percentualImposto}
        visao={visao}
        readOnly={readOnly}
        soPlanejado={soPlanejado}
        categorias={categorias}
        estaAberto={recolher.estaAberto}
        onAlternarGrupo={recolher.alternar}
        nomeDoGrupo={(grupo) => <NomeDoGrupo grupo={grupo} readOnly={readOnly} />}
        acoesDoGrupo={
          readOnly ? undefined : (grupo) => <AcoesDoGrupo grupo={grupo} />
        }
        novoGrupo={novoGrupo}
        bvsPorItem={bvsPorItem}
        fornecedores={fornecedores}
        versaoLabel={versaoLabel}
        saveVisivel={saveVisivel}
        onAlternarSave={onAlternarSave}
        savePorItem={savePorItem}
        onAbrirSave={onAbrirSave}
        escopoDoLote={escopoDoLote}
        orcadoVisivel={orcadoVisivel}
        rentabilidadeVisivel={rentabilidadeVisivel}
        rotuloTotal={rotuloTotal}
        recolherNoCabecalho={
          recolherNoCabecalho && secoes.length > 0
            ? { algumAberto: recolher.algumAberto, onAlternarTodos: recolher.alternarTodos }
            : undefined
        }
      />
    </div>
  );
}
