# Design — DPS obrigatório em solicitação de benefício (SulAmérica)

**Data:** 2026-12-08
**Autor:** Antonio + Claude
**Status:** acordado em chat, aguardando decisão de executar
**Extende:** [docs/superpowers/specs/2026-12-08-solicitacao-beneficios-design.md](2026-12-08-solicitacao-beneficios-design.md)

## Intent

Hoje, quando o colaborador quer entrar em um plano SulAmérica, ele preenche a Declaração Pessoal de Saúde (DPS) em um Google Form fora do ERP: 25 perguntas S/N por pessoa (titular + cada dependente que vai entrar no plano), mais altura/peso pra cálculo do IMC. O Forms bloqueia envio sem o DPS preenchido.

Essa feature traz essa captura pra dentro do wizard de solicitação de benefício que acabou de ser construído. Operadora-específico: SulAmérica exige, Bradesco Dental não.

## Why

- Um lugar só pra o colaborador acompanhar: pedido + DPS + aprovação. Hoje o Forms vive solto.
- RH para de reconciliar duas fontes (Forms + sistema) ao preparar o envio pra SulAmérica.
- Rascunho auto-salvo evita perder 100 campos (4 pessoas × 25 perguntas) por refresh.
- Dado estruturado no banco destrava integração com portal da SulAmérica no futuro (hoje não; mas quando chegar lá, não precisa reclassificar PDFs).

## Goals

1. Adicionar flag `exige_dps` ao catálogo de benefícios. SulAmérica Direto + Especial = true.
2. Novo passo 3 condicional no wizard: só aparece quando o plano escolhido tem `exige_dps=true`.
3. Pra cada pessoa que vai entrar no plano (titular + dependentes marcados), coletar: altura, peso, resposta às 25 perguntas (com quick path "tudo não"), detalhe textual para cada SIM, declaração de veracidade.
4. Persistir em tabela `solicitacao_beneficio_dps_pessoa` com RLS mais rigorosa que o resto (categoria especial LGPD).
5. Modal detalhe do RH ganha seção "Declarações de saúde" com tabela IMC + SIMs expansíveis.
6. Rascunho auto-salvo enquanto colaborador preenche, pra sobreviver a refresh / aba fechada.
7. `solicitarBeneficio` bloqueia envio quando `exige_dps=true` e o payload DPS está incompleto.

## Non-goals

- Integração direta com portal/API da SulAmérica. Segue envio manual por e-mail; o RH baixa um PDF renderizado do DPS do sistema e envia.
- Captura de assinatura eletrônica forte (ICP-Brasil). Checkbox de veracidade é suficiente — espelha o que o Forms atual faz.
- Validação cruzada entre perguntas (ex: se marcou diabetes, forçar explicar em cirrose). O Forms atual não faz; não vamos inventar.
- Edição do DPS depois de aprovado. Se precisar corrigir, RH recusa e colaborador refaz.

## Anti-goals

- **Nunca expor DPS a role `financeiro` ou qualquer outra que não RH+admin+próprio colaborador.** Dado de saúde é PII categoria especial (LGPD Art. 11). Policies + audit de leitura.
- **Nunca permitir envio parcial de DPS.** Se o plano exige, todas as pessoas que entram precisam ter o DPS completo. Validação dupla: client + server action.
- **Nunca armazenar DPS de dependente materializado antes da aprovação** — segue a mesma regra do dependente em si: DPS fica vinculado à `solicitacao_beneficio_dps_pessoa` enquanto a solicitação está pendente, só promove pra uma tabela "DPS do colaborador/dependente ativo" (futura, se precisar) quando o vínculo é criado.

## Constraints

- Operadora-específico via `beneficios.exige_dps`. Lógica no front consulta esse flag pra decidir se mostra o passo 3.
- Quick path "tudo não" é o caminho padrão (99% dos casos no mundo real); UI otimiza pra ele.
- Accordion por pessoa (titular + deps) pra não gerar scroll infinito.
- Rascunho salvo a cada mudança significativa — não a cada keystroke.
- PII categoria especial: RLS, audit de LEITURA (não só CUD), nunca logar o conteúdo das respostas em metadata de audit (só o fato de ter sido acessado).

## Approach escolhido

**Hybrid: captura estruturada + checkbox de veracidade.** É o que o Forms atual já faz operacionalmente. Dentro da UI do próprio wizard existente — passo 3 condicional, não outro modal separado. Rascunho no servidor via patch incremental na `solicitacao_beneficio` enquanto `status='rascunho'` (novo status) ou em localStorage client-side.

**Alternativas descartadas:**
- Upload puro de PDF (opção A da brainstorm original): descartada pois o Forms já faz captura estruturada — regredir pra PDF-only perde dado que a empresa já tem.
- Fluxo separado "pediu plano → RH confirma plano → colaborador preenche DPS": descartada pois trava o lead time com uma rodada extra desnecessária; hoje o colaborador sabe de cara se o plano exige DPS.
- Pergunta-a-pergunta com cross-check inteligente (ex: SIM em diabetes força SIM em endocrinológica): descartada — o Forms não valida assim e colaborador acha intrusivo.

## Design

### Schema

```sql
-- Migration nova
alter table public.beneficios add column exige_dps boolean not null default false;

update public.beneficios set exige_dps = true
where operadora = 'SulAmerica Saude';  -- ajustar nome exato conforme catálogo

create table public.solicitacao_beneficio_dps_pessoa (
  id uuid primary key default gen_random_uuid(),
  solicitacao_id uuid not null references public.solicitacao_beneficio(id) on delete cascade,

  -- Identifica quem é essa pessoa dentro da solicitação
  pessoa_tipo text not null check (pessoa_tipo in ('titular', 'dependente')),
  -- Para dependente: FK pra solicitacao_beneficio_dependente (que ainda não materializou em dependentes)
  sbd_id uuid references public.solicitacao_beneficio_dependente(id) on delete cascade,
  constraint dps_pessoa_coerencia check (
    (pessoa_tipo = 'titular' and sbd_id is null)
    or (pessoa_tipo = 'dependente' and sbd_id is not null)
  ),

  altura_cm int check (altura_cm between 30 and 250),
  peso_kg numeric(5,2) check (peso_kg between 1 and 400),
  imc numeric(5,2) generated always as (
    case when altura_cm is not null and altura_cm > 0 and peso_kg is not null
    then round(peso_kg / power(altura_cm / 100.0, 2), 2)
    else null end
  ) stored,

  respondeu_tudo_nao boolean not null default true,
  respostas jsonb not null default '{}'::jsonb,
  -- shape: {"q1": "N", "q2": "S", ..., "q25": "N"}
  detalhes jsonb not null default '{}'::jsonb,
  -- shape: {"q2": "varizes nas pernas desde 2020"}
  veracidade_aceita boolean not null default false,
  declarada_em timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index uq_dps_pessoa_titular on public.solicitacao_beneficio_dps_pessoa (solicitacao_id)
  where pessoa_tipo = 'titular';
create unique index uq_dps_pessoa_dep on public.solicitacao_beneficio_dps_pessoa (sbd_id)
  where sbd_id is not null;

create index idx_dps_solicitacao on public.solicitacao_beneficio_dps_pessoa(solicitacao_id);

create trigger trg_dps_updated_at before update on public.solicitacao_beneficio_dps_pessoa
  for each row execute function public.fn_set_updated_at();
```

### RLS

`solicitacao_beneficio_dps_pessoa`:
- **SELECT:** `is_tenant_admin(tenant_id_via_solicitacao) OR is_tenant_rh(tenant_id_via_solicitacao) OR is_colaborador_proprio(colaborador_id_via_solicitacao)`. Tenant/colaborador resolvidos via `exists (select 1 from solicitacao_beneficio where id = solicitacao_id and ...)`.
  - **Explicitamente nunca:** `is_tenant_financeiro`. Dado de saúde fora do escopo de contabilidade.
- **INSERT:** `is_colaborador_proprio` + solicitação do colaborador está `pendente`. RH não insere DPS em nome do colaborador (manteria "próprio punho" conceitual).
- **UPDATE:** `is_colaborador_proprio` + status `pendente` (edita enquanto não envia). RH pode UPDATE apenas no contexto de recusar-com-motivo.
- **DELETE:** nenhum. CASCADE do parent limpa.

GRANT `authenticated` em SELECT, INSERT, UPDATE. Nada em DELETE. Revoke de `anon`.

### Audit de leitura

Novo helper de audit `logDpsRead(solicitacao_id, acessou_detalhe)` chamado explicitamente pelo server action `carregarDetalhe` quando o retorno inclui DPS. Grava `beneficio_solicitacao_dps.lida` no `audit_events` sem conteúdo das respostas — só metadata. Isso fica auditável sem vazar dado sensível pros logs.

### UX dentro do wizard

Passo 3 condicional em `app/(app)/perfil/solicitar-beneficio-modal.tsx`:
- Só renderiza se `beneficiosDisponiveis.find(b => b.id === beneficioId)?.exige_dps === true`.
- Indicador de passo cresce de 2 pra 3 chips: Plano → Dependentes → Saúde.
- Corpo: accordion vertical, uma seção por pessoa (titular + deps marcados no passo 2).
- Cabeçalho do accordion: nome + badge do IMC calculado + marca de completude.
- Dentro de cada accordion:
  - Grid 2-colunas pra altura/peso; IMC derivado em texto ao lado.
  - Radio group grande: "( ) Respondo NÃO a todas as 25 perguntas" (default) / "( ) Alguma resposta é SIM".
  - Se SIM: expande lista de 25 toggles S/N; para cada SIM, textarea "Descreva" abaixo da linha com `maxLength=500`.
  - Checkbox "Declaro que as informações acima são verdadeiras e completas."
- Rodapé: "Voltar" + "Enviar solicitação". "Enviar" bloqueado até: todas as pessoas com altura/peso preenchidos + radio escolhido + (se SIM) cada SIM com detalhe não-vazio + checkbox de veracidade marcado em todas.

### Rascunho auto-salvo

**Opção escolhida:** localStorage com chave `dps-rascunho-${beneficioId}-${colaboradorId}`. Salva a cada 2s de inatividade (debounce) do form. Recupera ao reabrir o modal se há rascunho pra esse beneficioId. Limpa após submit bem-sucedido ou após cancelar explicitamente.

**Alternativa considerada:** salvar servidor-side como `status='rascunho'` em `solicitacao_beneficio`. Descartada no MVP — adiciona complexidade (filtra rascunhos de todas as queries, impede UPDATE RLS do colaborador pós-envio) sem ganho proporcional. localStorage resolve 95% dos casos de "fechei a aba sem querer". Se depois descobrirmos que colaborador muda de device no meio, migramos.

### Server action

`solicitarBeneficio` ganha validação extra no Zod:

```ts
dps: z.array(dpsPessoaSchema).optional()
```

onde `dpsPessoaSchema` cobre o shape acima. Lógica da action:

1. Carregar o `beneficio.exige_dps` do `beneficio_id` do payload.
2. Se `exige_dps=true`:
   - Verificar que `payload.dps` tem exatamente `1 + qtde_dependentes` entradas.
   - Validar que cada pessoa tem todos os campos obrigatórios.
   - Se incompleto: `{ok:false, message:"DPS incompleta. Preencha dados de saúde de todas as pessoas antes de enviar."}`.
3. Após criar `solicitacao_beneficio` e os `solicitacao_beneficio_dependente`, criar as linhas de `solicitacao_beneficio_dps_pessoa` correspondentes (titular + por sbd_id).
4. Audit `beneficio_solicitacao.criada` ganha `exige_dps: true, dps_completa: true` no metadata (sem conteúdo).

### Modal detalhe (RH)

`modal-detalhe-solicitacao-beneficio.tsx` ganha seção condicional "Declarações de saúde" renderizada quando `beneficio.exige_dps=true`:

```
Declarações de saúde
┌────────────────────────────────────────────────────────────┐
│ Pessoa         IMC    Status            SIM em             │
├────────────────────────────────────────────────────────────┤
│ Maria (titul.) 23,5   Todas NÃO         —                  │
│ Pedro (dep.)   28,1   1 pergunta SIM    q7 ▸ expandir     │
│ Ana (dep.)     19,8   Todas NÃO         —                  │
└────────────────────────────────────────────────────────────┘
```

Click em "q7 ▸ expandir" abre mini-popover com o detalhe textual que o colaborador preencheu.

Botão "Baixar DPS em PDF" renderiza um PDF formatado pelo lado do servidor (nova rota API ou server action que usa a lib `jsPDF` já no projeto — confirmar em implementação) pra RH anexar no email pra SulAmérica.

### Queries

`carregarSolicitacaoCompleta` em `lib/queries/solicitacao-beneficio.ts` ganha bloco opcional `dps: DpsPessoa[]` quando o benefício exige. Shape:

```ts
type DpsPessoa = {
  pessoa_tipo: 'titular' | 'dependente';
  pessoa_nome: string;            // resolvido via join: titular = colaborador.nome, dep = dependentes.nome ou sbd.nome
  altura_cm: number;
  peso_kg: number;
  imc: number;
  respondeu_tudo_nao: boolean;
  respostas: Record<`q${number}`, 'S' | 'N'>;
  detalhes: Record<`q${number}`, string>;
  veracidade_aceita: boolean;
  declarada_em: string;
};
```

### Tipos

`lib/types.ts` ganha:
- `DpsPessoa`, `DpsPessoaRaw` (shape do banco antes de normalizar nome)
- `BeneficioComExigeDps` estende `Beneficio` só com o novo campo (pra queries de disponíveis)

## Checagem de performance

- Nova tabela não é consultada em listas; só em `carregarSolicitacaoCompleta` (detalhe) e em `solicitarBeneficio` (escrita).
- Quando o benefício não exige DPS, a tabela não é tocada. Sem overhead para Bradesco Dental.
- PDF generation pode ser caro se a SulAmérica aceitar só PDF — limitar a 1 geração por click no botão (no loop), não incremental.

## Open questions / left to builder

- **Lista exata das 25 perguntas em pt-BR correto.** Pegar direto do PDF da SulAmérica (print que você mandou é 90% legível). Vão ficar como constante no código (`DPS_PERGUNTAS: readonly string[25]`), não em tabela — não mudam no dia-a-dia.
- **Atualização do catálogo.** `SulAmerica Direto` e `SulAmerica Especial` precisam ganhar `exige_dps=true` no backfill da migration. Confirmar nomes exatos em `beneficios` antes.
- **Geração de PDF.** Lib `jsPDF` ou `@react-pdf/renderer` — o que o projeto já usa pro recibo de férias? Reaproveitar.
- **Formato do nome da pessoa em DPS de dependente novo.** O dependente novo só existe em `solicitacao_beneficio_dependente.nome` enquanto pendente. Confirmar que o join funciona.
