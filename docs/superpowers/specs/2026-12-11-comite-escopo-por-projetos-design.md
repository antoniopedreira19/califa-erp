# Escopo por projetos no membro do Comitê de Aprovações

**Status:** proposta
**Data:** 2026-12-11
**Autor:** Antonio + Claude
**Revê:** [ADR 223](../../decisions/223-comite-de-aprovacoes.md) — "quem é membro, decide em tudo"

---

## Intenção e motivação

Hoje o Comitê de Aprovações é tudo-ou-nada: quem está em `comite_membros` vê e decide **todos** os pedidos (versões de orçamento e PPs) do tenant. Isso bate em três situações reais:

1. Há gente que o Financeiro quer na decisão de **alguns projetos** (porque faz parte da Equipe daqueles projetos), mas não quer vendo o resto do tenant. Caso concreto citado: Felipe Berber — deveria decidir onde ele atua, não na caixa inteira.
2. Projetos sensíveis (cliente novo, valor alto, confidencialidade por contrato) pedem o oposto: restringir quem decide.
3. Hoje a única forma de "convidar alguém pro Comitê" é dar acesso total. Isso puxa a decisão do Financeiro pra uma escolha binária entre "dá acesso a tudo" ou "não deixa participar".

A proposta é dar ao membro um **escopo**: ou "todos os projetos" (como hoje) ou "projetos específicos". Admin continua vendo tudo por outra porta (`is_tenant_admin`). Freelancer continua fora.

## Objetivos

- Ao adicionar um membro ao Comitê, escolher entre **escopo total** (todos os projetos do tenant) ou **escopo por projetos** (lista de projetos específicos).
- Quando o escopo é por projetos, o seletor da UI **pré-marca os projetos onde o usuário faz parte da Equipe** (função `equipe_do_projeto`-equivalente, derivada de `projetos.created_by` + `projeto_responsaveis` + `orcamentos.produtor_id`), e permite o Financeiro **acrescentar** ou **tirar** manualmente dessa lista. A lista final é a escolha do Financeiro; a Equipe só alimenta o default.
- Membro restrito só enxerga pedidos dos projetos no escopo dele (silencioso: filtro na listagem, não cinza "você não decide aqui").
- Admin sempre vê e decide tudo, inclusive pedidos de projetos sem membro no escopo. Nada de aviso "pedido órfão" — admin aprovar sem passar por membro restrito é fluxo normal.
- Membro com escopo restrito **não decide** pedido fora do escopo nem via chamada direta de RPC. A trava vive no banco (trigger `comite_pedido_guarda` e policy RLS), não só na tela.
- Lista de membros mostra o escopo de cada um em etiqueta clicável, que expande a edição.
- Backfill: toda linha existente em `comite_membros` nasce com escopo `'todos'`. Comportamento igual ao de hoje, zero regressão.

## Não-objetivos

- Não permitir escopo por **job**, por **cliente** ou por **regional**. Só por projeto. Granularidade fina e escopos cruzados abrem N casos ambíguos (job de projeto fora do escopo? regional de cliente?) que não aparecem na demanda real.
- Não exigir que todo pedido tenha ao menos um membro no escopo. O caso "nenhum membro, só admin decide" é fluxo válido, sem aviso.
- Não espelhar automaticamente a Equipe do projeto. Se Felipe sair da Equipe de um projeto que está no escopo dele, a linha no Comitê **permanece** — é escolha explícita do Financeiro, não derivação viva.
- Não mudar as regras de decisão (quórum "basta um membro", limites, exceção no fechamento, etc).
- Não tocar em lógica de "quem envia" nem no filtro `session_role() <> 'freelancer'` do insert de pedidos.
- Não mudar o `comite_config` nem a aba "Configurações".

## Anti-objetivos

- **Membro restrito ganhando acesso a pedido fora do escopo por bug de policy.** Teste explícito: insert de pedido num projeto fora do escopo, simular update pra `aprovado` pelo membro restrito → erro 42501.
- **Lista de projetos saindo do ar sem o escopo acompanhar.** Projeto excluído deve limpar a linha correspondente (FK `on delete cascade` ou equivalente). Membro removido idem.
- **Dois modos de verdade pro "quem decide onde".** Só a tabela `comite_membros_projetos` manda. A Equipe do projeto não é lida nenhuma vez em runtime pra decidir acesso — ela só aparece como pré-seleção no formulário de cadastro.
- **UI que não distingue "todos" de "restrito"**, deixando o Financeiro achar que restringiu quando esqueceu.

## Restrições

- CLAUDE.md:
  - Mudança aditiva (coluna com default, tabela nova, policies novas). Zero coluna existente muda de tipo ou nulabilidade.
  - RLS planejada desde o nascimento; GRANT explícito para `authenticated`, nada para `anon`.
  - Migrations versionadas em `supabase/migrations/` com cabeçalho explicando o racional, aplicadas pelo MCP, commitadas junto do código que depende delas.
  - Nada de PII em migration, teste, fixture ou commit.
  - Performance: lista de projetos do membro pode ter 10-50 linhas. Query da caixa continua sob 300 pedidos — o filtro de escopo entra como `and exists (select 1 from comite_membros_projetos ...)` via RPC, não como JOIN pesado em client.
- CLAUDE.md "Folha de pagamento tem fonte-verdade": não aplica (módulo diferente). Fica anotado só pra deixar claro que não há interação.
- ADR 223 "basta um membro": continua valendo, com leitura refinada — "basta um membro **cujo escopo cobre aquele pedido**".
- `docs/FLUXO-BANCO.md`: ler o banco pelo MCP antes de codar; migration+código+tipos no mesmo commit; confirmar no MCP depois de aplicar.

## Abordagens consideradas

### A. Derivado da Equipe do projeto

Membro é marcado como "restrito" sem lista. Em runtime, "projetos do Felipe" = `equipe_do_projeto(projeto)` contém ele. Zero manutenção. Mas rígido: não dá pra dizer "é da Equipe de 10 projetos, mas só decide em 3".

- ✅ Uma verdade só (a Equipe).
- ❌ Sem ponto de ajuste caso-a-caso.
- ❌ Troca de produtor de job reconfigura a caixa do Comitê sem ninguém pedir — surpresa.

### B. Lista escolhida manual

Cadastro do Comitê tem seletor de projetos. Sem relação com Equipe. Totalmente flexível, mas vira lista paralela a ser mantida — projeto novo, Felipe entra na Equipe, alguém precisa lembrar de ir no Comitê e acrescentar.

- ✅ Controle total.
- ❌ Duas listas que divergem.
- ❌ Fricção pra criar membro restrito em escala.

### C. Híbrido — escolhida

Default do **seletor** é a Equipe do usuário (projetos onde ele é criador, GP, produtor ou acréscimo manual de equipe). O Financeiro **ajusta** nesse seletor: marca/desmarca, acrescenta outros. A lista final é salva e vira a verdade. Equipe só alimenta o default visual; não é lida em runtime pra decidir acesso.

- ✅ Zero cadastro extra no caso comum (Felipe = Equipe dele).
- ✅ Permite ajuste fino ("Equipe + 2 projetos", ou "Equipe menos 1").
- ✅ Regra de acesso em runtime fica simples (lê só `comite_membros_projetos`).
- ❌ Duas ideias pra explicar na tela ("Equipe dele" vs "Outros projetos"), resolvida com agrupamento visual.

Escolhida C.

## Modelo de dados

Três peças novas: coluna de escopo, tabela de projetos, coluna denormalizada de `projeto_id` no pedido (performance — ver "Decisões tomadas").

### `comite_membros.escopo` (coluna nova)

```sql
alter table public.comite_membros
  add column escopo text not null default 'todos'
    check (escopo in ('todos', 'projetos'));

create index idx_comite_membros_escopo on public.comite_membros(tenant_id, escopo);
```

Backfill: `default 'todos'` atende todas as linhas existentes sem UPDATE explícito.

### `comite_membros_projetos` (tabela nova)

```sql
create table public.comite_membros_projetos (
  membro_id uuid not null references public.comite_membros(id) on delete cascade,
  projeto_id uuid not null references public.projetos(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (membro_id, projeto_id)
);
create index idx_cmp_tenant_projeto on public.comite_membros_projetos(tenant_id, projeto_id);
create index idx_cmp_projeto on public.comite_membros_projetos(projeto_id);
```

Linha só existe quando `comite_membros.escopo='projetos'`. Garante com trigger:

```sql
create or replace function public.cmp_valida_escopo() returns trigger ...
-- antes de insert em comite_membros_projetos: o membro é 'projetos'?
-- se não, erro 23514
-- antes de update de comite_membros p/ 'todos': deleta linhas filhas nessa mesma transação
```

Alternativa a avaliar durante implementação: fazer o próprio `after update` de `comite_membros` apagar as filhas quando `escopo` volta pra `'todos'`, sem o `before insert`. Deixado como escolha do construtor.

### `comite_pedidos.projeto_id` (coluna denormalizada nova)

Pra não chamar função escalar dentro do `exists` da policy (custo de nested loop por linha, 300+ pedidos lidos), guardamos o `projeto_id` do pedido direto na tabela:

```sql
alter table public.comite_pedidos add column projeto_id uuid references public.projetos(id);
create index idx_comite_pedidos_projeto on public.comite_pedidos(projeto_id);
```

Preenchida por trigger antes de insert, lendo `orcamentos.projeto_id` (tipo `versao`) ou `jobs.projeto_id` (tipo `pp`). Backfill da coluna para linhas existentes acontece na mesma migration.

### Funções de acesso

Trocar a assinatura — `pode_decidir_no_comite(tenant_id, pedido_id uuid default null)`:

- Admin → `true`.
- Membro `escopo='todos'` → `true`.
- Membro `escopo='projetos'` + `pedido_id` → `true` se existe linha em `comite_membros_projetos` cujo `projeto_id` bate com `comite_pedidos.projeto_id`.
- `pedido_id is null` (compatibilidade com chamadas que só querem saber "vê o módulo?") → `true` pra admin e pra qualquer membro (basta ser membro pra ver o menu lateral e a página; o filtro por pedido entra na listagem).

Idem para `is_comite_membro(tenant_id, pedido_id default null)`.

### Função canônica `equipe_do_usuario(user_id, tenant_id)`

Criada nesta mesma migration, retornando `setof uuid` (projeto_ids). Une `projetos.created_by`, `projeto_responsaveis.profile_id` (os dois papéis), `orcamentos.produtor_id`. Alimenta o default do seletor e fica disponível pra outras frentes do sistema usarem a mesma verdade. Evita UNIONs levemente diferentes escritos em dois lugares.

### Policies e trigger

`comite_pedidos_select` passa a filtrar por escopo (usa a coluna denormalizada `projeto_id`):

```sql
using (
  public.is_tenant_member(tenant_id)
  and public.session_role() <> 'freelancer'
  and (
    public.is_tenant_admin(tenant_id)
    or exists (
      select 1 from public.comite_membros m
       where m.tenant_id = comite_pedidos.tenant_id
         and m.user_id = (select auth.uid())
         and (
           m.escopo = 'todos'
           or exists (
             select 1 from public.comite_membros_projetos mp
              where mp.membro_id = m.id
                and mp.projeto_id = comite_pedidos.projeto_id
           )
         )
    )
  )
)
```

O trigger `comite_pedido_guarda` (migration `20261027970001` linha 470) já valida `pode_decidir_no_comite` no update para `'aprovado'`/`'devolvido'`. Passa a chamar `pode_decidir_no_comite(tenant_id, old.id)` — ganha o `pedido_id`. O bypass de service role (`auth.uid() is null`) **permanece como hoje** (ver "Decisões tomadas").

### Policies das tabelas novas

- `comite_membros` já tem `insert/update` protegidas por `pode_decidir_no_comite(tenant_id)` (sem pedido — faz sentido, estamos decidindo quem é membro, não aprovando pedido). Isso permanece.
- `comite_membros_projetos`: só membro do Comitê (versão sem pedido) altera. SELECT para `is_tenant_member`. GRANT `select, insert, delete` para `authenticated`; nada para `anon`.

## UI

### Diálogo "Adicionar ao Comitê"

Substitui o botão "Adicionar" atual (hoje insere direto). Abre diálogo com:

- **Usuário** — seletor (igual ao de hoje, filtra usuários ativos do tenant que não são freelancer nem já são membro).
- **Onde decide** — radio:
  - ● **Em todos os projetos** (default)
  - ○ Em projetos específicos
- Quando "específicos": seção expandida com dois grupos de projetos:
  - **Da Equipe dele (N)** — projetos onde o usuário é criador, GP, produtor ou acréscimo manual. Pré-marcados. Checkbox pra desmarcar. Rótulo `[todos]` / `[nenhum]` no cabeçalho.
  - **Outros projetos** — busca; marca pra acrescentar.
- Botão "Adicionar" só habilita se a seleção for coerente (em "específicos" tem ao menos 1 projeto).

### Linha do membro na lista "Membros · N"

Hoje: nome + papel + lixeira. Vira:

- Nome + papel + **etiqueta de escopo** + lixeira.
- Etiqueta: `Todos os projetos` (neutra, não-clicável) ou `N projetos` (clicável, abre editor inline — mesmo seletor do adicionar, pré-preenchido).
- Admin sempre com `Todos os projetos` neutro (a etiqueta explica que admin decide em tudo pela função, não por configuração — não é editável aqui).

### Caixa (listagem de pedidos)

Nada muda visualmente. O filtro é silencioso: o SELECT do servidor já devolve só o que o usuário pode decidir. Contador "Para decidir / Aprovados / Devolvidos / Todos" segue a mesma régua (conta sobre o conjunto filtrado).

Admin segue vendo tudo.

## Fluxo backend

### Adicionar membro

Server action `adicionarMembroComite(userId, escopo, projetoIds[])`:

1. Valida: quem chama é `pode_decidir_no_comite(tenant_id)`. `userId` é membro ativo do tenant, não é freelancer, não é membro ainda.
2. Insere em `comite_membros` (`escopo`, `adicionado_por = auth.uid()`).
3. Se `escopo='projetos'`: insere em `comite_membros_projetos` as linhas (validando `projeto_id` pertence ao mesmo `tenant_id`).
4. Audit: `comite.membro.adicionado` com `metadata.escopo` e `metadata.projetos_count`.

### Editar escopo de um membro

Server action `editarEscopoMembroComite(membroId, escopo, projetoIds[])`:

1. Valida permissão + ownership de tenant.
2. Se escopo passa a `'todos'`: `delete` das filhas; `update` do `escopo`.
3. Se escopo passa/permanece `'projetos'`: `update` do `escopo`; `delete`+`insert` das filhas em diff (ou simples delete-all + insert-all dentro da transação, se perf não doer na escala — provavelmente ≤ 50 projetos).
4. Audit: `comite.membro.escopo_alterado` com before/after.

### Remover membro

Já existe. `on delete cascade` em `comite_membros_projetos` faz o resto. Audit segue igual.

## Documentação a atualizar

No mesmo commit da migration:

1. **Nova ADR `docs/decisions/306-escopo-por-projetos-no-membro-do-comite.md`** — versão final da decisão, no padrão das outras. Data, status implementada, quem decidiu (Antonio), origem (conversa 2026-12-11), revê a 223, migration nova, corpo com as 3 alternativas e por que híbrido.
2. **ADR 223 (`docs/decisions/223-comite-de-aprovacoes.md`)** — aviso no topo no padrão da 225 ("⚠️ Regra nova pela 306"); parágrafo em "Quem decide" explicando que membro pode ter escopo `'todos'` (como antes) ou `'projetos'` (novo).
3. **`docs/decisions/README.md`** — nova linha `| 306 | ... | 2026-12-11 |`.

Não muda: CLAUDE.md, docs/00-visao-geral.md, outras ADRs do Comitê (225, 238, 242).

## Decisões tomadas durante o builder-check

Pontos que o revisor devolveu e já estão resolvidos no texto acima, registrados aqui pra rastro:

1. **Service role continua passando reto no trigger** — o bypass de `auth.uid() is null` em `comite_pedido_guarda` fica como está. Consistente com o padrão do resto do sistema; Server Actions com service role são fronteira de confiança do próprio código. Se um dia a política mudar, muda em todo o banco junto. (Antonio, 2026-12-11.)

2. **Projeto arquivado continua no escopo** — enquanto existir linha em `comite_membros_projetos` daquele projeto, o membro decide, mesmo que o projeto esteja arquivado. Até o Financeiro tirar na mão. Menos surpresa que "arquivou = escopo evapora sozinho". (Antonio, 2026-12-11.)

3. **Performance da policy: coluna denormalizada `comite_pedidos.projeto_id`** — em vez de função escalar `comite_pedido_projeto()` chamada por linha dentro do `exists`, materializa o `projeto_id` do pedido na própria tabela, setado por trigger antes do insert. Tira o nested loop da policy. (Claude, decisão técnica.)

4. **Função canônica `equipe_do_usuario(user_id, tenant_id)`** — criada na migration desta task, pra evitar que seletor do Comitê e Equipe do projeto divirjam em UNIONs ligeiramente diferentes. Uma verdade só. (Claude, decisão técnica.)

5. **Escopo dos outros membros é visível para todo o tenant** — operacional, não PII. SELECT em `comite_membros_projetos` liberado pra `is_tenant_member`, igual à lista de membros atual. (Claude, decisão técnica.)

## O que fica pro construtor

- Nome exato das colunas de audit (`comite.membro.adicionado` já existe hoje? Checar antes; se não, criar).
- Decidir entre `before insert` trigger em `comite_membros_projetos` vs cascata via `after update` em `comite_membros` pra limpar filhas quando volta pra `'todos'`. Os dois cumprem o invariante; o 2º tem menos superfície.
- Nomes dos helpers no frontend (`EditorEscopoMembro`, `ListaProjetosDaEquipe`, etc). Seguir padrão do módulo `app/(app)/comite/_componentes/`.
- Debounce da busca em "Outros projetos" — padrão do projeto (200-300 ms).
- Pequena decisão UX: ao alternar o radio de "todos" pra "específicos", a seção abre vazia ou com Equipe pré-marcada? **Recomendação do autor:** pré-marcada com a Equipe, consistente com o default de "Adicionar". Se o construtor achar inconsistente, sinalizar.
- Testes: unit das novas funções SQL (`pode_decidir_no_comite(tenant, pedido)`, `comite_pedido_projeto`); teste de policy (membro restrito tenta `update status=aprovado` em pedido fora do escopo → 42501); teste de fluxo UI (adicionar com escopo, editar, remover projeto do escopo em runtime, confirmar que pedido some da caixa).
- Rate-limit do `edit`: não precisa, é operação do Financeiro em volume baixo.

## Rollback

- Migration é aditiva. Rollback = `drop table comite_membros_projetos; alter table comite_membros drop column escopo;` + reverter policies/funções pras versões anteriores. Como aditiva, ninguém depende do novo caminho enquanto o default é `'todos'`.
- Se precisar desligar o feature na UI sem reverter o banco: esconder o radio do diálogo e manter inserção com `escopo='todos'`. Membros restritos continuam restritos até serem convertidos.
