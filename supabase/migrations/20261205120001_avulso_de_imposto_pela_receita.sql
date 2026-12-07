-- Decisão 277 §12 (05/12/2026): o lançamento avulso de imposto é a porta
-- única para a guia que a Apuração não calcula.
--
-- A "Guia da contabilidade" da Apuração saiu (o Tiago preferiu o padrão do
-- sistema: o botão "Lançamento avulso" de Impostos a Pagar, como em Contas a
-- Pagar e Contas a Receber). O avulso ganhou o que só ela tinha: o rateio do
-- sistema nos impostos sobre a receita (ISS, PIS, COFINS, IRPJ e CSLL, pela
-- receita de cada regional no período, "TDs (REC)"; montado no servidor por
-- `lib/fiscal/avulso-de-imposto.ts`), o IOF do mútuo e a trava da guia que a
-- Apuração já calcula.
--
-- Aqui só a marca: o gatilho que liga `rateio_pela_receita` passa a valer
-- também para o avulso desses cinco impostos (o servidor sempre os rateia
-- pela receita). Antes, só a origem apuração/diferença e a guia da
-- contabilidade — que nem chegava a ser marcada: ela nascia pelo
-- `criar_imposto_avulso` e só depois recebia `da_contabilidade`, e o gatilho
-- é de INSERT. As 16 guias da contabilidade já lançadas têm o rateio antigo
-- (por empresa gerencial) e continuam sem a marca, como devem.
--
-- Mudança de comportamento só para linhas novas; nenhum dado muda.

create or replace function public._imposto_rateio_pela_receita()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.tributo in ('ISS', 'PIS', 'COFINS', 'IRPJ', 'CSLL')
     and (new.origem in ('apuracao', 'diferenca', 'avulso') or coalesce(new.da_contabilidade, false)) then
    new.rateio_pela_receita := true;
  end if;
  return new;
end;
$$;
