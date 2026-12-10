"use client";

/**
 * A Conciliação automática um dia por vez (10/12/2026, a lentidão da aba):
 * o que a barra de dias pede ao servidor.
 *
 * A página traz as pendentes, as linhas do dia aberto e o resumo dos outros
 * dias. Aqui a tela pede o dia em que a pessoa está, quando ele ainda não
 * veio, e adianta os vizinhos (o anterior e o próximo), para a seta da barra
 * de dias trocar de dia sem espera. "Todos os dias" (`dia` nulo) pede todos
 * de uma vez, só quando a pessoa clica.
 *
 * O que foi pedido vale enquanto a leitura da página for a mesma: toda ação
 * da aba relê a página (o dia aberto vai num cookie da conta, então ele já
 * volta junto), e os dias pedidos antes são descartados com a leitura velha.
 */

import * as React from "react";
import type { DadosDaAbaBanco, LinhasDosDias } from "./banco-dados";
import { comMaisDias, diaEstaCarregado, doDiaAberto, semDias, type DiasCarregados } from "./linhas-por-dia";

const chaveDe = (pedido: string[] | "todos") => (pedido === "todos" ? "todos" : pedido.join(","));

/** O que está em curso numa leitura da página. */
interface Curso {
  base: DadosDaAbaBanco;
  /** Os dias pedidos e ainda sem resposta ("todos" incluído). */
  dias: Set<string>;
  /** Os vizinhos cujo pedido adiantado falhou. */
  semAdiantar: Set<string>;
  cancelar: AbortController[];
}

export function useLinhasPorDia(
  banco: DadosDaAbaBanco,
  /** O dia aberto; nulo, todos os dias em aberto. */
  dia: string | null,
  /** Os dias ao lado do aberto, para adiantar. */
  vizinhos: string[],
): {
  carregados: DiasCarregados;
  /** O dia aberto ainda não tem todas as linhas na tela. */
  carregando: boolean;
  /** A leitura do dia aberto falhou. */
  erro: boolean;
  tentarDeNovo: () => void;
} {
  // Tudo o que já chegou fica guardado sem redesenhar a tela: o vizinho
  // adiantado não muda nada do dia aberto, e redesenhar a tabela inteira por
  // ele travaria a tela à toa. A tela só é avisada (`versao`) quando chega o
  // dia em que a pessoa está.
  const guardados = React.useRef<DiasCarregados>(semDias(banco));
  const [versao, setVersao] = React.useState(0);
  const diaAberto = React.useRef(dia);
  diaAberto.current = dia;
  // Do que está guardado, só as linhas do dia aberto vão para a tela.
  const carregados = React.useMemo(
    () => doDiaAberto(guardados.current.base === banco ? guardados.current : semDias(banco), dia),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `versao` diz que o guardado mudou
    [banco, dia, versao],
  );
  const [falha, setFalha] = React.useState<{ base: DadosDaAbaBanco; chave: string } | null>(null);
  // O que está em curso, por leitura da página: o dia ("todos" incluído) e quem cancela.
  const emCurso = React.useRef<Curso>({ base: banco, dias: new Set(), semAdiantar: new Set(), cancelar: [] });
  // Um pedido terminou sem trazer nada (falhou): a tela olha de novo o que falta.
  const [rodada, setRodada] = React.useState(0);

  // A leitura da página mudou (ou a aba saiu da tela): o que estava em curso não serve mais.
  React.useEffect(() => {
    emCurso.current = { base: banco, dias: new Set(), semAdiantar: new Set(), cancelar: [] };
    const desta = emCurso.current;
    return () => desta.cancelar.forEach((c) => c.abort());
  }, [banco]);

  const pedir = React.useCallback(
    (pedido: string[] | "todos", avisarFalha: boolean) => {
      const curso = emCurso.current;
      if (curso.base !== banco) return;
      const dias = pedido === "todos" ? ["todos"] : pedido.filter((d) => !curso.dias.has(d));
      if (!dias.length || (pedido === "todos" && curso.dias.has("todos"))) return;
      dias.forEach((d) => curso.dias.add(d));
      const cancelar = new AbortController();
      curso.cancelar.push(cancelar);
      const alvo: string[] | "todos" = pedido === "todos" ? "todos" : dias;
      const endereco = `/api/financeiro/conciliacao/linhas-dos-dias?conta=${banco.conta.id}&${alvo === "todos" ? "todos=1" : `dias=${alvo.join(",")}`}`;
      fetch(endereco, { signal: cancelar.signal, cache: "no-store", headers: { Accept: "application/json" } })
        .then(async (res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return (await res.json()) as LinhasDosDias;
        })
        .then((r) => {
          if (cancelar.signal.aborted) return;
          guardados.current = comMaisDias(guardados.current.base === banco ? guardados.current : semDias(banco), alvo, r);
          // Só o dia em que a pessoa está redesenha a tela.
          const aberto = diaAberto.current;
          if (alvo === "todos" ? aberto === null : aberto !== null && alvo.includes(aberto)) setVersao((n) => n + 1);
        })
        .catch((e) => {
          if (cancelar.signal.aborted) return;
          console.error("[conciliacao.linhas_por_dia]", e);
          // O vizinho que falhou não é adiantado de novo: se a pessoa for até
          // ele, o pedido sai outra vez, e aí a falha aparece.
          if (avisarFalha) setFalha({ base: banco, chave: chaveDe(alvo) });
          else dias.forEach((d) => curso.semAdiantar.add(d));
          setRodada((n) => n + 1);
        })
        .finally(() => {
          if (emCurso.current === curso) dias.forEach((d) => curso.dias.delete(d));
        });
    },
    [banco],
  );

  const falhaDoDia = !!falha && falha.base === banco && (dia === null ? falha.chave === "todos" : falha.chave.split(",").includes(dia));
  const carregando = !diaEstaCarregado(banco, carregados, dia);
  const adiantar = vizinhos.join(",");
  React.useEffect(() => {
    if (!banco.resumoDosDias || falhaDoDia) return;
    const tem = guardados.current.base === banco ? guardados.current : semDias(banco);
    if (!diaEstaCarregado(banco, tem, dia)) {
      pedir(dia === null ? "todos" : [dia], true);
      return;
    }
    // O dia aberto está na tela: adianta os vizinhos, num pedido só.
    const faltam = (adiantar ? adiantar.split(",") : []).filter((d) => !diaEstaCarregado(banco, tem, d) && !emCurso.current.semAdiantar.has(d));
    if (dia !== null && faltam.length) pedir(faltam, false);
  }, [banco, dia, adiantar, falhaDoDia, pedir, rodada, versao]);

  return { carregados, carregando: carregando && !falhaDoDia, erro: falhaDoDia, tentarDeNovo: () => setFalha(null) };
}
