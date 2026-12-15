ALTER TABLE public.drivers ALTER COLUMN status SET DEFAULT 'available'::public.driver_status;
ALTER TABLE public.drivers ALTER COLUMN availability SET DEFAULT 'disponivel'::public.driver_availability;
CREATE OR REPLACE FUNCTION public.initialize_driver_availability() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Existing registrations retain their manual availability during upserts.
  IF NOT EXISTS (SELECT 1 FROM public.drivers WHERE user_id = NEW.user_id) THEN
    NEW.status := 'available'::public.driver_status;
    NEW.availability := 'disponivel'::public.driver_availability;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.initialize_driver_availability() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER initialize_driver_availability BEFORE INSERT ON public.drivers FOR EACH ROW EXECUTE FUNCTION public.initialize_driver_availability();