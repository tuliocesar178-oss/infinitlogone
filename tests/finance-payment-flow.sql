-- Run against Lovable Cloud. Everything happens inside one block that always ends
-- with an exception, so no payment, event, file or notification persists. Success is
-- the message "TEST_OK"; any other message is a failed assertion.
DO $$
DECLARE
  v_pay uuid; v_order uuid; v_driver uuid; v_fin uuid; v_adm uuid; v_cli uuid;
  v_res jsonb; v_row jsonb; v_msg text; v_path text; v_net numeric; v_has_file boolean := false;
BEGIN
  SELECT p.id, p.order_id, p.driver_id INTO STRICT v_pay, v_order, v_driver FROM public.driver_payments p
    JOIN public.orders o ON o.id = p.order_id AND o.driver_id = p.driver_id
   WHERE p.status = 'aguardando_analise' ORDER BY p.created_at LIMIT 1;
  SELECT user_id INTO STRICT v_fin FROM public.user_roles u WHERE role = 'financeiro'
     AND NOT EXISTS (SELECT 1 FROM public.user_roles x WHERE x.user_id = u.user_id AND x.role IN ('admin','logistics')) LIMIT 1;
  SELECT user_id INTO STRICT v_adm FROM public.user_roles WHERE role = 'admin' LIMIT 1;
  SELECT user_id INTO STRICT v_cli FROM public.user_roles u WHERE role = 'client'
     AND NOT EXISTS (SELECT 1 FROM public.user_roles x WHERE x.user_id = u.user_id AND x.role <> 'client') LIMIT 1;
  UPDATE public.app_settings SET value = jsonb_build_object('enabled', false) WHERE key = 'temporary_completeness_mode' AND false;

  -- 6. Pay button rule: finance cannot pay before the operational approval.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_fin, 'role', 'authenticated')::text, true);
  BEGIN PERFORM public.register_driver_payment(v_pay, 10, now(), 'pix', 'REF-1'); RAISE EXCEPTION 'FAIL paid before approval';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%ainda não foi aprovado%' THEN RAISE EXCEPTION 'unexpected: %', SQLERRM; END IF; END;
  -- 13. Finance does not approve deliveries; driver and client reach nothing.
  BEGIN PERFORM public.review_delivery_for_payment(v_pay, 'approve'); RAISE EXCEPTION 'FAIL finance approved';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_driver, 'role', 'authenticated')::text, true);
  BEGIN PERFORM public.review_delivery_for_payment(v_pay, 'approve'); RAISE EXCEPTION 'FAIL driver approved';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.get_finance_payments(); RAISE EXCEPTION 'FAIL driver read finance';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.register_driver_payment(v_pay, 10, now(), 'pix', 'REF-1'); RAISE EXCEPTION 'FAIL driver paid';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_cli, 'role', 'authenticated')::text, true);
  BEGIN PERFORM public.get_finance_payments(); RAISE EXCEPTION 'FAIL client read finance';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.get_freight_timeline(v_order); RAISE EXCEPTION 'FAIL client read timeline';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- 2-3. Operations: start, request correction, required documents, approve.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_adm, 'role', 'authenticated')::text, true);
  v_res := public.get_delivery_reviews();
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_res) r WHERE r->>'id' = v_pay::text) THEN RAISE EXCEPTION 'FAIL delivery missing from review queue'; END IF;
  IF v_res::text LIKE '%pix_key%' THEN RAISE EXCEPTION 'FAIL review queue exposes bank data'; END IF;
  PERFORM public.review_delivery_for_payment(v_pay, 'start');
  BEGIN PERFORM public.review_delivery_for_payment(v_pay, 'reject', ''); RAISE EXCEPTION 'FAIL reject without reason';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%motivo%' THEN RAISE EXCEPTION 'unexpected: %', SQLERRM; END IF; END;
  PERFORM public.review_delivery_for_payment(v_pay, 'reject', 'Canhoto ilegível');
  IF (SELECT status FROM public.driver_payments WHERE id = v_pay) <> 'pendencia' THEN RAISE EXCEPTION 'FAIL not pending'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE user_id = v_driver AND type = 'delivery_correction' AND data->>'payment_id' = v_pay::text) THEN RAISE EXCEPTION 'FAIL driver not notified'; END IF;

  IF NOT public.test_mode_enabled() THEN
    DELETE FROM public.order_attachments WHERE order_id = v_order AND kind IN ('canhoto','foto_entrega');
    BEGIN PERFORM public.review_delivery_for_payment(v_pay, 'approve'); RAISE EXCEPTION 'FAIL approved without documents';
    EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%Documentos obrigatórios%' THEN RAISE EXCEPTION 'unexpected: %', SQLERRM; END IF; END;
  END IF;
  INSERT INTO public.order_attachments(order_id, kind, label, file_path, event_status) VALUES (v_order, 'canhoto', 'teste', v_order || '/teste.jpg', 'delivered');
  UPDATE public.deliveries SET receiver_name = 'Recebedor teste' WHERE order_id = v_order;
  IF NOT FOUND THEN INSERT INTO public.deliveries(order_id, receiver_name, delivered_at) VALUES (v_order, 'Recebedor teste', now()); END IF;
  v_res := public.review_delivery_for_payment(v_pay, 'approve');
  SELECT net_amount INTO v_net FROM public.driver_payments WHERE id = v_pay AND status = 'aprovado' AND approved_by = v_adm AND approved_at IS NOT NULL;
  IF v_net IS NULL OR v_net <= 0 THEN RAISE EXCEPTION 'FAIL approval not recorded'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE user_id = v_fin AND type = 'payment_ready') THEN RAISE EXCEPTION 'FAIL finance not notified'; END IF;
  BEGIN PERFORM public.review_delivery_for_payment(v_pay, 'approve'); RAISE EXCEPTION 'FAIL approved twice';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%já foi conferida%' THEN RAISE EXCEPTION 'unexpected: %', SQLERRM; END IF; END;

  -- 4-5. Finance sees the approved freight with the driver's data.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_fin, 'role', 'authenticated')::text, true);
  SELECT r INTO v_row FROM jsonb_array_elements(public.get_finance_payments()) r WHERE r->>'id' = v_pay::text;
  IF v_row IS NULL OR v_row->>'status' <> 'aprovado' OR v_row->>'driver_id' <> v_driver::text OR (v_row->>'net_amount')::numeric <> v_net
     OR NOT (v_row ? 'bank') OR v_row->>'approved_at' IS NULL THEN RAISE EXCEPTION 'FAIL finance row: %', v_row; END IF;
  IF v_row ? 'client_amount' OR v_row::text LIKE '%margin%' THEN RAISE EXCEPTION 'FAIL commercial value in finance row'; END IF;

  -- 7-8. Registering: value, receipt and reference are validated.
  BEGIN PERFORM public.register_driver_payment(v_pay, v_net - 1, now(), 'pix', 'REF-1', v_pay || '/x.pdf', 'application/pdf'); RAISE EXCEPTION 'FAIL partial accepted';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%parcial%' THEN RAISE EXCEPTION 'unexpected: %', SQLERRM; END IF; END;
  BEGIN PERFORM public.register_driver_payment(v_pay, v_net, now(), 'pix', 'REF-1'); RAISE EXCEPTION 'FAIL paid without receipt';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%Anexe o comprovante%' THEN RAISE EXCEPTION 'unexpected: %', SQLERRM; END IF; END;
  BEGIN PERFORM public.register_driver_payment(v_pay, v_net, now(), 'pix', 'REF-1', v_pay || '/missing.pdf', 'application/pdf'); RAISE EXCEPTION 'FAIL missing file accepted';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%não foi recebido%' THEN RAISE EXCEPTION 'unexpected: %', SQLERRM; END IF; END;
  BEGIN PERFORM public.register_driver_payment(v_pay, v_net, now() + interval '2 days', 'pix', 'REF-1', v_pay || '/x.pdf', 'application/pdf'); RAISE EXCEPTION 'FAIL future date';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%data futura%' THEN RAISE EXCEPTION 'unexpected: %', SQLERRM; END IF; END;

  v_path := v_pay || '/comprovante-teste.pdf';
  BEGIN
    INSERT INTO storage.objects(bucket_id, name, owner_id) VALUES ('payment-receipts', v_path, v_fin::text);
    v_has_file := true;
  EXCEPTION WHEN OTHERS THEN v_has_file := false; END;
  IF v_has_file THEN
    PERFORM public.register_driver_payment(v_pay, v_net, now(), 'pix', 'E2E-REF-123', v_path, 'application/pdf', 'Pago via banco');
  ELSE
    -- Receipt-less exception: admin only, with justification.
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_adm, 'role', 'authenticated')::text, true);
    BEGIN PERFORM public.register_driver_payment(v_pay, v_net, now(), 'pix', 'E2E-REF-123'); RAISE EXCEPTION 'FAIL exception without reason';
    EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%justificativa%' THEN RAISE EXCEPTION 'unexpected: %', SQLERRM; END IF; END;
    PERFORM public.register_driver_payment(v_pay, v_net, now(), 'pix', 'E2E-REF-123', NULL, NULL, NULL, 'Comprovante indisponível no teste');
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_fin, 'role', 'authenticated')::text, true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.driver_payments WHERE id = v_pay AND status = 'pago' AND paid_amount = v_net AND payment_reference = 'E2E-REF-123' AND confirmed_at IS NOT NULL AND paid_by IS NOT NULL) THEN RAISE EXCEPTION 'FAIL payment not recorded'; END IF;

  -- 12. No double payment, no silent return to the queue.
  BEGIN PERFORM public.register_driver_payment(v_pay, v_net, now(), 'pix', 'REF-2', v_path, 'application/pdf'); RAISE EXCEPTION 'FAIL paid twice';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%já foi pago%' THEN RAISE EXCEPTION 'unexpected: %', SQLERRM; END IF; END;
  BEGIN UPDATE public.driver_payments SET status = 'aprovado' WHERE id = v_pay; RAISE EXCEPTION 'FAIL paid returned to queue';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%não volta para a fila%' THEN RAISE EXCEPTION 'unexpected: %', SQLERRM; END IF; END;
  BEGIN UPDATE public.driver_payments SET paid_amount = 1 WHERE id = v_pay; RAISE EXCEPTION 'FAIL paid amount edited';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%não podem ser alterados%' THEN RAISE EXCEPTION 'unexpected: %', SQLERRM; END IF; END;
  BEGIN PERFORM public.manage_driver_payment(v_pay, 'flag', 'qualquer motivo'); RAISE EXCEPTION 'FAIL flagged after paid';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%ainda não pagos%' THEN RAISE EXCEPTION 'unexpected: %', SQLERRM; END IF; END;

  -- 9-11. Receipt: in the quick timeline for 7 days, afterwards only through the history.
  SELECT r INTO v_row FROM jsonb_array_elements(public.get_finance_payments()) r WHERE r->>'id' = v_pay::text;
  IF v_row IS NULL OR v_row->>'status' <> 'pago' THEN RAISE EXCEPTION 'FAIL paid missing from timeline'; END IF;
  IF v_has_file AND v_row->>'receipt_path' IS NULL THEN RAISE EXCEPTION 'FAIL receipt hidden inside 7 days'; END IF;
  ALTER TABLE public.driver_payments DISABLE TRIGGER trg_guard_driver_payment_change;
  UPDATE public.driver_payments SET confirmed_at = now() - interval '8 days' WHERE id = v_pay;
  ALTER TABLE public.driver_payments ENABLE TRIGGER trg_guard_driver_payment_change;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(public.get_finance_payments()) r WHERE r->>'id' = v_pay::text) THEN RAISE EXCEPTION 'FAIL paid still in quick timeline after 7 days'; END IF;
  SELECT r INTO v_row FROM jsonb_array_elements(public.get_finance_payments(true, now() - interval '30 days', now() + interval '1 day')) r WHERE r->>'id' = v_pay::text;
  IF v_row IS NULL OR (v_row->>'paid_amount')::numeric <> v_net OR v_row->>'payment_reference' <> 'E2E-REF-123' OR v_row->>'paid_by_name' IS NULL AND v_row->>'paid_by' IS NULL THEN RAISE EXCEPTION 'FAIL history lost: %', v_row; END IF;
  IF v_has_file AND v_row->>'receipt_path' IS NULL THEN RAISE EXCEPTION 'FAIL finance lost receipt in history'; END IF;
  IF v_has_file THEN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_adm, 'role', 'authenticated')::text, true);
    SELECT r INTO v_row FROM jsonb_array_elements(public.get_finance_payments(true, NULL, NULL)) r WHERE r->>'id' = v_pay::text;
    IF v_row->>'receipt_path' IS NULL THEN RAISE EXCEPTION 'FAIL admin lost receipt'; END IF;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_fin, 'role', 'authenticated')::text, true);
  END IF;

  -- Reversal is a separate event; the original payment record stays in the history.
  PERFORM public.manage_driver_payment(v_pay, 'reverse', 'Transferência devolvida pelo banco');
  IF (SELECT count(*) FROM public.driver_payment_events WHERE payment_id = v_pay AND action IN ('payment_registered','payment_reversed')) <> 2 THEN RAISE EXCEPTION 'FAIL reversal erased history'; END IF;
  BEGIN PERFORM public.manage_driver_payment(v_pay, 'reopen', 'Reabrir para novo pagamento'); RAISE EXCEPTION 'FAIL finance reopened';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_adm, 'role', 'authenticated')::text, true);
  PERFORM public.manage_driver_payment(v_pay, 'reopen', 'Reabrir para novo pagamento');
  v_res := public.get_freight_timeline(v_order);
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_res) r WHERE r->>'key' = 'payment:payment_registered')
     OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_res) r WHERE r->>'key' = 'payment:review_approved' AND r->>'actor' IS NOT NULL)
     OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_res) r WHERE r->>'key' = 'created') THEN RAISE EXCEPTION 'FAIL timeline: %', v_res; END IF;

  RAISE EXCEPTION 'TEST_OK (arquivo de comprovante no teste: %, modo de testes: %)', v_has_file, public.test_mode_enabled();
END $$;
