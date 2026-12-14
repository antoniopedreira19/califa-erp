-- A retenção na fonte na folha nasceu como "decisão 310", número que outra
-- frente já tinha usado no main no mesmo dia (o saldo da conta inteira na
-- conciliação). Vira a decisão 311: só os comentários das colunas mudam.
comment on column public.colaboradores.regime_tributario is
  'Decisão 311: o regime do CNPJ do PJ pela consulta na Receita (normal = Lucro Presumido ou Real, simples, mei). Define o que a aprovação da folha pode reter.';
comment on column public.colaboradores.regime_consultado_em is
  'Decisão 311: o dia da consulta do CNPJ na Receita que gravou o regime.';
comment on column public.baixas_retencoes.motivo is
  'Decisão 311: o porquê da retenção sem destrinchar (NAO_DESTRINCHADO) registrada na baixa da folha.';
