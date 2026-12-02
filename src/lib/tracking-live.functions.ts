import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
export const getLatestTripGps = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ orderId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    // Read under caller RLS; do not expose driver-wide telemetry or commercial fields.
    const result = await context.supabase.from('order_tracking_points').select('order_id,lat,lng,speed,heading,accuracy,created_at,received_at,sent_at,sample_id').eq('order_id', data.orderId).order('created_at', { ascending: false }).order('id').limit(1).maybeSingle();
    if (result.error) throw new Error('Não foi possível atualizar a posição autorizada.');
    return { point: result.data, serverAt: new Date().toISOString() };
  });
export type LiveTripGps = NonNullable<Awaited<ReturnType<typeof getLatestTripGps>>['point']>;