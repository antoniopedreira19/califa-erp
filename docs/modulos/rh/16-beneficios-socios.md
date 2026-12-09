# 16 — Benefícios dos Sócios (fluxo paralelo)

> **Última atualização:** 2026-12-09
> **Propósito:** visualização do custo dos benefícios (planos de saúde, dental)
> dos sócios da agência e seus familiares, incluindo parentes **não-colaboradores**
> cobertos pelo plano. Este fluxo é **paralelo** ao de benefícios da folha
> (documentado em [50-beneficios.md](50-beneficios.md)): **read-only, sem CRUD
> pelo app**, e nunca integra com folha, DRE ou avulsa automática da operadora.

**Rota:** `/rh/beneficios` → aba **Sócios** → `/rh/beneficios/socios`.
**Spec de design:** [docs/superpowers/specs/2026-12-09-beneficios-socios-design.md](../../superpowers/specs/2026-12-09-beneficios-socios-design.md)
**Plan de implementação:** [docs/superpowers/plans/2026-12-09-beneficios-socios.md](../../superpowers/plans/2026-12-09-beneficios-socios.md)

---

## Por que existe

A fatura mensal da SulAmérica inclui as famílias dos sócios misturadas com as dos colaboradores PJ/CLT. Até agora esse controle era 100% fora do ERP. Precisávamos de um lugar no sistema pra **visualizar**:

1. A composição de cada família (titular + dependentes), incluindo quem não é colaborador.
2. O valor efetivamente cobrado por pessoa.
3. O total por família e geral — o número a **abater** do que o sócio recebe mensalmente, operação feita **fora do sistema**.

A regra transversal **B11** (sócios excluídos do fluxo de Benefícios da folha) continua valendo — este módulo nasce já respeitando B11; não altera nada no `colaborador_beneficio` nem no cálculo da folha.

---

## Como os dados entram

**Sem CRUD pelo app.** A página só exibe o que está no banco. Os dados são inseridos e atualizados diretamente via MCP/SQL pela equipe técnica, a partir da planilha mensal da operadora.

Script padrão de atualização (ajustar nomes/CPFs/valores conforme a planilha do mês):
```sql
-- 1) Família nova (titular é um colaborador sócio)
insert into socios_familias (tenant_id, titular_colaborador_id, inicio_vigencia, ativo)
values ('<tenant_id>', '<colaborador_id>', '<yyyy-mm-dd>', true);

-- 2) Família externa (titular não-colaborador)
insert into socios_familias (tenant_id, titular_nome_externo, inicio_vigencia, ativo)
values ('<tenant_id>', 'Nome do Titular', '<yyyy-mm-dd>', true);

-- 3) Beneficiários com valores
insert into socios_beneficiarios
  (tenant_id, familia_id, nome, cpf, data_nascimento, parentesco,
   inicio_vigencia, ativo, plano_nome, premio_base, valor_cobrado)
values
  ('<tenant_id>', '<familia_id>', 'NOME COMPLETO', '<cpf-11-digitos>',
   '<yyyy-mm-dd>', 'titular|conjuge|filho|outro',
   '<yyyy-mm-dd>', true, 'SulAmerica 50618-EXECUTIVO', 1975.32, 2022.33);
```

Pra atualizar um valor: `update socios_beneficiarios set valor_cobrado=... where id=...`.

Decisão de design: CRUD pelo app foi considerado mas **removido** porque a frequência de mudança é mensal, as entradas são poucas (4 famílias hoje), e a planilha da operadora continua sendo a fonte-verdade. Rola risco baixo de divergência fazendo via SQL vs via UI; e a UI de edição exporia PII sem necessidade. Se a frequência aumentar, reintroduz.

---

## Quem é sócio hoje

Pela política atual, três colaboradores com `tipo_contratacao='socio'` (e um deles cadastrado como `pj`, mas presente na apólice — a FK `titular_colaborador_id` aceita qualquer tipo). Mais um caso externo: um familiar **não-colaborador** coberto pelo plano, entra como família com `titular_colaborador_id` nulo e `titular_nome_externo` preenchido.

Os nomes reais vivem **só no banco**, nunca no repo (regra transversal anti-PII do CLAUDE.md).

---

## Modelo de dados

Duas tabelas em uso + uma ociosa (reservada pra tracking mensal futuro):

### `socios_familias`
Um registro por grupo. Contém o titular (colaborador **ou** nome externo — check XOR) e o período de vigência.

| Coluna | Tipo | Nota |
|---|---|---|
| `id` | uuid pk | |
| `tenant_id` | uuid | |
| `titular_colaborador_id` | uuid null | FK → `colaboradores`. Null quando a família é externa. |
| `titular_nome_externo` | text null | Null quando o titular é colaborador. Check XOR. |
| `inicio_vigencia`, `fim_vigencia`, `ativo` | | |

### `socios_beneficiarios`
Uma linha por pessoa coberta — **com os valores do plano direto na linha** (snapshot).

| Coluna | Tipo | Nota |
|---|---|---|
| `id` | uuid pk | |
| `tenant_id`, `familia_id` | uuid | |
| `nome`, `cpf`, `data_nascimento`, `parentesco` | | |
| `inicio_vigencia`, `fim_vigencia`, `ativo` | | |
| `plano_nome` | text null | Ex: "SulAmerica 50618-EXECUTIVO" |
| `premio_base` | numeric(12,2) null | Valor base. |
| `valor_cobrado` | numeric(12,2) null | Valor efetivo faturado. **É o número que vira o total a abater.** |

### `socios_beneficios_mensais` *(ociosa)*
Tabela criada no primeiro design (tracking mês a mês) mas **não usada**. Fica reservada caso a frequência de atualização aumente e valha trackear por competência. Nenhuma query do app a consulta.

Migrations:
- Base + tabelas: [`20261209800001_socios_beneficios_tabelas.sql`](../../../supabase/migrations/20261209800001_socios_beneficios_tabelas.sql)
- Valores direto no beneficiário: [`20261209900001_socios_beneficiarios_valor_direto.sql`](../../../supabase/migrations/20261209900001_socios_beneficiarios_valor_direto.sql)

---

## Permissão

Visível para **administrador + rh + financeiro**. Outros roles tomam `redirect("/home?reason=sem_permissao_rh")`. RLS do banco faz a mesma amarração; SELECT aberto pros 3 papéis, INSERT/UPDATE/DELETE também (mas o app não expõe).

---

## Regras invariantes

- **Sócio continua excluído do fluxo principal.** O SQL de benefícios da folha (regra B11) filtra `tipo_contratacao != 'socio'`. Esse filtro não muda. O sócio pode existir em `colaboradores` **e** em `socios_familias` ao mesmo tempo — universos separados.
- **Zero entrada em DRE/folha/avulsa.** Nenhuma query de sócios toca ou é tocada por `vw_dre_despesa_pessoal_ajustada_mensal`, `colaborador_beneficio`, `dependentes`, `contas_avulsas`, `folhas_pagamento`.
- **Famílias externas**: `titular_colaborador_id` null, `titular_nome_externo` preenchido. O check XOR do banco garante que não é possível preencher os dois nem deixar os dois nulos.

---

## Anti-patterns conhecidos

- **"Vou reusar `colaborador_beneficio` pra sócios."** Não. Quebra B11, puxa dívida pra todo lugar que consulta benefício.
- **"Vou lançar o valor dos sócios como avulsa da operadora pra bater o DRE."** Não — sócios são distribuição/retirada, não despesa com pessoal. Ver ADR 174 §7.
- **"Vou puxar `socios_beneficiarios` numa view de DRE."** Não.
- **"Vou reintroduzir CRUD pela UI pra agilizar."** Avalie antes se a frequência de mudança justifica — hoje (4 famílias, mudança mensal) **não** justifica o custo de expor PII em dialogs de edição.

---

## Mapa de arquivos

### Banco
- `supabase/migrations/20261209800001_socios_beneficios_tabelas.sql`
- `supabase/migrations/20261209900001_socios_beneficiarios_valor_direto.sql`

### Lib
- `lib/types.ts` — tipos `SociosParentesco`, `SociosFamilia`, `SociosBeneficiario`, `SociosBeneficiarioComLancamentos`, `SociosFamiliaComBeneficiarios`.
- `lib/queries/socios-beneficios.ts` — `listarFamiliasComBeneficiarios`, `somaValorCobrado`.

### UI
- `app/(app)/rh/beneficios/socios/page.tsx` — server component, guard de role.
- `app/(app)/rh/beneficios/socios/_components/`
  - `card-total-geral.tsx` — card "Total a abater (mensal)".
  - `card-familia.tsx` — tabela por família, linha "TOTAL DA FAMÍLIA".

### Nav
- `app/(app)/rh/beneficios/_components/nav-beneficios.tsx` — tab "Sócios".

---

## Relação com docs vizinhos

- [15-visao-integrada-do-fluxo.md](15-visao-integrada-do-fluxo.md) — menciona esta aba.
- [50-beneficios.md](50-beneficios.md) + [54-beneficios-integracao-folha.md](54-beneficios-integracao-folha.md) — fluxo **principal** (CLT/PJ), que este módulo não afeta.
- [docs/decisions/174-beneficios-integracao-folha-e-dre.md](../../decisions/174-beneficios-integracao-folha-e-dre.md) — ADR da integração CLT/PJ↔DRE, com §7 esclarecendo que sócios ficam fora.
