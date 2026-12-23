# 352 — Suporte / Chamados internos

**Data:** 2026-12-23
**Status:** aceita e implementada em 23/12/2026; D9 (contador do Administrador) acrescentada e implementada no mesmo dia.
**Quem decidiu:** Gustavo, pelo protótipo "Suporte / Chamados" (23/12/2026), com as regras de status da segunda rodada.
**Protótipo:** https://claude.ai/artifact/2h94X4YcF59YuCStGD7cMU

## O problema

Dúvidas rápidas, erros e pedidos de ajuste chegam por mensagem solta, sem a tela de onde vieram e sem fila. Ninguém sabe o que está aberto, quem está atendendo e o que já foi resolvido.

## Decisões

| # | Tema | Decisão |
|---|---|---|
| D1 | Entrada | Aba **"Ajuda"** fixa na borda direita de toda tela logada (fora do papel Colaborador, que só vê o Perfil). Fica fora do canto de baixo, onde já moram o chat de PPs e as barras de seleção. Abre direto o formulário. |
| D2 | O que o sistema captura | Quem está logado, o **perfil do vínculo ativo** e a **rota** da tela. O módulo vem pré-preenchido pela rota e pode ser trocado. |
| D3 | Campos | Categoria (Dúvida rápida, Bug / Erro, Solicitação de ajuste, Acesso), Módulo (Contas a Pagar, Contas a Receber, Conciliação, People, Jobs, Outro), Prioridade (Baixa, Normal, Bloqueante; padrão Normal), Descrição (obrigatória) e anexos (PDF ou imagem, até 8 MB cada; arrastar, escolher ou colar print com Ctrl+V). |
| D4 | Quem atende | **Só o Administrador.** Ele vê a fila geral do tenant, filtra por status, módulo e prioridade, troca o status na linha e responde na conversa. Bloqueantes no topo, resolvidos no fim. |
| D5 | Usuário comum | "Meus chamados": só os que ele abriu, com o status e a conversa. Responde e anexa. |
| D6 | Resposta do usuário em "Aguardando usuário" | O chamado **volta sozinho para "Em atendimento"**. A troca fica registrada na conversa. |
| D7 | Resolvido | **Fica fechado para o usuário:** ele não responde mais; a tela pede um chamado novo. Só o Administrador muda o status, à mão. O Administrador ainda pode escrever num resolvido, sem mudar o status. |
| D8 | Acesso à tela | Pelo botão (link "Meus chamados" ou "Fila de suporte" no topo do formulário), em `/suporte`. Sem item novo na barra lateral. |
| D9 | Aviso de chamado novo (23/12/2026) | **Só o Administrador** vê um número vermelho na aba "Ajuda" e o mesmo número ao lado de "Fila de suporte" no pop-up. Conta os chamados em "Aberto" e os em "Em atendimento" cuja última mensagem é do usuário. Sai do número quando algum administrador muda o status ou responde; abrir o chamado não basta (não há "lido"). Atualiza a cada troca de tela, não em tempo real. O usuário comum não tem contador: ele vê "Resposta do suporte" em Meus chamados. Sem e-mail nesta fase. |

## Implementação

- Banco: `supabase/migrations/20261223970001_suporte_chamados.sql` — `chamados`, `chamado_mensagens` (trocas de status como linha `tipo='status'`), `chamado_anexos`, bucket privado `chamados-anexos` (`<tenant>/<chamado>/<id>.<ext>`). As regras D6 e D7 e a troca de status só pelo Administrador vivem nas funções `chamado_abrir`, `chamado_responder` e `chamado_trocar_status`, não só na tela.
- Auditoria: `suporte.chamado_aberto` e `suporte.status_alterado`.
- Tela: `app/(app)/suporte/` e `components/suporte/`; botão montado em `app/(app)/layout.tsx`.
- D9: `contarChamadosPendentesDoSuporte` (`lib/data/chamados.ts`), uma contagem de cabeçalho no `Promise.all` do layout, só para o Administrador; o número vai ao `BotaoSuporte` pela prop `pendentes`. Sem migration: usa `status` e `ultima_resposta_do_suporte`.
