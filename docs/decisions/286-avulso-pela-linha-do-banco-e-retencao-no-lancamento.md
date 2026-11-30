# 286 — O avulso pela linha do banco: só "Criar", o título já na linha e a retenção destrinchada (ou o ajuste sem NF)

**Data:** 2026-11-29
**Status:** aceita e implementada em 29/11/2026 (protótipo v3 aprovado; conferida no Sandbox).
**Quem decidiu:** Tiago (29/11/2026). O pedido: "ao invés de ter a opção [...] de criar ou criar e dar baixa, ele seja criado automaticamente, só tem a opção de criar, e ele apareça no lançamento onde clicamos para dar origem a ele, como um título já selecionado e preenchido, para que possamos apenas conciliar". Valer para os dois lados. Sobre a retenção: destrinchar "ali mesmo (ou deixar pré-destrinchado)", editável antes de conciliar, "similar ao que temos no processo de aprovar uma PP", no quadrante "Quanto e quando", alimentando o fiscal como as outras retenções de pagamento. Sobre a retenção sem NF: "apenas a opção que não está destrinchada [...] Ela não entraria no cálculo do fiscal". Depois do protótipo: "está aprovado".
**Migrations:** `20261129950002_ajuste_sem_nf_nao_destrinchado.sql` e `20261129950003_baixa_do_avulso_com_a_retencao_do_lancamento.sql`.
**Relacionadas:** [285](285-lancamento-avulso-formulario-documentos-e-retencao.md) (o formulário do avulso e a retenção no lançamento), [125](125-baixa-parcial-e-impostos-retidos.md) (impostos retidos na baixa), [145](145-fiscal-correcoes-pela-lei.md) (a remessa paga o líquido da PP), [262](262-conciliacao-acertar-e-conciliar.md) (a conciliação dia a dia).

## O problema

Na conciliação, a linha do banco sem par abria o "Lançar avulso" com "Criar" e "Criar e dar baixa". Criar deixava o título solto: era preciso achá-lo e pô-lo na linha. Criar e dar baixa pulava a conferência. E a retenção do avulso (decisão 285) só aparecia com a NF e não chegava à baixa pelo lote nem à remessa: o avulso com retenção saía pelo valor cheio.

Além disso, enquanto o sistema não está em dia com a operação, há pagamentos cujo valor no banco é menor que o título por retenção que não dá para destrinchar (sem a NF à mão).

## Decisões

| # | Tema | Decisão |
|---|---|---|
| D1 | Só "Criar" pela linha | Pela linha do banco, o formulário só cria. Vale para a "Nova conta avulsa" (saída) e para o tipo "Recebimento avulso" (entrada). Transferência entre contas, mútuo, rendimento e recebimento antes da NF ficam como estão. Fora da conciliação, o formulário continua com "Criar" e "Criar e dar baixa". |
| D2 | O título na linha | Criado, o título entra na linha de onde veio, já escolhido, com o aviso "Lançamento criado e posto na linha do banco de dd/mm: confira e concilie". O "Conciliar" faz a baixa (com a data e a conta da linha, e com a retenção) e a conciliação. |
| D3 | Retenções na fonte | Dentro de "Quanto e quando", como na aprovação da PP: a chave "Reter na fonte" abre a grade Imposto · Alíquota · Valor (as duas editáveis), Retido, Líquido ao fornecedor e, quando vem da linha, "Banco pagou". "Repetir as do X (mesmo fornecedor)" e a tabela das guias que geram. O mesmo formulário dentro e fora da conciliação (a grade é o componente da aprovação da PP, `GradeDeRetencoes`). |
| D4 | Pré-destrinchada | Com NF: o "Valor do título (bruto)" é o da NF e a retenção vem pronta — pela IA (o que a NF destaca) ou, sem leitura, pela diferença entre a NF e o banco, quando ela bate com uma combinação comum (IRRF 1,5%, PIS/COFINS/CSLL 4,65%, ISS). O usuário confere com a nota. Pela linha, o título maior que o banco sem retenção mostra o aviso com o atalho "Reter na fonte". |
| D5 | Editável antes de conciliar | Na linha, "Retido R$ X · Editar" reabre o mesmo formulário em edição. |
| D6 | Ajuste sem NF | Sem NF, "Reter na fonte" registra só o total retido e o motivo (obrigatório, 10 caracteres ou mais), sem destrinchar: o selo "Ajuste sem NF · fora do fiscal". Pela linha, o valor vem pronto (título menos banco). Com NF, a retenção é sempre destrinchada. O ajuste é só do avulso: a PP e o título a receber não o aceitam. |
| D7 | Baixa e fiscal | A baixa (Conciliação, lote e Títulos a Pagar) aplica a retenção do lançamento. Os impostos destrinchados entram no Fiscal como os da PP (guias DARF 5952, 1708 e o ISS do tomador). O ajuste é gravado na baixa sem alíquota e fica fora do Fiscal e do "Repetir". |
| D8 | Remessa | O avulso com retenção sai na remessa pelo líquido (o que falta menos a retenção do lançamento), como a PP. Na baixa, a regra da PP: a remessa que pagou o valor cheio não aceita retenção; a que descontou exige que o líquido da baixa seja o que ela pagou. |

## Banco

- `contas_avulsas_retencoes.motivo`; o imposto `NAO_DESTRINCHADO` em `contas_avulsas_retencoes` (alíquota = % do valor do título, 4 casas, com motivo) e em `baixas_retencoes` (sem alíquota: fica fora de `vw_retencao_mais_recente` e do Fiscal, que lê só os cinco impostos).
- `salvar_documentos_da_conta_avulsa`: o ajuste só sem NF, sozinho e com motivo; a retenção destrinchada só com NF; trocar entre os dois apaga o outro.
- `_retencoes_total_do_avulso` (nova, fechada a `authenticated` e `anon`): a conferência das retenções da baixa do avulso; o ajuste só entra quando o lançamento o registrou. A `_retencoes_total` (PP e título a receber) continua só com os cinco impostos.
- `baixar_conta_avulsa`: usa a conferência nova e a regra da remessa da PP (`_item_da_remessa`).

## Conferido no Sandbox (29/11/2026)

- Conta Teste, 19/10, PIX de R$ 3.000: AV-00012 de R$ 3.245,50 com o ajuste sem NF de R$ 245,50 (7,5643%) e o motivo. O título entrou na linha já escolhido, com "Retido R$ 245,50 · Editar"; o Editar reabriu o formulário com o ajuste. Conciliado: baixa de R$ 3.000 com a retenção `NAO_DESTRINCHADO` de R$ 245,50 sem alíquota.
- Conta Teste, 20/10, TED de R$ 6.000: AV-00013 com a NF fictícia 9281 (R$ 6.393,19). A retenção veio pré-destrinchada pela diferença (PIS 41,56 · COFINS 191,80 · CSLL 63,93 · IRRF 95,90), líquido = banco. Conciliado: baixa de R$ 6.000 com os quatro impostos. No Fiscal, out/2026: DARF 5952 R$ 297,29 e DARF 1708 R$ 95,90 (base R$ 6.393,19); o ajuste do AV-00012 ficou fora.
- A aprovação da PP (PP-00258, sem aprovar) mostra a mesma grade, com "Repetir as da PP-00129".
- O recebimento avulso pela linha (Conta Teste 253, 10/11) abre com valor, data e descrição da linha e só "Criar"; a transferência continua com "Criar e dar baixa". Não foi criado: as linhas de crédito sem par do Sandbox são de outros testes.

## Fora desta entrega

- A leitura da NF pela IA não roda no servidor local (sem a chave); a pré-destrinchada pela IA só se confere na Vercel. A pela diferença foi conferida.
- A remessa do avulso com retenção (D8) não foi exercitada no Sandbox: está nas funções do banco e no montador da remessa.
- O recebimento avulso criado pela linha não foi levado até a conciliação no Sandbox (ver acima).
