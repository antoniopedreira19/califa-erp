# Títulos de folha tipados em Contas a Pagar

**Data:** 2026-12-14
**Autor:** Antonio
**Status:** Aprovado para plano

## Por que

Hoje, todo título com `folha_id` em `/financeiro/contas-a-pagar` desce com **um único badge rosa `FOLHA`** e uma descrição no padrão `Folha {MM/AAAA} · {nome} · {nome do subtipo}`. Isso vale pra salário mensal, 1ª e 2ª parcela de 13°, férias (gozo), abono, e rescisão — todos indistinguíveis na lista. Só o **adiantamento de 13°** tem texto próprio (`13° Adiantamento · {nome} · {data}`), decidido caso a caso quando a competência da folha não ajudava a identificar.

Resultado prático pro financeiro:
- Rescisão (valor alto, data crítica) aparece como "Folha 12/2026 · Nome · Serviços de Terceiros (PJ)" na lista — indistinguível de um salário mensal.
- Abono de férias precisou de **migration manual** (`20261209700001_corrige_descricao_titulo_abono_av00704.sql`) pra ganhar texto próprio.
- A **mesma página** (`/financeiro/contas-a-pagar`) tem **dois dialetos convivendo**: a lista de Títulos usa o badge rosa `FOLHA` pra tudo, e a aba People usa seus próprios badges azuis categorizados por tipo de folha. O financeiro troca de aba e vê rótulos diferentes pro mesmo título.

A proposta dá **cinco badges tipados** no lugar do `FOLHA` único, e **reescreve a descrição** por categoria, unificando o vocabulário nas duas abas da mesma página.

## Metas

- Substituir o badge `FOLHA` por **5 badges tipados** (`SALÁRIO`, `13°`, `FÉRIAS`, `ABONO`, `RESCISÃO`) nas duas abas da página `/financeiro/contas-a-pagar` (lista de Títulos + aba People) e, por tabela, na aba Títulos da Conciliação, que usa a mesma função `linhaAPagar`.
- Reescrever a descrição gravada em `contas_avulsas.descricao` em todas as origens de folha, com vocabulário consistente e informação útil pra identificação sem abrir drawer.
- Fazer **backfill dos títulos em aberto** (status != pago, != cancelada), registrando cada mudança em `contas_avulsas_historico`.
- Deixar a regra de descrição em uma **função pura testada**, moradora de `lib/financeiro/retencao-da-folha.ts` (vizinha de `subtipoCodigoParaContratacao` e `dataDePagamentoDaFolha`, que já seguem o mesmo padrão).

## Não-metas

- Mudar o modelo de dados do título (`contas_avulsas`) pra materializar tipo/subcategoria da folha. O tipo é lido via join em `folhas_pagamento` nas queries de títulos — custo trivial, evita desnormalização.
- Mexer na descrição de títulos já pagos ou cancelados. Backfill é só em aberto.
- Reescrever o padrão de títulos de outras origens (PPs, avulso, recorrência, desembolso).
- Trocar paleta global do sistema. Adicionamos **um tom novo** (`indigo`) ao mapeamento existente em `TOM_DA_ETIQUETA`.
- Reescrita de views externas (`vw_people_*`, `vw_a_pagar`): esta rodada não depende delas pra descrição/badge — tipo da folha é lido no servidor via embed PostgREST.
- Internationalização/i18n: strings em pt-BR direto, como o resto do projeto.

## Anti-metas

- **Nunca reusar `azul` ou `âmbar` pros badges novos** — colidem com `RECORRÊNCIA` e `DESEMBOLSO` na mesma lista.
- **Nunca gerar duas descrições pro mesmo título em contextos diferentes**: a descrição é gravada uma vez em `contas_avulsas.descricao` (fonte-verdade) e lida crua em toda tela (Títulos a Pagar, Conciliação, People, exportação XLSX, CNAB, drawer de baixa). Função pura, um lugar.
- **Nunca remover o backfill do fluxo sem rodar um dry-run** que lista as mudanças antes de aplicar. A regra de ouro do projeto é "mudança destrutiva pede confirmação explícita" (CLAUDE.md) e descrição que o Tiago já leu/conferiu é dado que ele conhece de memória.

## Restrições

- **Fluxo do banco**: migration de backfill vive em `supabase/migrations/`, aplicada via MCP, com RLS/GRANT conferidos pelo MCP depois. Dry-run via query de preview antes.
- **Dados pessoais**: nenhum CPF/nome real entra em teste, fixture, comentário ou migration. Fixtures usam `COLABORADOR NNN EXEMPLO`, `190.000.NNN-00`.
- **Performance**: a consulta de títulos de folha precisa de embed em `folhas_pagamento` só com as colunas usadas (`tipo`, `tipo_folha_ferias`, `lancamento_ferias_id`, `decimo_terceiro_adiantamento_id`, `decimo_terceiro_linha_id`). Sem `select("...folhas_pagamento(*)")`.
- **Ortografia pt-BR**: todas as strings usuário-visíveis acentuadas corretamente ("13° Salário", "Rescisão", "Férias", "Abono").
- **Fonte-verdade**: `docs/modulos/rh/15-visao-integrada-do-fluxo.md` segue valendo sem mudança. Regras de "quando a folha vira título" não mudam — só muda o **texto** e o **badge** do título.

## Abordagens consideradas

### A — Função pura + backfill em migration (escolhida)

Uma função pura `descricaoDoTituloDeFolha(folha, colab)` em `lib/financeiro/retencao-da-folha.ts`, testada em `retencao-da-folha.test.ts`. Chamada em `aprovarFolha` (`actions-folhas.ts`) no lugar do ternário inline atual. Também usada pela migration de backfill pra reescrever descrição dos títulos em aberto.

Badge categorizado deduz-se do tipo da folha no cliente, via campos novos que a consulta de títulos passa a trazer:
- `folha_tipo` (texto curto: `salario`, `ferias_gozo`, `ferias_abono`, `rescisao`, `decimo_terceiro_1a`, `decimo_terceiro_2a`, `decimo_terceiro_adiantamento`)

Esse campo é embutido em cada `TituloRow` pela função `montarTitulosAPagar` (em `dados-dos-titulos.ts`), via embed PostgREST na avulsa:

```ts
folha:folhas_pagamento(tipo, tipo_folha_ferias)
```

O frontend consulta `folha_tipo` no mapa `ETIQUETA_A_PAGAR` ampliado, que agora retorna uma das 5 etiquetas de folha baseado no tipo.

**Tradeoff:** mudança distribuída (função pura + consulta + mapa de etiqueta + migration), mas cada parte é pequena, testável, e segue padrões já estabelecidos no projeto. Resolve as duas dores (lista + People) com um só mecanismo.

### B — Materializar categoria em `contas_avulsas` (descartada)

Adicionar `folha_categoria` em `contas_avulsas` (`salario | ferias_gozo | ferias_abono | rescisao | decimo_terceiro`). Populado no insert via `aprovarFolha`, backfilled pelos títulos existentes. Economiza um embed.

**Por que descartada:** desnormalização do que é derivável de `folhas_pagamento`. Adiciona superfície a manter em sincronia. O ganho de performance é inexistente — o embed custa centavos. E hoje `contas_avulsas` já carrega `folha_id`, então o salto pra `folhas_pagamento` é um join por FK direto.

### C — Só UI, sem mudar o que vai pro banco (descartada)

Manter `contas_avulsas.descricao` como está. A UI deriva badge e descrição formatada na hora da leitura, lendo `folha.tipo` via embed.

**Por que descartada:** a descrição não vive só na lista de títulos. Ela desce no XLSX de export, no CNAB (remessa Santander), na linha do extrato bancário. Diferir só na UI cria N variantes do texto. A fonte-verdade é `contas_avulsas.descricao` por escolha, e alterar essa gravação resolve tudo numa tacada.

## As partes decididas

### Paleta dos 5 badges

Adicionar tom novo `indigo` em `TOM_DA_ETIQUETA` ([planilha.tsx:61-72](components/financeiro/planilha-de-titulos/planilha.tsx#L61-L72)):

```ts
indigo: "border-indigo-200 bg-indigo-50 text-indigo-700",
```

Distribuição:

| Badge | Tom | Quando |
|---|---|---|
| `SALÁRIO` | rosa | `folhas_pagamento.tipo = 'salario'` |
| `13°` | céu | `tipo ∈ {decimo_terceiro_adiantamento, decimo_terceiro_1a_parcela, decimo_terceiro_2a_parcela}` |
| `FÉRIAS` | verde | `tipo = 'ferias'` + `tipo_folha_ferias = 'usufruto'` |
| `ABONO` | indigo ★ | `tipo = 'ferias'` + `tipo_folha_ferias = 'abono'` |
| `RESCISÃO` | vermelho | `tipo = 'rescisao'` |

**Confirmado no banco em 14/12/2026:** `tipo_folha_ferias` carrega os valores literais `usufruto` e `abono` (não `gozo`). Badge `FÉRIAS` corresponde ao `usufruto`.

★ Tom novo no sistema.

### Templates de descrição

Função pura `descricaoDoTituloDeFolha` em `lib/financeiro/retencao-da-folha.ts`:

```ts
export interface DadosDaDescricaoDaFolha {
  tipo: FolhaTipo;                              // folhas_pagamento.tipo
  tipo_folha_ferias: "gozo" | "abono" | null;   // só quando tipo='ferias'
  competencia_ano: number;
  competencia_mes: number;
  colaborador_nome: string;
  colaborador_tipo_contratacao: TipoContratacao;
  origem: FolhaOrigem;                          // 'california' | 'contabilidade'
  // Contexto específico por tipo:
  dias_ferias: number | null;                   // colaboradores_ferias_lancamentos.dias (usufruto) OU .dias_abono (abono)
  periodo_aquisitivo: string | null;            // "2025/2026" — derivado de colaboradores_ferias_periodos.aquisitivo_inicio/fim
  data_adiantamento: string | null;             // "YYYY-MM-DD" — decimo_terceiro_adiantamentos.data
  data_rescisao: string | null;                 // "YYYY-MM-DD" — rescisoes.data_rescisao
  rateio_tem_multiplas_empresas: boolean;       // COUNT(contas_avulsas) por folha_id > 1
  nome_fantasia_empresa: string | null;         // só quando múltiplas empresas
}

export function descricaoDoTituloDeFolha(d: DadosDaDescricaoDaFolha): string
```

Rótulo do VÍNCULO (derivado de `tipo_contratacao` + `origem`):

| `tipo_contratacao` | `origem` | VÍNCULO |
|---|---|---|
| `pj`, `mei` | california | PJ |
| `clt_recibo` | california | PJ *(parte PJ do Híbrido)* |
| `clt`, `clt_recibo` | contabilidade | CLT |
| `estagio` | contabilidade | ESTÁGIO |
| `socio` | contabilidade | SÓCIO |

Templates (separador `·`, sufixo ` · {empresa}` se `rateio_tem_multiplas_empresas`):

| Caso | Descrição |
|---|---|
| Salário | `Salário 11/2026 · PJ · Luis` |
| 13° 1ª parcela | `1ª parcela 13° · PJ · Luis` |
| 13° 2ª parcela | `2ª parcela 13° · PJ · Luis` |
| 13° Adiantamento | `Adiantamento 13° · PJ · Luis · 15/06/2026` |
| Férias (gozo) | `Férias 30d 2025/2026 · PJ · Luis` |
| Abono | `Abono 10d 2025/2026 · PJ · Luis` |
| Rescisão | `Rescisão · 05/12/2026 · PJ · Luis` |

Observações:
- **MEI é colapsado em PJ** no rótulo do VÍNCULO.
- Mês da competência em `MM/AAAA` (quatro dígitos no ano).
- `30d` é texto literal após o número (sem espaço antes).
- Período aquisitivo em `YYYY/YYYY`.
- Datas em `DD/MM/AAAA`.
- Híbrido (`clt_recibo`) continua gerando **dois títulos** separados (um na linha PJ via origem california, outro na linha CLT via origem contabilidade), cada um com seu VÍNCULO.

### Função pura: cobertura de teste

`lib/financeiro/retencao-da-folha.test.ts` ganha um bloco `describe("descricaoDoTituloDeFolha")` com um caso por linha da tabela acima, cobrindo:

- Cada tipo × cada `tipo_contratacao` relevante.
- Híbrido gera dois textos (uma assertiva por lado).
- Rescisão sem `data_desligamento` cai pra `Rescisão · competência · ...` (fallback — não deve acontecer na prática, mas defensive).
- Férias sem `dias_ferias` cai pra `Férias · ...` (sem o `Nd`).
- Rateio múltiplas empresas sufixa ` · {empresa}`.
- Nome com acento preservado.

Sem mock de Supabase — a função é pura, recebe dados estruturados.

### Alterações nas queries de títulos

[dados-dos-titulos.ts:117-127](app/(app)/financeiro/contas-a-pagar/dados-dos-titulos.ts#L117-L127) — `SELECT_AVULSA_A_PAGAR` ganha embed:

```sql
folha:folhas_pagamento(
  tipo, tipo_folha_ferias,
  competencia_ano, competencia_mes, origem,
  colaborador:colaboradores(nome, tipo_contratacao),
  lancamento_ferias:colaboradores_ferias_lancamentos!lancamento_ferias_id(
    dias, dias_abono,
    periodo:colaboradores_ferias_periodos!periodo_id(aquisitivo_inicio, aquisitivo_fim)
  ),
  adiantamento:decimo_terceiro_adiantamentos!decimo_terceiro_adiantamento_id(data),
  rescisao:rescisoes!rescisao_id(data_rescisao)
)
```

`periodo_aquisitivo` é derivado no servidor como `YYYY/YYYY` a partir de `aquisitivo_inicio`/`aquisitivo_fim` (ex.: `2025-05-10` e `2026-05-09` → `"2025/2026"`).

Esses campos chegam em `montarTitulosAPagar` e viram **duas colunas novas** no `TituloRow`:

- `folha_tipo: FolhaBadge | null` — chave do mapa de etiquetas.
- Reaproveitamento do `descricao` já existente (o texto gravado em `contas_avulsas.descricao` continua sendo o que a UI mostra; o `folha_tipo` só dirige o badge).

### Alterações em linhas-da-aba.ts

[linhas-da-aba.ts:192-200](app/(app)/financeiro/conciliacao/linhas-da-aba.ts#L192-L200) — `ETIQUETA_A_PAGAR` passa a mapear a origem `folha` por função, não por valor:

```ts
pp: { texto: "PP", tom: "neutro" },
avulso: { texto: "AVULSO", tom: "violeta" },
recorrencia: { texto: "RECORRÊNCIA", tom: "azul" },
desembolso: { texto: "DESEMBOLSO", tom: "ambar" },
pp_devolucao_verba: { texto: "ESTORNO DE VERBA", tom: "verde_agua" },
fatura_cartao: { texto: "FATURA", tom: "ardosia" },
// folha é dinâmico — resolvido por etiquetaDaFolha() abaixo
```

Nova função `etiquetaDaFolha(folha_tipo)` → `{ texto, tom }` segundo a tabela da paleta.

Em `linhaAPagar`, quando `t.origem === "folha"`:
```ts
etiqueta: etiquetaDaFolha(t.folha_tipo)
```

### Alterações em people-list.tsx (aba People)

[people-list.tsx:38-103](app/(app)/financeiro/contas-a-pagar/people-list.tsx#L38-L103) tem filtros `folha_mensal | ferias_mes | rescisao | decimo_terceiro` com labels próprios. Esses filtros continuam funcionando (vocabulário interno do filtro). O que muda:

- Badges na linha da pessoa trocam pros 5 novos (mesmo esquema de `etiquetaDaFolha`).
- Labels dos filtros no topo da aba acompanham o novo vocabulário (`Salário` em vez de `Folha`, e novo chip `Abono` separado de `Férias`).

### Migration de backfill

`supabase/migrations/20261214<slot>_backfill_descricao_folha_em_aberto.sql`:

1. **Bloco DO/CTE** que lê todos os títulos com `folha_id IS NOT NULL` + `status = 'aprovada'` — JOIN com `folhas_pagamento`, `colaboradores`, `colaboradores_ferias_lancamentos`, `colaboradores_ferias_periodos`, `decimo_terceiro_adiantamentos`, `rescisoes`.

   **Confirmado em 14/12/2026:** `contas_avulsas.status` só tem valores `aprovada` (3 títulos em aberto) e `baixada` (371 pagos) no universo de folha; não existe `cancelada` nessa origem. Filtro `status = 'aprovada'` cobre 100% do backfill elegível.
2. **Função plpgsql** `descricao_titulo_folha(...)` espelha a função TypeScript pura. Testes: outputs idênticos nos 9 casos de fixture.
3. **UPDATE em batch** da `contas_avulsas.descricao` quando a descrição calculada difere da atual.
4. **INSERT em `contas_avulsas_historico`** para cada linha mudada (`campo_alterado = 'descricao'`, `valor_anterior`, `valor_novo`, `alterado_por` = NULL sistema).
5. **No topo da migration, comentário com dry-run** mostrando o SELECT que lista as mudanças que serão feitas, pra inspeção local antes do apply.

### Trigger ou não trigger

Nova folha aprovada escreve o texto correto diretamente em `actions-folhas.ts` — sem trigger. Dupla fonte (função TS + função SQL) existe só pra viabilizar backfill; depois disso a função SQL fica dormente (não removo, pra permitir re-backfill se precisar).

**Nota pro builder:** a função pplsql fica como tech debt opcional — se quiser remover depois que o backfill rodar com sucesso, é possível e não quebra o fluxo.

## O que fica pro builder

- Decidir o `codigo_slot` da migration (numeração sequencial do dia 14/12).
- Chaves do mapa `folha_tipo` em TS reusam diretamente os valores do enum `folhas_pagamento.tipo` + `tipo_folha_ferias`: `salario | ferias_usufruto | ferias_abono | rescisao | decimo_terceiro_1a_parcela | decimo_terceiro_2a_parcela | decimo_terceiro_adiantamento` (sem tradução cliente↔banco).
- Validação visual do `indigo` em contraste contra fundo claro depois do primeiro commit — tom vizinho (`sky` ou `violet` com shade mais alto) é fallback aceitável se o AA ficar ruim.
- Nome da função plpgsql (`descricao_titulo_folha` ou similar) — não importa pra ninguém fora da migration.

Se encontrar algo que mude o escopo acima, parar e trazer pra discussão.

---

## Resolução do builder check (14/12/2026)

Reviewer apontou seis gaps; consulta direta ao banco resolveu todos sem precisar perguntar nada ao autor. As calls que fiz:

1. **Tabela de férias é `colaboradores_ferias_lancamentos`** (não `ferias_lancamentos`) — tem `dias` (usufruto) e `dias_abono`. Período aquisitivo vem via `periodo_id → colaboradores_ferias_periodos(aquisitivo_inicio, aquisitivo_fim)`, formatado `YYYY/YYYY` no servidor.
2. **Valores reais de `tipo_folha_ferias`** no banco: `usufruto` e `abono` (não `gozo`). Badge `FÉRIAS` corresponde a `usufruto`.
3. **Rescisão usa `rescisoes.data_rescisao`** (não `data_desligamento`). Campo renomeado no doc e na interface da função pura.
4. **Status de backfill:** só `aprovada`. Confirmado que não existe `cancelada` em `contas_avulsas` com `folha_id`.
5. **Chaves do `folha_tipo`:** uso exatos `salario`, `ferias_usufruto`, `ferias_abono`, `rescisao`, `decimo_terceiro_1a_parcela`, `decimo_terceiro_2a_parcela`, `decimo_terceiro_adiantamento` (reuso o enum existente, zero tradução).
6. **Multi-empresa:** detecto por `COUNT(*) FROM contas_avulsas WHERE folha_id = ? > 1` — não tem tabela separada de rateio-por-empresa; cada empresa gera seu título na mesma `folha_id`, então contar títulos resolve.
