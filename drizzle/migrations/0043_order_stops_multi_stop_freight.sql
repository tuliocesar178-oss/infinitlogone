CREATE TABLE public.order_stops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  sequence integer NOT NULL CHECK (sequence > 0),
  kind text NOT NULL CHECK (kind IN ('pickup','partial_unload','final_delivery','operational')),
  client_id uuid,
  company_name text, place_name text,
  zip text, street text, number text, complement text, neighborhood text, city text, state text, reference text,
  address text,
  lat double precision, lng double precision, location_details jsonb,
  contact_name text, contact_phone text,
  planned_at timestamptz, notes text,
  planned_volumes integer CHECK (planned_volumes IS NULL OR planned_volumes >= 0),
  planned_weight_kg numeric CHECK (planned_weight_kg IS NULL OR planned_weight_kg >= 0),
  materials text,
  required boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','en_route','arrived','working','confirmed','done','skipped')),
  started_at timestamptz, arrived_at timestamptz, work_started_at timestamptz, confirmed_at timestamptz, completed_at timestamptz,
  actual_volumes integer CHECK (actual_volumes IS NULL OR actual_volumes >= 0),
  actual_weight_kg numeric CHECK (actual_weight_kg IS NULL OR actual_weight_kg >= 0),
  divergence_note text, receiver_name text, receiver_document text,
  added_during_trip boolean NOT NULL DEFAULT false,
  authorization_reason text, authorized_by uuid, authorized_at timestamptz,
  skip_reason text, skipped_by uuid,
  created_by uuid, updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT order_stops_sequence_unique UNIQUE (order_id, sequence) DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX order_stops_client_idx ON public.order_stops (client_id) WHERE client_id IS NOT NULL;

CREATE TABLE public.order_stop_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  stop_id uuid,
  event_type text NOT NULL,
  actor_id uuid,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX order_stop_events_order_idx ON public.order_stop_events (order_id, created_at DESC);

GRANT SELECT ON public.order_stops, public.order_stop_events TO authenticated;
GRANT ALL ON public.order_stops, public.order_stop_events TO service_role;
ALTER TABLE public.order_stops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_stop_events ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER order_stops_set_updated_at BEFORE UPDATE ON public.order_stops FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

CREATE OR REPLACE FUNCTION public.can_read_order_stop(_order uuid, _client uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND (
    public.is_staff(auth.uid()) OR public.can_manage_operation_board(auth.uid()) OR public.is_finance(auth.uid())
    OR EXISTS (SELECT 1 FROM public.orders o WHERE o.id = _order AND o.driver_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.freight_offers f WHERE f.order_id = _order AND f.driver_id = auth.uid() AND f.status::text IN ('pending','negotiating'))
    OR CASE WHEN _client IS NOT NULL THEN public.owns_client_registration(_client)
       ELSE EXISTS (SELECT 1 FROM public.orders o WHERE o.id = _order AND (o.client_id = auth.uid() OR public.owns_client_registration(o.client_id))) END
  );
$$;
CREATE OR REPLACE FUNCTION public.can_read_stop(_stop uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT public.can_read_order_stop(s.order_id, s.client_id) FROM public.order_stops s WHERE s.id = _stop),
                  auth.uid() IS NOT NULL AND public.is_staff(auth.uid()));
$$;
CREATE OR REPLACE FUNCTION public.can_read_stop_file(_name text) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE parts text[] := storage.foldername(_name); v uuid;
BEGIN
  IF parts[2] IS DISTINCT FROM 'stops' THEN RETURN true; END IF;
  BEGIN v := parts[3]::uuid; EXCEPTION WHEN OTHERS THEN RETURN false; END;
  RETURN public.can_read_stop(v);
END $$;
REVOKE EXECUTE ON FUNCTION public.can_read_order_stop(uuid, uuid), public.can_read_stop(uuid), public.can_read_stop_file(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_read_order_stop(uuid, uuid), public.can_read_stop(uuid), public.can_read_stop_file(text) TO authenticated, service_role;

CREATE POLICY "Authorized people read order stops" ON public.order_stops FOR SELECT TO authenticated
  USING (public.can_read_order_stop(order_id, client_id));
CREATE POLICY "Team reads stop history" ON public.order_stop_events FOR SELECT TO authenticated
  USING ((SELECT public.is_staff((SELECT auth.uid()))) OR (SELECT public.can_manage_operation_board((SELECT auth.uid()))));

-- Evidence per stop
ALTER TABLE public.order_attachments ADD COLUMN stop_id uuid REFERENCES public.order_stops(id) ON DELETE SET NULL;
CREATE INDEX order_attachments_stop_idx ON public.order_attachments (stop_id) WHERE stop_id IS NOT NULL;
CREATE OR REPLACE FUNCTION public.guard_attachment_stop() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.stop_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.order_stops s WHERE s.id = NEW.stop_id AND s.order_id = NEW.order_id) THEN
    RAISE EXCEPTION 'A parada informada não pertence a este frete.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER attachment_stop_guard BEFORE INSERT OR UPDATE OF stop_id, order_id ON public.order_attachments FOR EACH ROW EXECUTE FUNCTION public.guard_attachment_stop();
CREATE POLICY "stop_attachments_scope" ON public.order_attachments AS RESTRICTIVE FOR SELECT TO authenticated
  USING (stop_id IS NULL OR public.can_read_stop(stop_id));
CREATE POLICY "Stop client reads stop attachments" ON public.order_attachments FOR SELECT TO authenticated
  USING (stop_id IS NOT NULL AND public.can_read_stop(stop_id));
CREATE POLICY "order_files_stop_scope" ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated
  USING (bucket_id <> 'order-files' OR public.can_read_stop_file(name));
CREATE POLICY "order_files_stop_client_read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'order-files' AND (storage.foldername(name))[2] = 'stops' AND public.can_read_stop_file(name));

-- Final unloading and delivery wait for the required stops
CREATE OR REPLACE FUNCTION public.guard_order_stops_completion() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_seq int; v_name text;
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status OR NEW.status::text NOT IN ('unloading','delivered','finalized') THEN RETURN NEW; END IF;
  SELECT s.sequence, coalesce(s.place_name, s.company_name, s.city, 'sem nome') INTO v_seq, v_name
    FROM public.order_stops s WHERE s.order_id = NEW.id AND s.required AND s.status NOT IN ('done','skipped') ORDER BY s.sequence LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Paradas pendentes: conclua a parada % (%) antes da entrega final, ou peça à equipe o encerramento parcial.', v_seq, v_name;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER order_stops_completion_guard BEFORE UPDATE OF status ON public.orders FOR EACH ROW EXECUTE FUNCTION public.guard_order_stops_completion();

-- Team saves the whole sequence in one transaction
CREATE OR REPLACE FUNCTION public.save_order_stops(_order uuid, _stops jsonb, _reason text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid(); v_status text; v_started boolean; v_item jsonb; v_ord bigint; v_id uuid;
  v_old public.order_stops; v_new public.order_stops; v_ids uuid[] := '{}'; v_before uuid[]; v_kept uuid[]; v_after uuid[];
  v_reason text := nullif(btrim(coalesce(_reason, '')), ''); v_changed jsonb; r public.order_stops; v_kind text;
BEGIN
  IF v_uid IS NULL OR NOT public.is_staff(v_uid) THEN RAISE EXCEPTION 'Apenas a equipe logística altera as paradas do frete.'; END IF;
  IF _stops IS NULL OR jsonb_typeof(_stops) <> 'array' THEN RAISE EXCEPTION 'Lista de paradas inválida.'; END IF;
  IF jsonb_array_length(_stops) > 20 THEN RAISE EXCEPTION 'Limite de 20 paradas por frete.'; END IF;
  IF v_reason IS NOT NULL AND length(v_reason) < 10 THEN RAISE EXCEPTION 'Descreva o motivo com pelo menos 10 caracteres.'; END IF;
  SELECT status::text INTO v_status FROM public.orders WHERE id = _order FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Frete não encontrado.'; END IF;
  IF v_status IN ('delivered','finalized','cancelled') THEN RAISE EXCEPTION 'Frete encerrado: as paradas não podem mais ser alteradas.'; END IF;
  v_started := v_status NOT IN ('planning','created','preparing','awaiting_driver','negotiating','driver_assigned');
  SELECT coalesce(array_agg(id ORDER BY sequence), '{}') INTO v_before FROM public.order_stops WHERE order_id = _order;

  FOR v_item IN SELECT value FROM jsonb_array_elements(_stops) LOOP
    v_ids := v_ids || coalesce(nullif(v_item->>'id', '')::uuid, gen_random_uuid());
  END LOOP;
  IF (SELECT count(DISTINCT x) FROM unnest(v_ids) x) <> cardinality(v_ids) THEN RAISE EXCEPTION 'Parada repetida na lista.'; END IF;

  FOR r IN SELECT * FROM public.order_stops WHERE order_id = _order AND NOT (id = ANY (v_ids)) LOOP
    IF v_started OR r.status <> 'pending' THEN
      RAISE EXCEPTION 'A parada % não pode ser removida depois do início da viagem. Use o encerramento parcial autorizado.', r.sequence;
    END IF;
    DELETE FROM public.order_stops WHERE id = r.id;
    INSERT INTO public.order_stop_events(order_id, stop_id, event_type, actor_id, payload)
      VALUES (_order, r.id, 'stop_removed', v_uid, jsonb_build_object('stop', to_jsonb(r), 'reason', v_reason));
  END LOOP;

  FOR v_item, v_ord IN SELECT value, ordinality FROM jsonb_array_elements(_stops) WITH ORDINALITY LOOP
    v_id := v_ids[v_ord];
    v_kind := v_item->>'kind';
    IF v_kind IS NULL OR v_kind NOT IN ('pickup','partial_unload','final_delivery','operational') THEN RAISE EXCEPTION 'Parada %: escolha o tipo da parada.', v_ord; END IF;
    SELECT * INTO v_old FROM public.order_stops WHERE id = v_id;
    IF FOUND THEN
      IF v_old.order_id <> _order THEN RAISE EXCEPTION 'Parada de outro frete.'; END IF;
      IF v_old.status <> 'pending' THEN
        UPDATE public.order_stops SET sequence = v_ord::int WHERE id = v_id AND sequence <> v_ord::int;
        CONTINUE;
      END IF;
      UPDATE public.order_stops SET
        sequence = v_ord::int, kind = v_kind, client_id = nullif(v_item->>'client_id', '')::uuid,
        company_name = nullif(btrim(v_item->>'company_name'), ''), place_name = nullif(btrim(v_item->>'place_name'), ''),
        zip = nullif(btrim(v_item->>'zip'), ''), street = nullif(btrim(v_item->>'street'), ''), number = nullif(btrim(v_item->>'number'), ''),
        complement = nullif(btrim(v_item->>'complement'), ''), neighborhood = nullif(btrim(v_item->>'neighborhood'), ''),
        city = nullif(btrim(v_item->>'city'), ''), state = nullif(btrim(v_item->>'state'), ''), reference = nullif(btrim(v_item->>'reference'), ''),
        address = nullif(btrim(v_item->>'address'), ''), lat = nullif(v_item->>'lat', '')::double precision, lng = nullif(v_item->>'lng', '')::double precision,
        location_details = CASE WHEN jsonb_typeof(v_item->'location_details') = 'object' THEN v_item->'location_details' END,
        contact_name = nullif(btrim(v_item->>'contact_name'), ''), contact_phone = nullif(btrim(v_item->>'contact_phone'), ''),
        planned_at = nullif(v_item->>'planned_at', '')::timestamptz, notes = nullif(btrim(v_item->>'notes'), ''),
        planned_volumes = nullif(v_item->>'planned_volumes', '')::int, planned_weight_kg = nullif(v_item->>'planned_weight_kg', '')::numeric,
        materials = nullif(btrim(v_item->>'materials'), ''), required = coalesce((v_item->>'required')::boolean, v_kind <> 'operational'),
        updated_by = v_uid
      WHERE id = v_id RETURNING * INTO v_new;
      SELECT coalesce(jsonb_object_agg(n.key, jsonb_build_object('de', o.value, 'para', n.value)), '{}'::jsonb) INTO v_changed
        FROM jsonb_each(to_jsonb(v_new)) n JOIN jsonb_each(to_jsonb(v_old)) o USING (key)
        WHERE n.value IS DISTINCT FROM o.value AND n.key NOT IN ('updated_at','updated_by','sequence');
      IF v_changed <> '{}'::jsonb THEN
        IF v_started AND v_reason IS NULL THEN RAISE EXCEPTION 'Alterar uma parada durante a operação exige o motivo da autorização.'; END IF;
        INSERT INTO public.order_stop_events(order_id, stop_id, event_type, actor_id, payload)
          VALUES (_order, v_id,
            CASE WHEN v_changed ?| ARRAY['street','number','complement','neighborhood','city','state','zip','address','lat','lng'] THEN 'stop_address_changed' ELSE 'stop_edited' END,
            v_uid, jsonb_build_object('changes', v_changed, 'reason', v_reason, 'sequence', v_ord));
      END IF;
    ELSE
      IF v_started AND v_reason IS NULL THEN RAISE EXCEPTION 'Incluir uma parada durante a operação exige autorização da equipe, com o motivo registrado.'; END IF;
      INSERT INTO public.order_stops (id, order_id, sequence, kind, client_id, company_name, place_name, zip, street, number, complement, neighborhood, city, state,
        reference, address, lat, lng, location_details, contact_name, contact_phone, planned_at, notes, planned_volumes, planned_weight_kg, materials, required,
        added_during_trip, authorization_reason, authorized_by, authorized_at, created_by, updated_by)
      VALUES (v_id, _order, v_ord::int, v_kind, nullif(v_item->>'client_id', '')::uuid,
        nullif(btrim(v_item->>'company_name'), ''), nullif(btrim(v_item->>'place_name'), ''),
        nullif(btrim(v_item->>'zip'), ''), nullif(btrim(v_item->>'street'), ''), nullif(btrim(v_item->>'number'), ''),
        nullif(btrim(v_item->>'complement'), ''), nullif(btrim(v_item->>'neighborhood'), ''), nullif(btrim(v_item->>'city'), ''), nullif(btrim(v_item->>'state'), ''),
        nullif(btrim(v_item->>'reference'), ''), nullif(btrim(v_item->>'address'), ''), nullif(v_item->>'lat', '')::double precision, nullif(v_item->>'lng', '')::double precision,
        CASE WHEN jsonb_typeof(v_item->'location_details') = 'object' THEN v_item->'location_details' END,
        nullif(btrim(v_item->>'contact_name'), ''), nullif(btrim(v_item->>'contact_phone'), ''), nullif(v_item->>'planned_at', '')::timestamptz,
        nullif(btrim(v_item->>'notes'), ''), nullif(v_item->>'planned_volumes', '')::int, nullif(v_item->>'planned_weight_kg', '')::numeric,
        nullif(btrim(v_item->>'materials'), ''), coalesce((v_item->>'required')::boolean, v_kind <> 'operational'),
        v_started, CASE WHEN v_started THEN v_reason END, CASE WHEN v_started THEN v_uid END, CASE WHEN v_started THEN now() END, v_uid, v_uid);
      INSERT INTO public.order_stop_events(order_id, stop_id, event_type, actor_id, payload)
        VALUES (_order, v_id, CASE WHEN v_started THEN 'stop_authorized' ELSE 'stop_added' END, v_uid,
          jsonb_build_object('sequence', v_ord, 'kind', v_kind, 'place', coalesce(v_item->>'place_name', v_item->>'company_name'), 'reason', v_reason));
    END IF;
  END LOOP;

  SELECT coalesce(array_agg(x ORDER BY o), '{}') INTO v_kept FROM unnest(v_before) WITH ORDINALITY u(x, o) WHERE x = ANY (v_ids);
  SELECT coalesce(array_agg(x ORDER BY o), '{}') INTO v_after FROM unnest(v_ids) WITH ORDINALITY u(x, o) WHERE x = ANY (v_before);
  IF v_kept <> v_after THEN
    IF v_started AND v_reason IS NULL THEN RAISE EXCEPTION 'Reordenar as paradas durante a operação exige o motivo da autorização.'; END IF;
    INSERT INTO public.order_stop_events(order_id, event_type, actor_id, payload)
      VALUES (_order, 'sequence_changed', v_uid, jsonb_build_object('before', to_jsonb(v_kept), 'after', to_jsonb(v_after), 'reason', v_reason));
  END IF;
  RETURN jsonb_build_object('ok', true, 'count', cardinality(v_ids));
END $$;

-- Driver advances only the next stop, step by step
CREATE OR REPLACE FUNCTION public.driver_stop_action(_stop uuid, _action text, _data jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid(); v_s public.order_stops; v_driver uuid; v_status text; v_next uuid; v_test boolean := public.test_mode_enabled();
  v_w numeric; v_v int; v_note text; v_recv text; v_div boolean := false; v_delivery boolean;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Sessão expirada. Entre novamente.'; END IF;
  SELECT * INTO v_s FROM public.order_stops WHERE id = _stop FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Parada não encontrada.'; END IF;
  SELECT driver_id, status::text INTO v_driver, v_status FROM public.orders WHERE id = v_s.order_id;
  IF v_driver IS DISTINCT FROM v_uid THEN RAISE EXCEPTION 'Esta parada não pertence a um frete seu.'; END IF;
  IF v_status NOT IN ('in_transit','near_destination','arriving_destination','at_destination') THEN
    RAISE EXCEPTION 'As paradas ficam disponíveis depois da coleta inicial, com a viagem iniciada.';
  END IF;
  IF v_s.status IN ('done','skipped') THEN RAISE EXCEPTION 'Esta parada já foi encerrada.'; END IF;
  SELECT id INTO v_next FROM public.order_stops WHERE order_id = v_s.order_id AND status NOT IN ('done','skipped') ORDER BY sequence LIMIT 1;
  IF v_next IS DISTINCT FROM _stop THEN RAISE EXCEPTION 'Conclua primeiro a parada anterior: as paradas seguem a ordem definida pela equipe.'; END IF;
  v_delivery := v_s.kind IN ('partial_unload','final_delivery');
  v_note := nullif(btrim(coalesce(_data->>'divergence_note', '')), '');

  IF _action = 'start' THEN
    IF v_s.status <> 'pending' THEN RAISE EXCEPTION 'Esta parada já foi iniciada.'; END IF;
    UPDATE public.order_stops SET status = 'en_route', started_at = now(), updated_by = v_uid WHERE id = _stop;
  ELSIF _action = 'arrive' THEN
    IF v_s.status <> 'en_route' THEN RAISE EXCEPTION 'Toque em INICIAR PARADA antes de confirmar a chegada.'; END IF;
    UPDATE public.order_stops SET status = 'arrived', arrived_at = now(), updated_by = v_uid WHERE id = _stop;
  ELSIF _action = 'begin' THEN
    IF v_s.kind = 'operational' THEN RAISE EXCEPTION 'Parada operacional não tem coleta nem descarga.'; END IF;
    IF v_s.status <> 'arrived' THEN RAISE EXCEPTION 'Confirme a chegada antes de iniciar a coleta ou a descarga.'; END IF;
    UPDATE public.order_stops SET status = 'working', work_started_at = now(), updated_by = v_uid WHERE id = _stop;
  ELSIF _action = 'confirm' THEN
    IF v_s.kind = 'operational' THEN RAISE EXCEPTION 'Parada operacional não tem carga para confirmar.'; END IF;
    IF v_s.status NOT IN ('working','confirmed') THEN RAISE EXCEPTION 'Inicie a coleta ou a descarga antes de confirmar a carga.'; END IF;
    v_w := nullif(_data->>'actual_weight_kg', '')::numeric; v_v := nullif(_data->>'actual_volumes', '')::int;
    v_recv := nullif(btrim(coalesce(_data->>'receiver_name', '')), '');
    IF coalesce(v_w, 0) < 0 OR coalesce(v_v, 0) < 0 THEN RAISE EXCEPTION 'Quantidade inválida.'; END IF;
    IF NOT v_test THEN
      IF v_s.planned_weight_kg IS NOT NULL AND v_w IS NULL THEN RAISE EXCEPTION 'Informe o peso efetivamente movimentado nesta parada.'; END IF;
      IF v_s.planned_volumes IS NOT NULL AND v_v IS NULL THEN RAISE EXCEPTION 'Informe a quantidade de volumes efetivamente movimentada nesta parada.'; END IF;
      IF v_w IS NULL AND v_v IS NULL THEN RAISE EXCEPTION 'Informe o peso ou a quantidade de volumes desta parada.'; END IF;
      IF v_delivery AND v_recv IS NULL THEN RAISE EXCEPTION 'Informe quem recebeu a carga.'; END IF;
    END IF;
    v_div := (v_s.planned_weight_kg IS NOT NULL AND v_w IS NOT NULL AND v_w <> v_s.planned_weight_kg)
          OR (v_s.planned_volumes IS NOT NULL AND v_v IS NOT NULL AND v_v <> v_s.planned_volumes);
    IF v_div AND length(coalesce(v_note, '')) < 5 THEN RAISE EXCEPTION 'A quantidade difere do previsto. Registre a divergência antes de confirmar.'; END IF;
    UPDATE public.order_stops SET status = 'confirmed', confirmed_at = now(), actual_weight_kg = v_w, actual_volumes = v_v,
      receiver_name = coalesce(v_recv, receiver_name), receiver_document = coalesce(nullif(btrim(coalesce(_data->>'receiver_document', '')), ''), receiver_document),
      divergence_note = coalesce(v_note, divergence_note), updated_by = v_uid WHERE id = _stop;
  ELSIF _action = 'divergence' THEN
    IF v_s.status NOT IN ('arrived','working','confirmed') THEN RAISE EXCEPTION 'Confirme a chegada antes de registrar a divergência.'; END IF;
    IF length(coalesce(v_note, '')) < 5 THEN RAISE EXCEPTION 'Descreva a divergência.'; END IF;
    UPDATE public.order_stops SET divergence_note = concat_ws(E'\n', divergence_note, v_note), updated_by = v_uid WHERE id = _stop;
    v_div := true;
  ELSIF _action = 'finish' THEN
    IF v_s.kind = 'operational' THEN
      IF v_s.status <> 'arrived' THEN RAISE EXCEPTION 'Confirme a chegada antes de finalizar a parada.'; END IF;
    ELSE
      IF v_s.status <> 'confirmed' THEN RAISE EXCEPTION 'Confirme a carga antes de finalizar a parada.'; END IF;
      IF NOT v_test AND NOT EXISTS (SELECT 1 FROM public.order_attachments a WHERE a.stop_id = _stop
            AND (NOT v_delivery OR a.kind IN ('canhoto','foto_entrega','comprovante_recebimento','assinatura'))) THEN
        RAISE EXCEPTION 'Envie o comprovante desta parada antes de finalizar.';
      END IF;
    END IF;
    UPDATE public.order_stops SET status = 'done', completed_at = now(), updated_by = v_uid WHERE id = _stop;
  ELSE
    RAISE EXCEPTION 'Ação desconhecida.';
  END IF;

  INSERT INTO public.order_stop_events(order_id, stop_id, event_type, actor_id, payload)
    VALUES (v_s.order_id, _stop, CASE WHEN _action = 'divergence' THEN 'stop_divergence' ELSE 'stop_' || _action END, v_uid,
      jsonb_build_object('sequence', v_s.sequence, 'kind', v_s.kind, 'lat', nullif(_data->>'lat', '')::double precision, 'lng', nullif(_data->>'lng', '')::double precision,
        'actual_weight_kg', v_w, 'actual_volumes', v_v, 'planned_weight_kg', v_s.planned_weight_kg, 'planned_volumes', v_s.planned_volumes,
        'divergence', v_div, 'divergence_note', v_note, 'test_mode', v_test));
  SELECT * INTO v_s FROM public.order_stops WHERE id = _stop;
  RETURN to_jsonb(v_s);
END $$;

CREATE OR REPLACE FUNCTION public.staff_adjust_stop(_stop uuid, _data jsonb, _reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_old public.order_stops; v_new public.order_stops; v_reason text := nullif(btrim(coalesce(_reason, '')), '');
BEGIN
  IF v_uid IS NULL OR NOT public.is_staff(v_uid) THEN RAISE EXCEPTION 'Apenas a equipe logística ajusta as quantidades da parada.'; END IF;
  IF v_reason IS NULL OR length(v_reason) < 10 THEN RAISE EXCEPTION 'Descreva o motivo do ajuste com pelo menos 10 caracteres.'; END IF;
  SELECT * INTO v_old FROM public.order_stops WHERE id = _stop FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Parada não encontrada.'; END IF;
  IF v_old.status NOT IN ('confirmed','done') THEN RAISE EXCEPTION 'Só é possível ajustar quantidades de uma parada já confirmada pelo motorista.'; END IF;
  UPDATE public.order_stops SET
    actual_weight_kg = CASE WHEN _data ? 'actual_weight_kg' THEN nullif(_data->>'actual_weight_kg', '')::numeric ELSE actual_weight_kg END,
    actual_volumes = CASE WHEN _data ? 'actual_volumes' THEN nullif(_data->>'actual_volumes', '')::int ELSE actual_volumes END,
    receiver_name = CASE WHEN _data ? 'receiver_name' THEN nullif(btrim(_data->>'receiver_name'), '') ELSE receiver_name END,
    updated_by = v_uid
  WHERE id = _stop RETURNING * INTO v_new;
  INSERT INTO public.order_stop_events(order_id, stop_id, event_type, actor_id, payload)
    VALUES (v_old.order_id, _stop, 'stop_adjusted', v_uid, jsonb_build_object('reason', v_reason, 'sequence', v_old.sequence,
      'before', jsonb_build_object('actual_weight_kg', v_old.actual_weight_kg, 'actual_volumes', v_old.actual_volumes, 'receiver_name', v_old.receiver_name),
      'after', jsonb_build_object('actual_weight_kg', v_new.actual_weight_kg, 'actual_volumes', v_new.actual_volumes, 'receiver_name', v_new.receiver_name)));
END $$;

CREATE OR REPLACE FUNCTION public.authorize_stop_skip(_order uuid, _stop uuid, _reason text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_reason text := nullif(btrim(coalesce(_reason, '')), ''); r public.order_stops; v_n int := 0;
BEGIN
  IF v_uid IS NULL OR NOT public.is_staff(v_uid) THEN RAISE EXCEPTION 'Apenas a equipe logística autoriza o encerramento parcial.'; END IF;
  IF v_reason IS NULL OR length(v_reason) < 10 THEN RAISE EXCEPTION 'Descreva o motivo do encerramento parcial com pelo menos 10 caracteres.'; END IF;
  FOR r IN SELECT * FROM public.order_stops WHERE order_id = _order AND (_stop IS NULL OR id = _stop) AND status NOT IN ('done','skipped') ORDER BY sequence FOR UPDATE LOOP
    UPDATE public.order_stops SET status = 'skipped', skip_reason = v_reason, skipped_by = v_uid, completed_at = now(), updated_by = v_uid WHERE id = r.id;
    INSERT INTO public.order_stop_events(order_id, stop_id, event_type, actor_id, payload)
      VALUES (_order, r.id, 'stop_skipped', v_uid, jsonb_build_object('reason', v_reason, 'sequence', r.sequence, 'previous_status', r.status));
    v_n := v_n + 1;
  END LOOP;
  IF v_n = 0 THEN RAISE EXCEPTION 'Nenhuma parada pendente para encerrar.'; END IF;
  RETURN v_n;
END $$;

-- A client that owns only some stops of a shared freight sees just those stops
CREATE OR REPLACE FUNCTION public.get_my_stop_deliveries() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'order_id', o.id, 'order_code', o.code, 'order_status', o.status,
      'origin', nullif(concat_ws(' / ', o.origin_city, o.origin_state), ''),
      'sequence', s.sequence, 'kind', s.kind, 'company_name', s.company_name, 'place_name', s.place_name,
      'address', s.address, 'city', s.city, 'state', s.state, 'status', s.status, 'planned_at', s.planned_at,
      'started_at', s.started_at, 'arrived_at', s.arrived_at, 'completed_at', s.completed_at,
      'planned_weight_kg', s.planned_weight_kg, 'actual_weight_kg', s.actual_weight_kg,
      'planned_volumes', s.planned_volumes, 'actual_volumes', s.actual_volumes,
      'materials', s.materials, 'receiver_name', s.receiver_name, 'divergence_note', s.divergence_note
    ) ORDER BY o.created_at DESC, s.sequence), '[]'::jsonb)
  FROM public.order_stops s JOIN public.orders o ON o.id = s.order_id
  WHERE auth.uid() IS NOT NULL AND s.client_id IS NOT NULL AND public.owns_client_registration(s.client_id)
    AND NOT coalesce(o.client_id = auth.uid() OR public.owns_client_registration(o.client_id), false)
    AND o.status::text NOT IN ('planning','created','preparing','cancelled')
    AND (o.deleted_at IS NULL OR o.status::text IN ('delivered','finalized'));
$$;

REVOKE EXECUTE ON FUNCTION public.save_order_stops(uuid, jsonb, text), public.driver_stop_action(uuid, text, jsonb),
  public.staff_adjust_stop(uuid, jsonb, text), public.authorize_stop_skip(uuid, uuid, text), public.get_my_stop_deliveries() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_order_stops(uuid, jsonb, text), public.driver_stop_action(uuid, text, jsonb),
  public.staff_adjust_stop(uuid, jsonb, text), public.authorize_stop_skip(uuid, uuid, text), public.get_my_stop_deliveries() TO authenticated, service_role;

ALTER PUBLICATION supabase_realtime ADD TABLE public.order_stops;