import { z } from 'zod';

export const trackingSampleSchema = z.object({
  sampleId: z.string().uuid(), orderId: z.string().uuid(),
  position: z.tuple([z.number().finite().min(-180).max(180), z.number().finite().min(-90).max(90)]),
  capturedAt: z.string().datetime(), sentAt: z.string().datetime(),
  accuracy: z.number().positive().max(100), heading: z.number().min(0).lt(360).nullable(),
  speed: z.number().finite().nonnegative().nullable(), altitude: z.number().finite().nullable(),
  etaMinutes: z.number().finite().nonnegative().nullable(), distanceKm: z.number().finite().nonnegative().nullable(),
  status: z.string(),
});
export type TrackingSample = z.infer<typeof trackingSampleSchema>;
/**
 * True when the server will never accept this sample (trip closed or removed, freight no
 * longer the driver's, malformed sample), so retrying it would block the queue forever.
 * Missing sign-in, network and unknown failures stay retryable.
 */
export function gpsRejectionFinal(error: { code?: string | null; message?: string | null }): boolean {
  if (error.code === '22023') return true;
  return error.code === '42501' && ['Trip is not active', 'Order not authorized'].some(text => (error.message ?? '').includes(text));
}
export interface TrackingPoint { lat: number; lng: number; created_at: string; speed: number | null; heading: number | null; accuracy: number | null; received_at?: string | null }
export function newerPosition(next: string | null | undefined, previous: string | null | undefined): boolean {
  const n = Date.parse(next ?? ''); const p = Date.parse(previous ?? '');
  return Number.isFinite(n) && (!Number.isFinite(p) || n > p);
}
export function validGpsTime(captured: number, now: number, previous?: number): boolean {
  return Number.isFinite(captured) && captured <= now + 5000 && now - captured <= 30000 && (previous === undefined || captured > previous);
}
export function trackingFresh(at: string | null | undefined, now: number): boolean {
  const time = Date.parse(at ?? '');
  return Number.isFinite(time) && now - time >= -5000 && now - time <= 30000;
}
export function animationDuration(previous: number | null, next: number, stale = false): number {
  if (stale || previous === null || !Number.isFinite(previous) || !Number.isFinite(next)) return 0;
  return Math.max(0, Math.min(1500, next - previous));
}
export function headingDelta(from: number, to: number): number { return ((to - from + 540) % 360) - 180; }