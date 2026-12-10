-- Baixa em lote de 192 parcelas de PP em Contas a Pagar, pelo planilhão
-- realizado até 09/12/2026.
--
-- Origem: a planilha de conciliação "Sistema x Planilhão" (export do sistema
-- de 10/12/2026 10:23). Entram só as linhas com Confiança = "Seguro" (chave
-- PP + valor + empresa, ou NF + valor + empresa + fornecedor), conferidas
-- contra o banco em 10/12/2026. Das 224 linhas "Seguro", ficaram de fora 32:
--   - 10 já baixadas depois do export;
--   - 3 com o valor do planilhão já lançado como baixa parcial
--     (PP-01228, PP-01496, PP-01903);
--   - 2 com diferença de R$ 0,01 (PP-01132, PP-00236);
--   - 17 numa remessa CNAB ainda sem retorno (sequencial 44).
--
-- Regras aprovadas pelo Gustavo (10/12/2026):
--   - conta: California Santander;
--   - data: a do planilhão (coluna "PLAN · Data");
--   - valor: o do planilhão, igual ao da parcela (trava abaixo);
--   - centro de custo: Custo Operacional · Geral (provisório), o mesmo das
--     baixas de PP feitas até hoje;
--   - forma: boleto se a parcela tem código de barras, senão PIX;
--   - em nome do Gustavo (administrador), como na 20261126100002.
--
-- Pela função da tela (baixar_parcela_pp), que trava parcela já paga, PP
-- não aprovada e valor acima do que falta, e grava a mesma auditoria da
-- Server Action (pedido_compra.parcela_paga). A trava daqui pula a linha
-- que mudou desde a conferência (paga, com qualquer lançamento, ou com
-- valor diferente): as baixas manuais do Financeiro seguem em paralelo.
--
-- Aditiva no sentido do fluxo: só leva parcelas de "a pagar" a "paga", com
-- lançamento e auditoria. Desfaz-se pelo cancelamento da baixa na tela.

do $$
declare
  c_usuario  constant uuid := '1545b5db-fefc-48d8-b906-41f18268cb08';
  c_tenant   constant uuid := 'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c';
  c_conta    constant uuid := '18f505b2-81ad-4076-83d7-6a020b6f79ae';
  c_tipo     constant uuid := 'cbf3f38a-aa15-467e-9877-3082d3fc705a';
  c_subtipo  constant uuid := 'b5662bb7-eefc-4849-897b-d6d59745f52a';
  r          record;
  v_forma    forma_pagamento;
  v_lanc     uuid;
  v_feitas   integer := 0;
  v_puladas  text[] := '{}';
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', c_usuario, 'role', 'authenticated')::text, true);

  for r in
    select s.cid, s.parcela_id, s.valor_plan, s.data_plan,
           pa.numero, pa.valor, pa.pago_em, pa.codigo_barras, pa.fatura_cartao_id, pa.tenant_id,
           pc.id as pp_id, pc.codigo, pc.status, pc.job_id,
           (select count(*) from public.lancamentos_financeiros lf
             where lf.pedido_compra_parcela_id = pa.id) as n_lanc
      from (values
        ('C01367', 'abfc230e-3663-4006-8497-8c1c9e0a7811'::uuid, 2792::numeric, '2026-11-13'::date),
        ('C01373', '84b2084e-1356-4ddf-ab13-50a92d588cea'::uuid, 1800::numeric, '2026-12-02'::date),
        ('C01374', '3563ac3c-2b41-4fba-82d2-84fdbec17fa4'::uuid, 750::numeric, '2026-12-04'::date),
        ('C01375', '0e1da911-00f2-4443-aa3a-9bacd2f5cc02'::uuid, 750::numeric, '2026-12-04'::date),
        ('C01376', 'c5add82f-41ea-4f88-9707-6dc15f580cdf'::uuid, 690::numeric, '2026-12-04'::date),
        ('C01377', 'fc1c1c15-a536-4c77-8514-b98d3c04abda'::uuid, 320.6::numeric, '2026-12-04'::date),
        ('C01378', '325cccac-5d45-4315-b70f-91c5c8559800'::uuid, 10000::numeric, '2026-12-08'::date),
        ('C01379', '0f198150-2d60-4ed6-86e5-675143c826e5'::uuid, 150::numeric, '2026-12-08'::date),
        ('C01380', '395a43ad-f47d-44f0-948c-3039f06d8f6b'::uuid, 349::numeric, '2026-12-08'::date),
        ('C01381', '719ce63e-0350-4210-bb74-bae407ad8674'::uuid, 1200::numeric, '2026-12-08'::date),
        ('C01382', 'defa2042-bed7-4f10-a663-398f1326cbef'::uuid, 1750::numeric, '2026-12-08'::date),
        ('C01383', '91d303b1-07ec-4be3-9ed7-9452d5555461'::uuid, 1250::numeric, '2026-12-08'::date),
        ('C01384', '2c3037af-156d-48b3-9c17-55f6961f0259'::uuid, 13000::numeric, '2026-12-08'::date),
        ('C01385', '360a3c8a-e4d4-4fca-9bed-74a99d7e1ff5'::uuid, 13000::numeric, '2026-12-08'::date),
        ('C01386', '9edc23a9-336a-42d6-9da3-6ed5f960c82f'::uuid, 9000::numeric, '2026-12-08'::date),
        ('C01387', 'ffaa56bf-69c7-4a68-ac40-2a9848afc152'::uuid, 3300::numeric, '2026-12-08'::date),
        ('C01388', 'a8743450-b31e-4ee9-98e0-04ee99c9b482'::uuid, 650::numeric, '2026-12-08'::date),
        ('C01389', '76cd6942-e82f-49df-8cc1-d0df9b471486'::uuid, 4000::numeric, '2026-12-08'::date),
        ('C01390', '6dafce7c-e82f-4759-8b12-c3b322250a0c'::uuid, 700::numeric, '2026-12-08'::date),
        ('C01391', '81f0d38a-bfb0-4de0-89ab-a40a7e80ae29'::uuid, 500::numeric, '2026-12-08'::date),
        ('C01392', '8ecb9361-d206-488f-abf7-4edc0a02f338'::uuid, 1000::numeric, '2026-12-08'::date),
        ('C01393', 'f02d0156-9ae5-4b46-9284-96a8c69bd7b9'::uuid, 4800::numeric, '2026-12-08'::date),
        ('C01394', '7894d597-e58c-4f23-898b-69f09c57385d'::uuid, 15400::numeric, '2026-12-08'::date),
        ('C01395', 'd8accc4a-596c-4d43-8c14-74b0d763030f'::uuid, 1120::numeric, '2026-12-08'::date),
        ('C01396', 'e9d4cb79-07a8-4f12-9ac4-c446837ca75f'::uuid, 860::numeric, '2026-12-08'::date),
        ('C01397', '912839eb-3301-4fab-bbd2-66dfee33ba45'::uuid, 2000::numeric, '2026-12-08'::date),
        ('C01399', 'adf8d8c8-37d5-46bb-a4a0-8f5460d2042b'::uuid, 850::numeric, '2026-12-08'::date),
        ('C01400', '71ebaaee-0e29-4f02-b027-1f8b5aaf25c9'::uuid, 3000::numeric, '2026-12-08'::date),
        ('C01401', '9b9161fc-31ab-4963-abe8-579381a17ea8'::uuid, 600::numeric, '2026-12-08'::date),
        ('C01402', '2e065a48-66ca-4286-be07-c64e029da973'::uuid, 600::numeric, '2026-12-08'::date),
        ('C01403', '77a28869-85b7-489c-ab4c-3db7a0708deb'::uuid, 900::numeric, '2026-12-08'::date),
        ('C01404', '60c0acf8-b6e3-4655-a4d2-29ad0eafe7ac'::uuid, 1000::numeric, '2026-12-08'::date),
        ('C01405', 'fc8900bf-ff7a-441c-a0b7-a6fd22ad7535'::uuid, 2800::numeric, '2026-12-08'::date),
        ('C01406', '23a62e66-ccbe-4c32-97fd-d530841c5660'::uuid, 2800::numeric, '2026-12-08'::date),
        ('C01407', '94ba6b38-22c1-49a3-a7c3-a1c4bbb02af2'::uuid, 3900::numeric, '2026-12-08'::date),
        ('C01408', 'c54b060f-72ec-48f7-8ce2-2d66291e2fc1'::uuid, 4150::numeric, '2026-12-08'::date),
        ('C01409', '2fdc72ad-b2d9-4a8b-a49a-829d024320d6'::uuid, 900::numeric, '2026-12-08'::date),
        ('C01410', '1529bdc6-24cb-41cc-87b2-c9aa5bc6c7a7'::uuid, 700::numeric, '2026-12-08'::date),
        ('C01411', 'b13e7883-1fab-4a95-8a27-4eab6d9777c7'::uuid, 400::numeric, '2026-12-08'::date),
        ('C01412', '33d7dcf7-8869-4fc1-a57f-574d7459965c'::uuid, 300::numeric, '2026-12-08'::date),
        ('C01413', '36dce05d-678b-474c-a604-4f66e3fc0493'::uuid, 3000::numeric, '2026-12-08'::date),
        ('C01414', 'e4fd4121-986b-4ba6-bab8-74d42e783aa9'::uuid, 8379::numeric, '2026-12-08'::date),
        ('C01415', '551e7544-b767-45b5-a4de-e90bdab4a92a'::uuid, 3000::numeric, '2026-12-08'::date),
        ('C01416', 'b5c643a5-f67d-48e4-91aa-8b6e1b810991'::uuid, 3500::numeric, '2026-12-08'::date),
        ('C01417', 'cad0e9da-2cbf-4c9e-a1ca-df79e59c6af8'::uuid, 1500::numeric, '2026-12-08'::date),
        ('C01418', '6eea3933-e26d-49d2-8ee1-7db9f320c6e8'::uuid, 2000::numeric, '2026-12-08'::date),
        ('C01419', 'e5806e47-f3e1-4a67-8f41-16b3d4f7852b'::uuid, 2500::numeric, '2026-12-08'::date),
        ('C01420', 'fbe749da-0cfb-421b-97e2-adefba74b7c3'::uuid, 3000::numeric, '2026-12-08'::date),
        ('C01421', '0dd57944-ac97-4db0-a75f-faa42498603e'::uuid, 6000::numeric, '2026-12-08'::date),
        ('C01422', '71901f16-e47c-4dc3-a875-e3f68a7567a3'::uuid, 1200::numeric, '2026-12-08'::date),
        ('C01423', 'f2a6d518-a4c5-45a9-b57c-a9b49633007b'::uuid, 3500::numeric, '2026-12-08'::date),
        ('C01424', 'cdae6867-868b-41e4-99dd-e5ca9bdf50d8'::uuid, 1600::numeric, '2026-12-08'::date),
        ('C01425', '5d954c83-9f35-4d6d-b128-958b9c2b501c'::uuid, 10000::numeric, '2026-12-08'::date),
        ('C01426', 'f44ab79a-00e7-4a94-893d-e10b93505b5c'::uuid, 8250::numeric, '2026-12-08'::date),
        ('C01427', '4439d7de-9aef-44b1-a2e4-1312dfa3f01c'::uuid, 1520::numeric, '2026-12-08'::date),
        ('C01428', '6ea4c5fd-3f65-4d8e-aa97-d98ffce7d1a8'::uuid, 3110::numeric, '2026-12-08'::date),
        ('C01429', '9ebfa2b4-ca3c-4480-97fd-519f58f49675'::uuid, 700::numeric, '2026-12-08'::date),
        ('C01430', '1f557d64-7612-4be1-b8d2-734a87aa4270'::uuid, 1500::numeric, '2026-12-08'::date),
        ('C01431', '8c60b497-d675-4dbc-afd3-4baed31bb972'::uuid, 1430::numeric, '2026-12-08'::date),
        ('C01432', '5cffce8e-83af-43a7-89eb-fe80d2450f21'::uuid, 2000::numeric, '2026-12-08'::date),
        ('C01433', 'd84d63d9-f1e3-4b2d-b4c3-d8b732dc479c'::uuid, 350::numeric, '2026-12-08'::date),
        ('C01434', '45c193e8-6f5b-4f3f-8bb8-5d971228a305'::uuid, 350::numeric, '2026-12-08'::date),
        ('C01435', 'b5fe2f7c-64c9-4218-967b-4c4cbb0a7d75'::uuid, 5000::numeric, '2026-12-08'::date),
        ('C01436', '23a6cc4f-23fb-4e5f-9534-156cd6848117'::uuid, 350::numeric, '2026-12-08'::date),
        ('C01437', '7488de92-021a-4c5c-9f43-2071c09eb696'::uuid, 5000::numeric, '2026-12-08'::date),
        ('C01438', '8a15d3e0-e660-4726-9d64-1e09aa12298b'::uuid, 4000::numeric, '2026-12-08'::date),
        ('C01439', '176081ae-0629-4ed5-b300-5c56407c55b0'::uuid, 1750::numeric, '2026-12-08'::date),
        ('C01440', '3bd62b46-9a56-4691-a850-21febfcdcf6e'::uuid, 1400::numeric, '2026-12-08'::date),
        ('C01441', '6f527aed-a483-4c09-8b8c-f0f0a8d0f767'::uuid, 1800::numeric, '2026-12-08'::date),
        ('C01442', '6cb81bb5-ac5b-48f0-8795-ba1367d7ac62'::uuid, 200::numeric, '2026-12-08'::date),
        ('C01443', '40ace7d7-715e-4acf-9a9f-a166eeac53ab'::uuid, 2600::numeric, '2026-12-08'::date),
        ('C01444', 'a811de55-1703-4cc6-9fc9-062ec1a62626'::uuid, 3647.06::numeric, '2026-12-08'::date),
        ('C01445', '1979b8eb-56f7-41a7-85d5-cc68c85ef276'::uuid, 350::numeric, '2026-12-08'::date),
        ('C01447', '3bb19ce2-4fdb-499d-b79e-d470ef9dd5d3'::uuid, 7000::numeric, '2026-12-08'::date),
        ('C01448', '88cc3e92-03e5-41fe-b194-c23b20dfb590'::uuid, 8000::numeric, '2026-12-08'::date),
        ('C01449', '189a9e0d-6ad7-4f20-8eb3-e95e246ab29d'::uuid, 4000::numeric, '2026-12-08'::date),
        ('C01450', '839e039c-5905-4b99-9d01-506d6a453f34'::uuid, 3150::numeric, '2026-12-08'::date),
        ('C01451', '92f3d1cd-0915-49ba-abf6-c89e606648c6'::uuid, 2100::numeric, '2026-12-08'::date),
        ('C01452', '2473599b-879d-4ddd-9ffe-dfca148834c4'::uuid, 5600::numeric, '2026-12-08'::date),
        ('C01453', '31da51e3-7ab4-4f16-b5f0-16213ec17a77'::uuid, 4200::numeric, '2026-12-08'::date),
        ('C01454', 'a24556da-7e90-4cde-95a9-f770c05c2294'::uuid, 6000::numeric, '2026-12-08'::date),
        ('C01455', '45f885c1-ea0a-4b26-931f-b7fb1ada1aed'::uuid, 6000::numeric, '2026-12-08'::date),
        ('C01456', '4133145b-40a3-4069-9005-33fb89c49fba'::uuid, 5500::numeric, '2026-12-08'::date),
        ('C01457', '600adfc3-c527-4ef7-97b4-79413f4a791a'::uuid, 9000::numeric, '2026-12-08'::date),
        ('C01458', 'c07b149f-5f44-4a1a-a462-51af5a1b6cfe'::uuid, 14000::numeric, '2026-12-08'::date),
        ('C01459', 'ba9c0d9d-cc5e-4a4d-883e-5e38d37ff594'::uuid, 15000::numeric, '2026-12-08'::date),
        ('C01460', '4e5af110-0311-495a-a522-c2289de203fa'::uuid, 5000::numeric, '2026-12-08'::date),
        ('C01461', 'd29ead4e-6d68-4f7c-bfaa-7c2837cdfc24'::uuid, 5000::numeric, '2026-12-08'::date),
        ('C01462', 'b45807c3-15bc-4f4d-9ba1-a616b8a3c845'::uuid, 1950::numeric, '2026-12-08'::date),
        ('C01463', '2dee0f0b-268d-41b0-b974-b5de2dfe4447'::uuid, 400::numeric, '2026-12-08'::date),
        ('C01464', '162a750b-9255-4095-b949-ff59fbf9b2d6'::uuid, 450::numeric, '2026-12-08'::date),
        ('C01465', '8ebb5c29-c87c-43a5-8888-f280d9805237'::uuid, 6500::numeric, '2026-12-08'::date),
        ('C01466', '2c2d881a-5d26-4993-aa82-5e992946e10d'::uuid, 816.5::numeric, '2026-12-08'::date),
        ('C01467', '7226d6f8-3a04-470f-a8db-85bb17a71d62'::uuid, 200::numeric, '2026-12-08'::date),
        ('C01468', '346a84e6-9034-494d-b958-cc87804ab95f'::uuid, 6000::numeric, '2026-12-08'::date),
        ('C01469', 'caf930c4-0725-4d44-b5be-135f3874ca53'::uuid, 684.21::numeric, '2026-12-08'::date),
        ('C01470', 'b55dcf4f-1741-4830-ae7c-7aa847cd609f'::uuid, 1956::numeric, '2026-12-08'::date),
        ('C01471', '9e87fdab-b6d9-44f6-af56-618331eeb8ad'::uuid, 2000::numeric, '2026-12-08'::date),
        ('C01472', '46f52073-bd75-4c6e-8fec-5664547955a1'::uuid, 658::numeric, '2026-12-08'::date),
        ('C01473', '24d36685-2380-4148-afc5-b4069f7432b3'::uuid, 8549.29::numeric, '2026-12-08'::date),
        ('C01474', '22564b69-734d-4086-b41f-968bc7f23684'::uuid, 19000::numeric, '2026-12-08'::date),
        ('C01475', '7629c047-1f82-4152-8d28-3e0a145bbcda'::uuid, 64::numeric, '2026-12-08'::date),
        ('C01476', 'c2622a64-c932-4972-8496-713c20ccb2ee'::uuid, 1200::numeric, '2026-12-08'::date),
        ('C01477', 'cf7f97b7-f9a1-4257-8df9-d5f8733a2ebf'::uuid, 9500::numeric, '2026-12-08'::date),
        ('C01478', 'aca0aa93-60f9-4b92-be8c-2748810dde6f'::uuid, 6500::numeric, '2026-12-08'::date),
        ('C01479', '5777c0a7-81e8-413d-978f-f31dd940bffe'::uuid, 11000::numeric, '2026-12-08'::date),
        ('C01480', 'cc91921e-47e9-47d7-a275-07d70f80fc55'::uuid, 29800::numeric, '2026-12-08'::date),
        ('C01481', 'aa85e0fa-6532-49da-a813-f10e686f3ad8'::uuid, 250::numeric, '2026-12-08'::date),
        ('C01482', 'f324bf72-c190-43a1-b897-1d7dfed7b9a0'::uuid, 1500::numeric, '2026-12-08'::date),
        ('C01484', '37a97bcd-4317-4f79-8164-192e3d83536a'::uuid, 20000::numeric, '2026-12-08'::date),
        ('C01485', 'e6b0f934-55c2-471e-b09e-238740d966f2'::uuid, 3000::numeric, '2026-12-08'::date),
        ('C01486', 'c0b6279a-b062-4e10-8164-7b93863e3977'::uuid, 650::numeric, '2026-12-08'::date),
        ('C01487', 'e1dd1ef2-659d-434c-b612-d121e62baec7'::uuid, 8000::numeric, '2026-12-08'::date),
        ('C01488', '921f3f50-6e00-4a78-8f4d-336605b84633'::uuid, 2863::numeric, '2026-12-08'::date),
        ('C01489', 'd728c25e-153b-4d19-82e1-eedf3cffcfb7'::uuid, 1798.1::numeric, '2026-12-08'::date),
        ('C01490', '44f06e73-275d-40ab-8a7e-8d7566891129'::uuid, 7408::numeric, '2026-12-08'::date),
        ('C01491', 'f03d7cb1-5d25-48a9-849d-84fcc3a9434b'::uuid, 2575::numeric, '2026-12-08'::date),
        ('C01492', 'a3ace3ad-8489-490c-92ea-40c7d9810b5f'::uuid, 70000::numeric, '2026-12-08'::date),
        ('C01493', '4502143f-d77f-4b5f-9d36-38abf92c0c37'::uuid, 12000::numeric, '2026-12-08'::date),
        ('C01494', '0308161d-cdfc-4884-9c42-b0e03f5efa3d'::uuid, 7471.97::numeric, '2026-12-08'::date),
        ('C01495', 'a8934bfe-7d3f-4938-8dd9-7cc57fcf34c6'::uuid, 3000::numeric, '2026-12-08'::date),
        ('C01496', 'f13487d4-994b-4093-82da-3be986134146'::uuid, 4500::numeric, '2026-12-08'::date),
        ('C01498', '8e01f9eb-2133-4ec0-aa6f-b4a0125f21ca'::uuid, 350::numeric, '2026-12-08'::date),
        ('C01499', '0cae3350-71d7-4379-aa2a-59ff47d13aa9'::uuid, 1800::numeric, '2026-12-08'::date),
        ('C01500', '6ad38c12-7c87-4829-84da-64cd2d84a06e'::uuid, 2750::numeric, '2026-12-08'::date),
        ('C01501', '4cdbaa62-b07f-4848-8492-9d62a2b8cb50'::uuid, 2100::numeric, '2026-12-08'::date),
        ('C01502', 'aa00e552-2b74-48b0-aeb3-7549609ae8a1'::uuid, 830::numeric, '2026-12-08'::date),
        ('C01503', '3cdf9399-6a6b-4a06-a7f4-09de578c42f8'::uuid, 120::numeric, '2026-12-08'::date),
        ('C01505', '3ae8abee-8cc9-407e-a3e4-f3e5e82ff9f1'::uuid, 320::numeric, '2026-12-08'::date),
        ('C01506', '335b4f7e-1fe3-468a-a4e8-6ffc5ea70861'::uuid, 350::numeric, '2026-12-08'::date),
        ('C01507', 'c0ce6af2-24fe-4db8-9e8a-ee20840d0a87'::uuid, 2500::numeric, '2026-12-08'::date),
        ('C01508', '8e0df3c1-d258-4e6d-898a-d2d19fe7c64f'::uuid, 500::numeric, '2026-12-08'::date),
        ('C01509', 'e8b5aa92-d47a-4434-ae36-977b0180570a'::uuid, 2000::numeric, '2026-12-08'::date),
        ('C01510', '9d0c647d-3700-4055-a6ee-8f1fa88fcca7'::uuid, 1100::numeric, '2026-12-08'::date),
        ('C01511', '8b0c41dc-7ff8-4da7-b535-1e4a444c63e2'::uuid, 650::numeric, '2026-12-08'::date),
        ('C01512', '45961150-f5a0-4154-80f5-2fd6d8e5f739'::uuid, 650::numeric, '2026-12-08'::date),
        ('C01513', '94a8fb69-0c70-4bfb-9b83-d02d5b276f0a'::uuid, 350::numeric, '2026-12-08'::date),
        ('C01514', 'ea5861de-6f65-4ab7-bcd7-f54d34dcf109'::uuid, 600::numeric, '2026-12-08'::date),
        ('C01515', '9ff6a9cf-c2e2-4419-949b-7913be1e1375'::uuid, 300::numeric, '2026-12-08'::date),
        ('C01516', 'ac6a241d-2a31-4e6e-89cf-c0c04ebc489e'::uuid, 600::numeric, '2026-12-08'::date),
        ('C01517', '5026d37a-c46c-43bc-b0cf-a9fca672bc59'::uuid, 2500::numeric, '2026-12-08'::date),
        ('C01518', '8dc2ab33-4678-43e0-8e3f-fdeac918a95c'::uuid, 600::numeric, '2026-12-08'::date),
        ('C01519', '7c6aaf12-5031-4aa4-b998-84670f10024c'::uuid, 960::numeric, '2026-12-08'::date),
        ('C01520', '12e36a85-0f24-44f8-b4d4-514edb7a496f'::uuid, 1600::numeric, '2026-12-08'::date),
        ('C01521', '375f530a-fe19-47a6-af3e-eb01347054a2'::uuid, 5000::numeric, '2026-12-08'::date),
        ('C01522', 'eb514722-d001-4c6a-95db-7c3a03b984a7'::uuid, 5000::numeric, '2026-12-08'::date),
        ('C01523', '4d4e9bef-eb2d-4c42-83b8-23430ed8e1b1'::uuid, 4950::numeric, '2026-12-08'::date),
        ('C01524', '10d97a7d-47d2-489d-bcc3-a03e85259a36'::uuid, 630::numeric, '2026-12-08'::date),
        ('C01525', 'a0c3c4de-659a-42c1-8aa8-7c8b301ef78b'::uuid, 1030::numeric, '2026-12-08'::date),
        ('C01526', '7aa6f490-e49d-4a84-afa4-4a7ead81979f'::uuid, 4000::numeric, '2026-12-08'::date),
        ('C01527', '14ebe1db-ebff-4274-8fbe-119faed7ed32'::uuid, 205::numeric, '2026-12-08'::date),
        ('C01529', '6ecb5262-c6c6-4633-b7eb-82398488f770'::uuid, 650::numeric, '2026-12-08'::date),
        ('C01530', 'e9dbebcf-c8d6-41b4-bfcf-35de35b3fe9f'::uuid, 650::numeric, '2026-12-08'::date),
        ('C01531', 'd29ba002-135c-4680-badc-65af7b000432'::uuid, 800::numeric, '2026-12-08'::date),
        ('C01532', 'f53ab976-74bb-41b3-80b5-d08e8d49c058'::uuid, 5500::numeric, '2026-12-08'::date),
        ('C01533', '4aeba9f8-834e-4172-9e5a-67748c3be917'::uuid, 3600::numeric, '2026-12-08'::date),
        ('C01534', 'd03f2267-82ae-42fc-a28f-13e5fd64b479'::uuid, 5000::numeric, '2026-12-08'::date),
        ('C01535', 'e45ead84-b50a-4f23-84a9-284f76dcda6f'::uuid, 19386.9::numeric, '2026-12-08'::date),
        ('C01536', '20efb9f9-d72c-492e-9905-e1457403bbdb'::uuid, 2000::numeric, '2026-12-08'::date),
        ('C01537', '8f0f5245-2d7f-4605-b63a-ddb2eb919e21'::uuid, 2000::numeric, '2026-12-08'::date),
        ('C01538', '2c49bce6-d93e-4db4-a8c2-a8a95aa6267b'::uuid, 1000::numeric, '2026-12-08'::date),
        ('C01539', '3f290d59-13b8-4662-8624-e9749a70c424'::uuid, 2000::numeric, '2026-12-08'::date),
        ('C01540', 'e947e930-bfda-466c-8893-d707cf783d7d'::uuid, 1500::numeric, '2026-12-08'::date),
        ('C01541', '3f8ed02c-3981-4a72-a4c1-51032c853cc8'::uuid, 2500::numeric, '2026-12-08'::date),
        ('C01542', 'a65b0646-75b5-480f-956e-6809ed9dc7f1'::uuid, 500::numeric, '2026-12-08'::date),
        ('C01543', '4b2e0f00-5a46-4c2e-9b17-9e00d9b8cb54'::uuid, 5750::numeric, '2026-12-08'::date),
        ('C01544', '7eaed948-6662-4a6e-8b24-fbb7ca5b8dd2'::uuid, 4000::numeric, '2026-12-08'::date),
        ('C01545', '2e36b7fb-2f0d-48ab-98ef-5d85069b6ce3'::uuid, 1750::numeric, '2026-12-08'::date),
        ('C01546', 'b00b30f1-f715-4095-9f01-5ced2142bff6'::uuid, 1750::numeric, '2026-12-08'::date),
        ('C01547', 'd93d8d21-dc72-4ac0-81a5-77a6584113d3'::uuid, 4200::numeric, '2026-12-08'::date),
        ('C01548', 'e05d9f68-9bdf-42f3-a6b2-4be314b702df'::uuid, 7500::numeric, '2026-12-08'::date),
        ('C01549', '1adec451-aada-42e3-ab82-79f7c02d5320'::uuid, 2650::numeric, '2026-12-08'::date),
        ('C01550', '098a3bb7-319c-401d-9718-fd6c37257d24'::uuid, 700::numeric, '2026-12-08'::date),
        ('C01551', '8f9f8b4c-58da-49ff-b442-18c471d04c01'::uuid, 660::numeric, '2026-12-08'::date),
        ('C01552', '5fa5e619-ab16-4f49-bc88-2525d28ad3cc'::uuid, 750::numeric, '2026-12-08'::date),
        ('C01553', '060045c8-7b8b-4e8f-afce-6cfd3c7f1c06'::uuid, 2130::numeric, '2026-12-08'::date),
        ('C01554', '490ee92c-bc31-4333-ba61-5a3a64dc2e7d'::uuid, 3200::numeric, '2026-12-08'::date),
        ('C01555', '94e5852a-2996-4bbe-8a63-7cf9d3c78e75'::uuid, 500::numeric, '2026-12-08'::date),
        ('C01556', '7128f9be-912b-4122-866d-7ce4ce18b4eb'::uuid, 700::numeric, '2026-12-08'::date),
        ('C01557', '378813c6-ce2e-4a31-85aa-142a881260a2'::uuid, 5000::numeric, '2026-12-08'::date),
        ('C01558', '4436377e-eb7f-4668-8e1a-ad3dfdfe5900'::uuid, 15000::numeric, '2026-12-08'::date),
        ('C01559', '31dcf6d2-b434-4bdd-a6ea-196193048b43'::uuid, 32100::numeric, '2026-12-08'::date),
        ('C01560', 'fc51a267-7beb-452c-a41d-f9e802db8bcf'::uuid, 299.98::numeric, '2026-12-08'::date),
        ('C01561', '76506270-68d9-4fe0-8ae8-9f3eaafc4fbd'::uuid, 148.27::numeric, '2026-12-08'::date),
        ('C01562', 'c63696b0-07b3-4266-a0ae-997cd9ee6845'::uuid, 49.39::numeric, '2026-12-08'::date),
        ('C01563', '444678a0-edcc-43d0-b598-f11ae084d9bd'::uuid, 49.93::numeric, '2026-12-08'::date),
        ('C01564', '2dcd3384-f4be-4bd4-bbf2-5d6e3ba81b5e'::uuid, 2411.21::numeric, '2026-12-09'::date),
        ('C01570', '711707c7-e5b1-4c7e-91db-5fc5a0c0731c'::uuid, 4500::numeric, '2026-12-09'::date),
        ('C01577', '6c472e83-8875-4f3c-ac2f-874d21e3967e'::uuid, 4000::numeric, '2026-12-09'::date),
        ('C01578', '31d35169-1e0d-4519-9a74-a9dda521bd87'::uuid, 500::numeric, '2026-12-09'::date),
        ('C01582', '01631c23-d626-4980-b6c0-dcea3b337d01'::uuid, 6000::numeric, '2026-12-09'::date),
        ('C01583', 'c5930611-5135-467b-a4c3-ddbda05f09be'::uuid, 26500::numeric, '2026-12-09'::date)
      ) as s(cid, parcela_id, valor_plan, data_plan)
      left join public.pedidos_compra_parcelas pa on pa.id = s.parcela_id
      left join public.pedidos_compra pc on pc.id = pa.pedido_compra_id
     order by s.cid
  loop
    -- Trava: só baixa o que segue exatamente como na conferência.
    if r.pp_id is null or r.tenant_id <> c_tenant or r.status <> 'aprovada'
       or r.pago_em is not null or r.fatura_cartao_id is not null or r.n_lanc > 0
       or abs(r.valor - r.valor_plan) >= 0.005 then
      v_puladas := v_puladas || r.cid;
      continue;
    end if;

    v_forma := case when r.codigo_barras is not null then 'boleto' else 'pix' end;

    v_lanc := public.baixar_parcela_pp(
      r.parcela_id, r.data_plan, c_conta, c_tipo, c_subtipo,
      v_forma, null, r.valor_plan, '[]'::jsonb, 0, null
    );

    perform public.log_audit_event(
      'pedido_compra.parcela_paga', c_tenant, 'pedido_compra', r.pp_id::text,
      jsonb_build_object(
        'pp_codigo', r.codigo, 'parcela_id', r.parcela_id, 'parcela_numero', r.numero,
        'valor', r.valor, 'valor_baixa', r.valor_plan, 'retencoes', '[]'::jsonb,
        'juros', 0, 'fatura_competencia', null, 'pago_em', r.data_plan,
        'job_id', r.job_id, 'conta_bancaria_id', c_conta, 'lancamento_id', v_lanc,
        'forma_pagamento', v_forma, 'cartao_credito_id', null,
        'lote', 'planilhao_ate_20261209', 'conciliacao_id', r.cid
      )
    );
    v_feitas := v_feitas + 1;
  end loop;

  raise notice 'Baixas feitas: %. Puladas: %', v_feitas, v_puladas;
end;
$$;
