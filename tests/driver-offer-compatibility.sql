-- Run against Lovable Cloud. Everything happens inside one block that always ends
-- with an exception, so no row, offer or notification persists. Success is the
-- message "TEST_OK"; any other message is a failed assertion.
DO $$
DECLARE
  v_driver uuid; v_staff uuid; v_order uuid; v_vehicle uuid; v_offer uuid := gen_random_uuid();
  v_result jsonb; v_failed boolean; v_saved public.orders%ROWTYPE;
BEGIN
  SELECT d.user_id INTO STRICT v_driver FROM public.drivers d
   WHERE d.approval_status = 'active' AND d.deleted_at IS NULL ORDER BY d.created_at LIMIT 1;
  SELECT ur.user_id INTO STRICT v_staff FROM public.user_roles ur WHERE ur.role = 'admin' LIMIT 1;
  SELECT v.id INTO STRICT v_vehicle FROM public.vehicles v WHERE v.active ORDER BY v.created_at LIMIT 1;
  SELECT o.id INTO STRICT v_order FROM public.orders o
   WHERE o.driver_id IS NULL AND o.deleted_at IS NULL AND o.driver_amount > 0
     AND o.status IN ('awaiting_driver','preparing','created') ORDER BY o.created_at DESC LIMIT 1;

  UPDATE public.vehicles SET vehicle_type = 'Fiorino', axles = 2, body_type = NULL, capacity_kg = 600, owner_driver_id = v_driver WHERE id = v_vehicle;
  UPDATE public.drivers SET current_vehicle_id = v_vehicle WHERE user_id = v_driver;
  UPDATE public.orders SET required_vehicle_type = 'Caminhão 3/4', required_axles = 2, required_body_type = 'Baú',
         required_capacity_kg = 4000, preferred_requirements = '{}' WHERE id = v_order;
  UPDATE public.freight_offers SET status = 'cancelled' WHERE order_id = v_order AND status IN ('pending','negotiating');
  DELETE FROM public.negotiations WHERE offer_id IN (SELECT id FROM public.freight_offers WHERE order_id = v_order AND driver_id = v_driver);
  DELETE FROM public.freight_offers WHERE order_id = v_order AND driver_id = v_driver;
  INSERT INTO public.freight_offers(id, order_id, driver_id, offered_price, status)
  SELECT v_offer, v_order, v_driver, o.driver_amount, 'pending' FROM public.orders o WHERE o.id = v_order;

  -- Unknown data never blocks; a proven mismatch on a mandatory item does.
  v_result := public.offer_vehicle_checks(v_order, NULL);
  IF (v_result->>'blocked')::boolean OR jsonb_array_length(v_result->'checks') <> 4 THEN RAISE EXCEPTION 'no vehicle must list 4 unverified requirements: %', v_result; END IF;
  v_result := public.offer_vehicle_checks(v_order, v_vehicle);
  IF NOT (v_result->>'blocked')::boolean THEN RAISE EXCEPTION 'Fiorino must be blocked for 3/4: %', v_result; END IF;
  IF (SELECT i->>'result' FROM jsonb_array_elements(v_result->'checks') i WHERE i->>'key' = 'body_type') <> 'unknown' THEN RAISE EXCEPTION 'unregistered body must be unknown'; END IF;

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_driver, 'role', 'authenticated')::text, true);
  v_result := public.accept_freight_offer(v_offer, NULL, NULL, v_vehicle, true);
  IF v_result->>'reason' <> 'vehicle_incompatible' THEN RAISE EXCEPTION 'accept must refuse incompatible vehicle: %', v_result; END IF;

  -- The direct update path is closed by the trigger too.
  v_failed := false;
  BEGIN UPDATE public.freight_offers SET status = 'accepted' WHERE id = v_offer;
  EXCEPTION WHEN OTHERS THEN v_failed := true; END;
  IF NOT v_failed THEN RAISE EXCEPTION 'direct acceptance must be refused'; END IF;

  -- A driver cannot grant himself an exception or pick someone else's vehicle.
  v_failed := false;
  BEGIN UPDATE public.freight_offers SET compatibility_exception_reason = 'liberado por mim mesmo' WHERE id = v_offer;
  EXCEPTION WHEN OTHERS THEN v_failed := true; END;
  IF NOT v_failed THEN RAISE EXCEPTION 'driver must not set an exception'; END IF;
  v_failed := false;
  BEGIN PERFORM public.allow_offer_vehicle_exception(v_offer, 'tentativa do motorista');
  EXCEPTION WHEN OTHERS THEN v_failed := true; END;
  IF NOT v_failed THEN RAISE EXCEPTION 'driver must not call the exception function'; END IF;
  v_result := public.accept_freight_offer(v_offer, NULL, NULL, gen_random_uuid(), true);
  IF v_result->>'reason' <> 'vehicle_not_allowed' THEN RAISE EXCEPTION 'foreign vehicle must be refused: %', v_result; END IF;

  -- The driver reads only his own offer, without commercial values.
  v_result := public.get_driver_offer(v_offer);
  IF v_result->'order' ? 'price' OR v_result->'order' ? 'client_amount' OR v_result->'order' ? 'margin_amount' THEN RAISE EXCEPTION 'commercial values leaked'; END IF;
  IF jsonb_array_length(v_result->'vehicles') < 1 OR NOT (v_result->'vehicles'->0->'compatibility'->>'blocked')::boolean THEN RAISE EXCEPTION 'offer must list the blocked vehicle: %', v_result->'vehicles'; END IF;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  IF public.get_driver_offer(v_offer) IS NOT NULL THEN RAISE EXCEPTION 'another user must not read the offer'; END IF;

  -- Preferential items never block.
  PERFORM set_config('request.jwt.claims', '', true);
  UPDATE public.orders SET preferred_requirements = ARRAY['vehicle_type','capacity'] WHERE id = v_order;
  IF (public.offer_vehicle_checks(v_order, v_vehicle)->>'blocked')::boolean THEN RAISE EXCEPTION 'preferential mismatch must not block'; END IF;
  UPDATE public.orders SET preferred_requirements = '{}' WHERE id = v_order;

  -- Staff exception with justification releases the acceptance and is audited.
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_staff, 'role', 'authenticated')::text, true);
  v_failed := false;
  BEGIN PERFORM public.allow_offer_vehicle_exception(v_offer, 'curta');
  EXCEPTION WHEN OTHERS THEN v_failed := true; END;
  IF NOT v_failed THEN RAISE EXCEPTION 'short justification must be refused'; END IF;
  PERFORM public.allow_offer_vehicle_exception(v_offer, 'Cliente autorizou veículo menor em duas viagens');
  IF NOT EXISTS (SELECT 1 FROM public.order_events WHERE order_id = v_order AND event_type = 'vehicle_exception_granted') THEN RAISE EXCEPTION 'exception must be audited'; END IF;

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_driver, 'role', 'authenticated')::text, true);
  v_result := public.accept_freight_offer(v_offer, NULL, NULL, v_vehicle, true);
  IF NOT (v_result->>'ok')::boolean THEN RAISE EXCEPTION 'accept with exception must work: %', v_result; END IF;
  SELECT * INTO STRICT v_saved FROM public.orders WHERE id = v_order;
  IF v_saved.driver_id <> v_driver OR v_saved.vehicle_id <> v_vehicle OR v_saved.status::text <> 'driver_assigned' THEN RAISE EXCEPTION 'order must record driver, vehicle and keep the assigned stage'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.order_events WHERE order_id = v_order AND event_type = 'offer_accepted'
       AND (payload->>'requirements_acknowledged')::boolean AND payload->>'vehicle_id' = v_vehicle::text) THEN RAISE EXCEPTION 'acceptance must record vehicle and acknowledgement'; END IF;

  -- A second acceptance of the same freight is refused.
  v_result := public.accept_freight_offer(v_offer, NULL, NULL, v_vehicle, true);
  IF (v_result->>'ok')::boolean THEN RAISE EXCEPTION 'second acceptance must be refused'; END IF;

  RAISE EXCEPTION 'TEST_OK';
END;
$$;
