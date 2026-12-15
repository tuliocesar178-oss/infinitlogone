CREATE OR REPLACE FUNCTION public.sync_driver_vehicle_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_order uuid;
BEGIN
  IF NEW.current_vehicle_id IS DISTINCT FROM OLD.current_vehicle_id THEN
    IF v_uid IS NOT NULL AND NOT public.is_staff(v_uid) THEN
      RAISE EXCEPTION 'Somente a equipe pode trocar o veículo vinculado ao motorista';
    END IF;
    FOR v_order IN
      SELECT o.id FROM public.orders o
       WHERE o.driver_id = NEW.user_id AND o.deleted_at IS NULL
         AND o.status NOT IN ('delivered', 'finalized', 'cancelled')
         AND o.vehicle_id IS DISTINCT FROM NEW.current_vehicle_id
    LOOP
      -- One freight rejected by an unrelated guard (e.g. legacy invalid amounts)
      -- must not prevent staff from changing the driver's registration.
      BEGIN
        UPDATE public.orders SET vehicle_id = NEW.current_vehicle_id WHERE id = v_order;
        INSERT INTO public.order_events(order_id, event_type, from_status, to_status, actor_id, payload)
        VALUES (v_order, 'vehicle_changed', NULL, NULL, v_uid,
                jsonb_build_object('from_vehicle_id', OLD.current_vehicle_id, 'to_vehicle_id', NEW.current_vehicle_id));
      EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'Vehicle change not applied to order %: %', v_order, SQLERRM;
      END;
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_driver_vehicle_change() FROM PUBLIC, anon, authenticated;