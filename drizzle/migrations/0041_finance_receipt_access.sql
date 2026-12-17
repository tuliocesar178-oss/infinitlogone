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
      'receipt_path', CASE WHEN _history OR p.confirmed_at + v_days > now() THEN p.receipt_path END,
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

-- After the retention window the file leaves the quick timeline but finance and
-- administrators still open it from the payment history.
DROP POLICY IF EXISTS "payment receipts read" ON storage.objects;
CREATE POLICY "payment receipts read" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'payment-receipts' AND (select public.is_finance((select auth.uid()))) AND (
  EXISTS (SELECT 1 FROM public.driver_payments p WHERE p.receipt_path = name)
  OR owner_id = (select auth.uid())::text));
