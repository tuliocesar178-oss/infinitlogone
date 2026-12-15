-- Run against Lovable Cloud in a transaction; no test rows or notifications persist.
BEGIN;
DO $$
DECLARE
  driver_id uuid := gen_random_uuid();
  saved public.drivers%ROWTYPE;
BEGIN
  -- Covers legacy public signup explicitly supplying offline values.
  INSERT INTO public.drivers(user_id, full_name, phone, status, availability)
  VALUES(driver_id, 'Teste disponibilidade inicial', '+5531991234567', 'offline', 'offline');
  SELECT * INTO STRICT saved FROM public.drivers WHERE user_id = driver_id;
  IF saved.status <> 'available' OR saved.availability <> 'disponivel' THEN
    RAISE EXCEPTION 'New driver must start online and available';
  END IF;
  IF saved.approval_status <> 'pending' THEN
    RAISE EXCEPTION 'Online registration must not bypass approval';
  END IF;
  UPDATE public.drivers SET status = 'offline', availability = 'offline' WHERE user_id = driver_id;
  -- Registration/invite upserts omit availability: editing must not reset it.
  INSERT INTO public.drivers(user_id, full_name, phone)
  VALUES(driver_id, 'Teste cadastro editado', '+5531991234567')
  ON CONFLICT(user_id) DO UPDATE SET full_name = EXCLUDED.full_name;
  SELECT * INTO STRICT saved FROM public.drivers WHERE user_id = driver_id;
  IF saved.status <> 'offline' OR saved.availability <> 'offline' THEN
    RAISE EXCEPTION 'Editing must preserve manual offline choice';
  END IF;
END;
$$;
ROLLBACK;