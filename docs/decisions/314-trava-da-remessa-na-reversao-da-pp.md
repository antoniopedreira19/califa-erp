# 314 — A PP que está numa remessa só se reverte com confirmação

**Data:** 2026-12-15
**Status:** aceita e implementada em 15/12/2026, conferida no Sandbox.
**Quem decidiu:** Gustavo, no protótipo "Trava da remessa na reversão"
(artifact https://claude.ai/artifact/LTvNeV1orTRJwXELi4T8Vs), com o ok do Tiago
informado por ele.
**Revê:** a [253](253-reverter-aprovacao-no-contas-a-pagar.md) na D1, só para a PP.
**Completa:** a [313](313-aprovar-e-reverter-pps-em-lote.md) (reversão em lote).
**Migration:** nenhuma.

## O problema

Reverter a aprovação não tira a PP do arquivo de remessa já gerado. Se o arquivo for
ao banco, o pagamento sai; e a PP, de volta em avaliação, pode ser aprovada e paga de
novo. A 253 deixou sem trava porque o sistema não sabe se o arquivo foi enviado, e não
há tela para cancelar uma remessa: bloquear sempre prenderia a PP de um arquivo gerado
por engano.

## Decisões

| # | Tema | Decisão |
|---|---|---|
| D1 | Uma a uma | A janela mostra o arquivo e a data, e só reverte com a marcação "Confirmo que este arquivo não foi enviado ao banco e não será". Vale para as duas saídas (avaliação e rejeitar), na tela da PP e no ↺ de Títulos a Pagar |
| D2 | Em lote | A PP em remessa fica de fora, com o motivo. Reverte-se pela tela dela |
| D3 | Registro | A confirmação vai no histórico da PP, junto do motivo, e na auditoria (`remessas_confirmadas_nao_enviadas`) |
| D4 | Qual remessa conta | Qualquer uma não cancelada em que uma parcela da PP esteja |
| D5 | Desembolso | Continua como na 253, sem trava. O risco é o mesmo, e a extensão depende do Tiago |
| D6 | Folha | Não muda: já bloqueia |

Na produção, em 15/12/2026, 3 PPs aprovadas e sem baixa estavam numa remessa
(R$ 4.943,91).

## No código

- `lib/financeiro/remessa-da-pp.ts`: lê as remessas das PPs e monta o texto da
  confirmação; testes ao lado.
- `actions-reverter.ts`: `reverterAprovacao` confere de novo no servidor e recusa sem
  `arquivo_nao_enviado` (e quando não consegue conferir). `lerRemessasDasPPs` alimenta
  as duas janelas, ao abrir.
- `reverter-aprovacao-dialog.tsx` e `reverter-em-lote-dialog.tsx`.

## Limite conhecido

A trava está na action, não na RPC `reverter_aprovacao_pp`. A remessa continua com a PP
depois da reversão: o arquivo descartado segue como "gerado", e reverter a mesma PP
outra vez pede a confirmação de novo.
