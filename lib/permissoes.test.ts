/**
 * Testes da matriz de permissoes.
 *
 * Rode com:  npm run test:permissoes
 *
 * Objetivos:
 *   1. Garantir que a estrutura da matriz respeita AppRole (nenhuma
 *      string aleatoria vira role por descuido).
 *   2. Congelar regras "de negocio" da California para que uma edicao
 *      descuidada da matriz nao passe silenciosamente. Exemplos:
 *      - Administrador enxerga tudo.
 *      - Freelancer NAO cria/aprova/edita_impostos etc.
 *      - Financeiro NAO cria nem aprova em orcamento/job.
 *      - Chave "Meus/Todos" nao aparece pro Freelancer.
 *   3. Sanity dos helpers `pode` e `getRolesFor`.
 *
 * Referencia: docs/superpowers/specs/2026-09-03-permissoes-e-papeis-design.md.
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import type { AppRole } from "./types";
import {
  permissoes,
  pode,
  getRolesFor,
  recursos,
  PermissaoNegadaError,
  enviaPPNoJob,
  cancelaPPNoPapel,
  corrigeNfNoJob,
  type Recurso,
} from "./permissoes";
import { requirePermissao } from "./permissoes-server";

const ROLES_VALIDAS: readonly AppRole[] = [
  "administrador",
  "gerente_producao",
  "produtor",
  "freelancer",
  "financeiro",
  "rh",
  "colaborador",
];

// --------------------------------------------------------------
// 1. Estrutura da matriz
// --------------------------------------------------------------

test("toda entrada da matriz e um array de AppRole", () => {
  for (const [recurso, roles] of Object.entries(permissoes)) {
    assert.ok(Array.isArray(roles), `${recurso}: valor nao e array`);
    assert.ok(roles.length > 0, `${recurso}: array vazio — recurso orfao`);
    for (const r of roles) {
      assert.ok(
        ROLES_VALIDAS.includes(r as AppRole),
        `${recurso}: role invalida "${r}"`,
      );
    }
  }
});

test("nenhuma entrada tem role duplicada", () => {
  for (const [recurso, roles] of Object.entries(permissoes)) {
    const unicos = new Set(roles);
    assert.equal(
      unicos.size,
      roles.length,
      `${recurso}: role duplicada em ${JSON.stringify(roles)}`,
    );
  }
});

test("recursos e keyof permissoes batem", () => {
  const keys = Object.keys(permissoes).sort();
  const rs = [...recursos].sort();
  assert.deepEqual(rs, keys);
});

// --------------------------------------------------------------
// 2. Regras de negocio congeladas (spec 2026-09-03)
// --------------------------------------------------------------

test("administrador esta em TODA permissao (superset), exceto os modos restritos do Freelancer", () => {
  // Os "modos restritos" (ver_restrito) sao subsets exclusivos do
  // Freelancer — Admin ja tem o modo completo (ver) e nao precisa nem
  // deve estar no restrito. Se Admin acessa um recurso pela via
  // freelancer, algo ta errado — o teste protege esse invariante.
  const excecoesFreelancerOnly: readonly Recurso[] = [
    "orcamentos.ver_restrito",
    "jobs.ver_restrito",
  ];

  const semAdmin = recursos
    .filter((r) => !excecoesFreelancerOnly.includes(r))
    .filter((r) => !getRolesFor(r).includes("administrador"));

  assert.equal(
    semAdmin.length,
    0,
    `Recursos sem administrador (fora das excecoes): ${semAdmin.join(", ")}`,
  );

  // Reciproca: os modos restritos SO tem freelancer.
  for (const recurso of excecoesFreelancerOnly) {
    assert.deepEqual(
      [...getRolesFor(recurso)],
      ["freelancer"],
      `${recurso} deveria ser exclusivo do Freelancer`,
    );
  }
});

test("sidebar do Administrador contem todos os itens", () => {
  const itensSidebar = recursos.filter((r) => r.startsWith("sidebar."));
  const paraAdm = itensSidebar.filter((r) => pode("administrador", r));
  assert.equal(
    paraAdm.length,
    itensSidebar.length,
    `ADM deveria ver os ${itensSidebar.length} itens, viu ${paraAdm.length}`,
  );
});

test("sidebar do Gerente de Producao", () => {
  const esperados = new Set<Recurso>([
    "sidebar.home",
    "sidebar.cadastros",
    "sidebar.orcamentos",
    "sidebar.jobs",
    "sidebar.desembolsos",
    "sidebar.freelancers",
  ]);
  const visiveis = recursos
    .filter((r) => r.startsWith("sidebar."))
    .filter((r) => pode("gerente_producao", r));
  assert.deepEqual(new Set(visiveis), esperados);
});

test("sidebar do Produtor", () => {
  const esperados = new Set<Recurso>([
    "sidebar.home",
    "sidebar.cadastros",
    "sidebar.orcamentos",
    "sidebar.jobs",
    "sidebar.desembolsos",
    "sidebar.freelancers",
  ]);
  const visiveis = recursos
    .filter((r) => r.startsWith("sidebar."))
    .filter((r) => pode("produtor", r));
  assert.deepEqual(new Set(visiveis), esperados);
});

test("sidebar do Freelancer: SO Home, Orcamentos, Jobs", () => {
  const esperados = new Set<Recurso>([
    "sidebar.home",
    "sidebar.orcamentos",
    "sidebar.jobs",
  ]);
  const visiveis = recursos
    .filter((r) => r.startsWith("sidebar."))
    .filter((r) => pode("freelancer", r));
  assert.deepEqual(new Set(visiveis), esperados);
});

test("sidebar do Financeiro: tudo MENOS Administracao", () => {
  const esperados = new Set<Recurso>([
    "sidebar.home",
    "sidebar.cadastros",
    "sidebar.orcamentos",
    "sidebar.jobs",
    "sidebar.financeiro",
    "sidebar.desembolsos",
    "sidebar.relatorios",
    "sidebar.freelancers",
    "sidebar.rh",
  ]);
  const visiveis = recursos
    .filter((r) => r.startsWith("sidebar."))
    .filter((r) => pode("financeiro", r));
  assert.deepEqual(new Set(visiveis), esperados);
  assert.equal(pode("financeiro", "sidebar.administracao"), false);
});

test("Freelancer NAO ve chave Meus/Todos (fica em 'Meus' forcado)", () => {
  assert.equal(pode("freelancer", "listas.chave_meus_todos"), false);
});

test("Freelancer NAO cria/duplica/exporta/aprova orcamento", () => {
  assert.equal(pode("freelancer", "orcamentos.criar"), false);
  assert.equal(pode("freelancer", "orcamentos.duplicar"), false);
  assert.equal(pode("freelancer", "orcamentos.exportar"), false);
  assert.equal(pode("freelancer", "orcamentos.editar_impostos"), false);
  assert.equal(pode("freelancer", "orcamentos.aprovar"), false);
  assert.equal(pode("freelancer", "orcamentos.marcar_em_save"), false);
});

test("Freelancer NAO ve orcamento em modo completo", () => {
  assert.equal(pode("freelancer", "orcamentos.ver"), false);
  assert.equal(pode("freelancer", "orcamentos.ver_restrito"), true);
});

test("Freelancer edita realizado, NAO edita metadata do job", () => {
  assert.equal(pode("freelancer", "jobs.editar_realizado"), true);
  assert.equal(pode("freelancer", "jobs.editar_metadata"), false);
  assert.equal(pode("freelancer", "jobs.editar"), false);
});

test("Freelancer NAO cria errata nem consome Save", () => {
  assert.equal(pode("freelancer", "jobs.criar_errata"), false);
  assert.equal(pode("freelancer", "jobs.preparar_errata"), false);
  assert.equal(pode("freelancer", "jobs.consumir_save"), false);
});

// 06/10/2026 (Tiago, revisão da decisão 136): o freelancer gera, edita e
// cancela a PP ainda não enviada, como o produtor. Enviar é do GP.
test("Freelancer gera e cancela PP, mas NAO envia ao financeiro", () => {
  assert.equal(pode("freelancer", "jobs.emitir_pp"), true);
  assert.equal(pode("freelancer", "jobs.cancelar_pp"), true);
  assert.equal(pode("freelancer", "jobs.enviar_pp"), false);
});

test("Freelancer VE chat mas NAO envia", () => {
  assert.equal(pode("freelancer", "chat.ver"), true);
  assert.equal(pode("freelancer", "chat.enviar"), false);
  assert.equal(pode("freelancer", "chat.enviar_financeiro"), false);
});

test("Financeiro NAO cria/aprova/edita em orcamento", () => {
  assert.equal(pode("financeiro", "orcamentos.criar"), false);
  assert.equal(pode("financeiro", "orcamentos.duplicar"), false);
  assert.equal(pode("financeiro", "orcamentos.exportar"), false);
  assert.equal(pode("financeiro", "orcamentos.editar"), false);
  assert.equal(pode("financeiro", "orcamentos.editar_impostos"), false);
  assert.equal(pode("financeiro", "orcamentos.aprovar"), false);
  assert.equal(pode("financeiro", "orcamentos.marcar_em_save"), false);
});

test("Financeiro NAO edita metadata nem realizado, mas ABRE job no financeiro", () => {
  assert.equal(pode("financeiro", "jobs.editar_metadata"), false);
  assert.equal(pode("financeiro", "jobs.editar_realizado"), false);
  assert.equal(pode("financeiro", "jobs.criar_errata"), false);
  assert.equal(pode("financeiro", "jobs.preparar_errata"), false);
  assert.equal(pode("financeiro", "jobs.enviar_faturamento"), false);
  assert.equal(pode("financeiro", "jobs.encerrar"), false);
  // A abertura financeira do job (via /financeiro/abertura-de-job) e SIM
  // acao do Financeiro — separa do "editar job" do dia-a-dia.
  assert.equal(pode("financeiro", "jobs.abrir_financeiro"), true);
});

test("Financeiro responde pelo lado dele, nao pelo lado da Producao", () => {
  // Os dois gates existem separados porque a AREA da mensagem vem da tela
  // de origem (decisao 058): quem passa em `chat.enviar` fala como
  // "Producao", quem passa em `chat.enviar_financeiro` fala como
  // "Financeiro". O papel financeiro responde de Contas a Pagar e do
  // job dele no financeiro — nunca de dentro do modulo Jobs.
  assert.equal(pode("financeiro", "chat.enviar"), false);
  assert.equal(pode("financeiro", "chat.enviar_financeiro"), true);
  assert.equal(pode("financeiro", "chat.ver"), true);
});

test("Producao NAO fala pelo lado do Financeiro", () => {
  assert.equal(pode("gerente_producao", "chat.enviar_financeiro"), false);
  assert.equal(pode("produtor", "chat.enviar_financeiro"), false);
});

test("Administrador fala pelos dois lados", () => {
  assert.equal(pode("administrador", "chat.enviar"), true);
  assert.equal(pode("administrador", "chat.enviar_financeiro"), true);
});

test("So Administrador e Gerente de Producao aprovam versao", () => {
  const aprovadores = getRolesFor("orcamentos.aprovar");
  assert.deepEqual(
    new Set(aprovadores),
    new Set<AppRole>(["administrador", "gerente_producao"]),
  );
});

test("So Administrador e Gerente de Producao enviam pra faturamento e encerram job", () => {
  const enviar = getRolesFor("jobs.enviar_faturamento");
  const encerrar = getRolesFor("jobs.encerrar");
  const esperado = new Set<AppRole>(["administrador", "gerente_producao"]);
  assert.deepEqual(new Set(enviar), esperado);
  assert.deepEqual(new Set(encerrar), esperado);
});

test("Só Administrador e GP enviam o job para abertura (Tiago, 22/09/2026)", () => {
  const envia = new Set(getRolesFor("jobs.enviar_abertura"));
  assert.deepEqual(envia, new Set<AppRole>(["administrador", "gerente_producao"]));
});

test("Produtor faz TUDO em job/orcamento menos aprovar/enviar_faturamento/encerrar/enviar errata", () => {
  assert.equal(pode("produtor", "orcamentos.criar"), true);
  assert.equal(pode("produtor", "orcamentos.duplicar"), true);
  assert.equal(pode("produtor", "orcamentos.exportar"), true);
  assert.equal(pode("produtor", "jobs.editar_metadata"), true);
  assert.equal(pode("produtor", "jobs.editar_realizado"), true);
  // Decisão 159 (08/10/2026): o produtor prepara a errata e a deixa pronta
  // para envio; quem a registra (manda ao financeiro) é o GP.
  assert.equal(pode("produtor", "jobs.criar_errata"), false);
  assert.equal(pode("produtor", "jobs.preparar_errata"), true);
  assert.equal(pode("produtor", "jobs.emitir_pp"), true);
  assert.equal(pode("produtor", "jobs.cancelar_pp"), true);
  // Nao aprova, e nao mexe no save (24/09/2026)
  assert.equal(pode("produtor", "orcamentos.aprovar"), false);
  assert.equal(pode("produtor", "orcamentos.editar_impostos"), false);
  assert.equal(pode("produtor", "orcamentos.marcar_em_save"), false);
  assert.equal(pode("produtor", "jobs.consumir_save"), false);
  assert.equal(pode("produtor", "jobs.enviar_faturamento"), false);
  // Gera PP, mas não envia ao financeiro (decisão 136, 01/10/2026)
  assert.equal(pode("produtor", "jobs.enviar_pp"), false);
  assert.equal(pode("produtor", "jobs.encerrar"), false);
});

test("GP, Produtor e Freelancer cadastram fornecedor INLINE (exceção do PP)", () => {
  const inline = getRolesFor("cadastros.fornecedores.inline");
  assert.ok(inline.includes("gerente_producao"));
  assert.ok(inline.includes("produtor"));
  // Freelancer entrou em 18/09/2026: ele edita o realizado dos jobs dele
  // e esbarra no mesmo fornecedor fora da lista.
  assert.ok(inline.includes("freelancer"));
  assert.equal(pode("financeiro", "cadastros.fornecedores.inline"), false);
  // Mas nao via a tela cheia
  assert.equal(pode("gerente_producao", "cadastros.fornecedores.editar"), false);
  assert.equal(pode("produtor", "cadastros.fornecedores.editar"), false);
  assert.equal(pode("freelancer", "cadastros.fornecedores.editar"), false);
});

test("Financeiro cria e edita cliente pela tela, nao pelo projeto (07/10/2026)", () => {
  assert.equal(pode("financeiro", "cadastros.clientes.editar"), true);
  assert.equal(pode("financeiro", "cadastros.clientes.inline"), false);
  assert.equal(pode("produtor", "cadastros.clientes.editar"), false);
});

test("Modulo Cadastros: quem abre cada tela (Tiago, 10/11/2026)", () => {
  // Menu: Admin, Financeiro, GP e Produtor. Freelancer e RH ficam fora;
  // o Freelancer cadastra fornecedor so pelo formulario rapido da PP.
  assert.deepEqual(
    new Set(getRolesFor("sidebar.cadastros")),
    new Set<AppRole>(["administrador", "financeiro", "gerente_producao", "produtor"]),
  );
  assert.equal(pode("freelancer", "sidebar.cadastros"), false);
  assert.equal(pode("rh", "sidebar.cadastros"), false);
  assert.equal(pode("freelancer", "cadastros.fornecedores.inline"), true);

  // Clientes: Admin, Financeiro e GP veem, criam e editam; inativar
  // continua de Admin e Financeiro.
  const clientesVer = new Set<AppRole>(["administrador", "financeiro", "gerente_producao"]);
  assert.deepEqual(new Set(getRolesFor("cadastros.clientes.ver")), clientesVer);
  assert.deepEqual(new Set(getRolesFor("cadastros.clientes.editar")), clientesVer);
  assert.deepEqual(
    new Set(getRolesFor("cadastros.clientes.inativar")),
    new Set<AppRole>(["administrador", "financeiro"]),
  );

  // Fornecedores e Veiculos: a tela abre para quem ve o menu; inativar
  // continua em `.editar` (Admin e Financeiro).
  assert.deepEqual(
    new Set(getRolesFor("cadastros.fornecedores.ver")),
    new Set(getRolesFor("sidebar.cadastros")),
  );
  assert.equal(pode("produtor", "cadastros.fornecedores.editar"), false);
});

test("Exportar fornecedores em Excel: quem abre a tela exporta (04/12/2026)", () => {
  // Revisao: o lock original (12/11/2026) era Admin+Financeiro porque a
  // planilha leva conta e PIX. Mas GP e Produtor ja editam conta/PIX de
  // qualquer fornecedor pelo lapis (`.inline`), entao o export so adiciona
  // conveniencia — nao acesso novo. Alinhado com `.ver` e auditado.
  assert.deepEqual(
    new Set(getRolesFor("cadastros.fornecedores.exportar")),
    new Set(getRolesFor("cadastros.fornecedores.ver")),
  );
  assert.equal(pode("gerente_producao", "cadastros.fornecedores.exportar"), true);
  assert.equal(pode("produtor", "cadastros.fornecedores.exportar"), true);
  assert.equal(pode("freelancer", "cadastros.fornecedores.exportar"), false);
});

test("Financeiro cria e edita fornecedor pela tela, nao pelo PP (07/10/2026)", () => {
  assert.equal(pode("financeiro", "cadastros.fornecedores.editar"), true);
  assert.equal(pode("administrador", "cadastros.fornecedores.editar"), true);
  assert.equal(pode("financeiro", "cadastros.fornecedores.inline"), false);
});

test("So Administrador e GP cadastram cliente INLINE (decisao do Tiago, 18/09/2026)", () => {
  const inline = new Set(getRolesFor("cadastros.clientes.inline"));
  assert.deepEqual(inline, new Set(["administrador", "gerente_producao"]));
  // Produtor cria orcamento, mas nao abre cliente novo.
  assert.equal(pode("produtor", "cadastros.clientes.inline"), false);
  assert.equal(pode("freelancer", "cadastros.clientes.inline"), false);
  assert.equal(pode("financeiro", "cadastros.clientes.inline"), false);
  // GP tambem edita pela tela desde 10/11/2026 (ver teste do modulo
  // Cadastros); o Produtor continua sem.
  assert.equal(pode("produtor", "cadastros.clientes.editar"), false);
});

test("Quem envia job para faturamento cadastra portal do cliente INLINE (decisao 050)", () => {
  const inline = new Set(getRolesFor("cadastros.clientes.portal_inline"));
  const envia = new Set(getRolesFor("jobs.enviar_faturamento"));
  assert.deepEqual(inline, envia);
  assert.ok(inline.has("administrador"));
  assert.ok(inline.has("gerente_producao"));
  assert.equal(pode("produtor", "cadastros.clientes.portal_inline"), false);
  assert.equal(pode("financeiro", "cadastros.clientes.portal_inline"), false);
  assert.equal(pode("freelancer", "cadastros.clientes.portal_inline"), false);
});

test("So Administrador e Financeiro veem/gerenciam contas bancarias, plano de contas e cartoes", () => {
  const esperado = new Set<AppRole>(["administrador", "financeiro"]);
  assert.deepEqual(new Set(getRolesFor("cadastros.contas_bancarias.editar")), esperado);
  assert.deepEqual(new Set(getRolesFor("cadastros.plano_contas.editar")), esperado);
  assert.deepEqual(new Set(getRolesFor("cadastros.cartoes.editar")), esperado);
});

test("So Administrador e Financeiro veem Relatorios", () => {
  const esperado = new Set<AppRole>(["administrador", "financeiro"]);
  assert.deepEqual(new Set(getRolesFor("relatorios.ver")), esperado);
});

test("So Administrador ve Auditoria", () => {
  assert.deepEqual([...getRolesFor("auditoria.ver")], ["administrador"]);
});

test("Desembolsos: Freelancer NAO solicita (GP pede por ele)", () => {
  assert.equal(pode("freelancer", "desembolsos.solicitar"), false);
});

test("Desembolsos: so Administrador e Financeiro aprovam/pagam", () => {
  const esperado = new Set<AppRole>(["administrador", "financeiro"]);
  assert.deepEqual(new Set(getRolesFor("desembolsos.aprovar")), esperado);
});

// --------------------------------------------------------------
// 3. Sanity dos helpers
// --------------------------------------------------------------

test("pode() e boolean puro", () => {
  const r = pode("administrador", "orcamentos.aprovar");
  assert.equal(typeof r, "boolean");
  assert.equal(r, true);
});

test("getRolesFor() devolve o array literal da matriz", () => {
  const roles = getRolesFor("orcamentos.aprovar");
  assert.deepEqual(
    [...roles],
    ["administrador", "gerente_producao"],
  );
});

test("requirePermissao lanca PermissaoNegadaError quando papel nao autoriza", async () => {
  const sessionFake = {
    profile: { id: "u1", nome: "Freela", email: "f@x", role: "freelancer" as AppRole, ativo: true, created_at: "", updated_at: "" },
    memberships: [],
    activeTenant: { id: "t1", nome: "Tenant", slug: "t", status: "ativo" as const, created_at: "", updated_at: "" },
    activeRole: "freelancer" as AppRole,
    activeEmpresas: [],
    empresas: [],
    empresasVisiveis: [],
    regionaisVisiveisPorEmpresa: {},
  };
  await assert.rejects(
    () => requirePermissao(sessionFake, "orcamentos.aprovar"),
    (err: unknown) => err instanceof PermissaoNegadaError && err.recurso === "orcamentos.aprovar",
  );
});

test("requirePermissao NAO lanca quando papel autoriza", async () => {
  const sessionFake = {
    profile: { id: "u1", nome: "Admin", email: "a@x", role: "administrador" as AppRole, ativo: true, created_at: "", updated_at: "" },
    memberships: [],
    activeTenant: { id: "t1", nome: "Tenant", slug: "t", status: "ativo" as const, created_at: "", updated_at: "" },
    activeRole: "administrador" as AppRole,
    activeEmpresas: [],
    empresas: [],
    empresasVisiveis: [],
    regionaisVisiveisPorEmpresa: {},
  };
  await assert.doesNotReject(() =>
    requirePermissao(sessionFake, "orcamentos.aprovar"),
  );
});

test("confirmar BV: administrador e GP confirmam; produtor, freelancer e financeiro nao (decisao 080)", () => {
  assert.equal(pode("administrador", "jobs.confirmar_bv"), true);
  assert.equal(pode("gerente_producao", "jobs.confirmar_bv"), true);
  assert.equal(pode("produtor", "jobs.confirmar_bv"), false);
  assert.equal(pode("freelancer", "jobs.confirmar_bv"), false);
  assert.equal(pode("financeiro", "jobs.confirmar_bv"), false);
});

test("Editar orçado pelo financeiro: administrador e financeiro; a produção corrige pela errata (decisao 115)", () => {
  assert.equal(pode("administrador", "jobs.editar_orcado_financeiro"), true);
  assert.equal(pode("financeiro", "jobs.editar_orcado_financeiro"), true);
  assert.equal(pode("gerente_producao", "jobs.editar_orcado_financeiro"), false);
  assert.equal(pode("produtor", "jobs.editar_orcado_financeiro"), false);
  assert.equal(pode("freelancer", "jobs.editar_orcado_financeiro"), false);
});

test("Corrigir a NF da PP em avaliação: quem envia e o financeiro (revisão da decisão 152)", () => {
  const corrige = new Set(ROLES_VALIDAS.filter((r) => pode(r, "jobs.corrigir_nf_pp")));
  assert.deepEqual(corrige, new Set<AppRole>(["administrador", "gerente_producao", "financeiro"]));
});

test("Enviar PP ao financeiro é do GP e do administrador (decisão 136)", () => {
  const envia = new Set(ROLES_VALIDAS.filter((r) => pode(r, "jobs.enviar_pp")));
  assert.deepEqual(envia, new Set<AppRole>(["administrador", "gerente_producao"]));
  // Gerar continua com o produtor.
  assert.equal(pode("produtor", "jobs.emitir_pp"), true);
});

test("Cancelamento de job aberto: a produção pede (GP e administrador), o financeiro decide (decisão 169)", () => {
  const pede = new Set(ROLES_VALIDAS.filter((r) => pode(r, "jobs.solicitar_cancelamento")));
  assert.deepEqual(pede, new Set<AppRole>(["administrador", "gerente_producao"]));
  const decide = new Set(ROLES_VALIDAS.filter((r) => pode(r, "jobs.decidir_cancelamento")));
  assert.deepEqual(decide, new Set<AppRole>(["administrador", "financeiro"]));
});

test("Equipe e a chave do envio de PP pelo Produtor Responsável (decisão 174)", () => {
  const liga = new Set(ROLES_VALIDAS.filter((r) => pode(r, "jobs.liberar_envio_pp_produtor")));
  assert.deepEqual(liga, new Set<AppRole>(["administrador", "gerente_producao"]));
  const equipe = new Set(ROLES_VALIDAS.filter((r) => pode(r, "projetos.editar_equipe")));
  assert.deepEqual(equipe, new Set<AppRole>(["administrador", "gerente_producao", "produtor"]));

  const produtor = "00000000-0000-4000-8000-0000000prod1";
  const outro = "00000000-0000-4000-8000-0000000prod2";
  const comChave = { produtor_id: produtor, produtor_envia_pp: true, enviam_pela_equipe: [] };
  const semChave = { produtor_id: produtor, produtor_envia_pp: false, enviam_pela_equipe: [] };
  // O GP envia sempre; o produtor, só o responsável e só com a chave.
  assert.equal(enviaPPNoJob("gerente_producao", outro, semChave), true);
  assert.equal(enviaPPNoJob("produtor", produtor, semChave), false);
  assert.equal(enviaPPNoJob("produtor", produtor, comChave), true);
  assert.equal(enviaPPNoJob("produtor", outro, comChave), false);
  // A NF em avaliação, igual: o financeiro sempre, o produtor com a chave.
  assert.equal(corrigeNfNoJob("financeiro", outro, semChave), true);
  assert.equal(corrigeNfNoJob("produtor", produtor, semChave), false);
  assert.equal(corrigeNfNoJob("produtor", produtor, comChave), true);
});

test("Equipe do job de pagamentos e a chave de cada produtor (decisão 282)", () => {
  const mudam = new Set(ROLES_VALIDAS.filter((r) => pode(r, "jobs.editar_equipe_de_pagamentos")));
  assert.deepEqual(
    mudam,
    new Set<AppRole>(["administrador", "financeiro", "gerente_producao", "produtor"]),
  );

  const julia = "00000000-0000-4000-8000-0000000prod1";
  const pedro = "00000000-0000-4000-8000-0000000prod2";
  const outro = "00000000-0000-4000-8000-0000000prod3";
  // Sem GP nem produtor responsáveis (decisão 266); dois produtores com a
  // chave na equipe.
  const job = { produtor_id: null, produtor_envia_pp: false, enviam_pela_equipe: [julia, pedro] };
  assert.equal(enviaPPNoJob("produtor", julia, job), true);
  assert.equal(enviaPPNoJob("produtor", pedro, job), true);
  assert.equal(enviaPPNoJob("produtor", outro, job), false);
  assert.equal(enviaPPNoJob("gerente_producao", outro, job), true);
  // Com a chave, corrige a NF em avaliação como o Produtor Responsável.
  assert.equal(corrigeNfNoJob("produtor", julia, job), true);
  assert.equal(corrigeNfNoJob("produtor", outro, job), false);
});

test("Quem cancela a PP em cada situação (revisão de 16/11/2026 das 136 e 174)", () => {
  // Quem envia (GP, administrador, produtor com a chave): até a em avaliação.
  assert.equal(cancelaPPNoPapel("gerada", true), true);
  assert.equal(cancelaPPNoPapel("em_avaliacao", true), true);
  assert.equal(cancelaPPNoPapel("rejeitada", true), true);
  // Quem só gera (produtor, freelancer): a gerada e a rejeitada, que voltou
  // para a produção. A em avaliação está com o financeiro.
  assert.equal(cancelaPPNoPapel("gerada", false), true);
  assert.equal(cancelaPPNoPapel("rejeitada", false), true);
  assert.equal(cancelaPPNoPapel("em_avaliacao", false), false);
  // Aprovada e paga ninguém cancela pela produção.
  for (const enviaPP of [true, false]) {
    assert.equal(cancelaPPNoPapel("aprovada", enviaPP), false);
    assert.equal(cancelaPPNoPapel("pago", enviaPP), false);
    assert.equal(cancelaPPNoPapel("cancelada", enviaPP), false);
  }
});

test("Renomear o job aberto (decisão 296)", () => {
  // GP e administrador — os papéis da troca de responsáveis.
  const renomeiam = new Set(ROLES_VALIDAS.filter((r) => pode(r, "jobs.renomear")));
  assert.deepEqual(renomeiam, new Set<AppRole>(["administrador", "gerente_producao"]));
});

test("Trocar o GP e o Produtor Responsáveis do job aberto (decisão 176)", () => {
  // Qualquer GP e o administrador — não o produtor, nem com a chave da 174.
  const trocam = new Set(ROLES_VALIDAS.filter((r) => pode(r, "jobs.trocar_responsaveis")));
  assert.deepEqual(trocam, new Set<AppRole>(["administrador", "gerente_producao"]));
});
