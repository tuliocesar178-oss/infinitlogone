ALTER TABLE public.driver_payments
  ADD COLUMN IF NOT EXISTS payment_reference text,
  ADD COLUMN IF NOT EXISTS receipt_path text,
  ADD COLUMN IF NOT EXISTS receipt_mime text,
  ADD COLUMN IF NOT EXISTS receipt_uploaded_at timestamptz,
  ADD COLUMN IF NOT EXISTS receipt_exception_reason text,
  ADD COLUMN IF NOT EXISTS confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS review_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS review_started_by uuid;
COMMENT ON COLUMN public.driver_payments.receipt_url IS 'DEPRECATED: replaced by receipt_path';
CREATE UNIQUE INDEX IF NOT EXISTS driver_payments_receipt_path_key ON public.driver_payments (receipt_path) WHERE receipt_path IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_driver_payments_paid_at ON public.driver_payments (paid_at DESC);

-- Writes only through the functions below.
DROP POLICY IF EXISTS "finance insert payments" ON public.driver_payments;
DROP POLICY IF EXISTS "finance update payments" ON public.driver_payments;
DROP POLICY IF EXISTS "finance insert payment events" ON public.driver_payment_events;
DROP POLICY IF EXISTS "read payment events" ON public.driver_payment_events;
CREATE POLICY "finance and operations read payment events" ON public.driver_payment_events
  FOR SELECT TO authenticated
  USING ((select public.is_finance((select auth.uid()))) OR (select public.is_staff((select auth.uid()))));
REVOKE INSERT, UPDATE, DELETE ON public.driver_payments, public.driver_payment_events FROM authenticated, anon;

CREATE OR REPLACE FUNCTION public.payment_receipt_days() RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path = public AS $$ SELECT 7 $$;

CREATE OR REPLACE FUNCTION public.guard_driver_payment_change() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.order_id IS DISTINCT FROM OLD.order_id THEN
    RAISE EXCEPTION 'O frete de um pagamento não pode ser alterado';
  END IF;
  IF OLD.status = 'pago' THEN
    IF NEW.status NOT IN ('pago','devolvido') THEN
      RAISE EXCEPTION 'Um frete pago não volta para a fila de pagamento; registre um estorno';
    END IF;
    IF NEW.status = 'pago' AND (
      NEW.paid_amount IS DISTINCT FROM OLD.paid_amount OR NEW.paid_at IS DISTINCT FROM OLD.paid_at
      OR NEW.paid_by IS DISTINCT FROM OLD.paid_by OR NEW.payment_method IS DISTINCT FROM OLD.payment_method
      OR NEW.payment_reference IS DISTINCT FROM OLD.payment_reference OR NEW.confirmed_at IS DISTINCT FROM OLD.confirmed_at
      OR NEW.driver_id IS DISTINCT FROM OLD.driver_id OR NEW.net_amount IS DISTINCT FROM OLD.net_amount
    ) THEN
      RAISE EXCEPTION 'Os dados de um pagamento realizado não podem ser alterados; registre um estorno';
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_guard_driver_payment_change ON public.driver_payments;
CREATE TRIGGER trg_guard_driver_payment_change BEFORE UPDATE ON public.driver_payments
  FOR EACH ROW EXECUTE FUNCTION public.guard_driver_payment_change();

CREATE OR REPLACE FUNCTION public.staff_display_name(_user uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(
    (SELECT nullif(trim(full_name),'') FROM public.team_members WHERE user_id = _user),
    (SELECT nullif(trim(full_name),'') FROM public.profiles WHERE id = _user));
$$;
REVOKE EXECUTE ON FUNCTION public.staff_display_name(uuid) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.log_payment_event(_payment uuid, _action text, _from public.driver_payment_status, _to public.driver_payment_status, _reason text, _notes text, _meta jsonb)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.driver_payment_events(payment_id, actor_id, actor_name, action, from_status, to_status, reason, notes, metadata)
  VALUES (_payment, auth.uid(), public.staff_display_name(auth.uid()), _action, _from, _to, _reason, _notes, coalesce(_meta,'{}'::jsonb));
$$;
REVOKE EXECUTE ON FUNCTION public.log_payment_event(uuid, text, public.driver_payment_status, public.driver_payment_status, text, text, jsonb) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.delivery_evidence_status(_order uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'receiver', r.receiver, 'proof', r.proof, 'fiscal', r.fiscal, 'photos', r.photos,
    'complete', r.receiver AND r.proof)
  FROM (SELECT
    EXISTS(SELECT 1 FROM public.deliveries d WHERE d.order_id = _order AND trim(coalesce(d.receiver_name,'')) <> '') AS receiver,
    EXISTS(SELECT 1 FROM public.order_attachments a WHERE a.order_id = _order AND a.kind IN ('canhoto','foto_entrega')) AS proof,
    EXISTS(SELECT 1 FROM public.order_attachments a WHERE a.order_id = _order AND a.kind IN ('foto_nf','nota_fiscal','cte','mdfe')) AS fiscal,
    (SELECT count(*) FROM public.order_attachments a WHERE a.order_id = _order AND a.kind IN ('foto_entrega','chegada_entrega','foto')) AS photos
  ) r;
$$;
REVOKE EXECUTE ON FUNCTION public.delivery_evidence_status(uuid) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.driver_bank_snapshot(_driver uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'favored_name', coalesce(d.favored_name, d.full_name, p.full_name),
    'favored_document', coalesce(d.favored_document, d.cpf),
    'bank_name', d.bank_name, 'bank_code', d.bank_code, 'bank_agency', d.bank_agency,
    'bank_account', d.bank_account, 'bank_account_digit', d.bank_account_digit,
    'bank_account_type', d.bank_account_type, 'pix_key', d.pix_key, 'pix_key_type', d.pix_key_type,
    'preferred_payment_method', d.preferred_payment_method, 'snapshot_at', now())
  FROM (SELECT _driver AS id) x
  LEFT JOIN public.drivers d ON d.user_id = x.id
  LEFT JOIN public.profiles p ON p.id = x.id;
$$;
REVOKE EXECUTE ON FUNCTION public.driver_bank_snapshot(uuid) FROM public, anon, authenticated;

-- Operational conference of a delivery.
CREATE OR REPLACE FUNCTION public.review_delivery_for_payment(_payment_id uuid, _action text, _reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me uuid := auth.uid();
  p public.driver_payments%ROWTYPE;
  o public.orders%ROWTYPE;
  ev jsonb;
  v_reason text := nullif(trim(coalesce(_reason,'')),'');
  v_net numeric;
BEGIN
  IF me IS NULL OR NOT public.is_staff(me) THEN
    RAISE EXCEPTION 'Somente a equipe operacional confere entregas' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO p FROM public.driver_payments WHERE id = _payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pagamento não encontrado'; END IF;
  SELECT * INTO o FROM public.orders WHERE id = p.order_id;
  IF p.status NOT IN ('aguardando_analise','em_conferencia','pendencia') THEN
    RAISE EXCEPTION 'Esta entrega já foi conferida';
  END IF;

  IF _action = 'start' THEN
    IF p.status <> 'aguardando_analise' THEN RETURN jsonb_build_object('status', p.status); END IF;
    UPDATE public.driver_payments SET status = 'em_conferencia', review_started_at = now(), review_started_by = me WHERE id = p.id;
    PERFORM public.log_payment_event(p.id, 'review_started', p.status, 'em_conferencia', NULL, NULL, NULL);
    RETURN jsonb_build_object('status', 'em_conferencia');
  ELSIF _action = 'reject' THEN
    IF v_reason IS NULL OR length(v_reason) < 5 THEN RAISE EXCEPTION 'Informe o motivo da pendência'; END IF;
    UPDATE public.driver_payments SET status = 'pendencia', pending_reason = v_reason, approved_by = NULL, approved_at = NULL WHERE id = p.id;
    PERFORM public.log_payment_event(p.id, 'review_rejected', p.status, 'pendencia', v_reason, NULL, NULL);
    IF p.driver_id IS NOT NULL THEN
      INSERT INTO public.notifications(user_id, type, title, body, data)
      VALUES (p.driver_id, 'delivery_correction', 'Correção solicitada na entrega',
              'A operação pediu uma correção no frete ' || o.code || ': ' || v_reason,
              jsonb_build_object('order_id', o.id, 'code', o.code, 'payment_id', p.id));
    END IF;
    RETURN jsonb_build_object('status', 'pendencia');
  ELSIF _action = 'approve' THEN
    IF p.driver_id IS NULL OR o.driver_id IS DISTINCT FROM p.driver_id THEN
      RAISE EXCEPTION 'O motorista do frete não confere com o beneficiário do pagamento';
    END IF;
    IF o.status::text NOT IN ('delivered','finalized') THEN RAISE EXCEPTION 'O frete ainda não foi entregue'; END IF;
    ev := public.delivery_evidence_status(o.id);
    IF NOT (ev->>'complete')::boolean AND NOT public.test_mode_enabled() THEN
      RAISE EXCEPTION 'Documentos obrigatórios pendentes: %',
        concat_ws(' e ', CASE WHEN NOT (ev->>'receiver')::boolean THEN 'nome do recebedor' END,
                         CASE WHEN NOT (ev->>'proof')::boolean THEN 'comprovante de entrega (canhoto ou foto)' END);
    END IF;
    IF o.driver_amount IS NULL OR o.driver_amount <= 0 THEN
      RAISE EXCEPTION 'O valor do motorista não está registrado neste frete';
    END IF;
    v_net := o.driver_amount + p.additions_amount - p.discounts_amount;
    IF v_net <= 0 THEN RAISE EXCEPTION 'O valor a pagar precisa ser maior que zero'; END IF;
    UPDATE public.driver_payments SET status = 'aprovado', gross_amount = o.driver_amount, net_amount = v_net,
      approved_by = me, approved_at = now(), pending_reason = NULL WHERE id = p.id;
    PERFORM public.log_payment_event(p.id, 'review_approved', p.status, 'aprovado', NULL, v_reason,
      jsonb_build_object('approved_amount', v_net, 'documents', ev, 'test_mode', public.test_mode_enabled()));
    INSERT INTO public.notifications(user_id, type, title, body, data)
    SELECT DISTINCT ur.user_id, 'payment_ready', 'Frete liberado para pagamento',
           'O frete ' || o.code || ' foi aprovado pela operação e aguarda pagamento.',
           jsonb_build_object('order_id', o.id, 'code', o.code)
    FROM public.user_roles ur WHERE ur.role = 'financeiro';
    RETURN jsonb_build_object('status', 'aprovado', 'amount', v_net);
  END IF;
  RAISE EXCEPTION 'Ação inválida';
END $$;

-- Checks that a receipt file exists and belongs to the payment.
CREATE OR REPLACE FUNCTION public.assert_payment_receipt(_payment uuid, _path text, _mime text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, storage AS $$
BEGIN
  IF _path IS NULL OR _path NOT LIKE _payment::text || '/%' THEN RAISE EXCEPTION 'Comprovante inválido para este pagamento'; END IF;
  IF coalesce(_mime,'') NOT IN ('application/pdf','image/jpeg','image/png') THEN RAISE EXCEPTION 'O comprovante deve ser PDF, JPG ou PNG'; END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'payment-receipts' AND name = _path) THEN
    RAISE EXCEPTION 'O arquivo do comprovante não foi recebido';
  END IF;
  IF EXISTS (SELECT 1 FROM public.driver_payments WHERE receipt_path = _path) THEN RAISE EXCEPTION 'Este comprovante já está vinculado a um pagamento'; END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.assert_payment_receipt(uuid, text, text) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.register_driver_payment(
  _payment_id uuid, _paid_amount numeric, _paid_at timestamptz, _method text, _reference text,
  _receipt_path text DEFAULT NULL, _receipt_mime text DEFAULT NULL, _notes text DEFAULT NULL, _exception_reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me uuid := auth.uid();
  p public.driver_payments%ROWTYPE;
  o public.orders%ROWTYPE;
  v_ref text := nullif(trim(coalesce(_reference,'')),'');
  v_notes text := nullif(trim(coalesce(_notes,'')),'');
  v_exc text := nullif(trim(coalesce(_exception_reason,'')),'');
BEGIN
  IF me IS NULL OR NOT public.is_finance(me) THEN
    RAISE EXCEPTION 'Somente o financeiro registra pagamentos' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO p FROM public.driver_payments WHERE id = _payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pagamento não encontrado'; END IF;
  IF p.status = 'pago' THEN RAISE EXCEPTION 'Este frete já foi pago'; END IF;
  IF p.status NOT IN ('aprovado','agendado') THEN RAISE EXCEPTION 'Este frete ainda não foi aprovado pela operação para pagamento'; END IF;
  SELECT * INTO o FROM public.orders WHERE id = p.order_id;
  IF p.driver_id IS NULL OR o.driver_id IS DISTINCT FROM p.driver_id THEN
    RAISE EXCEPTION 'O motorista do frete não confere com o beneficiário do pagamento';
  END IF;
  IF _paid_amount IS NULL OR _paid_amount <= 0 THEN RAISE EXCEPTION 'Informe o valor transferido'; END IF;
  IF _paid_amount > p.net_amount THEN RAISE EXCEPTION 'O valor transferido não pode ser maior que o valor aprovado'; END IF;
  IF _paid_amount < p.net_amount THEN RAISE EXCEPTION 'Pagamento parcial não está habilitado: o valor deve ser igual ao aprovado'; END IF;
  IF _paid_at IS NULL OR _paid_at > now() + interval '5 minutes' THEN RAISE EXCEPTION 'Informe a data e o horário do pagamento, sem data futura'; END IF;
  IF coalesce(_method,'') NOT IN ('pix','ted','transferencia','doc','boleto') THEN RAISE EXCEPTION 'Selecione a forma de pagamento'; END IF;
  IF v_ref IS NULL OR length(v_ref) < 3 THEN RAISE EXCEPTION 'Informe a referência da transferência'; END IF;
  IF _receipt_path IS NULL THEN
    IF NOT public.has_role(me, 'admin') THEN RAISE EXCEPTION 'Anexe o comprovante para registrar o pagamento'; END IF;
    IF v_exc IS NULL OR length(v_exc) < 10 THEN RAISE EXCEPTION 'Sem comprovante, a justificativa é obrigatória (mínimo de 10 caracteres)'; END IF;
  ELSE
    PERFORM public.assert_payment_receipt(p.id, _receipt_path, _receipt_mime);
    v_exc := NULL;
  END IF;

  UPDATE public.driver_payments SET status = 'pago', paid_by = me, paid_at = _paid_at, paid_amount = _paid_amount,
    payment_method = _method, payment_reference = v_ref, receipt_path = _receipt_path,
    receipt_mime = CASE WHEN _receipt_path IS NULL THEN NULL ELSE _receipt_mime END,
    receipt_uploaded_at = CASE WHEN _receipt_path IS NULL THEN NULL ELSE now() END,
    receipt_exception_reason = v_exc, confirmed_at = now(),
    bank_snapshot = public.driver_bank_snapshot(p.driver_id)
  WHERE id = p.id;

  PERFORM public.log_payment_event(p.id, 'payment_registered', p.status, 'pago', NULL, v_notes,
    jsonb_build_object('paid_amount', _paid_amount, 'approved_amount', p.net_amount, 'paid_at', _paid_at,
                       'method', _method, 'reference', v_ref, 'order_id', p.order_id, 'driver_id', p.driver_id));
  IF _receipt_path IS NULL THEN
    PERFORM public.log_payment_event(p.id, 'receipt_exception', 'pago', 'pago', v_exc, NULL, NULL);
  ELSE
    PERFORM public.log_payment_event(p.id, 'receipt_attached', 'pago', 'pago', NULL, NULL, jsonb_build_object('path', _receipt_path, 'mime', _receipt_mime));
  END IF;
  PERFORM public.log_payment_event(p.id, 'payment_completed', 'pago', 'pago', NULL, NULL, NULL);
  RETURN jsonb_build_object('status', 'pago');
END $$;

CREATE OR REPLACE FUNCTION public.manage_driver_payment(_payment_id uuid, _action text, _reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me uuid := auth.uid();
  p public.driver_payments%ROWTYPE;
  v_reason text := nullif(trim(coalesce(_reason,'')),'');
BEGIN
  IF me IS NULL OR NOT public.is_finance(me) THEN
    RAISE EXCEPTION 'Somente o financeiro altera pagamentos' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO p FROM public.driver_payments WHERE id = _payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pagamento não encontrado'; END IF;

  IF _action = 'processing' THEN
    IF p.status <> 'aprovado' THEN RAISE EXCEPTION 'Só fretes aprovados entram em processamento'; END IF;
    UPDATE public.driver_payments SET status = 'agendado' WHERE id = p.id;
    PERFORM public.log_payment_event(p.id, 'processing_started', p.status, 'agendado', NULL, NULL, NULL);
    RETURN jsonb_build_object('status', 'agendado');
  ELSIF _action = 'flag' THEN
    IF p.status NOT IN ('aprovado','agendado') THEN RAISE EXCEPTION 'Só fretes aprovados e ainda não pagos podem receber pendência'; END IF;
    IF v_reason IS NULL OR length(v_reason) < 5 THEN RAISE EXCEPTION 'Informe o motivo da pendência'; END IF;
    UPDATE public.driver_payments SET status = 'pendencia', pending_reason = v_reason, approved_by = NULL, approved_at = NULL WHERE id = p.id;
    PERFORM public.log_payment_event(p.id, 'finance_flagged', p.status, 'pendencia', v_reason, NULL, NULL);
    RETURN jsonb_build_object('status', 'pendencia');
  ELSIF _action = 'reverse' THEN
    IF p.status <> 'pago' THEN RAISE EXCEPTION 'Só pagamentos realizados podem ser estornados'; END IF;
    IF v_reason IS NULL OR length(v_reason) < 10 THEN RAISE EXCEPTION 'Informe o motivo do estorno (mínimo de 10 caracteres)'; END IF;
    UPDATE public.driver_payments SET status = 'devolvido', pending_reason = v_reason WHERE id = p.id;
    PERFORM public.log_payment_event(p.id, 'payment_reversed', 'pago', 'devolvido', v_reason, NULL,
      jsonb_build_object('paid_amount', p.paid_amount, 'paid_at', p.paid_at, 'paid_by', p.paid_by, 'method', p.payment_method,
                         'reference', p.payment_reference, 'receipt_path', p.receipt_path));
    RETURN jsonb_build_object('status', 'devolvido');
  ELSIF _action = 'reopen' THEN
    IF NOT public.has_role(me, 'admin') THEN RAISE EXCEPTION 'Somente o administrador reabre um pagamento estornado' USING ERRCODE = '42501'; END IF;
    IF p.status <> 'devolvido' THEN RAISE EXCEPTION 'Só pagamentos estornados podem ser reabertos'; END IF;
    IF v_reason IS NULL OR length(v_reason) < 10 THEN RAISE EXCEPTION 'Informe o motivo da reabertura (mínimo de 10 caracteres)'; END IF;
    UPDATE public.driver_payments SET status = 'aprovado', pending_reason = NULL, paid_by = NULL, paid_at = NULL, paid_amount = NULL,
      payment_method = NULL, payment_reference = NULL, receipt_path = NULL, receipt_mime = NULL, receipt_uploaded_at = NULL,
      receipt_exception_reason = NULL, confirmed_at = NULL WHERE id = p.id;
    PERFORM public.log_payment_event(p.id, 'payment_reopened', 'devolvido', 'aprovado', v_reason, NULL, NULL);
    RETURN jsonb_build_object('status', 'aprovado');
  END IF;
  RAISE EXCEPTION 'Ação inválida';
END $$;

CREATE OR REPLACE FUNCTION public.replace_payment_receipt(_payment_id uuid, _path text, _mime text, _reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me uuid := auth.uid();
  p public.driver_payments%ROWTYPE;
  v_reason text := nullif(trim(coalesce(_reason,'')),'');
BEGIN
  IF me IS NULL OR NOT public.has_role(me, 'admin') THEN
    RAISE EXCEPTION 'Somente o administrador substitui um comprovante' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO p FROM public.driver_payments WHERE id = _payment_id FOR UPDATE;
  IF NOT FOUND OR p.status <> 'pago' THEN RAISE EXCEPTION 'Só pagamentos realizados têm comprovante a substituir'; END IF;
  IF v_reason IS NULL OR length(v_reason) < 10 THEN RAISE EXCEPTION 'Informe o motivo da substituição (mínimo de 10 caracteres)'; END IF;
  PERFORM public.assert_payment_receipt(p.id, _path, _mime);
  UPDATE public.driver_payments SET receipt_path = _path, receipt_mime = _mime, receipt_uploaded_at = now(), receipt_exception_reason = NULL WHERE id = p.id;
  PERFORM public.log_payment_event(p.id, 'receipt_replaced', 'pago', 'pago', v_reason, NULL,
    jsonb_build_object('previous_path', p.receipt_path, 'path', _path, 'mime', _mime));
END $$;

-- Finance feed: open payments plus recent paid ones, or the paid history of a period.
CREATE OR REPLACE FUNCTION public.get_finance_payments(_history boolean DEFAULT false, _from timestamptz DEFAULT NULL, _to timestamptz DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me uuid := auth.uid();
  v_admin boolean;
  v_days interval := make_interval(days => public.payment_receipt_days());
  result jsonb;
BEGIN
  IF me IS NULL OR NOT public.is_finance(me) THEN
    RAISE EXCEPTION 'Acesso restrito ao financeiro' USING ERRCODE = '42501';
  END IF;
  v_admin := public.has_role(me, 'admin');
  SELECT coalesce(jsonb_agg(row ORDER BY sort_at DESC), '[]'::jsonb) INTO result FROM (
    SELECT coalesce(p.paid_at, p.approved_at, p.delivered_at, p.created_at) AS sort_at, jsonb_build_object(
      'id', p.id, 'status', p.status, 'gross_amount', p.gross_amount, 'additions_amount', p.additions_amount,
      'discounts_amount', p.discounts_amount, 'net_amount', p.net_amount, 'created_at', p.created_at,
      'delivered_at', p.delivered_at, 'approved_at', p.approved_at, 'approved_by_name', public.staff_display_name(p.approved_by),
      'pending_reason', p.pending_reason, 'paid_at', p.paid_at, 'paid_amount', p.paid_amount,
      'payment_method', p.payment_method, 'payment_reference', p.payment_reference,
      'paid_by', p.paid_by, 'paid_by_name', public.staff_display_name(p.paid_by), 'confirmed_at', p.confirmed_at,
      'has_receipt', p.receipt_path IS NOT NULL, 'receipt_mime', p.receipt_mime, 'receipt_uploaded_at', p.receipt_uploaded_at,
      'receipt_expires_at', p.confirmed_at + v_days,
      'receipt_path', CASE WHEN p.receipt_path IS NOT NULL AND (v_admin OR p.confirmed_at + v_days > now()) THEN p.receipt_path END,
      'receipt_exception_reason', p.receipt_exception_reason,
      'order_id', o.id, 'order_code', o.code, 'client_name', o.client_name, 'work_name', w.name,
      'origin', concat_ws(' · ', nullif(o.origin_city,''), nullif(o.origin_state,'')),
      'origin_address', o.origin_address,
      'destination', concat_ws(' · ', nullif(o.destination_city,''), nullif(o.destination_state,'')),
      'destination_address', o.destination_address,
      'pickup_at', (SELECT min(e.created_at) FROM public.order_events e WHERE e.order_id = o.id AND e.to_status::text IN ('loaded','picked_up','in_transit')),
      'driver_id', p.driver_id, 'driver_name', coalesce(nullif(trim(d.full_name),''), pr.full_name),
      'driver_photo', d.photo_url, 'driver_cpf', d.cpf, 'driver_phone', coalesce(d.phone, pr.phone),
      'vehicle_type', coalesce(v.vehicle_type, v.category), 'vehicle_plate', nullif(v.plate,''),
      'bank', CASE WHEN p.status IN ('pago','devolvido') THEN p.bank_snapshot ELSE public.driver_bank_snapshot(p.driver_id) END,
      'documents', public.delivery_evidence_status(o.id)
    ) AS row
    FROM public.driver_payments p
    JOIN public.orders o ON o.id = p.order_id
    LEFT JOIN public.works w ON w.id = o.work_id
    LEFT JOIN public.drivers d ON d.user_id = p.driver_id
    LEFT JOIN public.profiles pr ON pr.id = p.driver_id
    LEFT JOIN public.vehicles v ON v.id = o.vehicle_id
    WHERE CASE WHEN _history THEN
        p.paid_at IS NOT NULL AND p.status IN ('pago','devolvido')
        AND (_from IS NULL OR p.paid_at >= _from) AND (_to IS NULL OR p.paid_at < _to)
      ELSE p.status NOT IN ('pago','cancelado') OR (p.status = 'pago' AND p.confirmed_at + v_days > now()) END
    ORDER BY 1 DESC LIMIT 1000
  ) x;
  RETURN result;
END $$;

-- Operational queue: no banking data.
CREATE OR REPLACE FUNCTION public.get_delivery_reviews()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); result jsonb;
BEGIN
  IF me IS NULL OR NOT public.is_staff(me) THEN
    RAISE EXCEPTION 'Acesso restrito à equipe operacional' USING ERRCODE = '42501';
  END IF;
  SELECT coalesce(jsonb_agg(row ORDER BY sort_at), '[]'::jsonb) INTO result FROM (
    SELECT coalesce(p.delivered_at, p.created_at) AS sort_at, jsonb_build_object(
      'id', p.id, 'status', p.status, 'pending_reason', p.pending_reason, 'delivered_at', p.delivered_at,
      'review_started_at', p.review_started_at,
      'order_id', o.id, 'order_code', o.code, 'client_name', o.client_name, 'work_name', w.name,
      'origin', concat_ws(' · ', nullif(o.origin_city,''), nullif(o.origin_state,'')),
      'destination', concat_ws(' · ', nullif(o.destination_city,''), nullif(o.destination_state,'')),
      'driver_amount', o.driver_amount,
      'driver_name', coalesce(nullif(trim(d.full_name),''), pr.full_name), 'driver_phone', coalesce(d.phone, pr.phone),
      'vehicle_type', coalesce(v.vehicle_type, v.category), 'vehicle_plate', nullif(v.plate,''),
      'receiver_name', dl.receiver_name, 'receiver_document', dl.receiver_document,
      'documents', public.delivery_evidence_status(o.id), 'test_mode', public.test_mode_enabled(),
      'attachments', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'label', a.label, 'file_path', a.file_path,
          'mime_type', a.mime_type, 'event_status', a.event_status, 'created_at', a.created_at) ORDER BY a.created_at), '[]'::jsonb)
        FROM public.order_attachments a WHERE a.order_id = o.id),
      'incidents', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'type', i.type, 'description', i.description,
          'severity', i.severity, 'created_at', i.created_at, 'resolved', i.resolved_at IS NOT NULL OR i.closed_at IS NOT NULL) ORDER BY i.created_at), '[]'::jsonb)
        FROM public.incidents i WHERE i.order_id = o.id)
    ) AS row
    FROM public.driver_payments p
    JOIN public.orders o ON o.id = p.order_id
    LEFT JOIN public.works w ON w.id = o.work_id
    LEFT JOIN public.drivers d ON d.user_id = p.driver_id
    LEFT JOIN public.profiles pr ON pr.id = p.driver_id
    LEFT JOIN public.vehicles v ON v.id = o.vehicle_id
    LEFT JOIN LATERAL (SELECT receiver_name, receiver_document FROM public.deliveries x WHERE x.order_id = o.id ORDER BY x.created_at DESC LIMIT 1) dl ON true
    WHERE p.status IN ('aguardando_analise','em_conferencia','pendencia')
  ) x;
  RETURN result;
END $$;

-- Operational + financial timeline of one freight.
CREATE OR REPLACE FUNCTION public.get_freight_timeline(_order_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); result jsonb;
BEGIN
  IF me IS NULL OR NOT (public.is_staff(me) OR public.is_finance(me)) THEN
    RAISE EXCEPTION 'Acesso restrito' USING ERRCODE = '42501';
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('key', x.key, 'at', x.at, 'actor', x.actor, 'detail', x.detail) ORDER BY x.at, x.seq), '[]'::jsonb) INTO result FROM (
    SELECT 'created' AS key, o.created_at AS at, public.staff_display_name(o.created_by) AS actor, NULL::text AS detail, 0 AS seq
      FROM public.orders o WHERE o.id = _order_id
    UNION ALL
    SELECT CASE WHEN e.event_type = 'offer_accepted' THEN 'driver_assigned' ELSE 'status:' || e.to_status::text END,
           e.created_at, public.staff_display_name(e.actor_id), NULL, 1
      FROM public.order_events e
     WHERE e.order_id = _order_id
       AND (e.event_type = 'offer_accepted' OR e.to_status::text IN ('driver_assigned','loaded','picked_up','in_transit','delivered','finalized','cancelled'))
       AND (e.event_type = 'offer_accepted' OR e.from_status IS DISTINCT FROM e.to_status)
    UNION ALL
    SELECT 'proof', min(a.created_at), NULL, NULL, 2
      FROM public.order_attachments a WHERE a.order_id = _order_id AND a.kind IN ('canhoto','foto_entrega') HAVING min(a.created_at) IS NOT NULL
    UNION ALL
    SELECT 'payment:' || pe.action, pe.created_at, pe.actor_name, pe.reason, 3
      FROM public.driver_payment_events pe JOIN public.driver_payments p ON p.id = pe.payment_id
     WHERE p.order_id = _order_id
  ) x;
  RETURN result;
END $$;

REVOKE EXECUTE ON FUNCTION public.review_delivery_for_payment(uuid, text, text), public.register_driver_payment(uuid, numeric, timestamptz, text, text, text, text, text, text),
  public.manage_driver_payment(uuid, text, text), public.replace_payment_receipt(uuid, text, text, text),
  public.get_finance_payments(boolean, timestamptz, timestamptz), public.get_delivery_reviews(), public.get_freight_timeline(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.review_delivery_for_payment(uuid, text, text), public.register_driver_payment(uuid, numeric, timestamptz, text, text, text, text, text, text),
  public.manage_driver_payment(uuid, text, text), public.replace_payment_receipt(uuid, text, text, text),
  public.get_finance_payments(boolean, timestamptz, timestamptz), public.get_delivery_reviews(), public.get_freight_timeline(uuid) TO authenticated, service_role;

-- Delivery now waits for the operational conference before reaching finance.
CREATE OR REPLACE FUNCTION public.tg_create_driver_payment()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_gross numeric := 0;
  v_add numeric := 0;
  v_pid uuid;
  v_status public.driver_payment_status;
BEGIN
  IF NEW.status NOT IN ('delivered','finalized') THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = NEW.status THEN RETURN NEW; END IF;
  IF NEW.driver_id IS NULL THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM public.driver_payments WHERE order_id = NEW.id) THEN RETURN NEW; END IF;

  v_gross := COALESCE(NEW.driver_amount, 0);
  v_status := CASE WHEN NEW.driver_amount IS NULL THEN 'pendencia' ELSE 'aguardando_analise' END;

  SELECT COALESCE(SUM(fc.amount),0) INTO v_add
    FROM public.freight_costs fc
    JOIN public.freight_programs fp ON fp.id = fc.program_id
   WHERE fp.order_id = NEW.id AND fc.kind <> 'frete';

  INSERT INTO public.driver_payments (order_id, driver_id, status, gross_amount, additions_amount, net_amount, delivered_at, bank_snapshot, pending_reason)
  VALUES (NEW.id, NEW.driver_id, v_status, v_gross, v_add, v_gross + v_add, now(), public.driver_bank_snapshot(NEW.driver_id),
          CASE WHEN NEW.driver_amount IS NULL THEN 'Valor destinado ao motorista não registrado; conferir origem antes de corrigir' END)
  RETURNING id INTO v_pid;

  INSERT INTO public.driver_payment_events (payment_id, action, to_status, notes)
  VALUES (v_pid, 'created', v_status, 'Entrega realizada — aguardando conferência operacional.');

  INSERT INTO public.notifications (user_id, type, title, body, data)
  VALUES (NEW.driver_id, 'payment_analysis', 'Entrega em conferência',
          'Sua entrega foi registrada e aguarda a conferência da operação.',
          jsonb_build_object('order_id', NEW.id, 'code', NEW.code));
  RETURN NEW;
END;
$function$;

-- Receipts: private files, visible to finance for the retention window, then admin only.
CREATE POLICY "payment receipts read" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'payment-receipts' AND (select public.is_finance((select auth.uid()))) AND (
  (select public.has_role((select auth.uid()), 'admin'))
  OR EXISTS (SELECT 1 FROM public.driver_payments p WHERE p.receipt_path = name
             AND p.confirmed_at + make_interval(days => public.payment_receipt_days()) > now())
  OR (owner_id = (select auth.uid())::text AND NOT EXISTS (SELECT 1 FROM public.driver_payments p WHERE p.receipt_path = name))
));
CREATE POLICY "payment receipts upload" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'payment-receipts' AND (select public.is_finance((select auth.uid()))) AND EXISTS (
  SELECT 1 FROM public.driver_payments p WHERE p.id::text = (storage.foldername(name))[1]
    AND (p.status IN ('aprovado','agendado') OR (p.status = 'pago' AND (select public.has_role((select auth.uid()), 'admin'))))));
CREATE POLICY "payment receipts cleanup" ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'payment-receipts' AND owner_id = (select auth.uid())::text
  AND NOT EXISTS (SELECT 1 FROM public.driver_payments p WHERE p.receipt_path = name));