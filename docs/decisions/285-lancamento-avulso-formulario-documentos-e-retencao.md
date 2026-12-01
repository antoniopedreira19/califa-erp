# 285 — O lançamento avulso: pop-up, regional ou TD, documentos com tipo e retenção no lançamento

**Data:** 2026-11-23
**Status:** aceita e implementada em 23/11/2026 (protótipo v4 aprovado; conferida no Sandbox). Revista em 30/11/2026: o TD não aparecia para o papel financeiro, e mais quatro achados da revisão protótipo × implementação (ver as notas no fim).
**Quem decidiu:** Tiago (23/11/2026): "O rateio não deve ser flexivel na tela e deve precisar ser selecionado entre as regionais e a opção TDs"; "quero que se torne um formulario pop up centralizado, como ocorre no de faturamento de um job"; "Os anexos devem ficar como ficam nas outras partes do sistema, onde o tipo de documento precisa ser selecionado, de modo a funcionar com leitor de IA, tendo as NFs lançadas para a parte de controles de NFs e sendo conectadas a suas implicações fiscais". Sobre a retenção: "Agora como na PP" e "Com NF, pode ser que nada va ao fiscal a nao ser que haja retenções". Sobre o crédito de PIS/COFINS: "Não gera". Depois do protótipo: "Sim, implementar".
**Migrations:** `20261123990001_avulso_documentos_nf_e_retencoes.sql` e `20261129950001_avulso_comentarios_decisao_285.sql` (só os comentários das colunas e da tabela).
**Número:** nasceu como 278 em 23/11; antes do envio, a 278 a 284 já estavam no main (outras frentes), e ela virou 285 em 29/11. A migration aplicada em 23/11 ficou como estava: o cabeçalho e os comentários dentro das funções ainda dizem 278.
**Relacionadas:** [125](125-baixa-parcial-e-impostos-retidos.md) (impostos retidos na baixa), [192](192-ia-le-o-anexo-da-pp-ao-anexar.md) (a IA lê o anexo), [235](235-custos-fixos-como-recorrencias.md) e [272](272-recorrencias-lista-unica-e-conta-que-varia.md) (o TD da tabela da empresa), [265](265-mais-faturamento-um-formulario-so.md) (o pop-up do Faturar), [271](271-controle-unico-de-nfs-os-seis-pontos.md) (o controle único de NFs).

## O problema

O "Lançamento avulso" era uma gaveta lateral estreita, com o rateio livre (qualquer regional, qualquer percentual) e anexos sem tipo. A NF anexada a um avulso não entrava no cadastro de notas: não aparecia em Notas Fiscais › Tomadas, a IA não a lia e a retenção na fonte, quando existia, só podia ser lembrada na hora da baixa. Os outros caminhos de lançar título (PP, desembolso, Faturar) já faziam tudo isso.

## Decisões

| # | Tema | Decisão |
|---|---|---|
| D1 | Formato | Pop-up centralizado, como o Faturar, em 5 seções: o que se paga, quanto e quando, onde entra no resultado, documentos e, só quando a NF destaca, retenções na fonte. Clicar num documento abre o PDF ao lado do formulário. |
| D2 | Regional | Obrigatória e de uma lista: uma regional (100%) ou **TD**, o rateio da tabela da empresa (`empresas_rateios_regionais`, Admin › Rateios regionais, a mesma dos colaboradores que usam o rateio da empresa). O TD grava sempre a tabela atual. Ao editar um avulso antigo com rateio livre, aparece "Rateio antigo (manter)", que não mexe no que está gravado. |
| D3 | Documentos | Cada arquivo tem um tipo (NF, recibo, boleto, guia, contrato, outro). O PDF é lido pela IA ao subir (a mesma leitura da PP, no bucket `contas-avulsas`), que preenche o tipo e, na NF, número, emissão, valor, CNPJ tomador e as retenções destacadas. |
| D4 | NF no cadastro | A NF do avulso entra no cadastro único de notas (por fornecedor e número), registrada pelo avulso (`registrada_na_avulsa_id`), e aparece em Notas Fiscais › Tomadas com a origem **AV** ("no lançamento do AV-x"). A NF que já está no cadastro por uma PP é a mesma nota: o avulso não a duplica. Com NF, o fornecedor é obrigatório. |
| D5 | Retenção | Como na PP: informada no lançamento, só quando a NF destaca ("+ A NF tem retenção"), com as alíquotas por imposto que o regime do fornecedor admite. A baixa em Títulos a Pagar (e a da Conciliação) abre com elas, editáveis: "Retenções informadas no lançamento do AV-x (data) · editáveis". O botão Baixar da página do avulso recusa o avulso com retenção e manda dar baixa em Títulos a Pagar, onde a retenção é registrada imposto por imposto. Sem cartão de crédito com retenção. |
| D6 | Fiscal | A NF do avulso **não gera crédito de PIS/COFINS**. Com NF e sem retenção, nada vai ao fiscal; com retenção, as guias nascem das baixas, como na PP (a nota entra na Apuração só pela retenção). O texto do formulário diz isso. |
| D7 | Exclusão | Excluir o avulso solta a nota que ele registrou: passa para outra PP, desembolso ou avulso que tenha a mesma nota, ou fica sem registro ("Sem documento ativo" em Tomadas). |

## Banco

- `contas_avulsas_anexos`: `documento_tipo`, `documento_numero`, `nf_data_emissao`, `nf_valor`, `nf_tomador_estabelecimento_id`, `nf_valor_na_conta` e `nota_fiscal_id`.
- `notas_fiscais_fornecedor.registrada_na_avulsa_id` (on delete set null).
- `contas_avulsas_retencoes` (imposto, alíquota; uma por imposto), só leitura para `authenticated`; a escrita é pela função.
- `salvar_documentos_da_conta_avulsa(conta, anexos, retencoes)`: grava a lista inteira de anexos, liga e registra as NFs, confere a soma pelo valor do avulso e grava as retenções (`null` não mexe nas que existem).
- `_soltar_notas_da_conta_avulsa` e o gatilho `trg_avulsa_solta_notas_ao_excluir`; `_conferir_partes_da_nota`, `notas_fiscais_do_fornecedor` e `_desfazer_registro_das_notas` passaram a ver o avulso.

## Conferido no Sandbox (23/11/2026)

- AV-00011 (R$ 2.000, TD da California: NE 25%, NO 20%, RJ 25%, SP 30%) com a NF 9278: nota registrada pelo avulso, em Tomadas com AV. Na edição, o TD e a NF voltaram como gravados, e a retenção (PIS 0,65%, COFINS 3%, CSLL 1%, IRRF 1,5%) foi gravada. A baixa em Títulos a Pagar abriu com ela: retido R$ 123,00, líquido R$ 1.877,00.
- AV-00012 (R$ 1.000, regional SP) com a NF 9279, excluído: a nota ficou sem registro.
- A leitura pela IA não roda no servidor local (sem a chave); só dá para conferir na Vercel.

## Fora desta entrega

- O "Anexar documento" da recorrência continua sem registrar a NF no cadastro.
- O "Editar registro" de Tomadas corrige a nota, e o formulário do avulso mostra a nota corrigida (lê pela ligação); as colunas `nf_*` do anexo guardam o que foi digitado no lançamento.
- O fluxo de caixa projeta o avulso pelo valor cheio até a baixa, como a PP.

## ⚠️ O TD para o financeiro (2026-11-30)

Para quem entra como **financeiro**, "Todas (TD)" aparecia desabilitada ("sem tabela"). A tabela `empresas_rateios_regionais` só podia ser lida por administrador e rh: o formulário a lê com o usuário da sessão, a leitura voltava vazia sem erro e o TD sumia. A conferência no servidor ao salvar (`lib/financeiro/rateio-da-regional.ts`), o TD das recorrências (272) e a regional na linha da Conciliação (280) tinham o mesmo bloqueio. Os testes desta decisão foram feitos como administrador (o Sandbox não tem usuário financeiro), por isso passou.

A migration `20261130993001_financeiro_le_a_tabela_de_rateio.sql` dá ao financeiro a **leitura** da tabela (Tiago, 30/11: "Liberar leitura"). Gravar continua com administrador e rh.

O anexo continua opcional no avulso: sem documento, cria normalmente (AV-00014 no Sandbox, 30/11). Só quando um documento é marcado como NF é que o formulário pede número, emissão, valor, CNPJ tomador e o fornecedor.

## ⚠️ Quatro achados da revisão protótipo × implementação (2026-11-30)

Na revisão do protótipo v4 contra o que foi ao ar, o Tiago pediu para corrigir quatro pontos ("Corrija os achados 1, 2, 3 e 4"):

1. **Editar um avulso no cartão apagava a data prevista.** No cartão, o formulário não mostra a data (é o vencimento da fatura, calculado pelo banco ao criar) e manda nula; a edição gravava o nulo e zerava também a data de pagamento. Agora, no cartão sem data, `editarContaAvulsa` mantém a que está. Nenhum caso na produção até 30/11.
2. **A NF da compra parcelada no cartão ficava presa na 1ª parcela.** Os documentos são gravados com o valor total, antes de `parcelar_compra_cartao` reduzir a 1ª parcela a total/N. Com isso, a NF ficava maior que a parcela e a próxima edição dela era recusada. Regra nova: na compra parcelada, a NF é da compra inteira, e as NFs de todas as parcelas não passam do total da compra. Vale no banco (`20261130993002_nf_da_compra_parcelada_no_cartao.sql`, só o bloco do limite em `salvar_documentos_da_conta_avulsa`) e no formulário (contexto `compraParcelada`).
3. **Forma de pagamento vazia.** A tela não conferia, e o servidor recusava com "Verifique os campos destacados." sem destacar nada. Agora o formulário pede "Escolha a forma de pagamento." e a descrição com pelo menos 3 caracteres.
4. **Aviso ao criar.** O pop-up fechava sem mensagem. Agora aparece "AV-x lançado em Títulos a Pagar" e, com NF, "· NF … no cadastro de notas (Notas Fiscais › Tomadas)", como no protótipo. O aviso tem o visual do de Títulos a Receber e vem de `components/ui/aviso-flutuante.ts`.

O quinto achado ficou como está, por decisão do Tiago: fora da Conciliação, o Valor vazio passa ao da NF, mas só ao criar e com uma NF anexada.

Conferido no Sandbox: o 3 e o 4 (AV-00016). O 1 e o 2 não foram exercitados pela tela, porque o Sandbox não tem cartão de crédito ativo.

