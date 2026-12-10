# 305 — O título da recorrência abre no pop-up da aba Recorrências

## Status

Aceita em 2026-12-10. O Gustavo aprovou no protótipo "Recorrências · Título no pop-up" (https://claude.ai/artifact/Q44V8jh6fgjk4mWLt4WRTi, 10/12/2026). Antes, ele escolheu manter a página do título para os outros caminhos e trocar o conteúdo do pop-up, em vez de abrir um pop-up por cima de outro. Complementa a decisão 272.

## Contexto

Desde a decisão 272, a recorrência abre num pop-up na aba Recorrências do Contas a Pagar. O código do título (AV-…), na tabela de títulos desse pop-up, era um link para a página `/financeiro/contas-a-pagar/avulsa/[id]`. Ajustar um título saía da lista: ao voltar, filtros, página e rolagem se perdiam, e a conferência de várias recorrências virava ida e volta.

A mesma página também é aberta pela Conciliação (lançamento de baixa de avulsa) e pelo Fechamento de benefícios do RH (avulsa da operadora).

## Decisão

1. **Na aba Recorrências, o clique no código do título troca o conteúdo do pop-up pelo título**, com "‹ Voltar à recorrência REC-…" no topo: o mesmo movimento do Editar da recorrência. Não há pop-up sobre pop-up.
2. **O título no pop-up tem o mesmo conteúdo e as mesmas ações da página:** selo, Editar (o drawer da conta avulsa), Baixar, Excluir, Cancelar baixa e Devolver folha, com as mesmas regras de status (decisões 125 e 132); cartões de Detalhes, Rateio, Baixas, Anexos e Histórico.
3. **Cada ação atualiza a lista ao fundo sem recarregar a tela** (filtros, página, rolagem e empresa ficam) e o pop-up recarrega o título. Excluir volta aos detalhes da recorrência, já sem o título.
4. **Fechar descarta o que não foi salvo:** Esc, clique fora, X ou Cancelar. Com um diálogo de ação aberto (baixa, drawer), o Esc fecha só ele.
5. **A página `/avulsa/[id]` continua** para quem chega por link (Conciliação, RH). Página e pop-up usam o mesmo desenho (`corpo-do-titulo.tsx`) e a mesma carga (`carregar-titulo.ts`).
6. **A descrição longa quebra em até duas linhas** no topo do pop-up, com o resto na dica (a maior real tinha 162 caracteres em 10/12/2026).

## Consequências

- O pop-up carrega o título por uma Server Action (`abrirTituloDaRecorrencia`), com a mesma checagem de papel da página (administrador ou financeiro). As listas do drawer vêm da própria aba.
- A página do título passou a ler tudo em paralelo (antes lia o título e só depois o resto).
- Sem mudança de banco.
