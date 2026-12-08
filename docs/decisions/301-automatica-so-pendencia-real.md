# 301 — A Conciliação automática mostra só a pendência real

## Status

Aceita em 2026-12-08 (pedido do Tiago: "quase todos os dias da conciliação têm algum erro, mesmo com o sistema em dia").

## Contexto

Em 08/12/2026, a Conciliação automática da California Santander mostrava pendências em quase todos os dias, de agosto a dezembro, embora as três contas batessem com o banco e com a planilha do financeiro. O levantamento achou três causas, e só a última é pendência de verdade:

1. **Baixas de antes do início da conta (03/11).** A tela lia as baixas sem linha do banco a partir do extrato importado mais antigo (02/08 na Santander), e não a partir de `saldo_inicial_data`. As 105 baixas de agosto a outubro da Santander (101 já ligadas à planilha), as 17 da BB e as 8 da GoCrazy apareciam em "Só no sistema · travam o mês". O fechamento do banco (`_condicoes_do_fechamento`, `saldos_dos_dias_em_aberto`, `saldos_banco_e_conciliado`) já começava no início da conta; só a tela errava. É a mesma regra da [211](211-importacao-do-historico-da-planilha-financeira.md) para a linha do banco, que faltava do lado do sistema (diagnóstico de 05/12).
2. **Dias depois do extrato completo.** A janela vai até 3 dias depois do último extrato, e o mês contava esses dias "em andamento" (04/12, com baixas que o banco ainda não mostrou) entre os dias a conciliar e entre as faltas.
3. **A mesma saída em dois lugares.** A linha do banco ligada só à previsão da planilha e, no sistema, a baixa do mesmo pagamento sem linha. Ex.: verbas pagas em 24/11, ligadas à planilha, que o financeiro baixou em 07/12 com a data de 04/12.

## Decisão

1. **A Automática começa no início da conta.** A leitura das baixas sem linha (`carregarBancoDaConciliacao`) parte do maior entre `saldo_inicial_data` e o início da janela; a barra de dias e os meses ignoram o que vem antes do início (`conta.inicio`). O que é de antes do início continua no Extrato antes do início.
2. **O dia em andamento não é dia a conciliar.** O mês conta "N de M dias com ✓" só com os dias até o extrato completo, e as faltas do mês não listam os dias em andamento. A falta, nesse caso, é o extrato ("O extrato importado vai até…"). O mês só com dias em andamento mostra "aguardando o extrato".
3. **"Trocar pela baixa".** A baixa sem linha ganha, no ⋯, a troca para a linha do banco ligada só à planilha que registra o mesmo pagamento (`planilha-da-baixa.ts`). A linha precisa ter o mesmo valor da baixa e das linhas da planilha dela, não estar em grupo, e a planilha precisa citar a PP da baixa (de qualquer dia) ou ter o favorecido com o nome de quem a baixa pagou (dois nomes em comum, até 3 dias). Valor e data não bastam: em 30/11 havia vários 13º de mesmo valor para pessoas diferentes. A linha cujo PIX voltou (o mesmo valor de volta em até 3 dias, "DEVOLUCAO DE PIX", para o mesmo favorecido) não entra; a devolução de outra pessoa, de mesmo valor no mesmo dia, não tira a linha. A linha da baixa mostra o aviso "Pago na linha de dd/mm, ligada só à planilha".
4. **A troca** (`trocarPlanilhaPelaBaixa`) desfaz a ligação da planilha, liga a baixa à linha (a baixa fica com a data do banco, como no "Associar") e prende as previsões à baixa (`ligar_baixa_ao_historico`, [270](270-baixa-antes-do-inicio-da-conta.md)). Recusa a linha com lançamento, em grupo ou sem planilha. Se a baixa não entra, a linha volta para a planilha.

## Fora desta decisão

- A baixa da folha com valor diferente do que o banco pagou (o 13º de 30/11 e 01/12, baixado acima do valor do PIX), a baixa do PIX que voltou e a baixa sem pagamento no banco: são correção de dado, com decisão do Tiago e do financeiro. A troca não as oferece.
- Sem migration: as funções do banco já começavam no início da conta.

## Arquivos

`app/(app)/financeiro/conciliacao/banco-dados.ts`, `dia-a-dia.tsx`, `dia-a-dia-tabela.tsx`, `actions-conciliacao.ts`, `planilha-da-baixa.ts` (novo, com teste) e `lib/conciliacao/dia-a-dia.ts` (com teste).
