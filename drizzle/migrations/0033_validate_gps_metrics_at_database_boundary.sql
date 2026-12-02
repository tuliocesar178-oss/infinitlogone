CREATE OR REPLACE FUNCTION public.validate_gps_request(_sample jsonb) RETURNS void LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE a float8:=(_sample->>'altitude')::float8; km float8:=(_sample->>'distanceKm')::float8; eta float8:=(_sample->>'etaMinutes')::float8;
BEGIN
 IF jsonb_typeof(_sample->'position') IS DISTINCT FROM 'array' OR jsonb_array_length(_sample->'position')<>2
 OR (a IS NOT NULL AND NOT (a > '-Infinity'::float8 AND a < 'Infinity'::float8))
 OR (km IS NOT NULL AND NOT (km >= 0 AND km < 'Infinity'::float8))
 OR (eta IS NOT NULL AND NOT (eta >= 0 AND eta <= 2147483647)) THEN RAISE EXCEPTION 'Invalid GPS metrics' USING ERRCODE='22023'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.validate_gps_request(jsonb) FROM PUBLIC,anon,authenticated;
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.acknowledge_gps_sample(jsonb)'::regprocedure) INTO definition;
 definition:=replace(definition,'  SELECT * INTO d FROM public.drivers WHERE user_id=u FOR UPDATE;','  PERFORM public.validate_gps_request(_sample);' || chr(10) || '  SELECT * INTO d FROM public.drivers WHERE user_id=u FOR UPDATE;');
 definition:=replace(definition,'WHERE driver_id=u AND sample_id=sid;','WHERE driver_id=u AND sample_id=sid AND order_id=oid;');
 definition:=replace(definition,'THEN ceil((_sample->>''etaMinutes'')::numeric)::integer ELSE eta_minutes END','AND (_sample->>''etaMinutes'') IS NOT NULL THEN ceil((_sample->>''etaMinutes'')::numeric)::integer ELSE eta_minutes END');
 definition:=replace(definition,'THEN (_sample->>''distanceKm'')::double precision ELSE distance_to_destination_km END','AND (_sample->>''distanceKm'') IS NOT NULL THEN (_sample->>''distanceKm'')::double precision ELSE distance_to_destination_km END');
 EXECUTE definition;
END $$;