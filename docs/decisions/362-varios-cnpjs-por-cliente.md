# 362 — Vários CNPJs por cliente

**Data:** 2026-12-27
**Status:** aceita (protótipo v4 aprovado pelo Tiago em 27/12/2026: "Pode implementar") e implementada.
**Quem pediu:** Tiago, em 22/12/2026: a subsidiária "é o mesmo cliente", e os CNPJs "precisam estar no cadastro do cliente [...] para que fique o mesmo cliente, mesmo com CNPJ diferente".
**Completa:** a [184](184-faturar-drawer-que-abre-a-nota-e-cnpj-do-tomador.md) (o CNPJ do tomador na nota) e a [066](066-o-cliente-nasce-com-marcas-e-portais.md) (o cliente nasce pronto).

## 1. O problema

Há clientes que recebem nota em mais de um CNPJ (filiais e subsidiárias). O cadastro guardava um só. Restavam dois caminhos, os dois ruins: digitar o CNPJ à mão em cada nota, ou abrir outro cadastro, o que separa em dois clientes o que a planilha do financeiro e a operação tratam como um, e dá ao job outra sigla.

## 2. As regras

1. **Um cliente, vários CNPJs.** O principal continua em `clientes.cnpj`. Os outros ficam no cadastro, cada um com um nome.
2. **O job não muda.** Todo job novo sai com a sigla do cliente, a abertura não pergunta o CNPJ e o job não o guarda (Tiago, 26/12/2026: "os cadastros dos CNPJs devem estar presentes apenas para que o job possa ser faturado com outro CNPJ [...] e que continue sendo vinculado ao cliente original").
3. **O CNPJ se escolhe na nota**, que nasce sempre com o mesmo de antes (o principal; no Faturar, o do envio). Nada muda sozinho.
4. **Sem nota, o CNPJ se exclui; com nota, só se inativa** e o número não muda mais. O inativo some das próximas notas, e as que já saíram ficam como estão. "Com nota" vale para nota emitida (inclusive cancelada) e para nota enviada para faturamento.
5. **CNPJ que já é de outro cliente ativo:** a tela diz de quem é e oferece um caminho só.
   - *Trazer para este cliente*: o outro cadastro não tem job, nota nem orçamento, o CNPJ é o principal dele e quem está logado pode inativar cliente. Ao salvar, o outro cadastro fica inativo.
   - *Usar nos dois*: nos demais casos. O mesmo CNPJ fica nos dois clientes.
6. **Cliente novo** com o CNPJ de uma filial já cadastrada: o aviso "CNPJ já cadastrado como…" aponta para o cliente dela. Na edição o aviso não vale, porque travaria quem usa o CNPJ nos dois.

## 3. O que foi feito

### 3.1 Banco (migration `20261227400001_cnpjs_do_cliente.sql`, aditiva)

- Tabela `cliente_cnpjs` (`cliente_id`, `cnpj` só com os 14 números, `nome`, `ativo`), única por cliente e CNPJ. Lê quem é do tenant; grava administrador, financeiro e gerente de projetos, como no cadastro.
- `trg_cliente_cnpjs_protege` garante a regra 4 e recusa o CNPJ igual ao principal. A conta das notas é feita no banco porque o RLS de `faturamentos` só mostra as empresas de quem está logado.
- `cliente_cnpjs_com_nota(cliente)`: os CNPJs que só podem ser inativados. `dono_do_cnpj(tenant, cnpj, exceto)`: de quem mais é o CNPJ, com quantos jobs, notas e orçamentos.
- Nenhum dado existente foi tocado. Os CNPJs que os clientes já usam **não** foram cadastrados pela migration: entram pela tela.

### 3.2 Telas

- **Cadastro do cliente** (página e janela do projeto): "+ Adicionar CNPJ" embaixo do campo CNPJ, como nos outros e-mails e telefones. `app/(app)/clientes/outros-cnpjs.tsx`.
- **Lista de clientes:** "+N" ao lado do CNPJ, e a busca e o filtro da coluna acham pelos outros CNPJs. A busca de cima também deixou de trazer todo cliente com CNPJ quando se digita um nome (o texto sem números virava uma busca vazia no CNPJ).
- **Nota** (envio do job, envio em lote e Faturar, inclusive a nota sem job): cliente com mais de um CNPJ escolhe na lista, e digitar os 14 números usa outro só naquela nota. Cliente de um CNPJ só segue com o campo de digitar. `components/clientes/cnpj-da-nota.tsx`.
- No envio em lote, o nome do tomador gravado é o do cadastro do CNPJ.
- No Faturar da nota avulsa, "Já usados" mostra só os que não estão no cadastro.

### 3.3 Onde está a regra

`lib/clientes/cnpjs.ts` (o que a nota oferece, quando se pode trazer), com teste em `npm run test:cnpjs-do-cliente`; validação em `cnpjsSchema` (`lib/validations/clientes.ts`); gravação em `sincronizarCnpjs` (`app/(app)/clientes/actions.ts`). O que não vem no envio do formulário fica como está: sair do cadastro é sempre pedido explícito.

## 4. Conferido no Sandbox (27/12/2026)

Pela tela, na versão compilada, como administrador e como gerente de projetos:

- **Cadastro:** CNPJ incompleto, inválido, igual ao principal e repetido são recusados; salvar duas vezes não duplica; excluir, desfazer, inativar e reativar; *Trazer para este cliente* deixa o outro cadastro inativo, e o gerente, que não pode inativar cliente, só vê *Usar nos dois*. A janela do cliente dentro do orçamento mostra os mesmos CNPJs.
- **Lista de clientes:** "+N" e a busca pelo CNPJ de uma filial.
- **Envio do job:** a nota nasce com o principal; a lista traz os ativos e não os inativos; outro CNPJ digitado vale só naquela nota; o envio gravou o CNPJ da filial. Cliente de um CNPJ só segue digitando.
- **Envio em lote:** gravou o CNPJ da filial e o nome dela como tomador.
- **Faturar:** vem o CNPJ do envio, mesmo que a filial tenha sido inativada depois; trocar avisa e dá para voltar ao do envio. A NF de teste saiu no CNPJ da filial, com o cliente e o job de sempre. A nota sem job lista os CNPJs do cliente escolhido.

No banco, em transação desfeita: excluir ou trocar o número de um CNPJ com nota é recusado, outro tenant não lê nem grava, e produtor lê e não grava.
