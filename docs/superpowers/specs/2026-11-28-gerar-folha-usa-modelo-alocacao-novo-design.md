# gerar_folha_da_competencia passa a enxergar o modelo multi-pacote de alocação

**Data:** 2026-11-28
**Status:** Aprovado
**Escopo:** Pequena mudança (uma RPC).

## Contexto

O cadastro de colaborador novo salva alocação em `colaboradores_alocacoes_itens` (+ `_itens_regionais`), modelo multi-pacote. Pacote mãe (`colaboradores_alocacoes`) existe mas pode ficar com `empresa_id`/`regional_id`/`usa_rateio_empresa` nulos — a UI usa só pra agrupar vigência.

`gerar_folha_da_competencia` foi feito antes dessa migração. Lê só do modelo antigo (colunas diretas na linha mãe). Colab cujo dado está só no modelo novo cai em `pulados_sem_alocacao` e não ganha linha de folha.

Em Nov/2026, 7 colabs ativos estão nessa situação (Vanessa + 6). Resolvi 7 agora por backfill (cópia dos itens → linha mãe), mas qualquer colab futuro cadastrado pela UI nova reproduz o bug.

Já existe no banco a função `replicar_alocacao_para_folha(folha_id)` que:
- Detecta se o pacote vigente tem itens (modelo novo) ou se cai no modelo antigo (linha mãe preenchida).
- Expande em N linhas de `folhas_pagamento_alocacoes` (empresa × regional × %), compensa arredondamento, soma 100.

`gerar_folha_da_competencia` não a chama hoje — inserta manualmente no modelo antigo.

## Objetivo

`gerar_folha_da_competencia` aceita colabs com alocação em qualquer um dos dois modelos e delega a expansão das linhas de `folhas_pagamento_alocacoes` pra `replicar_alocacao_para_folha`.

## Não-objetivos

- Não tocar em `ressincronizar_salarios_pj` — só mexe em `salario_base`, não em alocações.
- Não mudar schema.
- Não mudar `replicar_alocacao_para_folha` (já cobre os 2 modelos).
- Não deprecar o modelo antigo. Continua válido pra 201 colabs vigentes.
- Não mexer em `folhas_pagamento_alocacoes` já inseridas.

## Decisões

### Filtro de elegibilidade

Colab é considerado "tem alocação" se o pacote vigente (`colaboradores_alocacoes` com `data_fim is null`):
- Tem `empresa_id not null` na linha mãe (modelo antigo), **OU**
- Tem pelo menos um item em `colaboradores_alocacoes_itens` (modelo novo).

Caso nenhum dos dois: vai pra `pulados_sem_alocacao`.

### Check de rateio

O bucket `pulados_sem_rateio` existia pra detectar: colab marcado `usa_rateio_empresa=true` cuja empresa não tem rateio configurado pro ano da competência.

No modelo novo, `usa_rateio_empresa` fica em cada item. Um colab pode ter 2 itens, um com rateio e outro sem. O check passa a ser: **qualquer** item marcado `usa_rateio_empresa=true` cuja empresa não tem rateio pro ano → vai pra `pulados_sem_rateio`.

### Inserção em `folhas_pagamento_alocacoes`

Depois do `insert into folhas_pagamento`, chamar `replicar_alocacao_para_folha(v_folha_id)`. Remove o bloco atual que insere manualmente.

Se `replicar_alocacao_para_folha` retornar 0 (edge case: sem pacote vigente ou pacote sem conteúdo), deletar a linha de `folhas_pagamento` recém-criada e adicionar o colab em `pulados_sem_alocacao`. Esse DELETE é raro porque o filtro de elegibilidade já blinda — só dispara se o pacote mudou entre a seleção e o INSERT (concorrência mínima).

### Audit

Nenhum. Função não emite audit hoje; não vou adicionar.

### Pro-rata

Mantém. A lógica de `dias_pagos = dias_trabalhados - dias_ferias` continua intacta.

## Arquivo afetado

- `supabase/migrations/YYYYMMDDHHMMSS_gerar_folha_le_modelo_alocacao_novo.sql` — CREATE OR REPLACE de `gerar_folha_da_competencia`.

## Verificação

- Rodar `gerar_folha_da_competencia` pra tenant+competência onde já existe folha → retorno `criadas=0` + `ja_existiam=N` (idempotência preservada).
- Simular colab só com modelo novo (sem linha mãe preenchida) numa competência limpa → cria linha com pro-rata correto + N `folhas_pagamento_alocacoes` com soma 100.
- Colab só modelo antigo → cria igual antes (sem regressão).

## Fora do escopo

- Migrar os 201 colabs do modelo antigo pro novo (projeto separado).
- Enxugar colunas antigas de `colaboradores_alocacoes` (depende do item acima).
