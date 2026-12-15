ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS photo_path text;
COMMENT ON COLUMN public.vehicles.photo_path IS 'Private storage path (bucket vehicle-files, <vehicle id>/photo/<file>) of the main vehicle photo; rendered through short-lived signed URLs.';
COMMENT ON COLUMN public.vehicles.photo_url IS 'DEPRECATED: replaced by photo_path (stored signed URLs expire).';

-- A driver may act on the vehicle registered to them or currently linked by staff.
CREATE OR REPLACE FUNCTION public.driver_uses_vehicle(_vehicle uuid, _user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _user IS NOT NULL AND _vehicle IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.vehicles v WHERE v.id = _vehicle AND v.owner_driver_id = _user)
    OR EXISTS (SELECT 1 FROM public.drivers d WHERE d.user_id = _user AND d.current_vehicle_id = _vehicle AND d.deleted_at IS NULL)
  );
$$;
REVOKE ALL ON FUNCTION public.driver_uses_vehicle(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_uses_vehicle(uuid, uuid) TO authenticated, service_role;

-- Storage object names are untrusted text: validate the shape before casting.
CREATE OR REPLACE FUNCTION public.can_use_vehicle_photo(_name text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _name IS NULL OR _name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/photo/[A-Za-z0-9-]{1,80}\.(jpg|png|webp)$' THEN
    RETURN false;
  END IF;
  RETURN public.driver_uses_vehicle(split_part(_name, '/', 1)::uuid, auth.uid());
END;
$$;
REVOKE ALL ON FUNCTION public.can_use_vehicle_photo(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_use_vehicle_photo(text) TO authenticated, service_role;

CREATE POLICY "vehicle-files driver photo read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'vehicle-files' AND public.can_use_vehicle_photo(name));
CREATE POLICY "vehicle-files driver photo insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'vehicle-files' AND public.can_use_vehicle_photo(name));
-- The photo currently linked to a vehicle can only be removed after it is replaced or unlinked.
CREATE POLICY "vehicle-files driver photo delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'vehicle-files' AND public.can_use_vehicle_photo(name)
    AND NOT EXISTS (SELECT 1 FROM public.vehicles v WHERE v.photo_path = objects.name));

-- Links (or unlinks, with NULL) an uploaded photo to a vehicle and returns the previous path.
CREATE OR REPLACE FUNCTION public.set_vehicle_photo(_vehicle uuid, _path text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_old text;
  v_meta jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Sessão expirada'; END IF;
  IF _vehicle IS NULL THEN RAISE EXCEPTION 'Veículo não informado'; END IF;
  IF NOT (public.is_staff(v_uid) OR public.driver_uses_vehicle(_vehicle, v_uid)) THEN
    RAISE EXCEPTION 'Este veículo não está vinculado ao seu cadastro';
  END IF;
  IF _path IS NOT NULL THEN
    IF _path !~ ('^' || _vehicle::text || '/photo/[A-Za-z0-9-]{1,80}\.(jpg|png|webp)$') THEN
      RAISE EXCEPTION 'Arquivo de foto inválido';
    END IF;
    SELECT o.metadata INTO v_meta FROM storage.objects o WHERE o.bucket_id = 'vehicle-files' AND o.name = _path;
    IF NOT FOUND THEN RAISE EXCEPTION 'Foto não encontrada'; END IF;
    IF COALESCE(v_meta->>'mimetype', '') NOT IN ('image/jpeg', 'image/png', 'image/webp') THEN
      RAISE EXCEPTION 'Formato de foto não aceito';
    END IF;
    IF COALESCE(NULLIF(v_meta->>'size', '')::bigint, 0) > 5242880 THEN
      RAISE EXCEPTION 'Foto acima do tamanho permitido';
    END IF;
  END IF;
  SELECT v.photo_path INTO v_old FROM public.vehicles v WHERE v.id = _vehicle FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Veículo não encontrado'; END IF;
  UPDATE public.vehicles SET photo_path = _path, photo_url = NULL, updated_at = now() WHERE id = _vehicle;
  RETURN v_old;
END;
$$;
REVOKE ALL ON FUNCTION public.set_vehicle_photo(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_vehicle_photo(uuid, text) TO authenticated, service_role;

-- The freight records the vehicle of the driver who accepted or was assigned.
CREATE OR REPLACE FUNCTION public.sync_order_vehicle()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.driver_id IS NOT NULL AND NEW.vehicle_id IS NULL THEN
      NEW.vehicle_id := (SELECT d.current_vehicle_id FROM public.drivers d WHERE d.user_id = NEW.driver_id);
    END IF;
  ELSIF NEW.driver_id IS DISTINCT FROM OLD.driver_id AND NEW.vehicle_id IS NOT DISTINCT FROM OLD.vehicle_id THEN
    -- An explicit vehicle choice in the same update wins over the driver's default.
    NEW.vehicle_id := CASE WHEN NEW.driver_id IS NULL THEN NULL
      ELSE (SELECT d.current_vehicle_id FROM public.drivers d WHERE d.user_id = NEW.driver_id) END;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_order_vehicle() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER sync_order_vehicle BEFORE INSERT OR UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.sync_order_vehicle();

-- Only staff changes the linked vehicle; ongoing freights follow the authorized change.
CREATE OR REPLACE FUNCTION public.sync_driver_vehicle_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF NEW.current_vehicle_id IS DISTINCT FROM OLD.current_vehicle_id THEN
    IF v_uid IS NOT NULL AND NOT public.is_staff(v_uid) THEN
      RAISE EXCEPTION 'Somente a equipe pode trocar o veículo vinculado ao motorista';
    END IF;
    WITH changed AS (
      UPDATE public.orders o SET vehicle_id = NEW.current_vehicle_id
       WHERE o.driver_id = NEW.user_id AND o.deleted_at IS NULL
         AND o.status NOT IN ('delivered', 'finalized', 'cancelled')
         AND o.vehicle_id IS DISTINCT FROM NEW.current_vehicle_id
      RETURNING o.id, o.status
    )
    INSERT INTO public.order_events(order_id, event_type, from_status, to_status, actor_id, payload)
    SELECT c.id, 'vehicle_changed', NULL, NULL, v_uid,
           jsonb_build_object('from_vehicle_id', OLD.current_vehicle_id, 'to_vehicle_id', NEW.current_vehicle_id)
      FROM changed c;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_driver_vehicle_change() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER sync_driver_vehicle_change BEFORE UPDATE ON public.drivers
  FOR EACH ROW EXECUTE FUNCTION public.sync_driver_vehicle_change();