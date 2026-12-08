# 300 — A planilha tradicional do serviço Mídia é a planilha mensal

**Data:** 2026-12-07
**Status:** aceita e implementada em 07/12/2026 (protótipo "Mídia na planilha tradicional · mensal" aprovado pelo Tiago: "Então está aprovado, pode implementar").
**Quem decidiu:** Tiago (07/12/2026). O pedido: "Não quero que crie uma terceira opção. Quero que a tradicional já funcione automaticamente com o modelo mensal."
**Migration:** `20261207970001_midia_tradicional_mensal.sql`.
**Relacionadas:** [287](287-planilha-escolhida-no-servico-midia.md) (a planilha escolhida no serviço Mídia e a regra da tradicional), [078](078-orcamento-mensal-fee-e-always-on.md) (a planilha mensal), [219](219-os-tres-meses-do-trimestre.md) (os meses do trimestre e o mês novo pela errata).

## O problema

Uma GP não encontrava onde pôr outubro, novembro e dezembro no orçamento "Ânima | Una BH | Mídia 4T 26" (P-0018/26-01, Mídia On na planilha tradicional). A tradicional era o modelo nacional, sem meses: um grupo só, e o job faturava uma vez. No serviço Mídia, só a planilha de mídia tinha meses.

## Decisões

| # | Tema | Decisão |
|---|---|---|
| D1 | O modelo | No serviço Mídia, a **Planilha tradicional** passa a ser a planilha **mensal** do Fee e do Always On: meses, Total, "Copiar itens de outro mês", "Editar meses" e, no job, faturamento por mês. O campo "Planilha" continua com as duas opções; não há opção nova. Vale para a Mídia On e para a Mídia Off. |
| D2 | A regra da 287 | Continua: tipos A · Direto, A · Repasse, B e D; o planejado é o orçado, travado, em cada mês (gatilho `planejado_espelha_orcado`, que lê `planilha_midia`, não o modelo). |
| D3 | O período | Como no Fee e no Always On: obrigatório e dentro de um trimestre civil; o Fim vem com o último dia do trimestre; os meses nascem do período. Campanha que passa do trimestre vira um orçamento por trimestre (recomendação aprovada com o protótipo). Mês sem item trava a aprovação. |
| D4 | Os orçamentos que já estavam na tradicional | Ganham os meses do período, com as linhas no 1º mês e os outros meses vazios (a GP usa o "Copiar itens"): o mesmo que a troca para o mensal já fazia. O total não muda. Na produção, 5 orçamentos (P-0011/26-01, P-0018/26-01, P-0019/26-01, P-0041/26-01, P-0184/26-02), nenhum aprovado nem com job vivo; o job cancelado UNA-1001/26 seguiu o mês dos agrupamentos. No Sandbox, o P-0006/26-49 e o job TET-1010/26 (novembro). O P-0006/26-18 (Sandbox, sem período) ficou sem meses: entram pelo "Editar meses". |
| D5 | A Mídia de antes da escolha | O orçamento de Mídia aprovado antes da 287 (planilha nula) segue nacional, pela categoria. No "Cancelar aprovação" ele adota a tradicional já com os meses; se o período falta ou passa do trimestre, fica como está. |
| D6 | Troca da planilha | Mídia ↔ tradicional segue a 287 (só sem versão aprovada e sem job vivo; com itens, pede confirmação e apaga os itens); a troca refaz os meses do período nas duas planilhas. Não pergunta também "entrar no mensal": a pergunta é a da troca. |
| D7 | Visão agregada | Como o Fee e o Always On, o orçamento de Mídia na tradicional nasce só na tela "Novo orçamento". |

## Banco

- `modelo_efetivo_da_planilha`: 'tradicional' → 'mensal'. Por ela leem o trimestre dos meses, os limites da versão, a alteração da mídia e a rentabilidade.
- `registrar_errata_do_job`: o mês novo pela errata (219) lia o modelo da categoria; lê o efetivo.
- `trocar_planilha_da_midia`: exige os meses nas duas planilhas e os recria.
- `adotar_planilha_tradicional_da_midia`: cria os meses do período e põe os agrupamentos no 1º mês; sem período num trimestre, devolve nulo.

## Código

- `modeloEfetivoDaPlanilha` (`lib/types.ts`): 'tradicional' → 'mensal'.
- `PlanilhaMensal` recebe `midiaTradicional` (passava `false` fixo).
- Leituras do modelo que pegavam a categoria e passam ao efetivo: conferência da planilha na abertura do financeiro, saves da abertura e do pop-up do Comitê de saves, errata (trava dos meses enviados), alteração do financeiro (parâmetros), histórico do job e o arquivo da exportação do projeto.
- Formulário do orçamento: na edição, a planilha que não muda mantém o modelo de hoje (D5); a troca da planilha não dispara a pergunta do mensal (D6).

## Fora

- A exportação e a importação de planilha dos orçamentos mensais seguem como no Fee e no Always On.
