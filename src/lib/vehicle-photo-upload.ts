import { supabase } from '@/integrations/supabase/client';
import { compressImage } from '@/lib/image-compress';
import {
  VEHICLE_PHOTO_BUCKET, VEHICLE_PHOTO_MAX_SOURCE_BYTES, isVehiclePhotoMime, vehiclePhotoPath, vehiclePhotoProblem,
} from '@/lib/vehicle-photo';

/** Removing the superseded file is best effort: the vehicle already points to the new one. */
async function removeQuietly(path: string | null): Promise<void> {
  if (!path) return;
  try { await supabase.storage.from(VEHICLE_PHOTO_BUCKET).remove([path]); } catch { /* orphan files are harmless */ }
}

/**
 * Optimises, uploads and links a photo to one vehicle. The database decides
 * whether the signed-in user may change that vehicle and re-validates the file.
 */
export async function uploadVehiclePhoto(vehicleId: string, file: File): Promise<string> {
  const sourceProblem = vehiclePhotoProblem(file, VEHICLE_PHOTO_MAX_SOURCE_BYTES);
  if (sourceProblem) throw new Error(sourceProblem);
  const optimised = await compressImage(file);
  if (!isVehiclePhotoMime(optimised.type)) throw new Error('Use uma foto JPG, PNG ou WEBP.');
  const problem = vehiclePhotoProblem({ type: optimised.type, size: optimised.blob.size });
  if (problem) throw new Error(problem);

  const path = vehiclePhotoPath(vehicleId, crypto.randomUUID(), optimised.type);
  const upload = await supabase.storage.from(VEHICLE_PHOTO_BUCKET)
    .upload(path, optimised.blob, { contentType: optimised.type, upsert: false, cacheControl: '3600' });
  if (upload.error) throw new Error('Não foi possível enviar a foto. Confira a conexão e tente novamente.');

  const linked = await supabase.rpc('set_vehicle_photo', { _vehicle: vehicleId, _path: path });
  if (linked.error) {
    await removeQuietly(path);
    throw new Error(linked.error.message || 'Não foi possível vincular a foto ao veículo.');
  }
  await removeQuietly(typeof linked.data === 'string' ? linked.data : null);
  return path;
}

export async function removeVehiclePhoto(vehicleId: string): Promise<void> {
  // `_path` is nullable in the database function; the generated types omit that.
  const unlinked = await supabase.rpc('set_vehicle_photo', { _vehicle: vehicleId, _path: null as unknown as string });
  if (unlinked.error) throw new Error(unlinked.error.message || 'Não foi possível remover a foto.');
  await removeQuietly(typeof unlinked.data === 'string' ? unlinked.data : null);
}
