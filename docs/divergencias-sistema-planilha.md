# Divergências entre o sistema e a planilha financeira

Uma entrada por diferença entre o que o sistema mostra e o que a planilha mostra no histórico (decisão 211). Cada entrada diz de quanto é a diferença, por que ela existe, qual número vale e como explicar para a gestão.

**Base desta versão:** planilha `Fin. Conta Califórnia (6).xlsx`, exportada em 01/11/2026; sistema com as cargas ativas de 02/11/2026, 66.112 linhas. Os valores são sempre planilha menos sistema, salvo indicação.

**Como manter:**

- Toda diferença encontrada numa conferência entra aqui antes de a conferência ser dada por encerrada.
- Cada versão nova da planilha pede refazer a conferência e atualizar os valores. Quando o valor for de outra versão, a entrada diz qual.
- A decisão 211 não é reescrita: o código da entrada vai ao lado da frase.
- O repositório é público. Aqui ficam só totais. A tabela mensal do repasse aos sócios e as linhas da planilha ficam fora do repositório.

**Tipos:** regra do sistema, omissão da planilha com prova, falta carregar, pendência de conciliação e erro do sistema. "Omissão da planilha" só é usada com a fórmula ou o texto da célula como prova.

## Onde a conferência está

Cada célula de cada relatório se decompõe em:

```text
planilha − previsões − falta carregar − diferença de regra = sistema
```

| Conferido em 02/11/2026 | Resultado |
|---|---|
| Células comparadas: DRE, regional, rentabilidade e faturamento | 25.927; a soma fecha em todas |
| Diferença de regra sem explicação | Nenhuma |
| Coluna Sistema contra o banco | Igual: 66.112 linhas, a mesma soma de `valor` e os mesmos 1.013 agregados da DRE |
| Linhas até 30/09/2026 | 64.038 na planilha e no sistema, com o mesmo valor, data, Tipo e job; 24 têm texto diferente (DIV-029) |
| Cargas até 01/11, no mesmo dia (decisão 211) | "Falta carregar" zero em toda célula de 2026; o banco devolve os 1.017 agregados da simulação |

**O 3T está carregado.** O que ainda separa a planilha do sistema em 2026 são as previsões (DIV-005) e o que falta carregar: linhas depois do extrato de cada conta, PPs e jobs ainda sem lançamento. Em 2026, faltam carregar R$ 2.794.419,25 de receita na Agência California, R$ 28.043,02 na CCH e R$ 751,58 na Hitlab.

Rentabilidade: 2.738 jobs de 2023 a 2026. As abas de 2021 e 2022 ficam de fora, porque o histórico começa em 2023 (DIV-025). Faturamento: 2.240 jobs com nota.

## Lista

| Código | Relatório e linha | Tipo | Diferença | Situação |
|---|---|---|---|---|
| DIV-001 | DRE 2026 · Distribuição de lucro | Omissão da planilha com prova | R$ 630.000 | Decidido: o sistema fica líquido |
| DIV-002 | Mútuo GoCrazy → California · trimestre do Tipo | Regra do sistema | R$ 1.400.000 em outro Tipo; saldo igual | Decidido: um trimestre só |
| DIV-003 | Mútuo de R$ 600.000 · data na GoCrazy | Regra do sistema | 1 dia; valor igual | O sistema usa a data do banco |
| DIV-004 | IOF de R$ 2.549,69 · fornecedor | Falta carregar | Sem valor; só o campo | Aberta: falta a Receita Federal no cadastro |
| DIV-005 | Todos os relatórios · previsões | Regra do sistema | Varia | A DRE com previsões mostra igual à planilha (decisão 232) |
| DIV-006 | DRE 2026 · Custo tributário, 1T | Regra do sistema | R$ 10.250,20 | O sistema conta o crédito |
| DIV-007 | DRE 2026 · Empréstimo à Hitlab | Regra do sistema | R$ 885.056,82 no 2T e R$ 832.077,29 no 3T (planilha de 23/11) | O sistema soma todas as contas |
| DIV-008 | DRE 2026 · Mútuo interno | Regra do sistema | ±R$ 350.000; efeito líquido zero | O sistema soma as duas pontas |
| DIV-009 | DRE 2026 · CCH, total do ano | Omissão da planilha com prova | R$ 96.801,75 de receita e R$ 85.324,72 de custo | O sistema soma os trimestres |
| DIV-010 | DRE 2024 · Perda, 3T | Regra do sistema | R$ 40.000 | Digitado na fórmula, sem lançamento |
| DIV-011 | DRE 2024 · Despesa administrativa, 4T | Erro do sistema | R$ 147,10 | Linha fora da padronização, a corrigir |
| DIV-012 | DRE 2023 · CCH, custo tributário, 4T | Omissão da planilha com prova | R$ 58.426,45 | O sistema conta o débito |
| DIV-013 | DRE 2024 · Hitlab, receita financeira, 3T | Regra do sistema | R$ 389,63 | O sistema desconta o débito |
| DIV-014 | DRE · Posição da bonificação | Regra do sistema | Só no subtotal | O lucro líquido não muda |
| DIV-015 | DRE 2026 · Texto com espaço sobrando | Omissão da planilha com prova | Oito casos, abaixo; no 3T, R$ 4.800,00 no lucro líquido | O sistema apara o texto |
| DIV-016 | DRE · Hitlab, reinvestimento do ano | Omissão da planilha com prova | Coluna do ano em zero | O sistema soma os trimestres |
| DIV-017 | Regional · Rateio fora do percentual | Regra do sistema | 22 células | O sistema usa o percentual do ano |
| DIV-018 | Regional · Benefício e projetos no Fechamento | Regra do sistema | 51 células; os projetos da CCH no 3T 2026 resolvidos | O sistema rateia pelo faturamento; os projetos seguem o Fechamento |
| DIV-019 | Regional · Gerencial da CMH em 2023 e 2024 | Regra do sistema | 35 células | O sistema usa a regional do lançamento |
| DIV-020 | Regional · Gerencial 26: coluna BH e CMH | Regra do sistema | R$ 96.140,46 por trimestre e ajustes | O sistema não reproduz a coluna |
| DIV-021 | Regional · Coluna Doc. da BB Go Crazy | Regra do sistema | R$ 147,50 e R$ 97,00 | Ficam sem regional |
| DIV-022 | Rentabilidade · Investimentos da CCH | Regra do sistema | R$ 2.545.888,27 | Decidido: ficam na DRE |
| DIV-023 | Rentabilidade e faturamento · Nota fora da fórmula do job | Regra do sistema | 106 células | O sistema liga a nota ao job |
| DIV-024 | Rentabilidade · Fórmulas das abas | Regra do sistema | 589 células | O sistema usa uma conta só |
| DIV-025 | Todos os relatórios · Lançamento antes de 2023 | Regra do sistema | Linhas com data até 2022 | Fora do histórico por decisão |
| DIV-026 | Rentabilidade · Crédito no Tipo de custo | Regra do sistema | R$ 40.327,00 | O resultado é o mesmo |
| DIV-027 | Rentabilidade · TOTAL CO da Hitlab sem o PayPal | Omissão da planilha com prova | R$ 111.226,89 e R$ 117.718,80 | O sistema soma todas as contas |
| DIV-028 | Rentabilidade · Job em duas linhas | Regra do sistema | R$ 4.760,00 e R$ 4.132,50 | O sistema junta as linhas |
| DIV-029 | Extrato · Texto de 24 linhas até 30/09 | Falta carregar | Sem valor | Aberta: entra se a carga do 3T for refeita |
| DIV-030 | Conciliação · PP-00163 | Regra do sistema | R$ 750,20 | Vale a baixa da PP |
| DIV-031 | Conciliação · PP-00276 | Regra do sistema | R$ 3.000,00 | O job existe como QPC-1001/26 |
| DIV-032 | Jobs · Três códigos diferentes | Regra do sistema | Sem valor | Mesmo job nos dois lados |
| DIV-033 | Extrato · Datas entre banco e planilha | Regra do sistema | Seis lançamentos | O sistema usa a data do banco |
| DIV-034 | Extrato · Tarifas agrupadas | Regra do sistema | Mesmo total | O sistema segue o banco |
| DIV-035 | XP · Resgates fora da planilha | Omissão da planilha com prova | R$ 3.000.963,93 e R$ 2.000.895,65 | Só o extrato confirma |
| DIV-036 | Paypal · R$ 12.873,47 | Falta carregar | R$ 12.873,47 | Aberta: até o lançamento |
| DIV-037 | Contas a pagar · Retenção em quatro PPs | Pendência de conciliação | R$ 267.236,00 | Aberta: falta decidir |
| DIV-038 | Extrato · Estorno de 02/10 | Pendência de conciliação | R$ 4.200,00 no saldo | Aberta: o saldo do sistema fica abaixo |
| DIV-039 | Extrato · Centavos | Regra do sistema | 1 ou 2 centavos em 11 linhas | Decidido: pendentes até a fase da interface |
| DIV-040 | Extrato · Linhas que só fecham em conjunto | Pendência de conciliação | R$ 95.780,30 e R$ 39.901,46 | Decidido: pendentes até a fase da interface |
| DIV-041 | Extrato · Um pagamento, vários favorecidos | Pendência de conciliação | Quatro pagamentos | Aberta: quando os jobs entrarem |
| DIV-042 | Extrato · Saída sem linha na planilha | Pendência de conciliação | R$ 4.200,00 | Resolvida: só o extrato parcial tinha a linha; ignorada em 02/11 |
| DIV-043 | Extrato · Seis linhas sem Tipo na planilha | Pendência de conciliação | R$ 160.546,59 e R$ 464,72 no saldo | Aberta: falta saber o que são |
| DIV-044 | Extrato · Entradas e saídas de 26 a 30/10 sem linha na planilha | Pendência de conciliação | +R$ 76.533,34 e −R$ 36.386,97 | Aberta: falta saber o que são |
| DIV-045 | Extrato · Linhas da planilha de 27/10 a 01/11 sem linha no banco | Pendência de conciliação | −R$ 66.923,42 no saldo | Aberta: o extrato até 03/11 não as tem |
| DIV-046 | Regional · CCH, custo operacional da Agency no 3T | Omissão da planilha com prova | R$ 7.000,01 | Resolvida na planilha de 23/11: bate |
| DIV-047 | Contas a pagar · PP-00040, 2ª parcela | Pendência de conciliação | R$ 7.250,00 | Aberta: paga no banco, aberta no sistema |
| DIV-048 | Jobs do 4T · DEE-1001/26 em duas linhas da Res. Jobs CMH 2026 | Omissão da planilha com prova | R$ 5.136.840,56 e R$ 3.191.394,56 de receita | Aberta: qual linha é cada job; pode contar duas vezes no fluxo |
| DIV-049 | Jobs do 4T · Código de job cancelado na planilha | Omissão da planilha com prova | R$ 230.000,00 e R$ 309.011,95 | A carga já liga ao job ativo; corrigir a planilha |
| DIV-050 | Jobs do 4T · Código antigo na planilha | Omissão da planilha com prova | Três jobs | A carga já liga ao código novo; corrigir a planilha |
| DIV-051 | Jobs do 4T · Código vazio na planilha | Omissão da planilha com prova | Dois jobs | A carga já liga pelo nome; corrigir a planilha |
| DIV-052 | Jobs do 4T · Jobs do sistema fora da planilha de 01/11 | Omissão da planilha com prova | R$ 225.508,36 | Só no sistema até a próxima versão da planilha |
| DIV-053 | Jobs do 4T · Universal: um job da planilha virou três | Pendência de conciliação | R$ 129.800,00 a mais previstos no sistema | Aberta: versão de 04/11, ainda não carregada |
| DIV-054 | Fechamento 3T · A consolidada não fecha com as DREs | Omissão da planilha com prova | R$ 238.887,78 no lucro após investimentos | Decidido: a consolidada é a soma das DREs |
| DIV-055 | Regional e Fechamento 3T · Custo da CCH pago pela XP California | Omissão da planilha com prova | R$ 242.299,11 no custo da Doca | Vale o sistema; aguarda a correção na planilha, por quem a mantém |
| DIV-056 | DRE 3T · Custo da California com o Tipo "CO  3T 2026" | Omissão da planilha com prova | R$ 4.800,00 no lucro líquido da California | Vale o sistema; aguarda a correção na planilha, por quem a mantém |
| DIV-057 | Regional e Fechamento 3T · Trimestre do Tipo diferente do trimestre do job | Omissão da planilha com prova | R$ 1.872,85 no custo de SP e R$ 945,15 no do RJ (a receita da Agency foi corrigida em 30/11) | Caso de SP decidido e aplicado no sistema: vale o trimestre do job (4T); os outros seguem o Tipo |
| DIV-058 | Regional e Fechamento 3T · Regional da CCH marcada só na coluna Reg | Omissão da planilha com prova | R$ 23.630,07 de custo fixo TD, R$ 1.056,90 de despesa administrativa e R$ 205,38 de imobilizado | Vale o sistema; aguarda a correção na planilha, por quem a mantém |
| DIV-059 | NFs da Fin · PIS e COFINS da aba Faturamento sem seguir o item da nota | Omissão da planilha com prova | Três percentuais digitados linha a linha nas 284 notas desde 01/10 | Vale o item da nota (XML ou PDF); notas reemitidas em 30/11; o financeiro define o percentual de cada nota |
| DIV-060 | NFs da Fin · Valor da NF errado na aba Faturamento | Omissão da planilha com prova | 6470 e 6471 trocadas entre si; R$ 0,99 na 6439; R$ 0,01 na 6504 | Vale a nota; o sistema seguiu o XML em 30/11; aguarda a correção na planilha |
| DIV-061 | NFs da Fin · Emissão e vencimento em 2027 na aba Faturamento | Omissão da planilha com prova | Emissão da 6496, 6497, 6498 e 6501; vencimento da 6514 | Vale 2026, como na nota; aguarda a correção na planilha |
| DIV-062 | NFs da Fin · Nota emitida duas vezes na prefeitura (6531 e 6532) | Pendência de conciliação | R$ 12.937,00 | O sistema tem só a 6532; o financeiro cancela uma das duas na prefeitura |
| DIV-063 | NFs da Fin · Nota em dobro ou com número trocado no sistema | Erro do sistema | 6475 (R$ 535.000,00), 6481 × 6483, 6406, 6415, 6421 e 6445 | Cópias canceladas e reemitidas em 30/11 e 01/12; o item das notas de outubro espera o XML de outubro |
| DIV-064 | NFs da Fin · Número da NF errado nas abas de conta | Omissão da planilha com prova | Linhas das contas BB e Santander citam outra nota; Fortaleza de setembro com a numeração antiga | Vale o número da nota; aguarda a correção na planilha |
| DIV-065 | NFs da Fin · Previsão de recebimento diferente do valor da nota | Omissão da planilha com prova | R$ 10,00 na 6461, R$ 0,20 na 6315, R$ 1,58 na 6407 e R$ 0,01 na 6303 | Vale a nota; aguarda a correção na planilha |
| DIV-066 | NFs da Fin · Valor do job diferente da soma das notas | Regra do sistema | R$ 0,01 no AMB-1014, R$ 6.213,50 no WAR-1003 e R$ 0,02 no ANI-1008; a 6513 foi zerada em 22/12; em dezembro, R$ 0,01 no ANI-1013, no ASO-1004 e no AMB-1097, R$ 1,39 no AMB-1091, R$ 0,04 no IFO-1001, R$ 0,78 no AMB-1119, R$ 0,01 no COL-1001, no COL-1005 e no MOR-1003 e R$ 90,44 a mais de nota no ANI-1001 | Decididos pelo Tiago (30/11 e 01/12); a 6513 foi dividida entre os três jobs em 22/12, como a Fin de 20/12; dezembro pelo ajuste mais próximo (Tiago, 21/12) |
| DIV-067 | NFs da Fin · Tomador da nota diferente do cliente da planilha | Regra do sistema | Sem valor: só o tomador | O sistema segue o tomador do XML; notas corrigidas em 30/11 e 01/12 |
| DIV-068 | NFs da Fin · NF 58 da GoCrazy recebida com retenções que a planilha não prevê | Omissão da planilha com prova | R$ 49.948,53 de retenções (436.231,60 na nota, 386.283,07 no banco) | Vale o banco; baixa com retenções em 30/11; aguarda a correção na planilha |
| DIV-069 | DRE 2T, 3T e 4T · Bloco de tributos de 30/10 da GoCrazy em dobro | Omissão da planilha com prova | 3T: R$ 227.461,78 no lucro líquido da California, R$ 58.354,44 no da CCH e R$ 46.256,32 no da Hitlab | Vale o sistema, sem a cópia; aguarda a correção na planilha, por quem a mantém |
| DIV-070 | NFs da Fin · Um job da planilha e dois no sistema com o mesmo nome (Deezer - Sessions Pacubra) | Regra do sistema | R$ 1.290.498,32 lançados no DEE-1002 em 23/11 | Vale o DEE-1001; notas movidas em 30/11; falta dar nomes diferentes aos dois jobs no financeiro |
| DIV-071 | NFs da Fin · Recebimento do "Sequencial Mídia 2T" da Ambev sem NF na aba Faturamento | Pendência de conciliação | R$ 136.416,00 e R$ 17.734,08 em 03/11 | Explicada pela Fin de 01/12 (NFs 5872 e 5873); nada a mudar no sistema |
| DIV-072 | NFs da Fin · Reembolso de R$ 268,35 pago duas vezes (PP-01028) | Omissão da planilha com prova | R$ 268,35 no custo do job | Vale o sistema, que cobra a devolução; aguarda o financeiro confirmar |
| DIV-073 | NFs da Fin · Job da planilha com outro nome no sistema (Ambev - Coffee Break 2 SP) | Regra do sistema | R$ 509,06 (NF 6474) | Registrada no AMB-1076 e no AMB-1056 em 01/12; falta ligar a chave da planilha ao AMB-1056 ou dar a ele o nome da planilha |
| DIV-074 | NFs da Fin · Uma NF registrada em partes no sistema, com o mesmo número | Regra do sistema | Sem valor: a soma das partes é a nota (6222, 6445, 6513 e, em dezembro, 11 notas) | Decidido pelo Tiago; somar as partes antes de comparar com a planilha ou o XML |
| DIV-075 | NFs da Fin · Tomador tirado do PIX, sem XML (6267 e 6268) | Pendência de conciliação | Sem valor: só o tomador | Pelo PIX, com o OK do Tiago (01/12); confirmar com o XML de setembro |
| DIV-076 | NFs da Fin · Notas da Nacional Gás sem job na Fin (6528, 6529, 6530, 6629 e 6630) | Omissão da planilha com prova | R$ 11.179,53 em cinco notas | Presas ao job da planilha (decisão 276); aguarda o financeiro abrir o job e a planilha pôr o nome |
| DIV-077 | Conciliação de outubro · Carrinho do Trident lançado no job Boca Rosa na Fin | Omissão da planilha com prova | R$ 6.000,00 de custo no job errado | Vale o job da PP (HOU-1001); aguarda o financeiro trocar o job da linha |
| DIV-078 | Conciliação de outubro · Tarifa bancária da Fin sem débito no extrato (30/10) | Omissão da planilha com prova | R$ 35,64 | No só DRE (01/12, Tiago); se o extrato não mostrar a cobrança, sai do DRE no relatório final |
| DIV-079 | Conciliação de outubro · Rendimento lançado na conta corrente do BB, que entrou na aplicação | Omissão da planilha com prova | R$ 21,17 | No só DRE (01/12, Tiago); resolvida em 29/12: entrou no saldo inicial do Rende Fácil |
| DIV-080 | Extrato · Saldo de setembro da Santander California acima do movimento na Fin de 29/11 | Omissão da planilha com prova | R$ 12.369,61 no saldo de 30/09 | Corrigido na Fin de 01/12; recarregar o 3T com ela é decisão do Tiago |
| DIV-081 | Fechamento 2025 · Gastos fixos da Hitlab no 2T, 3T e 4T | Omissão da planilha com prova | R$ 181.302,45 a menos de gastos fixos no ano (lucro da Hitlab maior na consolidada) | Vale o sistema (a DRE HIT); aguarda a correção na planilha, por quem a mantém |
| DIV-082 | Conciliação de novembro · Retenção destacada na NF e não descontada no pagamento (5 NFs) | Pendência de conciliação | R$ 1.239,15 de imposto ainda a recolher | Vale o pagamento cheio (planilha, sistema e banco batem); a guia entra como avulso quando chegar (Tiago, 14/12) |
| DIV-083 | NFs da Fin de 20/12 · Valor da NF na aba Faturamento diferente da nota | Omissão da planilha com prova | Fortaleza 1: R$ 498,14 (a planilha tem o líquido); 6687: R$ 6,00; 6692: R$ 0,36; 6631: R$ 0,04; GoCrazy 72 e 6694: R$ 0,01 | Vale a nota (XML); registradas pelo XML em 21/12; aguarda a correção na planilha |
| DIV-084 | NFs da Fin de 20/12 · NF 6641 registrada no sistema R$ 0,01 abaixo da nota | Erro do sistema | R$ 0,01 (R$ 55.161,54 no sistema, R$ 55.161,55 na nota e na planilha) | Registrada em dezembro pelo financeiro; corrigir é decisão do Tiago |
| DIV-085 | NFs da Fin · NF 402 no job Artístico (AMB-1001) | Regra do sistema | Sem valor no total: R$ 406.542,81 mudam de job | Corrigido em 22/12 (Tiago); a planilha tem um job só |
| DIV-086 | NFs da Fin · Notas do AMB-1028 acima do previsto do sistema | Regra do sistema | R$ 394.927,31 | Em aberto: subir só o orçado deixaria o job sem o custo da parte antiga; decisão do Tiago |
| DIV-087 | NFs da Fin · NF por valor diferente da versão aprovada (3 jobs) | Regra do sistema | AMB-1009: R$ 0,01 (eram R$ 1.000,00); AMB-1052: zero (eram R$ 375,80); AMB-1015: R$ 938,37 | AMB-1009 e AMB-1052 ajustados em 22/12 (Tiago); o AMB-1015 está finalizado e não aceita ajuste |
| DIV-088 | NFs da Fin de 22/12 · Notas do GOO-1010 acima do previsto | Regra do sistema | R$ 3.793,00 | Registradas como na planilha em 22/12, sem ajuste e sem mexer na 6222 (Tiago) |
| DIV-089 | NFs da Fin de 22/12 · Parte da NF 6682 no Lives Shop AON 3T, e não no 4T | Regra do sistema | Sem valor no total: R$ 13.355,40 mudam de job | No sistema é do COL-1001 (Tiago, 22/12) |
| DIV-090 | NFs da Fin de 22/12 · 6628 cancelada e número da nota da Pátria | Erro do sistema | 6628: R$ 12.970,00 em aberto no sistema; Pátria: sem valor (6694 no sistema, 6696 na planilha) | Em aberto: corrigir é decisão do Tiago |
| DIV-091 | NFs da Fin de 22/12 · Ânima 6606 e 6607, de dezembro de 2025, sem job na Fin | Omissão da planilha com prova | R$ 35.000,00 em duas notas | Presas a um job só da planilha (decisão 276); falta o financeiro pôr o nome do job e confirmar com a cliente a NF 5581, de R$ 40.000,00, em aberto |
| DIV-092 | Sete notas em aberto refeitas no job do sistema, com nome diferente do da Fin em cinco delas | Nome do job diferente e ajuste de centavos | R$ 0,25 no AMB-1084 | Notas nos jobs certos desde 22/12; falta corrigir o nome do financeiro do AMB-1074 |
| DIV-093 | Cinco notas já recebidas que o sistema não ligava ao job (6178, 6212, 6353, 6465 e 6466) | Nota presa ao job da planilha ou ao mês errado | R$ 278.671,66 em cinco notas; R$ 95.671,66 repetidos na fila de faturamento | Quatro ligadas em 22/12 (R$ 272.706,70); a 6465 (R$ 5.964,96) aguarda a empresa certa do UNA-1004 |

---

## O fechamento do 3T de 2026: a lista (30/11/2026)

Pedido do Tiago para o fechamento: todas as divergências do 3T de 2026 com a Fin. Conta e o Fechamento, cada uma no modelo da DIV-055. Planilhas exportadas em 29/11 (as duas são iguais no 3T); sistema com previsões, conferido em 30/11 no banco, na DRE e no resultado por regional do histórico. As linhas citadas são da versão de 29/11. A página para apresentar e repassar a quem mantém a planilha é privada (claude.ai, "Divergências do 3T 2026").

| Código | Divergência | Onde aparece | Valor (R$) | Efeito | Qual vale | O que corrigir (para quem mantém a planilha) |
|---|---|---|---:|---|---|---|
| DIV-056 | Tipo `CO  3T 2026`, com espaço duplo | DRE da California | 4.800,00 | Lucro líquido | Sistema | Conta Santander Califórnia, linha 59481: Tipo `CO 3T 2026` |
| DIV-069 | Bloco de tributos de 30/10 da GoCrazy em dobro | DRE da California, da CCH e da Hitlab | 332.072,54 | Lucro líquido | Sistema, sem a cópia | Santander Go Crazy: apagar as linhas 4245 a 4268 (a cópia) |
| DIV-057 | Custo de SP com o Tipo do 3T num job do 4T | DRE da California | 1.872,85 | Lucro líquido | 4T, o do job (exceção) | Linha 41884: confirmar a troca de `DA 1T 2026`; se intencional, Tipo `CO 4T 2026`; se não, voltar a `DA 1T 2026` |
| DIV-001 | Distribuição de lucro sem a entrada da Santander GoCrazy | DRE da California | 270.000,00 | Abaixo do lucro | Sistema | Aba DRE, linha 630: somar o crédito na coluna SS SANTANDER (F, T, AH, AV) |
| DIV-007 | Empréstimo à Hitlab sem a Santander GoCrazy | DRE da California | 832.077,28 | Abaixo do lucro | Sistema | Aba DRE, linha 633: trocar o `n/a` da coluna SS SANTANDER (F, T, AH, AV) pela soma das outras contas |
| DIV-015 | Empréstimo à CCH com o Job `CMH 3T 2026 ` | DRE da California | 9.660,03 | Abaixo do lucro | Sistema | Linhas 53794, 55295, 55845, 55847 e 58665: tirar o espaço do fim do Job |
| DIV-055 | Custo da CCH pago pela XP California | Regional da CCH (Doca) e consolidada | 242.299,11 | Regional | Sistema | Res. Jobs CMH 2026: coluna "DESP. XP" somada no TOTAL CO |
| DIV-058 | Regional da CCH só na coluna Reg | Regional da CCH e consolidada | 24.892,35 | Regional | Sistema | Coluna M: "TD" nas linhas 56504 e 56518; "DOC" nas 56542, 56550 e 56552 |
| DIV-057 | Custo do RJ com o Tipo do 4T num job do 3T | Regional da California (RJ) e consolidada | 945,15 | Regional | 4T, o do Tipo | Nada na DRE; no regional, só zera com o custo num job do 4T |
| DIV-020 | Coluna BH da Gerencial 26 | Regional (só a coluna BH) | 97.604,35 | Regional | Sistema | Nada: o sistema não tem a coluna BH |
| DIV-054 | Consolidada diferente da soma das DREs | Consolidada | 228.815,95 | Consolidada | Soma das DREs | AK134 sem o sinal de menos; receita financeira da CCH na linha 244 da DRE CMH Regional; o resto pelas linhas acima |

- **Lucro líquido do 3T:** California R$ 2.944.073,96 no sistema e R$ 2.947.001,11 no Fechamento (−R$ 2.927,15: DIV-056 e DIV-057); CCH R$ 648.015,44 e R$ 648.015,49 (frações de centavo da planilha); Hitlab e Ventura iguais. Corrigidos os dois Tipos da California, o 3T bate nas quatro empresas.
- **Depois da DIV-069 (30/11/2026, à noite):** o sistema tirou a cópia do bloco de tributos de 30/10 da GoCrazy. Lucro líquido do 3T no sistema: California R$ 2.716.612,18, CCH R$ 589.661,00, Hitlab R$ 1.926.208,67; o Fechamento segue com a cópia (California R$ 2.947.001,11, CCH R$ 648.015,49, Hitlab R$ 1.972.464,99). Corrigidas na planilha a DIV-056, a DIV-057 e a DIV-069, o 3T volta a bater nas quatro empresas.
- **Frações de centavo:** a aba DRE guarda valores com mais de duas casas (AG632 = −2.397.373,639; AH632 = 1.960.764,818), e por isso há diferenças de até R$ 0,05 por linha. Por isso o empréstimo à CCH difere R$ 9.660,08, e não R$ 9.660,03.
- **Já resolvidas no 3T:** os projetos da CCH na Agency, R$ 73.615,51 (DIV-018); a receita da Agency dos jobs das linhas 178 e 180 da Res. Jobs CMH 2026, que passaram a "4T" na planilha de 29/11 (DIV-057).

---

## Mútuo e distribuição de lucro

### DIV-001 · Distribuição de lucro: a entrada que paga o repasse aos sócios

- **Relatório:** DRE do histórico, Agência California, 2026. Afeta Distribuição de lucro e Reinvestimento no caixa. O lucro líquido não muda.
- **Diferença:** R$ 630.000 de entradas que a planilha não desconta: R$ 270.000 no 2T, R$ 270.000 no 3T e R$ 90.000 no 4T. Os R$ 90.000 do 4T estão na planilha e ainda fora das cargas.
- **Qual vale:** o sistema. Decidido pelo Tiago em 31/10/2026: a linha fica líquida, descontando a entrada. Quem mantém a planilha ainda precisa confirmar.

**Para a gestão:** a GoCrazy recebe da Community R$ 90.000 por mês, com nota, e repassa esse dinheiro aos sócios. A planilha conta a saída na Distribuição de lucro, mas desde maio deixa de contar a entrada, porque a fórmula da coluna da Santander GoCrazy na DRE só soma débitos. O fluxo de caixa da própria planilha conta essa entrada. O lucro líquido é o mesmo nos dois.

**O que é esse dinheiro:** a GoCrazy emite duas notas por mês, de R$ 25.000 e R$ 65.000, na aba Faturamento Go Crazy St André, sem cliente e com Obs. "DL". A Community paga por PIX. A GoCrazy repassa o líquido aos sócios e paga os impostos, tudo no Tipo DL. Não é mútuo: a planilha continua prevendo a volta integral dos R$ 1.500.000 em 31/12.

De abril a outubro entraram R$ 630.000,00 e saíram R$ 559.128,00 aos sócios e R$ 90.696,00 em impostos no Tipo DL. O efeito no caixa é −R$ 19.824,00, igual à soma das duas colunas da GoCrazy na linha 33 do fluxo da planilha.

Os dois R$ 630.000 são somas diferentes. A diferença da DRE são as seis entradas de maio a outubro na Santander GoCrazy e a de 01/11. Os R$ 630.000 de abril a outubro incluem a entrada de abril na BB GoCrazy, que a planilha soma.

**A prova na fórmula:**

| Onde | Coluna | Fórmula | Conta a entrada? |
|---|---|---|---|
| Aba DRE, linha 630 | BB GO CRAZY (J, X, AL, AZ) | débito e crédito | Sim, desde 2025 |
| Aba DRE, linha 630 | SS SANTANDER (F, T, AH, AV) | só débito | **Não** |
| FluxodeCaixa-2026, linha 33 | Go Crazy BB | débito e crédito | Sim |
| FluxodeCaixa-2026, linha 33 | Go Crazy Santander, janeiro a abril | só débito | Não, mas não havia entrada |
| FluxodeCaixa-2026, linha 33 | Go Crazy Santander, de maio em diante | débito e crédito | Sim |

O pagamento foi para a Santander GoCrazy em maio, o mês em que a fórmula do fluxo muda e a da DRE fica como estava. O fluxo fecha com o saldo inicial do mês seguinte em todos os meses de 2026, nas duas contas da GoCrazy.

**Como a célula fecha, trimestre a trimestre:**

| Trimestre | Planilha | − Previsões | − Falta carregar | − Regra | = Sistema |
|---|---:|---:|---:|---:|---:|
| 1T | −2.436,86 | 0,00 | 0,00 | 0,00 | −2.436,86 |
| 2T | −411.987,20 | −3.216,33 | 0,00 | −270.000,00 | −138.770,87 |
| 3T | −187.433,00 | −6.528,00 | −3.264,00 | −270.000,00 | +92.359,00 |
| 4T | −6.239.628,00 | −6.239.628,00 | +90.000,00 | −90.000,00 | 0,00 |

O 3T do sistema fica positivo porque a saída de 04/08 aos sócios está no Tipo DL 2T 2026, e a entrada do mesmo dia está no Tipo DL 3T 2026. O 2T fica com quatro saídas para três entradas, e o 3T com duas para três. No ano, isso se compensa.

**Para zerar:** na aba DRE, somar o crédito na coluna SS SANTANDER da linha 630 (F, T, AH, AV) e na mesma coluna da linha 664, de 2027, como já faz a coluna BB GO CRAZY.

**Onde está no sistema:** `lib/historico-financeiro/dre.ts`, `saida("DL", ...)`, com `-(debito-credito)` em todas as contas. A DRE só lê o histórico. Quando passar a ler os lançamentos do sistema, deve manter a mesma regra.

Desde a decisão 231 (02/11/2026), a entrada pode ser lançada no sistema, no Tipo 15 · 001 Notas de sócio, com o repasse aos sócios e os impostos da nota no mesmo subtipo. Até esta versão, nada foi lançado nele. A DRE segue lendo só o histórico, e a divergência continua: ela cresce R$ 90.000 por mês enquanto a fórmula da planilha não mudar. Quando a DRE ler o sistema, o trimestre vem da nota, e não da data do PIX, e o número da nota fica em `contas_avulsas.numero_nf`.

### DIV-002 · Mútuo GoCrazy → California: um trimestre só

- **Onde:** Extrato e Mútuos. A DRE lê só o histórico, então estes lançamentos não chegam nela.
- **Versão:** planilha de 30/10/2026; lançamentos MU-00002 e MU-00003, de 31/10.
- **Diferença:** R$ 800.000 e R$ 600.000. Na perna da GoCrazy a planilha usa `MÚTUO INT 4T 2026` (linhas 4056 e 4081); na da California, `1T 2026` (linhas 57350 e 57811). No sistema, as duas pernas ficam em 1T 2026. O saldo é o mesmo: R$ 5.507.800.
- **Qual vale:** o sistema, pela decisão 230, D4: o trimestre é o do mútuo original, um só para as duas pernas.
- **Para a gestão:** a planilha marcava o mesmo dinheiro em dois trimestres. O sistema marca um só, o do empréstimo original. Quanto a California deve à GoCrazy não muda.

### DIV-003 · Mútuo de R$ 600.000: data na GoCrazy

- **Versão:** planilha de 30/10/2026; MU-00003.
- **Diferença:** a linha 4081 da GoCrazy está em 20/10. O extrato das duas contas e a linha 57811 da California estão em 21/10.
- **Qual vale:** o sistema, 21/10, a data do banco.
- **Para a gestão:** o dinheiro saiu em 21/10, como mostra o banco. O valor não muda.

### DIV-004 · IOF de R$ 2.549,69: sem fornecedor

- **Versão:** planilha de 30/10/2026; lançamento de 15/10 pela linha do banco.
- **Diferença:** a linha 57296 tem Fornecedor Receita Federal. No sistema o campo fica vazio, porque não há esse cadastro e o lançamento do IOF não leva fornecedor. Valor, data, Tipo (`12 · Empréstimos`, T2) e empresa batem.
- **Situação:** aberta. O Tiago deixou o cadastro da Receita Federal para depois, em 02/11/2026.
- **Para a gestão:** falta só o nome do favorecido. O valor é o mesmo.

---

## DRE

### DIV-005 · Previsões

- **Diferença:** a planilha soma lançamentos com data futura, e o sistema traz só o realizado. Em receita, por ano:

| Empresa | 2023 | 2024 | 2025 | 2026 |
|---|---:|---:|---:|---:|
| Agência California | 79.725,98 | 270.612,34 | 2.122.551,01 | 36.125.559,41 |
| CCH | 24.925,44 | 23.000,00 | 578.153,31 | 14.876.817,09 |
| Hitlab | | 49.000,00 | 10.000,00 | 2.457.177,97 |

- **Qual vale:** o sistema, para o realizado. Desde a decisão 232 (02/11/2026), as previsões estão no sistema e a DRE tem o seletor "Só realizado / Com previsões": com previsões, a DRE do sistema dá a célula da planilha menos as outras divergências e o que falta carregar.
- **Para a gestão:** a planilha mistura o que aconteceu com o que se espera que aconteça. O sistema mostra as duas coisas separadas, e a previsão passa a realizada quando o banco mostra o pagamento ou o recebimento.

### DIV-006 · Custo tributário, 1T 2026

- **Diferença:** R$ 10.250,20, com o crédito negativo no custo tributário que a planilha ignora. O benefício do 1T no Fechamento carrega a mesma diferença.
- **Qual vale:** o sistema.
- **Para a gestão:** a planilha deixou de abater um crédito. O sistema abate.

### DIV-007 · Empréstimo à Hitlab

- **Diferença:** R$ 885.056,82 no 2T e R$ 832.077,29 no 3T, na planilha de 23/11 (19:40). Em 02/11 eram R$ 1.064.357,82 e R$ 528.850,34: a planilha mudou os lançamentos da Hitlab pagos pela Santander GoCrazy. A planilha deixa a Santander GoCrazy como "n/a" nessa linha. No 2T, mais R$ 2.500,00 de uma linha "HIT 2T 2026 " (DIV-015).
- **Qual vale:** o sistema, que soma todas as contas (decisão 211, "Uma regra só por linha").
- **Para a gestão:** a linha da planilha não olha uma das contas. No sistema o empréstimo aparece inteiro.

### DIV-008 · Mútuo interno

- **Diferença:** ±R$ 350.000 no 1T 2026, da BB GoCrazy, que a planilha não soma. O sistema soma nas duas linhas do mútuo. O efeito no reinvestimento é zero.
- **Para a gestão:** a entrada e a saída aparecem no sistema e se anulam.

### DIV-009 · Total do ano da CCH

- **Diferença:** R$ 96.801,75 de receita e R$ 85.324,72 de custo em 2026. Na aba da CCH, a coluna do ano não é a soma dos trimestres da própria planilha.
- **Qual vale:** o sistema, que soma os trimestres.
- **Para a gestão:** os trimestres batem; só o total do ano da planilha não fecha com eles.

### DIV-010 · Perda, 3T 2024

- **Diferença:** R$ 40.000. A fórmula da planilha tem −40.000 digitados, sem lançamento.
- **Qual vale:** o sistema, que só conta lançamento.
- **Para a gestão:** o valor foi digitado na fórmula. Não há lançamento que o sustente.

### DIV-011 · Despesa administrativa, 4T 2024

- **Diferença:** R$ 147,10. Uma linha do Fundo Fixo ficou fora da padronização.
- **Qual vale:** a planilha. É um erro do sistema, a corrigir quando a carga de 2024 for refeita.
- **Para a gestão:** falta uma linha de R$ 147,10 no sistema.

### DIV-012 · Custo tributário da CCH, 4T 2023

- **Diferença:** R$ 58.426,45. A célula da Santander soma a coluna de crédito em vez da de débito.
- **Qual vale:** o sistema, que conta o débito.
- **Para a gestão:** a fórmula da planilha pega a coluna errada nessa célula.

### DIV-013 · Receita financeira da Hitlab, 3T 2024

- **Diferença:** R$ 389,63. A planilha só soma o crédito, e o sistema desconta o débito.
- **Para a gestão:** o sistema mostra a receita financeira líquida.

### DIV-014 · Posição da bonificação

- **Diferença:** só no subtotal Resultado líquido operacional: R$ 372.469,94 na California e R$ 11.573,48 na CCH no 4T 2023; R$ 183.749,98 na CCH e R$ 5.000,00 na Hitlab no 4T 2025.
- **Por quê:** o sistema põe a bonificação depois do imobilizado em todas as empresas.
- **Para a gestão:** o lucro líquido não muda. Só a ordem das linhas.

### DIV-015 · Texto com espaço sobrando

- **Prova:** na aba Conta Santander Califórnia, estes textos têm espaço a mais. O SUMIFS da aba DRE compara o texto exato e os deixa de fora. O sistema apara o texto e conta.

| Coluna | Texto na célula | Linhas | Valor | Efeito na DRE |
|---|---|---:|---:|---|
| Job | `CMH 1T 2026 ` | 1 | R$ 5.000,00 | Empréstimo à CCH, 1T |
| Job | `CMH 2T 2026 ` | 2 | R$ 748,41 | Empréstimo à CCH, 2T |
| Job | `HIT 2T 2026 ` | 1 | R$ 2.500,00 | Empréstimo à Hitlab, 2T |
| Job | `CMH 3T 2026 ` | 5 | R$ 9.660,03 | Empréstimo à CCH, 3T |
| Tipo | `CO  3T 2026` | 1 | R$ 4.800,00 | Custo operacional da California, 3T: **muda o lucro líquido do 3T** |
| Job | `CMH 4T 2026 ` e `CMH  4T 2026` | 5 | R$ 14.851,64 | Empréstimo à CCH, 4T |
| Tipo | `CO  4T 2026` | 6 | R$ 29.798,15 | Custo operacional da California, 4T |
| Tipo | `DP 4T 2026 ` | 2 | R$ 6.669,70 | Pessoal da California, 4T, e pessoal da regional NE |

- **Conferido na planilha de 23/11 (19:40):** a linha `CMH 3T 2026 ` ganhou uma quinta, um crédito de R$ 98,97 de 09/11 (eram 4 linhas, R$ 9.759,00); `HIT 2T 2026 `, `CO  3T 2026` (de 18/11) e `CO  4T 2026` são novas; `CMH CO 4T 2026 ` (8 linhas) foi corrigida na planilha. No fechamento do 3T, só `CO  3T 2026` muda o lucro líquido: a DRE da California no sistema fica R$ 4.800,00 abaixo da do Fechamento até o Tipo ser corrigido na planilha (DIV-056).

- **Qual vale:** o sistema.
- **Para a gestão:** o lançamento existe e foi pago. Um espaço a mais no texto faz a planilha não o enxergar. Corrigindo o texto, a diferença some.

### DIV-016 · Reinvestimento do ano da Hitlab

- **Diferença:** a planilha deixa o total do ano em zero em 2024 e 2025. O sistema mostra a soma dos trimestres: R$ 1.222.965,58 e R$ 1.276.307,02.
- **Para a gestão:** a coluna do ano ficou vazia na planilha.

### DIV-069 · Bloco de tributos de 30/10 da GoCrazy em dobro

- **O que é:** na aba Santander Go Crazy (planilha de 29/11), o bloco de 30/10/2026 com os tributos de 2T, 3T e 4T da California, da CCH e da Hitlab (Tipos `CT`, `CMH CT` e `HIT CT`) e a distribuição de lucro do 3T (`DL 3T 2026`) aparece duas vezes: nas linhas 4096 a 4119 e nas linhas 4245 a 4268. As duas cópias são iguais em data, valor, Tipo, descrição e evento; a segunda tem duas linhas a mais de `CT 3T 2026` (R$ 1.478,52 e R$ 3.709,73).
- **A prova pelo banco:** a Santander GoCrazy pagou uma vez. Em 30/10 o extrato tem dois DARFs, de R$ 370.973,42 e R$ 147.852,46, que somam R$ 518.825,88: exatamente os tributos e a distribuição da primeira cópia. A segunda cópia soma R$ 524.014,13 e não tem saída no banco.
- **Onde a planilha conta:** as duas cópias, na aba DRE (SUMIFS pelo Tipo) e, por ela, no Fechamento.

| Tipo da cópia | Efeito na planilha | Trimestre |
|---|---:|---|
| `CT 2T 2026` (California) | +15.079,67 de custo | 2T |
| `CMH CT 2T 2026` | +224.302,33 de custo | 2T |
| `HIT CT 2T 2026` | +161.689,00 de custo | 2T |
| `CT 3T 2026` (California) | −227.461,78 de custo (crédito) | 3T |
| `CMH CT 3T 2026` | −58.354,44 de custo (crédito) | 3T |
| `HIT CT 3T 2026` | −46.256,32 de custo (crédito) | 3T |
| `CT 4T 2026` (California) | +430.535,67 de custo | 4T |
| `DL 3T 2026` | +24.480,00 de distribuição | 3T, abaixo do lucro |

- **Qual vale:** o sistema, sem a cópia. Decidido pelo Tiago em 30/11/2026 ("Sim, tirar do sistema"). A padronização descarta as 24 linhas da cópia pela digital (`LINHAS_DUPLICADAS_DECIDIDAS` em `scripts/historico-financeiro/padronizar.ts`), e a cauda de outubro foi recarregada sem elas (2.184 → 2.160 linhas).
- **Para a gestão:** o mesmo pagamento de tributos foi lançado duas vezes na planilha. Como a cópia traz créditos de tributo no 3T, o lucro do 3T da planilha fica maior do que o real: R$ 227.461,78 na California, R$ 58.354,44 na CCH e R$ 46.256,32 na Hitlab. No 2T e no 4T, a cópia é custo a mais.
- **O que muda no Fechamento com a correção:** o lucro líquido do 3T passa de R$ 2.947.001,11 para R$ 2.719.539,33 na California, de R$ 648.015,49 para R$ 589.661,05 na CCH e de R$ 1.972.464,99 para R$ 1.926.208,67 na Hitlab.
- **Situação:** aguarda a correção na planilha, por quem a mantém.
- **O que corrigir (para quem mantém a planilha):** apagar as linhas 4245 a 4268 da aba Santander Go Crazy (a cópia) e conferir se as duas linhas a mais da cópia (R$ 1.478,52 e R$ 3.709,73, `CT 3T 2026`) são custo de outra data; se forem, lançá-las no dia em que saíram do banco.

---

## Resultado por regional

As abas Gerencial são as da planilha de 01/11. As linhas de faturamento, imposto, custo e benefício vêm do Fechamento de 26/10. O 3T e o 4T de 2026 esperam a planilha de fechamento do trimestre.

### DIV-017 · Rateio fora do percentual

- **Por quê:** em alguns trimestres a aba Gerencial divide o TD por quatro em vez de usar o percentual do ano. São 22 células, nos trimestres listados em `scripts/historico-financeiro/conferir-regional.ts`.
- **Para a gestão:** o total é o mesmo. Muda só quanto cabe a cada regional.

### DIV-018 · Benefício e projetos no Fechamento

- **Por quê:** o Fechamento divide o benefício job a job em alguns trimestres, põe a CMH de 1T e 2T 2023 toda na Agency e traz valores digitados nos projetos proprietários. O benefício da CCH no 1T 2026 acompanha esse digitado.
- **Qual vale:** o sistema, que rateia pelo faturamento e não reproduz o digitado.
- **Para a gestão:** o sistema aplica uma regra só. A planilha muda de critério em alguns trimestres.
- **Planilha de fechamento (conferida em 02/11/2026):** o custo dos dois projetos proprietários da CCH no 3T (R$ 73.015,51) está na Agency, e o sistema o põe na Doca, pela regional dos lançamentos. Na aba DRE CMH Regional, linha 252, a fórmula que soma esse custo fica na coluna da Doca no 1T e no 2T e passa para a coluna da Agency no 3T. A célula da Doca no 3T tem 0 digitado. O sistema segue uma regra fixa, "projeto da CCH é 100% Doca" (`lib/historico-financeiro/regional.ts`). As linhas dos dois jobs têm regionais diferentes: um, de R$ 32.518,00, está marcado Agency; o outro, de R$ 40.497,51, Doca. São três leituras possíveis: tudo na Doca (o sistema hoje), tudo na Agency (a planilha no 3T) ou pela regional das linhas. Falta o Tiago decidir.
- **Decidido (Tiago, 29/11/2026):** "Não existe uma regra definida. São regionais diferentes e, portanto, certos jobs e lançamentos farão parte de cada uma, de acordo com onde foram incorridos. Como não conseguiremos ver um registro de tudo que aconteceu no passado, precisaremos estar sempre acertando com a planilha, utilizando ela como referência." No histórico, a divisão dos projetos da CCH segue a do Fechamento em cada trimestre: na Doca, menos no 3T 2026, todo na Agency (R$ 73.615,51 na planilha de 23/11). No sistema, `porTrimestre` em `lib/historico-financeiro/regional.ts`; conferido com o Fechamento de 23/11, a linha 252 bate no 3T. No 4T 2026, ainda aberto, o Fechamento tem a linha 252 zerada e o sistema R$ 83.867,15 na Doca: fica para o fechamento do 4T. Daqui para frente, nos lançamentos do sistema, cada um fica na regional em que foi incorrido.

### DIV-019 · Gerencial da CMH em 2023 e 2024

- **Por quê:** em 2023, no 1T e no 2T, a planilha não separa a regional e rateia todo o custo fixo e o pessoal. Em 2024, o bloco do 1T lê o 2T, e o do 2T lê 2023.
- **Qual vale:** o sistema, com a regional de cada lançamento.

### DIV-020 · Gerencial 26: coluna BH e CMH

- **Por quê:** a coluna BH soma por uma coluna que só existe em 2026 e que o histórico não guarda como regional: R$ 96.140,46 de pessoal por trimestre. O imobilizado TD da CMH não entra na planilha: no 2T a linha sai zerada, e no 4T ficam de fora as duas previsões de R$ 50.000,00. R$ 7.000,00 de pessoal da CMH marcados SP no 4T ficam fora da Agency.
- **No 3T de 2026 (planilha de 23/11, 19:40):** a coluna BH da Gerencial 26 tem R$ 96.140,46 de pessoal (linha 73) e R$ 1.463,89 de custo fixo (linha 72). O imobilizado TD do 4T está também na DIV-058.
- **⚠️ Corrigido em 30/11/2026:** esta entrada dizia que, no sistema, os dois valores ficavam em "Sem regional". Não ficam. São linhas marcadas "BH" na coluna extra da DRE da Fin. Conta, que só existe em 2026: os R$ 96.140,46 são despesa com pessoal da CCH, na Doca, e os R$ 1.463,89 são custo fixo da California, no NE. O sistema e a Gerencial 26 os contam na Doca e no NE, e os totais batem; a Gerencial 26 os mostra também na coluna BH, que o sistema não tem.
- **Qual vale:** o sistema. O valor da coluna BH fica em "Sem regional".

### DIV-021 · Coluna Doc. da BB Go Crazy

- **Diferença:** R$ 147,50 no 1T 2025 e R$ 97,00 no 3T 2024.
- **Por quê:** a planilha usa a coluna Doc. da BB Go Crazy como regional da CMH. Essas linhas ficaram no histórico como documento, sem regional.

---

### DIV-081 · Gastos fixos da Hitlab no 2T, 3T e 4T de 2025

- **O que é:** na consolidada do Fechamento de 2025, as cinco linhas dos gastos fixos da Hitlab (custo fixo, pessoal, marketing, administrativa e comercial) puxam todas o custo fixo da aba DRE HIT. O pessoal, o marketing, a administrativa e a comercial reais ficam de fora, e o custo fixo entra cinco vezes.
- **Onde a planilha conta e onde não conta:** a aba DRE HIT conta certo (linhas 42 a 46, uma por grupo). Na consolidada, aba "DRE Califa + CCH + Hit + Vet", bloco de 2025, a coluna do 1T (L) também está certa: L80 `=-'DRE HIT'!J42`, L81 `J43`, L93 `J44`, L94 `J45`, L95 `J46`. Nas colunas do 2T (X), do 3T (AJ) e do 4T (AV), as cinco células apontam para a linha 42: X80, X81, X93, X94 e X95 são todas `=-'DRE HIT'!T42` (AJ: `AD42`; AV: `AN42`). Nos blocos de 2024 e de 2026, as mesmas colunas apontam cada uma para a sua linha. As linhas de detalhe do pessoal (82 a 92) dessas colunas dão `#REF!`, mas não entram na soma da linha 79.
- **Valor (Fechamento de 05/12):**

| Trimestre | Consolidada, linha 79 | DRE HIT, linhas 42 a 46 | Diferença |
|---|---:|---:|---:|
| 2T 2025 (coluna X) | 127.077,20 | 149.696,94 | 22.619,74 |
| 3T 2025 (coluna AJ) | 135.043,45 | 205.983,22 | 70.939,77 |
| 4T 2025 (coluna AV) | 183.098,20 | 270.841,14 | 87.742,94 |
| Ano | 445.218,85 | 626.521,30 | 181.302,45 |

- **Qual vale:** a DRE HIT, que é o que o sistema mostra na consolidada por regional e no SG&A por regional (2T: custo fixo R$ 25.415,44, pessoal R$ 66.122,74, marketing R$ 850,00, administrativa R$ 24.590,28, comercial R$ 32.718,48).
- **Como zerar (para quem mantém a planilha):** na consolidada, bloco de 2025, trocar a linha 42 pela do grupo em X81, X93, X94 e X95 (`T43`, `T44`, `T45`, `T46`), em AJ81, AJ93, AJ94 e AJ95 (`AD43` a `AD46`) e em AV81, AV93, AV94 e AV95 (`AN43` a `AN46`), como na coluna L.
- **Para a gestão:** na consolidada de 2025, a planilha repete o custo fixo da Hitlab no lugar do pessoal e das despesas, do 2T ao 4T. Os gastos fixos da Hitlab ficam R$ 181.302,45 abaixo do real no ano, e o lucro dela na consolidada, acima nesse mesmo valor. A DRE da Hitlab, na própria planilha, está certa, e o sistema segue ela.
- **Fora desta DIV:** no 2T de 2025, o custo operacional da Hitlab também difere (R$ 117.718,80, o PayPal da DIV-027).
- **Como apareceu (08/12/2026):** ao deixar a consolidada por regional com o mesmo agrupamento do SG&A e da planilha (o marketing, a administrativa e a comercial com regional dentro dos gastos fixos da regional; ver a decisão 211, "Os relatórios do Fechamento em Relatórios"), a linha da Hitlab passou a ser comparável com a linha 79 da planilha.

## Rentabilidade e faturamento dos jobs

### DIV-022 · Investimentos da CCH listados como job

- **Diferença:** R$ 2.201.119,99 do Investimento Doca e R$ 344.768,28 da Makkna, em sete linhas das abas Res. Jobs CMH de 2023 e 2024.
- **Qual vale:** o sistema. Decidido pelo Tiago em 26/10/2026: ficam com custo zero no job e aparecem na DRE.
- **Para a gestão:** é investimento interno, e não custo de job.

### DIV-023 · Nota fora da fórmula do job

- **Por quê:** o sistema liga ao job uma nota que a fórmula da coluna IMPOSTO não soma. Em geral é outra aba de Faturamento, como a CCH faturada pelo CNPJ da Go Crazy, ou o JOB da nota com espaço sobrando ou acento diferente. Vale para nota emitida e para nota a emitir.
- **Prova:** a contagem de notas pela fórmula refeita difere da contagem no histórico, ou a diferença é exatamente o imposto das notas a emitir do job.
- **Para a gestão:** a nota é do job. A fórmula da planilha só não a alcança.

### DIV-024 · Fórmulas das abas Res. Jobs

- **Por quê:** a CCH de 2025 calcula o resultado sem o imposto e o fee sobre a receita contada duas vezes. A CCH de 2026 também conta a receita duas vezes no fee. As abas da Hitlab fazem o resultado só com algumas contas. Duas linhas da California estão em branco (linha 30 de 2024; linha 457 de 2025).
- **Qual vale:** o sistema, com uma conta só (decisão 211, "Onde as abas fogem da regra").

### DIV-025 · Lançamento antes de 2023

- **Por quê:** o histórico começa em 01/01/2023. O que tem data anterior, mesmo com competência ou job de 2023 em diante, fica fora do sistema.
- **Tamanho:** R$ 568.476,96 de receita na California e R$ 481.127,56 na CCH, em 2023.
- **Para a gestão:** é o corte de início do histórico, decidido na D3 da decisão 211.

### DIV-026 · Crédito no Tipo de custo do job

- **Prova:** Res. Jobs 2026, linha 251. Um crédito de R$ 40.327,00 de 08/10 tem Tipo `CO 3T 2026`.
- **Por quê:** a planilha soma esse crédito na receita e deixa o custo cheio. O sistema o desconta do custo.
- **Para a gestão:** o resultado do job é o mesmo. Só muda se o valor aparece como receita ou como custo menor.

### DIV-027 · TOTAL CO da Hitlab sem o PayPal

- **Prova:** Res. Jobs HTLB 2025, linhas 3 e 7. O TOTAL CO é `SUM(O:Q)` e deixa de fora a coluna R, DESP. PAYPAL: R$ 111.226,89 e R$ 117.718,80.
- **Qual vale:** o sistema, que soma todas as contas.
- **Para a gestão:** a coluna do PayPal ficou fora da soma de custo.

### DIV-028 · Job em duas linhas por espaço no nome

- **Prova:** na Res. Jobs 2025, o mesmo job está nas linhas 93 e 139, com um espaço a mais no nome da segunda. A linha 139 tem o custo de R$ 4.760,00 e o imposto de R$ 4.132,50.
- **Qual vale:** o sistema, que junta as duas na linha 93. A soma é a mesma.

---

## Conciliação e extrato

Apuradas na conciliação de outubro, em 02/11/2026.

### DIV-029 · Texto de 24 linhas até 30/09

- **Prova:** as 64.038 linhas até 30/09 da planilha de 01/11 estão no sistema. Em 24, da aba Conta Santander Califórnia (R$ 96.322,73), favorecido, evento, descrição ou parcela mudaram depois da carga de 25/10. Em duas, a regional da planilha também mudou. Valor, data, Tipo e job são iguais.
- **Situação:** aberta. Só o Extrato e o regional dessas duas linhas mudariam. Entra se a carga do 3T for refeita.
- **Para a gestão:** a DRE do 3T não muda.

### DIV-030 · PP-00163

- **Diferença:** R$ 750,20. A planilha põe a linha no job Universal do 3T. No sistema, a PP é do UER-1002/26, do 4T.
- **Qual vale:** a baixa da PP.

### DIV-031 · PP-00276

- **Diferença:** R$ 3.000,00. O job da planilha não tem de-para. Ele existe no sistema como QPC-1001/26.

### DIV-032 · Três jobs com código diferente

- **Diferença:** AMB-1002 × AMB-1001, DEE-1002 × DEE-1001 e ANI-1013 × ANI-1012. É o mesmo job, com número diferente em cada lado.
- **AMB-1002 × AMB-1001 (22/12/2026):** no sistema são dois jobs do mesmo projeto, e o AMB-1001 é a parte artística. A NF 402 passou para ele (DIV-085).

### DIV-033 · Datas entre banco e planilha

| Conta | Valor | Banco | Planilha |
|---|---:|---|---|
| BB California | R$ 272.427,10 | 01/10 | 02/10 |
| BB California | R$ 300.000,00 | 20/10 | 21/10 |
| Santander GoCrazy | R$ 107,35 | 20/10 | 21/10 |
| BB California | R$ 400.000,00 | 26/10 | 27/10 |
| California Santander | R$ 500,00 | 09/10 | 08/10 |
| Santander Hitlab | R$ 2.742,64 | 26/10 | 23/10 |

- **Qual vale:** a data do banco.
- **Para a gestão:** o valor não muda.

### DIV-034 · Tarifas agrupadas

- **Diferença:** o banco traz 46 linhas de tarifa na California Santander e a planilha 17, com o mesmo total, R$ 2.143,20. Na GoCrazy, são 12 linhas no banco e R$ 406,00 nos dois.
- **Para a gestão:** a planilha agrupa o que o banco lista.

### DIV-035 · Resgates da XP fora da planilha

- **Diferença:** a aba da XP California não traz o resgate de R$ 3.000.963,93, e a da XP GoCrazy não traz os três resgates, de R$ 2.000.895,65. Só o extrato da XP confirma.
- **Situação:** o saldo da XP depende do saldo inicial, ainda não recebido.

### DIV-036 · Paypal de R$ 12.873,47

- **Diferença:** a competência mudou do 3T para um job do 4T entre as versões da planilha, e a linha saiu da cauda.
- **Situação:** aberta. O saldo do Paypal fica negativo nesse valor até o lançamento.

### DIV-037 · Retenção em quatro PPs

- **Diferença:** PP-00205, PP-00398, PP-00401 e PP-00403, de regime normal, somam R$ 267.236,00 e foram pagas cheias.
- **Situação:** aberta. Falta decidir se houve retenção a recolher.

### DIV-038 · Estorno de 02/10

- **Diferença:** R$ 4.200,00 na California Santander. A planilha tem a saída, no Tipo DP do 3T, e o estorno no mesmo dia. O banco mostra o "saiu e voltou". A cauda levou só a saída, porque o estorno não é DRE, e o saldo do sistema fica R$ 4.200,00 abaixo.
- **Na DRE:** a saída conta como na planilha.
- **Situação:** aberta. Falta o estorno entrar no saldo.

### DIV-039 · Centavos

- **Diferença:** 1 ou 2 centavos por linha, de retenções e rateios, em 11 linhas da California Santander.
- **Linhas:** pagamentos de R$ 232,75, R$ 10.646,18, R$ 201.747,15, R$ 3.859,63, R$ 3.119,99 e R$ 17.250,55; recebimentos de R$ 277.114,49, R$ 225.886,04, R$ 141.373,45 e R$ 20.441,58; uma do só DRE, de R$ 10.938,52.
- **Para a gestão:** arredondamento. Nenhum valor muda acima de centavos.
- **Situação:** decidido pelo Tiago em 02/11/2026: as linhas ficam pendentes na conciliação até a fase da interface. Hoje a ligação com o histórico só aceita valor exato. A regra para diferença de centavos será desenhada para os usuários, que vão encontrar os mesmos casos.

### DIV-040 · Linhas que só fecham em conjunto

- **California Santander, 14/10:** três TEDs (R$ 25.766,50, R$ 30.209,00 e R$ 39.804,80, R$ 95.780,30 no total) fecham ao centavo com três notas (R$ 29.000,00, R$ 31.600,00 e R$ 44.800,00) e 14 retenções, mas não nota a nota: o TED de R$ 30.209,00 é o líquido da nota de R$ 34.000,00.
- **BB California, 20/10:** os créditos de R$ 14.977,91 e R$ 24.923,55 do banco contra as linhas de R$ 5.110,54 e R$ 34.790,92 da planilha. São R$ 39.901,46 dos dois lados.
- **Para a gestão:** o total bate. A planilha divide os valores de outro jeito.
- **Situação:** decidido pelo Tiago em 02/11/2026: as linhas ficam pendentes até a fase da interface. Hoje a ligação com o histórico aceita uma linha do banco por vez. Ligar várias linhas do banco a várias da planilha será desenhado para os usuários.

### DIV-041 · Um pagamento, vários favorecidos

- **Diferença:** um pagamento do banco soma linhas da planilha com favorecidos diferentes: −R$ 10.300,00 (08/10), −R$ 48.450,00 e −R$ 8.600,00 (21/10) na California Santander, e −R$ 29.121,22 (08/10) na Santander GoCrazy.
- **Situação:** aberta. Todas têm parte no só DRE e se resolvem quando os jobs entrarem no sistema.

### DIV-042 · Saída sem linha na planilha

- **Diferença:** −R$ 4.200,00 de 26/10 na California Santander, sem linha na planilha.
- **Situação:** resolvida. O extrato desse dia era parcial: foi gerado antes do fim do dia. O extrato completo, de 31/10, não tem essa linha. Com o OK do Tiago ("Pode ignorar", 02/11/2026), ela foi ignorada na conciliação junto com as duas que o extrato novo repetiu com outro texto (−R$ 3.500.000,00 e −R$ 1.823,33). Cada uma guarda o motivo, e o Desfazer em Conciliados volta atrás.

### DIV-043 · Seis linhas sem Tipo na planilha

- **Diferença:** a planilha tem estas linhas com a coluna Tipo vazia. O banco tem as mesmas seis.
  - Na California Santander: +R$ 1.000,00 (13/10), +R$ 24.000,00 (19/10), +R$ 25,92 (22/10), +R$ 98.188,17 (27/10) e +R$ 37.332,50 (29/10). As duas últimas vieram com a planilha de 01/11.
  - Na Santander Hitlab: −R$ 464,72 (09/10).
- **Por quê:** sem Tipo, a DRE da planilha não as conta, e a carga as deixou de fora. O saldo do sistema fica R$ 160.546,59 abaixo do banco na California Santander e R$ 464,72 acima na Hitlab.
- **Situação:** aberta. Falta saber o que são, para lançar com o Tipo certo. As duas de 27 e 29/10 são Pix recebidos de empresas.

### DIV-044 · Entradas e saídas de 26 a 30/10 sem linha na planilha

- **Diferença:** linhas do extrato da California Santander que a planilha de 01/11 não tem, com nenhum Tipo e em nenhuma data próxima.
  - Entradas: +R$ 50.026,41, +R$ 26.500,00 e +R$ 6,93, de 30/10. A planilha tem a de R$ 26.500,00 só como previsão de recebimento da CCH no BB California, em 03/11.
  - Saídas: −R$ 24.000,00 (26/10), −R$ 7.700,00 e −R$ 3.150,00 (28/10), −R$ 1.300,00 e −R$ 236,97 (30/10).
- **Para a gestão:** movimentos do banco que a planilha ainda não registrou.
- **Situação:** aberta. Falta saber o que são, ou a próxima versão da planilha as traz.

### DIV-045 · Linhas da planilha de 27/10 a 01/11 sem linha no banco

- **Diferença:** 22 linhas da cauda na California Santander, −R$ 66.923,42 no total. O extrato vai até 03/11 e não as tem.
  - Duas de −R$ 350,00 em 28/10, de fornecedores diferentes, contra uma saída do banco: não dá para saber qual das duas ela paga.
  - Uma de −R$ 1.000,00 em 29/10.
  - 12 de 30/10, −R$ 72.602,31, com uma de −R$ 50.000,00 e três de −R$ 5.000,00 (DP, CF e o DA da CCH) contra uma saída de R$ 5.000,00 do banco.
  - 7 entradas CT de 01/11, um domingo: +R$ 7.378,89.
- **Por quê:** a planilha as dá como realizadas. O saldo do sistema fica R$ 66.923,42 abaixo do banco.
- **Situação:** aberta. Se o extrato seguinte não as trouxer, a planilha precisa dizer quando e por onde foram pagas.

### DIV-046 · Regional da CCH: custo operacional da Agency no 3T

- **Diferença:** na planilha de fechamento, o custo operacional da Agency no 3T de 2026 é −R$ 1.060.558,48. No sistema, −R$ 1.053.558,47.
- **Prova:** a aba DRE CMH Regional soma o custo pela aba Res. Jobs CMH 2026, cujo total do 3T é R$ 4.360.437,80. A aba DRE CMH, pelos Tipos, dá R$ 4.353.437,80 de custo operacional no 3T. A própria planilha tem R$ 7.000,00 a mais no resultado dos jobs do que na DRE. O sistema fecha com a DRE: Agency, Doca e projetos somam R$ 4.353.437,80.
- **Qual vale:** o sistema, que tira o regional dos mesmos lançamentos da DRE.
- **Para a gestão:** a DRE da CCH é a mesma nos dois lados. Só a divisão por regional do 3T muda em R$ 7.000.
- **Situação:** o job que a aba Res. Jobs conta a mais não foi identificado.
- **Resolvida (23/11/2026):** na planilha de 23/11 (19:40) e no Fechamento do mesmo dia, o custo da Agency no 3T bate com o sistema (−R$ 1.045.154,70 nos dois). A planilha mudou a linha, e a diferença deixou de existir.

### DIV-047 · PP-00040: a 2ª parcela paga no banco e aberta no sistema

- **Diferença:** a PP-00040 (job AMB-1003/26, R$ 14.500,00 em duas parcelas) tem a 1ª parcela baixada no sistema em 08/09. A 2ª, de R$ 7.250,00, saiu da California Santander em 08/10 e está na planilha, mas no sistema a parcela continua aberta.
- **Por quê:** a planilha não cita o código do job, então a linha de 08/10 entrou na cauda e ficou ligada à saída do banco. A baixa da PP não aconteceu.
- **Risco:** a parcela aparece como a pagar e pode ser paga de novo.
- **Situação:** aberta. Se o Tiago confirmar o pagamento, a linha sai da cauda para o só DRE e a parcela é baixada pela saída de 08/10.

### DIV-048 · DEE-1001/26 em duas linhas da Res. Jobs CMH 2026

Achadas pela sessão que mapeou os jobs do 4T e conferidas em 04/11/2026, na planilha de 01/11 e no banco.

- **Prova:** a coluna de código (34ª) da Res. Jobs CMH 2026 traz DEE-1001/26 em duas linhas:
  - a 112, com R$ 5.136.840,56 de receita;
  - a 153, com R$ 3.191.394,56.
  No sistema, o DEE-1001/26 tem R$ 3.191.394,56 de previsão de recebimento, igual à linha 153.
- **Na carga:** a linha 153 está ligada ao DEE-1002/26, que no sistema vale R$ 251.530,26. A linha 112 não está ligada a job nenhum.
- **Efeito no fluxo de caixa (desde 03/11, decisão 232):**
  - As 8 previsões da linha 112 (saldo de +R$ 2.859.154,80) entram como previsão da planilha.
  - As 14 da linha 153 (+R$ 341.959,98) ficam de fora, como de job do sistema.
  - Se a linha 112 for o DEE-1001/26, o fluxo conta o recebimento duas vezes.
- **Situação:** aberta. Falta o Tiago dizer qual linha é cada job. A correção é na ligação da carga, e não no fluxo.
- **Na versão de 04/11 (ainda não carregada):** as duas linhas continuam com DEE-1001/26. A 112 passa a ter R$ 2.566.189,25 de receita; a 153 segue com R$ 3.191.394,56.

### DIV-049 · Código de job cancelado na planilha

- **Prova:** na Res. Jobs 2026, a coluna de código (36ª) aponta para jobs cancelados no sistema, e o job ativo tem outro número.
  - Linha 502: AMB-1030/26, cancelado. O ativo é o AMB-1036/26, de R$ 230.000,00.
  - Linha 633: SOF-1001/26, cancelado. O ativo é o SOF-1002/26, de R$ 309.011,95.
- **Na carga:** as duas linhas já estão ligadas ao job ativo. Nada muda no sistema.
- **Situação:** corrigir o código na planilha.

### DIV-050 · Código antigo na planilha

- **Prova:** a coluna de código traz o código de antes, e o sistema usa outro.
  - Res. Jobs 2026, linha 597: AMB-0009/26, hoje AMB-1015/26.
  - Res. Jobs 2026, linha 598: GOC-0001/26, hoje GOC-1002/26.
  - Res. Jobs HTLB 2026, linha 15: NOV-0002/26, hoje UER-1002/26. O mesmo código antigo também aparece nas linhas 6, 9 e 14 da aba.
- **Na carga:** as três linhas já estão ligadas ao código novo. Nada muda no sistema.
- **Situação:** corrigir o código na planilha.

### DIV-051 · Código vazio na planilha

- **Prova:** na Res. Jobs 2026, a coluna de código está vazia em dois jobs que existem no sistema: AMB-1046/26 (linha 526) e WAR-1001/26 (linha 574).
- **Na carga:** as duas linhas já estão ligadas a esses jobs. Nada muda no sistema.
- **Situação:** preencher o código na planilha.

### DIV-052 · Jobs do 4T do sistema fora da planilha de 01/11

- **Prova:** três jobs do 4T criados no sistema até 01/11 não estão em nenhuma aba Res. Jobs da planilha de 01/11, nem pelo código:
  - UER-1003/26, R$ 150.300,00, criado em 30/10;
  - MER-1003/26, R$ 3.780,00, criado em 30/10;
  - DEE-1005/26, R$ 71.428,36, criado em 01/11.
- **Efeito:** nenhum que conte duas vezes. Esses jobs entram no fluxo só pela previsão do próprio sistema.
- **Situação:** entram na próxima versão da planilha ou ficam só no sistema.
- **Na versão de 04/11 (ainda não carregada):** o UER-1003/26 aparece, na linha 31 da Res. Jobs HTLB 2026 (DIV-053).


### DIV-053 · Universal: o job do 4T da planilha virou três

Achado pela sessão que mapeou os jobs do 4T, na planilha de 04/11 (ainda não carregada), e conferido em 04/11/2026 nas duas versões e no banco.

- **Na planilha:** em 01/11, a Res. Jobs HTLB 2026 tinha o job da Universal do 4T numa linha só, a 15, com R$ 200.000,00 de receita. Em 04/11, o mesmo valor está em três linhas:
  - linha 15, com o código antigo NOV-0002/26, que é o UER-1002/26 (DIV-050): R$ 29.319,83;
  - linha 31, UER-1003/26: R$ 150.300,00;
  - linha 32, UER-1004/26: R$ 20.380,17.
- **No sistema:**
  - O UER-1002/26 segue aberto, com R$ 179.500,00 de previsão de recebimento.
  - O UER-1003/26 está aberto, com R$ 150.300,00.
  - O UER-1004/26 foi criado em 03/11 às 09:17 e está cancelado, com R$ 20.380,17 de valor e nenhuma previsão.
- **Diferença:** o sistema prevê R$ 329.800,00 de recebimento nos dois jobs abertos, e a planilha, R$ 200.000,00 nos três. São R$ 129.800,00 a mais no fluxo de caixa do sistema.
- **Situação:** aberta. Falta saber qual divisão vale e se o UER-1004/26 volta a valer.

### DIV-054 · Fechamento do 3T: a consolidada não fecha com as DREs da planilha

- **Relatório:** Fechamento de 23/11 (e de 30/11, abaixo), aba "DRE Califa + CCH + Hit + Vet", bloco de 2026 (linha 127), colunas do 3T (Z a AK), linha 187, "LUCRO LÍQUIDO APÓS INVESTIMENTOS".
- **Diferença:** a consolidada dá R$ 5.892.357,23; as quatro abas DRE (California, CMH, HIT e Ventura) somam R$ 5.653.469,45. São R$ 238.887,78 a mais na consolidada.

| Empresa | Consolidada (linha 187) | Aba DRE (lucro líquido) | Consolidada − DRE |
|---|---:|---:|---:|
| California (colunas AB a AF) | 3.115.151,26 | 3.118.078,41 | −2.927,15 |
| CCH (coluna AG) | 999.432,97 | 723.918,04 | +275.514,93 |
| Hitlab (coluna AJ) | 1.972.490,15 | 1.972.490,15 | 0,00 |
| Ventura (coluna AK) | −194.717,15 | −161.017,15 | −33.700,00 |

- **Prova, empresa por empresa:**
  - **Ventura:** a célula AK134 é `=-'DRE VENTURA'!AD8`. Ela inverte o sinal da receita (R$ 16.850,00 vira −R$ 16.850,00), como a AK144 faz com o custo (`=-'DRE VENTURA'!AD9`), que é mostrado negativo. A receita sai do lucro em vez de entrar: 2 × R$ 16.850,00.
  - **CCH:** as colunas AH e AI (CCH SE e CCH DOCA) vêm da aba "DRE CMH Regional" (R209, R219, R227, R234, R244), que soma pela Res. Jobs CMH 2026 e pela Gerencial 26, e não pelos Tipos, como a aba DRE CMH. Ficam de fora R$ 242.299,11 de custo da XP California (a DRE CMH os soma na coluna XP CALIFÓRNIA; DIV-055) e R$ 23.630,08 de custo fixo (o custo fixo geral da CCH na Gerencial 26; DIV-058). A receita da Res. Jobs fica R$ 10.388,96 acima da aba DRE CMH (um job do 4T marcado 3T; DIV-057), e a receita financeira de R$ 803,21 não entra (a linha 244 da regional não a traz). Soma: 242.299,11 + 23.630,08 + 10.388,96 − 803,21 = 275.514,94 (um centavo de frações).
  - **California:** o custo operacional da linha 143 (colunas AB a AF, pela Res. Jobs 2026) é R$ 14.845.241,22; a aba DRE, pelos Tipos, dá R$ 14.842.314,07. São R$ 2.927,15 a mais de custo na consolidada: os R$ 4.800,00 do Tipo com espaço duplo, que a Res. Jobs conta pelo job e a aba DRE não conta (DIV-056), menos R$ 1.872,85 de um custo com o Tipo do 3T num job do 4T, que a Res. Jobs põe no 4T (DIV-057).
- **Qual vale:** as DREs de cada empresa. Decidido pelo Tiago em 23/11/2026: "a consolidade deve ser visivel, e sera fechada no msmo momento, por se tratar de nada mais do que a soma das partes". No sistema, a consolidada é a soma das quatro DREs: Relatórios › DRE consolidada do histórico, desde 30/11/2026.
- **Para a gestão:** a consolidada da planilha é montada por outro caminho (as abas regionais e de jobs) e deixa de fora custos que a DRE de cada empresa conta, além de inverter a receita da Ventura. No sistema, a consolidada é a soma das empresas e não tem diferença com elas.
- **No Fechamento de 30/11:** a consolidada dá R$ 5.635.280,40 e as quatro DREs, R$ 5.406.464,45 (+R$ 228.815,95). California −R$ 3.872,30: os R$ 4.800,00 da DIV-056 e os R$ 945,15 da DIV-057 que a Res. Jobs conta no 3T, menos os R$ 1.872,85 da DIV-057 que ela põe no 4T. Esses R$ 1.872,85 são do 4T (decidido em 30/11): com o Tipo corrigido na planilha, a aba DRE também os tira do 3T, e essa parte da diferença some. CCH +R$ 266.388,25: o custo da XP (R$ 242.299,11, DIV-055) e R$ 24.892,35 da DIV-058 (custo fixo, despesa administrativa e imobilizado), menos a receita financeira (R$ 803,21); a receita da Res. Jobs passou a bater (DIV-057). Ventura −R$ 33.700,00, como antes.
- **Até onde vai a consolidada:** ela para no lucro líquido após investimentos (linha 187). Os empréstimos e o mútuo entre as empresas ficam só nas DREs de cada empresa, abaixo do lucro líquido, no reinvestimento no caixa. Decidido pelo Tiago em 30/11/2026, a versão híbrida: o total da consolidada do sistema vai até o lucro líquido, com o mesmo corte, e um botão expande, empresa por empresa e sem total, o que vem abaixo dele até o reinvestimento no caixa (somar os empréstimos entre as empresas contaria o mesmo dinheiro duas vezes).
- **No sistema (30/11/2026, 3T com previsões):** a consolidada dá R$ 5.403.537,24, a soma das DREs do histórico (California R$ 2.944.073,96, CCH R$ 648.015,44, Hitlab R$ 1.972.464,99, Ventura −R$ 161.017,15). Contra a linha 187 do Fechamento de 30/11 (R$ 5.635.280,40), são R$ 231.743,16: os R$ 228.815,95 acima, entre a consolidada e as DREs da planilha, e os R$ 2.927,15 entre a DRE da California da planilha e a do sistema (DIV-056 e DIV-057). Por empresa: California −R$ 945,15 (os R$ 945,15 do RJ que a consolidada da planilha conta no 3T, DIV-057), CCH +R$ 266.388,30, Hitlab igual, Ventura −R$ 33.700,00.
- **Na consolidada por regional do sistema (30/11/2026):** Relatórios › Consolidada por regional do histórico tem as colunas da linha 187 (NE, NO, SP, SS, RJ, Agency, Doca, Hitlab e Ventura). Com o rateio da California e o imposto da Hitlab e da Ventura como o Fechamento (decididos em 30/11), a diferença de cada coluna é uma das já registradas: RJ R$ 945,13 (DIV-057, com frações de centavo), Agency R$ 11.413,43 e Doca R$ 254.974,87 (DIV-055, DIV-058 e a receita financeira da CCH, acima), Ventura R$ 33.700,00 (a receita com o sinal trocado); NE e Hitlab iguais; NO, SP e SS a menos de R$ 0,03.
- **Situação:** aguarda a correção na planilha, por quem a mantém.
- **Para zerar na planilha:** tirar o sinal de menos da AK134; na CCH, fazer a consolidada ler a aba DRE CMH, ou incluir a XP California no custo da Res. Jobs CMH 2026 (DIV-055) e levar à Gerencial 26 o custo fixo que falta; na California, achar o custo de R$ 2.927,15 que a Res. Jobs 2026 tem a mais que os Tipos.

### DIV-055 · Custo da CCH pago pela XP California: fora da Res. Jobs CMH 2026

- **O que é:** quatro pagamentos de 28/09/2026 na aba XP California, linhas 118 a 121, R$ 242.299,11 no total, com o Tipo `CMH CO 3T 2026` e o job na coluna Evento. É custo do job da linha 117 da Res. Jobs CMH 2026, com a divisão 100% Doca. O Tiago confirmou em 29/11/2026 que é custo de job.
- **Onde a planilha conta:** na aba DRE CMH, que soma pelos Tipos e tem a coluna XP CALIFÓRNIA. O custo operacional da CCH no 3T inclui os R$ 242.299,11.
- **Onde não conta:** na Res. Jobs CMH 2026. O TOTAL CO da linha 117 (coluna U) é `=SUM(P117:T117)`, e as colunas P a T são só BB, Fundo Fixo + Bradesco, Santander California, BB Go Crazy e Santander Go Crazy. Não há coluna para a XP, em nenhuma linha da aba. A DRE CMH Regional e a consolidada do Fechamento ("DRE Califa + CCH + Hit + Vet") saem da Res. Jobs: nas duas, o custo some, e o resultado do job fica R$ 242.299,11 maior.
- **Outros trimestres:** conferido na planilha de 23/11 (19:40), de 2025 em diante. É o único custo de job da CCH em conta sem coluna na Res. Jobs. A receita de um job da CCH de 2025 na BB Americas está contada (a coluna K da Res. Jobs CMH 2025 soma BB Go Crazy e BB Americas).
- **Qual vale:** o sistema, que conta o custo e o põe na Doca pela divisão do job. Decidido pelo Tiago em 29/11/2026: "Concordo, vamos fazer isso. E deixe uma nota."
- **Para a gestão:** o pagamento saiu da conta XP, e a planilha de resultado dos jobs da CCH não olha essa conta. O custo existe e está na DRE da CCH; só o resultado por regional e a consolidada da planilha o deixam de fora.
- **Situação:** aguarda a correção na planilha, por quem a mantém (Tiago, 30/11/2026: "Precisamos, por enquanto, apenas deixá-los registrados").
- **Para zerar na planilha:** incluir a aba XP California no TOTAL CO da Res. Jobs CMH 2026 (uma coluna nova, somada na U), como as colunas P a T.
- **O que corrigir (para quem mantém a planilha):** na aba Res. Jobs CMH 2026, criar a coluna "DESP. XP" com `=SUMIFS('XP California'!$C:$C,'XP California'!$I:$I,A3)` (copiada para todas as linhas) e somá-la no TOTAL CO (coluna U). Efeito no Fechamento do 3T: o custo da Doca na DRE CMH Regional e o da CCH na consolidada sobem R$ 242.299,11; a DRE da CCH não muda.

### DIV-056 · Custo da California com o Tipo "CO  3T 2026": fora da aba DRE

- **O que é:** uma saída de R$ 4.800,00 em 18/11/2026 na aba Conta Santander Califórnia, linha 59450 (era a 59442 na versão das 00:40), com o Tipo `CO  3T 2026`, com dois espaços entre "CO" e "3T". É custo do job "Ambev - Trainees Ambevers Conteúdo 3T 2026", linha 554 da Res. Jobs 2026.
- **Onde a planilha conta:** na Res. Jobs 2026, que soma o custo pelo job, na coluna H: a coluna S da linha 554 (DESP. SANT, `=SUMIFS('Conta Santander Califórnia'!$C:$C,'Conta Santander Califórnia'!$H:$H,A554)`) dá R$ 61.053,09, com os R$ 4.800,00. Por isso o custo está no regional (DRE Califa Regional) e na consolidada do Fechamento.
- **Onde não conta:** na aba DRE. O custo operacional da California no 3T (linha 612, coluna AG, CC SANTANDER) é `=SUMIFS('Conta Santander Califórnia'!$C:$C,'Conta Santander Califórnia'!$J:$J,AE612)−SUMIFS(…$B:$B,…$J:$J,AE612)`. O SUMIFS compara o Tipo da coluna J com o texto exato "CO 3T 2026", e a linha com dois espaços fica de fora.
- **Outros trimestres:** no 4T, `CO  4T 2026` em 6 linhas da mesma aba, R$ 29.798,15: 5 saídas de um job do 4T (linhas 59433 e 59836 a 59839, de 18 e 23/11) e uma previsão de R$ 9.500,00 para 09/12 (linha 60406). Os outros casos de texto com espaço sobrando estão na DIV-015.
- **Qual vale:** o sistema, que ignora o espaço a mais e conta o custo.
- **Para a gestão:** é a única diferença que muda o lucro líquido do 3T. O custo foi pago e está no resultado do job; um espaço a mais no Tipo faz a DRE da planilha não o enxergar.
- **O que muda no Fechamento com a correção:** o lucro líquido do 3T da California passa de R$ 3.118.078,41 para R$ 3.113.278,41 (planilha de 23/11), igual ao sistema. Na planilha de 30/11 a linha é a 59481, e o lucro passa de R$ 2.947.001,11 para R$ 2.942.201,11. O regional e a consolidada não mudam (já contam o custo pelo job); a diferença da California na DIV-054 passa de −R$ 2.927,15 para +R$ 1.872,85.
- **Situação:** aguarda a correção na planilha, por quem a mantém (Tiago, 30/11/2026: "Precisamos, por enquanto, apenas deixá-los registrados").
- **O que corrigir (para quem mantém a planilha):** na aba Conta Santander Califórnia, trocar o Tipo da linha 59450 (59481 na planilha de 29/11) de `CO  3T 2026` para `CO 3T 2026` (um espaço). No 4T, o mesmo nas linhas 59433, 59836 a 59839 e 60406 (`CO  4T 2026` → `CO 4T 2026`).

### DIV-057 · Trimestre do Tipo diferente do trimestre do job

- **O que é:** a planilha marca o trimestre em dois lugares: no Tipo do lançamento ("CO 3T 2026") e no job (o nome e a coluna B, "T", das abas Res. Jobs). A aba DRE soma pelo Tipo. O regional (DRE Califa Regional e DRE CMH Regional) e a consolidada do Fechamento somam pelos jobs da Res. Jobs, filtrados pela coluna B. Quando os dois discordam, o mesmo lançamento cai num trimestre na DRE e em outro no regional.
- **Os casos do 3T (planilha de 23/11, 19:40):**
  1. **California, custo de R$ 1.872,85.** Conta Santander Califórnia, linha 41884, saída de 03/02/2026, com o Tipo `CO 3T 2026` e o job "Pagamentos Atrasados SP 4T 2026" (Res. Jobs 2026, linha 676, 100% SP). Até a planilha de 01/11 a linha era `DA 1T 2026`, despesa administrativa; entre 01/11 e 16/11 ela passou a custo do 3T no job de pagamentos atrasados do 4T. A aba DRE conta o custo no 3T; o regional e a consolidada, no 4T. **Decidido pelo Tiago em 30/11/2026: vale o 4T, a competência do job** ("Vamos colocar o tipo em 4T, registrando a divergência, assim como registramos as outras. A competência do job prevalecerá.").
     - **Por que é exceção:** os outros casos são pagamentos atrasados lançados no trimestre em que foram pagos, como a aba DRE soma. Este não: até a planilha de 01/11 era despesa administrativa do 1T (`DA 1T 2026`), o que combina com o pagamento de fevereiro; entre 01/11 e 16/11 foi reclassificado para custo do job de pagamentos atrasados do 4T, com o Tipo do 3T. Pela data, não é um pagamento atrasado em relação ao 4T.
     - **No sistema (30/11/2026):** o custo está no 4T. A migration `20261130980003_custo_da_linha_41884_no_4t.sql` trocou o trimestre da linha na carga ativa, e a padronização (`COMPETENCIA_DECIDIDA` em `scripts/historico-financeiro/padronizar.ts`) faz o mesmo pela digital da linha nas próximas cargas. Se a planilha mudar a linha, a exceção deixa de valer e aparece como pendência.
  2. **CCH, receita de R$ 10.388,96.** O job "Educbank - Site MVP 4T 2026" (Res. Jobs CMH 2026, linha 180, 100% Agency) tem "3T" na coluna B, e as receitas dele têm o Tipo `CMH REC 4T 2026`. A DRE CMH conta a receita no 4T. A DRE CMH Regional conta no 3T, na Agency: a linha 209 é `=SUMIFS('Res. Jobs CMH 2026'!AM$3:AM$371,…$F$3:$F$371,"CONT",…$B$3:$B$371,"3T")`. A própria planilha marca a diferença: a célula P205 da DRE CMH Regional é `=9029821-P208`, −R$ 10.399,81. O imposto teórico da Agency (R$ 2.028,97) e o benefício da Agency e da Doca acompanham essa receita.
  - Na planilha financeira de 23/11 (19:40), a linha 178 da Res. Jobs CMH 2026 ("Colgate - Palmolive Live Extra 4T 2026", R$ 9.127,63, AON, Agency) também tem "3T" na coluna B e receita com o Tipo do 4T. No Fechamento das 19:43 ela ainda estava sem trimestre e sem serviço; na atualização seguinte, a receita da Agency no 3T sobe mais R$ 9.127,63 na planilha.
  3. **California, custo de R$ 945,15 (planilha de 30/11).** Conta Santander Califórnia, linhas 56545 (R$ 530,05) e 56546 (R$ 415,10), de 05/10/2026, com o Tipo `CO 4T 2026` num job do 3T (Res. Jobs 2026, linha 584, 100% RJ). A aba DRE conta no 4T; o regional e a consolidada, no 3T, no RJ.
- **Corrigido na planilha de 30/11:** as linhas 178 e 180 da Res. Jobs CMH 2026 passaram a "4T". A receita da Agency no 3T bate com o sistema.
- **Outros trimestres:** na CCH, R$ 363,87 com o Tipo `CMH CO 4T 2026` num job do 2T (Conta Santander Califórnia, linha 60452, que na planilha de 30/11 é a 60880, uma previsão; Res. Jobs CMH 2026, linha 22): é a diferença do custo da Agency no 2T no regional. Na California, R$ 1.000,00 com o Tipo `CO 4T 2026` num job do 1T (linhas 60023 e 60024, na planilha de 30/11 59944 e 59945; Res. Jobs 2026, linha 243).
- **Qual vale:** o Tipo, como a aba DRE da planilha (decisão 211, uma regra só por linha); a regra geral não muda. O caso 1 é exceção registrada: vale o trimestre do job (decidido em 30/11/2026). O sistema põe o lançamento no trimestre do Tipo e na regional pela divisão do job, e o regional fecha com a DRE.
- **Para a gestão:** o mesmo lançamento aparece num trimestre na DRE e em outro no resultado por regional. O total do ano não muda.
- **Situação:** aguarda a correção na planilha, por quem a mantém. No caso 1, com o custo no 4T, o lucro líquido do 3T da California sobe R$ 1.872,85: no sistema já subiu (R$ 2.944.073,96 em 30/11), e o CO de SP do regional bate com o Fechamento; na aba DRE da planilha, sobe quando o Tipo for corrigido.
- **O que corrigir (para quem mantém a planilha):**
  1. Conta Santander Califórnia, linha 41884: confirmar se a troca de `DA 1T 2026` para custo do job foi intencional. Se foi, trocar o Tipo para `CO 4T 2026`; se não foi, voltar a `DA 1T 2026` e tirar a linha do job.
  2. Res. Jobs CMH 2026, linhas 178 e 180: feito na planilha de 30/11.
  3. Conta Santander Califórnia, linhas 60880 (CCH, 2T) e 59944 e 59945 (California, 1T), na planilha de 30/11: alinhar o Tipo ao trimestre do job, ou o job ao do Tipo.
  4. Conta Santander Califórnia, linhas 56545 e 56546: se o custo é do 3T, trocar o Tipo para `CO 3T 2026`; se é do 4T, trocar o job.

### DIV-058 · Regional da CCH marcada só na coluna Reg

- **O que é:** duas saídas de 05/10/2026 na Conta Santander Califórnia, linhas 56502 (R$ 21.964,49) e 56516 (R$ 1.665,58), com o Tipo `CMH CF 3T 2026`, "TD" na coluna Reg (L) e a coluna Reg CMH (M) vazia. São R$ 23.630,07 de custo fixo da CCH a ratear entre as regionais.
- **Onde a planilha conta:** na aba DRE CMH, que soma pelo Tipo.
- **Onde não conta:** na Gerencial 26. O custo fixo geral da CCH no 3T (linha 79, células Q79 e R79) é `=-(SUMIFS('Conta Santander Califórnia'!$C:$C,…$J:$J,"CMH CF 3T 2026",…$M:$M,"TD")+…)*Q133`, somando cinco contas: a linha sem "TD" na coluna M fica de fora. A DRE CMH Regional e a consolidada do Fechamento leem da Gerencial 26, e nas duas o custo some (DIV-054).
- **Outros trimestres:** com o TD só na coluna L, R$ 374,70 de custo fixo no 1T e R$ 124,90 no 2T (BB Go Crazy, linhas 120, 126, 128 e 132); no 4T, R$ 2.854,24 de custo fixo (Conta California BB, linhas 44177 e 44277), os R$ 100.000,00 de imobilizado da DIV-020 (linhas 44564 e 44683, previsões) e R$ 461.914,00 de participação nos lucros (linha 44893, previsão).
- **A mesma marca com regional (planilha de 30/11):** três linhas da CCH de 05/10/2026 na Conta Santander Califórnia têm "NE" na coluna Reg e a coluna M vazia (nas outras 1.861 linhas da CCH de 2026 com "NE", a coluna M diz "DOC"): R$ 879,90 (linha 56542) e R$ 177,00 (56552) de despesa administrativa e R$ 205,38 de imobilizado (56550). O regional da planilha separa a CCH pela coluna M e as deixa de fora; com elas, a diferença da CCH na consolidada (DIV-054) fecha no centavo. O imobilizado aparece no resultado por regional como −R$ 205,38 na Doca. Na planilha de 30/11, as duas de custo fixo TD estão nas linhas 56504 e 56518 (as linhas andam a cada versão).
- **Qual vale:** o sistema, que lê o TD da coluna Reg e o rateia pelo percentual do ano.
- **Para a gestão:** o custo foi pago e está na DRE da CCH. A marca de rateio está numa coluna, e a fórmula do resultado por regional olha outra.
- **Situação:** aguarda a correção na planilha, por quem a mantém.
- **O que corrigir (para quem mantém a planilha):** pôr "TD" na coluna M (Reg CMH) das linhas de custo fixo (56504 e 56518 na planilha de 30/11) e "DOC" nas linhas 56542, 56550 e 56552; no 1T, 2T e 4T, o mesmo nas linhas citadas acima.

---

### DIV-082 · Retenção destacada na NF e não descontada no pagamento

- **O que é:** cinco notas fiscais de fornecedor trazem imposto retido destacado, mas foram pagas pelo valor cheio, sem o desconto da retenção. A agência pagou ao fornecedor o que deveria ter recolhido como imposto, e o imposto continua devido.
- **Onde a planilha conta e onde não conta:** a planilha, o sistema e o banco registram o mesmo pagamento cheio; nenhum dos três mostra o imposto retido nem a guia a recolher. A diferença não é entre a planilha e o sistema, e sim entre os dois e a nota fiscal.
- **Prova:** o PDF de cada nota, conferido em 05/12/2026, e a baixa de cada PP pelo valor cheio.

| PP | NF | Valor da NF | Retenção destacada | Pago em |
|---|---|---:|---|---|
| PP-00239 | 5634 | 1.625,00 | IRRF 16,25 + PIS/COFINS/CSLL 75,56 = 91,81 | 09/11 |
| PP-00441 | 2 | 6.125,00 | IRRF 91,88 + PIS/COFINS/CSLL 284,81 = 376,69 | 28/10 |
| PP-00443 | 1 | 8.300,00 | IRRF 124,50 + PIS/COFINS/CSLL 385,95 = 510,45 | 28/10 |
| PP-00898 | 1 | 2.000,00 | ISS (Salvador) 40,20 | 23/11 |
| PP-00904 | 434 | 2.000,00 | INSS 11% 220,00 (o fornecedor devolveu em 30/11) | 26/11 |
| Total | | | 1.239,15 | |

- **Qual vale:** o pagamento cheio, como está. Decidido pelo Tiago em 14/12/2026: o caso fica como batido; quando cada guia chegar, ela é paga como lançamento avulso, sem previsão. Se a previsão já existir, pode ficar.
- **Como zerar:** pagar as guias como avulso. As das PP-00441 e PP-00443 venceram por volta de 20/11 e terão multa e juros.
- **Para a gestão:** a agência pagou R$ 1.239,15 de imposto retido aos fornecedores e ainda vai recolher esse valor. O custo aparece quando as guias forem pagas, fora da PP.

## NFs da Fin × nota real (30/11/2026)

Base: Fin. Conta Califórnia de 29/11/2026, aba Faturamento California, e o XML das NFS-e emitidas por Salvador de 10/11 a 27/11/2026 (consulta da prefeitura). O XML é a nota real: quando ele diverge da planilha, vale o XML. Achado na carga das NFs da Fin pelo faturamento (decisão 288).

### DIV-059 · PIS e COFINS da aba Faturamento: percentual digitado linha a linha, sem seguir o item da nota

- **O que é:** na aba Faturamento California, o PIS (coluna P) e o COFINS (coluna Q) são fórmulas digitadas em cada linha, com três percentuais diferentes. Das 284 notas emitidas desde 01/10, 156 usam `=N*0.65%` e `=N*3%`, 106 usam `=N*1.65%` e `=N*7.6%`, 16 usam `=N*1.65%` e `=N*7%`, e 6 estão vazias. O percentual não acompanha o item da nota: a 6505 (linha 6552) é item 17.10 e está com 0,65% e 3%; a 6421 (linha 6463) é item 12.08 e está com 1,65% e 7%.
- **A nota real:** o XML e o PDF da prefeitura trazem o item da lista de serviços. A maior parte das notas de Salvador de 10/11 a 27/11 é item 17.10 (CNAE 82.30-0-01/17.10) ou 17.06 (73.11-4-00). Na própria nota, o PIS e o COFINS também não seguem o item: a 6505 (17.10) traz 1,65% e 7,6%; a 6406 e a 6415 (17.10) trazem 0,65% e 3%.
- **Efeito no sistema:** a regra de 23/11 (decisão 276) escolhia o CNAE pelo PIS da planilha (0,65% → 82.30-0-01/12.08; 1,65% → 17.10). Como o percentual não segue o item, a regra errou nos dois sentidos. Pôs 12.08 em notas que são 17.10 ou 73.11: em 30/11 o Tiago mandou corrigir pelo XML, e as notas foram canceladas e reemitidas (24 da carga de 30/11 e 33 registradas de 23 a 25/11); a 6502 e a 6538 esperam desfazer a baixa. E pôs 17.10 numa cópia da 6421, que é 12.08 pelo PDF (cópia cancelada em 30/11, ver DIV-063).
- **Qual vale:** o item da nota (XML ou PDF da prefeitura).
- **Para zerar na planilha:** definir com o financeiro o percentual que vale para cada nota e usar o mesmo nas colunas P e Q.
- **O que acerta na planilha (30/11):** a coluna de tipo de serviço da aba Faturamento (ATV, ATVN, PUBLI) bate com o item da nota em todas as 117 notas do XML de 10/11 a 27/11: ATV é 12.08 (15 notas), ATVN é 17.10 (59) e PUBLI é 17.06, CNAE 73.11-4-00 (43). Com o OK do Tiago, ela passou a valer para as notas de 01/10 a 09/11, que ainda não têm XML.
- **Notas de 01/10 a 09/11 corrigidas por essa coluna (30/11):** 11 estavam com outro CNAE. Oito foram canceladas e reemitidas: 6388, 6408, 6416 e 6419 (de 17.10 para 12.08), 6401, 6402 e 6423 (de 12.08 para 73.11) e 6413 (de 73.11 para 17.10). A 6398 (12.08 → 73.11), a 6404 e a 6405 (17.10 → 12.08) foram corrigidas no mesmo dia, depois que a conciliação desfez as baixas; a 6404 voltou com as duas parcelas da planilha (linhas 6444 e 6445).
- **GoCrazy (XML de Santo André, 48 a 67, recebido em 30/11):** a coluna de tipo de serviço não basta, porque a GoCrazy também emite item 17.01 (consultoria, CNAE 70.20-4-00), que a planilha marca como PUBLI (48 e 60 a 63). Pelo XML, a 48 passou de 12.08 para 70.20-4-00, e a 55 e a 65 de 12.08 para 17.10. A 56 e a 57 (12.08 → 73.11, com a matriz da Gocase como tomadora) foram corrigidas no mesmo dia, depois que a conciliação desfez a baixa.
- **XML de Salvador de 01/10 a 10/11 (recebido em 30/11):** o CNAE das 144 notas válidas da faixa 6276 a 6434 bate com o sistema, já corrigido pela coluna de tipo de serviço.
- **Falta conferir:** se a DRE da planilha usa as colunas O a T da aba Faturamento.

### DIV-060 · Valor da NF errado na aba Faturamento

| NF | Linha | Na planilha | Na nota (vale) |
|---|---|---:|---:|
| 6439 (Boticário - Encontro FVC Natal Estandes) | 6481 | R$ 33.176,75 | R$ 33.175,76 |
| 6470 (Ambev - Sequencial Mídia) | 6516 | R$ 68.208,00 | R$ 8.867,04 |
| 6471 (Ambev - Sequencial Mídia) | 6517 | R$ 8.867,04 | R$ 68.208,00 |
| 6504 (Deezer - Live Caldeiras) | 6551 | R$ 766.824,51 (`=1533649.01/2`) | R$ 766.824,50 |

- A 6470 e a 6471 estão com os valores trocados entre si; a soma das duas não muda. A 6439 tem dígitos trocados (R$ 0,99). A 6504 divide o job por 2 e a nota saiu com o centavo para baixo.
- **Sistema:** corrigido pelo XML em 30/11.
- **Para zerar na planilha:** corrigir as células L6481, L6516, L6517 e L6551.
- **Também pelo XML (30/11):** a 146 de Fortaleza é R$ 53.501,93 (na aba Faturamento Cali Fortaleza, linha 163: R$ 53.501,92); o sistema foi registrado com o valor da nota. A 6303 (Beach Park) é R$ 50.026,41 na nota; a aba Faturamento (linha 6330) e o sistema tinham R$ 50.026,44. A entrada da Conta Santander Califórnia (linha 58201) tem R$ 50.026,42, mas o extrato do banco mostra R$ 50.026,41 em 30/10, igual à nota. Decisão do Tiago em 30/11: o sistema usa o valor da nota. Em 30/11 o Fechamento desfez a baixa de 30/10 (que estava em R$ 50.026,42, pela planilha), com o OK do Tiago, e a 6303 foi reemitida com R$ 50.026,41. A diferença de R$ 0,01 é só da linha 58201 da planilha, não do banco. Decisão do Tiago em 30/11 ("Baixar 50.026,41"): o título foi baixado por R$ 50.026,41 em 30/10, o valor do PIX, sem ligação com a linha 58201, que passou para o só DRE. O R$ 0,01 fica só no DRE, como erro da planilha.

### DIV-061 · Data de emissão em 2027 na aba Faturamento

- **O que é:** as notas 6496, 6497, 6498 e 6501 (linhas 6543, 6544, 6545 e 6548) têm a emissão (coluna G) em 19/11/2027. A nota diz 19/11/2026.
- **Sistema:** 19/11/2026 (regra de 23/11, confirmada pelo XML).
- **Para zerar na planilha:** corrigir a coluna G das quatro linhas.
- **Vencimento em 2027:** a 6514 (Warner, linhas 6566 a 6569) tem o vencimento em 24/12/2027; a nota diz 24/12/2026. O sistema registrou 24/12/2026 em 01/12. Para zerar, corrigir o vencimento das quatro linhas.

### DIV-062 · Nota emitida duas vezes na prefeitura

- **O que é:** a 6531 e a 6532 (Ambev, a mesma PO, R$ 12.937,00, 26/11/2026) estão as duas emitidas, nenhuma cancelada. A planilha só tem a 6532 (linha 6586, Flying Fish - Kick Off 2T 2026).
- **Sistema:** só a 6532.
- **Na Fin de 20/12:** a 6531 passou a aparecer na aba Faturamento, sem job (R$ 12.937,00, 26/11). Continua fora do sistema (21/12).
- **Para zerar:** o financeiro cancela uma das duas na prefeitura.

### DIV-063 · Nota em dobro ou com número trocado no sistema

- **6475** (Beats - Quiosque Copacabana, AMB-1058, R$ 535.000,00): lançada duas vezes no sistema (17 e 19/11); a prefeitura tem uma nota só. A cópia de 19/11 foi cancelada em 30/11.
- **6481 / 6483:** a nota da Tako (R$ 168.955,35) estava como 6481 no CHE-1001 e de novo como 6483 no job da planilha. Pela nota, é a 6483; a 6481 é da Orla (R$ 30.353,05, linha 6528 da planilha). Em 30/11 a cópia do job da planilha foi cancelada e a do CHE-1001 passou a 6483.
- **6406, 6415 e 6421:** cada uma estava duas vezes no sistema. Pela planilha (linhas 6327, 6328 e 6366), a cópia em aberto era a NF de outubro: a 6300, a 6301 e a 6336, parcela 1/2 dos mesmos serviços (os PDFs da 6406, da 6415 e da 6421 dizem "parcela 2/2"). Em 30/11, com o OK do Tiago, a cópia em aberto de cada uma foi cancelada e reemitida como 6300 (PLA-1001, 09/10, R$ 35.241,50), 6301 (END-1001, 09/10, R$ 15.938,24) e 6336 (KIN-1001, 15/10, R$ 40.000,00), com a data e o vencimento da planilha. As cópias pagas da 6406, da 6415 e da 6421 ficaram; o PDF da 6406, que estava na cópia cancelada, foi anexado à que ficou. Pelos PDFs, a 6406 e a 6415 são item 17.10 e a 6421 é 12.08 (a cópia cancelada da 6421 estava em 17.10). A 6336 saiu primeiro em 17.10, copiando a cópia cancelada; no mesmo dia, com o OK do Tiago, foi cancelada e reemitida em 12.08, como a parcela 2/2. O item das três notas de outubro só se confirma com o XML de outubro.
- **6445:** no sistema, R$ 39.166,01 (só o MER-1001); na nota e na planilha (linhas 6487 e 6488), R$ 64.166,00 com dois itens. A planilha também tem a 6346 (linhas 6378 e 6379) com o mesmo par; aguarda o XML de outubro para saber se a 6346 foi cancelada. Em 01/12 a 6445 do MER-1001 foi cancelada e reemitida com R$ 39.166,00, e o Estúdio Creator House 2T (R$ 25.000,00) entrou como segunda parte da mesma nota (DIV-074). O centavo que sobra no envio do GP está na DIV-066. Em 22/12 a 6346 seguiu o mesmo caminho: R$ 39.166,00 no MER-1001, pelo envio de outubro, e R$ 25.000,00 presos ao Estúdio Creator House 2T (DIV-092).

### DIV-064 · Número da NF errado nas abas de conta

- **"NF 6081" no lugar da 6481:** Conta California BB, linhas 44389 (entrada de R$ 30.353,05 prevista para 30/11, Orla) e 44390 (ISS retido de R$ 607,06). A 6081 é uma nota de agosto; a da Orla é a 6481, que tem o ISS retido de R$ 607,06.
- **"NF 6156" no lugar da 6357:** Conta Santander Califórnia, linha 59168 (imposto retido de R$ 208,77 em 10/11). A entrada da linha 59167 cita a 6357, e 2% da 6357 são os R$ 208,77.
- **"NF 6284" no lugar da 6302:** Conta California BB, linha 44777 (previsão de R$ 253.800,18 em 10/12, Ifood - Corrida Pão de Açúcar 3T 2026). A nota desse valor e desse job é a 6302, no sistema e na aba Faturamento.
- **"NF 20650" no lugar da 6526:** Conta California BB, linha 44955 (previsão de R$ 10.440,00 em 25/12, Pátria - Campanha Crédito Prev Veículo 4T 2026). A nota é a 6526.
- **"NF 4698" junto da 145 de Fortaleza:** Conta California BB, linhas 44465 (previsão de R$ 28.560,00 em 03/12, Montenegro - Mídia On Veículo 3T 2026) e 44366 (R$ 5.712,00). A 4698 é uma nota de junho de 2025; a do Mídia On é a 145 de Fortaleza, de 16/09, que ainda não está no sistema (falta o cadastro da Montenegro).
- **Número repetido:** a linha 6421 da aba Faturamento (R$ 340,00, Hitlab - Royalts Conteúdo 4T 2026) usa o número 6282, que é da Nacional Gás (linhas 6307 e 6309). Pelo XML, essa nota é a 6382 (30/10, tomadora OneRPM), registrada no sistema em 30/11.
- **Fortaleza, setembro:** a aba Faturamento Cali Fortaleza tem as notas 128 a 136 com emissão em 25/08. Pelo XML, as notas desses valores são as NFS-e 137 a 144, de 15 e 16/09 (128 = 137, 129 = 138, 130 = 139, 131 = 140, 134 = 141, 136 = 142, 132 = 143, 135 = 144). As entradas de 06/10 no Santander (linhas 56612 a 56626) já citam 137 a 144. Recebidas antes de 03/11, ficam só no histórico.

### DIV-065 · Previsão de recebimento diferente do valor da nota

- **6461 (Ânima):** nota de R$ 16.950,65 (linha 6506; o XML confirma); previsão de R$ 16.960,65 (Conta California BB, linha 44797). R$ 10,00 a mais na previsão.
- **6315 (Ânima):** item da Holding de R$ 90,43 (linha 6344); entrada de R$ 90,63 em 09/11 (Conta Santander Califórnia, linha 58657). R$ 0,20 a mais.
- **6407 (Oppa):** nota de R$ 750,00 (linha 6448); entrada prevista de R$ 751,58 em 27/11 (Conta Santander Califórnia, linha 60304), igual ao valor do job OOP-1001.
- **6303 (Beach Park):** na aba Faturamento, a nota é de R$ 50.026,44 (linha 6330); a entrada de 30/10 na Conta Santander Califórnia é de R$ 50.026,42 (linha 58201). A nota e o extrato do banco têm R$ 50.026,41 (DIV-060). As duas linhas da planilha estão erradas; para zerar, corrigir a 6330 e a 58201 para R$ 50.026,41.

### DIV-066 · Valor do job diferente da soma das notas

- **AMB-1014 (Stella Artois - Press Kit NE):** a NF 6505 é R$ 30.000,00 (linha 6552). Nenhuma edição da planilha interna chega a 30.000,00: todas as linhas são do mesmo tipo de custo, e o faturamento anda em passos de cerca de R$ 0,014. O Tiago decidiu deixar o job em R$ 29.999,99 (30/11). R$ 0,01.
- **WAR-1003 (Warner - FEE Mídia ON):** a planilha soma R$ 128.000,00 (6338, linha 6368; 6497, linha 6544; previsão de dezembro, linha 6637); o job tem R$ 134.213,50. R$ 6.213,50 a menos na planilha; o ajuste vai na última nota.
- **6513 (Youtube - Booth Shopee Stand, linha 6565):** a planilha põe a nota inteira (R$ 374.073,00) no Booth Shopee (GOO-1008, R$ 147.168,70). A nota descreve três serviços: estande booth Mercado Livre, estande booth Shopee e brindes de criadores; e a planilha ainda tem a previsão do Booth Mercado Livre Stand (R$ 84.634,15, linha 6734). Decisão do Tiago em 01/12 (Fin de 01/12, que mantém a nota inteira no Booth Shopee): seguir a planilha. A 6513 foi registrada em 01/12 inteira no GOO-1008, que ficou R$ 226.904,30 acima do previsto; o GOO-1006 (Booth Mercado Livre) segue sem nota. Para zerar, o GP divide a nota entre os dois jobs.
  - **Zerado em 22/12/2026 (decisão do Tiago):** a Fin de 20/12 já divide a nota em três (linhas 6568 a 6570): Booth Shopee R$ 147.168,70 (GOO-1008), Booth Mercado Livre R$ 84.634,15 (GOO-1006) e Youtube - Saving 4T 2026 R$ 142.270,15 (job só da planilha). O registro antigo foi cancelado, e a 6513 entrou em duas partes com o mesmo número: R$ 231.802,85 (GOO-1008 e GOO-1006, os dois iguais ao previsto) e R$ 142.270,15 como NF da planilha.
- **ANI-1008 (Ânima - Always Holding), outubro e novembro:** o previsto de cada mês é R$ 168.105,09, e as dez notas de cada mês somam R$ 168.105,11 (em outubro, as oito de um job mais as partes da 6315 e da 6318; em novembro, mais as da 6458 e da 6464). O ajuste de R$ 0,02 pela planilha do job não foi possível: o sistema trava as linhas do mês que já tem nota ("Outubro já tem nota emitida: as linhas desse mês não mudam mais pelo financeiro"). As notas foram registradas pelo valor do XML em 01/12, e o job ficou R$ 0,02 acima em cada mês.
- **MER-1001 (Meli - Aon Creator House 4T), NF 6445:** o envio do GP tem R$ 39.166,01; na nota (XML) e na planilha (linha 6487), o item é R$ 39.166,00. Em 01/12 a nota foi reemitida com R$ 39.166,00, e o envio continua com R$ 39.166,01. R$ 0,01 fica no envio sem nota.
- **Dezembro (Fin de 20/12, registro de 21/12):** a nota que fecha o job leva o "Ajustar valor" da planilha antes de emitir, como em 30/11. Entraram assim: AMB-1096 (6610, R$ −0,55), NOV-1001 (Hitlab 39, R$ −86,74), AMB-1059 (6644, R$ +0,02), AMB-1065 (6658, R$ −610,31) e DEE-1008 (6677, R$ +0,01).
- **Ficaram R$ 0,01 abaixo:** ANI-1013 em dezembro (a 6592 saiu sem o ajuste, porque o mês já tinha nota) e ASO-1004 (job finalizado; a 6616 fechou o envio do GP de R$ 15.000,00).
- **Ajuste que não chega ao centavo (21/12, decisão do Tiago: "Registre com o ajuste mais próximo"):** o "Ajustar valor" muda o R$ unitário da linha de maior rentabilidade, e o faturamento do job anda em degraus (quantidade da linha × honorários e imposto). Ficou o degrau mais perto da nota: AMB-1097 (6552; Planejamento 15.000,00 → 14.876,79; job R$ 0,01 acima da nota), AMB-1091 (6555; Bucket 35,43 → 35,69; job R$ 1,39 acima) e IFO-1001 (6663; Promotores 600,00 → 599,99; job R$ 0,04 acima). Sem ajuste: AMB-1119 (6672; o degrau da linha é maior que a diferença; job R$ 0,78 acima) e ANI-1001 (6584; dezembro já tinha nota; job R$ 90,44 abaixo das notas). No mensal, o ajuste precisa vir antes da primeira nota do mês.
- **Registro de 22/12 (Fin de 22/12, mesma regra):** COL-1005 (6682; Back Drop 3.100,00 → 3.099,96; job R$ 0,01 abaixo da nota) e AMB-1108 (6613; Diretor de Arte 7.848,23 → 7.848,22; fecha no centavo). O COL-1001 ficou R$ 0,01 abaixo das notas, sem ajuste (três meses de R$ 24.500,00, previsto de R$ 73.499,99). No envio do MER-1001, sobra R$ 0,01 também em dezembro (6632), como na 6445.
- **GWM (6673 a 6676, R$ 175.330,14), registradas em 22/12 com o OK do Tiago:** a Fin de 22/12 (Res. Jobs CMH 2026, linhas 195, 196 e 211) divide as quatro notas em três jobs. O Conteúdo tinha R$ 10,00 a menos no sistema, e o Live, R$ 10,00 a mais. Ajustes: MOR-1003 (Coordenador de produção 3.000,00 → 3.007,19; job R$ 0,01 acima das notas) e MOR-1001 (Produção 900,00 → 892,82; fecha no centavo, e o envio do GP acompanhou). O MOR-1004 fechou sem ajuste.

### DIV-067 · Tomador da nota diferente do cliente da planilha

- A coluna C da aba Faturamento traz o grupo; a nota sai para a empresa do grupo. Não muda valor, só o tomador registrado no sistema (que segue o XML):
  - Ambev: CRBS (6519, 6536) e uma filial da Ambev (6522, 6523);
  - Boticário: três filiais (6431 a 6443, 6491 a 6494);
  - Ânima: cada instituição é a tomadora da sua nota;
  - QPC: Lagoons Empreendimentos (6444 e 6322);
  - Spotify: Accenture Song (6484);
  - Gocase (GoCrazy 56, 57): a nota sai para a matriz; no sistema estava a filial.
  - Dezembro (21/12, pelo XML): CRBS (6610, 6658); filiais da Ambev (6550, 6657 e GoCrazy 70); Ânima, cada instituição; Camarote Fest como CBS Produções (6684, 6685); Mercado Livre como Mercado Pago (6633); Sebrae nacional (Hitlab 39). Na GoCrazy 72 e na 6633, o envio do GP trazia outro CNPJ do grupo, e vale o do XML.
  - Ambev (GoCrazy 65): a nota sai para a filial 0006-14.
  - Creators - Aon Loterias (GoCrazy 58, "Gov. Federal" na planilha): a tomadora é a Caixa Econômica Federal (ver DIV-068).
  - Pelo XML de outubro (30/11), mais 32 notas saíram para outra empresa do grupo ou outra filial: Ambev pela CRBS e filiais (6362, 6365 a 6369, 6419), Natura matriz (6342), QPC (6323), 2GB (6357, 6358), Pernod (6411), Mercado Livre (6413), cada instituição da Ânima (6304 a 6321, 6332, 6333) e a Hitlab Royalts 3T sem tomador (6393). As 13 sem baixa foram corrigidas em 30/11 (com o ISS retido da 6388, que o XML mostra). Para as que têm baixa, o Tiago decidiu corrigir todas, mantendo as datas e as linhas de baixa. Em 30/11 a conciliação desfez 18 baixas (6304 a 6321 menos a 6307, 6332, 6333 e 6357); as 18 foram reemitidas com o tomador do XML, sem mudar valor, data, vencimento nem retenção, e a conciliação refaz as baixas nos títulos novos. A 6307 foi corrigida da mesma forma depois que o Fechamento desfez a baixa de 29/10. A 6393 foi corrigida em 01/12, com o tomador "não informado" da decisão 292.
  - Amazon - Beauty Voice 3T 2026 (6290, 6344, 6373, 6374): na planilha, o job não tem cliente e cada nota cita uma empresa diferente. Pelo XML, as tomadoras são a Rohto (6290), a Amazon (6344), a Exi Importação (6373) e a Ville Comércio (6374). Decisão do Tiago em 30/11: um cliente por nota, todas no mesmo job da planilha. As quatro empresas foram cadastradas como clientes e as notas registradas em 30/11. Na 6373, o recebimento é 06/10 na aba Faturamento (que também põe o vencimento em 06/10, antes da emissão de 28/10) e 07/10 na Conta California BB (linha 44213).
  - Educbank - Feira Bett Stand 2T 2026 (5791 e 5805): pelos PDFs, as notas saíram para dois fornecedores do job, a Hells Gift Brindes (5791) e a BM Cenografia (5805), como a coluna de cliente da Fin já dizia. Registradas em 01/12 como NF da planilha no cliente Educbank, com o tomador do PDF, vencimento 03/07/2026 (o da nota) e a previsão de recebimento da Fin (5805 em 09/12/2026; 5791 em 01/03/2027). A 5805 é de 05/06 (substitui a 5790); a Fin põe 01/06.
  - Montenegro (Fortaleza 137 a 151): a nota sai para Villa dos Pássaros Empreendimento Imobiliário SPE, cliente já cadastrado no sistema; o ISS de 5% é retido em todas.
  - Hitlab (6539, 6540): a nota sai com o tomador "não informado" no XML, e a planilha põe o Paypal como cliente (linhas 6596 a 6599). Com a decisão 292, as duas foram registradas em 01/12 com o tomador "não informado", no cliente Hitlab. A 6393 (Hitlab Royalts 4T) também é "não informado" no XML; em 01/12 o Fechamento desfez a baixa de 09/10, com o OK do Tiago, e ela foi reemitida sem CNPJ.

### DIV-068 · NF 58 da GoCrazy recebida com retenções que a planilha não prevê

- **Na planilha:** a NF 58 (Faturamento Go Crazy St André, linha 76; Creators - Aon Loterias Influs 3T 2026, emitida em 29/10, R$ 436.231,60) tem a entrada prevista pelo valor cheio: +436.231,60 em 30/11 (Santander Go Crazy, linha 4276, "Gov. federal", DOC NF 58).
- **No banco:** entraram +386.283,07 em 27/11 no Santander GoCrazy, do mesmo pagador que pagou a NF 50 em 03/11. O faturamento da NF 58 no sistema não tem retenção prevista.
- **Como a conciliação fechou (30/11, com o OK do Tiago):** baixa da NF 58 pelo valor cheio, com as retenções abaixo. As alíquotas foram deduzidas, sem documento: a retenção padrão de órgão federal (IRRF 4,8% + CSLL 1% + COFINS 3% + PIS 0,65% = 9,45%) mais o ISS de 2%.

  | Retenção | Alíquota | Valor |
  |---|---:|---:|
  | IRRF | 4,8% | 20.939,12 |
  | CSLL | 1% | 4.362,32 |
  | COFINS | 3% | 13.086,95 |
  | PIS | 0,65% | 2.835,51 |
  | ISS | 2% | 8.724,63 |
  | **Total** | 11,45% | **49.948,53** |

  Arredondando cada imposto, 436.231,60 − 49.948,53 = 386.283,07, igual ao banco no centavo.
- **Qual vale:** o banco (386.283,07 líquidos); a nota continua de 436.231,60.
- **Para zerar na planilha:** lançar as retenções da NF 58 e trocar a previsão de +436.231,60 em 30/11 pela entrada de +386.283,07 em 27/11.
- **O que a nota diz (XML de Santo André, recebido em 30/11):** a tomadora é a Caixa Econômica Federal, filial de Santo André, e não o CNPJ que estava no sistema. Com o OK do Tiago, só o tomador foi corrigido em 30/11 (cancelada e reemitida, com a baixa refeita pela conciliação). A nota substitui a 54, cancelada em 29/10, que por sua vez substituiu a 53. Ela declara retenção de IR de 1,5% (6.543,47), CSLL de 1% (4.362,32), PIS de 0,65% (2.835,51), COFINS de 3% (13.086,95) e ISS de 2% (8.724,63), num total de 35.552,88, com líquido de 400.678,72. O banco recebeu 14.395,65 a menos que esse líquido: exatamente 3,3% da nota, a diferença entre o IR de 4,8% retido pelo pagador e o de 1,5% declarado.
- **Falta conferir:**
  - O comprovante de retenção do pagador, para confirmar a divisão entre os impostos.
  - IR em dobro: a planilha tem "IRRF NF 58 Creators - Aon Loterias Influs 3T 2026", −6.543,47 (1,5% da nota), pago pela GoCrazy em 19/11 (Santander Go Crazy, linha 4189). Se o órgão também reteve 4,8% de IR, o IR da NF 58 foi pago duas vezes (R$ 6.543,47 a recuperar ou compensar). A NF 50 tem o mesmo par: IRRF de 1,5% (R$ 10.950,00) pago pela GoCrazy em 19/11 (linha 4186).

### DIV-070 · Um job da planilha e dois jobs no sistema com o mesmo nome: Deezer - Sessions Pacubra

- **Na planilha:** o job "Deezer - Sessions Pacubra 4T 2026" tem três notas: 6354 (linha 6392, R$ 1.595.697,28), 6409 (linha 6450, R$ 1.084.340,72) e 6410 (linha 6451, R$ 379.411,73), que somam R$ 3.059.449,73.
- **No sistema:** o DEE-1001 (Deezer Live, faturamento previsto de R$ 3.059.449,73) e o DEE-1002 (Conteúdo (2 Eventos), R$ 173.254,13) têm o mesmo nome no financeiro. O histórico importado liga a chave da planilha ao DEE-1002. Por isso a 6409 e a 6410 foram lançadas no DEE-1002 em 23/11, que ficou R$ 1.290.498,32 acima do previsto. Em 24/11 o financeiro tinha conciliado os recebimentos de 19/11 dessas duas como "Recebimento antes da NF" no DEE-1001.
- **Qual vale:** o DEE-1001, porque a soma das três notas é o faturamento previsto dele no centavo. Decisão do Tiago em 30/11.
- **Sistema:** em 30/11 a 6354 foi registrada no DEE-1001. A 6409 e a 6410 foram canceladas e reemitidas no DEE-1001, depois que a conciliação desfez as baixas. O DEE-1001 ficou com R$ 3.059.449,73 faturados, igual ao previsto, e o DEE-1002 voltou a zero.
- **Histórico:** em 30/11 o Fechamento ligou a chave da planilha ao DEE-1001 em todas as cargas (custos, receitas e previsões). Pela regra nova, nome repetido no sistema não casa sozinho e vira pendência.
- **Para zerar:** dar nomes diferentes no financeiro aos dois jobs.

### DIV-071 · Recebimento e previsão do "Sequencial Mídia 2T" da Ambev sem NF na aba Faturamento

- **Nas abas de conta:** as entradas de R$ 136.416,00 e R$ 17.734,08 em 03/11 (Conta Santander Califórnia, linhas 58277 e 58251, "Ambev - Sequencial Mídia 2T 2026") citam a NF 5465. Essa nota é outra: Brahma - Carnaval Camarote Geral 1T 2026, R$ 113.299,02, recebida em 14/04. Há também uma saída de R$ 136.416,00 em 08/09, do mesmo job (linha 54740). E há previsões dos mesmos dois valores em 01/02/2027 (Conta California BB, linhas 45626 e 45627) que citam a "NF 5563", ausente da aba Faturamento.
- **Na aba Faturamento:** não há nota do Sequencial Mídia 2T com esses valores. Os mesmos valores aparecem no 3T, nas NFs 6422 e 6423 (no sistema, em aberto), com previsão em 01/04/2027 (linhas 45829 e 45830).
- **No sistema:** os dois créditos de 03/11 não têm título para conciliar.
- **Falta conferir com o financeiro:** de qual nota são os créditos de 03/11, se a entrada de 03/11 devolve a saída de 08/09 e se a previsão de fevereiro repete a de abril.
- **Explicada pela Fin de 01/12:** as entradas de 03/11 passaram a citar as NFs 5872 (R$ 17.734,08) e 5873 (R$ 136.416,00), repasses mensais do Sequencial Mídia 2T; a previsão de 01/02/2027 cita as NFs 6188 e 6189. As quatro já estavam no sistema; a 5872 e a 5873 estão baixadas em 03/11, ligadas aos dois créditos. Nada a mudar no sistema.

### DIV-072 · Reembolso de R$ 268,35 pago duas vezes (PP-01028), em 11/11 e de novo no PIX de 18/11

- **O que é:** um colaborador recebeu duas vezes o mesmo reembolso de alimentação de R$ 268,35, da PP-01028 (job Meli - Big Live BF 4T 2026).
- **Na planilha (Conta Santander Califórnia):**
  - a linha 59304, de 11/11, tem −268,35 com o texto "PP01208": é a PP-01028 com dois dígitos trocados;
  - a linha 59476, de 18/11, tem −2.189,09 e cita seis PPs: 01018, 01019, 01020, 01021, 01027 e 01028.
  - A PP-01028 aparece nas duas, e o custo do job leva 268,35 a mais.
- **No sistema:**
  - a PP-01028 está paga em 11/11;
  - o PIX de 18/11 está conciliado com as outras cinco PPs (R$ 1.920,74) e com R$ 268,35 de pagamento a maior;
  - o pagamento a maior saiu no subtipo 02.998 (AV-00477), e o valor fica a recuperar do colaborador (AV-00478, previsto para 15/12);
  - as duas linhas da planilha estão presas às baixas.
- **A prova:** as cinco PPs somam R$ 1.920,74, e 1.920,74 + 268,35 = 2.189,09, o valor do PIX. A PP-01028 já tinha saído em 11/11, no mesmo valor.
- **Qual vale:** o sistema. A planilha soma a PP-01028 duas vezes.
- **Para a gestão:** o reembolso foi pago em dobro. O sistema cobra a devolução, e a planilha conta o valor como custo do job.
- **Como zerar:**
  - se o financeiro confirmar que os 268,35 de 11/11 eram de outro reembolso, reclassificar o pagamento a maior;
  - senão, a planilha tira a PP-01028 da linha 59476 e lança 268,35 a recuperar.

### DIV-073 · Job da planilha com outro nome no sistema e sem ligação no histórico: Ambev - Coffee Break 2 SP

- **Na planilha:** a NF 6474 (linhas 6520 e 6521) cobre "Ambev - Coffee Break 3 SP 4T 2026" (R$ 480,81) e "Ambev - Coffee Break 2 SP 4T 2026" (R$ 509,06).
- **No sistema:** o Coffee Break 3 é o AMB-1076. O Coffee Break 2 não tem job com esse nome; pelo valor, é o AMB-1056, "Ambev - Coffee Break SP 4T 2026" (faturamento previsto de R$ 509,06). No histórico, a chave da planilha do Coffee Break 2 não está ligada a job nenhum.
- **Sistema:** a 6474 foi registrada em 01/12 no AMB-1076 e no AMB-1056.
- **Para zerar:** dar ao AMB-1056 o nome da planilha no financeiro, ou ligar a chave da planilha ao AMB-1056 no histórico.

### DIV-074 · Uma NF registrada em partes no sistema, com o mesmo número

- **O que é:** a nota junta jobs que o sistema não consegue pôr num faturamento só (job do sistema com job só da planilha, ou empresas gerenciais diferentes). Decisão do Tiago: registrar a mesma nota em partes, com o mesmo número, a mesma emissão, o mesmo vencimento e o mesmo tomador. A soma das partes é o valor da nota. É de propósito, não é nota em dobro.
- **6222 (California Salvador, 09/09, vencimento 24/10, Google, R$ 1.870.365,00), registrada em 01/12 em 3 partes:**
  - parte 1, Novo com vários jobs (decisão 292): GOO-1004, GOO-1009, GOO-1015, GOO-1016 e GOO-1010, R$ 1.154.292,23;
  - parte 2, NF da planilha (California, regional SP): Creator Collective Q3 3T, Gemini Criadores 3T e Creator Collective Brand Edition 4T, R$ 633.808,48;
  - parte 3, NF da planilha (CCH, regional Agency): Programa Aprenda Conteúdo 3T, R$ 82.264,29. A CCH não tem CNPJ próprio: é uma divisão gerencial da California, e as notas dela saem pela California. Por isso a parte fica separada, mas não é divergência.
- **6445 (12/11, vencimento 10/02/2027, Mercado Livre, R$ 64.166,00), em 2 partes:** MER-1001 pelo envio do GP (R$ 39.166,00, reemitida em 01/12) e Estúdio Creator House 2T como NF da planilha (R$ 25.000,00, cliente MEL, CCH, regional Agency).
- **Dezembro, registradas em 22/12 em 2 partes (job do sistema + NF da planilha):**
  - Google 6642 e 6648 a 6654: R$ 18.093,70 em cada um dos jobs GOO-1021 a GOO-1028, e o resto no "Youtube - Saving 1T 2027";
  - Google 6558: GOO-1010 (R$ 103.378,91) e "Youtube - Saving 2 4T 2026" (R$ 3.499,09);
  - Mercado Livre 6632: MER-1001 pelo envio do GP (R$ 39.166,00) e Estúdio Creator House 2T (R$ 25.000,00), como a 6445;
  - Colgate 6686: COL-1001 (R$ 60.144,60) e "Colgate - Lives Shop AON 3T 2026" (R$ 49.000,00).
- **Para conferir:** somar as partes pelo número e pelo estabelecimento antes de comparar com a planilha ou com o XML.

### DIV-075 · Tomador tirado do PIX, sem XML

- **6267 e 6268** (ANI-1002 e ANI-1003, 28/09, R$ 9.742,76 cada, pelo envio do GP): o XML de setembro não está disponível. O tomador registrado é o CNPJ de quem pagou o PIX de cada nota, com o OK do Tiago (01/12, "Sim, pelo PIX").
- **Para confirmar:** conferir com o XML ou o PDF de setembro, quando chegarem.

### DIV-076 · Notas da Nacional Gás sem job na Fin: 6528, 6529 e 6530

- **Na Fin de 01/12:** as notas estão na aba Faturamento California (linhas 6583 a 6585, R$ 879,97, R$ 955,16 e R$ 1.365,60, emitidas em 26/11, vencimento em 04/01/2027, cliente Nacional Gás), mas sem job na coluna de jobs.
- **Pelo XML:** "Expositores", ordens de compra 17125 a 17127, item 17.10, sem ISS retido.
- **O que é:** um job já faturado que a produção ainda não abriu.
- **Sistema:** registradas em 01/12 como NF presa ao job da planilha (decisão 276), com o nome provisório "Nacional Gás - Expositores 4T 2026" (regional NO). Quando o financeiro abrir o job e escolher esse nome na sugestão, as notas e os títulos passam para ele sozinhos. Se o job for aberto sem escolher a sugestão, as notas ficam avulsas, e hoje não há como ligá-las depois.
- **6629 e 6630 (22/12/2026):** na Fin de 22/12 (linhas 6702 e 6703, R$ 3.059,81 e R$ 4.918,99, emitidas em 10/12, vencimento em 01/02/2027, trimestre 3T 2026), também sem job. São das ordens de compra 17201 e 17200, item 17.06. Registradas da mesma forma, com o nome provisório "Nacional Gás - Campanha Empresarial 3T 2026" (regional NO).
- **Para zerar na planilha:** pôr o nome do job na coluna de jobs das cinco linhas.

### DIV-077 · Carrinho do Trident lançado no job Boca Rosa na Fin

- **Na Fin de 29/11:** a linha 56233 da Santander California (01/10, R$ 6.000,00, "PP01170 - Carrinho de Trident") está no job Boca Rosa Festa Debut 4T 2026.
- **Sistema:** a PP-01170 (carrinho, R$ 6.000,00) é do job HOU-1001 (Trident Festa Debut), criada pelo GP em 12/11. Aprovada e baixada pelo histórico em 01/12, na data do PIX, ligada à linha.
- **Qual vale:** o job da PP, que tem a NF do fornecedor. O custo de R$ 6.000,00 sai do Boca Rosa e vai para o Trident na rentabilidade.
- **Para zerar:** o financeiro troca o job da linha na Fin.

### DIV-078 · Tarifa bancária da Fin sem débito no extrato (30/10)

- **Na Fin de 29/11:** a linha 58202 da Santander California lança R$ 35,64 de tarifas bancárias em 30/10.
- **No extrato:** não há débito de tarifa nesse valor em outubro nem até 30/11. As outras tarifas de outubro da Fin já estavam no só DRE pelo mesmo motivo.
- **Sistema:** a linha foi para o só DRE (01/12, Tiago): conta no resultado e não no saldo. O dia 30/10 fecha com o banco.
- **Para zerar:** se o extrato de novembro mostrar a cobrança depois, a divergência se resolve sozinha. Se não mostrar, é erro da planilha, e a tarifa sai do DRE no relatório final.

### DIV-079 · Rendimento lançado na conta corrente do BB, que entrou na aplicação

- **Na Fin de 29/11:** a linha 44266 do BB California lança R$ 21,17 de rendimento de aplicação em 31/10, na conta corrente.
- **No extrato:** o BB California não tem esse crédito em outubro nem em novembro. O rendimento é da aplicação (BB Rende Fácil California), que está no sistema sem extrato.
- **Sistema:** a linha foi para o só DRE (01/12, Tiago): o rendimento fica no resultado, e o saldo do BB fecha outubro com o banco.
- **Resolvida em 29/12/2026 (Gustavo, com o acordo do Tiago):** os R$ 21,17 entraram no saldo inicial do Rende Fácil em 03/11, que passou de R$ 595.978,67 para R$ 595.999,84 (migration `20261229140001`). Não lançar o rendimento: ele já conta no DRE.

### DIV-080 · Saldo de setembro da Santander California acima do movimento na Fin de 29/11 (corrigido na de 01/12)

- **Na Fin de 29/11:** o saldo da Santander California em 30/09 é R$ 27.017,74, mas o saldo de agosto (R$ 80.344,83) mais o movimento de setembro da mesma aba (−R$ 65.696,70) dá R$ 14.648,13, R$ 12.369,61 a menos. A causa são as linhas 54969 (R$ 1.906,60) e 54970 (R$ 10.463,01), de 08/09, tipo DC 3T 2026: têm débito e a célula de Saldo vazia, e o saldo corrido as pula. O erro segue em outubro (R$ 426.598,84 contra R$ 414.229,23).
- **No banco:** a ContaMax California fecha exatamente no saldo pelo movimento, e a conta corrente começa a véspera do início zerada.
- **Sistema:** soma as linhas, não a célula do saldo. Vale R$ 14.648,13 em 30/09 e R$ 414.229,23 em 02/11.
- **Em 30/12/2026 (Gustavo, com o acordo do Tiago):** o saldo inicial de 03/11 passou a R$ 413.479,15 (migration `20261230130001`), R$ 750,08 abaixo da Fin de 01/12. A origem da diferença não foi achada no sistema.
- **Na Fin de 01/12:** já corrigido. A coluna Saldo bate com a soma das linhas em setembro (R$ 14.648,13), outubro (R$ 414.229,23) e novembro (R$ 507.164,85). A linha 54970 ganhou a fórmula, e a 54969 mudou de conteúdo e valor, com o mesmo total no mês. Recarregar o 3T com a Fin de 01/12 é decisão do Tiago.

## NFs da Fin de 20/12 × nota real (21/12/2026)

Base: Fin. Conta Califórnia de 20/12/2026 (versão 13), aba Faturamento, e o XML das NFS-e de Salvador de 29/11 a 21/12, da GoCrazy (69 a 72), de Fortaleza (1 a 3) e da Hitlab (39). As de São Paulo (414 e 415) seguem a planilha, como em 30/11. Achado no registro das NFs de dezembro pelo faturamento (o mesmo caminho de 30/11).

### DIV-083 · Valor da NF na aba Faturamento diferente da nota (dezembro)

| NF | Na planilha | Na nota (vale) |
|---|---:|---:|
| Fortaleza 1 (Montenegro - Mídia On Plataformas) | R$ 9.464,73 | R$ 9.962,87 |
| 6687 (Ambev, sem job na planilha) | R$ 1.023,93 | R$ 1.029,93 |
| 6692 (Deezer - Sessions Show Henry Conteúdo) | R$ 71.428,00 | R$ 71.428,36 |
| 6631 (Nomad - Fee) | R$ 34.883,02 | R$ 34.882,98 |
| GoCrazy 72 (Gocase - Fee) | R$ 26.540,32 | R$ 26.540,33 |
| 6694 (Deezer - Pacaembu & Praça Artes) | R$ 126.377,54 | R$ 126.377,53 |

- **Fortaleza 1:** a planilha pôs o valor líquido (a nota menos os 5% de ISS retido pelo tomador, R$ 498,14). A 2 e a 3, da mesma data e do mesmo tomador, estão pelo valor da nota. A numeração de Fortaleza recomeçou em 1 em dezembro.
- **Sistema:** registradas pelo XML em 21/12 (a 6631 já estava no sistema com o valor da nota; a 6694 entrou em 22/12; a 6687 ainda espera decisão).
- **Para zerar na planilha:** corrigir o valor das seis linhas.

### DIV-084 · NF 6641 registrada no sistema R$ 0,01 abaixo da nota

- **6641** (Ânima - Fotos IES Extras, ANI-1017, 14/12): R$ 55.161,55 no XML e na planilha; o sistema tem R$ 55.161,54. A nota foi registrada no sistema em dezembro, fora desta carga.
- **Para zerar:** cancelar e reemitir com o valor da nota, ou deixar o centavo registrado aqui. Decisão do Tiago.

### DIV-085 · NF 402 registrada no job Artístico

- **Planilha:** um job só para o Beats - Esquenta Festival 3T 2026 (Res. Jobs HTLB, linha 11), com as NFs 402 (R$ 406.542,81) e 38 (R$ 2.011.107,39). Soma R$ 2.417.650,20.
- **Sistema:** dois jobs do mesmo projeto. A 38 é do AMB-1002 e fecha com o previsto. A 402, que tem R$ 350.000,00 de dedução de cachê artístico, é do AMB-1001 (Artístico), que tem R$ 350.000,00 em PPs pagas.
- **Causa:** em 23/11 a 402 foi registrada no AMB-1002, porque o de-para do histórico liga o job da planilha a ele. O AMB-1002 ficou R$ 406.542,81 acima do previsto, e o AMB-1001, sem nota.
- **Corrigido em 22/12/2026 (decisão do Tiago):** a 402 foi cancelada no AMB-1002 e registrada pelo envio do AMB-1001, com a mesma data, o mesmo CNAE e o mesmo vencimento. O orçado do AMB-1001 subiu R$ 3.785,01 (faturamento de R$ 402.193,36 para R$ 406.542,81).
- **Conta:** a soma dos dois jobs no sistema é a do job da planilha.

### DIV-086 · Notas do AMB-1028 acima do previsto

- **Planilha:** o Skol - Fortal Influs 3T 2026 (Res. Jobs 2026, linha 455) tem três notas: 6251 (R$ 55.672,92), 406 (R$ 383.311,80) e 408 (R$ 11.615,51). Somam R$ 450.600,23, com R$ 340.000,00 de custo planejado.
- **Sistema:** o AMB-1028 nasceu em outubro só com a última contratação: custo de R$ 40.000,00 e previsto de R$ 55.672,92, igual à 6251. As outras contratações, de agosto e setembro, são do sistema antigo.
- **Diferença:** R$ 394.927,31 de nota acima do previsto.
- **Por que segue em aberto:** o ajuste do financeiro sobe o orçado, e o planejado não muda depois da abertura. O resultado previsto do job iria de R$ 4.800,00 para cerca de R$ 322.600,00, sem o custo da parte antiga. Decisão do Tiago.
- **Na planilha:** a 408 tem R$ 11.615,51 na aba Faturamento e R$ 11.515,51 na entrada prevista (Conta BB, linha 45340). R$ 100,00 a corrigir.
- **Conferido na Fin de 22/12/2026:** notas, custo e entradas previstas iguais aos da versão anterior.
- **Custo da parte antiga:** os R$ 350.000,00 da planilha são nove pagamentos, de agosto a outubro (R$ 340.000,00 em agosto e setembro, R$ 10.000,00 em outubro). Eles já estão no histórico do sistema, ligados ao AMB-1028. A Rentabilidade não os soma, porque um job da planilha ligado a um job do sistema usa só os números do sistema: ela mostra R$ 450.600,23 faturados e custo zero.
- **Custo da contratação de outubro:** os R$ 40.000,00 planejados não têm PP no sistema nem pagamento ou previsão na planilha. A confirmar com o GP.

### DIV-087 · NF por valor diferente da versão aprovada

| Job | NF | Versão aprovada | Na nota e na planilha | Depois de 22/12 |
|---|---|---:|---:|---:|
| AMB-1009 (Budweiser - Planejamento 2027 RJ) | 6359 | R$ 15.000,00 | R$ 16.000,00 | R$ 16.000,01 |
| AMB-1015 (Skol - Menos é mais Backdrop) | 6330 | R$ 16.061,64 | R$ 17.000,01 | R$ 16.061,64 |
| AMB-1052 (Bees - Jaquetas) | 6490 | R$ 1.781,53 | R$ 2.157,33 | R$ 2.157,33 |

- **Causa:** a nota saiu por um valor que não está na versão aprovada, sem errata nem alteração no sistema.
- **AMB-1009:** o Planejamento foi de R$ 10.777,23 para R$ 11.495,72. Uma linha só não chega a R$ 16.000,00, e o sistema recusa R$ 15.999,99, por ficar abaixo da nota.
- **AMB-1052:** a nota tem R$ 270,00 de custo a mais que a versão. A Logística foi de R$ 270,00 para R$ 540,00; a linha foi deduzida pelo valor, sem confirmação do GP.
- **AMB-1015:** a nota corresponde a R$ 674,29 a mais no orçado. O job está finalizado, e o orçado não muda mais. Fica R$ 938,37 de nota acima do previsto. A Fin de 22/12/2026 mantém a nota em R$ 17.000,01 e o custo em R$ 8.640,00.
- **Decisão do Tiago em 22/12/2026:** ajustar pelo valor da nota.

## NFs da Fin de 22/12/2026

Base: Fin. Conta Califórnia de 22/12/2026 (versão 14), aba Faturamento, e o XML das NFS-e de Salvador. Registro de 23 notas em 22/12 (R$ 3.465.708,93), as mesmas na versão de 20/12.

### DIV-088 · Notas do GOO-1010 acima do previsto

- **Planilha:** o Youtube - GTA VI 4T 2026 (Res. Jobs 2026, linha 680) tem três notas: 6222 (R$ 27.069,93, linha 6246), 6558 (R$ 103.378,91, linha 6625) e 6680 (R$ 267.195,00, linha 6771). Somam R$ 397.643,84, o previsto da abertura do job.
- **Sistema:** as notas do GOO-1010 somam R$ 400.573,91, e o previsto é de R$ 396.780,91. São R$ 3.793,00 de nota acima do previsto:
  - R$ 2.930,07 da 6222: em 01/12 ela entrou com R$ 30.000,00 no GOO-1010 e R$ 30.000,00 no GOO-1015 (Black Creators), como a planilha da época. A planilha mudou depois a divisão para R$ 27.069,93 e R$ 32.930,07;
  - R$ 862,93 da errata de 14/12, que baixou o previsto de R$ 397.643,84 para R$ 396.780,91.
- **Decisão do Tiago em 22/12/2026:** registrar a 6558 e a 6680 como na planilha, sem ajustar o job e sem mexer na 6222.
- **Para zerar:** cancelar e reemitir a parte 1 da 6222 com a divisão nova, e conferir a errata com o GP.

### DIV-089 · Parte da NF 6682 no Lives Shop AON 3T

- **Planilha:** o Colgate - Lives Shop AON 3T 2026 tem R$ 62.355,40 (6686, R$ 49.000,00, linha 6782, e 6682, R$ 13.355,40, linha 6777), e o do 4T tem R$ 60.144,60 (6686, linha 6783).
- **Sistema:** o COL-1001 (o do 4T) tem previsto de R$ 73.499,99, em três meses iguais. R$ 60.144,60 mais R$ 13.355,40 são R$ 73.500,00: os R$ 13.355,40 da 6682 fecham o job do 4T, não o do 3T.
- **Registro de 22/12/2026:** os R$ 13.355,40 entraram no COL-1001. Os R$ 49.000,00 ficaram no job do 3T, que só existe na planilha. No COL-1001, as notas foram divididas em R$ 24.500,00 por mês, de outubro a dezembro, como o previsto.
- **Conta:** a soma dos dois jobs é a mesma nos dois lados (R$ 122.500,00).
- **Para zerar na planilha:** trocar o job da linha 6777 para o do 4T.

### DIV-090 · 6628 cancelada e número da nota da Pátria

- **6628 (Ventura - Sesc Marília 4T 2026, SES-1001, R$ 12.970,00):** registrada em 21/12, quando a planilha e o XML a traziam como válida. Na Fin de 22/12 ela está como cancelada (linha 6701), e entrou a 6695 (linha 6793), do mesmo valor, de 21/12, com vencimento em 21/01/2027. O sistema ainda tem a 6628 e o título em aberto.
- **Pátria - Live RH 4T 2026 (PAT-1007, R$ 30.000,00):** no sistema a nota está como 6694; na planilha é a 6696 (linha 6794). Pelo XML, a 6694 é da Deezer (DEE-1010, R$ 126.377,53). O PDF da nota da Pátria não foi conferido.
- **Para zerar:** cancelar a 6628 e registrar a 6695; corrigir o número da nota da Pátria. Decisão do Tiago.

### DIV-091 · Ânima 6606 e 6607, de dezembro de 2025, sem job na Fin

- **Na Fin de 22/12:** as duas notas estão na aba Faturamento California (linhas 6676 e 6677, R$ 20.000,00 e R$ 15.000,00, emitidas em 07/12/2026, vencimento em 20/01/2027, trimestre 4T 2025), sem nome de job.
- **Pelo XML:** always on de Ânima Educação de dezembro de 2025, ordens de compra AHPO00009219 e AHPO00010100, item 17.06, sem ISS retido.
- **Sistema:** registradas em 22/12 com o OK do Tiago, como NF presa ao job da planilha (decisão 276), com o nome provisório "Ânima - Always On Dezembro 4T 2025" (regional Doca). Não são do ANI-1011, que é do 4T 2026.
- **NF 5581 (Ânima - Holding 4T 2025, R$ 40.000,00, vencida em 17/04/2026):** segue em aberto no sistema, da mesma cliente e do mesmo trimestre. As três linhas da Fin têm a mesma observação sobre o atraso. Os valores são diferentes, e a Fin mantém as três notas e prevê receber a 5581 em 23/12. O texto da 5581 não foi conferido, porque ela entrou sem PDF nem XML. Se a 6606 e a 6607 forem a mesma cobrança refeita, uma das partes sobra no contas a receber.
- **Para zerar:** o financeiro confirma a 5581 com a cliente e põe o nome do job nas duas linhas da planilha.

### DIV-092 · Sete notas em aberto refeitas no job do sistema

- **O que havia:** sete notas estavam presas só ao job da planilha (decisão 276), com o job já aberto no sistema e sem esse faturamento. Duas delas (6691 e 6346) ainda apareciam na fila "A faturar", com risco de nota em dobro.
- **O que mudou em 22/12, com o OK do Tiago:** cada nota foi registrada no job e o registro antigo foi cancelado, com o mesmo número, valor, emissão, vencimento, CNAE e retenção. A soma das notas emitidas é a mesma antes e depois (R$ 67.384.822,88).

| Nota | Valor | Job do sistema | Nome na Fin | Nome do financeiro no sistema |
|---|---|---|---|---|
| 6690 | R$ 173.254,13 | DEE-1002 | Deezer - Sessions Pacubra & Caldeiras Conteúdo 4T 2026 | Deezer - Sessions Pacubra 4T 2026 |
| 6691 | R$ 76.522,43 | DEE-1003 | Deezer - Sessions Show Luisa Pacubra Conteúdo 4T 2026 | Deezer - Sessions Cobertura Show Luisa Pacubra 4T 2026 |
| 6621 | R$ 43.508,39 | DEE-1013 | Deezer - Primavera Sound DJ 4T 2026 | Ativação Deezer Primavera Sound |
| 6622 | R$ 26.082,76 | DEE-1012 | Deezer - Extilag DJ 4T 2026 | Ativação Deezer Exitlag |
| 6331 | R$ 66.310,00 | AMB-1084 | Ambev - Ambientalização SP 4T 2026 | o mesmo |
| 6486 | R$ 9.199,95 | AMB-1074 | Stella Artois - Personalização Cálice NO 4T 2026 | Casa Califórnia - Tako 4T 2026 |
| 6346 | R$ 39.166,00 | MER-1001, outubro | Meli - Aon Creator House 4T 2026 | o mesmo |

- **Como o par foi confirmado:** mesmo cliente e valor igual ao previsto do job. Na 6331 a diferença é de R$ 0,25, e na 6346, de R$ 0,01.
- **AMB-1084:** o previsto era de R$ 66.309,75. A decoração geral dos nichos foi de R$ 10.000,00 para R$ 10.000,18, e o previsto fechou em R$ 66.310,00.
- **6346:** passou a ter duas partes, como a 6445 e a 6632. A do MER-1001 fica no cliente do job; a de R$ 25.000,00, no cliente da nota.
- **AMB-1074:** o nome do financeiro é o do CHE-1001, o verdadeiro Tako, da nota 6483 (R$ 168.955,35).
- **Para zerar:** corrigir o nome do financeiro do AMB-1074. Decisão do Tiago.

### DIV-093 · Cinco notas já recebidas que o sistema não ligava ao job

- **O que havia:** quatro notas estavam presas só ao job da planilha (decisão 276), e a 6353, uma nota só para os três meses, estava toda em outubro. Com isso, R$ 95.671,66 continuavam na fila "A faturar" de quatro jobs, com risco de nota em dobro.
- **O que mudou em 22/12, com o OK do Tiago** (migration `20261222900008`):

| Nota | Valor | Job do sistema | Como ficou |
|---|---|---|---|
| 6178 | R$ 153.000,00 | AMB-1003 | Novo faturamento do job inteiro; o GP não tinha enviado |
| 6212 | R$ 28.532,37 | AMB-1032 | Na parcela do envio do GP |
| 6353 | R$ 90.000,00 | UNM-1001 | R$ 30.000,00 em cada mês: outubro pelo financeiro, novembro e dezembro nos envios do GP |

- **O que não mudou:** valor das notas, títulos, baixas e linhas do extrato. A soma das notas emitidas é a mesma (R$ 67.384.822,88), e a fila caiu R$ 88.532,37, de R$ 1.690.471,32 para R$ 1.601.938,95.
- **6353:** no envio de novembro e no de dezembro, a produção escreveu que a nota já tinha saído no valor total em 21/10.
- **6212:** a Fin e o registro antigo dizem "KV Cheers 3T 2026"; o nome do financeiro do AMB-1032 diz 4T 2026.
- **O cliente dos jobs da Una BH, corrigido em 22/12 com o OK do Tiago** (migration `20261222900009`): o Tiago definiu que subsidiária é o mesmo cliente, mesmo com outro CNPJ, para os jobs saírem juntos no filtro. É como a Fin faz: todo job da Una BH tem cliente Ânima. No sistema, os jobs UNA-1001 (cancelado), UNA-1002, UNA-1003 e UNA-1004 estavam no cliente Brasil Educação e passaram para a Ânima.
- **O código continua UNA** (migration `20261222900010`, no mesmo dia): pela decisão 215, a troca de cliente deu aos quatro jobs os códigos ANI-1020 a ANI-1023. A Fin guarda o código do job e já tem UNA-1002 e UNA-1003 com o cliente Ânima, e o Tiago definiu que o código tem de bater com ela. Os quatro voltaram ao código UNA no mesmo dia. Nenhum job nasceu com os códigos ANI, que não voltam a ser usados.
- **O que foi junto:** 3 orçamentos, 2 projetos, 2 projetos do financeiro e o cliente das NFs 6596 e 6600. O CNPJ do tomador, a empresa, os valores, os títulos e as baixas não mudaram.
- **6466 → UNA-1003 (R$ 1.174,33), ligada em 22/12** na parcela de outubro do envio do GP, na migration `20261222900009`. A fila caiu mais R$ 1.174,33.
- **6465 → UNA-1004 (R$ 5.964,96), em aberto:** o cliente já é o mesmo, mas a empresa não. A nota, o título e a baixa estão na CCH, como na Fin (CMH); o job está na Agência California, regional NE. A 6596, de novembro, saiu na Agência California porque segue o job.
- **Para zerar:** o Tiago confirmar a empresa certa do UNA-1004.

## Como refazer a conferência

- **Conferências:** `scripts/historico-financeiro/conferir-*.ts`, com a planilha nova, sobre o pacote das cargas ativas e sobre o padronizado, com e sem `--com-previsoes`.
- **Comparador temporário:** página privada, com a mesma decomposição célula a célula. Serve à apuração e não entra na versão final. A versão com as linhas da planilha é um arquivo local, fora do repositório, porque as linhas têm nomes e pagamentos de pessoas.
