-- lovable-cron-fallback-reviewed: reminders fire at fixed offsets before each pickup time, so the check is time-based; it is armed only while confirmed reservations exist and unschedules itself when none remain
-- Reservas de frete: classificação, bloqueio de início, exceções, reagendamento, lembretes e atraso.

ALTER TABLE public.orders
  ADD COLUMN schedule_mode text NOT NULL DEFAULT 'immediate'
    CONSTRAINT orders_schedule_mode_check CHECK (schedule_mode IN ('immediate','scheduled')),
  ADD COLUMN start_release_at timestamptz,
  ADD COLUMN early_start_reason text
    CONSTRAINT orders_early_start_reason_check CHECK (early_start_reason IS NULL OR char_length(btrim(early_start_reason)) >= 10),
  ADD COLUMN early_start_by uuid,
  ADD COLUMN early_start_at timestamptz,
  ADD COLUMN reservation_rescheduled_at timestamptz,
  ADD COLUMN reservation_reschedule_count integer NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.orders.schedule_mode IS 'immediate = frete imediato; scheduled = frete agendado (reserva)';
COMMENT ON COLUMN public.orders.start_release_at IS 'Momento a partir do qual a reserva pode ser iniciada; mantido pelo gatilho reservation_guard';

GRANT SELECT (schedule_mode, start_release_at, early_start_at, reservation_rescheduled_at, reservation_reschedule_count)
  ON public.orders TO authenticated;

CREATE INDEX orders_reservation_pickup_idx ON public.orders (pickup_window_start)
  WHERE schedule_mode = 'scheduled' AND deleted_at IS NULL;

DO $$
DECLARE def text := pg_get_viewdef('public.commercial_orders'::regclass);
BEGIN
  IF position('schedule_mode' in def) = 0 THEN
    def := regexp_replace(def, 'preferred_requirements(\s+FROM)',
      E'preferred_requirements,\n    schedule_mode,\n    start_release_at,\n    early_start_reason,\n    early_start_by,\n    early_start_at,\n    reservation_rescheduled_at,\n    reservation_reschedule_count\\1');
    IF position('schedule_mode' in def) = 0 THEN
      RAISE EXCEPTION 'commercial_orders view definition changed unexpectedly';
    END IF;
    EXECUTE 'CREATE OR REPLACE VIEW public.commercial_orders WITH (security_barrier = true) AS ' || def;
  END IF;
END $$;

-- Avisos já enviados por reserva e horário: impede lembretes duplicados.
CREATE TABLE public.reservation_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  driver_id uuid,
  kind text NOT NULL CHECK (kind ~ '^(reminder_[0-9]{1,5}|at_time|late)$'),
  pickup_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX reservation_notices_once_idx ON public.reservation_notices (order_id, kind, pickup_at);
GRANT SELECT ON public.reservation_notices TO authenticated;
GRANT ALL ON public.reservation_notices TO service_role;
ALTER TABLE public.reservation_notices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Operation reads reservation notices" ON public.reservation_notices
  FOR SELECT TO authenticated USING (public.can_manage_operation_board(auth.uid()));

-- Regras configuráveis, sempre saneadas antes do uso.
CREATE OR REPLACE FUNCTION public.reservation_rules()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH raw AS (
    SELECT coalesce((SELECT value FROM public.app_settings WHERE key = 'reservation_rules'), '{}'::jsonb) AS v
  )
  SELECT jsonb_build_object(
    'reminder_minutes', coalesce((
      SELECT jsonb_agg(m ORDER BY m DESC) FROM (
        SELECT DISTINCT n AS m FROM (
          SELECT CASE WHEN e ~ '^[0-9]{1,5}$' THEN e::int END AS n
            FROM jsonb_array_elements_text(
                   CASE WHEN jsonb_typeof(v->'reminder_minutes') = 'array' THEN v->'reminder_minutes' ELSE '[1440,120,30]'::jsonb END) AS e) c
         WHERE n BETWEEN 5 AND 10080
         LIMIT 6) s), '[]'::jsonb),
    'notify_at_time', CASE WHEN v->>'notify_at_time' = 'false' THEN false ELSE true END,
    'late_tolerance_minutes', CASE WHEN v->>'late_tolerance_minutes' ~ '^[0-9]{1,4}$'
        THEN least((v->>'late_tolerance_minutes')::int, 720) ELSE 15 END,
    'release_mode', CASE WHEN v->>'release_mode' IN ('day_start','lead','at_time') THEN v->>'release_mode' ELSE 'day_start' END,
    'release_lead_minutes', CASE WHEN v->>'release_lead_minutes' ~ '^[0-9]{1,4}$'
        THEN least(greatest((v->>'release_lead_minutes')::int, 15), 1440) ELSE 120 END)
  FROM raw;
$$;
REVOKE ALL ON FUNCTION public.reservation_rules() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reservation_rules() TO authenticated, service_role;

-- Liberação normal: nunca antes do início do dia da coleta no horário de Brasília.
CREATE OR REPLACE FUNCTION public.reservation_release_at(_pickup timestamptz)
RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE r->>'release_mode'
           WHEN 'at_time' THEN _pickup
           WHEN 'lead' THEN greatest(day_start, _pickup - make_interval(mins => (r->>'release_lead_minutes')::int))
           ELSE day_start END
    FROM (SELECT public.reservation_rules() AS r,
                 (date_trunc('day', _pickup AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo') AS day_start) s;
$$;

CREATE OR REPLACE FUNCTION public.reservation_status_started(_status text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT _status NOT IN ('planning','created','preparing','awaiting_driver','negotiating','driver_assigned','cancelled');
$$;

CREATE OR REPLACE FUNCTION public.reservation_when(_pickup timestamptz)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT to_char(_pickup AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY') || ' às '
      || to_char(_pickup AT TIME ZONE 'America/Sao_Paulo', 'HH24:MI');
$$;

-- Gatilho único: mantém a liberação, audita reagendamentos e bloqueia o início antes da data.
CREATE OR REPLACE FUNCTION public.guard_reservation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_trusted boolean := coalesce(current_setting('app.reservation_rpc', true), '') = '1';
  v_team boolean;
  v_normal timestamptz;
  v_tracked boolean;
  v_revoked boolean := false;
BEGIN
  v_team := v_uid IS NULL OR public.can_manage_operation_board(v_uid);

  IF TG_OP = 'INSERT' THEN
    IF NOT v_trusted THEN
      NEW.early_start_reason := NULL; NEW.early_start_by := NULL; NEW.early_start_at := NULL;
      NEW.reservation_rescheduled_at := NULL; NEW.reservation_reschedule_count := 0;
    END IF;
  ELSE
    IF NOT v_team AND (NEW.schedule_mode IS DISTINCT FROM OLD.schedule_mode
        OR NEW.pickup_window_start IS DISTINCT FROM OLD.pickup_window_start) THEN
      RAISE EXCEPTION 'Somente a equipe operacional pode alterar o agendamento do frete' USING ERRCODE = '42501';
    END IF;
    IF NOT v_trusted THEN
      -- A liberação antecipada e o histórico de reagendamento só mudam pelas funções auditadas.
      NEW.early_start_reason := OLD.early_start_reason; NEW.early_start_by := OLD.early_start_by;
      NEW.early_start_at := OLD.early_start_at;
      NEW.reservation_rescheduled_at := OLD.reservation_rescheduled_at;
      NEW.reservation_reschedule_count := OLD.reservation_reschedule_count;
    END IF;
  END IF;

  IF NEW.schedule_mode = 'scheduled' THEN
    IF NEW.pickup_window_start IS NULL AND NEW.status::text <> 'planning' THEN
      RAISE EXCEPTION 'Frete agendado exige data e horário da coleta';
    END IF;
    v_normal := CASE WHEN NEW.pickup_window_start IS NULL THEN NULL
                     ELSE public.reservation_release_at(NEW.pickup_window_start) END;

    IF TG_OP = 'UPDATE' THEN
      v_tracked := (OLD.published_at IS NOT NULL OR OLD.driver_id IS NOT NULL)
        AND NOT public.reservation_status_started(NEW.status::text) AND NEW.status::text <> 'cancelled';
      IF v_tracked AND OLD.schedule_mode = 'scheduled' AND OLD.pickup_window_start IS NOT NULL
         AND NEW.pickup_window_start IS DISTINCT FROM OLD.pickup_window_start THEN
        NEW.reservation_rescheduled_at := now();
        NEW.reservation_reschedule_count := OLD.reservation_reschedule_count + 1;
        IF NEW.early_start_at IS NOT NULL AND v_normal > now() THEN
          v_revoked := true;
          NEW.early_start_reason := NULL; NEW.early_start_by := NULL; NEW.early_start_at := NULL;
        END IF;
        INSERT INTO public.order_events(order_id, event_type, actor_id, payload)
        VALUES (NEW.id, 'reservation_rescheduled', v_uid, jsonb_build_object(
          'from', OLD.pickup_window_start, 'to', NEW.pickup_window_start, 'driver_id', NEW.driver_id,
          'staff_name', public.staff_display_name(v_uid), 'early_start_revoked', v_revoked));
        IF NEW.driver_id IS NOT NULL THEN
          INSERT INTO public.notifications(user_id, type, title, body, data)
          VALUES (NEW.driver_id, 'reservation_rescheduled', 'Reserva reagendada',
            'Frete ' || NEW.code || ': nova coleta em ' || public.reservation_when(NEW.pickup_window_start)
              || ' (horário de Brasília). ' || coalesce(NEW.origin_city, 'Coleta') || ' → ' || coalesce(NEW.destination_city, 'Entrega') || '.',
            jsonb_build_object('order_id', NEW.id, 'code', NEW.code, 'pickup_at', NEW.pickup_window_start));
        END IF;
      ELSIF v_tracked AND OLD.schedule_mode <> 'scheduled' THEN
        INSERT INTO public.order_events(order_id, event_type, actor_id, payload)
        VALUES (NEW.id, 'reservation_mode_changed', v_uid, jsonb_build_object(
          'from', OLD.schedule_mode, 'to', NEW.schedule_mode, 'pickup_at', NEW.pickup_window_start,
          'staff_name', public.staff_display_name(v_uid)));
      END IF;
    END IF;

    NEW.start_release_at := CASE WHEN NEW.early_start_at IS NOT NULL THEN least(NEW.early_start_at, v_normal) ELSE v_normal END;

    IF public.reservation_status_started(NEW.status::text)
       AND (TG_OP = 'INSERT' OR (NEW.status IS DISTINCT FROM OLD.status AND NOT public.reservation_status_started(OLD.status::text)))
       AND (NEW.start_release_at IS NULL OR now() < NEW.start_release_at) THEN
      RAISE EXCEPTION '%', CASE WHEN NEW.pickup_window_start IS NULL
          THEN 'Este frete está reservado e ainda não tem data de coleta definida. A operação só pode ser iniciada na data programada.'
          ELSE 'Este frete está reservado para o dia ' || to_char(NEW.pickup_window_start AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY')
            || ' às ' || to_char(NEW.pickup_window_start AT TIME ZONE 'America/Sao_Paulo', 'HH24:MI')
            || '. Você poderá iniciar a operação somente na data programada. A reserva já está confirmada e disponível em Minhas Reservas.' END
        USING ERRCODE = 'P0001', HINT = 'reservation_locked';
    END IF;
  ELSE
    NEW.start_release_at := NULL;
    IF TG_OP = 'UPDATE' AND OLD.schedule_mode = 'scheduled'
       AND (OLD.published_at IS NOT NULL OR OLD.driver_id IS NOT NULL) THEN
      INSERT INTO public.order_events(order_id, event_type, actor_id, payload)
      VALUES (NEW.id, 'reservation_mode_changed', v_uid, jsonb_build_object(
        'from', OLD.schedule_mode, 'to', NEW.schedule_mode, 'pickup_at', NEW.pickup_window_start,
        'staff_name', public.staff_display_name(v_uid)));
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER reservation_guard BEFORE INSERT OR UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.guard_reservation();

-- Antes de o motorista iniciar, a reserva não gera rastreamento da operação.
CREATE OR REPLACE FUNCTION public.guard_reservation_tracking()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.orders o WHERE o.id = NEW.order_id AND o.schedule_mode = 'scheduled'
               AND NOT public.reservation_status_started(o.status::text)) THEN
    IF TG_TABLE_NAME = 'driver_locations' THEN RETURN NULL; END IF;
    RAISE EXCEPTION 'Trip is not active' USING ERRCODE = '42501', HINT = 'reservation_not_started';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER reservation_tracking_guard BEFORE INSERT ON public.order_tracking_points
  FOR EACH ROW EXECUTE FUNCTION public.guard_reservation_tracking();
CREATE TRIGGER reservation_tracking_guard BEFORE INSERT ON public.driver_locations
  FOR EACH ROW EXECUTE FUNCTION public.guard_reservation_tracking();

-- Exceção: início antecipado liberado pela equipe, com justificativa.
CREATE OR REPLACE FUNCTION public.allow_reservation_early_start(_order_id uuid, _reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid uuid := auth.uid();
  o public.orders%ROWTYPE;
  v_reason text := btrim(coalesce(_reason, ''));
BEGIN
  IF v_uid IS NULL OR NOT public.can_manage_operation_board(v_uid) THEN
    RAISE EXCEPTION 'Somente a equipe operacional autorizada pode liberar o início antecipado' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_reason) < 10 THEN
    RAISE EXCEPTION 'Informe a justificativa da liberação (mínimo de 10 caracteres)';
  END IF;
  SELECT * INTO o FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND OR o.deleted_at IS NOT NULL OR o.schedule_mode <> 'scheduled' THEN
    RAISE EXCEPTION 'Reserva não encontrada';
  END IF;
  IF public.reservation_status_started(o.status::text) OR o.status::text = 'cancelled' THEN
    RAISE EXCEPTION 'Esta reserva já foi iniciada ou encerrada';
  END IF;
  IF o.start_release_at IS NOT NULL AND o.start_release_at <= now() THEN
    RAISE EXCEPTION 'Esta reserva já está liberada para iniciar';
  END IF;
  PERFORM set_config('app.reservation_rpc', '1', true);
  UPDATE public.orders SET early_start_reason = v_reason, early_start_by = v_uid, early_start_at = now(), updated_at = now()
   WHERE id = _order_id;
  PERFORM set_config('app.reservation_rpc', '', true);
  INSERT INTO public.order_events(order_id, event_type, actor_id, payload)
  VALUES (_order_id, 'reservation_early_start_allowed', v_uid, jsonb_build_object(
    'reason', v_reason, 'driver_id', o.driver_id, 'pickup_at', o.pickup_window_start,
    'staff_name', public.staff_display_name(v_uid)));
  IF o.driver_id IS NOT NULL THEN
    INSERT INTO public.notifications(user_id, type, title, body, data)
    VALUES (o.driver_id, 'reservation_released', 'Início antecipado liberado',
      'Frete ' || o.code || ': a operação liberou o início antes da data programada ('
        || public.reservation_when(o.pickup_window_start) || '). Você já pode iniciar.',
      jsonb_build_object('order_id', _order_id, 'code', o.code, 'pickup_at', o.pickup_window_start));
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.allow_reservation_early_start(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.allow_reservation_early_start(uuid, text) TO authenticated;

-- Reatribuição: desvincula o motorista sem apagar o histórico de quem estava designado.
CREATE OR REPLACE FUNCTION public.reassign_reservation(_order_id uuid, _reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid uuid := auth.uid();
  o public.orders%ROWTYPE;
  v_reason text := btrim(coalesce(_reason, ''));
  v_name text;
BEGIN
  IF v_uid IS NULL OR NOT public.can_manage_operation_board(v_uid) THEN
    RAISE EXCEPTION 'Somente a equipe operacional autorizada pode reatribuir a reserva' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_reason) < 10 THEN
    RAISE EXCEPTION 'Informe o motivo da reatribuição (mínimo de 10 caracteres)';
  END IF;
  SELECT * INTO o FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND OR o.deleted_at IS NOT NULL OR o.schedule_mode <> 'scheduled' THEN
    RAISE EXCEPTION 'Reserva não encontrada';
  END IF;
  IF o.driver_id IS NULL OR o.status::text <> 'driver_assigned' THEN
    RAISE EXCEPTION 'Só é possível reatribuir uma reserva confirmada que ainda não foi iniciada';
  END IF;
  SELECT coalesce(nullif(btrim(d.full_name), ''), p.full_name) INTO v_name
    FROM (SELECT o.driver_id AS id) x
    LEFT JOIN public.drivers d ON d.user_id = x.id
    LEFT JOIN public.profiles p ON p.id = x.id;

  INSERT INTO public.order_events(order_id, event_type, from_status, to_status, actor_id, payload)
  VALUES (_order_id, 'reservation_reassigned', o.status, 'awaiting_driver', v_uid, jsonb_build_object(
    'previous_driver_id', o.driver_id, 'previous_driver_name', v_name, 'previous_vehicle_id', o.vehicle_id,
    'reason', v_reason, 'pickup_at', o.pickup_window_start, 'late', o.pickup_window_start < now(),
    'staff_name', public.staff_display_name(v_uid)));

  UPDATE public.freight_offers SET status = 'cancelled'
   WHERE order_id = _order_id AND driver_id = o.driver_id AND status = 'accepted';
  UPDATE public.freight_programs SET status = 'draft', updated_at = now() WHERE order_id = _order_id;
  PERFORM set_config('app.reservation_rpc', '1', true);
  UPDATE public.orders SET driver_id = NULL, vehicle_id = NULL, status = 'awaiting_driver',
         early_start_reason = NULL, early_start_by = NULL, early_start_at = NULL, updated_at = now()
   WHERE id = _order_id;
  PERFORM set_config('app.reservation_rpc', '', true);

  INSERT INTO public.notifications(user_id, type, title, body, data)
  VALUES (o.driver_id, 'reservation_reassigned', 'Reserva transferida',
    'Frete ' || o.code || ' (' || public.reservation_when(o.pickup_window_start)
      || '): a reserva não está mais vinculada a você. Fale com a operação em caso de dúvida.',
    jsonb_build_object('order_id', _order_id, 'code', o.code, 'previous_driver_id', o.driver_id));
END;
$$;
REVOKE ALL ON FUNCTION public.reassign_reservation(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reassign_reservation(uuid, text) TO authenticated;

-- Regras: só o administrador grava; as reservas ainda não iniciadas são recalculadas.
CREATE OR REPLACE FUNCTION public.save_reservation_rules(_rules jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_uid uuid := auth.uid(); v_clean jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin') THEN
    RAISE EXCEPTION 'Somente a administração pode alterar as regras de reserva' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(_rules) <> 'object' THEN RAISE EXCEPTION 'Regras inválidas'; END IF;
  INSERT INTO public.app_settings(key, value, updated_at, updated_by)
  VALUES ('reservation_rules', _rules, now(), v_uid)
  ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now(), updated_by = v_uid;
  v_clean := public.reservation_rules();
  UPDATE public.app_settings SET value = v_clean WHERE key = 'reservation_rules';
  UPDATE public.orders SET updated_at = now()
   WHERE schedule_mode = 'scheduled' AND deleted_at IS NULL AND pickup_window_start IS NOT NULL
     AND NOT public.reservation_status_started(status::text) AND status::text <> 'cancelled';
  RETURN v_clean;
END;
$$;
REVOKE ALL ON FUNCTION public.save_reservation_rules(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_reservation_rules(jsonb) TO authenticated;

-- Leitura do motorista: só campos permitidos, sem valores do cliente, com a hora do servidor.
CREATE OR REPLACE FUNCTION public.reservation_card(o public.orders, _value numeric, _offer_id uuid, _offer_status text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  SELECT jsonb_build_object(
    'id', o.id, 'code', o.code, 'status', o.status, 'offer_id', _offer_id, 'offer_status', _offer_status,
    'value', _value,
    'pickup_window_start', o.pickup_window_start, 'pickup_window_end', o.pickup_window_end,
    'delivery_window_start', o.delivery_window_start, 'delivery_window_end', o.delivery_window_end,
    'origin_address', o.origin_address, 'origin_number', o.origin_number, 'origin_neighborhood', o.origin_neighborhood,
    'origin_city', o.origin_city, 'origin_state', o.origin_state,
    'destination_address', o.destination_address, 'destination_number', o.destination_number,
    'destination_neighborhood', o.destination_neighborhood,
    'destination_city', o.destination_city, 'destination_state', o.destination_state,
    'required_vehicle_type', o.required_vehicle_type, 'required_body_type', o.required_body_type,
    'required_axles', o.required_axles, 'required_capacity_kg', o.required_capacity_kg,
    'cargo_product', o.cargo_product, 'cargo_description', o.cargo_description, 'cargo_type', o.cargo_type,
    'cargo_weight_kg', o.cargo_weight_kg, 'volumes', o.volumes,
    'distance_km', o.distance_km, 'estimated_minutes', o.estimated_minutes,
    'special_requirements', o.special_requirements, 'helpers_required', o.helpers_required,
    'start_release_at', o.start_release_at, 'early_start_at', o.early_start_at,
    'rescheduled_at', o.reservation_rescheduled_at);
$$;
REVOKE ALL ON FUNCTION public.reservation_card(public.orders, numeric, uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_my_reservations()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'server_now', clock_timestamp(),
    'late_tolerance_minutes', (public.reservation_rules()->>'late_tolerance_minutes')::int,
    'accepted', coalesce((
      SELECT jsonb_agg(public.reservation_card(o, o.driver_amount, NULL, NULL) ORDER BY o.pickup_window_start NULLS LAST)
        FROM public.orders o
       WHERE o.driver_id = v_uid AND o.schedule_mode = 'scheduled' AND o.deleted_at IS NULL
         AND o.status::text NOT IN ('delivered','finalized','cancelled')), '[]'::jsonb),
    'available', coalesce((
      SELECT jsonb_agg(public.reservation_card(o, f.offered_price, f.id, f.status::text) ORDER BY o.pickup_window_start NULLS LAST)
        FROM public.freight_offers f JOIN public.orders o ON o.id = f.order_id
       WHERE f.driver_id = v_uid AND f.status IN ('pending','negotiating')
         AND o.schedule_mode = 'scheduled' AND o.driver_id IS NULL AND o.deleted_at IS NULL
         AND o.status::text NOT IN ('delivered','finalized','cancelled')), '[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.get_my_reservations() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_reservations() TO authenticated;

CREATE OR REPLACE FUNCTION public.server_time()
RETURNS timestamptz LANGUAGE sql STABLE SET search_path TO 'public' AS $$ SELECT clock_timestamp(); $$;
REVOKE ALL ON FUNCTION public.server_time() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.server_time() TO authenticated;

-- A oferta completa informa quando o frete é uma reserva.
DO $$
DECLARE def text := pg_get_functiondef('public.get_driver_offer(uuid)'::regprocedure);
BEGIN
  IF position('schedule_mode' in def) = 0 THEN
    def := replace(def, '''pickup_window_start'', o.pickup_window_start,',
      '''schedule_mode'', o.schedule_mode, ''start_release_at'', o.start_release_at, ''pickup_window_start'', o.pickup_window_start,');
    IF position('schedule_mode' in def) = 0 THEN
      RAISE EXCEPTION 'get_driver_offer definition changed unexpectedly';
    END IF;
    EXECUTE def;
  END IF;
END $$;

-- Rotina periódica: lembretes ao motorista e alerta de atraso à operação, sem duplicar avisos.
CREATE OR REPLACE FUNCTION public.process_reservation_schedule()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  r jsonb := public.reservation_rules();
  v_tol int := (r->>'late_tolerance_minutes')::int;
  o record;
  v_due int;
  v_id uuid;
  v_route text;
  v_title text;
  v_lead text;
  v_sent int := 0;
  v_late int := 0;
BEGIN
  FOR o IN
    SELECT id, code, driver_id, status::text AS st, pickup_window_start AS p, start_release_at AS rel,
           origin_city, origin_state, destination_city, destination_state
      FROM public.orders
     WHERE schedule_mode = 'scheduled' AND deleted_at IS NULL AND driver_id IS NOT NULL
       AND pickup_window_start IS NOT NULL
       AND pickup_window_start BETWEEN now() - interval '2 days' AND now() + interval '8 days'
       AND status::text IN ('driver_assigned','en_route_pickup','in_transit_to_pickup','near_pickup','arriving_pickup')
  LOOP
    v_route := coalesce(nullif(concat_ws('/', o.origin_city, o.origin_state), ''), 'Coleta') || ' → '
            || coalesce(nullif(concat_ws('/', o.destination_city, o.destination_state), ''), 'Entrega');

    IF o.st = 'driver_assigned' AND now() < o.p THEN
      SELECT min(m) INTO v_due FROM (SELECT e::int AS m FROM jsonb_array_elements_text(r->'reminder_minutes') e) s
       WHERE now() >= o.p - make_interval(mins => m) AND now() < o.p - make_interval(mins => m) + interval '20 minutes';
      IF v_due IS NOT NULL THEN
        v_id := NULL;
        INSERT INTO public.reservation_notices(order_id, driver_id, kind, pickup_at)
        VALUES (o.id, o.driver_id, 'reminder_' || v_due, o.p) ON CONFLICT DO NOTHING RETURNING id INTO v_id;
        IF v_id IS NOT NULL THEN
          v_lead := CASE WHEN v_due % 1440 = 0 THEN CASE WHEN v_due = 1440 THEN 'amanhã' ELSE 'em ' || (v_due / 1440) || ' dias' END
                         WHEN v_due % 60 = 0 THEN 'em ' || (v_due / 60) || CASE WHEN v_due = 60 THEN ' hora' ELSE ' horas' END
                         ELSE 'em ' || v_due || ' minutos' END;
          v_title := CASE WHEN v_due >= 1440 THEN 'Lembrete: reserva ' || v_lead
                          WHEN v_due > 60 THEN 'Prepare-se: reserva ' || v_lead
                          ELSE 'Reserva ' || v_lead END;
          INSERT INTO public.notifications(user_id, type, title, body, data)
          VALUES (o.driver_id, 'reservation_reminder', v_title,
            'Frete ' || o.code || ' · ' || public.reservation_when(o.p) || ' · ' || v_route || '.'
              || CASE WHEN o.rel IS NOT NULL AND o.rel <= now() THEN ' Já liberada: prepare-se e inicie o deslocamento.'
                      WHEN v_due <= 120 THEN ' Prepare-se para o frete.' ELSE '' END,
            jsonb_build_object('order_id', o.id, 'code', o.code, 'pickup_at', o.p, 'minutes', v_due));
          v_sent := v_sent + 1;
        END IF;
      END IF;
    END IF;

    IF o.st = 'driver_assigned' AND (r->>'notify_at_time')::boolean
       AND now() >= o.p AND now() < o.p + interval '20 minutes' THEN
      v_id := NULL;
      INSERT INTO public.reservation_notices(order_id, driver_id, kind, pickup_at)
      VALUES (o.id, o.driver_id, 'at_time', o.p) ON CONFLICT DO NOTHING RETURNING id INTO v_id;
      IF v_id IS NOT NULL THEN
        INSERT INTO public.notifications(user_id, type, title, body, data)
        VALUES (o.driver_id, 'reservation_released', 'Reserva liberada para iniciar',
          'Frete ' || o.code || ' · ' || public.reservation_when(o.p) || ' · ' || v_route || '. Inicie o frete agora.',
          jsonb_build_object('order_id', o.id, 'code', o.code, 'pickup_at', o.p));
        v_sent := v_sent + 1;
      END IF;
    END IF;

    IF now() > o.p + make_interval(mins => v_tol) THEN
      v_id := NULL;
      INSERT INTO public.reservation_notices(order_id, driver_id, kind, pickup_at)
      VALUES (o.id, o.driver_id, 'late', o.p) ON CONFLICT DO NOTHING RETURNING id INTO v_id;
      IF v_id IS NOT NULL THEN
        INSERT INTO public.incidents(order_id, type, description, severity, alert_key, alert_metadata)
        VALUES (o.id, 'reservation_late',
          CASE WHEN o.st = 'driver_assigned'
               THEN 'Atraso na reserva: o motorista não iniciou o frete previsto para ' || public.reservation_when(o.p)
               ELSE 'Atraso na reserva: o motorista não chegou à coleta prevista para ' || public.reservation_when(o.p) END,
          'high',
          o.id::text || ':reservation_late:' || to_char(o.p AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
          jsonb_build_object('started_at', o.p, 'driver_id', o.driver_id, 'absent', o.st = 'driver_assigned',
            'tolerance_minutes', v_tol))
        ON CONFLICT (alert_key) WHERE alert_key IS NOT NULL DO NOTHING;
        INSERT INTO public.order_events(order_id, event_type, payload)
        VALUES (o.id, 'reservation_late', jsonb_build_object('driver_id', o.driver_id, 'pickup_at', o.p,
          'absent', o.st = 'driver_assigned', 'tolerance_minutes', v_tol));
        v_late := v_late + 1;
      END IF;
    END IF;
  END LOOP;
  -- Sem reservas confirmadas pendentes, a verificação se desliga até a próxima reserva aceita.
  PERFORM pg_advisory_xact_lock(hashtext('reservation-schedule'));
  IF NOT EXISTS (
    SELECT 1 FROM public.orders
     WHERE schedule_mode = 'scheduled' AND deleted_at IS NULL AND driver_id IS NOT NULL
       AND pickup_window_start IS NOT NULL AND pickup_window_start > now() - interval '2 days'
       AND status::text IN ('driver_assigned','en_route_pickup','in_transit_to_pickup','near_pickup','arriving_pickup'))
     AND EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'reservation-schedule') THEN
    PERFORM cron.unschedule('reservation-schedule');
  END IF;
  RETURN jsonb_build_object('notices', v_sent, 'late', v_late);
END;
$$;
REVOKE ALL ON FUNCTION public.process_reservation_schedule() FROM PUBLIC, anon, authenticated;

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;

-- A verificação só fica ligada enquanto existe reserva confirmada ainda não coletada.
CREATE OR REPLACE FUNCTION public.arm_reservation_schedule()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  BEGIN
    PERFORM pg_advisory_xact_lock(hashtext('reservation-schedule'));
    IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'reservation-schedule') THEN
      PERFORM cron.schedule('reservation-schedule', '3-59/5 * * * *', 'SELECT public.process_reservation_schedule()');
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'reservation schedule not armed: %', SQLERRM;
  END;
  RETURN NULL;
END;
$$;
CREATE TRIGGER reservation_schedule_arm
  AFTER INSERT OR UPDATE OF driver_id, schedule_mode, status, pickup_window_start ON public.orders
  FOR EACH ROW WHEN (NEW.schedule_mode = 'scheduled' AND NEW.driver_id IS NOT NULL AND NEW.status = 'driver_assigned')
  EXECUTE FUNCTION public.arm_reservation_schedule();
