-- 1. Requisitos preferenciais (os demais são obrigatórios)
ALTER TABLE public.orders
  ADD COLUMN preferred_requirements text[] NOT NULL DEFAULT '{}'
  CONSTRAINT orders_preferred_requirements_check
  CHECK (preferred_requirements <@ ARRAY['vehicle_type','body_type','axles','capacity']::text[]);
COMMENT ON COLUMN public.orders.preferred_requirements IS
  'Vehicle requirement keys that are only preferential; every other registered requirement is mandatory.';
GRANT SELECT (preferred_requirements) ON public.orders TO authenticated;

DO $$
DECLARE def text := pg_get_viewdef('public.commercial_orders'::regclass);
BEGIN
  IF position('preferred_requirements' in def) = 0 THEN
    def := regexp_replace(def, 'created_in_test_mode(\s+FROM)', E'created_in_test_mode,\n    preferred_requirements\\1');
    IF position('preferred_requirements' in def) = 0 THEN
      RAISE EXCEPTION 'commercial_orders view definition changed unexpectedly';
    END IF;
    EXECUTE 'CREATE OR REPLACE VIEW public.commercial_orders WITH (security_barrier = true) AS ' || def;
  END IF;
END $$;

-- 2. Veículo escolhido e exceção auditada na oferta
ALTER TABLE public.freight_offers
  ADD COLUMN vehicle_id uuid REFERENCES public.vehicles(id) ON DELETE SET NULL,
  ADD COLUMN compatibility_exception_reason text
    CONSTRAINT freight_offers_exception_reason_check
    CHECK (compatibility_exception_reason IS NULL OR char_length(btrim(compatibility_exception_reason)) >= 10),
  ADD COLUMN compatibility_exception_by uuid,
  ADD COLUMN compatibility_exception_at timestamptz;
CREATE INDEX freight_offers_vehicle_id_idx ON public.freight_offers(vehicle_id);

-- 3. Comparação de termos de veículo ("Caminhão 3/4" = "3/4", "Baú" = "bau")
CREATE OR REPLACE FUNCTION public.normalize_vehicle_term(_value text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT regexp_replace(
    regexp_replace(
      translate(lower(coalesce(_value, '')), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc'),
      '[^a-z0-9]', '', 'g'),
    '^caminhao', '');
$$;

CREATE OR REPLACE FUNCTION public.offer_vehicle_checks(_order_id uuid, _vehicle_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  o public.orders%ROWTYPE;
  v public.vehicles%ROWTYPE;
  has_vehicle boolean := false;
  items jsonb := '[]'::jsonb;
  outcome text;
  capacity numeric;
BEGIN
  SELECT * INTO o FROM public.orders WHERE id = _order_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('has_vehicle', false, 'blocked', false, 'checks', items);
  END IF;
  IF _vehicle_id IS NOT NULL THEN
    SELECT * INTO v FROM public.vehicles WHERE id = _vehicle_id;
    has_vehicle := FOUND;
  END IF;

  IF nullif(btrim(coalesce(o.required_vehicle_type, '')), '') IS NOT NULL THEN
    outcome := CASE
      WHEN NOT has_vehicle OR public.normalize_vehicle_term(v.vehicle_type) = ''
        OR public.normalize_vehicle_term(o.required_vehicle_type) = '' THEN 'unknown'
      WHEN public.normalize_vehicle_term(v.vehicle_type) = public.normalize_vehicle_term(o.required_vehicle_type) THEN 'match'
      ELSE 'mismatch' END;
    items := items || jsonb_build_object('key', 'vehicle_type',
      'level', CASE WHEN 'vehicle_type' = ANY(o.preferred_requirements) THEN 'preferred' ELSE 'mandatory' END,
      'result', outcome, 'required', o.required_vehicle_type,
      'actual', CASE WHEN has_vehicle THEN v.vehicle_type END);
  END IF;

  IF o.required_axles IS NOT NULL AND o.required_axles > 0 THEN
    outcome := CASE
      WHEN NOT has_vehicle OR v.axles IS NULL THEN 'unknown'
      WHEN v.axles = o.required_axles THEN 'match' ELSE 'mismatch' END;
    items := items || jsonb_build_object('key', 'axles',
      'level', CASE WHEN 'axles' = ANY(o.preferred_requirements) THEN 'preferred' ELSE 'mandatory' END,
      'result', outcome, 'required', o.required_axles::text,
      'actual', CASE WHEN has_vehicle THEN v.axles::text END);
  END IF;

  IF nullif(btrim(coalesce(o.required_body_type, '')), '') IS NOT NULL THEN
    outcome := CASE
      WHEN NOT has_vehicle OR public.normalize_vehicle_term(v.body_type) = '' THEN 'unknown'
      WHEN public.normalize_vehicle_term(v.body_type) = public.normalize_vehicle_term(o.required_body_type) THEN 'match'
      ELSE 'mismatch' END;
    items := items || jsonb_build_object('key', 'body_type',
      'level', CASE WHEN 'body_type' = ANY(o.preferred_requirements) THEN 'preferred' ELSE 'mandatory' END,
      'result', outcome, 'required', o.required_body_type,
      'actual', CASE WHEN has_vehicle THEN v.body_type END);
  END IF;

  IF o.required_capacity_kg IS NOT NULL AND o.required_capacity_kg > 0 THEN
    capacity := CASE WHEN has_vehicle THEN coalesce(v.capacity_kg, v.max_weight_kg) END;
    outcome := CASE
      WHEN capacity IS NULL THEN 'unknown'
      WHEN capacity >= o.required_capacity_kg THEN 'match' ELSE 'mismatch' END;
    items := items || jsonb_build_object('key', 'capacity',
      'level', CASE WHEN 'capacity' = ANY(o.preferred_requirements) THEN 'preferred' ELSE 'mandatory' END,
      'result', outcome, 'required', o.required_capacity_kg::text,
      'actual', capacity::text);
  END IF;

  RETURN jsonb_build_object(
    'has_vehicle', has_vehicle,
    'blocked', EXISTS (
      SELECT 1 FROM jsonb_array_elements(items) i
      WHERE i->>'level' = 'mandatory' AND i->>'result' = 'mismatch'),
    'checks', items);
END;
$$;
REVOKE ALL ON FUNCTION public.offer_vehicle_checks(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- 4. Somente a equipe altera a exceção; o veículo escolhido precisa ser do motorista
CREATE OR REPLACE FUNCTION public.guard_offer_vehicle()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.vehicle_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.vehicle_id IS DISTINCT FROM OLD.vehicle_id)
     AND NOT public.driver_uses_vehicle(NEW.vehicle_id, NEW.driver_id) THEN
    RAISE EXCEPTION 'Veículo não vinculado a este motorista';
  END IF;
  IF auth.uid() IS NOT NULL AND NOT public.is_staff(auth.uid()) AND (
       (TG_OP = 'INSERT' AND (NEW.compatibility_exception_reason IS NOT NULL
          OR NEW.compatibility_exception_by IS NOT NULL OR NEW.compatibility_exception_at IS NOT NULL))
    OR (TG_OP = 'UPDATE' AND (NEW.compatibility_exception_reason IS DISTINCT FROM OLD.compatibility_exception_reason
          OR NEW.compatibility_exception_by IS DISTINCT FROM OLD.compatibility_exception_by
          OR NEW.compatibility_exception_at IS DISTINCT FROM OLD.compatibility_exception_at))) THEN
    RAISE EXCEPTION 'Somente a equipe pode registrar exceção de veículo';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_offer_vehicle() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER freight_offer_vehicle_guard BEFORE INSERT OR UPDATE ON public.freight_offers
  FOR EACH ROW EXECUTE FUNCTION public.guard_offer_vehicle();

-- 5. Todo aceite (direto ou por contraproposta) confere a compatibilidade
CREATE OR REPLACE FUNCTION public.on_offer_accepted()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  o public.orders%ROWTYPE;
  v_vehicle uuid;
BEGIN
 IF TG_OP='UPDATE' AND NEW.status='accepted' AND OLD.status IS DISTINCT FROM NEW.status THEN
  SELECT * INTO o FROM public.orders WHERE id=NEW.order_id FOR UPDATE;
  IF NOT FOUND OR o.deleted_at IS NOT NULL OR o.status IN ('cancelled','delivered','finalized') OR (o.driver_id IS NOT NULL AND o.driver_id<>NEW.driver_id) THEN RAISE EXCEPTION 'Frete indisponível ou atribuído a outro motorista'; END IF;
  IF NEW.offered_price IS NULL OR NEW.offered_price<=0 THEN RAISE EXCEPTION 'Valor do motorista pendente'; END IF;
  v_vehicle := coalesce(NEW.vehicle_id, (SELECT d.current_vehicle_id FROM public.drivers d WHERE d.user_id = NEW.driver_id));
  IF NEW.compatibility_exception_reason IS NULL
     AND (public.offer_vehicle_checks(NEW.order_id, v_vehicle)->>'blocked')::boolean THEN
    RAISE EXCEPTION 'Veículo incompatível com um requisito obrigatório do frete';
  END IF;
  UPDATE public.orders SET driver_id=NEW.driver_id,status='driver_assigned',driver_amount=NEW.offered_price,
         vehicle_id=coalesce(NEW.vehicle_id, vehicle_id),updated_at=now() WHERE id=NEW.order_id;
  UPDATE public.freight_programs SET status='accepted',freight_value=NEW.offered_price,updated_at=now() WHERE order_id=NEW.order_id;
  UPDATE public.freight_offers SET status='cancelled' WHERE order_id=NEW.order_id AND id<>NEW.id AND status IN ('pending','negotiating');
 END IF;
 RETURN NEW;
END $$;

-- 6. Aceite com veículo escolhido e confirmação de leitura
DROP FUNCTION public.accept_freight_offer(uuid, double precision, double precision);
CREATE FUNCTION public.accept_freight_offer(
  _offer_id uuid,
  _lat double precision DEFAULT NULL,
  _lng double precision DEFAULT NULL,
  _vehicle_id uuid DEFAULT NULL,
  _acknowledged boolean DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_offer public.freight_offers%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_uid uuid := auth.uid();
  v_name text;
  v_vehicle uuid;
  v_checks jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  SELECT * INTO v_offer FROM public.freight_offers WHERE id = _offer_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'offer_not_found');
  END IF;
  IF v_offer.driver_id <> v_uid THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'forbidden');
  END IF;
  IF v_offer.status <> 'pending' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'offer_unavailable');
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = v_offer.order_id FOR UPDATE;
  IF v_order.driver_id IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'already_assigned');
  END IF;
  IF v_order.deleted_at IS NOT NULL OR v_order.status IN ('cancelled','delivered','finalized') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'offer_unavailable');
  END IF;

  IF _vehicle_id IS NOT NULL AND NOT public.driver_uses_vehicle(_vehicle_id, v_uid) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'vehicle_not_allowed');
  END IF;
  v_vehicle := coalesce(_vehicle_id, v_offer.vehicle_id,
    (SELECT d.current_vehicle_id FROM public.drivers d WHERE d.user_id = v_uid));
  v_checks := public.offer_vehicle_checks(v_offer.order_id, v_vehicle);
  IF (v_checks->>'blocked')::boolean AND v_offer.compatibility_exception_reason IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'vehicle_incompatible', 'checks', v_checks->'checks');
  END IF;

  UPDATE public.freight_offers
     SET status = 'accepted',
         accepted_at = now(),
         accepted_lat = _lat,
         accepted_lng = _lng,
         vehicle_id = v_vehicle,
         time_to_accept_seconds = GREATEST(0, extract(epoch FROM (now() - created_at))::int)
   WHERE id = _offer_id;

  UPDATE public.freight_offers
     SET status = 'cancelled'
   WHERE order_id = v_offer.order_id AND id <> _offer_id AND status IN ('pending','negotiating');

  UPDATE public.orders
     SET driver_id = v_uid,
         status = 'driver_assigned',
         driver_amount = v_offer.offered_price,
         updated_at = now()
   WHERE id = v_offer.order_id;

  SELECT full_name INTO v_name FROM public.profiles WHERE id = v_uid;

  INSERT INTO public.order_events(order_id, event_type, from_status, to_status, actor_id, payload)
  VALUES (v_offer.order_id, 'offer_accepted', v_order.status, 'driver_assigned', v_uid,
          jsonb_build_object('offer_id', _offer_id, 'driver_name', v_name, 'lat', _lat, 'lng', _lng,
            'vehicle_id', v_vehicle,
            'requirements_acknowledged', coalesce(_acknowledged, false),
            'vehicle_checks', v_checks->'checks',
            'compatibility_exception', v_offer.compatibility_exception_reason));

  INSERT INTO public.messages(order_id, room_id, sender_id, kind, content)
  SELECT v_offer.order_id, cr.id, v_uid, 'text', COALESCE(v_name,'Motorista') || ' aceitou o frete.'
    FROM public.chat_rooms cr WHERE cr.order_id = v_offer.order_id;

  INSERT INTO public.notifications(user_id, type, title, body, data)
  VALUES (v_uid, 'freight_assigned', 'Frete atribuído a você',
          'Você confirmou o frete ' || v_order.code || '.',
          jsonb_build_object('order_id', v_offer.order_id, 'code', v_order.code));

  INSERT INTO public.notifications(user_id, type, title, body, data)
  SELECT ur.user_id, 'freight_accepted', 'Motorista aceitou o frete',
         COALESCE(v_name,'Um motorista') || ' aceitou o frete ' || v_order.code || '.',
         jsonb_build_object('order_id', v_offer.order_id, 'code', v_order.code)
    FROM public.user_roles ur WHERE ur.role IN ('admin','logistics');

  RETURN jsonb_build_object('ok', true, 'order_id', v_offer.order_id);
END;
$$;
REVOKE ALL ON FUNCTION public.accept_freight_offer(uuid, double precision, double precision, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_freight_offer(uuid, double precision, double precision, uuid, boolean) TO authenticated;

-- 7. Exceção liberada pela equipe, com justificativa e auditoria
CREATE FUNCTION public.allow_offer_vehicle_exception(_offer_id uuid, _reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_offer public.freight_offers%ROWTYPE;
  v_reason text := btrim(coalesce(_reason, ''));
BEGIN
  IF v_uid IS NULL OR NOT public.is_staff(v_uid) THEN
    RAISE EXCEPTION 'Somente a equipe pode registrar exceção de veículo';
  END IF;
  IF char_length(v_reason) < 10 THEN
    RAISE EXCEPTION 'Informe a justificativa da exceção (mínimo de 10 caracteres)';
  END IF;
  SELECT * INTO v_offer FROM public.freight_offers WHERE id = _offer_id FOR UPDATE;
  IF NOT FOUND OR v_offer.status NOT IN ('pending','negotiating') THEN
    RAISE EXCEPTION 'Oferta indisponível';
  END IF;
  UPDATE public.freight_offers
     SET compatibility_exception_reason = v_reason,
         compatibility_exception_by = v_uid,
         compatibility_exception_at = now()
   WHERE id = _offer_id;
  INSERT INTO public.order_events(order_id, event_type, actor_id, payload)
  VALUES (v_offer.order_id, 'vehicle_exception_granted', v_uid,
          jsonb_build_object('offer_id', _offer_id, 'driver_id', v_offer.driver_id, 'reason', v_reason));
END;
$$;
REVOKE ALL ON FUNCTION public.allow_offer_vehicle_exception(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.allow_offer_vehicle_exception(uuid, text) TO authenticated;

-- 8. Leitura única da oferta pelo motorista (sem valores comerciais)
CREATE FUNCTION public.get_driver_offer(_offer_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  f public.freight_offers%ROWTYPE;
  o public.orders%ROWTYPE;
  p public.freight_programs%ROWTYPE;
  v_current uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  SELECT * INTO f FROM public.freight_offers WHERE id = _offer_id AND driver_id = v_uid;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO o FROM public.orders WHERE id = f.order_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO p FROM public.freight_programs WHERE order_id = f.order_id ORDER BY created_at DESC LIMIT 1;
  SELECT d.current_vehicle_id INTO v_current FROM public.drivers d WHERE d.user_id = v_uid AND d.deleted_at IS NULL;

  RETURN jsonb_build_object(
    'offer', jsonb_build_object(
      'id', f.id, 'status', f.status, 'offered_price', f.offered_price, 'created_at', f.created_at,
      'vehicle_id', f.vehicle_id,
      'exception_reason', f.compatibility_exception_reason,
      'exception_at', f.compatibility_exception_at),
    'available', o.driver_id IS NULL AND o.deleted_at IS NULL
      AND o.status NOT IN ('cancelled','delivered','finalized')
      AND f.status IN ('pending','negotiating'),
    'order', jsonb_build_object(
      'id', o.id, 'code', o.code, 'client_name', o.client_name, 'priority', o.priority,
      'origin_address', o.origin_address, 'origin_number', o.origin_number,
      'origin_neighborhood', o.origin_neighborhood, 'origin_city', o.origin_city,
      'origin_state', o.origin_state, 'origin_zip', o.origin_zip,
      'origin_lat', o.origin_lat, 'origin_lng', o.origin_lng,
      'destination_address', o.destination_address, 'destination_number', o.destination_number,
      'destination_neighborhood', o.destination_neighborhood, 'destination_city', o.destination_city,
      'destination_state', o.destination_state, 'destination_zip', o.destination_zip,
      'destination_lat', o.destination_lat, 'destination_lng', o.destination_lng,
      'distance_km', o.distance_km, 'estimated_minutes', o.estimated_minutes,
      'estimated_tolls', o.estimated_tolls, 'route_highways', o.route_highways,
      'pickup_window_start', o.pickup_window_start, 'pickup_window_end', o.pickup_window_end,
      'delivery_window_start', o.delivery_window_start, 'delivery_window_end', o.delivery_window_end,
      'pickup_franchise_minutes', o.pickup_franchise_minutes,
      'delivery_franchise_minutes', o.delivery_franchise_minutes,
      'pickup_reference', o.pickup_reference, 'delivery_reference', o.delivery_reference)
    || jsonb_build_object(
      'pickup_dock', o.pickup_dock, 'pickup_gate', o.pickup_gate,
      'delivery_dock', o.delivery_dock, 'delivery_gate', o.delivery_gate,
      'pickup_instructions', o.pickup_instructions, 'delivery_instructions', o.delivery_instructions,
      'pickup_contact_name', coalesce(o.pickup_contact_name, o.pickup_phone_name),
      'pickup_phone', o.pickup_phone, 'pickup_whatsapp', o.pickup_whatsapp,
      'delivery_contact_name', o.delivery_contact_name,
      'delivery_phone', o.delivery_phone, 'delivery_whatsapp', o.delivery_whatsapp,
      'required_vehicle_type', o.required_vehicle_type, 'required_body_type', o.required_body_type,
      'required_axles', o.required_axles, 'required_capacity_kg', o.required_capacity_kg,
      'preferred_requirements', to_jsonb(o.preferred_requirements),
      'special_requirements', o.special_requirements,
      'helpers_required', o.helpers_required, 'helpers_count', o.helpers_count,
      'tracking_required', o.tracking_required,
      'cargo_product', o.cargo_product, 'cargo_description', o.cargo_description,
      'cargo_type', o.cargo_type, 'cargo_weight_kg', o.cargo_weight_kg,
      'cargo_volume_m3', o.cargo_volume_m3, 'volumes', o.volumes,
      'cargo_dimensions', o.cargo_dimensions, 'cargo_package_type', o.cargo_package_type,
      'operation_type', o.operation_type, 'notes', o.notes,
      'invoice_number', o.invoice_number, 'cte_number', o.cte_number, 'mdfe_number', o.mdfe_number),
    'payment', CASE WHEN p.id IS NULL THEN NULL ELSE jsonb_build_object(
      'pf_code', p.pf_code, 'method', p.payment_method, 'term', p.payment_term, 'notes', p.payment_notes) END,
    'requirements', public.offer_vehicle_checks(o.id, NULL)->'checks',
    'vehicles', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', v.id, 'plate', v.plate, 'vehicle_type', v.vehicle_type, 'brand', v.brand, 'model', v.model,
        'body_type', v.body_type, 'axles', v.axles, 'capacity_kg', coalesce(v.capacity_kg, v.max_weight_kg),
        'is_current', v.id = v_current,
        'compatibility', public.offer_vehicle_checks(o.id, v.id))
        ORDER BY (v.id = v_current) DESC, v.created_at)
      FROM public.vehicles v
      WHERE v.active AND (v.id = v_current OR v.owner_driver_id = v_uid)), '[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.get_driver_offer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_driver_offer(uuid) TO authenticated;