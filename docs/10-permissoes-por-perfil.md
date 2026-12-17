# Permissões por Perfil

**Fonte-verdade:** [`lib/permissoes.ts`](../lib/permissoes.ts).
**Spec original:** [`docs/superpowers/specs/2026-09-03-permissoes-e-papeis-design.md`](superpowers/specs/2026-09-03-permissoes-e-papeis-design.md).

Este documento é derivado da matriz TypeScript. Se algo aqui divergir do que o código faz, o código está certo — atualize aqui. Nunca o contrário.

Se você é humano lendo pra entender quem pode o quê, essa é a página. Se você é IA implementando um gate, leia direto o `lib/permissoes.ts` — evita divergência.

## Papéis

O enum `app_role` no banco define 5 papéis operacionais:

| Chave | Rótulo | Descrição |
|---|---|---|
| `administrador` | Administrador | Sócio/diretor. Faz tudo, gerencia usuários, empresas, auditoria. Superset de todas as roles. |
| `gerente_producao` | Gerente de Projeto | Dono comercial/operacional do trabalho. Fala com cliente, aprova orçamento, aprova envio a faturamento e encerramento. |
| `produtor` | Produtor | Braço direito do GP. Faz tudo em orçamento e job **menos aprovar**. |
| `freelancer` | Freelancer | Escopo restrito: só vê projetos onde é participante (via `projeto_responsaveis`). Vê orçamento em modo espectador do bruto (sem BV/totais/save). Edita apenas o realizado dos jobs dele e, desde 06/10/2026, gera PP neles (não envia ao financeiro). |
| `financeiro` | Financeiro | Controla o caixa: contas a pagar/receber, conciliação, fluxo, desembolsos, abertura de job. Cadastra bancos, plano de contas, cartões. **Read-only em orçamento e job.** |

**Fora deste enum (fase futura):** `rh`, `midia`. Também pode surgir split `financeiro_operacional` / `financeiro_aprovador`.

**Onde os papéis moram:**

- `profiles.role` — papel padrão do usuário na aplicação (default para novos vínculos).
- `tenant_members.role` — papel do usuário **dentro daquele tenant específico**. É este que a RLS considera.

## Sidebar por papel

Legenda: ✓ = item visível · — = item oculto · RO = read-only (vê mas não age)

| Item | ADM | GP | PROD | FREE | FIN |
|---|:---:|:---:|:---:|:---:|:---:|
| Home | ✓ | ✓ | ✓ | ✓ | ✓ |
| Cadastros | ✓ | — | — | — | ✓ |
| Orçamentos | ✓ | ✓ | ✓ | ✓† | ✓ RO |
| Jobs | ✓ | ✓ | ✓ | ✓† | ✓ RO |
| Financeiro | ✓ | — | — | — | ✓ |
| Desembolsos | ✓ | ✓ | ✓ | — | ✓ |
| Relatórios | ✓ | — | — | — | ✓ |
| Administração | ✓ | — | — | — | — |

† Freelancer vê filtrado a projetos onde consta em `projeto_responsaveis` (papel `gp` OU `equipe`, ou por derivação como criador/produtor).

## Chave "Meus/Todos" nas listas de Projetos, Orçamentos e Jobs

| Papel | Vê o toggle? | Estado inicial | "Todos" mostra |
|---|:---:|:---:|:---|
| ADM | ✓ | Meus | Todos os projetos do tenant |
| GP | ✓ | Meus | Todos os projetos do tenant |
| Produtor | ✓ | Meus | Todos os projetos do tenant |
| Financeiro | ✓ | Meus | Todos os projetos do tenant |
| Freelancer | — | Forçado "Meus" | (irrelevante — não vê toggle) |

**Definição de "Meus":** qualquer entrada em `projeto_responsaveis` (papel `gp` OU `equipe`) OU derivados (criador do projeto, produtor de algum orçamento do projeto).

⚠️ **03/10/2026 — o "Meus" do freelancer é a Equipe, e agora vale no
banco.** A frase acima descrevia a intenção, mas a RLS só contava
`projeto_responsaveis` e, desde 09/09, as policies FOR ALL de projetos,
orçamentos, jobs e PPs deixavam o freelancer ler tudo das empresas dele.
`is_freelancer_do_projeto` passou a contar criador e produtor dos
orçamentos, e as cinco policies ganharam a cláusula do freelancer
(migrations `20261003200001` a `200003`). Freelancer sem Equipe vê as
listas vazias, com texto próprio. Ver decisão 036.

⚠️ **18/09/2026 — o papel `gerente_producao` passou a se chamar "Gerente
de Projeto" na tela.** O identificador no banco continua `gerente_producao`
(é valor de enum em uso, e renomeá-lo mexeria em dado de todas as frentes);
só o rótulo mudou, em `roleLabel` (`lib/types.ts`) e nas mensagens que o
citam. Se o nome técnico incomodar, a troca do enum é uma migration à
parte, com aviso.

## Ações por papel

Legenda: **V** = ver · **E** = editar/criar · **A** = aprovar ou ação crítica · **—** = nada

### Cadastros globais

| Ação | ADM | GP | PROD | FREE | FIN |
|---|:---:|:---:|:---:|:---:|:---:|
| Clientes (via tela `/clientes`) | E | — | — | — | — |
| **Cliente via "cadastro inline"** (dentro do formulário de projeto) | E | E | — | — | — |
| **Marca via "cadastro inline"** (o "+" do campo Marca do projeto) | E | E | — | — | — |
| Fornecedores (via tela `/fornecedores`) | E | — | — | — | — |
| **Fornecedor via "cadastro inline"** (criar e editar dentro da PP, decisão 177) | E | E | E | E | — |
| Empresas do tenant | E | — | — | — | — |
| Contas bancárias | E | — | — | — | E |
| Plano de contas, cartões de crédito | E | — | — | — | E |
| Categorias de orçamento, regionais, cidades | E | — | — | — | — |
| Usuários e permissões | E | — | — | — | — |
| Auditoria (feed de eventos) | V | — | — | — | — |

⚠️ **Quem cadastra o quê, revisto em 18/09/2026 (Tiago).** O **produtor
saiu** do cadastro de cliente e de marca: cliente é relação comercial da
agência, e quem a abre é o GP. O **freelancer entrou** no de fornecedor:
ele edita o realizado dos jobs dele e esbarra no mesmo fornecedor que
ainda não está na lista. Nos dois casos é o gate `inline`, nunca a tela
cheia de cadastros.

⚠️ **O "cadastro inline" só CRIA (18/09/2026).** `cadastros.clientes.inline`
e `cadastros.fornecedores.inline` liberam o "+" de dentro do fluxo — quem
cria orçamento precisa do cliente e da marca que ele pede, quem gera PP
precisa do fornecedor. **Abrir o cadastro de quem já existe continua em
`.editar`, só do administrador**: é o lápis do campo. O "+" da Marca
também é `inline` porque abre um dialog de uma linha que só insere, e não
a ficha do cliente — renomear e inativar marca seguem com o
administrador, em `/clientes/<id>`. Ver decisão 089 §6 e §6b.

⚠️ **O fornecedor saiu dessa regra (15/10/2026, decisão 177).**
`cadastros.fornecedores.inline` cria **e edita**: o administrador, o GP, o
produtor e o freelancer abrem qualquer cadastro de fornecedor pelo lápis do
campo (PP, BV e veículo da Mídia Off), pendente ou não. A tela de
Fornecedores, inativar e reativar seguem em `.editar` (administrador e
financeiro). O cliente continua como acima: o inline só cria.

### Orçamento

| Ação | ADM | GP | PROD | FREE | FIN |
|---|:---:|:---:|:---:|:---:|:---:|
| Ver orçamento (bruto completo) | V | V | V | — | V |
| Ver orçamento (bruto restrito — sem BV/totais/save) | — | — | — | V† | — |
| Criar projeto/orçamento novo | E | E | E | — | — |
| Duplicar/exportar orçamento | E | E | E | — | — |
| Editar impostos/honorários | E | E | — | — | — |
| Aprovar versão | A | A | — | — | — |
| Marcar linha `em_save` | E | E | — | — | — |

### Job

| Ação | ADM | GP | PROD | FREE | FIN |
|---|:---:|:---:|:---:|:---:|:---:|
| Ver job (metadata, planejado, realizado, rentabilidade) | V | V | V | — | V |
| Ver job restrito (só planejado + realizado, sem orçado/rentabilidade) | — | — | — | V† | — |
| Editar metadata do job | E | E | E | — | — |
| Editar realizado | E | E | E | E† | — |
| Consumir Save | E | E | E | — | — |
| Criar errata | E | E | E | — | — |
| Gerar/editar/cancelar PP ainda não enviada | E | E | E | E† | — |
| Enviar/reenviar PP ao financeiro; cancelar PP já enviada | A | A | — | — | — |
| Enviar pra faturamento / encerrar | A | A | — | — | — |
| **Abertura financeira do job** (via `/financeiro/abertura-de-job`) | A | — | — | — | A |
| Ver chat do job | V | V | V | V† | V |
| Enviar mensagem **pelo lado da Produção** (telas de `/jobs`) | E | E | E | — | — |
| Enviar mensagem **pelo lado do Financeiro** (Contas a Pagar e `/financeiro/jobs`) | E | — | — | — | E |

⚠️ **06/10/2026 — o freelancer gera PP (revisão da decisão 136, §7).**
Até aqui "Emitir/cancelar PP" não incluía o freelancer, e uma freelancer
da produção não via a coluna "Gerar PP" que a produtora via. O Tiago
decidiu que o freelancer faz o mesmo que o produtor: gera, edita e cancela
a PP ainda não enviada, só nos jobs dos projetos em que está na Equipe. O
envio ao financeiro (`jobs.enviar_pp`) continua com GP e administrador.
A linha "Ver job restrito" acima ainda não vale na tela do job: o
freelancer vê o orçado e a rentabilidade. Fica para uma entrega própria.

> **Os dois lados do chat (decisão 058, 08/09/2026).** A área da mensagem
> — "Produção" ou "Financeiro" — vem da TELA por onde a pessoa escreveu,
> não do papel dela. Por isso são dois recursos: `chat.enviar` fala pela
> Produção e `chat.enviar_financeiro` fala pelo Financeiro. O papel
> `financeiro` responde de Contas a Pagar e do job dele no financeiro, e
> não escreve de dentro do módulo Jobs. O administrador, que atua nos
> dois lados, fala como Produção no Jobs e como Financeiro no Financeiro.

### Financeiro

| Ação | ADM | GP | PROD | FREE | FIN |
|---|:---:|:---:|:---:|:---:|:---:|
| Contas a pagar | E | — | — | — | E |
| Contas a receber | E | — | — | — | E |
| Conciliação bancária | E | — | — | — | E |
| Fluxo de caixa | V | — | — | — | V |
| Desembolsos — solicitar | E | E | E | — | E |
| Desembolsos — aprovar/pagar | A | — | — | — | A |
| Relatórios (rentabilidade, faturamento) | V | — | — | — | V |

† Freelancer só nos projetos onde é participante.

## Padrões de aplicação

A matriz nunca é aplicada "solta" — três camadas cobrem tudo:

1. **UI** (server components e client components) — deriva `podeEditar` a partir de `pode(role, "recurso.acao")` e passa como prop pros filhos, geralmente via `React.Context` de página. Esconde/desabilita botões que a role não pode acionar.
2. **Server actions** — chamam `await requirePermissao(session, "recurso.acao")` no início. Lança `PermissaoNegadaError` e grava `audit_events` com `acao_negada` se não autorizado.
3. **RLS** — políticas no banco fazem última barreira. Freelancer é filtrado por `is_freelancer_do_projeto(projeto_id)`. Roles operacionais são checadas por helpers SQL espelho da matriz TS.

Camadas 1 e 2 usam `lib/permissoes.ts` diretamente. Camada 3 tem funções SQL correspondentes — se a matriz mudar aqui, tem que mudar lá também (ver spec).

## Papel default do trigger

O trigger `handle_new_user` grava `gerente_producao` como default ao criar `profiles` no signup. O drawer de convite em `/admin/usuarios` sobrescreve com o papel real logo depois. Se o convite falhar antes do UPDATE, o usuário fica como `gerente_producao` — inconveniente mas não perigoso.

## Fora do escopo (fase futura)

- **RH e Mídia** como módulos e como papéis.
- **Financeiro parcial vs completo** — split do papel.
- **Save — aprovação do consumo pelo Financeiro** (fluxo similar a errata; hoje é auto-aprovado).
- **PP — trava por estouro** (planejado → GP aprova; orçado → diretor).
- **Errata — gate específico do botão "revisar/liberar"** pra Financeiro.
- **Chat por área** (`producao` vs `financeiro`) refinado além do gate básico.
- **Tela `/admin/usuarios/permissoes`** — renderiza esta matriz visualmente lendo `lib/permissoes.ts`.
- **Home diferenciada por papel**.

## Usuários de teste (Task 6)

Criados via SQL direto em 03/09/2026 — todos vivem no tenant `agencia-california` e podem logar no ambiente de produção com a senha `Teste2026!`. Não são convites do Auth: entram já com email confirmado.

| Email | Papel (`app_role`) | Vínculo especial |
|---|---|---|
| `gp_teste@califa-erp.local` | `gerente_producao` | — |
| `produtor_teste@califa-erp.local` | `produtor` | — |
| `freelancer_teste@califa-erp.local` | `freelancer` | Equipe do projeto `NOV-0004/26` (SEBRAE NOSSO CANTO 2026) |
| `financeiro_teste@califa-erp.local` | `financeiro` | — |

⚠️ **10/11/2026 — os testes com papel vão no Sandbox.** Os usuários
`@califa-erp.local` (os da tabela acima e os `claude.*.teste`) foram apagados
em 09/11/2026, quando a Empresa Teste e os projetos/jobs de teste
(`P-0006/26`, `TES-*`) saíram da produção para o tenant `California Sandbox`
(migrations `20261109970002` a `970005`, `20261110990001` e
`20261110990002`). Teste que grava dado vai lá, com os usuários de teste do
Sandbox, que só existem naquele tenant e não têm senha:

| Email | Papel (`app_role`) |
|---|---|
| `admin@sandbox.local` | `administrador` |
| `gp@sandbox.local` | `gerente_producao` |
| `produtor@sandbox.local` | `produtor` |

A entrada é por link mágico gerado pela Admin API, aberto numa janela
anônima (o login vale por endereço e substituiria a sessão da janela
normal). Nunca ponha usuário real no Sandbox: o sistema abre no vínculo mais
antigo e o RLS (`is_tenant_member`) passaria a mostrar linhas do Sandbox nas
consultas sem filtro de tenant.

**Validação de RLS via SQL** (rodado em 03/09/2026, resultado esperado):

| Papel | jobs visíveis | orçamentos visíveis | projetos visíveis |
|---|:---:|:---:|:---:|
| administrador | 30 | 48 | 18 |
| gerente_producao | 30 | 48 | 18 |
| produtor | 30 | 48 | 18 |
| financeiro | 30 | 48 | 18 |
| freelancer | 0 | 3 | 1 |

Freelancer conta 0 jobs porque o SEBRAE ainda não tem job criado; enxerga só os 3 orçamentos e 1 projeto onde é participante.

## Checklist manual — smoke test por papel

Para validar a Task 4 (UI) e Task 5 (RLS) end-to-end. Cada linha é um "logar como X e checar Y". Marca ✓ na direita se comportamento bate.

### Administrador (Antonio real)

- [ ] Sidebar: 8 itens (Home, Cadastros, Orçamentos, Jobs, Financeiro, Desembolsos, Relatórios, Administração).
- [ ] `/orcamentos`: chave "Meus/Todos" aparece; consegue clicar em "Novo projeto", entrar em qualquer projeto, aprovar versão, editar impostos.
- [ ] `/jobs/[jobId]`: consegue editar metadata, gerar PP, criar errata, enviar mensagem no chat, enviar pra faturamento, encerrar.
- [ ] Tempo de navegação normal (~300ms warm).

### GP (`gp_teste@califa-erp.local`)

- [ ] Sidebar: 4 itens (Home, Orçamentos, Jobs, Desembolsos).
- [ ] `/orcamentos`: chave "Meus/Todos" aparece.
- [ ] Consegue criar/duplicar/exportar/aprovar orçamento e editar impostos.
- [ ] `/jobs`: vê a lista, edita metadata, gera PP, cria errata, envia mensagem no chat.
- [ ] "Enviar pra faturamento" e "Encerrar job" aparecem quando cabíveis.

### Produtor (`produtor_teste@califa-erp.local`)

- [ ] Sidebar: 4 itens (Home, Orçamentos, Jobs, Desembolsos).
- [ ] `/orcamentos`: chave "Meus/Todos" aparece.
- [ ] Consegue criar/duplicar/exportar orçamento. **NÃO** vê botão "Aprovar" nem "Editar impostos".
- [ ] `/jobs`: edita metadata, gera PP, cria errata, envia mensagem no chat.
- [ ] **NÃO** vê "Enviar pra faturamento" nem "Encerrar job".

### Freelancer (`freelancer_teste@califa-erp.local`)

- [ ] Sidebar: 3 itens (Home, Orçamentos, Jobs). Nada de Desembolsos.
- [ ] `/orcamentos`: chave "Meus/Todos" **não aparece**. Lista mostra só o projeto `NOV-0004/26`.
- [ ] Consegue abrir o projeto SEBRAE e ver os 3 orçamentos dele.
- [ ] **NÃO** consegue abrir nenhum outro projeto (URL direta deve dar 404/vazio via RLS).
- [ ] Dentro do orçamento: vê valores brutos, mas **NÃO** vê BV/totais/save; sem botão de aprovar/duplicar/editar.
- [ ] Em Job (quando SEBRAE tiver): vê só planejado + realizado (sem orçado, sem rentabilidade), edita realizado, vê chat mas **não envia**.
- [ ] Em Job: vê a coluna "Gerar PP" e gera PP; no painel do item, o envio fica fechado com "Só o GP envia PP ao financeiro"; cancela só a PP gerada.

### Financeiro (`financeiro_teste@califa-erp.local`)

- [ ] Sidebar: 7 itens (Home, Cadastros, Orçamentos, Jobs, Financeiro, Desembolsos, Relatórios). **Nada de Administração**.
- [ ] `/orcamentos`: chave "Meus/Todos" aparece.
- [ ] Consegue abrir orçamento, mas em **modo espectador**: nenhum botão de aprovar, duplicar, editar impostos, novo item, importar planilha.
- [ ] `/jobs`: idem, modo espectador. Sem PP, sem errata, sem enviar mensagem.
- [ ] Vê `/relatorios/rentabilidade` e `/relatorios/faturamento`.
- [ ] Vê `/financeiro/*` (contas a pagar/receber, conciliação, fluxo de caixa, abertura de job).
- [ ] Consegue cadastrar/editar contas bancárias, plano de contas, cartões (em `/cadastros/*`).

## Homes por papel — comportamento observado (05/09/2026)

⚠️ **Retrato antigo.** As Homes do administrador e do Financeiro mudaram em 16/12/2026 (decisão 320), e as do GP e do produtor, em 17/12/2026 (decisão 332). Só a do freelancer continua como abaixo.

Snapshot depois da fix wave do whole-branch review (commit `202f8ed`) e da remoção do kicker de papel no cabeçalho (`e3bc0b8`). Contagens abaixo obtidas simulando cada usuário via `set_config('request.jwt.claim.sub', <uuid>)` + `set local role authenticated` no Postgres — a home real mostra exatamente esses números na primeira carga.

### Administrador (`antonio@pevetech.com.br`)

**Precisa da sua atenção** — 3 cards visíveis (contagem > 0):

| Card | Contagem |
|---|:---:|
| Jobs aguardando abertura | 3 |
| PPs em avaliação | 7 |
| Jobs com faturamento próximo (7 dias) | 2 |

Somem: Contas a pagar vencidas (0) · Contas a receber vencidas (0) · Desembolsos em avaliação (0) · Orçamentos parados > 15 dias (0).

**Números do mês:** Saldo em bancos R$ 100.000,00 · Previsto a pagar R$ 8.200,00 · Previsto a receber R$ 0,00 · Jobs em andamento 22.

_Nota: saldo hoje usa `saldo_inicial` (TODO pra virar RPC de saldo_atual quando o módulo de conciliação existir)._

### Financeiro (`financeiro_teste@califa-erp.local`)

**Aguardando você** — 3 cards visíveis:

| Card | Contagem |
|---|:---:|
| Jobs aguardando abertura | 3 |
| PPs em avaliação | 7 |
| Faturas de cartão aguardando pagamento | 1 |

Somem: Contas a pagar/receber vencidas (0) · Desembolsos em avaliação (0).

**Números do mês:** Saldo em bancos R$ 100.000,00 · Previsto a pagar R$ 8.200,00 · Previsto a receber R$ 0,00.

### Gerente de Projeto (`gp_teste@califa-erp.local`)

**Aguardando você** — 1 card visível:

| Card | Contagem |
|---|:---:|
| Jobs prontos pra enviar pra faturamento | 1 |

Somem: Versões aguardando sua aprovação (0) · Jobs prontos pra encerrar (0) · Jobs com faturamento próximo (0) · Mensagens no chat (0).

**Seu time:** Meus jobs em andamento 1 · Meus orçamentos abertos 0.

_Contexto: gp_teste participa de 1 projeto (via `projeto_responsaveis`) e é `responsavel_id` de 1 job aberto com `faturamento_previsto > 0` — daí o card único acender._

### Produtor (`produtor_teste@califa-erp.local`)

**Precisa da sua atenção** — 0 cards. Estado vazio: **"Tudo em dia por aqui."**

**Seu volume no mês:** Meus jobs em andamento 0 · PPs emitidas por mim 0.

_Contexto: produtor_teste não é `produtor_id` de nenhum orçamento nem `responsavel_id` de nenhum job, e não está em `projeto_responsaveis`. Home dele fica zerada até vincular. KPI de PPs no mês usa `created_at` (não `emitida_em`, que não existe na tabela)._

### Freelancer (`freelancer_teste@califa-erp.local`)

Estado vazio da página inteira: **"Nenhum job atribuído a você ainda. Fale com o gestor do projeto."**

Como `jobsAtivos === 0`, a página pula direto pro estado vazio grande — cards e KPIs não renderizam.

_Contexto: freelancer_teste é `equipe` do projeto SEBRAE NOSSO CANTO 2026 (RLS deixa passar 1 projeto), mas o SEBRAE não tem job criado. Assim que o primeiro job for aberto lá, os cards e KPIs entram em cena._

### Cabeçalho (todas as 5 homes)

Ícone de casa + "Bem-vindo, {primeiro nome}" + subtítulo em muted. **Sem kicker vermelho de área/papel** — a home é a única page do ERP sem esse kicker, porque o papel do usuário já aparece na sidebar e a home não tem navegação para contextualizar. Subtítulo pt-BR sem jargão técnico (sem "tenant" nem "KPI").

**Filtros de aterrissagem implementados** (Task 5 do plano `2026-09-04-home-por-papel.md`):

- ✓ `/financeiro/contas-a-pagar?filtro=vencidas`
- ✓ `/financeiro/contas-a-receber?filtro=vencidas`
- ✓ `/financeiro/desembolsos?filtro=avaliacao`
- ✓ `/jobs?filtro=faturamento_proximo`
- ✓ `/jobs?filtro=realizado_pendente`
- ✓ `/orcamentos?filtro=parados`
- ✓ `/orcamentos?filtro=aguardando_aprovacao`
- ⧗ TODO (link funciona, filtro ainda não aplicado): `filtro=pps_em_avaliacao`, `faturas_cartao`, `faturamento_pronto`, `encerrar_pronto`, `chat_pendente`, `pps_rejeitadas`, `minhas_pps`.

## Limpeza dos usuários de teste

Quando não precisar mais:

```sql
delete from auth.users where email like '%@califa-erp.local';
-- profiles e tenant_members caem em cascade (FK ON DELETE CASCADE).
delete from public.projeto_responsaveis
  where profile_id = '4a9bec5c-3e70-490c-8984-0846b6a0701d'; -- freelancer
```
