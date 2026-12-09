# Benefícios dos Sócios — Design

## Intenção

Nova aba "Sócios" no módulo Gestão de Benefícios (`/rh/beneficios`) para controlar o custo mensal dos planos de saúde/dental dos sócios (Bruno, Fabio, Rafael) e de seus familiares, mais o caso Simone (parente, não-colaboradora).

É um **fluxo paralelo manual, read-only operacional**: a página só exibe o que deve ser abatido do valor que cada sócio recebe mensalmente. O abatimento em si acontece fora do sistema.

## Por que agora

A fatura mensal da SulAmérica inclui as famílias dos sócios misturadas com as dos colaboradores PJ/CLT. Hoje o controle é feito à mão fora do ERP, e os sócios estão explicitamente excluídos do fluxo de Benefícios da folha (regra B11). Precisamos de um lugar no sistema para:

1. Guardar a composição de cada família (titular + dependentes), com os mesmos campos da planilha da operadora.
2. Lançar o valor cobrado por pessoa em cada competência.
3. Somar por família e geral, pro RH/Financeiro ter o número macro a abater.

## Goals

- Tela mostra, por família, uma tabela com as mesmas colunas da planilha da operadora (Nome, CPF, Data Nasc., Idade, Parentesco, Início Vigência, Prêmio, Valor Cobrado), com linha `TOTAL DA FAMÍLIA`.
- Seletor de competência (mês/ano) no topo, igual às outras abas.
- Card `TOTAL GERAL` mostrando a soma de `valor_cobrado` da competência.
- CRUD manual (adicionar família / adicionar beneficiário / lançar valores do mês).
- Visível apenas para admin, RH e financeiro.

## Non-goals

- Importação automática da planilha da operadora.
- Cálculo automático de valores por faixa etária (pra sócios o preço vem da fatura real, não do catálogo).
- Integração com DRE/folha/avulsa da operadora.
- Qualquer abatimento financeiro dentro do sistema.

## Anti-goals (seria falha mesmo se tecnicamente funcionar)

- **Entrar no fluxo da folha** (PJ ou CLT). Qualquer trigger/view/RPC existente de benefícios **não pode olhar** as tabelas novas.
- **Entrar na `vw_dre_despesa_pessoal_ajustada_mensal`** ou em qualquer view de DRE. Sócios são distribuição de lucros, não despesa de pessoal/benefício.
- **Misturar com `colaborador_beneficio` / `dependentes`**. O cadastro aqui é independente, mesmo que o sócio já exista em `colaboradores`.
- Qualquer linha pré-populada com PII real em migration/seed.

## Restrições

- **CLAUDE.md §PII**: nenhum CPF/nome/data de nascimento real em migration, seed, fixture ou commit. Cadastros são feitos pela UI em produção.
- **CLAUDE.md §DRE**: nenhuma query de sócios toca ou é tocada pela `vw_dre_despesa_pessoal_ajustada_mensal`.
- **CLAUDE.md §FLUXO-BANCO**: migration versionada + `mcp apply_migration` + conferência via MCP (colunas, RLS, policies, GRANTs).
- **CLAUDE.md §Performance**: `force-dynamic` na página; nenhum embed pesado só pra contar/somar; `prefetch={false}` nos links.
- **CLAUDE.md §Ortografia**: toda string visível ao usuário em pt-BR com acento correto.
- **Regra transversal B11**: o SQL atual exclui `tipo_contratacao='socio'` do fluxo de benefícios. Isso continua valendo — a nova aba é um universo separado.

## Approaches

**A — Tabelas novas 100% isoladas (`socios_*`), com catálogo de planos como texto livre.** ✅ ESCOLHIDA.
- Preserva B11, zero acoplamento com folha/DRE.
- Simone cai natural como "família sem colaborador" (campo `titular_colaborador_id` nullable).
- Trade-off: duplica cadastro de pessoas que já estão em `colaboradores` (os 3 sócios). Aceito porque o custo é baixo (3 linhas) e deixa o fluxo totalmente auditável.

**B — Reusar `colaboradores` + `colaborador_beneficio` + `dependentes` + flag "fluxo_socios".**
- Mexe nas policies e na regra B11. Simone vira colaborador fantasma. Puxa dívida em todo lugar que consulta benefício. Rejeitada.

**C — Opção A + reuso do catálogo `beneficios` como FK em vez de texto livre.**
- Em tese mais limpo, mas o valor cobrado da fatura real **diverge** do que `beneficio_faixas_preco` calcularia (tem liminar, reajuste, ajustes manuais). Rejeitada porque o preço da fatura é a fonte-verdade — e se amanhã mudar o plano de "SulAmerica 50618-EXECUTIVO" pra um nome que não bate com nenhuma linha do catálogo, trava a UI. Texto livre é mais honesto.

## Schema (decisões travadas na conversa)

Três tabelas novas, todas com `tenant_id`, RLS admin+RH+financeiro, GRANT authenticated, prefixo `socios_`:

### `socios_familias`
Uma linha por grupo (Bruno+família, Fabio+família, Rafael+família, Simone sozinha).

- `id uuid pk`, `tenant_id uuid not null`
- `titular_colaborador_id uuid references colaboradores(id)` — **nullable** (null no caso Simone)
- `titular_nome_externo text` — preenchido quando `titular_colaborador_id` é null
- `inicio_vigencia date not null`, `fim_vigencia date null`, `ativo boolean default true`
- `obs text null`
- `created_at`, `updated_at`, `created_by`, `updated_by`
- Constraint: exatamente um entre `titular_colaborador_id` e `titular_nome_externo` preenchido.

### `socios_beneficiarios`
Uma linha por pessoa coberta (titular + dependentes).

- `id uuid pk`, `tenant_id uuid not null`
- `familia_id uuid references socios_familias(id) on delete restrict`
- `nome text not null`, `cpf text null`, `data_nascimento date not null`
- `parentesco socios_parentesco not null` — enum novo: `titular | conjuge | filho | outro`
- `inicio_vigencia date not null`, `fim_vigencia date null`, `ativo boolean default true`
- `created_at`, `updated_at`, `created_by`, `updated_by`
- Index: `(familia_id)`, `(tenant_id, ativo)`.

### `socios_beneficios_mensais`
Lançamento manual por competência (o que a fatura da operadora traz todo mês).

- `id uuid pk`, `tenant_id uuid not null`
- `beneficiario_id uuid references socios_beneficiarios(id) on delete restrict`
- `competencia date not null` — primeiro-dia-do-mês, check `extract(day from competencia) = 1`
- `plano_nome text not null` — ex: "SulAmerica 50618-EXECUTIVO"
- `premio_base numeric(12,2) not null`, `valor_cobrado numeric(12,2) not null`
- `obs text null`
- `created_at`, `updated_at`, `created_by`, `updated_by`
- Unique: `(beneficiario_id, competencia, plano_nome)`
- Index: `(tenant_id, competencia)`.

## UI

- **Rota:** `/rh/beneficios/socios` (route own, mesmo padrão de `solicitacoes`).
- **Nav:** nova tab "Sócios" entre Fechamentos e Solicitações em `nav-beneficios.tsx`, visível só para admin+rh+financeiro.
- **Layout:**
  - `PageHeader` idêntico (title "Gestão de Benefícios", mesma descrição). Topo com botão "+ Nova família".
  - Nav de tabs (herdando `NavBeneficios`, ativo = "socios").
  - Seletor de competência (mês/ano) à direita, igual ao Quadro.
  - Card `TOTAL GERAL` — valor grande, cor neutra, texto "a abater em `[mês/ano]`".
  - Lista vertical de **cards por família**. Cada card:
    - Header: nome do titular (com badge "Sócio" ou "Externa"), ações (Editar família / Adicionar beneficiário / Inativar).
    - Tabela interna: Nome | CPF | Data Nasc. | Idade | Parentesco | Início Vigência | Prêmio | Valor Cobrado | Ações (editar/lançar valor/remover).
    - Linha final `TOTAL DA FAMÍLIA` com `qtde_pessoas`, soma de `premio_base`, soma de `valor_cobrado`.
  - Formulários em `Drawer`/`Dialog` (padrão shadcn já usado no módulo).
- **Permissão:** admin + RH + financeiro escrevem e leem. Qualquer outro role é redirecionado via `redirect("/home?reason=sem_permissao_rh")`, igual ao resto do módulo.
- **Idade:** calculada on-the-fly no server (`age(data_nascimento, competencia)` em anos), nunca persistida.

## O que fica para o builder

- Nomes exatos dos componentes React e dos arquivos `.tsx` (seguindo o padrão `_components/` do módulo).
- Decisão de Drawer vs Dialog por formulário — seguir o padrão predominante do `_components/`.
- Formato visual das linhas `TOTAL DA FAMÍLIA` (negrito, cor de fundo) — seguir `docs/09-identidade-visual-ui.md` e os cards existentes.
- Validações Zod dos formulários (datas plausíveis, CPF se preenchido valida DV, valores >= 0).
- Audit: usar o padrão de audit já existente do módulo (ver actions de `solicitacoes/actions.ts`).

## Documentação

Ao fim, criar `docs/modulos/rh/16-beneficios-socios.md` com:
- Visão do fluxo paralelo (quem é sócio, por que Simone entra, como se concilia fora do sistema).
- Modelo de dados das 3 tabelas.
- Jornada do RH/Financeiro mês a mês (abrir tab → trocar competência → lançar valores → informar sócios).
- Anti-patterns conhecidos (não tocar `colaborador_beneficio`, não entrar em DRE, não automatizar o abatimento sem revisar ADR 174).

Adicionar nota cruzada em:
- `docs/modulos/rh/15-visao-integrada-do-fluxo.md`: nova seção curta linkando pro 16.
- `docs/decisions/174-beneficios-integracao-folha-e-dre.md`: nota explicando que sócios ficam fora da avulsa da operadora e fora da view de DRE.
