import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { navigationActive, navigationTarget } from './model';
import { positionSchema as position, geometrySchema as geometry } from './map-route';
import { gpsRejectionFinal, trackingSampleSchema } from '@/lib/tracking-sample';
import { withNextStopTarget } from '@/lib/freight-stops';
const route = z.object({ distance: z.number().nonnegative(), duration: z.number().nonnegative(), geometry, legs: z.array(z.object({ steps: z.array(z.object({ distance: z.number(), duration: z.number(), geometry, name: z.string().optional(), maneuver: z.object({ instruction: z.string(), type: z.string(), modifier: z.string().optional(), location: z.array(z.number()) }) })) })) });
export const getNavigationDirections = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(input => z.object({ orderId: z.string().uuid(), position }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: order, error } = await context.supabase.from('orders').select('id,status,driver_id,origin_lat,origin_lng,origin_address,destination_lat,destination_lng,destination_address').eq('id', data.orderId).eq('driver_id', context.userId).maybeSingle();
    if (error) throw error;
    if (!order || !navigationActive(order.status)) throw new Error('Frete ativo não autorizado.');
    // Multi-stop freight: the route goes to the next open stop, in the sequence defined by the team.
    const { data: stops, error: stopsError } = await context.supabase.from('order_stops').select('sequence,status,lat,lng,address,place_name').eq('order_id', order.id).order('sequence');
    if (stopsError) throw stopsError;
    const target = navigationTarget(withNextStopTarget(order, stops ?? []));
    if (!target.position) throw new Error('Coordenadas do destino não cadastradas. Contate a equipe.');
    const key = process.env['MAPBOX_API_KEY'];
    const lovable = process.env['LOVABLE_API_KEY'];
    if (!key || !lovable) throw new Error('Conexão Mapbox indisponível.');
    const path = `${data.position.join(',')};${target.position.join(',')}`;
    const response = await fetch(`https://connector-gateway.lovable.dev/mapbox/directions/v5/mapbox/driving-traffic/${path}?steps=true&language=pt-BR&geometries=geojson&overview=full&alternatives=true`, { headers: { Authorization: `Bearer ${lovable}`, 'X-Connection-Api-Key': key } });
    if (!response.ok) { const body = await response.text(); console.error(`Mapbox [${response.status}]: ${body}`); throw new Error(`Mapbox [${response.status}]: ${body}`); }
    const parsed = z.object({ code: z.string(), message: z.string().optional(), routes: z.array(route).optional() }).parse(await response.json());
    if (parsed.code !== 'Ok' || !parsed.routes?.length) throw new Error(parsed.message ?? 'Nenhuma rota rodoviária disponível.');
    return { routes: parsed.routes, target };
  });

export const syncNavigationPosition = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(input => trackingSampleSchema.parse(input))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc('acknowledge_gps_sample', { _sample: data });
    if (result.error) {
      console.error('GPS acknowledgement', result.error.code);
      // A closed or removed freight never accepts positions: tell the device to drop the sample.
      if (gpsRejectionFinal(result.error)) return { discarded: true as const, sampleId: data.sampleId };
      throw new Error('Não foi possível confirmar a posição. Verifique a conexão e o acesso ao frete.');
    }
    return { discarded: false as const, ...z.object({ savedAt: z.string(), sampleId: z.string().uuid(), duplicate: z.boolean() }).parse(result.data) };
  });
