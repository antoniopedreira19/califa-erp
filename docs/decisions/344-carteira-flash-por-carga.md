# 344 — Carteira Flash: o Flash como conta, a carga como transferência

**Data:** 2026-12-21
**Status:** aceita e implementada em 21/12/2026, com o aval do Tiago; conferida no Sandbox. Fase 3 (extrato do Flash)
pendente de uma amostra real do arquivo.
**Quem decidiu:** Gustavo, pelo protótipo "Contas a Pagar · Carga Flash"
(https://claude.ai/artifact/BYNShEDKkMVjXqayYdFTDV), modelo híbrido.
**Migration:** `20261221970001_carteira_flash_por_carga.sql` (aditiva).

## O problema

O Flash é a ferramenta de custódia que a California usa para repassar verbas de PP e verbas administrativas
(fundo fixo, compras do escritório, gastos de diretoria). O banco faz um PIX só para o Flash e, lá dentro, o
dinheiro vai para várias pessoas. Hoje o sistema não conhece o Flash:

- cada verba é baixada direto no Santander e um PIX do Flash é conciliado contra N baixas (de out a dez/2026,
  101 das 303 baixas de verba saíram pelo Flash; reembolso nunca);
- não existe onde guardar o que foi carregado e ainda não foi distribuído (a sobra);
- a verba administrativa sem PP só existe na planilha histórica ("a prestar conta").

## Decisão

1. **O Flash é mais uma conta.** Uma conta em `contas_bancarias` ("Carteira Flash", banco "Flash"), de um tipo
   que já existe, marcada com `controla_por_carga`. Ela aparece no saldo, no fluxo de caixa, na movimentação
   da conta e na escolha da conta da baixa, como qualquer outra. Nenhum filtro por tipo de conta muda.
2. **A carga é uma transferência** da conta do banco para a Carteira Flash (`transferencias_contas`). Fica fora
   do DRE. É a única coisa conciliada contra o extrato do banco: o PIX "FLASH APP" casa com ela, um para um.
3. **Cada título pago pelo Flash é uma baixa normal na Carteira Flash**, ligada a uma carga
   (`carteira_alocacoes`). A despesa, o job, o centro de custo e o titular da verba continuam os do título.
   O realizado do job continua contando pela PP (decisão 074).
4. **Trava da soma, no banco.** A soma das baixas vivas de uma carga nunca passa do valor dela. O que falta
   alocar é a **sobra da carga**, que paga os próximos títulos sem novo PIX. Baixa estornada devolve o valor à
   sobra.
5. **Toda baixa na Carteira Flash sai de uma carga.** O banco recusa a baixa sem carga.
6. **O que entra no Flash:** PP de verba (produção, alimentação, transporte, reembolso) e avulso
   (administrativo, sem job). Não entram: PP de fornecedor, folha, recorrência, desembolso, fatura de cartão,
   título com baixa parcial ou em remessa. Uma carga é de uma empresa só e um título é pago inteiro por uma
   carga só.
7. **Sem taxa.** O Flash não cobra na carga: o valor do PIX é o valor da carga. Se passar a cobrar, a taxa vira
   uma avulsa na própria Carteira Flash, saindo da carga.
8. **Dois caminhos na tela, o mesmo registro no banco (modelo híbrido):**
   - **"Carregar no Flash"** (atalho da rotina de quarta): no Contas a Pagar, um pop-up monta a carga com
     verbas e avulsas juntas (a seleção da lista segue a regra de uma origem por lote, decisão 140), escolhe
     "novo PIX" (conta de origem, data, valor ≥ soma) ou "sobra de uma carga" e grava, numa transação só, a
     transferência e as baixas. **A data do PIX é hoje ou uma data passada, nunca futura:** a carga registra
     um PIX que já saiu e as baixas levam a mesma data. O calendário não oferece dias futuros e o banco
     recusa a carga com data futura. O botão abre também a partir dos títulos marcados na lista.
   - **Conta comum:** a transferência pelo "+ Lançamento Avulso → Transferência entre contas" (decisão 324) e a
     baixa de sempre (individual ou em lote) escolhendo a Carteira Flash, que pede **Carga do Flash** (sugere a
     mais antiga que cobre o lote e mostra a sobra que fica).
   - O botão **Carteira Flash**, ao lado do Exportar XLSX, lista as cargas (carregado, pago, sobra, se o PIX já
     foi conciliado) e, aberta uma carga, quem recebeu cada parte.
9. **Conciliação do banco:** o PIX casa com a transferência da carga. Casos fora do padrão usam o que já existe:
   PIX sem carga lançada → "Lançar avulso → Transferência" pela linha (324); carga sem PIX → a transferência
   fica pendente na fila do banco; duas cargas num PIX → conciliação em conjunto (243). As baixas da Carteira
   Flash nunca entram na fila do banco, porque estão em outra conta.
10. **Fase 3: conciliação da Carteira Flash pelo extrato do Flash.** O extrato exportado do Flash é importado
    como o extrato da Carteira Flash, na mesma tela de importação, e a conta passa a ter conciliação própria:
    a recarga (entrada) casa com a transferência da carga e cada envio para uma pessoa (saída) casa com a baixa
    do título dela, por valor, data e nome do titular. Até a fase 3, as baixas da Carteira Flash ficam
    pendentes na conciliação dela ("aguardando extrato do Flash"). Na conta Flash, o botão vira "Importar
    extrato do Flash (XLSX)", a área de arrastar aceita XLSX e CSV e some o aviso de conta sem agência e
    número. O formato do arquivo (e o leitor dele, no lugar do `lerOfx`) depende de uma amostra real
    exportada do Flash.
11. **Transição:** as baixas já feitas no Santander ficam como estão, sem backfill. Os três PIX do Flash de
    14/12/2026 ainda pendentes (−2.100, −600 e −450) são conciliados no modo antigo.

## O que fica de fora

- Envio automático para o Flash (API): o PIX e a distribuição continuam feitos no app do Flash.
- Prestação de contas da verba administrativa: a avulsa não tem prestação; segue como hoje.
- Taxa do Flash (item 7), enquanto não existir.
