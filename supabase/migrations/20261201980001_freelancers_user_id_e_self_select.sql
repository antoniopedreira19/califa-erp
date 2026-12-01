-- Motivo: habilita convidar freelancer como usuario do ERP (role=freelancer)
-- a partir do perfil do freela, replicando o padrao do modulo RH/colaboradores.
--
-- O que muda:
--   1. freelancers.user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL
--      — nullable, pois a maioria dos freelas nunca vai logar no ERP. Preenchido
--      quando o RH/admin dispara "Convidar acesso" pelo card no perfil do freela.
--   2. UNIQUE INDEX parcial em (user_id) WHERE user_id IS NOT NULL — garante
--      1:1 entre freelancer e usuario autenticado. Mesma estrategia da
--      uniq_colaboradores_user_id, criada em 20261002000002_ferias_fundacao.sql.
--   3. Policy SELECT "freelancers_select_proprio" — o proprio freela ve o
--      proprio cadastro quando logar. As policies existentes
--      (freelancers_select / freelancers_select_responsavel_direto /
--      freelancers_select_responsavel_contrato) nao cobrem self-service: todas
--      exigem role de staff ou ser responsavel pelo freela.
--
-- Nao-destrutivo. Rodavel em paralelo com o banco em uso: coluna aditiva com
-- default null, indice parcial sem efeito em linhas existentes, policy nova
-- adiciona permissao sem remover nenhuma.
--
-- Pos-migration precisa:
--   - lib/types.ts: adicionar user_id: string | null em interface Freelancer.
--   - Fluxo de convite via server action em app/(app)/freelancers/[id]/.

BEGIN;

ALTER TABLE public.freelancers
  ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.freelancers.user_id IS
  'Vinculo opcional com auth.users. Preenchido quando o freela recebe convite '
  'de acesso ao ERP. Uma pessoa = um registro de freelancer = um usuario.';

CREATE UNIQUE INDEX IF NOT EXISTS uniq_freelancers_user_id
  ON public.freelancers (user_id)
  WHERE user_id IS NOT NULL;

-- Self-select: freela logado le o proprio cadastro, independente de role no
-- tenant_members. Sem isso, o freela nao conseguiria carregar o proprio perfil
-- quando ativar a conta.
DROP POLICY IF EXISTS freelancers_select_proprio ON public.freelancers;
CREATE POLICY freelancers_select_proprio
  ON public.freelancers
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

COMMIT;
