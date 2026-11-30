# Benefícios: desconto na folha por regime do colaborador

**Data:** 2026-11-30
**Status:** Design proposto (short)
**Escopo:** Introduzir regra "onde descontam os benefícios de cada colaborador" (PJ, CLT ou split titular-CLT/deps-PJ). Hoje o sistema desconta sempre na linha PJ, inflando o líquido Recibo dos híbridos que já são descontados pela contabilidade no CLT.

## Intenção e porquê

O RH tem 3 regimes de desconto na realidade operacional:

1. **PJ puro** (`tipo_contratacao` ∈ `pj`, `mei`): sistema desconta na linha PJ. Comportamento atual.
2. **CLT puro** (`tipo_contratacao` = `clt`): contabilidade já desconta no arquivo CLT. Sistema não toca. Inofensivo hoje porque não existe linha PJ pra ele.
3. **Híbrido** (`tipo_contratacao` = `clt_recibo`): contabilidade desconta tudo no CLT. Sistema **não deveria** descontar na linha Recibo, mas descontou — caso Luis Felipe aparecendo com −R$ 331,80 que não devia existir.
4. **Exceção — split titular/deps**: um único colaborador tem titular descontado CLT e dependentes descontados PJ/Recibo. Caso canônico: Matthias Jodicke (nos 2 tenants reais).

Precisamos codificar essa decisão no banco pra que o `aplicar_fechamento_beneficios` respeite o regime real por pessoa.

## Objetivos

- Luis Felipe e demais `clt_recibo` normais param de receber desconto na linha PJ.
- Matthias continua recebendo desconto na linha PJ **só da parte de dependentes**.
- PJ puros e CLT puros continuam exatamente como hoje.
- O snapshot de benefícios (`beneficio_fechamento_linha`) continua guardando valores cheios — ele representa o que a empresa deve à operadora, não o que desce pra folha PJ. Reconciliação com fatura real segue 1:1.
- Preview do modal "Enviar PJ" mostra o valor real que vai descontar (não o cheio).

## Não-objetivos

- Não mudar a avulsa da operadora. Fatura SulAmérica/Bradesco segue cheia.
- Não dividir o split por benefício (um mesmo colaborador tem a mesma regra pra todos os benefícios dele). Se surgir contra-exemplo, migramos pro modelo B (abordagem considerada abaixo).
- Não mudar a UI de cadastro do vínculo `colaborador_beneficio` no `/rh/beneficios`. A regra vive no colaborador, não no vínculo.
- Não mexer em folhas passadas já enviadas ao financeiro.

## Anti-objetivos

- **Criar uma segunda linha `origem='clt'` no sistema pra "rebater" o desconto da contabilidade.** O arquivo CLT já chega líquido; inventar lançamento negativo pra bater valor com o PJ complica a conciliação sem beneficio.
- **Permitir mudar `beneficios_descontam_em` numa competência já aplicada.** Mudanças só valem da próxima competência em diante.

## Abordagens consideradas

### A. Flag por colaborador (recomendada)

Nova coluna em `public.colaboradores`:
```
beneficios_descontam_em public.beneficios_descontam_em not null default 'pj'
```
com enum `{ pj, clt, split_titular_clt_deps_pj }`. RPC `aplicar_fechamento_beneficios` passa a filtrar/decompor o desconto por colaborador.

- **Prós:** 1 campo novo, cobre os 3 casos reais com um enum de 3 valores, cadastro simples (um select na ficha do colaborador).
- **Contras:** se amanhã o cliente quiser um split por benefício (SulAmérica CLT, Bradesco PJ no mesmo colab), migra pro B.

### B. Flags por vínculo colab × benefício

Duas colunas em `public.colaborador_beneficio`: `desconta_titular_em` + `desconta_dependentes_em` (enum `{clt, pj}` cada).

- **Prós:** cobre qualquer combinação futura.
- **Contras:** 2 colunas, mais lógica de default (inferido do colaborador no insert), UI com mais campos. Resolve problema que ninguém tem hoje.

### Escolha: A

Confirmado pelo usuário em 2026-11-30 — a regra é sempre uniforme por pessoa. Se mudar, migra pro B depois.

## Design

### 1. Enum e coluna nova

Migration aditiva `20261130XXXXXX_beneficios_desconto_por_regime.sql`:

```sql
create type public.beneficios_descontam_em as enum (
  'pj',                            -- desconta valor_colaborador cheio na linha PJ
  'clt',                           -- nao desconta nada na linha PJ (contabilidade ja fez no CLT)
  'split_titular_clt_deps_pj'      -- desconta so a parte dos dependentes na linha PJ
);

alter table public.colaboradores
  add column beneficios_descontam_em public.beneficios_descontam_em
    not null default 'pj';
```

### 2. Backfill por tipo_contratacao

Mesma migration, dentro da `begin`:

```sql
update public.colaboradores
   set beneficios_descontam_em = 'pj'
 where tipo_contratacao in ('pj', 'mei', 'socio', 'estagio');

update public.colaboradores
   set beneficios_descontam_em = 'clt'
 where tipo_contratacao in ('clt', 'clt_recibo');

-- Excecao: ids do colaborador com split titular-CLT / dependentes-PJ (caso
-- unico validado em 2026-11-30). Um id por tenant real.
update public.colaboradores
   set beneficios_descontam_em = 'split_titular_clt_deps_pj'
 where id in (
   'ae4bee30-cd10-4f1d-a6cf-8f07ab09c1ff',
   '95803b5e-cbdc-43ad-8d77-bce1cb04dc77'
 );
```

Não citar nome no SQL (regra PII do CLAUDE.md). Ids identificam sem expor.

Trade-off aqui: `clt_recibo` pega `'clt'` por default. Isso cobre o caso geral (como Luis Felipe). O único clt_recibo com split é Matthias, tratado pelo `UPDATE` específico logo em seguida — a ordem do backfill garante que o `UPDATE` do split sobrescreva o `'clt'` que ele acabou de receber.

`socio` e `estagio` caem em `'pj'` como default conservador (sócios recebem via PJ; estágios não têm benefícios no catálogo atual — inofensivo). Se aparecer contra-exemplo, ajuste manual.

### 3. RPC aplicar_fechamento_beneficios — nova decomposição

O UPDATE que hoje desconta `valor_colaborador` cheio passa a calcular por colaborador o valor efetivo pra descontar:

```sql
with desc_por_col as (
  select
    l.colaborador_id,
    c.beneficios_descontam_em,
    sum(
      case c.beneficios_descontam_em
        when 'pj'  then l.valor_colaborador
        when 'clt' then 0
        when 'split_titular_clt_deps_pj' then
          -- parte dos dependentes dentro do valor_colaborador,
          -- proporcional ao valor_integral (seguro quando modo_custeio=integral_empresa
          -- porque valor_colaborador=0 e a conta resulta em 0)
          case when l.valor_integral > 0
               then l.valor_colaborador * (l.valor_dependentes_total / l.valor_integral)
               else 0
          end
      end
    ) as desc_total
  from public.beneficio_fechamento_linha l
  join public.colaboradores c on c.id = l.colaborador_id
  where l.fechamento_id = v_fechamento_id
  group by l.colaborador_id, c.beneficios_descontam_em
)
update public.folhas_pagamento fp
   set salario_base = fp.salario_base - d.desc_total,
       desconto_beneficios = d.desc_total
  from desc_por_col d
 where fp.tenant_id = p_tenant_id
   and fp.colaborador_id = d.colaborador_id
   and fp.competencia_ano = p_ano
   and fp.competencia_mes = p_mes
   and fp.tipo = 'salario'
   and fp.origem = 'california'
   and d.desc_total > 0;
```

O `and d.desc_total > 0` no WHERE é essencial: senão os `clt` entram no UPDATE com `desc_total=0` e `desconto_beneficios=0`, igual estava — mas desperdiça IO e já funciona "por acidente". Explicitar.

**`desaplicar_fechamento_beneficios`** não precisa mudar: ela reverte lendo `desconto_beneficios` da linha (`salario_base + desconto_beneficios`), e como `desconto_beneficios` passa a refletir o valor realmente descontado (0 pros CLT, parcial pro split), a reversão continua correta linha a linha.

### 4. Preview do modal "Enviar PJ"

`previsualizarAplicacao(tenant, ano, mes)` em `lib/beneficios/calcular-preview.ts` (ou o helper equivalente) aplica a mesma lógica de decomposição por colaborador quando soma o total de desconto previsto. Hoje o preview soma `valor_colaborador` cheio — passa a somar a mesma expressão do UPDATE.

Efeito prático: o "−R$ 54.200 benefícios" do modal cai pra algo tipo "−R$ 30.000" (valor real que vai descontar na folha PJ), e Luis Felipe não contribui mais.

### 5. UI opcional (fora do escopo desta entrega)

Não entra agora: select na edição do colaborador pra mudar `beneficios_descontam_em`. Fica como ajuste manual via banco se precisar antes de ter UI. A próxima mudança desse tipo (adicionar UI) é independente desta — aditiva sobre o campo que a gente cria.

### 6. Tipos (lib/types.ts)

Adicionar:
```ts
export type BeneficiosDescontamEm = 'pj' | 'clt' | 'split_titular_clt_deps_pj';
```
e incluir `beneficios_descontam_em: BeneficiosDescontamEm` no tipo `Colaborador`.

## O que o builder resolve sozinho

- Nome exato do arquivo da migration (prefixo numérico próximo do agora).
- `grant execute` já herdado pelas RPCs existentes (CREATE OR REPLACE preserva).
- Testes: validar na mão via MCP aplicando o fechamento de uma competência de teste, vendo o `desconto_beneficios` por colaborador, sem acrescentar teste automatizado novo (fase 3 beneficios não tem suite dedicada).

## Reaplicar fechamento de nov/2026 na California prod

Novembro/2026 da Agência California (`d2a02c10`) tem fechamento ativo + 171 linhas PJ em **rascunho** com desconto calculado pela regra velha (Luis Felipe −R$ 331,80 errado; Matthias −R$ 2.403,25 cheio). Como as linhas estão em rascunho, basta desaplicar + reaplicar depois da migration:

1. Via UI `/rh/folhas/2026-11`, clicar "Desaplicar benefícios desta competência" (card Folha PJ) **na Agência California**.
2. Clicar "Atualizar folha PJ" (opcional, só garante que nada mudou).
3. Clicar "Enviar PJ" — a RPC aplicar nova regra automaticamente → linhas PJ voltam com desconto certo (Luis Felipe = 0, Matthias = só proporção dos 3 deps × 2 benefícios).
4. Depois disso, enviar PJ ao financeiro normalmente.

Alternativa sem passar pelo fluxo de envio: rodar `desaplicar_fechamento_beneficios(id)` + `aplicar_fechamento_beneficios(tenant, 2026, 11)` direto via MCP após a migration. Resultado idêntico, sem gerar avulsa nova (precisa chamar `gerar_avulsas_fechamento_beneficios` separado se quiser).

California Sandbox (`db9278e5`) fica como está — é clone, nov/2026 lá é descartável.

## Verificação pós-aplicação

- [ ] Backfill: `select beneficios_descontam_em, count(*) from colaboradores group by 1` bate com a distribuição esperada (pj + socio + estagio + mei = 'pj'; clt + clt_recibo - 2 matthias = 'clt'; 2 = 'split_titular_clt_deps_pj').
- [ ] Simular `fn_beneficios_calcular_fechamento` numa competência de teste e validar manualmente a conta do split pra Matthias com ambos os benefícios.
- [ ] Desaplicar + reaplicar fechamento 2026-11 da California prod → `desconto_beneficios` de Luis Felipe = 0; desconto do Matthias = só proporção dos 3 dependentes nos dois benefícios; todos os `clt_recibo` normais = 0; PJs puros iguais ao que eram.
- [ ] Preview do modal mostra valor reduzido coerente com a nova soma.
- [ ] `tsc`, `lint`, `build` limpos.

## Arquivos afetados

**Novo:**
- `supabase/migrations/20261130XXXXXX_beneficios_desconto_por_regime.sql`

**Modificado:**
- `lib/types.ts` — tipo `BeneficiosDescontamEm`, campo no `Colaborador`.
- `lib/beneficios/calcular-preview.ts` — aplica decomposição ao somar total do preview.

**RPC alterada no banco (via migration):**
- `public.aplicar_fechamento_beneficios(uuid, int, int)` — UPDATE decompõe por colaborador.

Nada mais no front muda.
