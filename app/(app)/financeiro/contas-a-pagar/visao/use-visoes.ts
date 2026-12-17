"use client";

/**
 * As visões na tela (decisão 328): qual está aberta, o que mudou só na sessão
 * (o "*") e o que foi gravado.
 *
 *   * "Aplicar" guarda a mudança na aba do navegador (`sessionStorage`), por
 *     visão: abrir um título e voltar, ou trocar de visão, não perde nada.
 *     Fechar a aba do navegador esquece. Era assim com os filtros dos títulos
 *     das colunas (decisão 165), que agora moram aqui.
 *   * "Aplicar e Salvar" grava no banco, sem recarregar a página: o que a tela
 *     gravou fica em `gravado`, e vale enquanto for mais novo que o servidor.
 */

import * as React from "react";
import type { ConfigDaVisao } from "@/lib/validations/visao-do-grid";
import { abrirVisaoPorPadrao, criarVisao, excluirVisao, renomearVisao, salvarVisao } from "../actions-visoes";
import type { VisoesSalvas } from "./carregar";
import { VISAO_INICIAL, VISOES_DO_SISTEMA, arrumarConfig, lerConfig, mesmaConfig, type Visao } from "./modelo";

const GUARDADO = "visoes:contas-a-pagar";
const SEM_CONEXAO = "Não foi possível falar com o servidor. Confira a conexão e tente de novo.";

/** O Next guarda a página por alguns segundos: sair e voltar logo depois de
 *  salvar traria as visões de antes. */
let gravado: VisoesSalvas | null = null;

/** O `useLayoutEffect` só existe no navegador: no servidor ele avisa. */
const useEfeitoAntesDaPintura = typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;

type Sessao = Record<string, ConfigDaVisao>;

function lerSessao(donoId: string): { ativaId: string | null; sessao: Sessao } | null {
  try {
    const g = JSON.parse(window.sessionStorage.getItem(GUARDADO) ?? "null");
    if (!g || g.donoId !== donoId) return null;
    const sessao: Sessao = {};
    for (const [id, bruto] of Object.entries(g.sessao ?? {})) {
      const c = lerConfig(bruto);
      if (c) sessao[id] = c;
    }
    return { ativaId: typeof g.ativaId === "string" ? g.ativaId : null, sessao };
  } catch {
    // Aba anônima, armazenamento bloqueado ou texto estragado: começa limpo.
    return null;
  }
}

/** `null` = deu certo; senão, a mensagem de erro. */
async function chamar<R extends { ok: true } | { ok: false; message: string }>(
  pedido: Promise<R>,
): Promise<Extract<R, { ok: true }> | { ok: false; message: string }> {
  try {
    return (await pedido) as Extract<R, { ok: true }> | { ok: false; message: string };
  } catch {
    return { ok: false, message: SEM_CONEXAO };
  }
}

/**
 * `semGuardado`: chegando por um número do Resumo da Central (decisão 315), a
 * lista abre em "Em aberto", sem filtro nenhum — tem de somar o número clicado.
 */
export function useVisoes(doServidor: VisoesSalvas, semGuardado: boolean) {
  const [base, setBase] = React.useState<VisoesSalvas>(() =>
    gravado && gravado.donoId === doServidor.donoId && gravado.lidoEm > doServidor.lidoEm ? gravado : doServidor,
  );
  const [ativaId, setAtivaId] = React.useState(semGuardado ? VISAO_INICIAL : base.padraoId);
  const [sessao, setSessao] = React.useState<Sessao>({});
  const [lido, setLido] = React.useState(false);

  // Depois do primeiro desenho: o servidor não conhece a aba do navegador.
  useEfeitoAntesDaPintura(() => {
    const g = semGuardado ? null : lerSessao(doServidor.donoId);
    if (g) {
      setSessao(g.sessao);
      if (g.ativaId) setAtivaId(g.ativaId);
    }
    setLido(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    if (!lido) return;
    try {
      window.sessionStorage.setItem(GUARDADO, JSON.stringify({ donoId: doServidor.donoId, ativaId, sessao }));
    } catch {
      // Sem armazenamento, a mudança só não volta depois.
    }
  }, [lido, doServidor.donoId, ativaId, sessao]);

  const visoes = React.useMemo(() => [...VISOES_DO_SISTEMA, ...base.minhas], [base.minhas]);
  const ativa = visoes.find((v) => v.id === ativaId) ?? visoes[0];
  const config = sessao[ativa.id] ?? ativa.config;

  const gravar = (muda: (b: VisoesSalvas) => VisoesSalvas) =>
    setBase((b) => {
      gravado = { ...muda(b), lidoEm: Date.now() };
      return gravado;
    });
  const esquecer = (id: string) =>
    setSessao((s) => {
      const { [id]: _, ...resto } = s;
      return resto;
    });
  const minha = (id: string, muda: (v: Visao) => Visao) =>
    gravar((b) => ({
      ...b,
      minhas: b.minhas.map((v) => (v.id === id ? muda(v) : v)).sort((a, z) => a.nome.localeCompare(z.nome, "pt-BR")),
    }));

  return {
    visoes,
    ativa,
    config,
    padraoId: base.padraoId,
    alterada: (id: string) => id in sessao,
    configDe: (v: Visao) => sessao[v.id] ?? v.config,
    escolher: setAtivaId,
    /** Muda a visão aberta só nesta sessão. A função recebe a configuração de
     *  agora: duas mudanças no mesmo clique somam. */
    mudar(muda: (c: ConfigDaVisao) => ConfigDaVisao) {
      setSessao((s) => {
        const nova = arrumarConfig(muda(s[ativa.id] ?? ativa.config));
        if (!mesmaConfig(nova, ativa.config)) return { ...s, [ativa.id]: nova };
        const { [ativa.id]: _, ...resto } = s;
        return resto;
      });
    },
    descartar: () => esquecer(ativa.id),
    async salvar(c: ConfigDaVisao): Promise<string | null> {
      const { id } = ativa;
      const nova = arrumarConfig(c);
      const r = await chamar(salvarVisao(id, nova));
      if (!r.ok) return r.message;
      minha(id, (v) => ({ ...v, config: nova }));
      esquecer(id);
      return null;
    },
    /** `daAtiva`: o "Salvar como" leva as alterações para a visão nova, e a de
     *  origem volta ao que estava salvo. */
    async criar(nome: string, c: ConfigDaVisao, daAtiva: boolean): Promise<string | null> {
      const origem = ativa.id;
      const nova = arrumarConfig(c);
      const r = await chamar(criarVisao(nome, nova));
      if (!r.ok) return r.message;
      gravar((b) => ({
        ...b,
        minhas: [...b.minhas, { id: r.id, nome: nome.trim(), sistema: false, config: nova }].sort((a, z) =>
          a.nome.localeCompare(z.nome, "pt-BR"),
        ),
      }));
      if (daAtiva) esquecer(origem);
      setAtivaId(r.id);
      return null;
    },
    async renomear(nome: string): Promise<string | null> {
      const { id } = ativa;
      const r = await chamar(renomearVisao(id, nome));
      if (!r.ok) return r.message;
      minha(id, (v) => ({ ...v, nome: nome.trim() }));
      return null;
    },
    async excluir(): Promise<string | null> {
      const { id } = ativa;
      const r = await chamar(excluirVisao(id));
      if (!r.ok) return r.message;
      gravar((b) => ({
        ...b,
        minhas: b.minhas.filter((v) => v.id !== id),
        padraoId: b.padraoId === id ? VISAO_INICIAL : b.padraoId,
      }));
      esquecer(id);
      setAtivaId(VISAO_INICIAL);
      return null;
    },
    async abrirPorPadrao(): Promise<string | null> {
      const { id } = ativa;
      const r = await chamar(abrirVisaoPorPadrao(id));
      if (!r.ok) return r.message;
      gravar((b) => ({ ...b, padraoId: id }));
      return null;
    },
  };
}

export type Visoes = ReturnType<typeof useVisoes>;
