-- Rastreia o id de mensagem retornado pelo Resend quando o email de
-- proposta é enviado. Serve pra conseguir investigar no painel do Resend
-- quando um candidato reclama que "nao recebeu" — sem o id, so o Resend
-- sabe o que aconteceu com aquele email especifico.
--
-- Campo opcional e aditivo. Contratacoes criadas antes do envio automatico
-- continuam com NULL. Reenvio (renovar link) sobrescreve com o id mais
-- recente — o historico completo vive no painel do Resend, aqui so o
-- ponteiro mais recente importa.

ALTER TABLE public.contratacoes
  ADD COLUMN IF NOT EXISTS email_proposta_message_id text;

COMMENT ON COLUMN public.contratacoes.email_proposta_message_id IS
  'Message ID retornado pelo Resend no envio/reenvio da proposta. Usado pra rastreamento quando candidato reclama que nao recebeu.';
