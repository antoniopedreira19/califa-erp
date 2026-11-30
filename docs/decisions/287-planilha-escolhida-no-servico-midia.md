# 287 — No serviço Mídia, a planilha é escolhida: a de mídia (com os meios digitais da Mídia On) ou a tradicional

**Data:** 2026-11-29
**Status:** aceita e implementada em 29–30/11/2026 (protótipo v7 aprovado: "Trava só no veiculado, pode seguir para a implementação"). Revisada em 30/11/2026 depois da conferência: a PP do B nasce vazia (D8), o "Usar este cadastro" (D6) e os orçamentos de antes sem aprovação (D3).
**Quem decidiu:** Tiago (25 a 29/11/2026). O pedido: no orçamento do serviço Mídia, escolher o tipo de planilha — a de mídia também para a Mídia On, a tradicional também para a Mídia Off —, com os casos digitais dos planos de mídia de referência como as opções da Mídia On na planilha de mídia.
**Migrations:** `20261129960001_planilha_escolhida_na_midia.sql`, `20261129960002_conta_do_digital_na_midia.sql`, `20261129960003_digital_no_job_da_midia.sql`, `20261130960001_midia_antiga_adota_a_tradicional.sql` (revisão de 30/11).
**Relacionadas:** [147](147-planilha-midia-off.md) (a planilha de mídia), [167](167-job-da-midia-off-abrir-e-faturar.md) (o job), [273](273-midia-off-pp-do-repasse-e-encerramento.md), [274](274-midia-off-veiculos-do-mes.md) e [275](275-midia-off-planejado-e-realizado.md) (PP do repasse, veículos do mês, planejado e realizado), [105](105-servico-interno.md) (o planejado igual ao orçado do Interno), [072](072-planilha-internacional.md) (o modelo pela categoria).

## O problema

O modelo da planilha vinha só da categoria: Mídia Off na planilha de mídia, Mídia On na tradicional. Os planos de mídia da Mídia On (portais, plataformas e programática) não cabiam em nenhuma das duas: o digital tem a verba inteira para a plataforma, honorários e imposto por fora, e nada de 80/20. E a Mídia Off não tinha como usar a planilha tradicional.

## Decisões

| # | Tema | Decisão |
|---|---|---|
| D1 | O campo | No serviço Mídia, o formulário do orçamento tem o campo **Planilha** (seletor, depois de Serviço e Categoria): "Planilha de mídia" ou "Planilha tradicional". Sem padrão: vazio, e a escolha é obrigatória. Vale para a Mídia On e para a Mídia Off. Os parâmetros da versão seguem os de sempre (veículo 80%, honorários do cliente). |
| D2 | Trocar | No "Editar", a planilha troca enquanto não houver versão aprovada nem job (decisão 4 do Tiago); depois o campo trava ("Com versão aprovada, a planilha não muda."). Com itens, o salvar pede confirmação ("Trocar a planilha?"): os itens de todas as versões são apagados. Vazia, troca direto. |
| D3 | Tradicional na mídia | Planejado = orçado, travado, como no Interno — no orçamento e no job (errata, edição do financeiro, fila da abertura). Tipos A · Direto, A · Repasse, B e D. O save segue (linha em save sem custo, decisão 028 §9). Os orçamentos de antes (sem a escolha gravada): os aprovados ou com job seguem com o planejado livre; os **sem versão aprovada e sem job vivo** seguem a regra dos novos, inclusive a troca (Tiago, 30/11: "Usamos a regra dos novos, inclusive a possibilidade de troca") — passam à tradicional com o planejado = orçado, pela migration `20261130960001` (os de hoje) e pelo "Cancelar aprovação" (os que voltarem a não ter aprovação). |
| D4 | Meios por categoria | O "Novo meio" da planilha de mídia: Mídia On = Digital · Portais, Digital · Plataformas, Digital · Programática; Mídia Off = os de antes. |
| D5 | A conta do digital | Plataformas e programática: "verba + honorários". Nota da plataforma = a verba inteira; honorários sobre a nota ou sobre o veiculado (configuração da versão, "Comissão do digital"); imposto por fora, pelo tipo da linha — A sobre os honorários, B sobre verba + honorários; programática sem imposto (decisão 2: o TikTok é A, sem caso especial). CPM, impressões, CTR e cliques só informam. Portais continuam no 80/20. |
| D6 | % retido | No cadastro do veículo ("Plataforma digital · % retido pela plataforma": Meta 12,15%; Google e TikTok 0%). A linha herda ao ganhar o veículo e pode ajustar; mudar o cadastro vale só para as linhas novas. Sem % no cadastro, a célula nasce vazia (destacada) e, **com a comissão sobre o veiculado**, a linha trava a aprovação, como a linha sem veículo. Com a comissão sobre a nota o % não muda a conta e não trava. No "Novo veículo" da planilha, quando o CNPJ já é de um fornecedor, o "Usar este cadastro" não leva o % digitado no diálogo: a linha herda o % do cadastro, se houver, ou fica vazia até ser preenchida (Tiago, 30/11). |
| D7 | Fechamento | O imposto do digital soma ao valor do job; o faturamento previsto leva os honorários, as notas do A · Repasse, as notas das plataformas em B e o imposto do digital; o custo planejado é a nota inteira das plataformas. |
| D8 | O job | No digital (plataformas e programática), só a NF da plataforma trava o envio do mês: AP e PI "Não se aplica" (decisão 6). A linha B das plataformas gera a PP do repasse; a A não gera PP (decisão 7). A PP do B nasce **sem valor** — só o veículo e o serviço — e sem trava: o valor é negociado com o veículo e não se destrincha na nota (Tiago, 30/11: "Prefiro vazia"). Na tradicional, o B segue como hoje (PP pela calha). |

## Banco

- `orcamentos.planilha_midia` ('midia' | 'tradicional' | nulo). Nulo = a categoria decide, como antes. `modelo_efetivo_da_planilha(planilha_midia, modelo_da_categoria)` é a regra, usada por `versao_limites`, `versoes_orcamento_meses_mesmo_trimestre`, `registrar_alteracao_da_midia` e `vw_job_rentabilidade`. No código: `modeloEfetivoDaPlanilha` e `modeloDoOrcamentoEmbutido` (`lib/types.ts`); quem lê o modelo pelo embed do orçamento pede `planilha_midia` junto.
- `planejado_espelha_orcado`: o ramo da tradicional da mídia (planejado = orçado fora do save; tipos A, AR, B e D).
- `trocar_planilha_da_midia(orcamento, planilha, meses)`: só sem versão aprovada e sem job; apaga itens, agrupamentos e meses de todas as versões e, na de mídia, cria os meses do período.
- `versoes_orcamento.comissao_digital_base` ('nota' | 'veiculado'); nas linhas da versão e do job: `conta_midia` (mantida pelo gatilho `item_conta_da_midia` a partir do meio do agrupamento; 'plataforma' só aceita A ou B, 'programatica' só A), `percentual_retido`, `cpm`, `ctr`; `veiculos_midia.percentual_retido`.
- `adotar_planilha_tradicional_da_midia(orcamento)` (revisão de 30/11): o orçamento de Mídia On sem planilha gravada, sem versão aprovada e sem job vivo passa à tradicional, com o planejado de todas as linhas (fora as de save) igual ao orçado; fora desse caso devolve nulo e não mexe em nada. Na produção, 5 orçamentos e 6 linhas (todas com o planejado em R$ 0,00) passaram em 30/11; no Sandbox, 1 orçamento vazio.
- `vw_parametros_do_job.comissao_digital_base`; `imposto_do_digital(...)`; `vw_job_rentabilidade` com o imposto previsto e o realizado do digital linha a linha e o custo do B das plataformas pelas PPs.

## Fora

- Exportação e importação da planilha de mídia continuam desligadas (também na Mídia On).
- A trava "a soma das PPs fecha a nota" (`exigeSomaIgualAoOrcado`) segue só no A · Repasse; o B das plataformas não tem trava de valor (D8).
- A troca para a planilha de mídia continua barrada quando o orçamento tem job, mesmo cancelado (`trocar_planilha_da_midia`); na produção, o "Ânima | Una BH | Mídia Unidades 4T 26" (job UNA-1001/26 cancelado) passou à tradicional, mas não troca para a de mídia.

## Conferido no Sandbox (30/11/2026)

No projeto `P-0006/26 · Teste`, pelos fluxos da tela:

- **Mídia On na planilha de mídia** ("ZZ Teste Mídia On digital (287)", job `TET-1009/26`): o campo Planilha aparece com o serviço Mídia; o "Novo meio" lista só Portais, Plataformas e Programática; o veículo de teste (`FORNECEDOR 901 EXEMPLO`) virou veículo por "Usar este cadastro".
- **Conta do digital:** linha A com verba 10.000 sobre a nota → honorários 1.200,00, imposto 291,24, total 11.491,24. Com a comissão sobre o veiculado e 12,15% → veiculado 8.785,00, honorários 1.054,20, imposto 255,85, total 11.310,05. Linha B com verba 5.000 → veiculado 4.392,50, honorários 527,10, imposto 1.341,42 (sobre verba + honorários), total 6.868,52. Fechamento: faturamento previsto 8.178,58, custo planejado 15.000,00, resultado 1.581,30 (8,7%).
- **% retido:** com a comissão sobre o veiculado e a linha sem %, a coluna fica destacada, o rodapé diz "1 linha está sem o % retido…" e o Aprovar desliga; com o %, libera. Com a comissão sobre a nota, a coluna some e nada trava. O % gravado no cadastro (12,15) veio na linha nova.
- **Aprovação e job:** foi ao Comitê (8,7%) e o admin aprovou; a abertura veio com previsão de recebimento de 8.178,58, custo previsto 5.000,00 (só a nota em B), imposto 1.597,28; as linhas do job copiaram conta, % e planejado = verba. No job: "Veículos de dezembro" com AP e PI "Não se aplica", "B · Bi-tributação" e "Vem pela PP do repasse: falta gerar"; o "Gerar PP" aparece só na linha B e a PP nasce com R$ 5.000,00 e o fornecedor da linha (cancelada sem gravar).
- **Tradicional na Mídia Off** ("ZZ Teste Mídia Off tradicional (287)"): datas opcionais; tipos A · Direto, A · Repasse, B e D; o planejado copia o orçado (1.000) e a célula não abre.
- **Troca:** no "Editar", trocar para a planilha de mídia pediu as datas e o pop-up "Trocar a planilha?" (1 item); confirmado, o item e o agrupamento sumiram, o mês de dezembro nasceu e a auditoria `orcamento.planilha_trocada` gravou. A Mídia Off na planilha de mídia lista os meios de antes. Com a versão aprovada, o "Editar" do orçamento já fica desligado.

### Revisão de 30/11/2026, conferida no Sandbox

- **PP do B vazia:** no TET-1009/26, a PP nova da linha B veio sem valor ("preencha os três campos"), com o fornecedor e o serviço; gerada com R$ 4.500 (abaixo da nota de 5.000) sem trava (PP-00961). O resultado realizado foi a R$ 2.081,30 (18.178,58 − 1.597,28 − 10.000 − 4.500).
- **Orçamentos de antes:** a migration passou 6 orçamentos (5 na produção, 1 no Sandbox) e as 6 linhas ficaram com o planejado = orçado; os aprovados e os com job ficaram intocados.
- **Mídia On na tradicional** ("ZZ Teste Mídia On tradicional (287)", job TET-1010/26): tipos A · Direto, A · Repasse, B e D; planejado = orçado (1.000 e 2.000); no "Editar", Mídia On → Mídia Off → Mídia On com a tradicional e 2 itens, sem pop-up e sem apagar nada. No job: o planejado não abre na fila da abertura; a edição do financeiro na abertura (Meta 1.000 → 1.200) e a errata do GP (Influenciador 2.000 → 2.500 e item novo de 300, tipos A, AR, B e D) gravaram o planejado igual ao orçado; o B tem "Gerar PP" (pela calha) e o A não.
- **Recusa do servidor:** a troca chamada direto pelo cliente do Supabase da página, como admin, devolveu "Com versão aprovada, a planilha não muda." (aprovado sem job) e "Este orçamento já tem job: a planilha não muda mais." (TET-1009/26), sem mexer em nada.
- **% do cadastro:** com o cadastro de 12,15% para 10%, as linhas que já existiam (outubro, dezembro e o job) ficaram em 12,15%, e a linha nova veio com 10%; o cadastro voltou a 12,15%.
- **Programática e envio só com a NF** ("ZZ Teste Mídia On digital outubro (287)", job TET-1011/26): a programática fez 2.000 + 240 de honorários, sem imposto; a abertura deu custo previsto R$ 0,00 e imposto R$ 43,69. Em "Veículos de outubro", AP e PI "Não se aplica" e "Falta NF" com o envio desligado; com a NF 9301 anexada, "Documentos completos" e o envio de outubro gravou R$ 463,69 (honorários + imposto do digital).
