import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { trackingEvidencePath } from './tracking-evidence';

const MAX_PHOTOS = 6;
const STAFF_ROLES = ['admin', 'logistics', 'operacional', 'supervisor'] as const;

export interface OfferCargoPhoto { id: string; label: string; url: string }

/**
 * Cargo photos attached by the team, for a driver who holds an offer of that
 * freight. Paths never reach the browser: only short-lived signed URLs do.
 */
export const getOfferCargoPhotos = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ offerId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<OfferCargoPhoto[]> => {
    // Subject to RLS: proves the offer belongs to the signed-in driver.
    const { data: offer, error } = await context.supabase.from('freight_offers')
      .select('order_id,driver_id,status').eq('id', data.offerId).maybeSingle();
    if (error) throw new Error('Não foi possível consultar a oferta.');
    if (!offer || offer.driver_id !== context.userId || !['pending', 'negotiating'].includes(offer.status)) return [];

    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: files, error: filesError } = await supabaseAdmin.from('order_attachments')
      .select('id,label,file_path,uploaded_by')
      .eq('order_id', offer.order_id).in('kind', ['foto', 'foto_carga']).like('mime_type', 'image/%')
      .order('created_at', { ascending: true }).limit(30);
    if (filesError) throw new Error('Não foi possível consultar as fotos da carga.');
    const uploaders = [...new Set((files ?? []).map((file) => file.uploaded_by).filter((id): id is string => Boolean(id)))];
    if (!uploaders.length) return [];
    const { data: roles, error: rolesError } = await supabaseAdmin.from('user_roles')
      .select('user_id').in('user_id', uploaders).in('role', [...STAFF_ROLES]);
    if (rolesError) throw new Error('Não foi possível consultar as fotos da carga.');
    const staff = new Set((roles ?? []).map((role) => role.user_id));

    const photos: OfferCargoPhoto[] = [];
    for (const file of files ?? []) {
      if (photos.length >= MAX_PHOTOS) break;
      if (!file.uploaded_by || !staff.has(file.uploaded_by)) continue;
      const path = trackingEvidencePath(file.file_path, offer.order_id);
      if (!path) continue;
      const signed = await supabaseAdmin.storage.from('order-files').createSignedUrl(path, 10 * 60);
      if (signed.data?.signedUrl) photos.push({ id: file.id, label: file.label ?? 'Carga', url: signed.data.signedUrl });
    }
    return photos;
  });
