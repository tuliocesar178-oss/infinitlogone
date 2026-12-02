import { useEffect, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { supabase } from '@/integrations/supabase/client';
import { getLatestTripGps, type LiveTripGps } from '@/lib/tracking-live.functions';
import { calibrateMapClock } from '@/lib/tracking-diagnostics';
export function usePrivateTripGps(ids: string[], onPoint: (point: LiveTripGps) => void, enabled = true) {
  const read = useServerFn(getLatestTripGps);
  const callback = useRef(onPoint); callback.current = onPoint;
  const readRef = useRef(read); readRef.current = read;
  const key = [...new Set(ids)].sort().join(',');
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    if (!enabled || !key) { setConnected(false); return; }
    let disposed = false;
    const channels: ReturnType<typeof supabase.channel>[] = [];
    const joined = new Set<string>(); const busy = new Set<string>(); const dirty = new Set<string>();
    async function update(id: string) {
      if (busy.has(id)) { dirty.add(id); return; }
      busy.add(id);
      try {
        const before = Date.now(); const result = await readRef.current({ data: { orderId: id } });
        calibrateMapClock(result.serverAt, before, Date.now());
        if (!disposed && result.point) callback.current(result.point);
      } catch { if (!disposed) setConnected(false); }
      finally { busy.delete(id); if (!disposed && dirty.delete(id)) void update(id); }
    }
    async function join() {
      const { data } = await supabase.auth.getSession();
      if (!data.session || disposed) return;
      await supabase.realtime.setAuth(data.session.access_token);
      if (disposed) return;
      for (const id of key.split(',')) {
        const channel = supabase.channel(`trip-gps:${id}`, { config: { private: true } })
          .on('broadcast', { event: 'gps_updated' }, () => void update(id))
          .subscribe(status => {
            if (disposed) return;
            if (status === 'SUBSCRIBED') { joined.add(id); void update(id); }
            else joined.delete(id);
            setConnected(joined.size === key.split(',').length);
          });
        channels.push(channel);
      }
    }
    void join().catch(() => { if (!disposed) setConnected(false); });
    const offline = () => setConnected(false);
    const resume = () => { if (!document.hidden) for (const id of key.split(',')) void update(id); };
    window.addEventListener('offline', offline); document.addEventListener('visibilitychange', resume);
    return () => { disposed = true; window.removeEventListener('offline', offline); document.removeEventListener('visibilitychange', resume); for (const channel of channels) void supabase.removeChannel(channel); };
  }, [key, enabled]);
  return connected;
}