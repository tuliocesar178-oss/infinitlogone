/**
 * Rules for the main vehicle photo. The same limits are enforced again by the
 * database when the uploaded file is linked to the vehicle, so the browser
 * checks here only give early, readable feedback.
 */
export const VEHICLE_PHOTO_BUCKET = 'vehicle-files';
export const VEHICLE_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
/** Files larger than this are not even decoded for optimisation. */
export const VEHICLE_PHOTO_MAX_SOURCE_BYTES = 25 * 1024 * 1024;
export const VEHICLE_PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp';
export const VEHICLE_PHOTO_PLACEHOLDER = 'Foto do veículo não cadastrada';

const EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const;
export type VehiclePhotoMime = keyof typeof EXTENSIONS;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isVehiclePhotoMime(value: string): value is VehiclePhotoMime {
  return Object.hasOwn(EXTENSIONS, value);
}

/** Returns a user-facing problem, or null when the selected file can be used. */
export function vehiclePhotoProblem(file: { type: string; size: number }, maxBytes = VEHICLE_PHOTO_MAX_BYTES): string | null {
  if (!isVehiclePhotoMime(file.type)) return 'Use uma foto JPG, PNG ou WEBP.';
  if (file.size <= 0) return 'O arquivo da foto está vazio.';
  if (file.size > maxBytes) return `A foto deve ter no máximo ${Math.round(maxBytes / 1024 / 1024)} MB.`;
  return null;
}

/** Every upload gets a new name so a replaced photo never shows a cached image. */
export function vehiclePhotoPath(vehicleId: string, fileId: string, mime: VehiclePhotoMime): string {
  if (!UUID.test(vehicleId)) throw new Error('Veículo inválido.');
  if (!/^[A-Za-z0-9-]{1,80}$/.test(fileId)) throw new Error('Identificador de foto inválido.');
  return `${vehicleId}/photo/${fileId}.${EXTENSIONS[mime]}`;
}

/** A stored path is only signed when it belongs to the vehicle being shown. */
export function isVehiclePhotoPath(vehicleId: string, path: unknown): path is string {
  if (typeof path !== 'string' || !UUID.test(vehicleId)) return false;
  const prefix = `${vehicleId}/photo/`;
  return path.startsWith(prefix) && /^[A-Za-z0-9-]{1,80}\.(jpg|png|webp)$/.test(path.slice(prefix.length));
}

function normalize(value: string | null | undefined): string {
  return (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^caminhao/, '');
}

export type VehicleMatch = 'match' | 'mismatch' | 'unknown';

/** Compares the vehicle used in the freight with the type requested for it. */
export function vehicleMatchesRequirement(required: string | null | undefined, actual: string | null | undefined): VehicleMatch {
  const wanted = normalize(required);
  const got = normalize(actual);
  if (!wanted || !got) return 'unknown';
  return wanted === got ? 'match' : 'mismatch';
}

export function vehicleTitle(vehicle: { brand?: string | null; model?: string | null; vehicle_type?: string | null }): string {
  return [vehicle.brand, vehicle.model].filter(Boolean).join(' ') || vehicle.vehicle_type || 'Veículo';
}
