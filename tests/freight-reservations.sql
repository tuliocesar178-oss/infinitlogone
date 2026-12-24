-- Run against Lovable Cloud. Everything happens inside one block that always ends
-- with an exception, so no freight, offer, event, alert or notification persists.
-- Success is the message "TEST_OK"; any other message is a failed assertion.
DO $$
DECLARE
  v_adm uuid; v_driver uuid; v_order uuid; v_offer uuid; v_now_order uuid; v_imm uuid;
  v_res jsonb; v_row jsonb; v_rel timestamptz; v_n int; v_base jsonb; v_price numeric;
  v_lock text := '%Este frete está reservado para o dia%Você poderá iniciar a operação somente na data programada%Minhas Reservas%';
BEGIN
  SELECT user_id INTO STRICT v_adm FROM public.user_roles WHERE role = 'admin' LIMIT 1;
  SELECT d.user_id INTO STRICT v_driver FROM public.drivers d
   WHERE d.approval_status = 'active' AND d.deleted_at IS NULL
     AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = d.user_id AND r.role = 'driver')
     AND NOT public.can_manage_operation_board(d.user_id) LIMIT 1;
  DELETE FROM public.app_settings WHERE key = 'reservation_rules';
  -- Test freights are copies of a complete published freight, so the registration rules stay satisfied.
  SELECT to_jsonb(o) || jsonb_build_object('driver_id', NULL, 'vehicle_id', NULL, 'status', 'awaiting_driver', 'published_at', now(),
      'required_vehicle_type', NULL, 'required_body_type', NULL, 'required_axles', NULL, 'required_capacity_kg', NULL,
      'origin_city', 'Campinas', 'destination_city', 'Santos', 'client_amount', 98765.41, 'price', 98765.41,
      'driver_amount', coalesce(o.driver_amount, 5000), 'created_at', now(), 'updated_at', now(),
      'started_at', NULL, 'started_trip_at', NULL, 'completed_at', NULL, 'last_ping_at', NULL)
    INTO STRICT v_base FROM public.orders o
   WHERE o.deleted_at IS NULL AND o.status = 'awaiting_driver' AND o.driver_amount > 0 AND cardinality(o.completeness_pending) = 0
   ORDER BY o.created_at DESC LIMIT 1;
  v_price := (v_base->>'driver_amount')::numeric;

  -- 14. Brasília calendar day decides the release, not the UTC day or the phone clock.
  IF public.reservation_release_at('2027-01-10 23:30-03') <> '2027-01-10 00:00-03'::timestamptz
     OR public.reservation_release_at('2027-01-10 01:30-03') <> '2027-01-10 00:00-03'::timestamptz THEN
    RAISE EXCEPTION 'FAIL release day: %', public.reservation_release_at('2027-01-10 23:30-03');
  END IF;

  -- Staff publishes a reservation for the day after tomorrow and offers it to the driver.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_adm, 'role', 'authenticated')::text, true);
  BEGIN INSERT INTO public.orders SELECT * FROM jsonb_populate_record(NULL::public.orders, v_base || jsonb_build_object(
          'id', gen_random_uuid(), 'code', 'TESTE-RES-0', 'tracking_code', 'TESTERES0', 'schedule_mode', 'scheduled', 'pickup_window_start', NULL));
        RAISE EXCEPTION 'FAIL reservation without date';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%exige data e horário da coleta%' THEN RAISE EXCEPTION 'unexpected: %', SQLERRM; END IF; END;
  v_order := gen_random_uuid();
  INSERT INTO public.orders SELECT * FROM jsonb_populate_record(NULL::public.orders, v_base || jsonb_build_object(
      'id', v_order, 'code', 'TESTE-RES-1', 'tracking_code', 'TESTERES1', 'schedule_mode', 'scheduled',
      'pickup_window_start', now() + interval '2 days', 'delivery_window_start', now() + interval '3 days',
      'early_start_at', now(), 'early_start_reason', 'tentativa de liberar no cadastro'));
  IF (SELECT early_start_at FROM public.orders WHERE id = v_order) IS NOT NULL THEN RAISE EXCEPTION 'FAIL early start set on insert'; END IF;
  INSERT INTO public.freight_offers(order_id, driver_id, offered_price, status) VALUES (v_order, v_driver, v_price, 'pending') RETURNING id INTO v_offer;

  -- 1/4. Driver sees it under available, accepts, and it becomes a confirmed reservation.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_driver, 'role', 'authenticated')::text, true);
  v_res := public.get_my_reservations();
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_res->'available') r WHERE r->>'id' = v_order::text AND r->>'offer_id' = v_offer::text AND (r->>'value')::numeric = v_price) THEN RAISE EXCEPTION 'FAIL not in available: %', v_res; END IF;
  IF v_res::text LIKE '%client_amount%' OR v_res::text LIKE '%98765.41%' THEN RAISE EXCEPTION 'FAIL commercial value exposed'; END IF;
  v_row := public.accept_freight_offer(v_offer, NULL, NULL, NULL, true);
  IF NOT (v_row->>'ok')::boolean THEN RAISE EXCEPTION 'FAIL accept: %', v_row; END IF;
  SELECT start_release_at INTO v_rel FROM public.orders WHERE id = v_order AND driver_id = v_driver AND status = 'driver_assigned';
  IF v_rel IS NULL OR v_rel <= now() THEN RAISE EXCEPTION 'FAIL reservation not held: %', v_rel; END IF;
  v_res := public.get_my_reservations();
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_res->'accepted') r WHERE r->>'id' = v_order::text AND r->>'status' = 'driver_assigned')
     OR jsonb_array_length(v_res->'available') <> 0 AND EXISTS (SELECT 1 FROM jsonb_array_elements(v_res->'available') r WHERE r->>'id' = v_order::text)
     THEN RAISE EXCEPTION 'FAIL not in accepted'; END IF;

  -- 2/3/13. Every start path is refused before the date, for the driver and through direct updates.
  BEGIN UPDATE public.orders SET status = 'en_route_pickup' WHERE id = v_order; RAISE EXCEPTION 'FAIL started early';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE v_lock THEN RAISE EXCEPTION 'unexpected: %', SQLERRM; END IF; END;
  BEGIN UPDATE public.orders SET status = 'in_transit' WHERE id = v_order; RAISE EXCEPTION 'FAIL in transit early';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE v_lock THEN RAISE EXCEPTION 'unexpected: %', SQLERRM; END IF; END;
  BEGIN UPDATE public.orders SET pickup_window_start = now() WHERE id = v_order; RAISE EXCEPTION 'FAIL driver changed date';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN UPDATE public.orders SET schedule_mode = 'immediate' WHERE id = v_order; RAISE EXCEPTION 'FAIL driver made it immediate';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  UPDATE public.orders SET early_start_at = now(), early_start_reason = 'liberado pelo proprio motorista', start_release_at = now() WHERE id = v_order;
  IF (SELECT start_release_at FROM public.orders WHERE id = v_order) <> v_rel THEN RAISE EXCEPTION 'FAIL driver released himself'; END IF;
  BEGIN PERFORM public.allow_reservation_early_start(v_order, 'quero sair antes da data'); RAISE EXCEPTION 'FAIL driver allowed early start';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.reassign_reservation(v_order, 'quero trocar de motorista'); RAISE EXCEPTION 'FAIL driver reassigned';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.save_reservation_rules('{"release_mode":"at_time"}'); RAISE EXCEPTION 'FAIL driver changed rules';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  -- 9. No operation tracking before the driver starts.
  BEGIN INSERT INTO public.order_tracking_points(order_id, driver_id, lat, lng) VALUES (v_order, v_driver, -23.5, -46.6); RAISE EXCEPTION 'FAIL tracked a held reservation';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  INSERT INTO public.driver_locations(order_id, driver_id, lat, lng) VALUES (v_order, v_driver, -23.5, -46.6);
  IF EXISTS (SELECT 1 FROM public.driver_locations WHERE order_id = v_order) THEN RAISE EXCEPTION 'FAIL location stored for held reservation'; END IF;
  -- Staff cannot start it either without the audited exception.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_adm, 'role', 'authenticated')::text, true);
  BEGIN UPDATE public.orders SET status = 'en_route_pickup' WHERE id = v_order; RAISE EXCEPTION 'FAIL staff started early';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE v_lock THEN RAISE EXCEPTION 'unexpected: %', SQLERRM; END IF; END;

  -- 12. Audited early-start exception.
  BEGIN PERFORM public.allow_reservation_early_start(v_order, 'curto'); RAISE EXCEPTION 'FAIL short reason';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%justificativa%' THEN RAISE EXCEPTION 'unexpected: %', SQLERRM; END IF; END;
  PERFORM public.allow_reservation_early_start(v_order, 'Cliente pediu coleta antecipada');
  IF NOT EXISTS (SELECT 1 FROM public.orders WHERE id = v_order AND start_release_at <= now() AND early_start_by = v_adm AND early_start_reason = 'Cliente pediu coleta antecipada')
     OR NOT EXISTS (SELECT 1 FROM public.order_events WHERE order_id = v_order AND event_type = 'reservation_early_start_allowed' AND actor_id = v_adm AND payload->>'reason' = 'Cliente pediu coleta antecipada')
     OR NOT EXISTS (SELECT 1 FROM public.notifications WHERE user_id = v_driver AND type = 'reservation_released' AND data->>'order_id' = v_order::text)
     THEN RAISE EXCEPTION 'FAIL early start not recorded'; END IF;

  -- 11. Rescheduling to a future date records who/when, warns the driver and revokes the earlier release.
  UPDATE public.orders SET pickup_window_start = now() + interval '4 days' WHERE id = v_order;
  IF NOT EXISTS (SELECT 1 FROM public.orders WHERE id = v_order AND reservation_reschedule_count = 1 AND reservation_rescheduled_at IS NOT NULL
        AND early_start_at IS NULL AND start_release_at > now())
     OR NOT EXISTS (SELECT 1 FROM public.order_events WHERE order_id = v_order AND event_type = 'reservation_rescheduled' AND actor_id = v_adm AND (payload->>'early_start_revoked')::boolean)
     OR NOT EXISTS (SELECT 1 FROM public.notifications WHERE user_id = v_driver AND type = 'reservation_rescheduled' AND data->>'order_id' = v_order::text)
     THEN RAISE EXCEPTION 'FAIL reschedule not recorded'; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_driver, 'role', 'authenticated')::text, true);
  BEGIN UPDATE public.orders SET status = 'en_route_pickup' WHERE id = v_order; RAISE EXCEPTION 'FAIL started after reschedule';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE v_lock THEN RAISE EXCEPTION 'unexpected: %', SQLERRM; END IF; END;

  -- 7. Reminders: the 30-minute one is sent once; the 24-hour one is skipped when its moment has passed.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_adm, 'role', 'authenticated')::text, true);
  UPDATE public.orders SET pickup_window_start = now() + interval '29 minutes' WHERE id = v_order;
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM public.process_reservation_schedule(); PERFORM public.process_reservation_schedule();
  SELECT count(*) INTO v_n FROM public.notifications WHERE user_id = v_driver AND type = 'reservation_reminder' AND data->>'order_id' = v_order::text;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FAIL reminders sent: %', v_n; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE user_id = v_driver AND type = 'reservation_reminder' AND (data->>'minutes')::int = 30
        AND body LIKE '%' || (SELECT code FROM public.orders WHERE id = v_order) || '%Campinas%Santos%') THEN RAISE EXCEPTION 'FAIL reminder content'; END IF;

  -- 5/6/8. On the scheduled day the start is released by itself and the normal flow begins.
  IF (SELECT start_release_at FROM public.orders WHERE id = v_order) > now() + interval '29 minutes' THEN RAISE EXCEPTION 'FAIL release after pickup'; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_adm, 'role', 'authenticated')::text, true);
  UPDATE public.orders SET pickup_window_start = now() - interval '40 minutes' WHERE id = v_order;
  IF (SELECT start_release_at FROM public.orders WHERE id = v_order) > now() THEN RAISE EXCEPTION 'FAIL not released on the day'; END IF;

  -- 10. Past the tolerance without starting: one alert for operations, never an automatic cancellation.
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM public.process_reservation_schedule(); PERFORM public.process_reservation_schedule();
  SELECT count(*) INTO v_n FROM public.incidents WHERE order_id = v_order AND type = 'reservation_late' AND (alert_metadata->>'absent')::boolean;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FAIL late alerts: %', v_n; END IF;
  IF (SELECT status FROM public.orders WHERE id = v_order) <> 'driver_assigned' THEN RAISE EXCEPTION 'FAIL status changed by lateness'; END IF;

  -- Reassignment keeps the original driver in the history.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_adm, 'role', 'authenticated')::text, true);
  v_now_order := gen_random_uuid();
  INSERT INTO public.orders SELECT * FROM jsonb_populate_record(NULL::public.orders, v_base || jsonb_build_object(
      'id', v_now_order, 'code', 'TESTE-RES-2', 'tracking_code', 'TESTERES2', 'schedule_mode', 'scheduled', 'pickup_window_start', now() + interval '5 days'));
  INSERT INTO public.freight_offers(order_id, driver_id, offered_price, status) VALUES (v_now_order, v_driver, v_price, 'pending') RETURNING id INTO v_offer;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_driver, 'role', 'authenticated')::text, true);
  PERFORM public.accept_freight_offer(v_offer, NULL, NULL, NULL, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_adm, 'role', 'authenticated')::text, true);
  PERFORM public.reassign_reservation(v_now_order, 'Motorista avisou que não poderá comparecer');
  IF NOT EXISTS (SELECT 1 FROM public.orders WHERE id = v_now_order AND driver_id IS NULL AND status = 'awaiting_driver')
     OR NOT EXISTS (SELECT 1 FROM public.order_events WHERE order_id = v_now_order AND event_type = 'reservation_reassigned' AND actor_id = v_adm AND payload->>'previous_driver_id' = v_driver::text)
     OR NOT EXISTS (SELECT 1 FROM public.order_events WHERE order_id = v_now_order AND event_type = 'offer_accepted' AND actor_id = v_driver)
     OR EXISTS (SELECT 1 FROM public.freight_offers WHERE id = v_offer AND status = 'accepted')
     THEN RAISE EXCEPTION 'FAIL reassignment'; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_driver, 'role', 'authenticated')::text, true);
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(public.get_my_reservations()->'accepted') r WHERE r->>'id' = v_now_order::text) THEN RAISE EXCEPTION 'FAIL reassigned reservation still listed'; END IF;

  -- 8/9. The driver starts on the day; from then on tracking is accepted by the reservation rule.
  UPDATE public.orders SET status = 'en_route_pickup' WHERE id = v_order;
  IF (SELECT status FROM public.orders WHERE id = v_order) <> 'en_route_pickup' THEN RAISE EXCEPTION 'FAIL start on the day'; END IF;
  INSERT INTO public.driver_locations(order_id, driver_id, lat, lng) VALUES (v_order, v_driver, -23.5, -46.6);
  IF NOT EXISTS (SELECT 1 FROM public.driver_locations WHERE order_id = v_order) THEN RAISE EXCEPTION 'FAIL tracking refused after start'; END IF;

  -- Immediate freights keep today's behaviour even with a future pickup date.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_adm, 'role', 'authenticated')::text, true);
  v_imm := gen_random_uuid();
  INSERT INTO public.orders SELECT * FROM jsonb_populate_record(NULL::public.orders, v_base || jsonb_build_object(
      'id', v_imm, 'code', 'TESTE-RES-3', 'tracking_code', 'TESTERES3', 'status', 'driver_assigned', 'driver_id', v_driver,
      'pickup_window_start', now() + interval '3 days'));
  UPDATE public.orders SET status = 'en_route_pickup' WHERE id = v_imm;
  IF (SELECT start_release_at FROM public.orders WHERE id = v_imm) IS NOT NULL THEN RAISE EXCEPTION 'FAIL immediate freight got a release'; END IF;

  -- Configurable release: at the pickup time, and reservations are recalculated when the rule changes.
  UPDATE public.orders SET status = 'driver_assigned', schedule_mode = 'scheduled', pickup_window_start = now() + interval '90 minutes' WHERE id = v_imm;
  v_res := public.save_reservation_rules('{"release_mode":"at_time","reminder_minutes":[60,"x",99999,10],"late_tolerance_minutes":20}');
  IF v_res->'reminder_minutes' <> '[60,10]'::jsonb OR (v_res->>'late_tolerance_minutes')::int <> 20 THEN RAISE EXCEPTION 'FAIL rules not sanitized: %', v_res; END IF;
  IF (SELECT start_release_at FROM public.orders WHERE id = v_imm) <> (SELECT pickup_window_start FROM public.orders WHERE id = v_imm) THEN RAISE EXCEPTION 'FAIL release not recalculated'; END IF;
  BEGIN UPDATE public.orders SET status = 'en_route_pickup' WHERE id = v_imm; RAISE EXCEPTION 'FAIL started before the pickup time';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE v_lock THEN RAISE EXCEPTION 'unexpected: %', SQLERRM; END IF; END;

  RAISE EXCEPTION 'TEST_OK';
END $$;
