# Ficha do colaborador — aba Dados pessoais

Funcionalidade 3 do módulo Colaboradores. Entendimento validado com o Antonio em 2026-12-04.

Rota: `/rh/colaboradores/[id]`.

Este documento é temporário. Ao final do discovery do módulo Colaboradores, seu conteúdo será consolidado no documento único do módulo em `people/discovery/colaboradores.md`.

## Estrutura da ficha

A ficha do colaborador é composta por:

- **Cabeçalho (Hero)** escuro com foto ou iniciais, nome em caixa alta, selo de status (Ativo/Inativo) e selos informativos: tipo de contratação, função, nível, empresa principal · regional principal, data de admissão e nome do líder direto.
- **Banner de pendências** no topo, exibido apenas quando há pendências.
- **Quatro abas** no corpo: Dados pessoais (padrão), Documentos, Financeiro, Acesso ao sistema.

Esta funcionalidade cobre apenas a aba **Dados pessoais**. As demais abas serão tratadas nas funcionalidades próprias.

## Régua de pendências

A ficha classifica as pendências do cadastro em dois níveis:

### Crítica — impede pagamento

- CPF ausente.
- CNPJ ausente quando o tipo de contratação é PJ ou Híbrido.
- Falta de meio de pagamento: nem conta bancária completa nem chave PIX preenchida.
- Sem salário vigente.
- Sem alocação vigente.

### Parcial — cadastro incompleto

- E-mail.
- Telefone.
- Nível.
- Data de nascimento.
- Área.

A régua valida apenas presença dos dados, não formato (isso é responsabilidade das validações de cada formulário).

O banner no topo da ficha mostra o nível mais grave e a lista dos itens pendentes. Pequenos selos coloridos no cabeçalho dos cards indicam o nível de pendência de cada área.

## Cinco cards da aba Dados pessoais

### 1. Dados do colaborador

Mostra: nome, função (com o nível como complemento), tipo de contratação, CPF, CNPJ (quando PJ ou Híbrido), e-mail, telefone, líder direto, data de admissão e data de encerramento.

Duas ações no cabeçalho: **Editar** (abre drawer) e **Inativar** ou **Reativar**, conforme o status atual do colaborador.

### 2. Informações pessoais

Mostra: nome preferido, data de nascimento (com idade calculada), cidade de origem, estado civil, se tem filhos e quantos, tamanho de camiseta, RG, e-mail pessoal e status da foto de perfil.

### 3. Endereço residencial

Mostra: CEP, logradouro + número (complemento como auxiliar), bairro, cidade/UF. Se nenhum campo está preenchido, exibe "Endereço ainda não informado."

### 4. Diversidade e saúde

Mostra: etnia (autodeclaração), identidade de gênero, orientação sexual/afetiva, PCD (com descrição quando "sim"), vegetariano, restrição alimentar, observações de saúde.

### 5. Contato de emergência e sobre a pessoa

Mostra: contato de emergência (nome, parentesco, telefone), hobbies e curiosidade.

## Edição

A aba Dados tem dois drawers de edição:

### Drawer "Editar dados do colaborador" (card 1)

Permite alterar: nome, tipo de contratação, CPF, CNPJ (quando PJ ou Híbrido), função, nível, múltiplos líderes diretos, e-mail, telefone, data de admissão, e-mail pessoal, localização, se tem filhos e quantos.

**Regra do e-mail:** quando o colaborador tem acesso ao sistema (`user_id` preenchido), o campo e-mail fica somente leitura no drawer. Para alterar, é preciso primeiro desvincular o usuário pelo card "Acesso ao sistema".

**Regra dos líderes:** qualquer um dos líderes diretos pode aprovar ou reprovar as férias do colaborador. Quando nenhum líder está definido, as férias vão direto para o RH.

### Drawer "Editar informações pessoais" (cards 2, 3, 4 e 5)

Cobre todos os campos dos cards 2, 3, 4 e 5 em uma única tela com scroll, exceto a foto. Ao abrir a partir de um card específico, o drawer rola automaticamente para a seção correspondente.

## Foto do perfil

A foto é anexada **apenas pelo colaborador** no wizard de boas-vindas. O RH **não** faz upload da foto pela ficha. O card "Informações pessoais" apenas indica se a foto foi "Enviada pelo colaborador" ou "Não enviada".

## Inativar

A ação "Inativar" (no cabeçalho do card "Dados do colaborador") abre um diálogo pedindo a **data de desligamento**. O padrão é hoje; não pode ser anterior à admissão.

O aviso na tela deixa explícito o que a inativação faz: alimenta o cálculo da rescisão, bloqueia o acesso ao sistema, encerra folhas em andamento, 13º não pago e férias não gozadas, e preserva o histórico já pago.

Após confirmar com sucesso, o RH recebe um alerta com o resumo do que o sistema executou:

- Linhas de folha canceladas.
- Remoção do 13º do ano.
- Períodos de férias encerrados.
- Solicitações de férias canceladas.
- Liderados que perderam este líder.
- Confirmação de bloqueio de acesso ao sistema.
- Criação da rescisão em rascunho em `/rh/rescisões`.

## Reativar

A ação "Reativar" (no mesmo lugar, quando o colaborador está inativo) abre uma confirmação. Ao confirmar:

- O colaborador volta ao quadro ativo.
- O acesso ao sistema é restaurado.
- **Lançamentos cancelados pela rescisão não voltam automaticamente.** Se o RH quiser recuperar, precisa fazer manualmente, caso a caso.

## Pendências identificadas

Correções propostas em bloco ao final do discovery do módulo Colaboradores. Não implementar durante o discovery.

- **P-FICHA-01 — Não existe campo para editar "Área" na ficha do colaborador.** A área é listada como pendência parcial no banner e no selo, mas não há campo de edição em nenhum card ou drawer. Hoje a única forma de preencher é por script de importação ou SQL direto. Precisa adicionar o campo de edição na ficha.
