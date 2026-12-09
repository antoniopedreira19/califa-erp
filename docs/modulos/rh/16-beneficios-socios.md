# 16 — Benefícios dos Sócios (fluxo paralelo)

> **Última atualização:** 2026-12-09
> **Propósito:** controle gerencial dos benefícios (planos de saúde, dental)
> dos sócios da agência e seus familiares, incluindo parentes **não-colaboradores**
> cobertos pelo plano. Este fluxo é **paralelo** ao de benefícios da folha
> (documentado em [50-beneficios.md](50-beneficios.md)): manual, read-only
> operacional, e nunca integra com folha, DRE ou avulsa automática da operadora.

**Rota:** `/rh/beneficios` → aba **Sócios** → `/rh/beneficios/socios`.
**Spec de design:** [docs/superpowers/specs/2026-12-09-beneficios-socios-design.md](../../superpowers/specs/2026-12-09-beneficios-socios-design.md)
**Plan de implementação:** [docs/superpowers/plans/2026-12-09-beneficios-socios.md](../../superpowers/plans/2026-12-09-beneficios-socios.md)

---

## Por que existe

A fatura mensal da SulAmérica (e similares) inclui as famílias dos sócios misturadas com as dos colaboradores PJ/CLT. Até agora esse controle era 100% fora do ERP — a California só sabia o que cada operadora cobrava a mais. Precisávamos de um lugar no sistema para:

1. Guardar a composição de cada família (titular + dependentes), incluindo quem **não é colaborador** (ex: parente que entra como dependente num plano familiar).
2. Lançar o valor efetivamente cobrado por pessoa em cada competência.
3. Somar por família e geral, pro RH/Financeiro ter o número macro a **abater** do que o sócio recebe mensalmente, operação feita **fora do sistema**.

A regra transversal **B11** (sócios excluídos do fluxo de Benefícios da folha) **continua valendo** — este módulo nasce já respeitando B11; ele não altera nada no `colaborador_beneficio` nem no cálculo da folha.

---

## Quem é sócio hoje

Os sócios operacionais são **três colaboradores** cadastrados com `tipo_contratacao='socio'` — os três têm família coberta pelo plano (titular + cônjuge + filhos). Além deles, existe **um caso externo**: uma pessoa que **não é colaboradora**, mas é parente de sócio e está coberta pelo plano. Entra como família separada, com `titular_colaborador_id` nulo e `titular_nome_externo` preenchido.

Os nomes e composições reais são operacionais — o sistema guarda só o id; a página mostra o que foi cadastrado pela UI, e este documento não lista nomes (regra transversal anti-PII do CLAUDE.md).

---

## Modelo de dados

Três tabelas novas, todas com `tenant_id`, RLS habilitada, GRANT `authenticated` com nada pra `anon`, prefixo `socios_`:

### `socios_familias`
Um registro por grupo. Contém o titular (que pode ser um colaborador sócio **ou** um nome externo — regra XOR) e o período de vigência.

| Coluna | Tipo | Nota |
|---|---|---|
| `id` | uuid pk | |
| `tenant_id` | uuid | |
| `titular_colaborador_id` | uuid null | FK → `colaboradores`. Null quando a família é externa. |
| `titular_nome_externo` | text null | Null quando o titular é colaborador. Check XOR com o acima. |
| `inicio_vigencia`, `fim_vigencia`, `ativo` | | |
| `obs` | text | Livre. |
| audit | `created_by`, `updated_by`, `created_at`, `updated_at` | |

### `socios_beneficiarios`
Uma linha por pessoa coberta (titular + cônjuge + filhos + outros).

| Coluna | Tipo | Nota |
|---|---|---|
| `id` | uuid pk | |
| `tenant_id` | uuid | |
| `familia_id` | uuid | FK → `socios_familias` on delete restrict |
| `nome` | text | |
| `cpf` | text null | Opcional. Validado como DV se preenchido (app). |
| `data_nascimento` | date | Idade calculada no server, não persistida. |
| `parentesco` | `socios_parentesco` | enum: `titular \| conjuge \| filho \| outro` |
| `inicio_vigencia`, `fim_vigencia`, `ativo` | | |

### `socios_beneficios_mensais`
O coração do módulo — lançamento manual por competência.

| Coluna | Tipo | Nota |
|---|---|---|
| `id` | uuid pk | |
| `tenant_id` | uuid | |
| `beneficiario_id` | uuid | FK → `socios_beneficiarios` on delete restrict |
| `competencia` | date | **Primeiro dia do mês** (check constraint). |
| `plano_nome` | text | **Livre**. Ex: "SulAmerica 50618-EXECUTIVO". |
| `premio_base` | numeric(12,2) | Valor base do plano. |
| `valor_cobrado` | numeric(12,2) | Valor efetivamente cobrado (com liminar/reajuste). **É o número que vira o total a abater.** |
| `obs` | text | |

**Unique:** `(beneficiario_id, competencia, plano_nome)`.
**Checks:** `premio_base >= 0`, `valor_cobrado >= 0`.

Migration: [`supabase/migrations/20261209800001_socios_beneficios_tabelas.sql`](../../../supabase/migrations/20261209800001_socios_beneficios_tabelas.sql).

---

## Por que `plano_nome` é texto livre e não FK

Foi tentação óbvia reaproveitar o catálogo `beneficios` como FK. Rejeitado por três motivos:

1. O **valor cobrado da fatura real diverge** dos preços tabelados em `beneficio_faixas_preco` (liminares, reajustes, ajustes manuais da operadora).
2. Amarrar FK ao catálogo **trava a UI** se amanhã a operadora mandar um plano novo ou renomear o atual.
3. O propósito do catálogo é alimentar o cálculo automático PJ/CLT — aqui tudo é manual. Juntar os dois mistura domínios.

A ponte (se um dia virar relevante) é um autocomplete no form que sugere nomes do catálogo, mantendo o campo livre.

---

## Jornada mês a mês (RH/Financeiro)

1. Fatura da SulAmérica chega.
2. RH/Financeiro abre `/rh/beneficios/socios`, troca o seletor de competência pro mês certo.
3. Para cada beneficiário já cadastrado, clica no ícone de recibo e lança `premio_base` + `valor_cobrado` da fatura.
4. Se tiver família/beneficiário novo na fatura, cadastra pelos botões "Nova família" / "Adicionar beneficiário".
5. Conferência: `TOTAL DA FAMÍLIA` e `TOTAL GERAL` devem bater com os totais da planilha da operadora.
6. **Comunica o valor a abater** pros sócios, fora do sistema (planilha, e-mail, conversa direta, do jeito que já era).

O sistema **não gera** título, avulsa ou lançamento financeiro — a conciliação é 100% externa.

---

## Permissão

Visível/editável por **administrador + rh + financeiro**. Outros roles tomam `redirect("/home?reason=sem_permissao_rh")` ao tentar `/rh/beneficios/socios`.

RLS do banco faz a mesma amarração — admin+rh+financeiro têm SELECT/INSERT/UPDATE em todas; DELETE em família/beneficiário só admin; DELETE em lançamento mensal é aberto pros três (lançamento é operacional e refeito).

---

## Regras invariantes (não quebrar)

- **Sócio continua excluído do fluxo principal.** O SQL de benefícios da folha (regra B11, migration `20261006100001`) filtra `tipo_contratacao != 'socio'`. Esse filtro **não muda** por causa deste módulo. O sócio pode existir em `colaboradores` **e** em `socios_familias` ao mesmo tempo — são universos separados.
- **Zero entrada em DRE/folha/avulsa.** Nenhuma query de sócios toca ou é tocada por `vw_dre_despesa_pessoal_ajustada_mensal`, `colaborador_beneficio`, `dependentes`, `contas_avulsas`, `folhas_pagamento`.
- **Famílias externas** (titular não-colaborador): `titular_colaborador_id` é null, `titular_nome_externo` preenchido. O check XOR do banco garante que não é possível preencher os dois nem deixar os dois nulos.
- **Lançamento mensal é único por `(beneficiario_id, competencia, plano_nome)`.** A UI faz upsert explícito; tentar inserir duplicata retorna erro do banco.
- **`competencia` é sempre o primeiro dia do mês.** Check constraint `extract(day from competencia) = 1`.

---

## Anti-patterns conhecidos

- **"Vou reusar `colaborador_beneficio` pra sócios, assim consigo o cálculo automático."** Não. Quebra B11, puxa dívida pra todo lugar que consulta benefício, e o valor cobrado real diverge do calculado. Mantenha tudo isolado.
- **"Vou lançar o valor dos sócios como avulsa da operadora pra bater o DRE."** Não. Infla a conta de Benefícios em ~R$ 5-6 mil/mês e subavalia Pessoal no mesmo valor (mesmo padrão que a regra transversal da DRE já descreve pros CLT). Sócios **não** entram nessa integração — eles são distribuição/retirada, não despesa com pessoal.
- **"Vou puxar `socios_beneficios_mensais` numa view de DRE."** Não. Se um dia precisar refletir isso contabilmente, é no fluxo de pró-labore/distribuição, não via benefício.
- **"Vou importar a planilha da operadora direto pras tabelas."** Não sem tela de revisão. O MVP é manual proposital — importação cega ressuscitaria beneficiários inativos, perderia parentescos, e misturaria competências. Automatizar isso é feature futura.

---

## Mapa de arquivos

### Banco
- `supabase/migrations/20261209800001_socios_beneficios_tabelas.sql`

### Lib
- `lib/types.ts` — tipos `SociosParentesco`, `SociosFamilia`, `SociosBeneficiario`, `SociosBeneficioMensal`, `SociosBeneficiarioComLancamentos`, `SociosFamiliaComBeneficiarios`.
- `lib/queries/socios-beneficios.ts` — `listarFamiliasComBeneficiarios`, `somaValorCobradoCompetencia`, `listarSociosDisponiveis`.
- `lib/auth/audit.ts` — 9 eventos `socios_*` adicionados ao enum `AuditAction`.

### UI
- `app/(app)/rh/beneficios/socios/page.tsx` — server component, guard de role, Promise.all nas queries.
- `app/(app)/rh/beneficios/socios/actions.ts` — 9 server actions (CRUD completo).
- `app/(app)/rh/beneficios/socios/_components/`
  - `card-total-geral.tsx` — card grande "Total a abater em MES/ANO".
  - `card-familia.tsx` — tabela por família (table-fixed + colgroup), linha "TOTAL DA FAMÍLIA".
  - `seletor-competencia.tsx` — Select mês/ano reescrevendo searchParams.
  - `botao-nova-familia.tsx`, `botao-novo-beneficiario.tsx` — triggers dos dialogs.
  - `acoes-familia.tsx`, `acoes-beneficiario.tsx` — ícones de editar/inativar/lançar.
  - `dialog-familia.tsx`, `dialog-beneficiario.tsx`, `dialog-lancamento.tsx` — forms RHF-less (useState + startTransition, padrão do módulo).

### Nav
- `app/(app)/rh/beneficios/_components/nav-beneficios.tsx` — enum `TabBeneficios` estendido com `"socios"`, prop `podeVerSocios` default true.

---

## Relação com docs vizinhos

- [15-visao-integrada-do-fluxo.md](15-visao-integrada-do-fluxo.md) — menciona esta aba na seção de regimes.
- [50-beneficios.md](50-beneficios.md) + [54-beneficios-integracao-folha.md](54-beneficios-integracao-folha.md) — fluxo **principal** (CLT/PJ), que este módulo **não** afeta.
- [docs/decisions/174-beneficios-integracao-folha-e-dre.md](../../decisions/174-beneficios-integracao-folha-e-dre.md) — ADR da integração CLT/PJ↔DRE, com nota explícita de que sócios ficam fora.
