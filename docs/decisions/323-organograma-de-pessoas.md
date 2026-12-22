# 323 — O organograma de pessoas, em People

**Data:** 2026-12-16
**Status:** aceita em 16/12/2026. A tela (entrega 1) está implementada; a escolha do líder principal
(entrega 2) está pendente.
**Quem decidiu:** Gustavo, pelo protótipo "Organograma de pessoas"
(https://claude.ai/artifact/6m7tAtVgrhFMiztpWQBD1w, duas rodadas) e "Organograma em Colaboradores"
(https://claude.ai/artifact/KRvaWPfNUCuRVucvcpKtnD, duas rodadas).
**Migration:** nenhuma. A tela só lê o que o cadastro já guarda.

## O problema

O cadastro já dizia quem lidera quem (`colaboradores.lider_id` e `colaboradores_lideres`), mas isso só
aparecia pessoa a pessoa e na aprovação de férias. Não havia onde ver a hierarquia inteira.

## Decisão

1. **Tela nova em People**, `/rh/organograma`, aberta por um botão em Colaboradores, ao lado de Níveis. É só leitura: quem lidera quem se
   corrige no cadastro do colaborador. Veem os mesmos papéis de People (administrador, RH e financeiro).
2. **De cima para baixo.** A equipe aberta ocupa o espaço embaixo dos vizinhos do líder, e as equipes
   maiores ficam no centro. A escala se ajusta à largura da tela até 80%; abaixo disso o texto não se
   lê, e a árvore rola para o lado. Quem tem equipe ganha ramo próprio; quem não tem, a partir de 5,
   vai junto num quadro.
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
- `lib/rh/organograma-desenho.ts`: onde fica cada cartão e cada linha, com testes de sobreposição.
- `app/(app)/rh/organograma/page.tsx`: cinco consultas em paralelo.
- `app/(app)/rh/organograma/organograma.tsx`: a tela.
- Um círculo no cadastro (A lidera B, que lidera A) não trava a tela: um dos dois vira topo.

⚠️ **Vertical e dentro de Colaboradores (2026-12-16).** A primeira versão foi ao ar horizontal e com
cartão próprio na central de People. No mesmo dia o Gustavo pediu a árvore de cima para baixo e a
entrada por um botão em Colaboradores; o cartão saiu.

⚠️ **Arrastar com o botão direito (2026-12-17).** Pedido do Gustavo: segurar o botão direito e arrastar
anda pela tela, para os lados na árvore e para cima e para baixo na página. O esquerdo segue abrindo
pessoa e equipe. O menu do navegador fica desligado só na área dos cartões.

⚠️ **Hierarquia N1/N2/N3 no cadastro (2026-12-21).** A pedido do Gustavo, a hierarquia recebida do RH
entrou por migration (`20261221950001_hierarquia_n1_n2_n3_dez_2026.sql`): CEO no N1, sete diretores no
N2 abaixo dele, quatro pessoas de N4 para N3 e as funções de três diretores. O diretor de criação ganhou
o CEO como líder e a equipe dele entrou na árvore. Daqui em diante o RH ajusta pelo "Editar" do
colaborador. Sênior e Pleno dentro do N3 não existem no cadastro.

⚠️ **O nível na tela (2026-12-21).** Aprovado pelo Gustavo no protótipo
(https://claude.ai/artifact/KRvaWPfNUCuRVucvcpKtnD, variante "Etiqueta e visão por nível"): o nível do
cadastro (N1 a N5) aparece como etiqueta no cartão, num filtro ao lado de Área e Empresa, no painel da
pessoa e numa visão "Por nível", com faixas N1 a N5 e "Sem nível". N1 a N3 abrem expandidas; N4, N5
e "Sem nível" começam fechadas. Nessa visão não há zoom nem "Abrir tudo".

⚠️ **Área pela lista da decisão 330 (2026-12-21).** O filtro mostrava "CONTEUDO" e "CONTEÚDO", e
"CRIACAO" e "CRIAÇÃO", como áreas diferentes. O organograma passa a ler a área por `areaDaLista`: a
grafia sem acento ou em outra caixa vira a da lista, só na tela. O cadastro não é reescrito (decisão 330,
item 5); a área que não corresponde a nenhuma da lista aparece como está.
