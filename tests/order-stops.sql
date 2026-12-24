-- Run against Lovable Cloud. Everything happens inside one block that always ends
-- with an exception, so no freight, stop, event or attachment persists.
-- Success is the message "TEST_OK"; any other message is a failed assertion.
DO $$
DECLARE
  v_adm uuid; v_driver uuid; v_order uuid := gen_random_uuid(); v_simple uuid := gen_random_uuid(); v_base jsonb;
  s1 uuid := gen_random_uuid(); s2 uuid := gen_random_uuid(); s3 uuid := gen_random_uuid(); s4 uuid := gen_random_uuid();
  v_client uuid; v_client_auth uuid; v_n int; v_test boolean := public.test_mode_enabled(); v_stops jsonb; v_row jsonb;
BEGIN
  SELECT user_id INTO STRICT v_adm FROM public.user_roles WHERE role = 'admin' LIMIT 1;
  SELECT d.user_id INTO STRICT v_driver FROM public.drivers d WHERE d.approval_status = 'active' AND d.deleted_at IS NULL
     AND NOT public.can_manage_operation_board(d.user_id) LIMIT 1;
  SELECT i.id, coalesce(i.auth_user_id, i.id) INTO v_client, v_client_auth FROM public.operational_identities i
    JOIN public.clients c ON c.user_id = i.id WHERE c.deleted_at IS NULL AND NOT public.is_staff(coalesce(i.auth_user_id, i.id)) LIMIT 1;
  SELECT to_jsonb(o) || jsonb_build_object('vehicle_id', NULL, 'published_at', now(), 'schedule_mode', 'immediate', 'client_id', NULL, 'work_id', NULL,
      'created_at', now(), 'updated_at', now(), 'started_at', NULL, 'started_trip_at', NULL, 'completed_at', NULL, 'last_ping_at', NULL, 'cargo_weight_kg', 10000)
    INTO STRICT v_base FROM public.orders o
   WHERE o.deleted_at IS NULL AND o.status = 'awaiting_driver' AND o.driver_amount > 0 AND cardinality(o.completeness_pending) = 0
   ORDER BY o.created_at DESC LIMIT 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_adm, 'role', 'authenticated')::text, true);
  INSERT INTO public.orders SELECT * FROM jsonb_populate_record(NULL::public.orders, v_base || jsonb_build_object(
    'id', v_order, 'code', 'TESTE-PAR-1', 'tracking_code', 'TESTEPAR1', 'driver_id', v_driver, 'status', 'in_transit'));
  INSERT INTO public.orders SELECT * FROM jsonb_populate_record(NULL::public.orders, v_base || jsonb_build_object(
    'id', v_simple, 'code', 'TESTE-PAR-2', 'tracking_code', 'TESTEPAR2', 'driver_id', v_driver, 'status', 'in_transit'));

  -- 2/4. One pickup, partial unloads and a final delivery. During the trip every change needs a reason.
  v_stops := jsonb_build_array(
    jsonb_build_object('id', s1, 'kind', 'partial_unload', 'place_name', 'Obra A', 'city', 'Campinas', 'planned_weight_kg', 3000, 'lat', -22.9, 'lng', -47.06),
    jsonb_build_object('id', s2, 'kind', 'partial_unload', 'place_name', 'Obra B', 'client_id', v_client, 'planned_weight_kg', 2000, 'planned_volumes', 10),
    jsonb_build_object('id', s3, 'kind', 'final_delivery', 'place_name', 'Obra C', 'planned_weight_kg', 4000));
  BEGIN PERFORM public.save_order_stops(v_order, v_stops, NULL); RAISE EXCEPTION 'FAIL add without reason';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%exige autorização da equipe%' THEN RAISE EXCEPTION 'unexpected 1: %', SQLERRM; END IF; END;
  PERFORM public.save_order_stops(v_order, v_stops, 'Cliente pediu entregas fracionadas');
  SELECT count(*) INTO v_n FROM public.order_stops WHERE order_id = v_order AND added_during_trip AND authorized_by = v_adm;
  IF v_n <> 3 THEN RAISE EXCEPTION 'FAIL stops saved: %', v_n; END IF;
  IF (SELECT count(*) FROM public.order_stop_events WHERE order_id = v_order AND event_type = 'stop_authorized' AND actor_id = v_adm) <> 3 THEN RAISE EXCEPTION 'FAIL audit'; END IF;

  -- 1. Final unloading waits for the stops; a simple freight is not affected.
  BEGIN UPDATE public.orders SET status = 'unloading' WHERE id = v_order; RAISE EXCEPTION 'FAIL final before stops';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'Paradas pendentes: conclua a parada 1 (Obra A)%' THEN RAISE EXCEPTION 'unexpected 2: %', SQLERRM; END IF; END;
  BEGIN UPDATE public.orders SET status = 'unloading' WHERE id = v_simple;
  EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'Paradas pendentes%' THEN RAISE EXCEPTION 'FAIL simple freight blocked'; END IF; END;

  -- 5/6. Driver: order of the stops and the full flow of each one.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_driver, 'role', 'authenticated')::text, true);
  IF NOT public.can_read_order_stop(v_order, NULL) THEN RAISE EXCEPTION 'FAIL driver read'; END IF;
  BEGIN PERFORM public.save_order_stops(v_order, '[]', NULL); RAISE EXCEPTION 'FAIL driver saved stops';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'Apenas a equipe%' THEN RAISE EXCEPTION 'unexpected 3: %', SQLERRM; END IF; END;
  BEGIN PERFORM public.driver_stop_action(s2, 'start'); RAISE EXCEPTION 'FAIL out of order';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'Conclua primeiro a parada anterior%' THEN RAISE EXCEPTION 'unexpected 4: %', SQLERRM; END IF; END;
  BEGIN PERFORM public.driver_stop_action(s1, 'finish'); RAISE EXCEPTION 'FAIL finish without flow';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'Confirme a carga antes%' THEN RAISE EXCEPTION 'unexpected 5: %', SQLERRM; END IF; END;
  BEGIN PERFORM public.driver_stop_action(s1, 'arrive'); RAISE EXCEPTION 'FAIL arrive before start';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'Toque em INICIAR PARADA%' THEN RAISE EXCEPTION 'unexpected 6: %', SQLERRM; END IF; END;
  PERFORM public.driver_stop_action(s1, 'start'); PERFORM public.driver_stop_action(s1, 'arrive', '{"lat":-22.9,"lng":-47.06}');
  BEGIN PERFORM public.driver_stop_action(s1, 'confirm', '{"actual_weight_kg":3000}'); RAISE EXCEPTION 'FAIL confirm before unloading';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'Inicie a coleta ou a descarga%' THEN RAISE EXCEPTION 'unexpected 7: %', SQLERRM; END IF; END;
  PERFORM public.driver_stop_action(s1, 'begin');
  BEGIN PERFORM public.driver_stop_action(s1, 'confirm', '{"actual_weight_kg":2800,"receiver_name":"João"}'); RAISE EXCEPTION 'FAIL divergence unnoticed';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'A quantidade difere do previsto%' THEN RAISE EXCEPTION 'unexpected 8: %', SQLERRM; END IF; END;
  v_row := public.driver_stop_action(s1, 'confirm', '{"actual_weight_kg":2800,"receiver_name":"João","divergence_note":"Faltaram 200 kg na carga"}');
  IF v_row->>'status' <> 'confirmed' OR (v_row->>'actual_weight_kg')::numeric <> 2800 THEN RAISE EXCEPTION 'FAIL confirm: %', v_row; END IF;
  IF NOT v_test THEN
    BEGIN PERFORM public.driver_stop_action(s1, 'finish'); RAISE EXCEPTION 'FAIL finish without proof';
    EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'Envie o comprovante desta parada%' THEN RAISE EXCEPTION 'unexpected 9: %', SQLERRM; END IF; END;
  END IF;
  -- 7. Proof belongs to the freight and to the stop; a stop of another freight is refused.
  INSERT INTO public.order_attachments(order_id, stop_id, kind, label, file_path, uploaded_by) VALUES (v_order, s1, 'canhoto', 'canhoto.jpg', v_order || '/stops/' || s1 || '/canhoto.jpg', v_driver);
  BEGIN INSERT INTO public.order_attachments(order_id, stop_id, kind, label, file_path, uploaded_by) VALUES (v_simple, s1, 'canhoto', 'x', 'x', v_driver); RAISE EXCEPTION 'FAIL foreign stop';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'A parada informada não pertence%' THEN RAISE EXCEPTION 'unexpected 10: %', SQLERRM; END IF; END;
  PERFORM public.driver_stop_action(s1, 'finish');
  IF (SELECT status FROM public.order_stops WHERE id = s1) <> 'done' THEN RAISE EXCEPTION 'FAIL done'; END IF;
  PERFORM public.driver_stop_action(s2, 'start');

  -- 9. A client sees only its own stop and its proof; nothing else of the shared freight.
  IF v_client IS NOT NULL THEN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_client_auth, 'role', 'authenticated')::text, true);
    IF NOT public.can_read_stop(s2) OR public.can_read_stop(s1) OR public.can_read_stop(s3) THEN RAISE EXCEPTION 'FAIL client scope'; END IF;
    IF public.can_read_stop_file(v_order || '/stops/' || s1 || '/canhoto.jpg') OR NOT public.can_read_stop_file(v_order || '/stops/' || s2 || '/a.jpg') THEN RAISE EXCEPTION 'FAIL client file scope'; END IF;
    IF jsonb_array_length(public.get_my_stop_deliveries()) < 1 OR public.get_my_stop_deliveries()::text LIKE '%Obra A%' THEN RAISE EXCEPTION 'FAIL client list: %', public.get_my_stop_deliveries(); END IF;
  END IF;

  -- Team during the trip: no removal, authorized extra stop, adjustment with history, partial closure.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_adm, 'role', 'authenticated')::text, true);
  BEGIN PERFORM public.save_order_stops(v_order, jsonb_build_array(v_stops->0, v_stops->1), 'Remoção indevida de parada'); RAISE EXCEPTION 'FAIL removal during trip';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'A parada 3 não pode ser removida%' THEN RAISE EXCEPTION 'unexpected 11: %', SQLERRM; END IF; END;
  PERFORM public.save_order_stops(v_order, v_stops || jsonb_build_array(jsonb_build_object('id', s4, 'kind', 'operational', 'place_name', 'Posto')), 'Abastecimento autorizado pela torre');
  IF NOT (SELECT added_during_trip AND NOT required FROM public.order_stops WHERE id = s4) THEN RAISE EXCEPTION 'FAIL extra stop'; END IF;
  BEGIN PERFORM public.staff_adjust_stop(s1, '{"actual_weight_kg":2900}', 'curto'); RAISE EXCEPTION 'FAIL adjust without reason';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'Descreva o motivo do ajuste%' THEN RAISE EXCEPTION 'unexpected 12: %', SQLERRM; END IF; END;
  PERFORM public.staff_adjust_stop(s1, '{"actual_weight_kg":2900}', 'Pesagem conferida na balança da obra');
  IF (SELECT actual_weight_kg FROM public.order_stops WHERE id = s1) <> 2900 OR NOT EXISTS (SELECT 1 FROM public.order_stop_events WHERE stop_id = s1 AND event_type = 'stop_adjusted' AND payload->'before'->>'actual_weight_kg' = '2800') THEN RAISE EXCEPTION 'FAIL adjust'; END IF;
  IF public.authorize_stop_skip(v_order, NULL, 'Cliente cancelou as demais entregas') <> 3 THEN RAISE EXCEPTION 'FAIL partial closure'; END IF;
  IF (SELECT status FROM public.order_stops WHERE id = s1) <> 'done' THEN RAISE EXCEPTION 'FAIL history kept'; END IF;
  -- 10. With the stops closed the freight follows the existing delivery flow, with one payment.
  BEGIN UPDATE public.orders SET status = 'unloading' WHERE id = v_order;
  EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'Paradas pendentes%' THEN RAISE EXCEPTION 'FAIL still blocked'; END IF; END;
  IF (SELECT count(*) FROM public.driver_payments WHERE order_id = v_order) > 1 THEN RAISE EXCEPTION 'FAIL duplicated payment'; END IF;
  RAISE EXCEPTION 'TEST_OK';
END $$;
