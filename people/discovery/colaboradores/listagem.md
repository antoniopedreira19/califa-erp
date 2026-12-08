# Listagem de colaboradores

Funcionalidade 1 do módulo Colaboradores. Entendimento validado com o Antonio em 2026-12-04.

Rota: `/rh/colaboradores`.

Este documento é temporário. Ao final do discovery do módulo Colaboradores, seu conteúdo será consolidado no documento único do módulo em `people/discovery/colaboradores.md` e esta pasta será removida.

## Quem acessa

- **Administrador**
- **RH**
- **Financeiro**

Qualquer outro role é redirecionado.

O financeiro acessa a listagem como **auto-atendimento para conferência pontual**: em vez de pedir informação ao RH, consulta diretamente salário, benefícios, férias, rescisões e 13º do colaborador na ficha.

## O que a tela mostra

Em ordem, de cima para baixo:

1. **Cabeçalho** com título, descrição e três ações: exportar, link para a tela de Níveis e botão "Novo colaborador".
2. **Quatro KPIs**, calculados sobre o conjunto filtrado:
   - Colaboradores ativos (com delta vs. início do mês).
   - Custo do quadro atual (soma dos salários vigentes do recorte).
   - Admissões no mês (com comparação ao mês anterior).
   - Demissões no mês (com comparação ao mês anterior).
3. **Linha de busca livre** e **oito filtros multi-select**: Status, Cargo, Tipo de contratação, Empresa, Regional, Localização, Gênero, Filhos.
4. **Tabela** com sete colunas: Nome, Função, Valor, Contrato, Regional, Localização, Alocação.
5. **Rodapé** da tabela com total de colaboradores no recorte e soma dos salários do recorte.

Quando o tenant não tem nenhum colaborador, a tela entra em estado vazio com um botão para iniciar o cadastro.

## Comportamentos operacionais

### Filtro Status começa só com "Ativos"

Inativos ficam fora da listagem por default. Quando o RH precisa procurar alguém que já saiu, muda o filtro para incluir "Inativos". É um fluxo operacional previsto.

### Salário oculto por default é segurança visual

Tanto o KPI "Custo do quadro atual" quanto a coluna "Valor" da tabela começam ocultos (`R$ ●●●●●●`). Quem está vendo clica no ícone de olho para revelar. O toggle vale só para a sessão atual.

O objetivo é evitar exposição acidental em situações do dia a dia do escritório — alguém que passe atrás da pessoa não vê salário na tela.

Esse comportamento é **apenas da UI**. A exportação em XLSX **não** aplica a ocultação: o salário sai na planilha com valor real.

### Filtros de Gênero e Filhos existem por demanda do RH

O RH quis poder filtrar a lista por quem tem filho e separar por gênero. Por isso esses dois filtros estão disponíveis ao lado dos filtros operacionais.

### "Hub" na coluna Regional

"Hub" identifica colaboradores que trabalham para **várias regionais ao mesmo tempo**, em vez de estarem alocados em uma só. Tecnicamente aparece quando a alocação vigente está marcada com `usa_rateio_empresa = true`.

### Alocação multi-empresa aparece resumida

Quando o colaborador está alocado em mais de uma empresa, a coluna "Alocação" mostra um resumo:

- 2 empresas: `Empresa 1 + Empresa 2`.
- 3 ou mais empresas: `Empresa 1 + N`.

Os percentuais de rateio e as regionais secundárias **não aparecem na listagem por enquanto**. Para ver o detalhe do rateio, o RH abre a ficha do colaborador.

### Badge no nome sinaliza o estado do perfil

Para colaboradores que **têm acesso ao sistema** (user_id preenchido) e **não são sócios**, aparece um ícone ao lado do nome:

- Azul (check) — perfil preenchido (o colaborador concluiu o wizard de boas-vindas).
- Vermelho (alerta) — perfil pendente.

Colaboradores sem acesso ao sistema e sócios não têm badge.

### Linha inteira é clicável

Clicar em qualquer ponto da linha abre a ficha do colaborador. Colaboradores inativos aparecem com aparência esmaecida e com o marcador "(inativo)" ao lado do nome.

## O que cada coluna da tabela mostra

| Coluna | Conteúdo |
|---|---|
| Nome | Nome em caixa alta. Badge do perfil se aplicável. Marcador "(inativo)" quando for o caso. |
| Função | Texto livre da função do colaborador. |
| Valor | Salário vigente em BRL, oculto por default. "—" quando não há salário vigente. |
| Contrato | Label do tipo de contratação: "PJ", "Híbrido", "CLT", "Estágio" ou "Sócio". |
| Regional | Nome da regional específica, ou "Hub" para quem trabalha em várias regionais, ou "—". |
| Localização | Sigla da localização física do colaborador (SP, NE, NO, RJ, SC, BH, SSB) ou "—". |
| Alocação | Resumo da alocação. 1 empresa: `Empresa · Regional` ou `Empresa · Hub`. Multi-empresa: `Empresa 1 + Empresa 2` ou `Empresa 1 + N`. |

## Exportação

O botão de exportar abre um seletor de colunas. Estão disponíveis 25 colunas; sete vêm pré-marcadas (as mesmas da tabela: Nome, Função, Valor, Contrato, Regional, Localização, Alocação).

As demais colunas disponíveis para exportação incluem: Status, Data de admissão, Data de saída, Nível, Empresa, Gênero, Possui filhos, **CPF, CNPJ, E-mail, Telefone, Data de nascimento, Área, Banco, Agência, Conta, Tipo de conta, Chave PIX**.

**A exportação pode incluir dados sensíveis sem restrição.** O objetivo é dar à pessoa o material físico (a planilha) para tratar os dados da melhor forma fora do sistema. O salário é exportado com valor real, independentemente do estado do toggle de ocultação na tela.

Nome do arquivo: `colaboradores-YYYY-MM-DD.xlsx`.

## Pendências e observações

Nenhuma pendência operacional registrada nesta funcionalidade. Esta funcionalidade está em pleno uso.
