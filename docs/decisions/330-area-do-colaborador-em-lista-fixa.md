# 330 — A área do colaborador em lista fixa

**Data:** 2026-12-17
**Status:** aceita e implementada em 17/12/2026, conferida no Sandbox.
**Quem decidiu:** Gustavo, pelo protótipo "Área do colaborador"
(https://claude.ai/artifact/Y3sUgE4ten7xvvh5GBKz3u), com o OK do Antonio para as telas. Entre lista fixa
e texto livre, escolheu a lista.
**Relaciona-se com:** [323](323-organograma-de-pessoas.md) (o organograma filtra por área).
**Migration:** nenhuma. `colaboradores.area` e `contratacoes.area` continuam texto.

## O problema

O perfil cobrava a área no aviso de cadastro em aberto, mas nenhuma tela deixava preenchê-la em quem já
era colaborador: o campo só existia na Nova contratação. Eram 15 ativos sem área. E, por ser texto livre,
a mesma área tinha grafias diferentes ("CRIACAO" e "CRIAÇÃO"), que viravam grupos separados nos filtros.

## Decisão

1. **Lista fixa**, em `lib/rh/areas.ts`: CEO, CONTEÚDO, CRIAÇÃO, CSC (adm/rh/jur), DIGITAL, GROWTH,
   PRODUÇÃO e PROJETOS. Área nova entra nesse arquivo.
2. **Onde se escolhe:** no Editar dados do colaborador, no Novo colaborador e na Nova contratação. O campo
   é opcional. O cartão "Dados do colaborador" passa a mostrar a área.
3. **Quem altera: só Admin e RH.** É a alçada que já valia (`rh.colaboradores.editar`,
   `rh.contratacoes.editar` e a policy `colaboradores_update`). O Financeiro vê e não altera; o
   colaborador não tem o campo no próprio perfil.
4. **O servidor confere a lista**, não só a tela.
5. **Grafia antiga não é reescrita sozinha.** Ela aparece como "(fora da lista)" só para quem já a tem, e
   salvar outro dado da pessoa não obriga a trocá-la.
6. **Contratação criada antes da lista:** na efetivação, a área que só difere em acento ou caixa
   ("Projetos") é gravada como a da lista. A que não corresponde ("CSC") fica vazia, e o cadastro cobra
   a área como pendência (mudou em 21/12/2026; ver a nota no fim).
7. **A auditoria** `colaborador.editado` passa a levar a área.

⚠️ **O Financeiro não vê mais o "Editar" no perfil (2026-12-17).** Ele abria o painel e só descobria ao
salvar que não podia. Os seis botões "Editar" do perfil (dados do colaborador, informações pessoais,
endereço, diversidade e saúde, contato de emergência e dados bancários) só aparecem para quem tem
`rh.colaboradores.editar`. A permissão não mudou.

⚠️ **O perfil do colaborador é só leitura para o Financeiro (2026-12-17).** Pelo mesmo motivo, saíram da
tela dele as outras ações que o servidor já recusava: inativar ou reativar, alterar a alocação, registrar
mudança de salário, anexar ou remover documento, convidar, vincular, alterar papel, editar empresas e
desvincular. Anexar ou remover NF e termo de quitação segue `rh.nf.anexar_qualquer`; a própria NF a
pessoa continua anexando, seja qual for o papel. Abrir documento, baixar NF e ver o histórico continuam.

⚠️ **Só a grafia da lista, em todo caminho (2026-12-21).** Pedido do Gustavo: quem cadastra só consegue
usar a grafia certa. A efetivação deixou de gravar a área da proposta que não corresponde à lista; ela
fica vazia e o RH a escolhe no Editar (a contratação não tem onde editar a área, então bloquear travaria
a efetivação). A migration `20261221980001_area_sem_acento_para_a_da_lista.sql` corrigiu os registros
antigos da Agência California: 2 colaboradores ("CONTEUDO", "CRIACAO") e 3 contratações em andamento
("CSC" → "CSC (adm/rh/jur)", "Projetos" → "PROJETOS"). Ficaram de fora o Sandbox e as contratações de
teste. Sem trava no banco, por escolha: área nova continua entrando só em `lib/rh/areas.ts`.
