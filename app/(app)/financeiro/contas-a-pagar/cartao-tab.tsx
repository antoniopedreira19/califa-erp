"use client";

/**
 * Aba "Cartão" — a porta e o extrato (decisão 093, entrega 2, 20/09/2026).
 *
 * Mesmo padrão da Conciliação (decisão 091): sem cartão na URL, a CAPA —
 * um card por cartão com a fatura em curso (grade até cinco cartões,
 * lista com busca de seis em diante); com `?cartao=`, a FATURA daquele
 * cartão como extrato, com as mesmas colunas da conciliação, navegável
 * por competência (`?competencia=AAAA-MM`).
 *
 * A aba mostra só o que já teve baixa: o item entra na fatura quando o
 * pagamento é confirmado em Títulos a Pagar com forma "cartão". O que
 * ainda aparece como pendente é legado roteado antes da 093 (ou ajuste de
 * um fechamento reaberto), e entra na fatura quando ela fechar.
 *
 * Toda navegação daqui é por URL: o servidor monta o extrato da
 * competência pedida e devolve a página. A troca de aba em si não vai ao
 * servidor (ver `contas-pagar-tabs.tsx`).
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { History, Plus } from "lucide-react";
import type { CartaoOption } from "@/components/financeiro/forma-pagamento-field";
import type { PlanoContaTipo, PlanoContaSubtipo } from "@/lib/types";
import type { ExtratoDaFatura, StatusFatura } from "@/lib/data/fatura-cartao-extrato";
import type { TituloRow } from "./titulos-pagar-list";
import type { FaturaDoCartao } from "./fechar-fatura-dialog";
import { ContaAvulsaDrawer } from "./conta-avulsa-drawer";
import { CartaoCapa, FILTRO_DA_CAPA_VAZIO, type FiltroDaCapa } from "./cartao-capa";
import { CartaoFatura } from "./cartao-fatura";
import { CartaoHistoricoTela } from "./cartao-historico-tela";
import { useHistoricoDosCartoes } from "./use-historico-dos-cartoes";
import type { CartaoSemCadastro, FaturaNoCartao } from "@/lib/historico-cartoes/no-cartao";

/** A fatura que o card da capa mostra: a aberta mais antiga do cartão
 *  (é a que o financeiro fecha primeiro), ou a fechada que espera baixa. */
export type FaturaEmCurso = {
  id: string;
  codigo: string;
  /** `AAAA-MM` do fechamento. */
  competencia: string;
  status: "aberta" | "fechada";
  total: number;
  qtd_itens: number;
  fecha: string;
  vence: string;
};

export type CartaoDaCapa = {
  cartao: CartaoOption;
  emCurso: FaturaEmCurso | null;
};

/** Uma fatura do cartão escolhido, para o calendário e as setas. */
export type FaturaDoCalendario = {
  id: string;
  codigo: string;
  competencia: string;
  status: StatusFatura;
  total: number;
};

export type FaturaTela = {
  cartaoId: string;
  competencia: string;
  /** `null` quando o cartão não tem fatura nessa competência. */
  extrato: ExtratoDaFatura | null;
  faturas: FaturaDoCalendario[];
};

export interface CartaoTabProps {
  cartoes: CartaoOption[];
  capa: CartaoDaCapa[];
  /** O que a URL pediu; `null` na capa. */
  tela: FaturaTela | null;
  /** As faturas abertas/fechadas com a soma que o fechamento usa. */
  faturasDoCartao: FaturaDoCartao[];
  /** Os títulos de cartão (a pagar + pagos): é por eles que a linha do
   *  extrato ganha as ações de estornar compra e ver a baixa. */
  titulos: TituloRow[];
  /** `?historico=1`: abre no histórico da planilha (decisão 316). */
  abrirHistorico: boolean;
  /** As faturas da planilha de cada cartão cadastrado (decisão 334). */
  historicoPorCartao: Record<string, FaturaNoCartao[]>;
  semCadastro: CartaoSemCadastro[];
  tipos: PlanoContaTipo[];
  subtipos: PlanoContaSubtipo[];
  /** Daqui para baixo, o que o drawer de conta avulsa precisa para o
   *  atalho "Lançar pagamento". */
  tenantId: string;
  empresas: Array<{ id: string; nome: string }>;
  fornecedores: Array<{ id: string; nome: string; cpf_cnpj?: string | null }>;
  clientes: Array<{ id: string; nome: string }>;
  regionais: Array<{ id: string; nome: string; ativo: boolean; empresa_id: string }>;
}

export function CartaoTab(props: CartaoTabProps) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  // O filtro da capa sobrevive à ida e volta da fatura: esta aba continua
  // montada no `router.push`, a capa não (decisão 108).
  const [filtroDaCapa, setFiltroDaCapa] = React.useState<FiltroDaCapa>(FILTRO_DA_CAPA_VAZIO);

  const [noHistorico, setNoHistorico] = React.useState(props.abrirHistorico);
  const [cartaoDoHistorico, setCartaoDoHistorico] = React.useState<string | null>(null);

  // O mês da planilha não tem nada no servidor: troca aqui, sem refazer a
  // página. Vale até a página trazer outro cartão ou outra competência.
  const [mesLocal, setMesLocal] = React.useState<string | null>(null);
  const daPagina = props.tela ? `${props.tela.cartaoId}|${props.tela.competencia}` : "";
  React.useEffect(() => setMesLocal(null), [daPagina]);
  const tela = props.tela && mesLocal ? { ...props.tela, competencia: mesLocal, extrato: null } : props.tela;
  const doCartao = (tela && props.historicoPorCartao[tela.cartaoId]) || [];
  const naPlanilha = !!tela && !tela.extrato && doCartao.some((h) => h.competencia === tela.competencia);
  const historico = useHistoricoDosCartoes(props.tipos, props.subtipos, (!props.tela && noHistorico) || naPlanilha);

  function trocarCompetencia(c: string) {
    if (!props.tela) return;
    // Com fatura no sistema, quem monta o extrato é o servidor.
    const daPaginaAtual = c === props.tela.competencia;
    if (!daPaginaAtual && props.tela.faturas.some((f) => f.competencia === c)) {
      irPara(props.tela.cartaoId, c);
      return;
    }
    setMesLocal(daPaginaAtual ? null : c);
    const url = new URL(window.location.href);
    url.searchParams.set("competencia", c);
    window.history.replaceState(null, "", url.toString());
  }

  // O histórico não depende do servidor da página: troca na hora, e a URL
  // acompanha para o recarregar e o voltar acharem a mesma tela.
  function mostrarHistorico(sim: boolean) {
    setNoHistorico(sim);
    const url = new URL(window.location.href);
    if (sim) url.searchParams.set("historico", "1");
    else url.searchParams.delete("historico");
    window.history.replaceState(null, "", url.toString());
  }

  function irPara(cartaoId: string | null, competencia?: string) {
    const params = new URLSearchParams({ tab: "cartao" });
    if (cartaoId) params.set("cartao", cartaoId);
    if (cartaoId && competencia) params.set("competencia", competencia);
    startTransition(() => {
      router.push(`/financeiro/contas-a-pagar?${params.toString()}`);
    });
  }

  // Lançar pagamento — a despesa que NASCE no cartão (assinatura, compra
  // sem pedido). É uma conta avulsa como qualquer outra, com código `AV-`;
  // o atalho só poupa reencontrar o cartão. Na capa abre sem
  // pré-seleção; dentro do cartão, já com ele.
  const lancarPagamento = (
    <ContaAvulsaDrawer
      mode="criar"
      tenantId={props.tenantId}
      empresas={props.empresas}
      tipos={props.tipos}
      subtipos={props.subtipos}
      fornecedores={props.fornecedores}
      clientes={props.clientes}
      regionais={props.regionais}
      cartoes={props.cartoes}
      cartaoPreSelecionadoId={props.tela?.cartaoId}
      trigger={
        <button
          type="button"
          className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-california-red px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-california-red-hover"
        >
          <Plus className="h-4 w-4" />
          Lançar pagamento
        </button>
      }
    />
  );

  if (!props.tela && noHistorico) {
    return (
      <CartaoHistoricoTela historico={historico} cartaoInicial={cartaoDoHistorico} onVoltar={() => mostrarHistorico(false)} />
    );
  }

  if (!tela) {
    return (
      <CartaoCapa
        capa={props.capa}
        historico={props.historicoPorCartao}
        semCadastro={props.semCadastro}
        onAbrirHistorico={(chave) => {
          setCartaoDoHistorico(chave);
          mostrarHistorico(true);
        }}
        pending={pending}
        onAbrir={(id) => irPara(id)}
        lancarPagamento={
          <>
            <button
              type="button"
              onClick={() => {
                setCartaoDoHistorico(null);
                mostrarHistorico(true);
              }}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-border bg-white px-3.5 py-2 text-sm font-semibold text-muted-foreground transition-colors hover:border-california-red hover:text-california-red"
            >
              <History className="h-4 w-4" />
              Histórico
            </button>
            {lancarPagamento}
          </>
        }
        filtro={filtroDaCapa}
        onFiltro={setFiltroDaCapa}
      />
    );
  }

  return (
    <CartaoFatura
      cartoes={props.cartoes}
      capa={props.capa}
      tela={tela}
      historico={doCartao}
      renderHistorico={(f) => (
        <CartaoHistoricoTela historico={historico} embutida={{ chaves: f.chaves, vencimento: f.vencimento }} onVoltar={() => irPara(null)} />
      )}
      faturasDoCartao={props.faturasDoCartao}
      titulos={props.titulos}
      tipos={props.tipos}
      subtipos={props.subtipos}
      regionais={props.regionais}
      pending={pending}
      onVoltar={() => irPara(null)}
      onTrocarCartao={(id) => irPara(id)}
      onTrocarCompetencia={trocarCompetencia}
      lancarPagamento={lancarPagamento}
    />
  );
}
