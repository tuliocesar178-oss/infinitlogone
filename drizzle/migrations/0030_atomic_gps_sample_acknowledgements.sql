ALTER TABLE public.order_tracking_points ADD COLUMN IF NOT EXISTS received_at timestamptz NOT NULL DEFAULT now(), ADD COLUMN IF NOT EXISTS sent_at timestamptz, ADD COLUMN IF NOT EXISTS sample_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS tracking_sample_unique ON public.order_tracking_points (driver_id,sample_id) WHERE sample_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS tracking_latest_order ON public.order_tracking_points (order_id,created_at DESC,id);
CREATE POLICY tracking_insert_owned_order_guard ON public.order_tracking_points AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (driver_id=auth.uid() AND EXISTS (SELECT 1 FROM public.orders o WHERE o.id=order_id AND o.driver_id=auth.uid()));
CREATE OR REPLACE FUNCTION public.acknowledge_gps_sample(_sample jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  u uuid := auth.uid(); o public.orders%ROWTYPE; d public.drivers%ROWTYPE;
  oid uuid := (_sample->>'orderId')::uuid; sid uuid := (_sample->>'sampleId')::uuid;
  captured timestamptz := (_sample->>'capturedAt')::timestamptz;
  sent timestamptz := (_sample->>'sentAt')::timestamptz;
  received timestamptz := clock_timestamp();
  lng double precision := (_sample->'position'->>0)::double precision;
  lat double precision := (_sample->'position'->>1)::double precision;
  accuracy double precision := (_sample->>'accuracy')::double precision;
  speed double precision := (_sample->>'speed')::double precision;
  heading double precision := (_sample->>'heading')::double precision;
  altitude double precision := (_sample->>'altitude')::double precision;
  prior timestamptz; fresh boolean;
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  SELECT * INTO d FROM public.drivers WHERE user_id=u FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Driver not authorized' USING ERRCODE='42501'; END IF;
  SELECT * INTO o FROM public.orders WHERE id=oid AND driver_id=u FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not authorized' USING ERRCODE='42501'; END IF;
  IF sid IS NULL OR captured IS NULL OR sent IS NULL OR lat IS NULL OR lng IS NULL OR accuracy IS NULL
    OR NOT (lat BETWEEN -90 AND 90) OR NOT (lng BETWEEN -180 AND 180) OR NOT (accuracy > 0 AND accuracy <= 100)
    OR (speed IS NOT NULL AND NOT (speed >= 0 AND speed < 'Infinity'::float8))
    OR (heading IS NOT NULL AND NOT (heading >= 0 AND heading < 360))
    OR captured > received + interval '5 seconds' OR captured < o.created_at - interval '5 seconds'
  THEN RAISE EXCEPTION 'Invalid GPS sample' USING ERRCODE='22023'; END IF;
  SELECT received_at INTO prior FROM public.order_tracking_points WHERE driver_id=u AND sample_id=sid;
  IF FOUND THEN RETURN jsonb_build_object('savedAt',prior,'sampleId',sid,'duplicate',true); END IF;
  fresh := o.deleted_at IS NULL AND o.status::text IN ('driver_assigned','en_route_pickup','in_transit_to_pickup','near_pickup','arriving_pickup','at_pickup','loading','loaded','picked_up','out_for_delivery','in_transit','near_destination','arriving_destination','at_destination','unloading');
  IF NOT fresh AND (o.status::text NOT IN ('delivered','finalized','completed') OR captured > coalesce(o.completed_at,o.updated_at)) THEN
    RAISE EXCEPTION 'Trip is not active' USING ERRCODE='42501';
  END IF;
  INSERT INTO public.order_tracking_points (order_id,driver_id,lat,lng,speed,heading,accuracy,altitude,created_at,received_at,sent_at,sample_id)
    VALUES (oid,u,lat,lng,speed,heading,accuracy,altitude,captured,received,sent,sid);
  IF fresh AND captured > coalesce(o.last_ping_at,'-infinity'::timestamptz) THEN
    UPDATE public.orders SET current_lat=lat,current_lng=lng,last_ping_at=captured,
      eta_minutes=CASE WHEN o.status::text=(_sample->>'status') THEN ceil((_sample->>'etaMinutes')::numeric)::integer ELSE eta_minutes END,
      distance_to_destination_km=CASE WHEN o.status::text=(_sample->>'status') THEN (_sample->>'distanceKm')::double precision ELSE distance_to_destination_km END
      WHERE id=oid;
  END IF;
  IF fresh AND captured > coalesce(d.last_seen_at,'-infinity'::timestamptz) THEN
    UPDATE public.drivers SET current_lat=lat,current_lng=lng,current_speed=speed,current_heading=heading,current_accuracy=accuracy,current_altitude=altitude,last_seen_at=captured WHERE user_id=u;
  END IF;
  RETURN jsonb_build_object('savedAt',received,'sampleId',sid,'duplicate',false);
END $$;
REVOKE ALL ON FUNCTION public.acknowledge_gps_sample(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.acknowledge_gps_sample(jsonb) TO authenticated,service_role;