# 323 — O organograma de pessoas, em People

**Data:** 2026-12-16
**Status:** aceita em 16/12/2026. A tela (entrega 1) está implementada; a escolha do líder principal
(entrega 2) está pendente.
**Quem decidiu:** Gustavo, pelo protótipo "Organograma de pessoas"
(https://claude.ai/artifact/6m7tAtVgrhFMiztpWQBD1w, duas rodadas).
**Migration:** nenhuma. A tela só lê o que o cadastro já guarda.

## O problema

O cadastro já dizia quem lidera quem (`colaboradores.lider_id` e `colaboradores_lideres`), mas isso só
aparecia pessoa a pessoa e na aprovação de férias. Não havia onde ver a hierarquia inteira.

## Decisão

1. **Tela nova em People**, `/rh/organograma`, com cartão na central. É só leitura: quem lidera quem se
   corrige no cadastro do colaborador. Veem os mesmos papéis de People (administrador, RH e financeiro).
2. **Da esquerda para a direita.** Com tudo aberto, a equipe inteira cabe na largura da tela. Quem tem
   equipe ganha ramo próprio; quem não tem, a partir de 5, vai junto num quadro.
3. **Só colaborador ativo.** Líder sem cadastro ativo não entra na árvore; se a pessoa tem outro líder
   ativo, é na equipe dele que ela aparece.
4. **Quem tem dois líderes aparece uma vez só**, na equipe do principal, com a etiqueta "2 líderes".
   Na equipe do outro entra a linha "Também lidera", e o nome leva até a pessoa. Assim a contagem
   fecha: uma pessoa, um cartão.
5. **O principal, por enquanto, é o `lider_id`**: o vínculo mais antigo, mantido pela trigger
   `fn_sync_colaborador_lider_cache`.
6. **Sem líder e sem equipe** fica numa seção à parte, embaixo da árvore.
7. **Foto de perfil** do cadastro; sem foto, ou com foto HEIC, as iniciais. O painel da pessoa não
   mostra salário.

## Pendente

- **Entrega 2: o RH escolhe o líder principal** por uma estrela no "Editar" do colaborador. Está no
  protótipo aprovado e muda a trigger do item 5. O principal vale só para o organograma: todos os
  líderes continuam aprovando férias (decisão 267).
- **O financeiro não vê os segundos líderes.** A RLS de `colaboradores_lideres` libera só administrador
  e RH; para o financeiro a árvore sai pelo `lider_id`, sem "2 líderes" nem "Também lidera".

## Como ficou no código

- `lib/rh/organograma.ts`: as regras (líderes ativos, árvore, filtro), com testes.
- `app/(app)/rh/organograma/page.tsx`: cinco consultas em paralelo.
- `app/(app)/rh/organograma/organograma.tsx`: a tela.
- Um círculo no cadastro (A lidera B, que lidera A) não trava a tela: um dos dois vira topo.
