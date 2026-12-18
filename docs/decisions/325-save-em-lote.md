# 325 — Save em lote: marcar várias linhas e definir o save de todas

**Data:** 2026-12-17
**Status:** aceita em 17/12/2026 e implementada.
**Quem decidiu:** Tiago, pelo protótipo "Save em lote"
(https://claude.ai/artifact/CfipbrVheWQcFCCD3c94fv, oito rodadas no mesmo dia).
**Migration:** `20261217400001_save_em_lote.sql`.
**Revê:** a decisão 154 (o menu "Save" do orçamento inteiro) e completa a 099 (aprovação de save).

## O problema

1. No **job aberto** o save era só linha a linha, pelo "+" da coluna Save. Para gerar ou consumir
   save em várias linhas, era preciso abrir o pop-up de cada uma.
2. No **orçamento** havia o save do orçamento inteiro (decisão 154) e o save de uma linha, mas nada
   entre os dois.
3. **O "+" que não abria.** Com o "Editar planilha" aberto no job, o "+" continuava vermelho, com a
   dica "Definir save desta linha", e o clique não fazia nada. O mesmo acontecia sem permissão
   (produtor), com pedido de cancelamento em análise e na página aberta pelo Comitê.

## Decisão

1. **Um fluxo só nas duas planilhas.** O botão "Save" da barra da planilha (que já existia no
   orçamento) passa a existir também no job, ao lado de "Colunas", e abre a **seleção de linhas**:
   "Selecionar linhas" ou "Selecionar todas as linhas".
2. **Marcar antes da ação** (o Tiago escolheu entre as duas formas do protótipo). As caixas entram na
   coluna Save, na linha de cada agrupamento (o grupo inteiro) e no cabeçalho (todas). Shift + clique
   marca um intervalo. Esc cancela.
3. **A barra da seleção ocupa o rodapé**, do mesmo tipo da barra da errata (cartão branco, borda
   vermelha), e **toma o lugar do rodapé da página** enquanto as linhas são marcadas — no job, o de
   Faturamento e Encerramento; no orçamento, o de aprovação. O botão vermelho "Definir save de N
   linhas" abre o pop-up.
4. **O pop-up é o do save de uma linha, para várias:** pastilhas no topo e as abas Gerar save nestas
   linhas · Consumir save · Retirar save. Cada aba lista as linhas que entram e as que **ficam de
   fora, com o motivo** (já gera save, é paga por saldo, tem PP ou BV ativos, tem pedido aguardando, foi
   cancelada por errata, porta do consumo fechada…), e o Valor do job e o Faturamento previsto antes
   → depois.
5. **Consumo: os saldos entram um por vez.** "Selecionar saldo" abre a lista do cliente, com busca, em
   duas seções: Jobs com save aprovado e Save avulso (faturado sem job, pelo financeiro). Cada saldo
   escolhido ganha um número (a ordem) e o **valor a usar, editável** — sugerido com o que falta,
   limitado ao livre. As linhas são pagas na ordem da planilha: o valor do 1º saldo primeiro, depois o
   do 2º; uma linha pode dividir entre dois saldos (como já podia no pop-up de uma linha). A coluna
   "Pago por" mostra de onde sai cada linha.
6. **Faltou, sobrou ou passou do livre, bloqueia** (Tiago, 17/12/2026), com a frase do que corrigir.
7. **No job aberto o lote vai ao financeiro num envio só, como a errata:** uma errata com N linhas e um
   pedido por linha, amarrados pelo mesmo `lote_id`. Na faixa Saves da fila de abertura o envio é uma
   linha só. **O financeiro aprova ou recusa o envio inteiro** (Tiago, 17/12/2026): a aprovação é a
   revisão da abertura de sempre; a recusa volta todas as linhas.
8. **Retirar não vai à aprovação**, como no pop-up de uma linha: cancela o pedido que aguarda, arquiva
   a recusa e retira o aprovado ou o nunca enviado — o que já contava para o financeiro entra numa
   errata só.
9. **No orçamento não há envio próprio.** O save fica na planilha e vai ao financeiro com o job, no
   "Enviar para abertura", e é aprovado ou reprovado na abertura (decisão 155). O pop-up diz isso ao
   lado do "Aplicar".
10. **O orçamento inteiro (154) continua pelo lote.** Com todas as linhas da versão marcadas, o pop-up
    oferece "Orçamento de save" (gerar; a linha nova já nasce em save) ou "Orçamento pago por …"
    (consumir de um saldo só que paga tudo). Os itens antigos do menu — "Gerar save em todas as linhas"
    e "Consumir um saldo do cliente…" — saíram. **"Retirar todos os saves" ficou no menu** (Tiago,
    17/12/2026). Com o modo ligado, a seleção fica travada com o motivo.
11. **O "+" que não abre agora diz por quê:** cinza, com cadeado, e o motivo no tooltip — "Editar
    planilha" aberto, papel sem permissão, pedido de cancelamento em análise, página do Comitê. Com o
    "Editar planilha" aberto, o botão "Save" também trava, e abrir a errata encerra a seleção.
12. **No orçamento mensal, a seleção acompanha a tela.** Na vista Total, com os meses empilhados, ela
    vale para a versão inteira: as caixas aparecem em todos os meses, o agrupamento leva o mês no nome
    ("Outubro · PLATAFORMAS") e o rodapé é um só, abaixo dos meses — é ali que o "Selecionar todas"
    vira o orçamento inteiro da 154. Na tela de um mês, a seleção é só do mês, e o menu avisa que o
    orçamento inteiro se marca no Total. Linhas de orçado zero ficam de fora do lote, mas não impedem
    o orçamento inteiro, como no menu antigo.
13. **O motivo sempre aparece (18/12/2026).** As três abas do pop-up (Gerar, Consumir, Retirar) ficam
    clicáveis mesmo quando nenhuma linha marcada aceita a ação — a que não serve só fica apagada. Aberta,
    ela avisa que nada entra e lista em "Ficam de fora" o motivo de cada linha (job já faturado, crédito
    já consumido por outro job…). Quando nenhuma aba serve, o pop-up abre na Retirada se alguma linha já
    tem save, senão no Gerar. No job mensal, na vista Total, o agrupamento também leva o mês no nome,
    como no orçamento.
14. **Save parcial em duas linhas (18/12/2026).** Na aba Gerar, a coluna "Vira crédito" diz quanto de
    cada linha vira save; entra com a linha inteira e se edita. Quando é só uma parte, a linha se
    DIVIDE na planilha (opção escolhida no protótipo, entre "linha inteira", "duas linhas" e "uma
    linha"): a original fica com o resto — mantém QT e D/M quando o unitário novo fecha no centavo,
    senão vira 1 × 1 — e o planejado cai na mesma proporção (Tiago); logo abaixo nasce
    "`<item>` · em save", com o crédito, em save. Por serem duas linhas de verdade, toda conta que já
    existia segue certa. No job a divisão vai na errata do lote ("alterada" + "nova") e o pedido é da
    linha nova. Quando a linha "· em save" sai do save pelo lote (pedido cancelado, recusa arquivada,
    save aprovado retirado; no orçamento, Retirar), ela volta para a original (errata "alterada" +
    "removida" quando conta para o financeiro). Linha com PP ou BV continua sem gerar save, nem em
    parte. O orçamento inteiro (decisão 154) é sempre a linha inteira. Pelo pop-up de uma linha, a
    retirada não junta: as duas linhas ficam como custo normal, com o total de antes.

## Banco

- `saves_aprovacoes.lote_id` (com índice parcial), no gatilho de guarda como campo que não muda.
- `save_registrar_errata_lote` — uma `jobs_erratas` com uma `jobs_erratas_itens` por linha.
- `save_pedir_lote` — o envio em lote do job aberto: as mesmas conferências de `save_pedir`, linha a
  linha, numa transação.
- `decidir_lote_save` — aprova ou recusa o envio inteiro; `decidir_pedido_save` passa a recusar o
  pedido que é de um lote.
- `save_retirar_lote` — a retirada em lote do job aberto.
- `versao_save_lote` — o lote no orçamento (SECURITY INVOKER, com os gatilhos de sempre).

- Save parcial (item 14, migration `20261218100001`): `save_divisao` (jsonb) nas linhas do job e da
  versão, `save_partes_do_total`, `save_dividir_linha_job` / `save_juntar_linha_job` (só por dentro
  das funções do lote) e `versao_dividir_linha` / `versao_juntar_linha` (SECURITY INVOKER). O valor
  parcial chega a `save_pedir_lote` e a `versao_save_lote` como `valor` em cada linha.

## Fica de fora

- **O job devolvido** (`rejeitado_financeiro`) continua linha a linha, pelo pop-up, que grava direto
  na cópia.
- **Cancelar uma linha de um envio** continua possível pelo pop-up da linha; o resto do envio segue e
  é decidido junto.
- A contagem do card do financeiro na Home conta pedidos, não envios.
