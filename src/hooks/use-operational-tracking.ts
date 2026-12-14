import { useEffect, useState } from "react";
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { getOperationBoard } from "@/lib/operation-board.functions";
import { supabase } from "@/integrations/supabase/client";
import { usePrivateTripGps } from './use-private-trip-gps';
import { newerPosition } from '@/lib/tracking-sample';
import { calibrateMapClock, receiveGpsDiagnostic } from '@/lib/tracking-diagnostics';

export const operationalTrackingQuery = queryOptions({ queryKey: ["operation-board"], queryFn: async () => {
  const start = Date.now(); const result = await getOperationBoard(); calibrateMapClock(result.updatedAt, start, Date.now()); return result;
}, structuralSharing: (oldData, newData) => {
  const previous = oldData as Awaited<ReturnType<typeof getOperationBoard>> | undefined;
  const next = newData as Awaited<ReturnType<typeof getOperationBoard>>;
  return { ...next, orders: next.orders.map(order => {
    const old = previous?.orders.find(o => o.id === order.id);
    return old && old.driver_id === order.driver_id && newerPosition(old.last_ping_at, order.last_ping_at) ? { ...order, current_lat: old.current_lat, current_lng: old.current_lng, last_ping_at: old.last_ping_at, tracking_heading: old.tracking_heading, tracking_speed_kmh: old.tracking_speed_kmh, tracking_accuracy: old.tracking_accuracy, tracking_sample_id: old.tracking_sample_id } : order;
  }) };
}, staleTime: 10_000, refetchInterval: 60_000, retry: 2 });
export function useOperationalTracking(subscribe = true) {
  const query = useQuery(operationalTrackingQuery);
  const qc = useQueryClient();
  const [connected, setConnected] = useState(false);
  const [now, setNow] = useState(0);
  const gpsConnected = usePrivateTripGps(query.data?.orders.filter(o => !['delivered', 'finalized', 'cancelled'].includes(o.status) && o.driver_id).map(o => o.id) ?? [], point => {
    if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng)) return;
    receiveGpsDiagnostic(point.sample_id ?? `${point.order_id}:${point.created_at}`, point.created_at, point.sent_at, point.received_at);
    qc.setQueryData<Awaited<ReturnType<typeof getOperationBoard>>>(['operation-board'], current => current ? {
      ...current, orders: current.orders.map(order => order.id === point.order_id && newerPosition(point.created_at, order.last_ping_at) ? {
        ...order, current_lat: point.lat, current_lng: point.lng, last_ping_at: point.created_at,
        tracking_heading: point.heading, tracking_speed_kmh: point.speed, tracking_accuracy: point.accuracy,
        tracking_sample_id: point.sample_id ?? `${point.order_id}:${point.created_at}`,
      } : order),
    } : current);
  }, subscribe);

  useEffect(() => {
    if (!subscribe) return;
    setNow(Date.now());
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    let pending: number | undefined;
    let disposed = false;
    const invalidate = () => {
      if (pending) return;
      pending = window.setTimeout(() => { pending = undefined; if (!disposed) void qc.invalidateQueries({ queryKey: ["operation-board"] }); }, 500);
    };
    let channel = supabase.channel(`operational-tracking-${crypto.randomUUID()}`);
    for (const table of ["vehicles", "incidents", "order_events", "app_settings"]) {
      channel = channel.on("postgres_changes", { event: "*", schema: "public", table }, invalidate);
    }
    channel = channel.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders' }, payload => {
      const current = qc.getQueryData<{ orders: import('@/lib/operation-board').BoardOrder[] }>(['operation-board'])?.orders.find(o => o.id === payload.new['id']);
      if (!current || ['status', 'driver_id', 'vehicle_id', 'deleted_at', 'origin_lat', 'origin_lng', 'destination_lat', 'destination_lng', 'delivery_window_end'].some(key => payload.new[key] !== (current as unknown as Record<string, unknown>)[key])) invalidate();
    });
    channel = channel.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orders' }, invalidate);
    channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: 'freight_offers' }, invalidate);
    // Driver rows change on every GPS sample; only availability changes refresh the indicators.
    channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: 'drivers' }, payload => {
      if (payload.eventType !== 'UPDATE') { invalidate(); return; }
      const row = payload.new as Record<string, unknown>;
      const known = qc.getQueryData<Awaited<ReturnType<typeof getOperationBoard>>>(['operation-board'])?.fleet.find(d => d.user_id === row['user_id']);
      if (known ? known.status !== row['status'] || known.availability !== row['availability'] || known.approval_status !== row['approval_status'] : row['approval_status'] === 'active') invalidate();
    });
    channel.subscribe((status) => {
      setConnected(status === "SUBSCRIBED");
      if (status === "SUBSCRIBED") void qc.invalidateQueries({ queryKey: ["operation-board"] });
    });
    const offline = () => setConnected(false);
    const online = () => { setConnected(false); invalidate(); };
    window.addEventListener("offline", offline);
    window.addEventListener("online", online);
    return () => { disposed = true; clearInterval(clock); if (pending) clearTimeout(pending); window.removeEventListener("offline", offline); window.removeEventListener("online", online); void supabase.removeChannel(channel); };
  }, [qc, subscribe]);
  return { query, connected: connected && (gpsConnected || !query.data?.orders.some(o => o.driver_id && !['delivered', 'finalized', 'cancelled'].includes(o.status))), now };
}