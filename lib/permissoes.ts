/**
 * Matriz de permissoes do ERP California — parte PURA (client-safe).
 *
 * Este arquivo NAO importa nada que puxe next/headers ou audit. Client
 * components (ex.: components/sidebar.tsx) importam daqui em seguranca.
 *
 * As duas funcoes que fazem side-effect (`checarPermissao` e
 * `requirePermissao`, que gravam `acao_negada` na auditoria) moram em
 * `lib/permissoes-server.ts`. Server actions e server components devem
 * importar daquele modulo.
 *
 * Sempre que uma permissao nova nascer, adicione uma linha na tabela
 * `permissoes` e o resto se propaga automaticamente. A propria tela do
 * admin em /admin/usuarios/permissoes (futura) le esse objeto.
 *
 * Ver spec: docs/superpowers/specs/2026-09-03-permissoes-e-papeis-design.md.
 */

import type { AppRole, PPStatus } from "./types";
import { podeCancelarPP } from "./types";

/**
 * Cada chave e um "recurso.acao" (ex: "orcamentos.aprovar"). O valor e
 * a lista de papeis que podem executar.
 *
 * Observacao sobre Freelancer: o escopo row-level ("so os projetos onde
 * ele participa") NAO vive aqui — vive nas policies RLS que filtram por
 * projeto_responsaveis. Aqui e so a checagem de papel.
 */
export const permissoes = {
  // ==================================================================
  // Sidebar — visibilidade dos itens de menu
  // ==================================================================
  "sidebar.home":                ["administrador", "gerente_producao", "produtor", "freelancer", "financeiro"],
  /**
   * Modulo Cadastros (item da barra desde 10/11/2026). Freelancer e RH
   * ficam de fora (Tiago, 10/11/2026): o freelancer cadastra fornecedor so
   * pelo formulario rapido da PP (`cadastros.fornecedores.inline`).
   */
  "sidebar.cadastros":           ["administrador", "financeiro", "gerente_producao", "produtor"],
  "sidebar.orcamentos":          ["administrador", "gerente_producao", "produtor", "freelancer", "financeiro"],
  "sidebar.jobs":                ["administrador", "gerente_producao", "produtor", "freelancer", "financeiro"],
  "sidebar.financeiro":          ["administrador", "financeiro"],
  "sidebar.desembolsos":         ["administrador", "gerente_producao", "produtor", "financeiro"],
  "sidebar.relatorios":          ["administrador", "financeiro"],
  "sidebar.administracao":       ["administrador"],
  /**
   * Modulo RH: cadastro de colaboradores, alocacao, salario, niveis.
   * Financeiro entrou em 30/11/2026: leitura do modulo inteiro — aprova
   * folha, consome DRE de pessoal e beneficios, precisa consultar
   * colaboradores, niveis, contratacoes, ferias, rescisoes, beneficios e
   * 13o. Escrita continua com RH/admin (server actions filtram).
   */
  "sidebar.rh":                  ["administrador", "rh", "financeiro"],
  /**
   * Modulo Freelancers: cadastro mestre, contratos, solicitacoes de
   * contratacao. Isolado do RH no inicio (Fases 1-4); integracao com
   * folha/colaboradores vem depois. Freelancer (role) nao ve o modulo:
   * ele acessa via link publico quando for a vez dele.
   */
  "sidebar.freelancers":         ["administrador", "rh", "financeiro", "gerente_producao", "produtor"],

  // ==================================================================
  // Chave "Meus/Todos" nas listas (Projetos, Orcamentos, Jobs)
  // Freelancer NAO ve o toggle — filtro dele fica sempre em "Meus".
  // ==================================================================
  "listas.chave_meus_todos":     ["administrador", "gerente_producao", "produtor", "financeiro"],

  // ==================================================================
  // Cadastros globais
  // ==================================================================
  /**
   * A tela de Clientes: criar, editar, inativar e reativar. Financeiro
   * entrou em 07/10/2026 (decisao do Tiago): os dados de faturamento do
   * cliente moram ali.
   */
  /**
   * GP entrou em 10/11/2026 (Tiago): cria e edita cliente pela tela, como
   * Admin e Financeiro. Inativar e reativar ficaram em `.inativar`.
   * Tambem e o lapis do campo Cliente no orcamento.
   */
  "cadastros.clientes.editar":              ["administrador", "financeiro", "gerente_producao"],
  /** Abrir a tela de Clientes (lista e cadastro). 10/11/2026. */
  "cadastros.clientes.ver":                 ["administrador", "financeiro", "gerente_producao"],
  /** Inativar e reativar cliente — continua so de Admin e Financeiro. */
  "cadastros.clientes.inativar":            ["administrador", "financeiro"],
  /**
   * Cadastro rapido de cliente DENTRO do formulario de projeto (decisao
   * 089, liberado em 18/09/2026). Vale so para CRIAR — abrir o cadastro de
   * um cliente que ja existe continua em `.editar`.
   *
   * NAO inclui produtor (decisao do Tiago, 18/09/2026): cliente e relacao
   * comercial da agencia, e quem a abre e o GP. O fornecedor, que e o
   * oposto (nasce da necessidade da producao), tem o gate mais largo.
   */
  "cadastros.clientes.inline":              ["administrador", "gerente_producao"],
  /**
   * A tela de Fornecedores: criar, editar, inativar e a declaracao do
   * Simples. Financeiro entrou em 07/10/2026 (decisao do Tiago, revisao da
   * 142): a declaracao ficou so na tela, e e o financeiro quem a recebe.
   */
  "cadastros.fornecedores.editar":          ["administrador", "financeiro"],
  /**
   * Abrir as telas de Fornecedores e Veiculos (10/11/2026, Tiago). GP e
   * Produtor criam e editam por elas com o mesmo gate da PP (`.inline`);
   * inativar e reativar continuam em `.editar`. Freelancer nao abre a
   * tela: fica so com o formulario rapido.
   */
  "cadastros.fornecedores.ver":             ["administrador", "financeiro", "gerente_producao", "produtor"],
  /**
   * Exportar o cadastro inteiro em Excel, pelo botao da tela de
   * Fornecedores (12/11/2026, revisto 04/12/2026). A planilha leva conta e
   * PIX; abriu para GP e Produtor porque quem tem `.inline` ja le e edita
   * conta/PIX de qualquer fornecedor pelo lapis (contradicao com o lock
   * original, que supunha que so Admin/Financeiro editavam). O export fica
   * auditado em `fornecedores.exportados` com quantidade e filtro.
   */
  "cadastros.fornecedores.exportar":        ["administrador", "financeiro", "gerente_producao", "produtor"],
  /**
   * Cadastro rapido de fornecedor DENTRO do fluxo de PP (drawer inline).
   * Inclui freelancer desde 18/09/2026 (decisao do Tiago): ele edita o
   * realizado dos jobs dele (`jobs.editar_realizado`) e esbarra no mesmo
   * fornecedor que ainda nao esta na lista.
   *
   * Cria E edita desde a decisao 177 (Tiago, 15/10/2026): o lapis do campo
   * Fornecedor abre qualquer cadastro, nao so o pendente da 166. Inativar e
   * reativar continuam na tela, com `.editar`.
   */
  "cadastros.fornecedores.inline":          ["administrador", "gerente_producao", "produtor", "freelancer"],
  /**
   * Cadastro rapido de portal de fornecedor do cliente DENTRO do envio do
   * job para faturamento (decisao 050). Espelha `jobs.enviar_faturamento`:
   * quem pode enviar precisa poder cadastrar o portal que o envio pede.
   */
  "cadastros.clientes.portal_inline":       ["administrador", "gerente_producao"],
  "cadastros.empresas.editar":              ["administrador"],
  "cadastros.contas_bancarias.editar":      ["administrador", "financeiro"],
  "cadastros.plano_contas.editar":          ["administrador", "financeiro"],
  "cadastros.cartoes.editar":               ["administrador", "financeiro"],
  "cadastros.categorias_orcamento.editar":  ["administrador"],
  "cadastros.cidades.editar":               ["administrador"],
  /**
   * Criação rápida de cidade DENTRO do combobox do orçamento (fluxo IBGE
   * ou manual). Espelha `cadastros.fornecedores.inline`: quem cria
   * orçamento precisa poder adicionar cidade sem sair do formulário.
   */
  "cadastros.cidades.inline":               ["administrador", "gerente_producao", "produtor"],
  "cadastros.usuarios.editar":              ["administrador"],
  "auditoria.ver":                          ["administrador"],

  // ==================================================================
  // Orcamento
  // ==================================================================
  /** Ver bruto completo (BV, totais, save). */
  "orcamentos.ver":                ["administrador", "gerente_producao", "produtor", "financeiro"],
  /** Ver bruto restrito (sem BV, sem totais, sem save) — Freelancer. */
  "orcamentos.ver_restrito":       ["freelancer"],
  /** UI podeEditar: gate generico de "posso mexer neste orcamento?". */
  "orcamentos.editar":             ["administrador", "gerente_producao", "produtor"],
  "orcamentos.criar":              ["administrador", "gerente_producao", "produtor"],
  "orcamentos.duplicar":           ["administrador", "gerente_producao", "produtor"],
  "orcamentos.exportar":           ["administrador", "gerente_producao", "produtor"],
  "orcamentos.editar_impostos":    ["administrador", "gerente_producao"],
  /** Exceção no fechamento do internacional (decisão 206): int. taxes,
   *  impostos BR e custo de transação fora do padrão, com motivo, só numa
   *  versão. O banco confere de novo (`versao_fechamento_internacional_no_padrao`). */
  // Decisão 225: o GP também; a versão com exceção vai ao Comitê.
  "orcamentos.excecao_fechamento": ["administrador", "gerente_producao"],
  "orcamentos.aprovar":            ["administrador", "gerente_producao"],
  /** Marcar save e consumo de save no orçamento (24/09/2026): a mesma
   *  regra do job — administrador ou GP. */
  "orcamentos.marcar_em_save":     ["administrador", "gerente_producao"],

  // ==================================================================
  // Job
  // ==================================================================
  /** Ver job completo (metadata, planejado, realizado, rentabilidade). */
  "jobs.ver":                     ["administrador", "gerente_producao", "produtor", "financeiro"],
  /** Ver job restrito (so planejado + realizado) — Freelancer. */
  "jobs.ver_restrito":            ["freelancer"],
  /** UI podeEditar: gate generico de metadata/estado do job. */
  "jobs.editar":                  ["administrador", "gerente_producao", "produtor"],
  "jobs.editar_metadata":         ["administrador", "gerente_producao", "produtor"],
  /** Freelancer edita realizado dos jobs dele (escopo row-level pelo RLS). */
  "jobs.editar_realizado":        ["administrador", "gerente_producao", "produtor", "freelancer"],
  /** Gerar, consumir, retirar e cancelar pedido de save no job (decisão
   *  099, revista em 24/09/2026): administrador ou qualquer GP. O produtor
   *  não mexe no save. O banco confere de novo (`save_pode_mexer_no_job`). */
  "jobs.consumir_save":           ["administrador", "gerente_producao"],
  /** Registrar a errata — é o que a manda ao financeiro (decisão 159,
   *  08/10/2026): o GP e o administrador. Até ali o produtor estava aqui,
   *  mas a tela nunca lhe mostrou o botão; o banco agora confere de novo
   *  (`registrar_errata_do_job`). */
  "jobs.criar_errata":            ["administrador", "gerente_producao"],
  /** Preparar a errata e deixá-la PRONTA PARA ENVIO, editar e descartar a
   *  pronta (decisão 159): o produtor faz a errata, e um GP a revisa e
   *  envia. O GP e o administrador entram para descartar a pronta. A RLS de
   *  `jobs_erratas_prontas` confere os mesmos três papéis. */
  "jobs.preparar_errata":         ["administrador", "gerente_producao", "produtor"],
  /** Gerar, editar e cancelar PP. O freelancer entrou em 06/10/2026
   *  (Tiago, revisão da decisão 136): faz o mesmo que o produtor — gera,
   *  edita e cancela a PP ainda não enviada —, só nos jobs dos projetos em
   *  que está na Equipe (a RLS de `pedidos_compra` recorta). Enviar ao
   *  financeiro continua em `jobs.enviar_pp`. */
  "jobs.emitir_pp":               ["administrador", "gerente_producao", "produtor", "freelancer"],
  "jobs.cancelar_pp":             ["administrador", "gerente_producao", "produtor", "freelancer"],
  /** Enviar (e reenviar) PP ao financeiro (decisão 136, 01/10/2026): o
   *  produtor gera, edita e cancela a PP ainda não enviada; enviar é do GP.
   *  Antes não havia recurso próprio — valia a checagem de dono do job. */
  "jobs.enviar_pp":               ["administrador", "gerente_producao"],
  /** Corrigir a NF da PP em avaliação sem aprovar (revisão da decisão 152,
   *  07/10/2026): quem envia (GP e administrador) e o financeiro. A parte
   *  da nota nesta PP, sempre; os dados da nota até o financeiro registrá-la.
   *  O banco confere de novo (`corrigir_notas_fiscais_da_pp`). */
  "jobs.corrigir_nf_pp":          ["administrador", "gerente_producao", "financeiro"],
  /** Ligar e desligar, na Equipe do job, a chave que deixa o Produtor
   *  Responsável enviar PPs ao financeiro como o GP (decisão 174). O banco
   *  confere de novo (`definir_envio_de_pp_do_produtor`). */
  "jobs.liberar_envio_pp_produtor": ["administrador", "gerente_producao"],
  /** Trocar, na Equipe do job, o GP e o Produtor Responsáveis de job aberto
   *  (decisão 176): qualquer GP e o administrador, sem errata e sem o
   *  financeiro. O banco confere de novo (`trocar_responsavel_do_job`). */
  "jobs.trocar_responsaveis":     ["administrador", "gerente_producao"],
  /** Renomear o job aberto pelo "⋯" do cabeçalho (decisão 296): o nome da
   *  produção e o do orçamento de origem, nunca o do financeiro. Os papéis
   *  da troca de responsáveis. O banco confere de novo (`renomear_job`). */
  "jobs.renomear":                ["administrador", "gerente_producao"],
  /** Pôr e tirar gente da Equipe do projeto pelo botão "Equipe" do job e
   *  da visão agregada (decisão 174): GPs e produtores. Os mesmos papéis do
   *  "Editar projeto" (`orcamentos.editar`). */
  "projetos.editar_equipe":       ["administrador", "gerente_producao", "produtor"],
  /** Pôr e tirar gente da Equipe do job de pagamentos e ligar a chave
   *  "Envia PP" de cada produtor dela (decisão 282): o financeiro (que cria
   *  o job), os GPs e os produtores. Quem criou o job também muda, mesmo
   *  sem o papel. O banco confere de novo
   *  (`salvar_equipe_do_job_de_pagamentos`). */
  "jobs.editar_equipe_de_pagamentos": ["administrador", "financeiro", "gerente_producao", "produtor"],
  /** Enviar (e reenviar, se devolvido) o job para abertura no financeiro.
   *  Só o GP (Tiago, 22/09/2026): até aqui a action não tinha gate e o
   *  produtor enviava. */
  "jobs.enviar_abertura":         ["administrador", "gerente_producao"],
  "jobs.enviar_faturamento":      ["administrador", "gerente_producao"],
  /** Confirmar o BV e mandá-lo ao contas a receber (decisão 080). Lançar e
   *  negociar o BV continua em `jobs.editar`; confirmar é do GP. */
  "jobs.confirmar_bv":            ["administrador", "gerente_producao"],
  "jobs.encerrar":                ["administrador", "gerente_producao"],
  /** Pedir o cancelamento do job JÁ ABERTO (decisão 169): o GP e o
   *  administrador, os mesmos do "Cancelar aprovação". Retirar o pedido
   *  também. O banco confere de novo (`solicitar_cancelamento_do_job`). */
  "jobs.solicitar_cancelamento":  ["administrador", "gerente_producao"],
  /** Aprovar ou recusar o pedido de cancelamento, na fila da Abertura de Job
   *  (decisão 169). O banco confere de novo (`aprovar_cancelamento_do_job`). */
  "jobs.decidir_cancelamento":    ["administrador", "financeiro"],
  /** Devolver a errata à produção, com motivo, na revisão da abertura
   *  (decisão 333). O banco confere de novo (`devolver_errata_do_job`). */
  "jobs.devolver_errata":         ["administrador", "financeiro"],
  /** Abrir job no financeiro — via /financeiro/abertura-de-job. */
  "jobs.abrir_financeiro":        ["administrador", "financeiro"],
  /** "Editar orçado" da Planilha Interna do job no financeiro (decisão
   *  115): os valores do orçado, sem aprovação, até a primeira nota ou o
   *  encerramento. O banco confere de novo na policy de
   *  `jobs_alteracoes_financeiro`. */
  "jobs.editar_orcado_financeiro": ["administrador", "financeiro"],

  // ==================================================================
  // Chat de job
  // ==================================================================
  "chat.ver":                     ["administrador", "gerente_producao", "produtor", "freelancer", "financeiro"],
  /**
   * Escrever pelo lado da PRODUÇÃO — os chats dentro de `/jobs`. A
   * mensagem sai marcada como "Produção" (decisão 058), então quem passa
   * aqui é quem trabalha nesse lado.
   */
  "chat.enviar":                  ["administrador", "gerente_producao", "produtor"],
  /**
   * Escrever pelo lado do FINANCEIRO — o chat de PPs em Contas a Pagar e
   * o chat do job em `/financeiro/jobs`. A mensagem sai marcada como
   * "Financeiro". São gates separados de propósito: o papel `financeiro`
   * responde a produção, mas não escreve de dentro do módulo Jobs
   * (decisão 058).
   */
  "chat.enviar_financeiro":       ["administrador", "financeiro"],

  // ==================================================================
  // Financeiro (contas, conciliacao, fluxo)
  // ==================================================================
  "financeiro.contas_pagar":      ["administrador", "financeiro"],
  "financeiro.contas_receber":    ["administrador", "financeiro"],
  "financeiro.conciliacao":       ["administrador", "financeiro"],
  "financeiro.fluxo_caixa":       ["administrador", "financeiro"],

  // ==================================================================
  // Desembolsos
  // ==================================================================
  "desembolsos.solicitar":        ["administrador", "gerente_producao", "produtor", "financeiro"],
  "desembolsos.aprovar":          ["administrador", "financeiro"],

  // ==================================================================
  // Relatorios
  // ==================================================================
  "relatorios.ver":               ["administrador", "financeiro"],

  // ==================================================================
  // RH — modulo 2026-09-16 (colaboradores, alocacao, salario, niveis)
  // Leitura: administrador, rh e financeiro (30/11/2026 — o financeiro
  // aprova folha, consome DRE de pessoal/beneficios e precisa consultar
  // o mestre de colaboradores, niveis, contratacoes e 13o).
  // Escrita: administrador e rh (server actions filtram).
  // ==================================================================
  "rh.colaboradores.ver":         ["administrador", "rh", "financeiro"],
  "rh.colaboradores.editar":      ["administrador", "rh"],
  "rh.niveis.editar":             ["administrador", "rh"],
  /**
   * Acesso do freelancer ao ERP — RH convida o freela a partir do perfil
   * (card "Acesso ao sistema"), enviando convite por e-mail com role fixa
   * em `freelancer`. Role nunca e parametrizavel: a action hardcoda pra
   * evitar RH acidentalmente promover alguem a admin/financeiro/rh.
   * Escrita: administrador e rh.
   */
  "freelancers.acessos.editar":   ["administrador", "rh"],
  /**
   * Folha mensal — RH gera, edita e envia; financeiro aprova, reprova
   * e paga. Admin cobre os dois lados. Ver docs/modulos/rh/20-folha-mensal.md.
   */
  "rh.folhas.ver":                ["administrador", "rh", "financeiro"],
  "rh.folhas.editar_rh":          ["administrador", "rh"],
  "rh.folhas.aprovar_financeiro": ["administrador", "financeiro"],
  /**
   * Contratação — pipeline que antecede o cadastro do colaborador
   * (task 007, 2026-09-29). RH e admin gerenciam; o candidato usa link
   * público sem login pra aceitar/preencher, então não precisa
   * permissão pra ele.
   */
  "rh.contratacoes.ver":          ["administrador", "rh", "financeiro"],
  "rh.contratacoes.editar":       ["administrador", "rh"],
  "rh.contratacoes.efetivar":     ["administrador", "rh"],
  /**
   * NF por colaborador PJ (folha-anexo-nf, 2026-10-07). "Anexar a própria
   * NF" não fica aqui — é dono-do-recurso, validado via helper
   * podeMexerNaNf() na server action. Aqui ficam só as alçadas por papel.
   */
  "rh.nf.anexar_qualquer":        ["administrador", "rh"],
  "rh.nf.ver":                    ["administrador", "rh", "financeiro"],
  /**
   * 13º Salário — RH e admin editam; financeiro vê (30/11/2026) pra
   * acompanhar adiantamentos e segunda parcela. Ver
   * docs/superpowers/specs/2026-10-21-decimo-terceiro-parte-1-design.md.
   */
  "rh.decimo_terceiro.ver":       ["administrador", "rh", "financeiro"],
  "rh.decimo_terceiro.editar":    ["administrador", "rh"],
  /**
   * Bônus — RH e admin gerenciam; financeiro vê. Ver
   * docs/superpowers/specs/2026-12-17-bonus-rh-financeiro-design.md.
   */
  "rh.bonus.ver":                 ["administrador", "rh", "financeiro"],
  "rh.bonus.editar":              ["administrador", "rh"],
  "rh.bonus.enviar":              ["administrador", "rh"],
} as const satisfies Record<string, readonly AppRole[]>;

/** Chaves validas da matriz — usada como tipo em consumidores. */
export type Recurso = keyof typeof permissoes;

/** Lista completa de recursos, util pra iterar (ex.: tela de admin). */
export const recursos = Object.keys(permissoes) as Recurso[];

/**
 * Devolve o array de papeis que podem executar o recurso.
 * Util pra debug, telas de admin, e testes de contrato.
 */
export function getRolesFor(recurso: Recurso): readonly AppRole[] {
  return permissoes[recurso];
}

/** Erro lancado por requirePermissao quando o papel nao autoriza. */
export class PermissaoNegadaError extends Error {
  readonly recurso: Recurso;
  constructor(recurso: Recurso) {
    super(`Sem permissao para: ${recurso}`);
    this.name = "PermissaoNegadaError";
    this.recurso = recurso;
  }
}

/**
 * Retorna true se o papel pode executar o recurso.
 *
 * Lookup puro em objeto TS — zero I/O, zero query, O(<=5) no pior caso.
 * Seguro pra chamar em render de server component, sidebar, etc.
 */
export function pode(role: AppRole, recurso: Recurso): boolean {
  const rolesPermitidos = permissoes[recurso] as readonly AppRole[];
  return rolesPermitidos.includes(role);
}

/** O job, no que decide quem envia PP dele (decisões 174 e 282). */
export interface JobParaEnvioDePP {
  produtor_id: string | null;
  produtor_envia_pp: boolean;
  /** Os produtores da equipe com a chave: no job de pagamentos, os de
   *  `jobs_equipe_de_pagamentos` com "Envia PP" (decisão 282); no job comum,
   *  os de `jobs_produtores_que_enviam_pp` (decisão 319). Quem monta o
   *  objeto manda a lista explícita (`quemEnviaPelaEquipe`), nunca omite. */
  enviam_pela_equipe: string[];
}

/** Quem tem a chave: o Produtor Responsável com a chave ligada pelo GP
 *  (decisão 174) ou o produtor da equipe com a chave — a do job de
 *  pagamentos (decisão 282) ou a do Equipe do job comum (decisão 319). A
 *  mesma regra de `produtor_envia_pp_do_job`. */
export function produtorComAChave(profileId: string, job: JobParaEnvioDePP): boolean {
  return (
    (job.produtor_envia_pp && job.produtor_id === profileId) ||
    job.enviam_pela_equipe.includes(profileId)
  );
}

/**
 * Envia (e reenvia) PP deste job ao financeiro: o papel (`jobs.enviar_pp`,
 * decisão 136) ou quem tem a chave (decisões 174 e 282). Com a chave, a
 * tela dele é a do GP para a PP: enviar, reenviar a rejeitada e cancelar a
 * que está no financeiro.
 */
export function enviaPPNoJob(role: AppRole, profileId: string, job: JobParaEnvioDePP): boolean {
  return pode(role, "jobs.enviar_pp") || produtorComAChave(profileId, job);
}

/**
 * Cancela esta PP, pelo papel de quem está logado (revisão de 16/11/2026
 * das decisões 136 e 174). Quem gera PP sem enviar — o produtor e o
 * freelancer — cancela a que está com a produção: a gerada e a rejeitada
 * pelo financeiro. A em avaliação, só quem envia (`enviaPP`, o resultado de
 * `enviaPPNoJob`). Aprovada e paga ninguém cancela pela produção
 * (`podeCancelarPP`). Até 16/11/2026 o produtor cancelava só a gerada, e a
 * rejeitada ficava presa no realizado do item até um GP cancelar.
 */
export function cancelaPPNoPapel(status: PPStatus, enviaPP: boolean): boolean {
  return podeCancelarPP(status) && (enviaPP || status !== "em_avaliacao");
}

/** Corrige a NF da PP em avaliação: o papel (`jobs.corrigir_nf_pp`) ou o
 *  Produtor Responsável com a chave (decisão 174). */
export function corrigeNfNoJob(role: AppRole, profileId: string, job: JobParaEnvioDePP): boolean {
  return pode(role, "jobs.corrigir_nf_pp") || produtorComAChave(profileId, job);
}

/**
 * Utilitario pra montar respostas amigaveis em server actions que ja
 * usam o padrao `{ ok: false, message }`. Puro — nao grava audit; a
 * gravacao acontece dentro de `checarPermissao` (lib/permissoes-server).
 */
export function respostaPermissaoNegada(recurso: Recurso): {
  ok: false;
  message: string;
  code: "permissao_negada";
  recurso: Recurso;
} {
  return {
    ok: false,
    message: "Você não tem permissão para essa ação.",
    code: "permissao_negada",
    recurso,
  };
}
