import type { Json } from '@/integrations/supabase/types';

export const DELIVERY_EVIDENCE_FIELDS = [
  'pickup_photo_url', 'delivery_photo_url', 'signature_url', 'invoice_url',
] as const;

/** Only resolve files within the order authorized by the tracking lookup. */
export function trackingEvidencePath(value: unknown, orderId: string): string | null {
  if (typeof value !== 'string' || !value) return null;
  let path = value;
  if (/^https:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      const match = url.pathname.match(/^\/storage\/v1\/object\/(?:public|sign|authenticated)\/order-files\/(.+)$/);
      if (!match?.[1]) return null;
      path = decodeURIComponent(match[1]);
    } catch { return null; }
  }
  if (!path.startsWith(`${orderId}/`) || path.includes('\\') || path.includes('?') || path.includes('#')) return null;
  if (path.split('/').some((segment) => !segment || segment === '.' || segment === '..')) return null;
  return path;
}

export async function signTrackingDelivery(
  delivery: { [key: string]: Json | undefined },
  orderId: string,
  sign: (path: string) => Promise<string | null>,
): Promise<{ [key: string]: Json | undefined }> {
  const resolved = await Promise.all(DELIVERY_EVIDENCE_FIELDS.map(async (field) => {
    const path = trackingEvidencePath(delivery[field], orderId);
    return [field, path ? await sign(path) : null] as const;
  }));
  return { ...delivery, ...Object.fromEntries(resolved) };
}