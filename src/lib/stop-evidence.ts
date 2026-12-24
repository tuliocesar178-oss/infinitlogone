import { supabase } from '@/integrations/supabase/client';
import type { DriverPhotoSelection } from '@/lib/driver-photo-categories';
import { stopFilePath } from '@/lib/freight-stops';

/** Proofs of one stop: stored under the freight and the stop, never replacing earlier files. Retries reuse the same file id. */
export async function uploadStopPhotos(items: DriverPhotoSelection[], orderId: string, stopId: string, userId: string, position: [number, number] | null): Promise<number> {
  let sent = 0;
  for (const item of items) {
    const existing = await supabase.from('order_attachments').select('id').eq('id', item.id).maybeSingle();
    if (existing.error) throw existing.error;
    if (existing.data) { sent++; continue; }
    const path = stopFilePath(orderId, stopId, item.id, item.file.name);
    const up = await supabase.storage.from('order-files').upload(path, item.file, { contentType: item.file.type, upsert: false });
    if (up.error && !/exists|409/i.test(up.error.message)) throw new Error(`Não foi possível enviar ${item.file.name}. Tente novamente.`);
    const attachment = await supabase.from('order_attachments').insert({
      id: item.id, order_id: orderId, stop_id: stopId, kind: item.kind, label: `${item.label} · ${item.file.name}`, file_path: path,
      mime_type: item.file.type, size_bytes: item.file.size, uploaded_by: userId,
      latitude: position?.[1] ?? null, longitude: position?.[0] ?? null,
      metadata: { source: 'driver_stop', photo_category: item.category },
    });
    if (attachment.error) throw attachment.error;
    sent++;
  }
  return sent;
}
