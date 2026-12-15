CREATE OR REPLACE FUNCTION public.accept_freight_offer(_offer_id uuid, _lat double precision DEFAULT NULL::double precision, _lng double precision DEFAULT NULL::double precision)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_offer public.freight_offers%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_uid uuid := auth.uid();
  v_name text;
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

  UPDATE public.freight_offers
     SET status = 'accepted',
         accepted_at = now(),
         accepted_lat = _lat,
         accepted_lng = _lng,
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
          jsonb_build_object('offer_id', _offer_id, 'driver_name', v_name, 'lat', _lat, 'lng', _lng));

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
$function$;

CREATE OR REPLACE FUNCTION public.respond_freight_counteroffer(_negotiation_id uuid, _decision text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_negotiation public.negotiations%ROWTYPE;
  v_offer public.freight_offers%ROWTYPE;
  v_is_staff boolean;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado';
  END IF;

  IF _decision NOT IN ('accepted', 'declined') THEN
    RAISE EXCEPTION 'Resposta inválida';
  END IF;

  SELECT * INTO v_negotiation
  FROM public.negotiations
  WHERE id = _negotiation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contraproposta não encontrada';
  END IF;

  SELECT * INTO v_offer
  FROM public.freight_offers
  WHERE id = v_negotiation.offer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Oferta não encontrada';
  END IF;

  v_is_staff := public.is_staff(v_actor);
  IF NOT v_is_staff AND v_offer.driver_id <> v_actor THEN
    RAISE EXCEPTION 'Sem permissão para responder esta contraproposta';
  END IF;

  IF v_negotiation.proposed_by = v_actor THEN
    RAISE EXCEPTION 'A própria proposta não pode ser respondida pelo remetente';
  END IF;

  IF v_negotiation.status <> 'proposed' THEN
    RAISE EXCEPTION 'Esta contraproposta já foi respondida';
  END IF;

  IF v_offer.status NOT IN ('pending','negotiating') THEN
    RAISE EXCEPTION 'Oferta indisponível';
  END IF;

  UPDATE public.negotiations
  SET status = _decision::public.negotiation_status
  WHERE id = _negotiation_id;

  IF _decision = 'accepted' THEN
    UPDATE public.negotiations
    SET status = 'countered'
    WHERE offer_id = v_offer.id
      AND status = 'proposed'
      AND id <> _negotiation_id;

    UPDATE public.freight_offers
    SET offered_price = v_negotiation.amount,
        status = 'accepted',
        accepted_at = now()
    WHERE id = v_offer.id;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'decision', _decision,
    'offer_id', v_offer.id,
    'amount', v_negotiation.amount
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.send_program_to_driver_as(_actor uuid, _program_id uuid, _driver_id uuid, _price numeric, _expires_minutes integer DEFAULT 15)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_order_id uuid;
  v_offer_id uuid;
BEGIN
  IF _actor IS NULL OR NOT public.is_staff(_actor) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT order_id INTO v_order_id FROM public.freight_programs WHERE id = _program_id FOR UPDATE;
  IF v_order_id IS NULL THEN
    RAISE EXCEPTION 'programa nao encontrado';
  END IF;

  IF _price IS NULL OR _price<=0 OR _price>10000000 THEN RAISE EXCEPTION 'Valor do motorista inválido'; END IF;
  UPDATE public.orders SET driver_amount=_price WHERE id=v_order_id AND driver_id IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Frete já atribuído'; END IF;
  INSERT INTO public.freight_offers (order_id, driver_id, offered_price, status, expires_at)
  VALUES (v_order_id, _driver_id, _price, 'pending', NULL)
  RETURNING id INTO v_offer_id;

  UPDATE public.freight_programs
     SET status = 'sent', sent_at = now(),
         freight_value = _price, updated_at = now()
   WHERE id = _program_id;

  UPDATE public.orders
     SET status = CASE WHEN status = 'preparing' THEN 'awaiting_driver'::order_status ELSE status END,
         updated_at = now()
   WHERE id = v_order_id;

  INSERT INTO public.order_events (order_id, event_type, to_status, actor_id, payload)
  VALUES (v_order_id, 'program_sent', 'awaiting_driver', _actor,
          jsonb_build_object('program_id', _program_id, 'driver_id', _driver_id, 'price', _price));

  RETURN v_offer_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.send_program_to_driver(_program_id uuid, _driver_id uuid, _price numeric, _expires_minutes integer DEFAULT 15)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_order_id uuid;
  v_offer_id uuid;
BEGIN
  IF NOT public.is_staff(auth.uid()) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT order_id INTO v_order_id
  FROM public.freight_programs
  WHERE id = _program_id
  FOR UPDATE;
  IF v_order_id IS NULL THEN
    RAISE EXCEPTION 'programa nao encontrado';
  END IF;

  IF _price IS NULL OR _price<=0 OR _price>10000000 THEN RAISE EXCEPTION 'Valor do motorista inválido'; END IF;
  UPDATE public.orders SET driver_amount=_price WHERE id=v_order_id AND driver_id IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Frete já atribuído'; END IF;
  INSERT INTO public.freight_offers (order_id, driver_id, offered_price, status, expires_at)
  VALUES (v_order_id, _driver_id, _price, 'pending', NULL)
  RETURNING id INTO v_offer_id;

  UPDATE public.freight_programs
     SET status = 'sent',
         sent_at = now(),
         freight_value = _price,
         updated_at = now()
   WHERE id = _program_id;

  UPDATE public.orders
     SET status = CASE WHEN status = 'preparing' THEN 'awaiting_driver'::order_status ELSE status END,
         updated_at = now()
   WHERE id = v_order_id;

  INSERT INTO public.order_events (order_id, event_type, to_status, actor_id, payload)
  VALUES (v_order_id, 'program_sent', 'awaiting_driver',
          auth.uid(),
          jsonb_build_object('program_id', _program_id, 'driver_id', _driver_id, 'price', _price));

  RETURN v_offer_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_open_offers_on_order_cancellation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM NEW.status THEN
    UPDATE public.freight_offers
       SET status = 'cancelled'
     WHERE order_id = NEW.id AND status IN ('pending','negotiating');
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS cancel_open_offers_on_order_cancellation ON public.orders;
CREATE TRIGGER cancel_open_offers_on_order_cancellation
AFTER UPDATE OF status ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.cancel_open_offers_on_order_cancellation();

REVOKE EXECUTE ON FUNCTION public.accept_freight_offer(uuid,double precision,double precision) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_freight_offer(uuid,double precision,double precision) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.respond_freight_counteroffer(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_freight_counteroffer(uuid,text) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.send_program_to_driver_as(uuid,uuid,uuid,numeric,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_program_to_driver_as(uuid,uuid,uuid,numeric,integer) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.send_program_to_driver(uuid,uuid,numeric,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_program_to_driver(uuid,uuid,numeric,integer) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.cancel_open_offers_on_order_cancellation() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_open_offers_on_order_cancellation() TO authenticated, service_role;
