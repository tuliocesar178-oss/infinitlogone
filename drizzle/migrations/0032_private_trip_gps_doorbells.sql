CREATE OR REPLACE FUNCTION public.ring_trip_gps() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE trip uuid;
BEGIN
 FOR trip IN SELECT DISTINCT order_id FROM gps_new_rows LOOP
  PERFORM realtime.send('{}'::jsonb,'gps_updated','trip-gps:' || trip::text,true);
 END LOOP;
 RETURN NULL;
END $$;
CREATE TRIGGER gps_private_doorbell AFTER INSERT ON public.order_tracking_points REFERENCING NEW TABLE AS gps_new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.ring_trip_gps();
CREATE POLICY trip_gps_authorized_subscribers ON realtime.messages FOR SELECT TO authenticated USING (
  realtime.topic() ~ '^trip-gps:[0-9a-f-]{36}$' AND EXISTS (
    SELECT 1 FROM public.orders o WHERE 'trip-gps:' || o.id::text=realtime.topic() AND o.deleted_at IS NULL AND (
      o.driver_id=auth.uid() OR public.can_manage_operation_board(auth.uid()) OR public.owns_client_registration(o.client_id)
    )
  )
);
REVOKE ALL ON FUNCTION public.ring_trip_gps() FROM PUBLIC,anon,authenticated;