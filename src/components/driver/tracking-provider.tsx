import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { reservationNotStarted } from '@/lib/reservations';
import { navigationActive, type NavigationOrder } from '@/lib/navigation/model';
import { useBackgroundTracking, type LiveTelemetry } from '@/hooks/use-background-tracking';
import { useTrackingOutbox } from '@/hooks/use-tracking-outbox';
import { DriverTrackingContext } from './tracking-context';

export function DriverTrackingProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const qc = useQueryClient(); const transport = useTrackingOutbox(userId);
  const [live, setLive] = useState<Record<string, LiveTelemetry | null>>({});
  const metrics = useRef<Record<string, { etaMinutes: number | null; distanceKm: number | null }>>({});
  const query = useQuery({ queryKey: ['driver-tracked-orders', userId], queryFn: async () => {
    const r = await supabase.from('orders').select('id,status,driver_id,schedule_mode,origin_lat,origin_lng,origin_address,destination_lat,destination_lng,destination_address').eq('driver_id', userId).is('deleted_at', null).not('status', 'in', '(delivered,finalized,cancelled)');
    if (r.error) throw r.error; // A reservation the driver has not started is never tracked.
    return r.data.filter(order => navigationActive(order.status) && !reservationNotStarted(order));
  }, refetchInterval: 60000, staleTime: 10000 });
  useEffect(() => {
    const channel = supabase.channel(`driver-tracked-trips-${crypto.randomUUID()}`).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders', filter: `driver_id=eq.${userId}` }, payload => {
      const current = qc.getQueryData<NavigationOrder[]>(['driver-tracked-orders', userId])?.find(o => o.id === payload.new['id']);
      if (!current || current.status !== payload.new['status'] || payload.new['deleted_at']) void qc.invalidateQueries({ queryKey: ['driver-tracked-orders', userId] });
    }).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [userId, qc]);
  return <DriverTrackingContext.Provider value={{ live, saved: transport.saved, error: transport.error ?? (query.isError ? 'Não foi possível carregar os fretes para rastreamento.' : null), submit: sample => transport.submit({ ...sample, ...(metrics.current[sample.orderId] ?? {}) }), metrics: (id, etaMinutes, distanceKm) => { metrics.current[id] = { etaMinutes, distanceKm }; } }}>
    {query.data?.map(order => <TrackedTrip key={order.id} order={order} userId={userId} onLive={value => setLive(previous => ({ ...previous, [order.id]: value }))} />)}
    {transport.error && <p role="alert" className="border-b border-destructive bg-background p-3 text-sm text-destructive">GPS: {transport.error}</p>}
    {query.isError && <p role="alert" className="border-b border-destructive bg-background p-3 text-sm text-destructive">Não foi possível carregar os fretes para rastreamento. Tentando novamente.</p>}
    {children}
  </DriverTrackingContext.Provider>;
}
function TrackedTrip({ order, userId, onLive }: { order: NavigationOrder; userId: string; onLive: (live: LiveTelemetry | null) => void }) {
  const live = useBackgroundTracking(order, userId); const callback = useRef(onLive); callback.current = onLive;
  useEffect(() => { callback.current(live); }, [live]);
  return null;
}