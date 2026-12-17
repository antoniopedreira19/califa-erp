# Design — Bônus de pessoal (RH → Financeiro)

**Data:** 2026-12-17
**Autores:** Daniel + Claude
**Status:** Aprovado (aguardando plan)

---

## 1. Intenção

Criar um fluxo novo no módulo **People/RH** para **bônus de pessoal**, que nasce no RH (folha por competência, uma linha por colaborador) e termina como título a pagar na tab **People** do Contas a Pagar, com o chip/badge **"BÔNUS"**.

Hoje a California paga bônus ad-hoc (performance, resultado, fim de ano) manualmente — Daniel monta uma planilha fora do sistema (ver `Bonus.xlsx`), decide o multiplicador por colaborador e manda pro Financeiro por mensagem. O sistema não tem registro, não cai no DRE na conta certa e não tem auditoria.

### Por que agora

- A rodada de bônus de fim de ano 2026 já está em preparação (planilha no desktop do Daniel). A próxima rodada precisa sair pelo ERP.
- Bônus já representa valor relevante na folha-sombra (ex.: Bruno Brito = R$ 66.000 numa rodada só) e precisa aparecer na análise gerencial (DRE em conta própria: "Bonificação").

---

## 2. Goals

1. Criar, dentro de **RH → Bônus**, uma folha de bônus por competência (mês/ano), com linha por colaborador, snapshot do salário, multiplicador opcional e valor calculado.
2. Permitir importar o layout da planilha `Bonus.xlsx` (nome, salário, %) numa ação de upload.
3. Permitir adicionar/remover colaborador manualmente e editar multiplicador/valor linha a linha.
4. Enviar pro Financeiro **uma linha ou várias de uma vez**, gerando título a pagar com `escopo_tipo = 'bonus'`.
5. Mostrar o título na **tab People** do Contas a Pagar com badge **"BÔNUS"** (variante própria), filtrável pelo filtro de escopo.
6. Lançar o valor na conta DRE **"Bonificação"** (nova, dentro de Despesa com Pessoal).

## 3. Non-goals (ficam fora do MVP)

- **CLT/estágio/sócio** não recebem bônus por aqui no MVP. Só **PJ, MEI**. Se precisarem pagar bônus pra CLT, entra como gratificação manual na folha mensal (fluxo existente). Bloqueio explícito na UI.
- **Tributação** (INSS/IRRF sobre bônus) — sem desconto. Valor cheio, como 13º-PJ. Quando CLT entrar numa fase futura, aí sim calcula tributos.
- **Aprovação multi-nível** (diretor → sócio). O criador da folha decide e envia; auditoria registra quem fez.
- **Integração com folha mensal.** Bônus é verba separada.
- **Rateio por célula/projeto/cliente** — cai 100% em "California matriz" como os demais salários no MVP.
- **Importação por CPF.** Match no importador é por **nome exato** (igual ao importador existente de outras verbas). Nome não bateu → linha ignorada + relatório de pendências.
- **Cronograma de parcelas.** Bônus é parcela única.

## 4. Anti-goals (falha se acontecer)

- Bônus pago em duplicata — mesmo (colaborador, folha) gera 2 títulos.
- Bônus cair numa conta DRE errada (em "Salários" ou "Benefícios"), inflando contas que já têm análise mensal.
- CLT recebendo bônus pelo fluxo PJ (sem desconto de INSS/IRRF) — risco trabalhista.
- Folha editável depois de enviada — recria divergência entre RH e Financeiro.

---

## 5. Constraints

- **Regra de banco (CLAUDE.md § "Banco: o fluxo do MCP"):** toda estrutura nova nasce de migration numerada, aplicada pelo MCP, com RLS + GRANT pra `authenticated` (nunca `anon`). RLS usa `(select auth.uid())` por performance.
- **Multi-tenant (memory: project_tenants_ativos.md):** 2 tenants reais. Toda query operacional filtra `tenant_id`.
- **PII (CLAUDE.md § PII):** nenhum colaborador real em fixture, teste ou migration. Usar `COLABORADOR NNN EXEMPLO` + CPF `190.000.NNN-00`.
- **Performance (CLAUDE.md § PERFORMANCE):** `prefetch={false}` em lista de 5+ links, `Promise.all` em queries independentes, índice em FK.
- **DRE (CLAUDE.md § DRE):** se bônus aparecer na análise de pessoal, consumir `vw_dre_despesa_pessoal_ajustada_mensal` em vez de `contas_avulsas` direto.
- **Ortografia (CLAUDE.md § Ortografia):** strings visíveis ao usuário em pt-BR com acentos.
- **Folha como fonte-verdade (CLAUDE.md § Folha):** bônus NÃO é folha mensal; não entra em `folhas_pagamento`. Se o nome parecer ambíguo (ex.: "folha de bônus"), diferenciar bem — é uma folha de bônus, tabela separada.
- **13º PJ (memory: project_13_pj_gera.md):** PJ recebe valor cheio sem desconto. Mesma regra pra bônus.

---

## 6. Approaches considerados

### A. Folha de Bônus por competência (escolhido)

Uma "folha de bônus" por (tenant, ano, mês), agrupa linhas por colaborador. Snapshot de salário congelado na criação. Multiplicador opcional, valor pode ser manual. Importação do xlsx preenche a folha. Envio pro Financeiro linha-a-linha ou em massa.

**Prós:** o Excel do Daniel já é uma folha; dá pra editar em massa o multiplicador antes de enviar; snapshot congelado garante auditoria; espelha o modelo de 13º que o time já entende.
**Contras:** 2 tabelas em vez de 1.

### B. Lançamento avulso de Bônus (como férias)

Cada bônus é um registro independente `(colaborador_id, competencia, valor)`. Importação em lote cria N registros sem agrupador.

**Prós:** 1 tabela, mais simples.
**Contras:** perde a visão "rodada de bônus X"; filtros por data se tornam a única forma de agrupar; qualquer edição em massa (ex.: "aumentar 10% em todos") vira SQL manual.

### C. Linha extra em `folhas_pagamento`

Bônus vira linha dentro da folha mensal existente.

**Prós:** zero tabelas novas.
**Contras:** não é o pedido; mistura tributação quando CLT entrar; folha mensal já é complexa — adicionar verba discricionária piora.

**Escolhido: A**, por aderência à natureza "lote" da planilha real e espelhamento do modelo de 13º já validado pelo time.

---

## 7. Modelagem de dados

### 7.1 Novos valores em dois enums

**Dois enums precisam receber o valor `'bonus'`, cada um em migration isolada** (regra do FLUXO-BANCO para add value em enum):

```sql
-- Migration A — discriminador em folhas_pagamento (fila de pagamento).
alter type public.folha_tipo add value if not exists 'bonus';
```

```sql
-- Migration B — discriminador nos escopos de anexo/view do people-list.
alter type public.nf_anexo_escopo add value if not exists 'bonus';
```

O padrão usado por 13º (`20261021000002_folha_tipo_decimo_terceiro.sql`) e rescisão (`20261124100004_rescisao_vai_pra_folhas_pagamento.sql`) é extender `folha_tipo` e trafegar pelo `folhas_pagamento` — resolve RLS por tenant+role de uma vez. Bônus segue o mesmo caminho.

### 7.2 Enum novo `bonus_folha_status`

```sql
create type public.bonus_folha_status as enum (
  'rascunho',        -- editável no RH
  'parcial_enviada', -- algumas linhas enviadas, outras ainda em rascunho
  'enviada',         -- todas as linhas enviadas pro Financeiro
  'concluida'        -- todas pagas (status derivado de agregação de linhas; set manual via trigger ou job)
);
```

### 7.3 Enum novo `bonus_linha_status`

```sql
create type public.bonus_linha_status as enum (
  'rascunho',        -- RH ainda pode editar
  'enviada',         -- título gerado, Financeiro recebeu
  'aprovada',        -- Financeiro aprovou o título
  'paga',            -- título pago
  'devolvida'        -- Financeiro devolveu pro RH (motivo em `observacao_financeiro`)
);
```

### 7.4 Tabela `bonus_folhas`

```sql
create table public.bonus_folhas (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete restrict,
  competencia_ano smallint not null check (competencia_ano between 2020 and 2100),
  competencia_mes smallint not null check (competencia_mes between 1 and 12),
  nome text,  -- rótulo livre opcional ("Bônus de Resultado 2026")
  status public.bonus_folha_status not null default 'rascunho',
  criada_em timestamptz not null default now(),
  criada_por uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uniq_bonus_folha_competencia unique (tenant_id, competencia_ano, competencia_mes)
);
```

**Uma folha por (tenant, ano, mês).** Se o usuário tentar criar duas rodadas no mesmo mês, dá erro — pode adicionar colaboradores à folha existente.

### 7.5 Tabela `bonus_linhas`

```sql
create table public.bonus_linhas (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete restrict,
  folha_id uuid not null references public.bonus_folhas(id) on delete cascade,
  colaborador_id uuid not null references public.colaboradores(id) on delete restrict,

  -- Snapshot (congelado na criação da linha; "Recalcular" na folha rebusca)
  snapshot_nome text not null,
  snapshot_cpf text,
  snapshot_tipo_contratacao public.tipo_contratacao not null,
  snapshot_funcao text,
  snapshot_salario numeric(14,2) not null,

  -- Entrada do usuário
  multiplicador numeric(10,4),  -- opcional. Ex.: 0.5, 1.5, 2
  valor_bruto numeric(14,2) not null,  -- calculado se multiplicador preenchido, senão manual
  observacao text,

  -- Status + envio
  status public.bonus_linha_status not null default 'rascunho',
  enviada_em timestamptz,
  enviada_por uuid references auth.users(id) on delete set null,
  titulo_id uuid references public.titulos_a_pagar(id) on delete set null,
  observacao_financeiro text,  -- motivo da devolução

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uniq_bonus_linha_colaborador unique (folha_id, colaborador_id)
);
```

**Constraint única `(folha_id, colaborador_id)`** garante que um colaborador só tem 1 linha por rodada.

### 7.6 Índices

```sql
create index idx_bonus_linhas_colaborador on public.bonus_linhas(colaborador_id);
create index idx_bonus_linhas_titulo on public.bonus_linhas(titulo_id) where titulo_id is not null;
create index idx_bonus_linhas_status on public.bonus_linhas(folha_id, status);
create index idx_bonus_folhas_tenant_comp on public.bonus_folhas(tenant_id, competencia_ano desc, competencia_mes desc);
```

### 7.7 RLS

Padrão existente no projeto (ex.: `20261021000001_decimo_terceiro_fundacao.sql`): usa helpers `public.is_tenant_admin(tenant_id)` e `public.is_tenant_rh(tenant_id)` (definidos em `20260916000002_rh_helper.sql`). Para bônus, seguimos o mesmo modelo — o controle de "quem vê o valor" fica no helper, não numa `current_session()` inventada.

```sql
alter table public.bonus_folhas enable row level security;
alter table public.bonus_linhas enable row level security;

-- SELECT + WRITE: admin OU rh. Financeiro NÃO lê diretamente a tabela do RH;
-- vê a verba só depois que vira linha em folhas_pagamento (já tem policy própria).
create policy bonus_folhas_rh_admin_all on public.bonus_folhas
  for all to authenticated
  using (public.is_tenant_admin(tenant_id) or public.is_tenant_rh(tenant_id))
  with check (public.is_tenant_admin(tenant_id) or public.is_tenant_rh(tenant_id));

create policy bonus_linhas_rh_admin_all on public.bonus_linhas
  for all to authenticated
  using (public.is_tenant_admin(tenant_id) or public.is_tenant_rh(tenant_id))
  with check (public.is_tenant_admin(tenant_id) or public.is_tenant_rh(tenant_id));
```

**GRANT:** `authenticated` recebe SELECT/INSERT/UPDATE/DELETE. `anon` não recebe nada. CLAUDE.md § PERFORMANCE: policies usam `(select auth.uid())` quando pertinente — aqui as helpers já encapsulam a chamada, então basta chamar.

### 7.8 Conta DRE "Bonificação"

A estrutura real no projeto é `plano_contas_subtipos (tenant_id, tipo_id, codigo, nome)` (ver `20260827000006_plano_contas_subtipos_despesa_pessoal.sql`), **não** uma tabela `dre_contas`. A migration que cria a conta precisa:

1. Ler `tipo_id` do subtipo "Despesa com Pessoal" (SELECT).
2. `INSERT INTO plano_contas_subtipos (tenant_id, tipo_id, codigo, nome) VALUES (<tenant>, <tipo_id>, '05.016', 'Bonificação')` para cada tenant ativo — ou criar uma função que chama no bootstrap.
3. Atualizar `vw_dre_despesa_pessoal_ajustada_mensal` em migration isolada para somar `folhas_pagamento WHERE tipo='bonus' AND status='paga'` dentro da conta "Bonificação".

**Código `05.016`:** sujeito a já estar em uso em algum tenant. Antes de aplicar, verificar `SELECT codigo FROM plano_contas_subtipos WHERE codigo LIKE '05.%' ORDER BY codigo DESC` pelo MCP e pegar o próximo livre. O design fica "conta nova em Despesa com Pessoal, nome 'Bonificação', código a ser definido na migration".

### 7.9 Permissões

Novas permissões em `permissoes` (ou enum equivalente conforme o projeto):

- `rh.bonus.ver` — admin, rh, financeiro.
- `rh.bonus.editar` — admin, rh.
- `rh.bonus.enviar` — admin, rh.

Financeiro vê tudo depois de enviado, aprova/devolve pelo fluxo normal de títulos.

---

## 8. Integração com Contas a Pagar

**A integração NÃO é via `titulos_a_pagar` direto.** O padrão do projeto (validado por 13º, férias, rescisão em `20261124100004_rescisao_vai_pra_folhas_pagamento.sql`) é trafegar pelo `folhas_pagamento` com `tipo` discriminador. Isso resolve RLS por tenant+role de uma vez e faz a linha aparecer na mesma tab/vocabulário das outras verbas.

### 8.1 Coluna em `folhas_pagamento`

```sql
alter table public.folhas_pagamento
  add column if not exists bonus_linha_id uuid references public.bonus_linhas(id) on delete set null;

create index if not exists idx_folhas_pagamento_bonus
  on public.folhas_pagamento(bonus_linha_id) where bonus_linha_id is not null;
```

### 8.2 Geração da linha em `folhas_pagamento`

Quando RH clica "Enviar" (linha ou lote), para cada `bonus_linhas` em `rascunho`:

1. Server action valida: linha em `rascunho`, folha não `concluida`, `snapshot_tipo_contratacao in ('pj','mei')`, **re-verifica tipo no cadastro atual** (mitiga risco 3 do §15), colaborador ativo.
2. `INSERT INTO folhas_pagamento`:
   - `tipo = 'bonus'::folha_tipo`
   - `origem = 'california'::folha_origem`
   - `bonus_linha_id = <id>`
   - `colaborador_id`, `tenant_id` da linha
   - `competencia_ano/mes` = da folha
   - `salario_base = valor_bruto`
   - `status = 'enviada'` (começa aguardando aprovação do Financeiro)
   - Valor cheio, sem desconto (PJ/MEI)
3. `bonus_linhas.status = 'enviada'`, `enviada_em/por` registrados.
4. Audit log: `rh.bonus.linha.enviada` com `{ bonus_folha_id, bonus_linha_id, folha_pagamento_id, valor }`.
5. Recalcula status da folha: todas enviadas → `'enviada'`, mistura → `'parcial_enviada'`.

### 8.3 Propagação de pagamento

Trigger `trg_folha_bonus_propaga_pagamento` em `folhas_pagamento`: quando `tipo='bonus'` e `status` muda pra `'paga'`, atualiza `bonus_linhas.status = 'paga'`. Quando o RH detectar que todas as linhas estão `'paga'`, muda folha pra `'concluida'` (via trigger ou job noturno — plan decide).

Fluxo de **devolução** herdado: reaproveitar [devolver-folha-dialog.tsx](app/(app)/financeiro/contas-a-pagar/devolver-folha-dialog.tsx). Trigger adicional: quando `folhas_pagamento.status` volta pra `'pendente_correcao'` com `tipo='bonus'`, volta `bonus_linhas.status` pra `'rascunho'`, grava `observacao_financeiro` com motivo, limpa link.

### 8.4 Trava de visibilidade pro colaborador

**Enquanto o RH não enviar, o bônus é invisível pro colaborador.** A trava é natural e vem de duas camadas:

- **Camada RLS:** `bonus_folhas` e `bonus_linhas` têm RLS `admin OR rh`. Colaborador não faz SELECT nessas tabelas. Pré-envio, o dado existe só aqui.
- **Camada view:** o quadro de NFs do colaborador consulta `vw_nf_pendentes_colaborador`, que lê `folhas_pagamento` (não `bonus_linhas`). Pré-envio, nenhuma linha em `folhas_pagamento` existe pra esse bônus → nada aparece.

Depois que RH clica "Enviar", a linha em `folhas_pagamento` com `tipo='bonus'` aparece no quadro do colaborador rotulada como "Bônus · <Mês>/<Ano>" (ele precisa emitir NF do bônus pra receber, igual às outras verbas).

**Correção colateral necessária na view:** a CTE `folhas` em `vw_nf_pendentes_colaborador` hoje não filtra por `tipo`, e rotula tudo como "folha_mensal". Antes do bônus entrar, essa é uma inconsistência latente (13º e rescisão entram pela mesma tabela e já exporiam o problema se a view fosse muito consultada); com bônus seria um bug visível. A migration que adiciona a CTE `bonus` também adiciona `WHERE f.tipo='salario'` na CTE `folhas` — o escopo é corrigido junto com a adição.

### 8.5 View `vw_people_aprovar_financeiro` (e companheiras)

Branch novo pra `'bonus'`, idêntico ao de rescisão no padrão de leitura por `folhas_pagamento.tipo`:

```sql
bonus_pend as (
  select fp.tenant_id,
         fp.colaborador_id,
         fp.id as linha_id,
         'bonus'::nf_anexo_escopo as escopo_tipo,
         fp.bonus_linha_id as escopo_ref_id,
         'Bônus · ' || to_char(
           make_date(fp.competencia_ano, fp.competencia_mes, 1),
           'TMMonth/YYYY'
         ) as label,
         fp.competencia_ano,
         fp.competencia_mes,
         fp.salario_base as valor,
         fp.status
    from folhas_pagamento fp
   where fp.tipo = 'bonus'
     and fp.status in ('enviada','aprovada')
)
```

Precisa recriar a view (CREATE OR REPLACE) — Postgres não deixa patchar CTE. Migration isolada.

### 8.6 Badge "BÔNUS" em `people-list.tsx`

**Proposta: badge "BÔNUS" variante nova `amarelo`** (`bg-amber-100 text-amber-800`) — distinta das 5 existentes (rosa/salário, verde/férias, indigo/abono, céu/13º, vermelho/rescisão).

Atualizar em [people-list.tsx](app/(app)/financeiro/contas-a-pagar/people-list.tsx):
- Enum `BadgeVariant` (linha ~90): adicionar `| "amarelo"`.
- **Objeto `cls` dentro de `BadgeTipo`** (linha ~125): adicionar `amarelo: "bg-amber-100 text-amber-800"`. (Esquecer essa parte é fácil — o enum compila mas o render crasha com `undefined`.)
- `badgeVariantParaEscopo`: `case 'bonus': return 'amarelo'`.
- `labelEscopoTipo`: `case 'bonus': return "BÔNUS"`.
- `ESCOPO_OPCOES` (linha ~34): novo item `{ valor: 'bonus', label: 'Bônus' }`.

---

## 9. UI do RH

### 9.1 Card "Bônus" em `/rh`

Novo card em [app/(app)/rh/page.tsx:173-180](app/(app)/rh/page.tsx#L173), ícone `Sparkles` ou `Trophy` (lucide-react). Count = folhas de bônus do ano corrente. Posicionado após 13º.

### 9.2 Página `/rh/bonus` (lista de folhas)

Espelha [rh/decimo-terceiro/page.tsx](app/(app)/rh/decimo-terceiro/page.tsx):
- `PageHeader` + botão "Nova folha de bônus".
- Grid de cards (folha por competência), com total de linhas e valor total.
- Clicar no card → `/rh/bonus/[folha_id]`.

### 9.3 Página `/rh/bonus/[folha_id]` (detalhe da folha)

- Header: competência (ex.: "Bônus · Dez/2026"), status, total de colaboradores, total bruto.
- Ações: "Adicionar colaborador", "Importar xlsx", "Enviar selecionados", "Exportar".
- Planilha (`table-fixed` + `colgroup` conforme CLAUDE.md § Planilhas):
  - Colunas: checkbox · Colaborador · Tipo · Salário snapshot · Multiplicador · Valor bruto · Status · Ação.
  - Edição inline do multiplicador (em linhas `rascunho`); valor recalcula.
  - Linhas não-rascunho são read-only (regra: imutável depois de enviada).
  - Chip de status por linha.
- Rodapé: totais (mesmo `colgroup` conforme CLAUDE.md § Planilhas).

### 9.4 Importador xlsx

**Layout real da planilha de referência (`Bonus.xlsx`, verificado em 2026-12-17):**
- Primeira aba (nome varia: "Planilha2" na referência, mas o parser usa a **primeira aba** sem conferir nome).
- Linha 1: header com `[A] URSO | [B] SALÁRIO ATUAL | [C] % | [D] BÔNUS`.
- Linhas 2+: dados. Sem bloco, sem offset, sem merge.

Dialog "Importar planilha":
1. Upload `Bonus.xlsx` (aceita qualquer `.xlsx`).
2. Parse da primeira aba, header na linha 1. Colunas A=nome, B=salário referência (ignorado, snapshot vem do cadastro), C=multiplicador, D=bônus.
3. Match por **nome normalizado** (NFD + remove acentos + lower + trim) em `colaboradores` do tenant com `status='ativo'` e `tipo_contratacao in ('pj','mei')`. Match exato após normalização (sem fuzzy).
4. Preview mostra:
   - Linhas que bateram: nome, salário snapshot, multiplicador/valor calculado — "N colaboradores serão adicionados".
   - Linhas que não bateram: nome do xlsx + motivo (`não encontrado no cadastro`, `CLT/estágio/sócio — não elegível`, `já tem linha nesta folha`, `inativo`).
5. Usuário confirma → cria as `bonus_linhas` em uma transação (RPC).

**Regra de valor na importação (mantida):**
- Se xlsx tem multiplicador E bônus: grava `multiplicador` e recalcula `valor_bruto = snapshot_salario * multiplicador` (confia no cadastro, não no salário do xlsx — se divergir, preview mostra aviso).
- Se só tem bônus (D): grava `multiplicador = null`, `valor_bruto = D`.

**Regra de valor na importação:**
- Se xlsx tem multiplicador E bônus: grava `multiplicador` e recalcula `valor_bruto = snapshot_salario * multiplicador` (confia no cadastro, não no salário do xlsx).
- Se só tem bônus (D): grava `multiplicador = null`, `valor_bruto = D`.

### 9.5 Adicionar colaborador manual

Combobox de colaboradores PJ/MEI ativos não presentes na folha. Campos: multiplicador OU valor. Salva como `rascunho`.

### 9.6 Envio pro Financeiro

- Botão "Enviar selecionados" (habilita se ≥1 checkbox marcado em linha `rascunho`).
- Confirmação: "Enviar N linhas ao Financeiro? Depois disso você não poderá editar."
- Server action em lote: valida todas, cria títulos, atualiza status das linhas, atualiza status da folha.

### 9.7 Devolução

Financeiro clica "Devolver" no título → volta a linha pra `rascunho`, limpa `titulo_id`, grava `observacao_financeiro` com o motivo, invalida o título. Reaproveita o fluxo de devolução de folha ([devolver-folha-dialog.tsx](app/(app)/financeiro/contas-a-pagar/devolver-folha-dialog.tsx)) adaptado.

---

## 10. Auditoria

Eventos novos em `auditoria`:
- `rh.bonus.folha.criada`
- `rh.bonus.folha.recalculada`
- `rh.bonus.linha.criada` (importada ou manual)
- `rh.bonus.linha.editada`
- `rh.bonus.linha.removida`
- `rh.bonus.linha.enviada`
- `rh.bonus.linha.devolvida`

Cada um grava `{ bonus_folha_id, bonus_linha_id?, valor, multiplicador }`.

---

## 11. Validações

**No banco:**
- CHECK `valor_bruto > 0` em `bonus_linhas`.
- CHECK `multiplicador > 0` se não-nulo.
- UNIQUE `(folha_id, colaborador_id)`.
- Trigger: se `status != 'rascunho'`, bloqueia UPDATE de `multiplicador` e `valor_bruto` (imutabilidade pós-envio).

**Na server action de envio:**
- Linha em `rascunho`.
- Folha não `concluida`.
- Colaborador ativo PJ/MEI com `fornecedor_id` resolvido.
- Usuário tem `rh.bonus.enviar`.

**Na server action de criação de linha:**
- Colaborador PJ/MEI ativo.
- Não existe já outra linha do mesmo colaborador na folha.
- `valor_bruto > 0`.

---

## 12. Sequência de migrations (plan vai detalhar)

Cada `ALTER TYPE ADD VALUE` é migration própria (regra FLUXO-BANCO).

1. `..._folha_tipo_add_bonus.sql` — `ALTER TYPE folha_tipo ADD VALUE 'bonus'`.
2. `..._nf_anexo_escopo_add_bonus.sql` — `ALTER TYPE nf_anexo_escopo ADD VALUE 'bonus'`.
3. `..._bonus_fundacao.sql` — enums `bonus_folha_status` + `bonus_linha_status` + tabelas `bonus_folhas` + `bonus_linhas` + índices + RLS (helpers `is_tenant_admin`/`is_tenant_rh`) + GRANT `authenticated`.
4. `..._folhas_pagamento_bonus_linha_id.sql` — adiciona coluna FK + índice em `folhas_pagamento`.
5. `..._bonus_triggers.sql` — trigger de imutabilidade pós-envio em `bonus_linhas` + trigger de propagação de pagamento (`folhas_pagamento.status → bonus_linhas.status`) + trigger de devolução.
6. `..._vw_people_aprovar_financeiro_com_bonus.sql` — CREATE OR REPLACE da view incluindo CTE `bonus_pend`. **Confere** se a view `vw_nf_pendentes_colaborador` também precisa de branch (sim: perfil do colaborador mostra bônus pendente).
7. `..._dre_plano_contas_bonificacao.sql` — INSERT em `plano_contas_subtipos` para cada tenant (próximo código livre em `05.XXX`).
8. `..._vw_dre_despesa_pessoal_inclui_bonus.sql` — atualiza `vw_dre_despesa_pessoal_ajustada_mensal` para somar `folhas_pagamento` tipo='bonus' status='paga' na conta "Bonificação".
9. `..._permissoes_bonus.sql` — adiciona `rh.bonus.ver`, `rh.bonus.editar`, `rh.bonus.enviar` ao conjunto existente (conforme [lib/permissoes.ts](lib/permissoes.ts)).

---

## 13. Arquivos a tocar

### Novos
- `app/(app)/rh/bonus/page.tsx` — lista de folhas.
- `app/(app)/rh/bonus/[id]/page.tsx` — detalhe.
- `app/(app)/rh/bonus/[id]/planilha-bonus.tsx` — a tabela.
- `app/(app)/rh/bonus/[id]/importar-xlsx-dialog.tsx` — importador.
- `app/(app)/rh/bonus/[id]/adicionar-colaborador-dialog.tsx`.
- `app/(app)/rh/bonus/[id]/actions.ts` — server actions.
- `app/(app)/rh/bonus/_components/criar-folha-button.tsx`.
- `lib/bonus/calc.ts` — função pura `calcularValorBonus(salario, multiplicador)`.
- `lib/bonus/importador.ts` — parser xlsx + match de nome.
- Testes unitários dos dois acima.

### Editados
- `app/(app)/rh/page.tsx` — novo card "Bônus".
- `app/(app)/financeiro/contas-a-pagar/people-list.tsx` — enum badge + filtro.
- `lib/types.ts` — `BonusFolha`, `BonusLinha`, extensão de `PeopleAprovarItem['escopo_tipo']`.
- `lib/permissoes.ts` — 3 permissões novas.

---

## 14. O que fica pro implementador decidir

- Nome exato do ícone do card "Bônus" (sugestão: `Sparkles`).
- Se o importador xlsx aceita múltiplas abas ou só a primeira (sugestão: primeira aba, header na linha 1).
- Se o combobox de "Adicionar colaborador" mostra alocação (empresa) ao lado do nome (sugestão: sim, igual ao de 13º).
- Layout do empty state quando a folha está vazia (sugestão: espelhar 13º).
- Mensagens de erro específicas do parser xlsx (sugestão: catálogo próprio dentro de `lib/bonus/importador.ts`).

---

## 15. Riscos

| Risco | Impacto | Mitigação |
|-------|---------|-----------|
| Match por nome falha pra colaborador com acentuação inconsistente no xlsx | Linhas perdidas, Daniel refaz à mão | Normalizar (NFD + lowercase + trim) antes de comparar; preview mostra linhas que não bateram com motivo claro |
| Daniel envia folha e descobre erro depois | Linha errada em `folhas_pagamento` | Fluxo de devolução pelo Financeiro volta `folhas_pagamento.status` pra `pendente_correcao` → trigger volta `bonus_linhas.status` pra `rascunho` |
| CLT marcado por engano como PJ no cadastro recebe bônus sem desconto | Risco trabalhista | Server action valida `tipo_contratacao in ('pj','mei')` **no momento do envio** lendo cadastro atual (não só snapshot) — se cadastro mudou entre criação e envio, barra |
| Multiplicador grande (ex.: 100) por typo | Valor absurdo vai pro CP | Confirmação dupla se `valor_bruto > 3 × snapshot_salario` (warning, não bloqueio) |
| Duas pessoas criando a folha do mesmo mês ao mesmo tempo | UNIQUE constraint explode no 2º | Mensagem clara: "Folha de MM/YYYY já existe, abra para adicionar colaboradores" |
| Colaborador PJ sem vínculo de fornecedor | Insert em `folhas_pagamento` pode falhar dependendo do schema | A tabela `folhas_pagamento` hoje NÃO exige `fornecedor_id` direto (ferias/13º/rescisão não preenchem) — pagamento resolve no momento da baixa. Validar isso no primeiro teste do plan; se falhar, pre-check no server action aponta "colaborador sem fornecedor vinculado" |
