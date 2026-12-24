CREATE OR REPLACE FUNCTION public.delivery_evidence_status(_order uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'receiver', r.receiver, 'proof', r.proof, 'fiscal', r.fiscal, 'photos', r.photos,
    'complete', r.receiver AND r.proof)
  FROM (SELECT
    EXISTS(SELECT 1 FROM public.deliveries d WHERE d.order_id = _order AND trim(coalesce(d.receiver_name,'')) <> '') AS receiver,
    EXISTS(SELECT 1 FROM public.order_attachments a WHERE a.order_id = _order AND a.stop_id IS NULL AND a.kind IN ('canhoto','foto_entrega')) AS proof,
    EXISTS(SELECT 1 FROM public.order_attachments a WHERE a.order_id = _order AND a.stop_id IS NULL AND a.kind IN ('foto_nf','nota_fiscal','cte','mdfe')) AS fiscal,
    (SELECT count(*) FROM public.order_attachments a WHERE a.order_id = _order AND a.stop_id IS NULL AND a.kind IN ('foto_entrega','chegada_entrega','foto')) AS photos
  ) r;
$function$;