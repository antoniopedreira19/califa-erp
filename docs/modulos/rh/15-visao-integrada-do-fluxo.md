# 15 — Visão integrada do fluxo RH → Financeiro

> **Última atualização:** 2026-12-03
> **Propósito:** este documento é o **mapa/portal** do fluxo end-to-end da folha de pagamento (RH → colaborador → contabilidade → financeiro → remessa). Ele NÃO reescreve os docs específicos — serve como ponto de entrada integrado, com vocabulário canônico, jornadas end-to-end, anti-patterns conhecidos e links pros docs profundos. Para detalhes de design de cada peça, siga os links indicados.

**Docs profundos linkados daqui:**
- [20-folha-mensal.md](20-folha-mensal.md) — decisões D1-D14 da folha mensal (2026-09-18)
- [50-beneficios.md](50-beneficios.md) + [54-beneficios-integracao-folha.md](54-beneficios-integracao-folha.md) — fluxo de benefícios e integração com folha
- [16-beneficios-socios.md](16-beneficios-socios.md) — **fluxo paralelo manual** dos benefícios dos sócios e família (incluindo parentes não-colaboradores). Não entra na folha nem na DRE; só mostra o valor a abater fora do sistema.
- [60-decimo-terceiro.md](60-decimo-terceiro.md) — 13º
- [41-ferias-fluxo-solicitacao.md](41-ferias-fluxo-solicitacao.md) — férias
- [../pgto-remessa/04-fluxo-geracao.md](../pgto-remessa/04-fluxo-geracao.md) — pipeline CNAB Santander
- [03-modelo-de-dados.md](03-modelo-de-dados.md) — modelagem base do RH

---

## TL;DR em 1 parágrafo

A folha de pagamento da Agência California é uma **tabela única** (`folhas_pagamento`) onde cada colaborador vira **uma linha por competência por tipo**. Cada linha caminha por estados (`rascunho → enviada → aprovada → paga`). Dois caminhos paralelos populam a tabela: **California** (PJ, MEI e a perna PJ do híbrido — geradas internamente) e **Contabilidade** (CLT puro, estágio, sócio — importados do PDF "Relação Geral dos Líquidos"). O 13º, as férias e a rescisão são "tipos" da mesma tabela. Depois de enviada, o Financeiro aprova linha a linha, cada aprovação vira título em `contas_avulsas`, e o pagamento sai via **remessa CNAB Santander**. Para o híbrido, cada benefício tem um regime (`pj | clt | split_titular_clt_deps_pj`) que define onde o desconto cai. A contabilidade externa **não lê nada do sistema** — a relação é unidirecional (ela manda PDF, nós importamos, pagamos, ela reconcilia por fora).

---

## Vocabulário canônico

Termos usados neste documento e no código. Se você vir uma variação, prefira o canônico.

| Termo canônico | Definição | Enum/campo técnico | Variações erradas |
|---|---|---|---|
| **PJ** | Pessoa jurídica. Emite NF. | `tipo_contratacao='pj'` | — |
| **MEI** | Microempreendedor Individual. Emite NF. Tratado como PJ no fluxo. | `tipo_contratacao='mei'` | — |
| **CLT** | Celetista. Sem NF. Vem da contabilidade. | `tipo_contratacao='clt'` | — |
| **Estagiário** | Contrato de estágio. Vem da contabilidade. | `tipo_contratacao='estagio'` | — |
| **Sócio** | Pró-labore. Vem da contabilidade. | `tipo_contratacao='socio'` | — |
| **Híbrido** | Parte do salário CLT + parte RPA/recibo (perna PJ). Emite NF só da perna PJ. | `tipo_contratacao='clt_recibo'` | ~~"CLT + Recibo"~~, ~~"Recibo"~~, ~~"CLT_RECIBO"~~ |
| **Perna PJ** | A parte do híbrido gerada pelo sistema (RPA/recibo). | `origem='california'` | — |
| **Perna CLT** | A parte do híbrido que vem no PDF da contabilidade. | `origem='contabilidade'` | — |
| **California** | Fluxo interno: linhas criadas pelo RPC `gerar_folha_da_competencia`. | `folha_origem='california'` | — |
| **Contabilidade** | Fluxo externo: linhas criadas pela importação do PDF. | `folha_origem='contabilidade'` | — |
| **Competência** | Ano+mês de referência da folha. Formato URL: `YYYY-MM`. | `competencia_ano`, `competencia_mes` | — |
| **Rascunho** | Status inicial. RH edita livremente. | `status='rascunho'` | — |
| **Pendente de correção** | Status após reprovação do Financeiro. RH corrige e reenvia. | `status='pendente_correcao'` | — |
| **Enviada** | Status após "Enviar ao financeiro". Trava edição pelo RH. | `status='enviada'` | — |
| **Aprovada** | Status após aprovação do Financeiro. Tem título em `contas_avulsas`. | `status='aprovada'` | — |
| **Paga** | Status terminal. Título foi baixado. | `status='paga'` | — |
| **Regime de desconto (benefício)** | Onde o desconto do colaborador de um benefício específico cai. | `colaborador_beneficio.regime_desconto` ∈ `{pj, clt, split_titular_clt_deps_pj}` | — |
| **Fechamento de benefícios** | Snapshot mensal do catálogo de benefícios aplicado nas folhas PJ. | tabela `beneficio_fechamento_mensal` | — |
| **Camada 1** | Cadastro vivo do colaborador (salário vigente, alocação vigente). | tabelas `colaboradores_salarios`, `colaboradores_alocacoes` | — |
| **Camada 2** | Snapshot congelado da folha. Não propaga alteração para Camada 1 depois de aprovada. | `folhas_pagamento`, `folhas_pagamento_alocacoes` | — |
| **Retroativo de benefício** | Cobrança retroativa de operadora (ex.: dep incluído em ago/26 só repercutido em dez/26). Lançado pelo RH; entra em `desconto_beneficios` da folha PJ da `competencia_cobranca`. | `beneficio_retroativos` (spec 2026-12-13) | — |

---

## Modelo mental do módulo

1. **Uma linha é uma unidade de pagamento.** Não existe "folha do mês aprovada" — cada linha tem seu próprio estado. Assimetrias são normais (um colaborador reprovado enquanto outros já pagos).
2. **Duas origens coexistem na mesma competência.** O índice único inclui `origem` — um híbrido tem 2 linhas por competência (uma California + uma Contabilidade).
3. **Valor é manual, não calculado.** O sistema **não** faz pro-rata, não calcula INSS/IRRF, não calcula encargos. O RH digita; os botões sugerem. A contabilidade cuida dos cálculos CLT antes de mandar o PDF. Decisão em [ADR 097](../../decisions/097-folha-mensal-em-duas-camadas.md).
4. **Camada 2 é congelada.** Alterar o salário do colaborador NÃO altera folhas já geradas. Pra atualizar uma linha em rascunho com o salário vigente novo, use o botão "Atualizar PJ".
5. **Benefícios aplicam-se por VÍNCULO, não por colaborador.** O mesmo híbrido pode ter Bradesco Dental descontando na perna CLT e SulAmerica splittando (titular CLT, deps PJ).
6. **Contabilidade é unidirecional.** Ela manda PDF, nós consumimos. Não há retorno automático.

---

## Estrutura de dados — resumo + ponteiros

Este doc **não** redescreve o esquema. Para o detalhe de cada peça, siga os links:

- **Tabelas da folha** (`folhas_pagamento`, `_alocacoes`, `_ajustes`, `folha_importacoes`) → [20-folha-mensal.md](20-folha-mensal.md)
- **Modelagem base do RH** (colaboradores, alocações, salários, níveis) → [03-modelo-de-dados.md](03-modelo-de-dados.md)
- **Benefícios** (`beneficios`, `beneficio_faixas_preco`, `colaborador_beneficio`, `beneficio_fechamento_mensal`) → [51-beneficios-modelo-de-dados.md](51-beneficios-modelo-de-dados.md) + [54-beneficios-integracao-folha.md](54-beneficios-integracao-folha.md)
- **Vínculos de colaborador** (tabela `colaborador_vinculos`) → [71-vinculos-colaborador-modelo-de-dados.md](71-vinculos-colaborador-modelo-de-dados.md)
- **Pagamento / remessa CNAB** (`contas_avulsas`, `cnab_remessas`, `_itens`) → [../pgto-remessa/03-modelo-de-dados.md](../pgto-remessa/03-modelo-de-dados.md)

**Enums que aparecem em mais de um doc** (vale ter aqui como referência rápida):

```text
folha_linha_status:  rascunho | enviada | aprovada | pendente_correcao | paga
folha_origem:        california | contabilidade
folha_tipo:          salario | ferias | decimo_terceiro_1a_parcela
                             | decimo_terceiro_2a_parcela
                             | decimo_terceiro_adiantamento
                             | rescisao
tipo_contratacao:    pj | mei | clt_recibo | clt | estagio | socio
beneficios_descontam_em (por vínculo, nov/2026):
                     pj | clt | split_titular_clt_deps_pj
```

**RPCs principais do fluxo** (uma linha cada; detalhe mora nas migrations):

| RPC | O que faz | Onde |
|---|---|---|
| `gerar_folha_da_competencia` | Cria linhas California (PJ+MEI+clt_recibo). Idempotente. | [20-folha-mensal.md §D](20-folha-mensal.md) |
| `gerar_folhas_automaticas` | Cron 03:00 BRT. Cria folha do mês seguinte. | [ADR 218](../../decisions/218-folha-prevista-no-fluxo-de-caixa.md) |
| `aplicar_fechamento_beneficios` | Snapshot + desconto nas linhas PJ. Idempotente (migration 20261203200001). | [54-beneficios-integracao-folha.md](54-beneficios-integracao-folha.md) |
| `desaplicar_fechamento_beneficios` | Reverte. Trava se linha PJ saiu de rascunho OU avulsa paga. | [54-beneficios-integracao-folha.md](54-beneficios-integracao-folha.md) |
| `gerar_avulsas_fechamento_beneficios` | 1 `contas_avulsas` por operadora. Idempotente. | [54-beneficios-integracao-folha.md](54-beneficios-integracao-folha.md) |
| `criar_conta_avulsa` | Título por empresa na aprovação da linha. | [ADR 132](../../decisions/132-folha-paga-pela-remessa-com-o-liquido.md) |

---

## Ciclo de vida de uma linha

```
          [Gerar PJ ou Importar CLT]
                     │
                     ▼
                ┌─────────┐
                │Rascunho │ ◄───────────┐
                └────┬────┘             │
                     │ Enviar           │ Corrigir e reenviar
                     ▼                  │
                ┌─────────┐             │
                │Enviada  │             │
                └────┬────┘             │
       Aprovar─────┤ │ ├─────Reprovar───┘
                   ▼       ▼
             ┌─────────┐ ┌──────────────────┐
             │Aprovada │ │Pendente_correcao │
             └────┬────┘ └──────────────────┘
                  │ Baixa CNAB ou manual
                  ▼
               ┌──────┐
               │ Paga │ (terminal)
               └──────┘
```

### Transições e quem pode acionar

| De → Para | Quem | Via | Observação |
|---|---|---|---|
| ∅ → rascunho | RH / cron | `gerarFolha` ou `importarFolhaContabilidade` | Cron noturno não aplica benefícios |
| rascunho → enviada | RH | `enviarFolhaPJ` / `enviarFolhaCLT` | PJ exige fechamento vigente |
| enviada → aprovada | Financeiro | `aprovarLinhaFolha` | Cria `contas_avulsas` |
| enviada → pendente_correcao | Financeiro | `reprovarLinhaFolha` | Preenche `motivo_pendencia` |
| pendente_correcao → enviada | RH | `enviarFolhaPJ` / `enviarFolhaCLT` | `motivo_pendencia` zerado |
| aprovada → enviada (ou pendente_correcao) | Financeiro | `devolverFolhaParaAprovacao` | Apaga `contas_avulsas`; bloqueado se já pago ou em remessa |
| aprovada → paga | Sistema | Baixa CNAB ou manual | Trigger propaga pra `folhas_pagamento.paga_em` |

---

## Jornadas

### Jornada 1 — RH fecha o mês (caminho feliz)

```
1. Abre /rh/folhas/2026-12
2. Clica "Gerar PJ" no card PJ
   → RPC gerar_folha_da_competencia cria N linhas rascunho
   → IMEDIATAMENTE depois: a server action gerarFolha tenta aplicar
     benefícios. Se o fechamento NÃO existe e há vínculos, cria snapshot
     + aplica desconto (sucesso silencioso).
     Ver: app/(app)/rh/folhas/actions.ts :: gerarFolha
3. Clica "Importar PDF" no card CLT
   → modal faz dry-run com preview
   → RH confere totalizadores, confirma
   → Linhas CLT nascem rascunho
4. Revisa as linhas na tabela da competência
   → selos na coluna do colaborador avisam o que está pendente:
     - "NF ✓" verde (anexada) ou cinza (pendente) pra PJ/MEI/Híbrido
     - "Sem pagamento" âmbar quando o cadastro não tem PIX nem conta
       bancária completa — serve pro RH preencher antes do envio
     - "Férias · Nd" âmbar quando houve desconto proporcional de férias
5. Clica "Enviar ao financeiro" no passo 2 do card PJ e no do card CLT
   → enviarFolhaPJ marca linhas PJ como enviadas (NÃO cria avulsa automática
     de operadora desde 2026-12-03 — o Financeiro cria à mão quando a fatura
     real chegar)
   → enviarFolhaCLT marca linhas CLT como enviadas
```

**Atualizar folha (opcional, só quando folha está aberta):**
```
A qualquer momento antes do Envio, se o cadastro de algum colaborador mudou
(salário, benefícios, dependentes, admissão, rescisão), o RH clica no botão
"Atualizar folha" do card PJ. A RPC ressincronizar_salarios_pj:
  - Se a competência não tem rascunho: retorna sem_rascunho=true, dialog
    mostra "0 folhas atualizadas, todas estão enviadas"
  - Se tem rascunho: para cada linha rascunho:
    - Passo 0: se colaborador tem data_encerramento <= último dia da
      competência → marca linha como cancelada_rescisao
    - Salário vigente (colaboradores_salarios WHERE data_fim IS NULL)
    - Pro-rata de férias (fn_dias_ferias_na_competencia)
    - Pro-rata de admissão/encerramento (fn_dias_trabalhados_na_competencia)
    - Desconto de benefícios via fn_beneficios_custo_mensal (catálogo vivo +
      regime de desconto por vínculo)
    - Preserva ajustes avulsos (nunca altera, só soma no cálculo)
NÃO mexe em linhas enviada/aprovada/paga/pendente_correcao.
NÃO mexe no snapshot beneficio_fechamento_linha (auditoria da foto).
```

### Jornada 2 — Colaborador PJ anexa NF

```
Pré-requisito: linha PJ da competência existe (status ≠ 'paga').
1. Colaborador abre /perfil
2. Vê quadro de NF (só PJ/MEI/clt_recibo veem)
   → fonte: view vw_nf_pendentes_colaborador (filtra origem='california')
3. Clica "Anexar NF" na linha da competência (vários arquivos, de uma vez ou aos poucos — ADR 322)
4. Upload PDF → anexarNfPorEscopo (lib/nf/anexos-actions.ts)
   → valida ownership (is_colaborador_proprio)
   → lê o CNPJ de quem emitiu (texto do PDF + IA); diferente do cadastro, recusa.
     Não leu: entra, e o financeiro vê "Conferir CNPJ"
   → upload bucket colaboradores-nf/{tenant}/{colab}/{escopo}/{escopo_id}/{uuid}.pdf
   → insert colaboradores_nf_anexos (uma linha por arquivo)
5. Depois da aprovação o colaborador não remove mais (trigger trg_barra_remover_nf_aprovada)
```

### Jornada 3 — Financeiro aprova e paga

```
1. Abre /financeiro/contas-a-pagar?tab=folhas
2. Vê aba People alimentada por view vw_people_aprovar_financeiro
3. Clica na linha → abre drawer de revisão
4. Opcional: edita valor, redistribui regional, informa PIX/conta
5. Clica "Aprovar" → aprovarLinhaFolha
   → cria 1 título em contas_avulsas por empresa
   → status folha = aprovada, data_pagamento gravada
6. Depois (quando juntar títulos pra pagar): clica "Montar remessa"
   → gerarRemessaCnab monta PE000XXX.TXT (Santander, segmento A)
   → grava cnab_remessas + itens
   → navegador baixa o arquivo
7. Envia manualmente ao portal Santander (fora do sistema)
8. Após confirmação, baixa manualmente → status folha = paga
```

### Jornada 4 — Híbrido com benefícios splittados

```
Caso real (2026-11-30): colaborador híbrido com Bradesco Dental 'clt'
e SulAmerica 'split_titular_clt_deps_pj'.

Cadastro:
  - colaborador.tipo_contratacao = 'clt_recibo'
  - colaborador.beneficios_descontam_em = 'split_titular_clt_deps_pj'
    (default para novos vínculos)
  - colaborador_beneficio[Bradesco Dental].regime_desconto = 'clt'
  - colaborador_beneficio[SulAmerica].regime_desconto = 'split_...'

Ao aplicar benefícios:
  - Bradesco Dental: valor_colaborador_folha_pj = 0
    → não desconta na linha PJ (contabilidade já descontou na CLT)
  - SulAmerica: valor_colaborador_folha_pj = valor dos dependentes
    → desconta só a parte dos deps na linha PJ (titular fica na CLT)

Fonte-verdade do cálculo: fn_beneficios_custo_mensal
(migration 20261130999001_beneficios_regime_desconto_por_vinculo.sql,
linhas 314-322)
```

---

## Regras invariantes (nunca quebrar)

1. **A linha da folha é imutável depois de `enviada`.** Só o Financeiro pode mexer a partir daí. Se precisa corrigir algo que já foi enviado, o Financeiro reprova (volta pra `pendente_correcao`) e o RH corrige em novo rascunho.
2. **Soma das alocações de uma linha = 100 (ou 0).** Constraint trigger `trg_folha_alocacao_soma_100` é deferrable — permite swap atômico mas valida no COMMIT.
3. **Índice único inclui `origem` e `tipo`.** Permite híbrido ter 2 linhas por competência, e um colaborador ter salario + férias + 13º no mesmo mês.
4. **CLT (origem=contabilidade) nunca é tocada por `aplicar_fechamento_beneficios`.** Benefícios já vieram descontados no PDF.
5. **Não existe folha sem rateio regional.** Se uma geração encontraria uma linha sem conseguir expandir alocação (ex.: empresa sem rateio do ano), o colaborador é **pulado** e volta no `pulados_sem_rateio`.
6. **13º de PJ sai cheio, sem desconto trabalhista legal.** Decisão da California — ver [docs/60-decimo-terceiro.md](60-decimo-terceiro.md) (se existir) ou memórias do time.
7. **Toda query de DRE de Pessoal/Benefícios usa `vw_dre_despesa_pessoal_ajustada_mensal`**, nunca `contas_avulsas` direto. Senão Benefícios infla ~R$ 54k/mês e Pessoal subavalia o mesmo. Ver [ADR 174](../../decisions/174-beneficios-integracao-folha-e-dre.md).
8. **`force-dynamic` na página da competência não é redundante** — serve de freio pra prefetch. Ver [docs/PERFORMANCE.md](../../PERFORMANCE.md).
9. **Dados pessoais NUNCA em código/migração/comentário.** Ver seção "Dados pessoais nunca entram no repo" em [CLAUDE.md](../CLAUDE.md).

---

## Anti-patterns conhecidos (o que NÃO fazer)

### ❌ Criar linha de folha fora da RPC
Não faça INSERT direto em `folhas_pagamento` fora de `gerar_folha_da_competencia` ou da importação CLT. A RPC expande alocação regional e valida pulos — reproduzir isso à mão sempre esquece algum caso.

### ❌ Ler `contas_avulsas` direto no DRE
Infla Benefícios. Use `vw_dre_despesa_pessoal_ajustada_mensal`. Ver regra em CLAUDE.md.

### ❌ Mapear `clt_recibo` para string literal
Use **sempre** `tipoContratacaoLabel(tipo)` de [lib/types.ts](../lib/types.ts). Variações ("Recibo", "CLT + Recibo") já divergiram no passado. Em contextos onde é necessário diferenciar as 2 pernas, use o padrão da [people-list.tsx:60-71](../app/(app)/financeiro/contas-a-pagar/people-list.tsx): "Híbrido · PJ" / "Híbrido · CLT" / "Híbrido".

### ❌ Tentar desaplicar benefícios depois de enviar
A trava em [migration 20261126300002](../../../supabase/migrations/20261126300002_desaplicar_beneficios_trava_folha_enviada.sql) existe por motivo: o Financeiro analisou com desconto, reverter quebra a aprovação. Se você PRECISA desfazer, o Financeiro reprova as linhas afetadas primeiro.

### ❌ Mudar o label de um `tipo_contratacao` via map local
Mudanças assim dispersas foram o motivo da Fase 1 de dezembro/2026. Use o helper central.

### ❌ Mandar aplicar benefícios no cron noturno
O cron noturno roda **antes** do RH fechar os benefícios do mês. Por design, `gerar_folhas_automaticas` NÃO aplica benefícios — a folha nasce em rascunho esperando. A auto-aplicação acontece **só na jornada manual** via `gerarFolha` (server action) com erros defensivos.

### ❌ Tipo granular em filtros de UI
Prefira o agrupamento conceitual nos filtros: PJ (pj+mei), CLT (clt+estagio+clt_recibo quando vendo origem contabilidade), Híbrido (clt_recibo), Sócio. Veja o padrão em [people-list.tsx:43-53](../app/(app)/financeiro/contas-a-pagar/people-list.tsx).

---

## Permissões

| Ação | RH | Financeiro | Admin | Colaborador | Líder |
|---|---|---|---|---|---|
| Gerar folha PJ | ✓ | ✗ | ✓ | ✗ | ✗ |
| Importar PDF Contabilidade | ✓ | ✗ | ✓ | ✗ | ✗ |
| Editar linha em rascunho/pendente_correcao | ✓ | ✗ | ✓ | ✗ | ✗ |
| Aplicar/desaplicar benefícios | ✓ | ✗ | ✓ | ✗ | ✗ |
| Enviar folha ao Financeiro | ✓ | ✗ | ✓ | ✗ | ✗ |
| Aprovar/reprovar linha | ✗ | ✓ | ✓ | ✗ | ✗ |
| Devolver linha aprovada | ✗ | ✓ | ✓ | ✗ | ✗ |
| Gerar remessa CNAB | ✗ | ✓ | ✓ | ✗ | ✗ |
| Baixar pagamento | ✗ | ✓ | ✓ | ✗ | ✗ |
| Ver próprias folhas California (via policy) | — | — | — | ✓ | — |
| Anexar NF em escopo próprio | — | — | — | ✓ (pj/mei/clt_recibo) | — |
| Deletar folha_pagamento | ✗ | ✓ | ✓ | ✗ | ✗ |

Permissões de código: `rh.folhas.ver`, `rh.folhas.editar_rh`, `rh.folhas.aprovar_financeiro`, `rh.nf.anexar_qualquer`.
RLS: `is_tenant_admin(uuid)`, `is_tenant_rh(uuid)`, `is_tenant_financeiro(uuid)`, `is_colaborador_proprio(uuid)`.

---

## Mapa de arquivos

### Banco
```
supabase/migrations/
├── 20260918000001_rh_folha_mensal.sql           ← tabela base + RLS + enums
├── 20261006600006_folhas_pagamento_origem.sql    ← coluna origem + reindex
├── 20261006600007_folha_importacoes.sql          ← auditoria de import
├── 20261028100004_alocacao_rpc_gerar_folha_v2.sql ← RPC v2 (multi-empresa)
├── 20261027100002_folha_prevista_no_fluxo_de_caixa.sql  ← previsão
├── 20261027100003_folha_do_mes_seguinte_nasce_sozinha.sql ← cron noturno
├── 20261021000004_decimo_terceiro_hibrido_e_folha_fk.sql ← breakdown 13º híbrido
├── 20261126300002_desaplicar_beneficios_trava_folha_enviada.sql ← trava desaplicar
├── 20261130120001_beneficios_desconto_por_regime.sql  ← enum regime por colab
├── 20261130999001_beneficios_regime_desconto_por_vinculo.sql ← regime por vínculo
└── 20261203200001_aplicar_fechamento_beneficios_idempotente.sql ← fix residuos
```

### UI do RH
```
app/(app)/rh/folhas/
├── page.tsx                            ← lista de competências
├── folhas-list.tsx                     ← tabela
├── nova-folha-modal.tsx                ← abre competência
├── actions.ts                          ← gerarFolha, editarLinhaFolhaRh, ressincronizarSalariosPj
├── envio-actions.ts                    ← enviarFolhaPJ, enviarFolhaCLT
├── importar-actions.ts                 ← importarFolhaContabilidade
├── _components/
│   ├── card-folha-pj.tsx               ← card PJ com timeline
│   ├── card-folha-clt.tsx              ← card CLT com timeline
│   ├── botao-gerar-folha-pj.tsx        ← aciona gerarFolha (com aplicar beneficios auto)
│   ├── botao-atualizar-folha-pj.tsx    ← ressincroniza salários rascunho
│   ├── botao-aplicar-beneficios-pj.tsx ← aciona aplicar snapshot
│   ├── botao-desaplicar-beneficios.tsx ← reverte snapshot
│   ├── modal-enviar-folha-pj.tsx       ← confirma envio PJ
│   ├── modal-enviar-folha-clt.tsx      ← confirma envio CLT
│   ├── importar-folha-modal.tsx        ← upload PDF com preview
│   └── step-button.tsx                 ← primitivo da timeline
└── [competencia]/
    ├── page.tsx                        ← SSR da competência
    ├── folha-competencia-view.tsx      ← tabela de linhas + filtros + selos
    ├── editar-linha-folha-drawer.tsx   ← drawer editar rascunho
    └── cards-resumo-folha.tsx          ← resumos laterais
```

### Portal do colaborador
```
app/(app)/perfil/
├── page.tsx                            ← raiz
├── actions.ts                          ← editar/solicitar/cancelar
├── _components/
│   ├── quadro-nf.tsx                   ← wrapper do quadro
│   ├── quadro-nf-linha.tsx             ← linha com upload
│   └── historico-nf-modal.tsx          ← ver histórico completo
└── equipe/                             ← gestão da equipe (líder)
    ├── page.tsx
    ├── aba-ferias.tsx                  ← aprovar/reprovar férias
    └── actions.ts

lib/nf/anexos-actions.ts                ← anexarNfPorEscopo, baixarNfColaborador
```

### Financeiro
```
app/(app)/financeiro/contas-a-pagar/
├── page.tsx                            ← raiz com tabs
├── people-list.tsx                     ← aba "People" (folhas a aprovar)
├── revisar-folha-drawer.tsx            ← drawer do Financeiro
├── pagamento-da-folha.tsx              ← editor PIX/conta
├── actions-folhas.ts                   ← aprovarLinhaFolha, reprovarLinhaFolha, devolverFolhaParaAprovacao
├── actions-cnab.ts                     ← gerarRemessaCnab
└── remessa-cnab-dialog.tsx             ← dialog montar remessa
```

### Lib compartilhada
```
lib/
├── types.ts
│   ├── tipoContratacaoLabel()          ← label canônico ("Híbrido")
│   └── TipoContratacao, FolhaOrigem, FolhaLinhaStatus, FolhaTipo
├── queries/
│   ├── folhas-resumo.ts                ← obterResumoCardsFolha (PJ+CLT+beneficios)
│   └── beneficios.ts                   ← vínculos, fechamento vigente
└── actions/beneficios/fechamento.ts    ← aplicarBeneficios, desaplicarBeneficios
```

---

## Mapa de ADRs (o porquê das decisões)

| ADR | Decisão | Por que ler |
|---|---|---|
| [097 — Folha em duas camadas](../../decisions/097-folha-mensal-em-duas-camadas.md) | Valor manual, snapshot congelado, status por linha | Antes de propor cálculo automático |
| [132 — Folha paga pela remessa com o líquido](../../decisions/132-folha-paga-pela-remessa-com-o-liquido.md) | 1 título por empresa, rateio regional dentro | Antes de mexer em `criar_conta_avulsa` |
| [174 — Benefícios: integração folha e DRE](../../decisions/174-beneficios-integracao-folha-e-dre.md) | Repasse vai pra Pessoal, parte empresa pra Benefícios | Antes de query de DRE |
| [218 — Folha prevista no fluxo de caixa](../../decisions/218-folha-prevista-no-fluxo-de-caixa.md) | Previsão aparece antes da aprovação, cron noturno | Antes de mexer em `gerar_folhas_automaticas` |
| [220 — 13º integração com folha](../../decisions/220-decimo-terceiro-integracao-folha-pagamento.md) | 13º é tipo da folha; breakdown p/ híbrido | Antes de mexer em 13º |

---

## Changelog de design (histórico que importa)

| Data | O que mudou | Onde |
|---|---|---|
| 2026-09-18 | Tabela `folhas_pagamento` criada | migration 20260918000001 |
| 2026-10-06 | Coluna `origem` separa California de Contabilidade | migration 20261006600006 |
| 2026-10-21 | 13º híbrido ganha breakdown parte_clt / parte_pj | migration 20261021000004 |
| 2026-10-27 | Previsão da folha no fluxo de caixa + cron noturno | ADR 218 |
| 2026-10-28 | RPC gerar_folha v2: multi-empresa | migration 20261028100004 |
| 2026-11-13 | Folha mensal desconta dias de férias | migration 20261113200001 |
| 2026-11-26 | Trava "desaplicar bloqueado se linha PJ enviada" | migration 20261126300002 |
| 2026-11-30 | Enum `beneficios_descontam_em` (pj/clt/split) por vínculo | migration 20261130999001 |
| 2026-12-03 | Idempotência do aplicar benefícios contra resíduos | migration 20261203200001 |
| 2026-12-03 | Label "Híbrido" centralizado em `tipoContratacaoLabel` | Fase 1 do refactor dez/2026 |
| 2026-12-03 | `gerarFolha` aplica benefícios automaticamente na jornada manual | Fase 2 do refactor dez/2026 |
| 2026-12-03 | Drawer "Revisar antes de enviar" consolidado com pendências | Fase 3 do refactor dez/2026 |
| 2026-12-03 | Este documento | Fase 4 do refactor dez/2026 |
| 2026-12-03 | Drawer "Revisar antes de enviar" REVERTIDO (atrapalhava mais que ajudava); selo "Sem pagamento" na linha do colaborador substitui a pendência de dados bancários | pós-review user |
| 2026-12-03 | Timeline PJ vira 2 passos (Gerar/Atualizar → Enviar); passo "Aplicar benefícios" e link "Desaplicar" removidos | commit `ce97c43e` |
| 2026-12-03 | `ressincronizar_salarios_pj` recalcula desconto de benefícios por linha rascunho via `fn_beneficios_custo_mensal` (vínculos vigentes do colaborador) | migration `20261203990001` |
| 2026-12-03 | `ressincronizar_salarios_pj` cancela linhas rascunho de colab rescindido (`data_encerramento <= último_dia`) e devolve `sem_rascunho=true` quando não há mais o que atualizar | migration `20261203995001` |
| 2026-12-03 | **FIM das avulsas automáticas de operadora no envio da folha PJ.** `enviarFolhaPJ` não cria mais avulsas SulAmérica/Bradesco. Financeiro cria manualmente quando fatura real chegar. As 2 avulsas pendentes de Nov/26 foram deletadas direto no banco | — |
| 2026-12-13 | **Retroativos de benefício** — tabela `beneficio_retroativos` + aba `/rh/beneficios → Retroativos` + seção na página do colaborador. `fn_beneficios_custo_mensal` devolve 3 colunas (`_mensalidade`, `_retro`, `_total`); `aplicar_fechamento_beneficios` e `ressincronizar_salarios_pj` marcam `cobrado_em_folha_id` ao aplicar, desmarcam ao cancelar por rescisão. Trigger `trg_retroativo_bloqueia_edit_se_folha_consolidada` protege retros cobrados em folha enviada+. Spec: [docs/superpowers/specs/2026-12-13-beneficios-retroativos-design.md](../../superpowers/specs/2026-12-13-beneficios-retroativos-design.md). Migrations `20261213100001..100004` | — |
| 2026-12-14 | **Retenção na fonte na folha de PJ** (decisão 311): a aprovação da linha ganha a conferência da PP (data, forma, retenção), a NF do colaborador entra em Notas Fiscais pelo fornecedor de mesmo CNPJ, `colaboradores.regime_tributario` pela consulta do CNPJ, e a baixa da folha aceita retenção (só com NF), parcial, desconto e arredondamento | [ADR 311](../../decisions/311-retencao-na-fonte-na-folha.md), migrations `20261214980001..980003` |
| 2026-12-16 | **Várias NFs por lançamento** (decisão 322): sem teto de arquivos no salário, férias, 13º e rescisão; NF só do CNPJ do cadastro, conferido no envio; a aprovação registra todas, cada uma com a sua retenção; linha com mais de um arquivo sai do lote | [ADR 322](../../decisions/322-varias-nfs-por-lancamento-de-people.md), migrations `20261216100001..100003` |

---

## Checklist pra quem vai mexer no módulo

Antes de abrir um Edit nesse módulo, confirme que:

- [ ] Li a seção **Vocabulário canônico** e o **Modelo mental**.
- [ ] Sei em qual **jornada** meu trabalho se encaixa.
- [ ] Verifiquei as **Regras invariantes** que podem ser tocadas.
- [ ] Reli os **Anti-patterns** aplicáveis — se meu trabalho parece com algum, parei pra pensar.
- [ ] Localizei os arquivos no **Mapa de arquivos** antes de fazer grep.
- [ ] Li a ADR relevante (se houver) antes de desafiar uma decisão.
- [ ] Vou adicionar entrada no **Changelog de design** se a mudança for estrutural.

Antes de considerar a mudança pronta:

- [ ] Rodei `npx tsc --noEmit` e `npx next lint` nos arquivos tocados.
- [ ] Se migrei banco, segui o **ciclo do MCP** de [docs/FLUXO-BANCO.md](../../FLUXO-BANCO.md).
- [ ] Se afetei UI user-facing, revisei strings pt-BR (acento, cedilha).
- [ ] Se mexi em query, apliquei o guia de [docs/PERFORMANCE.md](../../PERFORMANCE.md).
- [ ] Se mexi em DRE de pessoal/benefícios, usei `vw_dre_despesa_pessoal_ajustada_mensal`.

---

## Como este documento serve o Claude (context engineering)

Este arquivo é otimizado pra **ingestão de contexto por LLM** porque:

1. **Vocabulário no topo** evita o modelo confundir "Recibo" com "Híbrido" e já dá os enums técnicos.
2. **Modelo mental explícito** dispensa o LLM inferir a arquitetura por grep.
3. **Jornadas executáveis** permitem o LLM responder "o que acontece quando o RH clica X?" sem reler o código.
4. **Regras invariantes e anti-patterns** explicitam o "não faça" — a parte que o código **não** mostra sozinho.
5. **Mapa de arquivos** reduz passos de descoberta (menos tool calls de Glob/Grep).
6. **Timestamp e changelog** dizem ao LLM se a informação pode estar velha.
7. **Links clicáveis** permitem navegação direta quando o LLM precisa confirmar.
8. **Checklist** no final força disciplina de verificação.

**Se você é um LLM lendo este arquivo:** o pedido do usuário costuma mencionar só a ponta do iceberg. Antes de executar, pergunte se o que ele quer bate com as regras invariantes. Se algo que você vai propor aparece como anti-pattern, levanta a bandeira antes de codar.

**Se você é humano mantendo este arquivo:** quando uma decisão nova for tomada no módulo, atualize o **changelog de design** no mesmo PR. Quando um anti-pattern for descoberto, adicione aqui (não só no handoff). Quando um termo divergir, documente a variação errada e renomeie no código.
