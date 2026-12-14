# 312 — Fornecedor cadastrado só pelo CNPJ, de dentro da recorrência

**Data:** 2026-12-14
**Status:** aceita e implementada em 14/12/2026, conferida no Sandbox.
**Quem decidiu:** Gustavo, no protótipo "Recorrências · Fornecedor só pelo CNPJ"
(artifact https://claude.ai/artifact/Q63dW7MUqv5VdKv5wTw3hF). Escopo limitado à
recorrência a pedido dele ("pode executar isso somente na recorrência").
**Relaciona-se com:** [048](048-fornecedor-nasce-de-dentro-da-pp.md) (cadastro
rápido de dentro da PP), [067](067-o-campo-de-fornecedor-busca-limpa-e-edita.md) (o campo de fornecedor
nas telas do financeiro), [147](147-planilha-midia-off.md) (o veículo de mídia, que
já nascia sem conta), [161](161-pp-por-boleto-ou-chave-aleatoria.md) ("Sem conta nem
PIX"), [166](166-regime-e-cnae-do-fornecedor.md) (regime e CNAE),
[255](255-fornecedor-por-busca-e-cadastro-completo-para-a-pp.md) (a PP exige o cadastro completo),
[272](272-recorrencias-lista-unica-e-conta-que-varia.md) (o formulário da recorrência).

## O problema

O Custo Fixo da California quase não tem fornecedor: em 14/12/2026, 136 das 138
recorrências e 762 das 792 contas avulsas da produção estavam sem fornecedor. O
cadastro completo pede e-mail, telefone e conta (ou PIX) antes de salvar, e quem
lança a conta de luz, de telefone ou o aluguel raramente tem esses dados à mão.

## O que vale

1. **Só na recorrência.** O "+" do campo Fornecedor da recorrência (e o
   "Cadastrar «…»" da busca) abre o pop-up "Novo fornecedor pelo CNPJ". PP, conta
   avulsa, desembolso, BV e a página de fornecedores seguem no cadastro completo,
   sem mudança nenhuma.
2. **O CNPJ basta.** Com os 14 dígitos, o sistema confere se o CNPJ já está
   cadastrado ("Usar este fornecedor") e consulta a Receita (BrasilAPI, e o
   CNPJ.ws na falha). Razão social, endereço, regime e CNAE vêm de lá, só para
   leitura. "Nome no sistema" vem do nome fantasia (ou da razão social, quando a
   Receita não tem nome fantasia) e pode ser editado.
3. **Contato opcional.** E-mail e telefone vêm da Receita quando ela os tem, e a
   tela avisa que o e-mail pode ser o do contador. Se vierem preenchidos, o
   formato é conferido.
4. **Conta e PIX ficam para depois**, pelo lápis do campo, que abre o cadastro
   completo e exige tudo o que falta.
5. **Regime e CNAE continuam obrigatórios.** Sem eles na Receita (ou com a
   Receita fora do ar, ou o CNPJ não encontrado), o pop-up oferece "Cadastro
   completo", que abre o formulário de sempre com o CNPJ já digitado e consulta
   de novo.
6. **Só pessoa jurídica.** CPF vai pelo cadastro completo.
7. **O aviso na recorrência.** Com um fornecedor sem conta nem PIX escolhido, a
   recorrência avisa: "O cadastro não tem conta nem PIX: o título não sai pela
   remessa do banco. Complete pelo lápis." O aviso não aparece se a forma de
   pagamento é boleto, cartão de crédito ou débito automático.

## O que continua protegendo o pagamento

Nada novo foi preciso:

- a remessa do banco já recusa o título de fornecedor sem conta nem PIX;
- a PP já recusa o fornecedor sem e-mail, telefone ou conta (decisão 255), com o
  lápis para completar.

## Onde está

| O quê | Onde |
|---|---|
| Pop-up do CNPJ | `app/(app)/fornecedores/cadastro-pelo-cnpj-dialog.tsx` |
| Quem abre (só na recorrência) | `app/(app)/fornecedores/campo-fornecedor.tsx` (`contexto="recorrente"`) |
| CNPJ levado ao cadastro completo | `documentoInicial` em `novo-fornecedor-dialog.tsx` e `fornecedor-form.tsx` |
| Regra | `fornecedorPeloCnpjSchema` em `lib/validations/fornecedores.ts` (`montarFornecedorSchema(false, false)`) |
| Gravação | `criarFornecedorPeloCnpj` em `app/(app)/fornecedores/actions.ts`; auditoria `fornecedor.criado` com `origem: "recorrencia_pelo_cnpj"` |
| E-mail e telefone da Receita | `email` e `ddd_telefone_1` em `lib/consulta-cnpj.ts` (o CNPJ.ws é convertido para os mesmos campos) |
| Aviso de sem conta | `app/(app)/financeiro/contas-a-pagar/recorrencias/formulario.tsx` |
| Testes | `node --import tsx --test lib/validations/fornecedor-pelo-cnpj.test.ts` |

Sem migration: as colunas de contato e de pagamento de `fornecedores` já aceitavam
vazio (2.854 dos 3.617 fornecedores da produção já não tinham e-mail ou telefone).
