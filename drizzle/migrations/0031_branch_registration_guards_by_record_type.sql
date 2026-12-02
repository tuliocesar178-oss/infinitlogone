CREATE OR REPLACE FUNCTION public.guard_registration_permissions() RETURNS trigger LANGUAGE plpgsql SET search_path='public' AS $$
BEGIN
 IF TG_OP='UPDATE' AND auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(),'admin') THEN
  IF TG_TABLE_NAME='drivers' THEN
   IF NEW.approval_status IS DISTINCT FROM OLD.approval_status OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at THEN RAISE EXCEPTION 'Somente administrador pode alterar aprovação'; END IF;
  ELSIF TG_TABLE_NAME='clients' THEN
   IF NEW.registration_status IS DISTINCT FROM OLD.registration_status THEN RAISE EXCEPTION 'Somente administrador pode alterar situação'; END IF;
  END IF;
  IF NEW.phone_verified IS DISTINCT FROM OLD.phone_verified THEN RAISE EXCEPTION 'Verificação de telefone não autorizada'; END IF;
 END IF;
 NEW.updated_at:=now(); RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.guard_registration_insert_approval() RETURNS trigger LANGUAGE plpgsql SET search_path='public' AS $$
BEGIN
 IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(),'admin') THEN
  IF TG_TABLE_NAME='drivers' THEN
   IF NEW.approval_status<>'pending' OR NEW.reviewed_by IS NOT NULL OR NEW.reviewed_at IS NOT NULL THEN RAISE EXCEPTION 'Aprovação exige administrador'; END IF;
  ELSIF TG_TABLE_NAME='clients' THEN
   IF NEW.registration_status<>'pending' THEN RAISE EXCEPTION 'Situação exige administrador'; END IF;
  END IF;
  IF NEW.phone_verified THEN RAISE EXCEPTION 'Telefone não verificado'; END IF;
 END IF;
 RETURN NEW;
END $$;