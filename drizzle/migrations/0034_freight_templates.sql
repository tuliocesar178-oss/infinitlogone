CREATE TABLE public.freight_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  client_name text CHECK (client_name IS NULL OR char_length(client_name) <= 200),
  origin_label text CHECK (origin_label IS NULL OR char_length(origin_label) <= 200),
  destination_label text CHECK (destination_label IS NULL OR char_length(destination_label) <= 200),
  data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND octet_length(data::text) <= 65536),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX freight_templates_active_idx ON public.freight_templates (updated_at DESC) WHERE deleted_at IS NULL;

GRANT SELECT, INSERT, UPDATE ON public.freight_templates TO authenticated;
GRANT ALL ON public.freight_templates TO service_role;

ALTER TABLE public.freight_templates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff read freight templates" ON public.freight_templates
  FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
CREATE POLICY "Staff create freight templates" ON public.freight_templates
  FOR INSERT TO authenticated WITH CHECK (public.is_staff(auth.uid()) AND created_by = auth.uid());
CREATE POLICY "Staff update freight templates" ON public.freight_templates
  FOR UPDATE TO authenticated USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

CREATE TRIGGER freight_templates_set_updated_at BEFORE UPDATE ON public.freight_templates
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();