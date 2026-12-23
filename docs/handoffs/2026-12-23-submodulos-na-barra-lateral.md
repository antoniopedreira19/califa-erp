# Submódulos na barra lateral (2026-12-23)

> Antes, a barra lateral levava só ao hub de cada módulo. Agora Financeiro, Relatórios, People e Cadastros abrem na própria barra com as telas de dentro, e a barra mostra em qual delas a pessoa está.

## O que muda pro negócio

Quem trabalha no Financeiro ou no RH vai direto de uma tela do módulo a outra pela barra, sem voltar ao hub. A regra está na [decisão 351](../decisions/351-submodulos-na-barra-lateral.md).

## Estado atual

- **Financeiro:** 11 submódulos (Visão geral e os 10 cartões da Central). Admin e Financeiro.
- **Relatórios:** Visão geral, DRE, Faturamento, Rentabilidade e Previsto x Realizado. Admin e Financeiro.
- **People:** Visão geral e os 9 cartões de /rh. Admin, RH e Financeiro.
- **Cadastros:** Visão geral, Clientes, Fornecedores e Veículos. O Produtor não vê Clientes.
- **Freelancers:** Dashboard, Solicitações, Freelancers e Responsáveis (este só Admin, RH e Financeiro).

## Decisões que vão importar amanhã

- **Cartão novo num hub também entra em `filhos`,** no `components/sidebar.tsx`, com a mesma permissão da página. Se não entrar, a tela não aparece na barra, e nada avisa.
- **Aba em rota própria** (como as `*-historico` dos Relatórios) vai em `prefixos` do cartão a que pertence. Se não for, a barra fica sem nenhum submódulo aceso nela.
- Só um grupo fica aberto por vez. Ele fica guardado no `localStorage` (`califa.sidebar.grupo`, o href do módulo; vazio = nenhum). Entrar numa rota de um módulo abre o grupo dele e fecha os outros.
- ⚠️ **Um grupo aberto por vez (2026-12-23).** A primeira versão deixava vários grupos abertos, guardados em `califa.sidebar.grupos`, e a barra ficava longa para quem passava pelos quatro módulos. A chave antiga é apagada na primeira carga.
- ⚠️ **Freelancers entrou na barra (2026-12-23).** Os submódulos repetem as abas de `_components/sub-nav.tsx`. Aba nova lá também entra em `filhos`. O submódulo com `resto: true` acende nas rotas do módulo que nenhum outro pegou (o cadastro em `/freelancers/<id>`).

## O que fica pra próxima sessão

- Nada pendente desta entrega.
