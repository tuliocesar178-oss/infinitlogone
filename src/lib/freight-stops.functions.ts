import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

export interface StopEvidenceFile { id: string; stop_id: string; kind: string; label: string | null; mime_type: string | null; created_at: string; url: string | null; }

/** Proofs of the stops the signed-in person may see. The database rule filters them before any link is created. */
export const getStopEvidence = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .inputValidator(input => z.object({ orderId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<StopEvidenceFile[]> => {
    const { data: files, error } = await context.supabase.from('order_attachments')
      .select('id,stop_id,kind,label,mime_type,file_path,created_at').eq('order_id', data.orderId).not('stop_id', 'is', null)
      .order('created_at', { ascending: true }).limit(300);
    if (error) throw new Error('Não foi possível consultar os comprovantes das paradas.');
    if (!files?.length) return [];
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const signed = await supabaseAdmin.storage.from('order-files').createSignedUrls(files.map(file => file.file_path), 600);
    const urls = new Map((signed.data ?? []).map(item => [item.path, item.signedUrl]));
    return files.flatMap(file => file.stop_id ? [{ id: file.id, stop_id: file.stop_id, kind: file.kind, label: file.label, mime_type: file.mime_type, created_at: file.created_at, url: urls.get(file.file_path) ?? null }] : []);
  });
