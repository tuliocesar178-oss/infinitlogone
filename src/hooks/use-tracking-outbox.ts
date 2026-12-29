import { useCallback, useEffect, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { syncNavigationPosition } from '@/lib/navigation/directions.functions';
import { acknowledgeGps, enqueueGps, pendingGps } from '@/lib/tracking-outbox';
import type { TrackingSample } from '@/lib/tracking-sample';
import { requestGpsFix } from '@/lib/shared-gps';
export function useTrackingOutbox(userId: string) {
  const sync = useServerFn(syncNavigationPosition);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<Record<string, string>>({});
  const flushing = useRef(false); const retryAt = useRef(0); const failures = useRef(0);
  const submitError = useRef<string | null>(null);
  const flush = useCallback(async () => {
    if (flushing.current || !navigator.onLine || Date.now() < retryAt.current) return;
    flushing.current = true;
    try {
      const samples = await pendingGps(userId);
      let failure: unknown = null;
      for (const sample of samples) {
        try {
          const result = await sync({ data: { ...sample, sentAt: new Date().toISOString() } });
          if (result.sampleId !== sample.sampleId) throw new Error('Confirmação GPS inválida.');
          await acknowledgeGps(sample.sampleId);
          if (result.discarded) continue; // Refused for good: removed from the queue, never shown as saved.
          setSaved(previous => ({ ...previous, [sample.orderId]: result.savedAt }));
        } catch (problem) { failure = problem; if (!navigator.onLine) break; }
      }
      if (failure) throw failure;
      failures.current = 0; retryAt.current = 0; setError(submitError.current);
    } catch (problem) {
      failures.current++; retryAt.current = Date.now() + Math.min(30000, 1000 * 2 ** Math.min(failures.current, 5));
      setError(problem instanceof Error ? problem.message : 'Posições pendentes. Tentando sincronizar novamente.');
    } finally { flushing.current = false; }
  }, [userId, sync]);
  useEffect(() => {
    let active = true;
    const attempt = () => { if (active) void flush(); };
    const resume = () => { if (!document.hidden) { retryAt.current = 0; requestGpsFix(); attempt(); } };
    const reconnect = () => { retryAt.current = 0; requestGpsFix(); attempt(); };
    attempt(); const timer = window.setInterval(attempt, 1000);
    window.addEventListener('online', reconnect); document.addEventListener('visibilitychange', resume);
    return () => { active = false; clearInterval(timer); window.removeEventListener('online', reconnect); document.removeEventListener('visibilitychange', resume); };
  }, [flush]);
  const submit = useCallback(async (sample: TrackingSample) => {
    try { await enqueueGps(userId, sample); submitError.current = null; void flush(); }
    catch (problem) { submitError.current = problem instanceof Error ? problem.message : 'Não foi possível guardar a posição neste dispositivo.'; setError(submitError.current); throw problem; }
  }, [userId, flush]);
  return { submit, error, saved };
}